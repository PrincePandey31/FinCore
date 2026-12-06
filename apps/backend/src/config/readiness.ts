export type Probe = () => Promise<unknown>;

export type Dependencies = {
  database: Probe;
  redis: Probe;
};

async function check(probe: Probe): Promise<"up" | "down"> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      Promise.resolve().then(probe),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Dependency timeout")),
          4000
        );
      }),
    ]);

    return "up";
  } catch {
    return "down";
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function checkReadiness(deps: Dependencies) {
  const [database, redis] = await Promise.all([
    check(deps.database),
    check(deps.redis),
  ]);

  const ready = database === "up" && redis === "up";

  return {
    status: ready ? "ready" : "not_ready",
    scope: "dependencies",
    dependencies: { database, redis },
  };
}
