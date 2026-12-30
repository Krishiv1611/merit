import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: { alias: { "server-only": here("./tests/stubs/server-only.ts"), "@": here("./") } },
  // `pnpm exam` runs the published exam instead of the unit tests.
  test: { include: process.env.EXAM ? ["exam/**/*.exam.ts"] : ["tests/**/*.test.ts"], testTimeout: process.env.EXAM ? 280_000 : 5000 },
});
