import { listenHost } from './config/container-mode.js';
import { createIdentityRouter } from "./modules/identity/routes.js";
import { loadIdentityConfig } from "./modules/identity/crypto.js";
import "dotenv/config";

import { createApp } from "./app.js";
import { prisma } from "./config/database.js";
import { redis } from "./config/redis.js";

const app = createApp({
  database: () => prisma.$queryRaw`SELECT 1`,
  redis: () => redis.ping(),
}, createIdentityRouter(prisma, loadIdentityConfig()));

const port = Number(process.env.PORT ?? 5000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Invalid PORT");
}

const server = app.listen(port, listenHost(), () => {
  console.log(JSON.stringify({
    event: "started",
    service: "fincore-api",
    port,
  }));
});

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log("FinCore graceful shutdown started");

  const deadline = setTimeout(
    () => process.exit(1),
    10000
  );

  deadline.unref();

  server.close(async () => {
    const results = await Promise.allSettled([
      prisma.$disconnect(),
      Promise.resolve().then(() => redis.disconnect()),
    ]);

    clearTimeout(deadline);

    process.exit(
      results.some(r => r.status === "rejected") ? 1 : 0
    );
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
