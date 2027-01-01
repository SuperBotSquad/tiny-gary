import { TEST_ENV } from "./env";

// Runs in every worker before the test file is imported, so Prisma/env pick up the test configuration.
for (const [k, v] of Object.entries(TEST_ENV)) {
  if (k === "NODE_ENV") continue;
  process.env[k] = v;
}
