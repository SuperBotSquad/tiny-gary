import path from "node:path";

export const TEST_ROOT = path.resolve(process.cwd(), "tests", ".tmp");
export const TEST_DB_PATH = path.join(TEST_ROOT, "test.db");
export const TEST_STORAGE = path.join(TEST_ROOT, "storage");
export const FIXTURES = path.join(TEST_ROOT, "fixtures");
export const AGENT_KEY = "test-agent-key-0123456789";

export const TEST_ENV: Record<string, string> = {
  NODE_ENV: "test",
  DATABASE_URL: `file:${TEST_DB_PATH.replace(/\\/g, "/")}?connection_limit=1&busy_timeout=15000`,
  STORAGE_DIR: TEST_STORAGE,
  AGENT_API_KEYS: AGENT_KEY,
  AUTH_SECRET: "test-secret-not-used",
  IMPORT_ALLOWED_ROOTS: TEST_ROOT,
  PUBLIC_BASE_URL: "http://127.0.0.1:3100",
};
