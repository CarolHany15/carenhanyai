import express from "express";
import { configureApp } from "./create-app.js";
import { pool, databaseErrorHint } from "./config/database.js";
import { env, getConfigProblems } from "./config/env.js";

// The entrypoint must import express and export the app itself for Vercel to detect it.
const app = configureApp(express());

async function startServer() {
  const problems = getConfigProblems();
  if (problems.length > 0) {
    console.error(`Cannot start: ${problems.join(" ")}`);
    process.exit(1);
  }

  try {
    await pool.query("SELECT 1");
  } catch (error) {
    console.error("Could not connect to PostgreSQL:", databaseErrorHint(error) ?? "", error);
    process.exit(1);
  }

  const server = app.listen(env.port, () => console.log(`DAHAB API running on port ${env.port}`));

  const shutdown = () => {
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

// On Vercel the exported app is invoked per request; everywhere else we listen.
if (process.env.VERCEL !== "1") {
  void startServer();
}

export = app;
