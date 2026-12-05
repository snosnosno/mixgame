import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Oracle cross-checks run tens of thousands of hands.
    testTimeout: 60_000,
  },
});
