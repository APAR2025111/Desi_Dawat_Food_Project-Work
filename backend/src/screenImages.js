import express from "express";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

// Only local public uploads are accepted. No remote fetching or user-controlled paths.
export function createScreenImageRouter(uploadDir) {
  const router = express.Router();
  const pending = new Map();
  let active = 0;
  const waiting = [];
  const acquire = async () => {
    if (active < 2) { active++; return; }
    await new Promise(resolve => waiting.push(resolve));
  };
  const release = () => { if (waiting.length) waiting.shift()(); else active--; };
  const widths = new Set([480, 960, 1440]);
  async function handle(req, res) {
    const name = req.params.filename;
    const width = Number(req.params.width ?? req.query.width);
    if (!/^[a-z0-9][a-z0-9._-]{0,180}\.(?:png|jpe?g|webp)$/i.test(name) || name.includes("..") || !widths.has(width)) {
      return res.status(400).end();
    }
    const source = path.join(uploadDir, name);
    try {
      const stat = await fs.lstat(source);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 50 * 1024 * 1024) return res.status(404).end();
      const key = createHash("sha256").update(`${name}:${stat.size}:${stat.mtimeMs}:${width}:webp82-v1`).digest("hex");
      const cacheDir = path.join(uploadDir, ".screen-cache");
      const target = path.join(cacheDir, `${key}.webp`);
      try { await fs.access(target); } catch {
        if (!pending.has(key)) {
          if (pending.size >= 32) return res.status(503).set("Retry-After", "1").end();
          const job = (async () => {
            await acquire();
            let bytes;
            try {
              bytes = await sharp(source, { limitInputPixels: 40000000, animated: false })
                .rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer();
            } catch { return false; } finally { release(); }
            // Avoid making a small existing image heavier.
            if (bytes.length >= stat.size) return false;
            await fs.mkdir(cacheDir, { recursive: true });
            const temp = path.join(cacheDir, `${key}-${randomUUID()}.tmp`);
            try { await fs.writeFile(temp, bytes); await fs.rename(temp, target); }
            finally { await fs.rm(temp, { force: true }).catch(() => {}); }
            return true;
          })();
          pending.set(key, job);
          job.finally(() => pending.delete(key)).catch(() => {});
        }
        if (!(await pending.get(key))) return res.set("Cache-Control", "public, max-age=31536000, immutable").sendFile(source);
      }
      return res.set("Cache-Control", "public, max-age=31536000, immutable").type("webp").sendFile(target);
    } catch (error) {
      return res.status(error.code === "ENOENT" ? 404 : 422).end();
    }
  }
  router.get("/:width/:filename", handle);
  router.get("/:filename", handle);
  return router;
}
