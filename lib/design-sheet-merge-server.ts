/**
 * 🔀 รวมใบงานออกแบบซ้ำ — ตัวย้ายข้อมูลจริง + ย้อนการรวม (ฝั่งเซิร์ฟเวอร์เท่านั้น)
 * กติกา (lib/design-sheet-merge.ts): ใบหลักเก็บรหัสไว้ · ใบรองย้ายไปถังขยะ (is_active=false) + merged_into_id = ใบหลัก (ไม่ลบจริง)
 * ทุกแถวที่ย้ายจดไว้ใน design_sheet_merges.snapshot (ตาราง/คอลัมน์/ids/จาก/ไป) → ย้อนได้ภายใน 30 วัน
 * audit ลงทั้งสองใบ (merge / merged_into / merge_undo) · migration 202701310100 · คู่มือ docs/design-sheet-merge.md
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditDiff, writeAudit } from "@/lib/audit";
import { DESIGN_WAITING } from "@/lib/design-sheet-waiting";
import { SAMPLE_LINK_PREFIX } from "@/lib/design-sheet-sample-sync";
import {
  MERGE_FIELDS, canUndoMerge, defaultFieldPicks, defaultListPicks, resolveWinnerPatch,
  type FieldPick, type ListPick, type MergePlan,
} from "@/lib/design-sheet-merge";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
export type MergeActor = { id: string | null; name: string | null };

/** คอลัมน์ใบงานที่อ่านมาเทียบ/เก็บภาพก่อนรวม */
const SHEET_COLS = Array.from(new Set([
  "id", "code", "created_at", "is_active", "merged_into_id", "merged_at", "updated_at",
  "parent_sku_code", "parent_sku_codes", "parent_sku_drafts",
  ...MERGE_FIELDS.flatMap((f) => f.cols),
])).join(", ");

/** แถวที่ถูกย้าย: ย้อน = ตั้ง col กลับเป็น from เฉพาะ ids ที่ยังชี้ไป to */
/** whole=true = ตารางที่ 1 ใบมีได้แถวเดียว (คีย์คือ id ใบงานเอง เช่น design_sheet_spec_colors) → ย้ายทั้งแถวด้วยค่าคอลัมน์ ไม่ใช้ ids */
type Move = { table: string; col: string; ids: string[]; from: string; to: string; extra?: Row; extraBack?: Row; whole?: boolean };
type FlagChange = { table: string; id: string; col: string; old: unknown };
type ArrayChange = { table: string; id: string; col: string; old: string[] };
type SettingChange = { skey: string; old: string | null; created: boolean };

export type MergeSnapshot = {
  plan: { fields: Record<string, FieldPick>; lists: Record<string, ListPick> };
  winner_before: Row;
  loser_before: Row;
  /** ค่าใบหลักหลังรวม (ย้อน = คืนเฉพาะช่องที่ยังเป็นค่านี้ — กันทับสิ่งที่แก้ทีหลัง) */
  winner_patch: Row;
  moves: Move[];
  flags: FlagChange[];
  arrays: ArrayChange[];
  settings: SettingChange[];
  /** ของที่ไม่ได้ย้าย (ใบหลักมีอยู่แล้ว) — บอกผู้ใช้ */
  skipped: string[];
};

async function loadSheet(admin: Admin, id: string): Promise<Row | null> {
  const { data, error } = await admin.from("design_sheets").select(SHEET_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Row | null) ?? null;
}

async function idsOf(admin: Admin, table: string, col: string, value: string, extra?: (q: any) => any): Promise<string[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let q = admin.from(table).select("id").eq(col, value).limit(5000);
  if (extra) q = extra(q);
  const { data, error } = await q;
  if (error) throw new Error(`${table}: ${error.message}`);
  return ((data ?? []) as Row[]).map((r) => String(r.id));
}

async function applyMove(admin: Admin, m: Move, back = false): Promise<void> {
  if (m.ids.length === 0) return;
  if (m.whole) {
    const { error } = await admin.from(m.table).update({ [m.col]: back ? m.from : m.to }).eq(m.col, back ? m.to : m.from);
    if (error) throw new Error(`${m.table}: ${error.message}`);
    return;
  }
  for (let i = 0; i < m.ids.length; i += 200) {
    const chunk = m.ids.slice(i, i + 200);
    const set = back ? { [m.col]: m.from, ...(m.extraBack ?? {}) } : { [m.col]: m.to, ...(m.extra ?? {}) };
    const { error } = await admin.from(m.table).update(set).in("id", chunk).eq(m.col, back ? m.to : m.from);
    if (error) throw new Error(`${m.table}: ${error.message}`);
  }
}

/** จำนวนรายการต่อกลุ่ม ของใบหนึ่ง — ใช้ในป๊อปเทียบ */
export async function countSheetLists(admin: Admin, id: string): Promise<Record<string, number>> {
  const c = async (table: string, col: string, extra?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = admin.from(table).select("id", { count: "exact", head: true }).eq(col, id);
    if (extra) q = extra(q);
    const { count } = await q;
    return count ?? 0;
  };
  const [images, comments, files, checklist, quotes, quotations, notices, spec, skus] = await Promise.all([
    c("erp_playground_attachments", "entity_id", (q) => q.in("entity_type", ["design_sheet", "design_sheet_detail"])),
    c("design_sheet_comments", "sheet_id"),
    c("asset_usages", "record_id", (q) => q.eq("module", "design_sheet")),
    c("erp_record_tasks", "record_id", (q) => q.eq("module_key", DESIGN_WAITING.moduleKey).eq("record_type", DESIGN_WAITING.recordType)),
    c("design_sheet_quotes", "sheet_id"),
    c("design_sheet_quotations", "design_sheet_id"),
    c("design_sheet_notices", "sheet_id"),
    c("design_sheet_spec_pages", "sheet_id"),
    c("skus_v2", "design_sheet_id"),
  ]);
  return { images, comments, files, checklist, quotes: quotes + quotations + notices + spec, parent_skus: skus };
}

/** ข้อมูลเทียบ 2 ใบ (ป๊อป) — ไม่มีสิทธิ์ต้นทุน = ไม่ส่งค่าต้นทุนออก (บอกแค่มี/ไม่มี) */
export async function loadMergePreview(admin: Admin, aId: string, bId: string, canCost: boolean) {
  const [a, b] = await Promise.all([loadSheet(admin, aId), loadSheet(admin, bId)]);
  if (!a || !b) return { error: "ไม่พบใบงาน" as const };
  const brandIds = [a.brand_id, b.brand_id].filter(Boolean) as string[];
  const { data: brands } = brandIds.length ? await admin.from("brands").select("id, name").in("id", brandIds) : { data: [] };
  const [ca, cb] = await Promise.all([countSheetLists(admin, aId), countSheetLists(admin, bId)]);
  const costCols = MERGE_FIELDS.filter((f) => f.cost).flatMap((f) => f.cols);
  const scrub = (r: Row): Row => {
    const out: Row = { ...r };
    if (!canCost) for (const k of costCols) out[k] = out[k] == null ? null : "__hidden__";
    return out;
  };
  return { a: scrub(a), b: scrub(b), counts: { a: ca, b: cb }, brands: (brands ?? []) as { id: string; name: string }[], canCost };
}

/** รวมใบ loser เข้า winner — คืน merge id (ใช้ย้อน) */
export async function mergeDesignSheets(admin: Admin, input: MergePlan, actor: MergeActor, canCost: boolean): Promise<{ mergeId: string; winnerCode: string; loserCode: string; skipped: string[] }> {
  const { winnerId, loserId } = input;
  if (!winnerId || !loserId || winnerId === loserId) throw new Error("เลือกใบงาน 2 ใบที่ต่างกัน");
  const [winner, loser] = await Promise.all([loadSheet(admin, winnerId), loadSheet(admin, loserId)]);
  if (!winner || !loser) throw new Error("ไม่พบใบงาน");
  if (winner.merged_into_id) throw new Error(`ใบ ${winner.code} ถูกรวมเข้าใบอื่นไปแล้ว — เลือกใบหลักใหม่`);
  if (loser.merged_into_id) throw new Error(`ใบ ${loser.code} ถูกรวมไปแล้ว`);

  const fields = { ...defaultFieldPicks(winner, loser), ...(input.fields ?? {}) };
  const lists = { ...defaultListPicks(), ...(input.lists ?? {}) };
  const W = String(winner.id), L = String(loser.id);
  const wCode = String(winner.code ?? ""), lCode = String(loser.code ?? "");
  const snap: MergeSnapshot = { plan: { fields, lists }, winner_before: winner, loser_before: loser, winner_patch: {}, moves: [], flags: [], arrays: [], settings: [], skipped: [] };
  const done: Move[] = [];
  const move = async (table: string, col: string, ids: string[], from: string, to: string, extra?: Row, extraBack?: Row) => {
    if (ids.length === 0) return;
    const m: Move = { table, col, ids, from, to, ...(extra ? { extra } : {}), ...(extraBack ? { extraBack } : {}) };
    await applyMove(admin, m);
    done.push(m); snap.moves.push(m);
  };
  const costPick = canCost ? fields.cost : "winner";

  try {
    // ── รูปภาพ: ใบหลักมีรูปปกแล้ว → รูปที่ย้ายมาไม่เป็นปก ──
    if (lists.images === "all") {
      const ids = await idsOf(admin, "erp_playground_attachments", "entity_id", L, (q) => q.in("entity_type", ["design_sheet", "design_sheet_detail"]));
      if (ids.length) {
        const { data: wPrim } = await admin.from("erp_playground_attachments").select("id").eq("entity_id", W).eq("entity_type", "design_sheet").eq("is_primary", true).limit(1);
        if ((wPrim ?? []).length) {
          const { data: lPrim } = await admin.from("erp_playground_attachments").select("id").in("id", ids).eq("is_primary", true);
          for (const p of (lPrim ?? []) as Row[]) {
            await admin.from("erp_playground_attachments").update({ is_primary: false }).eq("id", String(p.id));
            snap.flags.push({ table: "erp_playground_attachments", id: String(p.id), col: "is_primary", old: true });
          }
        }
        await move("erp_playground_attachments", "entity_id", ids, L, W);
      }
    }
    // ── คอมเมนต์ (รูปในคอมเมนต์ผูก id คอมเมนต์ → ตามมาเอง) ──
    if (lists.comments === "all") await move("design_sheet_comments", "sheet_id", await idsOf(admin, "design_sheet_comments", "sheet_id", L), L, W);
    // ── ไฟล์ (asset_usages) — ไฟล์เดียวกันอยู่ในใบหลักแล้ว = ข้าม ──
    if (lists.files === "all") {
      const { data: lu } = await admin.from("asset_usages").select("id, asset_id, field").eq("module", "design_sheet").eq("record_id", L);
      const { data: wu } = await admin.from("asset_usages").select("asset_id, field").eq("module", "design_sheet").eq("record_id", W);
      const have = new Set(((wu ?? []) as Row[]).map((u) => `${u.asset_id}|${u.field}`));
      const ids: string[] = [];
      for (const u of (lu ?? []) as Row[]) {
        if (have.has(`${u.asset_id}|${u.field}`)) snap.skipped.push("file:" + String(u.asset_id));
        else ids.push(String(u.id));
      }
      const label = [wCode, winner.name].filter(Boolean).join(" ");
      const lLabel = [lCode, loser.name].filter(Boolean).join(" ");
      await move("asset_usages", "record_id", ids, L, W, { record_label: label }, { record_label: lLabel });
    }
    // ── เช็กลิสต์ "รออะไรอยู่" ──
    if (lists.checklist === "all") {
      const ids = await idsOf(admin, "erp_record_tasks", "record_id", L, (q) => q.eq("module_key", DESIGN_WAITING.moduleKey).eq("record_type", DESIGN_WAITING.recordType));
      await move("erp_record_tasks", "record_id", ids, L, W);
    }
    // ── เอกสาร: ตีราคา/ใบเสนอราคา/ใบแจ้ง/สเปก/ภาพต้นทุนที่บันทึกไว้ ──
    if (lists.quotes === "all") {
      for (const t of ["design_sheet_quotes", "design_sheet_notices", "design_sheet_cost_snapshots", "design_sheet_spec_pages", "design_sheet_spec_pins"])
        await move(t, "sheet_id", await idsOf(admin, t, "sheet_id", L), L, W);
      // สีในสเปก = 1 ใบ 1 แถว (คีย์ sheet_id) → ใบหลักยังไม่มีค่อยย้ายทั้งแถว
      {
        const { data: sc } = await admin.from("design_sheet_spec_colors").select("sheet_id").in("sheet_id", [W, L]);
        const scRows = (sc ?? []) as Row[];
        if (scRows.some((r) => r.sheet_id === L)) {
          if (scRows.some((r) => r.sheet_id === W)) snap.skipped.push("spec_colors");
          else { const m: Move = { table: "design_sheet_spec_colors", col: "sheet_id", ids: [L], from: L, to: W, whole: true }; await applyMove(admin, m); done.push(m); snap.moves.push(m); }
        }
      }
      // ใบเสนอราคา: คู่ (ใบงาน, ใบเสนอราคา) ห้ามซ้ำ → ใบหลักผูกใบเสนอราคาเดียวกันแล้ว = ข้าม
      const { data: lq } = await admin.from("design_sheet_quotations").select("id, quotation_id").eq("design_sheet_id", L);
      const { data: wq } = await admin.from("design_sheet_quotations").select("quotation_id").eq("design_sheet_id", W);
      const haveQ = new Set(((wq ?? []) as Row[]).map((r) => String(r.quotation_id)));
      const qIds = ((lq ?? []) as Row[]).filter((r) => !haveQ.has(String(r.quotation_id))).map((r) => String(r.id));
      await move("design_sheet_quotations", "design_sheet_id", qIds, L, W);
    }
    // ── รายการต้นทุน ตามช่อง "ต้นทุน": เลือกใบรอง = สลับ (ของใบหลักเดิมไปเก็บกับใบรอง ไม่หาย) ──
    if (costPick === "loser") {
      for (const t of ["design_sheet_cost_lines", "design_sheet_supplier_lines"]) {
        const wIds = await idsOf(admin, t, "sheet_id", W), lIds = await idsOf(admin, t, "sheet_id", L);
        await move(t, "sheet_id", wIds, W, L);
        await move(t, "sheet_id", lIds, L, W);
      }
    }
    // ── SKU ที่สร้างจากใบรอง ──
    if (lists.parent_skus === "all") await move("skus_v2", "design_sheet_id", await idsOf(admin, "skus_v2", "design_sheet_id", L), L, W);

    // ── ลิงก์อื่นที่ชี้ใบงาน (ย้ายตามเสมอ — ใบรองจะอยู่ในถังขยะ) ──
    for (const [t, c] of [["design_ideas", "promoted_sheet_id"], ["design_library_recipes", "design_sheet_id"], ["fabric_lay_patterns", "design_sheet_id"],
      ["erp_vector_files", "design_sheet_id"], ["work_log_entries", "sheet_id"], ["design_sheet_line_inbox", "sheet_id"]] as const)
      await move(t, c, await idsOf(admin, t, c, L), L, W);
    // ตั๋วงานช่าง (เก็บ id ใบงานเป็นลิสต์)
    {
      const { data: tickets } = await admin.from("pattern_tickets").select("id, design_sheet_ids").contains("design_sheet_ids", [L]);
      for (const tk of (tickets ?? []) as Row[]) {
        const old = (Array.isArray(tk.design_sheet_ids) ? tk.design_sheet_ids : []).map(String);
        const next = Array.from(new Set(old.map((x) => (x === L ? W : x))));
        const { error } = await admin.from("pattern_tickets").update({ design_sheet_ids: next }).eq("id", String(tk.id));
        if (error) throw new Error(`pattern_tickets: ${error.message}`);
        snap.arrays.push({ table: "pattern_tickets", id: String(tk.id), col: "design_sheet_ids", old });
      }
    }
    // กระดานวาด (1 ใบมีได้ 1 กระดาน) · ลิงก์ตัวอย่าง (1 ใบ 1 ลิงก์) — ใบหลักมีแล้ว = ไม่ย้าย
    {
      const { data: sk } = await admin.from("erp_canvas_sketches").select("id, entity_id").eq("entity_type", "design_sheet").in("entity_id", [W, L]);
      const rows = (sk ?? []) as Row[];
      const lSk = rows.find((r) => r.entity_id === L);
      if (lSk) {
        if (rows.some((r) => r.entity_id === W)) snap.skipped.push("sketch");
        else await move("erp_canvas_sketches", "entity_id", [String(lSk.id)], L, W);
      }
      const { data: st } = await admin.from("china_app_settings").select("skey, sval").in("skey", [SAMPLE_LINK_PREFIX + W, SAMPLE_LINK_PREFIX + L]);
      const sRows = (st ?? []) as Row[];
      const lS = sRows.find((r) => r.skey === SAMPLE_LINK_PREFIX + L);
      if (lS && lS.sval) {
        if (sRows.some((r) => r.skey === SAMPLE_LINK_PREFIX + W && r.sval)) snap.skipped.push("sample_link");
        else {
          await admin.from("china_app_settings").upsert({ skey: SAMPLE_LINK_PREFIX + W, sval: lS.sval, updated_at: new Date().toISOString() }, { onConflict: "skey" });
          snap.settings.push({ skey: SAMPLE_LINK_PREFIX + W, old: null, created: true });
        }
      }
    }

    // ── ค่าช่องของใบหลัก ──
    const patch = resolveWinnerPatch(winner, loser, { fields, lists }, lCode, canCost);
    snap.winner_patch = patch;
    const now = new Date().toISOString();
    if (Object.keys(patch).length) {
      const { error } = await admin.from("design_sheets").update({ ...patch, updated_at: now }).eq("id", W);
      if (error) throw new Error(error.message);
    }
    // ── ใบรอง → ถังขยะ + ป้ายรวมเข้า ──
    {
      const { error } = await admin.from("design_sheets").update({ is_active: false, merged_into_id: W, merged_at: now, updated_at: now }).eq("id", L);
      if (error) throw new Error(error.message);
    }
    const { data: rec, error: recErr } = await admin.from("design_sheet_merges").insert({
      winner_id: W, loser_id: L, winner_code: wCode, loser_code: lCode, snapshot: snap, merged_by: actor.id, merged_by_name: actor.name, merged_at: now,
    }).select("id").single();
    if (recErr) throw new Error(recErr.message);
    const mergeId = String((rec as Row).id);

    const moved = Object.fromEntries(snap.moves.filter((m) => m.to === W).map((m) => [m.table, m.ids.length]));
    await writeAudit(admin, {
      action: "merge", entityType: "design_sheet", entityId: W, actorId: actor.id, actorName: actor.name,
      metadata: { code: wCode, merged_from: lCode, merged_from_id: L, merge_id: mergeId, moved, skipped: snap.skipped, changes: auditDiff(winner, patch) },
    });
    await writeAudit(admin, {
      action: "merged_into", entityType: "design_sheet", entityId: L, actorId: actor.id, actorName: actor.name,
      metadata: { code: lCode, merged_into: wCode, merged_into_id: W, merge_id: mergeId, changes: auditDiff(loser, { is_active: false, merged_into_id: W }) },
    });
    return { mergeId, winnerCode: wCode, loserCode: lCode, skipped: snap.skipped };
  } catch (e) {
    // พังกลางทาง → ย้ายของที่ย้ายไปแล้วกลับ (ถอยหลัง) แล้วโยน error ต่อ
    for (const m of [...done].reverse()) { try { await applyMove(admin, m, true); } catch (x) { console.error("[design-sheet-merge] rollback", m.table, x); } }
    for (const f of snap.flags) { try { await admin.from(f.table).update({ [f.col]: f.old }).eq("id", f.id); } catch { /* ข้าม */ } }
    for (const a of snap.arrays) { try { await admin.from(a.table).update({ [a.col]: a.old }).eq("id", a.id); } catch { /* ข้าม */ } }
    for (const s of snap.settings) { try { if (s.created) await admin.from("china_app_settings").delete().eq("skey", s.skey); } catch { /* ข้าม */ } }
    throw e;
  }
}

/** ประวัติการรวมล่าสุดที่ยังย้อนได้ ของใบ (เป็นใบหลักหรือใบรองก็ได้) */
export async function latestMergeFor(admin: Admin, sheetId: string) {
  const { data } = await admin.from("design_sheet_merges").select("id, winner_id, loser_id, winner_code, loser_code, merged_at, merged_by_name, undone_at")
    .or(`winner_id.eq.${sheetId},loser_id.eq.${sheetId}`).is("undone_at", null).order("merged_at", { ascending: false }).limit(1);
  const r = ((data ?? []) as Row[])[0];
  if (!r) return null;
  return { ...r, can_undo: canUndoMerge(r.merged_at as string, r.undone_at as string | null) } as Row & { can_undo: boolean };
}

/** ย้อนการรวม: ใบรองกลับมาใช้งาน · แถวที่ย้ายกลับไปใบรอง · ช่องใบหลักคืนค่าเดิม (เฉพาะช่องที่ยังไม่ถูกแก้หลังรวม) */
export async function undoDesignSheetMerge(admin: Admin, mergeId: string, actor: MergeActor): Promise<{ winnerCode: string; loserCode: string; keptFields: string[] }> {
  const { data, error } = await admin.from("design_sheet_merges").select("*").eq("id", mergeId).maybeSingle();
  if (error) throw new Error(error.message);
  const rec = data as Row | null;
  if (!rec) throw new Error("ไม่พบประวัติการรวมนี้");
  if (rec.undone_at) throw new Error("ย้อนการรวมนี้ไปแล้ว");
  if (!canUndoMerge(rec.merged_at as string, null)) throw new Error("เกิน 30 วันแล้ว ย้อนการรวมไม่ได้");
  const snap = rec.snapshot as MergeSnapshot;
  const W = String(rec.winner_id), L = String(rec.loser_id);
  const loserNow = await loadSheet(admin, L);
  if (!loserNow) throw new Error("ใบที่ถูกรวมถูกลบถาวรไปแล้ว ย้อนไม่ได้");
  const winnerNow = await loadSheet(admin, W);

  for (const m of [...(snap.moves ?? [])].reverse()) await applyMove(admin, m, true);
  for (const f of snap.flags ?? []) await admin.from(f.table).update({ [f.col]: f.old }).eq("id", f.id);
  for (const a of snap.arrays ?? []) await admin.from(a.table).update({ [a.col]: a.old }).eq("id", a.id);
  for (const s of snap.settings ?? []) if (s.created) await admin.from("china_app_settings").delete().eq("skey", s.skey);

  // ช่องของใบหลัก: คืนค่าเดิมเฉพาะช่องที่ค่าตอนนี้ยังเท่ากับค่าที่รวมไว้
  const restore: Row = {}, keptFields: string[] = [];
  for (const [k, v] of Object.entries(snap.winner_patch ?? {})) {
    if (winnerNow && JSON.stringify(winnerNow[k] ?? null) !== JSON.stringify(v ?? null)) { keptFields.push(k); continue; }
    restore[k] = snap.winner_before?.[k] ?? null;
  }
  const now = new Date().toISOString();
  if (winnerNow && Object.keys(restore).length) await admin.from("design_sheets").update({ ...restore, updated_at: now }).eq("id", W);
  await admin.from("design_sheets").update({ is_active: snap.loser_before?.is_active ?? true, merged_into_id: null, merged_at: null, updated_at: now }).eq("id", L);
  await admin.from("design_sheet_merges").update({ undone_at: now, undone_by_name: actor.name }).eq("id", mergeId);

  const wCode = String(rec.winner_code ?? ""), lCode = String(rec.loser_code ?? "");
  await writeAudit(admin, {
    action: "merge_undo", entityType: "design_sheet", entityId: W, actorId: actor.id, actorName: actor.name,
    metadata: { code: wCode, split_from: lCode, merge_id: mergeId, kept_fields: keptFields, changes: winnerNow ? auditDiff(winnerNow, restore) : [] },
  });
  await writeAudit(admin, {
    action: "merge_undo", entityType: "design_sheet", entityId: L, actorId: actor.id, actorName: actor.name,
    metadata: { code: lCode, split_from: wCode, merge_id: mergeId, changes: auditDiff(loserNow, { is_active: snap.loser_before?.is_active ?? true, merged_into_id: null }) },
  });
  return { winnerCode: wCode, loserCode: lCode, keptFields };
}
