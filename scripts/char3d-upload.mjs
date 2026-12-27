/**
 * 🧍 ส่งไฟล์โมเดลตัวละคร 3D ขึ้นที่เก็บไฟล์ (R2) — node scripts/char3d-upload.mjs <.env.local> <ไฟล์ .bin จาก char3d-pack.mjs> [...]
 *   ชื่อไฟล์ <ตัว>-<version>.bin → char3d/<ตัว>/<version>.bin · มีอยู่แล้วขนาดตรง = ข้าม · ไม่ทับ ไม่ลบของเดิม
 */
import fs from "node:fs";
import path from "node:path";
import { AwsClient } from "aws4fetch";

const [envFile, ...files] = process.argv.slice(2);
const env = Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, "")]));
const r2 = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
for (const f of files) {
  const m = /^([a-z0-9-]+)-([0-9a-f]{12})\.bin$/.exec(path.basename(f));
  if (!m) throw new Error(`ชื่อไฟล์ไม่ถูก: ${f}`);
  const key = `char3d/${m[1]}/${m[2]}.bin`, url = `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${key}`, body = fs.readFileSync(f);
  const size = async () => { const h = await r2.fetch(url, { method: "HEAD" }); return h.ok ? Number(h.headers.get("content-length")) : h.status === 404 ? -1 : Promise.reject(new Error(`HEAD ${h.status}`)); };
  const had = await size();
  if (had >= 0 && had !== body.length) throw new Error(`${key} มีอยู่แล้วแต่ขนาดไม่ตรง (${had})`);
  if (had < 0) { const r = await r2.fetch(url, { method: "PUT", body, headers: { "content-type": "application/octet-stream" } }); if (!r.ok) throw new Error(`PUT ${r.status}`); }
  console.log(key, had < 0 ? "ส่งแล้ว" : "มีอยู่แล้ว", await size() === body.length ? "ขนาดตรง" : "ขนาดไม่ตรง!");
}
