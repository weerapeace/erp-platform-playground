// 🔀 ย้อนการรวมใบงาน (เรียก API) — แยกไฟล์เล็กให้ป้ายในใบงานใช้ได้โดยไม่ลากป๊อปรวมทั้งตัวมาด้วย
import { apiFetch } from "@/lib/api";

export async function undoSheetMerge(mergeId: string): Promise<{ ok: boolean; msg: string; winnerCode?: string; loserCode?: string }> {
  try {
    const r = await apiFetch("/api/design-sheets/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "undo", merge_id: mergeId }) });
    const j = await r.json();
    if (!r.ok || j.error) return { ok: false, msg: j.error || "" };
    return { ok: true, msg: "", winnerCode: j.data?.winnerCode, loserCode: j.data?.loserCode };
  } catch (e) { return { ok: false, msg: e instanceof Error ? e.message : String(e) }; }
}
