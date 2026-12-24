"use client";

// ============================================================
// 🖨 ใบสลักชื่อ — /print/engrave-sheets?ids=<id,id,…>
// 1 ออเดอร์ = 1 แถบ: หัว (สลักชื่อ · รูปแบบ · ตำแหน่ง · เลขออเดอร์) + ช่องตัวอักษร 10 ช่อง (เกิน 10 ตัว = แถวที่ 2)
// หน้าตาเหมือนแอปเก่า order-instruction-manager · นับจำนวนครั้งที่พิมพ์ (POST action print)
// &cards=<การ์ด,…> = พิมพ์การ์ดของออเดอร์ไปพร้อมกัน (ปุ่ม "พิมพ์ทั้งหมด" · เจ้าของเลือก 2026-11-25 รอบ 5 ข้อ 8)
//   การ์ดพิมพ์ในหน้าต่างใหม่ (กระดาษ/ขนาดคนละแบบกับใบสลัก) ด้วยสูตรเดียวกับหน้าพิมพ์การ์ด (cardsPrintHtml) · ติ๊กพิมพ์แล้ว + ประวัติพิมพ์ gift_card
// ============================================================

import { Suspense, useEffect, useMemo, useState } from "react";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { r2ImageUrl } from "@/lib/r2-image";
import { cardsPrintHtml, cleanDoc, type CardDoc } from "@/lib/gift-card-design";
import { usePrintClipMasks } from "@/components/card-designer/card-layers";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { usePrintLog } from "@/components/report/use-print-log";
import { LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { EngraveSheet } from "@/components/engrave-sheet";
import { EngraveLookImage, useAttachRealLook, useEngraveLooks } from "@/components/engrave-look";
import { useT } from "@/components/i18n";
import { askPrintOverflow } from "@/components/card-designer/fit";
import { useDocsOverflow } from "@/components/card-designer/preview";
import { engraveLookReady } from "@/lib/engrave-look";
import { instructionAddress, type CommandDetail } from "@/lib/order-ops";

type Row = { id: string; order_no: string; sku: string | null; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; engrave_font: string | null };


export default function EngraveSheetsPage() {
  return <Suspense fallback={<LoadingState />}><Sheets /></Suspense>;
}

function Sheets() {
  const sp = useSearchParams();
  const ids = (sp.get("ids") ?? "").split(",").filter(Boolean);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [specials, setSpecials] = useState<string[]>([]);
  /** 📍 ที่อยู่ส่งต่อเลขออเดอร์ (จากคำสั่ง "อื่นๆ" ของออเดอร์เดียวกัน · 2026-12-18) */
  const [addrs, setAddrs] = useState<Record<string, string>>({});
  const t = useT();
  const cardIds = (sp.get("cards") ?? "").split(",").filter(Boolean);
  const [cards, setCards] = useState<{ id: string; order_no: string | null; doc: CardDoc }[]>([]);
  useEffect(() => {
    if (!cardIds.length) return;
    apiFetch(`/api/order-gift-cards?ids=${cardIds.join(",")}`).then((r) => r.json())
      .then((j: { cards?: { id: string; order_no: string | null; doc: unknown }[] }) => setCards((j.cards ?? []).map((c) => ({ ...c, doc: cleanDoc(c.doc) }))))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);
  const cardDocs = useMemo(() => cards.map((c) => c.doc), [cards]);
  useDocsOverflow(cardDocs);   // โหลดฟอนต์ + วัดไว้ก่อน → ตอนกดพิมพ์ถามได้ทันที
  const { clipMask } = usePrintClipMasks(cardDocs);   // ชั้นตัดตามชั้นล่าง (รอบ 4 ข้อ 15)
  const cardHtml = useMemo(() => {
    if (!cards.length) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return cardsPrintHtml(cards.map((c) => c.doc), "sheet", { r2ToUrl: (k) => { const u = r2ImageUrl(k, 1600); return u ? origin + u : null; }, origin, title: t(`การ์ดของขวัญ ${cards.length} ใบ`, `Gift cards · ${cards.length}`), clipMask });
  }, [cards, clipMask, t]);
  const trackCards = usePrintLog("gift_card", cards.map((c) => ({ doc_id: c.id, doc_no: c.order_no })));
  /** ข้อความล้น = ถามก่อน · คืน false = เลือกกลับไปแก้ (ไม่พิมพ์) */
  const printCards = async (): Promise<boolean> => {
    if (!cardHtml) return true;
    if (!(await askPrintOverflow(cards.map((c) => ({ label: c.order_no ?? t("ไม่ผูกออเดอร์", "No order"), doc: c.doc }))))) return false;
    printReportHtmlInNewWindow(cardHtml);
    trackCards("print");
    void apiFetch("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "printed", ids: cards.map((c) => c.id) }) }).catch(() => {});
    return true;
  };

  useEffect(() => {
    if (!ids.length) { setError("ยังไม่ได้เลือกรายการ"); return; }
    apiFetch("/api/order-ops?t=options").then((r) => r.json()).then((j: { options?: { kind: string; label: string; is_active: boolean }[] }) =>
      setSpecials((j.options ?? []).filter((o) => o.kind === "engrave_special" && o.is_active).map((o) => o.label))).catch(() => {});
    apiFetch(`/api/order-ops?t=instructions&ids=${ids.join(",")}&page_size=200`)
      .then((r) => r.json())
      .then((j: { rows?: Row[]; error?: string }) => {
        if (j.error) throw new Error(j.error);
        const map = new Map((j.rows ?? []).map((r) => [r.id, r]));
        const list = ids.map((id) => map.get(id)).filter((r): r is Row => !!r && !!r.engrave_text);
        setRows(list);
        const nos = [...new Set(list.map((r) => r.order_no).filter(Boolean))];
        if (nos.length) apiFetch(`/api/order-ops?t=instructions&orders=${encodeURIComponent(nos.join(","))}&page_size=200`).then((r2) => r2.json())
          .then((j2: { rows?: { order_no: string | null; command_details?: Record<string, CommandDetail> | null }[] }) => {
            const m: Record<string, string> = {};
            for (const x of j2.rows ?? []) { const a = instructionAddress(x.command_details); if (a && x.order_no && !m[x.order_no]) m[x.order_no] = a; }
            setAddrs(m);
          }).catch(() => {});
      })
      .catch((e: Error) => setError(e.message || "โหลดไม่สำเร็จ"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  // ประวัติพิมพ์กลาง (print_logs · doc_type engrave_sheet) — ป้าย "พิมพ์แล้ว" ในหน้าคำสั่งพิเศษ · จับทั้งปุ่มพิมพ์และ Ctrl+P
  usePrintLog("engrave_sheet", (rows ?? []).map((r) => ({ doc_id: r.id, doc_no: r.order_no })));
  // 👁 แนบรูปจริงข้างใบสลัก (เจ้าของเลือก 2026-12-12 ข้อเสนอ 4) — รุ่นที่ยังไม่ได้ตั้งตำแหน่ง = ใบเดิม ไม่มีรูป
  const [attach, setAttach] = useAttachRealLook();
  const { looks } = useEngraveLooks(attach ? (rows ?? []).map((r) => r.sku) : []);
  const asideOf = (r: Row) => {
    const look = attach && r.sku ? looks[r.sku.trim()] : null;
    return look && engraveLookReady(look)
      ? <EngraveLookImage look={look} text={r.engrave_text ?? ""} type={r.engrave_type} position={r.engrave_position} font={r.engrave_font} className="w-full" bare />
      : undefined;
  };
  const print = () => {
    void apiFetch("/api/order-ops", { method: "POST", body: JSON.stringify({ action: "print", ids: (rows ?? []).map((r) => r.id) }) }).catch(() => {});
    window.print();
  };
  /** พิมพ์ทั้งหมด: เปิดการ์ดในหน้าต่างใหม่ก่อน (ต้องอยู่ในจังหวะกดปุ่ม ไม่งั้นเบราว์เซอร์บล็อก) แล้วพิมพ์ใบสลักในหน้านี้ */
  const printAll = async () => { if (await printCards()) window.setTimeout(print, 400); };

  if (error) return <div className="p-6 text-sm text-rose-600">{error}</div>;
  if (!rows) return <LoadingState label={t("กำลังเตรียมใบสลักชื่อ…", "Preparing engraving sheets…")} />;

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <style>{"@page{size:auto;margin:6mm} @media print{.no-print{display:none!important}.sheet{break-inside:avoid}}"}</style>
      <div className="no-print mx-auto mb-3 flex max-w-[270mm] items-center gap-3">
        <h1 className="flex-1 text-lg font-bold text-slate-800">{t(`ใบสลักชื่อ ${rows.length} ใบ`, `Engraving sheets · ${rows.length}`)}{cards.length ? t(` + การ์ด ${cards.length} ใบ`, ` + ${cards.length} card(s)`) : ""}</h1>
        <label className="inline-flex items-center gap-1.5 text-sm text-slate-700" title={t("รูปสินค้าจริง + ชื่อที่สลัก ข้างใบ (รุ่นที่ตั้งตำแหน่งแล้ว)", "Real product photo + engraved name beside each strip (models with a position set)")}>
          <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} /> {t("แนบรูปจริง", "Attach real look")}
        </label>
        {cards.length > 0 && <button onClick={() => void printCards()} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"><Icon name="gift-card" /> {t("พิมพ์การ์ด", "Print cards")}</button>}
        <button onClick={print} className={`inline-flex items-center gap-1 rounded-lg px-4 py-2 text-sm font-medium ${cards.length ? "border border-slate-300 bg-white text-slate-700" : "bg-slate-900 text-white"}`}><Icon name="printer" /> {cards.length ? t("พิมพ์ใบสลัก", "Print engraving sheets") : t("พิมพ์", "Print")}</button>
        {cards.length > 0 && <button onClick={() => void printAll()} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"><Icon name="printer" /> {t("พิมพ์ทั้งหมด", "Print all")}</button>}
      </div>
      <div className="mx-auto max-w-[270mm] bg-white p-3 print:max-w-none print:p-0">
        {rows.map((r, idx) => <EngraveSheet key={r.id} r={r} first={idx === 0} specials={specials} aside={asideOf(r)} address={addrs[r.order_no] ?? null} />)}
        {!rows.length && <p className="p-6 text-center text-sm text-slate-500">{t("รายการที่เลือกไม่มีชื่อสลัก", "The selected items have no engraving text")}</p>}
      </div>
      {cardHtml && (
        <div className="no-print mx-auto mt-4 max-w-[270mm]">
          <p className="mb-2 text-xs text-slate-500">{t("การ์ดของออเดอร์ (พิมพ์แยกหน้าต่าง · ตั้ง \"ขนาดจริง 100%\" · กดพิมพ์แล้วติ๊กว่าการ์ดพิมพ์แล้วให้เอง)", "Order cards (print in a separate window · choose \"Actual size 100%\" · printing marks them as printed)")}</p>
          <PrintFrame html={cardHtml} maxWidth={860} />
        </div>
      )}
    </div>
  );
}
