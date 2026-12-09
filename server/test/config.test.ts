import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPoolConfig, databaseErrorHint } from "../src/config/database.js";

const noEnv = {} as NodeJS.ProcessEnv;
const withEnv = (vars: Record<string, string>) => vars as NodeJS.ProcessEnv;

test("localhost databases default to no TLS", () => {
  assert.equal(buildPoolConfig("postgresql://u:p@localhost:5432/db", noEnv).ssl, false);
  assert.equal(buildPoolConfig("postgresql://u:p@127.0.0.1/db", noEnv).ssl, false);
});

test("remote databases default to verified TLS", () => {
  const cfg = buildPoolConfig("postgresql://u:p@aws-0.pooler.supabase.com:6543/postgres", noEnv);
  assert.deepEqual(cfg.ssl, { rejectUnauthorized: true });
});

test("DATABASE_CA_CERT is used for verification (escaped newlines supported)", () => {
  const cfg = buildPoolConfig(
    "postgresql://u:p@db.example.com/x",
    withEnv({ DATABASE_CA_CERT: "-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----" })
  );
  assert.deepEqual(cfg.ssl, {
    ca: "-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----",
    rejectUnauthorized: true
  });
});

test("DATABASE_SSL=require is an explicit opt-out of verification", () => {
  const cfg = buildPoolConfig("postgresql://u:p@db.example.com/x", withEnv({ DATABASE_SSL: "require" }));
  assert.deepEqual(cfg.ssl, { rejectUnauthorized: false });
});

test("sslmode in the URL is stripped so it cannot override the ssl option", () => {
  const cfg = buildPoolConfig(
    "postgresql://u:p@db.example.com/x?sslmode=require&application_name=a",
    withEnv({ DATABASE_SSL: "verify" })
  );
  assert.ok(!cfg.connectionString?.includes("sslmode"));
  assert.ok(cfg.connectionString?.includes("application_name=a"));
});

test("pool is small on Vercel and configurable", () => {
  assert.equal(buildPoolConfig("postgresql://u@h/x", withEnv({ VERCEL: "1" })).max, 3);
  assert.equal(buildPoolConfig("postgresql://u@h/x", withEnv({ DATABASE_POOL_MAX: "7" })).max, 7);
  assert.equal(buildPoolConfig("postgresql://u@h/x", noEnv).max, 10);
});

test("certificate errors produce an actionable hint", () => {
  assert.match(databaseErrorHint({ code: "SELF_SIGNED_CERT_IN_CHAIN" }) ?? "", /DATABASE_CA_CERT/);
  assert.match(
    databaseErrorHint(new Error("The server does not support SSL connections")) ?? "",
    /DATABASE_SSL=disable/
  );
  assert.equal(databaseErrorHint(new Error("boom")), null);
});

test("sslmode=no-verify in the URL is honoured as an explicit opt-out", () => {
  const cfg = buildPoolConfig("postgresql://u:p@db.example.com/x?sslmode=no-verify", noEnv);
  assert.deepEqual(cfg.ssl, { rejectUnauthorized: false });
});
