/** 📦 Box Studio — ของใช้ร่วมของ API /api/box-studio/* */
import { NextResponse } from "next/server";
import { artworkDiffText } from "@/lib/box-artwork";
import { cleanDoc, cleanTrials, generateParts, type BoxDoc, type ProjectStatus } from "@/lib/box-studio";

export const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STATUSES: ProjectStatus[] = ["draft", "trial_cut", "trial_passed"];
export const PROJECT_COLS = "id, name, owner_name, template_id, status, doc, trials, note, version, created_by, updated_by, is_active, created_at, updated_at, deleted_at";

/** แถวรายการงาน: ตัด doc/trials เต็มออก เหลือสรุป (ขนาด · จำนวนชิ้น) ให้หน้ารายการเบา */
export function projectListRow(row: Record<string, unknown>) {
  const { doc, trials, ...rest } = row;
  const c = cleanDoc(doc);
  const p = c.ok ? c.doc.parameters : null;
  let pieces = 0, sheet: [number, number] = [0, 0];
  if (c.ok) { try { const g = generateParts(c.doc); pieces = g.piecesPerSet; sheet = [g.body.w, g.body.h]; } catch { /* ค่าผิด */ } }
  return {
    ...rest,
    size: p ? { W: p.W, D: p.D, F: c.ok && c.doc.templateId !== "sloped-bin" ? p.H : p.F, H: p.H } : null,
    template_id: c.ok ? c.doc.templateId : rest.template_id,
    pieces, sheet, quantity: c.ok ? c.doc.quantity : 1,
    trial_count: Array.isArray(trials) ? trials.length : 0,
    // ภาพย่อ 3D บนการ์ด: แบบไม่รวมลาย (ลายอาจใหญ่ · การ์ดไม่วาดลาย)
    thumb: c.ok ? { ...c.doc, artwork: undefined } : null,
  };
}

/** ชื่อ/เจ้าของ/โน้ต/สถานะ/ถังขยะ — ตรวจและคืน patch (ไม่แตะ doc) */
export function cleanMeta(body: Record<string, unknown>, partial: boolean): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined || !partial) {
    const n = typeof body.name === "string" ? body.name.trim() : "";
    if (!n) return { ok: false, error: "ตั้งชื่องานก่อน" };
    patch.name = n.slice(0, 120);
  }
  if (body.owner_name !== undefined) patch.owner_name = typeof body.owner_name === "string" && body.owner_name.trim() ? body.owner_name.trim().slice(0, 80) : null;
  if (body.note !== undefined) patch.note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 2000) : null;
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status as ProjectStatus)) return { ok: false, error: "สถานะไม่ถูกต้อง" };
    patch.status = body.status;
  }
  if (body.is_active !== undefined) patch.is_active = body.is_active === true;
  if (body.trials !== undefined) patch.trials = cleanTrials(body.trials);
  return { ok: true, patch };
}

export function readDoc(raw: unknown): { ok: true; doc: BoxDoc } | { ok: false; error: string } {
  return cleanDoc(raw);
}

/** สรุปความต่างของงาน 2 ชุดเป็นภาษาคน (ลง audit) */
export function docDiffText(a: BoxDoc | null, b: BoxDoc): string[] {
  if (!a) return ["สร้างแบบ"];
  const out: string[] = [];
  for (const k of Object.keys(b.parameters) as (keyof BoxDoc["parameters"])[]) {
    if (a.parameters[k] !== b.parameters[k]) out.push(`${k} ${a.parameters[k]} → ${b.parameters[k]}`);
  }
  const ao = a.options, bo = b.options;
  if (ao.rails !== bo.rails) out.push(`ราง ${bo.rails ? "เปิด" : "ปิด"}`);
  if (ao.dividers !== bo.dividers) out.push(`แผ่นกั้น ${bo.dividers ? "เปิด" : "ปิด"}`);
  if (ao.dividerPositionsFromFront.join() !== bo.dividerPositionsFromFront.join()) out.push(`ตำแหน่งแผ่นกั้น ${ao.dividerPositionsFromFront.join(",")} → ${bo.dividerPositionsFromFront.join(",")}`);
  if (ao.reinforcements.join() !== bo.reinforcements.join()) out.push(`ชิ้นเสริม ${ao.reinforcements.join("") || "-"} → ${bo.reinforcements.join("") || "-"}`);
  if (ao.measuredSlotSpan !== bo.measuredSlotSpan) out.push(`ระยะก้นร่องที่วัด ${ao.measuredSlotSpan ?? "-"} → ${bo.measuredSlotSpan ?? "-"}`);
  if (a.templateId !== b.templateId) out.push(`แบบกล่อง ${a.templateId} → ${b.templateId}`);
  const onOff = (v: boolean) => (v ? "เปิด" : "ปิด");
  if (ao.window !== bo.window) out.push(`หน้าต่าง ${onOff(bo.window)}`);
  if (ao.film !== bo.film) out.push(`แผ่นใส ${onOff(bo.film)}`);
  if (ao.lid !== bo.lid) out.push(`ฝาครอบ ${onOff(bo.lid)}`);
  if (ao.pullHoles !== bo.pullHoles) out.push(`รูสายผ้า ${onOff(bo.pullHoles)}`);
  if (ao.gridX.join() !== bo.gridX.join()) out.push(`แผ่นกั้นแนวยาว ${ao.gridX.join(",") || "-"} → ${bo.gridX.join(",") || "-"}`);
  if (ao.gridZ.join() !== bo.gridZ.join()) out.push(`แผ่นกั้นแนวขวาง ${ao.gridZ.join(",") || "-"} → ${bo.gridZ.join(",") || "-"}`);
  if (a.quantity !== b.quantity) out.push(`จำนวนผลิต ${a.quantity} → ${b.quantity}`);
  if (a.displayUnit !== b.displayUnit) out.push(`หน่วยแสดง ${b.displayUnit}`);
  if (a.material !== b.material) out.push(`วัสดุ ${b.material}`);
  out.push(...artworkDiffText(a.artwork, b.artwork));
  return out.length ? out : ["ไม่มีการเปลี่ยนขนาด"];
}
