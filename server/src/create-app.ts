import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import authRoutes from "./routes/auth.routes.js";
import instructorRoutes from "./routes/instructor.routes.js";
import sessionRoutes from "./routes/session.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import bookingRoutes from "./routes/booking.routes.js";
import { pool, databaseErrorHint } from "./config/database.js";
import { env, getConfigProblems } from "./config/env.js";
import { notFound, errorHandler } from "./middleware/error.middleware.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function firstHeaderValue(value: string | undefined): string | undefined {
  return value?.split(",")[0]?.trim() || undefined;
}

/**
 * Same-origin check for state-changing requests. Browsers always send Origin on
 * cross-site POSTs, so a mismatch means the request came from another site.
 *
 * Behind a proxy (Vercel) the Host header can differ from what the browser
 * used, so X-Forwarded-Host is accepted too. Extra origins can be allowed with
 * ALLOWED_ORIGINS.
 */
export function isAllowedOrigin(origin: string, hosts: string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (env.allowedOrigins.includes(parsed.origin)) return true;
  return hosts.some((host) => host && host.toLowerCase() === parsed.host.toLowerCase());
}

function originGuard(req: Request, res: Response, next: NextFunction) {
  const origin = req.get("origin");
  if (!MUTATING_METHODS.has(req.method) || !origin) return next();

  const hosts = [
    firstHeaderValue(req.get("x-forwarded-host")),
    req.get("host")
  ].filter((host): host is string => Boolean(host));

  if (isAllowedOrigin(origin, hosts)) return next();
  return res.status(403).json({ message: "Request origin is not allowed." });
}

/** Builds a fully configured app (used by tests). */
export function createApp(): Express {
  return configureApp(express());
}

/**
 * Registers middleware and routes on an Express app. server.ts creates the app
 * itself so Vercel's entrypoint detection finds `express` imported there.
 */
export function configureApp(app: Express): Express {
  const configProblems = getConfigProblems();

  if (configProblems.length > 0) {
    console.error("Server configuration problems:", configProblems.join(" "));
  }
  if (process.env.DATABASE_SSL === "require") {
    console.warn("DATABASE_SSL=require: the database TLS certificate is NOT being verified.");
  }

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(express.json({ limit: "20kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ message: "DAHAB DIVE CENTER API is running." });
  });

  // Readiness: confirms the database is reachable and the schema is present.
  app.get("/api/health/ready", async (_req, res) => {
    if (configProblems.length > 0) {
      return res.status(503).json({ ready: false, message: "Server is not configured." });
    }
    try {
      await pool.query("SELECT 1 FROM public.users LIMIT 1");
      return res.json({ ready: true });
    } catch (error) {
      console.error("Readiness check failed:", databaseErrorHint(error) ?? "", error);
      return res.status(503).json({ ready: false, message: "Database is not reachable." });
    }
  });

  app.use("/api", (_req, res, next) => {
    if (configProblems.length > 0) {
      return res
        .status(503)
        .json({ message: "The service is temporarily unavailable. Please try again later." });
    }
    next();
  });
  app.use("/api", originGuard);

  app.use("/api/auth", authRoutes);
  app.use("/api/instructors", instructorRoutes);
  app.use("/api/sessions", sessionRoutes);
  app.use("/api/customers", customerRoutes);
  app.use("/api/bookings", bookingRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
