/**
 * ชุดแต่งรูปของทีม (ของกลาง · รอบ 5 ข้อ 12 · เจ้าของเลือก 2026-12-14: เก็บ ui_config + สิทธิ์ "แก้เทมเพลตงาน" + ข้อเสนอ 1-3)
 *   แอดมิน/หัวหน้าบันทึกลุคแบรนด์ → ทุกคนเห็นในแผงแต่งรูปแถว "ชุดของทีม"
 *   เก็บใน ui_config.key = "photo_fx_team_presets" · value = { items: TeamPreset[] } (ลำดับในอาเรย์ = ลำดับที่โชว์)
 *   ลบ = ย้ายไปถังขยะ (deleted_at) กู้คืนได้ · ลบถาวรจากถังขยะเท่านั้น
 *   pure — ใช้ได้ทั้ง API และหน้าจอ · เทสต์ lib/__tests__/photo-fx-team.test.ts
 */
import { cleanPhotoLook, lookForCopy, type PhotoLook } from "@/lib/photo-fx";

export const TEAM_PRESETS_KEY = "photo_fx_team_presets";
/** ชุดที่ใช้งานอยู่ได้สูงสุด (ถังขยะไม่นับ) */
export const MAX_TEAM_PRESETS = 40;
/** ถังขยะเก็บได้สูงสุด — เกินแล้วตัวเก่าสุดหลุด */
export const MAX_TEAM_TRASH = 40;
export const TEAM_NAME_MAX = 40;

export type TeamPreset = {
  id: string;
  name: string;
  name_en?: string;
  look: PhotoLook;
  created_by?: string;
  created_at?: string;
  deleted_at?: string;
  deleted_by?: string;
};

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** ชุดแต่งรูปไม่มีที่อยู่รูป (ยางลบถูกตัดออก) → ไม่รับลิงก์ใด ๆ */
const noSrc = (): string | null => null;

export function cleanTeamLook(raw: unknown): PhotoLook | undefined {
  return lookForCopy(cleanPhotoLook(raw, noSrc));
}

export function cleanTeamPreset(raw: unknown): TeamPreset | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 40), name = str(r.name, TEAM_NAME_MAX), look = cleanTeamLook(r.look);
  if (!id || !name || !look) return null;
  const out: TeamPreset = { id, name, look };
  const en = str(r.name_en, TEAM_NAME_MAX);
  if (en) out.name_en = en;
  for (const k of ["created_by", "created_at", "deleted_at", "deleted_by"] as const) { const v = str(r[k], 120); if (v) out[k] = v; }
  return out;
}

/** อ่านค่าจาก ui_config (รูปแบบผิด/ซ้ำ → ตัดทิ้ง) */
export function cleanTeamPresets(raw: unknown): TeamPreset[] {
  const arr = raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : [];
  const seen = new Set<string>();
  const out: TeamPreset[] = [];
  for (const x of arr) { const p = cleanTeamPreset(x); if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); } }
  return out;
}

export const activeTeam = (all: TeamPreset[]) => all.filter((p) => !p.deleted_at);
export const trashTeam = (all: TeamPreset[]) => all.filter((p) => p.deleted_at).sort((a, b) => (b.deleted_at ?? "").localeCompare(a.deleted_at ?? ""));

export type TeamOp =
  | { op: "add"; name: string; name_en?: string; look: unknown }
  | { op: "edit"; id: string; name?: string; name_en?: string; look?: unknown }
  | { op: "remove"; id: string }
  | { op: "restore"; id: string }
  | { op: "purge"; id: string }
  | { op: "reorder"; ids: string[] };

export type TeamOpResult = { ok: true; items: TeamPreset[]; before?: TeamPreset; after?: TeamPreset } | { ok: false; error: string; status: number };

/**
 * ทำคำสั่งกับรายการ (pure) — API เรียกแล้วเอาผลไปบันทึก + จดประวัติ
 * who = ชื่อผู้ทำ · now = เวลา ISO (ส่งเข้ามาเพื่อเทสต์ได้)
 */
export function applyTeamOp(all: TeamPreset[], op: TeamOp, who: string, now: string, newId: () => string): TeamOpResult {
  const find = (id: string) => all.find((p) => p.id === id);
  switch (op.op) {
    case "add": {
      const name = str(op.name, TEAM_NAME_MAX), look = cleanTeamLook(op.look);
      if (!name) return { ok: false, error: "ตั้งชื่อชุดก่อน", status: 400 };
      if (!look) return { ok: false, error: "ชุดนี้ยังไม่ได้แต่งอะไร", status: 400 };
      if (activeTeam(all).length >= MAX_TEAM_PRESETS) return { ok: false, error: `ชุดของทีมเก็บได้ ${MAX_TEAM_PRESETS} ชุด — ลบชุดเก่าก่อน`, status: 400 };
      const p: TeamPreset = { id: newId(), name, look, created_by: who, created_at: now };
      const en = str(op.name_en, TEAM_NAME_MAX);
      if (en) p.name_en = en;
      return { ok: true, items: [...all, p], after: p };
    }
    case "edit": {
      const cur = find(op.id);
      if (!cur || cur.deleted_at) return { ok: false, error: "ไม่พบชุดนี้ (อาจถูกลบไปแล้ว)", status: 404 };
      const next: TeamPreset = { ...cur };
      if (op.name !== undefined) { const n = str(op.name, TEAM_NAME_MAX); if (!n) return { ok: false, error: "ชื่อห้ามว่าง", status: 400 }; next.name = n; }
      if (op.name_en !== undefined) { const en = str(op.name_en, TEAM_NAME_MAX); if (en) next.name_en = en; else delete next.name_en; }
      if (op.look !== undefined) { const l = cleanTeamLook(op.look); if (!l) return { ok: false, error: "ชุดนี้ยังไม่ได้แต่งอะไร", status: 400 }; next.look = l; }
      return { ok: true, items: all.map((p) => (p.id === cur.id ? next : p)), before: cur, after: next };
    }
    case "remove": {
      const cur = find(op.id);
      if (!cur || cur.deleted_at) return { ok: false, error: "ไม่พบชุดนี้ (อาจถูกลบไปแล้ว)", status: 404 };
      const next = { ...cur, deleted_at: now, deleted_by: who };
      let items = all.map((p) => (p.id === cur.id ? next : p));
      const trash = trashTeam(items);
      if (trash.length > MAX_TEAM_TRASH) { const drop = new Set(trash.slice(MAX_TEAM_TRASH).map((p) => p.id)); items = items.filter((p) => !drop.has(p.id)); }
      return { ok: true, items, before: cur, after: next };
    }
    case "restore": {
      const cur = find(op.id);
      if (!cur || !cur.deleted_at) return { ok: false, error: "ไม่พบชุดนี้ในถังขยะ", status: 404 };
      if (activeTeam(all).length >= MAX_TEAM_PRESETS) return { ok: false, error: `ชุดของทีมเก็บได้ ${MAX_TEAM_PRESETS} ชุด — ลบชุดเก่าก่อน`, status: 400 };
      const { deleted_at: _d, deleted_by: _b, ...rest } = cur;
      void _d; void _b;
      // กู้คืน = ไปต่อท้ายชุดที่ใช้อยู่
      return { ok: true, items: [...all.filter((p) => p.id !== cur.id), rest], before: cur, after: rest };
    }
    case "purge": {
      const cur = find(op.id);
      if (!cur || !cur.deleted_at) return { ok: false, error: "ลบถาวรได้เฉพาะชุดในถังขยะ", status: 400 };
      return { ok: true, items: all.filter((p) => p.id !== cur.id), before: cur };
    }
    case "reorder": {
      const act = activeTeam(all);
      const ids = Array.isArray(op.ids) ? op.ids.filter((x) => typeof x === "string") : [];
      const pos = new Map(ids.map((id, i) => [id, i]));
      // ตัวที่ไม่ได้ส่งมา (คนอื่นเพิ่งเพิ่ม) ต่อท้ายตามลำดับเดิม
      const sorted = [...act].sort((a, b) => (pos.get(a.id) ?? 1e6 + act.indexOf(a)) - (pos.get(b.id) ?? 1e6 + act.indexOf(b)));
      return { ok: true, items: [...sorted, ...all.filter((p) => p.deleted_at)] };
    }
  }
}
