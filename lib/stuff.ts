/**
 * 📦 ของของฉัน — กติกากลางที่เดียว (pure · ใช้ได้ทั้ง API · เครื่องมือแชต · หน้าเว็บ · เทสต์ lib/__tests__/stuff.test.ts)
 *   - 3 ชนิด: ของ (items) · ที่เก็บ = กล่อง/ชั้น (boxes) · สถานะ (statuses — ผู้ใช้ตั้งเอง)
 *   - cleanStuffBody = ตรวจ/ทำความสะอาดค่าที่ส่งมา (หน้าเว็บกับแชตผ่านตัวนี้ตัวเดียว)
 *   - สถานะเริ่มต้น 4 ตัว สร้างให้อัตโนมัติครั้งแรกที่เปิดแอป (lib/stuff-server ensureDefaultStatuses)
 *   - ของส่วนตัว: ทุกแถวมี owner_id = ผู้ใช้ · เห็น/แก้ได้แค่ของตัวเอง
 * ตาราง: misc_stuff_items · misc_stuff_boxes · misc_stuff_statuses (migration 202702191800) · หน้า /misc/stuff
 */

export const STUFF_PERM = "stuff.use";
export const STUFF_PATH = "/misc/stuff";

export type StuffKind = "items" | "boxes" | "statuses";
export const STUFF_KINDS: readonly StuffKind[] = ["items", "boxes", "statuses"];
export const isStuffKind = (v: string): v is StuffKind => (STUFF_KINDS as readonly string[]).includes(v);

export const STUFF_TABLE: Record<StuffKind, string> = {
  items: "misc_stuff_items",
  boxes: "misc_stuff_boxes",
  statuses: "misc_stuff_statuses",
};

/** มุมมองของหน้าแอป (จำต่อคนด้วย useViewPref) */
export const STUFF_VIEWS = ["grid", "boxes", "box"] as const;
export type StuffView = (typeof STUFF_VIEWS)[number];

/** สีสถานะ (ชื่อสีกลาง → ป้ายบนจอ) */
export const STUFF_COLORS = ["slate", "emerald", "rose", "amber", "blue", "violet", "cyan", "pink"] as const;
export type StuffColor = (typeof STUFF_COLORS)[number];
export const STUFF_COLOR_HEX: Record<StuffColor, string> = {
  slate: "#64748b", emerald: "#059669", rose: "#e11d48", amber: "#d97706", blue: "#2563eb", violet: "#7c3aed", cyan: "#0891b2", pink: "#db2777",
};

export const DEFAULT_STATUSES: readonly { name: string; name_en: string; color: StuffColor }[] = [
  { name: "ใช้อยู่", name_en: "In use", color: "emerald" },
  { name: "เก็บไว้", name_en: "Stored", color: "slate" },
  { name: "เสีย", name_en: "Broken", color: "rose" },
  { name: "ให้คนอื่นแล้ว", name_en: "Given away", color: "amber" },
];

export type StuffItem = {
  id: string; owner_id: string; name: string; name_en: string | null; box_id: string | null; status_id: string | null;
  qty: number; note: string | null; photo_keys: string[]; ai_guess: string | null; is_active: boolean;
  created_at: string; updated_at: string; deleted_at: string | null;
};
export type StuffBox = {
  id: string; owner_id: string; name: string; name_en: string | null; note: string | null; photo_r2_key: string | null;
  sort_order: number; is_active: boolean; created_at: string; updated_at: string; deleted_at: string | null;
};
export type StuffStatus = {
  id: string; owner_id: string; name: string; name_en: string | null; color: string; sort_order: number; is_active: boolean;
  created_at: string; updated_at: string; deleted_at: string | null;
};
export type StuffData = { items: StuffItem[]; boxes: StuffBox[]; statuses: StuffStatus[] };

type FieldType = "text" | "longtext" | "int" | "uuid" | "keys" | "color";
type FieldSpec = { type: FieldType; label: string; required?: boolean; max?: number; min?: number; maxNum?: number };

export const STUFF_FIELDS: Record<StuffKind, Record<string, FieldSpec>> = {
  items: {
    name: { type: "text", label: "ชื่อของ", required: true, max: 120 },
    name_en: { type: "text", label: "ชื่ออังกฤษ", max: 120 },
    box_id: { type: "uuid", label: "ที่เก็บ" },
    status_id: { type: "uuid", label: "สถานะ" },
    qty: { type: "int", label: "จำนวน", min: 0, maxNum: 100000 },
    note: { type: "longtext", label: "หมายเหตุ", max: 2000 },
    photo_keys: { type: "keys", label: "รูป", max: 12 },
    ai_guess: { type: "text", label: "AI เดาว่า", max: 300 },
  },
  boxes: {
    name: { type: "text", label: "ชื่อที่เก็บ", required: true, max: 80 },
    name_en: { type: "text", label: "ชื่ออังกฤษ", max: 80 },
    note: { type: "longtext", label: "หมายเหตุ", max: 1000 },
    photo_r2_key: { type: "text", label: "รูป", max: 300 },
    sort_order: { type: "int", label: "ลำดับ", min: 0, maxNum: 9999 },
  },
  statuses: {
    name: { type: "text", label: "ชื่อสถานะ", required: true, max: 40 },
    name_en: { type: "text", label: "ชื่ออังกฤษ", max: 40 },
    color: { type: "color", label: "สี" },
    sort_order: { type: "int", label: "ลำดับ", min: 0, maxNum: 9999 },
  },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

export type CleanResult = { ok: true; patch: Record<string, unknown> } | { ok: false; error: string };

/** ตรวจค่าที่ส่งมา · partial = แก้ (ส่งเฉพาะช่องที่แก้) · ช่องที่ไม่รู้จักถูกตัดทิ้ง · is_active ผ่านได้ (กู้คืน/ลบ) */
export function cleanStuffBody(kind: StuffKind, body: Record<string, unknown>, partial: boolean): CleanResult {
  const spec = STUFF_FIELDS[kind];
  const patch: Record<string, unknown> = {};
  for (const [key, f] of Object.entries(spec)) {
    if (!(key in body)) {
      if (f.required && !partial) return { ok: false, error: `ต้องกรอก${f.label}` };
      continue;
    }
    const raw = body[key];
    const empty = raw == null || (typeof raw === "string" && raw.trim() === "");
    if (empty) {
      if (f.required) return { ok: false, error: `ต้องกรอก${f.label}` };
      patch[key] = f.type === "keys" ? [] : f.type === "int" ? (key === "qty" ? 1 : 0) : f.type === "color" ? "slate" : null;
      continue;
    }
    switch (f.type) {
      case "text": case "longtext": {
        const s = String(raw).trim().replace(f.type === "text" ? /\s+/g : /[ \t]+/g, " ");
        if (f.max && s.length > f.max) return { ok: false, error: `${f.label}ยาวเกิน ${f.max} ตัวอักษร` };
        patch[key] = s; break;
      }
      case "int": {
        const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, ""));
        if (!Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, error: `${f.label}ต้องเป็นจำนวนเต็ม` };
        if ((f.min != null && n < f.min) || (f.maxNum != null && n > f.maxNum)) return { ok: false, error: `${f.label}ต้องอยู่ระหว่าง ${f.min} ถึง ${f.maxNum}` };
        patch[key] = n; break;
      }
      case "uuid": {
        if (!isUuid(raw)) return { ok: false, error: `${f.label}ไม่ถูกต้อง` };
        patch[key] = raw; break;
      }
      case "keys": {
        if (!Array.isArray(raw)) return { ok: false, error: `${f.label}ไม่ถูกต้อง` };
        const keys = [...new Set(raw.map((x) => String(x ?? "").trim()).filter((x) => x && x.length <= 300))];
        if (f.max && keys.length > f.max) return { ok: false, error: `แนบ${f.label}ได้ไม่เกิน ${f.max} รูป` };
        patch[key] = keys; break;
      }
      case "color": {
        const c = String(raw).trim().toLowerCase();
        if (!(STUFF_COLORS as readonly string[]).includes(c)) return { ok: false, error: `สีต้องเป็น ${STUFF_COLORS.join(" / ")}` };
        patch[key] = c; break;
      }
    }
  }
  if ("is_active" in body && typeof body.is_active === "boolean") patch.is_active = body.is_active;
  if (partial && !Object.keys(patch).length) return { ok: false, error: "ไม่มีช่องที่แก้" };
  return { ok: true, patch };
}

/** ชื่อโชว์ตามภาษา (ไม่มีชื่ออังกฤษ = ใช้ชื่อไทย) */
export const stuffName = (row: { name: string; name_en?: string | null } | null | undefined, lang: "th" | "en" = "th") =>
  !row ? "" : lang === "en" && row.name_en ? row.name_en : row.name;

/** ตัดช่องว่าง/ตัวพิมพ์ ไว้เทียบชื่อ (หาอย่างหลวม ๆ ทั้งไทยและอังกฤษ) */
export const normName = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** หาแถวจากชื่อที่ผู้ใช้พูด: ตรงชื่อ (ไทย/อังกฤษ) ก่อน แล้วค่อย "มีคำนี้อยู่ในชื่อ" — คืนทุกตัวที่เข้าเกณฑ์ระดับดีที่สุด */
export function matchByName<T extends { id: string; name: string; name_en?: string | null }>(rows: readonly T[], query: string): T[] {
  const q = normName(query);
  if (!q) return [];
  const byId = rows.filter((r) => r.id === query.trim());
  if (byId.length) return byId;
  const exact = rows.filter((r) => normName(r.name) === q || (r.name_en && normName(r.name_en) === q));
  if (exact.length) return exact;
  return rows.filter((r) => normName(r.name).includes(q) || (r.name_en ? normName(r.name_en).includes(q) : false));
}

/** ค้นของ: ทุกคำต้องเจอในชื่อ ชื่ออังกฤษ หมายเหตุ ที่เก็บ หรือสถานะ (ไม่สนลำดับคำ) */
export function searchStuff(data: StuffData, query: string, lang: "th" | "en" = "th"): StuffItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const box = new Map(data.boxes.map((b) => [b.id, b]));
  const st = new Map(data.statuses.map((s) => [s.id, s]));
  const hay = (it: StuffItem) => [it.name, it.name_en, it.note, it.ai_guess, box.get(it.box_id ?? "")?.name, box.get(it.box_id ?? "")?.name_en, st.get(it.status_id ?? "")?.name, st.get(it.status_id ?? "")?.name_en]
    .filter(Boolean).join(" ").toLowerCase();
  const list = words.length ? data.items.filter((it) => { const h = hay(it); return words.every((w) => h.includes(w)); }) : [...data.items];
  return list.sort((a, b) => stuffName(a, lang).localeCompare(stuffName(b, lang), lang === "th" ? "th" : "en"));
}

/** นับของในแต่ละที่เก็บ / สถานะ (ใช้ตอนลบ — มีของค้างอยู่ต้องถามก่อนว่าจะย้ายไปไหน) */
export function countBy(items: readonly StuffItem[], field: "box_id" | "status_id"): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) { const k = it[field]; if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return m;
}

/** ลิงก์เปิดแอปตรงมุมมอง/กล่อง/ของ (QR ติดกล่อง · ลิงก์จากแชต) */
export function stuffLink(opts: { view?: StuffView; box?: string | null; item?: string | null } = {}): string {
  const p = new URLSearchParams();
  if (opts.view) p.set("view", opts.view);
  if (opts.box) p.set("box", opts.box);
  if (opts.item) p.set("item", opts.item);
  const q = p.toString();
  return q ? `${STUFF_PATH}?${q}` : STUFF_PATH;
}
