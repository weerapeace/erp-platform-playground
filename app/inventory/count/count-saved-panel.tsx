"use client";

/**
 * "บันทึกแล้วในรอบนี้" + "ต้องเติม" ของหน้านับสต๊อก (สเปกข้อ 4 · 5 · ภาคผนวก D · เจ้าของเลือกแบบ A + ข้อเสนอ 1-4 · 2026-12-07)
 *   - กดแถว/ดินสอ = ป๊อปแก้ (count-item-editor) · ติ๊กแถว = โหมดเลือก (components/select-mode) → สร้าง/ใส่/เอาออก Parent
 *   - ปุ่มรวม "อัปเดต SKU หลักที่ค้าง (N)" (สิทธิ์แก้สินค้า) → หน้ายืนยัน เก่า → ใหม่ ทีเดียว
 *   - โน้ต/แท็กต่อผลนับ (ชำรุด/ตัวอย่าง/รอตรวจ QC) กรองได้ · แท็บ "ต้องเติม" = ข้อมูลไม่ครบ
 *   - แท็กสินค้า (product_families) กรอง + ติด/ถอดหลายรายการ = count-tag-tools ของ session ฟอร์มสินค้าใหม่
 * ข้อมูลเสริม (SKU หลัก/ร่าง/Parent) = GET /api/inventory/count/edit · โหลดใหม่ทุกครั้งที่ผลนับเปลี่ยน
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { openBarcodePrint } from "@/components/barcode-print/open";
import type { CountLine, CountNewItem, CountSession, CountSkuSummary } from "@/app/api/inventory/count/route";
import { MISSING_LABEL, draftPending, newItemMissingData, parseNote, skuMissingData } from "@/lib/count-item-edit";
import { binLabel, savedRows, type SavedRow } from "./count-helpers";
import { fmtQty, getEditBundle, r2img, type EditBundle } from "./count-edit-api";
import type { EditorTarget } from "./count-item-editor";
import type { SyncItem } from "./count-master-sync";
import type { ParentPick } from "./count-parent-tools";
import type { FillItem } from "./count-fill-list";

// ส่วนที่ใช้ตอนกดเท่านั้น → โหลดทีหลัง (หน้านับเปิดเร็ว · perf-check 2026-12-07 โค้ดหน้าโต 25%)
const CountItemEditor = dynamic(() => import("./count-item-editor").then((m) => m.CountItemEditor), { ssr: false });
const CountMasterSyncDialog = dynamic(() => import("./count-master-sync").then((m) => m.CountMasterSyncDialog), { ssr: false });
const CountParentActions = dynamic(() => import("./count-parent-tools").then((m) => m.CountParentActions), { ssr: false });
const CountFillList = dynamic(() => import("./count-fill-list").then((m) => m.CountFillList), { ssr: false, loading: () => <div className="px-3 py-6 text-center text-sm text-slate-400">กำลังโหลด…</div> });
const BulkTagButtons = dynamic(() => import("./count-tag-tools").then((m) => m.BulkTagButtons), { ssr: false });
const CountTagBridge = dynamic(() => import("./count-tag-bridge"), { ssr: false, loading: () => <div className="h-9 max-w-sm rounded-lg border border-slate-200 bg-slate-50" /> });
/** ต้องมีแท็กครบทุกอันที่เลือก (กติกาเดียวกับ matchTags ของ count-tag-tools) */
const hasAllTags = (lineTags: string[] | undefined, filter: string[]) => !filter.length || filter.every((t) => (lineTags ?? []).includes(t));

const EMPTY: EditBundle = { masters: [], drafts: [], new_parents: {}, uom_names: {}, partner_names: {} };
const itemKey = (l: CountLine) => (l.product_id ? `sku:${l.product_id}` : `new:${l.new_item_id}`);

export function CountSavedPanel({ session, lines, newItems, skus, reload, onOpenInStation }: {
  session: CountSession; lines: CountLine[]; newItems: CountNewItem[]; skus: CountSkuSummary[];
  reload: () => Promise<void>; onOpenInStation: (line: CountLine) => void;
}) {
  const toast = useToast();
  const canEditProduct = usePermission("products.edit");
  const locked = session.status !== "counting";
  const [bundle, setBundle] = useState<EditBundle>(EMPTY);
  const [bundleErr, setBundleErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"saved" | "fill">("saved");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [lineTags, setLineTags] = useState<Record<string, string[]>>({});
  const tagReloadRef = useRef<(() => Promise<void>) | null>(null);
  const reloadTags = useCallback(async () => { await tagReloadRef.current?.(); }, []);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [syncAll, setSyncAll] = useState(false);

  const loadBundle = useCallback(async () => {
    try { setBundle(await getEditBundle(session.id)); setBundleErr(null); }
    catch (e) { setBundleErr(e instanceof Error ? e.message : "โหลดข้อมูลสินค้าไม่ได้"); }
  }, [session.id]);
  // โหลดใหม่เมื่อผลนับเปลี่ยน (บันทึก/ลบ/แก้)
  const linesSig = useMemo(() => lines.map((l) => `${l.id}:${l.counted_qty}:${l.location_code}`).join("|"), [lines]);
  useEffect(() => { void loadBundle(); }, [loadBundle, linesSig]);
  const reloadAll = useCallback(async () => { await reload(); await loadBundle(); }, [reload, loadBundle]);

  const masters = useMemo(() => new Map(bundle.masters.map((m) => [m.id, m])), [bundle.masters]);
  const drafts = useMemo(() => new Map(bundle.drafts.map((d) => [d.product_id, d])), [bundle.drafts]);
  const names = useMemo(() => ({ uoms: new Map(Object.entries(bundle.uom_names)), partners: new Map(Object.entries(bundle.partner_names)) }), [bundle]);
  const newById = useMemo(() => new Map(newItems.map((n) => [n.id, n])), [newItems]);

  const rows = useMemo(() => savedRows(lines, skus, newItems), [lines, skus, newItems]);
  const allTags = useMemo(() => [...new Set(rows.flatMap((r) => parseNote(r.line.note).tags))].sort(), [rows]);
  const shownRows = useMemo(() => rows
    .filter((r) => !tagFilter || parseNote(r.line.note).tags.includes(tagFilter))
    .filter((r) => hasAllTags(lineTags[r.line.id], tagIds))
    .slice(0, 300), [rows, tagFilter, lineTags, tagIds]);

  // ── ร่างที่รออัปเดต SKU หลัก ──
  const pending: SyncItem[] = useMemo(() => bundle.drafts
    .filter((d) => draftPending(masters.get(d.product_id), d))
    .map((d) => ({ master: masters.get(d.product_id)!, draft: d })), [bundle.drafts, masters]);
  const pendingSet = useMemo(() => new Set(pending.map((p) => p.master.id)), [pending]);

  // ── ต้องเติม (ต่อสินค้า) ──
  const fillItems: FillItem[] = useMemo(() => {
    const by = new Map<string, FillItem>();
    for (const r of rows) {
      const k = itemKey(r.line);
      const cur = by.get(k);
      if (cur) { cur.counted += Number(r.line.counted_qty ?? 0); continue; }
      let missing: FillItem["missing"] = [];
      if (r.line.product_id) {
        const m = masters.get(r.line.product_id);
        if (!m) continue;
        missing = skuMissingData(m, drafts.get(m.id)?.synced_at ? null : drafts.get(m.id)?.data);
      } else {
        const n = r.line.new_item_id ? newById.get(r.line.new_item_id) : undefined;
        if (!n) continue;
        missing = newItemMissingData(n);
      }
      by.set(k, { key: k, kind: r.kind, code: r.code, name: r.name, imageKey: r.imageKey, missing, counted: Number(r.line.counted_qty ?? 0), pendingMaster: !!r.line.product_id && pendingSet.has(r.line.product_id) });
    }
    return [...by.values()].filter((i) => i.missing.length > 0);
  }, [rows, masters, drafts, newById, pendingSet]);
  const itemTotal = useMemo(() => new Set(rows.map((r) => itemKey(r.line))).size, [rows]);

  // ── เลือกหลายรายการ (ของกลาง select-mode · ติ๊ก = เข้าโหมดเอง) ──
  const order = useMemo(() => [...new Set(shownRows.map((r) => itemKey(r.line)))], [shownRows]);
  const sm = useSelectMode({ order, selected, onChange: setSelected, enabled: !locked && tab === "saved" });
  useEffect(() => { setSelected((s) => { const keep = new Set([...s].filter((k) => order.includes(k))); return keep.size === s.size ? s : keep; }); }, [order]);
  const picks: ParentPick[] = useMemo(() => [...selected].map((k): ParentPick | null => {
    if (k.startsWith("sku:")) {
      const m = masters.get(k.slice(4)); if (!m) return null;
      const d = drafts.get(m.id)?.data;
      return { key: k, id: m.id, kind: "sku", code: m.code, name: m.name_th ?? "", cover: m.cover_image_r2_key, families: m.families,
        uom_id: (d?.uom_id as string) ?? m.uom_id, partner_id: (d?.buy_partner_id as string) ?? m.seller_partner_id, parent_sku_id: m.parent_sku_id, parent_code: m.parent_code };
    }
    const n = newById.get(k.slice(4)); if (!n) return null;
    const p = bundle.new_parents[n.id];
    const dd = (n.data ?? {}) as Record<string, unknown>;
    return { key: k, id: n.id, kind: "new", code: n.temp_code, name: n.name ?? "", cover: n.images?.find((i) => i.primary)?.key ?? n.images?.[0]?.key ?? null,
      families: [], uom_id: (dd.uom_id as string) ?? null, partner_id: null, parent_sku_id: p?.id ?? null, parent_code: p?.code ?? null };
  }).filter((x): x is ParentPick => !!x), [selected, masters, drafts, newById, bundle.new_parents]);

  const openEditor = (row: SavedRow | FillItem, focus?: string) => {
    const k = "line" in row ? itemKey(row.line) : row.key;
    const code = row.code;
    if (k.startsWith("sku:")) {
      if (!masters.get(k.slice(4))) { toast.info(bundleErr ?? "กำลังโหลดข้อมูลสินค้า ลองอีกครั้ง"); void loadBundle(); return; }
      setEditor({ kind: "sku", productId: k.slice(4), code, focus });
    } else setEditor({ kind: "new", newItemId: k.slice(4), code, focus });
  };

  const tabCls = (on: boolean) => `h-9 border-b-2 px-3 text-sm ${on ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-slate-500 hover:text-slate-700"}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-2">
        <button type="button" onClick={() => setTab("saved")} className={tabCls(tab === "saved")}>บันทึกแล้วในรอบนี้ ({rows.length})</button>
        <button type="button" onClick={() => setTab("fill")} className={tabCls(tab === "fill")}>
          ต้องเติม {fillItems.length > 0 && <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-800">{fillItems.length}</span>}
        </button>
        <span className="flex-1" />
        {canEditProduct && !locked && pending.length > 0 && (
          <button type="button" onClick={() => setSyncAll(true)} className="my-1 h-8 rounded-lg border border-blue-300 bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100">
            <Icon name="upload" /> อัปเดต SKU หลักที่ค้าง ({pending.length})
          </button>
        )}
      </div>
      {bundleErr && <div className="border-b border-red-100 bg-red-50 px-3 py-1.5 text-xs text-red-700">{bundleErr} <button type="button" onClick={() => void loadBundle()} className="underline">ลองใหม่</button></div>}

      {tab === "fill" ? (
        <CountFillList items={fillItems} total={itemTotal} onFix={(i, focus) => openEditor(i, focus)} />
      ) : rows.length === 0 ? (
        <div className="px-3 py-8 text-center text-sm text-slate-400">ยังไม่มีรายการที่นับ — เริ่มจากใส่ช่องเก็บแล้วสแกนสินค้า</div>
      ) : (
        <>
          <div className="space-y-2 px-3 pt-2">
            <CountTagBridge lines={lines} newItems={newItems} value={tagIds} onChange={setTagIds} onLineTags={setLineTags} reloadRef={tagReloadRef} />
            {allTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-xs">
                <span className="text-slate-500">โน้ต:</span>
                <button type="button" onClick={() => setTagFilter(null)} className={`rounded-full border px-2 py-0.5 ${tagFilter == null ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>ทั้งหมด</button>
                {allTags.map((t) => (
                  <button key={t} type="button" onClick={() => setTagFilter(tagFilter === t ? null : t)} className={`rounded-full border px-2 py-0.5 ${tagFilter === t ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600"}`}>{t}</button>
                ))}
              </div>
            )}
            {sm.mode && (
              <div className="space-y-1.5">
                <SelectModeBar count={selected.size} total={order.length} onAll={sm.selectAll} onClear={sm.exit} unit="รายการ" />
                <div className="flex flex-wrap items-center gap-1.5">
                  <CountParentActions picks={picks} locked={locked} onDone={async () => { setSelected(new Set()); await reloadAll(); }} />
                  <BulkTagButtons disabled={locked}
                    skuIds={[...selected].filter((k) => k.startsWith("sku:")).map((k) => k.slice(4))}
                    newItemIds={[...selected].filter((k) => k.startsWith("new:")).map((k) => k.slice(4))}
                    onDone={async () => { await reloadAll(); await reloadTags(); }} />
                </div>
              </div>
            )}
          </div>
          <ul className="divide-y divide-slate-50">
            {shownRows.map((row) => {
              const k = itemKey(row.line);
              const on = selected.has(k);
              const m = row.line.product_id ? masters.get(row.line.product_id) : undefined;
              const nParent = row.line.new_item_id && !row.line.product_id ? bundle.new_parents[row.line.new_item_id] : undefined;
              const parentCode = m?.parent_code ?? nParent?.code ?? null;
              const note = parseNote(row.line.note);
              const d = m ? drafts.get(m.id) : undefined;
              const miss = m ? skuMissingData(m, d?.synced_at ? null : d?.data) : row.line.new_item_id ? newItemMissingData(newById.get(row.line.new_item_id) ?? {}) : [];
              return (
                <li key={row.line.id} {...(locked ? {} : sm.pressProps(k))}
                  className={`flex flex-wrap items-center gap-2 px-3 py-2 text-sm ${on ? "bg-blue-50/60" : ""}`}>
                  {!locked && (
                    <input type="checkbox" checked={on} aria-label={`เลือก ${row.code}`} onClick={(e) => { e.stopPropagation(); sm.pick(k, e); }} onChange={() => {}} className="h-4 w-4 shrink-0" />
                  )}
                  <button type="button" onClick={(e) => (sm.mode ? sm.pick(k, e) : openEditor(row))} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-100">{row.imageKey && <img src={r2img(row.imageKey, 96)} alt="" className="h-full w-full object-cover" />}</div>
                    <div className="min-w-0">
                      <div className="truncate"><span className="font-mono text-xs text-slate-500">{row.code}</span> <span className="text-slate-700">{row.name}</span></div>
                      <div className="text-xs text-slate-500">{binLabel(row.line.location_code)} · นับ <b className="font-semibold text-slate-700">{fmtQty(Number(row.line.counted_qty))}</b>{note.text && <span className="ml-1 text-slate-400">· {note.text}</span>}</div>
                    </div>
                  </button>
                  <div className="flex flex-wrap items-center gap-1">
                    {note.tags.map((t) => <span key={t} className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">{t}</span>)}
                    {parentCode ? <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[11px] text-violet-700" title={nParent ? "จำไว้ ผูกตอนได้ SKU จริง" : "Parent SKU"}><Icon name="hierarchy-2" /> {parentCode}{nParent ? " (รอ)" : ""}</span> : null}
                    {m && pendingSet.has(m.id) && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700">แก้ในรอบ · รออัปเดต SKU หลัก</span>}
                    {miss.length > 0 && <button type="button" onClick={() => openEditor(row)} className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700 hover:bg-amber-100">ขาด{miss.map((x) => MISSING_LABEL[x]).join("/")}</button>}
                    {row.labelReady
                      ? <button type="button" onClick={() => openBarcodePrint([{ skuId: row.line.product_id, qty: Math.max(1, Number(row.line.counted_qty) || 1) }])} title="เปิดหน้าพิมพ์ฉลาก (จำนวนดวง = จำนวนที่นับ · แก้ได้)" className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700 hover:bg-emerald-100"><Icon name="printer" /> พิมพ์ฉลาก</button>
                      : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">รอรหัส SKU</span>}
                    <button type="button" onClick={() => openEditor(row)} title={locked ? "ดู" : "แก้"} className="p-1 text-slate-400 hover:text-blue-600"><Icon name={locked ? "eye" : "pencil"} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
          {shownRows.length === 0 && <div className="px-3 py-6 text-center text-sm text-slate-400">ไม่มีรายการตรงตัวกรอง</div>}
          {rows.length > shownRows.length && shownRows.length >= 300 && <div className="px-3 py-2 text-xs text-slate-400">แสดง {shownRows.length} รายการล่าสุด</div>}
        </>
      )}

      {editor && (
        <CountItemEditor key={editor.kind === "sku" ? editor.productId : editor.newItemId} target={editor} countId={session.id} locked={locked}
          lines={lines} newItems={newItems}
          master={editor.kind === "sku" ? masters.get(editor.productId) : undefined}
          draft={editor.kind === "sku" ? drafts.get(editor.productId) : undefined}
          newParent={editor.kind === "new" ? bundle.new_parents[editor.newItemId] ?? null : null}
          names={names} onClose={() => setEditor(null)} reloadAll={reloadAll} onOpenInStation={onOpenInStation} />
      )}
      {syncAll && (
        <CountMasterSyncDialog open items={pending} countId={session.id} names={names}
          onClose={() => setSyncAll(false)} onDone={reloadAll} />
      )}
    </div>
  );
}
