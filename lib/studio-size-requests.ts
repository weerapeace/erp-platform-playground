/**
 * 📐 คำขอขนาดเพิ่มของเทมเพลต Photoshop (เจ้าของเลือกแบบ A + ข้อ 1–4 · 2027-01-02)
 *   เทมเพลตใหม่ทำขนาดเดียวตามรูปต้นแบบ · ขนาดอื่นทีมกดขอ แล้วเจ้าของสั่ง Claude "ทำขนาดที่ขอไว้" ทำรวดเดียว
 *   ผูกกับ "รหัส" เทมเพลต (ออกรุ่นใหม่แล้วคำขอยังอยู่) · 1 คน ขอขนาดเดิมซ้ำไม่ได้ · หลายคนขอขนาดเดียวกันได้ (แจ้งครบทุกคน)
 *   ฝั่งเซิร์ฟเวอร์ lib/studio-size-requests-server.ts · API /api/studio/size-requests · คู่มือ docs/studio-psd-templates.md
 */
import type { PsdTemplate } from "@/lib/studio-psd-templates";

export const SIZE_REQ_TABLE = "studio_tpl_size_requests";
export const SIZE_READY_EVENT = "studio_size_ready";

export const ASK_SIZES = [
  { key: "4x5", label: "4:5", w: 4, h: 5 }, { key: "1x1", label: "1:1", w: 1, h: 1 }, { key: "16x9", label: "16:9", w: 16, h: 9 },
  { key: "9x16", label: "9:16", w: 9, h: 16 }, { key: "3x2", label: "3:2", w: 3, h: 2 },
] as const;
export const isAskSize = (v: unknown): v is string => ASK_SIZES.some((s) => s.key === v);
export const askLabel = (key: string) => ASK_SIZES.find((s) => s.key === key)?.label ?? key;

export type SizeRequest = { id: string; template_code: string; size_key: string; mine: boolean; by_name: string | null; created_at: string };
type Tpl = Pick<PsdTemplate, "code" | "name" | "name_en" | "status" | "deleted_at"> & { sizes: readonly { key: string }[] };

/** ขนาดที่เทมเพลตนี้ยังไม่มี = กดขอได้ */
export const missingSizes = (tpl: Pick<Tpl, "sizes">) => ASK_SIZES.filter((a) => !tpl.sizes.some((s) => s.key === a.key));

/** open = รอทำ · draft = ทำแล้ว รอเปิดใช้ */
export type AskRow = { key: string; code: string; name: string; name_en: string | null; size_key: string; state: "open" | "draft"; requests: SizeRequest[] };
/** รวมคำขอเป็นแถวละ 1 ขนาด · ขนาดที่เปิดใช้แล้วและเทมเพลตที่ไม่อยู่ในคลัง ไม่ขึ้น */
export function askRows(reqs: readonly SizeRequest[], tpls: readonly Tpl[]): AskRow[] {
  const out = new Map<string, AskRow>();
  for (const r of reqs) {
    const same = tpls.filter((t) => t.code === r.template_code && !t.deleted_at);
    if (!same.length) continue;
    const has = same.filter((t) => t.sizes.some((s) => s.key === r.size_key));
    if (has.some((t) => t.status === "live")) continue;
    const key = `${r.template_code}|${r.size_key}`, at = out.get(key), tpl = same.find((t) => t.status === "live") ?? same[0];
    if (at) at.requests.push(r);
    else out.set(key, { key, code: r.template_code, name: tpl.name, name_en: tpl.name_en, size_key: r.size_key, state: has.length ? "draft" : "open", requests: [r] });
  }
  return [...out.values()].sort((a, b) => a.code.localeCompare(b.code) || a.size_key.localeCompare(b.size_key));
}

/** ข้อความที่เจ้าของคัดลอกไปวางให้ Claude (เฉพาะที่ยังไม่ได้ทำ) */
export function askCommand(rows: readonly AskRow[]): string {
  const by = new Map<string, { name: string; sizes: string[] }>();
  for (const r of rows) if (r.state === "open") { const x = by.get(r.code) ?? { name: r.name, sizes: [] }; x.sizes.push(askLabel(r.size_key)); by.set(r.code, x); }
  if (!by.size) return "";
  return ["/photoshop-template ทำขนาดที่ขอไว้ตามรายการนี้", ...[...by].map(([code, x]) => `- ${x.name} (${code}): ${x.sizes.join(", ")}`)].join("\n");
}
