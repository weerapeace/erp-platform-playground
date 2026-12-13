/**
 * 🔣 ไอคอนเส้นกลาง → อีโมจิของแอปบอท Discord (ฝั่งเซิร์ฟเวอร์ · เจ้าของเลือก 2026-12-13 ข้อ E · สีเทาเรียบ)
 *   ครั้งแรกที่ข้อความใช้ไอคอนไหน: วาด PNG 128×128 เส้นสีเทา (sharp) → อัปโหลดเป็น "application emoji" ของบอท (ไม่ผูกเซิร์ฟเวอร์ · จำกัด 2,000 ตัว)
 *   จำชื่อ → id ไว้ใน china_app_settings skey "discord_app_emojis" (ตารางค่าตั้งเดิม · ไม่ต้องเพิ่มตาราง) แล้วเขียน "<:erp_x:id>" ลงข้อความ
 *   อัปโหลดไม่ได้ (ยังไม่ตั้งบอท / Discord ปฏิเสธ) → ใช้อีโมจิความหมายเดียวกันแทน (lib/msg-icons iconEmoji) — ข้อความต้องส่งได้เสมอ
 *   ⚠️ Discord ไม่วาดอีโมจิของแอปในหัวการ์ด (embed title) → ไอคอนในหัวเรื่องย้ายไปต้นบรรทัดแรกของเนื้อหา (discordCardText)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { discordApi, discordEnv, discordReady } from "@/lib/discord";
import { ICON_TOKEN_RE, iconEmoji, iconsIn, msgIconPaths, replaceIcons, discordMarks } from "@/lib/msg-icons";

type Admin = SupabaseClient;
const SKEY = "discord_app_emojis";
const GREY = "#8a8f98";
const MAX_UPLOAD_PER_CALL = 12;
type Store = { map: Record<string, string> };
let memo: { at: number; map: Record<string, string> } | null = null;

export const emojiName = (key: string) => `erp_${key.replace(/-/g, "_")}`.slice(0, 32);

/** PNG ของไอคอน (เส้นสีเทา พื้นโปร่ง) */
export async function iconPng(key: string, color = GREY): Promise<Buffer | null> {
  const d = msgIconPaths(key);
  if (!d) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="128" height="128" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d.map((p) => `<path d="${p}"/>`).join("")}</svg>`;
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function loadStore(admin: Admin): Promise<Record<string, string>> {
  if (memo && Date.now() - memo.at < 10 * 60_000) return memo.map;
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", SKEY).maybeSingle();
  const map = ((data as { sval?: Store } | null)?.sval?.map ?? {}) as Record<string, string>;
  memo = { at: Date.now(), map };
  return map;
}
async function saveStore(admin: Admin, map: Record<string, string>) {
  memo = { at: Date.now(), map };
  await admin.from("china_app_settings").upsert({ skey: SKEY, sval: { map }, updated_at: new Date().toISOString() }, { onConflict: "skey" }).then(() => undefined, () => undefined);
}

/** ไอคอน → "<:erp_x:id>" (อัปโหลดตัวที่ยังไม่มี) · ตัวที่ทำไม่ได้ = ไม่อยู่ในผลลัพธ์ */
export async function ensureIconEmojis(admin: Admin, keys: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!keys.length || !discordReady().bot) return out;
  const map = { ...(await loadStore(admin)) };
  let missing = keys.filter((k) => !map[emojiName(k)]);
  let changed = false;
  if (missing.length) {
    // มีอยู่ในบอทแล้วแต่ยังไม่ได้จด (เช่น ค่าตั้งหาย) → อ่านรายการจากบอทก่อน
    try {
      const list = await discordApi<{ items?: { id: string; name: string }[] }>(`/applications/${discordEnv().appId}/emojis`);
      for (const e of list.items ?? []) if (e.name.startsWith("erp_") && map[e.name] !== e.id) { map[e.name] = e.id; changed = true; }
    } catch (e) { console.error("[discord-emoji] list", e); }
    missing = keys.filter((k) => !map[emojiName(k)]);
    for (const k of missing.slice(0, MAX_UPLOAD_PER_CALL)) {
      try {
        const png = await iconPng(k);
        if (!png) continue;
        const e = await discordApi<{ id: string; name: string }>(`/applications/${discordEnv().appId}/emojis`, { json: { name: emojiName(k), image: `data:image/png;base64,${png.toString("base64")}` } });
        map[e.name] = e.id; changed = true;
      } catch (e) { console.error("[discord-emoji] upload", k, e); }
    }
  }
  if (changed) await saveStore(admin, map);
  for (const k of keys) { const n = emojiName(k); if (map[n]) out.set(k, `<:${n}:${map[n]}>`); }
  return out;
}

/** แปลงโทเคน {i:key} ในหลายข้อความพร้อมกัน → อีโมจิของบอท (ไม่ได้ = อีโมจิธรรมดา) · พร้อมเส้นคั่นแบบ Discord */
export async function discordIconTexts(admin: Admin, texts: string[]): Promise<string[]> {
  const keys = [...new Set(texts.flatMap(iconsIn))];
  const got = await ensureIconEmojis(admin, keys).catch(() => new Map<string, string>());
  return texts.map((t) => discordMarks(replaceIcons(t, (k) => got.get(k) ?? iconEmoji(k))));
}

/** หัวการ์ดไม่วาดอีโมจิของแอป → ย้ายไอคอนในหัวเรื่องไปต้นบรรทัดแรกของเนื้อหา */
export function moveTitleIcons(title: string, body: string): { title: string; body: string } {
  const icons = [...title.matchAll(ICON_TOKEN_RE)].map((m) => m[0]);
  if (!icons.length) return { title, body };
  const clean = title.replace(ICON_TOKEN_RE, "").replace(/\s{2,}/g, " ").trim();
  return { title: clean, body: `${icons.join("")} ${body}`.trim() };
}

/** หน้าตั้งค่า: บอทมีอีโมจิของเรากี่ตัวแล้ว */
export async function iconEmojiCount(admin: Admin): Promise<number> {
  return Object.keys(await loadStore(admin)).length;
}
