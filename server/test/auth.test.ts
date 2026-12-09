import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// Integration tests need a database with database/schema.sql applied.
const testDb = process.env.TEST_DATABASE_URL;
const skip = testDb ? false : "TEST_DATABASE_URL is not set";

const email = `auth-test-${Date.now()}@example.com`;
const password = "correct-horse-1";

let server: Server;
let base = "";
let pool: typeof import("../src/config/database.js").pool;

before(async () => {
  if (!testDb) return;
  process.env.DATABASE_URL = testDb;
  process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123";
  process.env.NODE_ENV = "test";
  const { createApp } = await import("../src/create-app.js");
  ({ pool } = await import("../src/config/database.js"));
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (!testDb) return;
  await pool.query("DELETE FROM public.customers WHERE email LIKE 'auth-test-%@example.com'");
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body)
  });

const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];

test("register rejects a short password with a specific message", { skip }, async () => {
  const res = await post("/api/auth/register", { fullName: "Test User", email, password: "short" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).message, "Password must be at least 10 characters.");
});

test("register rejects an invalid email with a specific message", { skip }, async () => {
  const res = await post("/api/auth/register", { fullName: "Test User", email: "nope", password });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).message, "Please enter a valid email address.");
});

test("register, session, duplicate, login, logout", { skip }, async () => {
  const reg = await post("/api/auth/register", {
    fullName: "Test User",
    email: email.toUpperCase(),
    password,
    phone: ""
  });
  assert.equal(reg.status, 201);
  const body = await reg.json();
  assert.equal(body.user.email, email);
  assert.equal(body.user.role, "customer");
  const cookie = cookieOf(reg);
  assert.ok(cookie.startsWith("dahab_session="));
  assert.match(reg.headers.get("set-cookie") ?? "", /HttpOnly/i);

  const me = await fetch(base + "/api/auth/me", { headers: { cookie } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, email);

  const stored = await pool.query("SELECT phone FROM public.customers WHERE email = $1", [email]);
  assert.equal(stored.rows[0].phone, null, "empty phone is stored as NULL");

  const dup = await post("/api/auth/register", { fullName: "Test User", email, password });
  assert.equal(dup.status, 409);

  const bad = await post("/api/auth/login", { email, password: "wrong-password" });
  assert.equal(bad.status, 401);
  const unknown = await post("/api/auth/login", { email: "nobody@example.com", password });
  assert.equal(unknown.status, 401);
  assert.equal((await unknown.json()).message, (await bad.json()).message);

  const ok = await post("/api/auth/login", { email: email.toUpperCase(), password });
  assert.equal(ok.status, 200);

  const out = await post("/api/auth/logout", {});
  assert.equal(out.status, 200);
  assert.match(out.headers.get("set-cookie") ?? "", /Expires=Thu, 01 Jan 1970/);
});

test("protected routes need a session", { skip }, async () => {
  assert.equal((await fetch(base + "/api/auth/me")).status, 401);
  assert.equal((await fetch(base + "/api/sessions")).status, 401);
});

test("malformed JSON is a 400, not a 500", { skip }, async () => {
  const res = await post("/api/auth/login", "{not json");
  assert.equal(res.status, 400);
});

test("cross-site POSTs are rejected, same-origin allowed", { skip }, async () => {
  const evil = await post("/api/auth/login", { email, password }, { Origin: "https://evil.example" });
  assert.equal(evil.status, 403);
  const same = await post("/api/auth/login", { email, password }, { Origin: base });
  assert.equal(same.status, 200);
  const proxied = await post(
    "/api/auth/login",
    { email, password },
    { Origin: "https://app.example.com", "X-Forwarded-Host": "app.example.com" }
  );
  assert.equal(proxied.status, 200);
});

test("readiness reports a reachable database", { skip }, async () => {
  const res = await fetch(base + "/api/health/ready");
  assert.equal(res.status, 200);
});

test("login is rate limited per email, including successful attempts", { skip }, async () => {
  const target = `auth-test-limit-${Date.now()}@example.com`;
  await post("/api/auth/register", { fullName: "Limit User", email: target, password });
  const statuses: number[] = [];
  for (let i = 0; i < 12; i += 1) {
    // Alternate good and bad passwords: successes must not reset the counter.
    const res = await post("/api/auth/login", { email: target, password: i % 2 ? password : "wrong-pass" });
    statuses.push(res.status);
  }
  assert.ok(statuses.includes(429), `expected a 429 in ${statuses.join(",")}`);
});
