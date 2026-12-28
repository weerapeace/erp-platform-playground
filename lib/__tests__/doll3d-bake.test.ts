import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** ตุ๊กตา 3D: รูปทรงที่คำนวณไว้ล่วงหน้า (public/doll3d/b) ต้องมาจากต้นฉบับชุดปัจจุบัน */
const DIR = path.join(process.cwd(), "public", "doll3d"), SCRIPT = "../../scripts/doll3d-bake.mjs";

describe("doll3d-bake", () => {
  it("แก้รูปทรงแล้วต้องคำนวณใหม่ด้วย npm run doll3d:bake", async () => {
    const { shapeSig } = (await import(/* @vite-ignore */ SCRIPT)) as { shapeSig: () => string };
    expect(fs.readFileSync(path.join(DIR, "b", "sig.txt"), "utf8").trim(), "รูปทรงเปลี่ยนแล้ว แต่ยังไม่ได้รัน npm run doll3d:bake").toBe(shapeSig());
  });
  it("มีไฟล์ครบทุกชิ้น", async () => {
    const { READY } = (await import(/* @vite-ignore */ SCRIPT)) as { READY: string[] };
    const parts = fs.readdirSync(DIR).filter((f) => /^part-.*\.js$/.test(f)).map((f) => f.slice(5)).filter((f) => !READY.includes(f.slice(0, -3)));
    for (const f of [...parts, "core.js", "start.webp", "start-p.webp"]) expect(fs.existsSync(path.join(DIR, "b", f)), f).toBe(true);
  });
});
