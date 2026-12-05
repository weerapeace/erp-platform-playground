#!/usr/bin/env node
/**
 * แพ็กส่วนเสริม Chrome "ปกหนังสือ" (extensions/book-cover-chrome) → public/downloads/book-cover-extension.zip
 * ใช้: npm run book-ext:zip  (แก้ไฟล์ส่วนเสริมแล้วต้องรันใหม่ + เพิ่ม version ใน manifest.json)
 * zip แบบไม่บีบอัด (store) เขียนเอง — ไม่ต้องลงไลบรารีเพิ่ม
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "extensions", "book-cover-chrome");
const out = join(root, "public", "downloads", "book-cover-extension.zip");
const FOLDER = "erp-book-cover/";   // แตกไฟล์แล้วได้โฟลเดอร์นี้ → Chrome "โหลดส่วนเสริมที่แตกไฟล์" เลือกโฟลเดอร์นี้

const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

const files = readdirSync(src).filter((f) => statSync(join(src, f)).isFile()).sort();
const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;   // วันที่คงที่ → zip เหมือนเดิมถ้าไฟล์ไม่เปลี่ยน
const locals = [], centrals = [];
let offset = 0;
for (const f of files) {
  const data = readFileSync(join(src, f));
  const name = Buffer.from(FOLDER + f, "utf8");
  const crc = crc32(data);
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
  lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
  lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
  locals.push(lh, name, data);
  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
  ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
  ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
  ch.writeUInt32LE(offset, 42);
  centrals.push(ch, name);
  offset += 30 + name.length + data.length;
}
const cd = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([...locals, cd, end]));
const ver = JSON.parse(readFileSync(join(src, "manifest.json"), "utf8")).version;
console.log(`✅ ${out} · ${files.length} ไฟล์ · v${ver}`);
