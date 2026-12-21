"use client";

/**
 * ✂ PatternPrintView — หน้าพิมพ์/ส่งออกแพทเทิร์น (ของกลาง · ย้ายมาจาก /print/design-sheet/[id]/pattern 2026-11-10 เพื่อใช้ร่วมกับแอปสตูดิโอแพทเทิร์น)
 *   ภาพรวม: รายการชิ้น (P1, P2, …) + ภาพชิ้นทั้งหมด + วางบนผ้า (ตัววางผ้าตัวเดียวกับเครื่องคิดเลขผ้า)
 *   ขนาดจริง (A4): หน้าแรก = วิธีต่อ + กรอบสอบเทียบ 100 × 100 มม. (Bag CAD รอบ B · เดิม 5 ซม.) + แผนผังหน้า · draft = ลายน้ำ "แบบร่าง" ทุกหน้า (ยังไม่ผ่านด่านตรวจ) · หน้าถัดไป = ชิ้นขนาดจริง 1:1 แบ่งหน้า A4 ทับกัน 1 ซม.
 *   ดาวน์โหลด DXF (เครื่องตัด · หน่วยมม.) / SVG (Illustrator)
 *
 *   หน้าที่เรียกเตรียม "บรรทัด" (PatternLineInput — บรรทัดตีราคา หรือ ชิ้นของแพทเทิร์น) + หัวกระดาษ + ชื่อไฟล์ แล้วส่งเข้ามา
 *   <PatternPrintView lines={lines} eyebrow="แพทเทิร์นจากตีราคา · ทั่วไป" title="DS-001 Tote" footCode="DS-001 · ทั่วไป" fileName={…} emptyText={…} />
 * ของกลาง: lib/pattern-sheet · PatternPiecesSvg · PrintToolbar · packFabric + FabricLayoutPreview · บันทึกประวัติพิมพ์ = หน้าที่เรียกใช้ usePrintLog เอง
 */
import { NestPanel } from "./nest-panel";
import { useMemo, useState, type ReactNode } from "react";
import { PrintToolbar } from "@/components/report";
import {
  DXF_PROFILES, buildPatternDxf, buildPatternSvg, pagesWithPieces, patternPieces, patternSheetWidth, shelfLayout, tilePages, type DxfProfile, type PatternLineInput, type PatternPiece,
} from "@/lib/pattern-sheet";
import { bomCsv, bomRows, checkDxf, cutListCsv, type ExtraBom } from "@/lib/pattern-export";
/** ขนาดกระดาษพิมพ์ขนาดจริง (รอบ H): A4 · A3 · กำหนดเอง — ขอบกระดาษ 10 มม. ทุกด้าน */
type Paper = { key: "a4" | "a3" | "custom"; w: number; h: number };   // มม. แนวตั้ง
const PAPERS: Record<"a4" | "a3", { w: number; h: number; th: string }> = { a4: { w: 210, h: 297, th: "A4" }, a3: { w: 297, h: 420, th: "A3" } };
import { PatternPiecesSvg, groupColors } from "@/components/pattern-sheet";
import { calcFabricBuy, layoutSheetLen } from "@/lib/fabric-buy";
import { buyInputFromDefaults } from "@/lib/fabric-calc-defaults";
import { useFabricCalcDefaults } from "@/lib/use-fabric-calc-defaults";
import { useT } from "@/components/i18n";
import { FabricLayoutPreview } from "@/components/design-sheet-detail/fabric-layout-preview";

const OVERLAP = 1;                                   // ซม. ที่หน้า A4 ทับกัน (ไว้ต่อกระดาษ)
const OVERVIEW_W = 160;                              // ซม. ความกว้างแผ่นภาพรวม / ไฟล์ส่งเครื่องตัด
const MARGIN = 10;                                   // มม. ขอบกระดาษ (@page margin)
const HEAD_MM = 7;                                   // มม. หัวหน้าแต่ละแผ่น

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)}
          className={`h-7 rounded-md px-2.5 text-xs transition ${value === o.v ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{o.label}</button>
      ))}
    </div>
  );
}

const download = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** ลายน้ำ "แบบร่าง" — ทับทุกหน้าที่พิมพ์ (ไม่บังเส้นตัด เพราะโปร่ง + ไม่รับคลิก) */
function DraftMark() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center" data-draft-mark>
      <span className="-rotate-[30deg] whitespace-nowrap text-[34pt] font-bold tracking-wider text-red-600/20">แบบร่าง · ยังไม่พร้อมผลิต</span>
    </div>
  );
}

export function PatternPrintView({ lines, eyebrow, title, footCode, fileName, emptyText, controls, afterTable, beforeTable, overviewLabel = "ภาพรวม + วางบนผ้า", draft = false, stamp, rev = null, extraBom = [] }: {
  /** วัสดุเสริมต่อใบที่ไม่ได้คิดเป็นพื้นที่ (ไส้เชือก ห่วง กระดุม · รอบ J2) — ต่อท้ายตารางสรุปวัสดุ + CSV */
  extraBom?: ExtraBom[];
  /** บรรทัดใต้ป้ายชิ้นทุกชิ้น + ไฟล์ DXF เช่น "rev 7 · 13/11/2026" (รอบ H) */
  stamp?: string;
  /** รุ่นของแพทเทิร์น (ใส่ใน CSV) */
  rev?: number | null;
  /** แบบร่าง (ยังไม่ผ่านด่านตรวจก่อนผลิต) — ลายน้ำทุกหน้า กันเอาไปตัดจริง */
  draft?: boolean;
  /** เนื้อหาเพิ่มเหนือตารางชิ้นในหน้าภาพรวม (เช่น ภาพ 3 มิติของใบสเปก) */
  beforeTable?: ReactNode;
  /** ป้ายของแท็บภาพรวม (สตูดิโอแพทเทิร์น = "ใบสเปก + วางบนผ้า") */
  overviewLabel?: string;
  /** บรรทัดที่จะวาดเป็นชิ้น (กรองแท็บ/เรียงมาแล้ว) */
  lines: PatternLineInput[];
  /** บรรทัดเล็กเหนือชื่อ เช่น "แพทเทิร์นจากตีราคา · ทั่วไป" */
  eyebrow: string;
  /** ชื่อใหญ่ เช่น "DS-2026-0064 กระเป๋า Tote" */
  title: string;
  /** รหัสสั้นบนหัวแผ่น A4 แต่ละหน้า เช่น "DS-2026-0064 · ทั่วไป" */
  footCode: string;
  fileName: string;
  /** ข้อความเมื่อไม่มีชิ้นให้วาด */
  emptyText: ReactNode;
  /** ปุ่มเพิ่มทางซ้ายของแผงตั้งค่า (เช่น ปุ่มเลือกแท็บตีราคา) */
  controls?: ReactNode;
  /** เนื้อหาเพิ่มใต้ตารางชิ้นในหน้าภาพรวม (เช่น ตารางตะเข็บของสตูดิโอแพทเทิร์น) */
  afterTable?: ReactNode;
}) {
  const [mode, setMode] = useState<"overview" | "tiles">("overview");
  const [mono, setMono] = useState(false);
  // รอบ H: กระดาษ · โปรไฟล์ DXF · ผลตรวจไฟล์
  const [paper, setPaper] = useState<Paper>({ key: "a4", w: 210, h: 297 });
  const [land, setLand] = useState(false);
  const [profile, setProfile] = useState<DxfProfile>("named");
  const [dxfMsg, setDxfMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pw = land ? paper.h : paper.w, ph = land ? paper.w : paper.h;                  // มม. ตามแนวที่เลือก
  const PAGE = { w: (pw - 2 * MARGIN) / 10, h: (ph - 2 * MARGIN) / 10 };              // ซม. พื้นที่พิมพ์
  const TILE_H = Math.round((PAGE.h - HEAD_MM / 10 - 0.5) * 10) / 10;                 // ซม. ส่วนที่วาดชิ้นต่อหน้า
  const [orderQty, setOrderQty] = useState(1);
  const [faceW, setFaceW] = useState<Record<string, number>>({});
  const t = useT();
  const fabDef = useFabricCalcDefaults();   // ค่าตั้งผ้าชุดเดียวกับแอปคำนวณผ้า (เจ้าของสั่ง 2026-12-21)

  const pieces = useMemo(() => patternPieces(lines), [lines]);
  const skipped = lines.length - pieces.length;   // บรรทัดที่ไม่มีกว้าง×ยาว (อะไหล่/ชิ้นสำเร็จ)
  const sheetW = useMemo(() => patternSheetWidth(pieces, PAGE.w, OVERLAP, 2), [pieces, PAGE.w]);
  const layout = useMemo(() => shelfLayout(pieces, sheetW, 2), [pieces, sheetW]);   // แผ่นสำหรับพิมพ์ A4 (กว้างลงตัวกับหน้า)
  // ภาพรวม + ไฟล์ DXF/SVG = วางบนแผ่นกว้าง ~160 ซม. (ขนาดโต๊ะตัด/หน้าผ้าทั่วไป) ชิ้นเรียงข้างกัน ดูง่ายกว่า
  const overviewW = Math.max(OVERVIEW_W, pieces.reduce((m, p) => Math.max(m, p.w), 0));
  const overview = useMemo(() => shelfLayout(pieces, overviewW, 2), [pieces, overviewW]);
  const allPages = useMemo(() => tilePages(layout.width, layout.height, PAGE.w, TILE_H, OVERLAP), [layout, PAGE.w, TILE_H]);
  const pages = useMemo(() => pagesWithPieces(allPages, layout), [allPages, layout]);   // หน้าว่างไม่พิมพ์
  const colors = groupColors(layout);
  const cols = allPages.reduce((m, p) => Math.max(m, p.col), 0), rows = allPages.reduce((m, p) => Math.max(m, p.row), 0);

  // วางบนผ้า — แยกตามชื่อวัสดุ · สูตรกลางตัวเดียวกับแอปคำนวณผ้า (calcFabricBuy + ค่าตั้งผ้า: หักริม · เว้นรอยตัด · เผื่อเสีย · ปัด)
  const fabric = useMemo(() => {
    const byMat = new Map<string, PatternPiece[]>();
    for (const p of pieces) { const k = p.material; byMat.set(k, [...(byMat.get(k) ?? []), p]); }
    return [...byMat.entries()].map(([name, ps]) => {
      const fw = faceW[name] ?? ps.find((p) => p.faceWidth)?.faceWidth ?? 150;
      const input = buyInputFromDefaults(fabDef.effective, {
        pieces: ps.map((p) => ({ key: p.id, label: `${p.id} ${p.w}×${p.h}`, width_cm: p.w, length_cm: p.h, per_unit: p.count })),
        qty: Math.max(1, orderQty), face_width_cm: fw,
      });
      const res = calcFabricBuy(input);
      return { name, pieces: ps, fw, res, sheetLen: layoutSheetLen(input, res) };
    });
  }, [pieces, faceW, orderQty, fabDef.effective]);
  const fd = fabDef.effective;
  const uTxt = fd.unit === "m" ? t("เมตร", "m") : t("หลา", "yd");

  const head = (
    <div className="flex items-end justify-between gap-3 border-b border-slate-300 pb-2">
      <div className="min-w-0">
        <div className="text-[11px] text-slate-500">{eyebrow}</div>
        <div className="truncate text-lg font-semibold text-slate-900">{title}</div>
      </div>
      <div className="shrink-0 text-right text-[11px] text-slate-500">{pieces.length} แบบ · ตัดรวม {pieces.reduce((s, p) => s + p.count, 0)} ชิ้น / ใบ<br />{new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" })}</div>
    </div>
  );
  const pieceTable = (
    <table className="w-full border-collapse text-[12px]">
      <thead><tr className="border-b border-slate-300 text-left text-[11px] text-slate-500">
        <th className="py-1 pr-2">ชิ้น</th><th className="py-1 pr-2">วัสดุ</th><th className="py-1 pr-2">ชนิด</th><th className="py-1 pr-2 text-right">สำเร็จ (ซม.)</th><th className="py-1 pr-2 text-right">ตัด กว้าง × ยาว (ซม.)</th><th className="py-1 pr-2 text-right">พื้นที่ตัด (ตร.ซม.)</th><th className="py-1 pr-2 text-right">ตัด / ใบ</th><th className="py-1">หมายเหตุ</th>
      </tr></thead>
      <tbody>{pieces.map((p) => {
        const c = colors.get(p.group);
        return (
          <tr key={p.id} className="border-b border-slate-100">
            <td className="py-1 pr-2 font-semibold"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: c?.fill, border: `1px solid ${c?.stroke}` }} />{p.id}</td>
            <td className="py-1 pr-2">{p.name}</td><td className="py-1 pr-2 text-slate-500">{p.group}</td>
            <td className="py-1 pr-2 text-right tabular-nums text-slate-500">{p.fin ? `${p.fin.w} × ${p.fin.h}` : "—"}</td>
            <td className="py-1 pr-2 text-right tabular-nums">{p.w} × {p.h}</td>
            <td className="py-1 pr-2 text-right tabular-nums text-slate-500">{p.area ?? "—"}</td><td className="py-1 pr-2 text-right tabular-nums">{p.count}</td>
            <td className="py-1 text-slate-500">{[p.note, p.tag].filter(Boolean).join(" · ")}</td>
          </tr>
        );
      })}</tbody>
    </table>
  );

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <style>{`@page { size: ${pw}mm ${ph}mm; margin: ${MARGIN}mm; } @media print { .pattern-page { break-after: page; page-break-after: always; } .pattern-page:last-child { break-after: auto; page-break-after: auto; } }`}</style>
      <PrintToolbar fileName={fileName} />
      {/* แผงตั้งค่า (ไม่พิมพ์) */}
      <div className="no-print mx-auto flex max-w-[860px] flex-wrap items-center gap-2 px-4 pt-4">
        {controls}
        <Seg value={mode} onChange={setMode} options={[{ v: "overview", label: overviewLabel }, { v: "tiles", label: `พิมพ์ขนาดจริง (${paper.key === "custom" ? `${pw}×${ph} มม.` : PAPERS[paper.key].th})` }]} />
        {mode === "tiles" && (
          <span className="inline-flex items-center gap-1 text-xs text-slate-600" data-paper>
            กระดาษ
            <select value={paper.key} onChange={(e) => { const k = e.target.value as Paper["key"]; setPaper(k === "custom" ? { key: "custom", w: paper.w, h: paper.h } : { key: k, ...PAPERS[k] }); }} className="h-7 rounded-md border border-slate-200 bg-white px-1 text-xs" data-paper-size>
              <option value="a4">A4</option><option value="a3">A3</option><option value="custom">กำหนดเอง</option>
            </select>
            {paper.key === "custom" && <>
              <input type="number" min={100} max={1200} value={paper.w} onChange={(e) => setPaper((p) => ({ ...p, w: Math.max(100, Math.min(1200, Number(e.target.value) || 210)) }))} className="h-7 w-16 rounded-md border border-slate-200 px-1 text-right text-xs" aria-label="กว้างกระดาษ มม." />×
              <input type="number" min={100} max={3000} value={paper.h} onChange={(e) => setPaper((p) => ({ ...p, h: Math.max(100, Math.min(3000, Number(e.target.value) || 297)) }))} className="h-7 w-16 rounded-md border border-slate-200 px-1 text-right text-xs" aria-label="สูงกระดาษ มม." />มม.
            </>}
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={land} onChange={(e) => setLand(e.target.checked)} className="h-3.5 w-3.5" />แนวนอน</label>
          </span>
        )}
        {mode === "tiles" && (
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={mono} onChange={(e) => setMono(e.target.checked)} className="h-3.5 w-3.5" /> ขาวดำ (ประหยัดหมึก)</label>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <select value={profile} onChange={(e) => setProfile(e.target.value as DxfProfile)} title="รูปแบบไฟล์ DXF — ทดสอบกับโปรแกรม/เครื่องตัดปลายทางก่อนใช้จริง" className="h-8 rounded-lg border border-slate-200 bg-white px-1 text-xs" data-dxf-profile>
            {DXF_PROFILES.map((x) => <option key={x.key} value={x.key}>DXF: {x.th}</option>)}
          </select>
          <button type="button" disabled={!pieces.length} data-dxf-download onClick={() => { const txt = buildPatternDxf(overview, { profile, stamp }); const c = checkDxf(txt, overview.placed.length); setDxfMsg({ ok: c.ok, text: c.ok ? `ตรวจไฟล์แล้ว: อ่านกลับได้ครบ ${c.pieces} ชิ้น · ชั้น ${c.layers.join(", ")}` : `ตรวจไฟล์: อ่านกลับได้ ${c.pieces} จาก ${overview.placed.length} ชิ้น — ลองโปรไฟล์อื่น หรือแจ้งทีม` }); download(`${fileName}${profile === "aama" ? "-aama" : ""}.dxf`, txt, "application/dxf"); }}
            title="ไฟล์สำหรับเครื่องตัดเลเซอร์ / โปรแกรม CAD (หน่วยมิลลิเมตร · ป้ายชื่อเป็นรหัสชิ้นภาษาอังกฤษ)"
            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40">ดาวน์โหลด DXF</button>
          <button type="button" disabled={!pieces.length} onClick={() => download(`${fileName}.svg`, buildPatternSvg(overview), "image/svg+xml")}
            title="ไฟล์ภาพเวกเตอร์ขนาดจริง (เปิดใน Illustrator ได้)"
            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40">ดาวน์โหลด SVG</button>
          <button type="button" disabled={!pieces.length} data-csv-cut onClick={() => download(`${fileName}-รายการตัด.csv`, cutListCsv(pieces, { rev, code: footCode }), "text/csv;charset=utf-8")} title="ตารางรายการตัด (เปิดใน Excel)" className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40">CSV รายการตัด</button>
          <button type="button" disabled={!pieces.length} data-csv-bom onClick={() => download(`${fileName}-วัสดุ.csv`, bomCsv(pieces, { rev, code: footCode, qty: orderQty, extra: extraBom }), "text/csv;charset=utf-8")} title="สรุปวัสดุต่อใบ + ตามจำนวนผลิต (เปิดใน Excel)" className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40">CSV วัสดุ (BOM)</button>
        </div>
        {dxfMsg && <p className={`w-full text-right text-[11px] ${dxfMsg.ok ? "text-emerald-700" : "text-amber-700"}`} data-dxf-check>{dxfMsg.text} · ยังต้องลองกับโปรแกรม/เครื่องตัดปลายทางก่อนใช้จริง</p>}
      </div>

      {pieces.length === 0 ? (
        <div className="mx-auto mt-6 max-w-[860px] rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">{emptyText}</div>
      ) : mode === "overview" ? (
        <div className="mx-auto my-4 max-w-[860px] space-y-4 bg-white p-6 shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none">
          {head}
          {beforeTable}
          {pieceTable}
          {(() => { const b = bomRows(pieces); return b.length || extraBom.length ? (   // รอบ H: สรุปวัสดุต่อใบ (พื้นที่ตัดรวม — ยังไม่รวมเผื่อเสียจากการวาง)
            <div className="break-inside-avoid" data-bom>
              <div className="mb-1 text-[11px] font-medium text-slate-600">สรุปวัสดุต่อใบ (พื้นที่ตัดรวม ยังไม่รวมเผื่อเสียจากการวาง — ดูการใช้ผ้าจริงที่ "วางบนผ้า")</div>
              <table className="w-full border-collapse text-[12px]"><thead><tr className="border-b border-slate-300 text-left text-[11px] text-slate-500"><th className="py-1 pr-2">วัสดุ</th><th className="py-1 pr-2 text-right">ชิ้นที่ตัด</th><th className="py-1 pr-2 text-right">ตร.ซม.</th><th className="py-1 text-right">ตร.ม.</th></tr></thead>
                <tbody>{b.map((x) => <tr key={x.material} className="border-b border-slate-100"><td className="py-1 pr-2">{x.material}</td><td className="py-1 pr-2 text-right tabular-nums">{x.pieces}</td><td className="py-1 pr-2 text-right tabular-nums">{x.area}</td><td className="py-1 text-right tabular-nums">{(x.area / 10000).toFixed(3)}</td></tr>)}{extraBom.map((x) => <tr key={`x${x.material}`} className="border-b border-slate-100" data-bom-extra><td className="py-1 pr-2">{x.material}</td><td className="py-1 pr-2 text-right tabular-nums" colSpan={3}>{x.qty} {x.unit}</td></tr>)}</tbody></table>
            </div>) : null; })()}
          {afterTable}
          {skipped > 0 && <p className="text-[11px] text-slate-500">ไม่ได้วาด {skipped} บรรทัด (ไม่ได้คิดแบบกว้าง × ยาว เช่น อะไหล่ / สาย-เทปคิดตามยาว / ชิ้นสำเร็จ)</p>}
          <div>
            <div className="mb-1 text-[11px] text-slate-500">ภาพชิ้นทั้งหมด (ย่อให้พอดีหน้า · วางบนแผ่นกว้าง {overview.width} × {overview.height} ซม. เหมือนในไฟล์ DXF/SVG)</div>
            <div className="rounded-lg border border-slate-200 p-2"><PatternPiecesSvg layout={overview} style={{ maxHeight: 520 }} stamp={stamp} /></div>
          </div>
          <div className="break-inside-avoid space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-800">วางบนผ้า</span>
              <label className="no-print inline-flex items-center gap-1 text-xs text-slate-600">ผลิต
                <input type="number" min={1} value={orderQty} onChange={(e) => setOrderQty(Math.max(1, Math.round(Number(e.target.value)) || 1))} className="h-7 w-20 rounded-md border border-slate-200 px-2 text-right text-xs" /> ใบ
              </label>
              <span className="text-[11px] text-slate-500 print:inline">{t(`ค่าตั้งผ้าเดียวกับแอปคำนวณผ้า: ${fd.rotate ? "หมุนชิ้นได้" : "ห้ามหมุนชิ้น"} · หักริม ${fd.trim} · เว้นรอยตัด ${fd.gap} ซม. · เผื่อเสีย ${fd.waste}%`, `Same fabric settings as the fabric app: ${fd.rotate ? "rotation allowed" : "no rotation"} · trim ${fd.trim} · gap ${fd.gap} cm · waste ${fd.waste}%`)}</span>
            </div>
            {fabric.map((f) => (
              <div key={f.name} className="break-inside-avoid rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                  <b className="text-slate-800">{f.name}</b>
                  <span className="text-slate-500">{f.pieces.map((p) => p.id).join(", ")}</span>
                  <label className="no-print inline-flex items-center gap-1 text-slate-600">หน้าผ้า
                    <input type="number" min={10} value={f.fw} onChange={(e) => setFaceW((m) => ({ ...m, [f.name]: Math.max(10, Number(e.target.value) || 150) }))} className="h-7 w-16 rounded-md border border-slate-200 px-1.5 text-right text-xs" /> ซม.
                  </label>
                  {f.res.ok ? (
                    <span className="ml-auto tabular-nums text-emerald-700">{t("วางจริง", "Laid")} {Math.round(f.res.used_length_cm * 10) / 10} {t("ซม.", "cm")} · {t("ต้องใช้ (รวมเผื่อเสีย)", "Need (incl. waste)")} <b>{f.res.need.toFixed(2)} {uTxt}</b>{f.res.need_rounded !== f.res.need && <> · {t("ซื้อ", "buy")} {f.res.need_rounded} {uTxt}</>} · {t("คุ้ม", "efficiency")} {Math.round(f.res.efficiency_pct)}%</span>
                  ) : <span className="ml-auto text-rose-600">{f.res.fix?.title ?? f.res.error ?? t("วางไม่ได้", "Cannot lay out")}</span>}
                </div>
                {f.res.ok && f.res.layout && <FabricLayoutPreview result={f.res.layout} faceWidthCm={f.res.usable_width_cm} sheetLengthCm={f.sheetLen} mode={f.sheetLen ? "sheet" : "roll"} />}
                <NestPanel pieces={f.pieces} faceWidth={f.res.usable_width_cm > 0 ? f.res.usable_width_cm : f.fw} qty={orderQty} boxLength={f.res.ok && !f.sheetLen ? f.res.used_length_cm : null} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-auto my-4 w-fit space-y-4 print:my-0 print:space-y-0">
          {/* หน้าแรก: วิธีใช้ + กรอบทดสอบ + แผนผังหน้า */}
          <section className="pattern-page relative box-border space-y-3 overflow-hidden bg-white p-[6mm] shadow-sm print:p-0 print:shadow-none" style={{ width: `${pw - 2 * MARGIN}mm`, minHeight: `${ph - 2 * MARGIN}mm` }}>
            {draft && <DraftMark />}
            {head}
            <div className="flex gap-4">
              <div className="flex-1 space-y-1 text-[12px] text-slate-700">
                <div className="font-semibold">วิธีพิมพ์และต่อแพทเทิร์น</div>
                <ol className="list-decimal space-y-0.5 pl-4">
                  <li>ตั้งพิมพ์กระดาษ {paper.key === "custom" ? `${pw} × ${ph} มม.` : PAPERS[paper.key].th} {land ? "แนวนอน" : "แนวตั้ง"} ขนาด <b>100% (ไม่ย่อ/ไม่พอดีหน้า)</b></li>
                  <li>วัดกรอบสอบเทียบด้านขวา ต้องได้ <b>100 × 100 มม.</b> พอดี — ถ้าไม่ได้ ให้แก้การตั้งค่าพิมพ์ก่อน (เลือก Actual size / ขนาดจริง)</li>
                  <li>ต่อกระดาษตามแผนผังด้านล่าง (แถว-คอลัมน์) ขอบแต่ละหน้าทับกัน {OVERLAP} ซม.</li>
                  <li>ตัดตามเส้นประ · ชิ้นไหนต้องตัดกี่ชิ้นดูที่ป้าย “ตัด ×”</li>
                </ol>
              </div>
              <div className="shrink-0 text-center text-[10px] text-slate-500" data-calib-square>
                <div className="relative border-2 border-slate-900" style={{ width: "100mm", height: "100mm", boxSizing: "border-box" }}>
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[11px] text-slate-600">100 × 100 มม.</span>
                </div>กรอบสอบเทียบ 100 × 100 มม.
              </div>
            </div>
            {pieceTable}
            <div>
              <div className="mb-1 text-[11px] text-slate-500">แผนผังหน้า (พิมพ์ {pages.length} หน้า{allPages.length > pages.length ? ` · ข้ามหน้าว่าง ${allPages.length - pages.length} หน้า` : ""} · {rows} แถว × {cols} คอลัมน์)</div>
              <div className="relative rounded border border-slate-300" style={{ width: "100%", aspectRatio: `${layout.width} / ${layout.height}`, maxHeight: "70mm" }}>
                <PatternPiecesSvg layout={layout} mono={mono} style={{ position: "absolute", inset: 0, height: "100%" }} />
                <svg viewBox={`0 0 ${layout.width} ${layout.height}`} width="100%" height="100%" className="absolute inset-0" preserveAspectRatio="xMinYMin meet">
                  {pages.map((p) => (
                    <g key={`m${p.row}-${p.col}`}>
                      <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="none" stroke="#0f172a" strokeWidth={0.15} strokeDasharray="0.8 0.5" />
                      <text x={p.x + 0.8} y={p.y + 2} fontSize={1.8} fill="#0f172a" fontWeight={700}>{p.row}-{p.col}</text>
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          </section>
          {pages.map((p) => (
            <section key={`${p.row}-${p.col}`} className="pattern-page relative box-border overflow-hidden bg-white shadow-sm print:shadow-none" style={{ width: `${pw - 2 * MARGIN}mm`, height: `${ph - 2 * MARGIN}mm` }}>
              {draft && <DraftMark />}
              <div className="flex items-center justify-between px-[1mm] text-[9pt] text-slate-600" style={{ height: `${HEAD_MM}mm` }}>
                <b>แผ่น {p.row}-{p.col}</b><span>{footCode} · แถว {p.row}/{rows} คอลัมน์ {p.col}/{cols} · ขนาดจริง 1:1</span>
              </div>
              <div className="border border-slate-300" style={{ width: `${PAGE.w * 10}mm`, height: `${TILE_H * 10}mm`, boxSizing: "border-box" }}>
                <PatternPiecesSvg layout={layout} view={{ x: p.x, y: p.y, w: PAGE.w, h: TILE_H }} printMm mono={mono} stamp={stamp} />
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
