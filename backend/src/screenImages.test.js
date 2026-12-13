import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomBytes, createHash } from "node:crypto";
import express from "express";
import sharp from "sharp";
import { createScreenImageRouter } from "./screenImages.js";

test("screen previews resize, cache, preserve originals and reject unsafe requests", async () => {
 const dir = await fs.mkdtemp(path.join(os.tmpdir(), "desidawat-screen-"));
 const source = await sharp(randomBytes(1200 * 800 * 3), { raw: { width: 1200, height: 800, channels: 3 } }).png().toBuffer();
 const original = path.join(dir, "food.png"); await fs.writeFile(original, source);
 const hash = data => createHash("sha256").update(data).digest("hex");
 const app = express(); app.use("/screen", createScreenImageRouter(dir));
 const server = await new Promise(resolve => { const listener = app.listen(0,"127.0.0.1",()=>resolve(listener)); });
 const base = `http://127.0.0.1:${server.address().port}/screen`;
 try {
  const response = await fetch(`${base}/food.png?width=480`);
  assert.equal(response.status,200); assert.match(response.headers.get("content-type"),/image\/webp/);
  const bytes = Buffer.from(await response.arrayBuffer()); const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width,480); assert.equal(metadata.height,320); assert.ok(bytes.length < source.length);
  assert.equal(hash(await fs.readFile(original)),hash(source));
  assert.equal((await fetch(`${base}/food.png?width=480`)).status,200);
  assert.equal((await fs.readdir(path.join(dir,".screen-cache"))).length,1);
  assert.equal((await fetch(`${base}/food.png?width=9999`)).status,400);
  assert.equal((await fetch(`${base}/..%2Ffood.png?width=480`)).status,400);
  assert.equal((await fetch(`${base}/private.pdf?width=480`)).status,400);
  assert.equal((await fetch(`${base}/missing.png?width=480`)).status,404);
 } finally { await new Promise(resolve=>server.close(resolve)); await fs.rm(dir,{recursive:true,force:true}); }
});
