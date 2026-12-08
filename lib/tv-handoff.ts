/**
 * 📝 แท็บ "ส่งต่อ" ของกล่องบนจอทีวี (สเปก §2.4 · ดีไซน์ "หน้าจัดจอทีวี")
 *   เจ้าของกรอกให้คนทำระบบ / Claude Code เห็นภาพตรงกัน — ไม่กระทบจอจริง (ทีวีไม่ได้รับค่านี้ · ตัดทิ้งก่อนส่งฟีด)
 *   เก็บใน field `ho` ของกล่อง (อยู่ในร่าง/เวอร์ชัน layout เดิม → บันทึก/ย้อน/ประวัติ ได้เหมือนค่าอื่นของกล่อง)
 *   pure · ไม่มี React (เทสต์ lib/__tests__/tv-handoff.test.ts)
 */
import type { TvLayout, TvWidget } from "@/lib/tv-dashboard";

export const TV_HO_REFRESH = ["ทุก 1 นาที", "ทุก 30 วินาที", "ทุก 5 นาที", "ทันทีที่ข้อมูลเปลี่ยน (realtime)"] as const;
export type TvHoRefresh = (typeof TV_HO_REFRESH)[number];
export const TV_HO_MAX_REFS = 4;
export const TV_HO_MAX_COLORS = 6;
/** รูปอ้างอิงย่อด้านยาวสุดเท่านี้ (px) แล้วเก็บเป็น dataURL jpeg */
export const TV_HO_REF_PX = 240;
export const TV_HO_QUICK_COLORS = ["#2563eb", "#16a34a", "#dc2626", "#f59e0b", "#7c3aed", "#0b1220"];

export type TvHoRef = { name: string; src: string };
export type TvHandoff = {
  table?: string; filter?: string; refresh?: TvHoRefresh; note?: string;
  refs?: TvHoRef[]; colors?: string[]; style?: string;
};

const s = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null);
/** dataURL รูปย่อ (jpeg/png/webp) ไม่เกิน ~60KB ต่อรูป */
const dataImg = (v: unknown) => (typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 80_000 ? v : null);

/** อ่านค่า ho แบบปลอดภัย · ว่างทั้งหมด = undefined (ไม่เก็บ) */
export function cleanHandoff(v: unknown): TvHandoff | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const refs = Array.isArray(o.refs)
    ? o.refs.flatMap((r) => {
      const x = r as Record<string, unknown> | null;
      const src = dataImg(x?.src);
      return src ? [{ name: s(x?.name, 120) ?? "รูปอ้างอิง", src }] : [];
    }).slice(0, TV_HO_MAX_REFS)
    : [];
  const colors = Array.isArray(o.colors) ? [...new Set(o.colors.map(hex).filter((c): c is string => !!c))].slice(0, TV_HO_MAX_COLORS) : [];
  const ho: TvHandoff = {
    table: s(o.table, 300), filter: s(o.filter, 300), note: s(o.note, 600), style: s(o.style, 600),
    refresh: TV_HO_REFRESH.includes(o.refresh as TvHoRefresh) && o.refresh !== TV_HO_REFRESH[0] ? (o.refresh as TvHoRefresh) : undefined,
    refs: refs.length ? refs : undefined,
    colors: colors.length ? colors : undefined,
  };
  for (const k of Object.keys(ho) as (keyof TvHandoff)[]) if (ho[k] === undefined) delete ho[k];
  return Object.keys(ho).length ? ho : undefined;
}

/** ตัด ho ออกก่อนส่งให้ทีวี (ทีวีไม่ใช้ · รูปอ้างอิงหนัก) */
export function stripHandoff(l: TvLayout): TvLayout {
  if (!l.widgets.some((w) => w.ho)) return l;
  return { ...l, widgets: l.widgets.map((w) => { if (!w.ho) return w; const c = { ...w }; delete c.ho; return c; }) };
}

const LOOK_KEYS: (keyof TvWidget)[] = ["font", "numFont", "bg", "fg", "radius", "edge", "align", "hideTitle", "icon", "color", "anim"];

/** หัวข้อความ (กติกาโปรเจกต์) */
export function handoffHeader(): string {
  return [
    "# งานปรับจอทีวีโรงงาน (ERP: Next.js + Supabase)",
    "ไฟล์ที่เกี่ยวข้อง: app/admin/tv/page.tsx, app/admin/tv/editor/page.tsx, lib/tv-dashboard.ts, components/tv-dashboard/*",
    "กติกา: ตอบเป็นภาษาไทย · ห้ามแก้ค่ากลาง/ข้อมูลจริงโดยไม่ถาม · ทำบน branch แยก แล้วให้ดูก่อน merge",
    "",
  ].join("\n");
}

/** ข้อความของกล่องเดียว (Markdown) */
export function handoffSpec(w: TvWidget, o: { deptLabel: string; kindLabel: string; sourceLabel: string | null; usesData: boolean; pageName?: string | null }): string {
  const ho = w.ho ?? {};
  const look = LOOK_KEYS.filter((k) => w[k] !== undefined && w[k] !== "").map((k) => `${k}=${String(w[k])}`).join(", ");
  return [
    `## กล่อง "${w.title || o.kindLabel}" (${o.kindLabel}) · จอแผนก${o.deptLabel}`,
    `- ตำแหน่ง/ขนาด: x=${w.x} y=${w.y} กว้าง ${w.w} สูง ${w.h} ช่อง${w.pg ? ` · หน้าที่ ${w.pg + 1}${o.pageName ? ` (${o.pageName})` : ""}` : ""}`,
    `- แหล่งข้อมูล: ${o.sourceLabel ?? (o.usesData ? "(ยังไม่ได้เลือก)" : "ไม่ใช้ข้อมูลจากระบบ")}`,
    `- ตาราง/ฟิลด์ในระบบ: ${ho.table || "(ให้คนทำระบบหาให้)"}`,
    `- เงื่อนไขกรอง: ${ho.filter || "-"}`,
    `- รีเฟรช: ${ho.refresh || TV_HO_REFRESH[0]}`,
    `- หมายเหตุเรื่องข้อมูล: ${ho.note || "-"}`,
    `- สีธีมที่อยากได้: ${(ho.colors ?? []).join(" ") || "-"}`,
    `- สไตล์ที่อยากได้: ${ho.style || "-"}`,
    `- รูปอ้างอิง: ${(ho.refs ?? []).length ? `${(ho.refs ?? []).map((r) => r.name).join(", ")} (แนบรูปจริงในแชทเอง)` : "-"}`,
    `- ค่าหน้าตาในดีไซน์: ${look || "ค่าเริ่มต้น"}`,
  ].join("\n");
}
