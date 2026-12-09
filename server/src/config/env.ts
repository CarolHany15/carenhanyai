import "dotenv/config";

const isProduction = process.env.NODE_ENV === "production";

/** Problems that make the API unable to serve requests safely. */
export function getConfigProblems(): string[] {
  const problems: string[] = [];
  if (!process.env.DATABASE_URL) {
    problems.push("DATABASE_URL is missing.");
  }
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    problems.push("JWT_SECRET must contain at least 32 characters.");
  }
  return problems;
}

const sessionMinutes = Number(process.env.SESSION_TTL_MINUTES);

export const env = {
  isProduction,
  port: Number(process.env.PORT) || 5000,
  // How long a login stays valid. Defaults to 2 hours.
  sessionTtlSeconds:
    (Number.isFinite(sessionMinutes) && sessionMinutes > 0 ? sessionMinutes : 120) * 60,
  // Extra browser origins allowed to call the API (comma-separated). Same-origin is always allowed.
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
};
