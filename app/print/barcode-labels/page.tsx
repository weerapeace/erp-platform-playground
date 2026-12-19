"use client";

/**
 * หน้าพิมพ์บาร์โค้ด/QR แบบ batch (เฟส 1 + 2)
 * รับ payload จาก sessionStorage (ตั้งค่าจาก modal ในหน้า SKU) → วางลงกระดาษ → กดพิมพ์
 * โค้ด: QR (lib qrcode + โลโก้กลาง) · บาร์โค้ด Code128 (lib jsbarcode)
 * เลย์เอาต์: A4 สำเร็จรูป (preset) หรือ กำหนดเอง (custom: A4/Roll + ขนาด/ต่อแถว/ระยะขอบ)
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import {
  getPreset, labelCellSize, defaultPrintOpts, autoCodeMetrics, labelKindOf, labelKindPatch, DEFAULT_CUSTOM, ALIGN_KEYS, paperKeyOf, readSavedAlign, saveAlign,
  PRINT_PAYLOAD_KEY, MAX_LABELS,
  type PrintPayload, type PrintItem, type PrintOpts, type CustomLayout, type ElemSizes, type LabelKind,
} from "@/components/barcode-print/labels";
import { Label } from "@/components/barcode-print/label-view";
import { useLabelTemplates } from "@/components/barcode-print/use-templates";
import { useToast } from "@/components/toast";
import { usePrintLog } from "@/components/report/use-print-log";
import { BarcodePrintHistoryButton } from "@/components/barcode-print/print-history";
import { FreeLayoutEditor } from "@/components/barcode-print/free-layout-editor";
import { LabelKindSwitch, LabelSettingsPanel, TemplateQuickPicker } from "@/components/barcode-print/settings-panel";
import { Drawer } from "@/components/modal";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUserPref } from "@/lib/use-user-pref";
import { scanUrl } from "@/lib/scan-code";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";

const loadImg = (src: string): Promise<HTMLImageElement> =>
  new Promise((res, rej) => { const im = new Image(); im.crossOrigin = "anonymous"; /* โลโก้จาก /api/r2-image ถูกส่งต่อไป erp-img (คนละโดเมน) — ไม่ใส่ = โลโก้กลาง QR หาย */ im.onload = () => res(im); im.onerror = rej; im.src = src; });

/**
 * ข้อความที่ฝังใน QR ของแต่ละดวง
 *  - qrLink = ลิงก์หน้ากลาง /s/<รหัส> → ส่องด้วยแอปกล้องมือถือธรรมดาเปิดหน้าสินค้าได้เลย
 *  - ไม่เปิด = รหัสเปล่า (แบบเดิม) — ใช้กับเครื่องยิง/หน้าสถานีสแกน
 * บาร์โค้ดเส้นใช้รหัสเปล่าเสมอ (ลิงก์ยาวทำให้เส้นกว้างจนอ่านไม่ออก)
 */
function qrTextOf(it: PrintItem, o: PrintOpts): string {
  const code = it.barcode || it.code;
  return o.qrLink ? scanUrl(code) : code;
}

// โลโก้ที่จะวางกลาง QR ของแต่ละดวง (ตาม logoMode)
function logoForItem(it: PrintItem, o: PrintOpts): string | null {
  if (o.logoMode === "single") return o.logo;
  if (o.logoMode === "brand") return it.brandLogo ? `/api/r2-image?key=${encodeURIComponent(it.brandLogo)}&w=120` : null;
  return null;
}

// สร้าง QR (data URL) — วางโลโก้กลางได้ (error-correction สูงเลยยังสแกนได้) + สีกำหนดได้
async function makeQR(text: string, logo: string | null, color = "#000000", size = 240): Promise<string> {
  const url = await QRCode.toDataURL(text || " ", { errorCorrectionLevel: "H", margin: 1, width: size, color: { dark: color, light: "#ffffff" } });
  if (!logo) return url;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d"); if (!ctx) return url;
    ctx.drawImage(await loadImg(url), 0, 0, size, size);
    const ls = Math.round(size * 0.24);
    const lx = Math.round((size - ls) / 2), ly = Math.round((size - ls) / 2);
    const pad = Math.round(ls * 0.12);
    ctx.fillStyle = "#fff";
    ctx.fillRect(lx - pad, ly - pad, ls + pad * 2, ls + pad * 2);
    ctx.drawImage(await loadImg(logo), lx, ly, ls, ls);
    return canvas.toDataURL("image/png");
  } catch { return url; }
}

export default function BarcodeLabelsPrintPage() {
  const [payload, setPayload] = useState<PrintPayload | null>(null);
  const [missing, setMissing] = useState(false);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let stored: PrintPayload | null = null;
    try { const raw = sessionStorage.getItem(PRINT_PAYLOAD_KEY); if (raw) stored = JSON.parse(raw) as PrintPayload; } catch { /* ignore */ }
    // เปิดจากลิงก์ ?skus=<id>:<qty>,… (openBarcodePrint — เช่น หน้านับสต๊อก) → ดึงข้อมูล SKU เอง
    const sp = new URLSearchParams(window.location.search);
    const skusParam = sp.get("skus");
    // งานรวม (openLabelPrint) = SKU จริงใน skuRefs + รหัสชั่วคราวใน items → ดึงข้อมูล SKU แล้วต่อท้าย (ทำครั้งเดียว ลบ skuRefs ทิ้ง)
    if (!skusParam && stored?.skuRefs?.length) {
      const refs = stored.skuRefs; const base = stored;
      apiFetch("/api/skus/for-print", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: refs.map((r) => r.id), entity: "skus" }) })
        .then((r) => r.json())
        .then((j: { data?: { id: string; code: string; barcode: string; name: string; price: number | null; brandLogo: string | null }[]; error?: string | null }) => {
          if (j.error) throw new Error(j.error);
          const byId = new Map(refs.map((r) => [r.id, r]));
          const got: PrintItem[] = (j.data ?? []).map((d) => { const r = byId.get(d.id); return { code: d.code, barcode: d.barcode, name: d.name, price: d.price, qty: r?.qty ?? 1, brandLogo: d.brandLogo, loc: r?.loc ?? null, date: r?.date ?? null, skuId: d.id }; });
          const items = [...got, ...base.items];
          if (items.length === 0) { setLoadError("ไม่พบสินค้าที่เลือก (อาจถูกลบหรือเปลี่ยนรหัสแล้ว)"); return; }
          setPayload({ items, opts: base.opts, src: base.src });
        })
        .catch(() => setLoadError("โหลดข้อมูลสินค้าไม่สำเร็จ — ลองกดรีเฟรชหน้านี้อีกครั้ง"));
      return;
    }
    if (!skusParam) { if (stored) setPayload(stored); else setMissing(true); return; }
    const src = window.location.search;
    if (stored?.src === src) { setPayload(stored); return; }   // refresh หน้าเดิม → จำจำนวนที่แก้ไว้
    const qtyById = new Map<string, number>();
    for (const part of skusParam.split(",")) {
      const [rawId, rawQ] = part.split(":");
      const id = decodeURIComponent(rawId ?? "").trim();
      if (id) qtyById.set(id, Math.max(1, Math.min(999, Math.floor(Number(rawQ) || 1))));
    }
    if (qtyById.size === 0) { setMissing(true); return; }
    // ค่าตั้งต้น = แม่แบบ ⭐ ของผู้ใช้ (ถ้ามี) ไม่งั้น = แบบม้วนสำหรับหน้านับ (countLabelOpts)
    const opts = defaultPrintOpts(sp.get("roll") ?? undefined);   // แม่แบบ ⭐ ของผู้ใช้ ไม่งั้นแบบม้วนสำหรับหน้านับ
    apiFetch("/api/skus/for-print", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [...qtyById.keys()], entity: "skus" }) })
      .then((r) => r.json())
      .then((j: { data?: { id: string; code: string; barcode: string; name: string; price: number | null; brandLogo: string | null }[]; error?: string | null }) => {
        if (j.error) throw new Error(j.error);
        const items: PrintItem[] = (j.data ?? []).map((d) => ({ code: d.code, barcode: d.barcode, name: d.name, price: d.price, qty: qtyById.get(d.id) ?? 1, brandLogo: d.brandLogo, skuId: d.id }));
        if (items.length === 0) { setLoadError("ไม่พบสินค้าที่เลือก (อาจถูกลบหรือเปลี่ยนรหัสแล้ว)"); return; }
        setPayload({ items, opts, src });
      })
      .catch(() => setLoadError("โหลดข้อมูลสินค้าไม่สำเร็จ — ลองกดรีเฟรชหน้านี้อีกครั้ง"));
  }, []);

  // สร้าง QR ใหม่เฉพาะเมื่อค่าที่เกี่ยว QR เปลี่ยน (ปรับ layout/จูนตำแหน่ง จะไม่ต้อง regen)
  const qrDepKey = payload
    ? [payload.opts.showQR, payload.opts.qrLink, payload.opts.logoMode, payload.opts.logo, payload.opts.codeColor,
       ...payload.items.map((i) => `${i.barcode || i.code}~${i.brandLogo ?? ""}`)].join("|")
    : "";
  useEffect(() => {
    if (!payload || !payload.opts.showQR) return;
    const o = payload.opts;
    const jobs = new Map<string, { text: string; logo: string | null }>();
    for (const it of payload.items) {
      const text = qrTextOf(it, o);
      const logo = logoForItem(it, o);
      jobs.set(`${text}|${logo ?? ""}`, { text, logo });
    }
    let cancelled = false;
    (async () => {
      const map: Record<string, string> = {};
      for (const [key, j] of jobs) map[key] = await makeQR(j.text, j.logo, o.codeColor);
      if (!cancelled) setQrMap(map);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrDepKey]);

  // จำค่าที่แก้ (เผื่อ refresh) — เขียนกลับ sessionStorage
  useEffect(() => {
    if (payload) { try { sessionStorage.setItem(PRINT_PAYLOAD_KEY, JSON.stringify(payload)); } catch { /* ignore */ } }
  }, [payload]);

  const [showSettings, setShowSettings] = useState(false);
  const updateOpts = (patch: Partial<PrintOpts>) => setPayload((p) => (p ? { ...p, opts: { ...p.opts, ...patch } } : p));
  const updateCustom = (patch: Partial<CustomLayout>) =>
    setPayload((p) => (p ? { ...p, opts: { ...p.opts, custom: { ...(p.opts.custom ?? DEFAULT_CUSTOM), ...patch } } } : p));

  // แม่แบบ (เก็บทุกค่า) — เก็บในระบบ ใช้ร่วมทุกเครื่อง (use-templates) · ลบแล้วย้อนกลับได้
  const toast = useToast();
  const tp = useLabelTemplates();
  const { templates, defaultTpl } = tp;
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : tr("บันทึกแม่แบบไม่สำเร็จ", "Could not save template"));
  const setDefault = (name: string) => { void tp.setDefault(defaultTpl === name ? null : name).catch(fail); };
  const askDelete = (name: string) => {
    void tp.remove(name).then((undo) => toast.undo(tr(`ลบแม่แบบ "${name}" แล้ว`, `Template "${name}" deleted`), () => { void undo().catch(fail); })).catch(fail);
  };
  const askRename = (name: string) => {
    const nn = window.prompt(tr("เปลี่ยนชื่อแม่แบบเป็น:", "Rename template to:"), name);
    if (!nn?.trim() || nn.trim() === name) return;
    void tp.rename(name, nn.trim()).catch(fail);
  };
  const updateSizes = (patch: Partial<ElemSizes>) =>
    setPayload((p) => (p ? { ...p, opts: { ...p.opts, sizes: { ...(p.opts.sizes ?? {}), ...patch } } } : p));
  const saveTemplate = () => {
    if (!payload) return;
    const name = window.prompt(tr("ตั้งชื่อแม่แบบ (เก็บทุกค่า · ทั้งทีมใช้ร่วมกัน · ชื่อเดิม = ทับ):", "Template name (all settings · shared with the team · same name = overwrite):"), "แม่แบบของฉัน");
    if (!name?.trim()) return;
    void tp.save(name.trim(), { ...payload.opts }).then(() => toast.success(tr(`บันทึกแม่แบบ "${name.trim()}" แล้ว`, `Template "${name.trim()}" saved`))).catch(fail);
  };
  // แม่แบบที่ค่าตอนนี้ตรงกันทุกช่อง (โชว์ชื่อบนปุ่ม "แม่แบบ") — แก้ค่าแล้วไม่ตรง = กลับเป็นคำว่า "แม่แบบ"
  const curTpl = payload ? (templates.find((x) => x.opts && Object.entries(x.opts).every(([k, v]) => JSON.stringify(v ?? null) === JSON.stringify((payload.opts as Record<string, unknown>)[k] ?? null)))?.name ?? null) : null;
  const applyTemplate = (name: string) => {
    const t = templates.find((x) => x.name === name); if (!t) return;
    if (t.opts) updateOpts({ ...t.opts });
    else if (t.layout) updateCustom({ ...t.layout });
  };

  // พิมพ์ทดสอบ 1 แถว — เช็กแนววางกับม้วนจริงโดยไม่เปลืองฉลาก (แสดงแค่แถวแรก → สั่งพิมพ์ → คืนค่าหลังพิมพ์)
  const [testRow, setTestRow] = useState(false);
  useEffect(() => {
    if (!testRow) return;
    const done = () => setTestRow(false);
    window.addEventListener("afterprint", done);
    const t = window.setTimeout(() => window.print(), 150);
    return () => { window.clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, [testRow]);
  const [showItems, setShowItems] = useState(true);
  const [freeEdit, setFreeEdit] = useState(false);
  const isMobile = useMediaQuery("(max-width: 639px)");
  // ปุ่มลัด QR / บาร์โค้ด / ทั้งคู่ — จำค่าล่าสุดต่อคน (ตามไปทุกเครื่อง) · เปิดหน้าพิมพ์ครั้งหน้าใช้ชนิดนี้ (ทับแม่แบบ)
  const [kindPref, setKindPref] = useUserPref<LabelKind | null>("barcode_label_kind", null, (v) => (v === "qr" || v === "barcode" || v === "both" ? v : null));
  const kindApplied = useRef("");
  useEffect(() => {
    if (!payload || !kindPref) return;
    const sig = `${payload.src ?? ""}|${kindPref}`;
    if (kindApplied.current === sig) return;
    kindApplied.current = sig;
    if (labelKindOf(payload.opts) !== kindPref) updateOpts(labelKindPatch(kindPref));
  }, [payload, kindPref]); // eslint-disable-line react-hooks/exhaustive-deps
  // ค่าจัดหน้า (ขอบ + เลื่อน) จำในเครื่องนี้ แยกตามขนาดกระดาษ — เปลี่ยนกระดาษ = โหลดค่าที่เคยจูนไว้ · ปรับ = จำทันที
  const curCustom = payload?.opts.custom ?? null;
  const paperKey = curCustom ? paperKeyOf(curCustom) : null;
  const alignSig = curCustom ? ALIGN_KEYS.map((k) => curCustom[k] ?? 0).join(",") : "";
  const alignFor = useRef<string | null>(null);
  useEffect(() => {
    if (!paperKey || !curCustom) return;
    if (alignFor.current !== paperKey) {
      alignFor.current = paperKey;
      const saved = readSavedAlign(paperKey);
      if (saved) updateCustom(saved);
      return;
    }
    saveAlign(paperKey, { mTop: curCustom.mTop, mBottom: curCustom.mBottom, mLeft: curCustom.mLeft, mRight: curCustom.mRight, offsetX: curCustom.offsetX ?? 0, offsetY: curCustom.offsetY ?? 0 });
  }, [paperKey, alignSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickKind = (k: LabelKind) => { kindApplied.current = `${payload?.src ?? ""}|${k}`; updateOpts(labelKindPatch(k)); setKindPref(k); };
  // ใช้แบบจัดเอง: เปิด/ปิด QR + บาร์โค้ดตามชิ้นที่ติ๊กในตัวจัด (QR ต้องเปิดก่อนถึงจะสร้างรูป)
  const applyFree = (free: PrintOpts["free"]) => {
    if (!free) { updateOpts({ free: null }); return; }
    const vis = (k: string) => free.elems.some((e) => e.key === k && !e.hidden);
    updateOpts({ free, showQR: vis("qr"), showBarcode: vis("barcode") });
  };
  // ประวัติการพิมพ์ (ของกลาง print_logs) — กดพิมพ์/Ctrl+P = บันทึก 1 ครั้ง · พิมพ์ทดสอบแถวแรกไม่นับ · ป้ายบัตร/งานเหมา (มีรูป/ไอคอน) ไม่นับ
  const logItems = useMemo(() => (testRow || !payload ? [] : payload.items.filter((it) => it.qty > 0 && !it.image && !it.icon).map((it) => ({
    doc_id: it.skuId || it.code, doc_no: it.code, qty: it.qty, meta: { kind: it.skuId ? "sku" : "temp", name: it.name, loc: it.loc ?? null, job: payload.src ?? null },
  }))), [payload, testRow]);
  usePrintLog("barcode_label", logItems);
  const setItemQty = (idx: number, q: number) =>
    setPayload((p) => (p ? { ...p, items: p.items.map((it, i) => (i === idx ? { ...it, qty: Math.max(0, Math.min(999, Math.floor(q || 0))) } : it)) } : p));

  const rowCols = payload ? (payload.opts.custom ? Math.max(1, Math.floor(payload.opts.custom.cols)) : getPreset(payload.opts.preset).cols) : 1;
  const labels = useMemo(() => {
    if (!payload) return [];
    const out: PrintItem[] = [];
    const cap = testRow ? rowCols : MAX_LABELS;
    for (const it of payload.items) {
      const q = Math.max(0, Math.min(999, Math.floor(it.qty ?? 1)));   // 0 = ไม่พิมพ์ตัวนี้
      for (let i = 0; i < q && out.length < cap; i++) out.push(it);
    }
    return out;
  }, [payload, testRow, rowCols]);

  if (loadError) return <div style={{ padding: 40, textAlign: "center", color: "#b91c1c" }}>{loadError}</div>;
  if (missing) return <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>ไม่พบข้อมูลสำหรับพิมพ์ — กรุณากลับไปเลือกสินค้าแล้วกด “พิมพ์บาร์โค้ด” ใหม่</div>;
  if (!payload) return <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>กำลังเตรียม…</div>;

  const opts = payload.opts;
  const custom = opts.custom;
  const capped = labels.length >= MAX_LABELS;
  const qrOf = (it: PrintItem) => qrMap[`${qrTextOf(it, opts)}|${logoForItem(it, opts) ?? ""}`];
  // ขนาด default ตามเลย์เอาต์ (ไว้โชว์ในช่องปรับขนาด)
  const autoCM = custom ? autoCodeMetrics(custom.labelH) : { codeH: getPreset(opts.preset).codeH, font: getPreset(opts.preset).font };

  // ขนาดดวงจริง (มม.) — แบบจัดเองต้องรู้ · ตัวจัดป้ายลากวางก็ใช้ค่านี้
  const cell = labelCellSize(opts);
  // ── เลย์เอาต์กำหนดเอง ──
  let body: ReactNode;
  let pageCss: string;
  let sheetCount = 0;

  if (custom) {
    const { codeH, font } = autoCodeMetrics(custom.labelH);
    const cols = Math.max(1, Math.floor(custom.cols));
    const offX = custom.offsetX ?? 0;   // จูนตำแหน่ง (mm) +ขวา -ซ้าย
    const offY = custom.offsetY ?? 0;   // +ลง -ขึ้น
    if (custom.mode === "roll" && (custom.rollSplit ?? "row") === "row") {
      // Roll แยกทีละแถว — แต่ละแถว (cols ดวง) = 1 หน้า สูง = "ระยะพิทช์" (labelH + ช่องไฟแนวตั้ง)
      // = ระยะเลื่อนกระดาษ 1 ดวงพอดี → ไม่มีดริฟต์สะสม, ตรงรอยตัดทุกดวง
      const pitchY = custom.labelH + custom.gapY;
      pageCss = `@page { size: ${custom.rollWidth}mm ${pitchY}mm; margin: 0; }`;
      const rowsArr: PrintItem[][] = [];
      for (let i = 0; i < labels.length; i += cols) rowsArr.push(labels.slice(i, i + cols));
      sheetCount = rowsArr.length;
      body = <>{rowsArr.map((row, ri) => (
        <div key={ri} className="rollpage" style={{ width: `${custom.rollWidth}mm`, height: `${pitchY}mm`, overflow: "hidden",
          paddingLeft: `${custom.mLeft + offX}mm`, paddingTop: `${custom.mTop + offY}mm`, boxSizing: "border-box" }}>
          <div className="print-area" style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${custom.labelW}mm)`, height: `${custom.labelH}mm`,
            columnGap: `${custom.gapX}mm`, justifyContent: "start" }}>
            {row.map((it, li) => <Label key={li} it={it} opts={opts} codeH={codeH} font={font} qr={qrOf(it)} cellW={cell.w} cellH={cell.h} />)}
          </div>
        </div>
      ))}</>;
    } else if (custom.mode === "roll") {
      // Roll หน้าเดียวต่อเนื่อง — กว้าง = rollWidth, สูง = พอดีเนื้อหา
      // ⚠️ ต้องระบุความสูงเป็นตัวเลขจริง (ไม่ใช่ auto) ไม่งั้น Chrome ทิ้ง @page แล้วเด้งเป็น A4 (กว้างเกิน + เกินหน้า)
      const nRows = Math.ceil(labels.length / cols) || 1;
      const totalH = custom.mTop + custom.mBottom + nRows * custom.labelH + Math.max(0, nRows - 1) * custom.gapY;
      pageCss = `@page { size: ${custom.rollWidth}mm ${totalH}mm; margin: 0; }`;
      body = (
        <div className="rollsheet" style={{ width: `${custom.rollWidth}mm`, height: `${totalH}mm`, overflow: "hidden",
          paddingLeft: `${custom.mLeft + offX}mm`, paddingRight: `${custom.mRight}mm`, paddingTop: `${custom.mTop + offY}mm`, paddingBottom: `${custom.mBottom}mm`,
          boxSizing: "border-box" }}>
          <div className="print-area" style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${custom.labelW}mm)`,
            gridAutoRows: `${custom.labelH}mm`, columnGap: `${custom.gapX}mm`, rowGap: `${custom.gapY}mm`, justifyContent: "start" }}>
            {labels.map((it, li) => <Label key={li} it={it} opts={opts} codeH={codeH} font={font} qr={qrOf(it)} cellW={cell.w} cellH={cell.h} />)}
          </div>
        </div>
      );
      sheetCount = 1;
    } else {
      // A4 กำหนดขนาดสติ๊กเกอร์เอง — คำนวณจำนวนแถวต่อแผ่นจากพื้นที่ที่เหลือ
      const availH = 297 - custom.mTop - custom.mBottom;
      const rowsPerPage = Math.max(1, Math.floor((availH + custom.gapY) / (custom.labelH + custom.gapY)));
      const perPage = cols * rowsPerPage;
      const pages: PrintItem[][] = [];
      for (let i = 0; i < labels.length; i += perPage) pages.push(labels.slice(i, i + perPage));
      sheetCount = pages.length;
      pageCss = `@page { size: A4; margin: 0; }`;
      body = <>{pages.map((pg, pi) => (
        <div key={pi} className="sheet" style={{ width: "210mm", height: "297mm",
          paddingTop: `${custom.mTop + offY}mm`, paddingBottom: `${custom.mBottom}mm`, paddingLeft: `${custom.mLeft + offX}mm`, paddingRight: `${custom.mRight}mm`,
          boxSizing: "border-box" }}>
          <div className="print-area" style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${custom.labelW}mm)`,
            gridAutoRows: `${custom.labelH}mm`, columnGap: `${custom.gapX}mm`, rowGap: `${custom.gapY}mm`, justifyContent: "start" }}>
            {pg.map((it, li) => <Label key={li} it={it} opts={opts} codeH={codeH} font={font} qr={qrOf(it)} cellW={cell.w} cellH={cell.h} />)}
          </div>
        </div>
      ))}</>;
    }
  } else {
    // ── เลย์เอาต์สำเร็จรูป A4 (เฟส 1) — ช่องเท่า ๆ กัน ──
    const preset = getPreset(opts.preset);
    const perPage = preset.cols * preset.rows;
    const pages: PrintItem[][] = [];
    for (let i = 0; i < labels.length; i += perPage) pages.push(labels.slice(i, i + perPage));
    sheetCount = pages.length;
    pageCss = `@page { size: A4; margin: 0; }`;
    body = <>{pages.map((pg, pi) => (
      <div key={pi} className="sheet" style={{ width: "210mm", height: "297mm", padding: `${preset.margin}mm`, boxSizing: "border-box" }}>
        <div className="print-area" style={{ display: "grid", gridTemplateColumns: `repeat(${preset.cols}, 1fr)`, gridTemplateRows: `repeat(${preset.rows}, 1fr)`,
          gap: `${preset.gap}mm`, width: "100%", height: "100%" }}>
          {pg.map((it, li) => <Label key={li} it={it} opts={opts} codeH={preset.codeH} font={preset.font} qr={qrOf(it)} cellW={cell.w} cellH={cell.h} />)}
        </div>
      </div>
    ))}</>;
  }

  const inputStyle = { height: 30, padding: "0 8px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, width: 88 } as const;

  return (
    <div className={showSettings ? "show-guides" : undefined}>
      <style>{`
        ${pageCss}
        @media print {
          .no-print { display: none !important; }
          .sheet { page-break-after: always; }          /* A4 หลายแผ่น = ขึ้นหน้าใหม่ */
          .rollpage { page-break-after: always; }        /* Roll แยกทีละแถว = แต่ละแถวขึ้นหน้าใหม่ */
          .rollsheet { page-break-after: avoid; }        /* Roll ต่อเนื่อง = หน้าเดียว */
        }
        html, body { background: #f1f5f9; }
        @media screen {
          .show-guides .sheet, .show-guides .rollsheet, .show-guides .rollpage { outline: 1px dashed #94a3b8; outline-offset: 0; }
          .show-guides .print-area { outline: 1px solid #93c5fd; }
        }
        .sheet, .rollsheet, .rollpage { background: #fff; margin: 0 auto 8mm; box-shadow: 0 1px 6px rgba(0,0,0,.12); }
        @media print {
          html, body { background: #fff; }
          .sheet, .rollsheet, .rollpage { box-shadow: none; margin: 0; }
        }
      `}</style>

      <div className="no-print" style={{ position: "sticky", top: 0, zIndex: 10, background: "#fff", borderBottom: "1px solid #e2e8f0",
        padding: "10px 16px", paddingRight: showSettings && !isMobile ? 376 : 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 15 }}>🏷️ พิมพ์บาร์โค้ด</strong>
        <span style={{ color: "#64748b", fontSize: 13 }}>
          {labels.length.toLocaleString("th-TH")} ดวง · {custom?.mode === "roll"
            ? ((custom.rollSplit ?? "row") === "row" ? `${sheetCount} แถว (Roll)` : "Roll ต่อเนื่อง (1 หน้ายาว)")
            : `${sheetCount} แผ่น`}
        </span>
        {capped && <span style={{ color: "#b45309", fontSize: 12 }}>⚠️ เกิน {MAX_LABELS} ดวง — พิมพ์แค่ {MAX_LABELS} ดวงแรก</span>}
        <div style={{ flex: 1 }} />
        <LabelKindSwitch value={labelKindOf(opts)} onChange={pickKind} />
        <TemplateQuickPicker templates={templates} defaultTpl={defaultTpl} current={curTpl} onPick={applyTemplate} onSave={saveTemplate} onManage={() => setShowSettings(true)} />
        <button onClick={() => setShowItems((s) => !s)} style={{ height: 34, padding: "0 14px",
          background: showItems ? "#eef2ff" : "#fff", color: showItems ? "#4338ca" : "#475569",
          border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 14, cursor: "pointer" }}>📋 รายการ ({payload.items.length})</button>
        {freeEdit && payload.items[0] && <FreeLayoutEditor open opts={opts} sample={payload.items[0]} qr={qrOf(payload.items[0])} onApply={applyFree} onClose={() => setFreeEdit(false)} />}
        <BarcodePrintHistoryButton style={{ height: 34, padding: "0 14px", background: "#fff", color: "#475569", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 14, cursor: "pointer" }} />
        <button onClick={() => setTestRow(true)} disabled={labels.length === 0} title={`พิมพ์แค่แถวแรก (${rowCols} ดวง) เพื่อเช็กว่าตรงรอยตัดกับม้วนจริงก่อนพิมพ์ทั้งหมด`}
          style={{ height: 34, padding: "0 14px", background: "#fff", color: "#475569",
          border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 14, cursor: "pointer" }}>🧪 พิมพ์ทดสอบ 1 แถว</button>
        <button onClick={() => setShowSettings((s) => !s)} style={{ height: 34, padding: "0 14px",
          background: showSettings ? "#eef2ff" : "#fff", color: showSettings ? "#4338ca" : "#475569",
          border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 14, cursor: "pointer" }}>⚙️ ตั้งค่า</button>
        <button onClick={() => window.print()} disabled={labels.length === 0} style={{ height: 34, padding: "0 16px", background: "#4f46e5", color: "#fff",
          border: "none", borderRadius: 8, fontSize: 14, cursor: "pointer", opacity: labels.length === 0 ? 0.4 : 1 }}>🖨️ พิมพ์ / บันทึก PDF</button>
      </div>

      {showItems && (
        <div className="no-print" style={{ background: "#fff", borderBottom: "1px solid #e2e8f0", padding: "8px 16px", maxHeight: 220, overflowY: "auto" }}>
          <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>จำนวนดวงต่อสินค้า (0 = ไม่พิมพ์ตัวนี้) · แก้แล้วตัวอย่างด้านล่างเปลี่ยนทันที</div>
          {payload.items.map((it, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0", borderTop: i ? "1px solid #f1f5f9" : "none" }}>
              <span style={{ fontFamily: "monospace", fontSize: 12, color: "#334155", flexShrink: 0 }}>{it.barcode || it.code}</span>
              <span style={{ fontSize: 12, color: "#94a3b8", flex: 1, minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{it.name}</span>
              <input type="number" min={0} max={999} value={it.qty} onChange={(e) => setItemQty(i, Number(e.target.value))}
                aria-label={`จำนวนดวง ${it.code}`} style={{ ...inputStyle, width: 64, flexShrink: 0 }} />
            </div>
          ))}
        </div>
      )}

      {showSettings && (() => {
        const panel = <LabelSettingsPanel opts={opts} autoCodeH={autoCM.codeH} autoFont={autoCM.font} updateOpts={updateOpts} updateCustom={updateCustom} updateSizes={updateSizes}
          templates={templates} defaultTpl={defaultTpl} codes={payload.items.map((it) => it.barcode || it.code)} onLoadTemplate={applyTemplate} onSaveTemplate={saveTemplate} onSetDefault={setDefault} onRename={askRename} onDelete={askDelete}
          onFreeEdit={() => setFreeEdit(true)} />;
        return isMobile
          ? <BottomSheet open onClose={() => setShowSettings(false)} title={tr("ตั้งค่าฉลาก", "Label settings")} maxHeight="62dvh" backKey="barcode-settings">{panel}</BottomSheet>
          : <Drawer open onClose={() => setShowSettings(false)} title={tr("ตั้งค่าฉลาก", "Label settings")} description={tr("แก้แล้วตัวอย่างทางซ้ายเปลี่ยนทันที", "The preview updates as you change settings")}
              size="sm" defaultWidth={360} backdrop="none" expandable={false} storageKey="barcode-label-settings">{panel}</Drawer>;
      })()}

      <div style={{ padding: "12px 0", paddingRight: showSettings && !isMobile ? 372 : 0 }}>{body}</div>
    </div>
  );
}
