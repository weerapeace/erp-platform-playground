// ข้อมูลชิ้นขยับของฉากเปิด Good Goods ต้องตรงกับไฟล์ภาพ (รันสคริปต์ตัดภาพไม่ครบ = พังที่นี่ ไม่ใช่หน้าลูกค้า)
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import parts from "@/components/customer-gallery/mural-parts.json";
import rowing from "@/components/customer-gallery/mural-rowers.json";
const DIR = "public/customer-gallery/good-goods/", code = readFileSync("components/customer-gallery/mural-motion.ts", "utf8");
const keys = (name: string) => [...code.split(`const ${name}`)[1].split("\n};")[0].split("= {")[1].split(" };")[0].matchAll(/(?:^|[,{\s])(\w+): \[/g)].map((m) => m[1]);
describe("ชิ้นขยับของฉากเปิด", () => {
  it("ขนาดแผ่นตรงกับไฟล์จริง", async () => {
    const a = await sharp(DIR + "parts.webp").metadata(), b = await sharp(DIR + "boats-wave.webp").metadata();
    expect([a.width, a.height]).toEqual(parts.size); expect([b.width, b.height]).toEqual(rowing.size);
  });
  it("คนพายครบ 3 ลำ และทุกชิ้นอยู่ในแผ่น", () => {
    expect(rowing.rowers).toHaveLength(3);
    for (const r of rowing.rowers) for (const i of [r.torso, r.paddle, ...r.arms.map((a) => a.i)]) { const [, , u, v, w, h] = rowing.sprites[i]; expect(u + w).toBeLessThanOrEqual(rowing.size[0]); expect(v + h).toBeLessThanOrEqual(rowing.size[1]); }
  });
  it("ทุกท่ามีชิ้นภาพรองรับ", () => {
    const poses = keys("POSES"), shift = keys("SHIFT"); expect(poses.length).toBeGreaterThan(30); expect(shift.length).toBeGreaterThan(9);
    for (const k of [...poses, ...shift, "ear", "ear2"]) expect(parts.names).toContain(k);
  });
});
