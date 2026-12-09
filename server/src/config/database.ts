import pg from "pg";
import type { PoolConfig } from "pg";
import "dotenv/config";

const { Pool } = pg;

type SslMode = "disable" | "require" | "verify";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Splits the connection string from its TLS settings.
 *
 * node-postgres lets `?sslmode=` inside the URL override the `ssl` option, and
 * newer versions treat sslmode=require as full certificate verification. That
 * breaks Supabase (whose pooler certificate chain is not in Node's trust
 * store). We strip it and decide TLS ourselves:
 *
 *   DATABASE_SSL=disable  -> plain TCP (default for localhost only)
 *   DATABASE_SSL=verify   -> encrypted + certificate verified (default for remote hosts).
 *                            Set DATABASE_CA_CERT to the provider's CA PEM (Supabase's CA is
 *                            not in Node's trust store).
 *   DATABASE_SSL=require  -> encrypted but certificate NOT verified. Explicit opt-out only
 *                            (also selected by ?sslmode=no-verify in the URL).
 */
export function buildPoolConfig(
  rawUrl: string,
  env: NodeJS.ProcessEnv = process.env
): PoolConfig {
  let host = "";
  let connectionString = rawUrl;
  let urlSslMode: string | null = null;

  try {
    const url = new URL(rawUrl);
    host = url.hostname;
    urlSslMode = url.searchParams.get("sslmode");
    url.searchParams.delete("sslmode");
    connectionString = url.toString();
  } catch {
    // Leave the string untouched; pg will report a clear parse error on connect.
  }

  const requested = (env.DATABASE_SSL ?? "").toLowerCase();
  let mode: SslMode;
  if (requested === "disable" || requested === "require" || requested === "verify") {
    mode = requested;
  } else if (urlSslMode === "disable") {
    mode = "disable";
  } else if (urlSslMode === "no-verify") {
    mode = "require";
  } else if (urlSslMode === "verify-full" || urlSslMode === "verify-ca") {
    mode = "verify";
  } else {
    mode = LOCAL_HOSTS.has(host) ? "disable" : "verify";
  }

  let ssl: PoolConfig["ssl"];
  if (mode === "disable") {
    ssl = false;
  } else if (mode === "verify") {
    const ca = env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
    ssl = ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: true };
  } else {
    ssl = { rejectUnauthorized: false };
  }

  // Serverless functions are short-lived and each instance holds its own pool,
  // so keep it small there to avoid exhausting the database's connection limit.
  const defaultMax = env.VERCEL ? 3 : 10;
  const max = Number(env.DATABASE_POOL_MAX) > 0 ? Number(env.DATABASE_POOL_MAX) : defaultMax;

  return {
    connectionString,
    ssl,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  };
}

// The pool is created even when DATABASE_URL is missing so the app can start and
// answer with a clear 503 (see server.ts) instead of crashing at import time.
export const pool = new Pool(buildPoolConfig(process.env.DATABASE_URL ?? ""));

pool.on("error", (error) => {
  console.error("Unexpected database connection error:", error);
});

/** Rolls back without letting a failed ROLLBACK hide the original error. */
export async function safeRollback(client: pg.PoolClient) {
  try {
    await client.query("ROLLBACK");
  } catch (error) {
    console.error("Rollback failed:", error);
  }
}

const CERT_ERROR_CODES = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED"
]);

/** Returns a setup hint when a database error is a TLS certificate problem. */
export function databaseErrorHint(error: unknown): string | null {
  const code = (error as { code?: string } | null)?.code;
  if (code && CERT_ERROR_CODES.has(code)) {
    return (
      "The database TLS certificate could not be verified. Set DATABASE_CA_CERT to your " +
      "provider's CA certificate (Supabase: Project Settings > Database > SSL Configuration), " +
      "or, only if you accept the risk, set DATABASE_SSL=require."
    );
  }
  if ((error as Error | null)?.message?.includes("does not support SSL")) {
    return "The database does not support TLS. For a local database set DATABASE_SSL=disable.";
  }
  return null;
}
