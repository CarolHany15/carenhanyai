import jwt from "jsonwebtoken";
import type { CookieOptions } from "express";
import { env } from "../config/env.js";

export const SESSION_COOKIE = "dahab_session";

// The frontend and API are served from the same origin (see vercel.json and the
// Vite dev proxy), so "lax" is sufficient and safer than "none".
export const clearCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax",
  path: "/"
};

export const cookieOptions: CookieOptions = {
  ...clearCookieOptions,
  maxAge: env.sessionTtlSeconds * 1000
};

export interface TokenUser {
  id: string;
  role: string;
  customer_id: string | null;
  staff_id: string | null;
}

export function createToken(user: TokenUser): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }

  return jwt.sign(
    {
      role: user.role,
      customerId: user.customer_id,
      staffId: user.staff_id
    },
    secret,
    { subject: user.id, expiresIn: env.sessionTtlSeconds, algorithm: "HS256" }
  );
}
