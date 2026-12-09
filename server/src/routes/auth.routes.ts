import { Router, type Request, type Response } from "express";
import { z } from "zod";
import argon2 from "argon2";
import rateLimit from "express-rate-limit";
import { pool, safeRollback } from "../config/database.js";
import { authenticate, type AuthRequest } from "../middleware/auth.middleware.js";
import {
  clearCookieOptions,
  cookieOptions,
  createToken,
  SESSION_COOKIE
} from "../utils/auth.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const registerSchema = z.object({
  fullName: z
    .string({ error: "Please enter your full name." })
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(150, "Full name must be 150 characters or fewer."),
  email: z
    .string({ error: "Please enter your email address." })
    .trim()
    .email("Please enter a valid email address.")
    .max(255, "Email address is too long."),
  password: z
    .string({ error: "Please choose a password." })
    .min(10, "Password must be at least 10 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  phone: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(30, "Phone number must be 30 characters or fewer.").optional()
  )
});

const loginSchema = z.object({
  email: z
    .string({ error: "Please enter your email address." })
    .trim()
    .email("Please enter a valid email address.")
    .max(255),
  password: z
    .string({ error: "Please enter your password." })
    .min(1, "Please enter your password.")
    .max(128)
});

function firstIssue(error: z.ZodError, fallback: string): string {
  return error.issues[0]?.message ?? fallback;
}

// Every attempt counts (skipping successes would let an attacker with their own account
// reset the counter between guesses). Login is also limited per target email so a single
// account cannot be brute-forced from many addresses.
const limiterOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again in a few minutes." }
} as const;
const loginLimiter = rateLimit({ ...limiterOptions, limit: 30 });
const loginEmailLimiter = rateLimit({
  ...limiterOptions,
  limit: 10,
  keyGenerator: (req) => {
    const email = (req.body as { email?: unknown } | undefined)?.email;
    return typeof email === "string" && email.length <= 255
      ? `email:${email.trim().toLowerCase()}`
      : `ip:${req.ip ?? "unknown"}`;
  },
});
const registerLimiter = rateLimit({ ...limiterOptions, limit: 20 });

// Verified against when the email is unknown, so response time does not reveal
// which emails have accounts.
const decoyHash = argon2.hash("decoy-password-for-timing", { type: argon2.argon2id });
decoyHash.catch(() => undefined); // avoid an unhandled rejection; the failure surfaces where it is awaited

function publicUser(user: {
  id: string;
  email: string;
  role: string;
  customer_id: string | null;
}) {
  return { id: user.id, email: user.email, role: user.role, customerId: user.customer_id };
}

// Public registration creates customer accounts only.
// Receptionist accounts must be provisioned by a trusted administrator.
router.post(
  "/register",
  registerLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: firstIssue(parsed.error, "Please check your registration details."),
        errors: parsed.error.flatten().fieldErrors
      });
    }

    const { fullName, password, phone } = parsed.data;
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const customerResult = await client.query(
        `INSERT INTO public.customers (full_name, email, phone)
         VALUES ($1, $2, $3) RETURNING id`,
        [fullName, email, phone ?? null]
      );
      const customerId = customerResult.rows[0].id;

      const userResult = await client.query(
        `INSERT INTO public.users (email, password_hash, role, customer_id)
         VALUES ($1, $2, 'customer', $3)
         RETURNING id, email, role, customer_id, staff_id`,
        [email, passwordHash, customerId]
      );

      await client.query("COMMIT");

      const user = userResult.rows[0];
      res.cookie(SESSION_COOKIE, createToken(user), cookieOptions);
      return res.status(201).json({
        message: "Registration successful.",
        user: publicUser(user)
      });
    } catch (error: unknown) {
      await safeRollback(client);
      if ((error as { code?: string }).code === "23505") {
        return res.status(409).json({ message: "This email is already registered." });
      }
      throw error;
    } finally {
      client.release();
    }
  })
);

router.post(
  "/login",
  loginLimiter,
  loginEmailLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: firstIssue(parsed.error, "Please enter a valid email and password.") });
    }

    const email = parsed.data.email.toLowerCase();
    const result = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.customer_id, u.staff_id,
              s.role AS staff_role
       FROM public.users u
       LEFT JOIN public.staff s ON s.id = u.staff_id
       WHERE u.email = $1
       LIMIT 1`,
      [email]
    );

    const user = result.rows[0];
    let validPassword = false;
    try {
      validPassword = await argon2.verify(
        user ? user.password_hash : await decoyHash,
        parsed.data.password
      );
    } catch (error) {
      // A malformed stored hash must not turn into a 500 for the user.
      console.error("Password verification error:", error);
    }

    if (!user || !validPassword) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const validCustomer =
      user.role === "customer" && !!user.customer_id && !user.staff_id;

    const validReceptionist =
      user.role === "receptionist" &&
      !!user.staff_id &&
      user.staff_role === "receptionist" &&
      !user.customer_id;

    if (!validCustomer && !validReceptionist) {
      return res.status(403).json({ message: "This account does not have an allowed role." });
    }

    res.cookie(SESSION_COOKIE, createToken(user), cookieOptions);
    return res.status(200).json({
      message: "Login successful.",
      user: publicUser(user)
    });
  })
);

router.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, clearCookieOptions);
  return res.json({ message: "Logged out successfully." });
});

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const result = await pool.query(
      `SELECT id, email, role, customer_id
       FROM public.users WHERE id = $1`,
      [req.user!.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Account no longer exists." });
    }

    return res.json({ user: publicUser(result.rows[0]) });
  })
);

export default router;
