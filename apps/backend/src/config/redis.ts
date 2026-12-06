import "dotenv/config";
import { Redis } from "ioredis";

export const redis = new Redis(
  process.env.REDIS_URL || "redis://127.0.0.1:6379",
  {
    connectTimeout: 3000,
    commandTimeout: 3000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  }
);

redis.on("error", () => {
  console.error("Redis connection unavailable");
});
