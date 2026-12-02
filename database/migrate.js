import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(root, "migrations");
const require = createRequire(path.join(root, "..", "backend", "package.json"));
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");
dotenv.config({ path: path.join(root, "..", "backend", ".env") });

const command = process.argv[2];
const option = process.argv[3];
const optionValue = process.argv[4];
const ledgerTable = "schema_migrations";
const ledgerDDL = `CREATE TABLE IF NOT EXISTS ${ledgerTable} (
  version CHAR(3) NOT NULL PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  checksum CHAR(64) NULL,
  record_type ENUM('applied', 'baseline') NOT NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_by VARCHAR(100) NOT NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;

function migrationFiles() {
  return fs.readdirSync(migrationsDir)
    .filter((name) => /^\d{3}_[\w-]+\.sql$/i.test(name))
    .sort()
    .map((filename) => ({
      version: filename.slice(0, 3),
      filename,
      content: fs.readFileSync(path.join(migrationsDir, filename), "utf8"),
    }));
}

function checksum(content) {
  return crypto.createHash("sha256").update(content).digest("hex");
}

function connectionOptions() {
  const ssl = process.env.DB_SSL === "true"
    ? {
        rejectUnauthorized: true,
        ...(process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA, "utf8") } : {}),
      }
    : undefined;
  return {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "desi_dawat_menu",
    multipleStatements: true,
    ...(ssl ? { ssl } : {}),
  };
}

async function ledgerExists(connection) {
  const [rows] = await connection.query(
    "SELECT COUNT(*) AS found FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
    [ledgerTable]
  );
  return Number(rows[0]?.found) > 0;
}

async function ensureLedger(connection) {
  await connection.query(ledgerDDL);
}

async function runPreflight(connection) {
  const file = path.join(root, "hostinger_preflight.sql");
  const source = fs.readFileSync(file, "utf8").replace(/^\s*--.*$/gm, "");
  const statements = source.split(";").map((statement) => statement.trim()).filter(Boolean);
  for (const statement of statements) {
    const [rows] = await connection.query(statement);
    if (rows[0]?.status) {
      const missing = rows.filter((row) => row.status === "MISSING");
      if (missing.length) {
        throw new Error(`Schema preflight has missing requirements: ${missing.map((row) => `${row.table_name}.${row.column_name || row.index_name || "table"}`).join(", ")}`);
      }
    }
  }
}

function recorder() {
  return String(process.env.USER || process.env.USERNAME || "operator").slice(0, 100);
}

async function showStatus(connection, files) {
  if (!(await ledgerExists(connection))) {
    console.log(`Database: ${process.env.DB_NAME || "desi_dawat_menu"}`);
    console.log(`No ${ledgerTable} table exists. ${files.length} migration files are untracked.`);
    console.log("Verify the existing schema and establish a reviewed baseline before applying future migrations.");
    return;
  }

  const [records] = await connection.query(`SELECT version, filename, checksum, record_type FROM ${ledgerTable} ORDER BY version`);
  const byVersion = new Map(records.map((record) => [record.version, record]));
  console.log(`Database: ${process.env.DB_NAME || "desi_dawat_menu"}`);
  for (const file of files) {
    const record = byVersion.get(file.version);
    if (!record) console.log(`${file.version}  PENDING  ${file.filename}`);
    else if (record.filename !== file.filename) console.log(`${file.version}  CONFLICT  ledger=${record.filename}; file=${file.filename}`);
    else if (record.record_type === "baseline") console.log(`${file.version}  BASELINED  ${file.filename}`);
    else if (record.checksum !== checksum(file.content)) console.log(`${file.version}  CHECKSUM MISMATCH  ${file.filename}`);
    else console.log(`${file.version}  APPLIED  ${file.filename}`);
    byVersion.delete(file.version);
  }
  for (const record of byVersion.values()) console.log(`${record.version}  ORPHANED  ${record.filename}`);
}

async function applyPending(connection, files) {
  if (!(await ledgerExists(connection))) {
    throw new Error("No migration ledger exists. Inspect the database and establish a verified baseline before applying pending migrations.");
  }
  const [records] = await connection.query(`SELECT version, filename, checksum, record_type FROM ${ledgerTable}`);
  const byVersion = new Map(records.map((record) => [record.version, record]));
  const knownVersions = new Set(files.map((file) => file.version));
  const orphaned = records.filter((record) => !knownVersions.has(record.version));
  if (orphaned.length) throw new Error(`Ledger contains unknown migration versions: ${orphaned.map((record) => record.version).join(", ")}`);

  for (const file of files) {
    const record = byVersion.get(file.version);
    if (record) {
      if (record.filename !== file.filename) throw new Error(`Migration ${file.version} filename differs from the ledger.`);
      if (record.record_type === "applied" && record.checksum !== checksum(file.content)) {
        throw new Error(`Migration ${file.version} has changed since it was applied. Restore the recorded file or create a new migration.`);
      }
      continue;
    }

    console.log(`Applying ${file.filename}...`);
    try {
      await connection.query(file.content);
      await connection.execute(
        `INSERT INTO ${ledgerTable} (version, filename, checksum, record_type, recorded_by) VALUES (?, ?, ?, 'applied', ?)`,
        [file.version, file.filename, checksum(file.content), recorder()]
      );
      console.log(`Recorded ${file.version}.`);
    } catch (error) {
      throw new Error(`${file.filename} failed and was not recorded. MySQL may have committed earlier DDL statements; inspect the schema before retrying. ${error.message}`);
    }
  }
  console.log("All migrations are recorded.");
}

async function baselineExisting(connection, files) {
  if (option !== "--through" || !/^\d{3}$/.test(optionValue || "")) {
    throw new Error("Usage: node database/migrate.js baseline --through 026 --confirm-baseline=026");
  }
  const through = optionValue;
  const confirmation = process.argv.find((arg) => arg.startsWith("--confirm-baseline="))?.split("=")[1];
  if (confirmation !== through) throw new Error(`Pass --confirm-baseline=${through} to record the existing database through migration ${through}.`);
  const targetFiles = files.filter((file) => file.version <= through);
  if (!targetFiles.length || targetFiles.at(-1)?.version !== through) throw new Error(`No migration file exists at version ${through}.`);
  if (!(await ledgerExists(connection))) await ensureLedger(connection);
  const [existing] = await connection.query(`SELECT COUNT(*) AS total FROM ${ledgerTable}`);
  if (Number(existing[0]?.total) > 0) throw new Error("The migration ledger is not empty; baseline can only initialize an empty ledger.");

  await runPreflight(connection);
  console.log(`Local schema preflight passed. Recording ${targetFiles.length} existing migrations through ${through} as BASELINE entries; no migration SQL will be executed.`);
  await connection.beginTransaction();
  try {
    for (const file of targetFiles) {
      await connection.execute(
        `INSERT INTO ${ledgerTable} (version, filename, checksum, record_type, recorded_by) VALUES (?, ?, NULL, 'baseline', ?)`,
        [file.version, file.filename, recorder()]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  }
  console.log(`Recorded baseline 001–${through}. Future migrations will be checksum-tracked when applied.`);
}

if (!["status", "preflight", "apply", "baseline"].includes(command)) {
  console.log("Commands: status | preflight | apply | baseline --through NNN --confirm-baseline=NNN");
  process.exitCode = 2;
} else {
  let connection;
  let migrationLock = false;
  try {
    connection = await mysql.createConnection(connectionOptions());
    if (command !== "status") {
      const [rows] = await connection.query("SELECT GET_LOCK('desi_dawat_schema_migrations', 0) AS acquired");
      if (Number(rows[0]?.acquired) !== 1) throw new Error("Another migration operation is already running for this database.");
      migrationLock = true;
    }
    const files = migrationFiles();
    if (command === "status") await showStatus(connection, files);
    if (command === "preflight") {
      await runPreflight(connection);
      console.log(`Schema preflight passed for ${process.env.DB_NAME || "desi_dawat_menu"}.`);
    }
    if (command === "apply") await applyPending(connection, files);
    if (command === "baseline") await baselineExisting(connection, files);
  } catch (error) {
    console.error(`Migration ${command} failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (connection) {
      if (migrationLock) await connection.query("SELECT RELEASE_LOCK('desi_dawat_schema_migrations')").catch(() => {});
      await connection.end();
    }
  }
}
