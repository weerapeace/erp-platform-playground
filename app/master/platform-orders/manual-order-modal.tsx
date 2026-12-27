"use client";

// ➕ สร้างออเดอร์เอง (ลูกค้าสั่งทาง LINE แชต / Facebook / IG / โทร) → ส่งของผ่าน SHIPPOP ได้ทันที
// บันทึก: POST /api/platform-orders (source=manual) · ที่อยู่ = ShipToFields · สินค้า = SkuPicker กลาง

import { useMemo, useState, type ClipboardEvent } from "react";
import dynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { EMPTY_SHIP_TO, OPEN_MANUAL_CHANNELS, cleanOrderNo, cleanShipTo, type ShipTo } from "@/lib/order-shipping";
import { parseTableText } from "@/lib/paste-table";
import { linesTotal, mergeOrderLines, readLineSheet } from "@/lib/order-sheet";
import type { ImportedLine } from "@/components/line-import";
import { OrderLinesEditor, isBlankLine, itemsOf, lineProblemText, lookupSkus, newLine, toFormLine, type FormLine } from "./order-lines-editor";
import { ShipToFields } from "./ship-to-fields";

// หนัก/ใช้เฉพาะตอนกด → โหลดทีหลัง
const LineImportModal = dynamic(() => import("@/components/line-import").then((m) => m.LineImportModal), { ssr: false });
const OrderSheetTab = dynamic(() => import("./order-sheet-tab").then((m) => m.OrderSheetTab), { ssr: false });
const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function ManualOrderModal({ brands, defaultBrandId, onClose, onCreated, onBatchChanged, fromChat }: {
  brands: { id: string; name: string }[]; defaultBrandId: string; onClose: () => void; onCreated: (id: string, orderNo?: string) => void;
  /** สร้าง/ยกเลิกหลายออเดอร์จาก Excel แล้ว → หน้ารายการโหลดใหม่ (ป๊อปยังเปิดโชว์ผล) */
  onBatchChanged?: () => void;
  /** สร้างจากห้องแชท (/chat ปุ่ม "สร้างออเดอร์จากแชทนี้") — ผูกออเดอร์กับห้อง + เติมช่องทาง/ชื่อลูกค้าให้ (ได้เลขพัสดุแล้วเข้าคิวแจ้งลูกค้าทางแชท) */
  fromChat?: { conversationId: string; channel: string; customerName: string | null };
}) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<"one" | "sheet">("one");
  const [sheetSeen, setSheetSeen] = useState(false);
  const [sheetDirty, setSheetDirty] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [orderNo, setOrderNo] = useState("");
  const [channel, setChannel] = useState(fromChat?.channel || "line_oa");
  const [brandId, setBrandId] = useState(defaultBrandId || brands[0]?.id || "");
  const [shipTo, setShipTo] = useState<ShipTo>(fromChat?.customerName ? { ...EMPTY_SHIP_TO, name: fromChat.customerName } : EMPTY_SHIP_TO);
  const [lines, setLines] = useState<FormLine[]>([newLine()]);
  const [cod, setCod] = useState(false);
  const [codAmount, setCodAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const touch = () => { setDirty(true); setErr(null); };

  const total = useMemo(() => linesTotal(lines), [lines]);

  /** ต่อท้ายแถวเดิม (ตัดแถวว่าง) + รวมรหัสซ้ำที่ราคาเท่ากัน · ย้อนกลับได้ */
  const addLines = (add: FormLine[]) => {
    const before = lines;
    setLines((ls) => mergeOrderLines([...ls.filter((l) => !isBlankLine(l)), ...add]));
    touch();
    const miss = add.filter((l) => l.missing).length;
    toast.undo(t(`เพิ่มสินค้า ${add.length} แถว${miss ? ` · ไม่พบรหัส ${miss}` : ""}`, `Added ${add.length} rows${miss ? ` · ${miss} not found` : ""}`), () => setLines(before), { ms: 10000 });
  };
  const onImported = (rows: ImportedLine[]) => {
    setImportOpen(false);
    addLines(rows.map((r) => ({ sku: r.product_id ? { id: r.product_id, code: r.sku, name: r.product_name } : null, name: r.product_name, qty: String(r.qty), price: r.no_price ? "" : String(r.unit_price) })));
  };
  /** Ctrl+V ตารางลงช่องสินค้าได้เลย — ข้อความธรรมดาช่องเดียวปล่อยให้วางตามปกติ */
  const onPasteLines = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && text.trim().split(/\r?\n/).length < 2) return;
    e.preventDefault(); e.stopPropagation();
    const { lines: got } = readLineSheet(parseTableText(text));
    if (!got.length || pasting) return;
    setPasting(true); setErr(null);
    lookupSkus(got.map((l) => l.sku)).then((hits) => addLines(got.map((l) => toFormLine(l, hits))))
      .catch((x: unknown) => setErr(x instanceof Error ? x.message : String(x))).finally(() => setPasting(false));
  };

  const save = async () => {
    if (!brandId) return setErr(t("เลือกแบรนด์", "Choose a brand"));
    const no = cleanOrderNo(orderNo);
    if (!no.ok) return setErr(no.error);
    const st = cleanShipTo(shipTo);
    if (!st.ok) return setErr(st.error);
    const used = lines.filter((l) => !isBlankLine(l));
    if (!used.length) return setErr(t("เพิ่มสินค้าอย่างน้อย 1 รายการ", "Add at least 1 product"));
    const bad = used.map(lineProblemText).find(Boolean);
    if (bad) return setErr(bad);
    const items = itemsOf(used);
    setBusy(true); setErr(null);
    try {
      const j = await apiFetch("/api/platform-orders", { method: "POST", body: JSON.stringify({ channel, brand_id: brandId, order_no: no.value, ship_to: st.value, items, cod_amount: cod ? Number(codAmount || total) || 0 : 0, note, chat_conversation_id: fromChat?.conversationId ?? null }) }).then((r) => r.json());
      if (j.error) { setErr(j.error); return; }
      toast.success(t(`สร้างออเดอร์ ${j.order_no} แล้ว`, `Order ${j.order_no} created`));
      setDirty(false);
      onCreated(String(j.id), j.order_no ? String(j.order_no) : undefined);
    } catch { setErr(t("สร้างออเดอร์ไม่สำเร็จ กรุณาลองใหม่", "Could not create the order. Please try again")); } finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={onClose} title={t("สร้างออเดอร์เอง", "Create order")} description={t("กรอกออเดอร์ที่ลูกค้าสั่งนอกระบบ แล้วกดจัดส่งผ่าน SHIPPOP ได้เลย", "Enter orders placed outside the system, then ship with SHIPPOP")} size="lg" hasUnsavedChanges={dirty || sheetDirty} storageKey="platform-order-manual"
      footer={tab === "sheet" ? undefined :
        <div className="flex w-full items-center gap-2">
          <span className="shrink-0 text-sm text-slate-600">{t("รวม", "Total")} <b className="text-slate-900">฿{money(total)}</b></span>
          <div className="min-w-0 flex-1">{err && <p role="alert" className="text-right text-[13px] text-rose-600">{err}</p>}</div>
          <button onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={() => void save()} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("สร้างออเดอร์", "Create order")}</button>
        </div>
      }>
      <div className="space-y-5 text-sm">
        {!fromChat && <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as "one" | "sheet"); if (k === "sheet") setSheetSeen(true); }}
          items={[{ key: "one", label: t("ออเดอร์เดียว", "One order"), icon: "i:file-text", dirty }, { key: "sheet", label: t("หลายออเดอร์จาก Excel", "Many orders from Excel"), icon: "i:table", dirty: sheetDirty }]} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("ลูกค้าสั่งทาง", "Ordered through")}</span>
            <ERPSelect value={channel} onChange={(e) => { setChannel(e.target.value); touch(); }} options={OPEN_MANUAL_CHANNELS.map((c) => ({ value: c.code, label: t(c.label, c.en) }))} />
          </label>
          <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("แบรนด์ (ใช้จุดส่งของของแบรนด์นี้)", "Brand (ships from this brand's address)")}</span>
            <ERPSelect value={brandId} onChange={(e) => { setBrandId(e.target.value); touch(); }} options={brands.map((b) => ({ value: b.id, label: b.name }))} placeholder={t("เลือกแบรนด์", "Choose a brand")} />
          </label>
        </div>

        {sheetSeen && <div hidden={tab !== "sheet"}><OrderSheetTab channel={channel} brandId={brandId} onDirty={setSheetDirty} onDone={() => onBatchChanged?.()} onClose={onClose} /></div>}

        <div hidden={tab !== "one"} className="space-y-5">
        <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("เลขที่ออเดอร์ (ว่าง = ระบบออกเลขให้)", "Order number (blank = automatic)")}</span>
          <ERPInput value={orderNo} maxLength={60} onChange={(e) => { setOrderNo(e.target.value); touch(); }} placeholder={t("เช่น A-1001", "e.g. A-1001")} /></label>
        <div>
          <p className="mb-2 text-xs font-medium text-slate-700">{t("ผู้รับ", "Recipient")}</p>
          <ShipToFields value={shipTo} onChange={(v) => { setShipTo(v); touch(); }} />
        </div>

        <div onPaste={onPasteLines}>
          <p className="mb-2 text-xs font-medium text-slate-700">{t("สินค้า", "Products")} <span className="font-normal text-slate-400">{pasting ? t("กำลังอ่านตาราง…", "Reading table…") : t("คัดลอกตารางจาก Excel แล้วกด Ctrl+V ในช่องสินค้าได้เลย", "Copy a table from Excel and press Ctrl+V in a product box")}</span></p>
          <OrderLinesEditor lines={lines} onChange={(ls) => { setLines(ls); touch(); }} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => { setLines((ls) => [...ls, newLine()]); touch(); }} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:plus" />{t("เพิ่มสินค้า", "Add product")}</button>
            <button type="button" onClick={() => setImportOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:table" />{t("เพิ่มจาก Excel / ตาราง", "Add from Excel / table")}</button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={cod} onChange={(e) => { setCod(e.target.checked); touch(); }} />{t("เก็บเงินปลายทาง", "Cash on delivery")}</label>
          {cod && <label className="block"><span className="mb-1 block text-xs text-slate-500">{t("ยอดที่ขนส่งต้องเก็บ (บาท)", "Amount to collect (THB)")}</span><ERPInput value={codAmount} onChange={(e) => { setCodAmount(e.target.value); touch(); }} inputMode="decimal" placeholder={money(total)} /></label>}
          <label className="block sm:col-span-2"><span className="mb-1 block text-xs text-slate-500">{t("หมายเหตุ (ถ้ามี)", "Note (optional)")}</span><ERPTextarea value={note} onChange={(e) => { setNote(e.target.value); touch(); }} rows={2} /></label>
        </div>
        </div>
      </div>
      {importOpen && <LineImportModal open preset="order" onClose={() => setImportOpen(false)} onConfirm={onImported} />}
    </ERPModal>
  );
}
