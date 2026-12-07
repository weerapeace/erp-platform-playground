// ============================================================
// 🔤 ฟอนต์ไทยสำหรับวาดข้อความบนภาพ Story (ฝั่งเซิร์ฟเวอร์ · รอบ 2)
//  โฮสต์ (Vercel) ไม่มีฟอนต์ไทย → ตัววาด SVG ของ sharp จะขึ้นกล่องสี่เหลี่ยม
//  ทางแก้: โหลด Prompt Medium จากคลังฟอนต์ Google (แหล่งเดียวกับ Creative Studio · lib/brand-fonts-catalog · สัญญา OFL)
//  มาเก็บใน /tmp แล้วชี้ fontconfig (ที่ sharp ใช้หาฟอนต์) ไปที่โฟลเดอร์นั้น — โหลดครั้งเดียวต่อเครื่อง
// ============================================================
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import { GOOGLE_THAI_FONTS, googleFontUrl } from "@/lib/brand-fonts-catalog";

export const STORY_FONT_FAMILY = "Prompt";
let ready: Promise<boolean> | null = null;

async function setup(): Promise<boolean> {
  const dir = path.join(os.tmpdir(), "erp-story-fonts");
  const file = path.join(dir, "Prompt-Medium.ttf");
  const conf = path.join(dir, "fonts.conf");
  try {
    await fs.mkdir(dir, { recursive: true });
    const have = await fs.stat(file).then((s) => s.size > 10_000).catch(() => false);
    if (!have) {
      const f = GOOGLE_THAI_FONTS.find((x) => x.dir === "prompt");
      const url = f ? googleFontUrl(f, "Medium") : null;
      if (!url) return false;
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), cache: "no-store" });
      if (!r.ok) return false;
      await fs.writeFile(file, new Uint8Array(await r.arrayBuffer()));
    }
    await fs.writeFile(conf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}</dir><cachedir>${path.join(dir, "cache")}</cachedir></fontconfig>`);
    process.env.FONTCONFIG_FILE = conf;
    process.env.FONTCONFIG_PATH = dir;
    return true;
  } catch { return false; }
}

/** เตรียมฟอนต์ก่อนวาด (ไม่สำเร็จ = วาดต่อด้วยฟอนต์ของเครื่อง · อาจขึ้นกล่องแทนตัวไทย) */
export function ensureStoryFont(): Promise<boolean> {
  if (!ready) ready = setup().then((ok) => { if (!ok) ready = null; return ok; });
  return ready;
}
