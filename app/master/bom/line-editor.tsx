"use client";

/**
 * BomLineEditor — ตารางวัตถุดิบใน 1 สูตร (ใช้ตารางกลาง LineItemsGrid)  [เฟส 1]
 *
 * บรรทัดปรับตัวเองตามข้อมูล (ไม่มีโหมด):
 *   - เลือกวัตถุดิบ → ดึง "ชนิด" (กลุ่มวัตถุดิบของ SKU) + หน้ากว้าง (fabric_width_cm) + %เผื่อเสีย (ตามกลุ่ม) อัตโนมัติ
 *   - ใส่บล็อกตัด → กว้าง/ยาว ดึงจากบล็อก (ล็อกช่อง) · ไม่ใส่บล็อก → พิมพ์กว้าง/ยาวเองได้
 *   - คิดปริมาณตามชนิด:
 *       ผ้า/PU/ผ้า(ชิ้น)/ลายพิมพ์/ตัวเสริม : พื้นที่×(1+เผื่อเสีย) ÷ หน้ากว้าง ÷ 90
 *       หนัง                               : พื้นที่×(1+เผื่อเสีย) ÷ 100
 *       ซิป/สาย-เทป                        : ยาว×(1+เผื่อเสีย) ÷ 90
 *       อะไหล่                             : = ชิ้น
 *   - ไม่มีกลุ่ม → พิมพ์ปริมาณเองได้ + มีปุ่มติด tag กลุ่มให้ SKU
 *
 * 2026-12-03 (เจ้าของเลือกข้อเสนอ 1-4):
 *   - ภาษาอังกฤษ: ทุกป้ายผ่าน useT (ปุ่ม TH/EN กลางของบัญชี) + ปุ่ม ไทย/EN เล็กบนหัวตาราง (สลับทั้งระบบ) · ชนิด/หน่วย = lib/bom-i18n
 *   - โหมด "วาดชิ้น" = PatternStudio (กระดานตัวเดียวกับ Design Sheet) · 1 ชิ้น × 1 วัสดุ = 1 บรรทัด · กว้าง×ยาว = ขนาดตัด
 *     รูปทรงเก็บใน bom_lines.shape (LineShape) · คิดจากพื้นที่จริง (basis area) → fabricQty area_cm2
 *   - "ตะกร้าอะไหล่" = PartsCartModal skuOnly (ป๊อปตะกร้าของกลาง) · ตัวเดิมบวกจำนวนเข้าบรรทัดเดิม · ย้อนได้ (undo เดิม)
 */
import { shortcutKey } from "@/lib/shortcut-key";
import { useState, useEffect, useMemo, useRef, useLayoutEffect, useCallback, type RefObject, type ReactNode, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import type { CuttingBlock } from "@/app/api/bom/cutting-blocks/route";
import type { BomComponent } from "@/app/api/bom/components/route";
import { RECENT_KEYS, loadRecent } from "@/lib/recent-picks";   // "ใช้ล่าสุด" ของกลาง
import type { MaterialGroup } from "@/app/api/bom/material-groups/route";
import { LineItemsGrid, type LineColumn } from "@/components/line-items-grid";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { apiSave } from "@/lib/save-toast";
import { ComponentPicker } from "@/components/material-picker";
import { FreeTextPicker } from "@/components/free-text-picker";
import { Icon } from "@/components/icon";
import { fabricQty, resolveSupplyForm, sheetUnitFor, type SupplyForm } from "@/lib/bom-calc";
import { ackFrom, skuDrift, type SkuAck, type SkuLive } from "@/lib/bom-sku-drift";
import dynamic from "next/dynamic";
import { useLang, useT } from "@/components/i18n";
import { bomTypeLabel, bomUomLabel, SIZE_DIM_EN, SLOT_EN } from "@/lib/bom-i18n";
import { lineShapeArea, normalizePiece, refitLineShape, type LineShape } from "@/lib/pattern-shape";
import type { EditorPiece, PieceMat, ShapeEditorResult } from "@/components/pattern-sheet/shape-editor";
import type { SkuCartEntry } from "@/components/parts-cart-modal";

const PatternStudio = dynamic(() => import("@/components/pattern-studio").then((m) => m.PatternStudio), { ssr: false });
const PartsCartModal = dynamic(() => import("@/components/parts-cart-modal").then((m) => m.PartsCartModal), { ssr: false });

export type EditorLine = {
  key:            string;
  component_id:   string | null;     // sku uuid (สำหรับติด tag)
  component_sku:  string;
  component_name: string;
  image_key:      string | null;     // รูปวัตถุดิบ (cover_image_r2_key)
  material_group_id: string | null;
  material_type:  string;            // ชื่อกลุ่ม เช่น "ผ้า"
  qty:            number;
  uom:            string;
  uom_id:         string | null;
  waste_percent:  number;
  is_optional:    boolean;
  cut_block_id:   number | null;
  cut_block_code: string;
  piece_name:     string;            // ชื่อชิ้นตัด (เช่น ตัวหน้า · สาย) — โชว์ในผังวางผ้า/ใบวิธีตัด/หน้าคิดผ้า
  pieces:         number;
  cut_width:      number;
  cut_length:     number;
  face_width_cm:  number;
  sheet_width:    number;            // ขนาดผืนเต็ม กว้าง (ซม.) — ใช้กับผ้าที่ขายเป็นผืน/ชิ้น
  sheet_length:   number;            // ขนาดผืนเต็ม ยาว (ซม.)
  slot_code:      string | null;
  source?:        string | null;
  odoo_bom_line_id?: number | null;
  /** บรรทัด "พิมพ์ชื่อเอง" (ยังไม่รู้รหัสของจริง) — เปิดใช้เฉพาะหน้าคำขอ (allowFreeText)
   *  สูตรจริงห้ามมีบรรทัดแบบนี้ค้าง เพราะคิดต้นทุน/เตรียมของ/ตัดผ้าไม่ได้ → คิวอนุมัติบังคับให้ระบุของจริงก่อน */
  free_text?:     boolean;
  // เฟส 4: ผันตามไซส์
  size_variant:   boolean;
  size_dim:       string;                     // cut_length | cut_width | pieces | qty
  size_values:    Record<string, number>;     // { "40\"": 100 } คีย์ = ชื่อไซส์
  /** ห้ามหมุนชิ้นตอนวางผ้า (ผ้าลาย/ตามเกรน) — ใบสั่งผลิตใช้ตอน "วางผ้าให้คุ้มที่สุด" */
  no_rotate?:     boolean;
  /** มาเป็น ม้วน/ผืน — null = ให้ระบบเลือกเอง (มีหน้ากว้าง = ม้วน · มีแค่ขนาดผืน = ผืน) */
  supply_form?:   SupplyForm | null;
  /** รูปทรงชิ้นที่วาด (โหมดวาดชิ้น) — null/ไม่มี = กว้าง×ยาวแบบเดิม · bom_lines.shape */
  shape?:         LineShape | null;
  /** 🔗 สูตรตาม SKU (lib/bom-sku-drift) — ค่าของ SKU ตอนเปิดสูตร · รหัสหาไม่เจอ · ค่าที่กด "คงค่าสูตร" ไว้ */
  sku_live?:      SkuLive | null;
  sku_missing?:   boolean;
  sku_ack?:       SkuAck | null;
};
export const SIZE_DIMS: [string, string][] = [["cut_length", "ยาว"], ["cut_width", "กว้าง"], ["pieces", "ชิ้น"], ["qty", "จำนวน"]];
// คอลัมน์ที่โชว์ในมุมมอง BASIC (ที่เหลือซ่อน: ช่อง/สถานะ/บล็อกตัด/หน้ากว้าง/%เผื่อเสีย/พื้นที่/ทางเลือก/ผันไซส์)
const BASIC_COLS = new Set(["component", "material_type", "pieces", "cut_width", "cut_length", "no_rotate", "calc", "qty", "uom"]);

let _seq = 0;
const genKey = () => `l${Date.now()}_${_seq++}`;
export function emptyLine(): EditorLine {
  return {
    key: genKey(), component_id: null, component_sku: "", component_name: "", image_key: null,
    material_group_id: null, material_type: "", qty: 0, uom: "หลา", uom_id: null, waste_percent: 0, is_optional: false,
    cut_block_id: null, cut_block_code: "", piece_name: "", pieces: 1, cut_width: 0, cut_length: 0, face_width_cm: 0, sheet_width: 0, sheet_length: 0, slot_code: null,
    size_variant: false, size_dim: "cut_length", size_values: {}, no_rotate: false, supply_form: null,
  };
}

// ช่องวัตถุดิบ (บทบาทในสินค้า) — เก็บใน bom_lines.slot_code · ใช้จัดกลุ่ม "รายละเอียดสั่งงาน"
export const SLOT_ROLES: [string, string][] = [
  ["MATERIALS", "วัตถุดิบหลัก"], ["LINING", "ซับใน"], ["ZIPPER", "ซิป"], ["LOGO", "โลโก้/พิมพ์"],
  ["STRAP", "สาย"], ["THREAD", "ด้าย"], ["HARDWARE", "อะไหล่"], ["OTHER", "อื่นๆ"],
];
// ช่อง → กลุ่มวัตถุดิบ (code) ที่อนุญาตให้เลือก (ปรับได้) · [] = ไม่จำกัด
export const SLOT_GROUP_CODES: Record<string, string[]> = {
  MATERIALS: ["leather", "fabric", "fabric_piece", "pu", "reinforce"],
  LINING:    ["fabric", "fabric_piece", "pu"],
  ZIPPER:    ["zip"],
  LOGO:      ["print", "accessory"],
  STRAP:     ["tape", "leather"],
  THREAD:    ["accessory"],
  HARDWARE:  ["accessory", "reinforce"],
  OTHER:     [],
};

// ---- helper คำนวณ (กฎมาจากตาราง material_groups; calc_method = area_face|area_100|length|count) ----
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;
/** โชว์ปริมาณ: น้อยกว่า 1 โชว์ 4 ตำแหน่ง (เดิม 2 ตำแหน่ง → 0.0027 ถูกปัดโชว์เป็น 0 ทั้งที่ค่าจริงไม่ใช่ 0) */
const fmtQty = (n: number) => {
  const v = Number(n) || 0;
  if (v === 0) return "0";
  if (Math.abs(v) >= 1) return String(r2(v));
  return r4(v) === 0 ? "<0.0001" : String(r4(v));
};
export const lineArea = (l: EditorLine) => { const a = lineShapeArea(l.shape); return a != null ? a * (l.pieces || 1) : (l.cut_width || 0) * (l.cut_length || 0) * (l.pieces || 1); };
const dash = <span className="text-slate-300 text-xs">—</span>;
type GroupInfo = { calc_method: string; divisor: number };
/** คิดปริมาณ — คืน null ถ้าข้อมูลไม่พอ (เก็บปริมาณเดิมไว้ ไม่ทับด้วย 0) */
function calcLine(l: EditorLine, g: GroupInfo | undefined): number | null {
  // กฎคำนวณกลาง (lib/bom-calc) — ใช้ร่วมกับเครื่องคิดเลขผ้า /fabric-calc
  return fabricQty({
    calc_method:   g?.calc_method ?? "manual",
    divisor:       g?.divisor,
    waste_percent: l.waste_percent,
    pieces:        l.pieces,
    cut_width:     l.cut_width,
    cut_length:    l.cut_length,
    face_width_cm: l.face_width_cm,
    sheet_width: l.sheet_width || null, sheet_length: l.sheet_length || null,
    supply_form: l.supply_form ?? null,
    area_cm2: lineShapeArea(l.shape),   // วาดแบบ "คิดจากพื้นที่จริง" = ใช้พื้นที่รูปจริงแทนกรอบ
  });
}

const inputCls = "w-full h-9 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-400";

// dropdown ลอยผ่าน portal — ไม่โดนตาราง scroll บัง + เด้งขึ้นบนเมื่อพื้นที่ล่างไม่พอ
function FloatingPanel({ anchorRef, open, children, minWidth = 340 }: { anchorRef: RefObject<HTMLDivElement | null>; open: boolean; children: ReactNode; minWidth?: number }) {
  const [style, setStyle] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open || !anchorRef.current) { setStyle(null); return; }
    const r = anchorRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < 300 && r.top > spaceBelow;
    const width = Math.min(Math.max(r.width, minWidth), window.innerWidth - 16);
    setStyle({
      position: "fixed",
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      width,
      zIndex: 60,
      ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  }, [open, anchorRef, minWidth]);
  if (!open || !style) return null;
  return createPortal(<div style={style} onMouseDown={(e) => e.stopPropagation()}>{children}</div>, document.body);
}
const thumbUrl = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}`;
function Thumb({ k, size = 22 }: { k: string | null; size?: number }) {
  if (!k) return <span className="inline-block rounded bg-slate-100 shrink-0" style={{ width: size, height: size }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(k)} alt="" loading="lazy" className="rounded object-cover bg-slate-50 shrink-0" style={{ width: size, height: size }} />;
}

// recently used (วัตถุดิบที่เลือกล่าสุด) — ใช้ของกลาง lib/recent-picks (แชร์กับ MaterialPicker)
const loadRecentMat = () => loadRecent<BomComponent>(RECENT_KEYS.materials);

// หมายเหตุ: เลือก SKU เดี่ยว ใช้ของกลาง `SkuPicker` จาก @/components/pickers เท่านั้น
// (ของเดิมที่นี่เป็น one-off /api/admin/picker ไม่มีรูป/ราคา/โหลดเพิ่ม — ลบทิ้งแล้ว)

// ComponentPicker / MaterialSearchModal ย้ายไปของกลาง @/components/material-picker — re-export ให้ของเดิมที่ import จากไฟล์นี้ยังใช้ได้
export { ComponentPicker };

// patch สำหรับ "เปลี่ยนวัตถุดิบทั้งกลุ่ม" (คงบล็อก/กว้าง/ยาว/จำนวนเดิม เปลี่ยนแค่ตัววัตถุดิบ)
function replacePatch(c: BomComponent): Partial<EditorLine> {
  return {
    component_id: c.id, component_sku: c.code, component_name: c.name, image_key: c.image_key ?? null,
    material_group_id: c.material_group_id, material_type: c.material_type ?? "",
    face_width_cm: c.fabric_width_cm ?? 0, waste_percent: c.loss_percent ?? 0,
    sheet_width: c.sheet_width_cm ?? 0, sheet_length: c.sheet_length_cm ?? 0,
    supply_form: c.supply_form ?? null,
    uom: c.uom_name ?? "", uom_id: c.uom_id ?? null,
    sku_live: null, sku_missing: false, sku_ack: null,   // เลือกตัวใหม่ = ค่าล่าสุดของ SKU แล้ว ไม่ต้องเตือน
  };
}
// ปุ่มเปลี่ยนวัตถุดิบทั้งกลุ่ม (โผล่ที่หัวกลุ่มเมื่อจัดกลุ่มตามวัตถุดิบ)
function GroupReplacePicker({ onPick }: { onPick: (c: BomComponent) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-[11px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 hover:bg-blue-100">🔁 {t("เปลี่ยนทั้งกลุ่ม", "Replace whole group")}</button>;
  return <span className="inline-block w-64 align-middle"><ComponentPicker sku="" name="" placeholder={t("เลือกวัตถุดิบใหม่...", "Pick the new material...")} onPick={(c) => { onPick(c); setOpen(false); }} /></span>;
}

// เพิ่มวัตถุดิบจาก "รายการที่มีในสูตรนี้แล้ว" — dropdown สั้น ๆ (⭐ ใช้ล่าสุดบนสุด) ไว้เพิ่มซ้ำง่าย
function QuickAddFromBomPicker({ lines, onPick }: { lines: EditorLine[]; onPick: (c: BomComponent) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f);
  }, []);
  const items = useMemo(() => {
    const seen = new Set<string>();
    const distinct: BomComponent[] = [];
    for (const l of lines) {
      const key = l.component_id || l.component_sku;
      if (!key || !l.component_sku || seen.has(key)) continue;
      seen.add(key);
      distinct.push({
        id: l.component_id ?? "", code: l.component_sku, name: l.component_name,
        material_group_id: l.material_group_id, material_type: l.material_type,
        standard_price: null,
        loss_percent: l.waste_percent, fabric_width_cm: l.face_width_cm,
        uom_id: l.uom_id, uom_name: l.uom, image_key: l.image_key ?? null,
      });
    }
    const recentIds = loadRecentMat().map((r) => r.id);
    return distinct.sort((a, b) => {
      const ia = recentIds.indexOf(a.id); const ib = recentIds.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }, [lines, open]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={boxRef} className="relative inline-block">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="text-sm text-emerald-600 hover:text-emerald-800 font-medium">＋ {t("เพิ่มจากที่มีใน BOM", "Add from this BOM")}</button>
      {open && (
        <div className="absolute bottom-full mb-1 left-0 z-30 w-[380px] max-w-[90vw] bg-white border border-slate-200 rounded-lg shadow-lg">
          <div className="px-3 py-1.5 text-[11px] text-slate-400 border-b border-slate-100">{t(`วัตถุดิบในสูตรนี้ (${items.length}) · ⭐ ใช้ล่าสุดบนสุด`, `Materials in this BOM (${items.length}) · ⭐ recent first`)}</div>
          <div className="max-h-72 overflow-auto py-1">
            {items.length === 0 && <div className="px-3 py-2 text-xs text-slate-400">{t("ยังไม่มีวัตถุดิบในสูตร", "No materials in this BOM yet")}</div>}
            {items.map((c) => (
              <button key={c.id || c.code} type="button" onClick={() => { onPick(c); setOpen(false); }}
                className="w-full px-3 py-1.5 text-left hover:bg-emerald-50 flex items-center gap-2">
                <Thumb k={c.image_key ?? null} size={24} />
                <code className="text-xs text-slate-500 shrink-0">{c.code}</code>
                <span className="text-sm text-slate-700 truncate">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// CutBlockPicker — เลือกบล็อกตัด (/api/bom/cutting-blocks)
// ============================================================
function CutBlockPicker({ code, disabled, width, length, onPick }: { code: string; disabled?: boolean; width: number; length: number; onPick: (b: CuttingBlock) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<CuttingBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [cCode, setCCode] = useState("");
  const [cW, setCW] = useState(0);
  const [cL, setCL] = useState(0);
  const [editId, setEditId] = useState<string | null>(null);   // ✏️ กำลังแก้บล็อกที่สร้างเอง (ใช้ช่องชุดเดียวกับ "เพิ่มบล็อกใหม่")
  const [delAsk, setDelAsk] = useState<string | null>(null);   // 🗑 ถามยืนยันในแถว
  const [msg, setMsg] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // เปิดตัวเลือก → เติมกว้าง/ยาวจากบรรทัดให้ (กดสร้างได้เลย)
  useEffect(() => { if (open) { setCCode(""); setCW(width); setCL(length); setEditId(null); setDelAsk(null); setMsg(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveBlockEdit = async () => {
    const c = cCode.trim();
    if (!editId || !c || !(cW > 0) || !(cL > 0)) return;
    setCreating(true); setMsg(null);
    try {
      const res = await apiFetch("/api/bom/cutting-blocks", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editId, code: c, width: cW, length: cL }) });
      const j = await res.json();
      if (j.error) { setMsg(j.error); return; }
      setEditId(null); setCCode(""); setMsg(t("แก้บล็อกแล้ว", "Block updated"));
      await load(search);
    } finally { setCreating(false); }
  };
  const archiveBlock = async (id: string) => {
    setCreating(true); setMsg(null);
    try {
      const res = await apiFetch(`/api/bom/cutting-blocks?id=${id}`, { method: "DELETE" });
      const j = await res.json();
      if (j.error) { setMsg(j.error); return; }
      setDelAsk(null); setMsg(j.data?.used ? t(`เลิกใช้บล็อกแล้ว (สูตรเดิม ${j.data.used} บรรทัดที่ใช้อยู่ไม่กระทบ)`, `Block retired (${j.data.used} existing lines keep it)`) : t("เลิกใช้บล็อกแล้ว", "Block retired"));
      await load(search);
    } finally { setCreating(false); }
  };

  const createBlock = async () => {
    const code = cCode.trim();
    if (!code || !(cW > 0) || !(cL > 0)) return;
    setCreating(true);
    try {
      const res = await apiFetch("/api/bom/cutting-blocks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, width: cW, length: cL }) });
      const j = await res.json();
      if (j.data) { onPick(j.data as CuttingBlock); setOpen(false); }
      else if (j.error) setMsg(j.error);
    } finally { setCreating(false); }
  };
  const load = useCallback(async (q: string) => {
    setLoading(true);
    try { const res = await apiFetch(`/api/bom/cutting-blocks${q ? `?search=${encodeURIComponent(q)}` : ""}`); const json = await res.json(); setOptions((json.data ?? []) as CuttingBlock[]); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (!open) return; const t = setTimeout(() => load(search), 250); return () => clearTimeout(t); }, [open, search, load]);
  useEffect(() => { const f = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f); }, []);
  return (
    <div ref={boxRef} className="relative">
      <button type="button" disabled={disabled} onClick={() => { setOpen((o) => !o); setSearch(""); }}
        className="w-full h-9 px-2 text-left text-sm border border-slate-200 rounded-lg hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 truncate disabled:bg-slate-50 disabled:text-slate-300">
        {code ? <code className="text-xs text-slate-700">{code}</code> : <span className="text-slate-400">{t("— เลือกบล็อก —", "— Pick block —")}</span>}
      </button>
      <FloatingPanel anchorRef={boxRef} open={open}>
        <div className="bg-white border border-slate-200 rounded-lg shadow-xl">
          <div className="p-2 border-b border-slate-100">
            <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ค้นหารหัสบล็อก เช่น A-4-18...", "Search block code, e.g. A-4-18...")} className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="max-h-64 overflow-auto py-1">
            {loading && <div className="px-3 py-2 text-xs text-slate-400">{t("กำลังค้นหา...", "Searching...")}</div>}
            {!loading && options.length === 0 && <div className="px-3 py-2 text-xs text-slate-400">{t("ไม่พบบล็อก", "No blocks found")}</div>}
            {options.map((b) => delAsk === b.id ? (
              <div key={b.id} className="px-3 py-1.5 bg-rose-50/60 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600 truncate">{t("เลิกใช้บล็อก", "Retire block")} <code>{b.code}</code>?</span>
                <span className="flex items-center gap-1 shrink-0">
                  <button type="button" disabled={creating} onClick={() => void archiveBlock(b.id)} className="h-6 px-2 text-[11px] rounded bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50">{t("ยืนยัน", "Confirm")}</button>
                  <button type="button" onClick={() => setDelAsk(null)} className="h-6 px-2 text-[11px] rounded border border-slate-200 bg-white text-slate-500">{t("ไม่", "No")}</button>
                </span>
              </div>
            ) : (
              <div key={b.id} className={`flex items-center hover:bg-blue-50 ${editId === b.id ? "bg-blue-50" : ""}`}>
                <button type="button" onClick={() => { onPick(b); setOpen(false); }}
                  className="flex-1 min-w-0 px-3 py-1.5 text-left flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 min-w-0">
                    <code className="text-xs text-slate-700 shrink-0">{b.code}</code>
                    <span className="text-[11px] text-slate-400 truncate">{b.type}</span>
                    {b.source === "manual" && <span className="text-[9px] px-1 rounded bg-blue-50 text-blue-600 shrink-0">{t("ใหม่", "New")}</span>}
                  </span>
                  <span className="text-xs text-slate-500 shrink-0 tabular-nums">{b.width}×{b.length}</span>
                </button>
                {/* แก้/เลิกใช้ ได้เฉพาะบล็อกที่สร้างเอง (ของ Odoo เป็นสำเนา) */}
                {b.source === "manual" && (
                  <span className="flex items-center gap-1 pr-2 shrink-0">
                    <button type="button" title={t("แก้บล็อกนี้", "Edit this block")} onClick={() => { setEditId(b.id); setCCode(b.code); setCW(Number(b.width) || 0); setCL(Number(b.length) || 0); setMsg(null); }} className="text-slate-300 hover:text-blue-600 text-xs">✏️</button>
                    <button type="button" title={t("เลิกใช้บล็อกนี้", "Retire this block")} onClick={() => setDelAsk(b.id)} className="text-slate-300 hover:text-rose-600 text-xs">🗑</button>
                  </span>
                )}
              </div>
            ))}
          </div>
          {/* เพิ่มบล็อกใหม่ — จากขนาดในบรรทัด หรือกรอกเอง */}
          <div className="border-t border-slate-100 p-2 space-y-1.5">
            <div className="text-[10px] font-medium text-slate-400">{editId ? t("✏️ แก้บล็อกที่สร้างเอง", "✏️ Edit custom block") : t("เพิ่มบล็อกใหม่", "New block")}</div>
            {msg && <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1">{msg}</div>}
            <div className="flex items-center gap-1">
              <input value={cCode} onChange={(e) => setCCode(e.target.value)} placeholder={t("รหัสบล็อก เช่น A-4-18", "Block code, e.g. A-4-18")}
                className="flex-1 h-8 px-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <input type="number" min={0} step="any" value={cW || ""} onChange={(e) => setCW(Number(e.target.value))} placeholder={t("กว้าง", "W")}
                className="w-14 h-8 px-1.5 text-xs text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <span className="text-slate-300 text-xs">×</span>
              <input type="number" min={0} step="any" value={cL || ""} onChange={(e) => setCL(Number(e.target.value))} placeholder={t("ยาว", "L")}
                className="w-14 h-8 px-1.5 text-xs text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="flex items-center gap-1">
              {width > 0 && length > 0 && (
                <button type="button" onClick={() => { setCW(width); setCL(length); }} title={t("ดึงกว้าง/ยาวจากบรรทัด", "Use the line's width/length")}
                  className="h-7 px-2 text-[11px] rounded bg-slate-100 text-slate-600 hover:bg-slate-200 whitespace-nowrap">↧ {t("ใช้ขนาดในบรรทัด", "Use line size")} ({width}×{length})</button>
              )}
              {editId ? (
                <>
                  <button type="button" disabled={creating || !cCode.trim() || !(cW > 0) || !(cL > 0)} onClick={() => void saveBlockEdit()}
                    className="flex-1 h-7 px-2 text-[11px] rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                    {creating ? t("กำลังบันทึก…", "Saving…") : t("บันทึกการแก้ไข", "Save changes")}
                  </button>
                  <button type="button" onClick={() => { setEditId(null); setCCode(""); setCW(width); setCL(length); }}
                    className="h-7 px-2 text-[11px] rounded border border-slate-200 text-slate-500 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
                </>
              ) : (
                <button type="button" disabled={creating || !cCode.trim() || !(cW > 0) || !(cL > 0)} onClick={createBlock}
                  className="flex-1 h-7 px-2 text-[11px] rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                  {creating ? t("กำลังสร้าง…", "Creating…") : t("＋ สร้างบล็อก", "＋ Create block")}
                </button>
              )}
            </div>
          </div>
        </div>
      </FloatingPanel>
    </div>
  );
}

// ตัวช่วย "สูตร" ค่าต่อไซส์ — ฐาน(ซม.) + เพิ่ม/ไซส์ (กรอกเป็นนิ้วได้ ระบบ ×2.54 → ซม.) → เติมทุกไซส์
// default: ฐาน = ค่าไซส์เล็กสุดของบรรทัด · /ไซส์ = +4 นิ้ว (= 10.16 ซม.)
const IN_TO_CM = 2.54;
function SizeFormula({ base0, onApply }: { base0?: number; onApply: (base: number, step: number) => void }) {
  const t = useT();
  const round4 = (n: number) => Math.round(n * 10000) / 10000;
  const [base, setBase] = useState(base0 != null && base0 > 0 ? String(base0) : "");
  const [unit, setUnit] = useState<"in" | "cm">("in");   // /ไซส์ คิดเป็นนิ้วก่อน (ตามมาตรฐานเข็มขัด)
  const [step, setStep] = useState("4");                  // default +4 นิ้ว = 10.16 ซม.
  const stepCm = unit === "in" ? round4((Number(step) || 0) * IN_TO_CM) : (Number(step) || 0);
  const apply = () => { if (base.trim() === "") return; onApply(Number(base) || 0, stepCm); };
  return (
    <div className="flex items-center gap-0.5">
      <input type="number" step="any" value={base} onChange={(e) => setBase(e.target.value)} title={t("ค่าที่ไซส์เล็กสุด (ซม.)", "Value at the smallest size (cm)")} placeholder={t("ฐาน", "Base")}
        className="w-12 h-7 px-1 text-right border border-slate-200 rounded text-[11px] focus:outline-none focus:ring-1 focus:ring-indigo-400" />
      <span className="text-slate-300 text-[10px]">+</span>
      <input type="number" step="any" value={step} onChange={(e) => setStep(e.target.value)} title={t("เพิ่ม/ลด ต่อ 1 ไซส์", "Change per size")} placeholder={t("/ไซส์", "/size")}
        className="w-12 h-7 px-1 text-right border border-slate-200 rounded text-[11px] focus:outline-none focus:ring-1 focus:ring-indigo-400" />
      <button type="button" onClick={() => setUnit((u) => (u === "in" ? "cm" : "in"))}
        title={unit === "in" ? t(`กำลังคิดเป็นนิ้ว (×2.54 → ${round4(stepCm)} ซม.) — กดสลับเป็น ซม.`, `Inches (×2.54 → ${round4(stepCm)} cm) — tap for cm`) : t("กำลังคิดเป็น ซม. — กดสลับเป็นนิ้ว", "Centimeters — tap for inches")}
        className="h-7 w-9 text-[10px] border border-slate-200 rounded text-slate-500 hover:bg-slate-50">{unit === "in" ? t("นิ้ว", "in") : t("ซม.", "cm")}</button>
      <button type="button" onClick={apply} title={t(`เติมทุกไซส์: ฐาน + ลำดับ × ${round4(stepCm)} ซม.`, `Fill all sizes: base + index × ${round4(stepCm)} cm`)} className="h-7 px-1.5 text-[11px] bg-indigo-50 text-indigo-700 rounded hover:bg-indigo-100">{t("เติม", "Fill")}</button>
    </div>
  );
}

// ============================================================
// BomLineEditor
// ============================================================
export function BomLineEditor({
  lines, onChange, readonly, sizes = [], allowFreeText = false, skuCode = null,
}: {
  lines: EditorLine[]; onChange: (lines: EditorLine[]) => void; readonly?: boolean; sizes?: string[];
  /** SKU สินค้าของสูตรนี้ — กระดานวาดชิ้นใช้เรียงตั๋วงาน Pattern ของ SKU เดียวกันขึ้นก่อน */ skuCode?: string | null;
  /** เปิดปุ่ม "✏️ พิมพ์ชื่อเอง" — ใช้เฉพาะหน้า "ขอแก้สูตร" (คนหน้างานไม่รู้รหัส)
   *  ห้ามเปิดในหน้า /master/bom ของจริง ไม่งั้นสูตรจริงจะมีบรรทัดที่ระบบคำนวณต่อไม่ได้ */
  allowFreeText?: boolean;
}) {
  const toast = useToast();
  const t = useT();
  const { lang, setLang } = useLang();
  const typeLbl = (name: string | null | undefined) => bomTypeLabel(name, lang);
  const [groups, setGroups] = useState<MaterialGroup[]>([]);
  const [uoms, setUoms] = useState<{ id: string; name: string; disp: string }[]>([]);
  // ป๊อป "รายละเอียดวัตถุดิบ" — เก็บเป็น key แล้วหาแถวจริงจาก lines ทุกครั้ง
  // (ถ้าเก็บทั้งแถวไว้ ค่าที่แก้ในป๊อปจะไม่อัปเดตตาม เพราะเป็นสำเนาแช่แข็ง)
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [view, setView] = useState<"basic" | "pro">("basic");   // มุมมองตาราง: BASIC (ย่อ, ค่าเริ่มต้น) / PRO (เต็ม)
  const [editFace, setEditFace] = useState<Set<string>>(new Set());
  const [editUom, setEditUom] = useState<Set<string>>(new Set());
  useEffect(() => {
    apiFetch("/api/bom/material-groups").then((r) => r.json()).then((j) => setGroups((j.data ?? []) as MaterialGroup[])).catch(() => {});
    // หน่วยที่ยังใช้ (ไม่เอาตัวที่รวมแล้ว) · โชว์ "หลา · Yard" แต่เก็บชื่อหลัก (name) ลงบรรทัดเหมือนเดิม
    apiFetch("/api/admin/picker?table=uoms&label=name&secondary=display_name&limit=100").then((r) => r.json())
      .then((j) => setUoms(((j.data ?? []) as { id: string; label: string; secondary?: string }[]).map((o) => ({ id: o.id, name: o.label, disp: o.secondary || o.label })))).catch(() => {});
  }, []);
  const toggleSet = (set: Set<string>, key: string, on: boolean) => { const n = new Set(set); if (on) n.add(key); else n.delete(key); return n; };
  const uomLbl = (name: string | null | undefined) => bomUomLabel(name, lang, uoms.find((o) => o.name === name)?.disp);
  const slotLbl = (code: string | null | undefined) => { const s = SLOT_ROLES.find((x) => x[0] === code); return s ? (lang === "en" ? SLOT_EN[s[0]] ?? s[1] : s[1]) : null; };
  const dimLbl = (d: string) => (lang === "en" ? SIZE_DIM_EN[d] : SIZE_DIMS.find((x) => x[0] === d)?.[1]) ?? d;

  // ───── โหมดของตาราง: ตาราง ↔ วาดชิ้น (กระดานกลาง PatternStudio) — ไม่จำข้ามครั้ง (เปิดมาเป็นตารางเสมอ) ─────
  const [mode, setMode] = useState<"table" | "draw">("table");
  const modeRef = useRef(mode); modeRef.current = mode;
  const [cartOpen, setCartOpen] = useState(false);

  // ---- undo / redo (เฉพาะตารางวัตถุดิบ) ----
  const [undoStack, setUndoStack] = useState<EditorLine[][]>([]);
  const [redoStack, setRedoStack] = useState<EditorLine[][]>([]);
  const undo = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [lines, ...r].slice(0, 50));
    setUndoStack((u) => u.slice(0, -1));
    onChange(prev);
  };
  const redo = () => {
    if (!redoStack.length) return;
    const next = redoStack[0];
    setUndoStack((u) => [...u, lines].slice(-50));
    setRedoStack((r) => r.slice(1));
    onChange(next);
  };
  const undoRef = useRef(undo); undoRef.current = undo;
  const redoRef = useRef(redo); redoRef.current = redo;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return; // ไม่แย่ง undo ของช่องพิมพ์
      if (modeRef.current === "draw") return;                         // โหมดวาดชิ้น: Ctrl+Z เป็นของกระดาน
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z") { e.preventDefault(); if (e.shiftKey) redoRef.current(); else undoRef.current(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // กฎคำนวณของชนิด (จากตาราง material_groups)
  const groupOf = (name: string): GroupInfo | undefined => {
    const g = groups.find((x) => x.name === name);
    return g ? { calc_method: g.calc_method, divisor: g.divisor ?? 90 } : undefined;
  };
  const methodOf  = (l: EditorLine) => groupOf(l.material_type)?.calc_method ?? "manual";
  const lineCalc  = (l: EditorLine) => calcLine(l, groupOf(l.material_type));   // calcLine ส่ง sheet_width/length ต่อให้แล้ว
  // "คิดจากพื้นที่" = ผ้าม้วน (area_face) · หนัง (area_100) · ผ้า/ของที่ขายเป็นผืน (area_sheet) — ทั้งสามต้องกรอกกว้าง×ยาว×ชิ้น เหมือนกัน
  // ต่างกันแค่ตัวหาร (หน้ากว้าง / 100 / พื้นที่ผืนเต็ม) — เจ้าของสั่ง 2026-10-08: "ผ้า (ชิ้น)" ต้องใส่กว้าง-ยาวได้
  const isArea    = (l: EditorLine) => { const m = methodOf(l); return m === "area_face" || m === "area_100" || m === "area_sheet"; };
  const isAreaRef = useRef(isArea); isAreaRef.current = isArea;
  const usesWidth  = (l: EditorLine) => isArea(l);
  const usesLength = (l: EditorLine) => isArea(l) || methodOf(l) === "length";
  // กลุ่มผ้า (ม้วน/ผืน) — ผ้า, PU, ตัวเสริม, ลายพิมพ์, ผ้า (ชิ้น): ของชิ้นเดียวกันอาจมาเป็นม้วนหรือเป็นผืนก็ได้ ต่างกันแค่วิธีคิด
  const isFabric   = (l: EditorLine) => { const m = methodOf(l); return m === "area_face" || m === "area_sheet"; };
  // "มาเป็น" ที่ใช้จริง: ระบุเอง > มีหน้ากว้าง = ม้วน > มีแค่ขนาดผืน = ผืน > ตามกลุ่ม (กฎกลาง lib/bom-calc)
  const formOf     = (l: EditorLine) => resolveSupplyForm({ calc_method: methodOf(l), supply_form: l.supply_form ?? null, face_width_cm: l.face_width_cm, sheet_width: l.sheet_width, sheet_length: l.sheet_length });
  const usesFace   = (l: EditorLine) => formOf(l) === "roll";
  // ผ้า/ของที่ขายเป็น "ผืน/ชิ้น" — ปริมาณ = พื้นที่ที่ตัด ÷ พื้นที่ผืนเต็ม (ต้องรู้ขนาดผืน)
  const usesSheet  = (l: EditorLine) => formOf(l) === "sheet";
  const needSheet  = (l: EditorLine) => usesSheet(l) && (l.cut_width > 0 || l.cut_length > 0) && !(l.sheet_width > 0 && l.sheet_length > 0);
  const showStatus = (l: EditorLine) => isArea(l);
  const needFace   = (l: EditorLine) => usesFace(l) && (l.cut_width > 0 || l.cut_length > 0) && !l.face_width_cm;

  // คิดปริมาณใหม่ทุกครั้งที่แก้ (เว้นกลุ่ม manual ที่พิมพ์เอง) · หน่วยตาม "มาเป็น": ผืน → ผืน/แผ่น · กลับเป็นม้วน → หลา
  const recalc = (l: EditorLine): EditorLine => {
    const c = lineCalc(l);
    const f = formOf(l);
    let uom = l.uom;
    if (f === "sheet") uom = sheetUnitFor(l.material_type);
    else if (f === "roll" && (l.uom === "ผืน" || l.uom === "แผ่น")) uom = "หลา";
    const next = uom !== l.uom ? { ...l, uom } : l;
    return c == null ? next : { ...next, qty: c };
  };
  // บรรทัดที่วาดไว้ แล้วมาแก้กว้าง/ยาวในตาราง → ยืดรูปทรงตาม (เหมือนตีราคาใน Design Sheet)
  const refit = (prev: EditorLine | undefined, next: EditorLine): EditorLine =>
    next.shape && prev && (prev.cut_width !== next.cut_width || prev.cut_length !== next.cut_length)
      ? { ...next, shape: refitLineShape(next.shape, next.cut_width || null, next.cut_length || null) ?? null } : next;
  // ทุกการเปลี่ยนผ่านตาราง → บันทึก undo + คิดปริมาณใหม่
  const handleGridChange = (rows: EditorLine[]) => {
    setUndoStack((u) => [...u, lines].slice(-50));
    setRedoStack([]);
    const before = new Map(lines.map((l) => [l.key, l]));
    onChange(rows.map((r) => recalc(refit(before.get(r.key), r))));
  };
  // แก้ทีละบรรทัด (ใช้จากป๊อปรายละเอียด) — ผ่านทางเดียวกับตาราง: undo ได้ + คิดปริมาณใหม่ให้
  const updateLine = (key: string, patch: Partial<EditorLine>) => {
    setUndoStack((u) => [...u, lines].slice(-50));
    setRedoStack([]);
    onChange(lines.map((x) => (x.key === key ? recalc(refit(x, { ...x, ...patch })) : x)));
  };

  // ───── ✏️ วาดชิ้น: บรรทัดคิดจากพื้นที่ (ผ้า/หนัง/PU…) ที่มีกว้าง×ยาว หรือวาดไว้แล้ว = ชิ้นบนกระดาน ─────
  //   1 ชิ้น × 1 วัสดุ = 1 บรรทัด · กว้าง×ยาว = ขนาดตัด (รวมเผื่อพับ) · ชิ้น = จำนวนชิ้น
  //   บรรทัดหนัง/ผ้าที่ยังไม่มีกว้าง×ยาว = "วัสดุรอวาด" — ใส่วัสดุนั้นให้ชิ้นที่วาด → บรรทัดเดิมได้ขนาด (ไม่สร้างซ้ำ)
  //   วัสดุบนกระดาน = วัตถุดิบในสูตรนี้ (เพิ่มวัตถุดิบใหม่ที่ตาราง แล้วกลับมาวาด) · ทั้งรอบวาด = ย้อนได้ 1 ครั้งด้วยปุ่มย้อนของตาราง
  type Board = { initial: EditorPiece[]; base: EditorLine[]; opened: Set<string>; waiting: Set<string>; basis: "box" | "area"; nonce: number; skipped: number };
  const [board, setBoard] = useState<Board | null>(null);
  const boardRef = useRef<Board | null>(null); boardRef.current = board;
  const matIdOf = (l: EditorLine): string | null => (l.component_id ? `sku:${l.component_id}` : l.component_sku ? `code:${l.component_sku}` : null);
  const matNameOf = (l: EditorLine) => [l.component_sku, l.component_name].filter(Boolean).join(" ");
  const boardMaterials = useMemo(() => {
    const out: { id: string; name: string; sub?: string | null }[] = [];
    for (const l of lines) {
      const id = matIdOf(l);
      if (!id || l.free_text || out.some((m) => m.id === id) || !(isAreaRef.current(l) || l.shape)) continue;
      out.push({ id, name: matNameOf(l), sub: typeLbl(l.material_type) || null });
    }
    return out;
  }, [lines, lang, groups]);   // eslint-disable-line react-hooks/exhaustive-deps
  const openBoard = () => {
    const hasSize = (l: EditorLine) => l.cut_width > 0 && l.cut_length > 0;
    const drawable = lines.filter((l) => !l.free_text && (!!l.shape || (isArea(l) && hasSize(l))));
    const waiting = lines.filter((l) => !l.free_text && !l.shape && isArea(l) && !hasSize(l) && !!matIdOf(l));
    const grp = new Map<string, EditorLine[]>();
    for (const l of drawable) { const g = l.shape?.pid ? `pid:${l.shape.pid}` : `row:${l.key}`; (grp.get(g) ?? grp.set(g, []).get(g)!).push(l); }
    const pidOf = (l: EditorLine) => `pc${l.key.replace(/[^\w-]/g, "").slice(-38)}`;
    const initial: EditorPiece[] = [...grp.values()].map((g) => {
      const l = g[0];
      const mats: PieceMat[] = [];
      for (const x of g) { const id = matIdOf(x); if (id && !mats.some((m) => m.id === id)) mats.push({ id, name: matNameOf(x) }); }
      if (l.shape) return { shape: l.shape.shape, holes: l.shape.holes, count: l.pieces || 1, allow: l.shape.allow, allowEdges: l.shape.allowEdges, foldEdges: l.shape.foldEdges, name: l.shape.name ?? l.piece_name ?? "", mats, pid: l.shape.pid ?? pidOf(l), at: l.shape.at, src: g.map((x) => x.key), grain: l.shape.grain ?? null, notches: l.shape.notches ?? [] };
      return { shape: { k: "rect", x: 0, y: 0, w: l.cut_width, h: l.cut_length }, count: l.pieces || 1, name: l.piece_name ?? "", mats, pid: pidOf(l), src: [l.key] };
    });
    setUndoStack((u) => [...u, lines].slice(-50)); setRedoStack([]);   // ทั้งรอบวาด = ย้อนได้ทีเดียว
    setBoard({ initial, base: lines, opened: new Set(drawable.map((l) => l.key)), waiting: new Set(waiting.map((l) => l.key)),
      basis: drawable.find((l) => l.shape)?.shape?.basis ?? "area", nonce: Date.now(), skipped: lines.length - drawable.length - waiting.length });
    setMode("draw");
  };
  const closeBoard = () => { setMode("table"); setBoard(null); };
  const applyBoard = useCallback((res: ShapeEditorResult) => {
    const b = boardRef.current; if (!b) return;
    const inPool = (l: EditorLine) => b.opened.has(l.key) || b.waiting.has(l.key);
    const used = new Set<string>();
    const bySrc = new Map<string, EditorLine[]>();   // บรรทัดเดิม → บรรทัดที่ได้ (แทนที่ตำแหน่งเดิม)
    const fresh: EditorLine[] = [];                  // ชิ้น/วัสดุใหม่ → ต่อท้ายกลุ่ม
    const r2c = (n: number) => Math.round(n * 100) / 100;
    for (const p of res.pieces) {
      const norm = normalizePiece(p.shape, p.holes, { grain: p.grain, notches: p.notches });
      const ls: LineShape = {
        v: 1, shape: norm.shape, basis: res.basis, pid: p.pid, at: p.at,
        ...(norm.holes.length ? { holes: norm.holes } : {}), ...(p.allow ? { allow: p.allow } : {}), ...(p.allowEdges ? { allowEdges: p.allowEdges } : {}), ...(p.foldEdges ? { foldEdges: p.foldEdges } : {}), ...(p.name ? { name: p.name } : {}),
        ...(norm.grain && norm.grain.length === 2 ? { grain: [norm.grain[0], norm.grain[1]] as NonNullable<LineShape["grain"]> } : {}),
        ...(norm.notches?.length ? { notches: norm.notches } : {}),
      };
      const w = r2c(p.geo.cutBox.w), h = r2c(p.geo.cutBox.h);
      const mids: (string | null)[] = p.mats.length ? p.mats.map((m) => m.id) : [null];
      for (const mid of mids) {
        const mine = (l: EditorLine) => l.shape?.pid === p.pid || p.src.includes(l.key);
        const free = (l: EditorLine) => !used.has(l.key) && inPool(l);
        let row = b.base.find((l) => free(l) && mine(l) && matIdOf(l) === mid)
          ?? (mid ? b.base.find((l) => free(l) && b.waiting.has(l.key) && matIdOf(l) === mid) : undefined);
        let src: string | null = null;
        if (row) { used.add(row.key); src = row.key; }
        else {
          const tpl = mid ? b.base.find((l) => matIdOf(l) === mid) : undefined;
          const base = emptyLine();
          row = { ...base, key: `pc_${p.pid}_${mid ?? "x"}`.slice(0, 90),
            ...(tpl ? { component_id: tpl.component_id, component_sku: tpl.component_sku, component_name: tpl.component_name, image_key: tpl.image_key,
              material_group_id: tpl.material_group_id, material_type: tpl.material_type, face_width_cm: tpl.face_width_cm, sheet_width: tpl.sheet_width, sheet_length: tpl.sheet_length,
              supply_form: tpl.supply_form ?? null, waste_percent: tpl.waste_percent, uom: tpl.uom, uom_id: tpl.uom_id, slot_code: tpl.slot_code, no_rotate: tpl.no_rotate } : {}) };
        }
        const sizeChanged = row.cut_width !== w || row.cut_length !== h;
        const next = recalc({ ...row, cut_width: w, cut_length: h, pieces: p.count, shape: ls,
          ...(p.name ? { piece_name: p.name } : {}), ...(sizeChanged && row.cut_block_code ? { cut_block_id: null, cut_block_code: "" } : {}) });
        if (src) (bySrc.get(src) ?? bySrc.set(src, []).get(src)!).push(next); else fresh.push(next);
      }
    }
    const out: EditorLine[] = [];
    let lastPool = -1;
    b.base.forEach((l) => {
      if (!inPool(l)) { out.push(l); return; }
      const got = bySrc.get(l.key);
      if (got) out.push(...got);
      else if (b.waiting.has(l.key)) out.push(l);   // วัสดุรอวาดที่ยังไม่ได้ใช้ = คงไว้
      // ชิ้นที่ลบออกจากกระดาน = บรรทัดนั้นหาย (ย้อนได้ด้วยปุ่มย้อน)
      lastPool = out.length;
    });
    out.splice(lastPool < 0 ? out.length : lastPool, 0, ...fresh);
    onChange(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChange, groups]);

  // ───── 🛒 ตะกร้าอะไหล่ (PartsCartModal แท็บ SKU) → ลงเป็นบรรทัด · ตัวเดิมที่มีอยู่ = บวกเข้าบรรทัดเดิม ─────
  const addFromCart = (sku: SkuCartEntry[]) => {
    if (!sku.length) return;
    let next = [...lines]; let merged = 0; let added = 0;
    for (const { c, qty } of sku) {
      const i = next.findIndex((l) => !l.free_text && !l.shape && ((l.component_id && l.component_id === c.id) || l.component_sku === c.code));
      if (i >= 0) {
        const l = next[i];
        const counted = (groupOf(l.material_type)?.calc_method ?? "manual") !== "manual";
        next[i] = recalc(counted ? { ...l, pieces: (Number(l.pieces) || 0) + qty } : { ...l, qty: (Number(l.qty) || 0) + qty });
        merged++;
      } else {
        const base = emptyLine();
        const l: EditorLine = { ...base, ...pickComponent(base, c), pieces: qty, qty };
        next = [...next, recalc(l)];
        added++;
      }
    }
    setUndoStack((u) => [...u, lines].slice(-50)); setRedoStack([]);
    onChange(next);
    toast.success(t(`ลงตาราง ${added} รายการใหม่${merged ? ` · บวกเข้าบรรทัดเดิม ${merged}` : ""} — ย้อนได้ (Ctrl+Z) · อย่าลืมกด "บันทึก"`, `Added ${added} new${merged ? ` · ${merged} merged into existing lines` : ""} — undo with Ctrl+Z · remember to Save`));
  };

  // ───── สาเหตุที่ "ปริมาณ" เป็น 0 (โชว์เป็นป้ายในแถว · เจ้าของเลือกแบบ C 2026-11-01) ─────
  // ปริมาณที่บันทึกไว้ = ค่าที่ต้นทุน/ใบสั่งผลิตใช้จริง แต่ช่อง "คำนวณ" คิดสดทุกครั้งที่เปิด (ดึงขนาดผืน/หน้ากว้างจาก SKU มาเติม)
  // → ถ้าใส่ข้อมูลที่ SKU ทีหลัง ช่องคำนวณมีค่า แต่ปริมาณยังเป็น 0 จนกว่าจะแก้อะไรสักอย่างในสูตร
  // เตือนเฉพาะ "เป็น 0" — ไม่เตือนแถวที่ต่างกันนิดหน่อย (สูตรเก่าจาก Odoo คิดเผื่อเสีย 25% ตอนนี้ 15% ต่างกัน ~8% เป็นพันแถว)
  type QtyIssue = { kind: "stale"; calc: number } | { kind: "missing"; what: string };
  const qtyIssue = (l: EditorLine): QtyIssue | null => {
    if (l.free_text || !l.component_sku || (Number(l.qty) || 0) > 0) return null;
    const c = lineCalc(l);
    if (c != null) return c > 0 ? { kind: "stale", calc: c } : null;
    const m = methodOf(l);
    if (m === "length") return l.cut_length ? null : { kind: "missing", what: t("ความยาว", "length") };
    if (!isArea(l)) return null;                    // manual = พิมพ์เอง ไม่ใช่ปัญหา
    if (!l.cut_width || !l.cut_length) return { kind: "missing", what: t("กว้าง×ยาว", "W×L") };
    // ยังไม่ได้ระบุ "มาเป็น" → ระบบเดาเป็นม้วนไว้ก่อน แต่ของจริงอาจเป็นผืน/แผ่น (เช่น กระดาษแข็ง 109×79)
    if (usesFace(l) && !l.face_width_cm) return { kind: "missing", what: l.supply_form ? t("หน้ากว้าง", "fabric width") : t("หน้ากว้าง/ผืน", "width/sheet size") };
    if (usesSheet(l)) return { kind: "missing", what: t("ขนาดผืน", "sheet size") };
    return null;
  };
  const staleKeys = lines.filter((l) => qtyIssue(l)?.kind === "stale").map((l) => l.key);
  const missingCount = lines.filter((l) => qtyIssue(l)?.kind === "missing").length;
  // คิดใหม่เฉพาะแถวที่ค้าง (ไม่แตะแถวอื่น) — ปริมาณ + หน่วยตาม "มาเป็น" · ย้อนได้ · ยังต้องกด "บันทึกสูตร"
  const applyCalc = (keys: string[]) => {
    if (!keys.length) return;
    const set = new Set(keys);
    setUndoStack((u) => [...u, lines].slice(-50));
    setRedoStack([]);
    onChange(lines.map((x) => (set.has(x.key) ? recalc(x) : x)));
    if (keys.length > 1) toast.success(t(`อัปเดตปริมาณ ${keys.length} แถวตามที่คำนวณแล้ว — อย่าลืมกด "บันทึกสูตร"`, `Updated qty on ${keys.length} rows — remember to Save`));
  };

  // เลือกวัตถุดิบ → autofill ชนิด/หน้ากว้าง/เผื่อเสีย
  const pickComponent = (l: EditorLine, c: BomComponent): Partial<EditorLine> => ({
    component_id: c.id, component_sku: c.code, component_name: c.name, image_key: c.image_key ?? null,
    material_group_id: c.material_group_id, material_type: c.material_type ?? "",
    face_width_cm: c.fabric_width_cm ?? l.face_width_cm,
    sheet_width: c.sheet_width_cm ?? l.sheet_width, sheet_length: c.sheet_length_cm ?? l.sheet_length,
    supply_form: c.supply_form ?? l.supply_form ?? null,
    waste_percent: c.loss_percent ?? l.waste_percent,
    uom: c.uom_name ?? l.uom, uom_id: c.uom_id ?? l.uom_id,
    sku_live: null, sku_missing: false, sku_ack: null,   // เลือกตัวใหม่ = ค่าล่าสุดของ SKU แล้ว ไม่ต้องเตือน
  });

  // เพิ่มวัตถุดิบใหม่จากปุ่ม "+ เพิ่มวัตถุดิบ" (เลือกจาก dropdown ได้เลย) → เพิ่มแถวที่ตั้งค่าครบ + คิดปริมาณ
  const addComponent = (c: BomComponent) => {
    const base = emptyLine();
    const line = recalc({ ...base, ...pickComponent(base, c) });
    setUndoStack((u) => [...u, lines].slice(-50));
    setRedoStack([]);
    onChange([...lines, line]);
  };

  // ───── Update BOM ตาม SKU: ดึงค่า "คุณสมบัติวัตถุดิบ" ล่าสุดจาก SKU มาทับบรรทัดในสูตร แล้วคิดปริมาณใหม่ ─────
  // ทับเฉพาะ มาเป็น/หน้ากว้าง/ขนาดผืน/%เผื่อเสีย/หน่วย/ชนิด (ค่าของวัตถุดิบ) · ไม่แตะ กว้าง×ยาว×ชิ้น/บล็อกตัด (ค่าของสูตร)
  // SKU ไม่มีค่า (ว่าง) = ไม่ลบค่าเดิมของบรรทัด · โชว์สรุปก่อนทับ · ย้อนได้ด้วย Ctrl+Z · ยังต้องกด "บันทึกสูตร" เหมือนเดิม
  type SyncChange = { field: keyof EditorLine; label: string; from: string; to: string; value: unknown };
  type SyncTarget = { key: string; code: string; name: string; changes: SyncChange[] };
  const [syncPreview, setSyncPreview] = useState<{ targets: SyncTarget[]; same: number; unresolved: number; scope: string } | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const formLabel = (f: unknown) => (f === "roll" ? t("ม้วน", "Roll") : f === "sheet" ? t("ผืน", "Sheet") : t("อัตโนมัติ", "Auto"));
  const prepareSync = async (targets: EditorLine[], scope: string) => {
    const usable = targets.filter((l) => !l.free_text && (l.component_id || l.component_sku));
    if (!usable.length) { toast.error(t("ไม่มีบรรทัดที่ผูกกับ SKU ให้ดึงค่า", "No lines linked to an SKU")); return; }
    setSyncBusy(true);
    try {
      // หา sku id ให้ครบ (บรรทัดเก่าบางแถวมีแต่รหัส)
      const idOf = new Map<string, string>();
      for (const l of usable) { const id = await resolveSkuId(l); if (id) idOf.set(l.key, id); }
      const ids = [...new Set(idOf.values())];
      if (!ids.length) { toast.error(noSkuMsg); return; }
      const res = await apiFetch(`/api/bom/components?ids=${ids.join(",")}`); const j = await res.json();
      const masters = new Map(((j.data ?? []) as BomComponent[]).map((c) => [c.id, c]));
      const out: SyncTarget[] = []; let same = 0; let unresolved = 0;
      for (const l of usable) {
        const id = idOf.get(l.key); const m = id ? masters.get(id) : undefined;
        if (!m) { unresolved++; continue; }
        const ch: SyncChange[] = [];
        const num = (a: number, b: number | null | undefined, field: keyof EditorLine, label: string, unit = "") => { if (b != null && Number(b) !== Number(a)) ch.push({ field, label, from: a ? `${a}${unit}` : "—", to: `${b}${unit}`, value: Number(b) }); };
        const cm = t(" ซม.", " cm");
        num(l.face_width_cm, m.fabric_width_cm, "face_width_cm", t("หน้ากว้าง", "Fabric width"), cm);
        num(l.sheet_width, m.sheet_width_cm, "sheet_width", t("ผืนกว้าง", "Sheet W"), cm);
        num(l.sheet_length, m.sheet_length_cm, "sheet_length", t("ผืนยาว", "Sheet L"), cm);
        num(l.waste_percent, m.loss_percent, "waste_percent", t("% เผื่อเสีย", "Waste %"), "%");
        if (m.supply_form != null && (l.supply_form ?? null) !== m.supply_form) ch.push({ field: "supply_form", label: t("มาเป็น", "Comes as"), from: formLabel(l.supply_form ?? null), to: formLabel(m.supply_form), value: m.supply_form });
        if (m.uom_id && m.uom_id !== l.uom_id) ch.push({ field: "uom_id", label: t("หน่วย", "Unit"), from: l.uom || "—", to: m.uom_name ?? "", value: m.uom_id });
        if (m.material_group_id && m.material_group_id !== l.material_group_id) ch.push({ field: "material_group_id", label: t("ชนิด", "Type"), from: l.material_type || "—", to: m.material_type ?? "", value: m.material_group_id });
        if (ch.length) out.push({ key: l.key, code: l.component_sku, name: l.component_name, changes: ch }); else same++;
      }
      if (!out.length) { toast.success(t(`ทุกบรรทัด${scope ? ` (${scope})` : ""}ตรงกับค่าใน SKU อยู่แล้ว — ไม่มีอะไรต้องอัปเดต`, `All lines${scope ? ` (${scope})` : ""} already match the SKU — nothing to update`)); return; }
      setSyncPreview({ targets: out, same, unresolved, scope });
    } catch (e) { toast.error(t("ดึงค่าจาก SKU ไม่สำเร็จ: ", "Couldn't read the SKU: ") + (e instanceof Error ? e.message : "network")); }
    finally { setSyncBusy(false); }
  };
  const applySync = () => {
    if (!syncPreview) return;
    const byKey = new Map(syncPreview.targets.map((t) => [t.key, t]));
    setUndoStack((u) => [...u, lines].slice(-50)); setRedoStack([]);
    onChange(lines.map((l) => {
      const t = byKey.get(l.key); if (!t) return l;
      const patch: Partial<EditorLine> = {};
      for (const c of t.changes) {
        if (c.field === "uom_id") { patch.uom_id = c.value as string; patch.uom = c.to; }
        else if (c.field === "material_group_id") { patch.material_group_id = c.value as string; patch.material_type = c.to; }
        else (patch as Record<string, unknown>)[c.field as string] = c.value;
      }
      return recalc({ ...l, ...patch });
    }));
    toast.success(t(`อัปเดต ${syncPreview.targets.length} บรรทัดตามค่า SKU แล้ว — อย่าลืมกด "บันทึกสูตร"`, `Updated ${syncPreview.targets.length} lines from the SKU — remember to Save`));
    setSyncPreview(null);
  };
  // ───── 🔗 สูตรตาม SKU: ป้าย "SKU เปลี่ยน" ต่อบรรทัด + ปุ่ม อัปเดต / คงค่าสูตร (lib/bom-sku-drift · เจ้าของเลือก 2026-12-03) ─────
  // ค่าที่กระทบการคำนวณไม่ทับเงียบ ๆ · อัปเดต = ทับค่าของ SKU แล้วคิดปริมาณใหม่ · คงค่าสูตร = จำค่า SKU ตอนนี้ ไม่เตือนซ้ำจนกว่า SKU เปลี่ยนอีก
  // ย้อนได้ (ปุ่มย้อนกลับในแจ้งผล + Ctrl+Z) · ยังต้องกด "บันทึกสูตร" · ประวัติจดตอนบันทึก
  const driftOf = (l: EditorLine) => (l.free_text ? [] : skuDrift(l, l.sku_live, lang));
  const driftKeys = lines.filter((l) => driftOf(l).length > 0).map((l) => l.key);
  const orphanCount = lines.filter((l) => l.sku_missing && !l.free_text && !!l.component_sku).length;
  const applyDrift = (keys: string[], mode: "update" | "keep") => {
    const set = new Set(keys); const prev = lines; let n = 0;
    const next = lines.map((l) => {
      if (!set.has(l.key) || !l.sku_live) return l;
      const d = driftOf(l); if (!d.length) return l;
      n++;
      if (mode === "keep") return { ...l, sku_ack: ackFrom(l.sku_live, l.sku_ack) };
      const patch: Partial<EditorLine> = {};
      for (const c of d) {
        if (c.field === "uom") { patch.uom = String(c.value); if (l.sku_live.uom_id) patch.uom_id = l.sku_live.uom_id; }
        else if (c.field === "supply_form") patch.supply_form = c.value as SupplyForm;
        else patch[c.field] = Number(c.value);
      }
      return recalc({ ...l, ...patch });
    });
    if (!n) return;
    setUndoStack((u) => [...u, prev].slice(-50)); setRedoStack([]);
    onChange(next);
    toast.undo(mode === "update"
      ? t(`อัปเดตตาม SKU ${n} บรรทัด — อย่าลืมกด "บันทึกสูตร"`, `Updated ${n} line(s) from the SKU — remember to Save`)
      : t(`คงค่าสูตรไว้ ${n} บรรทัด (ไม่เตือนจนกว่า SKU เปลี่ยนอีก) — อย่าลืมกด "บันทึกสูตร"`, `Kept the BOM values on ${n} line(s) — remember to Save`),
      () => onChange(prev), { ms: 8000 });
  };
  const driftNote = (l: EditorLine) => {
    if (l.free_text) return null;
    if (l.sku_missing && l.component_sku) return (
      <div className="mt-1 flex items-center gap-1 text-[11px] text-rose-700">
        <Icon value="i:alert-triangle" className="text-[12px] shrink-0" />
        <span>{t("ไม่พบรหัสนี้ใน SKU แล้ว — กดช่องวัตถุดิบเพื่อเลือก SKU ใหม่", "This code is no longer an SKU — pick the new SKU in the material box")}</span>
      </div>
    );
    const d = driftOf(l); if (!d.length) return null;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]" data-sku-drift>
        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">{t("SKU เปลี่ยน", "SKU changed")}: {d.map((x) => `${x.label} ${x.from} → ${x.to}`).join(" · ")}</span>
        {!readonly && (<>
          <button type="button" onClick={() => applyDrift([l.key], "update")} className="h-6 px-2 rounded border border-amber-300 text-amber-800 hover:bg-amber-50">{t("อัปเดต", "Update")}</button>
          <button type="button" onClick={() => applyDrift([l.key], "keep")} title={t("ใช้ค่าในสูตรต่อ — ไม่เตือนจนกว่า SKU จะเปลี่ยนอีก", "Keep the BOM value — no warning until the SKU changes again")} className="h-6 px-2 rounded border border-slate-200 text-slate-600 hover:bg-slate-50">{t("คงค่าสูตร", "Keep BOM value")}</button>
        </>)}
      </div>
    );
  };
  const linesOfSameSku = (d: EditorLine) => lines.filter((l) => !l.free_text && ((d.component_id && l.component_id === d.component_id) || (!!d.component_sku && l.component_sku === d.component_sku)));

  const resolveSkuId = async (l: EditorLine): Promise<string | null> => {
    if (l.component_id) return l.component_id;
    if (!l.component_sku) return null;
    try { const res = await apiFetch(`/api/bom/components?search=${encodeURIComponent(l.component_sku)}`); const j = await res.json();
      return ((j.data ?? []) as BomComponent[]).find((c) => c.code === l.component_sku)?.id ?? null; } catch { return null; }
  };

  // ⚠️ 3 ปุ่มนี้ "เขียนกลับไปที่ SKU จริง" (ไม่ใช่แค่ในสูตรนี้) — เดิมยิงแบบเงียบ ๆ
  //    พังก็ไม่รู้ ผู้ใช้นึกว่าบันทึกแล้ว → ตอนนี้ใช้ของกลาง apiSave เด้งบอกผลทุกครั้ง
  const noSkuMsg = t("หา SKU ของวัตถุดิบนี้ไม่เจอ จึงบันทึกกลับไปที่สินค้าไม่ได้", "Can't find this material's SKU, so it can't be saved back");

  // เขียนหน้ากว้างกลับไปที่ SKU (เพื่อครั้งหน้าใช้ซ้ำ)
  const saveFaceToSku = async (l: EditorLine) => {
    setEditFace((s) => toggleSet(s, l.key, false));
    const skuId = await resolveSkuId(l);
    if (!skuId) { toast.error(noSkuMsg); return; }
    await apiSave(toast, "/api/bom/components", { body: { sku_id: skuId, fabric_width_cm: l.face_width_cm || null } },
      { ok: t(`บันทึกหน้ากว้าง ${l.face_width_cm || "—"} ซม. กลับเข้า ${l.component_sku} แล้ว`, `Saved width ${l.face_width_cm || "—"} cm to ${l.component_sku}`), fail: t("บันทึกหน้ากว้างไม่สำเร็จ", "Couldn't save the width") });
  };

  // เขียนหน่วยกลับไปที่ SKU
  const saveUomToSku = async (l: EditorLine, uomId: string, uomName: string, update: (p: Partial<EditorLine>) => void) => {
    update({ uom_id: uomId, uom: uomName });
    setEditUom((s) => toggleSet(s, l.key, false));
    const skuId = await resolveSkuId(l);
    if (!skuId) { toast.error(noSkuMsg); return; }
    await apiSave(toast, "/api/bom/components", { body: { sku_id: skuId, uom_id: uomId } },
      { ok: t(`เปลี่ยนหน่วยของ ${l.component_sku} เป็น "${uomName}" แล้ว`, `Unit of ${l.component_sku} set to "${uomName}"`), fail: t("บันทึกหน่วยไม่สำเร็จ", "Couldn't save the unit") });
  };

  /** id ของชนิดที่บรรทัดนี้ใช้อยู่ — บางบรรทัดเก็บมาแต่ชื่อ (ไม่มี id) จึงเทียบชื่อให้ด้วย */
  const groupIdOf = (l: EditorLine) =>
    l.material_group_id ?? groups.find((g) => g.name === l.material_type)?.id ?? "";

  /** บันทึก "ขนาดผืนเต็ม" กลับไปที่ SKU — ครั้งหน้าใช้ค่านี้เลย */
  const saveSheetToSku = async (l: EditorLine) => {
    const skuId = await resolveSkuId(l);
    if (!skuId) { toast.error(noSkuMsg); return; }
    await apiSave(toast, "/api/bom/components",
      { body: { sku_id: skuId, sheet_width_cm: l.sheet_width || null, sheet_length_cm: l.sheet_length || null } },
      { ok: t(`บันทึกขนาดผืน ${l.sheet_width || "—"}×${l.sheet_length || "—"} ซม. กลับเข้า ${l.component_sku} แล้ว`, `Saved sheet size ${l.sheet_width || "—"}×${l.sheet_length || "—"} cm to ${l.component_sku}`), fail: t("บันทึกขนาดผืนไม่สำเร็จ", "Couldn't save the sheet size") });
  };

  /** บันทึก "มาเป็น ม้วน/ผืน" เป็นค่าตั้งต้นของ SKU — ครั้งหน้าเลือกวัตถุดิบนี้จะได้แบบนี้เลย */
  const saveFormToSku = async (l: EditorLine) => {
    const skuId = await resolveSkuId(l);
    if (!skuId) { toast.error(noSkuMsg); return; }
    const lbl = l.supply_form === "sheet" ? t("ผืน/แผ่น", "Sheet") : l.supply_form === "roll" ? t("ม้วน", "Roll") : t("อัตโนมัติ", "Auto");
    await apiSave(toast, "/api/bom/components", { body: { sku_id: skuId, supply_form: l.supply_form ?? null } },
      { ok: t(`ตั้งค่าตั้งต้นของ ${l.component_sku} เป็น "${lbl}" แล้ว`, `Default of ${l.component_sku} set to "${lbl}"`), fail: t("บันทึกค่าตั้งต้นไม่สำเร็จ", "Couldn't save the default") });
  };

  // เลือกชนิดให้ SKU (บันทึก material_group_id ที่ SKU ด้วย เพื่อครั้งหน้าใช้ซ้ำ)
  const tagGroup = async (l: EditorLine, update: (p: Partial<EditorLine>) => void, groupId: string) => {
    const g = groups.find((x) => x.id === groupId);
    if (!g) return;
    update({ material_group_id: g.id, material_type: g.name, waste_percent: g.loss_percent ?? l.waste_percent });
    const skuId = await resolveSkuId(l);
    if (!skuId) { toast.error(noSkuMsg); return; }
    await apiSave(toast, "/api/bom/components", { body: { sku_id: skuId, material_group_id: g.id } },
      { ok: t(`ตั้งชนิดของ ${l.component_sku} เป็น "${g.name}" แล้ว`, `Type of ${l.component_sku} set to "${typeLbl(g.name)}"`), fail: t("บันทึกชนิดวัตถุดิบไม่สำเร็จ", "Couldn't save the material type") });
  };

  const columns: LineColumn<EditorLine>[] = [
    {
      key: "slot_code", header: t("ช่อง", "Slot"), width: 116, sortable: true,
      getValue: (l) => l.slot_code ?? "",
      groupLabel: (l) => slotLbl(l.slot_code) || t("— ไม่ระบุช่อง —", "— No slot —"),
      render: (l, u, ro) => ro
        ? <span className="text-xs text-slate-600">{slotLbl(l.slot_code) ?? <span className="text-slate-300">—</span>}</span>
        : <select value={l.slot_code ?? ""} onChange={(e) => u({ slot_code: e.target.value || null })} className={inputCls} title={t("บทบาทวัตถุดิบในสินค้า", "Material's role in the product")}>
            <option value="">{t("— ช่อง —", "— Slot —")}</option>
            {SLOT_ROLES.map(([v]) => <option key={v} value={v}>{slotLbl(v)}</option>)}
          </select>,
    },
    {
      key: "component", header: t("วัตถุดิบ", "Material"), minWidth: 250, sortable: true,
      getValue: (l) => l.component_name || l.component_sku,
      groupLabel: (l) => l.component_sku ? `${l.component_sku} ${l.component_name}` : t("— ไม่ระบุวัตถุดิบ —", "— No material —"),
      groupEditNode: (apply) => <GroupReplacePicker onPick={(c) => apply(replacePatch(c))} />,
      render: (l, u) => l.free_text ? (
        // บรรทัดพิมพ์ชื่อเอง — ยังไม่รู้รหัสของจริง (เปิดเฉพาะหน้าคำขอ)
        // ช่องนี้เป็น "พิมพ์เองก็ได้ เลือกจากชื่อที่เคยใช้ก็ได้" + เพิ่ม/แก้/ลบรายการในตัว
        <div className="flex items-center gap-1">
          <FreeTextPicker value={l.component_name} onChange={(v) => u({ component_name: v })} className="flex-1 min-w-0" />
          <button type="button" title={t("รู้ของจริงแล้ว — เลือกจากคลังวัตถุดิบแทน", "Known now — pick from the material library")}
            onClick={() => u({ free_text: false, component_name: "" })}
            className="shrink-0 h-7 px-1.5 text-[11px] text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded">🔍</button>
        </div>
      ) : (
        <div>
        <div className="flex items-center gap-1">
          <div className="flex-1 min-w-0"><ComponentPicker sku={l.component_sku} name={l.component_name} imageKey={l.image_key} onPick={(c) => u(pickComponent(l, c))} allowedGroupCodes={l.slot_code ? SLOT_GROUP_CODES[l.slot_code] : undefined} /></div>
          {l.shape && <span title={t("ชิ้นนี้วาดไว้ — แก้รูปที่โหมดวาดชิ้น", "Drawn piece — edit it in Draw pieces")} className="shrink-0 text-indigo-500"><Icon value="i:vector-bezier" className="text-[13px]" /></span>}
          {l.component_sku && (
            <button type="button" title={t("รายละเอียด/แก้ไขวัตถุดิบบรรทัดนี้", "Details / edit this line's material")} onClick={() => setDetailKey(l.key)}
              className="shrink-0 h-7 w-6 flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded">ℹ</button>
          )}
          {allowFreeText && !l.component_sku && (
            <button type="button" title={t("ไม่รู้รหัส — พิมพ์ชื่อเอาไว้ก่อน", "Don't know the code — type a name for now")}
              onClick={() => u({ free_text: true })}
              className="shrink-0 h-7 px-1.5 text-[11px] text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded">✏️</button>
          )}
        </div>
        {driftNote(l)}
        </div>
      ),
    },
    {
      key: "material_type", header: t("ชนิด", "Type"), width: 130, sortable: true,
      getValue: (l) => l.material_type,
      groupLabel: (l) => typeLbl(l.material_type) || t("— ไม่ระบุชนิด —", "— No type —"),
      // 🐛 เดิมพอมีชนิดแล้วจะกลายเป็นป้ายนิ่ง เปลี่ยนไม่ได้ — ต้องไปแก้ที่อื่นแล้วหน้านี้ก็ไม่อัปเดตตาม
      //    ตอนนี้เป็นช่องเลือกตลอด เปลี่ยนแล้วสูตรคำนวณ/ช่องที่ต้องกรอก/เผื่อเสีย เปลี่ยนตามทันที
      render: (l, u, ro) =>
        ro ? (
          l.material_type
            ? <span className="text-xs px-2 py-1 rounded bg-slate-100 text-slate-700 inline-block truncate max-w-full" title={l.material_type}>{typeLbl(l.material_type)}</span>
            : <span className="text-slate-300 text-xs">—</span>
        ) : (
          <select value={groupIdOf(l)} onChange={(e) => e.target.value && tagGroup(l, u, e.target.value)}
            className={`${inputCls} ${l.material_type ? "" : "text-amber-700"}`} title={t("ชนิดวัตถุดิบ — เปลี่ยนได้ (มีผลกับวิธีคิดปริมาณ)", "Material type — changeable (affects how qty is calculated)")}>
            <option value="">{l.material_type ? t("— ไม่ระบุชนิด —", "— No type —") : t("＋ เลือกชนิด", "＋ Pick type")}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{typeLbl(g.name)}</option>)}
          </select>
        ),
    },
    {
      key: "status", header: t("สถานะ", "Status"), width: 92, align: "center",
      getValue: (l) => (l.cut_block_code ? "done" : "wait"),
      render: (l) => !showStatus(l)
        ? <span className="text-slate-300 text-xs">—</span>
        : l.cut_block_code
          ? <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">✓ done</span>
          : <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-700">{t("รอ block", "Needs block")}</span>,
    },
    {
      key: "piece_name", header: t("ชื่อชิ้น", "Piece"), width: 120,
      render: (l, u, ro) => !(usesWidth(l) || usesLength(l)) ? dash : ro ? <span className="text-xs text-slate-600">{l.piece_name || "—"}</span>
        : <FreeTextPicker kind="cut_piece" title={t("รายการชื่อชิ้นประจำ", "Saved piece names")} value={l.piece_name ?? ""} onChange={(v) => u({ piece_name: v })} placeholder={t("เช่น ชิ้นหน้า", "e.g. front panel")} inputClassName={`${inputCls} min-w-0 flex-1`} />,
    },
    {
      key: "cut_block", header: t("บล็อกตัด", "Cut block"), width: 150,
      render: (l, u, ro) => ro ? <span className="text-xs text-slate-500">{l.cut_block_code || "—"}</span> : (
        <CutBlockPicker code={l.cut_block_code} width={l.cut_width} length={l.cut_length}
          onPick={(b) => u({
            cut_block_id: b.source === "odoo" && /^\d+$/.test(b.id) ? Number(b.id) : null,
            cut_block_code: b.code, cut_width: b.width ?? l.cut_width, cut_length: b.length ?? l.cut_length,
          })} />
      ),
    },
    {
      key: "pieces", header: t("ชิ้น", "Pcs"), width: 56, align: "right",
      render: (l, u, ro) => <input type="number" min={0} step="any" value={l.pieces} disabled={ro}
        onChange={(e) => u({ pieces: Number(e.target.value) })} className={`${inputCls} text-right`} />,
    },
    {
      key: "cut_width", header: t("กว้าง", "W"), width: 64, align: "right",
      render: (l, u, ro) => !usesWidth(l) ? dash : <input type="number" min={0} step="any" value={l.cut_width} disabled={ro || !!l.cut_block_code}
        title={l.cut_block_code ? t("ดึงจากบล็อก", "From the cut block") : ""} onChange={(e) => u({ cut_width: Number(e.target.value) })} className={`${inputCls} text-right`} />,
    },
    {
      key: "cut_length", header: t("ยาว", "L"), width: 64, align: "right",
      render: (l, u, ro) => !usesLength(l) ? dash : <input type="number" min={0} step="any" value={l.cut_length} disabled={ro || !!l.cut_block_code}
        title={l.cut_block_code ? t("ดึงจากบล็อก", "From the cut block") : ""} onChange={(e) => u({ cut_length: Number(e.target.value) })} className={`${inputCls} text-right`} />,
    },
    {
      // ใบสั่งผลิต "วางผ้าให้คุ้มที่สุด" จะลองหมุนชิ้น 90° ให้ — ผ้าลาย/ต้องตามเกรน ให้ล็อกที่นี่
      key: "no_rotate", header: t("หมุน", "Rotate"), width: 60, align: "center",
      render: (l, u, ro) => !isArea(l) ? dash : ro
        ? <span className="text-xs text-slate-500">{l.no_rotate ? "🔒" : "↻"}</span>
        : <button type="button" onClick={() => u({ no_rotate: !l.no_rotate })}
            title={l.no_rotate ? t("ห้ามหมุนชิ้น (ตามเกรน/ผ้าลาย) — กดเพื่ออนุญาตหมุน", "No rotation (grain/pattern) — tap to allow") : t("หมุนได้ — ระบบเลือกท่าที่ประหยัดผ้าให้ · กดเพื่อล็อกห้ามหมุน", "Can rotate — the layout picks the cheapest way · tap to lock")}
            className={`h-8 w-full rounded-lg border text-sm ${l.no_rotate ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
            {l.no_rotate ? "🔒" : "↻"}
          </button>,
    },
    {
      key: "face_width_cm", header: t("หน้ากว้าง", "Fabric W"), width: 104, align: "right",
      render: (l, u, ro) => {
        if (usesSheet(l)) {
          // ชนิดที่ขายเป็นผืน — ช่องนี้ใช้โชว์/แก้ "ขนาดผืนเต็ม" แทนหน้ากว้าง
          const txt = (l.sheet_width > 0 && l.sheet_length > 0) ? `${l.sheet_width}×${l.sheet_length}` : "";
          if (ro) return <span className="block px-2 text-sm text-right text-slate-700">{txt || "—"}</span>;
          return (
            <button type="button" onClick={() => setDetailKey(l.key)} title={t("ขนาดผืนเต็ม — กดเพื่อแก้ในรายละเอียด", "Full sheet size — tap to edit in details")}
              className={`w-full h-8 px-2 text-sm text-right rounded-lg border ${txt ? "border-slate-200 text-slate-700 hover:bg-slate-50" : "border-amber-300 text-amber-700 bg-amber-50/50"}`}>
              {txt || t("ใส่ขนาดผืน", "Add sheet size")}
            </button>
          );
        }
        if (!usesFace(l)) return dash;
        if (ro) return <span className="block px-2 text-sm text-right text-slate-700">{l.face_width_cm || "—"}</span>;
        const editing = editFace.has(l.key) || needFace(l);
        return editing ? (
          <div className="flex items-center gap-1">
            <input type="number" min={0} step="any" value={l.face_width_cm} autoFocus={editFace.has(l.key)}
              title={t("กรอกหน้ากว้าง แล้วกด 💾 บันทึกกลับ SKU", "Enter the width, then 💾 to save back to the SKU")}
              onChange={(e) => u({ face_width_cm: Number(e.target.value) })}
              className={`${inputCls} text-right ${needFace(l) ? "border-red-400 bg-red-50" : ""}`} />
            <button type="button" title={t("บันทึกกลับ SKU", "Save back to SKU")} onClick={() => saveFaceToSku(l)}
              className="shrink-0 h-7 w-6 flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded">💾</button>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-1">
            <span className="text-sm text-slate-700 tabular-nums">{l.face_width_cm}</span>
            <button type="button" title={t("แก้หน้ากว้าง (ของ SKU)", "Edit width (on the SKU)")} onClick={() => setEditFace((s) => toggleSet(s, l.key, true))}
              className="shrink-0 h-6 w-5 flex items-center justify-center text-slate-300 hover:text-blue-600 rounded">✏</button>
          </div>
        );
      },
    },
    {
      key: "waste_percent", header: t("% เผื่อเสีย", "Waste %"), width: 82, align: "right",
      render: (l) => !usesLength(l) ? dash
        : <span className="block px-2 text-sm text-right tabular-nums text-slate-600" title={t("แก้ที่ตารางกลุ่มวัตถุดิบ", "Edit in the material groups table")}>{l.waste_percent}</span>,
    },
    {
      key: "area", header: t("คำนวณพื้นที่", "Area"), width: 92, align: "right",
      getValue: (l) => lineArea(l),
      render: (l) => !isArea(l)
        ? <span className="text-slate-300 text-xs">—</span>
        : <span className="block px-1 text-xs text-right tabular-nums text-slate-500">{r2(lineArea(l))}</span>,
    },
    {
      key: "calc", header: t("คำนวณ", "Calc"), width: 96, align: "right",
      getValue: (l) => lineCalc(l) ?? 0,
      render: (l) => {
        const c = lineCalc(l); const f = formOf(l);
        const issue = qtyIssue(l);
        // ข้อมูลวัตถุดิบไม่พอ → บอกว่าขาดอะไร กดเปิดรายละเอียดไปกรอก
        if (issue?.kind === "missing") return (
          <button type="button" onClick={() => setDetailKey(l.key)}
            title={t(`คิดปริมาณไม่ได้ เพราะยังไม่มี${issue.what} — กดเพื่อเปิดรายละเอียดแล้วกรอก (หรือพิมพ์ปริมาณเองในช่องถัดไป)`, `Can't calculate — no ${issue.what} yet. Tap to fill in details (or type the qty in the next cell)`)}
            className="inline-flex items-center gap-1 max-w-full text-[11px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100">
            <Icon name="warning" /><span className="truncate">{t(`ไม่มี${issue.what}`, `No ${issue.what}`)}</span>
          </button>
        );
        const badge = f ? <span className={`ml-1 text-[9px] px-1 rounded align-middle ${f === "sheet" ? "bg-indigo-50 text-indigo-600" : "bg-slate-100 text-slate-500"}`} title={f === "sheet" ? t("คิดแบบผืน (พื้นที่ ÷ ผืนเต็ม)", "Sheet (area ÷ full sheet)") : t("คิดแบบม้วน (พื้นที่ ÷ หน้ากว้าง ÷ ตัวหาร)", "Roll (area ÷ width ÷ divisor)")}>{f === "sheet" ? t("ผืน", "sheet") : t("ม้วน", "roll")}</span> : null;
        return c == null
          ? <span className="text-slate-300 text-xs">—{badge}</span>
          : <span className="block px-1 text-xs text-right tabular-nums text-slate-500">{c}{badge}</span>; },
    },
    {
      key: "qty", header: t("ปริมาณ", "Qty"), width: 112, align: "right", sortable: true, summable: true,
      getValue: (l) => l.qty,
      render: (l, u, ro) => {
        const issue = qtyIssue(l);
        // คิดได้แล้วแต่ปริมาณที่บันทึกยังเป็น 0 (ค้างค่าเก่า) → ป้ายกดใช้ค่าที่คำนวณ
        if (issue?.kind === "stale") {
          const tip = t(`ปริมาณที่บันทึกไว้ยังเป็น 0 แต่ตอนนี้คิดได้ ${fmtQty(issue.calc)} แล้ว (มักเกิดจากใส่ขนาดผืน/หน้ากว้างที่ SKU หลังบันทึกสูตร) · ต้นทุนและใบสั่งผลิตยังนับเป็น 0`, `Saved qty is still 0 but it now calculates to ${fmtQty(issue.calc)} (sheet size/width was added to the SKU later) · cost and MOs still count 0`);
          return ro
            ? <span className="flex items-center justify-end gap-1 px-2 text-sm tabular-nums text-amber-700" title={tip}><Icon name="warning" />0</span>
            : <button type="button" onClick={() => applyCalc([l.key])} title={t(`${tip} — กดเพื่อใช้ค่าที่คำนวณ (ย้อนได้ Ctrl+Z) แล้วกด "บันทึกสูตร"`, `${tip} — tap to use it (undo Ctrl+Z), then Save`)}
                className="w-full inline-flex items-center justify-end gap-1 h-8 px-1.5 text-xs tabular-nums rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100">
                <Icon name="refresh" /><span className="text-amber-500">0 →</span><b className="font-semibold">{fmtQty(issue.calc)}</b>
              </button>;
        }
        return lineCalc(l) == null ? (
          <input type="number" min={0} step="any" value={l.qty} disabled={ro}
            onChange={(e) => u({ qty: Number(e.target.value) })} className={`${inputCls} text-right`} />
        ) : (
          <span className="block px-2 text-sm text-right tabular-nums font-semibold text-emerald-700" title={t(`คำนวณอัตโนมัติ · ค่าเต็ม ${l.qty}`, `Auto-calculated · full value ${l.qty}`)}>{fmtQty(l.qty)}</span>
        );
      },
    },
    {
      key: "uom", header: t("หน่วย", "Unit"), width: 96,
      getValue: (l) => l.uom,
      render: (l, u, ro) => {
        if (ro) return <span className="text-sm text-slate-700">{uomLbl(l.uom) || "—"}</span>;
        const editing = editUom.has(l.key) || !l.uom;
        return editing ? (
          <select value={l.uom_id ?? ""} autoFocus={editUom.has(l.key)}
            onChange={(e) => { const o = uoms.find((x) => x.id === e.target.value); if (o) saveUomToSku(l, o.id, o.name, u); }}
            className={inputCls} title={t("เลือกหน่วย แล้วบันทึกกลับ SKU", "Pick a unit — saved back to the SKU")}>
            <option value="">{t("— เลือก —", "— Pick —")}</option>
            {uoms.map((o) => <option key={o.id} value={o.id}>{o.disp}</option>)}
          </select>
        ) : (
          <div className="flex items-center gap-1">
            <span className="text-sm text-slate-700 flex-1 truncate">{uomLbl(l.uom)}</span>
            <button type="button" title={t("แก้หน่วย (ของ SKU)", "Edit unit (on the SKU)")} onClick={() => setEditUom((s) => toggleSet(s, l.key, true))}
              className="shrink-0 h-6 w-5 flex items-center justify-center text-slate-300 hover:text-blue-600 rounded">✏</button>
          </div>
        );
      },
    },
    {
      key: "is_optional", header: t("ทางเลือก", "Optional"), width: 64, align: "center",
      render: (l, u, ro) => <input type="checkbox" checked={l.is_optional} disabled={ro}
        onChange={(e) => u({ is_optional: e.target.checked })} className="rounded border-slate-300" />,
    },
    ...(sizes.length > 0 ? [{
      key: "size_variant", header: t("ผันไซส์", "By size"), width: 92, align: "center" as const,
      render: (l: EditorLine, u: (p: Partial<EditorLine>) => void, ro: boolean) => ro
        ? <span className="text-xs text-slate-500">{l.size_variant ? dimLbl(l.size_dim) : "—"}</span>
        : <select value={l.size_variant ? l.size_dim : ""} onChange={(e) => u(e.target.value ? { size_variant: true, size_dim: e.target.value } : { size_variant: false })} className={inputCls} title={t("บรรทัดนี้เปลี่ยนตามไซส์ไหม + ค่าไหน", "Does this line change by size, and which value")}>
            <option value="">—</option>
            {SIZE_DIMS.map(([v]) => <option key={v} value={v}>{dimLbl(v)}</option>)}
          </select>,
    } as LineColumn<EditorLine>] : []),
  ];

  const shownColumns = view === "pro" ? columns : columns.filter((c) => BASIC_COLS.has(c.key));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
        <div className="flex flex-wrap items-center gap-1">
          {/* โหมด: ตาราง ↔ วาดชิ้น (กระดานกลาง) */}
          <div className="flex border border-slate-200 rounded-lg overflow-hidden text-xs" role="group" aria-label={t("โหมดตาราง", "Table mode")}>
            <button type="button" onClick={closeBoard} aria-pressed={mode === "table"}
              className={`inline-flex h-7 items-center gap-1 px-2.5 ${mode === "table" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:table" className="text-[13px]" />{t("ตาราง", "Table")}</button>
            <button type="button" onClick={() => (mode === "draw" ? undefined : openBoard())} aria-pressed={mode === "draw"}
              title={t("วาดชิ้นหนัง/ผ้า (สี่เหลี่ยม วงรี ปากกา หรือวางจาก Illustrator) → กว้าง×ยาว×ชิ้น ลงบรรทัดให้เอง", "Draw leather/fabric pieces (rect, ellipse, pen or paste from Illustrator) → W×L×pcs fill the lines")}
              className={`inline-flex h-7 items-center gap-1 px-2.5 border-l border-slate-200 ${mode === "draw" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:vector-bezier" className="text-[13px]" />{t("วาดชิ้น", "Draw pieces")}</button>
          </div>
          {mode === "table" && (
            <div className="flex border border-slate-200 rounded-lg overflow-hidden text-xs">
              <button type="button" onClick={() => setView("basic")} title={t("โชว์เฉพาะคอลัมน์หลัก", "Main columns only")}
                className={`h-7 px-3 ${view === "basic" ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>BASIC</button>
              <button type="button" onClick={() => setView("pro")} title={t("โชว์ทุกคอลัมน์", "All columns")}
                className={`h-7 px-3 border-l border-slate-200 ${view === "pro" ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>PRO</button>
            </div>
          )}
          {!readonly && mode === "table" && (
            <button type="button" onClick={() => setCartOpen(true)}
              title={t("เลือกอะไหล่ SKU จริงหลายตัวใส่ตะกร้า แล้วลงตารางทีเดียว (ตัวที่มีแล้ว = บวกจำนวนเข้าบรรทัดเดิม)", "Pick several real SKU parts into a cart, then add at once (existing ones = add to that line)")}
              className="inline-flex h-7 items-center gap-1 px-2.5 text-xs border border-amber-300 bg-amber-50 text-amber-800 rounded-lg hover:bg-amber-100"><Icon value="i:shopping-cart" className="text-[13px]" />{t("ตะกร้าอะไหล่", "Parts cart")}</button>
          )}
          {/* ภาษา — ตัวเดียวกับปุ่ม TH/EN ในเมนูโปรไฟล์ (สลับทั้งระบบ · จำในเครื่อง) */}
          <div className="flex border border-indigo-200 rounded-lg overflow-hidden text-[11px]" role="group" aria-label={t("ภาษา", "Language")} data-bom-lang>
            {(["th", "en"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)} title={t("สลับภาษาทั้งระบบ (ส่วนอื่นของหน้าเปลี่ยนตามเมื่อโหลดใหม่)", "Switches the whole app (other parts update on reload)")}
                className={`h-7 px-2 ${k === "en" ? "border-l border-indigo-200" : ""} ${lang === k ? "bg-indigo-600 text-white" : "bg-white text-indigo-700 hover:bg-indigo-50"}`}>{k === "th" ? "ไทย" : "EN"}</button>
            ))}
          </div>
        </div>
        {mode === "table" && (driftKeys.length > 0 || orphanCount > 0) && (
          <div className="flex items-center gap-1 text-xs" data-sku-drift-summary>
            {driftKeys.length > 0 && <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800">{t(`SKU เปลี่ยน ${driftKeys.length} บรรทัด`, `${driftKeys.length} line(s) changed in SKU`)}</span>}
            {orphanCount > 0 && <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700">{t(`ไม่พบรหัส ${orphanCount} บรรทัด`, `${orphanCount} missing code(s)`)}</span>}
            {!readonly && driftKeys.length > 0 && <button type="button" onClick={() => applyDrift(driftKeys, "update")} className="h-7 px-2.5 border border-amber-300 text-amber-800 rounded-lg hover:bg-amber-50">{t("อัปเดตทั้งใบ", "Update all")}</button>}
            <a href="/master/bom/sku-sync" target="_blank" rel="noreferrer" title={t("ดูทุกสูตรที่ต้องอัปเดตตาม SKU", "See every BOM that needs updating")} className="text-slate-500 hover:text-blue-600 underline">{t("ทุกสูตร", "All BOMs")}</a>
          </div>
        )}
        {!readonly && mode === "table" && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => void prepareSync(lines, t("ทั้งสูตร", "whole BOM"))} disabled={syncBusy || !lines.length}
              title={t("ดึงค่าล่าสุดของวัตถุดิบจาก SKU (มาเป็น/หน้ากว้าง/ขนาดผืน/เผื่อเสีย/หน่วย/ชนิด) มาทับทุกบรรทัดในสูตร แล้วคิดปริมาณใหม่ — โชว์สรุปก่อนทับ", "Pull the latest material values from each SKU (form/width/sheet/waste/unit/type) into every line and recalculate — shows a summary first")}
              className="h-7 px-2.5 text-xs border border-emerald-200 text-emerald-700 rounded-lg disabled:opacity-40 hover:bg-emerald-50 mr-1">{syncBusy ? t("⏳ กำลังเทียบ…", "⏳ Comparing…") : t("🔄 Update BOM ตาม SKU", "🔄 Update BOM from SKU")}</button>
            <button type="button" onClick={undo} disabled={!undoStack.length} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")}
              className="h-7 px-2 text-xs border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50">↶ {t("ย้อน", "Undo")}</button>
            <button type="button" onClick={redo} disabled={!redoStack.length} title={t("ทำซ้ำ (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")}
              className="h-7 px-2 text-xs border border-slate-200 rounded-lg disabled:opacity-40 hover:bg-slate-50">↷ {t("ทำซ้ำ", "Redo")}</button>
          </div>
        )}
        {mode === "draw" && (
          <button type="button" onClick={closeBoard} className="inline-flex h-7 items-center gap-1 px-3 text-xs font-medium rounded-lg bg-slate-800 text-white hover:bg-slate-700"><Icon value="i:check" className="text-[13px]" />{t("เสร็จ กลับไปตาราง", "Done — back to table")}</button>
        )}
      </div>
      {/* แถบสรุปแถวที่ปริมาณเป็น 0 — ค้างค่าเก่า (กดอัปเดตทีเดียว) · ข้อมูลไม่พอ (ดูป้ายในช่อง "คำนวณ") */}
      {mode === "table" && (staleKeys.length > 0 || missingCount > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
          <Icon name="warning" />
          {staleKeys.length > 0 && <span>{t("ปริมาณยังเป็น 0 ทั้งที่คิดได้แล้ว", "Qty still 0 though it can be calculated:")} <b>{staleKeys.length}</b> {t("แถว", "rows")}</span>}
          {staleKeys.length > 0 && !readonly && (
            <button type="button" onClick={() => applyCalc(staleKeys)}
              className="inline-flex items-center gap-1 h-6 px-2 rounded-md bg-white border border-amber-300 text-amber-800 font-medium hover:bg-amber-100">
              <Icon name="refresh" />{t("อัปเดตทั้งหมด", "Update all")}
            </button>
          )}
          {missingCount > 0 && <span className="text-amber-700">{t("ข้อมูลวัตถุดิบไม่พอ คิดปริมาณไม่ได้", "Not enough material data — can't calculate")} <b>{missingCount}</b> {t("แถว — กดป้ายในช่อง “คำนวณ” เพื่อกรอก", "rows. Tap the tag in “Calc” to fill in")}</span>}
          {missingCount > 0 && !readonly && lines.some((l) => !l.free_text && !l.shape && isArea(l) && !(l.cut_width > 0 && l.cut_length > 0)) && (
            <button type="button" onClick={openBoard}
              className="inline-flex items-center gap-1 h-6 px-2 rounded-md bg-white border border-amber-300 text-amber-800 font-medium hover:bg-amber-100">
              <Icon value="i:vector-bezier" className="text-[12px]" />{t("วาดชิ้นเพื่อเติมกว้าง×ยาว", "Draw pieces to fill W×L")}
            </button>
          )}
        </div>
      )}
      {mode === "draw" && board ? (
        <PatternStudio key={`bom-board-${board.nonce}`} readonly={readonly} skuCode={skuCode}
          initial={board.initial} initialBasis={board.basis}
          materials={boardMaterials}
          onChange={applyBoard}
          footerNote={<span className="text-slate-400">{t("แก้บนกระดาน = ตารางเปลี่ยนตามทันที (กว้าง×ยาว = ขนาดตัด) · ใส่วัสดุให้ชิ้นจากวัตถุดิบในสูตร (เพิ่มวัตถุดิบใหม่ที่โหมดตาราง) · ทั้งรอบวาดย้อนได้ด้วยปุ่ม ย้อน · กด บันทึก เพื่อเก็บ", "Board edits update the table (W×L = cut size) · assign materials from this BOM (add new ones in Table mode) · the whole drawing session can be undone · press Save to keep")}{board.skipped > 0 ? t(` · ${board.skipped} บรรทัดไม่ใช่ชิ้นตัด (อะไหล่/สาย) อยู่ในตาราง`, ` · ${board.skipped} non-cut lines (parts/tapes) stay in the table`) : ""}{board.waiting.size > 0 ? t(` · รอวาด ${board.waiting.size} บรรทัด`, ` · ${board.waiting.size} lines waiting for a drawing`) : ""}</span>} />
      ) : (
      <LineItemsGrid<EditorLine>
        rows={lines}
        columns={shownColumns}
        onChange={handleGridChange}
        rowId={(l) => l.key}
        readonly={readonly}
        storageKey="bom-lines"
        stickyHeader
        maxHeight="56vh"
        /**
         * หน้าคำขอ (allowFreeText) ไม่ต้องมีปุ่ม "เพิ่มวัตถุดิบ" ในแถบตาราง —
         * เพราะแถบนี้ **ซ่อนตัวเองเมื่อยังไม่มีบรรทัด** (rows.length > 0) ปุ่มจะหายตอนสูตรว่าง
         * → ย้ายไปไว้ชุดเดียวใต้ตารางในป๊อปคำขอ ที่โผล่เสมอ (กันปุ่มซ้ำ + กันปุ่มหาย)
         */
        onAdd={allowFreeText ? undefined : emptyLine}
        addLabel={t("＋ เพิ่มวัตถุดิบ", "＋ Add material")}
        addExtra={!readonly && lines.length > 0 ? <QuickAddFromBomPicker lines={lines} onPick={addComponent} /> : undefined}
        emptyText={allowFreeText ? t("ยังไม่มีวัตถุดิบในสูตรนี้ — กดปุ่มด้านล่าง: เลือกจากคลัง หรือ “✏️ พิมพ์ชื่อเอง” ถ้ายังไม่รู้รหัส", "No materials yet — use the buttons below: pick from the library, or “✏️ type a name” if you don't know the code") : t("ยังไม่มีวัตถุดิบในสูตรนี้", "No materials in this BOM yet")}
        groupByOptions={[{ key: "material_type", label: t("ชนิดวัตถุดิบ", "Material type") }, { key: "component", label: t("วัตถุดิบ (เปลี่ยนทั้งกลุ่มได้)", "Material (replace whole group)") }, { key: "uom", label: t("หน่วย", "Unit") }]}
        footer={<span className="text-sm text-slate-600">{t("รวม", "Total")} <span className="font-bold text-slate-900">{lines.length}</span> {t("รายการ", "items")}</span>}
      />
      )}

      {/* 🛒 ตะกร้าอะไหล่ — ป๊อปตะกร้าของกลาง แท็บ SKU อย่างเดียว */}
      {cartOpen && (
        <PartsCartModal open skuOnly items={[]} canEdit={!readonly} onClose={() => setCartOpen(false)} onItemsChanged={() => {}}
          confirmLabel={t("ลงตาราง BOM", "Add to BOM")} onConfirm={(_c, sku) => addFromCart(sku)} />
      )}

      {/* ตารางค่าต่อไซส์ — เฉพาะบรรทัดที่ผันตามไซส์ (เฟส 4) */}
      {mode === "table" && sizes.length > 0 && lines.some((l) => l.size_variant) && (
        <div className="mt-3 border border-slate-200 rounded-lg overflow-auto">
          <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-600">📐 {t("ค่าต่อไซส์ (เฉพาะบรรทัดที่ผันตามไซส์)", "Values by size (lines that change by size)")}</div>
          <table className="w-full text-xs">
            <thead><tr className="text-slate-400 border-b border-slate-100">
              <th className="text-left px-3 py-1.5 font-medium">{t("วัตถุดิบ", "Material")}</th>
              <th className="text-center px-2 py-1.5 font-medium">{t("ค่าที่ผัน", "Varies")}</th>
              {!readonly && <th className="text-center px-2 py-1.5 font-medium whitespace-nowrap">{t("สูตร (ฐาน + เพิ่ม/ไซส์)", "Formula (base + per size)")}</th>}
              {sizes.map((s) => <th key={s} className="text-right px-2 py-1.5 font-medium">{s}</th>)}
            </tr></thead>
            <tbody>
              {lines.filter((l) => l.size_variant).map((l) => (
                <tr key={l.key} className="border-b border-slate-50 last:border-0">
                  <td className="px-3 py-1 text-slate-700"><code className="text-[10px] text-slate-400">{l.component_sku}</code> {l.component_name}</td>
                  <td className="px-2 py-1 text-center text-slate-500">{dimLbl(l.size_dim)}</td>
                  {!readonly && <td className="px-2 py-1"><SizeFormula
                    base0={l.size_values?.[sizes[0]] || (l.size_dim === "cut_width" ? l.cut_width : l.size_dim === "pieces" ? l.pieces : l.size_dim === "qty" ? l.qty : l.cut_length) || undefined}
                    onApply={(base, step) => onChange(lines.map((x) => x.key === l.key ? { ...x, size_values: Object.fromEntries(sizes.map((sz, i) => [sz, r4(base + i * step)])) } : x))} /></td>}
                  {sizes.map((s) => (
                    <td key={s} className="px-2 py-1">
                      <input type="number" step="any" disabled={readonly} value={l.size_values?.[s] ?? ""}
                        onChange={(e) => { const v = e.target.value; onChange(lines.map((x) => x.key === l.key ? { ...x, size_values: { ...x.size_values, [s]: v === "" ? 0 : Number(v) } } : x)); }}
                        className="w-16 h-7 px-1.5 text-right border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10px] text-slate-400 px-3 py-1.5">{t("ค่าที่กรอกจะแทนค่าตามช่องที่เลือก (ยาว/กว้าง/ชิ้น/จำนวน) เมื่อเลือกไซส์นั้นตอนสั่งผลิต · สูตร: ใส่ค่าฐาน (ไซส์เล็กสุด) + เพิ่ม/ลดต่อไซส์ แล้วกด “เติม” ระบบจะเติมทุกไซส์ให้ (แก้รายตัวต่อได้)", "Values replace the chosen field (length/width/pcs/qty) when that size is ordered · Formula: enter the base (smallest size) + change per size, then “Fill” — every size is filled (editable)")}</p>
        </div>
      )}

      {/* สรุปก่อน Update BOM ตาม SKU — เห็นว่าจะแตะกี่บรรทัด ค่าไหนเปลี่ยนจากอะไรเป็นอะไร */}
      {syncPreview && (
        <ERPModal open onClose={() => setSyncPreview(null)} size="md" title={`${t("🔄 Update BOM ตาม SKU", "🔄 Update BOM from SKU")}${syncPreview.scope ? ` — ${syncPreview.scope}` : ""}`}
          footer={<div className="flex items-center gap-2 w-full">
            <span className="text-[11px] text-slate-400">{syncPreview.same > 0 ? t(`ตรงอยู่แล้ว ${syncPreview.same} บรรทัด`, `${syncPreview.same} already match`) : ""}{syncPreview.unresolved > 0 ? t(` · หา SKU ไม่เจอ ${syncPreview.unresolved} บรรทัด (ข้าม)`, ` · ${syncPreview.unresolved} SKUs not found (skipped)`) : ""}</span>
            <span className="flex-1" />
            <button type="button" onClick={() => setSyncPreview(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={applySync} className="h-9 px-4 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700">{t(`✓ อัปเดต ${syncPreview.targets.length} บรรทัด`, `✓ Update ${syncPreview.targets.length} lines`)}</button>
          </div>}>
          <p className="text-xs text-slate-500 mb-2">{t("จะทับเฉพาะค่าของวัตถุดิบ (มาเป็น · หน้ากว้าง · ขนาดผืน · % เผื่อเสีย · หน่วย · ชนิด) แล้วคิดปริมาณใหม่ · ไม่แตะ กว้าง×ยาว×ชิ้น และบล็อกตัด · ย้อนได้ด้วย Ctrl+Z · ต้องกด บันทึกสูตร ถึงจะมีผลจริง", "Only material values are replaced (form · width · sheet size · waste % · unit · type), then qty is recalculated · W×L×pcs and cut blocks are untouched · undo with Ctrl+Z · press Save to keep")}</p>
          <div className="space-y-1.5 max-h-[55vh] overflow-y-auto pr-0.5">
            {syncPreview.targets.map((t) => (
              <div key={t.key} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <div className="flex items-center gap-2 min-w-0"><code className="text-xs text-slate-600 shrink-0">{t.code}</code><span className="truncate text-slate-700">{t.name}</span></div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                  {t.changes.map((c) => <span key={String(c.field)}><span className="text-slate-400">{c.label}:</span> <s className="text-slate-400">{c.from}</s> → <b className="text-emerald-700">{c.to}</b></span>)}
                </div>
              </div>
            ))}
          </div>
        </ERPModal>
      )}

      {/* รายละเอียดวัตถุดิบของบรรทัดนี้ — แก้ได้ในตัว (ค่าที่แก้ = ค่าเดียวกับในตาราง แก้ที่ไหนก็ได้ ยัง undo ได้)
          ปริมาณ: กลุ่มที่มีสูตรคำนวณ = ระบบคิดให้อัตโนมัติ · กลุ่มที่ไม่มีสูตร = พิมพ์เอง */}
      {(() => {
        const d = detailKey ? lines.find((x) => x.key === detailKey) ?? null : null;
        const u = (patch: Partial<EditorLine>) => detailKey && updateLine(detailKey, patch);
        const numCls = "w-24 h-8 px-2 text-sm text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-400";
        const rowCls = "flex items-center gap-2 min-h-[2rem]";
        const labCls = "text-slate-400 w-28 shrink-0";
        return (
          <ERPModal open={d !== null} onClose={() => setDetailKey(null)} size="md" title={t("รายละเอียดวัตถุดิบ", "Material details")}
            footer={<div className="flex items-center gap-2 w-full">
              {!readonly && d && (() => { const n = linesOfSameSku(d).length; return (
                <button type="button" disabled={syncBusy} onClick={() => void prepareSync(linesOfSameSku(d), d.component_sku || t("วัตถุดิบนี้", "this material"))}
                  title={t(`หลังกด "บันทึกกลับ SKU" แล้ว กดปุ่มนี้เพื่อเอาค่าล่าสุดของ SKU ไปใส่ทุกบรรทัดในสูตรที่ใช้ ${d.component_sku} (${n} บรรทัด) แล้วคิดปริมาณใหม่ — โชว์สรุปก่อนทับ`, `After "Save back to SKU", press this to apply the SKU's latest values to every line using ${d.component_sku} (${n}) and recalculate — shows a summary first`)}
                  className="h-9 px-3 text-sm font-medium border border-emerald-300 text-emerald-700 rounded-lg hover:bg-emerald-50 disabled:opacity-50">{syncBusy ? t("⏳ กำลังเทียบ…", "⏳ Comparing…") : t(`🔄 Update BOM — ทุกบรรทัดที่ใช้ ${d.component_sku || "ตัวนี้"} (${n})`, `🔄 Update BOM — every line using ${d.component_sku || "this"} (${n})`)}</button>
              ); })()}
              <span className="flex-1" />
              <button onClick={() => setDetailKey(null)} className="h-9 px-4 text-sm font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("เสร็จแล้ว", "Done")}</button>
            </div>}>
            {d && (
              <div className="flex gap-3 text-sm">
                <Thumb k={d.image_key} size={96} />
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className={rowCls}><span className={labCls}>{t("รหัส:", "Code:")}</span> <code className="text-slate-700 select-text">{d.component_sku || "—"}</code></div>
                  <div className={rowCls}><span className={labCls}>{t("ชื่อ:", "Name:")}</span> <span className="select-text truncate" title={d.component_name}>{d.component_name || "—"}</span></div>

                  <div className={rowCls}>
                    <span className={labCls}>{t("ชนิด:", "Type:")}</span>
                    {readonly
                      ? (d.material_type
                        ? <span className="text-xs px-2 py-1 rounded bg-slate-100 text-slate-700">{typeLbl(d.material_type)}</span>
                        : <span className="text-slate-300">{t("— ยังไม่ระบุ —", "— Not set —")}</span>)
                      : (
                        <select value={groupIdOf(d)} onChange={(e) => e.target.value && tagGroup(d, u, e.target.value)}
                          className={`h-8 px-2 text-sm border rounded-lg bg-white ${d.material_type ? "border-slate-200 text-slate-700" : "border-amber-300 text-amber-700"}`}
                          title={t("ชนิดวัตถุดิบ — เปลี่ยนได้ (บันทึกกลับไปที่ SKU ด้วย ใช้ซ้ำครั้งหน้า)", "Material type — changeable (also saved back to the SKU)")}>
                          <option value="">{d.material_type ? t("— ไม่ระบุชนิด —", "— No type —") : t("＋ เลือกชนิด", "＋ Pick type")}</option>
                          {groups.map((g) => <option key={g.id} value={g.id}>{typeLbl(g.name)}</option>)}
                        </select>
                      )}
                    {!readonly && d.material_type && (
                      <span className="text-[11px] text-slate-400">{t("เปลี่ยนชนิด = วิธีคิดปริมาณเปลี่ยนตาม", "Changing type changes how qty is calculated")}</span>
                    )}
                  </div>

                  {isFabric(d) && (
                    <div className={rowCls}>
                      <span className={labCls}>{t("มาเป็น:", "Comes as:")}</span>
                      <select value={d.supply_form ?? ""} disabled={readonly}
                        onChange={(e) => u({ supply_form: (e.target.value === "roll" || e.target.value === "sheet") ? e.target.value : null })}
                        className="h-8 px-2 text-sm border border-slate-200 rounded-lg bg-white"
                        title={t("ม้วน = คิดตามหน้ากว้าง (ได้หลา) · ผืน/แผ่น = คิดจากพื้นที่ผืนเต็ม (ได้กี่ผืน/แผ่น)", "Roll = by fabric width (yards) · Sheet = by full sheet area (number of sheets)")}>
                        <option value="">{t("อัตโนมัติ", "Auto")} → {formOf(d) === "sheet" ? t("ผืน/แผ่น", "sheet") : t("ม้วน", "roll")}</option>
                        <option value="roll">{t("ม้วน — คิดตามหน้ากว้าง", "Roll — by fabric width")}</option>
                        <option value="sheet">{t("ผืน/แผ่น — คิดจากพื้นที่ผืนเต็ม", "Sheet — by full sheet area")}</option>
                      </select>
                      {!readonly && (
                        <button type="button" title={t("ครั้งหน้าเลือกวัตถุดิบนี้ ให้มาเป็นแบบนี้เลย (บันทึกที่ SKU)", "Use this next time too (saved on the SKU)")}
                          onClick={() => saveFormToSku(d)}
                          className="h-7 px-2 text-xs text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50">💾 {t("ตั้งเป็นค่าตั้งต้น SKU", "Set as SKU default")}</button>
                      )}
                    </div>
                  )}
                  {isFabric(d) && (
                    <div className={rowCls}>
                      <span className={labCls}>{t("ขนาดผืนเต็ม:", "Full sheet:")}</span>
                      <input type="number" min={0} step="any" value={d.sheet_width} disabled={readonly}
                        onChange={(e) => u({ sheet_width: Number(e.target.value) })} className={numCls} title={t("กว้าง (ซม.)", "Width (cm)")} />
                      <span className="text-slate-400 text-xs">×</span>
                      <input type="number" min={0} step="any" value={d.sheet_length} disabled={readonly}
                        onChange={(e) => u({ sheet_length: Number(e.target.value) })} className={numCls} title={t("ยาว (ซม.)", "Length (cm)")} />
                      <span className="text-slate-400 text-xs">{t("ซม.", "cm")}</span>
                      {!readonly && (
                        <button type="button" title={t("บันทึกขนาดผืนนี้กลับไปที่ SKU (ครั้งหน้าใช้ค่านี้เลย)", "Save this sheet size back to the SKU")}
                          onClick={() => saveSheetToSku(d)}
                          className="h-7 px-2 text-xs text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50">💾 {t("บันทึกกลับ SKU", "Save to SKU")}</button>
                      )}
                    </div>
                  )}
                  {usesSheet(d) && (
                    <div className="text-[11px] text-slate-400 pl-28">
                      {t("ชนิดนี้คิดจากพื้นที่: (กว้าง×ยาว×ชิ้น ที่ตัด) × เผื่อเสีย ÷ พื้นที่ผืนเต็ม = ใช้กี่ผืน", "Area based: (cut W×L×pcs) × waste ÷ full sheet area = sheets used")}
                      {needSheet(d) && <span className="block text-amber-600">{t("⚠ ยังไม่ได้ใส่ขนาดผืนเต็ม — ปริมาณจะยังคำนวณไม่ได้", "⚠ No full sheet size yet — qty can't be calculated")}</span>}
                    </div>
                  )}
                  {isFabric(d) && (
                    <div className={rowCls}>
                      <span className={labCls}>{t("หน้ากว้างผ้า:", "Fabric width:")}</span>
                      <input type="number" min={0} step="any" value={d.face_width_cm} disabled={readonly}
                        onChange={(e) => u({ face_width_cm: Number(e.target.value) })} className={numCls} />
                      <span className="text-slate-400 text-xs">{t("ซม.", "cm")}</span>
                      {!readonly && (
                        <button type="button" title={t("บันทึกหน้ากว้างนี้กลับไปที่ SKU (ครั้งหน้าใช้ค่านี้เลย)", "Save this width back to the SKU")}
                          onClick={() => saveFaceToSku(d)}
                          className="h-7 px-2 text-xs text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50">💾 {t("บันทึกกลับ SKU", "Save to SKU")}</button>
                      )}
                    </div>
                  )}

                  <div className={rowCls}>
                    <span className={labCls}>{t("ชื่อชิ้น:", "Piece:")}</span>
                    {readonly ? <span className="text-slate-600">{d.piece_name || "—"}</span>
                      : <FreeTextPicker kind="cut_piece" title={t("รายการชื่อชิ้นประจำ", "Saved piece names")} value={d.piece_name ?? ""} onChange={(v) => u({ piece_name: v })} placeholder={t("เช่น ชิ้นหน้า · สาย", "e.g. front panel · strap")} className="min-w-0 max-w-[240px] flex-1" inputClassName="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm" />}
                  </div>

                  <div className={rowCls}>
                    <span className={labCls}>{t("บล็อกตัด:", "Cut block:")}</span>
                    {readonly ? <span className="text-slate-600">{d.cut_block_code || "—"}</span> : (
                      <div className="flex-1 min-w-0 max-w-[220px]">
                        <CutBlockPicker code={d.cut_block_code} width={d.cut_width} length={d.cut_length}
                          onPick={(b) => u({
                            cut_block_id: b.source === "odoo" && /^\d+$/.test(b.id) ? Number(b.id) : null,
                            cut_block_code: b.code, cut_width: b.width ?? d.cut_width, cut_length: b.length ?? d.cut_length,
                          })} />
                      </div>
                    )}
                  </div>

                  <div className={rowCls}>
                    <span className={labCls}>{t("กว้าง×ยาว×ชิ้น:", "W×L×pcs:")}</span>
                    <input type="number" min={0} step="any" value={d.cut_width} disabled={readonly || !!d.cut_block_code}
                      title={d.cut_block_code ? t("ดึงจากบล็อกตัด — ถ้าจะแก้เอง ให้เอาบล็อกออกก่อน", "From the cut block — remove the block to edit") : t("กว้าง (ซม.)", "Width (cm)")}
                      onChange={(e) => u({ cut_width: Number(e.target.value) })} className={numCls.replace("w-24", "w-20")} />
                    <span className="text-slate-300">×</span>
                    <input type="number" min={0} step="any" value={d.cut_length} disabled={readonly || !!d.cut_block_code}
                      title={d.cut_block_code ? t("ดึงจากบล็อกตัด — ถ้าจะแก้เอง ให้เอาบล็อกออกก่อน", "From the cut block — remove the block to edit") : t("ยาว (ซม.)", "Length (cm)")}
                      onChange={(e) => u({ cut_length: Number(e.target.value) })} className={numCls.replace("w-24", "w-20")} />
                    <span className="text-slate-300">×</span>
                    <input type="number" min={0} step="any" value={d.pieces} disabled={readonly}
                      title={t("จำนวนชิ้นที่ตัดได้/ต้องใช้", "Pieces cut / needed")} onChange={(e) => u({ pieces: Number(e.target.value) })} className={numCls.replace("w-24", "w-16")} />
                  </div>

                  <div className={rowCls}>
                    <span className={labCls}>{t("% เผื่อเสีย:", "Waste %:")}</span>
                    <input type="number" min={0} step="any" value={d.waste_percent} disabled={readonly}
                      title={t("ค่าเริ่มต้นมาจากกลุ่มวัตถุดิบ — แก้ตรงนี้ = ใช้เฉพาะบรรทัดนี้ในสูตรนี้", "Default comes from the material group — editing here = this line only")}
                      onChange={(e) => u({ waste_percent: Number(e.target.value) })} className={numCls} />
                    <span className="text-[11px] text-slate-400">{t("ค่าเริ่มต้นมาจากกลุ่มวัตถุดิบ · แก้ที่นี่ = เฉพาะบรรทัดนี้", "Default from the material group · here = this line only")}</span>
                  </div>

                  <div className={rowCls}>
                    <span className={labCls}>{t("ปริมาณ:", "Qty:")}</span>
                    {lineCalc(d) == null ? (
                      <input type="number" min={0} step="any" value={d.qty} disabled={readonly}
                        onChange={(e) => u({ qty: Number(e.target.value) })} className={numCls} />
                    ) : (
                      <b className="text-emerald-700 tabular-nums">{r2(d.qty)}</b>
                    )}
                    <span className="text-slate-500">{uomLbl(d.uom)}</span>
                    {lineCalc(d) != null && <span className="text-[11px] text-slate-400">{t("ระบบคิดให้จากขนาด×ชิ้น×เผื่อเสีย", "Calculated from size × pcs × waste")}</span>}
                  </div>

                  {!readonly && <p className="text-[11px] text-slate-400 pt-1">{t("แก้แล้วมีผลกับตารางทันที · อย่าลืมกด บันทึกสูตร ที่หน้าหลัก · กด Ctrl+Z ย้อนได้", "Edits apply to the table right away · remember to Save · Ctrl+Z to undo")}</p>}
                </div>
              </div>
            )}
          </ERPModal>
        );
      })()}
    </>
  );
}
