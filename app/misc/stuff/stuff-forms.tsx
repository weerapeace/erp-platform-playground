"use client";

/**
 * 📦 ของของฉัน — ฟอร์มของ · ลิ้นชักจัดการ (กล่อง / สถานะ / ถังขยะ) · ป้าย QR ติดกล่อง
 *   ของกลาง: ERPModal · Drawer · ConfirmDialog (components/modal) · ImageAttachKeys (แนบรูป + ถ่ายจากมือถือ)
 *            AiPriceTag + useAiCostNotice (ปุ่ม AI ดูรูป) · RecordHistoryDrawer (ประวัติของแต่ละชิ้น) · QrCode
 */
import { useMemo, useState } from "react";
import { ConfirmDialog, Drawer, ERPModal } from "@/components/modal";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ImageAttachKeys } from "@/components/image-attach";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { RecordHistoryDrawer, type RecordHistoryTarget } from "@/components/activity-feed/record-history-drawer";
import { QrCode } from "@/components/qr-code";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import {
  STUFF_COLORS, STUFF_TABLE, countBy, stuffLink, stuffName,
  type StuffBox, type StuffData, type StuffItem, type StuffKind, type StuffStatus,
} from "@/lib/stuff";
import { identifyPhoto, useStuffWrite, type InUse } from "./use-stuff";
import { colorHex, photoUrl, StatusChip } from "./stuff-ui";

type Write = ReturnType<typeof useStuffWrite>;
const input = "h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm outline-none focus:border-blue-400";
const label = "mb-1 block text-xs font-medium text-slate-600";
const btnLine = "inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50";
const btnMain = "inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60";

// ── ฟอร์มของ (เพิ่ม / แก้ทุกช่อง / ลบเข้าถังขยะ / ประวัติ) ──
export function ItemForm({ item, defaultBoxId, data, write, onClose, onManage }: {
  item: StuffItem | null; defaultBoxId: string | null; data: StuffData; write: Write; onClose: () => void; onManage: (w: "boxes" | "statuses") => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const aiCost = useAiCostNotice("ai.stuff_identify");
  const init = useMemo(() => ({
    name: item?.name ?? "", name_en: item?.name_en ?? "", box_id: item?.box_id ?? defaultBoxId ?? "", status_id: item?.status_id ?? data.statuses[0]?.id ?? "",
    qty: String(item?.qty ?? 1), note: item?.note ?? "", photo_keys: item?.photo_keys ?? [], ai_guess: item?.ai_guess ?? "",
  }), [item, defaultBoxId, data.statuses]);
  const [f, setF] = useState(init);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [history, setHistory] = useState<RecordHistoryTarget | null>(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((p) => ({ ...p, [k]: v })); setErr(null); };

  const askAi = async () => {
    if (!f.photo_keys.length) { setErr(t("แนบรูปของก่อน แล้วค่อยกดให้ AI ดู", "Attach a photo first")); return; }
    setAiBusy(true);
    const r = await identifyPhoto(f.photo_keys);
    setAiBusy(false);
    if ("error" in r) { toast.error(r.error); return; }
    setF((p) => ({ ...p, name: p.name.trim() ? p.name : r.name, name_en: p.name_en.trim() ? p.name_en : r.name_en, ai_guess: [r.name, r.guess].filter(Boolean).join(" — ") }));
    void aiCost.notify(1, t("AI ดูรูปแล้ว", "AI looked at the photo"));
  };

  const save = async () => {
    if (!f.name.trim()) { setErr(t("ตั้งชื่อของก่อน (หรือกดให้ AI ดูรูป)", "Give it a name first (or let AI look at the photo)")); return; }
    const qty = Number(f.qty);
    if (!Number.isInteger(qty) || qty < 0) { setErr(t("จำนวนต้องเป็นจำนวนเต็ม 0 ขึ้นไป", "Quantity must be a whole number, 0 or more")); return; }
    const body = { name: f.name, name_en: f.name_en, box_id: f.box_id || null, status_id: f.status_id || null, qty, note: f.note, photo_keys: f.photo_keys, ai_guess: f.ai_guess };
    setSaving(true);
    const ok = item ? await write.update("items", item.id, body) : !!(await write.create("items", body, t(`เพิ่ม “${f.name}” แล้ว`, `Added “${f.name}”`)));
    setSaving(false);
    if (ok) onClose();
  };

  const footer = (
    <div className="flex w-full flex-wrap items-center gap-2">
      {item && <>
        <button type="button" className={btnLine} onClick={() => setConfirmDel(true)}><Icon name="trash" />{t("ลบ", "Delete")}</button>
        <button type="button" className={btnLine} onClick={() => setHistory({ entityType: STUFF_TABLE.items, entityId: item.id, title: stuffName(item, lang), subtitle: t("ของของฉัน", "My stuff") })}><Icon name="history" /><span className="hidden sm:inline">{t("ประวัติ", "History")}</span></button>
      </>}
      <span className="flex-1" />
      <button type="button" className={btnLine} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
      <button type="button" className={btnMain} onClick={() => void save()} disabled={saving}>{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
    </div>
  );

  return (
    <ERPModal open onClose={onClose} title={item ? t("แก้ของ", "Edit item") : t("เพิ่มของ", "Add item")} size="md" hasUnsavedChanges={dirty && !saving} storageKey="misc-stuff.item" footer={footer}>
      <div className="space-y-3">
        <div>
          <span className={label}>{t("รูป (ถ่ายจากมือถือได้)", "Photos (camera works on phones)")}</span>
          <ImageAttachKeys value={f.photo_keys} onChange={(v) => set("photo_keys", v)} folder="misc-stuff" library={false} />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button type="button" className={btnLine} onClick={() => void askAi()} disabled={aiBusy}><Icon name="sparkles" />{aiBusy ? t("AI กำลังดู…", "AI is looking…") : t("AI ดูรูปบอกว่าคืออะไร", "Ask AI what this is")}</button>
            <AiPriceTag k="ai.stuff_identify" />
          </div>
          {f.ai_guess && <p className="mt-1.5 rounded-md bg-violet-50 px-2 py-1 text-xs text-violet-700"><Icon name="sparkles" /> {t("AI เดา · ตรวจก่อน", "AI guess · check it")}: {f.ai_guess}</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className={label}>{t("ชื่อของ", "Name")} *</span><input className={input} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder={t("สายไฟ PC (IEC)", "PC power cable")} autoFocus={!item} /></label>
          <label className="block"><span className={label}>{t("ชื่ออังกฤษ", "English name")}</span><input className={input} value={f.name_en} onChange={(e) => set("name_en", e.target.value)} placeholder="PC power cable" /></label>
          <label className="block">
            <span className={label}>{t("เก็บที่", "Kept in")} <button type="button" className="ml-1 text-blue-600 hover:underline" onClick={() => onManage("boxes")}>{t("+ กล่องใหม่", "+ new box")}</button></span>
            <select className={input} value={f.box_id} onChange={(e) => set("box_id", e.target.value)}>
              <option value="">{t("— ยังไม่ระบุ —", "— not set —")}</option>
              {data.boxes.map((b) => <option key={b.id} value={b.id}>{stuffName(b, lang)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={label}>{t("สถานะ", "Status")} <button type="button" className="ml-1 text-blue-600 hover:underline" onClick={() => onManage("statuses")}>{t("+ สถานะใหม่", "+ new status")}</button></span>
            <select className={input} value={f.status_id} onChange={(e) => set("status_id", e.target.value)}>
              <option value="">{t("— ไม่มีสถานะ —", "— no status —")}</option>
              {data.statuses.map((s) => <option key={s.id} value={s.id}>{stuffName(s, lang)}</option>)}
            </select>
          </label>
          <label className="block"><span className={label}>{t("จำนวน", "Quantity")}</span><input className={input} inputMode="numeric" value={f.qty} onChange={(e) => set("qty", e.target.value.replace(/[^\d]/g, ""))} /></label>
        </div>
        <label className="block"><span className={label}>{t("หมายเหตุ", "Note")}</span><textarea className={`${input} h-20 py-2`} value={f.note} onChange={(e) => set("note", e.target.value)} placeholder={t("เช่น ยาว 1.8 ม. · ให้น้องยืมอยู่", "e.g. 1.8 m long · lent to my brother")} /></label>
        {item && item.qty > 1 && !dirty && <SplitMoveRow item={item} data={data} write={write} onDone={onClose} />}
        {err && <p className="text-sm text-rose-600">{err}</p>}
      </div>
      <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} variant="danger" confirmText={t("ย้ายไปถังขยะ", "Move to trash")}
        title={t("ลบของชิ้นนี้?", "Delete this item?")} message={t("ย้ายไปถังขยะ กู้คืนได้ที่ จัดการ → ถังขยะ", "It goes to the trash — restore it from Manage → Trash")}
        onConfirm={async () => { setConfirmDel(false); if (item && (await write.remove("items", item.id)) === true) onClose(); }} />
      <RecordHistoryDrawer target={history} onClose={() => setHistory(null)} />
    </ERPModal>
  );
}

// ── ลิ้นชักจัดการ: กล่อง/ชั้น · สถานะ · ถังขยะ ──
/** ย้ายบางส่วน (เจ้าของเลือกรอบ 2): "ย้าย 2 จาก 5 ไปกล่อง E-02" → แยกเป็นรายการใหม่ · ย้อนได้จากแถบแจ้งผล */
function SplitMoveRow({ item, data, write, onDone }: { item: StuffItem; data: StuffData; write: Write; onDone: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const others = data.boxes.filter((b) => b.id !== item.box_id);
  const [qty, setQty] = useState("1");
  const [to, setTo] = useState(others[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const n = Number(qty);
  const okQty = Number.isInteger(n) && n >= 1 && n <= item.qty;
  const toName = to ? stuffName(data.boxes.find((b) => b.id === to) ?? { name: "" }, lang) : t("ไม่ระบุกล่อง", "no box");
  const go = async () => {
    if (!okQty || busy) return;
    setBusy(true);
    const ok = await write.moveSome(item.id, n, to || null, t(`ย้าย ${n} ชิ้นไป${toName}แล้ว`, `Moved ${n} to ${toName}`));
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="mb-2 text-sm font-medium text-slate-700"><Icon name="arrows-split-2" /> {t("ย้ายบางส่วน", "Move some")}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input className="h-9 w-16 rounded-md border border-slate-300 bg-white px-2 text-center" inputMode="numeric" aria-label={t("จำนวนที่ย้าย", "How many")} value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ""))} />
        <span className="text-slate-500">{t(`จาก ${item.qty} ไปที่`, `of ${item.qty} to`)}</span>
        <select className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2" aria-label={t("กล่องปลายทาง", "Destination box")} value={to} onChange={(e) => setTo(e.target.value)}>
          {others.map((b) => <option key={b.id} value={b.id}>{stuffName(b, lang)}</option>)}
          {item.box_id && <option value="">{t("— ไม่ระบุกล่อง —", "— no box —")}</option>}
        </select>
        <button type="button" disabled={!okQty || busy || (!to && !item.box_id)} onClick={go} className="h-9 rounded-md bg-slate-800 px-3 font-medium text-white disabled:opacity-40">{busy ? t("กำลังย้าย…", "Moving…") : t("ย้าย", "Move")}</button>
      </div>
      <p className="mt-1.5 text-xs text-slate-500">{t("ย้ายไม่หมด = แยกเป็นอีกรายการในกล่องใหม่ · กดย้อนกลับได้", "Moving part makes a separate entry in the new box · undoable")}</p>
    </div>
  );
}

export function ManageDrawer({ tab, onTab, active, trash, write, onClose, onQr }: {
  tab: "boxes" | "statuses" | "trash"; onTab: (t: "boxes" | "statuses" | "trash") => void; active: StuffData; trash: StuffData; write: Write; onClose: () => void; onQr: (b: StuffBox) => void;
}) {
  const t = useT();
  const trashCount = trash.items.length + trash.boxes.length + trash.statuses.length;
  return (
    <Drawer open onClose={onClose} title={t("จัดการ", "Manage")} description={t("กล่อง/ชั้น · สถานะ · ถังขยะ — ทุกอย่างย้อนกลับได้", "Boxes · statuses · trash — everything can be undone")} size="md">
      <div className="space-y-3">
        <ScrollTabs fill activeKey={tab} onChange={(k) => onTab(k as typeof tab)} items={[
          { key: "boxes", label: t("กล่อง/ชั้น", "Boxes"), icon: "box", count: active.boxes.length },
          { key: "statuses", label: t("สถานะ", "Statuses"), icon: "tag", count: active.statuses.length },
          { key: "trash", label: t("ถังขยะ", "Trash"), icon: "trash", count: trashCount || null },
        ]} />
        {tab === "trash" ? <TrashList trash={trash} write={write} /> : <NamedList kind={tab} active={active} write={write} onQr={onQr} />}
      </div>
    </Drawer>
  );
}

/** รายการกล่อง หรือ สถานะ: เพิ่ม · เปลี่ยนชื่อ (ไทย/อังกฤษ) · สี (สถานะ) · ลบ (มีของค้าง = ถามว่าย้ายไปไหน) */
function NamedList({ kind, active, write, onQr }: { kind: "boxes" | "statuses"; active: StuffData; write: Write; onQr: (b: StuffBox) => void }) {
  const t = useT();
  const { lang } = useLang();
  const rows: (StuffBox | StuffStatus)[] = kind === "boxes" ? active.boxes : active.statuses;
  const used = useMemo(() => countBy(active.items, kind === "boxes" ? "box_id" : "status_id"), [active.items, kind]);
  const [edit, setEdit] = useState<{ id: string | null; name: string; name_en: string; color: string } | null>(null);
  const [inUse, setInUse] = useState<InUse | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [confirmDel, setConfirmDel] = useState<StuffBox | StuffStatus | null>(null);

  const saveEdit = async () => {
    if (!edit || !edit.name.trim()) return;
    const body: Record<string, unknown> = { name: edit.name, name_en: edit.name_en };
    if (kind === "statuses") body.color = edit.color;
    const ok = edit.id ? await write.update(kind, edit.id, body) : !!(await write.create(kind, body));
    if (ok) setEdit(null);
  };
  const del = async (row: StuffBox | StuffStatus) => {
    const r = await write.remove(kind, row.id);
    if (r && r !== true) { setInUse(r); setMoveTo(""); }
  };
  const others = rows.filter((r) => r.id !== inUse?.id);

  return (
    <div className="space-y-2">
      {rows.map((r) => edit?.id === r.id ? null : (
        <div key={r.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
          {kind === "statuses" ? <StatusChip status={r as StuffStatus} /> : <Icon name="box" className="text-slate-500" />}
          <div className="min-w-0 flex-1">
            {kind === "boxes" && <div className="truncate text-sm text-slate-800">{stuffName(r, lang)}</div>}
            <div className="truncate text-xs text-slate-500">{lang === "en" ? r.name : r.name_en || t("ยังไม่มีชื่ออังกฤษ", "no English name")} · {used.get(r.id) ?? 0} {t("ชิ้น", "items")}</div>
          </div>
          {kind === "boxes" && <button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={t("ป้าย QR", "QR label")} onClick={() => onQr(r as StuffBox)}><Icon name="qrcode" /></button>}
          <button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={t("แก้", "Edit")} onClick={() => setEdit({ id: r.id, name: r.name, name_en: r.name_en ?? "", color: (r as StuffStatus).color ?? "slate" })}><Icon name="pencil" /></button>
          <button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={t("ลบ", "Delete")} onClick={() => setConfirmDel(r)}><Icon name="trash" /></button>
        </div>
      ))}
      {edit ? (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/40 p-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <input className={input} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder={kind === "boxes" ? t("กล่อง A / ชั้น 2 / ลิ้นชักโต๊ะ", "Box A / Shelf 2") : t("รอซ่อม", "Waiting for repair")} autoFocus />
            <input className={input} value={edit.name_en} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} placeholder={t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)")} />
          </div>
          {kind === "statuses" && (
            <div className="flex flex-wrap gap-1.5">
              {STUFF_COLORS.map((c) => (
                <button key={c} type="button" aria-label={c} aria-pressed={edit.color === c} onClick={() => setEdit({ ...edit, color: c })}
                  className={`h-6 w-6 rounded-full border-2 ${edit.color === c ? "border-slate-800" : "border-white"}`} style={{ background: colorHex(c) }} />
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={btnLine} onClick={() => setEdit(null)}>{t("ยกเลิก", "Cancel")}</button>
            <button type="button" className={btnMain} onClick={() => void saveEdit()} disabled={!edit.name.trim()}>{t("บันทึก", "Save")}</button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${btnLine} w-full justify-center border-dashed`} onClick={() => setEdit({ id: null, name: "", name_en: "", color: "blue" })}>
          <Icon name="plus" />{kind === "boxes" ? t("เพิ่มกล่อง/ชั้น", "Add box") : t("เพิ่มสถานะ", "Add status")}
        </button>
      )}

      <ConfirmDialog open={!!confirmDel} onClose={() => setConfirmDel(null)} variant="danger" confirmText={t("ย้ายไปถังขยะ", "Move to trash")}
        title={kind === "boxes" ? t("ลบกล่องนี้?", "Delete this box?") : t("ลบสถานะนี้?", "Delete this status?")}
        message={t("ย้ายไปถังขยะ กู้คืนได้ · ถ้ายังมีของอยู่ จะถามก่อนว่าจะย้ายของไปไหน", "It goes to the trash (restorable). If items still use it, you'll pick where they go.")}
        onConfirm={() => { const r = confirmDel; setConfirmDel(null); if (r) void del(r); }} />

      <ERPModal open={!!inUse} onClose={() => setInUse(null)} size="sm"
        title={kind === "boxes" ? t(`ยังมีของ ${inUse?.count ?? 0} ชิ้นในกล่องนี้`, `${inUse?.count ?? 0} items are still in this box`) : t(`ยังมีของ ${inUse?.count ?? 0} ชิ้นใช้สถานะนี้`, `${inUse?.count ?? 0} items still use this status`)}
        description={kind === "boxes" ? t("เลือกที่ที่จะย้ายของไปก่อนลบ", "Pick where the items go before deleting") : t("เลือกสถานะใหม่ให้ของเหล่านี้ก่อนลบ", "Pick a new status for these items before deleting")}
        footer={<div className="flex w-full justify-end gap-2">
          <button type="button" className={btnLine} onClick={() => setInUse(null)}>{t("ยกเลิก", "Cancel")}</button>
          <button type="button" className={btnMain} onClick={async () => { if (!inUse) return; const r = await write.remove(kind, inUse.id, moveTo || null); if (r === true) setInUse(null); }}>{t("ย้ายแล้วลบ", "Move and delete")}</button>
        </div>}>
        <select className={input} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
          <option value="">{kind === "boxes" ? t("— ไม่ระบุที่เก็บ —", "— no box —") : t("— ไม่มีสถานะ —", "— no status —")}</option>
          {others.map((r) => <option key={r.id} value={r.id}>{stuffName(r, lang)}</option>)}
        </select>
      </ERPModal>
    </div>
  );
}

/** ถังขยะ: กู้คืน / ลบถาวร (ถามยืนยันก่อน · ย้อนไม่ได้) */
function TrashList({ trash, write }: { trash: StuffData; write: Write }) {
  const t = useT();
  const { lang } = useLang();
  const [purge, setPurge] = useState<{ kind: StuffKind; id: string; name: string } | null>(null);
  const groups: { kind: StuffKind; title: string; rows: { id: string; name: string; name_en: string | null; photo?: string | null }[] }[] = [
    { kind: "items", title: t("ของ", "Items"), rows: trash.items.map((i) => ({ ...i, photo: i.photo_keys[0] })) },
    { kind: "boxes", title: t("กล่อง/ชั้น", "Boxes"), rows: trash.boxes },
    { kind: "statuses", title: t("สถานะ", "Statuses"), rows: trash.statuses },
  ];
  if (!groups.some((g) => g.rows.length)) return <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">{t("ถังขยะว่าง", "The trash is empty")}</p>;
  return (
    <div className="space-y-3">
      {groups.filter((g) => g.rows.length).map((g) => (
        <section key={g.kind}>
          <h4 className="mb-1 text-xs font-semibold text-slate-500">{g.title}</h4>
          <div className="space-y-1.5">
            {g.rows.map((r) => {
              const src = photoUrl(r.photo, 80);
              return (
                <div key={r.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src ? <img src={src} alt="" className="h-8 w-8 rounded object-cover" /> : <Icon name={g.kind === "boxes" ? "box" : g.kind === "statuses" ? "tag" : "photo"} className="text-slate-400" />}
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{stuffName(r, lang)}</span>
                  <button type="button" className={btnLine} onClick={() => void write.restore(g.kind, r.id)}><Icon name="arrow-back-up" />{t("กู้คืน", "Restore")}</button>
                  <button type="button" className="rounded-md p-1.5 text-rose-500 hover:bg-rose-50" title={t("ลบถาวร", "Delete for good")} onClick={() => setPurge({ kind: g.kind, id: r.id, name: stuffName(r, lang) })}><Icon name="trash" /></button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <ConfirmDialog open={!!purge} onClose={() => setPurge(null)} variant="danger" confirmText={t("ลบถาวร", "Delete for good")}
        title={t(`ลบ “${purge?.name ?? ""}” ถาวร?`, `Delete “${purge?.name ?? ""}” for good?`)} message={t("ลบแล้วกู้คืนไม่ได้อีก", "This can't be undone.")}
        onConfirm={() => { const p = purge; setPurge(null); if (p) void write.purge(p.kind, p.id); }} />
    </div>
  );
}

// ── ป้าย QR ติดกล่อง (สแกน = เปิดแอปตรงกล่องนี้) ──
export function BoxQrModal({ box, onClose }: { box: StuffBox; onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const url = typeof window === "undefined" ? "" : `${window.location.origin}${stuffLink({ view: "box", box: box.id })}`;
  return (
    <ERPModal open onClose={onClose} size="sm" title={t("ป้าย QR ติดกล่อง", "Box QR label")} description={t("พิมพ์แล้วแปะที่กล่อง — สแกนด้วยมือถือ เปิดเห็นของในกล่องนี้ทันที (ต้องล็อกอิน)", "Print and stick it on the box — scan with a phone to see what's inside (sign-in needed)")}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" className={btnLine} onClick={onClose}>{t("ปิด", "Close")}</button>
        <button type="button" className={btnMain} onClick={() => window.print()}><Icon name="printer" />{t("พิมพ์", "Print")}</button>
      </div>}>
      <style>{`@media print { body * { visibility: hidden !important; } .stuff-qr-print, .stuff-qr-print * { visibility: visible !important; } .stuff-qr-print { position: fixed; left: 0; top: 0; } }`}</style>
      <div className="stuff-qr-print flex flex-col items-center gap-2 py-2">
        <QrCode text={url} size={200} alt={stuffName(box, lang)} />
        <div className="text-center text-lg font-semibold text-slate-800">{box.name}</div>
        {box.name_en && <div className="-mt-1 text-sm text-slate-500">{box.name_en}</div>}
      </div>
    </ERPModal>
  );
}
