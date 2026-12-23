import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Tests never talk to a real service: storage is the in-memory fake in
    // tests/helpers/fake-redis.ts, and these names are cleared before each test.
    unstubEnvs: true,
    unstubGlobals: true,
    restoreMocks: true,
  },
});
