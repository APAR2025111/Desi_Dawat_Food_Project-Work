import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { inside, physicalPath } from "./storage.js";

const digest = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
function filesIn(root, relative = "") {
  if (!fs.statSync(root).isDirectory()) throw new Error("Storage source must be a directory");
  const files = [];
  for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Storage snapshots do not follow symbolic links");
    if (entry.isDirectory()) files.push(...filesIn(root, name));
    else if (entry.isFile()) files.push(name);
    else throw new Error("Unsupported storage entry");
  }
  return files;
}
function emptyTarget(target) {
  if (fs.existsSync(target) && fs.readdirSync(target).length) throw new Error("Destination must be empty; existing files will not be overwritten");
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
}
function safeFile(root, relative) {
  if (typeof relative !== "string" || !relative || relative.includes("\\") || relative.includes(":")) throw new Error("Invalid snapshot filename");
  const resolved = path.resolve(root, relative);
  if (!inside(root, resolved) || resolved === root || !inside(physicalPath(root), physicalPath(resolved))) throw new Error("Snapshot filename escapes its directory");
  return resolved;
}
export function backupStorage(paths, destination) {
  const target = physicalPath(destination);
  for (const source of Object.values(paths)) {
    if (inside(physicalPath(source), target) || inside(target, physicalPath(source))) throw new Error("Snapshot must be separate from active storage");
  }
  emptyTarget(target);
  const manifest = { version: 1, created_at: new Date().toISOString(), files: [] };
  for (const kind of ["uploads", "documents"]) {
    fs.mkdirSync(path.join(target, kind), { mode: 0o700 });
    for (const relative of filesIn(paths[kind])) {
      const source = path.join(paths[kind], relative);
      const filename = `${kind}/${relative.split(path.sep).join("/")}`;
      const output = safeFile(target, filename);
      const hash = digest(source);
      fs.mkdirSync(path.dirname(output), { recursive: true, mode: 0o700 });
      fs.copyFileSync(source, output, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(output, 0o600);
      if (digest(output) !== hash || digest(source) !== hash) throw new Error("A file changed during backup; retry with uploads paused");
      manifest.files.push({ path: filename, bytes: fs.statSync(output).size, sha256: hash });
    }
  }
  fs.writeFileSync(path.join(target, "manifest.json"), JSON.stringify(manifest, null, 2), { flag: "wx", mode: 0o600 });
  verifyStorageSnapshot(target);
  return manifest;
}
export function verifyStorageSnapshot(snapshot) {
  const root = physicalPath(snapshot);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  if (manifest.version !== 1 || !Array.isArray(manifest.files)) throw new Error("Unsupported snapshot manifest");
  const expected = new Set(["manifest.json"]);
  for (const entry of manifest.files) {
    if (!/^(uploads|documents)\//.test(entry.path) || expected.has(entry.path)) throw new Error("Invalid or duplicate manifest entry");
    const file = safeFile(root, entry.path);
    if (fs.lstatSync(file).isSymbolicLink() || fs.statSync(file).size !== entry.bytes || digest(file) !== entry.sha256) throw new Error("Snapshot integrity check failed");
    expected.add(entry.path);
  }
  const actual = filesIn(root).map(x => x.split(path.sep).join("/"));
  if (actual.length !== expected.size || actual.some(x => !expected.has(x))) throw new Error("Snapshot has unexpected or missing files");
  return manifest;
}
export function restoreStorage(snapshot, destination) {
  const manifest = verifyStorageSnapshot(snapshot);
  const source = physicalPath(snapshot), target = physicalPath(destination);
  if (inside(source, target) || inside(target, source)) throw new Error("Restore destination must be separate from snapshot");
  emptyTarget(target);
  for (const kind of ["uploads", "documents"]) fs.mkdirSync(path.join(target, kind), { mode: 0o700 });
  for (const entry of manifest.files) {
    const output = safeFile(target, entry.path);
    fs.mkdirSync(path.dirname(output), { recursive: true, mode: 0o700 });
    fs.copyFileSync(safeFile(source, entry.path), output, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(output, 0o600);
    if (digest(output) !== entry.sha256) throw new Error("Restored file integrity check failed");
  }
  return manifest;
}
