import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { once } from "node:events";
import { createGzip, gunzipSync } from "node:zlib";
import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(root, "..", "backend", "package.json"));
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");
const mysqlText = require("mysql2");
dotenv.config({ path: path.join(root, "..", "backend", ".env") });

const database = process.env.DB_NAME || "desi_dawat_menu";
const host = (process.env.DB_HOST || "localhost").toLowerCase();
const backupsDir = path.join(root, "backups");
const now = new Date();
const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const stem = `${database}_${stamp}`;
const backupPath = path.join(backupsDir, `${stem}.sql.gz`);
const manifestPath = path.join(backupsDir, `${stem}.manifest.json`);
const restoreDatabase = `desi_dawat_restore_verify_${stamp.replace(/\D/g, "").slice(0, 14)}_${crypto.randomBytes(3).toString("hex")}`;

function quoteIdentifier(identifier) {
  return `\`${String(identifier).replaceAll("`", "``")}\``;
}

function sqlValue(value) {
  if (value === null || value === undefined) return "NULL";
  if (Buffer.isBuffer(value)) return `X'${value.toString("hex")}'`;
  return mysqlText.escape(value);
}

function stableValue(value) {
  if (Buffer.isBuffer(value)) return { bufferHex: value.toString("hex") };
  if (value instanceof Date) return { dateIso: value.toISOString() };
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

function stableRow(row) {
  return JSON.stringify(Object.values(row).map(stableValue));
}

function digestFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

async function writeGzipFile(filePath, chunks) {
  const gzip = createGzip({ level: 6 });
  const output = createWriteStream(filePath, { flags: "wx", mode: 0o600 });
  let opened = false;
  output.once("open", () => { opened = true; });
  gzip.pipe(output);
  const completion = finished(output);
  try {
    for (const chunk of chunks) {
      if (!gzip.write(chunk)) await once(gzip, "drain");
    }
    gzip.end();
    await completion;
  } catch (error) {
    gzip.destroy(error);
    output.destroy(error);
    await completion.catch(() => {});
    if (opened) fs.rmSync(filePath, { force: true });
    throw error;
  }
}

async function orderTablesByForeignKeys(connection, tables) {
  const [constraints] = await connection.query(
    "SELECT table_name AS tableName, referenced_table_name AS referencedTableName FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL"
  );
  const names = tables.map((row) => row.tableName);
  const nameSet = new Set(names);
  const dependencies = new Map(names.map((name) => [name, new Set()]));
  for (const constraint of constraints) {
    if (constraint.tableName !== constraint.referencedTableName && nameSet.has(constraint.referencedTableName)) {
      dependencies.get(constraint.tableName).add(constraint.referencedTableName);
    }
  }
  const ordered = [];
  const remaining = new Set(names);
  while (remaining.size) {
    const ready = [...remaining].filter((name) => [...dependencies.get(name)].every((dependency) => !remaining.has(dependency)));
    if (!ready.length) throw new Error("Foreign-key cycle detected; refusing to create an incomplete restore dump.");
    for (const name of ready) {
      ordered.push({ tableName: name });
      remaining.delete(name);
    }
  }
  return ordered;
}

async function main() {
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("This backup helper only runs against a local MySQL server.");
  }
  if (!/^[A-Za-z0-9_]+$/.test(database) || database.startsWith("desi_dawat_restore_verify_")) {
    throw new Error("The configured database name is not allowed for a local backup.");
  }
  fs.mkdirSync(backupsDir, { recursive: true, mode: 0o700 });

  const connection = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database,
    multipleStatements: true,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
  let createdRestoreDatabase = false;
  let gzipStarted = false;
  try {
    await connection.query("SET time_zone = '+00:00'");
    const [[schema]] = await connection.query(
      "SELECT default_character_set_name AS charset, default_collation_name AS collation FROM information_schema.schemata WHERE schema_name = DATABASE()"
    );
    const [[objectCounts]] = await connection.query(
      `SELECT
         (SELECT COUNT(*) FROM information_schema.views WHERE table_schema = DATABASE()) AS views,
         (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema = DATABASE()) AS triggers,
         (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema = DATABASE()) AS routines`
    );
    if (!schema) throw new Error("The configured local database could not be found.");
    if (Number(objectCounts.views) || Number(objectCounts.triggers) || Number(objectCounts.routines)) {
      throw new Error("The database contains views, triggers, or routines; this table-only backup helper will not create an incomplete dump.");
    }

    const [listedTables] = await connection.query(
      "SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name"
    );
    if (!listedTables.length) throw new Error("The configured database contains no base tables.");
    const tables = await orderTablesByForeignKeys(connection, listedTables);

    const dumpChunks = [];
    const restoreStatements = [];
    const tableManifest = [];
    await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await connection.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
    dumpChunks.push(`-- Local logical backup of ${database}; generated ${now.toISOString()}\n`);
    dumpChunks.push("SET NAMES utf8mb4;\nSET time_zone = '+00:00';\nSET FOREIGN_KEY_CHECKS = 0;\n\n");
    restoreStatements.push({ label: "session settings", sql: "SET NAMES utf8mb4" });
    restoreStatements.push({ label: "UTC time zone", sql: "SET time_zone = '+00:00'" });
    restoreStatements.push({ label: "disable foreign-key checks", sql: "SET FOREIGN_KEY_CHECKS = 0" });

    for (const { tableName: table } of tables) {
      const quotedTable = quoteIdentifier(table);
      const [[createRow]] = await connection.query(`SHOW CREATE TABLE ${quotedTable}`);
      const createSql = createRow["Create Table"];
      const [columns] = await connection.query(`SHOW COLUMNS FROM ${quotedTable}`);
      const [primaryKeys] = await connection.query(
        `SELECT column_name AS columnName FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = 'PRIMARY' ORDER BY ordinal_position`,
        [table]
      );
      const ordering = primaryKeys.length ? primaryKeys.map((row) => row.columnName) : columns.map((row) => row.Field);
      const orderSql = ordering.length ? ` ORDER BY ${ordering.map(quoteIdentifier).join(", ")}` : "";
      const [[countRow]] = await connection.query(`SELECT COUNT(*) AS row_count FROM ${quotedTable}`);
      const rowCount = Number(countRow.row_count);
      const dataHash = crypto.createHash("sha256");

      dumpChunks.push(`${createSql};\n`);
      restoreStatements.push({ label: `create table ${table}`, sql: createSql });
      if (rowCount) {
        const names = columns.map((column) => quoteIdentifier(column.Field));
        for (let offset = 0; offset < rowCount; offset += 250) {
          const [rows] = await connection.query(`SELECT * FROM ${quotedTable}${orderSql} LIMIT 250 OFFSET ?`, [offset]);
          if (!rows.length) throw new Error(`Rows in ${table} changed while the consistent backup snapshot was being read.`);
          const valueRows = rows.map((row) => {
            dataHash.update(stableRow(row));
            dataHash.update("\n");
            return `(${columns.map((column) => {
              const value = row[column.Field];
              if (value !== null && /^json$/i.test(column.Type)) return sqlValue(JSON.stringify(value));
              return sqlValue(value);
            }).join(", ")})`;
          });
          const insertSql = `INSERT INTO ${quotedTable} (${names.join(", ")}) VALUES\n${valueRows.join(",\n")}`;
          dumpChunks.push(`${insertSql};\n`);
          restoreStatements.push({ label: `insert into ${table}`, sql: insertSql });
        }
      }
      dumpChunks.push("\n");
      tableManifest.push({ table, rowCount, dataSha256: dataHash.digest("hex") });
    }
    dumpChunks.push("SET FOREIGN_KEY_CHECKS = 1;\n");
    restoreStatements.push({ label: "re-enable foreign-key checks", sql: "SET FOREIGN_KEY_CHECKS = 1" });
    await connection.commit();

    console.log(`Writing protected backup for ${database} (${tables.length} tables)...`);
    await writeGzipFile(backupPath, dumpChunks);
    gzipStarted = true;

    const [existingRestore] = await connection.query(
      "SELECT COUNT(*) AS found FROM information_schema.schemata WHERE schema_name = ?",
      [restoreDatabase]
    );
    if (Number(existingRestore[0]?.found)) throw new Error("The generated restore-verification database name already exists; refusing to overwrite it.");
    await connection.query(`CREATE DATABASE ${quoteIdentifier(restoreDatabase)} CHARACTER SET ${schema.charset} COLLATE ${schema.collation}`);
    createdRestoreDatabase = true;
    await connection.query(`USE ${quoteIdentifier(restoreDatabase)}`);
    const compressedDump = fs.readFileSync(backupPath);
    const dumpText = gunzipSync(compressedDump).toString("utf8");
    if (dumpText !== dumpChunks.join("")) throw new Error("Compressed backup contents do not match the generated SQL dump.");
    for (const statement of restoreStatements) {
      try {
        await connection.query(statement.sql);
      } catch (error) {
        throw new Error(`Restore failed at ${statement.label}: ${error.message}`);
      }
    }

    const restoredTables = await connection.query(
      "SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name"
    );
    const restoredTableNames = restoredTables[0].map((row) => row.tableName);
    const sourceNames = tables.map((row) => row.tableName);
    if (JSON.stringify(restoredTableNames) !== JSON.stringify([...sourceNames].sort())) {
      throw new Error("Restore verification found a different table list.");
    }

    for (const tableInfo of tableManifest) {
      const quotedTable = quoteIdentifier(tableInfo.table);
      const [[restoredCount]] = await connection.query(`SELECT COUNT(*) AS row_count FROM ${quotedTable}`);
      if (Number(restoredCount.row_count) !== tableInfo.rowCount) {
        throw new Error(`Restore verification row-count mismatch in ${tableInfo.table}.`);
      }
      const [columns] = await connection.query(`SHOW COLUMNS FROM ${quotedTable}`);
      const [primaryKeys] = await connection.query(
        `SELECT column_name AS columnName FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = 'PRIMARY' ORDER BY ordinal_position`,
        [tableInfo.table]
      );
      const ordering = primaryKeys.length ? primaryKeys.map((row) => row.columnName) : columns.map((row) => row.Field);
      const orderSql = ordering.length ? ` ORDER BY ${ordering.map(quoteIdentifier).join(", ")}` : "";
      const restoredHash = crypto.createHash("sha256");
      for (let offset = 0; offset < tableInfo.rowCount; offset += 250) {
        const [rows] = await connection.query(`SELECT * FROM ${quotedTable}${orderSql} LIMIT 250 OFFSET ?`, [offset]);
        for (const row of rows) {
          restoredHash.update(stableRow(row));
          restoredHash.update("\n");
        }
      }
      if (restoredHash.digest("hex") !== tableInfo.dataSha256) {
        throw new Error(`Restore verification content checksum mismatch in ${tableInfo.table}.`);
      }
    }

    const backupSha256 = await digestFile(backupPath);
    const stat = fs.statSync(backupPath);
    const manifest = {
      createdAt: now.toISOString(),
      sourceDatabase: database,
      backupFile: path.basename(backupPath),
      backupSizeBytes: stat.size,
      backupSha256,
      restoreVerifiedAt: new Date().toISOString(),
      restoreVerificationDatabase: restoreDatabase,
      restoredDatabaseRemovedAfterVerification: true,
      tables: tableManifest,
    };
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    console.log(`Backup created: ${path.relative(root, backupPath)}`);
    console.log(`Restore verified for ${tables.length} tables, ${tableManifest.reduce((total, item) => total + item.rowCount, 0)} rows; matching content checksums.`);
    console.log(`Manifest: ${path.relative(root, manifestPath)}`);
  } finally {
    if (createdRestoreDatabase) {
      await connection.query(`USE ${quoteIdentifier(database)}`).catch(() => {});
      await connection.query(`DROP DATABASE ${quoteIdentifier(restoreDatabase)}`).catch((error) => {
        console.error(`Could not remove temporary restore-verification database ${restoreDatabase}: ${error.code || "UNKNOWN"}`);
      });
    }
    await connection.end();
    if (gzipStarted && !fs.existsSync(manifestPath)) {
      fs.rmSync(backupPath, { force: true });
    }
  }
}

main().catch((error) => {
  console.error(`Local database backup failed: ${error.message}`);
  process.exitCode = 1;
});
