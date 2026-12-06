"use client";

/**
 * 📝 กล่องตรวจร่างจาก AI (ของกลาง) — โชว์บนป๊อป Parent SKU เมื่อมีร่างจาก Claude/Codex ที่พนักงานส่งมา
 *   เทียบ "ของเดิม → ร่าง" ทีละช่อง · ติ๊กเลือกช่อง · แก้ก่อนใช้ · ส่งกลับให้แก้ (พร้อมข้อความ) · ทิ้ง (กู้คืนได้ 30 วัน)
 *   ใช้ร่าง = บันทึกลงสินค้าตามทางกลาง (เก็บเวอร์ชันเก่า) + ปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ
 *   ช่องไทยที่มีคำแปลกลับ (Meaning) → โชว์ใต้ช่อง (ร่างของพนักงานต่างชาติ) · สลับภาษาหน้าจอ ไทย/EN ในกล่องได้
 * ข้อมูล: GET /api/ai-drafts?entity_id= · การกระทำ: POST /api/ai-drafts/<id> · เอกสาร docs/ai-connect.md
 * ไม่มีร่าง = ไม่แสดงอะไรเลย (ไม่กินที่)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { AI_CONNECT_LANGS, AI_PARENT_EXTRA_FIELDS, OPTION_ID_TABLES, extraValueLabel, AI_TEXT_FIELDS, DRAFT_STATUS_LABEL, aiFieldLabel, parseSkuKey, type AiConnectLang, type DraftStatus } from "@/lib/ai-connect";

type Draft = {
  id: string; entity_id: string; fields: Record<string, string>; base: Record<string, string | null>; meanings: Record<string, string>;
  note: string | null; lang: AiConnectLang; source: string; created_by: string | null; created_by_name: string | null;
  status: DraftStatus; review_note: string | null; reviewed_by_name: string | null; created_at: string; updated_at: string; stale: string[];
};

const VIA: Record<string, string> = { claude_code: "Claude Code", codex: "Codex", claude_app: "แอป Claude", chatgpt: "ChatGPT", other: "AI" };
const ago = (iso: string, en: boolean) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return en ? `${m} min ago` : `${m} นาทีที่แล้ว`;
  const h = Math.round(m / 60);
  if (h < 48) return en ? `${h} h ago` : `${h} ชม.ที่แล้ว`;
  return en ? `${Math.round(h / 24)} days ago` : `${Math.round(h / 24)} วันที่แล้ว`;
};
// ลำดับในกล่อง: ข้อความ → หมวด/รับประกัน/ขนาด/น้ำหนัก → สีของแต่ละ SKU (เรียงตามรหัส SKU)
const ORDER = [...AI_TEXT_FIELDS.map((f) => f.key as string), ...AI_PARENT_EXTRA_FIELDS.map((f) => f.key as string)];
const orderOf = (k: string) => { const i = ORDER.indexOf(k); return i >= 0 ? i : ORDER.length; };
/** ช่องที่แก้ก่อนใช้ในกล่องนี้ไม่ได้ (ต้องเลือกจากรายการ) — ไม่ชอบก็เอาติ๊กออก แล้วไปเลือกในฟอร์มสินค้า */
const PICK_ONLY = new Set(AI_PARENT_EXTRA_FIELDS.filter((f) => f.kind === "option" || f.kind === "bool").map((f) => f.key as string));

export function AiDraftReview({ entityId, canEdit, meId, onApplied }: {
  entityId: string;
  /** มีสิทธิ์แก้สินค้า (products.edit) — ไม่มี = ดูอย่างเดียว (คนร่างยังทิ้งร่างของตัวเองได้) */
  canEdit: boolean;
  meId?: string | null;
  /** ใช้ร่าง/ย้อนแล้ว → ป๊อปโหลดค่าใหม่ */
  onApplied?: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [current, setCurrent] = useState<Record<string, string | null>>({});
  const [labels, setLabels] = useState<{ skus: Record<string, string>; categories: Record<string, string> }>({ skus: {}, categories: {} });
  const [en, setEn] = useState(false);
  const [picked, setPicked] = useState<Record<string, Set<string>>>({});
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [returning, setReturning] = useState<{ id: string; note: string } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);
  const tt = (th: string, e: string) => (en ? e : th);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/ai-drafts?entity_id=${entityId}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setDrafts([]); return; }
      const rows = (j.data ?? []) as Draft[];
      setDrafts(rows); setCurrent(j.current ?? {}); setLabels({ skus: j.labels?.skus ?? {}, categories: j.labels?.categories ?? {} });
      setPicked(Object.fromEntries(rows.map((d) => [d.id, new Set(Object.keys(d.fields))])));
      setEdits({}); setEditing(null);
      if (rows.some((d) => d.lang === "en" && d.status !== "discarded") && !rows.some((d) => d.status === "pending" && d.lang === "th")) setEn(false);
    } catch { setDrafts([]); }
  }, [entityId]);
  useEffect(() => { setDrafts(null); void load(); }, [load]);

  const post = async (id: string, body: Record<string, unknown>) => {
    const r = await apiFetch(`/api/ai-drafts/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || tt("ทำรายการไม่สำเร็จ", "Something went wrong"));
    return j as { data: Draft; saved: string[] | null; round: string | null };
  };

  const apply = async (d: Draft) => {
    const fields = [...(picked[d.id] ?? new Set())];
    if (!fields.length) { toast.warning(tt("ติ๊กช่องที่จะใช้ก่อน", "Tick the fields to use first")); return; }
    setBusy(d.id);
    try {
      const j = await post(d.id, { action: "apply", fields, edits: edits[d.id] ?? {} });
      await onApplied?.();
      await load();
      const n = j.saved?.length ?? 0;
      if (j.round && n) {
        toast.undo(tt(`ใช้ร่างแล้ว ${n} ช่อง — เวอร์ชันเก่าเก็บไว้`, `Applied ${n} field(s) — old text kept`), async () => {
          const r = await apiFetch("/api/record-versions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ round_id: j.round, entity_id: entityId }) });
          if (r.ok) { toast.success(tt("ย้อนกลับแล้ว", "Undone")); await onApplied?.(); }
          else toast.error(tt("ย้อนกลับไม่สำเร็จ ลองที่ประวัติเวอร์ชัน", "Undo failed — try Version history"));
        }, { ms: 10000 });
      } else toast.success(tt("ข้อความตรงกับของเดิมอยู่แล้ว ปิดร่างให้แล้ว", "Text was already the same — draft closed"));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const sendBack = async () => {
    if (!returning) return;
    if (!returning.note.trim()) { toast.warning(tt("เขียนบอกด้วยว่าให้แก้อะไร", "Say what to change")); return; }
    setBusy(returning.id);
    try { await post(returning.id, { action: "return", note: returning.note }); setReturning(null); toast.success(tt("ส่งกลับแล้ว แจ้งคนร่างให้แล้ว", "Sent back — the writer was notified")); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const discard = async () => {
    const d = confirmDiscard; if (!d) return;
    setBusy(d.id);
    try {
      await post(d.id, { action: "discard" }); setConfirmDiscard(null); await load();
      toast.undo(tt("ทิ้งร่างแล้ว (กู้คืนได้ 30 วัน)", "Draft discarded (restorable for 30 days)"), async () => {
        try { await post(d.id, { action: "restore" }); await load(); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const restore = async (d: Draft) => {
    setBusy(d.id);
    try { await post(d.id, { action: "restore" }); toast.success(tt("กู้ร่างกลับมาแล้ว", "Draft restored")); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  if (!drafts || !drafts.length) return null;
  const open = drafts.filter((d) => d.status === "pending" || d.status === "returned");
  const old = drafts.filter((d) => d.status === "discarded");
  if (!open.length && !old.length) return null;

  return (
    <div className="mb-3 space-y-2">
      {open.map((d) => {
        const skuCode = (k: string) => { const s = parseSkuKey(k); return s ? labels.skus[s.skuId] ?? "SKU" : ""; };
        const keys = Object.keys(d.fields).sort((a, b) => orderOf(a) - orderOf(b) || skuCode(a).localeCompare(skuCode(b)) || a.localeCompare(b));
        const show = (k: string, v: string | null | undefined) => (k in OPTION_ID_TABLES && v ? labels.categories[v] ?? v : extraValueLabel(k, v, en ? "en" : "th"));
        const label = (k: string) => `${aiFieldLabel(k, en ? "en" : "th")}${skuCode(k) ? ` · ${skuCode(k)}` : ""}`;
        const sel = picked[d.id] ?? new Set<string>();
        const isEditing = editing === d.id;
        const st = DRAFT_STATUS_LABEL[d.status];
        const mine = !!meId && d.created_by === meId;
        return (
          <div key={d.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <Icon value="i:ai" className="text-amber-600" />
                  {tt("ร่างจาก AI", "AI draft")}
                  <span className={`rounded-full px-2 py-px text-[11px] font-medium ${d.status === "returned" ? "bg-sky-100 text-sky-700" : "bg-amber-100 text-amber-800"}`}>{en ? st.en : st.th}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {tt("ส่งโดย", "By")} {d.created_by_name ?? "-"} · {tt("ผ่าน", "via")} {VIA[d.source] ?? d.source}
                  {d.lang !== "th" && <> · <span className="text-slate-600">{tt("คนสั่งคุยกับ AI เป็น", "requester talks in")} {AI_CONNECT_LANGS.find((l) => l.key === d.lang)?.label ?? d.lang}</span></>} · {ago(d.created_at, en)}
                </div>
                {d.note && <div className="mt-1 text-[11px] text-slate-600">{tt("หมายเหตุ", "Note")}: {d.note}</div>}
                {d.status === "returned" && d.review_note && (
                  <div className="mt-1 rounded-md bg-sky-50 px-2 py-1 text-[11px] text-sky-800">{tt("ส่งกลับโดย", "Sent back by")} {d.reviewed_by_name}: {d.review_note}</div>
                )}
              </div>
              <div className="inline-flex shrink-0 overflow-hidden rounded-md border border-slate-200 text-[11px]">
                <button type="button" onClick={() => setEn(false)} className={`px-2 py-1 ${!en ? "bg-slate-800 text-white" : "bg-white text-slate-600"}`}>ไทย</button>
                <button type="button" onClick={() => setEn(true)} className={`px-2 py-1 ${en ? "bg-slate-800 text-white" : "bg-white text-slate-600"}`}>EN</button>
              </div>
            </div>

            <ul className="mt-2 divide-y divide-amber-100 rounded-lg border border-amber-100 bg-white">
              {keys.map((k) => {
                const val = edits[d.id]?.[k] ?? d.fields[k];
                const before = show(k, current[k]);
                return (
                  <li key={k} className="flex gap-2 px-2.5 py-2">
                    {canEdit && (
                      <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-violet-600" checked={sel.has(k)}
                        onChange={() => setPicked((p) => { const s = new Set(p[d.id] ?? []); if (s.has(k)) s.delete(k); else s.add(k); return { ...p, [d.id]: s }; })} />
                    )}
                    <div className="min-w-0 flex-1 text-xs leading-relaxed">
                      <div className="text-[11px] text-slate-500">
                        {label(k)} · {tt("เดิม", "was")}: <span className="text-slate-400 line-through">{(before ?? "").slice(0, 80) || tt("(ว่าง)", "(empty)")}{(before ?? "").length > 80 ? "…" : ""}</span>
                      </div>
                      {d.stale.includes(k) && <div className="text-[11px] text-rose-600">{tt("⚠ มีคนแก้ช่องนี้หลัง AI ร่าง — ใช้ร่างจะทับค่าล่าสุด", "⚠ Edited after the draft was written — applying overwrites the latest text")}</div>}
                      {isEditing && !PICK_ONLY.has(k) ? (
                        <textarea value={val} rows={k.includes("description") ? 6 : k.startsWith("name") ? 2 : 4}
                          onChange={(e) => setEdits((x) => ({ ...x, [d.id]: { ...(x[d.id] ?? {}), [k]: e.target.value } }))}
                          className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs" />
                      ) : (
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-800">{show(k, val)}{isEditing && PICK_ONLY.has(k) && <span className="ml-1 text-[10px] text-slate-400">{tt("(เลือกจากรายการ — ไม่ใช้ให้เอาติ๊กออก)", "(pick-list value — untick to skip)")}</span>}</p>
                      )}
                      {d.meanings?.[k] && <p className="mt-0.5 text-[11px] italic text-slate-500">Meaning: {d.meanings[k]}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>

            {returning?.id === d.id ? (
              <div className="mt-2 space-y-1.5">
                <textarea autoFocus value={returning.note} onChange={(e) => setReturning({ id: d.id, note: e.target.value })} rows={2}
                  placeholder={tt("บอกว่าให้แก้อะไร เช่น ผ้าหนา 12 ออนซ์ ไม่ใช่ 16 (AI ของคนร่างจะแปลให้เอง)", "What to change, e.g. it's 12 oz not 16")}
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs" />
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={() => setReturning(null)} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs">{tt("ยกเลิก", "Cancel")}</button>
                  <button type="button" disabled={busy === d.id} onClick={() => void sendBack()} className="h-8 rounded-md bg-sky-600 px-3 text-xs font-medium text-white disabled:opacity-60">{tt("ส่งกลับให้แก้", "Send back")}</button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {canEdit && d.status === "pending" && (
                  <button type="button" disabled={busy === d.id} onClick={() => void apply(d)}
                    className="h-8 flex-1 rounded-md bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-60 sm:flex-none">
                    {busy === d.id ? tt("กำลังบันทึก…", "Saving…") : tt(`ใช้ร่างนี้ (${sel.size})`, `Use draft (${sel.size})`)}
                  </button>
                )}
                {canEdit && d.status === "pending" && (
                  <button type="button" onClick={() => setEditing(isEditing ? null : d.id)} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs">
                    {isEditing ? tt("เสร็จแก้", "Done editing") : tt("แก้ก่อนใช้", "Edit first")}
                  </button>
                )}
                {canEdit && d.status === "pending" && (
                  <button type="button" onClick={() => setReturning({ id: d.id, note: "" })} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs">{tt("ส่งกลับให้แก้", "Send back")}</button>
                )}
                {(canEdit || mine) && (
                  <button type="button" onClick={() => setConfirmDiscard(d)} className="h-8 rounded-md border border-rose-200 bg-white px-3 text-xs text-rose-600">{tt("ทิ้งร่าง", "Discard")}</button>
                )}
              </div>
            )}
            <p className="mt-1.5 text-[10px] text-slate-400">{tt("ใช้แล้ว = บันทึกเหมือนปุ่มบันทึก · ค่าเดิมเก็บในประวัติเวอร์ชัน ย้อนได้ · Platform Description คำนวณใหม่เอง", "Applying saves like the Save button · old text kept in version history · Platform Description recalculates itself")}</p>
          </div>
        );
      })}

      {old.length > 0 && (
        <div className="text-[11px] text-slate-500">
          <button type="button" onClick={() => setShowOld((v) => !v)} className="hover:underline">{tt(`ร่างที่ทิ้งแล้ว (${old.length})`, `Discarded drafts (${old.length})`)} {showOld ? "▲" : "▼"}</button>
          {showOld && (
            <ul className="mt-1 space-y-1">
              {old.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-white px-2 py-1">
                  <span className="min-w-0 truncate">{d.created_by_name} · {Object.keys(d.fields).map((k) => aiFieldLabel(k, en ? "en" : "th")).join(", ")} · {ago(d.updated_at, en)}</span>
                  {(canEdit || d.created_by === meId) && <button type="button" disabled={busy === d.id} onClick={() => void restore(d)} className="shrink-0 text-violet-600 hover:underline">{tt("กู้คืน", "Restore")}</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDiscard}
        onClose={() => { if (!busy) setConfirmDiscard(null); }}
        onConfirm={() => void discard()}
        loading={!!busy}
        title={tt("ทิ้งร่างนี้?", "Discard this draft?")}
        message={tt("สินค้าไม่เปลี่ยน · กู้ร่างคืนได้ภายใน 30 วัน", "The product doesn't change · you can restore the draft within 30 days")}
        confirmText={tt("ทิ้งร่าง", "Discard")}
        variant="danger"
      />
    </div>
  );
}
