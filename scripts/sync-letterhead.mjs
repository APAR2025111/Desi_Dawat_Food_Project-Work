import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "shared", "letterhead.js");
const targets = ["backend/src/letterhead.js", "frontend/src/letterhead.js"];
const expected = fs.readFileSync(source);
const check = process.argv.includes("--check");

let mismatch = false;
for (const target of targets) {
  const file = path.join(root, target);
  const current = fs.existsSync(file) ? fs.readFileSync(file) : null;
  if (current?.equals(expected)) continue;
  if (check) {
    console.error(`${target} differs from shared/letterhead.js. Run node scripts/sync-letterhead.mjs.`);
    mismatch = true;
  } else {
    fs.copyFileSync(source, file);
    console.log(`Updated ${target}`);
  }
}
if (mismatch) process.exitCode = 1;
