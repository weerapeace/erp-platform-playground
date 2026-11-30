"use client";

// ============================================================
// SkuWizard — สร้าง Parent SKU + SKU ลูก จากใบงานออกแบบ (เฉพาะโมดูล Design Sheets)
// ของกลางที่ใช้: ERPModal · useToast · apiFetch · ParentSkuPicker → POST /api/design-sheets/[id]/create-skus
// 2 โหมดในหน้าเดียว:
//   • Parent ใหม่  = พิมพ์รหัสที่ยังไม่มี → สร้าง Parent + SKU ลูก
//   • Parent เดิม  = เลือกจากช่องค้นหา (หรือพิมพ์รหัสที่มีแล้ว) → ดึงชื่อ/แบรนด์/หมวด/รูปปกมาโชว์
//                    + โชว์ SKU ลูกที่มีแล้ว (ถึงไหนแล้ว) + แนะนำรหัสถัดไป — เหมาะกับ "เพิ่มสี"
// ราคาเริ่มต้น = ราคาที่เสนอ (แก้ได้)
// ปุ่ม "ดึงสีจากตารางสี" = 1 แถวต่อชุดสีในแท็บรายละเอียดงาน (design_sheet_spec_colors · สูตร Design Library ส่งมาที่นี่) + เติมรหัสถัดไป
// ============================================================

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";   // รูปย่อแบบเบา (ไม่ดึงตัวจัดการรูปทั้งก้อน)
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import dynamic from "next/dynamic";
const CentralCategoryPicker = dynamic(() => import("@/components/central-category-picker").then((m) => m.CentralCategoryPicker), { ssr: false });
import { FloatingDropdown } from "@/components/floating-dropdown";
import { MoneyInput } from "@/components/money-input";
import { usePermission, useAuth } from "@/components/auth";
import { QUOTE_STATUS } from "@/lib/design-sheets-meta";
import type { ParentSkuCheck, ParentSkuChild } from "@/app/api/design-sheets/parent-sku-check/route";
import type { DesignSheetQuote } from "@/app/api/design-sheets/[id]/quotes/route";

const fmtMoney = (n: number | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("th-TH", { maximumFractionDigits: 2 }));
const fmtDay = (d: string | null | undefined) => {
  if (!d) return "";
  const t = new Date(`${d}T00:00:00`);
  return Number.isNaN(t.getTime()) ? d : new Intl.DateTimeFormat(tr("th-TH", "en-GB"), { day: "numeric", month: "short", year: "2-digit" }).format(t);
};

/**
 * ปุ่ม 💰▾ ข้างช่องราคาขาย — เลือกราคาจาก "รอบเสนอราคา" ของใบงาน (โชว์ผล รอผล/ผ่าน/ไม่ผ่าน + จำนวน + ไซส์/แท็บ)
 * ใช้ FloatingDropdown ของกลาง (ลอยออกนอกโมดอล ไม่โดนกรอบตัด)
 */
function QuotePricePick({ quotes, current, onPick }: { quotes: DesignSheetQuote[]; current: string; onPick: (price: number) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = [...quotes].sort((a, b) => b.round - a.round);   // รอบล่าสุดขึ้นก่อน
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} title={t("เลือกจากราคาที่เสนอ (รอบเสนอราคาของใบงานนี้)", "Pick from offered prices (this design sheet's quote rounds)")}
        className={`h-8 rounded border px-1.5 text-xs ${open ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300"}`}>💰▾</button>
      <FloatingDropdown anchorRef={ref} open={open} onClose={() => setOpen(false)} minWidth={320} maxWidth={380}>
        <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white p-1 shadow-2xl">
          <div className="px-2 py-1 text-[11px] font-medium text-slate-500">{t("เลือกจากราคาที่เสนอ", "Pick from offered prices")}</div>
          {list.length === 0 ? (
            <div className="px-2 py-3 text-center text-xs text-slate-400">{t("ใบงานนี้ยังไม่มีรอบเสนอราคา", "This design sheet has no quote rounds yet")}<br />{t("(เพิ่มได้ที่แท็บ 💰 เสนอราคา)", "(add them in the 💰 Quote tab)")}</div>
          ) : list.map((q) => {
            const price = q.offered_price ?? q.price;
            const st = QUOTE_STATUS[q.status] ?? QUOTE_STATUS.pending;
            const on = price != null && current !== "" && Number(current) === Number(price);
            return (
              <button key={q.id} type="button" disabled={price == null}
                onClick={() => { if (price != null) { onPick(Number(price)); setOpen(false); } }}
                className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-blue-50 disabled:opacity-40 ${on ? "bg-blue-50" : ""}`}>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600">{t(`รอบ ${q.round}`, `Round ${q.round}`)}</span>
                    <span className={`rounded px-1.5 py-0.5 font-medium ${st.cls}`}>{st.label}</span>
                    {q.parent_code && <span className="font-mono text-slate-500">{q.parent_code}</span>}
                    <span className="text-slate-400">{fmtDay(q.quote_date)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                    {q.qty != null ? t(`ที่ ${Number(q.qty).toLocaleString("th-TH")} ชิ้น`, `at ${Number(q.qty).toLocaleString("th-TH")} pcs`) : t("ไม่ระบุจำนวน", "No qty")}{q.note ? ` · ${q.note}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{fmtMoney(price)}{on && <span className="ml-1 text-blue-600">✓</span>}</span>
              </button>
            );
          })}
        </div>
      </FloatingDropdown>
    </div>
  );
}

type KidEdit = { color: string; name: string; price: string };

// ป้ายหมวดเป็นฟังก์ชัน → อ่านภาษาตอนเรียก (ห้ามเรียก tr ที่ระดับ module)
const FAMILIES: [string, () => string][] = [
  ["general", () => tr("ทั่วไป", "General")], ["bag", () => tr("กระเป๋า", "Bags")], ["belt", () => tr("เข็มขัด", "Belts")], ["jewelry", () => tr("เครื่องประดับ", "Jewelry")], ["spare", () => tr("อะไหล่", "Spare parts")],
];

type SkuRow = { code: string; color: string; name: string; price: string; imgs: string[] };
type SheetColorway = { name: string; image_key: string | null };

/** รหัสลูกลำดับที่ i นับจากรหัสตั้งต้น เช่น base=WL36-18 → i=0 WL36-18, i=1 WL36-19 (คงจำนวนหลัก) */
function nextCodeFrom(base: string, i: number): string {
  const m = base.match(/^(.*?)(\d+)$/);
  if (!m) return i === 0 ? base : `${base}-${i + 1}`;
  return `${m[1]}${String(parseInt(m[2], 10) + i).padStart(m[2].length, "0")}`;
}

/** เติมรหัสให้แถวที่ยังว่าง โดยไล่เลขต่อจากรหัสที่มีอยู่แล้ว (ข้ามเลขที่ถูกใช้ไปแล้ว) */
function fillCodes(list: SkuRow[], base: string | null, used: string[]): SkuRow[] {
  if (!base) return list;
  const taken = new Set([...used, ...list.map((r) => r.code)].map((c) => c.trim().toUpperCase()).filter(Boolean));
  let i = 0;
  return list.map((r) => {
    if (r.code.trim()) return r;
    let code = "";
    for (; i < 500; i++) { const cand = nextCodeFrom(base, i); if (!taken.has(cand.toUpperCase())) { code = cand; break; } }
    if (!code) return r;
    taken.add(code.toUpperCase()); i++;
    return { ...r, code };
  });
}

export function SkuWizard({
  open, onClose, sheetId, sheetName, brandId, parentCodeDefault, parentCodeOptions, defaultPrice, onDone,
}: {
  open: boolean;
  onClose: () => void;
  sheetId: string;
  sheetName: string;
  brandId: string | null;
  parentCodeDefault: string;
  /** รายการรหัส Parent SKU ของใบงาน (ถ้ามีหลายตัว → โชว์ตัวเลือกให้สร้างทีละตัว) */
  parentCodeOptions?: string[];
  /** ราคาที่เสนอ (ผ่านแล้ว) ใช้เป็นราคาตั้งต้นของ SKU */
  defaultPrice: number | null;
  /** เรียกหลังสร้างสำเร็จ — refresh + อัปเดตสถานะใบเป็น sku_created */
  onDone: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pNameEn, setPNameEn] = useState("");
  const [family, setFamily] = useState("general");
  const [catId, setCatId] = useState<string | null>(null);   // หมวดกลางสำหรับลงขาย (บังคับเมื่อสร้าง Parent ใหม่)
  const [rows, setRows] = useState<SkuRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [brands, setBrands] = useState<{ id: string; name: string; color: string | null }[]>([]);
  const [bId, setBId] = useState("");                                // แบรนด์ที่เลือก (ค่าเริ่มต้น = แบรนด์ของใบงาน)
  const [check, setCheck] = useState<ParentSkuCheck | null>(null);   // ผลเช็ครหัส Parent (ซ้ำ/ล่าสุด/ถัดไป/รายการที่มี)
  const [codeOpen, setCodeOpen] = useState(false);                   // เปิดลิสต์รหัสที่มี
  const [sheetImgs, setSheetImgs] = useState<{ key: string; url: string; sourceLabel: string }[]>([]);  // รูปทุกแหล่งในใบงาน (แกลเลอรี/รายละเอียด/คอมเมนต์ — เลือกเป็นรูปสินค้า)
  const [pImgs, setPImgs] = useState<string[]>([]);                  // รูป Parent (R2 keys, ตัวแรก = ปก)
  const [pickOpen, setPickOpen] = useState<string | null>(null);     // ช่องรูปที่กำลังเลือก ("parent" | "row-<i>")
  const [pickPos, setPickPos] = useState<{ left: number; top: number } | null>(null);   // ตำแหน่งป๊อปอัปเลือกรูป (fixed/portal)
  const [uploading, setUploading] = useState(0);                     // จำนวนรูปที่กำลังอัปโหลดเข้าใบงาน
  const [dragOver, setDragOver] = useState(false);                   // ลากไฟล์มาวางบนป๊อปเลือกรูป
  const pastePickRef = useRef<((files: File[]) => void) | null>(null);   // ตัวรับ Ctrl+V ของช่องรูปที่เปิดอยู่
  const [picked, setPicked] = useState<ParentSkuPickerValue | null>(null);   // Parent เดิมที่เลือกจากช่องค้นหา (โชว์ในตัวเลือก)
  const [showKids, setShowKids] = useState(false);                   // กาง/พับ รายการ SKU ลูกที่มีอยู่แล้ว
  const prefilledRef = useRef<string | null>(null);                  // id ของ Parent ที่ดึงข้อมูลมาเติมแล้ว (กันเติมซ้ำทับที่ผู้ใช้แก้)
  const canEdit = usePermission("products.edit");                    // แก้ SKU เดิมได้ไหม (ด่านจริงอยู่ที่ API กลาง)
  const { user } = useAuth();
  const [quotes, setQuotes] = useState<DesignSheetQuote[]>([]);      // รอบเสนอราคาของใบงาน → ตัวเลือกราคาขาย
  const [kidEdits, setKidEdits] = useState<Record<string, KidEdit>>({});   // ค่าที่กำลังแก้ของ SKU เดิม (ตาม id) — ยังไม่บันทึก
  const [kidSaving, setKidSaving] = useState<string | null>(null);   // id ที่กำลังบันทึก ("*" = ทั้งหมด)
  const [sheetColors, setSheetColors] = useState<SheetColorway[]>([]);   // ชุดสีในตารางสีของใบงาน → ปุ่มดึงสี

  const parentInfo = check?.exists ? check.parent : null;            // ใช้ Parent เดิม (ข้อมูลด้านล่างมาจากตัวจริงใน DB)
  const kids = parentInfo ? (check?.children ?? []) : [];

  // ── แก้ SKU เดิมในตาราง "SKU ที่มีอยู่แล้ว" (สี/แบบ · ชื่อ · ราคาขาย) → บันทึกผ่าน API กลาง master-v2/skus-v2 (สิทธิ์+ประวัติครบ) ──
  const kidPrice = (k: ParentSkuChild) => k.list_price ?? k.standard_price;   // ราคาขาย = list_price (ตัวเก่าที่ยังไม่มี → โชว์ standard_price)
  const kidOrig = (k: ParentSkuChild): KidEdit => ({ color: k.color ?? "", name: k.name_th ?? "", price: kidPrice(k) == null ? "" : String(kidPrice(k)) });
  const kidVal = (k: ParentSkuChild): KidEdit => kidEdits[k.id] ?? kidOrig(k);
  const kidDirty = (k: ParentSkuChild): boolean => {
    const e = kidEdits[k.id]; if (!e) return false;
    const o = kidOrig(k);
    return e.color.trim() !== o.color.trim() || e.name.trim() !== o.name.trim() || (e.price === "" ? null : Number(e.price)) !== (o.price === "" ? null : Number(o.price));
  };
  const setKid = (k: ParentSkuChild, p: Partial<KidEdit>) => setKidEdits((m) => ({ ...m, [k.id]: { ...(m[k.id] ?? kidOrig(k)), ...p } }));
  const dirtyKids = kids.filter(kidDirty);
  const saveKid = async (k: ParentSkuChild, override?: Partial<KidEdit>): Promise<boolean> => {
    const e = { ...kidVal(k), ...override };
    const o = kidOrig(k);
    if (!e.name.trim()) { toast.error(tr(`${k.code}: กรุณาใส่ชื่อ`, `${k.code}: Please enter a name`)); return false; }
    if (e.price !== "" && (!Number.isFinite(Number(e.price)) || Number(e.price) < 0)) { toast.error(tr(`${k.code}: ราคาขายต้องเป็นตัวเลขและไม่ติดลบ`, `${k.code}: Selling price must be a number and not negative`)); return false; }
    const patch: Record<string, unknown> = {};
    if (e.color.trim() !== o.color.trim()) patch.color = e.color.trim() || null;
    if (e.name.trim() !== o.name.trim()) patch.name_th = e.name.trim();
    const np = e.price === "" ? null : Number(e.price);
    if (np !== (o.price === "" ? null : Number(o.price))) patch.list_price = np;
    if (Object.keys(patch).length === 0) { setKidEdits((m) => { const n = { ...m }; delete n[k.id]; return n; }); return true; }
    try {
      const r = await apiFetch(`/api/master-v2/skus-v2/${encodeURIComponent(k.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...patch, actor: user?.name ?? user?.email ?? undefined }) });
      const j = await r.json() as { error?: string | null };
      if (!r.ok || j.error) throw new Error(j.error || tr("บันทึกไม่สำเร็จ", "Save failed"));
      // อัปเดตแถวในหน้าจอให้ตรงกับที่บันทึก (ไม่ต้องโหลดใหม่ทั้งชุด)
      setCheck((c) => (c ? { ...c, children: c.children.map((x) => (x.id === k.id
        ? { ...x, color: e.color.trim() || null, name_th: e.name.trim(), list_price: "list_price" in patch ? np : x.list_price }
        : x)) } : c));
      setKidEdits((m) => { const n = { ...m }; delete n[k.id]; return n; });
      return true;
    } catch (err) {
      toast.error(`${k.code}: ${err instanceof Error ? err.message : tr("บันทึกไม่สำเร็จ", "Save failed")}`);
      return false;
    }
  };
  const saveKidRow = async (k: ParentSkuChild) => { setKidSaving(k.id); const ok = await saveKid(k); setKidSaving(null); if (ok) toast.success(tr(`บันทึก ${k.code} แล้ว`, `Saved ${k.code}`)); };
  const saveAllKids = async () => {
    setKidSaving("*");
    let ok = 0;
    for (const k of dirtyKids) if (await saveKid(k)) ok++;   // ทีละตัว (ไม่ยิงพร้อมกัน)
    setKidSaving(null);
    if (ok) toast.success(tr(`บันทึก SKU เดิม ${ok} ตัวแล้ว`, `Saved ${ok} existing SKUs`));
  };

  // เปิดหน้าต่าง = เซ็ตค่าเริ่มต้นจากใบงาน
  useEffect(() => {
    if (!open) return;
    setPCode(parentCodeDefault || "");
    setPName(sheetName || "");
    setPNameEn(""); setFamily("general"); setCatId(null);
    setBId(brandId ?? ""); setCheck(null); setCodeOpen(false); setPImgs([]); setPickOpen(null);
    setPicked(null); setShowKids(false); prefilledRef.current = null;
    setKidEdits({}); setKidSaving(null);
    setRows([{ code: "", color: "", name: sheetName || "", price: defaultPrice != null ? String(defaultPrice) : "", imgs: [] }]);
  }, [open, parentCodeDefault, sheetName, defaultPrice, brandId]);

  // โหลดชุดสีจากตารางสีของใบงาน (แท็บรายละเอียดงาน) → ปุ่ม "ดึงสีจากตารางสี"
  useEffect(() => {
    if (!open || !sheetId) return;
    let alive = true;
    apiFetch(`/api/design-sheets/${encodeURIComponent(sheetId)}/spec`).then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        const cws = (j?.colors?.colorways ?? []) as { name: string; cells: Record<string, { image_key?: string | null }> }[];
        setSheetColors(cws.filter((c) => (c.name ?? "").trim()).map((c) => ({ name: c.name.trim(), image_key: null })));
      }).catch(() => { if (alive) setSheetColors([]); });
    return () => { alive = false; };
  }, [open, sheetId]);

  // โหลดรอบเสนอราคาของใบงาน → ให้เลือกเป็นราคาขาย (ปุ่ม 💰▾ ข้างช่องราคา)
  useEffect(() => {
    if (!open || !sheetId) return;
    let alive = true;
    apiFetch(`/api/design-sheets/${encodeURIComponent(sheetId)}/quotes`).then((r) => r.json())
      .then((j) => { if (alive) setQuotes(Array.isArray(j.data) ? (j.data as DesignSheetQuote[]) : []); })
      .catch(() => { if (alive) setQuotes([]); });
    return () => { alive = false; };
  }, [open, sheetId]);

  // โหลดรายชื่อแบรนด์ (ให้เลือก/เปลี่ยนได้ในหน้านี้)
  useEffect(() => {
    if (!open) return;
    let alive = true;
    apiFetch("/api/brands").then((r) => r.json())
      .then((j) => { if (alive && Array.isArray(j.data)) setBrands(j.data); }).catch(() => {});
    return () => { alive = false; };
  }, [open]);

  // โหลดรูป "ทุกแหล่ง" ในใบงาน (แกลเลอรี/รายละเอียด/คอมเมนต์) ผ่าน endpoint กลาง → ตั้งรูปหลักให้ Parent อัตโนมัติ
  useEffect(() => {
    if (!open || !sheetId) return;
    let alive = true;
    apiFetch(`/api/design-sheets/${encodeURIComponent(sheetId)}/images`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive || !Array.isArray(j.data)) return;
        const imgs = j.data as { key: string; url: string; source_label: string; is_primary: boolean }[];
        setSheetImgs(imgs.map((a) => ({ key: a.key, url: a.url, sourceLabel: a.source_label })));
        const primary = imgs.find((i) => i.is_primary) ?? imgs[0];   // endpoint เรียงรูปหลักแกลเลอรีมาก่อนอยู่แล้ว
        if (primary) setPImgs((cur) => (cur.length ? cur : [primary.key]));
      }).catch(() => {});
    return () => { alive = false; };
  }, [open, sheetId]);

  // ปิดตัวเลือกรูปเมื่อคลิกนอกช่อง
  useEffect(() => {
    if (!pickOpen) return;
    const onDown = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-imgpick]")) setPickOpen(null); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [pickOpen]);

  // เปิดตัวเลือกรูปอยู่ + กด Ctrl+V = อัปรูปจากคลิปบอร์ดเข้าใบงานเลย (ก๊อปรูปจากที่อื่นมาวางได้)
  useEffect(() => {
    if (!pickOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      pastePickRef.current?.(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [pickOpen]);

  // เช็ครหัส Parent: ซ้ำ / ล่าสุด / ถัดไป / รายการที่มี — อ่าน j.data (ของเดิมอ่าน j เฉยๆ เลยไม่เคยเตือนซ้ำ)
  useEffect(() => {
    if (!open) return;
    const code = pCode.trim();
    if (!code) { setCheck(null); return; }
    let alive = true;
    const t = setTimeout(() => {
      apiFetch(`/api/design-sheets/parent-sku-check?code=${encodeURIComponent(code)}`)
        .then((r) => r.json()).then((j) => { if (alive) setCheck((j?.data ?? null) as ParentSkuCheck | null); }).catch(() => {});
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [pCode, open]);

  // เจอ Parent เดิม → ดึงข้อมูลตัวจริงมาเติม (ครั้งเดียวต่อ Parent) · เปลี่ยนกลับไปรหัสใหม่ → คืนค่าจากใบงาน
  useEffect(() => {
    if (!open) return;
    const p = check?.exists ? check.parent : null;
    if (p) {
      if (prefilledRef.current === p.id) return;
      prefilledRef.current = p.id;
      const cover = p.cover_image_r2_key;
      setPName(p.name_th || sheetName || "");
      setPNameEn(p.name_en || "");
      setFamily(p.product_family || "general");
      setBId(p.brand_id || "");
      setPImgs(cover ? [cover] : []);
      setPicked({ id: p.id, code: p.code, name: p.name_th || p.code, image_key: cover, image_url: cover ? `/api/r2-image?key=${encodeURIComponent(cover)}` : null });
      setShowKids(true);
      // เติมรหัส SKU ลูกถัดไปให้แถวที่ยังว่าง (เช่น มีถึง WL36-17 → WL36-18, -19 …)
      setRows((list) => fillCodes(list, check?.child_next ?? null, (check?.children ?? []).map((c) => c.code)));
    } else if (prefilledRef.current) {
      prefilledRef.current = null;
      setPicked(null); setShowKids(false);
      setPName(sheetName || ""); setPNameEn(""); setFamily("general"); setBId(brandId ?? "");
      setPImgs(sheetImgs.length ? [sheetImgs[0].key] : []);
    }
  }, [open, check, sheetName, brandId, sheetImgs]);

  const setRow = (i: number, p: Partial<SkuRow>) => setRows((list) => list.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  // รหัสตั้งต้นของ SKU ลูก: Parent เดิม = เลขถัดไปจากที่มี · Parent ใหม่ = <รหัส>-01
  const codeBase = (): string | null => check?.child_next ?? (pCode.trim() ? `${pCode.trim()}-01` : null);
  const fillEmptyCodes = () => setRows((list) => fillCodes(list, codeBase(), kids.map((k) => k.code)));
  const addRow = () => setRows((list) => fillCodes(
    [...list, { code: "", color: "", name: pName, price: defaultPrice != null ? String(defaultPrice) : "", imgs: [...(parentInfo ? [] : pImgs)] }],
    codeBase(), kids.map((k) => k.code)));
  /** 1 แถวต่อชุดสี — แถวที่ยังไม่ได้กรอกอะไร (แถวตั้งต้น) ถูกแทน · แถวที่กรอกแล้วคงไว้ · สีที่มีแถวอยู่แล้วไม่เพิ่มซ้ำ */
  const pullColors = () => setRows((list) => {
    const blank = (r: SkuRow) => !r.code.trim() && !r.color.trim() && (r.name.trim() === "" || r.name.trim() === pName.trim() || r.name.trim() === (sheetName || "").trim());
    const kept = list.filter((r) => !blank(r));
    const have = new Set(kept.map((r) => r.color.trim().toLowerCase()));
    const add = sheetColors.filter((c) => !have.has(c.name.toLowerCase())).map((c) => ({
      code: "", color: c.name, name: `${pName.trim()} ${c.name}`.trim(), price: defaultPrice != null ? String(defaultPrice) : "", imgs: [...(parentInfo ? [] : pImgs)],
    }));
    const next = [...kept, ...add];
    return fillCodes(next.length ? next : list, codeBase(), kids.map((k) => k.code));
  });
  const removeRow = (i: number) => setRows((list) => (list.length <= 1 ? list : list.filter((_, idx) => idx !== i)));

  // ช่องเลือกรูปจากรูปที่แนบในใบงาน (ของกลางเล็ก ๆ ในหน้านี้) — คลิกเปิดกริดรูป → เลือก
  const imgUrlOf = (key: string) => sheetImgs.find((im) => im.key === key)?.url ?? (key ? `/api/r2-image?key=${encodeURIComponent(key)}` : "");
  // เปิดตัวเลือกรูป — คำนวณตำแหน่งจากปุ่ม แล้วลอย (portal→body) ออกนอกโมดอล ไม่โดนกรอบตัด
  const openPicker = (id: string, btn: HTMLElement) => {
    const r = btn.getBoundingClientRect();
    const W = 236, Hest = 280;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    const top = r.bottom + 4 + Hest > window.innerHeight - 8 ? Math.max(8, r.top - Hest - 4) : r.bottom + 4;
    setPickPos({ left, top }); setPickOpen(id);
  };
  /**
   * โยนรูปใหม่เข้ามาในป๊อปเลือกรูปได้เลย (ปุ่มเลือกไฟล์ / ลากมาวาง / Ctrl+V)
   * อัปเข้าแกลเลอรีของใบงานผ่านระบบแนบไฟล์กลาง แล้วเลือกให้อัตโนมัติ — ไม่ต้องออกไปแนบที่แท็บข้อมูลงานก่อน
   */
  const uploadImages = async (files: File[], onPicked: (key: string) => void) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length || !sheetId) return;
    setUploading((n) => n + imgs.length);
    let ok = 0;
    for (const file of imgs) {
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("entity_type", "design_sheet");
        fd.append("entity_id", sheetId);
        const j = await apiFetch("/api/attachments", { method: "POST", body: fd }).then((r) => r.json());
        if (j.error) throw new Error(j.error);
        const key = (j.data?.file_path as string) ?? "";
        const url = (j.public_url as string) ?? (key ? `/api/r2-image?key=${encodeURIComponent(key)}` : "");
        if (key) {
          setSheetImgs((cur) => (cur.some((im) => im.key === key) ? cur : [...cur, { key, url, sourceLabel: tr("เพิ่งอัปโหลด", "Just uploaded") }]));
          onPicked(key);
          ok++;
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : tr("อัปโหลดรูปไม่สำเร็จ", "Image upload failed"));
      } finally {
        setUploading((n) => Math.max(0, n - 1));
      }
    }
    if (ok) toast.success(tr(`อัปโหลด ${ok} รูปเข้าใบงานแล้ว`, `Uploaded ${ok} images to the design sheet`));
  };

  // ช่องเลือกรูปจากใบงาน — เลือกได้หลายรูป (รูปแรก = ปก) · ป๊อปอัปลอย + hover ขยาย (ผ่าน ImageThumbnail)
  const imgSlot = (values: string[], onToggle: (k: string) => void, onClear: () => void, id: string) => {
    const cover = values[0];
    // รูปที่เพิ่งอัปโหลด = เลือกให้เลย (ถ้ายังไม่ถูกเลือก) — ไม่ใช้ onToggle ตรง ๆ กันเผลอสลับออก
    const onToggleAdd = (k: string) => { if (!values.includes(k)) onToggle(k); };
    if (pickOpen === id) pastePickRef.current = (files: File[]) => { void uploadImages(files, onToggleAdd); };
    // จัดกลุ่มรูปตามแหล่ง (คงลำดับที่ endpoint ส่งมา: แกลเลอรี → รายละเอียด → คอมเมนต์)
    const groups: Array<[string, typeof sheetImgs]> = [];
    for (const im of sheetImgs) {
      const g = groups.find(([l]) => l === im.sourceLabel);
      if (g) g[1].push(im); else groups.push([im.sourceLabel, [im]]);
    }
    return (
      <div className="relative inline-block" data-imgpick>
        <button type="button" title={t("เลือกรูปจากใบงาน (เลือกได้หลายรูป)", "Pick images from the design sheet (multiple allowed)")}
          onClick={(e) => { if (pickOpen === id) { setPickOpen(null); return; } openPicker(id, e.currentTarget); }}
          className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white hover:border-blue-300">
          {cover ? <ImageThumbnail url={imgUrlOf(cover)} size={38} /> : <span className="text-lg leading-none text-slate-300">＋</span>}
          {values.length > 1 && <span className="absolute -right-1 -top-1 z-10 rounded-full bg-blue-600 px-1 text-[9px] font-medium text-white">+{values.length - 1}</span>}
        </button>
        {pickOpen === id && pickPos && createPortal(
          <div data-imgpick className={`rounded-lg border bg-white p-1.5 shadow-xl ${dragOver ? "border-blue-400 ring-2 ring-blue-200" : "border-slate-200"}`}
            style={{ position: "fixed", left: pickPos.left, top: pickPos.top, width: 236, zIndex: 1000 }}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); void uploadImages(Array.from(e.dataTransfer.files), onToggleAdd); }}>
            {sheetImgs.length === 0 ? (
              <div className="p-2 text-center text-[11px] text-slate-400">{t("ใบงานนี้ยังไม่มีรูปแนบ", "This design sheet has no images yet")}<br />{t("— ลากรูปมาวาง หรือกดปุ่มด้านล่าง —", "— drag images here or use the button below —")}</div>
            ) : (
              <>
                <div className="max-h-52 space-y-1.5 overflow-auto">
                  <button type="button" onClick={onClear}
                    className="flex h-8 w-full items-center justify-center rounded border border-dashed border-slate-200 text-[10px] text-slate-400 hover:bg-slate-50">{t("✕ ไม่เลือกรูป", "✕ No image")}</button>
                  {groups.map(([label, imgs]) => (
                    <div key={label}>
                      {groups.length > 1 && <div className="px-0.5 pb-0.5 text-[9px] font-medium text-slate-400">{label}</div>}
                      <div className="grid grid-cols-3 gap-1.5">
                        {imgs.map((im) => {
                          const idx = values.indexOf(im.key);
                          return (
                            <button key={im.key} type="button" onClick={() => onToggle(im.key)}
                              className={`relative flex h-16 items-center justify-center overflow-hidden rounded border bg-white ${idx >= 0 ? "border-blue-500 ring-1 ring-blue-300" : "border-slate-200 hover:border-blue-300"}`}>
                              <ImageThumbnail url={im.url} size={54} />
                              {idx >= 0 && <span className="absolute left-0.5 top-0.5 z-10 rounded bg-blue-600 px-1 text-[9px] font-medium text-white">{idx === 0 ? t("ปก", "Cover") : idx + 1}</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex items-center justify-between px-1">
                  <span className="text-[10px] text-slate-400">{t("เลือกหลายรูปได้ · แรก=ปก · ชี้เมาส์ดูใหญ่", "Multiple allowed · first = cover · hover to enlarge")}</span>
                  <button type="button" onClick={() => setPickOpen(null)} className="text-[11px] text-blue-600 hover:underline">{t("เสร็จ", "Done")}</button>
                </div>
              </>
            )}
            {/* โยนรูปใหม่เข้ามาได้เลย — เลือกไฟล์ / ลากมาวาง / Ctrl+V (เข้าแกลเลอรีใบงาน + เลือกให้ทันที) */}
            <label className={`mt-1 flex h-9 cursor-pointer items-center justify-center gap-1 rounded border border-dashed text-[11px] ${uploading ? "border-slate-200 text-slate-400" : "border-blue-300 text-blue-600 hover:bg-blue-50"}`}>
              {uploading ? t(`⏳ กำลังอัปโหลด ${uploading} รูป…`, `⏳ Uploading ${uploading} images…`) : t("⬆️ เพิ่มรูปใหม่ (เลือกไฟล์ · ลากวาง · Ctrl+V)", "⬆️ Add new images (pick files · drag & drop · Ctrl+V)")}
              <input type="file" accept="image/*" multiple className="hidden" disabled={!!uploading}
                onChange={(e) => { void uploadImages(Array.from(e.target.files ?? []), onToggleAdd); e.target.value = ""; }} />
            </label>
          </div>,
          document.body
        )}
      </div>
    );
  };

  const save = async () => {
    if (!pCode.trim()) { toast.error(tr("กรอกรหัส Parent SKU", "Enter a Parent SKU code")); return; }
    if (!pName.trim()) { toast.error(tr("กรอกชื่อสินค้า", "Enter a product name")); return; }
    if (!parentInfo && !catId) { toast.error(tr("เลือกหมวดกลางสำหรับลงขายก่อน", "Pick a central listing category first")); return; }
    const valid = rows.filter((r) => r.code.trim());
    if (valid.length === 0) { toast.error(tr("กรอกรหัส SKU ลูกอย่างน้อย 1 ตัว", "Enter at least 1 child SKU code")); return; }
    const dupKid = valid.find((r) => kids.some((k) => k.code.toUpperCase() === r.code.trim().toUpperCase()));
    if (dupKid) { toast.error(tr(`รหัส ${dupKid.code.trim()} มีอยู่แล้วใน ${pCode.trim()} — เปลี่ยนเป็นเลขถัดไป`, `Code ${dupKid.code.trim()} already exists in ${pCode.trim()} — use the next number`)); return; }
    setSaving(true);
    try {
      // มี SKU เดิมที่แก้ค้างไว้ → บันทึกให้ก่อน (ไม่งั้นปิดหน้าต่างแล้วที่แก้หาย) · ตัวไหนพลาดให้หยุด ไม่สร้างต่อ
      for (const k of dirtyKids) { if (!(await saveKid(k))) return; }
      const res = await apiFetch(`/api/design-sheets/${sheetId}/create-skus`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parent: { code: pCode.trim(), name_th: pName.trim(), name_en: pNameEn.trim() || null, product_family: family, brand_id: bId || null, image_keys: pImgs, platform_category_id: parentInfo ? undefined : catId },
          skus: valid.map((r) => ({
            code: r.code.trim(), color: r.color.trim() || null, name_th: r.name.trim() || pName.trim(),
            standard_price: r.price === "" ? null : Number(r.price),
            list_price: r.price === "" ? null : Number(r.price),
            image_keys: r.imgs,
          })),
        }),
      });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      toast.success(tr(`สร้าง ${j.count} SKU ${j.parent_created ? "+ Parent ใหม่" : "(เข้า Parent เดิม)"} แล้ว`, `Created ${j.count} SKUs ${j.parent_created ? "+ new Parent" : "(into existing Parent)"}`));
      onDone();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("สร้าง SKU ไม่สำเร็จ", "Create SKU failed"));
    } finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={() => !saving && onClose()} size="lg" title={t("🪄 สร้าง SKU จากใบงาน", "🪄 Create SKUs from design sheet")}
      description={t("สร้างสินค้าใหม่ (Parent + SKU ลูกหลายสี) หรือเลือกสินค้าเดิมเพื่อเพิ่มสี — เลือกแล้วระบบดึงข้อมูลเดิมและบอกว่ารหัส SKU ไปถึงไหนแล้ว", "Create a new product (Parent + child SKUs in several colors) or pick an existing one to add colors — the system loads its data and shows how far the SKU codes have gone")}
      footer={
        <div className="flex justify-between items-center w-full">
          <div className="flex gap-2">
            <button onClick={addRow} disabled={saving} className="h-9 px-3 text-sm border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50">{t("＋ เพิ่ม SKU", "＋ Add SKU")}</button>
            {sheetColors.length > 0 && (
              <button onClick={pullColors} disabled={saving} title={t("เพิ่ม 1 แถวต่อชุดสีในตารางสี (แท็บรายละเอียดงาน) พร้อมรหัสถัดไป — ตรวจ/แก้ก่อนกดสร้าง", "Add one row per colorway from the color table (Job details tab) with next codes — review before creating")}
                className="h-9 px-3 text-sm border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50">{t(`ดึงสีจากตารางสี (${sheetColors.length})`, `Pull colors from color table (${sheetColors.length})`)}</button>
            )}
          </div>
          <div className="flex gap-2">
            <button onClick={() => !saving && onClose()} disabled={saving} className="h-9 px-4 text-sm border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button onClick={() => void save()} disabled={saving} className="h-9 px-4 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">
              {saving ? t("กำลังสร้าง...", "Creating...") : t("สร้าง SKU", "Create SKU")}</button>
          </div>
        </div>
      }>
      <div className="space-y-4">
        {/* ---- Parent SKU ---- */}
        <div className="p-3 border border-slate-200 rounded-lg bg-slate-50/60 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">{t("สินค้าหลัก (Parent SKU)", "Main product (Parent SKU)")}</div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">{t("รูปสินค้า:", "Product image:")}</span>
              {parentInfo ? (
                <div title={t("รูปปกของ Parent เดิม (แก้ที่หน้า Parent SKU)", "Cover image of the existing Parent (edit on the Parent SKU page)")}
                  className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white">
                  {parentInfo.cover_image_r2_key
                    ? <ImageThumbnail url={imgUrlOf(parentInfo.cover_image_r2_key)} size={38} />
                    : <span className="text-[10px] text-slate-300">{t("ไม่มีรูป", "No image")}</span>}
                </div>
              ) : imgSlot(pImgs, (k) => setPImgs((a) => (a.includes(k) ? a.filter((x) => x !== k) : [...a, k])), () => setPImgs([]), "parent")}
            </div>
          </div>

          {/* เลือก Parent ที่มีอยู่แล้ว (เคสเพิ่มสีเข้าสินค้าเดิม) — เลือกแล้วดึงข้อมูล + SKU ลูกที่มีมาโชว์ */}
          <label className="block">
            <span className="text-xs text-slate-500">{t("เลือกสินค้าเดิมที่จะเพิ่มสี/แบบ", "Pick an existing product to add colors/styles to")} <span className="text-slate-400">{t("(ไม่เลือก = สร้างสินค้าใหม่)", "(none = create a new product)")}</span></span>
            <div className="mt-0.5">
              <ParentSkuPicker value={picked} disableCreate placeholder={t("ค้นหาด้วยรหัสหรือชื่อสินค้า...", "Search by code or product name...")}
                onChange={(v) => { setPicked(v); setPCode(v ? v.code : ""); }} />
            </div>
          </label>
          {/* ใบงานมีหลายรหัส → เลือกตัวที่จะสร้าง (ทีละตัว) */}
          {(parentCodeOptions?.length ?? 0) > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-slate-400">{t("เลือกรหัสที่จะสร้าง:", "Pick the code to create:")}</span>
              {parentCodeOptions!.map((c) => (
                <button key={c} type="button" onClick={() => setPCode(c)}
                  className={`px-2 py-0.5 text-xs font-mono rounded border ${pCode === c ? "bg-blue-600 text-white border-blue-600" : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"}`}>{c}</button>
              ))}
              <span className="text-[10px] text-slate-300">{t("(สร้างทีละตัว)", "(one at a time)")}</span>
            </div>
          )}
          {/* รหัส Parent SKU — พิมพ์แล้วเด้งลิสต์รหัสที่มี + ตัวช่วยเลข + เตือนซ้ำ */}
          <label className="block relative">
            <span className="text-xs text-slate-500">{t("รหัส Parent SKU *", "Parent SKU code *")}</span>
            <input value={pCode} onChange={(e) => { setPCode(e.target.value); setCodeOpen(true); }}
              onFocus={() => setCodeOpen(true)} onBlur={() => setTimeout(() => setCodeOpen(false), 150)}
              placeholder={t("เช่น CTL085", "e.g. CTL085")} autoComplete="off"
              className={`mt-0.5 w-full h-9 px-2 text-sm font-mono border rounded-lg focus:outline-none focus:ring-2 ${
                check?.exists ? "border-emerald-400 bg-emerald-50 focus:ring-emerald-400"
                  : check?.skipped ? "border-amber-300 focus:ring-amber-400"
                  : "border-slate-200 focus:ring-blue-500"}`} />
            {codeOpen && (check?.matches?.length ?? 0) > 0 && (
              <div className="absolute z-20 mt-1 w-full max-h-44 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                <div className="px-2 py-1 text-[10px] text-slate-400 border-b border-slate-100">{t("รหัสที่มีอยู่แล้วในกลุ่มนี้ (คลิกเพื่อดู)", "Codes already in this group (click to view)")}</div>
                {check!.matches.map((c) => {
                  const dup = c.toUpperCase() === pCode.trim().toUpperCase();
                  return (
                    <button key={c} type="button" onMouseDown={(e) => { e.preventDefault(); setPCode(c); setCodeOpen(false); }}
                      className={`block w-full px-2 py-1 text-left text-xs font-mono hover:bg-blue-50 ${dup ? "bg-rose-50 text-rose-600" : "text-slate-600"}`}>
                      {c}{dup ? t(" · มีแล้ว", " · exists") : ""}
                    </button>
                  );
                })}
              </div>
            )}
          </label>
          <div className="text-[11px] min-h-[16px]">
            {check?.exists ? <span className="text-emerald-700 font-medium">{t("✓ ใช้สินค้าเดิมตัวนี้ — SKU ที่สร้างจะเข้า Parent เดิม (ไม่สร้างซ้ำ)", "✓ Using this existing product — new SKUs go into the existing Parent (no duplicate)")}</span>
              : check?.skipped ? <span className="text-amber-600">{t(`⚠ ตั้งข้ามเลข — ล่าสุดคือ ${check.latest} (ตั้งได้ แต่เช็คว่าตั้งใจ)`, `⚠ Number skipped — latest is ${check.latest} (allowed, but check it is intended)`)}</span>
              : check?.latest ? <span className="text-slate-400">{t("ล่าสุด:", "Latest:")} <b>{check.latest}</b>{check.suggested ? <> · {t("ถัดไป:", "Next:")} <b className="text-emerald-600">{check.suggested}</b></> : null}{check.max_code ? <> · {t("สูงสุด:", "Max:")} {check.max_code}</> : null}</span>
              : null}
            {check?.suggested && !check.exists && (
              <button type="button" onClick={() => setPCode(check.suggested!)} className="ml-2 text-blue-600 hover:underline">{t("ใช้", "Use")} {check.suggested}</button>
            )}
          </div>

          {/* Parent เดิม — โชว์ว่า SKU ลูกมีอะไรแล้วบ้าง (ถึงไหนแล้ว) + รหัสถัดไปที่แนะนำ */}
          {parentInfo && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] text-emerald-800">
                <span className="font-medium">{t(`SKU ที่มีอยู่แล้วใน ${parentInfo.code}: ${kids.length} ตัว`, `Existing SKUs in ${parentInfo.code}: ${kids.length}`)}</span>
                {check?.child_next && <span className="text-emerald-700">· {t("รหัสถัดไป", "next code")} <b className="font-mono">{check.child_next}</b></span>}
                <span className="ml-auto flex items-center gap-2">
                  {dirtyKids.length > 0 && (
                    <>
                      <span className="text-amber-700">{t(`แก้ไว้ ${dirtyKids.length} ตัว ยังไม่บันทึก`, `${dirtyKids.length} edited, not saved`)}</span>
                      <button type="button" onClick={() => void saveAllKids()} disabled={!!kidSaving}
                        className="h-6 rounded bg-emerald-600 px-2 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{kidSaving === "*" ? t("กำลังบันทึก…", "Saving…") : t("💾 บันทึกที่แก้", "💾 Save edits")}</button>
                    </>
                  )}
                  {kids.length > 0 && (
                    <button type="button" onClick={() => setShowKids((v) => !v)} className="text-emerald-700 hover:underline">
                      {showKids ? t("ซ่อนรายการ", "Hide list") : t("ดูรายการ", "Show list")}
                    </button>
                  )}
                </span>
              </div>
              {kids.length === 0 ? (
                <div className="text-[11px] text-slate-500">{t("ยังไม่มี SKU ลูก — สร้างตัวแรกได้เลย", "No child SKUs yet — create the first one")}</div>
              ) : showKids && (
                /* ตาราง SKU เดิม: มีหัวตาราง + แก้ สี/แบบ · ชื่อ · ราคาขาย ได้ในแถว (รหัสแก้ไม่ได้ — เปลี่ยนรหัสใช้หน้า SKU) */
                <div className="max-h-56 overflow-auto rounded border border-emerald-100 bg-white">
                  <table className="w-full border-collapse text-xs">
                    <thead className="sticky top-0 z-[1]">
                      <tr className="bg-slate-50 text-[11px] text-slate-500">
                        <th className="w-10 border-b border-slate-200 px-1 py-1 text-center font-medium">{t("รูป", "Image")}</th>
                        <th className="w-32 border-b border-slate-200 px-2 py-1 text-left font-medium">{t("รหัส SKU", "SKU code")}</th>
                        <th className="w-36 border-b border-slate-200 px-2 py-1 text-left font-medium">{t("สี / แบบ", "Color / style")}</th>
                        <th className="border-b border-slate-200 px-2 py-1 text-left font-medium">{t("ชื่อ", "Name")}</th>
                        <th className="w-40 border-b border-slate-200 px-2 py-1 text-right font-medium">{t("ราคาขาย", "Selling price")}</th>
                        <th className="w-16 border-b border-slate-200 px-1 py-1 text-center font-medium">{t("สถานะ", "Status")}</th>
                        {canEdit && <th className="w-16 border-b border-slate-200 px-1 py-1" />}
                      </tr>
                    </thead>
                    <tbody>
                      {kids.map((k) => {
                        const v = kidVal(k); const dirty = kidDirty(k); const busy = kidSaving === k.id || kidSaving === "*";
                        const inputCls = `h-7 w-full rounded border px-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 ${dirty ? "border-amber-300 bg-amber-50/50" : "border-slate-200"}`;
                        const onEnter = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter" && dirty) { e.preventDefault(); void saveKidRow(k); } };
                        return (
                          <tr key={k.id} className={`border-b border-slate-100 last:border-0 ${k.is_active ? "" : "text-slate-400"}`}>
                            <td className="px-1 py-1 text-center">
                              {k.image_key ? <ImageThumbnail url={imgUrlOf(k.image_key)} size={24} /> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-2 py-1 font-mono text-slate-700">{k.code}</td>
                            {canEdit ? (
                              <>
                                <td className="px-1 py-1"><input value={v.color} onChange={(e) => setKid(k, { color: e.target.value })} onKeyDown={onEnter} disabled={busy} placeholder="—" className={inputCls} /></td>
                                <td className="px-1 py-1"><input value={v.name} onChange={(e) => setKid(k, { name: e.target.value })} onKeyDown={onEnter} disabled={busy} className={inputCls} /></td>
                                <td className="px-1 py-1">
                                  <div className="flex items-center gap-1">
                                    <MoneyInput value={v.price} onChange={(raw) => setKid(k, { price: raw })} onKeyDown={onEnter} disabled={busy} className={`${inputCls} text-right tabular-nums`} />
                                    <QuotePricePick quotes={quotes} current={v.price} onPick={(p) => setKid(k, { price: String(p) })} />
                                  </div>
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="px-2 py-1 text-slate-500">{k.color || "—"}</td>
                                <td className="px-2 py-1 text-slate-500">{k.name_th || ""}</td>
                                <td className="px-2 py-1 text-right tabular-nums text-slate-500">{fmtMoney(kidPrice(k))}</td>
                              </>
                            )}
                            <td className="px-1 py-1 text-center text-[10px]">
                              {k.is_active ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{t("ใช้งาน", "Active")}</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500">{t("ปิดใช้", "Inactive")}</span>}
                            </td>
                            {canEdit && (
                              <td className="px-1 py-1 text-center">
                                {dirty && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <button type="button" onClick={() => void saveKidRow(k)} disabled={busy} title={t("บันทึกแถวนี้ (หรือกด Enter)", "Save this row (or press Enter)")}
                                      className="h-7 rounded bg-emerald-600 px-1.5 text-[11px] text-white hover:bg-emerald-700 disabled:opacity-50">{busy ? "…" : "💾"}</button>
                                    <button type="button" onClick={() => setKidEdits((m) => { const n = { ...m }; delete n[k.id]; return n; })} disabled={busy} title={t("ยกเลิกที่แก้", "Undo edits")}
                                      className="h-7 rounded px-1 text-[11px] text-slate-400 hover:bg-slate-100">↩</button>
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="text-[10px] text-slate-500">{t("ข้อมูลสินค้าหลักด้านล่างดึงจากสินค้าเดิม (แก้ได้ที่หน้า Parent SKU) · SKU เดิมในตารางนี้แก้ สี/แบบ · ชื่อ · ราคาขาย ได้เลย แล้วกด 💾", "The main product data below comes from the existing product (edit on the Parent SKU page) · existing SKUs in this table can have color/style · name · selling price edited here, then press 💾")}</div>
            </div>
          )}

          {/* ใช้ Parent เดิม = ช่องเหล่านี้เป็นข้อมูลของ Parent ตัวจริง (โชว์อย่างเดียว ระบบไม่แก้ของเดิม) */}
          <div className="grid grid-cols-2 gap-2">
            {/* Parent ใหม่ต้องเลือกหมวดกลางสำหรับลงขาย (ใช้เลือกเช็กลิสต์รูปถ่าย + หมวดตอนลงร้าน · lib/create-required) — Parent เดิมไม่ต้อง */}
            {!parentInfo && (
              <div className="col-span-2">
                <span className={`text-xs ${catId ? "text-slate-500" : "text-red-600"}`}>{t("หมวดกลางสำหรับลงขาย *", "Central listing category *")}</span>
                <div className="mt-0.5"><CentralCategoryPicker value={catId} onChange={setCatId} showMap={false} placeholder={t("— เลือกหมวดกลาง —", "— Pick a category —")} /></div>
                {!catId && <p className="text-[11px] text-red-500 mt-0.5">{t("เลือกก่อนสร้าง · ใช้เลือกเช็กลิสต์รูปถ่ายและหมวดตอนลงร้าน", "Pick before creating · used for the photo checklist and shop categories")}</p>}
              </div>
            )}
            <label className="block">
              <span className="text-xs text-slate-500">{t("แบรนด์", "Brand")}</span>
              <select value={bId} onChange={(e) => setBId(e.target.value)} disabled={!!parentInfo}
                className={`mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg ${parentInfo ? "bg-slate-100 text-slate-500" : "bg-white"}`}>
                <option value="">{t("— ไม่ระบุ —", "— Not set —")}</option>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">{t("หมวดสินค้า", "Product category")}</span>
              <select value={family} onChange={(e) => setFamily(e.target.value)} disabled={!!parentInfo}
                className={`mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg ${parentInfo ? "bg-slate-100 text-slate-500" : "bg-white"}`}>
                {FAMILIES.map(([v, l]) => <option key={v} value={v}>{l()}</option>)}
                {parentInfo?.product_family && !FAMILIES.some(([v]) => v === parentInfo.product_family) && (
                  <option value={parentInfo.product_family}>{parentInfo.product_family}</option>
                )}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">{t("ชื่อสินค้า (ไทย) *", "Product name (Thai) *")}</span>
              <input value={pName} onChange={(e) => setPName(e.target.value)} disabled={!!parentInfo}
                className={`mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${parentInfo ? "bg-slate-100 text-slate-500" : ""}`} />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">{t("ชื่อสินค้า (อังกฤษ)", "Product name (English)")}</span>
              <input value={pNameEn} onChange={(e) => setPNameEn(e.target.value)} disabled={!!parentInfo}
                className={`mt-0.5 w-full h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${parentInfo ? "bg-slate-100 text-slate-500" : ""}`} />
            </label>
          </div>
        </div>

        {/* ---- SKU ลูก ---- */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-500">{t("SKU ลูก (แต่ละสี/แบบ = 1 ตัว)", "Child SKUs (1 per color/style)")}</div>
            {codeBase() && (
              <button type="button" onClick={fillEmptyCodes} title={t(`ไล่เลขต่อจากที่มีอยู่ เริ่มที่ ${codeBase()}`, `Continue numbering from existing codes, starting at ${codeBase()}`)}
                className="text-[11px] text-blue-600 hover:underline">{t("🔢 เติมรหัสอัตโนมัติ", "🔢 Auto-fill codes")} ({codeBase()})</button>
            )}
          </div>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 text-xs text-slate-500">
                <th className="border border-slate-200 px-1 py-1.5 w-12 text-center">{t("รูป", "Image")}</th>
                <th className="border border-slate-200 px-2 py-1.5 text-left">{t("รหัส SKU *", "SKU code *")}</th>
                <th className="border border-slate-200 px-2 py-1.5 text-left w-32">{t("สี / แบบ", "Color / style")}</th>
                <th className="border border-slate-200 px-2 py-1.5 text-left">{t("ชื่อ", "Name")}</th>
                <th className="border border-slate-200 px-2 py-1.5 text-right w-40">{t("ราคาขาย", "Selling price")} <span className="font-normal text-slate-400">{t("(💰 = เลือกจากที่เสนอ)", "(💰 = pick from quotes)")}</span></th>
                <th className="border border-slate-200 px-1 py-1.5 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="border border-slate-200 px-1 py-1 text-center">
                    {imgSlot(r.imgs, (k) => setRow(i, { imgs: r.imgs.includes(k) ? r.imgs.filter((x) => x !== k) : [...r.imgs, k] }), () => setRow(i, { imgs: [] }), `row-${i}`)}
                  </td>
                  <td className="border border-slate-200 px-1 py-1">
                    {(() => {
                      const dup = !!r.code.trim() && kids.some((k) => k.code.toUpperCase() === r.code.trim().toUpperCase());
                      return (
                        <input value={r.code} onChange={(e) => setRow(i, { code: e.target.value })} placeholder={codeBase() ?? t("เช่น CTL085-01", "e.g. CTL085-01")}
                          title={dup ? t("รหัสนี้มีอยู่แล้วใน Parent นี้", "This code already exists in this Parent") : undefined}
                          className={`w-full h-8 px-2 text-sm border rounded focus:outline-none focus:ring-2 ${dup ? "border-rose-400 bg-rose-50 focus:ring-rose-400" : "border-slate-200 focus:ring-blue-500"}`} />
                      );
                    })()}
                  </td>
                  <td className="border border-slate-200 px-1 py-1">
                    <input value={r.color} onChange={(e) => setRow(i, { color: e.target.value })} placeholder={t("ดำ / แดง...", "Black / red...")}
                      className="w-full h-8 px-2 text-sm border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </td>
                  <td className="border border-slate-200 px-1 py-1">
                    <input value={r.name} onChange={(e) => setRow(i, { name: e.target.value })}
                      className="w-full h-8 px-2 text-sm border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </td>
                  <td className="border border-slate-200 px-1 py-1">
                    {/* ช่องเงินของกลาง (มีลูกน้ำ) + เลือกจากรอบเสนอราคา */}
                    <div className="flex items-center gap-1">
                      <MoneyInput value={r.price} onChange={(raw) => setRow(i, { price: raw })}
                        className="w-full h-8 px-2 text-sm text-right tabular-nums border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      <QuotePricePick quotes={quotes} current={r.price} onPick={(p) => setRow(i, { price: String(p) })} />
                    </div>
                  </td>
                  <td className="border border-slate-200 px-1 py-1 text-center">
                    <button onClick={() => removeRow(i)} disabled={rows.length <= 1} title={t("ลบแถว", "Delete row")}
                      className="h-7 w-7 text-rose-500 hover:bg-rose-50 rounded disabled:opacity-30">🗑</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ERPModal>
  );
}
