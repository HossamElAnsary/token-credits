import { defineConfig } from "vitest/config";

// Kept apart from vite.config.ts on purpose: the tests cover plain modules
// and never load the React Router plugin.
export default defineConfig({
  test: {
    environment: "node",
    include: ["app/**/*.test.ts"],
  },
});
