import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import cors from "cors";
import { randomUUID } from "node:crypto";
import {
  checkReadiness,
  type Dependencies,
} from "./config/readiness.js";

const unavailable = async () => {
  throw new Error("Dependency not configured");
};

export function createApp(
  deps: Dependencies = {
    database: unavailable,
    redis: unavailable,
  },
  identityRouter?: import("express").Router
) {
  const app = express();

  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Request-ID", randomUUID());
    next();
  });

  app.use(
    helmet(),
    cors({
      origin:
        process.env.FRONTEND_ORIGIN ??
        "http://localhost:3000",
    }),
    express.json({ limit: "64kb" })
  );

  app.get("/health", (_req, res) => {
    res.json({
      status: "healthy",
      service: "fincore-api",
      mode: "simulation",
    });
  });

  app.get("/ready", async (_req, res) => {
    const result = await checkReadiness(deps);

    res.status(
      result.status === "ready" ? 200 : 503
    ).json(result);
  });

  app.get("/api/v1", (_req, res) => {
    res.json({
      success: true,
      data: {
        name: "FinCore",
        version: "0.2.0",
        mode: "simulation",
        phase: 2,
      },
    });
  });

  if (identityRouter) app.use("/api/v1", identityRouter);
  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
      },
      requestId: res.getHeader("X-Request-ID"),
    });
  });

  const errors: ErrorRequestHandler = (
    err, _req, res, _next
  ) => {
    const status =
      err.status === 400
        ? 400
        : err.status === 413
          ? 413
          : 500;

    res.status(status).json({
      success: false,
      error: {
        code:
          status === 400
            ? "INVALID_JSON"
            : status === 413
              ? "PAYLOAD_TOO_LARGE"
              : "INTERNAL_ERROR",
        message:
          status === 400
            ? "Invalid JSON"
            : status === 413
              ? "Payload too large"
              : "Unexpected server error",
      },
      requestId: res.getHeader("X-Request-ID"),
    });
  };

  app.use(errors);

  return app;
}

export const app = createApp();
