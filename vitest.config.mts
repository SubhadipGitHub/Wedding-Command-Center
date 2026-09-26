import { defineConfig } from "vitest/config";

// Unit tests for the pure modules in lib/ — the counting, parsing and roster
// rules the README describes. Scoped to lib/ explicitly: the default pattern
// would also wander into any leftover node_modules_trash_*/ folder and run
// Next's own test files.
export default defineConfig({
  test: {
    include: ["lib/**/*.test.ts"],
    environment: "node",
  },
});
