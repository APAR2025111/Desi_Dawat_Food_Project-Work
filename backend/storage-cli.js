import dotenv from "dotenv";
import path from "node:path";
import { initializeStorage, backendRoot } from "./src/storage.js";
import { backupStorage, restoreStorage, verifyStorageSnapshot } from "./src/storageBackup.js";
dotenv.config({ path: path.join(backendRoot, ".env") });
const [command, first, second] = process.argv.slice(2);
try {
  if (command === "check") {
    const paths = initializeStorage();
    console.log("Storage paths are separate, readable and writable.");
    console.log(`Uploads: ${paths.uploads}\nPrivate documents: ${paths.documents}`);
  } else if (command === "backup" && first) {
    const result = backupStorage(initializeStorage(), path.resolve(first));
    console.log(`Verified file backup: ${result.files.length} files. Treat this snapshot as private.`);
  } else if (command === "verify" && first) {
    console.log(`Verified ${verifyStorageSnapshot(path.resolve(first)).files.length} files.`);
  } else if (command === "restore" && first && second) {
    console.log(`Restored and verified ${restoreStorage(path.resolve(first), path.resolve(second)).files.length} files into the empty destination.`);
  } else throw new Error("Usage: node storage-cli.js check | backup <empty-directory> | verify <snapshot> | restore <snapshot> <empty-directory>");
} catch (error) { console.error(error.message); process.exitCode = 1; }
