import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { storagePaths, storageConfigErrors, initializeStorage, backendRoot, inside } from "./storage.js";
import { backupStorage, restoreStorage, verifyStorageSnapshot } from "./storageBackup.js";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "desidawat-storage-test-"));
  t.after(() => {
    assert.ok(inside(os.tmpdir(), root) && path.basename(root).startsWith("desidawat-storage-test-"));
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}
test("storage defaults are independent of the working directory", () => {
  assert.equal(storagePaths({}).uploads, path.join(backendRoot, "uploads"));
  assert.equal(storagePaths({}).documents, path.join(backendRoot, "private-documents"));
});
test("production refuses release-local storage and private/public overlap", t => {
  const root = fixture(t);
  const env = { NODE_ENV: "production", APP_RELEASE_DIR: path.join(root, "release"), UPLOAD_DIR: path.join(root, "data/uploads"), DOCUMENT_STORAGE_DIR: path.join(root, "data/documents") };
  assert.deepEqual(storageConfigErrors(env), []);
  assert.ok(storageConfigErrors({ ...env, UPLOAD_DIR: path.join(root, "release/uploads") }).some(x => x.includes("outside APP_RELEASE_DIR")));
  assert.ok(storageConfigErrors({ ...env, DOCUMENT_STORAGE_DIR: path.join(root, "data/uploads/private") }).some(x => x.includes("non-overlapping")));
  assert.ok(storageConfigErrors({ ...env, DOCUMENT_STORAGE_DIR: path.resolve(backendRoot, "../frontend/public/private") }).some(x => x.includes("frontend/public")));
});
test("storage detects overlap through directory links", t => {
  const root = fixture(t); fs.mkdirSync(path.join(root, "public"));
  try { fs.symlinkSync(path.join(root, "public"), path.join(root, "alias"), process.platform === "win32" ? "junction" : "dir"); }
  catch (error) { if (["EPERM", "EACCES"].includes(error.code)) { t.skip("Directory link permission unavailable"); return; } throw error; }
  assert.ok(storageConfigErrors({ UPLOAD_DIR: path.join(root, "public"), DOCUMENT_STORAGE_DIR: path.join(root, "alias/private") }).some(x => x.includes("non-overlapping")));
});
test("file snapshots restore all bytes, nested files, and empty storage directories", t => {
  const root = fixture(t);
  const paths = initializeStorage({ UPLOAD_DIR: path.join(root, "active/uploads"), DOCUMENT_STORAGE_DIR: path.join(root, "active/documents") });
  fs.mkdirSync(path.join(paths.uploads, "nested"));
  fs.writeFileSync(path.join(paths.uploads, "nested/photo.png"), Buffer.from([0, 1, 200, 255]));
  fs.writeFileSync(path.join(paths.documents, "record.txt"), "private content");
  const snapshot = path.join(root, "snapshot"), restored = path.join(root, "restored");
  assert.equal(backupStorage(paths, snapshot).files.length, 2);
  assert.equal(restoreStorage(snapshot, restored).files.length, 2);
  assert.deepEqual(fs.readFileSync(path.join(restored, "uploads/nested/photo.png")), Buffer.from([0, 1, 200, 255]));
  assert.equal(fs.readFileSync(path.join(restored, "documents/record.txt"), "utf8"), "private content");
  assert.throws(() => restoreStorage(snapshot, restored), /empty/);
  assert.throws(() => backupStorage(paths, path.join(paths.uploads, "backup")), /separate/);
});
test("snapshot verification rejects corruption and unexpected files before restore", t => {
  const root = fixture(t);
  const paths = initializeStorage({ UPLOAD_DIR: path.join(root, "active/uploads"), DOCUMENT_STORAGE_DIR: path.join(root, "active/documents") });
  fs.writeFileSync(path.join(paths.documents, "record.txt"), "original");
  const snapshot = path.join(root, "snapshot"); backupStorage(paths, snapshot);
  fs.writeFileSync(path.join(snapshot, "documents/record.txt"), "modified");
  assert.throws(() => restoreStorage(snapshot, path.join(root, "restore")), /integrity/);
  fs.writeFileSync(path.join(snapshot, "documents/record.txt"), "original");
  fs.writeFileSync(path.join(snapshot, "unexpected.txt"), "extra");
  assert.throws(() => verifyStorageSnapshot(snapshot), /unexpected/);
});
test("restore rejects a manifest path that escapes the snapshot", t => {
  const root = fixture(t), snapshot = path.join(root, "snapshot"); fs.mkdirSync(snapshot);
  fs.writeFileSync(path.join(snapshot, "manifest.json"), JSON.stringify({ version: 1, files: [{ path: "uploads/../../outside", bytes: 0, sha256: "x" }] }));
  assert.throws(() => restoreStorage(snapshot, path.join(root, "restore")), /escapes/);
  assert.equal(fs.existsSync(path.join(root, "restore")), false);
});
