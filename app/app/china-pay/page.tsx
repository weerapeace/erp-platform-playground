"use client";

/**
 * แอปเดี่ยว (standalone) "โอนเงินจีน" — mobile-first สำหรับมือถือ/iPad
 * เปิดผ่าน /app/china-pay · เห็นแค่โมดูลนี้ ไม่มี sidebar/โมดูลอื่น
 * reuse data layer กลาง: /api/master-v2/china-bills + RelationPicker + FileInput + toast
 */
import { LoadingState } from "@/components/state-views";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useAuth, roleLabel } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { RelationPicker, type RelationConfig } from "@/components/relation-picker";
import { FileMultiInput } from "@/components/file-multi-input";
import { CameraButton, toFileList } from "@/components/photo-capture";
import { useFileRefResolver, fetchFileRefBlob } from "@/components/file-ref";
import { FileUploadError, uploadFileByRule } from "@/lib/file-upload";
import { GlobalSearch } from "@/components/global-search";
import { useSearchHotkey } from "@/lib/search-hotkey";
import {
  ALL_FILTERS, RATE_OFFSET, RATE_TABLE, TIER_NAMES, billDisplayName, billInFilter, billNeedsSlip, billRemainRmb, billSlips, billStatus3, billTotalRmb, billTypeLabel,
  buyRmbWithThb, FEE_TABLE, feeFor, isThbBill, lineBillCreditRmb, lineFeeRmb, partialPayWithFee, rateForRmb, slipSumRmb, tierIdxForRmb, type Slip,
} from "@/lib/china-pay";
import { CHINA_BILLS_PRINT_PICK_KEY } from "@/lib/china-bills-print";
import { BillPoPicker, BillLinkedPos, type BillPoSummary } from "./bill-po-picker";
import { useViewportLayout } from "@/components/device-view";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { tr } from "@/lib/lang";

// ---------------- จอคอม vs มือถือ ----------------
// จอคอม = กว้าง ≥1024px (useViewportLayout ของกลาง) + เปิดในเบราว์เซอร์ (ไม่ใช่แอปที่ติดตั้ง/PWA)
// → เมนูข้าง + ตาราง + หน้าโอนจอเดียว · นอกนั้น (มือถือ / iPad แนวตั้ง / แอปที่ติดตั้ง) = หน้าตามือถือเดิม 100%
const DeskCtx = createContext(false);
const useDesk = () => useContext(DeskCtx);
type DRow = Record<string, unknown>;

const SUPPLIER_CFG: RelationConfig = {
  target_table: "partners_v2", target_module_key: "partners-v2",
  target_label_field: "name_th", target_search_fields: ["name_th", "name_en"], allow_create: false,
  filter: { column: "shop_country", value: "จีน" },   // โชว์เฉพาะร้านจีน
} as RelationConfig;

// บริษัทสำหรับบิล CTW — เฉพาะที่ติ๊ก "ซื้อบิล" (buy_bill = true)
const CTW_PARTNER_CFG: RelationConfig = {
  target_table: "partners_v2", target_module_key: "partners-v2",
  target_label_field: "name_th", target_search_fields: ["name_th", "name_en"], allow_create: false,
  filter: { column: "buy_bill", value: "true" },
} as RelationConfig;

// ---------------- Portal (ของกลาง) — แปะ popup ที่ body ให้ลอยกลางจอเสมอ (พ้น transform ของหน้า) ----------------
/** หมวดไฟล์ของแอปนี้ในกฎที่เก็บไฟล์ (/master/storage-rules) — สลิป/รูปบิล/บิล CTW → Supabase ส่วนตัว (เปิดดูผ่าน components/file-ref) */
const CHINA_PAY_FILES = "china_pay";

/** อัปไฟล์ของแอปตามกฎที่เก็บไฟล์ → { r2_key: ref } (ชื่อเดิมให้โค้ดที่ใช้ต่อไม่ต้องแก้ · ค่าอาจเป็น "sb:erp-files/…") · ไม่สำเร็จ = r2_key ว่าง + error */
async function uploadChinaPayFile(file: File, r2Folder: string): Promise<{ r2_key: string; error: string }> {
  try { return { r2_key: await uploadFileByRule({ category: CHINA_PAY_FILES, file, r2Folder }), error: "" }; }
  catch (e) { return { r2_key: "", error: e instanceof FileUploadError && e.aborted ? "" : String((e as Error).message ?? e) }; }
}

function Portal({ children }: { children: React.ReactNode }) {
  const [el] = useState<HTMLDivElement | null>(() => (typeof document !== "undefined" ? document.createElement("div") : null));
  useEffect(() => {
    if (!el) return;
    document.body.appendChild(el);
    return () => { try { document.body.removeChild(el); } catch { /* noop */ } };
  }, [el]);
  if (!el) return null;
  return createPortal(children, el);
}

// ล็อก scroll พื้นหลัง (เนื้อหาหลักเลื่อนใน <main id="cp-main">) เวลาเปิด popup
function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    const el = document.getElementById("cp-main");
    const prev = el?.style.overflow ?? "";
    if (el) el.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => { if (el) el.style.overflow = prev; document.body.style.overflow = ""; };
  }, [active]);
}

// ---------------- Animation "บันทึกสำเร็จ" (ของกลางใน china-pay) ----------------
type CelebrateFn = (msg?: string, opts?: { confetti?: boolean }) => void;
const CelebrateCtx = createContext<CelebrateFn>(() => {});
const useCelebrate = () => useContext(CelebrateCtx);

function CelebrateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ id: number; msg: string; confetti: boolean } | null>(null);
  const fire = useCallback<CelebrateFn>((msg = "บันทึกสำเร็จ", opts) => {
    setState(s => ({ id: (s?.id ?? 0) + 1, msg, confetti: !!opts?.confetti }));
  }, []);
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => setState(null), state.confetti ? 1900 : 1300);
    return () => clearTimeout(t);
  }, [state]);
  // กระดาษโปรย (สุ่มตำแหน่ง/สี ครั้งเดียวต่อการแสดง)
  const pieces = useMemo(() => {
    if (!state?.confetti) return [];
    const colors = ["#fb923c", "#34d399", "#60a5fa", "#fbbf24", "#f472b6", "#a78bfa"];
    return Array.from({ length: 30 }, (_, i) => ({
      left: ((i * 37) % 100),
      delay: (i % 8) * 55,
      dur: 1100 + (i % 5) * 200,
      color: colors[i % colors.length],
    }));
  }, [state?.id, state?.confetti]);

  return (
    <CelebrateCtx.Provider value={fire}>
      {children}
      {state && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center pointer-events-none">
          <div className="absolute inset-0 bg-black/10 cpok-bg" />
          <div className="cpok-card relative flex flex-col items-center gap-3">
            <svg viewBox="0 0 80 80" className="w-24 h-24 drop-shadow-lg">
              <circle cx="40" cy="40" r="37" fill="#10b981" />
              <path d="M24 41 L35 53 L57 28" className="cpok-check" />
            </svg>
            <div className="text-white font-semibold text-lg drop-shadow">{state.msg}</div>
          </div>
          {state.confetti && (
            <div className="absolute inset-0 overflow-hidden">
              {pieces.map((p, i) => (
                <span key={i} className="cpok-confetti"
                  style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}ms`, animationDuration: `${p.dur}ms` }} />
              ))}
            </div>
          )}
        </div>
      )}
    </CelebrateCtx.Provider>
  );
}

const VAT_RATE = 0.07;   // ภาษี 7%

const num = (v: unknown) => { const n = Number(String(v ?? "").replace(/,/g, "")); return isFinite(n) ? n : 0; };
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 4 });
// ยอด "โอนจริง" — ฿0 = รอบที่จ่ายจากยอดคงเหลือบัญชีจีนล้วน (ไม่มีเงินไทยโอนเข้า) → บอกให้ชัด ไม่ให้ดูเหมือนลืมกรอก
const fmtTransferred = (v: unknown) => num(v) > 0 ? `฿${fmt(num(v))}` : "฿0 (ใช้ยอดคงเหลือจีน)";
// ยอดบิลจีน (¥) ของรายการโอน — ใบสรุปบางทาง (เปิดจากลิงก์) ไม่มี selectedRmb → รวมจาก lines
const txChinaRmb = (t: Record<string, unknown>) => num(t.selectedRmb) || (Array.isArray(t.lines)
  ? (t.lines as Record<string, unknown>[]).filter(l => l.kind === "china").reduce((a, l) => a + num(l.paid_rmb), 0) : 0);
// ค่าส่ง (¥) ที่ใส่เองในรอบโอนตรง WeChat — เก็บเป็นบรรทัด kind "wx_ship" ใน lines (ไม่ผูกบิล · ไม่แก้ยอดบิล) · เจ้าของเลือก 2026-11-16 ให้เป็นหยวน
const WX_SHIP = "wx_ship";
const txWxShipRmb = (t: Record<string, unknown>) => num(t.wxShipRmb) || (Array.isArray(t.lines)
  ? (t.lines as Record<string, unknown>[]).filter(l => l.kind === WX_SHIP).reduce((a, l) => a + num(l.paid_rmb), 0) : 0);
// ยอดที่จ่ายผ่าน WeChat ทั้งหมด (¥) = บิลจีน + ค่าส่ง → ตัวหารของเรท ฿ ÷ ¥
const txWxTotalRmb = (t: Record<string, unknown>) => txChinaRmb(t) + txWxShipRmb(t);
// ช่องทางจ่ายของรายการโอน (china_transfers.pay_method): bank=โอนผ่านธนาคาร · balance=จ่ายจากยอดคงเหลือจีน · wechat=โอนตรง WeChat
// รายการ/ใบสรุปเก่าที่ไม่มี pay_method → เดาจากยอด (โอนจริง ฿0 + มีบิลจีน = balance)
type PayMethod = "bank" | "balance" | "wechat";
const payMethodOf = (t: Record<string, unknown>): PayMethod => {
  const m = String(t.pay_method ?? "");
  if (m === "bank" || m === "balance" || m === "wechat") return m;
  return num(t.transferred ?? t.amount_transferred_thb) <= 0 && txChinaRmb(t) > 0 ? "balance" : "bank";
};
// รอบที่จ่ายจากยอดคงเหลือจีนล้วน (โอนจริง ฿0) → ไม่ใช้เรท · ใบสรุปไม่โชว์แถว คงเหลือ/เรท/เป็นเงินจีน/เข้าบัญชีจีน
const isBalanceOnly = (t: Record<string, unknown>) => payMethodOf(t) === "balance";
// โอนตรงผ่าน WeChat — ไม่หักยอดคงเหลือ · ไม่ตัด CTW · ไม่ต้องใส่เรท (เรท = ยอดบาท ÷ ยอดหยวน คิดเองเมื่อกรอกยอดบาท)
const isWechat = (t: Record<string, unknown>) => payMethodOf(t) === "wechat";
// WeChat ที่ยังไม่ได้กรอกยอดบาท (ยอดบาทอยู่ใน LINE ต้องกรอกมือ) → ป้าย "รอกรอกยอดบาท"
const isWxPending = (t: Record<string, unknown>) => isWechat(t) && !(num(t.transferred ?? t.amount_transferred_thb) > 0);
const WECHAT_TAG = "โอนตรงผ่าน WeChat · ไม่หักยอดคงเหลือจีน";
// แถวใบสรุปรอบ WeChat (ใช้ร่วม ใบในแอป / รูป / ข้อความ LINE)
function wechatRows(t: Record<string, unknown>): { l: string; r: string; tone: "main" | "pending" | "muted" }[] {
  const shipRmb = +txWxShipRmb(t).toFixed(2), cnRmb = +txWxTotalRmb(t).toFixed(2), thb = num(t.transferred ?? t.amount_transferred_thb);
  return [
    ...(shipRmb > 0 ? [
      { l: "บิลจีน", r: "¥" + fmt(+txChinaRmb(t).toFixed(2)), tone: "muted" as const },
      { l: "ค่าส่ง", r: "¥" + fmt(shipRmb), tone: "muted" as const },
    ] : []),
    { l: "ยอดจ่าย (WeChat)", r: "¥" + fmt(cnRmb), tone: "main" },
    thb > 0 ? { l: "ยอดบาท", r: "฿" + fmt(thb), tone: "main" } : { l: "ยอดบาท", r: "รอกรอกยอดบาท", tone: "pending" },
    { l: "เรท (฿ ÷ ¥)", r: thb > 0 && cnRmb > 0 ? (thb / cnRmb).toFixed(4) : "—", tone: "muted" },
  ];
}
/**
 * กรอกยอดบาทให้รายการ WeChat ทีหลัง (ยอดอยู่ใน LINE) → คิดเรท = ฿ ÷ ¥ แล้วอัปเดต
 * รายการโอน (ยอดบาท/เรท/มูลค่าบาทต่อบิลใน lines) + เรทของบิลจีนที่ตัดในรอบนั้น (ให้มูลค่าบาทของบิลขึ้น)
 * row = แถวดิบจาก china_transfers (ไม่ใช่ object ใบสรุปที่เติมข้อมูลร้านแล้ว)
 */
async function fillWechatThb(row: Record<string, unknown>, thb: number): Promise<{ ok: true; rate: number } | { ok: false; error: string }> {
  const lines = (Array.isArray(row.lines) ? row.lines : []) as Record<string, unknown>[];
  const cnRmb = lines.filter(l => l.kind === "china" || l.kind === WX_SHIP).reduce((a, l) => a + num(l.paid_rmb), 0);   // บิล + ค่าส่ง
  if (!(thb > 0)) return { ok: false, error: "ใส่ยอดบาทก่อน" };
  if (!(cnRmb > 0)) return { ok: false, error: "รายการนี้ไม่มียอดหยวน" };
  const rate = +(thb / cnRmb).toFixed(4);
  const newLines = lines.map(l => {
    const { sup: _sup, ...rest } = l;   // กันข้อมูลร้านที่ใบสรุปเติมไว้หลุดลงฐานข้อมูล
    void _sup;
    return rest.kind === "china" || rest.kind === WX_SHIP ? { ...rest, paid_thb: +(num(rest.paid_rmb) * rate).toFixed(2) } : rest;
  });
  const res = await apiFetch(`/api/master-v2/china-transfers/${String(row.id)}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount_transferred_thb: +thb.toFixed(2), bills_total_thb: +thb.toFixed(2), rate, lines: newLines, actor: "china-app" }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) return { ok: false, error: String(j.error ?? "บันทึกยอดบาทไม่สำเร็จ") };
  const billIds = [...new Set(lines.filter(l => l.kind === "china").map(l => String(l.bill_id)).filter(Boolean))];
  await Promise.all(billIds.map(id => apiFetch(`/api/master-v2/china-bills/${id}`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rate, actor: "china-app" }),
  }).catch(() => null)));
  return { ok: true, rate };
}
// ยอดคงเหลือสำหรับใบสรุป — รอบจ่ายจากยอดคงเหลือ: ขอยอด "ณ ตอนบันทึกใบนั้น" (ก่อน/หลังจ่าย) ไม่ใช่ยอดวันนี้
type ReceiptBalance = { rmb: number; beforeRmb: number | null; afterRmb: number | null };
async function fetchReceiptBalance(t: Record<string, unknown>): Promise<ReceiptBalance> {
  const id = isBalanceOnly(t) && t.transfer_id ? String(t.transfer_id) : "";
  const j = await apiFetch(`/api/china-pay/balance${id ? `?transfer=${encodeURIComponent(id)}` : ""}`).then(r => r.json()).catch(() => ({}));
  const ao = (j?.as_of ?? null) as Record<string, unknown> | null;
  return { rmb: num(j?.rmb), beforeRmb: ao ? num(ao.before_rmb) : null, afterRmb: ao ? num(ao.after_rmb) : null };
}
// แถวใบสรุปรอบจ่ายจากยอดคงเหลือ: ตั้งต้น − บิลจีน = หลังจ่าย (ใช้ร่วม ใบในแอป / รูป / ข้อความ LINE)
const BALANCE_ONLY_TAG = "จ่ายจากยอดคงเหลือ · ไม่มีโอนเงินไทย";
function balanceOnlyRows(t: Record<string, unknown>, bal: ReceiptBalance | null): { l: string; r: string; tone: "start" | "minus" | "end" }[] {
  const cnRmb = +txChinaRmb(t).toFixed(2);
  const n = Array.isArray(t.lines) ? (t.lines as Record<string, unknown>[]).filter(l => l.kind === "china").length : 0;
  const yuan = (v: number | null | undefined) => v === null || v === undefined ? "—" : "¥" + fmt(+v.toFixed(2));
  return [
    { l: "ยอดคงเหลือตั้งต้น", r: yuan(bal?.beforeRmb), tone: "start" },
    { l: `หัก บิลจีน${n ? ` (${n} บิล)` : ""}`, r: "−¥" + fmt(cnRmb), tone: "minus" },
    { l: "ยอดคงเหลือหลังจ่าย", r: yuan(bal?.afterRmb), tone: "end" },
  ];
}
// วันที่ "วันนี้" อิงเวลาเครื่อง (ไทย) — ห้ามใช้ toISOString (UTC) เพราะช่วงเช้าไทยจะกลายเป็นเมื่อวาน
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ชั้นเรท R1–R4 (นับเป็นหยวน) + สถานะบิล = สูตรกลาง lib/china-pay (ใช้ร่วมกับหน้าพิมพ์สรุปบิล)

type Tab = "dashboard" | "bill" | "transfer" | "wechat" | "transfers" | "all" | "rate" | "ctw" | "suppliers" | "automation" | "menusettings";

// บันทึกรูปลงเครื่อง — บน iPhone ใช้ share sheet (Save Image เข้า Photos, ไม่เปิดแท็บใหม่)
// บน desktop ใช้ <a download> ปกติ (โหลดไฟล์ลงเครื่อง ไม่เปิดแท็บใหม่)
async function downloadOrSaveImage(blob: Blob, filename: string): Promise<void> {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIOS = /iP(hone|ad|od)/.test(ua) || (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && (navigator as Navigator).maxTouchPoints > 1);
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (isIOS && nav.canShare) {
    const file = new File([blob], filename, { type: blob.type || "image/png" });
    if (nav.canShare({ files: [file] })) { await nav.share({ files: [file] }); return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// บันทึกหลายรูปพร้อมกัน — iPhone: share sheet ครั้งเดียวได้ทุกรูป · desktop/Android: โหลดทีละไฟล์เว้นช่วงสั้น ๆ
// (Chrome จะถามอนุญาต "ดาวน์โหลดหลายไฟล์" ครั้งแรก — กด "อนุญาต" แล้วครั้งต่อไปไม่ถามอีก)
async function downloadOrSaveImages(files: { blob: Blob; name: string }[]): Promise<void> {
  if (files.length <= 1) { if (files[0]) await downloadOrSaveImage(files[0].blob, files[0].name); return; }
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  const ua = navigator.userAgent;
  const isIOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS && nav.canShare) {
    const fs = files.map(f => new File([f.blob], f.name, { type: f.blob.type || "image/png" }));
    if (nav.canShare({ files: fs })) { await nav.share({ files: fs }); return; }
  }
  for (let i = 0; i < files.length; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, 400));
    await downloadOrSaveImage(files[i].blob, files[i].name);
  }
}

// ---------------- วาดใบสรุปการโอนลง canvas (ของกลางของ TransferReceiptPopup ใช้ทั้งรวมบิล/แยกบิล) ----------------
// t: kv=ป้ายซ้าย ค่าขวา · sep=เส้นคั่น · head=หัวข้อ · sub=บรรทัดย่อยซ้าย · right=บรรทัดย่อยชิดขวา (เช่น ค่าโอน/รวม ใต้ยอด)
type ReceiptRow = { t: "kv" | "sep" | "head" | "sub" | "right"; l?: string; r?: string; bold?: boolean; color?: string };
function drawTransferReceipt(cv: HTMLCanvasElement, subtitle: string, rows: ReceiptRow[]): void {
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const W = 600, headerH = 96, padX = 36, padTop = 24, padBottom = 36;
  const hOf = (r: ReceiptRow) => r.t === "sep" ? 18 : r.t === "sub" || r.t === "right" ? 26 : r.t === "head" ? 40 : 40;
  const H = headerH + padTop + rows.reduce((a, r) => a + hOf(r), 0) + padBottom;
  cv.width = W * DPR; cv.height = H * DPR;
  const ctx = cv.getContext("2d"); if (!ctx) return;
  ctx.scale(DPR, DPR);
  const FONT = "'Noto Sans Thai','Sarabun',-apple-system,'Segoe UI',sans-serif";
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, 0, W, 0); grad.addColorStop(0, "#10b981"); grad.addColorStop(1, "#0d9488");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.font = `bold 28px ${FONT}`; ctx.fillText("💸 ใบสรุปการโอนเงินจีน", padX, 38);
  ctx.font = `15px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.fillText(subtitle, padX, 70);
  let y = headerH + padTop;
  const padR = 56;   // ขอบขวากว้างพิเศษ กันค่าชนขอบ/โดนตัด
  // วาดตัวเลขชิดขวาแบบวัดความกว้างเอง (textAlign:"right" เพี้ยนบน iOS → ค่า ฿ ถูกดันเลยขอบ)
  const fit = (text: string, size: number, bold: boolean, color: string, leftBound: number) => {
    const maxW = (W - padR) - leftBound; let s = size; ctx.fillStyle = color; ctx.textAlign = "left";
    do { ctx.font = `${bold ? "bold " : ""}${s}px ${FONT}`; if (ctx.measureText(text).width <= maxW) break; s -= 1; } while (s > 9);
    const tw = ctx.measureText(text).width;
    ctx.fillText(text, (W - padR) - tw, y);
  };
  for (const r of rows) {
    const h = hOf(r);
    if (r.t === "sep") { ctx.strokeStyle = "#e5e7eb"; ctx.beginPath(); ctx.moveTo(padX, y + 9); ctx.lineTo(W - padX, y + 9); ctx.stroke(); y += h; continue; }
    const my = y + h / 2;
    const oldY = y; y = my; // fit() uses y
    if (r.t === "head") { ctx.textAlign = "left"; ctx.fillStyle = "#0f766e"; ctx.font = `bold 17px ${FONT}`; ctx.fillText(r.l ?? "", padX, my); }
    else if (r.t === "sub") { ctx.textAlign = "left"; ctx.fillStyle = "#64748b"; ctx.font = `14px ${FONT}`; ctx.fillText(r.l ?? "", padX + 8, my); }
    else if (r.t === "right") { fit(`${r.l ?? ""} ${r.r ?? ""}`.trim(), r.bold ? 15 : 14, !!r.bold, r.color ?? (r.bold ? "#1e293b" : "#64748b"), padX); }
    else { ctx.textAlign = "left"; ctx.fillStyle = "#64748b"; ctx.font = `17px ${FONT}`; const lw = r.l ? ctx.measureText(r.l).width : 0; if (r.l) ctx.fillText(r.l, padX, my); fit(r.r ?? "", r.bold ? 20 : 18, !!r.bold, r.color ?? "#1e293b", padX + lw + 16); }
    y = oldY + h;
  }
}

// ขอเรท — ส่งข้อความเข้า LINE กลุ่มอัตโนมัติ (ไม่เด้ง share แล้ว) คืน true ถ้าส่งสำเร็จ
async function requestRateViaLine(toast: ReturnType<typeof useToast>): Promise<boolean> {
  const text = "ขอเรทเงินด้วยค่ะ";
  try {
    const res = await apiFetch("/api/china-pay/line-push", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, purpose: "rate" }),
    });
    if (res.ok) { toast.success("ส่งขอเรทเข้ากลุ่มแล้ว"); return true; }
    const j = await res.json().catch(() => ({} as { needConfig?: boolean; error?: string }));
    toast.error(j?.needConfig ? "ยังไม่ได้ตั้งค่า LINE — ไปที่เมนูตั้งค่า" : (j?.error ?? "ส่งขอเรทไม่สำเร็จ"));
    return false;
  } catch {
    toast.error("ส่งขอเรทไม่สำเร็จ ลองใหม่อีกครั้ง");
    return false;
  }
}

// ปุ่มขอเรท (ของกลาง) — กดแล้วส่ง LINE, สำเร็จแล้วโชว์ "✓ ขอแล้ว" เล็ก ๆ ชั่วครู่
function RateRequestButton() {
  const toast = useToast();
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const click = async () => {
    if (state === "sending") return;
    setState("sending");
    const ok = await requestRateViaLine(toast);
    if (ok) { setState("done"); setTimeout(() => setState("idle"), 8000); }
    else setState("idle");
  };
  if (state === "done") {
    return <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 rounded-full px-2.5 py-1.5">✓ ขอแล้ว</span>;
  }
  return (
    <button type="button" onClick={() => void click()} disabled={state === "sending"}
      className="text-xs font-semibold text-white bg-[#06C755] rounded-full px-2.5 py-1.5 active:scale-95 transition disabled:opacity-60">
      {state === "sending" ? "กำลังส่ง…" : "📩 ขอเรท"}
    </button>
  );
}

const STATUS_STYLE: Record<string, string> = {
  "รอโอน": "bg-amber-100 text-amber-700", "โอนแล้ว": "bg-emerald-100 text-emerald-700", "ยกเลิก": "bg-slate-100 text-slate-500",
  "โอนแล้วบางส่วน": "bg-sky-100 text-sky-700", "โอนครบแล้ว": "bg-emerald-100 text-emerald-700",
};

// ---- สลิปการโอน (หลายใบ) — เก็บ ธนาคาร/ยอด/เวลา/ผูกบิล CTW ----
type TxSlip = { key: string; bank: string; amount: number; at: string; cuts?: Record<string, number> };   // cuts: billId → ยอดที่รายการนี้ตัดบิลนั้น (฿)
// แปลงข้อความวันเวลาที่ AI อ่านได้ → format ของ <input type="datetime-local"> (YYYY-MM-DDThh:mm) · อ่านไม่ออก = ""
function toDatetimeLocal(text: string): string {
  if (!text) return "";
  const d = new Date(text);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MENU: { k: Tab; icon: string; label: string }[] = [
  { k: "dashboard", icon: "📊", label: "Dashboard" },
  { k: "bill", icon: "💴", label: "ลงบิล" },
  { k: "transfer", icon: "💰", label: "โอนเงิน" },
  { k: "transfers", icon: "🧾", label: "รายการโอน" },
  // หลัง "รายการโอน" — แถบล่างมือถือโชว์ 4 เมนูแรก ไม่ให้ดันรายการโอนตกแถบ (role ที่ตั้งเมนูไว้ต้องติ๊กเพิ่มเอง)
  { k: "wechat", icon: "💬", label: "โอนตรง WeChat" },
  { k: "all", icon: "📋", label: "บิลจีนทั้งหมด" },
  { k: "rate", icon: "💱", label: "เรท" },
  { k: "ctw", icon: "📑", label: "บิลจาก CTW" },
  { k: "suppliers", icon: "🏪", label: "ร้านค้าจีน" },
  { k: "automation", icon: "🤖", label: "กฎอัตโนมัติ" },
];
const ALL_TAB_KEYS = MENU.map(m => m.k);

// บทบาทที่ตั้งสิทธิ์เมนูได้ (admin เห็นทุกเมนูเสมอ)
const ROLE_OPTS: { key: string; label: string }[] = [
  { key: "manager", label: "ผู้จัดการ" },
  { key: "ops", label: "ฝ่ายปฏิบัติการ" },
  { key: "staff", label: "พนักงาน" },
  { key: "editor", label: "ผู้แก้ไข" },
  { key: "viewer", label: "ดูอย่างเดียว" },
  { key: "marketplace", label: "มาร์เก็ตเพลส" },
];

export default function ChinaPayApp() {
  const { user, ready, logout } = useAuth();
  const [acctOpen, setAcctOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  // 🔍 ค้นหาเฉพาะแอปโอนเงินจีน (scope "china-pay" ใน lib/search-scopes) · "/" หรือ Ctrl+K
  const [searchOpen, setSearchOpen] = useState(false);
  useSearchHotkey(useCallback((open?: boolean) => setSearchOpen((v) => (open === undefined ? !v : open)), []));
  const [menuCfg, setMenuCfg] = useState<Record<string, string[]>>({});
  const [preselect, setPreselect] = useState<string[]>([]);   // บิลจีนที่เลือกจากหน้า "ทั้งหมด" → ส่งไปหน้าโอน
  const [deepBill, setDeepBill] = useState<Record<string, unknown> | null>(null);   // เปิดบิลจากลิงก์ ?bill=id
  const [deepTransfer, setDeepTransfer] = useState<Record<string, unknown> | null>(null);   // เปิดใบสรุปการโอนจากลิงก์ ?transfer=id
  const [fromVoucher, setFromVoucher] = useState<string | null>(null);   // ?from_voucher=id → หน้าลงบิลเติมจากใบสำคัญรับ
  const [rateMissing, setRateMissing] = useState(false);   // วันนี้ยังไม่มีเรท → โชว์ badge เตือน
  const [inApp, setInApp] = useState(false);   // true = เปิดจากไอคอนแอปที่ติดตั้ง (PWA) → ไม่ต้องมีทางออกไป ERP
  const [envReady, setEnvReady] = useState(false);   // รู้ขนาดจอ/โหมดแอปแล้ว (ก่อนรู้ = หน้าตามือถือ → มือถือไม่กระพริบ)
  const viewport = useViewportLayout();
  const desk = envReady && viewport === "desktop" && !inApp;

  // เปิดในเบราว์เซอร์ (ไม่ใช่แอปที่ติดตั้ง) → โชว์ทางออกกลับ ERP ในเมนู ☰ (กันเปิดบนคอมแล้วออกไปแอปอื่นไม่ได้)
  useEffect(() => {
    try {
      const standalone = window.matchMedia("(display-mode: standalone)").matches
        || (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setInApp(standalone);
    } catch { /* noop */ }
    setEnvReady(true);
  }, []);

  // เช็คว่าวันนี้มีเรทหรือยัง (badge เตือนบนเมนูเรท)
  useEffect(() => {
    const td = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
    apiFetch("/api/master-v2/daily-rates?limit=10&sort_by=rate_date&sort_dir=desc").then(r => r.json())
      .then(j => setRateMissing(!(j.data ?? []).some((x: Record<string, unknown>) => String(x.rate_date) === td)))
      .catch(() => {});
  }, [tab]);

  // โหลดสิทธิ์เมนูตาม role
  useEffect(() => {
    apiFetch("/api/master-v2/china-app-settings?limit=5").then(r => r.json()).then(j => {
      const row = (j.data ?? []).find((x: Record<string, unknown>) => x.skey === "menu_roles");
      if (row && row.sval && typeof row.sval === "object") setMenuCfg(row.sval as Record<string, string[]>);
    }).catch(() => {});
  }, []);

  // ลิงก์ ?bill=id → เปิดรายละเอียดบิล / ?transfer=id → เปิดใบสรุปการโอน
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    const billId = p.get("bill"), txId = p.get("transfer"), pvId = p.get("from_voucher");
    if (pvId) { setFromVoucher(pvId); setTab("bill"); }
    if (billId) {
      apiFetch(`/api/master-v2/china-bills/${billId}`).then(r => r.json()).then(j => { if (j.data) setDeepBill(j.data); }).catch(() => {});
    }
    if (txId) {
      Promise.all([
        apiFetch(`/api/master-v2/china-transfers/${txId}`).then(r => r.json()).catch(() => ({})),
        apiFetch(`/api/master-v2/partners?limit=500`).then(r => r.json()).catch(() => ({ data: [] })),
      ]).then(([tr, pn]) => {
        const row = tr.data; if (!row) return;
        const pmap: Record<string, Record<string, unknown>> = {};
        (pn.data ?? []).forEach((x: Record<string, unknown>) => { const k = String(x.name_th ?? "").trim(); if (k) pmap[k] = x; });
        const lines = (Array.isArray(row.lines) ? row.lines : []).map((l: Record<string, unknown>) => {
          if (l.kind !== "china") return l;
          const sp = pmap[String(l.label ?? "").trim()] ?? {};
          return { ...l, sup: { name_en: sp.name_en ?? "", phone: sp.phone ?? "", bank_account_name: sp.bank_account_name ?? "", account_number: sp.account_number ?? "", bank_name_brief: sp.bank_name_brief ?? "" } };
        });
        const lo = Number(String(row.leftover_rmb ?? "0").replace(/,/g, "")) || 0;
        setDeepTransfer({ transfer_id: String(row.id ?? ""), transfer_no: row.transfer_no, date: row.transfer_date, ref_no: row.ref_no, rate: row.rate, transferred: row.amount_transferred_thb, chinaInRmb: Math.max(0, lo), lines, attachments: Array.isArray(row.attachments) ? row.attachments.map(String) : [], pay_method: row.pay_method });
      }).catch(() => {});
    }
    if (billId || txId || pvId) window.history.replaceState({}, "", "/app/china-pay");
  }, []);

  if (!ready) return <Center>กำลังโหลด…</Center>;
  if (!user) return (
    <Center>
      <div className="text-slate-500 mb-3">กรุณาเข้าสู่ระบบก่อนใช้งาน</div>
      <Link href="/login?next=/app/china-pay" className="h-10 px-5 leading-10 bg-blue-600 text-white rounded-lg font-medium">เข้าสู่ระบบ</Link>
    </Center>
  );

  const isAdmin = user.role === "admin";
  const canManage = isAdmin || user.role === "manager";   // admin + ผู้จัดการ = แก้/ลบได้
  const allowed = isAdmin ? ALL_TAB_KEYS : (menuCfg[user.role] ?? ALL_TAB_KEYS);
  const navMenu: { k: Tab; icon: string; label: string }[] = MENU.filter(m => allowed.includes(m.k));
  if (isAdmin) navMenu.push({ k: "menusettings", icon: "⚙️", label: "ตั้งค่าเมนู" });

  const renderTab: Tab = navMenu.some(m => m.k === tab) ? tab : (navMenu[0]?.k ?? "dashboard");
  const current = navMenu.find(m => m.k === renderTab);
  const go = (k: Tab) => { setTab(k); setMenuOpen(false); };

  // แถบล่าง: โชว์ไม่เกิน 4 + ปุ่ม "⋯ เพิ่มเติม" ถ้ามีมากกว่า
  const bottomItems = navMenu.slice(0, 4);
  const hasMore = navMenu.length > bottomItems.length;
  const cols = bottomItems.length + (hasMore ? 1 : 0);

  // เนื้อหาแท็บ — ใช้ร่วมกันทั้งหน้าตามือถือและจอคอม
  const rateBanner = rateMissing && renderTab !== "rate" && (
    <button onClick={() => go("rate")}
      className="w-full mb-3 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 text-sm text-left animate-pulse">
      <span className="text-lg">⚠️</span>
      <span className="flex-1">วันนี้ยังไม่ได้ใส่เรท — แตะเพื่อใส่เรทก่อนโอน</span>
      <span className="text-xs font-semibold">ใส่เรท →</span>
    </button>
  );
  const tabBody = (<>
    {renderTab === "dashboard" && <Dashboard onGo={go} />}
    {renderTab === "bill" && <BillForm prefillVoucherId={fromVoucher} onPrefillUsed={() => setFromVoucher(null)} />}
    {renderTab === "all" && <AllList canDelete={canManage} />}
    {renderTab === "rate" && <RateTab />}
    {renderTab === "ctw" && <CtwList canDelete={canManage} />}
    {renderTab === "suppliers" && <SupplierList canManage={canManage} />}
    {renderTab === "transfer" && <TransferPage preselect={preselect} onConsumePreselect={() => setPreselect([])} />}
    {renderTab === "wechat" && <TransferPage mode="wechat" />}
    {renderTab === "transfers" && <TransferList canDelete={canManage} onGo={go} />}
    {renderTab === "automation" && <AutomationPage />}
    {renderTab === "menusettings" && isAdmin && <MenuSettings onSaved={setMenuCfg} />}
  </>);

  // จอคอม: ความกว้างเนื้อหาตามชนิดหน้า — ฟอร์มแคบอ่านง่าย · ตาราง/หน้าโอนใช้เต็มจอ
  const deskWidth = (["bill", "rate", "automation", "menusettings"] as Tab[]).includes(renderTab) ? "max-w-2xl"
    : (["ctw", "suppliers"] as Tab[]).includes(renderTab) ? "max-w-5xl" : "max-w-[1440px]";

  // ---- หน้าตาจอคอม: เมนูข้างซ้าย (แทนแถบล่าง + ☰) + หัวส้มแบบบาง + เนื้อหากว้าง ----
  const deskShell = (
    <div className="flex min-h-screen">
      <aside className="w-60 flex-shrink-0 h-screen sticky top-0 bg-white border-r border-slate-200 flex flex-col z-30">
        <div className="px-4 py-4 flex items-center gap-3 border-b border-slate-100">
          <span className="w-10 h-10 flex-shrink-0 rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center text-xl shadow-md shadow-orange-500/30">💸</span>
          <div className="min-w-0">
            <div className="font-bold text-slate-800 leading-tight">โอนเงินจีน</div>
            <div className="text-xs text-slate-400 truncate">{user.name} · {roleLabel(user.role)}</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {navMenu.map(m => {
            const on = renderTab === m.k;
            return (
              <button key={m.k} onClick={() => go(m.k)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm transition ${on ? "bg-orange-50 text-orange-700 font-semibold" : "text-slate-600 hover:bg-slate-50"}`}>
                <span className="text-lg w-6 text-center">{m.icon}</span>
                <span className="flex-1 truncate">{m.label}</span>
                {m.k === "rate" && rateMissing && (
                  <span className="flex-shrink-0 text-[10px] font-bold text-white bg-red-500 rounded-full px-2 py-0.5 animate-pulse">ยังไม่ใส่</span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 p-2 space-y-0.5">
          <Link href="/m/china-dashboard" className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm text-slate-500 hover:bg-slate-50">
            <span className="text-lg w-6 text-center">🖥️</span><span className="flex-1">Dashboard กราฟ</span>
          </Link>
          <Link href="/apps" className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm text-slate-500 hover:bg-slate-50">
            <span className="text-lg w-6 text-center">↩︎</span><span className="flex-1">กลับหน้ารวมแอป ERP</span>
          </Link>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 flex-shrink-0 bg-gradient-to-r from-orange-500 to-orange-600 text-white px-6 flex items-center gap-3 shadow-md shadow-orange-500/20">
          <div className="font-bold text-lg flex-1 truncate">{current ? `${current.icon} ${current.label}` : "💸 โอนเงินจีน"}</div>
          <button onClick={() => setSearchOpen(true)} title="ค้นหาในแอป — กด / หรือ Ctrl+K"
            className="h-9 w-72 flex items-center gap-2 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-sm text-white/90 transition">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>
            <span className="flex-1 text-left">ค้นหาในแอป…</span>
            <kbd className="text-[10px] bg-white/20 rounded px-1.5 py-0.5">Ctrl K</kbd>
          </button>
          <button onClick={() => setAcctOpen(true)}
            className="flex items-center gap-2 bg-white/20 hover:bg-white/30 transition rounded-full pl-1 pr-3 py-1 text-sm">
            <span className="w-7 h-7 rounded-full bg-white text-orange-600 flex items-center justify-center font-bold">{(user.name || "?").slice(0, 1).toUpperCase()}</span>
            <span className="truncate max-w-[140px]">{user.name}</span>
          </button>
        </header>

        <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} scope="china-pay" />

        <main id="cp-main" key={renderTab} className="cp-anim flex-1 p-6">
          <div className={`${deskWidth} mx-auto`}>
            {rateBanner}
            {tabBody}
          </div>
        </main>
      </div>
    </div>
  );

  return (
    <DeskCtx.Provider value={desk}>
    <CelebrateProvider>
    <div className="min-h-screen bg-slate-100">
      <style>{`
        @keyframes cpRise{from{opacity:0}to{opacity:1}}
        .cp-anim{animation:cpRise .35s ease both}
        @keyframes cpSpin{to{transform:rotate(360deg)}}
        .cp-spin{display:inline-block;animation:cpSpin 1.1s linear infinite}
        @keyframes cpFloat{0%,100%{transform:translate(0,0) scale(1)}33%{transform:translate(18px,-22px) scale(1.08)}66%{transform:translate(-16px,12px) scale(.95)}}
        .cp-bg{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}
        .cp-bg i{position:absolute;border-radius:50%;filter:blur(34px);opacity:.45;animation:cpFloat 14s ease-in-out infinite}
        .cp-bg .b1{width:200px;height:200px;background:#fdba74;top:18%;left:-50px;animation-delay:0s}
        .cp-bg .b2{width:240px;height:240px;background:#fed7aa;top:45%;right:-70px;animation-delay:-4s}
        .cp-bg .b3{width:180px;height:180px;background:#fcd34d;bottom:8%;left:30%;animation-delay:-8s;opacity:.3}
        /* กันเครื่อง dark mode ทำให้ตัวอักษรในช่องกรอก/วันที่ขาวจนอ่านไม่ออก */
        input,textarea,select{color-scheme:light;color:#1e293b}
        /* บันทึกสำเร็จ */
        @keyframes cpokIn{0%{opacity:0;transform:scale(.6)}55%{opacity:1;transform:scale(1.1)}100%{opacity:1;transform:scale(1)}}
        .cpok-card{animation:cpokIn .4s cubic-bezier(.2,.8,.3,1.5) both}
        @keyframes cpokFade{from{opacity:0}to{opacity:1}}
        .cpok-bg{animation:cpokFade .25s ease both}
        .cpok-check{fill:none;stroke:#fff;stroke-width:7;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:64;stroke-dashoffset:64;animation:cpokDraw .45s .2s ease forwards}
        @keyframes cpokDraw{to{stroke-dashoffset:0}}
        @keyframes cpokFall{0%{transform:translateY(-12vh) rotate(0);opacity:1}100%{transform:translateY(112vh) rotate(560deg);opacity:.85}}
        .cpok-confetti{position:absolute;top:0;width:9px;height:14px;border-radius:2px;animation-name:cpokFall;animation-timing-function:linear;animation-fill-mode:forwards}
        /* จอคอม: รายละเอียดเลื่อนเข้าจากขวา (แผงขวา) */
        @keyframes cpSlideIn{from{transform:translateX(32px);opacity:.4}to{transform:none;opacity:1}}
        .cp-drawer{animation:cpSlideIn .22s cubic-bezier(.2,.8,.3,1) both}
        @media print {
          body * { visibility:hidden !important }
          #tx-receipt, #tx-receipt * { visibility:visible !important }
          /* เผื่อขอบกระดาษ (เครื่องพิมพ์มี non-printable margin) กันค่าตัวขวาสุดโดนตัด */
          #tx-receipt { position:absolute; left:0; top:0; width:100%; padding:24px 48px !important; box-sizing:border-box; overflow:visible !important; }
          @page { margin:10mm; }
        }
      `}</style>
      {desk ? deskShell : (
      <div className="max-w-md mx-auto bg-slate-50 min-h-screen flex flex-col shadow-sm relative overflow-hidden">
        <div className="cp-bg" aria-hidden><i className="b1"></i><i className="b2"></i><i className="b3"></i></div>
        {/* Top bar */}
        <header className="sticky top-0 z-20 bg-gradient-to-br from-orange-400 to-orange-600 text-white px-4 pt-3 pb-5 rounded-b-3xl shadow-lg shadow-orange-500/20 overflow-hidden">
          <div className="pointer-events-none absolute -right-8 -top-10 w-40 h-40 bg-white/10 rounded-full" />
          <div className="pointer-events-none absolute right-10 top-6 w-20 h-20 bg-white/10 rounded-full" />
          <div className="relative flex items-center gap-3">
            <button onClick={() => setMenuOpen(true)} aria-label="เมนู"
              className="w-10 h-10 flex items-center justify-center rounded-2xl bg-white/20 hover:bg-white/30 text-xl active:scale-95 transition">☰</button>
            <div className="font-bold text-lg flex-1 truncate">{current ? `${current.icon} ${current.label}` : "💸 โอนเงินจีน"}</div>
            <button onClick={() => setSearchOpen(true)} aria-label="ค้นหา" title="ค้นหาในแอป — กด / หรือ Ctrl+K"
              className="w-10 h-10 flex items-center justify-center rounded-2xl bg-white/20 hover:bg-white/30 active:scale-95 transition">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" /></svg>
            </button>
            <button onClick={() => setAcctOpen(true)}
              className="flex items-center gap-2 bg-white/20 hover:bg-white/30 active:scale-95 transition rounded-full pl-1 pr-3 py-1 text-xs">
              <span className="w-6 h-6 rounded-full bg-white text-orange-600 flex items-center justify-center font-bold">{(user.name || "?").slice(0, 1).toUpperCase()}</span>
              <span className="truncate max-w-[90px]">{user.name}</span>
            </button>
          </div>
        </header>

        <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} scope="china-pay" />

        {/* Content */}
        <main id="cp-main" key={renderTab} className="cp-anim relative z-10 flex-1 overflow-y-auto p-4 pb-28">
          {rateBanner}
          {tabBody}
        </main>

        {/* แถบเมนูล่าง — ซ่อนตอนอยู่หน้าโอน (ใช้ ☰ สลับแทน) เพื่อให้ปุ่มบันทึกติดล่างสุดไม่ซ้อน */}
        {cols > 0 && (
          <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-slate-100 grid z-20 px-1 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(0,0,0,0.06)]"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
            {bottomItems.map(m => {
              const on = renderTab === m.k;
              return (
                <button key={m.k} onClick={() => go(m.k)}
                  className={`py-1.5 flex flex-col items-center gap-1 text-[10px] transition ${on ? "text-orange-600 font-semibold" : "text-slate-400"}`}>
                  <span className={`text-lg leading-none px-3 py-1 rounded-2xl transition ${on ? "bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/40" : ""}`}>{m.icon}</span>{m.label}
                </button>
              );
            })}
            {hasMore && (
              <button onClick={() => setMenuOpen(true)}
                className="py-1.5 flex flex-col items-center gap-1 text-[10px] text-slate-400">
                <span className="text-lg leading-none px-3 py-1">⋯</span>เพิ่มเติม
              </button>
            )}
          </nav>
        )}
      </div>
      )}

      {/* เมนูทั้งหมด (เด้งจากปุ่ม ☰) */}
      {menuOpen && (
        <div className="fixed inset-0 z-[120] bg-black/40" onClick={() => setMenuOpen(false)}>
          <div className="absolute left-0 top-0 h-full w-72 max-w-[80%] bg-white shadow-xl flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="bg-gradient-to-br from-orange-400 to-orange-600 text-white px-4 py-4">
              <div className="font-semibold text-lg">💸 โอนเงินจีน</div>
              <div className="text-xs opacity-90 mt-0.5">{user.name}</div>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
              {navMenu.map(m => (
                <button key={m.k} onClick={() => go(m.k)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left ${renderTab === m.k ? "bg-orange-50 text-orange-700 font-semibold" : "text-slate-700 hover:bg-slate-50"}`}>
                  <span className="text-xl w-7 text-center">{m.icon}</span>
                  <span className="flex-1">{m.label}</span>
                  {m.k === "rate" && rateMissing && (
                    <span className="flex-shrink-0 text-[10px] font-bold text-white bg-red-500 rounded-full px-2 py-0.5 animate-pulse">ยังไม่ใส่เรท</span>
                  )}
                </button>
              ))}
            </div>
            {/* ทางออกกลับ ERP — เฉพาะตอนเปิดในเบราว์เซอร์ (โหมดแอปที่ติดตั้งแล้วให้อยู่แค่แอปนี้) */}
            {!inApp && (
              <div className="border-t border-slate-100 py-2">
                <Link href="/m/china-dashboard" onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left text-slate-600 hover:bg-slate-50">
                  <span className="text-xl w-7 text-center">🖥️</span>
                  <span className="flex-1">Dashboard (จอคอม)</span>
                </Link>
                <Link href="/apps" onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left text-slate-600 hover:bg-slate-50">
                  <span className="text-xl w-7 text-center">↩︎</span>
                  <span className="flex-1">กลับหน้ารวมแอป ERP</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* เมนูบัญชีพนักงาน (กดชื่อมุมขวาบน) */}
      {acctOpen && (
        <div className="fixed inset-0 z-[130] bg-black/40 flex items-start justify-end p-3" onClick={() => setAcctOpen(false)}>
          <div className="mt-14 w-72 max-w-[88%] bg-white rounded-2xl shadow-xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="bg-gradient-to-br from-orange-400 to-orange-600 text-white px-4 py-4 flex items-center gap-3">
              <span className="w-12 h-12 rounded-full bg-white text-orange-600 flex items-center justify-center font-bold text-xl">{(user.name || "?").slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
                <div className="font-semibold truncate">{user.name}</div>
                <div className="text-xs opacity-90">{roleLabel(user.role)}</div>
              </div>
            </div>
            <div className="p-3 space-y-1">
              <div className="px-2 py-1.5 text-xs text-slate-400">{user.email}</div>
              <Link href="/payroll/employees" onClick={() => setAcctOpen(false)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-slate-700 hover:bg-slate-50">👤 หน้าพนักงาน</Link>
              <button onClick={async () => { setAcctOpen(false); await logout(); window.location.href = "/login?next=/app/china-pay"; }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-red-600 hover:bg-red-50 font-medium">🚪 ออกจากระบบ (Logout)</button>
            </div>
          </div>
        </div>
      )}

      {/* เปิดบิล/ใบสรุปจากลิงก์ */}
      {deepBill && <BillDetail bill={deepBill} onClose={() => setDeepBill(null)} />}
      {deepTransfer && <TransferReceiptPopup t={deepTransfer} onClose={() => setDeepTransfer(null)} />}
    </div>
    </CelebrateProvider>
    </DeskCtx.Provider>
  );
}

// ตารางจับคู่ "เหตุการณ์ → กลุ่ม LINE" ค่าเริ่มต้น (ตั้งเองได้ในหน้าตั้งค่า)
const LINE_DEFAULT_ROUTING: Record<string, string> = { rate: "transfers", china_bill: "bills", transfer: "transfers" };

// ---------------- ตั้งค่าเมนูตาม role (เฉพาะแอดมิน) ----------------
function MenuSettings({ onSaved }: { onSaved: (c: Record<string, string[]>) => void }) {
  const toast = useToast();
  const [local, setLocal] = useState<Record<string, string[]>>({});
  const [rowId, setRowId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // ตั้งค่า LINE Bot (ส่งเข้ากลุ่มอัตโนมัติ)
  const [lineRowId, setLineRowId] = useState<string | null>(null);
  // ค่าตั้ง LINE ทั้งก้อนที่โหลดมา (ความลับเป็น •••• แล้ว) — ตอนบันทึกต้องรวมกลับ ไม่งั้นค่าของระบบอื่น
  // (กลุ่มครีเอทีฟ/ขอซื้อ/บอร์ดผลิต · แม่แบบข้อความ · สวิตช์ · บอทเสริม) จะหายทั้งหมด
  const lineRawRef = useRef<Record<string, unknown>>({});
  const [lineToken, setLineToken] = useState("");
  const [lineCaptured, setLineCaptured] = useState("");     // Group ID ที่ webhook จับได้ล่าสุด (scratch)
  const [lineGroups, setLineGroups] = useState<{ test: string; bills: string; transfers: string }>({ test: "", bills: "", transfers: "" });
  // ตารางจับคู่ "เหตุการณ์ → กลุ่ม" (rate/china_bill/transfer → test|bills|transfers|off)
  const [lineRouting, setLineRouting] = useState<Record<string, string>>(LINE_DEFAULT_ROUTING);
  const [lineShareBase, setLineShareBase] = useState("");   // R2 public base URL (สำหรับส่งรูปเข้า LINE)
  const [lineSaving, setLineSaving] = useState(false);
  const [lineTesting, setLineTesting] = useState("");       // กำลังทดสอบส่งกลุ่มไหน

  useEffect(() => {
    apiFetch("/api/master-v2/china-app-settings?limit=20").then(r => r.json()).then(j => {
      const rows = j.data ?? [];
      const row = rows.find((x: Record<string, unknown>) => x.skey === "menu_roles");
      if (row) { setRowId(String(row.id)); if (row.sval && typeof row.sval === "object") setLocal(row.sval as Record<string, string[]>); }
      const lrow = rows.find((x: Record<string, unknown>) => x.skey === "line_config");
      if (lrow) {
        setLineRowId(String(lrow.id));
        const v = (lrow.sval ?? {}) as Record<string, unknown>;
        lineRawRef.current = v;
        setLineToken(String(v.token ?? "")); setLineCaptured(String(v.group_id ?? "")); setLineShareBase(String(v.share_base ?? ""));
        const g = (v.groups ?? {}) as Record<string, string>;
        setLineGroups({ test: String(g.test ?? ""), bills: String(g.bills ?? ""), transfers: String(g.transfers ?? "") });
        const rt = (v.routing ?? {}) as Record<string, string>;
        setLineRouting({ ...LINE_DEFAULT_ROUTING, ...rt });
      }
    }).catch(() => {});
  }, []);

  const saveLine = async () => {
    setLineSaving(true);
    try {
      // รวมกับค่าเดิมทั้งก้อน แก้เฉพาะช่องของแอปจีน (server คืนค่าความลับที่เป็น •••• ให้เอง)
      const raw = lineRawRef.current;
      const sval = {
        ...raw,
        token: lineToken.trim(), group_id: lineCaptured.trim(), share_base: lineShareBase.trim().replace(/\/$/, ""),
        groups: { ...((raw.groups ?? {}) as Record<string, string>), test: lineGroups.test.trim(), bills: lineGroups.bills.trim(), transfers: lineGroups.transfers.trim() },
        routing: lineRouting,
      };
      const res = lineRowId
        ? await apiFetch(`/api/master-v2/china-app-settings/${lineRowId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sval, actor: "china-app" }) })
        : await apiFetch(`/api/master-v2/china-app-settings`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skey: "line_config", sval, actor: "china-app" }) });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      if (!lineRowId && j.data?.id) setLineRowId(String(j.data.id));
      toast.success("บันทึกตั้งค่า LINE แล้ว");
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setLineSaving(false); }
  };

  // ดึง Group ID ที่ webhook จับได้ล่าสุด (โหลด line_config ใหม่)
  const reloadLineCfg = async () => {
    try {
      const j = await apiFetch("/api/master-v2/china-app-settings?limit=20").then(r => r.json());
      const lrow = (j.data ?? []).find((x: Record<string, unknown>) => x.skey === "line_config");
      const v = (lrow?.sval ?? {}) as Record<string, string>;
      if (v.group_id) { setLineCaptured(String(v.group_id)); toast.success(`ได้ Group ID ล่าสุด: ${v.group_id}`); }
      else toast.error("ยังไม่พบ Group ID — เชิญบอทเข้ากลุ่ม + พิมพ์ในกลุ่ม 1 ครั้งก่อน");
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
  };
  // ทดสอบส่งข้อความเข้ากลุ่มที่ระบุ (ใช้ group id ตรง ๆ — ต้องบันทึก token แล้ว)
  const testGroup = async (key: "test" | "bills" | "transfers", label: string) => {
    const gid = lineGroups[key].trim();
    if (!gid) { toast.error("ยังไม่มี Group ID ของกลุ่มนี้"); return; }
    setLineTesting(key);
    try {
      const res = await apiFetch("/api/china-pay/line-push", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `🧪 ทดสอบส่งจากระบบ — ${label}`, to: gid }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) toast.success("ส่งทดสอบแล้ว เช็คในกลุ่ม LINE"); else toast.error(j.error ?? "ส่งไม่สำเร็จ — บันทึก token ก่อนหรือเช็ค Group ID");
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setLineTesting(""); }
  };
  const GROUP_SLOTS = [
    { key: "test" as const, icon: "🧪", label: "กลุ่มทดสอบ" },
    { key: "bills" as const, icon: "📦", label: "กลุ่มส่งบิล" },
    { key: "transfers" as const, icon: "💸", label: "กลุ่มส่งยอดโอน" },
  ];
  const webhookUrl = "https://cyivhkecxeoonlowcvaz.supabase.co/functions/v1/line-webhook";

  const isOn = (role: string, k: string) => (local[role] ?? ALL_TAB_KEYS).includes(k);
  const toggle = (role: string, k: string) => setLocal(prev => {
    const cur = prev[role] ?? ALL_TAB_KEYS;
    const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
    return { ...prev, [role]: next };
  });
  const save = async () => {
    if (!rowId) { toast.error("ยังโหลดไม่เสร็จ ลองใหม่"); return; }
    setSaving(true);
    try {
      const res = await apiFetch(`/api/master-v2/china-app-settings/${rowId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sval: local, actor: "china-app" }),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      toast.success("บันทึกสิทธิ์เมนูแล้ว"); onSaved(local);
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <div className="text-sm text-slate-500">เลือกว่าแต่ละบทบาทเห็นเมนูไหนได้บ้าง — แอดมินเห็นทุกเมนูเสมอ</div>
      {ROLE_OPTS.map(role => (
        <Card key={role.key}>
          <div className="font-semibold text-slate-800 mb-2">{role.label} <span className="text-xs text-slate-400">({role.key})</span></div>
          <div className="grid grid-cols-2 gap-2">
            {MENU.map(m => {
              const on = isOn(role.key, m.k);
              return (
                <button key={m.k} onClick={() => toggle(role.key, m.k)}
                  className={`flex items-center gap-1.5 p-2 rounded-lg border text-sm ${on ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-400"}`}>
                  <span>{on ? "✓" : "○"}</span><span className="truncate">{m.icon} {m.label}</span>
                </button>
              );
            })}
          </div>
        </Card>
      ))}
      <button onClick={save} disabled={saving}
        className="w-full h-12 bg-orange-600 text-white rounded-xl font-semibold disabled:opacity-50">
        {saving ? "กำลังบันทึก…" : "บันทึกสิทธิ์เมนู"}
      </button>

      {/* ตั้งค่า LINE Bot (ส่งเข้ากลุ่มอัตโนมัติ) */}
      <Card>
        <div className="font-semibold text-slate-800 mb-1">📩 ตั้งค่า LINE (ส่งเข้ากลุ่มอัตโนมัติ)</div>
        <div className="text-[11px] text-slate-400 mb-3">วางค่าจาก LINE Official Account · ถ้าเว้นว่าง ระบบจะใช้แบบเลือกกลุ่มเอง (share)</div>
        <Label>Channel Access Token</Label>
        <input value={lineToken} onChange={e => setLineToken(e.target.value)} placeholder="วาง token ยาว ๆ ที่นี่"
          className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg" />
        {/* Group ID ล่าสุดที่บอทจับได้ (scratch) */}
        <div className="mt-3"><Label>Group ID ล่าสุดที่บอทจับได้</Label>
          <div className="flex gap-2">
            <input value={lineCaptured} readOnly placeholder="ยังไม่มี — เชิญบอทเข้ากลุ่ม + พิมพ์ในกลุ่ม 1 ครั้ง"
              className="flex-1 h-11 px-3 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600" />
            <button type="button" onClick={reloadLineCfg} className="flex-shrink-0 h-11 px-3 rounded-lg bg-slate-700 text-white text-xs font-medium">🔄 ดึง ID ล่าสุด</button>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">วิธีตั้ง: พิมพ์ในกลุ่มที่ต้องการ 1 ครั้ง → กด “ดึง ID ล่าสุด” → กด “⬅ ใช้” ในกลุ่มที่ต้องการ → บันทึก</div>
        </div>
        {/* 3 กลุ่มแยกตามงาน */}
        <div className="mt-3 space-y-2">
          {GROUP_SLOTS.map(g => (
            <div key={g.key} className="rounded-lg border border-slate-200 p-2">
              <div className="text-xs font-medium text-slate-600 mb-1">{g.icon} {g.label}</div>
              <div className="flex gap-1.5">
                <input value={lineGroups[g.key]} onChange={e => setLineGroups(p => ({ ...p, [g.key]: e.target.value }))} placeholder="Group ID (Cxxxx)"
                  className="flex-1 min-w-0 h-10 px-2 text-sm border border-slate-200 rounded-lg" />
                <button type="button" onClick={() => setLineGroups(p => ({ ...p, [g.key]: lineCaptured }))} disabled={!lineCaptured}
                  className="flex-shrink-0 h-10 px-2 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-medium disabled:opacity-40">⬅ ใช้</button>
                <button type="button" onClick={() => testGroup(g.key, g.label)} disabled={lineTesting === g.key || !lineGroups[g.key]}
                  className="flex-shrink-0 h-10 px-2 rounded-lg bg-[#06C755] text-white text-[11px] font-medium disabled:opacity-40">{lineTesting === g.key ? "…" : "ทดสอบ"}</button>
              </div>
            </div>
          ))}
        </div>
        {/* ตารางจับคู่: เหตุการณ์ → กลุ่ม (ตั้งเองได้) */}
        <div className="mt-4">
          <Label>เหตุการณ์ไหน → ยิงเข้ากลุ่มไหน</Label>
          <div className="space-y-1.5 mt-1">
            {([
              { key: "rate", icon: "📩", label: "ขอเรท" },
              { key: "china_bill", icon: "📦", label: "ส่งบิลจีน / ใบสรุปบิล" },
              { key: "transfer", icon: "💸", label: "ส่งยอดโอน / ใบสรุปการโอน" },
            ] as const).map(ev => (
              <div key={ev.key} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 text-sm text-slate-600 truncate">{ev.icon} {ev.label}</span>
                <span className="text-slate-300 text-xs">→</span>
                <select value={lineRouting[ev.key] ?? "transfers"} onChange={e => setLineRouting(p => ({ ...p, [ev.key]: e.target.value }))}
                  className="flex-shrink-0 w-36 h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
                  <option value="test">🧪 กลุ่มทดสอบ</option>
                  <option value="bills">📦 กลุ่มส่งบิล</option>
                  <option value="transfers">💸 กลุ่มส่งยอดโอน</option>
                  <option value="off">🚫 ไม่ส่ง</option>
                </select>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">เลือกได้ว่าแต่ละเหตุการณ์จะยิงเข้ากลุ่มไหน หรือ “ไม่ส่ง”</div>
        </div>
        <div className="mt-3"><Label>R2 Public URL (สำหรับส่งรูปเข้า LINE)</Label>
          <input value={lineShareBase} onChange={e => setLineShareBase(e.target.value)} placeholder="https://pub-xxxx.r2.dev"
            className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg" />
          <div className="text-[11px] text-slate-400 mt-1">เปิด Public access ของ bucket “china-pay-share” ใน Cloudflare → เอา URL r2.dev มาวาง (เว้นว่าง = ส่งเป็นข้อความ)</div>
        </div>
        <button onClick={saveLine} disabled={lineSaving}
          className="mt-3 w-full h-11 bg-[#06C755] text-white rounded-lg font-semibold disabled:opacity-50">
          {lineSaving ? "กำลังบันทึก…" : "บันทึกตั้งค่า LINE"}
        </button>
        {/* Webhook URL สำหรับดึง Group ID */}
        <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 p-2.5">
          <div className="text-[11px] text-slate-500 mb-1">เอา URL นี้ไปวางใน LINE Developers → Messaging API → Webhook URL (เปิด Use webhook)</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-[11px] text-slate-700 break-all">{webhookUrl}</code>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(webhookUrl); toast.success("คัดลอก URL แล้ว"); }}
              className="flex-shrink-0 h-8 px-2 rounded-lg bg-slate-700 text-white text-[11px]">📋</button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen flex flex-col items-center justify-center text-center p-6">{children}</div>;
}

// ---------------- Dashboard ----------------
// ---------------- การ์ดยอดเงินคงเหลือที่จีน (¥) + จัดการ (ตั้งต้น/เติม/ปรับ) ----------------
type BalAdj = { id: string; kind: string; amount_rmb: number; amount_thb: number; note: string | null; actor: string | null; created_at: string };
function ChinaBalanceCard() {
  const toast = useToast();
  const { user } = useAuth();
  const canManage = user?.role === "admin" || user?.role === "manager";   // ตรงกับ canManage ของแอป · เซิร์ฟเวอร์เช็กซ้ำ
  // แก้หมายเหตุ / กลับรายการที่บันทึกผิด (แอดมิน + ผู้จัดการ)
  const [editNote, setEditNote] = useState<{ id: string; text: string } | null>(null);
  const [reverseId, setReverseId] = useState<string | null>(null);   // รอยืนยันกลับรายการ
  const noRef = (s: string | null) => String(s ?? "").replace(/\[ref:[^\]]+\]/g, "").trim();
  const [bal, setBal] = useState<{ rmb: number; thb: number }>({ rmb: 0, thb: 0 });
  const [hist, setHist] = useState<BalAdj[]>([]);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"set" | "topup" | "adjust">("topup");
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [r1, setR1] = useState(0);   // เรทล่าสุด สำหรับคำนวณ ฿ ของรายการปรับมือ

  const load = useCallback(() => {
    apiFetch("/api/china-pay/balance").then(r => r.json()).then(j => {
      if (!j.error) { setBal({ rmb: num(j.rmb), thb: num(j.thb) }); setHist(j.adjustments ?? []); }
    }).catch(() => {});
    apiFetch("/api/master-v2/daily-rates?limit=1&sort_by=rate_date&sort_dir=desc").then(r => r.json())
      .then(j => setR1(num((j.data ?? [])[0]?.rate))).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    const x = num(amt);
    if (mode !== "adjust" && x <= 0) { toast.error("กรอกจำนวนเงิน"); return; }
    if (mode === "adjust" && x === 0) { toast.error("กรอกจำนวน (+ เพิ่ม / − ลด)"); return; }
    // คำนวณ delta ¥ ที่จะบันทึก
    const deltaRmb = mode === "set" ? +(x - bal.rmb).toFixed(2) : x;   // set = ตั้งให้เท่ากับ x
    const deltaThb = r1 ? +(deltaRmb * r1).toFixed(2) : 0;
    setBusy(true);
    try {
      const res = await apiFetch("/api/china-pay/balance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: mode, amount_rmb: deltaRmb, amount_thb: deltaThb, note: note.trim() || null, actor: "china-app" }),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      setBal({ rmb: num(j.rmb), thb: num(j.thb) });
      toast.success("อัปเดตยอดแล้ว");
      setAmt(""); setNote(""); load();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  const saveNote = async () => {
    const e = editNote; if (!e) return;
    setBusy(true);
    try {
      const j = await apiFetch("/api/china-pay/balance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: e.id, note: e.text }) }).then(r => r.json());
      if (j.error) { toast.error(j.error); return; }
      toast.success("แก้หมายเหตุแล้ว"); setEditNote(null); load();
    } catch (err) { toast.error(String((err as Error).message ?? err)); }
    finally { setBusy(false); }
  };
  const reverse = async (id: string) => {
    setBusy(true);
    try {
      const j = await apiFetch("/api/china-pay/balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reverse", id }) }).then(r => r.json());
      if (j.error) { toast.error(j.error); return; }
      setBal({ rmb: num(j.rmb), thb: num(j.thb) });
      toast.success("กลับรายการแล้ว — ยอดคงเหลือถูกปรับคืน"); setReverseId(null); load();
    } catch (err) { toast.error(String((err as Error).message ?? err)); }
    finally { setBusy(false); }
  };
  // รายการที่ถูกกลับไปแล้ว / เป็นรายการกลับเอง = กลับซ้ำไม่ได้
  const reversedIds = new Set(hist.flatMap(h => [...String(h.note ?? "").matchAll(/\[ref:([^\]]+)\]/g)].map(m => m[1])));

  const kindLabel: Record<string, string> = { set: "ตั้งยอด", topup: "เติมเงิน", adjust: "ปรับยอด" };

  return (
    <>
      <button onClick={() => setOpen(true)}
        className="block w-full text-left rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white p-4 shadow-sm active:scale-[0.99] transition-transform">
        <div className="flex items-center justify-between">
          <div className="text-sm opacity-90">🏦 ยอดเงินคงเหลือที่จีน</div>
          <span className="text-[11px] opacity-90">กดเพื่อจัดการ ›</span>
        </div>
        <div className="flex items-end justify-between mt-1">
          <div className="text-3xl font-bold">¥{fmt(bal.rmb)}</div>
          {r1 > 0 && <div className="text-base font-medium opacity-95">≈ ฿{fmt(+(bal.rmb * r1).toFixed(2))}</div>}
        </div>
      </button>

      {open && (
        <Portal>
        <div className="fixed inset-0 z-[9999] bg-black/40 overflow-y-auto overscroll-contain" onClick={() => !busy && setOpen(false)}>
          <div className="min-h-full flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div data-tm-pop="modal" className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
              <span className="font-semibold text-slate-800">จัดการยอดเงินที่จีน</span>
              <button onClick={() => setOpen(false)} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-xl leading-none">×</button>
            </div>
            <div className="p-4 space-y-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
                <div className="text-xs text-emerald-700">ยอดคงเหลือปัจจุบัน</div>
                <div className="text-2xl font-bold text-emerald-800">¥{fmt(bal.rmb)}</div>
                {r1 > 0 && <div className="text-xs text-emerald-600">≈ ฿{fmt(+(bal.rmb * r1).toFixed(2))} (เรท {fmt(r1)})</div>}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(["topup", "adjust", "set"] as const).map(m => (
                  <button key={m} onClick={() => setMode(m)}
                    className={`h-9 rounded-lg text-xs font-medium border ${mode === m ? "bg-emerald-600 text-white border-emerald-600" : "border-slate-200 text-slate-600"}`}>
                    {m === "topup" ? "เติมเงิน" : m === "adjust" ? "ปรับ +/−" : "ตั้งยอด"}
                  </button>
                ))}
              </div>

              <div>
                <div className="text-[11px] text-slate-400 mb-1">
                  {mode === "set" ? "ตั้งยอดให้เท่ากับ (¥)" : mode === "topup" ? "เติมเข้า (¥)" : "ปรับ (ใส่ − เพื่อลด) (¥)"}
                </div>
                <Num value={amt} onChange={setAmt} placeholder={mode === "adjust" ? "เช่น -500" : "เช่น 5000"} />
                {num(amt) !== 0 && r1 > 0 && <div className="text-[11px] text-slate-400 mt-1">≈ ฿{fmt(num(amt) * r1)} (เรท {fmt(r1)})</div>}
              </div>
              <div>
                <div className="text-[11px] text-slate-400 mb-1">หมายเหตุ (ไม่บังคับ)</div>
                <input value={note} onChange={e => setNote(e.target.value)} placeholder="เช่น เติมเงินเข้าบัญชีจีน"
                  className="w-full h-11 px-3 text-sm border border-slate-200 rounded-lg" />
              </div>
              {/* ลงยอดเงินในสมุดบัญชี แก้ย้อนหลังไม่ได้ → ไม่ให้ Ctrl+S กดแทน ต้องกดปุ่มเอง (ของกลาง lib/save-shortcut) */}
              <button onClick={submit} disabled={busy} data-no-save-shortcut=""
                className="w-full h-11 bg-emerald-600 text-white rounded-lg font-semibold disabled:opacity-50">
                {busy ? "กำลังบันทึก…" : "บันทึก"}
              </button>

              {hist.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs text-slate-400 mb-1">ประวัติปรับยอดล่าสุด</div>
                  <div className="space-y-1">
                    {hist.slice(0, 8).map(h => {
                      const isReversal = String(h.note ?? "").includes("[ref:");
                      const wasReversed = reversedIds.has(h.id);
                      return (
                        <div key={h.id} className={`text-xs ${wasReversed ? "opacity-50" : ""}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-slate-500 min-w-0 truncate ${wasReversed ? "line-through" : ""}`}>{kindLabel[h.kind] ?? h.kind} · {String(h.created_at).slice(0, 10)}{noRef(h.note) ? ` · ${noRef(h.note)}` : ""}</span>
                            <span className={`font-medium shrink-0 ${num(h.amount_rmb) < 0 ? "text-red-500" : "text-emerald-700"}`}>{num(h.amount_rmb) > 0 ? "+" : ""}¥{fmt(num(h.amount_rmb))}</span>
                          </div>
                          {canManage && (
                            editNote?.id === h.id ? (
                              <div className="mt-1 flex gap-1">
                                <input value={editNote.text} autoFocus onChange={e => setEditNote({ id: h.id, text: e.target.value })}
                                  onKeyDown={e => { if (e.key === "Enter") void saveNote(); if (e.key === "Escape") setEditNote(null); }}
                                  placeholder="หมายเหตุ" className="flex-1 h-8 px-2 text-xs border border-blue-400 rounded-lg" />
                                <button onClick={() => void saveNote()} disabled={busy} className="h-8 px-2.5 rounded-lg bg-blue-600 text-white disabled:opacity-50">บันทึก</button>
                                <button onClick={() => setEditNote(null)} disabled={busy} className="h-8 px-2 rounded-lg border border-slate-200 text-slate-500">ยกเลิก</button>
                              </div>
                            ) : reverseId === h.id ? (
                              <div className="mt-1 flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-rose-800">
                                <span className="flex-1">กลับรายการนี้? ยอดคงเหลือจะ{num(h.amount_rmb) > 0 ? "ลด" : "เพิ่ม"} ¥{fmt(Math.abs(num(h.amount_rmb)))}</span>
                                <button onClick={() => void reverse(h.id)} disabled={busy} className="h-7 px-2.5 rounded-md bg-rose-600 text-white disabled:opacity-50">ยืนยัน</button>
                                <button onClick={() => setReverseId(null)} disabled={busy} className="h-7 px-2 rounded-md border border-slate-200 bg-white text-slate-600">ไม่กลับ</button>
                              </div>
                            ) : (
                              <div className="mt-0.5 flex gap-2 text-[11px]">
                                <button onClick={() => { setReverseId(null); setEditNote({ id: h.id, text: noRef(h.note) }); }} className="text-slate-400 hover:text-blue-600">✏️ แก้หมายเหตุ</button>
                                {!isReversal && !wasReversed && num(h.amount_rmb) !== 0 && (
                                  <button onClick={() => { setEditNote(null); setReverseId(h.id); }} className="text-slate-400 hover:text-rose-600">↩ กลับรายการ (บันทึกผิด)</button>
                                )}
                                {wasReversed && <span className="text-slate-400">กลับรายการแล้ว</span>}
                              </div>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {canManage && <p className="text-[10px] text-slate-400 mt-1.5">ยอดเงินแก้ย้อนหลังไม่ได้ (เป็นสมุดบัญชี) — บันทึกผิดให้กด “กลับรายการ” แล้วบันทึกใหม่ให้ถูก</p>}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
        </Portal>
      )}
    </>
  );
}

function Dashboard({ onGo }: { onGo: (k: Tab) => void }) {
  const desk = useDesk();
  const [pending, setPending] = useState<Record<string, unknown>[]>([]);
  const [doneMonth, setDoneMonth] = useState<{ count: number; thb: number }>({ count: 0, thb: 0 });
  const [rate, setRate] = useState<Record<string, unknown> | null>(null);
  const [ctwCount, setCtwCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<DRow | null>(null);   // จอคอม: กดบิลในรายการรอโอน → เปิดรายละเอียด
  const [reloadKey, setReloadKey] = useState(0);
  const [wxPending, setWxPending] = useState(0);   // โอนตรง WeChat ที่ยังไม่ได้กรอกยอดบาท

  useEffect(() => {
    const ym = today().slice(0, 7); // YYYY-MM
    const fPending = encodeURIComponent(JSON.stringify({ status: { type: "text", value: "รอโอน" } }));
    const fDone = encodeURIComponent(JSON.stringify({ status: { type: "text", value: "โอนแล้ว" } }));
    Promise.all([
      apiFetch(`/api/master-v2/china-bills?limit=200&filters=${fPending}`).then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch(`/api/master-v2/china-bills?limit=500&filters=${fDone}`).then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch(`/api/master-v2/daily-rates?limit=1&sort_by=rate_date&sort_dir=desc`).then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch(`/api/master-v2/ctw-bills?limit=500`).then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch(`/api/master-v2/china-transfers?limit=200&sort_by=transfer_date&sort_dir=desc`).then(r => r.json()).catch(() => ({ data: [] })),
    ]).then(([p, d, rt, c, tf]) => {
      setPending(p.data ?? []);
      setWxPending((tf.data ?? []).filter((r: Record<string, unknown>) => r.is_active !== false && isWxPending(r)).length);
      const doneRows = (d.data ?? []).filter((r: Record<string, unknown>) => String(r.transfer_date ?? "").slice(0, 7) === ym);
      setDoneMonth({
        count: doneRows.length,
        thb: doneRows.reduce((a: number, r: Record<string, unknown>) => a + (num(r.amount_rmb) + num(r.fee_rmb)) * num(r.rate), 0),
      });
      setRate((rt.data ?? [])[0] ?? null);
      setCtwCount((c.data ?? []).length);
    }).finally(() => setLoading(false));
  }, [reloadKey]);

  const pendingRmb = pending.reduce((a, r) => a + num(r.amount_rmb) + num(r.fee_rmb), 0);
  const r1 = num(rate?.rate);
  // แจ้งเตือน WeChat รอกรอกยอดบาท → กดแล้วเปิดรายการโอนที่กรองไว้ให้
  const wxPendingCard = wxPending > 0 && (
    <button onClick={() => { try { sessionStorage.setItem("china-transfers-filter", "wx-pending"); } catch { /* noop */ } onGo("transfers"); }}
      className="block w-full text-left rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 active:scale-[0.99] transition">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-amber-800">💬 WeChat รอกรอกยอดบาท</span>
        <span className="text-xl font-bold text-amber-700">{wxPending} <span className="text-sm font-normal">รายการ</span></span>
      </div>
      <div className="text-[11px] text-amber-700 mt-0.5">ยอดบาทอยู่ใน LINE — แตะเพื่อกรอก ระบบคิดเรทให้เอง</div>
    </button>
  );

  if (loading) return <LoadingState />;

  // ---- จอคอม: ตัวเลขสำคัญแถวเดียว + บิลรอโอน (เก่าสุดก่อน) + ทางลัด ----
  if (desk) {
    const dateOf = (r: DRow) => String(r.transfer_date ?? r.bill_date ?? "");
    const oldest = [...pending].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
    const SHOW = 10;
    return (
      <div className="space-y-5">
        {wxPendingCard}
        <div className="grid grid-cols-2 xl:grid-cols-[1.25fr_1.25fr_1fr_1fr] gap-4">
          <button onClick={() => onGo("all")} className="block w-full text-left rounded-2xl bg-gradient-to-br from-orange-500 to-orange-500 text-white p-4 shadow-sm hover:brightness-105 transition">
            <div className="text-sm opacity-90">บิลจีนรอโอน</div>
            <div className="flex items-end justify-between mt-1 gap-2">
              <div className="text-3xl font-bold">{pending.length} <span className="text-base font-normal opacity-90">บิล</span></div>
              <div className="text-xl font-semibold">¥{fmt(pendingRmb)}</div>
            </div>
          </button>
          <ChinaBalanceCard />
          <StatCard label="โอนแล้วเดือนนี้" main={`${doneMonth.count} บิล`} sub={`฿${fmt(doneMonth.thb)}`} onClick={() => onGo("transfers")} />
          <StatCard label="เรทล่าสุด (R1)" main={r1 ? fmt(r1) : "—"} sub={r1 ? `R4 ${fmt(+(r1 - RATE_OFFSET.r4).toFixed(4))}` : "ยังไม่ตั้ง"} onClick={() => onGo("rate")} />
        </div>

        <div className="grid grid-cols-[minmax(0,1.8fr)_minmax(260px,1fr)] gap-5 items-start">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
              <div>
                <div className="font-semibold text-slate-800">บิลรอโอน · เก่าสุดก่อน</div>
                <div className="text-xs text-slate-400">{pending.length} บิล · กดบิลเพื่อดูรายละเอียด</div>
              </div>
              <button onClick={() => onGo("transfer")} disabled={pending.length === 0}
                className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition disabled:opacity-40">💰 โอนเงิน →</button>
            </div>
            {oldest.length === 0 ? (
              <div className="text-center text-slate-300 py-10">— ไม่มีบิลรอโอน —</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {oldest.slice(0, SHOW).map(r => (
                  <button key={String(r.id)} onClick={() => setDetail(r)}
                    className="w-full grid grid-cols-[minmax(0,1fr)_7rem_8rem] items-center gap-3 px-4 py-2.5 text-left hover:bg-orange-50/60 transition">
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isThbBill(r) && <span className={`text-[10px] px-1.5 py-0.5 rounded-full flex-shrink-0 ${r.is_shipping ? "bg-purple-100 text-purple-700" : "bg-rose-100 text-rose-700"}`}>{billTypeLabel(r)}</span>}
                      <span className="truncate text-sm font-medium text-slate-800">{billDisplayName(r)}</span>
                    </span>
                    <span className="text-xs text-slate-400">{dateOf(r) || "—"}</span>
                    <span className="text-right font-bold text-orange-600">{isThbBill(r) ? `฿${fmt(num(r.amount_thb))}` : `¥${fmt(billRemainRmb(r))}`}</span>
                  </button>
                ))}
                {oldest.length > SHOW && (
                  <button onClick={() => onGo("all")} className="w-full px-4 py-2.5 text-sm text-orange-600 font-medium hover:bg-orange-50/60 text-center">ดูทั้งหมด {oldest.length} บิล →</button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="font-semibold text-slate-800 mb-3">ทางลัด</div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => onGo("bill")} className="h-11 bg-orange-600 text-white rounded-xl font-semibold hover:bg-orange-700 transition">+ ลงบิล</button>
                <button onClick={() => onGo("ctw")} className="h-11 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 transition">+ บิล CTW</button>
                <button onClick={() => onGo("transfers")} className="col-span-2 h-11 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-50 transition">🧾 รายการโอนย้อนหลัง</button>
              </div>
            </div>
            <StatCard label="บิลจาก CTW" main={`${ctwCount} บิล`} sub="ดูรายการ ›" onClick={() => onGo("ctw")} wide />
          </div>
        </div>
        {detail && <BillDetail bill={detail} onClose={() => setDetail(null)} onChanged={() => setReloadKey(k => k + 1)} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* บิลรอโอน */}
      <button onClick={() => onGo("all")} className="block w-full text-left rounded-2xl bg-gradient-to-br from-orange-500 to-orange-500 text-white p-4 shadow-sm active:scale-[0.99] transition-transform">
        <div className="text-sm opacity-90">บิลจีนรอโอน</div>
        <div className="flex items-end justify-between mt-1">
          <div className="text-3xl font-bold">{pending.length} <span className="text-base font-normal opacity-90">บิล</span></div>
          <div className="text-xl font-semibold">¥{fmt(pendingRmb)}</div>
        </div>
      </button>

      {wxPendingCard}

      {/* ยอดเงินคงเหลือที่จีน (จัดการ/ปรับยอดได้) */}
      <ChinaBalanceCard />

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="โอนแล้วเดือนนี้" main={`${doneMonth.count} บิล`} sub={`฿${fmt(doneMonth.thb)}`} onClick={() => onGo("all")} />
        <StatCard label="เรทล่าสุด (R1)" main={r1 ? fmt(r1) : "—"} sub={r1 ? `R4 ${fmt(+(r1 - RATE_OFFSET.r4).toFixed(4))}` : "ยังไม่ตั้ง"} onClick={() => onGo("rate")} />
      </div>

      <StatCard label="บิลจาก CTW" main={`${ctwCount} บิล`} sub="ดูรายการ" onClick={() => onGo("ctw")} wide />

      {/* ปุ่มลัด */}
      <div className="grid grid-cols-2 gap-3 pt-1">
        <button onClick={() => onGo("bill")} className="h-12 bg-orange-600 text-white rounded-xl font-semibold">+ ลงบิล</button>
        <button onClick={() => onGo("ctw")} className="h-12 border border-slate-300 text-slate-700 rounded-xl font-semibold">+ บิล CTW</button>
      </div>
    </div>
  );
}

function StatCard({ label, main, sub, onClick, wide }: { label: string; main: string; sub?: string; onClick?: () => void; wide?: boolean }) {
  return (
    <button onClick={onClick} className={`text-left bg-white rounded-xl border border-slate-200 p-3 active:scale-[0.99] transition-transform ${wide ? "w-full flex items-center justify-between" : ""}`}>
      <div>
        <div className="text-xs text-slate-400">{label}</div>
        <div className="text-xl font-bold text-slate-800 mt-0.5">{main}</div>
      </div>
      {sub && <div className={`text-xs text-slate-500 ${wide ? "" : "mt-0.5"}`}>{sub}</div>}
    </button>
  );
}

// ---------------- ลงบิล (ไม่ใส่เรท — เรทมาตอนโอน) ----------------
// + เลือกใบสั่งซื้อที่จ่ายในบิลนี้ (BillPoPicker) → ยอดรวมเติมให้ (แก้ได้) · บันทึกบิลแล้วผูกใบ (/api/china-pay/bill-pos)
// prefillVoucherId = มาจากปุ่ม "ส่งไปโอนเงินจีน" ในใบสำคัญรับ → เติมร้าน/ยอด/ใบสั่งซื้อ/รูปบิลร้านให้
function BillForm({ prefillVoucherId, onPrefillUsed }: { prefillVoucherId?: string | null; onPrefillUsed?: () => void } = {}) {
  const toast = useToast();
  const celebrate = useCelebrate();
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [poSum, setPoSum] = useState<BillPoSummary | null>(null);
  const [amountEdited, setAmountEdited] = useState(false);       // พิมพ์ยอดรวมเอง → ไม่เติมทับจากใบสั่งซื้อ
  const [pickerKey, setPickerKey] = useState(0);
  const [prefillPos, setPrefillPos] = useState<{ po_id: string; amount_rmb: number }[] | undefined>(undefined);
  const [prefillFrom, setPrefillFrom] = useState<string | null>(null);   // เลขใบสำคัญรับที่เติมมา
  const [sup, setSup] = useState<Record<string, unknown> | null>(null);
  const [isShipping, setIsShipping] = useState(false);              // บิลค่าส่ง (บาท)
  const [vatType, setVatType] = useState<"" | "ISG" | "IG">("");    // บิล VAT (บาท)
  const [amountThb, setAmountThb] = useState("");                   // ยอดบาท (ค่าส่ง/VAT)
  const [amount, setAmount] = useState("");
  const [transferDate, setTransferDate] = useState(today());
  const [billDate, setBillDate] = useState(today());   // วันที่ลงบิล (default วันนี้)
  const [files, setFiles] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedBill, setSavedBill] = useState<Record<string, unknown> | null>(null);   // หลังบันทึก → popup พิมพ์
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  // ค่าโอนไม่อยู่ในบิลแล้ว — ไปคิดตอนโอนให้ขนส่ง (หน้าโอนเข้าจีน) · เจ้าของสั่ง 2026-12-05

  // ดึงข้อมูลร้านเมื่อเลือก
  useEffect(() => {
    if (!supplierId) { setSup(null); return; }
    apiFetch(`/api/master-v2/partners/${supplierId}`).then(r => r.json()).then(j => setSup(j.data ?? null)).catch(() => setSup(null));
  }, [supplierId]);

  // ติ๊กใบสั่งซื้อ → เติมยอดรวมให้ (ถ้ายังไม่ได้พิมพ์ทับเอง)
  useEffect(() => {
    if (amountEdited || !poSum) return;
    setAmount(poSum.count > 0 && poSum.sum > 0 ? String(poSum.sum) : "");
  }, [poSum, amountEdited]);

  // มาจากใบสำคัญรับ → เติมร้าน / ยอด ¥ / ใบสั่งซื้อ / รูปบิลร้าน
  useEffect(() => {
    if (!prefillVoucherId) return;
    apiFetch(`/api/china-pay/voucher-prefill?id=${encodeURIComponent(prefillVoucherId)}`).then(r => r.json()).then(j => {
      if (j.error || !j.data) { toast.error(j.error || "ดึงข้อมูลใบสำคัญรับไม่ได้"); return; }
      const d = j.data as { supplier_id: string | null; amount_rmb: number; pos: { po_id: string; amount_rmb: number }[]; attachments: string[]; skipped_files: number; pv_no: string };
      setIsShipping(false); setVatType("");
      setSupplierId(d.supplier_id);
      setPrefillPos(d.pos);
      setPickerKey((k) => k + 1);
      if (d.amount_rmb > 0) { setAmount(String(d.amount_rmb)); setAmountEdited(true); }
      if (d.attachments?.length) setFiles(d.attachments);
      setNote(`จากใบสำคัญรับ ${d.pv_no}${d.skipped_files > 0 ? " (รูปบิลร้านดูได้ในใบสำคัญรับ)" : ""}`);
      setPrefillFrom(d.pv_no);
      if (!d.supplier_id) toast.error("ใบสำคัญรับนี้ไม่ได้ผูกร้านในทะเบียน — เลือกร้านเอง");
    }).catch((e) => toast.error(String((e as Error).message ?? e))).finally(() => onPrefillUsed?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillVoucherId]);

  const totalRmb = num(amount);
  const thbMode = isShipping || !!vatType;                      // โหมดบาท (ค่าส่ง/VAT) — กรอกบาทตรง ไม่ใช้เรท
  const thbLabel = isShipping ? "ค่าส่ง" : vatType ? `VAT ${vatType}` : "";
  const poCount = !thbMode && poSum ? poSum.count : 0;
  const poDiff = poCount ? Math.round((num(amount) - (poSum?.sum ?? 0)) * 100) / 100 : 0;

  const save = async () => {
    if (!thbMode && poSum && poSum.count > 0) {
      if (poSum.errors.length) { toast.error(poSum.errors[0]); return; }
      if (num(amount) < poSum.sum - 0.01) { toast.error(`ยอดบิล ¥${fmt(num(amount))} น้อยกว่ายอดใบสั่งซื้อที่เลือก ¥${fmt(poSum.sum)} — ลดยอดในใบใดใบหนึ่งก่อน`); return; }
    }
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (thbMode) {
        if (num(amountThb) <= 0) { toast.error("กรอกยอดรวม (฿)"); setSaving(false); return; }
        payload = {
          supplier_id: null, amount_rmb: 0, fee_rmb: 0,
          is_shipping: isShipping, vat_type: vatType || null, amount_thb: num(amountThb),
          transfer_date: transferDate || null, bill_date: billDate || null, note: note || null,
          attachments: files, status: "รอโอน", actor: "china-app",
        };
      } else {
        if (!supplierId) { toast.error("เลือกร้านค้า หรือเลือกประเภทบิล (ค่าส่ง/VAT)"); setSaving(false); return; }
        if (num(amount) <= 0) { toast.error("กรอกยอดรวม (¥)"); setSaving(false); return; }
        payload = {
          supplier_id: supplierId, amount_rmb: num(amount), fee_rmb: 0,
          is_shipping: false, vat_type: null, amount_thb: 0,
          transfer_date: transferDate || null, bill_date: billDate || null, note: note || null,
          attachments: files, status: "รอโอน", actor: "china-app",
        };
      }
      const res = await apiFetch("/api/master-v2/china-bills", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      // ผูกใบสั่งซื้อ (ถ้าเลือก) — ล้มเหลว = บิลยังอยู่ ผูกใหม่ได้จากหน้ารายละเอียดบิล
      let linked = 0;
      const newId = (j.data as Record<string, unknown> | undefined)?.id;
      if (!thbMode && poSum && poSum.count > 0 && newId) {
        const lr = await apiFetch("/api/china-pay/bill-pos", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bill_id: String(newId), links: poSum.links }),
        }).then(r => r.json()).catch((e) => ({ ok: false, errors: [String((e as Error).message ?? e)] }));
        if (lr.ok) linked = poSum.count;
        else toast.error(`บันทึกบิลแล้ว แต่ผูกใบสั่งซื้อไม่สำเร็จ: ${(lr.errors ?? [])[0] ?? "ไม่ทราบสาเหตุ"} — เปิดบิลแล้วผูกใหม่ได้`);
      }
      celebrate(linked ? `บันทึกบิลแล้ว · ผูกใบสั่งซื้อ ${linked} ใบ 🎉` : "บันทึกบิลแล้ว 🎉", { confetti: true });
      // เก็บบิลที่เพิ่งบันทึก ไว้ทำ popup พิมพ์ (label = ร้าน หรือ ค่าส่ง/VAT)
      setSavedBill({ ...(j.data ?? {}), _sup: thbMode ? null : sup, supplier_label: thbMode ? thbLabel : (sup?.name_th ?? sup?.name_en), _linked: linked });
      // reset ฟอร์ม
      setSupplierId(null); setSup(null); setIsShipping(false); setVatType(""); setAmountThb("");
      setAmount(""); setTransferDate(today()); setBillDate(today());
      setFiles([]); setNote("");
      setPoSum(null); setAmountEdited(false); setPrefillPos(undefined); setPrefillFrom(null); setPickerKey((k) => k + 1);
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <Card>
        {/* ร้านค้า (จีน) — มีตัวเลือกพิเศษบนสุด: ค่าส่ง / VAT ISG / VAT IG */}
        <Label>ร้านค้า (จีน)</Label>
        <RelationPicker
          value={isShipping ? "__ship__" : vatType ? `__vat_${vatType}__` : supplierId}
          onChange={(id) => {
            if (id === "__ship__") { setIsShipping(true); setVatType(""); setSupplierId(null); }
            else if (id === "__vat_ISG__") { setVatType("ISG"); setIsShipping(false); setSupplierId(null); }
            else if (id === "__vat_IG__") { setVatType("IG"); setIsShipping(false); setSupplierId(null); }
            else { setSupplierId(id); setIsShipping(false); setVatType(""); }
          }}
          config={SUPPLIER_CFG}
          pinnedOptions={[
            { id: "__ship__", label: "🚚 ค่าส่ง", accentClass: "text-purple-700" },
            { id: "__vat_ISG__", label: "🧾 VAT ISG", accentClass: "text-rose-700" },
            { id: "__vat_IG__", label: "🧾 VAT IG", accentClass: "text-rose-700" },
          ]}
        />
        {/* ข้อมูลร้าน (เฉพาะเลือกร้านจริง) */}
        {supplierId && sup && (
          <div className="mt-3 rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm space-y-1">
            {!!sup.name_en && <div className="text-slate-700 font-medium">{String(sup.name_en)}</div>}
            <Row label="ธนาคาร" v={sup.bank_name_brief} />
            <Row label="เลขบัญชี" v={sup.account_number} />
            <Row label="ชื่อบัญชี" v={sup.bank_account_name} />
            <Row label="โทร" v={sup.phone} />
          </div>
        )}
        {prefillFrom && <div className="mt-2 text-[12px] text-emerald-700">✓ เติมข้อมูลจากใบสำคัญรับ {prefillFrom} แล้ว — ตรวจแล้วกดบันทึก</div>}
      </Card>

      {/* ใบสั่งซื้อที่จ่ายในบิลนี้ (เฉพาะบิลร้าน — บิลค่าส่ง/VAT ไม่ผูก) */}
      {!thbMode && supplierId && (
        <Card>
          <BillPoPicker key={pickerKey} supplierId={supplierId} initial={prefillPos} onChange={setPoSum} />
        </Card>
      )}

      <Card>
        {thbMode ? (
          /* โหมดบาท: ค่าส่ง/VAT — กรอกยอดบาทตรง */
          <div>
            <Label>ยอดรวม ({thbLabel}) (฿)</Label>
            <Num value={amountThb} onChange={setAmountThb} />
          </div>
        ) : (
          <div>
            <Label>ยอดรวม (¥)</Label><Num value={amount} onChange={(v) => { setAmount(v); setAmountEdited(true); }} />
            <div className="mt-1 text-[11px] text-slate-400">ค่าโอนไม่ต้องใส่ในบิล — ใส่ตอนโอนให้ขนส่ง</div>
          </div>
        )}
        {/* ยอดบิลเทียบยอดใบสั่งซื้อที่ติ๊ก (มากกว่าได้ เช่น ค่าส่งในจีน · น้อยกว่าบันทึกไม่ได้) */}
        {poCount > 0 && (
          <div className="mt-1.5 text-[11px]">
            {!amountEdited || Math.abs(poDiff) <= 0.01
              ? <span className="text-emerald-700">✓ ตรงกับยอดใบสั่งซื้อ {poCount} ใบ</span>
              : poDiff < 0
                ? <span className="text-rose-600">ยอดบิลน้อยกว่ายอดใบที่เลือก ¥{fmt(-poDiff)} — ลดยอดในใบใดใบหนึ่งก่อน</span>
                : <span className="text-amber-700">มากกว่ายอดใบที่เลือก ¥{fmt(poDiff)} (เช่น ค่าส่งในจีน) — บันทึกได้</span>}
            {amountEdited && Math.abs(poDiff) > 0.01 && (
              <button type="button" onClick={() => setAmountEdited(false)} className="ml-2 text-orange-600 underline">ใช้ยอดจากใบสั่งซื้อ</button>
            )}
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div><Label>วันที่วางบิล</Label>
            <input type="date" value={transferDate} onChange={e => setTransferDate(e.target.value)}
              className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" /></div>
          <div><Label>วันที่ลงบิล</Label>
            <input type="date" value={billDate} onChange={e => setBillDate(e.target.value)}
              className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" /></div>
        </div>
        {/* สรุปยอด — บาทตรง (ค่าส่ง/VAT) หรือ ¥ (ร้านค้าจีน เรทมาตอนโอน) */}
        <div className="mt-3 rounded-lg bg-orange-50 border border-orange-100 p-3 flex justify-between items-center">
          <div className="text-sm text-slate-600">ยอดโอนรวม</div>
          {thbMode
            ? <div className="text-lg font-bold text-orange-600">฿{fmt(num(amountThb))}</div>
            : <div className="text-lg font-bold text-orange-600">¥{fmt(totalRmb)}</div>}
        </div>
        <div className="mt-1 text-[11px] text-slate-400 text-center">
          {thbMode ? "* บิลค่าส่ง/VAT เป็นยอดบาท ไม่ใช้เรท" : "* เรท/ยอดเงินบาทจะคำนวณตอน “โอนเงิน”"}
        </div>
      </Card>

      <Card>
        <FileMultiInput label="📎 ไฟล์แนบ (ใบรับ/บิล, สลิป WeChat ฯลฯ)" value={files} onChange={setFiles} folder="china-bills" category={CHINA_PAY_FILES} />
        <div className="mt-3"><Label>หมายเหตุ</Label>
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="เช่น รายละเอียดเพิ่มเติม / ออเดอร์"
            className="w-full px-3 py-2 text-base border border-slate-200 rounded-lg resize-none" /></div>
      </Card>

      <button onClick={save} disabled={saving}
        className="w-full h-12 bg-orange-600 text-white rounded-xl font-semibold text-base disabled:opacity-50 active:scale-[0.99] transition-transform">
        {saving ? "กำลังบันทึก…" : "บันทึกบิล"}
      </button>

      {/* popup หลังบันทึก: พิมพ์ / ส่งไลน์ */}
      {savedBill && !report && (
        <Portal><div className="fixed inset-0 z-[210] bg-black/40 cpok-bg flex items-center justify-center p-4" onClick={() => setSavedBill(null)}>
          <div className="relative bg-white rounded-2xl w-full max-w-xs p-5 pt-7 text-center cpok-card" onClick={e => e.stopPropagation()}>
            <button onClick={() => setSavedBill(null)} className="absolute top-2 right-2 w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500 flex items-center justify-center mb-2">
              <svg viewBox="0 0 52 52" className="w-9 h-9"><path className="cpok-check" d="M14 27l8 8 16-18" /></svg>
            </div>
            <div className="text-lg font-semibold text-slate-800">บันทึกบิลแล้ว</div>
            <div className="mt-1 text-sm text-slate-500">{String(savedBill.supplier_label ?? "")} · {isThbBill(savedBill) ? `฿${fmt(num(savedBill.amount_thb))}` : `¥${fmt(num(savedBill.amount_rmb) + num(savedBill.fee_rmb))}`}</div>
            {num(savedBill._linked) > 0 && <div className="mt-1 text-[12px] text-amber-700">ผูกใบสั่งซื้อ {num(savedBill._linked)} ใบ — ใบขึ้นสถานะ “ลงบิลแล้ว รอโอน” จนกว่าจะโอนเข้าจีน</div>}
            <div className="mt-4 space-y-2">
              <button onClick={() => setReport(savedBill)} className="w-full h-11 bg-slate-700 text-white rounded-lg font-medium">🖨️ พิมพ์ / ใบสรุป</button>
              <button onClick={() => setSavedBill(null)} className="w-full h-10 text-slate-500 text-sm">ปิด</button>
            </div>
          </div>
        </div></Portal>
      )}
      {report && <ReportPopup bill={report} onClose={() => setReport(null)} onPrinted={() => {}} />}
    </div>
  );
}

// ---------------- บิลจีนทั้งหมด (รวมหน้ารอโอนเดิม) ----------------
function AllList({ canDelete }: { canDelete: boolean }) {
  const desk = useDesk();
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("ค้างโอน");   // default = ค้างโอน (รอโอน + บางส่วน)
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());          // เลือกหลายบิล
  const [attachOpen, setAttachOpen] = useState(false);             // popup เลือกบิลเพื่อแนบสลิป (แมนนวล)
  const [wizardOpen, setWizardOpen] = useState(false);             // wizard AI จับคู่สลิป
  const [sendingCombined, setSendingCombined] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    apiFetch("/api/master-v2/china-bills?limit=300&sort_by=bill_date&sort_dir=desc")
      .then(r => r.json()).then(j => setRows(j.data ?? [])).catch(() => setRows([])).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => rows.filter(r => billInFilter(r, filter)), [rows, filter]);
  const total = useMemo(() => shown.reduce((a, r) => a + billTotalRmb(r), 0), [shown]);
  const onPrinted = (id: string, at: string) => setRows(p => p.map(r => String(r.id) === id ? { ...r, printed_at: at } : r));
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selRows = rows.filter(r => sel.has(String(r.id)));
  // แนบสลิป ¥ ใช้เฉพาะบิลร้านค้าจีนที่สลิปจ่ายร้านยังไม่ครบ (ตัดโอนแล้วก็ยังแนบหลักฐานได้) — ค่าส่ง/VAT (บาท) ไม่มีสลิป ¥
  const openBills = rows.filter(billNeedsSlip);

  const sendCombined = async () => {
    if (!selRows.length) return;
    setSendingCombined(true);
    try {
      let tot = 0;
      const lines = selRows.map(r => { const rem = billRemainRmb(r); tot += rem; return `• ${String(r.supplier_label ?? r.supplier_id ?? "—")} · ค้าง ¥${fmt(rem)} · ${billStatus3(r)}`; });
      const text = `🧾 บิลจีน (${selRows.length} รายการ)\n` + lines.join("\n") + `\n\nรวมค้าง ¥${fmt(tot)}`;
      const res = await apiFetch("/api/china-pay/line-push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, purpose: "china_bill" }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { toast.success("ส่งเข้า LINE กลุ่มแล้ว"); setSel(new Set()); }
      else if (j.needConfig) toast.error("ยังไม่ได้ตั้งค่า LINE Bot");
      else toast.error(j.error ?? "ส่งไม่ได้");
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSendingCombined(false); }
  };

  // 🖨 พิมพ์สรุปบิล — ติ๊กไว้ = เฉพาะที่ติ๊ก · ไม่ติ๊ก = ทุกบิลในตัวกรองนี้ · เปิดแท็บใหม่ (หน้านี้ไม่จำแท็บ กลับมาแล้วรายการที่ติ๊กไม่หาย)
  const openPrint = () => {
    try {
      if (sel.size) localStorage.setItem(CHINA_BILLS_PRINT_PICK_KEY, JSON.stringify({ ids: [...sel], at: Date.now() }));
      else localStorage.removeItem(CHINA_BILLS_PRINT_PICK_KEY);
    } catch { /* ignore */ }
    const url = `/app/china-pay/print?filter=${encodeURIComponent(filter)}${sel.size ? "&picked=1" : ""}`;
    if (!window.open(url, "_blank")) window.location.href = url;
  };

  // ป๊อปอัป/แผงรายละเอียด — ใช้ร่วมกันทั้งมือถือและจอคอม
  const overlays = (<>
      {detail && <BillDetail bill={detail} onClose={() => setDetail(null)} onPrinted={onPrinted} onChanged={load} canDelete={canDelete} />}
      {report && <ReportPopup bill={report} onClose={() => setReport(null)} onPrinted={onPrinted} />}
      {wizardOpen && <SlipWizard openBills={openBills} onClose={() => setWizardOpen(false)} onDone={() => { setWizardOpen(false); load(); }} />}

      {/* popup เลือกบิลเพื่อแนบสลิป (แมนนวล) */}
      {attachOpen && (
        <Portal><div className="fixed inset-x-0 top-0 h-[100svh] z-[200] bg-black/40 flex items-end sm:items-center justify-center" onClick={() => setAttachOpen(false)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
              <div className="font-semibold text-slate-800">เลือกบิลที่จะแนบสลิป</div>
              <button onClick={() => setAttachOpen(false)} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
            </div>
            <div className="p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2">
              <div className="text-xs text-slate-400 px-1">แสดงเฉพาะบิลที่สลิปจ่ายร้านยังไม่ครบยอด (รวมบิลที่ตัดโอนแล้ว)</div>
              {openBills.length === 0 ? <div className="text-center text-slate-300 py-8">— ไม่มีบิลค้าง —</div>
                : openBills.map((r) => {
                  const rem = Math.max(0, billTotalRmb(r) - slipSumRmb(r));
                  return (
                    <button key={String(r.id)} onClick={() => { setAttachOpen(false); setDetail(r); }}
                      className="w-full flex justify-between items-center gap-2 text-left rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 truncate">{String(r.supplier_label ?? r.supplier_id ?? "—")}</div>
                        <div className="text-xs text-slate-400">{String(r.transfer_date ?? r.bill_date ?? "—")} · {billStatus3(r)}</div>
                      </div>
                      <div className="text-right flex-shrink-0"><div className="font-bold text-orange-600">¥{fmt(rem)}</div><div className="text-[10px] text-slate-400">สลิปยังขาด</div></div>
                    </button>
                  );
                })}
            </div>
          </div>
        </div></Portal>
      )}
  </>);

  // ---- จอคอม: ตาราง (ตารางเล็กกลาง MiniTable — ค้นหา/เรียง/จัดกลุ่มตามร้าน/ติ๊กหลายบิล) + รายละเอียดเป็นแผงขวา ----
  if (desk) {
    const dateOf = (r: DRow) => String(r.transfer_date ?? r.bill_date ?? "");
    const remainOf = (r: DRow) => isThbBill(r) ? num(r.amount_thb) : billRemainRmb(r);
    const thbOf = (r: DRow) => isThbBill(r) ? num(r.amount_thb) : (num(r.rate) > 0 ? billRemainRmb(r) * num(r.rate) : 0);
    const cols: MiniColumn<DRow>[] = [
      { key: "date", header: "วันที่", width: "6.5rem", sortValue: dateOf, cell: r => <span className="text-slate-500">{dateOf(r) || "—"}</span> },
      { key: "shop", header: "ร้าน / รายการ", width: "minmax(10rem,2fr)", sortValue: r => billDisplayName(r), cell: r => (
        <span className="flex items-center gap-1.5 min-w-0">
          {isThbBill(r) && <span className={`text-[10px] px-1.5 py-0.5 rounded-full flex-shrink-0 ${r.is_shipping ? "bg-purple-100 text-purple-700" : "bg-rose-100 text-rose-700"}`}>{billTypeLabel(r)}</span>}
          <span className="truncate font-medium text-slate-800">{billDisplayName(r)}</span>
          {r.printed_at ? <span className="flex-shrink-0"><PrintedBadge /></span> : null}
        </span>
      ) },
      { key: "full", header: "ยอดเต็ม", width: "7rem", align: "right", sortValue: r => isThbBill(r) ? num(r.amount_thb) : billTotalRmb(r),
        cell: r => <span className="text-slate-600">{isThbBill(r) ? `฿${fmt(num(r.amount_thb))}` : `¥${fmt(billTotalRmb(r))}`}</span> },
      { key: "remain", header: "ค้าง", width: "7rem", align: "right", sortValue: remainOf,
        cell: r => <span className="font-bold text-orange-600">{isThbBill(r) ? `฿${fmt(num(r.amount_thb))}` : `¥${fmt(billRemainRmb(r))}`}</span> },
      { key: "thb", header: "≈ บาท", width: "7.5rem", align: "right", sortValue: thbOf,
        cell: r => <span className="text-slate-500">{thbOf(r) > 0 ? `฿${fmt(+thbOf(r).toFixed(2))}` : "—"}</span> },
      { key: "status", header: "สถานะ", width: "8.5rem", sortValue: r => billStatus3(r), cell: r => {
        const s3 = billStatus3(r);
        return <span className={`inline-block text-[11px] px-2 py-0.5 rounded-full ${STATUS_STYLE[s3] ?? "bg-slate-100 text-slate-500"}`}>{s3}</span>;
      } },
    ];
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          {ALL_FILTERS.map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`h-9 px-3.5 rounded-full text-sm border transition ${filter === f ? "bg-orange-600 text-white border-orange-600 font-medium" : "bg-white text-slate-500 border-slate-200 hover:border-slate-300"}`}>
              {f}
            </button>
          ))}
          <div className="flex-1" />
          <button onClick={() => setWizardOpen(true)} className="h-9 px-3.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 transition">🤖 แนบสลิป (AI จับคู่)</button>
          <button onClick={() => setAttachOpen(true)} className="h-9 px-3.5 border border-emerald-600 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-50 transition">📎 เลือกบิลเอง</button>
          {sel.size === 0 && <button onClick={openPrint} className="h-9 px-3.5 border border-slate-300 bg-white text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 transition">🖨️ พิมพ์</button>}
        </div>

        {sel.size > 0 && (
          <div className="sticky top-16 z-10 rounded-xl bg-emerald-600 text-white px-3 py-2 flex items-center justify-between gap-2 shadow">
            <span className="text-sm font-medium pl-1">เลือก {sel.size} บิล · ค้างรวม ¥{fmt(+selRows.reduce((a, r) => a + (isThbBill(r) ? 0 : billRemainRmb(r)), 0).toFixed(2))}</span>
            <div className="flex gap-2">
              <button onClick={openPrint} className="h-9 px-3 bg-white text-emerald-700 rounded-lg text-sm font-medium">🖨️ พิมพ์</button>
              <button onClick={sendCombined} disabled={sendingCombined} className="h-9 px-3 bg-white text-emerald-700 rounded-lg text-sm font-medium disabled:opacity-50">{sendingCombined ? "กำลังส่ง…" : "📩 ส่งไลน์รวม"}</button>
              <button onClick={() => setSel(new Set())} className="h-9 px-3 bg-emerald-700/40 rounded-lg text-sm">ล้าง</button>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState />
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-3">
            <MiniTable rows={shown} columns={cols} rowKey={r => String(r.id)}
              searchText={r => `${billDisplayName(r)} ${String(r.supplier_label ?? "")} ${String(r.note ?? "")} ${dateOf(r)}`}
              searchPlaceholder="ค้นหาร้าน / วันที่ / หมายเหตุ…"
              groupBy={r => billDisplayName(r)} groupLabel="จัดกลุ่มตามร้าน" defaultGrouped={false}
              selectable selected={sel} onSelectedChange={setSel}
              onRowClick={r => setDetail(r)}
              countUnit="บิล"
              title={<span className="text-sm text-slate-600">{filter} · <b className="text-orange-600">¥{fmt(total)}</b></span>}
              emptyText="— ไม่มีรายการ —" />
          </div>
        )}
        {overlays}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* ปุ่มแนบสลิป: AI จับคู่ (หลัก) + เลือกบิลเอง */}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setWizardOpen(true)}
          className="h-11 bg-emerald-600 text-white rounded-xl font-semibold shadow-sm active:scale-[0.99] transition text-sm">🤖 แนบสลิป (AI จับคู่)</button>
        <button onClick={() => setAttachOpen(true)}
          className="h-11 border border-emerald-600 text-emerald-700 rounded-xl font-semibold active:scale-[0.99] transition text-sm">📎 เลือกบิลเอง</button>
      </div>

      {/* ตัวกรองสถานะ */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {ALL_FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)}
            className={`flex-shrink-0 h-8 px-3 rounded-full text-sm border ${filter === f ? "bg-orange-600 text-white border-orange-600 font-medium" : "bg-white text-slate-500 border-slate-200"}`}>
            {f}
          </button>
        ))}
      </div>

      {/* สรุปยอด */}
      {!loading && shown.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 p-3 flex justify-between items-center gap-2">
          <span className="text-sm text-slate-500">{filter} {shown.length} บิล</span>
          <span className="flex items-center gap-2">
            <span className="font-bold text-orange-600">¥{fmt(total)}</span>
            {sel.size === 0 && <button onClick={openPrint} className="h-8 px-2.5 border border-slate-300 text-slate-700 rounded-lg text-sm font-medium">🖨️ พิมพ์</button>}
          </span>
        </div>
      )}

      {/* แถบเลือกหลายบิล → ส่งไลน์รวม */}
      {sel.size > 0 && (
        <div className="sticky top-0 z-10 rounded-xl bg-emerald-600 text-white p-2.5 flex items-center justify-between gap-2 shadow">
          <span className="text-sm font-medium pl-1">เลือก {sel.size} บิล</span>
          <div className="flex gap-2">
            <button onClick={openPrint} className="h-9 px-3 bg-white text-emerald-700 rounded-lg text-sm font-medium">🖨️ พิมพ์</button>
            <button onClick={sendCombined} disabled={sendingCombined} className="h-9 px-3 bg-white text-emerald-700 rounded-lg text-sm font-medium disabled:opacity-50">{sendingCombined ? "กำลังส่ง…" : "📩 ส่งไลน์รวม"}</button>
            <button onClick={() => setSel(new Set())} className="h-9 px-3 bg-emerald-700/40 rounded-lg text-sm">ล้าง</button>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : shown.length === 0 ? (
        <div className="text-center text-slate-300 py-10">— ไม่มีรายการ —</div>
      ) : (
        shown.map((r) => {
          const id = String(r.id), rate = num(r.rate);
          const s3 = billStatus3(r);
          const fullRmb = billTotalRmb(r);
          const remainRmb = billRemainRmb(r);
          const on = sel.has(id);
          return (
            <Card key={id}>
              <div className="flex items-start gap-2">
                <button onClick={() => toggle(id)}
                  className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center text-xs flex-shrink-0 ${on ? "bg-emerald-600 text-white" : "border border-slate-300"}`}>{on ? "✓" : ""}</button>
                <button onClick={() => setDetail(r)} className="flex-1 min-w-0 text-left flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 truncate flex items-center gap-1.5">
                      {isThbBill(r) && <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${r.is_shipping ? "bg-purple-100 text-purple-700" : "bg-rose-100 text-rose-700"}`}>{billTypeLabel(r)}</span>}
                      <span className="truncate">{billDisplayName(r)}</span>
                    </div>
                    <div className="text-xs text-slate-400">{String(r.transfer_date ?? r.bill_date ?? "—")}</div>
                    {r.printed_at ? <PrintedBadge /> : null}
                  </div>
                  <div className="text-right flex-shrink-0">
                    {isThbBill(r) ? (
                      <div className="text-lg font-bold text-orange-600">฿{fmt(num(r.amount_thb))}</div>
                    ) : (
                      <>
                        <div className="text-lg font-bold text-orange-600">¥{fmt(remainRmb)}</div>
                        <div className="text-[11px] text-slate-400">เต็ม ¥{fmt(fullRmb)}{rate > 0 ? ` · ฿${fmt(remainRmb * rate)}` : ""}</div>
                      </>
                    )}
                    <span className={`inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full ${STATUS_STYLE[s3] ?? "bg-slate-100 text-slate-500"}`}>{s3}</span>
                  </div>
                </button>
              </div>
            </Card>
          );
        })
      )}
      {overlays}
    </div>
  );
}

// ---------------- เฟส C: Wizard อัปโหลดสลิปหลายใบ → AI จับคู่บิล → ตรวจ/แก้ → ยืนยัน ----------------
type WizRow = { key: string; ex: { amount: number | null; account: string; name: string }; billId: string; amount: number; conf: "high" | "low" | "none" };
function SlipWizard({ openBills, onClose, onDone }: { openBills: Record<string, unknown>[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [pmap, setPmap] = useState<Record<string, Record<string, unknown>>>({});
  const [stage, setStage] = useState<"upload" | "review">("upload");
  const [working, setWorking] = useState(false);
  const [rows, setRows] = useState<WizRow[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)

  useEffect(() => {
    apiFetch("/api/master-v2/partners?limit=500").then(r => r.json())
      .then(j => { const m: Record<string, Record<string, unknown>> = {}; (j.data ?? []).forEach((p: Record<string, unknown>) => { m[String(p.id)] = p; }); setPmap(m); })
      .catch(() => {});
  }, []);

  const billLabel = (b: Record<string, unknown>) => String(b.supplier_label ?? (pmap[String(b.supplier_id)]?.name_th) ?? b.supplier_id ?? "—");
  const remainOf = (b: Record<string, unknown>) => Math.max(0, billTotalRmb(b) - slipSumRmb(b));

  // จับคู่สลิป → บิล โดยให้คะแนน (เลขบัญชี > ชื่อ > ยอด)
  const matchBill = (ex: { amount: number | null; account: string; name: string }): { billId: string; conf: "high" | "low" | "none" } => {
    let best = ""; let bestScore = 0;
    for (const b of openBills) {
      const p = pmap[String(b.supplier_id)] ?? {};
      let score = 0;
      const acc = String(p.account_number ?? "").replace(/[^0-9]/g, "");
      if (ex.account && acc && ex.account.length >= 4) { const a = ex.account.slice(-6), c = acc.slice(-6); if (acc.includes(ex.account) || ex.account.includes(acc) || a === c) score += 3; }
      const nm = `${String(p.bank_account_name ?? "")} ${String(p.name_th ?? "")} ${String(p.name_en ?? "")}`.toLowerCase();
      if (ex.name && nm && nm.includes(ex.name.toLowerCase())) score += 2;
      const rem = remainOf(b);
      if (ex.amount != null && rem > 0) { if (Math.abs(ex.amount - rem) <= 1) score += 2; else if (ex.amount <= rem + 1) score += 1; }
      if (score > bestScore) { bestScore = score; best = String(b.id); }
    }
    return { billId: best, conf: bestScore >= 3 ? "high" : bestScore > 0 ? "low" : "none" };
  };

  const onPick = async (files: FileList) => {
    setWorking(true);
    try {
      const next: WizRow[] = [];
      for (const f of Array.from(files)) {
        const up = await uploadChinaPayFile(f, "china-slips");
        if (!up.r2_key) { if (up.error) toast.error(up.error); continue; }
        const ex = await apiFetch("/api/china-pay/ocr-slip-extract", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: up.r2_key }) }).then(r => r.json()).catch(() => ({ amount: null, account: "", name: "" }));
        const exObj = { amount: ex.amount ?? null, account: String(ex.account ?? ""), name: String(ex.name ?? "") };
        const m = matchBill(exObj);
        const matched = openBills.find(b => String(b.id) === m.billId);
        const amount = exObj.amount != null ? exObj.amount : (matched ? remainOf(matched) : 0);
        next.push({ key: up.r2_key, ex: exObj, billId: m.billId, amount, conf: m.conf });
      }
      if (next.length === 0) { toast.error("อ่านสลิปไม่ได้ ลองใหม่หรือเลือกบิลเอง"); return; }
      setRows(next); setStage("review");
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setWorking(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const setRow = (i: number, patch: Partial<WizRow>) => setRows(rs => rs.map((r, idx) => idx === i ? { ...r, ...patch } : r));

  const confirmAll = async () => {
    const valid = rows.filter(r => r.billId && r.amount > 0);
    if (!valid.length) { toast.error("ยังไม่มีรายการที่จับคู่บิล"); return; }
    setWorking(true);
    try {
      // รวมสลิปตามบิล แล้ว PATCH ทีละบิล (ต่อท้ายสลิปเดิม)
      const byBill: Record<string, { key: string; amount_rmb: number; at: string }[]> = {};
      const now = new Date().toISOString();
      for (const r of valid) { (byBill[r.billId] = byBill[r.billId] || []).push({ key: r.key, amount_rmb: +r.amount.toFixed(2), at: now }); }
      let okCount = 0;
      for (const [billId, newSlips] of Object.entries(byBill)) {
        const b = openBills.find(x => String(x.id) === billId);
        const existing = b ? billSlips(b) : [];
        const res = await apiFetch(`/api/master-v2/china-bills/${billId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slips: [...existing, ...newSlips], actor: "china-app" }),
        });
        const j = await res.json().catch(() => ({}));
        if (!j.error) okCount += newSlips.length;
      }
      toast.success(`บันทึกสลิป ${okCount} ใบเข้าบิลแล้ว`);
      onDone();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setWorking(false); }
  };

  return (
    <Portal><div className="fixed inset-x-0 top-0 h-[100svh] z-[210] bg-black/40 flex items-end sm:items-center justify-center" onClick={() => !working && onClose()}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div className="font-semibold text-slate-800">🤖 แนบสลิป + AI จับคู่บิล</div>
          <button onClick={() => !working && onClose()} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
        </div>
        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-3">
          {stage === "upload" ? (
            <>
              <div className="text-sm text-slate-500">อัปโหลดสลิปได้หลายใบพร้อมกัน ระบบจะอ่านยอด/เลขบัญชี/ชื่อผู้รับ แล้วเดาว่าเป็นของบิลไหน — ตรวจ/แก้ก่อนยืนยันได้</div>
              <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
                onChange={(e) => { const fs = e.target.files; if (fs && fs.length) onPick(fs); }} />
              <button onClick={() => fileRef.current?.click()} disabled={working}
                className="w-full h-24 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-emerald-300 text-emerald-700 disabled:opacity-50">
                <span className="text-3xl">{working ? "⏳" : "📎"}</span>
                <span className="text-sm font-medium">{working ? "กำลังอ่านสลิปด้วย AI…" : "เลือกสลิป (หลายใบได้)"}</span>
              </button>
              {/* มือถือ: ถ่ายรูปสลิปตรง (ของกลาง photo-capture · ถาดตรวจรูปอยู่เหนือป๊อปนี้ z-220) */}
              <CameraButton onFiles={(fs) => { if (fs.length) void onPick(toFileList(fs)); }} disabled={working} zIndex={220} label="ถ่ายรูปสลิป"
                className="w-full h-12 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 text-sm font-medium disabled:opacity-50" />
            </>
          ) : (
            <>
              <div className="text-xs text-slate-500">ตรวจการจับคู่ — แตะเปลี่ยนบิล/แก้ยอดได้ แล้วกดยืนยัน</div>
              {rows.map((r, i) => (
                <div key={r.key} className="rounded-lg border border-slate-200 p-2.5 flex gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img loading="lazy" src={r2Url(r.key)} alt="" className="w-14 h-14 rounded object-cover flex-shrink-0 border border-slate-200" />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="text-[11px] text-slate-400">
                      AI อ่าน: ยอด {r.ex.amount != null ? `¥${fmt(r.ex.amount)}` : "—"} · บัญชี {r.ex.account || "—"} · {r.ex.name || "—"}
                      <span className={`ml-1 px-1.5 rounded ${r.conf === "high" ? "bg-emerald-100 text-emerald-700" : r.conf === "low" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-400"}`}>{r.conf === "high" ? "มั่นใจ" : r.conf === "low" ? "ไม่แน่ใจ" : "ไม่เจอ"}</span>
                    </div>
                    <select value={r.billId} onChange={(e) => setRow(i, { billId: e.target.value })}
                      className="w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
                      <option value="">— เลือกบิล —</option>
                      {openBills.map(b => <option key={String(b.id)} value={String(b.id)}>{billLabel(b)} · สลิปยังขาด ¥{fmt(remainOf(b))}</option>)}
                    </select>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500 flex-shrink-0">ยอดสลิป (¥)</span>
                      <div className="flex-1"><Num value={r.amount ? String(r.amount) : ""} onChange={(v) => setRow(i, { amount: num(v) })} /></div>
                    </div>
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button onClick={() => { setStage("upload"); setRows([]); }} disabled={working} className="h-11 border border-slate-200 text-slate-600 rounded-lg text-sm disabled:opacity-50">+ เพิ่มสลิปอีก</button>
                <button onClick={confirmAll} disabled={working} className="h-11 bg-emerald-600 text-white rounded-lg text-sm font-medium disabled:opacity-50">{working ? "กำลังบันทึก…" : "✓ ยืนยันทั้งหมด"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div></Portal>
  );
}

// ---------------- ประวัติการตัด/โอน (ดึงจาก china_transfers.lines) — แก้ไข/ลบได้ (คืนยอด) ----------------
function TransferHistory({ bill, kind, onChanged }: { bill: Record<string, unknown>; kind: "china" | "ctw"; onChanged?: () => void }) {
  const toast = useToast();
  const billId = String(bill.id);
  const billTotal = kind === "china" ? num(bill.amount_rmb) + num(bill.fee_rmb) : num(bill.net_amount);
  const curStatus = String(bill.status ?? "");
  const [raw, setRaw] = useState<Record<string, unknown>[]>([]);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);   // tid ที่กำลังแก้จำนวน
  const [editVal, setEditVal] = useState("");
  const [delId, setDelId] = useState<string | null>(null);     // tid ที่กำลังยืนยันลบ
  const [viewId, setViewId] = useState<string | null>(null);   // tid ที่กำลังกางดู (สลิป)
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  const isPdf = (k: string) => k.toLowerCase().endsWith(".pdf");

  const load = useCallback(() => {
    apiFetch("/api/master-v2/china-transfers?limit=500&sort_by=transfer_date&sort_dir=desc")
      .then(r => r.json()).then(j => setRaw(j.data ?? [])).catch(() => setRaw([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const linesOf = (t: Record<string, unknown>) => Array.isArray(t.lines) ? (t.lines as Record<string, unknown>[]) : [];

  // รายการประวัติของบิลนี้
  const items = raw.flatMap((t) => {
    const lines = linesOf(t);
    const idx = lines.findIndex(l => String(l.bill_id) === billId && l.kind === kind);
    const no = t.transfer_no ? String(t.transfer_no) : (t.ref_no ? String(t.ref_no) : "—");
    const date = String(t.transfer_date ?? "");
    const atts = Array.isArray(t.attachments) ? (t.attachments as unknown[]).map(String) : [];
    const refNo = t.ref_no ? String(t.ref_no) : "";
    if (idx >= 0) {
      const mine = lines[idx];
      // ดูบิลจีน → โชว์เลขบิล CTW ที่ตัดพร้อมกันในการโอนนั้น
      const ctwDocs = kind === "china" ? lines.filter(l => l.kind === "ctw").map(l => String(l.doc_number ?? "")).filter(Boolean) : [];
      return [{
        tid: String(t.id), no, date, editable: true, atts, refNo,
        amt: kind === "china" ? lineBillCreditRmb(mine) : num(mine.paid_thb),   // ไม่รวมค่าโอนของบรรทัด
        cur: kind === "china" ? "¥" : "฿",
        note: ctwDocs.length ? `ตัดพร้อม CTW: ${ctwDocs.join(", ")}` : "",
      }];
    }
    if (kind === "china" && Array.isArray(t.bill_ids) && (t.bill_ids as unknown[]).map(String).includes(billId)) {
      return [{ tid: String(t.id), no, date, editable: false, atts, refNo, amt: 0, cur: "¥", note: "(รายการเก่า)" }];
    }
    return [];
  });

  // คำนวณยอดจ่ายรวมของบิลนี้ใหม่จากทุกการโอน (= source of truth)
  const recomputeBillPaid = (transfers: Record<string, unknown>[]) =>
    transfers.reduce((sum, t) => {
      const mine = linesOf(t).find(l => String(l.bill_id) === billId && l.kind === kind);
      return mine ? sum + (kind === "china" ? lineBillCreditRmb(mine) : num(mine.paid_thb)) : sum;
    }, 0);

  // แก้ไข (newVal != null) หรือ ลบ (newVal == null) รายการในการโอน tid
  const apply = async (tid: string, newVal: number | null) => {
    const t = raw.find(x => String(x.id) === tid);
    if (!t) return;
    setBusy(true);
    try {
      const rate = num(t.rate);
      const lines = linesOf(t).map(l => ({ ...l }));
      const idx = lines.findIndex(l => String(l.bill_id) === billId && l.kind === kind);
      if (idx < 0) throw new Error("ไม่พบรายการ");

      if (newVal == null) lines.splice(idx, 1);                       // ลบรายการ
      else if (kind === "china") { const tot = newVal + num(lines[idx].transfer_fee_rmb); lines[idx].paid_rmb = +tot.toFixed(2); lines[idx].paid_thb = +(tot * rate).toFixed(2); }   // แก้ยอดบิล · ค่าโอนของบรรทัดคงเดิม
      else lines[idx].paid_thb = +newVal.toFixed(2);

      // ---- จัดการ record การโอน (คง leftover เดิม → ยอดคงเหลือบัญชีจีนไม่เพี้ยน) ----
      const chinaThb = lines.filter(l => l.kind === "china" || l.kind === WX_SHIP).reduce((a, l) => a + num(l.paid_thb), 0);   // รวมค่าส่ง WeChat
      const leftoverThb = num(t.leftover_thb);
      if (lines.length === 0) {
        await apiFetch(`/api/master-v2/china-transfers/${tid}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: false, actor: "china-app" }),     // ไม่เหลือรายการ → ปิดการโอนนี้
        });
      } else {
        await apiFetch(`/api/master-v2/china-transfers/${tid}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lines, bills_total_thb: +chinaThb.toFixed(2), amount_transferred_thb: +(chinaThb + leftoverThb).toFixed(2), actor: "china-app" }),
        });
      }

      // ---- คืนยอดบิล: คำนวณ paid รวมใหม่จากสถานะหลังแก้ ----
      const after = raw
        .map(x => String(x.id) === tid ? { ...x, lines, is_active: lines.length === 0 ? false : x.is_active } : x)
        .filter(x => x.is_active !== false);
      const paidSum = recomputeBillPaid(after);

      if (kind === "china") {
        const body: Record<string, unknown> = { paid_rmb: +paidSum.toFixed(2), actor: "china-app" };
        if (curStatus !== "ยกเลิก") body.status = paidSum >= billTotal - 0.001 ? "โอนแล้ว" : "รอโอน";
        await apiFetch(`/api/master-v2/china-bills/${billId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      } else {
        const cleared = Math.min(billTotal, paidSum);
        await apiFetch(`/api/master-v2/ctw-bills/${billId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cleared_amount: +cleared.toFixed(2), cleared_at: cleared >= billTotal - 0.001 ? new Date().toISOString() : null, actor: "china-app" }),
        });
      }

      toast.success(newVal == null ? "ลบรายการ + คืนยอดแล้ว" : "แก้ไขรายการแล้ว");
      setEditId(null); setDelId(null);
      load(); onChanged?.();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  if (items.length === 0) return null;
  return (
    <div>
      <Label>ประวัติการตัด/โอน ({items.length})</Label>
      <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm space-y-2">
        {items.map((it) => (
          <div key={it.tid} className="border-b border-slate-100 last:border-0 pb-2 last:pb-0">
            <div className="flex justify-between gap-2 items-start">
              <button onClick={() => setViewId(v => v === it.tid ? null : it.tid)} className="text-left text-slate-500 hover:text-slate-700 flex items-center gap-1">
                <span className={`text-[10px] transition-transform ${viewId === it.tid ? "rotate-90" : ""}`}>▶</span>
                {it.date} · เลขโอน {it.no}
              </button>
              <div className="flex items-center gap-2 flex-shrink-0">
                {it.amt > 0 && <span className="font-medium text-slate-700">{it.cur}{fmt(it.amt)}</span>}
                {it.editable && (
                  <>
                    <button onClick={() => { setEditId(it.tid); setEditVal(String(it.amt)); setDelId(null); }} className="text-slate-400 hover:text-blue-500" title="แก้ไขจำนวน">✎</button>
                    <button onClick={() => { setDelId(it.tid); setEditId(null); }} className="text-slate-400 hover:text-red-500" title="ลบ (คืนยอด)">🗑</button>
                  </>
                )}
              </div>
            </div>
            {it.note && <div className="text-[11px] text-slate-400 mt-0.5">{it.note}</div>}
            {viewId === it.tid && (
              <div className="mt-2 rounded-lg bg-white border border-slate-200 p-2.5 text-xs space-y-2">
                {it.refNo && <div className="text-slate-500">เลขอ้างอิงสลิป: <span className="text-slate-700 font-medium">{it.refNo}</span></div>}
                {it.atts.length > 0 ? (
                  <div>
                    <div className="text-slate-500 mb-1">สลิปที่แนบ ({it.atts.length})</div>
                    <div className="grid grid-cols-3 gap-2">
                      {it.atts.map((k) => (
                        <a key={k} href={r2Url(k)} target="_blank" rel="noreferrer" className="block rounded-md border border-slate-200 overflow-hidden bg-slate-50">
                          {isPdf(k)
                            ? <div className="flex flex-col items-center justify-center h-20 text-slate-600"><span className="text-2xl">📄</span><span className="text-[9px] truncate w-full px-1 text-center">{k.split("/").pop()}</span></div>
                            /* eslint-disable-next-line @next/next/no-img-element */
                            : <img loading="lazy" src={r2Url(k)} alt="" className="w-full h-20 object-cover" />}
                        </a>
                      ))}
                    </div>
                  </div>
                ) : <div className="text-slate-400">— ไม่มีสลิปแนบ —</div>}
              </div>
            )}
            {editId === it.tid && (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-xs text-slate-500">{it.cur}</span>
                <div className="flex-1"><Money value={editVal} onChange={setEditVal} /></div>
                <button disabled={busy} onClick={() => apply(it.tid, num(editVal))} className="h-9 px-3 bg-emerald-600 text-white rounded-lg text-xs font-medium disabled:opacity-50">บันทึก</button>
                <button disabled={busy} onClick={() => setEditId(null)} className="h-9 px-3 border border-slate-200 rounded-lg text-xs">ยกเลิก</button>
              </div>
            )}
            {delId === it.tid && (
              <div className="mt-2 rounded-lg bg-red-50 border border-red-100 p-2 text-xs">
                <div className="text-red-600 mb-2">ลบรายการนี้? ระบบจะคืนยอดบิลกลับ (ยอดคงเหลือบัญชีจีนไม่เปลี่ยน)</div>
                <div className="flex gap-2">
                  <button disabled={busy} onClick={() => apply(it.tid, null)} className="h-9 px-3 bg-red-600 text-white rounded-lg font-medium disabled:opacity-50">ลบ + คืนยอด</button>
                  <button disabled={busy} onClick={() => setDelId(null)} className="h-9 px-3 border border-slate-200 rounded-lg">ยกเลิก</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- สลิปจ่ายร้าน (หลายรอบ + ยอดต่อสลิป) → สถานะ 3 ระดับ ----------------
function SlipSection({ bill, onChanged }: { bill: Record<string, unknown>; onChanged?: () => void }) {
  const toast = useToast();
  const totalRmb = billTotalRmb(bill);
  const [slips, setSlips] = useState<Slip[]>(() => billSlips(bill));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [editIdx, setEditIdx] = useState<number | null>(null);   // สลิปที่กำลังแก้ยอด
  const fileRef = useRef<HTMLInputElement>(null);
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  const isPdf = (k: string) => k.toLowerCase().endsWith(".pdf");

  const sum = slips.reduce((a, s) => a + num(s.amount_rmb), 0);
  const remain = Math.max(0, totalRmb - sum);
  // ป้ายสถานะ = สูตรกลาง (นับยอดที่ตัดโอนแล้วด้วย) ให้ตรงกับหัวบิล · ส่วน "สลิปยังขาด" ด้านล่างนับเฉพาะสลิป
  const status = billStatus3({ ...bill, slips });

  const onPick = async (files: FileList) => {
    setBusy(true);
    try {
      const added: Slip[] = [];
      for (const f of Array.from(files)) {
        const j = await uploadChinaPayFile(f, "china-slips");
        if (j.r2_key) added.push({ key: j.r2_key, amount_rmb: 0, at: new Date().toISOString() });
        else if (j.error) toast.error(j.error);
      }
      if (added.length) {
        if (added[0] && remain > 0) added[0].amount_rmb = +remain.toFixed(2);   // ใบแรกเดายอด = ยอดคงเหลือ
        setSlips(s => [...s, ...added]); setDirty(true);
      }
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const setAmt = (i: number, v: string) => { setSlips(s => s.map((x, idx) => idx === i ? { ...x, amount_rmb: num(v) } : x)); setDirty(true); };
  const removeAt = (i: number) => { setSlips(s => s.filter((_, idx) => idx !== i)); setDirty(true); };
  const save = async () => {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/china-bills/${String(bill.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slips, actor: "china-app" }),
      });
      const j = await res.json().catch(() => ({}));
      if (j.error) { toast.error(j.error); return; }
      setDirty(false); toast.success("บันทึกสลิปแล้ว"); onChanged?.();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <Label>สลิปจ่ายร้าน (แนบเป็นรอบได้)</Label>
        <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_STYLE[status] ?? "bg-slate-100 text-slate-500"}`}>{status}</span>
      </div>
      <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm space-y-2">
        <div className="flex justify-between text-xs"><span className="text-slate-500">ยอดบิล</span><span className="text-slate-700">¥{fmt(totalRmb)}</span></div>
        <div className="flex justify-between text-xs"><span className="text-slate-500">รวมสลิปแล้ว</span><span className="font-medium text-emerald-700">¥{fmt(sum)}</span></div>
        <div className="flex justify-between text-xs"><span className="text-slate-500">สลิปยังขาด</span><span className={`font-medium ${remain > 0.001 ? "text-amber-600" : "text-emerald-700"}`}>¥{fmt(remain)}</span></div>

        {slips.length > 0 && (
          <div className="space-y-2 pt-1">
            {slips.map((s, i) => (
              <div key={s.key + i} className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2">
                {isPdf(s.key)
                  ? <a href={r2Url(s.key)} target="_blank" rel="noreferrer" className="w-12 h-12 flex-shrink-0 rounded bg-slate-50 border border-slate-200 flex items-center justify-center text-xl">📄</a>
                  : <button type="button" onClick={() => setLightbox(r2Url(s.key) ?? null)} className="w-12 h-12 flex-shrink-0 rounded overflow-hidden border border-slate-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img loading="lazy" src={r2Url(s.key)} alt="" className="w-full h-full object-cover" /></button>}
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] text-slate-400 mb-0.5">ยอดสลิป (¥)</div>
                  {editIdx === i
                    ? <Num value={s.amount_rmb ? String(s.amount_rmb) : ""} onChange={(v) => setAmt(i, v)} />
                    : <div className="h-11 flex items-center font-semibold text-slate-800">¥{fmt(num(s.amount_rmb))}</div>}
                </div>
                {editIdx === i
                  ? <button type="button" onClick={() => setEditIdx(null)} className="h-9 px-3 flex-shrink-0 bg-emerald-600 text-white rounded-lg text-xs font-medium">เสร็จ</button>
                  : <button type="button" onClick={() => setEditIdx(i)} className="w-8 h-8 flex-shrink-0 flex items-center justify-center text-blue-500 hover:bg-blue-50 rounded-full" title="แก้ยอด">✎</button>}
                <button type="button" onClick={() => { removeAt(i); setEditIdx(null); }} className="w-8 h-8 flex-shrink-0 flex items-center justify-center text-red-500 hover:bg-red-50 rounded-full" title="ลบสลิป">🗑</button>
              </div>
            ))}
          </div>
        )}

        <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" className="hidden"
          onChange={(e) => { const fs = e.target.files; if (fs && fs.length) onPick(fs); }} />
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
            className="h-10 border-2 border-dashed border-slate-300 text-slate-600 rounded-lg text-sm hover:border-orange-300 hover:text-orange-600 disabled:opacity-50">📎 เพิ่มสลิป</button>
          <CameraButton onFiles={(fs) => { if (fs.length) void onPick(toFileList(fs)); }} disabled={busy} zIndex={220} label="ถ่ายรูปสลิป"
            className="col-span-2 order-last h-10 inline-flex items-center justify-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 text-orange-700 text-sm font-medium disabled:opacity-50" />
          <button type="button" onClick={save} disabled={busy || !dirty}
            className="h-10 bg-orange-600 text-white rounded-lg text-sm font-medium disabled:opacity-50">{busy ? "กำลังบันทึก…" : dirty ? "💾 บันทึกสลิป" : "บันทึกแล้ว"}</button>
        </div>
        {dirty && <div className="text-[11px] text-amber-600 text-center">* มีการเปลี่ยนแปลง ยังไม่บันทึก</div>}
      </div>
      {lightbox && (
        <Portal><div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); setLightbox(null); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-w-full max-h-full object-contain" />
          <button onClick={(e) => { e.stopPropagation(); setLightbox(null); }} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white text-2xl leading-none">×</button>
        </div></Portal>
      )}
    </div>
  );
}

// ---------------- แก้ไขบิล (ร้าน/ยอด/ค่าโอน/วันที่/หมายเหตุ) ----------------
function EditBillPopup({ bill, sup, onClose, onSaved }: { bill: Record<string, unknown>; sup: Record<string, unknown> | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [editPoOpen, setEditPoOpen] = useState(false);   // เปิดป๊อปใบสั่งซื้อเต็มอยู่ → ซ่อนป๊อปแก้บิลชั่วคราว
  const [supplierId, setSupplierId] = useState<string | null>(bill.supplier_id ? String(bill.supplier_id) : null);
  const [amount, setAmount] = useState(String(num(bill.amount_rmb) || ""));
  const [fee, setFee] = useState(String(num(bill.fee_rmb) || ""));
  const [transferDate, setTransferDate] = useState(bill.transfer_date ? String(bill.transfer_date) : "");
  const [billDate, setBillDate] = useState(bill.bill_date ? String(bill.bill_date) : "");
  const [note, setNote] = useState(bill.note ? String(bill.note) : "");
  const [saving, setSaving] = useState(false);
  const [poSum, setPoSum] = useState<BillPoSummary | null>(null);   // ใบสั่งซื้อที่ผูก (แก้ได้)

  const save = async () => {
    if (!supplierId) { toast.error("เลือกร้านค้าก่อน"); return; }
    if (num(amount) <= 0) { toast.error("กรอกยอดรวม (¥)"); return; }
    if (poSum?.loaded && poSum.errors.length) { toast.error(poSum.errors[0]); return; }
    if (poSum?.loaded && num(amount) < poSum.sum - 0.01) { toast.error(`ยอดบิล ¥${fmt(num(amount))} น้อยกว่ายอดใบสั่งซื้อที่ผูก ¥${fmt(poSum.sum)}`); return; }
    setSaving(true);
    try {
      const res = await apiFetch(`/api/master-v2/china-bills/${String(bill.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ supplier_id: supplierId, amount_rmb: num(amount), fee_rmb: num(fee), transfer_date: transferDate || null, bill_date: billDate || null, note: note || null, actor: "china-app" }),
      });
      const j = await res.json().catch(() => ({}));
      if (j.error) { toast.error(j.error); return; }
      // บันทึกชุดใบสั่งซื้อ — เฉพาะตอนโหลดรายการได้จริง (โหลดพัง = ไม่แตะของเดิม กันลบการผูกทิ้ง)
      if (poSum?.loaded) {
        const lr = await apiFetch("/api/china-pay/bill-pos", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bill_id: String(bill.id), links: poSum.links }),
        }).then(r => r.json()).catch((e) => ({ ok: false, errors: [String((e as Error).message ?? e)] }));
        if (!lr.ok) { toast.error(`แก้บิลแล้ว แต่ผูกใบสั่งซื้อไม่สำเร็จ: ${(lr.errors ?? [])[0] ?? ""}`); return; }
      }
      toast.success("แก้ไขบิลแล้ว"); onSaved();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  return (
    <Portal><div className={`fixed inset-x-0 top-0 h-[100svh] z-[210] bg-black/40 flex items-end sm:items-center justify-center ${editPoOpen ? "invisible" : ""}`} onClick={() => !saving && onClose()}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div className="font-semibold text-slate-800">✎ แก้ไขบิล</div>
          <button onClick={() => !saving && onClose()} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
        </div>
        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-3">
          <div><Label>ร้านค้า (จีน)</Label>
            <RelationPicker value={supplierId} onChange={(id) => setSupplierId(id)} config={SUPPLIER_CFG} />
            {!!sup?.name_en && <div className="mt-1 text-xs text-slate-400">{String(sup.name_en)}</div>}
          </div>
          {!isThbBill(bill) && supplierId && (
            <div className="rounded-xl border border-slate-100 p-3">
              <BillPoPicker supplierId={supplierId} billId={String(bill.id)} onChange={setPoSum} onModal={setEditPoOpen} />
            </div>
          )}
          {/* ค่าโอนย้ายไปคิดตอนโอนให้ขนส่ง — โชว์ช่องเฉพาะบิลเก่าที่ยังมีค่าโอนในบิล (แก้/ลบเป็น 0 ได้) */}
          <div className={num(bill.fee_rmb) > 0 ? "grid grid-cols-2 gap-3" : ""}>
            <div><Label>ยอดรวม (¥)</Label><Num value={amount} onChange={setAmount} /></div>
            {num(bill.fee_rmb) > 0 && <div><Label>ค่าโอน (¥) · บิลเก่า</Label><Num value={fee} onChange={setFee} /></div>}
          </div>
          {poSum?.loaded && poSum.count > 0 && Math.abs(num(amount) - poSum.sum) > 0.01 && (
            <div className={`-mt-1 text-[11px] ${num(amount) < poSum.sum ? "text-rose-600" : "text-amber-700"}`}>
              ยอดใบสั่งซื้อที่ผูก ¥{fmt(poSum.sum)} · {num(amount) < poSum.sum ? "ยอดบิลน้อยกว่า — บันทึกไม่ได้" : "ยอดบิลมากกว่า (เช่น ค่าส่งในจีน)"}
              <button type="button" onClick={() => setAmount(String(poSum.sum))} className="ml-2 text-orange-600 underline">ใช้ยอดนี้</button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><Label>วันที่วางบิล</Label>
              <input type="date" value={transferDate} onChange={e => setTransferDate(e.target.value)} className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" /></div>
            <div><Label>วันที่ลงบิล</Label>
              <input type="date" value={billDate} onChange={e => setBillDate(e.target.value)} className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" /></div>
          </div>
          <div><Label>หมายเหตุ</Label>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} className="w-full px-3 py-2 text-base border border-slate-200 rounded-lg resize-none" /></div>
          <button onClick={save} disabled={saving} className="w-full h-12 bg-orange-600 text-white rounded-xl font-semibold disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึกการแก้ไข"}</button>
        </div>
      </div>
    </div></Portal>
  );
}

// ---------------- รายละเอียดบิล ----------------
function BillDetail({ bill, onClose, onPrinted, onChanged, canDelete }: { bill: Record<string, unknown>; onClose: () => void; onPrinted?: (id: string, at: string) => void; onChanged?: () => void; canDelete?: boolean }) {
  useScrollLock(true);
  const desk = useDesk();   // จอคอม = แผงขวา (ตารางยังเห็นด้านหลัง) · มือถือ = แผ่นล่างเหมือนเดิม
  const toast = useToast();
  const [sup, setSup] = useState<Record<string, unknown> | null>(null);
  const [report, setReport] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendingLine, setSendingLine] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);   // รูปที่กดดูเต็มจอ
  const [poOpen, setPoOpen] = useState(false);   // เปิดป๊อปใบสั่งซื้อ (ERP) อยู่ → ซ่อนป๊อปบิลชั่วคราว (ไม่ให้บังกัน)
  const supplierId = bill.supplier_id ? String(bill.supplier_id) : null;
  useEffect(() => {
    if (!supplierId) return;
    apiFetch(`/api/master-v2/partners/${supplierId}`).then(r => r.json()).then(j => setSup(j.data ?? null)).catch(() => setSup(null));
  }, [supplierId]);

  const amount = num(bill.amount_rmb), fee = num(bill.fee_rmb), totalRmb = amount + fee, rate = num(bill.rate);
  const thb = totalRmb * rate;
  const st = String(bill.status ?? "—");
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  // ไฟล์แนบใหม่ (array) + รวมไฟล์เก่า bill_image/wechat_image ของบิลเดิม
  const atts = Array.isArray(bill.attachments) ? (bill.attachments as unknown[]).map(String) : [];
  const legacy = [bill.bill_image, bill.wechat_image].filter(Boolean).map(String);
  const allFiles = [...atts, ...legacy.filter((k) => !atts.includes(k))];
  // ไฟล์แนบในหน้ารายละเอียด — แนบเพิ่มได้ทันที (บันทึกเลย) · ถือเป็น state เพราะ bill เป็นค่าที่ส่งมาตอนเปิด ไม่อัปเดตเอง
  // ลบไฟล์ทำที่ "แก้ไขบิล" (กันลบพลาดเพราะที่นี่บันทึกทันที)
  const [files, setFiles] = useState<string[]>(allFiles);
  const [savingFiles, setSavingFiles] = useState(false);
  const saveFiles = async (keys: string[]) => {
    const prev = files;
    setFiles(keys); setSavingFiles(true);
    try {
      const res = await apiFetch(`/api/master-v2/china-bills/${String(bill.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attachments: keys, actor: "china-app" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { setFiles(prev); toast.error(j.error ?? "บันทึกไฟล์แนบไม่สำเร็จ"); return; }
      toast.success(`แนบไฟล์แล้ว (${keys.length} ไฟล์)`); onChanged?.();
    } catch (e) { setFiles(prev); toast.error(String((e as Error).message ?? e)); }
    finally { setSavingFiles(false); }
  };
  const canPrint = rate > 0;                       // พิมพ์ได้เมื่อมีเรทแล้ว
  const paidFromBalance = rate <= 0 && st === "โอนแล้ว";   // จ่ายจากยอดคงเหลือจีนล้วน (ไม่ใช้เรท) — ไม่ใช่ "รอเรท"
  const canCancel = st !== "ยกเลิก" && st !== "โอนแล้ว";

  // ส่งบิลเข้า LINE (ข้อความ Flex + ปุ่มเปิดบิล)
  const sendLine = async () => {
    const total = num(bill.amount_rmb) + num(bill.fee_rmb);
    const link = `${typeof window !== "undefined" ? window.location.origin : ""}/app/china-pay?bill=${String(bill.id)}`;
    let text: string;
    if (isThbBill(bill)) {
      text = `🧾 บิล${billTypeLabel(bill)}\nยอดโอนรวม: ฿${fmt(num(bill.amount_thb))}\nวันที่วางบิล: ${String(bill.transfer_date ?? bill.bill_date ?? "—")}`;
    } else {
      text = `🧾 บิลจีน\nร้าน: ${String(bill.supplier_label ?? sup?.name_th ?? "—")}\nยอดโอนรวม: ¥${fmt(total)}\nวันที่วางบิล: ${String(bill.transfer_date ?? "—")}\nเลขบัญชี: ${String(sup?.account_number ?? "—")}`;
    }
    if (bill.note) text += `\nหมายเหตุ: ${String(bill.note)}`;
    setSendingLine(true);
    try {
      const res = await apiFetch("/api/china-pay/line-push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, purpose: "china_bill", button: { label: "เปิดใบสรุปบิลจีน", url: link } }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { toast.success("ส่งเข้า LINE กลุ่มแล้ว"); return; }
      if (j.needConfig) toast.error("ยังไม่ได้ตั้งค่า LINE Bot — เปิดให้เลือกกลุ่มเอง");
      else toast.error(j.error ?? "ส่ง LINE ไม่ได้ — เปิดให้เลือกกลุ่มเอง");
      window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank");
    } catch { window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank"); }
    finally { setSendingLine(false); }
  };

  const cancelBill = async () => {
    setBusy(true); setAskCancel(false);
    try {
      const res = await apiFetch(`/api/master-v2/china-bills/${String(bill.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ยกเลิก", actor: "china-app" }),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      toast.success("ยกเลิกบิลแล้ว"); onChanged?.(); onClose();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  const paidRmb = num(bill.paid_rmb);
  const deleteBill = async () => {
    setBusy(true); setAskDelete(false);
    try {
      const res = await apiFetch(`/api/master-v2/china-bills/${String(bill.id)}?hard=1`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (j.error) { toast.error(j.error); return; }
      toast.success("ลบบิลถาวรแล้ว"); onChanged?.(); onClose();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  return (
    <Portal>
    <div className={`fixed inset-x-0 top-0 h-[100svh] z-[200] flex ${desk ? "bg-black/20 justify-end" : "bg-black/40 items-end sm:items-center justify-center"} ${poOpen ? "invisible" : ""}`} onClick={onClose}>
      <div className={desk ? "cp-drawer bg-white w-full max-w-lg h-full overflow-y-auto shadow-2xl" : "bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] overflow-y-auto"} onClick={e => e.stopPropagation()}>
        {/* header */}
        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div className="font-semibold text-slate-800">รายละเอียดบิล</div>
          <div className="flex items-center gap-2">
            {(() => { const s3 = billStatus3(bill); return <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[s3] ?? "bg-slate-100 text-slate-500"}`}>{s3}</span>; })()}
            <button onClick={onClose} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
          </div>
        </div>

        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4">
          {isThbBill(bill) ? (
            /* บิลค่าส่ง / VAT — ยอดบาทตรง ไม่มีร้าน/เรท/สลิป */
            <>
              <div>
                <span className={`inline-block text-xs px-2 py-0.5 rounded-full ${bill.is_shipping ? "bg-purple-100 text-purple-700" : "bg-rose-100 text-rose-700"}`}>{billTypeLabel(bill)}</span>
              </div>
              <div className="rounded-lg bg-orange-50 border border-orange-100 p-3 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">ยอดโอนรวม</span><span className="font-bold text-orange-600 text-base">฿{fmt(num(bill.amount_thb))}</span></div>
                <div className="text-[11px] text-slate-400 mt-1">* เป็นยอดบาท ไม่ใช้เรท</div>
              </div>
            </>
          ) : (
            <>
              {/* ร้านค้า + ธนาคาร */}
              <div>
                <div className="font-medium text-slate-800">{String(bill.supplier_label ?? sup?.name_th ?? bill.supplier_id ?? "—")}</div>
                {!!sup?.name_en && <div className="text-sm text-slate-500">{String(sup.name_en)}</div>}
                <div className="mt-2 rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm space-y-1">
                  <Row label="ธนาคาร" v={sup?.bank_name_brief} />
                  <Row label="เลขบัญชี" v={sup?.account_number} />
                  <Row label="ชื่อบัญชี" v={sup?.bank_account_name} />
                  <Row label="โทร" v={sup?.phone} />
                </div>
              </div>

              {/* ยอดเงิน */}
              <div className="rounded-lg bg-orange-50 border border-orange-100 p-3 text-sm space-y-1">
                <Row label="ยอด (¥)" v={fmt(amount)} />
                {fee > 0 && <Row label="ค่าโอน (¥)" v={fmt(fee)} />}
                <div className="flex justify-between border-t border-orange-200/60 pt-1 mt-1"><span className="text-slate-500">ยอดโอนรวม</span><span className="font-semibold text-slate-800">¥{fmt(totalRmb)}</span></div>
                <Row label="เรท" v={rate ? fmt(rate) : "—"} />
                <div className="flex justify-between"><span className="text-slate-500">เป็นเงินบาท</span>
                  {canPrint
                    ? <span className="font-bold text-orange-600">฿{fmt(thb)}</span>
                    : paidFromBalance
                    ? <span className="font-medium text-emerald-700">จ่ายจากยอดคงเหลือจีน</span>
                    : <span className="font-medium text-amber-600">รอเรทเงิน</span>}
                </div>
              </div>

              {/* ใบสั่งซื้อที่บิลนี้จ่าย (กดดูใบ) — แก้รายการได้ที่ ✎ แก้ไขบิล */}
              <BillLinkedPos billId={String(bill.id)} onModal={setPoOpen} />
            </>
          )}

          {/* วันที่ */}
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm space-y-1">
            <Row label="วันที่โอน" v={bill.transfer_date} />
            <Row label="วันที่ลงบิล" v={bill.bill_date} />
            {bill.printed_at ? <Row label="พิมพ์เมื่อ" v={String(bill.printed_at).slice(0, 16).replace("T", " ")} /> : null}
          </div>

          {!isThbBill(bill) && <SlipSection bill={bill} onChanged={() => onChanged?.()} />}

          <TransferHistory bill={bill} kind="china" onChanged={() => onChanged?.()} />

          {/* แก้ไขบิล */}
          {canCancel && (
            <button onClick={() => setEditing(true)} disabled={busy}
              className="w-full h-11 border border-blue-300 text-blue-700 bg-blue-50 rounded-lg text-sm font-medium hover:bg-blue-100 disabled:opacity-50">
              ✎ แก้ไขบิล
            </button>
          )}

          {/* ปุ่มพิมพ์/ใบสรุป + ส่งไลน์ (ส่งได้แม้ยังไม่มีเรท) */}
          <button onClick={() => setReport(true)}
            className="w-full h-11 border border-slate-300 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50">
            🖨️ พิมพ์ / ใบสรุป
          </button>
          {!canPrint && !paidFromBalance && <div className="-mt-2 text-[11px] text-slate-400 text-center">* ยังไม่มีเรท — ใบสรุปจะแสดง “รอเรทเงิน” (เรทจะมาตอนตัดโอนเข้าจีน)</div>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setReport(true)}
              className="h-11 bg-[#06C755] text-white rounded-lg text-sm font-medium">📩 ส่งไลน์ (รูป)</button>
            <button onClick={sendLine} disabled={sendingLine}
              className="h-11 border border-[#06C755] text-[#06C755] rounded-lg text-sm font-medium disabled:opacity-50">{sendingLine ? "กำลังส่ง…" : "📩 ส่งไลน์ (ข้อความ)"}</button>
          </div>

          {/* แนบไฟล์ — กดรูปดูเต็มจอ · ปุ่ม "เพิ่มไฟล์" แนบเพิ่มได้ทันที (ของกลาง FileMultiInput · ลบไฟล์ที่ "แก้ไขบิล") */}
          <div>
            <Label>ไฟล์แนบ ({files.length}){savingFiles ? " · กำลังบันทึก…" : ""}</Label>
            <FileMultiInput value={files} onChange={saveFiles} folder="china-bills" category={CHINA_PAY_FILES} removable={false}
              disabled={savingFiles} onPreview={(_k, u) => setLightbox(u ?? null)} />
          </div>

          {/* ยกเลิกบิล */}
          {canCancel && (
            <button onClick={() => setAskCancel(true)} disabled={busy}
              className="w-full h-11 border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 disabled:opacity-50">
              ✕ ยกเลิกบิลนี้
            </button>
          )}

          {/* ลบบิลถาวร — เฉพาะแอดมิน (พนักงานไม่เห็น) */}
          {canDelete && (
            <button
              onClick={() => paidRmb > 0
                ? toast.error("บิลนี้มีการโอนแล้ว ลบไม่ได้ — ให้ลบรายการโอนก่อน (จะคืนยอดให้)")
                : setAskDelete(true)}
              disabled={busy}
              className="w-full h-11 border border-red-300 text-red-700 bg-red-50 rounded-lg text-sm font-medium hover:bg-red-100 disabled:opacity-50">
              🗑 ลบบิลถาวร
            </button>
          )}
        </div>
      </div>
      {report && <ReportPopup bill={{ ...bill, _sup: sup }} onClose={() => setReport(false)} onPrinted={onPrinted} />}
      {askCancel && (
        <ConfirmPopup title="ยกเลิกบิลนี้?" message={`${String(bill.supplier_label ?? bill.supplier_id ?? "บิลนี้")} · ¥${fmt(totalRmb)}`}
          confirmText="ยกเลิกบิล" tone="rose" onCancel={() => setAskCancel(false)} onConfirm={cancelBill} />
      )}
      {askDelete && (
        <ConfirmPopup title="ลบบิลนี้ถาวร?" message={`${String(bill.supplier_label ?? bill.supplier_id ?? "บิลนี้")} · ¥${fmt(totalRmb)} — ลบแล้วกู้คืนไม่ได้`}
          confirmText="ลบถาวร" tone="rose" onCancel={() => setAskDelete(false)} onConfirm={deleteBill} />
      )}
      {editing && <EditBillPopup bill={bill} sup={sup} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged?.(); onClose(); }} />}
      {lightbox && (
        <Portal><div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); setLightbox(null); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-w-full max-h-full object-contain" />
          <button onClick={(e) => { e.stopPropagation(); setLightbox(null); }} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white text-2xl leading-none">×</button>
        </div></Portal>
      )}
    </div>
    </Portal>
  );
}

// ---------------- เรท ----------------
function RateTab() {
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [date, setDate] = useState(today());
  const [rate, setRate] = useState("");
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState("");
  const [busy, setBusy] = useState(false);
  const [delRow, setDelRow] = useState<Record<string, unknown> | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);   // แถวที่กางดู R1-R4

  const load = useCallback(() => {
    apiFetch("/api/master-v2/daily-rates?limit=20&sort_by=rate_date&sort_dir=desc")
      .then(r => r.json()).then(j => setRows(j.data ?? [])).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveEdit = async (id: string) => {
    if (num(editVal) <= 0) { toast.error("กรอกเรท R1"); return; }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/daily-rates/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rate: num(editVal), actor: "china-app" }),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      toast.success("แก้ไขเรทแล้ว");
      setRows(p => p.map(r => String(r.id) === id ? { ...r, rate: num(editVal) } : r));
      setEditId(null);
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  const doDelete = async (id: string) => {
    setBusy(true); setDelRow(null);
    try {
      const res = await apiFetch(`/api/master-v2/daily-rates/${id}?hard=1`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (j.error) { toast.error(j.error); return; }
      toast.success("ลบเรทแล้ว");
      setRows(p => p.filter(r => String(r.id) !== id));
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (num(rate) <= 0) { toast.error("กรอกเรท"); return; }
    setSaving(true);
    try {
      const res = await apiFetch("/api/master-v2/daily-rates", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rate_date: date, rate: num(rate), actor: "china-app" }),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      toast.success("บันทึกเรทแล้ว"); setRate(""); load();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  const todayRate = rows.find(r => String(r.rate_date) === today());
  const hasToday = !!todayRate;

  return (
    <div className="space-y-4">
      {/* เรทวันนี้ + ปุ่มขอเรท (ส่ง LINE กลุ่ม) */}
      <div className="flex justify-end items-center gap-2">
        <span className={`text-xs font-medium rounded-full px-2.5 py-1 border ${hasToday ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-amber-700 bg-amber-50 border-amber-200"}`}>
          {hasToday ? `เรทวันนี้ ${fmt(num(todayRate?.rate))}` : "ยังไม่มีเรทวันนี้"}
        </span>
        <RateRequestButton />
      </div>
      <Card>
        <Label>เพิ่มเรท R1 ของวัน (กรอกแค่ R1 — R2-R4 คำนวณให้)</Label>
        <div className="grid grid-cols-2 gap-3">
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" />
          <Num value={rate} onChange={setRate} placeholder="R1 เช่น 4.97" />
        </div>
        {num(rate) > 0 && (
          <div className="mt-2 rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs space-y-1">
            {RATE_TABLE.map(t => <div key={t.tier} className="flex justify-between"><span className="text-slate-500">{t.tier} · {t.label}</span><span className="font-medium text-slate-700">{fmt(+(num(rate) - t.off).toFixed(4))}</span></div>)}
          </div>
        )}
        <button onClick={save} disabled={saving} className="mt-3 w-full h-11 bg-orange-600 text-white rounded-lg font-medium disabled:opacity-50">
          {saving ? "กำลังบันทึก…" : "บันทึกเรท"}
        </button>
      </Card>
      <div className="space-y-2">
        {rows.map((r) => {
          const id = String(r.id);
          const editing = editId === id;
          const open = openId === id;
          return (
            <div key={id} className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 flex-shrink-0">{String(r.rate_date)}</span>
                {editing ? (
                  <div className="flex items-center gap-1.5 flex-1 justify-end">
                    <span className="text-slate-400 text-xs">R1</span>
                    <input type="number" inputMode="decimal" step="any" value={editVal} autoFocus
                      onChange={e => setEditVal(e.target.value)}
                      className="w-24 h-9 px-2 text-base text-right border border-orange-300 rounded-lg" />
                    <button onClick={() => saveEdit(id)} disabled={busy}
                      className="w-9 h-9 rounded-lg bg-emerald-600 text-white disabled:opacity-50">✓</button>
                    <button onClick={() => setEditId(null)} disabled={busy}
                      className="w-9 h-9 rounded-lg border border-slate-200 text-slate-500">✕</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 flex-1 justify-end">
                    <button type="button" onClick={() => setOpenId(o => o === id ? null : id)} className="flex items-center gap-1 text-slate-700 active:scale-95 transition">
                      R1 <b>{fmt(num(r.rate))}</b> <span className="text-slate-400">· R4 {fmt(+(num(r.rate) - RATE_OFFSET.r4).toFixed(4))}</span>
                      <span className="text-slate-300 text-[10px]">{open ? "▲" : "▼"}</span>
                    </button>
                    <button onClick={() => { setEditId(id); setEditVal(String(num(r.rate))); }}
                      className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">✎</button>
                    <button onClick={() => setDelRow(r)}
                      className="w-8 h-8 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50">🗑</button>
                  </div>
                )}
              </div>
              {!editing && open && (
                <div className="mt-2 pt-2 border-t border-slate-100 rounded-lg bg-slate-50 p-2 text-xs space-y-1">
                  {RATE_TABLE.map(t => (
                    <div key={t.tier} className="flex justify-between">
                      <span className="text-slate-500">{t.tier} · {t.label}</span>
                      <span className="font-semibold text-slate-700">{fmt(+(num(r.rate) - t.off).toFixed(4))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {delRow && (
        <ConfirmPopup
          title="ลบเรทนี้?"
          message={`${String(delRow.rate_date)} · R1 ${fmt(num(delRow.rate))}`}
          confirmText="ลบ" tone="rose"
          onCancel={() => setDelRow(null)} onConfirm={() => doDelete(String(delRow.id))}
        />
      )}
    </div>
  );
}

// ---------------- บิลจาก CTW ----------------
// ---------------- 🏪 ร้านค้าจีน (จัดการ Supplier) ----------------
// เพิ่ม/แก้ร้านจีนได้จากในแอปเลย ไม่ต้องออกไปหน้า Master Data
// ★ ร้านที่สร้างจากหน้านี้ตั้ง shop_country="จีน" + is_supplier=true ให้อัตโนมัติ
//   → โผล่ในช่องเลือกร้านของหน้า "ลงบิล" ทันที (SUPPLIER_CFG กรอง shop_country=จีน)
// ★ ช่องบัญชี/ธนาคาร/เบอร์ = ชุดเดียวกับที่พิมพ์ลงใบสรุปการโอน
type ShopForm = {
  name_th: string; name_en: string; bank_account_name: string; account_number: string;
  bank_name_brief: string; phone: string; wechat_id: string; notes: string; is_active: boolean;
};
const emptyShop = (): ShopForm => ({
  name_th: "", name_en: "", bank_account_name: "", account_number: "",
  bank_name_brief: "", phone: "", wechat_id: "", notes: "", is_active: true,
});
const shopFromRow = (r: Record<string, unknown>): ShopForm => ({
  name_th: String(r.name_th ?? ""), name_en: String(r.name_en ?? ""),
  bank_account_name: String(r.bank_account_name ?? ""), account_number: String(r.account_number ?? ""),
  bank_name_brief: String(r.bank_name_brief ?? ""), phone: String(r.phone ?? ""),
  wechat_id: String(r.wechat_id ?? ""), notes: String(r.notes ?? ""), is_active: r.is_active !== false,
});
const SHOP_SEARCH_FIELDS = ["name_th", "name_en", "account_number", "bank_account_name", "bank_name_brief", "phone"];

// จอคอม: การ์ดเรียงเป็นกริด 2–3 คอลัมน์ · มือถือ: คืนรายการเดิม (เรียงต่อกันในกล่อง space-y เหมือนเดิม)
function deskGrid(desk: boolean, items: React.ReactNode[]): React.ReactNode {
  return desk ? <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">{items}</div> : items;
}

function SupplierList({ canManage }: { canManage?: boolean }) {
  const desk = useDesk();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Record<string, unknown> | "new" | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    // ดึงคู่ค้าทั้งหมด (ราว 200 แถว) แล้วกรอง "ร้านจีน" ฝั่งหน้าเว็บ — ชัวร์กว่าพึ่ง filter ฝั่ง API
    apiFetch("/api/master-v2/partners?limit=500&sort_by=name_th&sort_dir=asc").then(r => r.json())
      .then(j => setRows(((j.data ?? []) as Record<string, unknown>[]).filter(r => String(r.shop_country ?? "") === "จีน")))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const noAcct = rows.filter(r => !String(r.account_number ?? "").trim()).length;
  const kw = q.trim().toLowerCase();
  const shown = kw
    ? rows.filter(r => SHOP_SEARCH_FIELDS.some(f => String(r[f] ?? "").toLowerCase().includes(kw)))
    : rows;

  if (edit) return (
    <SupplierForm shop={edit === "new" ? null : edit} canManage={canManage}
      onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />
  );

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-slate-800">ร้านค้าจีน {rows.length} ร้าน</div>
            <div className="text-xs mt-0.5">
              {noAcct > 0
                ? <span className="text-amber-600">⚠️ ยังไม่ใส่เลขบัญชี {noAcct} ร้าน</span>
                : <span className="text-emerald-600">ใส่เลขบัญชีครบทุกร้าน</span>}
            </div>
          </div>
          <button onClick={() => setEdit("new")}
            className="h-11 px-4 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white font-medium shadow-md shadow-orange-500/30 active:scale-95 transition flex-shrink-0">
            ➕ เพิ่มร้าน
          </button>
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="ค้นหาชื่อร้าน / เลขบัญชี / เบอร์…"
          className="w-full h-11 px-3 mt-3 text-base border border-slate-200 rounded-lg" />
      </Card>

      {loading ? <Card><LoadingState /></Card>
        : shown.length === 0 ? <Card><div className="text-center text-slate-400 py-6">{kw ? "ไม่พบร้านที่ค้นหา" : "ยังไม่มีร้านจีน — กด ➕ เพิ่มร้าน"}</div></Card>
        : deskGrid(desk, shown.map(r => {
          const acct = String(r.account_number ?? "").trim();
          const off = r.is_active === false;
          return (
            <Card key={String(r.id)}>
              <button onClick={() => setEdit(r)} className="w-full text-left flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <div className={off ? "font-medium truncate text-slate-400 line-through" : "font-medium truncate text-slate-800"}>{String(r.name_th ?? "—")}</div>
                  {!!String(r.name_en ?? "") && <div className="text-xs text-slate-400 truncate">{String(r.name_en)}</div>}
                  <div className="text-xs mt-1 truncate">
                    {acct
                      ? <span className="text-slate-500">{String(r.bank_name_brief ?? "")} {acct}</span>
                      : <span className="text-amber-600 font-medium">⚠️ ยังไม่ใส่เลขบัญชี</span>}
                  </div>
                </div>
                <span className="text-slate-300 text-lg flex-shrink-0">›</span>
              </button>
            </Card>
          );
        }))}
    </div>
  );
}

function SupplierForm({ shop, canManage, onCancel, onSaved }:
  { shop: Record<string, unknown> | null; canManage?: boolean; onCancel: () => void; onSaved: () => void }) {
  const toast = useToast();
  const celebrate = useCelebrate();
  const isEdit = !!shop;
  const [f, setF] = useState<ShopForm>(() => (shop ? shopFromRow(shop) : emptyShop()));
  const [saving, setSaving] = useState(false);
  const set = (k: keyof ShopForm, v: string | boolean) => setF(p => ({ ...p, [k]: v }));
  const txtCls = "w-full h-11 px-3 text-base border border-slate-200 rounded-lg";

  const save = async () => {
    if (!f.name_th.trim()) { toast.error("กรอกชื่อร้านก่อน"); return; }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name_th: f.name_th.trim(),
        name_en: f.name_en.trim() || null,
        phone: f.phone.trim() || null,
        wechat_id: f.wechat_id.trim() || null,
        notes: f.notes.trim() || null,
        is_active: f.is_active,
        actor: "china-app",
      };
      // ★ ช่องบัญชีธนาคารตั้ง view_roles = admin/manager ในทะเบียนฟิลด์ → role อื่นอ่านค่ามาเป็นว่าง
      //   ถ้าส่งกลับไปด้วยจะเขียนทับของจริงเป็นว่าง (edit_roles ไม่ได้ตั้ง = ไม่ถูกกันตอนเขียน)
      //   → ส่งเฉพาะคนที่เห็นข้อมูลจริงเท่านั้น
      if (canManage) {
        body.bank_account_name = f.bank_account_name.trim() || null;
        body.account_number = f.account_number.trim() || null;
        body.bank_name_brief = f.bank_name_brief.trim() || null;
      }
      // ร้านใหม่: ติดธง "ร้านจีน" + "เป็นผู้ขาย" ให้เอง ไม่งั้นจะไม่โผล่ในช่องเลือกร้านของหน้าลงบิล
      if (!isEdit) { body.shop_country = "จีน"; body.is_supplier = true; }
      const url = isEdit ? "/api/master-v2/partners/" + String(shop!.id) : "/api/master-v2/partners";
      const res = await apiFetch(url, {
        method: isEdit ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      celebrate(isEdit ? "แก้ไขร้านแล้ว" : "เพิ่มร้านแล้ว");
      onSaved();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <Label>ชื่อร้าน (ที่เราเรียกกัน) *</Label>
        <input value={f.name_th} onChange={e => set("name_th", e.target.value)} placeholder="เช่น ร้านผ้าแคนวาสเมืองจีน YOU BANG" className={txtCls} />
        <div className="mt-3"><Label>ชื่ออังกฤษ / พินอิน (ไม่บังคับ)</Label>
          <input value={f.name_en} onChange={e => set("name_en", e.target.value)} placeholder="เช่น YOU BANG" className={txtCls} /></div>
        <div className="mt-3"><Label>เบอร์โทร</Label>
          <input value={f.phone} onChange={e => set("phone", e.target.value)} placeholder="เบอร์ติดต่อร้าน" className={txtCls} /></div>
      </Card>

      {!canManage ? (
        <Card><div className="text-sm text-slate-500">🔒 ข้อมูลบัญชีธนาคารของร้าน ดูและแก้ไขได้เฉพาะแอดมินกับผู้จัดการ</div></Card>
      ) : (
      <Card>
        <div className="text-sm font-semibold text-slate-700">บัญชีสำหรับโอนเงิน</div>
        <div className="text-xs text-slate-400 mb-3 mt-0.5">ข้อมูลชุดนี้จะถูกพิมพ์ลงในใบสรุปการโอน</div>
        <Label>ชื่อบัญชี</Label>
        <input value={f.bank_account_name} onChange={e => set("bank_account_name", e.target.value)} placeholder="ชื่อผู้รับเงิน" className={txtCls} />
        <div className="mt-3"><Label>เลขบัญชี</Label>
          <input value={f.account_number} onChange={e => set("account_number", e.target.value)} placeholder="เลขที่บัญชีปลายทาง" className={txtCls} /></div>
        <div className="mt-3"><Label>ธนาคาร (ตัวย่อ)</Label>
          <input value={f.bank_name_brief} onChange={e => set("bank_name_brief", e.target.value)} placeholder="เช่น ICBC / ABC" className={txtCls} /></div>
      </Card>
      )}

      <Card>
        <Label>WeChat (ไม่บังคับ)</Label>
        <input value={f.wechat_id} onChange={e => set("wechat_id", e.target.value)} placeholder="WeChat ID" className={txtCls} />
        <div className="mt-3"><Label>หมายเหตุ</Label>
          <textarea value={f.notes} onChange={e => set("notes", e.target.value)} rows={2} placeholder="โน้ตภายใน เช่น ขายผ้าอะไร ติดต่อใคร"
            className="w-full px-3 py-2 text-base border border-slate-200 rounded-lg" /></div>
        {isEdit && canManage && (
          <>
            <button type="button" onClick={() => set("is_active", !f.is_active)}
              className={f.is_active
                ? "mt-3 w-full h-11 rounded-lg border text-sm font-medium transition border-emerald-300 bg-emerald-50 text-emerald-700"
                : "mt-3 w-full h-11 rounded-lg border text-sm font-medium transition border-slate-200 text-slate-400"}>
              {f.is_active ? "✅ เปิดใช้งานอยู่ (แตะเพื่อปิด)" : "⛔ ปิดใช้งานอยู่ (แตะเพื่อเปิด)"}
            </button>
            {!f.is_active && (
              <div className="mt-2 text-xs text-slate-400">ปิดแล้วยังเลือกได้อยู่ แต่จะขึ้นสีจาง ๆ พร้อมป้าย “ปิดอยู่” ในช่องเลือกร้าน · บิลเก่าไม่หาย</div>
            )}
          </>
        )}
      </Card>

      <div className="flex gap-2 pb-2">
        <button onClick={onCancel} disabled={saving}
          className="flex-1 h-12 rounded-xl border border-slate-200 text-slate-600 font-medium disabled:opacity-50">ยกเลิก</button>
        <button onClick={save} disabled={saving || !f.name_th.trim()}
          className="flex-[2] h-12 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white font-semibold shadow-md shadow-orange-500/30 active:scale-95 transition disabled:opacity-40">
          {saving ? "กำลังบันทึก…" : isEdit ? "บันทึกการแก้ไข" : "เพิ่มร้าน"}
        </button>
      </div>
    </div>
  );
}

function CtwList({ canDelete }: { canDelete?: boolean }) {
  const desk = useDesk();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"list" | "form">("list");
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [editBill, setEditBill] = useState<Record<string, unknown> | null>(null);
  const [groupTab, setGroupTab] = useState<"ISG" | "IG">("ISG");

  const load = useCallback(() => {
    setLoading(true);
    apiFetch("/api/master-v2/ctw-bills?limit=200&sort_by=doc_date&sort_dir=desc")
      .then(r => r.json()).then(j => setRows(j.data ?? [])).catch(() => setRows([])).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (mode === "form") return <CtwForm editBill={editBill ?? undefined}
    onCancel={() => { setMode("list"); setEditBill(null); }}
    onSaved={() => { setMode("list"); setEditBill(null); load(); }} />;

  const ctwRemain = (r: Record<string, unknown>) => Math.max(0, num(r.net_amount) - num(r.cleared_amount));
  const grpOf = (r: Record<string, unknown>) => (String(r.bill_group ?? "ISG") === "IG" ? "IG" : "ISG");
  const tabRows = rows.filter(r => grpOf(r) === groupTab);   // กรองตามแท็บกลุ่ม
  const unpaid = tabRows.filter(r => !r.cleared_at);
  const unclearedTotal = unpaid.reduce((a, r) => a + ctwRemain(r), 0);

  return (
    <div className="space-y-3">
      <button onClick={() => { setEditBill(null); setMode("form"); }} className="w-full h-12 bg-orange-600 text-white rounded-xl font-semibold active:scale-[0.99] transition-transform">+ เพิ่มบิล CTW</button>
      {/* แท็บกลุ่มบริษัท */}
      <div className="grid grid-cols-2 gap-2">
        {([{ v: "ISG", l: "ISG" }, { v: "IG", l: "IG International" }] as const).map(g => (
          <button key={g.v} onClick={() => setGroupTab(g.v)}
            className={`h-10 rounded-lg border text-sm font-semibold transition ${groupTab === g.v ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-400"}`}>
            {g.l} <span className="text-[11px] font-normal">({rows.filter(r => grpOf(r) === g.v).length})</span>
          </button>
        ))}
      </div>
      {!loading && tabRows.length > 0 && (
        <div className="rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white p-4 shadow-sm">
          <div className="text-sm opacity-90">ยอดคงเหลือยังไม่ตัด · {groupTab === "IG" ? "IG International" : "ISG"} ({unpaid.length} บิล)</div>
          <div className="text-3xl font-bold mt-1">฿{fmt(unclearedTotal)}</div>
        </div>
      )}
      {loading ? (
        <LoadingState />
      ) : tabRows.length === 0 ? (
        <div className="text-center text-slate-300 py-10">— ยังไม่มีบิล CTW ในกลุ่มนี้ —</div>
      ) : (
        deskGrid(desk, tabRows.map((r) => {
          const paid = num(r.cleared_amount), cleared = !!r.cleared_at;
          return (
          <Card key={String(r.id)}>
            <button onClick={() => setDetail(r)} className="w-full text-left flex justify-between items-start gap-2">
              <div className="min-w-0">
                <div className="font-medium text-slate-800 truncate">{String(r.company_name ?? "—")}</div>
                <div className="text-xs text-slate-400">เลขที่ {String(r.doc_number ?? "—")} · {String(r.doc_date ?? "—")}{paid > 0 && !cleared ? ` · จ่ายแล้ว ฿${fmt(paid)}` : ""}</div>
              </div>
              <div className="text-right flex-shrink-0">
                <div className="font-semibold text-slate-800">฿{fmt(cleared ? num(r.net_amount) : ctwRemain(r))}</div>
                {cleared
                  ? <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">ตัดแล้ว</span>
                  : <div className="text-[11px] text-slate-400">เต็ม ฿{fmt(num(r.net_amount))}</div>}
              </div>
            </button>
          </Card>
          );
        }))
      )}
      {detail && <CtwDetail bill={detail} onClose={() => setDetail(null)} onChanged={load} canDelete={canDelete}
        onEdit={() => { setEditBill(detail); setDetail(null); setMode("form"); }}
        onDeleted={(id) => { setRows(p => p.filter(r => String(r.id) !== id)); setDetail(null); }} />}
    </div>
  );
}

function CtwForm({ onCancel, onSaved, editBill }: { onCancel: () => void; onSaved: () => void; editBill?: Record<string, unknown> }) {
  const toast = useToast();
  const celebrate = useCelebrate();
  const isEdit = !!editBill;
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [company, setCompany] = useState(isEdit ? String(editBill!.company_name ?? "") : "");
  const [docNo, setDocNo] = useState(isEdit ? String(editBill!.doc_number ?? "") : "");
  const [docDate, setDocDate] = useState(isEdit ? String(editBill!.doc_date ?? today()) : today());
  const [beforeTax, setBeforeTax] = useState(isEdit && editBill!.amount_before_tax != null ? String(num(editBill!.amount_before_tax)) : "");
  const [net, setNet] = useState(isEdit && editBill!.net_amount != null ? String(num(editBill!.net_amount)) : "");
  const [account, setAccount] = useState(isEdit ? String(editBill!.account_number ?? "") : "");
  const [files, setFiles] = useState<string[]>(isEdit && Array.isArray(editBill!.attachments) ? (editBill!.attachments as unknown[]).map(String) : []);
  const [billGroup, setBillGroup] = useState(isEdit ? String(editBill!.bill_group ?? "ISG") : "ISG");   // ISG | IG
  const [saving, setSaving] = useState(false);

  // เลือกบริษัท → ดึงชื่อ + เลขบัญชีจาก Partners
  useEffect(() => {
    if (!supplierId) return;
    apiFetch(`/api/master-v2/partners/${supplierId}`).then(r => r.json()).then(j => {
      const p = j.data ?? {};
      setCompany(String(p.name_th ?? p.display_name ?? ""));
      setAccount(String(p.account_number ?? ""));
    }).catch(() => {});
  }, [supplierId]);

  // คำนวณ 2 ทาง: พิมพ์ยอดก่อนภาษี → คิดสุทธิ (+7%) · พิมพ์สุทธิ → คิดย้อนเป็นก่อนภาษี (÷1.07)
  const onBeforeTax = (v: string) => { setBeforeTax(v); const b = num(v); setNet(b > 0 ? String(+(b * (1 + VAT_RATE)).toFixed(2)) : ""); };
  const onNet = (v: string) => { setNet(v); const n = num(v); setBeforeTax(n > 0 ? String(+(n / (1 + VAT_RATE)).toFixed(2)) : ""); };

  const save = async () => {
    if (!company.trim()) { toast.error("กรอกชื่อบริษัท"); return; }
    if (!isEdit && !supplierId) { toast.error("เลือกบริษัทก่อน"); return; }
    setSaving(true);
    try {
      const body = {
        company_name: company, doc_number: docNo || null, doc_date: docDate || null,
        amount_before_tax: num(beforeTax) || null, net_amount: num(net) || null,
        account_number: account || null, attachments: files, bill_group: billGroup, actor: "china-app",
      };
      const res = await apiFetch(isEdit ? `/api/master-v2/ctw-bills/${String(editBill!.id)}` : "/api/master-v2/ctw-bills", {
        method: isEdit ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); return; }
      celebrate(isEdit ? "แก้ไขบิล CTW แล้ว" : "บันทึกบิล CTW แล้ว"); onSaved();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <Label>ชื่อบริษัท (เลือกจากที่ติ๊ก “ซื้อบิล”)</Label>
        <RelationPicker value={supplierId} onChange={(id) => setSupplierId(id)} config={CTW_PARTNER_CFG} />
        {/* กลุ่มบริษัทที่วางบิล */}
        <div className="mt-3"><Label>บริษัท (กลุ่ม)</Label>
          <div className="grid grid-cols-2 gap-2">
            {[{ v: "ISG", l: "ISG" }, { v: "IG", l: "IG International" }].map(g => (
              <button key={g.v} type="button" onClick={() => setBillGroup(g.v)}
                className={`h-11 rounded-lg border text-sm font-medium transition ${billGroup === g.v ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-500"}`}>{g.l}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 mt-3">
          <div><Label>เลขที่เอกสาร</Label>
            <input value={docNo} onChange={e => setDocNo(e.target.value)} placeholder="เช่น IV260410015"
              className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" /></div>
          <div><Label>วันที่เอกสาร</Label>
            <DateField value={docDate} onChange={setDocDate} /></div>
        </div>
      </Card>

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>ยอดรวมก่อนภาษี</Label><Money value={beforeTax} onChange={onBeforeTax} /></div>
          <div><Label>ยอดเงินสุทธิ (+7%)</Label><Money value={net} onChange={onNet} /></div>
        </div>
        <div className="mt-3"><Label>เลขที่บัญชี (ดึงจาก Partners)</Label>
          <input value={account} onChange={e => setAccount(e.target.value)} placeholder="เลือกบริษัทแล้วเติมให้อัตโนมัติ"
            className="w-full h-11 px-3 text-base border border-slate-200 rounded-lg" /></div>
      </Card>

      <Card>
        <FileMultiInput label="📎 ไฟล์แนบ (PDF บิล ฯลฯ)" value={files} onChange={setFiles} folder="ctw-bills" category={CHINA_PAY_FILES} />
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <button onClick={onCancel} disabled={saving} className="h-12 border border-slate-200 text-slate-700 rounded-xl font-medium">ยกเลิก</button>
        <button onClick={save} disabled={saving} className="h-12 bg-orange-600 text-white rounded-xl font-semibold disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึกบิล"}</button>
      </div>
    </div>
  );
}

function CtwDetail({ bill, onClose, onDeleted, onChanged, onEdit, canDelete }: { bill: Record<string, unknown>; onClose: () => void; onDeleted: (id: string) => void; onChanged?: () => void; onEdit?: () => void; canDelete?: boolean }) {
  useScrollLock(true);
  const desk = useDesk();   // จอคอม = แผงขวา
  const toast = useToast();
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  const atts = Array.isArray(bill.attachments) ? (bill.attachments as unknown[]).map(String) : [];
  const isPdf = (k: string) => k.toLowerCase().endsWith(".pdf");

  const doDelete = async () => {
    setBusy(true); setDel(false);
    try {
      const res = await apiFetch(`/api/master-v2/ctw-bills/${String(bill.id)}?hard=1`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (j.error) { toast.error(j.error); return; }
      toast.success("ลบบิลแล้ว"); onDeleted(String(bill.id));
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  return (
    <Portal>
    <div className={`fixed inset-x-0 top-0 h-[100svh] z-[200] flex ${desk ? "bg-black/20 justify-end" : "bg-black/40 items-end sm:items-center justify-center"}`} onClick={onClose}>
      <div className={desk ? "cp-drawer bg-white w-full max-w-lg h-full overflow-y-auto shadow-2xl" : "bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] overflow-y-auto"} onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div className="font-semibold text-slate-800">บิลจาก CTW</div>
          <button onClick={onClose} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
        </div>
        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="font-medium text-slate-800 text-lg">{String(bill.company_name ?? "—")}</div>
              <span className="flex-shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-medium">{String(bill.bill_group ?? "ISG") === "IG" ? "IG International" : "ISG"}</span>
            </div>
            <div className="text-sm text-slate-400">เลขที่เอกสาร {String(bill.doc_number ?? "—")}</div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm space-y-1">
            <Row label="วันที่เอกสาร" v={bill.doc_date} />
            <Row label="เลขที่บัญชี" v={bill.account_number} />
          </div>
          <div className="rounded-lg bg-orange-50 border border-orange-100 p-3 text-sm space-y-1">
            <Row label="ยอดรวมก่อนภาษี" v={"฿" + fmt(num(bill.amount_before_tax))} />
            <div className="flex justify-between border-t border-orange-200/60 pt-1 mt-1"><span className="text-slate-500">ยอดเงินสุทธิ</span><span className="font-bold text-orange-600">฿{fmt(num(bill.net_amount))}</span></div>
            {num(bill.cleared_amount) > 0 && <Row label="ตัดไปแล้ว" v={"฿" + fmt(num(bill.cleared_amount))} />}
          </div>

          <TransferHistory bill={bill} kind="ctw" onChanged={() => onChanged?.()} />
          {atts.length > 0 && (
            <div>
              <Label>ไฟล์แนบ ({atts.length})</Label>
              <div className="grid grid-cols-3 gap-2">
                {atts.map((k) => (
                  <a key={k} href={r2Url(k)} target="_blank" rel="noreferrer" className="block rounded-md border border-slate-200 overflow-hidden bg-slate-50">
                    {isPdf(k) ? (
                      <div className="flex flex-col items-center justify-center h-24 text-slate-600"><span className="text-3xl">📄</span><span className="text-[10px] truncate w-full px-1 text-center">{k.split("/").pop()}</span></div>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img loading="lazy" src={r2Url(k)} alt="" className="w-full h-24 object-cover" />
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            {onEdit && (
              <button onClick={onEdit} disabled={busy}
                className="flex-1 h-11 border border-blue-200 text-blue-600 rounded-lg text-sm font-medium hover:bg-blue-50 disabled:opacity-50">✎ แก้ไขบิล</button>
            )}
            {canDelete && (
              <button onClick={() => setDel(true)} disabled={busy}
                className="flex-1 h-11 border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 disabled:opacity-50">🗑 ลบบิลนี้</button>
            )}
          </div>
        </div>
      </div>
      {del && (
        <ConfirmPopup title="ลบบิล CTW นี้?" message={`${String(bill.company_name ?? "")} · เลขที่ ${String(bill.doc_number ?? "—")}`}
          confirmText="ลบ" tone="rose" onCancel={() => setDel(false)} onConfirm={doDelete} />
      )}
    </div>
    </Portal>
  );
}

// สร้าง object ใบสรุปจาก row china_transfers + แมพ partners (ใช้ทั้งรายการโอน + deep link)
function buildTransferReceipt(row: Record<string, unknown>, pmap: Record<string, Record<string, unknown>>): Record<string, unknown> {
  const lines = (Array.isArray(row.lines) ? row.lines : []).map((l: Record<string, unknown>) => {
    if (l.kind !== "china") return l;
    const sp = pmap[String(l.label ?? "").trim()] ?? {};
    return { ...l, sup: { name_en: sp.name_en ?? "", phone: sp.phone ?? "", bank_account_name: sp.bank_account_name ?? "", account_number: sp.account_number ?? "", bank_name_brief: sp.bank_name_brief ?? "" } };
  });
  const attachments = Array.isArray(row.attachments) ? (row.attachments as unknown[]).map(String) : [];
  // สร้างสรุปการคำนวณ (recompute จาก lines + ฟิลด์ที่เก็บ) → โชว์ในใบสรุป
  const cnLines = lines.filter((l: Record<string, unknown>) => l.kind === "china");
  const thbLines = lines.filter((l: Record<string, unknown>) => l.kind === "thb");
  const selectedRmb = cnLines.reduce((a: number, l: Record<string, unknown>) => a + num(l.paid_rmb), 0);
  const thbSum = thbLines.reduce((a: number, l: Record<string, unknown>) => a + num(l.paid_thb), 0);
  const rate = num(row.rate);
  const transferred = num(row.amount_transferred_thb);
  const chinaRemainThb = transferred - thbSum;
  const chinaYuanBought = rate ? chinaRemainThb / rate : 0;
  const tier = chinaRemainThb <= 5000 ? "R1" : chinaRemainThb <= 99999 ? "R2" : chinaRemainThb <= 399999 ? "R3" : "R4";
  const breakdown = rate > 0 ? {
    thb: thbSum, chinaRemainThb, billsThb: selectedRmb * rate, tier, chinaYuanBought,
    shortfallRmb: Math.max(0, selectedRmb - chinaYuanBought), surplusRmb: Math.max(0, chinaYuanBought - selectedRmb),
  } : undefined;
  return { transfer_id: String(row.id ?? ""), transfer_no: row.transfer_no, date: row.transfer_date, ref_no: row.ref_no, rate: row.rate, transferred: row.amount_transferred_thb, chinaInRmb: Math.max(0, num(row.leftover_rmb)), selectedRmb, lines, attachments, breakdown: row.pay_method === "wechat" ? undefined : breakdown, pay_method: row.pay_method };
}

// ส่งสรุปการโอนเข้า LINE (Flex + ปุ่มเปิดใบสรุป) — ใช้ร่วม TransferPage + TransferList
async function pushTransferLine(t: Record<string, unknown>, toast: { success: (m: string) => void; error: (m: string) => void }): Promise<void> {
  const ls = Array.isArray(t.lines) ? (t.lines as Record<string, unknown>[]) : [];
  const cn = ls.filter(l => l.kind === "china"), cw = ls.filter(l => l.kind === "ctw");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const link = t.transfer_id ? `${origin}/app/china-pay?transfer=${String(t.transfer_id)}` : `${origin}/app/china-pay`;
  // ดึงข้อมูลเพิ่ม (ยอดคงเหลือ + ค่าโอนบิลจีน + วันที่บิล CTW) ให้ข้อความครบเหมือนใบสรุป
  let balanceRmb = 0; let recBal: ReceiptBalance | null = null; const feeByBill: Record<string, number> = {}; const ctwDateByBill: Record<string, string> = {};
  try {
    const [bal, cb, cbw] = await Promise.all([
      fetchReceiptBalance(t),
      apiFetch("/api/master-v2/china-bills?limit=500").then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch("/api/master-v2/ctw-bills?limit=500").then(r => r.json()).catch(() => ({ data: [] })),
    ]);
    balanceRmb = bal.rmb; recBal = bal;
    (cb.data ?? []).forEach((b: Record<string, unknown>) => { feeByBill[String(b.id)] = num(b.fee_rmb); });
    (cbw.data ?? []).forEach((b: Record<string, unknown>) => { ctwDateByBill[String(b.id)] = String(b.doc_date ?? ""); });
  } catch { /* best-effort */ }
  const bd = t.breakdown as Record<string, unknown> | undefined;
  let text = `💸 โอนเงินจีนสำเร็จ\nเลขโอน: ${String(t.transfer_no ?? "—")}\nวันที่: ${String(t.date ?? "")} ${String(t.at ?? "")}\n`;
  if (t.ref_no) text += `เลขอ้างอิง: ${String(t.ref_no)}\n`;
  const balOnly = isBalanceOnly(t), wxOnly = isWechat(t);
  if (wxOnly) {   // โอนตรง WeChat — ยอดหยวน · ยอดบาท (หรือรอกรอก) · เรท ฿÷¥ · ไม่แตะยอดคงเหลือ
    text += WECHAT_TAG;
    for (const r of wechatRows(t)) text += `\n${r.l}: ${r.r}`;
  } else if (balOnly) {   // จ่ายจากยอดคงเหลือล้วน — ตั้งต้น − บิลจีน = หลังจ่าย (ยอด ณ ตอนบันทึก) · ไม่มีเรท
    text += BALANCE_ONLY_TAG;
    for (const r of balanceOnlyRows(t, recBal)) text += `\n${r.l}: ${r.r}`;
  } else {
    text += `โอนจริง: ${fmtTransferred(t.transferred)}`;
  }
  if (!balOnly && !wxOnly && bd) {
    if (num(bd.thb) > 0) text += `\nหัก ค่าส่ง/VAT: −฿${fmt(num(bd.thb))}`;
    text += `\nคงเหลือ: ฿${fmt(num(bd.chinaRemainThb))}`;
    text += `\nเรท (ชั้น ${String(bd.tier ?? "")}): ${fmt(num(t.rate))}`;
    text += `\nเป็นเงินจีน: ¥${fmt(+num(bd.chinaYuanBought).toFixed(2))}`;
    if (num(bd.shortfallRmb) > 0) text += `\nหัก ยอดคงเหลือจีน: ¥${fmt(+num(bd.shortfallRmb).toFixed(2))}`;
    text += `\nรวมยอด (บิลจีน): ¥${fmt(num(t.selectedRmb))}`;
    const feeSum = cn.reduce((s, l) => s + lineFeeRmb(l, feeByBill[String(l.bill_id)] ?? 0), 0);
    if (feeSum > 0) text += `\n${tr("ในนั้นเป็นค่าโอน", "Incl. transfer fee")}: ¥${fmt(+feeSum.toFixed(2))}`;
  }
  if (!balOnly && !wxOnly) {
    text += `\nเข้าบัญชีจีน (ส่วนต่าง): ¥${fmt(+num(t.chinaInRmb).toFixed(2))}`;
    text += `\nยอดคงเหลือบัญชีจีน: ¥${fmt(+balanceRmb.toFixed(2))}`;
  }
  if (cn.length) text += `\n\nบิลจีน:\n` + cn.map(l => {
    const sp = (l.sup ?? {}) as Record<string, unknown>;
    const fee = lineFeeRmb(l, feeByBill[String(l.bill_id)] ?? 0); const base = num(l.paid_rmb) - fee;
    // ★ 2026-12-15 เจ้าของ: ยอดร้านที่ส่งออกไป = ยอดที่ร้านได้จริง ไม่มีค่าโอน (ค่าโอนอยู่ในยอดรวมด้านบน)
    let s = `• ${String(l.label)} ¥${fmt(fee > 0 ? +base.toFixed(2) : num(l.paid_rmb))}`;
    if (sp.bank_account_name) s += `\n   ชื่อบัญชี: ${String(sp.bank_account_name)}`;
    if (sp.account_number) s += `\n   เลขบัญชี: ${String(sp.account_number)}`;
    if (sp.bank_name_brief) s += `\n   ธนาคาร: ${String(sp.bank_name_brief)}`;
    return s;
  }).join("\n");
  if (cw.length) text += `\n\nบิล CTW:\n` + cw.map(l => {
    const d = ctwDateByBill[String(l.bill_id)];
    return `• ${String(l.doc_number || "—")} ฿${fmt(num(l.paid_thb))} — ${String(l.label || "—")}${d ? ` · ${d}` : ""}`;
  }).join("\n");
  try {
    const res = await apiFetch("/api/china-pay/line-push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, purpose: "transfer", button: { label: "เปิดใบสรุปการโอน", url: link } }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { toast.success("ส่งเข้า LINE กลุ่มแล้ว"); return; }
    if (j.needConfig) toast.error("ยังไม่ได้ตั้งค่า LINE Bot — เปิดให้เลือกกลุ่มเอง");
    else toast.error(j.error ?? "ส่ง LINE ไม่ได้ — เปิดให้เลือกกลุ่มเอง");
    window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank");
  } catch { window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank"); }
}

// ---------------- รายการที่โอนแล้ว (ประวัติการโอน) ----------------
function TransferList({ canDelete, onGo }: { canDelete?: boolean; onGo?: (tab: Tab) => void }) {
  const desk = useDesk();
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [pmap, setPmap] = useState<Record<string, Record<string, unknown>>>({});
  const [loading, setLoading] = useState(true);
  const [receipt, setReceipt] = useState<Record<string, unknown> | null>(null);
  const [delTarget, setDelTarget] = useState<Record<string, unknown> | null>(null);   // การโอนที่กำลังยืนยันลบ
  const [editTarget, setEditTarget] = useState<Record<string, unknown> | null>(null); // การโอนที่กำลังยืนยันแก้ไข (ลบ+เริ่มใหม่)
  const [linkTarget, setLinkTarget] = useState<Record<string, unknown> | null>(null); // การโอนที่กำลังจับคู่สลิป↔บิล CTW
  const [busy, setBusy] = useState(false);
  // ตัวกรอง "WeChat รอกรอกยอดบาท" — มาจากการ์ดแจ้งเตือนหน้า Dashboard → เปิดแบบกรองไว้ให้ (ใช้ครั้งเดียว)
  const [onlyWxPending, setOnlyWxPending] = useState(() => {
    try { const v = sessionStorage.getItem("china-transfers-filter") === "wx-pending"; sessionStorage.removeItem("china-transfers-filter"); return v; } catch { return false; }
  });

  // ลบรายการโอน + คืนยอดบิลที่เกี่ยวข้อง (paid_rmb / cleared_amount คำนวณใหม่จากการโอนที่เหลือ)
  // redo=true → หลังคืนยอด เติม draft กลับหน้าโอนให้แก้ต่อ
  const removeTransfer = async (target: Record<string, unknown>, redo = false) => {
    const id = String(target.id);
    const linesOf = (t: Record<string, unknown>) => (Array.isArray(t.lines) ? (t.lines as Record<string, unknown>[]) : []);
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/china-transfers/${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (j.error) { toast.error(j.error); return; }

      const remaining = rows.filter(x => String(x.id) !== id && x.is_active !== false);
      const tl = linesOf(target);
      const chinaIds = [...new Set(tl.filter(l => l.kind === "china").map(l => String(l.bill_id)).filter(Boolean))];
      const ctwIds = [...new Set(tl.filter(l => l.kind === "ctw").map(l => String(l.bill_id)).filter(Boolean))];

      for (const bid of chinaIds) {
        const paid = remaining.reduce((s, t) => s + linesOf(t).filter(l => l.kind === "china" && String(l.bill_id) === bid).reduce((a, l) => a + lineBillCreditRmb(l), 0), 0);   // ค่าโอนตัดบางส่วนไม่นับเป็นยอดจ่ายบิล
        const b = (await apiFetch(`/api/master-v2/china-bills/${bid}`).then(r => r.json()).catch(() => ({}))).data;
        const total = b ? num(b.amount_rmb) + num(b.fee_rmb) : 0;
        const body: Record<string, unknown> = { paid_rmb: +paid.toFixed(2), actor: "china-app" };
        if (b && b.status !== "ยกเลิก") body.status = total > 0 && paid >= total - 0.001 ? "โอนแล้ว" : "รอโอน";
        await apiFetch(`/api/master-v2/china-bills/${bid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      }
      for (const bid of ctwIds) {
        const cleared = remaining.reduce((s, t) => s + linesOf(t).filter(l => l.kind === "ctw" && String(l.bill_id) === bid).reduce((a, l) => a + num(l.paid_thb), 0), 0);
        const c = (await apiFetch(`/api/master-v2/ctw-bills/${bid}`).then(r => r.json()).catch(() => ({}))).data;
        const net = c ? num(c.net_amount) : 0;
        await apiFetch(`/api/master-v2/ctw-bills/${bid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cleared_amount: +cleared.toFixed(2), cleared_at: net > 0 && cleared >= net - 0.001 ? new Date().toISOString() : null, actor: "china-app" }) });
      }

      setRows(p => p.filter(x => String(x.id) !== id));
      if (redo && isWechat(target)) {
        // WeChat → เติม draft ของเมนู "โอนตรง WeChat" (บิล/ยอด/สลิป/ยอดบาท) แล้วเปิดเมนูนั้น
        const china = tl.filter(l => l.kind === "china");
        const draft = {
          sel: china.map(l => String(l.bill_id)),
          pay: Object.fromEntries(china.map(l => [String(l.bill_id), String(num(l.paid_rmb))])),
          payTyped: Object.fromEntries(china.filter(l => num(l.transfer_fee_rmb) > 0).map(l => [String(l.bill_id), String(lineBillCreditRmb(l))])),
          thbSel: [], amount: "", refNo: String(target.ref_no ?? ""), note: String(target.note ?? ""),
          useBalance: true, txSlips: [], step: 2,
          wxThb: num(target.amount_transferred_thb) > 0 ? String(num(target.amount_transferred_thb)) : "",
          wxFiles: Array.isArray(target.attachments) ? (target.attachments as unknown[]).map(String) : [],
          wxShip: txWxShipRmb(target) > 0 ? String(txWxShipRmb(target)) : "",
        };
        try { localStorage.setItem("china-wx-draft", JSON.stringify(draft)); } catch { /* noop */ }
        toast.success("คืนยอดบิลแล้ว — เปิดหน้าโอนตรง WeChat ให้แก้ต่อ");
        onGo?.("wechat");
      } else if (redo) {
        // เติม draft จากรายการเดิม → เปิดหน้าโอนให้แก้ต่อ
        const china = tl.filter(l => l.kind === "china"), thb = tl.filter(l => l.kind === "thb");
        const ctwLines = tl.filter(l => l.kind === "ctw" && num(l.paid_thb) > 0);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const txSlips: any[] = Array.isArray(target.tx_slips) ? (target.tx_slips as any[]).map(s => ({ ...s })) : [];
        // ตัดบิล CTW ที่ยังไม่ได้ผูกกับสลิปไหน → เติมกลับเข้า cuts (กันยอดตัด CTW หาย)
        const covered = new Set(txSlips.flatMap(s => Object.keys(s.cuts ?? {})));
        const missing = ctwLines.filter(l => !covered.has(String(l.bill_id)));
        if (missing.length) {
          const extra = Object.fromEntries(missing.map(l => [String(l.bill_id), num(l.paid_thb)]));
          if (txSlips.length) txSlips[0] = { ...txSlips[0], cuts: { ...(txSlips[0].cuts ?? {}), ...extra } };
          else txSlips.push({ key: "", bank: "", amount: num(target.amount_transferred_thb), at: "", cuts: extra });
        }
        // ไม่มีสลิปเลย แต่มียอดโอน → สร้างรายการกรอกเอง 1 อันถือยอด (จะได้กดเลือกบิล CTW ได้)
        if (txSlips.length === 0 && num(target.amount_transferred_thb) > 0) {
          txSlips.push({ key: "", bank: "", amount: num(target.amount_transferred_thb), at: "", cuts: {} });
        }
        const draft = {
          sel: china.map(l => String(l.bill_id)),
          pay: Object.fromEntries(china.map(l => [String(l.bill_id), String(num(l.paid_rmb))])),
          payTyped: Object.fromEntries(china.filter(l => num(l.transfer_fee_rmb) > 0).map(l => [String(l.bill_id), String(lineBillCreditRmb(l))])),
          fees: Object.fromEntries(china.filter(l => num(l.transfer_fee_rmb) > 0).map(l => [String(l.bill_id), String(num(l.transfer_fee_rmb))])),
          thbSel: thb.map(l => String(l.bill_id)),
          amount: String(num(target.amount_transferred_thb)),
          refNo: String(target.ref_no ?? ""), note: String(target.note ?? ""),
          useBalance: true, txSlips, step: 2,   // เด้งไปหน้าแนบสลิป/เลือกบิล CTW เลย
        };
        try { localStorage.setItem("china-tx-draft", JSON.stringify(draft)); } catch { /* noop */ }
        toast.success("คืนยอดบิลแล้ว — เปิดหน้าโอนให้แก้ต่อ");
        onGo?.("transfer");
      } else {
        toast.success("ลบรายการโอน + คืนยอดบิลแล้ว");
      }
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); setDelTarget(null); setEditTarget(null); }
  };

  const loadList = useCallback(() => {
    setLoading(true);
    Promise.all([
      apiFetch("/api/master-v2/china-transfers?limit=200&sort_by=transfer_date&sort_dir=desc").then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch("/api/master-v2/partners?limit=500").then(r => r.json()).catch(() => ({ data: [] })),
    ]).then(([t, pn]) => {
      setRows(t.data ?? []);
      const m: Record<string, Record<string, unknown>> = {};
      (pn.data ?? []).forEach((p: Record<string, unknown>) => { const k = String(p.name_th ?? "").trim(); if (k) m[k] = p; });
      setPmap(m);
    }).finally(() => setLoading(false));
  }, []);
  useEffect(() => { loadList(); }, [loadList]);

  // WeChat: กรอกยอดบาททีหลัง (จากใบสรุป) → คิดเรท ฿÷¥ + อัปเดตรายการโอน/บิล แล้วเปิดใบสรุปใหม่ด้วยข้อมูลล่าสุด
  const fillThb = async (thb: number): Promise<boolean> => {
    const raw = receipt ? rows.find(x => String(x.id) === String(receipt.transfer_id)) : undefined;
    if (!raw) { toast.error("ไม่พบรายการโอนนี้ — ลองรีเฟรช"); return false; }
    const r = await fillWechatThb(raw, thb);
    if (!r.ok) { toast.error(r.error); return false; }
    toast.success(`บันทึกยอดบาทแล้ว · เรท ${fmt(r.rate)}`);
    const updated = { ...raw, amount_transferred_thb: +thb.toFixed(2), bills_total_thb: +thb.toFixed(2), rate: r.rate,
      lines: (Array.isArray(raw.lines) ? raw.lines as Record<string, unknown>[] : []).map(l => l.kind === "china" ? { ...l, paid_thb: +(num(l.paid_rmb) * r.rate).toFixed(2) } : l) };
    setRows(p => p.map(x => String(x.id) === String(raw.id) ? updated : x));
    setReceipt(buildTransferReceipt(updated, pmap));
    return true;
  };

  if (loading) return <LoadingState />;
  if (rows.length === 0) return <div className="text-center text-slate-300 py-10">— ยังไม่มีรายการโอน —</div>;

  // ตัวกรอง "WeChat รอกรอกยอดบาท" (โชว์เมื่อมีรายการค้าง)
  const wxPendingCount = rows.filter(r => isWxPending(r)).length;
  const shownRows = onlyWxPending ? rows.filter(r => isWxPending(r)) : rows;
  const wxFilterBar = (wxPendingCount > 0 || onlyWxPending) && (
    <div className="flex items-center gap-2 flex-wrap">
      <button onClick={() => setOnlyWxPending(false)}
        className={`h-8 px-3 rounded-full border text-xs font-medium ${!onlyWxPending ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-500 bg-white"}`}>ทั้งหมด ({rows.length})</button>
      <button onClick={() => setOnlyWxPending(true)}
        className={`h-8 px-3 rounded-full border text-xs font-medium ${onlyWxPending ? "border-amber-400 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 bg-white"}`}>💬 WeChat รอกรอกยอดบาท ({wxPendingCount})</button>
    </div>
  );
  // ช่อง "ยอด" ของแต่ละแถว: WeChat (รอกรอก/฿) · จ่ายจากยอดคงเหลือ (¥) · โอนธนาคาร (฿)
  const amountCell = (r: Record<string, unknown>) => {
    const cn = +(isWechat(r) ? txWxTotalRmb(r) : txChinaRmb(r)).toFixed(2);   // WeChat = บิล + ค่าส่ง
    if (isWechat(r)) return isWxPending(r)
      ? <span className="inline-flex flex-col items-end"><span className="font-bold text-slate-700">¥{fmt(cn)}</span><span className="text-[10px] font-medium rounded-full px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700">💬 รอกรอกยอดบาท</span></span>
      : <span className="inline-flex flex-col items-end"><span className="font-bold text-emerald-700">฿{fmt(num(r.amount_transferred_thb))}</span><span className="text-[10px] font-medium text-emerald-700">💬 WeChat ¥{fmt(cn)}</span></span>;
    if (isBalanceOnly(r)) return <span className="inline-flex flex-col items-end"><span className="font-bold text-orange-600">¥{fmt(cn)}</span><span className="text-[10px] font-medium text-orange-600">จ่ายจากยอดคงเหลือ</span></span>;
    return <span className="font-bold text-emerald-700">฿{fmt(num(r.amount_transferred_thb))}</span>;
  };

  // ใบสรุป + ป๊อปอัปจัดการ (ใช้ร่วม มือถือ/จอคอม)
  const overlays = (<>
      {receipt && <TransferReceiptPopup t={receipt} onClose={() => setReceipt(null)}
        onFillThb={isWxPending(receipt) ? fillThb : undefined}
        onLinkSlips={() => { const raw = rows.find(x => String(x.id) === String(receipt.transfer_id)); if (raw) { setLinkTarget(raw); setReceipt(null); } }}
        onEdit={onGo ? () => { const raw = rows.find(x => String(x.id) === String(receipt.transfer_id)); if (raw) { setEditTarget(raw); setReceipt(null); } } : undefined}
        onDelete={canDelete ? () => { const raw = rows.find(x => String(x.id) === String(receipt.transfer_id)); if (raw) { setDelTarget(raw); setReceipt(null); } } : undefined} />}
      {linkTarget && <LinkSlipsPopup transfer={linkTarget} onClose={() => setLinkTarget(null)} onSaved={() => { setLinkTarget(null); loadList(); }} />}
      {delTarget && (
        <ConfirmPopup title="ลบรายการโอนนี้?" message={`เลขโอน ${String(delTarget.transfer_no ?? "—")} · ฿${fmt(num(delTarget.amount_transferred_thb))} — ระบบจะคืนยอดบิลที่ตัดในรอบนี้กลับให้`}
          confirmText="ลบ + คืนยอด" tone="rose" onCancel={() => setDelTarget(null)} onConfirm={() => removeTransfer(delTarget)} />
      )}
      {editTarget && (
        <ConfirmPopup title="แก้ไขรายการโอนนี้?" message={`เลขโอน ${String(editTarget.transfer_no ?? "—")} · ฿${fmt(num(editTarget.amount_transferred_thb))} — ระบบจะคืนยอดบิลกลับ แล้วเปิดหน้าโอนพร้อมข้อมูลเดิมให้แก้ต่อ`}
          confirmText="แก้ไข (คืนยอด+เริ่มใหม่)" onCancel={() => setEditTarget(null)} onConfirm={() => removeTransfer(editTarget, true)} />
      )}
  </>);

  // ---- จอคอม: ตาราง (MiniTable) — กดแถวเปิดใบสรุป ----
  if (desk) {
    const linesOf = (r: DRow) => Array.isArray(r.lines) ? (r.lines as DRow[]) : [];
    const cnRmb = (r: DRow) => +linesOf(r).filter(l => l.kind === "china").reduce((a, l) => a + num(l.paid_rmb), 0).toFixed(2);
    const cols: MiniColumn<DRow>[] = [
      { key: "no", header: "เลขโอน", width: "9rem", sortValue: r => String(r.transfer_no ?? ""), cell: r => <span className="font-semibold text-slate-800">{String(r.transfer_no ?? "—")}</span> },
      { key: "date", header: "วันที่โอน", width: "7.5rem", sortValue: r => String(r.transfer_date ?? ""), cell: r => <span className="text-slate-500">{String(r.transfer_date ?? "—")}</span> },
      { key: "ref", header: "เลขอ้างอิง", width: "minmax(8rem,1fr)", sortValue: r => String(r.ref_no ?? ""), cell: r => <span className="block truncate text-slate-500">{String(r.ref_no ?? "") || "—"}</span> },
      { key: "cn", header: "บิลจีน", width: "5rem", align: "right", sortValue: r => linesOf(r).filter(l => l.kind === "china").length, cell: r => linesOf(r).filter(l => l.kind === "china").length },
      { key: "cw", header: "CTW", width: "4.5rem", align: "right", sortValue: r => linesOf(r).filter(l => l.kind === "ctw").length, cell: r => linesOf(r).filter(l => l.kind === "ctw").length },
      { key: "rmb", header: "บิลจีน ¥", width: "8rem", align: "right", sortValue: cnRmb, cell: r => <span className="text-slate-600">¥{fmt(cnRmb(r))}</span> },
      { key: "thb", header: "โอนจริง", width: "10rem", align: "right", sortValue: r => num(r.amount_transferred_thb), cell: r => amountCell(r) },
    ];
    return (
      <div className="space-y-4">
        {wxFilterBar}
        <div className="bg-white rounded-2xl border border-slate-200 p-3">
          <MiniTable rows={shownRows} columns={cols} rowKey={r => String(r.id)}
            searchText={r => `${String(r.transfer_no ?? "")} ${String(r.ref_no ?? "")} ${String(r.transfer_date ?? "")} ${linesOf(r).map(l => String(l.label ?? "")).join(" ")}`}
            searchPlaceholder="ค้นหาเลขโอน / เลขอ้างอิง / ชื่อร้าน…"
            onRowClick={r => setReceipt(buildTransferReceipt(r, pmap))}
            countUnit="รายการ"
            title={<span className="text-sm text-slate-600">กดแถวเพื่อดูใบสรุป</span>} />
        </div>
        {overlays}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {wxFilterBar}
      {shownRows.map((r) => {
        const ls = Array.isArray(r.lines) ? (r.lines as Record<string, unknown>[]) : [];
        const cn = ls.filter(l => l.kind === "china").length, cw = ls.filter(l => l.kind === "ctw").length;
        const id = String(r.id);
        return (
          <Card key={id}>
            <button onClick={() => setReceipt(buildTransferReceipt(r, pmap))} className="w-full flex justify-between items-start gap-2 text-left">
              <div className="min-w-0">
                <div className="font-semibold text-slate-800">{String(r.transfer_no ?? "—")}</div>
                <div className="text-xs text-slate-400">{String(r.transfer_date ?? "—")}{r.ref_no ? ` · ${String(r.ref_no)}` : ""}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">บิลจีน {cn} · CTW {cw}</div>
              </div>
              <div className="text-right flex-shrink-0">
                {amountCell(r)}
                <div className="text-[11px] text-slate-400 mt-1">แตะดูใบสรุป ›</div>
              </div>
            </button>
          </Card>
        );
      })}
      {overlays}
    </div>
  );
}

// ---------------- โอนเข้าบัญชีจีน ----------------
// mode="wechat" = เมนู "โอนตรง WeChat" — ใช้หน้าเดียวกัน (เลือกบิล/draft/บันทึก ชุดเดียว) แต่:
//   ไม่มีเรท/ยอดคงเหลือ/บัญชี CTW/บิลค่าส่ง-VAT · แนบสลิป WeChat · ยอดหยวน = บิลที่เลือก · ยอดบาทกรอกทีหลังได้ (ป้าย "รอกรอกยอดบาท")
function TransferPage({ preselect = [], onConsumePreselect, mode = "bank" }: { preselect?: string[]; onConsumePreselect?: () => void; mode?: "bank" | "wechat" }) {
  const wx = mode === "wechat";
  const draftKey = wx ? "china-wx-draft" : "china-tx-draft";   // แยก draft กันสองเมนูทับกัน
  const [wxThb, setWxThb] = useState("");                 // WeChat: ยอดบาทจาก LINE (เว้นว่าง = รอกรอก)
  const [wxFiles, setWxFiles] = useState<string[]>([]);   // WeChat: สลิป/หลักฐาน (ไฟล์ส่วนตัว china_pay)
  const [wxShip, setWxShip] = useState("");               // WeChat: ค่าส่ง (¥) ใส่เอง — จ่ายรวมใน WeChat ครั้งเดียวกัน
  const toast = useToast();
  const celebrate = useCelebrate();
  const desk = useDesk();   // จอคอม = 2 คอลัมน์จบในจอเดียว (ไม่ใช้ step) · มือถือ = 2 ขั้นเหมือนเดิม
  const [step, setStep] = useState(1);   // 1=เลือกบิลจีน · 2=แนบสลิป+เลือกบิล CTW ที่ตัด+บันทึก (จบในขั้นนี้)
  const [ocrBusy, setOcrBusy] = useState(false);   // กำลังอ่านยอดจากสลิป
  const slipInputRef = useRef<HTMLInputElement>(null);
  const [slipUploading, setSlipUploading] = useState(false);
  const [savedTransfer, setSavedTransfer] = useState<Record<string, unknown> | null>(null);   // หลังโอน → popup พิมพ์/ส่งไลน์
  const [sendingTxLine, setSendingTxLine] = useState(false);
  const [pending, setPending] = useState<Record<string, unknown>[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pay, setPay] = useState<Record<string, string>>({});   // จำนวนที่โอนต่อบิล (¥) รอบนี้ — รวมค่าโอนแล้ว (ตัวนี้ใช้คำนวณ/บันทึก)
  const [payTyped, setPayTyped] = useState<Record<string, string>>({});   // ยอดที่ผู้ใช้แก้เอง (ยังไม่รวมค่าโอน) — มีเฉพาะบิลที่แก้
  const [fees, setFees] = useState<Record<string, string>>({});   // ค่าโอน (¥) ต่อบิลที่แก้เอง (บิลใหม่ที่ไม่มีค่าโอนในบิล) · ว่าง = อัตโนมัติตามชั้นยอด
  const [thbSel, setThbSel] = useState<Set<string>>(new Set());  // บิลค่าส่ง/VAT (บาท) ที่เลือกตัดรอบนี้
  const thbToggle = (id: string) => setThbSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const [showBills, setShowBills] = useState(true);   // ย่อ/ขยายการ์ด "ยอดที่ต้องโอนรอบนี้" (default ขยาย)
  const [useBalance, setUseBalance] = useState(true);           // สวิตช์ใช้ยอดคงเหลือบัญชีจีน (default เปิด)
  const [balanceUse, setBalanceUse] = useState("");             // ยอดคงเหลือที่จะใช้ (¥) — เว้นว่าง = ใช้เต็มเท่าที่มี
  const [balanceEdit, setBalanceEdit] = useState(false);        // เปิดช่องแก้ยอดที่จะใช้
  const [amount, setAmount] = useState("");
  const [refNo, setRefNo] = useState("");                       // หมายเลข/เลขอ้างอิงการโอน
  const [rate, setRate] = useState("");
  const [noThb, setNoThb] = useState(true);   // ติ๊ก "ไม่ต้องโอนเงินไทย" (โผล่เฉพาะตอนยอดคงเหลือพอจ่ายครบ)
  const [transferDate, setTransferDate] = useState(today());
  const [txSlips, setTxSlips] = useState<TxSlip[]>([]);
  const slipKeys = txSlips.map(s => s.key).filter(Boolean);   // เฉพาะที่มีไฟล์จริง (รายการกรอกมือ key ว่าง)
  const slipSum = txSlips.reduce((a, s) => a + num(s.amount), 0);
  const [lightbox, setLightbox] = useState<string | null>(null);   // รูปสลิปกดดูเต็มจอ
  const [slipProgress, setSlipProgress] = useState<{ done: number; total: number } | null>(null);   // ความคืบหน้าอ่านสลิป
  const [slipLinkIdx, setSlipLinkIdx] = useState<number | null>(null);   // index รายการโอนที่กำลังเลือกบิล CTW ให้ตัด
  const [linkTab, setLinkTab] = useState<"ISG" | "IG">("ISG");           // แท็บกลุ่มบริษัทในป๊อปอัปจับคู่
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [balance, setBalance] = useState<{ thb: number; rmb: number }>({ thb: 0, rmb: 0 });
  const [loading, setLoading] = useState(true);
  useScrollLock(slipLinkIdx !== null || lightbox !== null || savedTransfer !== null);   // ล็อก scroll พื้นหลังเวลาเปิด popup

  // CTW ที่ยังไม่ตัด (รองรับตัดบางส่วน) — ยอดตัดเก็บแยกในแต่ละรายการโอน (txSlips[].cuts)
  const [ctw, setCtw] = useState<Record<string, unknown>[]>([]);
  // ข้อมูลบัญชีปลายทาง (partners) แมปด้วยชื่อ name_th → ใช้โชว์บัญชีปลายทาง
  const [partnerByName, setPartnerByName] = useState<Record<string, Record<string, unknown>>>({});

  const loadAll = useCallback(() => {
    setLoading(true);
    const fPending = encodeURIComponent(JSON.stringify({ status: { type: "text", value: "รอโอน" } }));
    Promise.all([
      apiFetch(`/api/master-v2/china-bills?limit=200&filters=${fPending}&sort_by=bill_date&sort_dir=desc`).then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch(`/api/china-pay/balance`).then(r => r.json()).catch(() => ({ rmb: 0, thb: 0 })),
      apiFetch(`/api/master-v2/ctw-bills?limit=500&sort_by=doc_date&sort_dir=desc`).then(r => r.json()).catch(() => ({ data: [] })),
      apiFetch(`/api/master-v2/partners?limit=500`).then(r => r.json()).catch(() => ({ data: [] })),
    ]).then(([p, bj, c, pn]) => {
      setPending(p.data ?? []);
      // ยอดคงเหลือบัญชีจีน = leftover รวมจากการโอน (auto) + ปรับมือ — มาจาก endpoint เดียวกับ Dashboard
      setBalance({ thb: num(bj.thb), rmb: num(bj.rmb) });
      setCtw((c.data ?? []).filter((r: Record<string, unknown>) => !r.cleared_at));
      const map: Record<string, Record<string, unknown>> = {};
      (pn.data ?? []).forEach((x: Record<string, unknown>) => { const k = String(x.name_th ?? "").trim(); if (k) map[k] = x; });
      setPartnerByName(map);
    }).finally(() => setLoading(false));
  }, []);
  useEffect(() => { loadAll(); }, [loadAll]);

  // ---- Auto-save draft (localStorage) — เผลอปิดแล้วเปิดใหม่ → คืนค่า ----
  const draftRestored = useRef(false);
  useEffect(() => {
    if (draftRestored.current) return;
    draftRestored.current = true;
    if (preselect.length) return;   // มาจาก deep-link "กดโอน" → ไม่ต้องคืน draft
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (typeof d.wxThb === "string") setWxThb(d.wxThb);
      if (Array.isArray(d.wxFiles)) setWxFiles(d.wxFiles.map(String));
      if (typeof d.wxShip === "string") setWxShip(d.wxShip);
      if (Array.isArray(d.sel) && d.sel.length) setSel(new Set(d.sel.map(String)));
      if (d.pay && typeof d.pay === "object") setPay(d.pay as Record<string, string>);
      if (d.payTyped && typeof d.payTyped === "object") setPayTyped(d.payTyped as Record<string, string>);
      if (d.fees && typeof d.fees === "object") setFees(d.fees as Record<string, string>);
      if (Array.isArray(d.thbSel) && d.thbSel.length) setThbSel(new Set(d.thbSel.map(String)));
      if (typeof d.amount === "string") setAmount(d.amount);
      if (typeof d.refNo === "string") setRefNo(d.refNo);
      if (typeof d.note === "string") setNote(d.note);
      if (typeof d.useBalance === "boolean") setUseBalance(d.useBalance);
      if (typeof d.balanceUse === "string") setBalanceUse(d.balanceUse);
      if (Array.isArray(d.txSlips)) setTxSlips(d.txSlips as TxSlip[]);
      if (typeof d.step === "number") setStep(Math.min(2, d.step));   // เหลือแค่ 2 ขั้น (เผื่อ draft เก่ามี step 3)
      toast.success("คืนค่างานที่ทำค้างไว้");
    } catch { /* draft เสีย — ข้าม */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const hasData = sel.size > 0 || thbSel.size > 0 || txSlips.length > 0 || num(amount) > 0 || wxFiles.length > 0 || num(wxThb) > 0 || num(wxShip) > 0;
    try {
      if (hasData) localStorage.setItem(draftKey, JSON.stringify({
        sel: [...sel], pay, payTyped, fees, thbSel: [...thbSel],
        amount, refNo, note, useBalance, balanceUse, txSlips, step,
        ...(wx ? { wxThb, wxFiles, wxShip } : {}),
      }));
      else localStorage.removeItem(draftKey);
    } catch { /* noop */ }
  }, [sel, pay, payTyped, fees, thbSel, amount, refNo, note, useBalance, balanceUse, txSlips, step, wx, wxThb, wxFiles, wxShip, draftKey]);

  // โหลดเรท R1 ตาม "วันที่โอน" (ถ้าไม่มีเรทวันนั้น → ว่าง = รอเรทเงิน)
  useEffect(() => {
    if (!transferDate) { setRate(""); return; }
    apiFetch("/api/master-v2/daily-rates?limit=90&sort_by=rate_date&sort_dir=desc")
      .then(r => r.json()).then(j => {
        const row = (j.data ?? []).find((x: Record<string, unknown>) => String(x.rate_date) === transferDate);
        setRate(row ? String(num(row.rate)) : "");
      }).catch(() => {});
  }, [transferDate]);

  const r1 = num(rate);
  const hasRate = r1 > 0;
  // ยอดต่อบิล (¥) — รวม+ค่าโอน, หักที่โอนแล้วสะสม = คงเหลือ
  const billTotalRmb = (r: Record<string, unknown>) => num(r.amount_rmb) + num(r.fee_rmb);
  const billRemainRmb = (r: Record<string, unknown>) => Math.max(0, billTotalRmb(r) - num(r.paid_rmb));

  // มาจากหน้า "บิลจีนทั้งหมด" (กดโอน) → เลือกบิลให้อัตโนมัติ
  useEffect(() => {
    if (!preselect.length || pending.length === 0) return;
    const valid = pending.filter(r => preselect.includes(String(r.id)));
    const vChina = valid.filter(r => !isThbBill(r)), vThb = valid.filter(r => isThbBill(r));
    if (vChina.length) {
      setSel(new Set(vChina.map(r => String(r.id))));
      setPayTyped({});
      setPay(Object.fromEntries(vChina.map(r => [String(r.id), String(Math.max(0, num(r.amount_rmb) + num(r.fee_rmb) - num(r.paid_rmb)))])));
    }
    if (vThb.length) setThbSel(new Set(vThb.map(r => String(r.id))));
    onConsumePreselect?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselect, pending]);

  const toggle = (id: string, remainRmb: number) => setSel(s => {
    const n = new Set(s);
    setPayTyped(p => { if (!(id in p)) return p; const q = { ...p }; delete q[id]; return q; });
    setFees(p => { if (!(id in p)) return p; const q = { ...p }; delete q[id]; return q; });
    if (n.has(id)) { n.delete(id); setPay(p => { const q = { ...p }; delete q[id]; return q; }); }
    else { n.add(id); setPay(p => ({ ...p, [id]: String(remainRmb) })); }   // default = ยอดคงเหลือของบิล (¥) แก้ตัดบางส่วนได้
    return n;
  });
  // แก้ยอดบิลเอง = ยอดก่อนค่าโอน → บวกค่าโอนตามชั้นของ "ยอดที่พิมพ์" (ไม่ใช่ชั้นยอดเต็มบิล) — เจ้าของสั่ง 2026-11-30
  const editPay = (r: Record<string, unknown>, v: string) => {
    const id = String(r.id);
    const { total } = partialPayWithFee(num(v), billRemainRmb(r), num(r.fee_rmb));
    setPayTyped(p => ({ ...p, [id]: v }));
    setPay(p => ({ ...p, [id]: v.trim() === "" ? "" : String(total) }));
  };
  const partFeeOf = (id: string): number => {
    if (!(id in payTyped)) return 0;
    const r = pending.find(p => String(p.id) === id);
    return r ? partialPayWithFee(num(payTyped[id]), billRemainRmb(r), num(r.fee_rmb)).fee : 0;
  };
  // ค่าโอนตอนโอนให้ขนส่ง (เจ้าของสั่ง 2026-12-05): บิลใหม่ไม่มีค่าโอนในบิล → คิดค่าโอนต่อบิลที่นี่
  //  อัตโนมัติตามชั้นของยอดที่ตัดรอบนี้ แก้ทับได้ (ลบให้ว่าง = กลับอัตโนมัติ) · บิลเก่าที่ยังมีค่าโอนในบิลใช้สูตรตัดบางส่วนเดิม (partFeeOf)
  //  · โอนตรง WeChat ไม่มีค่าโอน (ไม่ผ่านขนส่ง)
  const billHasOldFee = (id: string) => num(pending.find(p => String(p.id) === id)?.fee_rmb) > 0;
  const feeAutoOf = (id: string) => feeFor(num(pay[id]));
  const newFeeOf = (id: string): number => {
    if (wx || billHasOldFee(id) || num(pay[id]) <= 0) return 0;
    const v = fees[id];
    return v !== undefined && v.trim() !== "" ? Math.max(0, num(v)) : feeAutoOf(id);
  };
  const newFeeTotalRmb = [...sel].reduce((a, id) => a + newFeeOf(id), 0);
  // ยอด ¥ ที่ต้องจ่ายรอบนี้ = ตัดบิล (ช่องต่อบิล · บิลเก่ารวมค่าโอนแล้ว) + ค่าโอนบิลใหม่ → ใช้คิดเรต/ยอดโอน/ยอดคงเหลือ
  const selectedRmb = useMemo(() => [...sel].reduce((a, id) => a + num(pay[id]), 0), [sel, pay]) + newFeeTotalRmb;

  // ---- บิลค่าส่ง / VAT (บาท) ----
  const pendingChina = useMemo(() => pending.filter(r => !isThbBill(r)), [pending]);
  const pendingThb   = useMemo(() => pending.filter(r => isThbBill(r)), [pending]);
  const shippingSelTotal = useMemo(() => pendingThb.filter(r => thbSel.has(String(r.id)) && r.is_shipping).reduce((a, r) => a + num(r.amount_thb), 0), [pendingThb, thbSel]);
  const vatSelTotal      = useMemo(() => pendingThb.filter(r => thbSel.has(String(r.id)) && r.vat_type).reduce((a, r) => a + num(r.amount_thb), 0), [pendingThb, thbSel]);
  const thbSelTotal = shippingSelTotal + vatSelTotal;

  // ===== สูตรคำนวณตามชีต Excel =====
  const transferred = num(amount);                            // โอนจริง (฿)
  const chinaRemainThb = transferred - thbSelTotal;           // คงเหลือ = โอนจริง − ค่าส่ง/VAT (฿)
  const tierBasisThb = Math.max(0, chinaRemainThb);          // เงินที่เหลือไว้ซื้อหยวน (฿)
  // ★ ชั้นเรทดูจาก "จำนวนหยวนที่ซื้อได้" ไม่ใช่จำนวนบาท (บันไดร้านรับโอนเป็น ¥)
  const bought = hasRate ? buyRmbWithThb(tierBasisThb, r1) : { tierIdx: 0, rate: 0, rmb: 0 };
  const effRate = bought.rate;
  const activeTier = TIER_NAMES[bought.tierIdx];
  const selectedSum = selectedRmb * effRate;                 // บิลจีนเป็นบาท (฿)
  const roundTotalThb = selectedSum + thbSelTotal;           // ยอดเต็มถ้าไม่ใช้คงเหลือ (฿)
  const chinaYuanBought = bought.rmb;                        // เป็นเงินจีน = คงเหลือ ÷ เรท (¥)
  const shortfallRmb = Math.max(0, selectedRmb - chinaYuanBought); // หัก บช ISG (¥) — ส่วนที่ขาด
  const surplusRmb   = Math.max(0, chinaYuanBought - selectedRmb); // เข้าบัญชีจีน ส่วนต่าง (¥) — ส่วนเกิน
  const needBalance  = hasRate && shortfallRmb > 0.0001;     // เงินโอนไม่พอ → ต้องดึงยอดคงเหลือ
  // ledger: เปลี่ยนแปลงยอดคงเหลือ = +ส่วนเกิน / −ส่วนขาด (= เป็นเงินจีน − บิลจีน)
  const leftoverRmb = surplusRmb - shortfallRmb;
  const leftover = leftoverRmb * effRate;                     // ฿
  const balanceUsedRmb = shortfallRmb;                        // ¥ ที่ดึงจากยอดคงเหลือ
  const balanceUsedThb = shortfallRmb * effRate;
  const chinaInRmb = surplusRmb;                              // เข้าบัญชีจีน (¥)
  const chinaIn = surplusRmb * effRate;                       // ฿
  // ★ ขั้นต่ำที่ต้องโอน = ยอดเต็มรอบนี้ − ยอดคงเหลือที่ใช้ได้ (ถ้าเปิด toggle) — ใช้ได้ไม่เกินมูลค่าบิลจีน
  // ยอดคงเหลือที่ใช้หัก (¥) — ปกติใช้เต็มเท่าที่มี (ไม่เกินมูลค่าบิลจีน) · ถ้ากรอกเอง ใช้ตามนั้น (ไม่เกินเพดาน)
  const coverCap = Math.min(balance.rmb, selectedRmb);
  const chinaCoverRmb = useBalance ? (balanceUse.trim() !== "" ? Math.min(num(balanceUse), coverCap) : coverCap) : 0;
  const chinaCoverThb = chinaCoverRmb * effRate;
  const minTransfer = Math.max(0, roundTotalThb - chinaCoverThb);
  const belowMin = hasRate && (selectedRmb > 0 || thbSelTotal > 0) && transferred < minTransfer - 0.001;
  // โอนได้ไหม: คงเหลือต้องไม่ติดลบ + ต้องไม่น้อยกว่าขั้นต่ำ
  const invalid = chinaRemainThb < -0.001 || belowMin;

  // ===== จ่ายจากยอดคงเหลือล้วน (ไม่ต้องโอนเงินไทย / ไม่ต้องแนบสลิป) =====
  // ติ๊กโผล่เมื่อ: มีบิลจีน · ไม่มีบิลค่าส่ง/VAT (ต้องจ่ายเป็นบาท) · เปิดใช้ยอดคงเหลือ · ยอดคงเหลือที่ใช้ครอบบิลจีนครบ
  const balanceCoversAll = !wx && sel.size > 0 && thbSel.size === 0 && useBalance && selectedRmb > 0 && chinaCoverRmb >= selectedRmb - 0.001;
  // ไม่ได้ซื้อหยวนรอบนี้ → ไม่ใช้เรทเลย (ไม่ต้องมีเรท · ไม่บันทึกเรท · ใบสรุปไม่โชว์แถวเรท) — เจ้าของสั่ง 2026-11-12
  const noThbMode = balanceCoversAll && noThb;
  // ===== โอนตรง WeChat: ยอดบาทจาก LINE (เว้นว่าง = รอกรอก) → เรท = ฿ ÷ ¥ (ไม่ใช้เรทรายวัน/ชั้นเรท) =====
  const wxThbNum = wx ? num(wxThb) : 0;
  const wxShipNum = wx ? Math.max(0, num(wxShip)) : 0;           // ค่าส่ง (¥)
  const wxTotalRmb = selectedRmb + wxShipNum;                     // ยอดจ่ายผ่าน WeChat = บิล + ค่าส่ง
  const wxRate = wxThbNum > 0 && wxTotalRmb > 0 ? +(wxThbNum / wxTotalRmb).toFixed(4) : 0;   // เรท ฿ ÷ ¥ (รวมค่าส่ง)

  // ===== ประมาณการเรท (หน้าเลือกบิลเท่านั้น) =====
  // คิดชั้นเรทจาก "ยอดหลังหักยอดคงเหลือจีน" (บิลจีน − คงเหลือ) เพื่อโชว์ยอดที่ต้องโอนโดยประมาณ
  // ★ ไม่ใช้ในตอนสรุป/ใบเสร็จ — ตอนนั้นยังคิดจาก (ยอดโอนจริง − ค่าส่ง/VAT) ตามเดิม
  const afterBalanceRmb = Math.max(0, selectedRmb - chinaCoverRmb);   // ยอดหลังหักยอดคงเหลือจีน (¥)
  const previewRate = hasRate ? rateForRmb(afterBalanceRmb, r1) : 0;  // ชั้นเรทจากจำนวนหยวนตรง ๆ
  const previewTier = TIER_NAMES[tierIdxForRmb(afterBalanceRmb)];
  const previewMinTransfer = afterBalanceRmb * previewRate + thbSelTotal;   // ยอดที่ต้องโอน (ประมาณ)

  // ตัด/เคลียร์ บิล CTW (ตัดบางส่วนได้: cleared_amount สะสม)
  const ctwRemain = (r: Record<string, unknown>) => Math.max(0, num(r.net_amount) - num(r.cleared_amount));
  // รวมยอดตัดบิล CTW จากทุกรายการโอน: billId → ยอดรวม (฿)
  const ctwCutByBill = useMemo(() => {
    const m: Record<string, number> = {};
    txSlips.forEach(s => { for (const [bid, v] of Object.entries(s.cuts ?? {})) m[bid] = (m[bid] ?? 0) + num(v); });
    return m;
  }, [txSlips]);
  const ctwSelDerived = Object.keys(ctwCutByBill).filter(bid => ctwCutByBill[bid] > 0.0001);   // บิลที่ถูกตัด (ยอด > 0)
  const anyChinaOver = [...sel].some(id => { const r = pending.find(p => String(p.id) === id); return !!r && num(pay[id]) > billRemainRmb(r) + 0.001; });

  // อัปโหลดสลิป (จากปุ่มข้างช่องจำนวนเงิน) → เพิ่มเข้า slip → effect อ่านยอดอัตโนมัติ
  // แนบสลิปหลายใบ — อัปโหลด + AI อ่าน (ธนาคาร/ยอด/เวลา) ต่อใบ → เพิ่มเข้ารายการ + รวมยอดเข้าช่อง
  const uploadSlip = async (files: FileList) => {
    setSlipUploading(true);
    try {
      const fileArr = Array.from(files);
      const added: TxSlip[] = [];
      let failCount = 0;
      for (let idx = 0; idx < fileArr.length; idx++) {
        setSlipProgress({ done: idx, total: fileArr.length });
        const f = fileArr[idx];
        const j = await uploadChinaPayFile(f, "china-transfers");
        if (!j.r2_key) { if (j.error) toast.error(j.error); continue; }
        const slip: TxSlip = { key: j.r2_key, bank: "", amount: 0, at: "" };
        // AI อ่าน (เฉพาะรูป ไม่ใช่ PDF)
        if (!String(j.r2_key).toLowerCase().endsWith(".pdf")) {
          setOcrBusy(true);
          try {
            const ores = await apiFetch("/api/china-pay/ocr-slip-extract", {
              method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: j.r2_key }),
            });
            const oj = await ores.json().catch(() => ({}));
            if (oj.amount) slip.amount = num(oj.amount);
            if (oj.bank) slip.bank = String(oj.bank);
            if (oj.datetime) slip.at = toDatetimeLocal(String(oj.datetime));
            // อ่านยอดไม่ได้ → ลองอ่านแบบ "ยอดอย่างเดียว" ซ้ำ (แม่นกว่าในบางสลิป)
            if (!slip.amount) {
              const o2 = await apiFetch("/api/china-pay/ocr-slip", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: j.r2_key }),
              }).then(r => r.json()).catch(() => ({}));
              if (o2.amount) slip.amount = num(o2.amount);
            }
          } catch { /* OCR พลาด — ผู้ใช้กรอกเอง */ }
          finally { setOcrBusy(false); }
          if (!slip.amount) failCount++;
        }
        added.push(slip);
      }
      if (added.length) {
        setTxSlips(prev => {
          const next = [...prev, ...added];
          setAmount(String(+next.reduce((a, s) => a + num(s.amount), 0).toFixed(2)));   // รวมยอด → ช่องจำนวนเงิน (แก้ทับได้)
          return next;
        });
        if (failCount > 0) toast.error(`อ่านยอดไม่ออก ${failCount} ใบ — กรอกยอดเองในรายการสลิป`);
        else toast.success(`แนบ ${added.length} สลิป — AI อ่านยอดให้แล้ว ตรวจสอบก่อนบันทึก`);
      }
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSlipUploading(false); setSlipProgress(null); if (slipInputRef.current) slipInputRef.current.value = ""; }
  };

  // แก้ field ของสลิป + ลบ — แล้วรวมยอดใหม่เข้าช่องจำนวนเงิน
  const setSlipField = (i: number, patch: Partial<TxSlip>) => {
    setTxSlips(prev => {
      const next = prev.map((s, idx) => idx === i ? { ...s, ...patch } : s);
      if ("amount" in patch) setAmount(String(+next.reduce((a, s) => a + num(s.amount), 0).toFixed(2)));
      return next;
    });
  };
  const removeSlip = (i: number) => {
    setTxSlips(prev => {
      const next = prev.filter((_, idx) => idx !== i);
      setAmount(next.length ? String(+next.reduce((a, s) => a + num(s.amount), 0).toFixed(2)) : "");
      return next;
    });
  };
  // เพิ่มรายการโอน "กรอกยอดเอง" (ไม่มีรูปสลิป) — key ว่าง = ไม่มีไฟล์
  const addManualSlip = () => setTxSlips(prev => [...prev, { key: "", bank: "", amount: 0, at: "" }]);
  // ยอดตัดบิล CTW ที่ "รายการอื่น" (สลิปอื่น) ตัดไปแล้ว — กันตัดเกินยอดค้าง
  const otherSlipsCut = (slipIdx: number, billId: string, slips: TxSlip[]) =>
    slips.reduce((a, t, j) => a + (j === slipIdx ? 0 : num((t.cuts ?? {})[billId])), 0);
  // เพดานยอดตัดของรายการ i ต่อบิล billId = min(ยอดโอนรายการนี้ − ที่ตัดบิลอื่นในรายการนี้, ยอดค้างบิล − ที่รายการอื่นตัด)
  const cutCap = (slip: TxSlip, slipIdx: number, billId: string, slips: TxSlip[]) => {
    const usedOtherBills = Object.entries(slip.cuts ?? {}).reduce((a, [bid, v]) => a + (bid === billId ? 0 : num(v)), 0);
    const slipLeft = Math.max(0, num(slip.amount) - usedOtherBills);
    const bill = ctw.find(x => String(x.id) === billId) ?? {};
    const billLeft = Math.max(0, ctwRemain(bill) - otherSlipsCut(slipIdx, billId, slips));
    return Math.min(slipLeft, billLeft);
  };
  // สลับเลือก/ยกเลิกบิลในรายการ i — ติ๊ก → ตั้งยอดตัด = ยอดโอนรายการนี้ (ไม่เกินยอดค้างที่เหลือ)
  const toggleSlipBill = (i: number, billId: string) => {
    setTxSlips(prev => prev.map((s, idx) => {
      if (idx !== i) return s;
      const cuts = { ...(s.cuts ?? {}) };
      if (billId in cuts) delete cuts[billId];
      else cuts[billId] = +cutCap(s, i, billId, prev).toFixed(2);
      return { ...s, cuts };
    }));
  };
  // แก้ยอดตัดของรายการ i ต่อบิล billId (กันเกินเพดาน)
  const setSlipCut = (i: number, billId: string, raw: string) => {
    setTxSlips(prev => prev.map((s, idx) => {
      if (idx !== i) return s;
      const capped = Math.min(num(raw), cutCap(s, i, billId, prev));
      return { ...s, cuts: { ...(s.cuts ?? {}), [billId]: +Math.max(0, capped).toFixed(2) } };
    }));
  };
  // อัปโหลดรูปให้รายการโอนใบ i (ทั้งสลิปและรายการกรอกเอง) → ตั้ง key + AI อ่านยอด/ธนาคารให้
  const uploadSlipImageFor = async (i: number, file: File) => {
    setSlipUploading(true);
    try {
      const j = await uploadChinaPayFile(file, "china-transfers");
      if (!j.r2_key) { toast.error(j.error || "อัปโหลดรูปไม่สำเร็จ"); return; }
      setSlipField(i, { key: j.r2_key });
      if (!String(j.r2_key).toLowerCase().endsWith(".pdf")) {
        setOcrBusy(true);
        try {
          const oj = await apiFetch("/api/china-pay/ocr-slip-extract", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: j.r2_key }),
          }).then(r => r.json()).catch(() => ({}));
          const patch: Partial<TxSlip> = {};
          if (oj.amount) patch.amount = num(oj.amount);
          if (oj.bank) patch.bank = String(oj.bank);
          if (Object.keys(patch).length) setSlipField(i, patch);
          else toast.error("อ่านยอดจากรูปไม่ออก — กรอกยอดเอง");
        } catch { /* ผู้ใช้กรอกเอง */ }
        finally { setOcrBusy(false); }
      }
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSlipUploading(false); }
  };

  // ส่งสรุปการโอนเข้า LINE (อัตโนมัติถ้าตั้ง Bot / ไม่งั้น share) + แนบลิงก์เปิดแอป
  const sendTransferLine = async (t: Record<string, unknown>) => {
    const ls = Array.isArray(t.lines) ? (t.lines as Record<string, unknown>[]) : [];
    const cn = ls.filter(l => l.kind === "china"), cw = ls.filter(l => l.kind === "ctw");
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const link = t.transfer_id ? `${origin}/app/china-pay?transfer=${String(t.transfer_id)}` : `${origin}/app/china-pay`;
    let text = `💸 โอนเงินจีนสำเร็จ\nเลขโอน: ${String(t.transfer_no ?? "—")}\nวันที่: ${String(t.date ?? "")} ${String(t.at ?? "")}\n`;
    if (t.ref_no) text += `เลขอ้างอิง: ${String(t.ref_no)}\n`;
    text += isWechat(t) ? `${WECHAT_TAG}\n` + wechatRows(t).map(r => `${r.l}: ${r.r}`).join("\n")
      : isBalanceOnly(t) ? `จ่ายจากยอดคงเหลือจีน: ¥${fmt(+txChinaRmb(t).toFixed(2))} (ไม่มีโอนเงินไทย)` : `โอนจริง: ${fmtTransferred(t.transferred)}`;
    if (cn.length) text += `\n\nบิลจีน:\n` + cn.map(l => {
      const sp = (l.sup ?? {}) as Record<string, unknown>;
      const acc = sp.account_number ? `\n   บัญชี ${String(sp.account_number)}` : "";
      const bn = sp.bank_name_brief ? ` · ${String(sp.bank_name_brief)}` : "";
      return `• ${String(l.label)} ¥${fmt(num(l.paid_rmb))}${acc}${bn}`;
    }).join("\n");
    if (cw.length) text += `\n\nบิล CTW:\n` + cw.map(l => `• ${String(l.label)} ฿${fmt(num(l.paid_thb))}`).join("\n");
    setSendingTxLine(true);
    try {
      const res = await apiFetch("/api/china-pay/line-push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, purpose: "transfer", button: { label: "เปิดใบสรุปการโอน", url: link } }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { toast.success("ส่งเข้า LINE กลุ่มแล้ว"); return; }
      if (j.needConfig) toast.error("ยังไม่ได้ตั้งค่า LINE Bot — เปิดให้เลือกกลุ่มเอง");
      else toast.error(j.error ?? "ส่ง LINE ไม่ได้ — เปิดให้เลือกกลุ่มเอง");
      window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank");
    } catch { window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank"); }
    finally { setSendingTxLine(false); }
  };

  // ปุ่มเดียว: ตัดบิลจีน + ตัดบิล CTW พร้อมกัน (+ เก็บประวัติ lines/เลขโอน)
  const save = async () => {
    if (wx) {   // โอนตรง WeChat: ต้องมีบิลจีน · ไม่ต้องมีเรท · ยอดบาทเว้นได้ (กรอกทีหลัง)
      if (sel.size === 0) { toast.error("เลือกบิลจีนที่จ่ายผ่าน WeChat ก่อน"); return; }
      if (anyChinaOver) { toast.error("มีบิลที่ใส่ยอดเกิน"); return; }
    } else {
      if (sel.size === 0 && ctwSelDerived.length === 0 && thbSel.size === 0) { toast.error("เลือกบิลที่จะตัดก่อน"); return; }
      if (!noThbMode) {   // โหมดจ่ายจากยอดคงเหลือล้วน ไม่ต้องมีเรท / ไม่มียอดโอนให้ตรวจ
        if (sel.size > 0 && !hasRate) { toast.error("รอเรทเงิน — ใส่เรท R1 ก่อน"); return; }
        if (chinaRemainThb < -0.001) { toast.error("ยอดโอนจริงต้องไม่น้อยกว่าค่าส่ง/VAT"); return; }
        if (belowMin) { toast.error(`ยอดโอนต้องไม่น้อยกว่า ฿${fmt(minTransfer)}`); return; }
      }
    }
    // ค่าที่บันทึก
    //  · ไม่ต้องโอนเงินไทย (balance): โอนจริง ฿0 · ไม่มีเรท · ไม่มีสลิป · ไม่ตัดบิล CTW · ยอดคงเหลือ (¥) ลดเท่ายอดบิลจีน
    //  · WeChat: ยอดบาท = ที่กรอก (0 = รอกรอก) · เรท = ฿ ÷ ¥ · ไม่แตะยอดคงเหลือ (leftover 0) · ไม่ตัด CTW/ค่าส่ง-VAT
    const payMethod: PayMethod = wx ? "wechat" : noThbMode ? "balance" : "bank";
    const sTransferred = wx ? wxThbNum : noThbMode ? 0 : transferred;
    const sRate = wx ? wxRate : noThbMode ? 0 : effRate;
    const sLeftoverRmb = wx ? 0 : noThbMode ? -selectedRmb : leftoverRmb;
    const sLeftoverThb = wx || noThbMode ? 0 : leftover;
    const sBillsThb = wx ? wxThbNum : noThbMode ? 0 : selectedSum;
    const sTxSlips = wx || noThbMode ? [] : txSlips;
    const sSlipKeys = wx ? wxFiles : noThbMode ? [] : slipKeys;
    const NO_THB_NOTE = "จ่ายจากยอดคงเหลือบัญชีจีน (ไม่มีโอนเงินไทย)";   // กันซ้ำตอนแก้ไขรายการเดิมแล้วบันทึกใหม่
    const sNote = noThbMode && !note.includes(NO_THB_NOTE) ? [note.trim(), NO_THB_NOTE].filter(Boolean).join(" · ") : note;
    setSaving(true);
    try {
      const chinaIds = [...sel], ctwIds = wx || noThbMode ? [] : ctwSelDerived, thbIds = wx ? [] : [...thbSel];
      // รายการย่อย (เก็บว่าการโอนนี้ตัดบิลอะไร จำนวนเท่าไหร่)
      const lines = [
        ...chinaIds.map(id => {
          const b = pending.find(p => String(p.id) === id);
          const newFee = +newFeeOf(id).toFixed(2);   // ค่าโอนตอนโอนให้ขนส่ง (บิลใหม่)
          const paidRmb = +(num(pay[id]) + newFee).toFixed(2);   // paid_rmb = ตัดบิล + ค่าโอน
          const feeRmb = +(partFeeOf(id) + newFee).toFixed(2);   // ค่าโอนของบรรทัด (ไม่นับเป็นยอดจ่ายบิล)
          return { kind: "china", bill_id: id, label: String(b?.supplier_label ?? b?.supplier_id ?? ""), paid_rmb: paidRmb, paid_thb: +(paidRmb * sRate).toFixed(2), ...(feeRmb > 0 ? { transfer_fee_rmb: feeRmb } : {}) };
        }),
        ...thbIds.map(id => {
          const b = pending.find(p => String(p.id) === id);
          return { kind: "thb", bill_id: id, label: b ? billTypeLabel(b) : "", paid_thb: num(b?.amount_thb) };
        }),
        ...ctwIds.map(id => {
          const r = ctw.find(x => String(x.id) === id);
          return { kind: "ctw", bill_id: id, label: String(r?.company_name ?? ""), doc_number: String(r?.doc_number ?? ""), paid_thb: Math.max(0, num(ctwCutByBill[id])) };
        }),
        // WeChat: ค่าส่ง (¥) เป็นบรรทัดแยก ไม่ผูกบิล (ยอดบิลไม่เปลี่ยน)
        ...(wx && wxShipNum > 0 ? [{ kind: WX_SHIP, bill_id: "", label: "ค่าส่ง", paid_rmb: +wxShipNum.toFixed(2), paid_thb: +(wxShipNum * sRate).toFixed(2) }] : []),
      ];
      // บันทึก transfer 1 รายการ (ครอบทั้งจีน + CTW) เก็บเลขโอน + lines
      const res = await apiFetch("/api/master-v2/china-transfers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transfer_date: transferDate || today(), bill_ids: chinaIds, bills_total_thb: +sBillsThb.toFixed(2),
          amount_transferred_thb: +sTransferred.toFixed(2),
          rate: sel.size > 0 && sRate > 0 ? sRate : null,
          leftover_thb: sel.size > 0 ? +sLeftoverThb.toFixed(2) : 0,
          leftover_rmb: sel.size > 0 ? +sLeftoverRmb.toFixed(2) : 0,
          ref_no: refNo || null, lines, attachments: sSlipKeys, tx_slips: sTxSlips, note: sNote || null, pay_method: payMethod, actor: "china-app",
        }),
      });
      const j = await res.json();
      if (j.error) { toast.error(j.error); setSaving(false); return; }
      // ตัดบิลจีน → สะสม paid_rmb
      await Promise.all(chinaIds.map(id => {
        const b = pending.find(p => String(p.id) === id);
        const total = num(b?.amount_rmb) + num(b?.fee_rmb);
        const newPaid = +(num(b?.paid_rmb) + num(pay[id]) - partFeeOf(id)).toFixed(2);   // จ่ายแล้ว = ยอดไม่รวมค่าโอนตัดบางส่วน
        const done = newPaid >= total - 0.001;
        return apiFetch(`/api/master-v2/china-bills/${id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          // จ่ายจากยอดคงเหลือล้วน / WeChat ที่ยังไม่มียอดบาท → ไม่แตะเรทของบิล (WeChat ได้เรทตอนกรอกยอดบาททีหลัง)
          body: JSON.stringify({ paid_rmb: newPaid, status: done ? "โอนแล้ว" : "รอโอน", ...(sRate > 0 ? { rate: sRate } : {}), transfer_date: transferDate || today(), actor: "china-app" }),
        });
      }));
      // ตัดบิล CTW → สะสม cleared_amount
      await Promise.all(ctwIds.map(id => {
        const r = ctw.find(x => String(x.id) === id);
        const net = num(r?.net_amount), already = num(r?.cleared_amount);
        const p = Math.max(0, num(ctwCutByBill[id]));
        const newCleared = Math.min(net, already + p);
        return apiFetch(`/api/master-v2/ctw-bills/${id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cleared_amount: newCleared, cleared_at: newCleared >= net ? new Date().toISOString() : null, actor: "china-app" }),
        });
      }));
      // ตัดบิลค่าส่ง/VAT (บาท) → สถานะโอนแล้ว
      await Promise.all(thbIds.map(id =>
        apiFetch(`/api/master-v2/china-bills/${id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "โอนแล้ว", transfer_date: transferDate || today(), actor: "china-app" }),
        })
      ));
      celebrate(wx ? (sTransferred > 0 ? "บันทึกโอนตรง WeChat แล้ว 🎉" : "บันทึกแล้ว — รอกรอกยอดบาท") : "โอนสำเร็จ 🎉", { confetti: true });
      // เก็บสรุปการโอนไว้ทำ popup พิมพ์/ส่งไลน์
      const chinaThbSum = lines.filter(l => l.kind === "china").reduce((a, l) => a + num(l.paid_thb), 0);
      const ctwThbSum = lines.filter(l => l.kind === "ctw").reduce((a, l) => a + num(l.paid_thb), 0);
      // เติมข้อมูลร้าน (จาก Partners) ในบรรทัดบิลจีน เพื่อโชว์ในใบสรุป/LINE
      const enrichedLines = lines.map(l => {
        if (l.kind !== "china") return l;
        const sp = (partnerByName[String(l.label ?? "").trim()] ?? {}) as Record<string, unknown>;
        return { ...l, sup: { name_en: sp.name_en ?? "", phone: sp.phone ?? "", bank_account_name: sp.bank_account_name ?? "", account_number: sp.account_number ?? "", bank_name_brief: sp.bank_name_brief ?? "" } };
      });
      setSavedTransfer({
        transfer_id: String(j.data?.id ?? ""), transfer_no: String(j.data?.transfer_no ?? ""),
        ref_no: refNo, date: transferDate || today(), at: new Date().toLocaleString("th-TH"),
        lines: enrichedLines, rate: sRate, selectedRmb, wxShipRmb: wx ? wxShipNum : 0, transferred: sTransferred, pay_method: payMethod,
        chinaIn: wx || noThbMode ? 0 : chinaIn, chinaInRmb: wx || noThbMode ? 0 : chinaInRmb, chinaThbSum, ctwThbSum, attachments: sSlipKeys,
        // สรุปการคำนวณ (ย้ายมาจากหน้ายืนยัน → โชว์ในใบพิมพ์) · WeChat ไม่มี (ใบสรุปใช้ wechatRows)
        breakdown: wx ? undefined : noThbMode
          ? { thb: 0, chinaRemainThb: 0, billsThb: sBillsThb, tier: TIER_NAMES[0], chinaYuanBought: 0, shortfallRmb: selectedRmb, surplusRmb: 0 }
          : { thb: thbSelTotal, chinaRemainThb, billsThb: selectedSum, tier: activeTier, chinaYuanBought, shortfallRmb, surplusRmb },
      });
      setSel(new Set()); setPay({}); setPayTyped({}); setFees({}); setThbSel(new Set()); setUseBalance(true); setBalanceUse(""); setBalanceEdit(false); setNoThb(true);
      setAmount(""); setRefNo(""); setTxSlips([]); setNote(""); setStep(1); setWxThb(""); setWxFiles([]); setWxShip("");
      try { localStorage.removeItem(draftKey); } catch { /* noop */ }
      loadAll();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSaving(false); }
  };

  if (loading) return <LoadingState />;

  // บริษัท CTW ที่ค้างเก่าสุด (เรียงตามวันที่บิล) → บัญชีที่ควรโอนไป
  const oldestCtw = [...ctw].filter(b => ctwRemain(b) > 0)
    .sort((a, b) => String(a.doc_date ?? "").localeCompare(String(b.doc_date ?? "")))[0];
  const oldestPartner = oldestCtw ? partnerByName[String(oldestCtw.company_name ?? "").trim()] : undefined;

  // การ์ดบัญชีปลายทาง (บิล CTW ค้างเก่าสุด) — โชว์ทั้ง step 1 และ step 2
  const accountCard = oldestCtw ? (
    <div className="rounded-xl bg-orange-50 border border-orange-200 p-3">
      <div className="text-xs text-orange-700 font-medium mb-1">🏦 บัญชีที่ต้องโอนไป (บิลค้างเก่าสุด)</div>
      <div className="font-semibold text-slate-800 text-sm">{String(oldestPartner?.bank_account_name ?? oldestCtw.company_name ?? "—")}</div>
      {(() => { const bn = String(oldestPartner?.bank_name_label ?? oldestPartner?.bank_name_brief ?? ""); return bn ? <div className="text-xs text-slate-500">{bn}</div> : null; })()}
      {(() => {
        const acc = String(oldestPartner?.account_number ?? oldestCtw.account_number ?? "");
        return acc ? (
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-2xl font-bold tracking-wide text-slate-900">{acc}</span>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(acc); toast.success("คัดลอกเลขบัญชีแล้ว"); }}
              className="flex-shrink-0 h-9 px-3 rounded-lg bg-orange-600 text-white text-xs font-medium active:scale-95 transition">📋 คัดลอก</button>
          </div>
        ) : <div className="mt-1 text-xs text-slate-400">— ไม่พบเลขบัญชีใน Partners —</div>;
      })()}
      <div className="mt-1 text-[11px] text-slate-400">เลขที่ {String(oldestCtw.doc_number ?? "—")} · ค้าง ฿{fmt(ctwRemain(oldestCtw))}</div>
    </div>
  ) : null;

  // ---- ชิ้นส่วนหน้าจอ (ใช้ร่วม มือถือ 2 ขั้น / จอคอม 2 คอลัมน์) ----
  // มุมขวาบน: เรทวันนี้ + ปุ่มขอเรท
  const rateRow = (
      <div className="flex justify-end items-center gap-2">
        <span className={`text-xs font-medium rounded-full px-2.5 py-1 border ${hasRate ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-amber-700 bg-amber-50 border-amber-200"}`}>
          {hasRate ? `เรทวันนี้ ${fmt(r1)}` : "ยังไม่มีเรทวันนี้"}
        </span>
        {/* ซ่อนปุ่มขอเรท ถ้าวันนี้มีเรทแล้ว */}
        {!hasRate && <RateRequestButton />}
      </div>
  );

  // ยอดที่ต้องโอนรอบนี้ (฿ นำ · หักยอดคงเหลือ ¥) — มือถือ: sticky ตรึงบน โชว์ step 1 · จอคอม: คอลัมน์ขวา
  const summaryCard = (
      <div className={desk ? "rounded-2xl bg-white border border-slate-200 p-4 shadow-sm" : "rounded-2xl bg-white/95 backdrop-blur border border-slate-200 p-4 shadow-lg shadow-slate-400/30 sticky top-2 z-30"}>
        <button type="button" onClick={() => setShowBills(v => !v)} className="w-full text-left">
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500">💸 ยอดที่ต้องโอนรอบนี้</span>
            <span className="text-[11px] text-slate-400">{showBills ? "ย่อ ▲" : "ดูรายการ ▼"}</span>
          </div>
          <div className="flex justify-between items-baseline mt-1 gap-2">
            <span className="text-xs text-slate-500 flex-shrink-0">บิลจีน ({sel.size}){thbSel.size > 0 ? ` + ค่าส่ง/VAT (${thbSel.size})` : ""}</span>
            {balanceCoversAll
              ? <span className="text-3xl font-extrabold text-emerald-600">฿0</span>
              : <span className="text-3xl font-extrabold text-red-600">{previewMinTransfer > 0 ? `฿${fmt(+previewMinTransfer.toFixed(2))}` : (hasRate ? "รอเลือกบิล" : "รอเรท")}</span>}
          </div>
          {balanceCoversAll && <div className="text-right text-[11px] text-emerald-600 font-medium -mt-0.5">ยอดคงเหลือพอจ่าย — ไม่ต้องโอนเงินไทย</div>}
          {!balanceCoversAll && hasRate && previewMinTransfer > 0 && <div className="text-right text-[11px] text-slate-400 -mt-0.5">{desk ? "ยอดประมาณ — กรอกยอดโอนจริงด้านล่าง" : "ยอดประมาณ — กรอกยอดโอนจริงในขั้นถัดไป"}</div>}
        </button>
        {showBills && (sel.size > 0 || thbSel.size > 0) && (
          <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-sm">
            {[...sel].map(id => { const b = pending.find(p => String(p.id) === id); const v = num(pay[id]); const fe = newFeeOf(id); return (
              <div key={id} className="flex justify-between gap-2 items-baseline">
                <span className="text-slate-500 truncate">{String(b?.supplier_label ?? b?.supplier_id ?? "—")}</span>
                <span className="text-slate-700 flex-shrink-0 text-right">¥{fmt(v)}{fe > 0 && <span className="text-slate-400 text-xs"> + ค่าโอน ¥{fmt(fe)}</span>}</span>
              </div>
            ); })}
            {[...thbSel].map(id => { const b = pending.find(p => String(p.id) === id); return (
              <div key={id} className="flex justify-between gap-2"><span className="text-slate-500 truncate">{b ? billTypeLabel(b) : ""}</span><span className="text-slate-700 flex-shrink-0">฿{fmt(num(b?.amount_thb))}</span></div>
            ); })}
            {/* ผลรวมบิล (ตัวหนา) — โชว์ ¥ อย่างเดียว (ยอดบาทอยู่ตัวใหญ่ด้านบนแล้ว) */}
            <div className="flex justify-between gap-2 border-t border-slate-100 pt-1 mt-1">
              <span className="text-slate-600 font-medium">{newFeeTotalRmb > 0 ? "รวมบิลจีน + ค่าโอน" : "รวมบิลจีน"}</span>
              <span className="font-bold text-slate-800">¥{fmt(+selectedRmb.toFixed(2))}</span>
            </div>
            {chinaCoverRmb > 0 && (
              <div className="flex justify-between gap-2"><span className="text-slate-600 font-medium">หักยอดคงเหลือจีน</span><span className="font-bold text-orange-600">−¥{fmt(+chinaCoverRmb.toFixed(2))}</span></div>
            )}
            {chinaCoverRmb > 0 && (
              <div className="flex justify-between gap-2"><span className="text-slate-600 font-medium">ยอดหลังหักยอดคงเหลือจีน</span><span className="font-bold text-slate-800">¥{fmt(+afterBalanceRmb.toFixed(2))}</span></div>
            )}
            {hasRate && afterBalanceRmb > 0 && (
              <div className="flex justify-between gap-2"><span className="text-slate-600 font-medium">เรทเงิน (ประมาณ)</span><span className="font-bold text-emerald-700">{fmt(previewRate)} · {previewTier}</span></div>
            )}
            {hasRate && afterBalanceRmb > 0 && (
              <div className="flex justify-between gap-2"><span className="text-slate-600 font-medium">รวมบิลจีนหลังหักยอดคงเหลือ (บาท)</span><span className="font-bold text-slate-800">฿{fmt(+(afterBalanceRmb * previewRate).toFixed(2))}</span></div>
            )}
            {thbSelTotal > 0 && (
              <div className="flex justify-between gap-2"><span className="text-slate-600 font-medium">รวมค่าส่ง/VAT</span><span className="font-bold text-slate-800">฿{fmt(thbSelTotal)}</span></div>
            )}
          </div>
        )}
      </div>
  );

  // ยอดคงเหลือในบัญชีจีน — การ์ดเล็ก + toggle (default เปิด) · มือถือโชว์ step 1 เท่านั้น
  const balanceCard = (
        <div className={`rounded-xl border px-4 py-2.5 ${needBalance ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-700">💰 ยอดคงเหลือในบัญชีจีน</span>
            <span className="text-right"><span className="font-bold text-emerald-800">¥{fmt(balance.rmb)}</span><span className="text-[11px] text-emerald-600 ml-1.5">≈ ฿{fmt(+(balance.rmb * (effRate || r1)).toFixed(2))}</span></span>
          </div>
          {balance.rmb > 0 && (
            <label className="mt-1.5 flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[11px] text-slate-600">ใช้ยอดคงเหลือช่วยจ่าย{needBalance ? " (จำเป็น)" : ""} — หักจากยอดที่ต้องโอน</span>
              <span className="relative inline-flex flex-shrink-0">
                <input type="checkbox" checked={useBalance} onChange={e => setUseBalance(e.target.checked)} className="sr-only peer" />
                <span className="w-9 h-5 bg-slate-300 rounded-full peer-checked:bg-emerald-500 transition" />
                <span className="absolute left-0.5 top-0.5 w-4 h-4 bg-white rounded-full shadow transition peer-checked:translate-x-4" />
              </span>
            </label>
          )}
          {balance.rmb > 0 && useBalance && (
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">หักจริงรอบนี้ <b className="text-emerald-700">¥{fmt(+chinaCoverRmb.toFixed(2))}</b>{balanceUse.trim() === "" ? " (ใช้เต็ม)" : ""}</span>
              <button type="button" onClick={() => setBalanceEdit(v => !v)}
                className="flex-shrink-0 text-[11px] px-2 py-0.5 rounded-md border border-emerald-300 text-emerald-700 active:scale-95 transition">{balanceEdit ? "ปิด" : "✎ แก้ยอด"}</button>
            </div>
          )}
          {balance.rmb > 0 && useBalance && balanceEdit && (
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-[11px] text-slate-500 flex-shrink-0">ใช้ (¥)</span>
              <Money value={balanceUse} onChange={setBalanceUse}
                className="flex-1 h-9 px-2 text-sm text-right border border-emerald-300 rounded-lg" />
              <button type="button" onClick={() => setBalanceUse("")}
                className="flex-shrink-0 text-[11px] px-2 h-9 rounded-md bg-slate-100 text-slate-600">ใช้เต็ม</button>
            </div>
          )}
        </div>
  );

  // บิลค่าส่ง / VAT (บาท) — โชว์บนสุด กรอบคนละสี
  const thbCard = pendingThb.length > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold text-slate-800">บิลค่าส่ง / VAT (บาท)</span>
            {thbSel.size > 0 && <span className="text-xs font-bold text-slate-700">รวม ฿{fmt(thbSelTotal)}</span>}
          </div>
          <div className="space-y-2">
            {pendingThb.map((r) => {
              const id = String(r.id), on = thbSel.has(id);
              const ship = !!r.is_shipping;
              return (
                <button key={id} onClick={() => thbToggle(id)}
                  className={`w-full flex items-center gap-3 p-2.5 text-left rounded-lg border-2 ${on
                    ? (ship ? "border-purple-400 bg-purple-50" : "border-rose-400 bg-rose-50")
                    : (ship ? "border-purple-200" : "border-rose-200")}`}>
                  <span className={`w-5 h-5 rounded flex items-center justify-center text-xs flex-shrink-0 ${on ? (ship ? "bg-purple-600 text-white" : "bg-rose-600 text-white") : "border border-slate-300"}`}>{on ? "✓" : ""}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${ship ? "bg-purple-100 text-purple-700" : "bg-rose-100 text-rose-700"}`}>{billTypeLabel(r)}</span>
                      <span className="block text-xs text-slate-400 truncate">{String(r.bill_date ?? r.transfer_date ?? "—")}</span>
                    </span>
                  </span>
                  <span className="font-bold text-slate-800 flex-shrink-0">฿{fmt(num(r.amount_thb))}</span>
                </button>
              );
            })}
          </div>
        </Card>
  );

  // เลือกบิลจีนที่จะตัด (รอโอน) + ช่องยอดจ่ายรอบนี้ต่อบิล
  const chinaCard = (
      <Card>
        <div className="flex items-center justify-between mb-2">
          <span className="font-semibold text-slate-800">เลือกบิลที่จะตัด (รอโอน)</span>
          {sel.size > 0 && <span className="text-xs font-bold text-slate-700">{sel.size} บิล · ¥{fmt(selectedRmb)}{!wx && hasRate ? ` ≈ ฿${fmt(selectedSum)}` : ""}</span>}
        </div>
        {pendingChina.length === 0 ? (
          <div className="text-center text-slate-300 py-6 text-sm">— ไม่มีบิลจีนรอโอน —</div>
        ) : (
          <div className="space-y-2">
            {pendingChina.map((r) => {
              const id = String(r.id), on = sel.has(id);
              const remain = billRemainRmb(r), paid = num(r.paid_rmb);
              const remainThb = remain * effRate;
              return (
                <div key={id} className={`rounded-lg border ${on ? "border-emerald-400 bg-emerald-50" : "border-slate-200"}`}>
                  <div className="flex items-center gap-2 p-2">
                    <button onClick={() => toggle(id, remain)} className="flex items-center gap-2 flex-1 min-w-0 text-left">
                      <span className={`w-5 h-5 rounded flex items-center justify-center text-xs flex-shrink-0 ${on ? "bg-emerald-600 text-white" : "border border-slate-300"}`}>{on ? "✓" : ""}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-800 truncate">{String(r.supplier_label ?? r.supplier_id ?? "—")}</span>
                        <span className="block text-[10px] text-slate-400 truncate">{wx ? "" : `${hasRate ? `฿${fmt(remainThb)}` : "รอเรท"} · `}{String(r.transfer_date ?? "—")}{paid > 0 ? ` · จ่ายแล้ว ¥${fmt(paid)}` : ""}</span>
                      </span>
                    </button>
                    {on
                      ? (() => { const over = num(pay[id]) > remain + 0.001; return (
                          <Money value={payTyped[id] ?? pay[id] ?? ""} onChange={(v) => editPay(r, v)}
                            className={`w-24 flex-shrink-0 h-9 px-2 text-base text-right font-bold border rounded-lg ${over ? "border-red-500 bg-red-50 text-red-600" : "border-emerald-400 bg-white"}`} />
                        ); })()
                      : <span className="font-bold text-slate-800 flex-shrink-0">¥{fmt(remain)}</span>}
                  </div>
                  {on && !wx && !billHasOldFee(id) && (
                    /* ค่าโอน (¥) ตอนโอนให้ขนส่ง — อัตโนมัติตามชั้นยอดที่ตัด แก้ทับได้ · ลบให้ว่าง = กลับอัตโนมัติ */
                    <div className="flex items-center justify-end gap-1.5 px-2 pb-1 text-[11px] text-slate-500" title={FEE_TABLE.map(t => `${t.label} = ¥${t.fee}`).join(" · ")}>
                      ค่าโอน ¥
                      <Money value={fees[id] ?? ""} onChange={(v) => setFees(p => ({ ...p, [id]: v }))} placeholder={String(feeAutoOf(id))}
                        className="w-16 h-7 px-1.5 text-sm text-right font-semibold border border-slate-300 rounded-md bg-white" />
                      <span className="text-[10px] text-slate-400 w-12">{(fees[id] ?? "").trim() === "" ? "อัตโนมัติ" : "แก้เอง"}</span>
                    </div>
                  )}
                  {on && (() => { const over = num(pay[id]) > remain + 0.001; const addFee = partFeeOf(id); return (
                    <div className={`px-2 pb-1.5 text-[10px] text-right ${over ? "text-red-500 font-medium" : "text-slate-400"}`}>{over ? `เกินยอด! สูงสุด ¥${fmt(remain)}` : addFee > 0 ? <><span className="text-emerald-700 font-medium">+ ค่าโอน ¥{fmt(addFee)} = ตัด ¥{fmt(num(pay[id]))}</span> · สูงสุด ¥{fmt(remain)}</> : `สูงสุด ¥${fmt(remain)}`}</div>
                  ); })()}
                </div>
              );
            })}
          </div>
        )}
      </Card>
  );

  // ปุ่ม "ถัดไป" (มือถือ step 1)
  const nextBtn = (
        <button onClick={() => setStep(2)} disabled={(sel.size === 0 && thbSel.size === 0) || anyChinaOver}
          className="w-full h-12 bg-emerald-600 text-white rounded-xl font-semibold active:scale-[0.99] transition disabled:opacity-40 shadow-lg shadow-emerald-500/30">
          {(sel.size === 0 && thbSel.size === 0) ? "เลือกบิลอย่างน้อย 1 บิล" : anyChinaOver ? "มีบิลที่ใส่ยอดเกิน" : wx ? "ถัดไป: แนบสลิป WeChat →" : balanceCoversAll ? "ถัดไป: ยืนยัน →" : "ถัดไป: แนบสลิป →"}
        </button>
  );

  // ===== โอนตรง WeChat: การ์ดยอด + ฟอร์ม (สลิป WeChat · ยอดบาทจาก LINE เว้นได้ · เรทคิดให้เอง) =====
  const wxSummaryCard = (
      <div className={desk ? "rounded-2xl bg-white border border-slate-200 p-4 shadow-sm" : "rounded-2xl bg-white/95 backdrop-blur border border-slate-200 p-4 shadow-lg shadow-slate-400/30 sticky top-2 z-30"}>
        <div className="flex items-center justify-between">
          <span className="text-sm text-slate-500">💬 ยอดจ่ายผ่าน WeChat</span>
          <span className="text-[11px] text-slate-400">ไม่หักยอดคงเหลือจีน · ไม่ต้องใส่เรท</span>
        </div>
        <div className="flex justify-between items-baseline mt-1 gap-2">
          <span className="text-xs text-slate-500 flex-shrink-0">บิลจีน ({sel.size})</span>
          <span className={`text-3xl font-extrabold ${sel.size > 0 ? "text-emerald-600" : "text-slate-300"}`}>{sel.size > 0 ? `¥${fmt(+wxTotalRmb.toFixed(2))}` : "รอเลือกบิล"}</span>
        </div>
        {sel.size > 0 && (
          <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-sm">
            {[...sel].map(id => { const b = pending.find(p => String(p.id) === id); return (
              <div key={id} className="flex justify-between gap-2 items-baseline">
                <span className="text-slate-500 truncate">{String(b?.supplier_label ?? b?.supplier_id ?? "—")}</span>
                <span className="text-slate-700 flex-shrink-0">¥{fmt(num(pay[id]))}</span>
              </div>
            ); })}
            {wxShipNum > 0 && (
              <div className="flex justify-between gap-2 items-baseline">
                <span className="text-slate-500">ค่าส่ง</span>
                <span className="text-slate-700 flex-shrink-0">¥{fmt(+wxShipNum.toFixed(2))}</span>
              </div>
            )}
          </div>
        )}
      </div>
  );
  const wxBody = (
      <Card>
        <Label>📎 สลิป WeChat / หลักฐาน</Label>
        {/* ของกลาง FileMultiInput — ลากวาง / Ctrl+V ได้ทั้งหน้า / แถบความคืบหน้า */}
        <FileMultiInput value={wxFiles} onChange={setWxFiles} folder="china-transfers" category={CHINA_PAY_FILES} pasteFromPage
          onPreview={(_k, url) => { if (url) setLightbox(url); }} />
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between items-center gap-2">
            <span className="text-slate-500">ยอดสินค้า (จากบิลที่เลือก)</span>
            <span className="font-bold text-slate-800">¥{fmt(+selectedRmb.toFixed(2))}</span>
          </div>
          <div className="flex justify-between items-center gap-2">
            <span className="text-slate-500 flex-shrink-0">ค่าส่ง ¥ (ใส่เอง ถ้ามี)</span>
            <Money value={wxShip} onChange={setWxShip} placeholder="0"
              className="w-36 h-10 px-2 text-base text-right font-bold border border-slate-300 rounded-lg" />
          </div>
          {wxShipNum > 0 && (
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500">ยอดจ่ายผ่าน WeChat (สินค้า + ค่าส่ง)</span>
              <span className="font-bold text-emerald-700">¥{fmt(+wxTotalRmb.toFixed(2))}</span>
            </div>
          )}
          <div className="flex justify-between items-center gap-2">
            <span className="text-slate-500 flex-shrink-0">ยอดบาท (จาก LINE)</span>
            <Money value={wxThb} onChange={setWxThb} placeholder="กรอกทีหลังได้"
              className="w-36 h-10 px-2 text-base text-right font-bold border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-between items-center gap-2 text-xs">
            <span className="text-slate-400">{wxShipNum > 0 ? "เรท (คิดให้เอง = ฿ ÷ ¥ รวมค่าส่ง)" : "เรท (คิดให้เอง = ฿ ÷ ¥)"}</span>
            <span className="text-slate-500">{wxRate > 0 ? fmt(wxRate) : "—"}</span>
          </div>
          {wxThbNum > 0
            ? <div className="rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-3 py-2">ครบแล้ว — บันทึกแล้วบิลเป็น “โอนแล้ว” พร้อมมูลค่าบาท</div>
            : <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs px-3 py-2">ยังไม่มียอดบาท — บันทึกได้เลย บิลเป็น “โอนแล้ว” · รายการโอนติดป้าย “รอกรอกยอดบาท” ไว้กรอกทีหลัง</div>}
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="หมายเหตุ (ถ้ามี)"
            className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg" />
        </div>
      </Card>
  );
  const wxSaveBtn = (
        <button onClick={save} disabled={saving || sel.size === 0 || anyChinaOver}
          className={`${desk ? "w-full" : "flex-1"} h-12 bg-emerald-600 text-white rounded-xl font-semibold active:scale-[0.99] transition disabled:opacity-40 shadow-lg shadow-emerald-500/30`}>
          {saving ? "กำลังบันทึก…" : sel.size === 0 ? "เลือกบิลอย่างน้อย 1 บิล" : wxThbNum > 0 ? "บันทึกโอนตรง WeChat + ตัดบิล" : "บันทึก (รอกรอกยอดบาท) + ตัดบิล"}
        </button>
  );

  // STEP 2 (มือถือ) / ล่างคอลัมน์ขวา (จอคอม): กรอกจำนวน + สลิป (ยอด/บัญชี/ยอดคงเหลือ อยู่การ์ดบนแล้ว)
  const step2Body = (<>
      {/* ติ๊ก "ไม่ต้องโอนเงินไทย" — โผล่เฉพาะตอนยอดคงเหลือบัญชีจีนพอจ่ายบิลจีนครบ (ติ๊กไว้ให้เลย) */}
      {balanceCoversAll && (
        <label className="flex items-start gap-3 rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-3 cursor-pointer">
          <input type="checkbox" checked={noThb} onChange={e => setNoThb(e.target.checked)} className="mt-0.5 w-5 h-5 flex-shrink-0 accent-emerald-600" />
          <span className="min-w-0">
            <span className="block font-semibold text-emerald-800">ไม่ต้องโอนเงินไทย</span>
            <span className="block text-xs text-emerald-700">ยอดคงเหลือจีน ¥{fmt(balance.rmb)} พอจ่ายบิล ¥{fmt(selectedRmb)} · ไม่ต้องแนบสลิป</span>
          </span>
        </label>
      )}
      {noThbMode && (
        <Card>
          <Label>💰 จ่ายจากยอดคงเหลือบัญชีจีน</Label>
          <div className="mt-1 space-y-1 text-sm">
            <div className="flex justify-between gap-2"><span className="text-slate-500">จ่ายจากยอดคงเหลือ</span><span className="font-bold text-slate-800">¥{fmt(+selectedRmb.toFixed(2))}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">คงเหลือหลังจ่าย</span><span className="font-bold text-emerald-700">¥{fmt(+Math.max(0, balance.rmb - selectedRmb).toFixed(2))}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-500">โอนเงินไทย</span><span className="font-medium text-slate-700">฿0 · ไม่ใช้เรท</span></div>
          </div>
          {txSlips.length > 0 && <div className="mt-2 text-[11px] text-amber-600">* สลิปที่เพิ่มไว้ {txSlips.length} รายการจะไม่ถูกบันทึก — เอาติ๊กออกถ้าจะใช้สลิป</div>}
        </Card>
      )}
      {!noThbMode && (
      <Card>
        <input ref={slipInputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="hidden"
          onChange={e => { const fs = e.target.files; if (fs && fs.length) uploadSlip(fs); }} />
        {/* รายการเงินที่โอนจริง (แนบสลิป AI อ่านยอด หรือกรอกเอง — รวมได้หลายรายการ) */}
        <div className="flex items-center justify-between mb-1">
          <Label>💸 รายการเงินที่โอนจริง ({txSlips.length})</Label>
        </div>
        {/* ปุ่มเพิ่ม: แนบสลิป (AI อ่านยอด) + กรอกยอดเอง */}
        <div className="flex gap-2">
          <button type="button" onClick={() => slipInputRef.current?.click()} disabled={slipUploading || ocrBusy}
            className="flex-1 h-12 rounded-xl border-2 border-dashed border-violet-300 text-violet-600 text-base font-semibold disabled:opacity-50 active:scale-[0.99] transition">
            ＋ เพิ่มสลิป
          </button>
          <CameraButton onFiles={(fs) => { if (fs.length) void uploadSlip(toFileList(fs)); }} disabled={slipUploading || ocrBusy} label="ถ่าย"
            className="flex-shrink-0 h-12 px-3 inline-flex items-center gap-1 rounded-xl border-2 border-violet-300 bg-violet-50 text-violet-700 text-sm font-semibold disabled:opacity-50" />
          <button type="button" onClick={addManualSlip} disabled={slipUploading || ocrBusy}
            className="flex-shrink-0 h-12 px-3 rounded-xl border-2 border-dashed border-slate-300 text-slate-500 text-sm font-medium disabled:opacity-50 active:scale-[0.99] transition">
            ＋ กรอกเอง
          </button>
        </div>
        {/* ตัวโหลดชัด ๆ ระหว่างอัปโหลด+อ่าน AI */}
        {(slipUploading || ocrBusy) && (
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-violet-50 border border-violet-200 px-3 py-3 text-sm font-medium text-violet-700">
            <span className="w-5 h-5 border-2 border-violet-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <span>📷 AI กำลังอ่านสลิป{slipProgress ? ` (${slipProgress.done + 1}/${slipProgress.total})` : ""}… อาจใช้เวลาสักครู่</span>
          </div>
        )}
        <div className="mt-2 space-y-2">
          {txSlips.map((s, i) => (
            <div key={s.key + i} className="bg-white border border-slate-200 rounded-lg p-2">
              {/* บรรทัดเดียว: รูป + ธนาคาร + ยอด + ลบ */}
              <div className="flex gap-2 items-center">
                {!s.key
                  ? <label className="w-12 h-12 flex-shrink-0 rounded bg-slate-50 border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 cursor-pointer active:scale-95 transition">
                      <span className="text-lg leading-none">📷</span><span className="text-[8px] leading-tight">ใส่รูป</span>
                      <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) uploadSlipImageFor(i, f); e.target.value = ""; }} /></label>
                  : s.key.toLowerCase().endsWith(".pdf")
                  ? <a href={r2Url(s.key)} target="_blank" rel="noreferrer" className="w-12 h-12 flex-shrink-0 rounded bg-slate-50 border border-slate-200 flex items-center justify-center text-xl">📄</a>
                  : <button type="button" onClick={() => setLightbox(r2Url(s.key) ?? null)} className="w-12 h-12 flex-shrink-0 rounded overflow-hidden border border-slate-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img loading="lazy" src={r2Url(s.key)} alt="" className="w-full h-full object-cover" /></button>}
                <input value={s.bank} onChange={e => setSlipField(i, { bank: e.target.value })} placeholder="ธนาคาร"
                  className="flex-1 min-w-0 h-10 px-2 text-sm border border-slate-200 rounded" />
                <Money value={s.amount ? String(s.amount) : ""} onChange={(v) => setSlipField(i, { amount: num(v) })}
                  className="w-24 flex-shrink-0 h-10 px-2 text-sm text-right border border-slate-200 rounded" />
                <button type="button" onClick={() => removeSlip(i)} className="w-6 flex-shrink-0 flex items-center justify-center text-red-500 hover:bg-red-50 rounded">✕</button>
              </div>
              {/* บรรทัด 2: ปุ่มเลือกบิล CTW ที่รายการนี้ตัด (โชว์เลขที่บิล) */}
              {ctw.length > 0 && (() => { const cutKeys = Object.keys(s.cuts ?? {}); return (
                <button type="button" onClick={() => setSlipLinkIdx(i)}
                  className={`mt-1.5 w-full h-9 rounded-lg border text-xs font-medium active:scale-[0.99] transition truncate px-2 ${cutKeys.length ? "border-orange-400 bg-orange-50 text-orange-700" : "border-dashed border-slate-300 text-slate-500"}`}>
                  🔗 {cutKeys.length ? `ตัด ${cutKeys.length} บิล: ${cutKeys.map(bid => String(ctw.find(x => String(x.id) === bid)?.doc_number ?? "บิล")).join(", ")}` : "เลือกบิลที่จะตัด"}
                </button>
              ); })()}
            </div>
          ))}
          {txSlips.length === 0 && (
            <div className="text-center text-slate-300 text-sm py-3">— ยังไม่มีรายการ — กดปุ่มด้านบนเพื่อเพิ่ม</div>
          )}
        </div>
        {/* ยอดรวมโอนจริง (ตัวใหญ่) + validation */}
        <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-600">รวมโอนจริง</span>
          <span className={`text-2xl font-extrabold ${belowMin ? "text-red-600" : "text-emerald-600"}`}>฿{fmt(+slipSum.toFixed(2))}</span>
        </div>
        {belowMin && <div className="mt-1 text-[11px] text-red-500">* ยอดรวมต้องไม่น้อยกว่า ฿{fmt(+minTransfer.toFixed(2))}{useBalance && chinaCoverThb > 0 ? " (หักยอดคงเหลือแล้ว)" : ""}</div>}
        {!useBalance && hasRate && balance.rmb > 0 && transferred > 0 && transferred < roundTotalThb - 0.001 && (
          <div className="mt-1 text-[11px] text-amber-600">💡 เปิด “ใช้ยอดคงเหลือในบัญชีจีน” ด้านล่าง เพื่อลดยอดขั้นต่ำได้ (มี ¥{fmt(balance.rmb)})</div>
        )}
        {!hasRate && <div className="mt-2 text-[11px] text-amber-600">* ยังไม่มีเรทของวันนี้ — กด “ขอเรท” มุมขวาบน หรือไปใส่ที่เมนู “เรท”</div>}
      </Card>
      )}
  </>);

  // ปุ่มบันทึก (มือถือ step 2 ข้างปุ่มกลับ · จอคอม ติดล่างคอลัมน์ขวา)
  const saveBtn = (
        <button onClick={save} disabled={noThbMode ? saving : (saving || (sel.size > 0 && !hasRate) || ((selectedRmb > 0 || thbSelTotal > 0) && num(amount) <= 0) || invalid)}
          className={`${desk ? "w-full" : "flex-1"} h-12 bg-emerald-600 text-white rounded-xl font-semibold active:scale-[0.99] transition disabled:opacity-40 shadow-lg shadow-emerald-500/30`}>
          {saving ? "กำลังบันทึก…"
            : noThbMode ? "บันทึก + ตัดบิลจากยอดคงเหลือ"
            : (sel.size > 0 && !hasRate) ? "ยังไม่มีเรทวันนี้ — ใส่เรทก่อน"
            : ((selectedRmb > 0 || thbSelTotal > 0) && num(amount) <= 0) ? "ใส่จำนวนเงินที่โอนจริง"
            : belowMin ? `ต้องโอน ≥ ฿${fmt(minTransfer)}`
            : "บันทึกการโอน + ตัดบิล"}
        </button>
  );

  const popups = (<>
      {/* popup เลือกบิล CTW ที่รายการโอนนี้ตัด (เลือกหลายบิลได้ + แก้ยอดตัดต่อบิล) */}
      {slipLinkIdx !== null && txSlips[slipLinkIdx] && (() => {
        const i = slipLinkIdx; const s = txSlips[i];
        return (
        <Portal><div className="fixed inset-x-0 top-0 h-[100svh] z-[260] bg-black/40 flex items-end sm:items-center justify-center" onClick={() => setSlipLinkIdx(null)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="border-b border-slate-100 px-4 py-3 flex items-center justify-between">
              <span className="font-semibold text-slate-800 truncate">🔗 {s.bank || `รายการ ${i + 1}`} · โอน ฿{fmt(num(s.amount))} ตัดบิลไหน</span>
              <button onClick={() => setSlipLinkIdx(null)} className="w-8 h-8 flex-shrink-0 rounded-full text-slate-400 hover:bg-slate-100 text-xl leading-none">×</button>
            </div>
            {/* แท็บกลุ่มบริษัท */}
            <div className="px-3 pt-2 grid grid-cols-2 gap-2">
              {([{ v: "ISG", l: "ISG" }, { v: "IG", l: "IG International" }] as const).map(g => (
                <button key={g.v} onClick={() => setLinkTab(g.v)}
                  className={`h-9 rounded-lg border text-xs font-semibold transition ${linkTab === g.v ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-400"}`}>
                  {g.l} <span className="font-normal">({ctw.filter(b => (String(b.bill_group ?? "ISG") === "IG" ? "IG" : "ISG") === g.v).length})</span>
                </button>
              ))}
            </div>
            <div className="p-3 overflow-y-auto flex-1 min-h-0 space-y-1.5">
              {(() => { const used = Object.values(s.cuts ?? {}).reduce((a, v) => a + num(v), 0); const left = num(s.amount) - used; return (
                <div className={`text-xs mb-1 ${left < -0.001 ? "text-red-500 font-medium" : "text-slate-400"}`}>
                  ติ๊กบิลที่รายการนี้จ่าย (เลือกได้หลายบิล · บิลซ้ำหลายรายการได้) — ยอดที่ตัดได้อีก ฿{fmt(+Math.max(0, left).toFixed(2))} / โอน ฿{fmt(num(s.amount))}
                </div>
              ); })()}
              {ctw.filter(b => (String(b.bill_group ?? "ISG") === "IG" ? "IG" : "ISG") === linkTab).map(b => {
                const bid = String(b.id), on = (s.cuts ?? {})[bid] !== undefined;
                const otherCut = otherSlipsCut(i, bid, txSlips);                 // รายการอื่นตัดบิลนี้ไปแล้ว
                const otherIdxs = txSlips.map((t, j) => ({ t, j })).filter(({ t, j }) => j !== i && num((t.cuts ?? {})[bid]) > 0).map(({ j }) => j + 1);
                const remainAfterOthers = Math.max(0, ctwRemain(b) - otherCut);
                return (
                  <div key={bid} className={`rounded-lg border ${on ? "border-orange-400 bg-orange-50" : "border-slate-100"}`}>
                    <label className="flex items-center gap-2 px-2 py-2 cursor-pointer">
                      <input type="checkbox" checked={on} onChange={() => toggleSlipBill(i, bid)} className="accent-orange-500 flex-shrink-0" />
                      <span className="flex-1 min-w-0">
                        {/* เลขที่บิลเป็นตัวเด่น · ชื่อบริษัท + วันที่เป็นตัวรอง */}
                        <span className="block text-sm font-semibold text-slate-800 truncate">{String(b.doc_number ?? "—")}</span>
                        <span className="block text-[11px] text-slate-500 truncate">{String(b.company_name ?? "—")}</span>
                        <span className="block text-[10px] text-slate-400">📅 {String(b.doc_date ?? "—")}{otherCut > 0 ? ` · รายการ ${otherIdxs.join(",")} ตัดแล้ว ฿${fmt(+otherCut.toFixed(2))}` : ""}</span>
                      </span>
                      {/* ยอดค้าง — ตัวใหญ่ ชิดขวา */}
                      <span className="text-right flex-shrink-0">
                        <span className="block text-base font-bold text-orange-600">฿{fmt(remainAfterOthers)}</span>
                        <span className="block text-[9px] text-slate-400">ค้าง</span>
                      </span>
                    </label>
                    {on && (
                      <div className="flex items-center gap-2 px-2 pb-2 -mt-0.5">
                        <span className="text-[11px] text-slate-500 flex-shrink-0">ยอดตัด (฿)</span>
                        <Money value={(s.cuts ?? {})[bid] ? String((s.cuts ?? {})[bid]) : ""} onChange={(v) => setSlipCut(i, bid, v)}
                          className="flex-1 h-9 px-2 text-sm text-right border border-orange-300 rounded-lg" />
                      </div>
                    )}
                  </div>
                );
              })}
              {ctw.filter(b => (String(b.bill_group ?? "ISG") === "IG" ? "IG" : "ISG") === linkTab).length === 0 && <div className="text-center text-slate-300 text-sm py-3">— ไม่มีบิล CTW ในกลุ่มนี้ —</div>}
            </div>
            <div className="border-t border-slate-100 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button onClick={() => setSlipLinkIdx(null)} className="w-full h-11 bg-emerald-600 text-white rounded-lg font-semibold">เสร็จ</button>
            </div>
          </div>
        </div></Portal>
        );
      })()}

      {/* ดูสลิปเต็มจอ */}
      {lightbox && (
        <Portal><div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-w-full max-h-full object-contain" onClick={e => e.stopPropagation()} />
          <button onClick={() => setLightbox(null)} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white text-2xl leading-none">×</button>
        </div></Portal>
      )}

      {/* popup หลังโอนสำเร็จ: พิมพ์รายการ / ส่งไลน์ */}
      {savedTransfer && (
        <Portal><div className="fixed inset-0 z-[210] bg-black/40 flex items-center justify-center p-4" onClick={() => setSavedTransfer(null)}>
          <div className="bg-white rounded-2xl w-full max-w-xs p-5 text-center" onClick={e => e.stopPropagation()}>
            <div className="text-3xl mb-1">✅</div>
            <div className="text-lg font-semibold text-slate-800">โอนสำเร็จ</div>
            <div className="mt-1 text-sm text-slate-500">เลขโอน {String(savedTransfer.transfer_no ?? "—")} · {isWechat(savedTransfer)
              ? `จ่ายผ่าน WeChat ¥${fmt(+txWxTotalRmb(savedTransfer).toFixed(2))} · ${isWxPending(savedTransfer) ? "รอกรอกยอดบาท" : `฿${fmt(num(savedTransfer.transferred))}`}`
              : isBalanceOnly(savedTransfer) ? `จ่ายจากยอดคงเหลือ ¥${fmt(+txChinaRmb(savedTransfer).toFixed(2))}` : `โอนจริง ${fmtTransferred(savedTransfer.transferred)}`}</div>
            <div className="mt-4 space-y-2">
              <button onClick={() => sendTransferLine(savedTransfer)} disabled={sendingTxLine} className="w-full h-11 bg-[#06C755] text-white rounded-lg font-medium disabled:opacity-50">{sendingTxLine ? "กำลังส่ง…" : "📩 ส่งไลน์ (ข้อความ)"}</button>
              <button onClick={() => setSavedTransfer(null)} className="w-full h-10 text-slate-500 text-sm">ปิด</button>
            </div>
          </div>
        </div></Portal>
      )}
  </>);

  // ---- จอคอม: ซ้ายติ๊กบิล · ขวา ยอดที่ต้องโอน + ยอดคงเหลือ + บัญชีปลายทาง + สลิป + ปุ่มบันทึก (จบในจอเดียว) ----
  // ---- โอนตรง WeChat: ใช้ตัวเลือกบิลเดียวกัน (chinaCard) · ไม่มีเรท/ยอดคงเหลือ/บัญชี CTW/ค่าส่ง-VAT ----
  if (wx && desk) return (
      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)] gap-5 items-start">
        <div className="space-y-4 min-w-0">{chinaCard}</div>
        <div className="sticky top-20 max-h-[calc(100vh-6.5rem)] overflow-y-auto overscroll-contain space-y-3 pr-1">
          {wxSummaryCard}
          {sel.size > 0 ? (<>
            {wxBody}
            <div className="sticky bottom-0 z-10 bg-slate-100 pt-2 pb-1">
              {anyChinaOver
                ? <div className="w-full h-12 rounded-xl bg-red-50 border border-red-200 text-red-600 font-semibold flex items-center justify-center">มีบิลที่ใส่ยอดเกิน — แก้ยอดทางซ้ายก่อน</div>
                : wxSaveBtn}
            </div>
          </>) : (
            <div className="rounded-xl border-2 border-dashed border-slate-300 text-slate-400 text-sm text-center py-6 px-4">
              ← ติ๊กบิลที่จ่ายผ่าน WeChat ทางซ้าย แล้วแนบสลิป + บันทึกตรงนี้
            </div>
          )}
        </div>
        {popups}
      </div>
  );
  if (wx) return (
    <div className="space-y-4 pb-[150px]">
      {step === 1 && (<>
        {wxSummaryCard}
        {chinaCard}
        <div className="fixed bottom-[72px] left-1/2 -translate-x-1/2 w-full max-w-md z-30 px-4 py-3 bg-slate-50 border-t border-slate-200">
          {nextBtn}
        </div>
      </>)}
      {step === 2 && (<>
        {wxSummaryCard}
        {wxBody}
        <div className="fixed bottom-[72px] left-1/2 -translate-x-1/2 w-full max-w-md z-30 px-4 py-3 bg-slate-50 border-t border-slate-200 flex gap-2">
          <button onClick={() => setStep(1)} className="h-12 px-4 border border-slate-300 bg-white text-slate-600 rounded-xl font-medium">← กลับ</button>
          {wxSaveBtn}
        </div>
      </>)}
      {popups}
    </div>
  );

  if (desk) {
    const anySel = sel.size > 0 || thbSel.size > 0;
    return (
      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)] gap-5 items-start">
        <div className="space-y-4 min-w-0">
          {thbCard}
          {chinaCard}
        </div>
        {/* คอลัมน์ขวาตรึงไว้ — ยาวเกินจอเลื่อนในตัว · ปุ่มบันทึกติดล่างเสมอ */}
        <div className="sticky top-20 max-h-[calc(100vh-6.5rem)] overflow-y-auto overscroll-contain space-y-3 pr-1">
          {rateRow}
          {summaryCard}
          {balanceCard}
          {accountCard}
          {anySel ? (<>
            {step2Body}
            <div className="sticky bottom-0 z-10 bg-slate-100 pt-2 pb-1">
              {anyChinaOver
                ? <div className="w-full h-12 rounded-xl bg-red-50 border border-red-200 text-red-600 font-semibold flex items-center justify-center">มีบิลที่ใส่ยอดเกิน — แก้ยอดทางซ้ายก่อน</div>
                : saveBtn}
            </div>
          </>) : (
            <div className="rounded-xl border-2 border-dashed border-slate-300 text-slate-400 text-sm text-center py-6 px-4">
              ← ติ๊กบิลทางซ้าย แล้วแนบสลิป + บันทึกการโอนตรงนี้
            </div>
          )}
        </div>
        {popups}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-[150px]">
      {rateRow}
      {step === 1 && summaryCard}
      {step === 1 && balanceCard}
      {/* STEP 1: เลือกบิลจีน */}
      {step === 1 && (<>
      {accountCard}
      {thbCard}
      {chinaCard}
      <div className="fixed bottom-[72px] left-1/2 -translate-x-1/2 w-full max-w-md z-30 px-4 py-3 bg-slate-50 border-t border-slate-200">
        {nextBtn}
      </div>
      </>)}
      {/* STEP 2: กรอกจำนวน + สลิป */}
      {step === 2 && (<>
      {step2Body}
      <div className="fixed bottom-[72px] left-1/2 -translate-x-1/2 w-full max-w-md z-30 px-4 py-3 bg-slate-50 border-t border-slate-200 flex gap-2">
        <button onClick={() => setStep(1)} className="h-12 px-4 border border-slate-300 bg-white text-slate-600 rounded-xl font-medium">← กลับ</button>
        {saveBtn}
      </div>
      </>)}
      {popups}
    </div>
  );
}

// ---------------- จับคู่สลิป ↔ บิล CTW (แก้เฉพาะการเชื่อม ไม่แตะบิลจีน/ยอดโอน) ----------------
function LinkSlipsPopup({ transfer, onClose, onSaved }: { transfer: Record<string, unknown>; onClose: () => void; onSaved: () => void }) {
  useScrollLock(true);
  const toast = useToast();
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  const [ctw, setCtw] = useState<Record<string, unknown>[]>([]);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"ISG" | "IG">("ISG");
  // ยอดที่ transfer นี้ตัดบิล CTW ไว้เดิม (จาก lines) — ใช้คิดส่วนต่างตอนบันทึก + เพดาน
  const oldCutByBill = useMemo(() => {
    const m: Record<string, number> = {};
    (Array.isArray(transfer.lines) ? (transfer.lines as Record<string, unknown>[]) : []).filter(l => l.kind === "ctw")
      .forEach(l => { const b = String(l.bill_id); m[b] = (m[b] ?? 0) + num(l.paid_thb); });
    return m;
  }, [transfer]);
  // รายการสลิป (แก้ cuts ได้) — เติมบิลที่ตัดไว้แต่ยังไม่ผูกสลิป + ถ้าไม่มีสลิปสร้างให้ 1
  const [slips, setSlips] = useState<TxSlip[]>(() => {
    const base: TxSlip[] = Array.isArray(transfer.tx_slips) ? (transfer.tx_slips as TxSlip[]).map(s => ({ ...s, cuts: { ...(s.cuts ?? {}) } })) : [];
    const covered = new Set(base.flatMap(s => Object.keys(s.cuts ?? {})));
    const missing = Object.entries(oldCutByBill).filter(([b, v]) => v > 0 && !covered.has(b));
    if (missing.length) {
      const extra = Object.fromEntries(missing);
      if (base.length) base[0] = { ...base[0], cuts: { ...(base[0].cuts ?? {}), ...extra } };
      else base.push({ key: "", bank: "", amount: num(transfer.amount_transferred_thb), at: "", cuts: extra });
    }
    if (base.length === 0 && num(transfer.amount_transferred_thb) > 0) base.push({ key: "", bank: "", amount: num(transfer.amount_transferred_thb), at: "", cuts: {} });
    return base;
  });
  const [openIdx, setOpenIdx] = useState<number | null>(slips.length === 1 ? 0 : null);

  useEffect(() => {
    apiFetch("/api/master-v2/ctw-bills?limit=500&sort_by=doc_date&sort_dir=desc").then(r => r.json())
      .then(j => setCtw((j.data ?? []) as Record<string, unknown>[])).catch(() => {});
  }, []);

  const grpOf = (r: Record<string, unknown>) => (String(r.bill_group ?? "ISG") === "IG" ? "IG" : "ISG");
  // เพดานยอดตัดต่อบิล = min(ยอดสลิปคงเหลือ, net − คนอื่นตัด − สลิปอื่นในรายการนี้ตัด)
  const cap = (slip: TxSlip, idx: number, billId: string, all: TxSlip[]) => {
    const usedOther = Object.entries(slip.cuts ?? {}).reduce((a, [bid, v]) => a + (bid === billId ? 0 : num(v)), 0);
    const slipLeft = Math.max(0, num(slip.amount) - usedOther);
    const b = ctw.find(x => String(x.id) === billId) ?? {};
    const net = num(b.net_amount);
    const clearedOthers = Math.max(0, num(b.cleared_amount) - (oldCutByBill[billId] ?? 0));
    const otherSlips = all.reduce((a, t, j) => a + (j === idx ? 0 : num((t.cuts ?? {})[billId])), 0);
    return Math.max(0, Math.min(slipLeft, net - clearedOthers - otherSlips));
  };
  const toggle = (i: number, billId: string) => setSlips(prev => prev.map((s, idx) => {
    if (idx !== i) return s;
    const cuts = { ...(s.cuts ?? {}) };
    if (billId in cuts) delete cuts[billId];
    else cuts[billId] = +cap(s, i, billId, prev).toFixed(2);
    return { ...s, cuts };
  }));
  const setCut = (i: number, billId: string, raw: string) => setSlips(prev => prev.map((s, idx) => {
    if (idx !== i) return s;
    const capped = Math.min(num(raw), cap(s, i, billId, prev));
    return { ...s, cuts: { ...(s.cuts ?? {}), [billId]: +Math.max(0, capped).toFixed(2) } };
  }));

  const save = async () => {
    setBusy(true);
    try {
      const newByBill: Record<string, number> = {};
      slips.forEach(s => { for (const [b, v] of Object.entries(s.cuts ?? {})) newByBill[b] = (newByBill[b] ?? 0) + num(v); });
      const ids = new Set([...Object.keys(newByBill), ...Object.keys(oldCutByBill)]);
      // อัปเดตยอดค้างบิล CTW เฉพาะส่วนต่าง
      for (const bid of ids) {
        const delta = (newByBill[bid] ?? 0) - (oldCutByBill[bid] ?? 0);
        if (Math.abs(delta) < 0.001) continue;
        const c = ctw.find(x => String(x.id) === bid);
        if (!c) continue;
        const net = num(c.net_amount);
        const newCleared = Math.min(net, Math.max(0, num(c.cleared_amount) + delta));
        await apiFetch(`/api/master-v2/ctw-bills/${bid}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cleared_amount: +newCleared.toFixed(2), cleared_at: net > 0 && newCleared >= net - 0.001 ? new Date().toISOString() : null, actor: "china-app" }) });
      }
      // อัปเดต transfer: tx_slips + เปลี่ยนเฉพาะ ctw lines
      const tl = Array.isArray(transfer.lines) ? (transfer.lines as Record<string, unknown>[]) : [];
      const nonCtw = tl.filter(l => l.kind !== "ctw");
      const ctwLines = Object.entries(newByBill).filter(([, v]) => v > 0.001).map(([bid, v]) => {
        const c = ctw.find(x => String(x.id) === bid);
        return { kind: "ctw", bill_id: bid, label: String(c?.company_name ?? ""), doc_number: String(c?.doc_number ?? ""), paid_thb: +v.toFixed(2) };
      });
      await apiFetch(`/api/master-v2/china-transfers/${String(transfer.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tx_slips: slips, lines: [...nonCtw, ...ctwLines], actor: "china-app" }) });
      toast.success("จับคู่สลิป + อัปเดตบิล CTW แล้ว");
      onSaved();
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  return (
    <Portal>
    <div className="fixed inset-x-0 top-0 h-[100svh] z-[230] bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div className="font-semibold text-slate-800">🔗 จับคู่สลิป ↔ บิล CTW</div>
          <button onClick={onClose} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
        </div>
        <div className="p-3 space-y-2">
          <div className="text-xs text-slate-400">เลือกว่าสลิปแต่ละใบตัดบิล CTW ใบไหน — แก้แค่การจับคู่ ไม่กระทบบิลจีน/ยอดโอน</div>
          {slips.map((s, i) => {
            const cutKeys = Object.keys(s.cuts ?? {}); const open = openIdx === i;
            return (
              <div key={i} className="border border-slate-200 rounded-lg p-2">
                <div className="flex gap-2 items-center">
                  {s.key
                    ? (s.key.toLowerCase().endsWith(".pdf")
                      ? <span className="w-11 h-11 flex-shrink-0 rounded bg-slate-50 border border-slate-200 flex items-center justify-center text-lg">📄</span>
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img loading="lazy" src={r2Url(s.key)} alt="" className="w-11 h-11 flex-shrink-0 rounded object-cover border border-slate-200" />)
                    : <span className="w-11 h-11 flex-shrink-0 rounded bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-slate-300">💵</span>}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-700 truncate">{s.bank || `รายการ ${i + 1}`}</div>
                    <div className="text-[11px] text-slate-400">โอน ฿{fmt(num(s.amount))}</div>
                  </div>
                  <button onClick={() => setOpenIdx(open ? null : i)}
                    className={`flex-shrink-0 h-9 px-2 rounded-lg border text-xs font-medium ${cutKeys.length ? "border-orange-400 bg-orange-50 text-orange-700" : "border-dashed border-slate-300 text-slate-500"}`}>
                    🔗 {cutKeys.length ? `${cutKeys.length} บิล` : "เลือกบิล"} {open ? "▲" : "▼"}
                  </button>
                </div>
                {open && (
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      {([{ v: "ISG", l: "ISG" }, { v: "IG", l: "IG International" }] as const).map(g => (
                        <button key={g.v} onClick={() => setTab(g.v)}
                          className={`h-8 rounded-lg border text-xs font-semibold ${tab === g.v ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-400"}`}>
                          {g.l} <span className="font-normal">({ctw.filter(b => grpOf(b) === g.v).length})</span>
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1">
                      {ctw.filter(b => grpOf(b) === tab).map(b => {
                        const bid = String(b.id), on = (s.cuts ?? {})[bid] !== undefined;
                        const clearedOthers = Math.max(0, num(b.cleared_amount) - (oldCutByBill[bid] ?? 0));
                        const otherSlips = slips.reduce((a, t, j) => a + (j === i ? 0 : num((t.cuts ?? {})[bid])), 0);
                        const remain = Math.max(0, num(b.net_amount) - clearedOthers - otherSlips);
                        return (
                          <div key={bid} className={`rounded-lg border ${on ? "border-orange-400 bg-orange-50" : "border-slate-100"}`}>
                            <label className="flex items-center gap-2 px-2 py-1.5 cursor-pointer">
                              <input type="checkbox" checked={on} onChange={() => toggle(i, bid)} className="accent-orange-500 flex-shrink-0" />
                              <span className="flex-1 min-w-0">
                                <span className="block text-sm font-semibold text-slate-800 truncate">{String(b.doc_number ?? "—")}</span>
                                <span className="block text-[10px] text-slate-400 truncate">{String(b.company_name ?? "")} · {String(b.doc_date ?? "—")}</span>
                              </span>
                              <span className="text-right flex-shrink-0"><span className="block text-sm font-bold text-orange-600">฿{fmt(remain)}</span><span className="block text-[9px] text-slate-400">ค้าง</span></span>
                            </label>
                            {on && (
                              <div className="flex items-center gap-2 px-2 pb-1.5">
                                <span className="text-[11px] text-slate-500 flex-shrink-0">ยอดตัด (฿)</span>
                                <Money value={(s.cuts ?? {})[bid] ? String((s.cuts ?? {})[bid]) : ""} onChange={(v) => setCut(i, bid, v)}
                                  className="flex-1 h-9 px-2 text-sm text-right border border-orange-300 rounded-lg" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {ctw.filter(b => grpOf(b) === tab).length === 0 && <div className="text-center text-slate-300 text-xs py-2">— ไม่มีบิล CTW ในกลุ่มนี้ —</div>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="border-t border-slate-100 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button onClick={save} disabled={busy} className="w-full h-12 bg-emerald-600 text-white rounded-lg font-semibold disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึกการจับคู่"}</button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

// ---------------- ใบสรุปการโอน (โหลดเป็นรูปได้) ----------------
function TransferReceiptPopup({ t, onClose, autoSendLine, onDelete, onEdit, onLinkSlips, onFillThb }: { t: Record<string, unknown>; onClose: () => void; autoSendLine?: boolean; onDelete?: () => void; onEdit?: () => void; onLinkSlips?: () => void; onFillThb?: (thb: number) => Promise<boolean> }) {
  useScrollLock(true);
  const toast = useToast();
  // WeChat ที่ยังไม่มียอดบาท → ช่องกรอกยอดบาทในใบสรุป (ยอดอยู่ใน LINE)
  const [fillThb, setFillThb] = useState("");
  const [filling, setFilling] = useState(false);
  const submitFill = async () => {
    const n = num(fillThb);
    if (!(n > 0)) { toast.error("ใส่ยอดบาทก่อน"); return; }
    if (!onFillThb) return;
    setFilling(true);
    try { if (await onFillThb(n)) setFillThb(""); } finally { setFilling(false); }
  };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [sendState, setSendState] = useState<"" | "sending" | "sent">("");
  useEffect(() => {
    const f = (document as Document & { fonts?: FontFaceSet & { load?: (s: string) => Promise<unknown>; ready?: Promise<unknown> } }).fonts;
    if (!f) { setFontsReady(true); return; }
    const fams = ["'Noto Sans Thai'", "'Sarabun'"];
    const specs = fams.flatMap((fam) => [`14px ${fam}`, `17px ${fam}`, `bold 20px ${fam}`, `bold 28px ${fam}`]);
    Promise.all([...(f.load ? specs.map((s) => f.load!(s).catch(() => {})) : []), f.ready].filter(Boolean))
      .then(() => setFontsReady(true)).catch(() => setFontsReady(true));
  }, []);
  const ls = Array.isArray(t.lines) ? (t.lines as Record<string, unknown>[]) : [];
  const cn = ls.filter(l => l.kind === "china"), cw = ls.filter(l => l.kind === "ctw");
  const atts = Array.isArray(t.attachments) ? (t.attachments as unknown[]).map(String) : [];
  const r2Url = useFileRefResolver();   // ref → ลิงก์ (R2 เดิม / Supabase ส่วนตัว — components/file-ref)
  const isPdf = (k: string) => k.toLowerCase().endsWith(".pdf");
  // ดึงข้อมูลเพิ่ม: ยอดคงเหลือบัญชีจีน + ค่าโอน(fee)บิลจีน + วันที่บิล CTW (ใช้ได้ทั้งรายการเก่า/ใหม่)
  const [extras, setExtras] = useState<{ balanceRmb: number; bal: ReceiptBalance; feeByBill: Record<string, number>; ctwDateByBill: Record<string, string> } | null>(null);
  useEffect(() => {
    let cancel = false;
    (async () => {
      const [bal, cb, cbw] = await Promise.all([
        fetchReceiptBalance(t),   // รอบจ่ายจากยอดคงเหลือ → ได้ยอดก่อน/หลัง ณ ตอนบันทึกใบนี้ด้วย
        apiFetch("/api/master-v2/china-bills?limit=500").then(r => r.json()).catch(() => ({ data: [] })),
        apiFetch("/api/master-v2/ctw-bills?limit=500").then(r => r.json()).catch(() => ({ data: [] })),
      ]);
      if (cancel) return;
      const feeByBill: Record<string, number> = {}; (cb.data ?? []).forEach((b: Record<string, unknown>) => { feeByBill[String(b.id)] = num(b.fee_rmb); });
      const ctwDateByBill: Record<string, string> = {}; (cbw.data ?? []).forEach((b: Record<string, unknown>) => { ctwDateByBill[String(b.id)] = String(b.doc_date ?? ""); });
      setExtras({ balanceRmb: bal.rmb, bal, feeByBill, ctwDateByBill });
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const feeOf = (l: Record<string, unknown>) => lineFeeRmb(l, extras?.feeByBill[String(l.bill_id)] ?? 0);
  const feeSum = +cn.reduce((s, l) => s + feeOf(l), 0).toFixed(2);   // ค่าโอนรวมทุกร้าน (อยู่ในยอด "รวมยอด (บิลจีน)" แล้ว)
  const feeSumLabel = tr("ในนั้นเป็นค่าโอน", "Incl. transfer fee");

  // ---- แถวข้อมูลของใบสรุป (ใช้ร่วมกันทั้ง "รวมบิล" และ "แยกบิล") ----
  const summaryRows = (): ReceiptRow[] => {
    const bd = t.breakdown as Record<string, unknown> | undefined;
    const refRow = t.ref_no ? [{ t: "kv", l: "เลขอ้างอิง", r: String(t.ref_no) } as ReceiptRow] : [];
    // จ่ายจากยอดคงเหลือล้วน → ตั้งต้น − บิลจีน = หลังจ่าย (ยอด ณ ตอนบันทึกใบนี้) · ไม่มีแถวเรท/โอนจริง
    if (isBalanceOnly(t)) return [
      ...refRow,
      { t: "sub", l: BALANCE_ONLY_TAG },
      ...balanceOnlyRows(t, extras?.bal ?? null).map(r => ({ t: "kv", l: r.l, r: r.r,
        bold: r.tone !== "minus", color: r.tone === "minus" ? "#ea580c" : r.tone === "end" ? "#059669" : undefined } as ReceiptRow)),
    ];
    // โอนตรง WeChat → ยอดหยวน · ยอดบาท (หรือ รอกรอกยอดบาท) · เรท ฿÷¥ · ไม่มีแถวยอดคงเหลือ
    if (isWechat(t)) return [
      ...refRow,
      { t: "sub", l: WECHAT_TAG },
      ...wechatRows(t).map(r => ({ t: "kv", l: r.l, r: r.r,
        bold: r.tone === "main", color: r.tone === "pending" ? "#d97706" : undefined } as ReceiptRow)),
    ];
    return [
      ...refRow,
      { t: "kv", l: "โอนจริง", r: fmtTransferred(t.transferred), bold: true },
      ...(bd ? [
        ...(num(bd.thb) > 0 ? [{ t: "kv", l: "หัก ค่าส่ง/VAT", r: "−฿" + fmt(num(bd.thb)), color: "#e11d48" } as ReceiptRow] : []),
        { t: "kv", l: "คงเหลือ", r: "฿" + fmt(num(bd.chinaRemainThb)) } as ReceiptRow,
        { t: "kv", l: `เรทที่ใช้ (ชั้น ${String(bd.tier ?? "")})`, r: fmt(num(t.rate)) } as ReceiptRow,
        { t: "kv", l: "เป็นเงินจีน", r: "¥" + fmt(+num(bd.chinaYuanBought).toFixed(2)) } as ReceiptRow,
        ...(num(bd.shortfallRmb) > 0 ? [{ t: "kv", l: "หัก ยอดคงเหลือจีน", r: "¥" + fmt(+num(bd.shortfallRmb).toFixed(2)), color: "#ea580c" } as ReceiptRow] : []),
        { t: "kv", l: "รวมยอด (บิลจีน)", r: "¥" + fmt(num(t.selectedRmb)), bold: true } as ReceiptRow,
        ...(feeSum > 0 ? [{ t: "kv", l: feeSumLabel, r: "¥" + fmt(feeSum) } as ReceiptRow] : []),
      ] : [{ t: "kv", l: "เรทที่ใช้", r: fmt(num(t.rate)) } as ReceiptRow]),
      { t: "kv", l: "เข้าบัญชีจีน (ส่วนต่าง)", r: "¥" + fmt(+num(t.chinaInRmb).toFixed(2)), color: "#059669" },
      ...(extras ? [{ t: "kv", l: "ยอดคงเหลือบัญชีจีน", r: "¥" + fmt(+extras.balanceRmb.toFixed(2)), bold: true, color: "#059669" } as ReceiptRow] : []),
    ];
  };
  // แถวของบิลจีน 1 ใบ (ชื่อร้าน + ยอด + ข้อมูลบัญชี)
  //   showFee=false (ค่าเริ่มต้น · รูป/ไลน์ที่ส่งออก) → ยอดร้าน = ยอดที่ร้านได้จริง ไม่มีค่าโอน/รวม (★ 2026-12-15 เจ้าของ กันร้านงงว่าต้องโอนยอดไหน)
  const chinaBillRows = (l: Record<string, unknown>, showFee = false): ReceiptRow[] => {
    const sp = (l.sup ?? {}) as Record<string, unknown>;
    const fee = feeOf(l); const base = num(l.paid_rmb) - fee;
    // ยอดชิดขวา 3 บรรทัด: ยอด / ค่าโอน / รวม (ถ้ามีค่าโอน และขอให้แสดง)
    const rows: ReceiptRow[] = [{ t: "kv", l: String(l.label || "—"), r: "¥" + fmt(fee > 0 ? +base.toFixed(2) : num(l.paid_rmb)), bold: true }];
    if (fee > 0 && showFee) {
      rows.push({ t: "right", l: "ค่าโอน", r: "¥" + fmt(fee), color: "#0f172a" });   // สีดำชัด ๆ ตามที่เจ้าของขอ
      rows.push({ t: "right", l: "รวม", r: "¥" + fmt(num(l.paid_rmb)), bold: true });
    }
    if (sp.name_en) rows.push({ t: "sub", l: String(sp.name_en) });
    if (sp.phone) rows.push({ t: "sub", l: "โทร: " + String(sp.phone) });
    if (sp.bank_account_name) rows.push({ t: "sub", l: "ชื่อบัญชี: " + String(sp.bank_account_name) });
    if (sp.account_number) rows.push({ t: "sub", l: "เลขบัญชี: " + String(sp.account_number) });
    if (sp.bank_name_brief) rows.push({ t: "sub", l: "ธนาคาร: " + String(sp.bank_name_brief) });
    return rows;
  };
  // แถวของบิล CTW 1 ใบ
  const ctwBillRows = (l: Record<string, unknown>): ReceiptRow[] => {
    const d = extras?.ctwDateByBill[String(l.bill_id)];
    return [
      { t: "kv", l: String(l.doc_number || "—"), r: "฿" + fmt(num(l.paid_thb)), bold: true },
      { t: "sub", l: String(l.label || "—") + (d ? ` · ${d}` : "") },
    ];
  };
  const headerSub = `เลขโอน ${String(t.transfer_no ?? "—")} · ${String(t.date ?? "")}`;

  // วาดใบสรุปการโอน "รวมบิล" ลง canvas (ใช้ทั้งโหลดรูปและส่ง LINE)
  const allRows = (showFee = false): ReceiptRow[] => {
    const rows: ReceiptRow[] = summaryRows();
    if (cn.length) {
      rows.push({ t: "sep" }, { t: "head", l: `บิลจีน (${cn.length})` });
      cn.forEach((l, i) => { if (i > 0) rows.push({ t: "sep" }); rows.push(...chinaBillRows(l, showFee)); });   // เส้นแบ่งระหว่างร้าน
    }
    if (cw.length) {
      rows.push({ t: "sep" }, { t: "head", l: `บิล CTW (${cw.length})` });
      cw.forEach(l => rows.push(...ctwBillRows(l)));
    }
    return rows;
  };
  // ★ canvas นี้ใช้ส่ง LINE ด้วย → ไม่มีค่าโอนในยอดร้านเสมอ
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    drawTransferReceipt(cv, headerSub, allRows(false));
    cv.style.width = "100%"; cv.style.height = "auto";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, cn, cw, fontsReady, extras]);

  const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]/g, "_");
  const canvasBlob = (cv: HTMLCanvasElement | null) => new Promise<Blob | null>(res => cv ? cv.toBlob(res, "image/png") : res(null));

  // โหลดรูป "รวมบิล" = รูปเดียวมีทุกบิล
  const saveImageAll = async (showFee = false) => {
    setBusy(true);
    try {
      let src = canvasRef.current;
      if (showFee) { src = document.createElement("canvas"); drawTransferReceipt(src, headerSub, allRows(true)); }
      const blob = await canvasBlob(src);
      if (!blob) { toast.error("สร้างรูปไม่สำเร็จ"); return; }
      await downloadOrSaveImages([{ blob, name: fileSafe(`china-transfer-${String(t.transfer_no ?? "")}.png`) }]);
      toast.success("บันทึกรูปแล้ว");
    } catch (e) { if ((e as Error).name !== "AbortError") toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  // โหลดรูป "แยกบิล" = บิลละ 1 รูป (หัวใบเดียวกัน + เรท + ข้อมูลร้าน/บัญชีของบิลนั้น)
  //   ★ 2026-12-15 ไว้ส่งให้แต่ละร้าน → ไม่มีเรท โชว์แค่ร้าน ยอด บัญชี
  const saveImageEach = async (showFee = false) => {
    setBusy(true);
    try {
      const total = cn.length + cw.length;
      if (!total) { toast.error("รายการโอนนี้ไม่มีบิล"); return; }
      const files: { blob: Blob; name: string }[] = [];
      let idx = 0;
      const render = async (rows: ReceiptRow[], tag: string) => {
        idx += 1;
        const cv = document.createElement("canvas");
        drawTransferReceipt(cv, `${headerSub} · บิล ${idx}/${total}`, rows);
        const blob = await canvasBlob(cv);
        if (blob) files.push({ blob, name: fileSafe(`china-transfer-${String(t.transfer_no ?? "")}-${idx}-${tag}.png`) });
      };
      for (const l of cn) await render([{ t: "head", l: "บิลจีน" }, ...chinaBillRows(l, showFee)], String(l.label || "china"));
      for (const l of cw) await render([{ t: "head", l: "บิล CTW" }, ...ctwBillRows(l)], String(l.doc_number || "ctw"));
      if (!files.length) { toast.error("สร้างรูปไม่สำเร็จ"); return; }
      await downloadOrSaveImages(files);
      toast.success(`บันทึกรูปแล้ว ${files.length} รูป`);
    } catch (e) { if ((e as Error).name !== "AbortError") toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  // โหลดรูป "สรุปอย่างเดียว" = แค่ส่วนหัวสรุป (โอนจริง / เรท / เงินจีน / ยอดคงเหลือ) ไม่มีรายการบิลย่อย
  //   ★ 2026-11-06 เจ้าของขอ "ไม่ต้องโชว์รายการย่อย เอาแค่สรุปอย่างเดียว"
  const saveImageSummary = async () => {
    setBusy(true);
    try {
      const cv = document.createElement("canvas");
      drawTransferReceipt(cv, headerSub, summaryRows());
      const blob = await canvasBlob(cv);
      if (!blob) { toast.error("สร้างรูปไม่สำเร็จ"); return; }
      await downloadOrSaveImages([{ blob, name: fileSafe(`china-transfer-${String(t.transfer_no ?? "")}-summary.png`) }]);
      toast.success("บันทึกรูปแล้ว");
    } catch (e) { if ((e as Error).name !== "AbortError") toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  // กดปุ่มโหลดรูป → ถามก่อนว่าจะ "รวมบิล" (รูปเดียว) / "แยกบิล" (บิลละรูป · มี 2 บิลขึ้นไป) / "สรุปอย่างเดียว"
  //   ไม่มีบิลเลย = รูปรวมก็คือสรุปอยู่แล้ว ไม่ต้องถาม
  const [askSaveMode, setAskSaveMode] = useState(false);
  const [saveShowFee, setSaveShowFee] = useState(false);   // ติ๊ก "แสดงค่าโอน" ในรูปที่โหลด (ปกติไม่ติ๊ก)
  const saveImage = () => { setSaveShowFee(false); if (cn.length + cw.length === 0) void saveImageAll(); else setAskSaveMode(true); };

  // ส่งใบสรุปการโอน "เป็นรูป" + สลิปที่แนบ เข้า LINE กลุ่ม
  const sendLineImage = async () => {
    setBusy(true); setSendState("sending");
    try {
      const cv = canvasRef.current; if (!cv) { toast.error("สร้างรูปไม่สำเร็จ"); setSendState(""); return; }
      const dataUrl = cv.toDataURL("image/png");
      const cfg: Record<string, string> = await apiFetch("/api/master-v2/china-app-settings?limit=20").then(r => r.json())
        .then(j => ((j.data ?? []).find((x: Record<string, unknown>) => x.skey === "line_config")?.sval ?? {}))
        .catch(() => ({}));
      const base = String(cfg.share_base ?? "").replace(/\/$/, "");
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const link = t.transfer_id ? `${origin}/app/china-pay?transfer=${String(t.transfer_id)}` : `${origin}/app/china-pay`;
      let text = `💸 ใบสรุปการโอนเงินจีน\nเลขโอน: ${String(t.transfer_no ?? "—")}\nวันที่: ${String(t.date ?? "")}\n${isWechat(t)
        ? `💬 WeChat · ` + wechatRows(t).map(r => `${r.l} ${r.r}`).join(" · ")
        : isBalanceOnly(t)
        ? balanceOnlyRows(t, extras?.bal ?? null).map(r => `${r.l} ${r.r}`).join(" · ")
        : `เรท: ${fmt(num(t.rate))} · โอนจริง ${fmtTransferred(t.transferred)}`}`;
      if (cn.length) text += `\n\nบิลจีน:\n` + cn.map(l => `• ${String(l.label || "—")} ¥${fmt(+(num(l.paid_rmb) - feeOf(l)).toFixed(2))}`).join("\n");   // ไม่มีค่าโอน
      if (cw.length) text += `\n\nบิล CTW:\n` + cw.map(l => `• ${String(l.label || "—")}${l.doc_number ? ` (${String(l.doc_number)})` : ""} ฿${fmt(num(l.paid_thb))}`).join("\n");
      const toPublic = async (du: string, name: string) => {
        const up = await apiFetch("/api/china-pay/share-image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl: du, name }) }).then(r => r.json()).catch(() => ({}));
        return up.key ? `${base}/${up.key}` : "";
      };
      const keyToDataUrl = async (key: string) => {
        try { const blob = await fetchFileRefBlob(key); if (!blob) return "";
          return await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(""); fr.readAsDataURL(blob); });
        } catch { return ""; }
      };
      let imageUrl = "", slipUrls: string[] = [];
      if (base) {
        imageUrl = await toPublic(dataUrl, `transfer-${String(t.transfer_no ?? "")}`);
        const imgs = atts.filter(k => !isPdf(k)).slice(0, 3);   // LINE: รูปสรุป + สลิป ≤4 รูป/ครั้ง
        for (const k of imgs) { const du = await keyToDataUrl(k); if (du) { const u = await toPublic(du, "slip"); if (u) slipUrls.push(u); } }
      }
      const res = await apiFetch("/api/china-pay/line-push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, purpose: "transfer", imageUrl, imageUrls: slipUrls, button: { label: "เปิดใบสรุปการโอน", url: link } }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { setSendState("sent"); setTimeout(() => setSendState(""), 1600); toast.success(imageUrl ? `ส่งรูปเข้า LINE แล้ว${slipUrls.length ? ` (+สลิป ${slipUrls.length})` : ""}` : "ส่งข้อความเข้า LINE แล้ว (ยังไม่ได้ตั้ง R2 public)"); return; }
      setSendState("");
      if (j.needConfig) { toast.error("ยังไม่ได้ตั้งค่า LINE Bot — เปิดให้เลือกกลุ่มเอง"); window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank"); }
      else toast.error(j.error ?? "ส่ง LINE ไม่ได้");
    } catch (e) { setSendState(""); toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  // เปิดมาจากปุ่ม "ส่งไลน์ (รูป)" ของ popup โอนสำเร็จ → ส่งอัตโนมัติครั้งเดียว (รอ canvas วาดเสร็จ)
  const autoRef = useRef(false);
  useEffect(() => {
    if (!autoSendLine || autoRef.current) return;
    autoRef.current = true;
    const id = setTimeout(() => { sendLineImage(); }, 200);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Portal>
    <div className="fixed inset-x-0 top-0 h-[100svh] z-[220] bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92svh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between sticky top-0 z-10">
          <div className="font-semibold text-slate-800">ใบสรุปการโอน</div>
          <button onClick={onClose} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
        </div>
        <canvas ref={canvasRef} className="hidden" />
        <div id="tx-receipt" className="p-4">
          <div className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white rounded-xl p-3 mb-3">
            <div className="font-bold">💸 ใบสรุปการโอนเงินจีน</div>
            <div className="text-xs opacity-90">เลขโอน {String(t.transfer_no ?? "—")} · {String(t.date ?? "")}</div>
          </div>
          {!!t.ref_no && <Row label="เลขอ้างอิง" v={String(t.ref_no)} />}
          {/* แถวค่าเงิน — ค่าชิดขวาเสมอ (ml-auto text-right) + ห้ามตัดบรรทัด (กันตอนพิมพ์) */}
          {!isBalanceOnly(t) && !isWechat(t) && <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">โอนจริง</span><span className="font-bold text-slate-900 whitespace-nowrap ml-auto text-right">{fmtTransferred(t.transferred)}</span></div>}
          {(() => { const bd = t.breakdown as Record<string, unknown> | undefined;
            // โอนตรง WeChat → ยอดหยวน · ยอดบาท (หรือป้ายรอกรอก + ช่องกรอก) · เรท ฿÷¥
            if (isWechat(t)) return (
              <>
                <div className="text-xs font-medium text-emerald-700 mb-0.5">💬 {WECHAT_TAG}</div>
                {wechatRows(t).map(r => (
                  <div key={r.l} className="flex justify-between gap-3">
                    <span className="text-slate-500 flex-shrink-0">{r.l}</span>
                    {r.tone === "pending"
                      ? <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 ml-auto">{r.r}</span>
                      : <span className={`whitespace-nowrap ml-auto text-right ${r.tone === "main" ? "font-bold text-slate-900" : "text-slate-500"}`}>{r.r}</span>}
                  </div>
                ))}
                {onFillThb && isWxPending(t) && (
                  <div className="mt-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 print:hidden">
                    <div className="text-xs text-amber-800 mb-1.5">กรอกยอดบาทจาก LINE — ระบบคิดเรทให้เอง (฿ ÷ ¥)</div>
                    <div className="flex gap-2">
                      <Money value={fillThb} onChange={setFillThb} placeholder="ยอดบาท"
                        className="flex-1 min-w-0 h-10 px-2 text-base text-right font-bold border border-amber-300 rounded-lg bg-white" />
                      <button onClick={submitFill} disabled={filling}
                        className="flex-shrink-0 h-10 px-4 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">{filling ? "กำลังบันทึก…" : "บันทึก"}</button>
                    </div>
                    {num(fillThb) > 0 && txWxTotalRmb(t) > 0 && <div className="mt-1 text-[11px] text-amber-700 text-right">เรท ≈ {(num(fillThb) / txWxTotalRmb(t)).toFixed(4)}</div>}
                  </div>
                )}
              </>
            );
            // จ่ายจากยอดคงเหลือล้วน → ตั้งต้น − บิลจีน = หลังจ่าย (ยอด ณ ตอนบันทึกใบนี้) · ไม่มีเรท/โอนจริง
            if (isBalanceOnly(t)) return (
              <>
                <div className="text-xs font-medium text-emerald-700 mb-0.5">{BALANCE_ONLY_TAG}</div>
                {balanceOnlyRows(t, extras?.bal ?? null).map(r => (
                  <div key={r.l} className={`flex justify-between gap-3 ${r.tone === "end" ? "border-t border-slate-100 pt-1 mt-1" : ""}`}>
                    <span className="text-slate-500 flex-shrink-0">{r.l}</span>
                    <span className={`whitespace-nowrap ml-auto text-right ${r.tone === "minus" ? "text-orange-600" : r.tone === "end" ? "font-bold text-emerald-700" : "font-bold text-slate-900"}`}>{r.r}</span>
                  </div>
                ))}
              </>
            );
            if (!bd) return <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">เรทที่ใช้</span><span className="font-medium text-slate-800 whitespace-nowrap ml-auto text-right">{fmt(num(t.rate))}</span></div>; return (
            <>
              {num(bd.thb) > 0 && <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">หัก ค่าส่ง/VAT</span><span className="text-rose-600 whitespace-nowrap ml-auto text-right">−฿{fmt(num(bd.thb))}</span></div>}
              <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">คงเหลือ</span><span className="font-medium text-slate-800 whitespace-nowrap ml-auto text-right">฿{fmt(num(bd.chinaRemainThb))}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">เรทที่ใช้ (ชั้น {String(bd.tier ?? "")})</span><span className="font-medium text-slate-800 whitespace-nowrap ml-auto text-right">{fmt(num(t.rate))}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">เป็นเงินจีน</span><span className="font-medium text-slate-800 whitespace-nowrap ml-auto text-right">¥{fmt(+num(bd.chinaYuanBought).toFixed(2))}</span></div>
              {num(bd.shortfallRmb) > 0 && <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">หัก ยอดคงเหลือจีน</span><span className="text-orange-600 whitespace-nowrap ml-auto text-right">¥{fmt(+num(bd.shortfallRmb).toFixed(2))}</span></div>}
              <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">รวมยอด (บิลจีน)</span><span className="font-bold text-slate-900 whitespace-nowrap ml-auto text-right">¥{fmt(num(t.selectedRmb))}</span></div>
              {feeSum > 0 && <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">{feeSumLabel}</span><span className="text-slate-700 whitespace-nowrap ml-auto text-right">¥{fmt(feeSum)}</span></div>}
            </>
          ); })()}
          {!isBalanceOnly(t) && !isWechat(t) && <div className="flex justify-between gap-3"><span className="text-slate-500 flex-shrink-0">เข้าบัญชีจีน (ส่วนต่าง)</span><span className="font-medium text-emerald-700 whitespace-nowrap ml-auto text-right">¥{fmt(+num(t.chinaInRmb).toFixed(2))}</span></div>}
          {extras && !isBalanceOnly(t) && !isWechat(t) && <div className="flex justify-between gap-3 border-t border-slate-100 pt-1 mt-1"><span className="text-slate-500 flex-shrink-0">ยอดคงเหลือบัญชีจีน</span><span className="font-bold text-emerald-700 whitespace-nowrap ml-auto text-right">¥{fmt(+extras.balanceRmb.toFixed(2))}</span></div>}
          {cn.length > 0 && (
            <div className="mt-3">
              <div className="text-xs font-semibold text-slate-500 mb-1">บิลจีน ({cn.length})</div>
              {cn.map((l, i) => {
                const sp = (l.sup ?? {}) as Record<string, unknown>;
                const fee = feeOf(l); const base = num(l.paid_rmb) - fee;
                return (
                  <div key={i} className="border-b border-slate-100 py-2">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-slate-800 mr-2 min-w-0 truncate">{String(l.label || "—")}</span>
                      {/* ยอดชิดขวา 3 บรรทัด: ยอด / ค่าโอน / รวม */}
                      <span className="flex-shrink-0 ml-auto text-right whitespace-nowrap">
                        <span className="block font-semibold text-slate-800">¥{fmt(fee > 0 ? +base.toFixed(2) : num(l.paid_rmb))}</span>
                        {fee > 0 && <span className="block text-xs text-slate-900">ค่าโอน ¥{fmt(fee)}</span>}
                        {fee > 0 && <span className="block text-xs font-semibold text-slate-800">รวม ¥{fmt(num(l.paid_rmb))}</span>}
                      </span>
                    </div>
                    {!!sp.name_en && <div className="text-[11px] text-slate-500">{String(sp.name_en)}</div>}
                    <div className="text-[11px] text-slate-500 mt-0.5 space-y-0.5">
                      {!!sp.phone && <div>โทร: {String(sp.phone)}</div>}
                      {!!sp.bank_account_name && <div>ชื่อบัญชี: {String(sp.bank_account_name)}</div>}
                      {!!sp.account_number && <div>เลขบัญชี: {String(sp.account_number)}</div>}
                      {!!sp.bank_name_brief && <div>ธนาคาร: {String(sp.bank_name_brief)}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {cw.length > 0 && (
            <div className="mt-3">
              <div className="text-xs font-semibold text-slate-500 mb-1">บิล CTW ({cw.length})</div>
              {cw.map((l, i) => { const d = extras?.ctwDateByBill[String(l.bill_id)]; return (
                <div key={i} className="border-b border-slate-100 py-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold text-slate-800 truncate mr-2">{String(l.doc_number || "—")}</span>
                    <span className="text-slate-800 flex-shrink-0 font-semibold">฿{fmt(num(l.paid_thb))}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">{String(l.label || "—")}{d ? ` · ${d}` : ""}</div>
                </div>
              ); })}
            </div>
          )}
          {/* สลิป/รูปที่แนบกับการโอน — แตะดูเต็มจอ */}
          {atts.length > 0 && (
            <div className="mt-3">
              <div className="text-xs font-semibold text-slate-500 mb-1">สลิป/รูปที่แนบ ({atts.length})</div>
              <div className="grid grid-cols-3 gap-2">
                {atts.map((k) => (
                  isPdf(k) ? (
                    <a key={k} href={r2Url(k)} target="_blank" rel="noreferrer"
                      className="rounded-md border border-slate-200 overflow-hidden bg-slate-50 flex flex-col items-center justify-center h-24 text-slate-600">
                      <span className="text-3xl">📄</span>
                      <span className="text-[10px] truncate w-full px-1 text-center">{k.split("/").pop()}</span>
                    </a>
                  ) : (
                    <button key={k} type="button" onClick={() => setLightbox(r2Url(k) ?? null)}
                      className="block rounded-md border border-slate-200 overflow-hidden bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img loading="lazy" src={r2Url(k)} alt="" className="w-full h-24 object-cover" />
                    </button>
                  )
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-100 bg-white space-y-2 print:hidden">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={saveImage} disabled={busy} className="h-12 bg-slate-700 text-white rounded-lg font-medium disabled:opacity-50">💾 โหลดรูป</button>
            <button onClick={() => window.print()} className="h-12 border border-slate-300 text-slate-700 rounded-lg font-medium">🖨️ พิมพ์</button>
          </div>
          <button onClick={sendLineImage} disabled={busy} className="w-full h-12 bg-[#06C755] text-white rounded-lg font-medium disabled:opacity-50">{busy ? "กำลังส่ง…" : "📩 ส่งไลน์ (รูป) + สลิป"}</button>
          <button onClick={async () => { setBusy(true); await pushTransferLine(t, toast); setBusy(false); }} disabled={busy}
            className="w-full h-11 border border-[#06C755] text-[#06C755] rounded-lg text-sm font-medium disabled:opacity-50">📩 ส่งไลน์ (ข้อความ)</button>
          {onLinkSlips && (
            <button onClick={onLinkSlips} className="w-full h-11 border border-orange-300 text-orange-700 bg-orange-50 rounded-lg text-sm font-medium hover:bg-orange-100">🔗 จับคู่สลิป ↔ บิล CTW</button>
          )}
          {(onEdit || onDelete) && (
            <div className="grid grid-cols-2 gap-2">
              {onEdit && (
                <button onClick={onEdit} className="h-11 border border-amber-300 text-amber-700 bg-amber-50 rounded-lg text-sm font-medium hover:bg-amber-100">✏️ แก้ไขรายการนี้</button>
              )}
              {onDelete && (
                <button onClick={onDelete} className="h-11 border border-red-300 text-red-700 bg-red-50 rounded-lg text-sm font-medium hover:bg-red-100">🗑 ลบ (คืนยอดบิล)</button>
              )}
            </div>
          )}
        </div>
      </div>
      {lightbox && (
        <Portal><div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); setLightbox(null); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-w-full max-h-full object-contain" />
          <button onClick={(e) => { e.stopPropagation(); setLightbox(null); }} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white text-2xl leading-none">×</button>
        </div></Portal>
      )}
      {askSaveMode && (
        <ChoicePopup title="โหลดรูปแบบไหน?" message={`รายการโอนนี้มี ${cn.length + cw.length} บิล`}
          options={[
            { key: "all", icon: "🧾", label: "รวมบิล", desc: "รูปเดียว มีทุกบิลในใบสรุป" },
            ...(cn.length + cw.length > 1 ? [{ key: "each", icon: "🗂️", label: "แยกบิล", desc: `บิลละ 1 รูป (ได้ ${cn.length + cw.length} รูป) เอาไว้ส่งแยกร้าน` }] : []),
            { key: "summary", icon: "📋", label: "สรุปอย่างเดียว", desc: "รูปเดียว แค่ยอดสรุป ไม่มีรายการบิลย่อย" },
          ]}
          extra={feeSum > 0 ? (
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
              <input type="checkbox" className="w-4 h-4" checked={saveShowFee} onChange={e => setSaveShowFee(e.target.checked)} />
              {tr("แสดงค่าโอนในยอดร้าน", "Show transfer fee per shop")}
            </label>
          ) : undefined}
          onCancel={() => setAskSaveMode(false)}
          onPick={(k) => { setAskSaveMode(false); if (k === "each") void saveImageEach(saveShowFee); else if (k === "summary") void saveImageSummary(); else void saveImageAll(saveShowFee); }} />
      )}
      {sendState && <SendingOverlay state={sendState} />}
    </div>
    </Portal>
  );
}

// ---------------- ป้าย "พิมพ์แล้ว" ----------------
function PrintedBadge() {
  return <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-700">🖨️ พิมพ์แล้ว</span>;
}

// ---------------- Popup ยืนยัน (ของกลางเล็กๆ) ----------------
function ConfirmPopup({ title, message, confirmText = "ยืนยัน", tone = "rose", onCancel, onConfirm }: {
  title: string; message?: string; confirmText?: string; tone?: "rose" | "emerald"; onCancel: () => void; onConfirm: () => void;
}) {
  const btn = tone === "emerald" ? "bg-emerald-600" : "bg-orange-600";
  return (
    <div className="fixed inset-0 z-[210] bg-black/40 flex items-center justify-center p-4" onClick={onCancel}>
      <div className="bg-white rounded-2xl w-full max-w-xs p-5 text-center" onClick={e => e.stopPropagation()}>
        <div className="text-lg font-semibold text-slate-800">{title}</div>
        {message && <div className="mt-1 text-sm text-slate-500">{message}</div>}
        <div className="mt-5 flex gap-2">
          <button onClick={onCancel} className="flex-1 h-11 border border-slate-200 rounded-lg text-slate-700">ยกเลิก</button>
          <button onClick={onConfirm} className={`flex-1 h-11 ${btn} text-white rounded-lg font-medium`}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Popup เลือกตัวเลือก (ของกลางเล็กๆ) — เช่น โหลดรูป รวมบิล/แยกบิล ----------------
function ChoicePopup({ title, message, options, extra, onCancel, onPick }: {
  title: string; message?: string; extra?: React.ReactNode;   // extra = ช่องตั้งค่าเสริมใต้ตัวเลือก (เช่น ติ๊กแสดงค่าโอน)
  options: { key: string; label: string; desc?: string; icon?: string }[];
  onCancel: () => void; onPick: (key: string) => void;
}) {
  return (
    <Portal><div className="fixed inset-0 z-[330] bg-black/40 flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); onCancel(); }}>
      <div className="bg-white rounded-2xl w-full max-w-xs p-5" onClick={e => e.stopPropagation()}>
        <div className="text-lg font-semibold text-slate-800 text-center">{title}</div>
        {message && <div className="mt-1 text-sm text-slate-500 text-center">{message}</div>}
        <div className="mt-4 space-y-2">
          {options.map(o => (
            <button key={o.key} type="button" onClick={() => onPick(o.key)}
              className="w-full text-left border border-slate-200 rounded-xl px-4 py-3 hover:bg-emerald-50 hover:border-emerald-300 active:bg-emerald-100 flex items-start gap-3">
              {o.icon && <span className="text-2xl leading-none">{o.icon}</span>}
              <span className="min-w-0">
                <span className="block font-semibold text-slate-800">{o.label}</span>
                {o.desc && <span className="block text-xs text-slate-500 mt-0.5">{o.desc}</span>}
              </span>
            </button>
          ))}
        </div>
        {extra}
        <button type="button" onClick={onCancel} className="mt-3 w-full h-11 border border-slate-200 rounded-lg text-slate-600">ยกเลิก</button>
      </div>
    </div></Portal>
  );
}

// ---------------- Overlay "กำลังส่ง/ส่งแล้ว" เข้า LINE (ของกลาง) ----------------
function SendingOverlay({ state }: { state: "sending" | "sent" }) {
  return (
    <Portal><div className="fixed inset-0 z-[320] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl px-8 py-6 text-center shadow-xl cpok-card min-w-[200px]">
        {state === "sending"
          ? <><div className="text-4xl"><span className="cp-spin inline-block">⏳</span></div><div className="mt-3 text-slate-700 font-medium">กำลังส่งเข้า LINE…</div></>
          : <><div className="text-5xl">✅</div><div className="mt-2 text-emerald-700 font-semibold">ส่งเข้า LINE แล้ว</div></>}
      </div>
    </div></Portal>
  );
}

// ---------------- ใบสรุป (report) → บันทึกรูป / ส่ง LINE ----------------
function ReportPopup({ bill, onClose, onPrinted }: {
  bill: Record<string, unknown>; onClose: () => void; onPrinted?: (id: string, at: string) => void;
}) {
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sup, setSup] = useState<Record<string, unknown> | null>((bill._sup as Record<string, unknown>) ?? null);
  const [busy, setBusy] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [printedLabel] = useState(() => new Date().toLocaleString("th-TH"));
  const [sendState, setSendState] = useState<"" | "sending" | "sent">("");

  const supplierId = bill.supplier_id ? String(bill.supplier_id) : null;
  useEffect(() => {
    if (sup || !supplierId) return;
    apiFetch(`/api/master-v2/partners/${supplierId}`).then(r => r.json()).then(j => setSup(j.data ?? null)).catch(() => {});
  }, [supplierId, sup]);
  // บังคับโหลดฟอนต์ที่ canvas ใช้ให้เสร็จก่อนวาด (กัน iOS วัดความกว้าง ฿/ตัวไทยเพี้ยน → วางตำแหน่งผิด/ตัดขอบ)
  useEffect(() => {
    const f = (document as Document & { fonts?: FontFaceSet & { load?: (s: string) => Promise<unknown>; ready?: Promise<unknown> } }).fonts;
    if (!f) { setFontsReady(true); return; }
    const fams = ["'Noto Sans Thai'", "'Sarabun'"];
    const specs = fams.flatMap((fam) => [`20px ${fam}`, `bold 23px ${fam}`, `bold 34px ${fam}`]);
    Promise.all([...(f.load ? specs.map((s) => f.load!(s).catch(() => {})) : []), f.ready].filter(Boolean))
      .then(() => setFontsReady(true)).catch(() => setFontsReady(true));
  }, []);

  const amount = num(bill.amount_rmb), fee = num(bill.fee_rmb), totalRmb = amount + fee, rate = num(bill.rate);
  const thb = totalRmb * rate;
  const thbBill = isThbBill(bill), thbAmt = num(bill.amount_thb);
  const st = String(bill.status ?? "—");
  const paidFromBalance = rate <= 0 && st === "โอนแล้ว";   // จ่ายจากยอดคงเหลือจีนล้วน (ไม่ใช้เรท) — ไม่ใช่ "รอเรท"
  const thbText = rate > 0 ? "฿" + fmt(thb) : paidFromBalance ? "จ่ายจากยอดคงเหลือจีน" : "รอเรทเงิน";
  const supName = thbBill ? billTypeLabel(bill) : String(bill.supplier_label ?? sup?.name_th ?? bill.supplier_id ?? "—");

  // วาดใบสรุปลง canvas
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    type Line = { l: string; r: string; bold?: boolean; color?: string; big?: boolean; sep?: boolean };
    const lines: Line[] = thbBill ? [
      // บิลค่าส่ง / VAT — ยอดบาทตรง ไม่มีร้าน/เรท
      { l: "ประเภท", r: supName, bold: true },
      { l: "", r: "", sep: true },
      { l: "ยอดโอนรวม", r: "฿" + fmt(thbAmt), bold: true, color: "#e11d48" },
      { l: "", r: "", sep: true },
      { l: "วันที่โอน", r: String(bill.transfer_date ?? "—") },
      { l: "วันที่ลงบิล", r: String(bill.bill_date ?? "—") },
      { l: "สถานะ", r: String(bill.status ?? "—") },
      ...(bill.note ? [{ l: "หมายเหตุ", r: String(bill.note) } as Line] : []),
    ] : [
      { l: "ร้านค้า", r: supName, bold: true },
      ...(sup?.name_en ? [{ l: "", r: String(sup.name_en) } as Line] : []),
      { l: "ธนาคาร", r: sup?.bank_name_brief ? String(sup.bank_name_brief) : "—" },
      { l: "เลขบัญชี", r: sup?.account_number ? String(sup.account_number) : "—" },
      { l: "ชื่อบัญชี", r: sup?.bank_account_name ? String(sup.bank_account_name) : "—" },
      { l: "", r: "", sep: true },
      { l: "ยอด (¥)", r: fmt(amount) },
      ...(fee > 0 ? [{ l: "ค่าโอน (¥)", r: fmt(fee) } as Line] : []),
      { l: "ยอดโอนรวม", r: "¥" + fmt(totalRmb), bold: true },
      { l: "เรท", r: rate ? fmt(rate) : "—" },
      { l: "เป็นเงินบาท", r: thbText, bold: true, color: rate > 0 ? "#e11d48" : paidFromBalance ? "#047857" : "#d97706" },
      { l: "", r: "", sep: true },
      { l: "วันที่โอน", r: String(bill.transfer_date ?? "—") },
      { l: "วันที่ลงบิล", r: String(bill.bill_date ?? "—") },
      { l: "สถานะ", r: String(bill.status ?? "—") },
      ...(bill.note ? [{ l: "หมายเหตุ", r: String(bill.note) } as Line] : []),
    ];
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const W = 680, headerH = 120, rowH = 56, padX = 40, padTop = 30, padBottom = 40;
    const H = headerH + padTop + lines.length * rowH + padBottom;
    cv.width = W * DPR; cv.height = H * DPR;
    cv.style.width = "100%"; cv.style.height = "auto";
    const ctx = cv.getContext("2d"); if (!ctx) return;
    ctx.scale(DPR, DPR);
    const FONT = "'Noto Sans Thai', 'Sarabun', -apple-system, 'Segoe UI', sans-serif";
    const LABEL_SIZE = 20, VAL_SIZE = 23, BIG_SIZE = 32;

    // พื้นหลัง
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
    // header gradient
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, "#e11d48"); grad.addColorStop(1, "#f97316");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `bold 34px ${FONT}`; ctx.fillText("💸 ใบสรุปการโอนเงินจีน", padX, 50);
    ctx.font = `18px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillText(`พิมพ์เมื่อ ${printedLabel}`, padX, 90);

    // วาดค่าแบบย่อฟอนต์อัตโนมัติให้พอดี (กันข้อความยาวล้นขอบ)
    const padR = 64;   // ขอบขวากว้างพิเศษ กันค่าชนขอบ/โดนตัดเวลาเปิดดูในแอปแชต
    const drawValueFit = (text: string, baseSize: number, bold: boolean, color: string, yy: number, leftBound: number) => {
      const maxW = (W - padR) - leftBound;
      let size = baseSize;
      // วัดความกว้างแล้ววาดชิดซ้าย (textAlign:"right" เพี้ยนบน iOS → ค่า ฿ ถูกดันเลยขอบ)
      ctx.fillStyle = color; ctx.textAlign = "left";
      do { ctx.font = `${bold ? "bold " : ""}${size}px ${FONT}`; if (ctx.measureText(text).width <= maxW) break; size -= 1; } while (size > 9);
      const tw = ctx.measureText(text).width;
      ctx.fillText(text, (W - padR) - tw, yy);
    };

    // body
    let y = headerH + padTop + rowH / 2;
    for (const ln of lines) {
      if (ln.sep) {
        ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(padX, y); ctx.lineTo(W - padX, y); ctx.stroke();
        y += rowH; continue;
      }
      // label
      ctx.textAlign = "left"; ctx.fillStyle = "#64748b"; ctx.font = `${LABEL_SIZE}px ${FONT}`;
      const labelW = ln.l ? ctx.measureText(ln.l).width : 0;
      if (ln.l) ctx.fillText(ln.l, padX, y);
      // value (ย่อให้พอดี โดยเว้นพื้นที่ label + ช่องว่าง 16)
      drawValueFit(ln.r, ln.big ? BIG_SIZE : VAL_SIZE, !!ln.bold, ln.color ?? "#1e293b", y, padX + labelW + 16);
      y += rowH;
    }
  }, [sup, supName, amount, fee, totalRmb, rate, thb, bill, printedLabel, fontsReady]);

  const filename = `china-bill-${supName}-${String(bill.transfer_date ?? today())}.png`.replace(/[\\/:*?"<>|]/g, "_");

  const markPrinted = async () => {
    const at = new Date().toISOString();
    try {
      await apiFetch(`/api/master-v2/china-bills/${String(bill.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ printed_at: at, actor: "china-app" }),
      });
      onPrinted?.(String(bill.id), at);
    } catch { /* best-effort */ }
  };

  const getBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => { const cv = canvasRef.current; if (!cv) return resolve(null); cv.toBlob(resolve, "image/png"); });

  const saveImage = async () => {
    setBusy(true);
    try {
      const blob = await getBlob(); if (!blob) { toast.error("สร้างรูปไม่สำเร็จ"); return; }
      await downloadOrSaveImage(blob, filename);
      toast.success("บันทึกรูปแล้ว"); await markPrinted();
    } catch (e) { if ((e as Error).name !== "AbortError") toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  const shareImage = async () => {
    setBusy(true);
    try {
      const blob = await getBlob(); if (!blob) { toast.error("สร้างรูปไม่สำเร็จ"); return; }
      const file = new File([blob], filename, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: "ใบสรุปการโอนเงินจีน", text: `${supName} · ฿${fmt(thb)}` });
        await markPrinted();
      } else {
        toast.error("อุปกรณ์นี้แชร์รูปไม่ได้ — ใช้ปุ่มบันทึกรูปแทน"); await saveImage();
      }
    } catch (e) {
      // ผู้ใช้กดยกเลิกแชร์ ไม่ต้องแจ้ง error
      if ((e as Error).name !== "AbortError") toast.error(String((e as Error).message ?? e));
    } finally { setBusy(false); }
  };

  // ส่งใบสรุป "เป็นรูป" เข้า LINE กลุ่ม (อัปโหลด R2 public → push image) + ข้อความ + ลิงก์เปิดบิล
  const sendLineImage = async () => {
    setBusy(true); setSendState("sending");
    try {
      const cv = canvasRef.current; if (!cv) { toast.error("สร้างรูปไม่สำเร็จ"); setSendState(""); return; }
      const dataUrl = cv.toDataURL("image/png");
      const cfg: Record<string, string> = await apiFetch("/api/master-v2/china-app-settings?limit=20").then(r => r.json())
        .then(j => ((j.data ?? []).find((x: Record<string, unknown>) => x.skey === "line_config")?.sval ?? {}))
        .catch(() => ({}));
      const link = `${window.location.origin}/app/china-pay?bill=${String(bill.id)}`;
      const text = `🧾 ใบสรุปบิลจีน\nร้าน: ${supName}\nยอดโอนรวม: ¥${fmt(totalRmb)}${rate ? ` (฿${fmt(thb)})` : ""}\nเลขบัญชี: ${String(sup?.account_number ?? "—")}`;
      const base = String(cfg.share_base ?? "").replace(/\/$/, "");
      // อัปโหลด dataURL/key → bucket public → คืน URL
      const toPublic = async (dataUrl: string, name: string) => {
        const up = await apiFetch("/api/china-pay/share-image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl, name }) }).then(r => r.json()).catch(() => ({}));
        return up.key ? `${base}/${up.key}` : "";
      };
      const keyToDataUrl = async (key: string) => {
        try { const blob = await fetchFileRefBlob(key); if (!blob) return "";
          return await new Promise<string>((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(""); fr.readAsDataURL(blob); });
        } catch { return ""; }
      };
      let imageUrl = "", slipUrls: string[] = [];
      if (base) {
        imageUrl = await toPublic(dataUrl, `bill-${supName}`);
        // แนบสลิป/รูปที่แนบในบิล (เฉพาะรูป ไม่เอา PDF) สูงสุด 3 ใบ
        const atts = Array.isArray(bill.attachments) ? (bill.attachments as unknown[]).map(String) : [];
        const imgs = atts.filter(k => !k.toLowerCase().endsWith(".pdf")).slice(0, 3);
        for (const k of imgs) { const du = await keyToDataUrl(k); if (du) { const u = await toPublic(du, "slip"); if (u) slipUrls.push(u); } }
      }
      const res = await apiFetch("/api/china-pay/line-push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, purpose: "china_bill", imageUrl, imageUrls: slipUrls, button: { label: "เปิดใบสรุปบิลจีน", url: link } }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { setSendState("sent"); setTimeout(() => setSendState(""), 1600); toast.success(imageUrl ? `ส่งรูปเข้า LINE แล้ว${slipUrls.length ? ` (+สลิป ${slipUrls.length})` : ""}` : "ส่งข้อความเข้า LINE แล้ว (ยังไม่ได้ตั้ง R2 public)"); await markPrinted(); return; }
      setSendState("");
      if (j.needConfig) { toast.error("ยังไม่ได้ตั้งค่า LINE Bot — เปิดให้เลือกกลุ่มเอง"); window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank"); }
      else toast.error(j.error ?? "ส่ง LINE ไม่ได้");
    } catch (e) { setSendState(""); toast.error(String((e as Error).message ?? e)); }
    finally { setBusy(false); }
  };

  return (
    <Portal>
    <div className="fixed inset-0 z-[210] bg-black/50 flex items-end sm:items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-sm max-h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between flex-shrink-0">
          <div className="font-semibold text-slate-800">ใบสรุป</div>
          <button onClick={onClose} className="w-8 h-8 rounded-full text-slate-400 hover:bg-slate-100 text-lg leading-none">×</button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          {/* พรีวิว (HTML — responsive ไม่ถูกตัดบนมือถือ) */}
          <div className="rounded-xl overflow-hidden border border-slate-200 shadow-sm">
            <div className="bg-gradient-to-r from-orange-600 to-orange-500 text-white px-4 py-3">
              <div className="font-bold text-base">💸 ใบสรุปการโอนเงินจีน</div>
              <div className="text-[11px] opacity-90 mt-0.5">พิมพ์เมื่อ {printedLabel}</div>
            </div>
            <div className="p-4 text-sm space-y-2">
              <SlipRow l="ร้านค้า" r={supName} bold />
              {sup?.name_en ? <SlipRow l="" r={String(sup.name_en)} /> : null}
              <SlipRow l="ธนาคาร" r={sup?.bank_name_brief} />
              <SlipRow l="เลขบัญชี" r={sup?.account_number} />
              <SlipRow l="ชื่อบัญชี" r={sup?.bank_account_name} />
              <div className="border-t border-slate-100 my-1" />
              <SlipRow l="ยอด (¥)" r={fmt(amount)} />
              {fee > 0 && <SlipRow l="ค่าโอน (¥)" r={fmt(fee)} />}
              <SlipRow l="ยอดโอนรวม" r={"¥" + fmt(totalRmb)} bold />
              <SlipRow l="เรท" r={rate ? fmt(rate) : "—"} />
              <div className="flex justify-between items-center gap-3">
                <span className="text-slate-500 flex-shrink-0">เป็นเงินบาท</span>
                {rate > 0
                  ? <span className="text-xl font-bold text-orange-600 text-right ml-auto whitespace-nowrap">฿{fmt(thb)}</span>
                  : <span className={`text-base font-bold text-right flex-shrink-0 ${paidFromBalance ? "text-emerald-700" : "text-amber-600"}`}>{thbText}</span>}
              </div>
              <div className="border-t border-slate-100 my-1" />
              <SlipRow l="วันที่โอน" r={bill.transfer_date} />
              <SlipRow l="วันที่ลงบิล" r={bill.bill_date} />
              <SlipRow l="สถานะ" r={st} />
              {!!bill.note && <SlipRow l="หมายเหตุ" r={String(bill.note)} />}
            </div>
          </div>
          {/* canvas ซ่อน — ใช้สร้างรูปตอนบันทึก/แชร์เท่านั้น */}
          <canvas ref={canvasRef} className="hidden" />
          <div className="mt-2 text-center text-[11px] text-slate-400">เมื่อบันทึก/แชร์ ระบบจะทำเครื่องหมาย “พิมพ์แล้ว” ให้</div>
        </div>
        <div className="px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-100 flex-shrink-0 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={saveImage} disabled={busy} className="h-12 border border-slate-300 text-slate-700 rounded-xl font-medium disabled:opacity-50">💾 บันทึกรูป</button>
            <button onClick={shareImage} disabled={busy} className="h-12 bg-orange-600 text-white rounded-xl font-medium disabled:opacity-50">📤 แชร์</button>
          </div>
          <button onClick={sendLineImage} disabled={busy} className="w-full h-12 bg-[#06C755] text-white rounded-xl font-medium disabled:opacity-50">📩 ส่งเข้า LINE กลุ่ม (รูป)</button>
        </div>
      </div>
      {sendState && <SendingOverlay state={sendState} />}
    </div>
    </Portal>
  );
}

// ---------------- กฎอัตโนมัติ (สรุปบิลค้าง ส่ง LINE ทุกวันที่ 26 + ส่งทดสอบ/พรีวิว) ----------------
const SUMMARY_FN_URL = "https://cyivhkecxeoonlowcvaz.supabase.co/functions/v1/china-monthly-summary";
const SUMMARY_FN_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN5aXZoa2VjeGVvb25sb3djdmF6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NzIwOTAsImV4cCI6MjA5MzA0ODA5MH0.5tAnCX7v41dvAsbjJ9oKm8cvLiJB6dgEbdaGL1v1CMg";

function AutomationPage() {
  const toast = useToast();
  const [text, setText] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const hdr = { "Content-Type": "application/json", apikey: SUMMARY_FN_KEY, Authorization: `Bearer ${SUMMARY_FN_KEY}` };
  const load = useCallback(() => {
    setLoading(true);
    fetch(`${SUMMARY_FN_URL}?preview=1`, { method: "POST", headers: hdr, body: JSON.stringify({ preview: true }) })
      .then(r => r.json()).then(j => { setText(String(j.text ?? "")); setCount(typeof j.count === "number" ? j.count : null); })
      .catch(() => setText("โหลดตัวอย่างข้อความไม่สำเร็จ")).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const sendNow = async () => {
    setSending(true);
    try {
      const r = await fetch(SUMMARY_FN_URL, { method: "POST", headers: hdr, body: JSON.stringify({}) });
      const j = await r.json().catch(() => ({}));
      if (j.sent) toast.success("ส่งสรุปเข้า LINE กลุ่มแล้ว");
      else toast.error(j.error ?? "ส่งไม่ได้ — ตรวจการตั้งค่า LINE");
    } catch (e) { toast.error(String((e as Error).message ?? e)); }
    finally { setSending(false); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-start gap-3">
          <div className="text-3xl">🤖</div>
          <div>
            <div className="font-semibold text-slate-800">สรุปบิลค้างโอน → LINE อัตโนมัติ</div>
            <div className="text-sm text-slate-500 mt-0.5">ระบบจะส่งสรุปบิลที่ยัง “รอโอน” เข้า LINE กลุ่ม</div>
          </div>
        </div>
        <div className="mt-3 rounded-lg bg-emerald-50 border border-emerald-100 p-3 text-sm space-y-1">
          <Row label="ทำงานทุก" v="วันที่ 26 ของเดือน" />
          <Row label="เวลา" v="09:00 น." />
          <Row label="สถานะ" v="✅ เปิดใช้งาน" />
        </div>
        <div className="mt-2 text-[11px] text-slate-400">* ทำงานบนเซิร์ฟเวอร์อัตโนมัติ ไม่ต้องเปิดแอปค้างไว้</div>
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <Label>ตัวอย่างข้อความที่จะส่ง {count != null ? `(${count} บิล)` : ""}</Label>
          <button onClick={load} disabled={loading} className="text-xs text-blue-500 disabled:opacity-50">↻ รีเฟรช</button>
        </div>
        {loading
          ? <LoadingState />
          : <pre className="whitespace-pre-wrap break-words text-sm text-slate-700 bg-slate-50 border border-slate-100 rounded-lg p-3 font-sans">{text || "— ไม่มีข้อมูล —"}</pre>}
        <button onClick={sendNow} disabled={sending || loading}
          className="mt-3 w-full h-12 bg-[#06C755] text-white rounded-xl font-semibold disabled:opacity-50">{sending ? "กำลังส่ง…" : "📩 ส่งทดสอบตอนนี้"}</button>
        <div className="mt-1 text-[11px] text-slate-400 text-center">ส่งสรุปชุดนี้เข้า LINE กลุ่มทันที (ใช้ทดสอบ)</div>
      </Card>
    </div>
  );
}

// ---------------- ชิ้นเล็ก ----------------
function Card({ children }: { children: React.ReactNode }) {
  return <div className="bg-white rounded-2xl border border-slate-100 p-4 shadow-sm shadow-slate-200/60">{children}</div>;
}
function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-xs font-medium text-slate-500 mb-1">{children}</div>;
}
function Num({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="number" inputMode="decimal" step="any" value={value} placeholder={placeholder}
    onChange={e => onChange(e.target.value)} className="w-full h-11 px-3 text-base text-right border border-slate-200 rounded-lg" />;
}
// ช่องจำนวนเงิน — โชว์ลูกน้ำคั่นหลักพัน (เก็บค่าจริงไม่มีลูกน้ำ)
function Money({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const display = (() => {
    const s = String(value ?? "");
    if (s === "" || !/[0-9]/.test(s)) return s;
    const [i, ...d] = s.split(".");
    const intf = (i || "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return d.length ? `${intf}.${d.join("")}` : (s.endsWith(".") ? `${intf}.` : intf);
  })();
  const handle = (raw: string) => {
    let cleaned = raw.replace(/,/g, "").replace(/[^0-9.]/g, "");
    const p = cleaned.split(".");
    if (p.length > 2) cleaned = p[0] + "." + p.slice(1).join("");
    onChange(cleaned);
  };
  return <input type="text" inputMode="decimal" value={display} placeholder={placeholder}
    onChange={e => handle(e.target.value)} onFocus={e => e.currentTarget.select()}
    className={className ?? "w-full h-11 px-3 text-base text-right border border-slate-200 rounded-lg"} />;
}
// ช่องวันที่ — โชว์ วว/ดด/ปปปป (DD/MM/YYYY) · เก็บค่าจริงเป็น ISO (YYYY-MM-DD) · กดเปิดปฏิทินเครื่อง
function DateField({ value, onChange, className }: { value: string; onChange: (iso: string) => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const disp = value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split("-").reverse().join("/") : "";
  // สั่งเปิดปฏิทินเอง (กดที่ช่องเปล่า ๆ บน desktop จะไม่เปิดเองถ้าไม่เรียก showPicker)
  const open = () => {
    const el = ref.current; if (!el) return;
    try { (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); }
    catch { el.focus(); }
  };
  return (
    <div className={`relative cursor-pointer ${className ?? ""}`} onClick={open}>
      <div className="w-full h-11 px-3 pr-10 flex items-center text-base border border-slate-200 rounded-lg bg-white">
        {disp || <span className="text-slate-400">วว/ดด/ปปปป</span>}
      </div>
      <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">📅</span>
      {/* native date input ซ่อนไว้ — สั่งเปิดผ่าน showPicker() เวลาคลิก */}
      <input ref={ref} type="date" value={value} onChange={e => onChange(e.target.value)} aria-label="เลือกวันที่" tabIndex={-1}
        className="absolute right-2 bottom-0 w-px h-px opacity-0 pointer-events-none" />
    </div>
  );
}
function Row({ label, v }: { label: string; v: unknown }) {
  if (v == null || v === "") return null;
  return <div className="flex justify-between gap-3"><span className="text-slate-400 flex-shrink-0">{label}</span><span className="text-slate-700 text-right ml-auto break-words">{String(v)}</span></div>;
}
function SlipRow({ l, r, bold }: { l: string; r: unknown; bold?: boolean }) {
  if (r == null || r === "") return null;
  return (
    <div className="flex justify-between gap-3">
      <span className="text-slate-500 flex-shrink-0">{l}</span>
      <span className={`text-right ml-auto break-words ${bold ? "font-bold text-slate-900" : "text-slate-800"}`}>{String(r)}</span>
    </div>
  );
}
