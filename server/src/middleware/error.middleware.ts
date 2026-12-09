import type { Request, Response, NextFunction } from "express";
import { databaseErrorHint } from "../config/database.js";

export function notFound(_req: Request, res: Response) {
  return res.status(404).json({ message: "API route not found." });
}

interface HttpLikeError {
  status?: number;
  statusCode?: number;
  type?: string;
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  const { status, statusCode, type } = (error ?? {}) as HttpLikeError;
  const code = status ?? statusCode;

  // Errors raised by the body parser are the client's fault, not ours.
  if (type === "entity.parse.failed") {
    return res.status(400).json({ message: "The request body is not valid JSON." });
  }
  if (type === "entity.too.large" || code === 413) {
    return res.status(413).json({ message: "The request is too large." });
  }

  // Any other 4xx raised by the body parser (bad charset/encoding, aborted request, ...).
  if (type && code !== undefined && code >= 400 && code < 500) {
    return res.status(code).json({ message: "The request could not be processed." });
  }

  console.error("Unhandled server error:", databaseErrorHint(error) ?? "", error);
  if (res.headersSent) return;
  return res.status(500).json({ message: "An unexpected server error occurred." });
}
