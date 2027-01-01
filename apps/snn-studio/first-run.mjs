// Creates the local .env on a fresh install, from .env.example, with a random session secret.
// Does nothing if .env already exists. Run by run.bat and by the agent's local_apps skill.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (existsSync(".env")) {
  process.exit(0);
}
const secret = randomBytes(32).toString("base64");
const text = readFileSync(".env.example", "utf8").replace('AUTH_SECRET=""', `AUTH_SECRET="${secret}"`);
writeFileSync(".env", text);
console.log("Created .env with local defaults.");
