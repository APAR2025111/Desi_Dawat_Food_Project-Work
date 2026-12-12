import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const inside = (parent, child) => {
  const relative = path.relative(parent, child);
  return !relative || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
};
// Resolve existing ancestors too, so symlinks cannot make private storage public.
export function physicalPath(value) {
  let current = path.resolve(value);
  const tail = [];
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) break;
    tail.unshift(path.basename(current)); current = parent;
  }
  return path.join(fs.realpathSync(current), ...tail);
}
export function storagePaths(env = process.env) {
  return {
    uploads: path.resolve(env.UPLOAD_DIR || path.join(backendRoot, "uploads")),
    documents: path.resolve(env.DOCUMENT_STORAGE_DIR || path.join(backendRoot, "private-documents")),
  };
}
export function storageConfigErrors(env = process.env) {
  const errors = [];
  const paths = storagePaths(env);
  const uploads = physicalPath(paths.uploads), documents = physicalPath(paths.documents);
  if (inside(uploads, documents) || inside(documents, uploads)) errors.push("Upload and private document directories must be separate, non-overlapping paths");
  const frontendPublic = physicalPath(path.join(backendRoot, "..", "frontend", "public"));
  if (inside(frontendPublic, documents)) errors.push("Private documents must not be stored in frontend/public");
  if (env.NODE_ENV === "production") {
    if (env.APP_RELEASE_DIR && !path.isAbsolute(env.APP_RELEASE_DIR)) errors.push("APP_RELEASE_DIR must be absolute");
    const release = physicalPath(env.APP_RELEASE_DIR || backendRoot);
    for (const [key, value] of [["UPLOAD_DIR", paths.uploads], ["DOCUMENT_STORAGE_DIR", paths.documents]]) {
      if (!env[key] || !path.isAbsolute(env[key])) errors.push(`${key} must be an absolute persistent path`);
      if (inside(release, physicalPath(value))) errors.push(`${key} must be outside APP_RELEASE_DIR (the deployed application directory)`);
    }
  }
  return errors;
}
export function initializeStorage(env = process.env) {
  const errors = storageConfigErrors(env);
  if (errors.length) throw new Error(errors.join("; "));
  const paths = storagePaths(env);
  for (const [kind, directory] of Object.entries(paths)) {
    fs.mkdirSync(directory, { recursive: true, mode: kind === "documents" ? 0o700 : 0o755 });
    fs.accessSync(directory, fs.constants.R_OK | fs.constants.W_OK);
    if (!fs.statSync(directory).isDirectory()) throw new Error(`${kind} storage must be a directory`);
  }
  return paths;
}
