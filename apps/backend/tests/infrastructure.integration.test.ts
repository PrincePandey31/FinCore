import "dotenv/config";

import {
  describe,
  it,
  expect,
  afterAll,
} from "vitest";

import { randomUUID } from "node:crypto";
import request from "supertest";
import { prisma } from "../src/config/database.js";
import { redis } from "../src/config/redis.js";
import { createApp } from "../src/app.js";

describe("FinCore infrastructure", () => {
  it("verifies database transaction rollback", async () => {
    const id = randomUUID();

    await expect(
      prisma.$transaction(async tx => {
        await tx.infrastructureProbe.create({
          data: { id },
        });

        throw new Error("ROLLBACK_TEST");
      })
    ).rejects.toThrow("ROLLBACK_TEST");

    const record =
      await prisma.infrastructureProbe.findUnique({
        where: { id },
      });

    expect(record).toBeNull();
  });

  it("verifies Redis storage and expiry", async () => {
    const key = `fincore:test:${randomUUID()}`;

    try {
      await redis.set(key, "working", "EX", 30);

      expect(await redis.get(key)).toBe("working");
      expect(await redis.ttl(key)).toBeGreaterThan(0);
    } finally {
      await redis.del(key);
    }
  });

  it("verifies real infrastructure readiness", async () => {
    const app = createApp({
      database: () => prisma.$queryRaw`SELECT 1`,
      redis: () => redis.ping(),
    });

    const res = await request(app).get("/ready");

    expect(res.status).toBe(200);
    expect(res.body.dependencies).toEqual({
      database: "up",
      redis: "up",
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });
});
