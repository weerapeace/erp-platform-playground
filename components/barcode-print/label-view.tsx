"use client";

/**
 * วาดฉลาก 1 ดวง — ของกลาง ใช้ร่วม หน้าพิมพ์ (/print/barcode-labels) + ตัวจัดป้ายแบบลากวาง (free-editor)
 *   แบบจัดอัตโนมัติ 3 แบบ: center (โค้ดบน ข้อความล่าง) · sticker (ป้ายร้าน ชิดซ้าย) · มีรูป/ไอคอน (บัตรพนักงาน/งานเหมา)
 *   แบบจัดเอง: opts.free (ตำแหน่ง มม. ต่อชิ้น) — ต้องส่ง cellW/cellH (ขนาดดวงจริง) มาด้วย
 *   บรรทัดเสริม: ช่องเก็บ (showLoc) · วันที่นับ (showDate) · ข้อความพิมพ์เอง (extraText)
 */
import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { resolveSizes, resolveBarcode, type BarcodeFormat, type PrintItem, type PrintOpts, type FreeElem } from "./labels";
import { Icon } from "@/components/icon";

export function Barcode({ value, heightMm, color = "#000000", format = "CODE128", fallback = true }: { value: string; heightMm: number; color?: string; format?: BarcodeFormat; fallback?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  // รหัสที่ใช้กับประเภทนั้นไม่ได้ (เช่น KR44-01 กับ EAN-13) → Code 128 แทน หรือไม่วาด (fallback=false) · เลข EAN/UPC 12 หลัก เติมหลักตรวจสอบให้
  const r = resolveBarcode(format, value, fallback);
  useEffect(() => {
    if (!ref.current || !r) return;
    const thin = r.format === "CODE39" || r.format === "CODE93" || r.format === "MSI";
    try { JsBarcode(ref.current, r.value, { format: r.format, displayValue: false, height: heightMm * 3.78, width: thin ? 1 : 1.3, margin: 0, lineColor: color, flat: true }); }
    catch { /* ค่าที่ตัววาดไม่รับ (หายากมาก หลังตรวจแล้ว) */ }
  }, [r?.value, r?.format, heightMm, color]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  return <svg ref={ref} style={{ height: `${heightMm}mm`, maxWidth: "100%" }} />;
}

/** วันที่สั้น วว/ดด/ปป (พ.ศ. ตามเครื่อง th-TH) */
export const shortDate = (d: string | null | undefined) => { if (!d) return ""; const x = new Date(d); return isNaN(x.getTime()) ? "" : x.toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "2-digit" }); };
const oneLine = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" } as const;

/** บรรทัดเสริม: ช่องเก็บ · วันที่นับ · ข้อความพิมพ์เอง (โชว์เฉพาะที่เปิดและมีค่า) */
function ExtraLines({ it, opts, fontPt }: { it: PrintItem; opts: PrintOpts; fontPt: number }) {
  const lines = [opts.showLoc && it.loc ? it.loc : "", opts.showDate && it.date ? shortDate(it.date) : "", (opts.extraText ?? "").trim()].filter(Boolean);
  if (!lines.length) return null;
  return <>{lines.map((l, i) => <div key={i} style={{ ...oneLine, fontSize: `${fontPt}pt`, lineHeight: 1.1 }}>{l}</div>)}</>;
}

/** ข้อความของชิ้นบนดวง (แบบจัดเอง) */
function freeText(key: FreeElem["key"], it: PrintItem, opts: PrintOpts): string {
  switch (key) {
    case "code": return it.barcode || it.code;
    case "name": return it.name;
    case "price": return it.price != null && it.price > 0 ? `${Number(it.price).toLocaleString("th-TH")} บาท` : "";
    case "loc": return it.loc ?? "";
    case "date": return shortDate(it.date);
    case "text": return (opts.extraText ?? "").trim();
    default: return "";
  }
}

/** แบบจัดเอง — วางทุกชิ้นตามตำแหน่ง มม. (ย่อ/ขยายตามสัดส่วนถ้าดวงจริงคนละขนาดกับตอนจัด) */
export function FreeLabel({ it, opts, qr, cellW, cellH }: { it: PrintItem; opts: PrintOpts; qr?: string; cellW: number; cellH: number }) {
  const fl = opts.free!;
  const sx = cellW / (fl.w || cellW), sy = cellH / (fl.h || cellH), sf = Math.min(sx, sy);
  const fmt = opts.barcodeFormat ?? "CODE128";
  return (
    <div style={{ position: "relative", width: `${cellW}mm`, height: `${cellH}mm`, overflow: "hidden", boxSizing: "border-box", border: opts.showBorder ? "0.4px dashed #dcdcdc" : "none" }}>
      {fl.elems.filter((e) => !e.hidden).map((e) => {
        const box = { position: "absolute", left: `${e.x * sx}mm`, top: `${e.y * sy}mm`, width: `${e.w * sx}mm`, height: `${e.h * sy}mm`, display: "flex", alignItems: "center",
          justifyContent: e.align === "left" ? "flex-start" : e.align === "right" ? "flex-end" : "center", overflow: "hidden" } as const;
        if (e.key === "barcode") return <div key={e.key} style={box}><Barcode value={it.barcode || it.code} heightMm={e.h * sy} color={opts.codeColor} format={fmt} fallback={opts.barcodeFallback !== false} /></div>;
        if (e.key === "qr") return <div key={e.key} style={box}>{qr && <img src={qr} alt="" style={{ height: `${Math.min(e.w * sx, e.h * sy)}mm`, width: `${Math.min(e.w * sx, e.h * sy)}mm` }} />}</div>;
        const txt = freeText(e.key, it, opts);
        if (!txt) return null;
        return <div key={e.key} style={{ ...box, fontSize: `${(e.font ?? 6) * sf}pt`, fontWeight: e.bold ? 700 : 400, fontFamily: e.key === "code" ? "monospace" : undefined, lineHeight: 1.05 }}>
          <span style={oneLine}>{txt}</span></div>;
      })}
    </div>
  );
}

/** cellW/cellH (มม.) = ขนาดดวงจริง — จำเป็นเมื่อใช้แบบจัดเอง (opts.free) */
export function Label({ it, opts, codeH, font, qr, cellW, cellH }: { it: PrintItem; opts: PrintOpts; codeH: number; font: number; qr?: string; cellW?: number; cellH?: number }) {
  if (opts.free && opts.free.elems.length && cellW && cellH) return <FreeLabel it={it} opts={opts} qr={qr} cellW={cellW} cellH={cellH} />;
  const hasText = opts.showCode || opts.showName || opts.showPrice || opts.showLoc || opts.showDate || !!(opts.extraText ?? "").trim();
  const sz = resolveSizes(opts.sizes, codeH, font);
  const fmt = opts.barcodeFormat ?? "CODE128";

  // แบบป้ายสติกเกอร์ร้าน: ชื่อสินค้าบนสุด → บาร์โค้ด → เลขใต้บาร์โค้ด → ราคา · ชิดซ้ายทั้งดวง
  if ((opts.labelStyle ?? "center") === "sticker") {
    return (
      <div style={{ border: opts.showBorder ? "0.4px dashed #dcdcdc" : "none", display: "flex", flexDirection: "column",
        alignItems: "flex-start", justifyContent: "center", gap: "0.4mm", overflow: "hidden", padding: "1mm", boxSizing: "border-box" }}>
        {opts.showName && it.name && (
          <div style={{ fontSize: `${sz.fontName}pt`, fontWeight: 700, lineHeight: 1.1, maxWidth: "100%",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>
        )}
        <div style={{ display: "flex", alignItems: "flex-end", gap: "1.5mm", maxWidth: "100%" }}>
          {opts.showBarcode && <Barcode value={it.barcode || it.code} heightMm={sz.barcodeH} color={opts.codeColor} format={fmt} fallback={opts.barcodeFallback !== false} />}
          {opts.showQR && qr && <img src={qr} alt="" style={{ height: `${sz.qr}mm`, width: `${sz.qr}mm` }} />}
        </div>
        {opts.showCode && (
          <div style={{ fontFamily: "monospace", fontWeight: 700, fontSize: `${sz.fontCode}pt`, letterSpacing: "0.3px",
            maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.barcode || it.code}</div>
        )}
        {opts.showPrice && it.price != null && it.price > 0 && (
          <div style={{ fontSize: `${sz.fontPrice}pt`, fontWeight: 700 }}>{Number(it.price).toLocaleString("th-TH")} บาท</div>
        )}
        <ExtraLines it={it} opts={opts} fontPt={sz.fontName} />
      </div>
    );
  }

  // ดวงที่มีรูป/ไอคอน (บัตรพนักงาน · บาร์โค้ดงานเหมา) — รูปซ้าย ชื่อใหญ่ + บาร์โค้ดขวา
  if (it.image || it.icon) {
    return (
      <div style={{ border: opts.showBorder ? "0.4px dashed #dcdcdc" : "none", display: "flex", alignItems: "center", gap: "2.5mm", overflow: "hidden", padding: "2mm", boxSizing: "border-box" }}>
        <div style={{ flex: "0 0 auto", width: "24mm", height: "24mm", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "3mm", overflow: "hidden", background: "#f1f5f9" }}>
          {it.image ? <img src={it.image} alt="" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Icon value={it.icon ?? "i:list-check"} size={72} />}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "0.8mm" }}>
          {opts.showName && <div style={{ fontSize: `${Math.max(12, sz.fontName * 2)}pt`, fontWeight: 800, lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>}
          {it.sub && <div style={{ fontSize: `${Math.max(7, sz.fontName)}pt`, color: "#475569", lineHeight: 1.15, overflow: "hidden", maxHeight: "2.4em" }}>{it.sub}</div>}
          <div style={{ display: "flex", alignItems: "center", gap: "1.5mm" }}>
            {opts.showBarcode && <Barcode value={it.barcode || it.code} heightMm={sz.barcodeH} color={opts.codeColor} format={fmt} fallback={opts.barcodeFallback !== false} />}
            {opts.showQR && qr && <img src={qr} alt="" style={{ height: `${sz.qr}mm`, width: `${sz.qr}mm` }} />}
          </div>
          {opts.showCode && <div style={{ fontFamily: "monospace", fontWeight: 700, fontSize: `${sz.fontCode}pt` }}>{it.barcode || it.code}</div>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ border: opts.showBorder ? "0.4px dashed #dcdcdc" : "none", display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", gap: "0.5mm", overflow: "hidden", padding: "1mm", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "1.5mm", maxWidth: "100%" }}>
        {opts.showQR && qr && <img src={qr} alt="" style={{ height: `${sz.qr}mm`, width: `${sz.qr}mm` }} />}
        {opts.showBarcode && <Barcode value={it.barcode || it.code} heightMm={sz.barcodeH} color={opts.codeColor} format={fmt} fallback={opts.barcodeFallback !== false} />}
      </div>
      {hasText && (
        <div style={{ textAlign: "center", lineHeight: 1.12, maxWidth: "100%", overflow: "hidden" }}>
          {opts.showCode && (
            <div style={{ fontFamily: "monospace", fontWeight: 700, fontSize: `${sz.fontCode}pt`,
              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.code}</div>
          )}
          {opts.showName && it.name && (
            <div style={{ fontSize: `${sz.fontName}pt`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>
          )}
          {opts.showPrice && it.price != null && it.price > 0 && (
            <div style={{ fontSize: `${sz.fontPrice}pt`, fontWeight: 600 }}>฿{Number(it.price).toLocaleString("th-TH")}</div>
          )}
          <ExtraLines it={it} opts={opts} fontPt={sz.fontName} />
        </div>
      )}
    </div>
  );
}
