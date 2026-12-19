"use client";

/**
 * สินค้าใหม่รอรูป (/inventory/count/new-items) — 2026-12-16
 *   ระหว่างนับเจอของไม่มีในระบบ → ใส่ชื่อชั่วคราว + จำนวน ได้รหัส NEW-xxxx (หน้านับ) → มาโผล่ที่นี่
 *   ฝ่ายถ่ายรูป: ใส่รูป 3 แบบ (รูปสินค้า · รายละเอียด · ขนาด) — วางทีเดียวทั้งหมด ระบบเดาแบบให้ เปลี่ยนได้
 *   แล้วเปิด "กรอกข้อมูล" → ฟอร์มสินค้ากลาง (ProductFormModal): AI อ่านรูป · ค้นจากรูปว่ามีของเดิมไหม · อนุมัติสร้าง SKU จริง
 *   ลบ = ลบแบบเก็บไว้ (ย้อนกลับได้จากแจ้งเตือน) · ทุกการแก้ลง audit ที่ /api/inventory/count
 *   ส่งฝ่ายถ่ายรูป (ข้อ 2.2): แต่ละชิ้นเลือก ส่ง (งานใหม่ / เพิ่มเข้างานเดิม) หรือ ไม่ส่ง (สต๊อกอย่างเดียว) · ติ๊กหลายชิ้นส่งทีเดียวได้ · เปลี่ยนใจได้
 *   ข้อมูล: /api/inventory/count/new-product op list_pending / photo_send · บันทึก: /api/inventory/count action save_new_item
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useFileDrop } from "@/components/file-drop";
import { openLabelPrint } from "@/components/barcode-print/open";
import { LabelQtyModePicker, useLabelQtyMode } from "@/components/barcode-print/qty-mode";
import { ERPModal } from "@/components/modal";
import { Choice } from "@/components/choice";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { CreativeTaskPicker, type CreativeTaskPickerValue } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import { dataToDraft, draftToData } from "@/lib/count-new-product";
import { PHOTO_SLOTS, PHOTO_SLOT_LABEL, guessSlots, type PhotoSlot } from "@/lib/product-photo-read";
import type { CountNewItem } from "@/app/api/inventory/count/route";

const ProductFormModal = dynamic(() => import("../new-product-form"), { ssr: false });

type Img = { key: string; primary?: boolean; slot?: PhotoSlot };
type Row = CountNewItem & {
  images: Img[];
  count: { id: string; count_no: string | null; status: string | null; trial: boolean } | null;
  counted: { qty: number; bins: string[] };
};
type Filter = "need_photo" | "has_photo" | "no_send" | "all";
type PhotoState = { send: boolean; task_id?: string | null; task_no?: string | null; subtask_id?: string | null } | null;
const photoOf = (r: Row): PhotoState => { const p = ((r.data ?? {}) as Record<string, unknown>).photo; return p && typeof p === "object" ? (p as PhotoState) : null; };
const noSend = (r: Row) => photoOf(r)?.send === false;

const img = (k: string, w = 240) => `/api/r2-image?key=${encodeURIComponent(k)}&w=${w}`;
const hasProductPhoto = (r: Row) => (r.images ?? []).some((x) => (x.slot ?? "product") === "product");

async function post(url: string, body: Record<string, unknown>) {
  const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `(${res.status})`);
  return j;
}
/** ส่งรูปจากฝ่ายถ่ายรูป — ย่อไม่เกิน 2400px (ใช้ต่อเป็นรูปขายได้) */
async function uploadPhotos(files: File[]): Promise<{ keys: string[]; errors: string[] }> {
  const { prepareResizedImage, uploadPreparedImage } = await import("@/components/image-attach");
  const keys: string[] = [], errors: string[] = [];
  for (const f of files) {
    try {
      let p = f; try { p = await prepareResizedImage(f, 2400); } catch { /* ส่งตัวเดิม */ }
      keys.push((await uploadPreparedImage(p, { folder: "stock-count" })).r2_key);
    } catch (e) { errors.push(e instanceof Error ? e.message : "upload failed"); }
  }
  return { keys, errors };
}

export default function NewItemsPage() {
  const t = useT();
  const toast = useToast();
  const canView = usePermission("stock.view");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("need_photo");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<Record<string, number>>({});
  const [formId, setFormId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sendIds, setSendIds] = useState<string[] | null>(null);
  const focusId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("id") : null;

  const load = useCallback(async () => {
    setErr(null);
    try { const j = await post("/api/inventory/count/new-product", { op: "list_pending" }); setRows(j.rows as Row[]); }
    catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Load failed")); }
  }, [t]);
  useEffect(() => { if (canView) void load(); }, [canView, load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (focusId && filter === "all" ? r.id === focusId : true))
      .filter((r) => (filter === "all" ? true : filter === "no_send" ? noSend(r) : filter === "need_photo" ? !noSend(r) && !hasProductPhoto(r) : !noSend(r) && hasProductPhoto(r)))
      .filter((r) => !s || r.temp_code.toLowerCase().includes(s) || (r.name ?? "").toLowerCase().includes(s) || (r.count?.count_no ?? "").toLowerCase().includes(s));
  }, [rows, filter, q, focusId]);
  const nNeed = (rows ?? []).filter((r) => !noSend(r) && !hasProductPhoto(r)).length;
  const nNo = (rows ?? []).filter(noSend).length;
  // ลิงก์จากงานย่อยใน /tasks (?id=) → เปิดแท็บทั้งหมดแล้วโชว์ชิ้นนั้น
  useEffect(() => { if (focusId) setFilter("all"); }, [focusId]);
  const sm = useSelectMode({ order: shown.map((r) => r.id), selected: picked, onChange: setPicked });
  // พิมพ์ป้ายรหัสชั่วคราว (ทีละชิ้น / ที่เลือก / ทั้งหมดที่แสดง) — หน้าพิมพ์กลางเดิม · จำนวนดวงตามตัวเลือก
  const qm = useLabelQtyMode();
  const printLabels = (rs: Row[]) => {
    const r0 = openLabelPrint(rs.map((r) => ({ code: r.temp_code, name: r.name, qty: qm.qtyFor(r.counted.qty), loc: r.counted.bins.join(", ") || null, date: r.updated_at })));
    if (!r0.opened) toast.info(t("ไม่มีรายการให้พิมพ์", "Nothing to print"));
  };

  const patchRow = (id: string, fn: (r: Row) => Row) => setRows((rs) => (rs ?? []).map((r) => (r.id === id ? fn(r) : r)));
  const saveImages = async (r: Row, images: Img[], undoMsg?: string) => {
    const before = r.images ?? [];
    patchRow(r.id, (x) => ({ ...x, images }));
    try {
      await post("/api/inventory/count", { action: "save_new_item", item: { id: r.id, images } });
      if (undoMsg) toast.undo(undoMsg, () => void saveImages({ ...r, images }, before));
    } catch (e) { patchRow(r.id, (x) => ({ ...x, images: before })); toast.error(e instanceof Error ? e.message : t("บันทึกรูปไม่สำเร็จ", "Could not save photos")); }
  };
  const addPhotos = async (r: Row, files: File[], slot?: PhotoSlot) => {
    if (!files.length) return;
    setBusy((b) => ({ ...b, [r.id]: (b[r.id] ?? 0) + files.length }));
    const { keys, errors } = await uploadPhotos(files);
    setBusy((b) => ({ ...b, [r.id]: Math.max(0, (b[r.id] ?? 0) - files.length) }));
    if (errors.length) toast.error(errors.join(" · "));
    if (!keys.length) return;
    const cur = rows?.find((x) => x.id === r.id)?.images ?? r.images ?? [];
    const slots = slot ? keys.map(() => slot) : guessSlots(files.slice(0, keys.length).map((f) => f.name), cur.map((x) => x.slot ?? "product"));
    const add: Img[] = keys.map((k, i) => ({ key: k, slot: slots[i], primary: !cur.some((x) => x.primary) && i === 0 && slots[i] === "product" }));
    await saveImages({ ...r, images: cur }, [...cur, ...add]);
    if (!slot && keys.length > 1) toast.info(t("ระบบเดาแบบรูปให้แล้ว — ถ้าไม่ตรง เปลี่ยนที่ป้ายใต้รูป", "Photo types guessed — change them on the label under each photo if wrong"));
  };
  const remove = async (r: Row) => {
    try {
      await post("/api/inventory/count", { action: "delete_new_item", id: r.id });
      setRows((rs) => (rs ?? []).filter((x) => x.id !== r.id));
      toast.undo(t(`ลบ ${r.temp_code} แล้ว (ผลนับของมันถูกเก็บไว้)`, `Deleted ${r.temp_code} (its counts are kept)`), async () => {
        try { await post("/api/inventory/count", { action: "restore_new_item", id: r.id }); void load(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
  };

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;
  const formRow = formId ? rows?.find((r) => r.id === formId) ?? null : null;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/inventory/count" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={t("กลับหน้านับสต๊อก", "Back to stock count")}><Icon name="arrow-left" /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold text-slate-800">{t("สินค้าใหม่รอรูป", "New items waiting for photos")}</h1>
            <p className="text-xs text-slate-500">{t("ของที่เจอตอนนับแต่ยังไม่มีในระบบ · ฝ่ายถ่ายรูปใส่รูป 3 แบบ แล้วให้ AI ช่วยอ่านสี/วัสดุ/ขนาด ก่อนสร้าง SKU จริง", "Items found while counting that are not in the system yet · the photo team adds 3 photo types, then AI reads color/material/size before a real SKU is created")}</p>
          </div>
          <button type="button" onClick={() => void load()} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="refresh" /> {t("โหลดใหม่", "Reload")}</button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ScrollTabs activeKey={filter} onChange={(k) => setFilter(k as Filter)} items={[
            { key: "need_photo", label: t("รอรูป", "Need photos"), count: rows ? nNeed : null },
            { key: "has_photo", label: t("มีรูปแล้ว · รอกรอก/อนุมัติ", "Has photos · to fill/approve"), count: rows ? rows.length - nNeed - nNo : null },
            { key: "no_send", label: t("ไม่ส่ง · สต๊อกอย่างเดียว", "Not sent · stock only"), count: rows ? nNo : null },
            { key: "all", label: t("ทั้งหมด", "All"), count: rows?.length ?? null },
          ]} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นรหัส NEW- / ชื่อ / รอบนับ", "Search NEW- code / name / round")}
            className="h-9 min-w-[12rem] flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 sm:max-w-xs" />
        </div>
        {shown.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <LabelQtyModePicker state={qm} />
            <button type="button" onClick={() => printLabels(shown)} className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700">
              <Icon name="printer" /> {t(`พิมพ์ป้ายทั้งหมด (${shown.length})`, `Print all labels (${shown.length})`)}
            </button>
          </div>
        )}

        {err && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"><Icon name="alert-triangle" /> {err} <button type="button" onClick={() => void load()} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button></div>}
        {!rows && !err && <LoadingState />}
        {rows && shown.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
            {filter === "need_photo" ? t("ไม่มีสินค้าใหม่ที่รอรูป", "No new items waiting for photos") : t("ไม่มีรายการ", "Nothing here")}
          </div>
        )}

        {sm.mode && (
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-2">
            <SelectModeBar count={picked.size} total={shown.length} onAll={sm.selectAll} onClear={sm.exit} unit={t("ชิ้น", "items")} />
            <button type="button" onClick={() => printLabels(shown.filter((r) => picked.has(r.id)))} className="h-9 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-sm font-medium text-emerald-700 hover:bg-emerald-100"><Icon name="printer" /> {t(`พิมพ์ป้ายที่เลือก (${picked.size})`, `Print selected (${picked.size})`)}</button>
            <button type="button" onClick={() => setSendIds([...picked])} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"><Icon name="camera" /> {t(`ส่งถ่ายรูป / ไม่ส่ง (${picked.size})`, `Send to photo / not (${picked.size})`)}</button>
          </div>
        )}
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((r) => (
            <ItemCard key={r.id} row={r} busy={(busy[r.id] ?? 0) > 0} onPrint={() => printLabels([r])}
              checked={picked.has(r.id)} onCheck={(e) => sm.pick(r.id, e)} onSend={() => setSendIds([r.id])}
              onAdd={(files, slot) => void addPhotos(r, files, slot)}
              onSlot={(key, slot) => void saveImages(r, r.images.map((x) => (x.key === key ? { ...x, slot } : x)))}
              onRemoveImg={(key) => void saveImages(r, r.images.filter((x) => x.key !== key), t("เอารูปออกแล้ว", "Photo removed"))}
              onOpen={() => setFormId(r.id)} onDelete={() => void remove(r)} />
          ))}
        </div>
      </div>

      {sendIds && (
        <PhotoSendModal rows={(rows ?? []).filter((r) => sendIds.includes(r.id))} onClose={() => setSendIds(null)}
          onDone={() => { setSendIds(null); setPicked(new Set()); void load(); }} />
      )}
      {formRow && (
        <ProductFormModal mode="new-saved" title={`${t("ข้อมูลสินค้า", "Product info")} · ${formRow.temp_code}`}
          initial={{ draft: dataToDraft((formRow.data ?? {}) as Record<string, unknown>), name: formRow.name ?? "", parent: null }} lockParent
          itemId={formRow.id} tempCode={formRow.temp_code} qty={formRow.counted.qty} disabled={formRow.count?.trial}
          description={formRow.count?.trial ? t("รอบทดลองนับ — สร้าง SKU จริงไม่ได้", "Trial count round — a real SKU cannot be created") : undefined}
          images={{
            list: formRow.images.map((im) => ({ id: im.key, key: im.key, slot: im.slot ?? "product", url: img(im.key), primary: !!im.primary, removable: true })),
            onAdd: (fs) => void addPhotos(formRow, fs),
            onRemove: (id) => void saveImages(formRow, formRow.images.filter((x) => x.key !== id), t("เอารูปออกแล้ว", "Photo removed")),
            onPrimary: (id) => void saveImages(formRow, formRow.images.map((x) => ({ ...x, primary: x.key === id }))),
            onSlot: (id, slot) => void saveImages(formRow, formRow.images.map((x) => (x.key === id ? { ...x, slot } : x))),
            busy: (busy[formRow.id] ?? 0) > 0, note: t("รูปบันทึกทันทีที่ใส่", "Photos save as soon as they are added"),
          }}
          onSave={async (v) => {
            try {
              const j = await post("/api/inventory/count", { action: "save_new_item", item: { id: formRow.id, name: v.name.trim(), data: { ...(formRow.data ?? {}), ...draftToData(v.draft) } } });
              patchRow(formRow.id, (x) => ({ ...x, ...(j.item as CountNewItem), images: x.images }));
              toast.success(t("บันทึกแล้ว", "Saved"));
              return true;
            } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); return false; }
          }}
          onClose={() => setFormId(null)}
          onApproved={() => { setFormId(null); void load(); }} />
      )}
    </PlaygroundShell>
  );
}

function ItemCard({ row: r, busy, checked, onCheck, onSend, onAdd, onSlot, onRemoveImg, onOpen, onDelete, onPrint }: {
  row: Row; busy: boolean; onPrint: () => void; checked: boolean; onCheck: (e: React.MouseEvent) => void; onSend: () => void;
  onAdd: (files: File[], slot?: PhotoSlot) => void;
  onSlot: (key: string, slot: PhotoSlot) => void;
  onRemoveImg: (key: string) => void;
  onOpen: () => void; onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const drop = useFileDrop((files) => onAdd(files), { accept: "image/", onReject: () => toast.error(t("วางได้เฉพาะรูป", "Images only")) });
  const d = (r.data ?? {}) as Record<string, unknown>;
  const summary = [d.type_name, d.color].filter(Boolean).join(" · ");
  const ph = photoOf(r);
  return (
    <div {...drop.guard} className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-start gap-2">
        <input type="checkbox" checked={checked} readOnly onClick={(e) => { e.stopPropagation(); onCheck(e); }} aria-label={t(`เลือก ${r.temp_code}`, `Select ${r.temp_code}`)} className="mt-1 h-4 w-4 accent-blue-600" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-semibold text-slate-800">{r.temp_code}</span>
            {r.count?.trial && <span className="rounded bg-violet-50 px-1.5 text-[11px] text-violet-700">{t("รอบทดลอง", "Trial round")}</span>}
            {r.count?.count_no && <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">{t("รอบ", "Round")} {r.count.count_no}</span>}
          </div>
          <div className="truncate text-sm text-slate-700">{r.name || t("ยังไม่มีชื่อ", "No name yet")}{summary ? <span className="text-slate-400"> · {summary}</span> : null}</div>
          <button type="button" onClick={onSend} title={t("ส่งให้ฝ่ายถ่ายรูป หรือไม่ส่ง (เปลี่ยนได้)", "Send to the photo team or not (changeable)")}
            className={`mt-0.5 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] ${ph?.send ? "border-blue-200 bg-blue-50 text-blue-700" : ph?.send === false ? "border-slate-200 bg-slate-50 text-slate-600" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
            <Icon name="camera" />
            {ph?.send ? t(`ส่งถ่ายรูปแล้ว · งาน ${ph.task_no ?? ""}`, `Sent to photo · task ${ph.task_no ?? ""}`) : ph?.send === false ? t("ไม่ส่ง · ทำสต๊อกอย่างเดียว", "Not sent · stock only") : t("ยังไม่ส่งถ่ายรูป — กดเลือก", "Not sent to photo yet — choose")}
          </button>
          {ph?.send && ph.task_id && <a href={`/tasks?task=${ph.task_id}`} className="ml-1.5 text-[11px] text-blue-600 hover:underline">{t("เปิดงาน", "Open task")}</a>}
          <div className="text-[12px] text-slate-500">{t("นับได้", "Counted")} <b>{r.counted.qty}</b>{r.counted.bins.length ? ` · ${t("ช่อง", "Bin")} ${r.counted.bins.join(", ")}` : ""}</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={onPrint} title={t("พิมพ์ป้ายรหัสชั่วคราว", "Print temp-code label")}
            className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon name="printer" /> <span className="hidden sm:inline">{t("ป้าย", "Label")}</span></button>
          <button type="button" onClick={onOpen} className="h-8 rounded-lg border border-blue-200 px-2.5 text-xs text-blue-700 hover:bg-blue-50"><Icon name="sparkles" /> {t("กรอกข้อมูล / AI อ่านรูป", "Fill info / AI read")}</button>
          <button type="button" onClick={onDelete} title={t("ลบ (ย้อนกลับได้)", "Delete (undoable)")} aria-label={t("ลบ", "Delete")} className="grid h-8 w-8 place-items-center rounded-lg text-red-500 hover:bg-red-50"><Icon name="trash" /></button>
        </div>
      </div>

      <div {...drop.zone(`new-item-${r.id}`)} className={`mt-2 grid grid-cols-3 gap-2 rounded-lg p-1 ${drop.over ? "bg-blue-50 ring-2 ring-blue-300" : ""}`}>
        {PHOTO_SLOTS.map((slot) => {
          const list = (r.images ?? []).filter((x) => (x.slot ?? "product") === slot);
          return (
            <div key={slot} className="min-w-0">
              <div className="mb-1 text-[11px] font-medium text-slate-500">{t(PHOTO_SLOT_LABEL[slot].th, PHOTO_SLOT_LABEL[slot].en)}</div>
              <div className="flex flex-wrap gap-1">
                {list.map((im) => (
                  <div key={im.key} className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200">
                    <img src={img(im.key, 160)} alt="" className="h-full w-full object-cover" />
                    <button type="button" onClick={() => onRemoveImg(im.key)} aria-label={t("เอารูปออก", "Remove photo")} className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[10px] text-red-600 shadow"><Icon name="x" /></button>
                    <select value={im.slot ?? "product"} onChange={(e) => onSlot(im.key, e.target.value as PhotoSlot)} title={t("แบบรูป", "Photo type")}
                      className="absolute inset-x-0 bottom-0 h-5 w-full appearance-none bg-slate-800/75 text-center text-[10px] text-white outline-none">
                      {PHOTO_SLOTS.map((sl) => <option key={sl} value={sl}>{t(PHOTO_SLOT_LABEL[sl].th, PHOTO_SLOT_LABEL[sl].en)}</option>)}
                    </select>
                  </div>
                ))}
                <label className="grid h-20 w-20 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-slate-200 text-slate-400 hover:border-blue-300 hover:text-blue-500">
                  <Icon name={busy ? "refresh" : "plus"} className={busy ? "animate-spin" : ""} />
                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; onAdd(fs, slot); }} />
                </label>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 text-[11px] text-slate-400">{t("ลากรูปทั้งหมดมาวางบนการ์ดนี้ทีเดียวได้ — ระบบเดาว่ารูปไหนเป็นแบบไหน", "Drop all photos onto this card at once — the system guesses which photo is which")}</div>
    </div>
  );
}

/** ส่งฝ่ายถ่ายรูป / ไม่ส่ง — 1 ชิ้นหรือหลายชิ้น · เปลี่ยนใจได้ (งานย่อยเดิมถูกยกเลิก แล้วทำใหม่) */
function PhotoSendModal({ rows, onClose, onDone }: { rows: Row[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const canCreate = usePermission("tasks.create");
  const canEditTask = usePermission("tasks.edit");
  const trial = rows.some((r) => r.count?.trial);
  const cur = rows.length === 1 ? photoOf(rows[0]) : null;
  type M = "new" | "existing" | "none" | "undecided";
  const [mode, setMode] = useState<M>(trial ? "none" : cur?.send === false ? "none" : cur?.send ? "existing" : canCreate ? "new" : "none");
  const [task, setTask] = useState<CreativeTaskPickerValue | null>(cur?.send && cur.task_id ? { id: cur.task_id, code: cur.task_no ?? null, name: cur.task_no ?? "" } : null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (mode === "existing" && !task) { toast.warning(t("เลือกงานที่จะเพิ่มเข้าก่อน", "Pick a task first")); return; }
    setSaving(true);
    try {
      const j = await post("/api/inventory/count/new-product", { op: "photo_send", ids: rows.map((r) => r.id), mode, task_id: task?.id ?? null });
      const tk = j.task as { id: string; task_no: string } | null;
      toast.success(mode === "none" ? t(`ไม่ส่ง ${rows.length} ชิ้น — ทำสต๊อกอย่างเดียว`, `${rows.length} item(s) set to stock only`)
        : mode === "undecided" ? t("กลับเป็นยังไม่ตัดสินแล้ว", "Back to undecided")
        : t(`ส่งถ่ายรูป ${j.changed} ชิ้น · งาน ${tk?.task_no ?? ""}`, `Sent ${j.changed} item(s) · task ${tk?.task_no ?? ""}`));
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSaving(false); }
  };
  return (
    <ERPModal open onClose={onClose} size="md" title={t(`ส่งฝ่ายถ่ายรูป · ${rows.length} ชิ้น`, `Photo team · ${rows.length} item(s)`)}
      description={rows.map((r) => r.temp_code).join(", ")}
      footer={
        <div className="flex w-full justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={saving} onClick={() => void save()} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
        </div>
      }>
      <div className="space-y-3">
        {trial && <div className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-800">{t("มีชิ้นจากรอบทดลองนับ — ส่งงานถ่ายรูปไม่ได้ (เลือกไม่ส่งได้)", "Some items are from a trial round — they cannot be sent to the photo team")}</div>}
        <Choice use="action" value={mode} onChange={(k) => setMode(k as M)} collapseAt={false} collapseAtMobile={false} options={[
          { key: "new", label: "ส่ง · สร้างงานใหม่", label_en: "Send · new task", icon: "plus", hint: "งาน /tasks ประเภทสินค้าใหม่ · ผู้รับผิดชอบว่าง ฝ่ายรูปรับเอง", hint_en: "New-product task in /tasks · no assignee, photo team picks it up", disabled: trial || !canCreate, title: !canCreate ? t("ไม่มีสิทธิ์สร้างงาน", "No permission to create tasks") : undefined },
          { key: "existing", label: "ส่ง · เพิ่มเข้างานที่มีอยู่", label_en: "Send · add to existing task", icon: "link", hint: "เช่น ทำเป็นชุดเดียวกัน", hint_en: "e.g. shoot as one set", disabled: trial || !canEditTask, title: !canEditTask ? t("ไม่มีสิทธิ์แก้งาน", "No permission to edit tasks") : undefined },
          { key: "none", label: "ไม่ส่ง · สต๊อกอย่างเดียว", label_en: "Don't send · stock only", icon: "box", hint: "ไม่ขาย · สร้าง SKU ได้โดยไม่ต้องมีรูป", hint_en: "Not for sale · SKU can be created without photos" },
          ...(cur ? [{ key: "undecided" as const, label: "ยังไม่ตัดสิน", label_en: "Undecided", icon: "history", hint: "ยกเลิกที่เลือกไว้", hint_en: "Clear the choice" }] : []),
        ]} />
        {mode === "existing" && (
          <div>
            <div className="mb-1 text-xs text-slate-500">{t("เลือกงาน (ค้นเลขงาน / ชื่องาน)", "Pick a task (search no. / title)")}</div>
            <CreativeTaskPicker value={task} onChange={(v) => setTask(v as CreativeTaskPickerValue | null)} />
          </div>
        )}
        {(mode === "new" || mode === "existing") && <p className="text-[11px] text-slate-500">{t("1 ชิ้น = 1 งานย่อย · ได้รูปสินค้าแล้วระบบติ๊กงานย่อยให้เอง · งานเดิมที่มีของอื่นด้วย ระบบติ๊กแค่ส่วนของสินค้าใหม่", "1 item = 1 subtask · ticked automatically once a product photo arrives · in an existing task only the new-item subtasks are ticked")}</p>}
        {cur?.send && (mode === "none" || mode === "undecided" || (mode === "existing" && task?.id !== cur.task_id) || mode === "new") && <p className="text-[11px] text-amber-700">{t(`งานย่อยเดิมในงาน ${cur.task_no ?? ""} จะถูกยกเลิก`, `The old subtask in task ${cur.task_no ?? ""} will be cancelled`)}</p>}
      </div>
    </ERPModal>
  );
}
