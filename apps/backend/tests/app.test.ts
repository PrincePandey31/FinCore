import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const up = async () => "OK";

const down = async () => {
  throw new Error("Dependency unavailable");
};

describe("FinCore Phase 2 API", () => {
  const app = createApp({
    database: up,
    redis: up,
  });

  it("returns healthy status", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("healthy");
    expect(res.headers["x-request-id"]).toBeDefined();
  });

  it("returns ready when dependencies are available", async () => {
    const res = await request(app).get("/ready");
    expect(res.status).toBe(200);
    expect(res.body.dependencies).toEqual({
      database: "up",
      redis: "up",
    });
  });

  it("returns 503 when database is unavailable", async () => {
    const api = createApp({
      database: down,
      redis: up,
    });

    const res = await request(api).get("/ready");

    expect(res.status).toBe(503);
    expect(res.body.dependencies.database).toBe("down");
  });

  it("returns 503 when Redis is unavailable", async () => {
    const api = createApp({
      database: up,
      redis: down,
    });

    const res = await request(api).get("/ready");

    expect(res.status).toBe(503);
    expect(res.body.dependencies.redis).toBe("down");
  });

  it("returns Phase 2 API version", async () => {
    const res = await request(app).get("/api/v1");

    expect(res.status).toBe(200);
    expect(res.body.data.phase).toBe(2);
    expect(res.body.data.version).toBe("0.2.0");
  });

  it("handles unknown routes", async () => {
    const res = await request(app).get("/unknown");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("handles invalid JSON", async () => {
    const res = await request(app)
      .post("/api/v1")
      .set("Content-Type", "application/json")
      .send('{"invalid":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });
});
