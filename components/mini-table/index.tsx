"use client";

/**
 * MiniTable — ตารางเล็กกลาง (ของกลาง ERP)
 * --------------------------------------------------------------------------
 * ใช้กับตารางย่อย ๆ ในป๊อปอัป/แผงข้าง/แท็บ ที่ไม่ต้องหนักเท่า Universal DataTable
 * แต่ยังได้ ค้นหา + เรียงลำดับ + จัดกลุ่ม + เลือกหลายแถว มาให้ในตัวเสมอ
 *
 * กฎ CLAUDE.md: ห้ามทำตารางเล็กแยกเองทุกหน้า — หยิบตัวนี้ไปใช้
 *
 * วิธีใช้ (ย่อ):
 *   <MiniTable
 *     rows={data}
 *     rowKey={(r) => r.id}
 *     columns={[
 *       { key:"name", header:"ชื่อ", cell:(r)=>r.name, sortValue:(r)=>r.name, sortLabel:"ชื่อ" },
 *       { key:"qty",  header:"จำนวน", align:"right", width:"6rem",
 *         cell:(r)=>r.qty, sortValue:(r)=>r.qty, sortLabel:"จำนวน" },
 *     ]}
 *     searchText={(r) => `${r.code} ${r.name}`}      // เปิดช่องค้นหา
 *     groupBy={(r) => r.type}                         // เปิดปุ่มจัดกลุ่ม
 *     selectable selected={sel} onSelectedChange={setSel}
 *     actions={<button>...</button>}
 *     expandedKeys={open} renderExpanded={(r) => <Detail r={r} />}   // กางแถว (ผู้เรียกคุมว่ากางแถวไหน)
 *   />
 *
 * แบบแอป (opt-in): fill = สูงเต็มกล่องแม่ เลื่อนในตัว + หัวตารางติดบนสุด · stickyCols = ล็อกคอลัมน์ซ้าย n คอลัมน์ตอนเลื่อนขวา
 *   (ช่องว่าง/ขอบหลังช่องที่ล็อกถูกถมด้วยเงาสีพื้น · แถวทุกแถวกว้างเท่ากัน กันหัวตาราง/พื้นขาดตอนเลื่อนไกล)
 */
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CardZoom, type GalleryCols } from "@/components/gallery-columns";   // โหมดการ์ด: ซูม Ctrl+ลูกกลิ้ง (opt-in cardZoom)
import { useT } from "@/components/i18n";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { useAuthOptional } from "@/components/auth";
import { useToast } from "@/components/toast";
import { exportTable } from "@/lib/export";
import { buildMiniExport } from "@/lib/mini-table-export";
import { usePageStickyHead } from "@/components/data-table/page-sticky";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";   // ของกลาง: ติ๊กแล้วเข้าโหมดเลือก + Shift เลือกช่วง + กดค้าง

export type MiniColumn<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  width?: string;                       // grid track เช่น "6rem" | "1fr" | "1.5fr"
  sortValue?: (row: T) => string | number | null | undefined;   // ใส่เพื่อให้คอลัมน์นี้ "เรียงได้"
  sortLabel?: string;                   // ป้ายในเมนูเรียงลำดับ (ไม่ใส่ = ใช้ header ถ้าเป็น string)
  // ใช้กับตัวเลือกคอลัมน์ (useColumnPrefs / ColumnChooser) — ไม่ใช้ก็ไม่ต้องใส่
  label?: string;                       // ชื่อในเมนูเลือกคอลัมน์ (ไม่ใส่ = header ถ้าเป็นข้อความ)
  group?: string;                       // หมวดในเมนู
  locked?: boolean;                     // ซ่อนไม่ได้
  defaultHidden?: boolean;              // ซ่อนไว้ก่อน (ผู้ใช้เปิดเองได้)
  isNew?: boolean;                      // ป้าย "ใหม่" ในเมนู
  // ส่งออก Excel (ใช้เมื่อเปิด exportOpts) — ไม่ใส่ = ใช้ sortValue หรือข้อความในช่อง · ช่องที่เป็นปุ่ม/รูป ไม่ส่งออก
  exportValue?: (row: T) => string | number | null | undefined;
  noExport?: boolean;
  /** สิทธิ์ที่ต้องมีถึงจะส่งออกคอลัมน์นี้ (เช่น ทุน "products.cost.view") — ไม่มีสิทธิ์ = ตัดคอลัมน์ทิ้งตอนส่งออก */
  exportPermission?: string;
};
/** ช่องแถวสรุปของกลุ่ม: column key → ยอดรวมจากแถวในกลุ่ม (ดู prop groupCells) */
export type MiniGroupCells<T> = Record<string, (rows: T[]) => ReactNode>;

export type MiniTableProps<T> = {
  rows: T[];
  columns: MiniColumn<T>[];
  rowKey: (row: T) => string;

  // ค้นหา — ใส่ฟังก์ชันคืน text ที่ค้นได้ จึงจะมีช่องค้นหา
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** คุมคำค้นจากภายนอก (ใส่คู่กับ onSearchChange) — ใช้เมื่ออยากให้หลายตารางในหน้าเดียวกันค้นด้วยคำเดียวกัน
   *  เช่นบอร์ดจ่ายงาน: พิมพ์ครั้งเดียว กรองทั้งตาราง "รอจ่าย" และ "จ่ายแล้ว" */
  searchValue?: string;
  onSearchChange?: (v: string) => void;
  /** ซ่อนช่องค้นหาของตาราง (ยังกรองตาม searchValue อยู่) — ใช้เมื่อหน้ามีช่องค้นหาร่วมอันเดียวอยู่ด้านบนแล้ว */
  hideSearch?: boolean;
  /** คุมการเรียงจากภายนอก (ใส่คู่ onSortChange) — ใช้เมื่อลำดับต้องตรงกับที่อื่น เช่น ใบพิมพ์ หรือจำค่ารายคน
   *  sortKey "" = ลำดับเดิม · ไม่ส่ง = ตารางเก็บการเรียงเอง เหมือนเดิม */
  sortKey?: string;
  sortDir?: "asc" | "desc";
  onSortChange?: (key: string, dir: "asc" | "desc") => void;

  // จัดกลุ่ม — ใส่ฟังก์ชันคืนชื่อกลุ่ม จึงจะมีปุ่มจัดกลุ่ม
  groupBy?: (row: T) => string;
  groupLabel?: string;
  defaultGrouped?: boolean;
  /** ลำดับกลุ่ม (ไม่ใส่ = เรียงตามชื่อ) — คืนเลขน้อยขึ้นก่อน เช่น ตามลำดับป้าย, "ไม่มีป้าย" ไว้ท้าย */
  groupOrder?: (groupName: string) => number;
  /** คุมเปิด/ปิดจัดกลุ่มจากข้างนอก (ใส่คู่ onGroupedChange) — ปุ่มจัดกลุ่มในตารางกับปุ่มข้างนอกจะตรงกันเสมอ */
  grouped?: boolean;
  onGroupedChange?: (v: boolean) => void;
  /** ข้อความท้ายหัวกลุ่ม เช่น ยอดรวมของกลุ่ม */
  groupExtra?: (rows: T[]) => ReactNode;
  /** หัวกลุ่มแบบกำหนดเอง (เช่น รูป + รหัสสินค้าแม่ + ชื่อรุ่น) — ไม่ส่ง = ชื่อกลุ่มตัวหนังสือ */
  groupHead?: (groupName: string, rows: T[]) => ReactNode;
  /** ปุ่มท้ายหัวกลุ่ม (ต่อจากจำนวนแถว) เช่น "พิมพ์ทั้งรุ่น" — กดแล้วไม่กาง/ย่อกลุ่ม */
  groupActions?: (groupName: string, rows: T[]) => ReactNode;
  /** กดหัวกลุ่ม = กาง/ย่อกลุ่มนั้น + ปุ่ม "กางทั้งหมด / พับทั้งหมด" (พับทั้งหมด = เห็นแค่หัวกลุ่ม = ภาพรวม) */
  groupCollapsible?: boolean;
  /** แถวสรุปของกลุ่ม (โหมดตาราง) — key = MiniColumn.key · คอลัมน์ที่มีฟังก์ชัน = หัวกลุ่มโชว์ยอดรวมตรงคอลัมน์นั้น
   *  ชื่อกลุ่ม (groupHead) คร่อมคอลัมน์ซ้ายที่ยังไม่มีช่องสรุป · groupExtra ขึ้นบรรทัดที่สองใต้ชื่อ · โหมดการ์ดใช้หัวกลุ่มบรรทัดเดียวเหมือนเดิม */
  groupCells?: MiniGroupCells<T>;

  // เลือกหลายแถว (controlled)
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (next: Set<string>) => void;

  // คลิกแถว (เช่น เปิดรายละเอียด)
  onRowClick?: (row: T) => void;

  // กางแถว — แถวที่ key อยู่ใน expandedKeys จะโชว์ renderExpanded(row) เต็มความกว้างใต้แถว
  //   ผู้เรียกคุมเองว่ากางแถวไหน (เช่น onRowClick สลับ key เข้า/ออก) · ไม่ใส่ = ตารางเหมือนเดิมทุกอย่าง
  expandedKeys?: Set<string>;
  renderExpanded?: (row: T) => ReactNode;
  /** กดทีละช่อง — ใส่แล้วแต่ละช่องกดได้เอง (ไม่ไหลไปเป็นการกดแถว) เช่น กดช่องซื้อของ = กางรายละเอียดวัตถุดิบ */
  onCellClick?: (row: T, colKey: string) => void;
  /** ช่องที่กำลังเปิดรายละเอียดอยู่ของแถวนั้น (ไฮไลต์ให้รู้ว่ากดช่องไหน) */
  activeCell?: (row: T) => string | null | undefined;
  /** แถวที่กำลังเปิดดูอยู่ (เช่น เปิดลิ้นชักของแถวนี้) — ไฮไลต์ทั้งแถว/การ์ด ให้รู้ว่ากำลังดูใบไหน */
  activeRow?: (row: T) => boolean;
  /** แจ้งลำดับแถวที่เห็นจริง (หลังค้น/เรียง/พับกลุ่ม) — ใช้ทำปุ่มลูกศรเลื่อนไปใบก่อน/ถัดไปตามที่ตาเห็น */
  onVisibleRowsChange?: (rows: T[]) => void;

  // ส่วนหัว
  title?: ReactNode;
  actions?: ReactNode;                  // มุมขวาบน เช่น ปุ่มสร้าง
  countUnit?: string;                   // หน่วยนับ เช่น "รายการ"

  // สถานะว่าง
  emptyText?: ReactNode;
  noMatchText?: (q: string) => ReactNode;

  // หน้าตา
  dense?: boolean;
  /** แถวสลับสี (ค่าเริ่มต้น เปิด) */
  zebra?: boolean;
  /** ซ่อนแถบเครื่องมือเหนือตาราง (เรียง / จัดกลุ่ม) — ยังเรียง/จัดกลุ่มตามค่าที่ส่งมาได้ */
  hideToolbar?: boolean;
  /** แถวสูง + ช่องติ๊กใหญ่ สำหรับจอสัมผัส (iPad) */
  touch?: boolean;
  /** "cards" = 1 แถว = 1 การ์ด (ใช้ renderCard) ยังค้นหา/เรียง/จัดกลุ่ม/เลือก/กางได้เหมือนตาราง — เช่น iPad แนวตั้ง */
  layout?: "table" | "cards";
  renderCard?: (row: T) => ReactNode;
  /** การ์ดแบบหยิบเลือก (คู่ layout "cards" + selectable): กดทั้งใบ = ติ๊ก · ช่องติ๊กลอยมุมซ้ายบน ไม่เว้นซ้าย · เนื้อการ์ดชิดขอบ (รูปเต็มใบได้) */
  cardPick?: boolean;
  /** เรียงแบบพิเศษที่ไม่ผูกคอลัมน์ (เช่น "เลือกล่าสุดก่อน") — อยู่บนสุดของเมนูเรียง · ป้ายใส่เต็มเอง · ทางเดียว (ไม่มีปุ่มสลับทิศ) */
  extraSorts?: { key: string; label: string; compare: (a: T, b: T) => number }[];
  maxHeightClass?: string;              // เช่น "max-h-[calc(100vh-210px)]"
  className?: string;
  footnote?: ReactNode;

  // ปรับความกว้างคอลัมน์ได้ (ลากขอบหัวคอลัมน์) — opt-in · ใส่ storageKey เพื่อจำค่าไว้ในเครื่อง
  resizable?: boolean;
  storageKey?: string;

  /** เต็มที่ว่างที่เหลือในกล่องแม่ (กล่องแม่ต้อง flex-col + สูงตายตัว — ตารางเป็น flex-1) — เลื่อนในตัวเอง + หัวตารางติดอยู่บนสุด */
  fill?: boolean;
  /** ล็อกคอลัมน์ซ้าย n คอลัมน์ (นับเฉพาะคอลัมน์ข้อมูล — ช่องติ๊กล็อกให้เองถ้ามี) ตอนเลื่อนซ้าย-ขวา */
  stickyCols?: number;
  /**
   * หัวตารางค้าง (สเปกช่องทางขาย v2 · ล็อกหัวตาราง 2026-12-05): หัวคอลัมน์ติดบนสุดของกรอบตาราง + ล็อกคอลัมน์ซ้าย 1 คอลัมน์ (ถ้าไม่ได้ตั้ง stickyCols)
   * ใช้คู่ maxHeightClass → กรอบเลื่อนเป็นตัวตาราง (ชื่อ/แถบเครื่องมืออยู่นอกกรอบ ไม่เลื่อนหาย) · ไม่ใส่ maxHeightClass = แค่ล็อกคอลัมน์ซ้าย
   * "page" = เลื่อนทั้งหน้า (ไม่มีกรอบเลื่อนซ้อน) หัวคอลัมน์ติดใต้แถบเมนูบนสุด — แบบเดียวกับ DataTable stickyMode="page" (2026-12-06 ศูนย์ออเดอร์) · ห้ามใช้ในลิ้นชัก/ป๊อป
   */
  stickyHeader?: boolean | "page";
  /** วาด actions ต่อท้ายแถวเครื่องมือ (เรียง/จัดกลุ่ม) ในแถวเดียวกัน — ประหยัดที่ */
  inlineActions?: boolean;
  /** เลื่อนในตาราง (เฉพาะ fill) — ส่ง scrollTop ไว้ซ่อน/โชว์ของเหนือตาราง */
  onScrollTop?: (top: number, el: HTMLDivElement) => void;
  /** โหมดการ์ด: วางเป็นตารางหลายคอลัมน์ (ค่า CSS grid-template-columns เช่น "repeat(auto-fill,minmax(240px,1fr))") · การ์ดที่กางเต็มแถว */
  cardGrid?: string;
  /** โหมดการ์ด: ปุ่ม − N + และ Ctrl+ลูกกลิ้ง ย่อ/ขยาย (ของกลาง มุมมองการ์ดกลาง · จำรายคน) — ใส่แล้วไม่ต้องใส่ cardGrid
   *  scope = ชื่อจำค่า (ไม่ซ้ำหน้าอื่น) · minPx = การ์ดเล็กสุดก่อนลดจำนวนต่อแถว */
  cardZoom?: { scope: string; initial?: GalleryCols; minPx?: number };
  /** คุมความกว้างคอลัมน์จากข้างนอก (เช่น เก็บในมุมมองด่วน) — ใส่คู่ onWidthsChange · ไม่ใส่ = จำใน localStorage ตาม storageKey แบบเดิม */
  widths?: Record<string, number>;
  onWidthsChange?: (w: Record<string, number>) => void;
  /** พอดีเนื้อหา — คอลัมน์ที่ตั้งยืด (fr) ใช้ความกว้างขั้นต่ำแทน ไม่ยืดกินที่ว่างทั้งจอ */
  fitContent?: boolean;
  /** ตารางยาว (หลายร้อยแถว): ไม่วาดแถวที่อยู่นอกจอ (CSS content-visibility) — เลื่อนลื่นขึ้นมาก
   *  ⚠️ มีผลเฉพาะ fill / stickyCols (ต้องวัดความกว้างแถวได้) · ในช่องห้ามมี popup แบบ absolute/fixed ที่ไม่ผ่าน portal (จะโดนตัดขอบแถว) */
  lazyRows?: boolean;
  /** เมนูที่หัวคอลัมน์ (ปุ่ม ⋮) — เรียง (คอลัมน์ที่เรียงได้) · พอดีเนื้อหา/คืนความกว้าง (เมื่อ resizable) · ย้ายซ้าย/ขวา + ซ่อน (เมื่อส่งตัวจัดการมา)
   *  ตารางไม่ได้ถือรายการคอลัมน์เอง → ย้าย/ซ่อน ให้หน้าเจ้าของเป็นคนเปลี่ยน columns (เช่น เก็บลงมุมมอง) */
  columnMenu?: { onMove?: (key: string, dir: -1 | 1) => void; onHide?: (key: string) => void; canHide?: (key: string) => boolean };
  /** ปุ่ม "⬇ Excel" ในแถบเครื่องมือ (opt-in) — ส่งออกแถวที่เห็น (หรือที่ติ๊กไว้) · ตัดคอลัมน์ที่ไม่มีสิทธิ์ · บันทึกประวัติการส่งออก
   *  filename = ชื่อไฟล์ (ไม่ต้องใส่ .xlsx) · entityType = ชื่อชนิดข้อมูลในประวัติ · permission = สิทธิ์ส่งออก (ไม่มี = ไม่โชว์ปุ่ม) */
  exportOpts?: { filename: string; entityType: string; permission?: string; format?: "excel" | "csv" };
};

type Dir = "asc" | "desc";

export function MiniTable<T>(props: MiniTableProps<T>) {
  const {
    rows, columns, rowKey, searchText, searchPlaceholder: searchPlaceholderProp, searchValue, onSearchChange, hideSearch,
    sortKey: sortKeyProp, sortDir: sortDirProp, onSortChange,
    groupBy, groupLabel: groupLabelProp, defaultGrouped = true, groupOrder, grouped: groupedProp, onGroupedChange, groupExtra, groupHead, groupActions, groupCollapsible, groupCells,
    selectable, selected, onSelectedChange, onRowClick, expandedKeys, renderExpanded, onCellClick, activeCell, activeRow, onVisibleRowsChange,
    title, actions, countUnit: countUnitProp,
    emptyText: emptyTextProp, noMatchText,
    dense, zebra = true, hideToolbar, touch, layout = "table", renderCard, cardPick, extraSorts, maxHeightClass = "", className = "", footnote,
    resizable, storageKey, fill, stickyCols: stickyColsProp = 0, stickyHeader, inlineActions, onScrollTop, cardGrid, cardZoom, widths: widthsCtl, onWidthsChange, fitContent, lazyRows, columnMenu,
    exportOpts,
  } = props;
  const auth = useAuthOptional();
  const can = (perm: string) => !!auth?.can(perm as Parameters<NonNullable<typeof auth>["can"]>[0]);
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const canExport = !!exportOpts && (!exportOpts.permission || can(exportOpts.permission));
  // ข้อความระบบ 2 ภาษา (ของกลาง i18n) — ผู้เรียกส่งคำของตัวเองมาแทนได้
  const t = useT();
  const searchPlaceholder = searchPlaceholderProp ?? t("ค้นหา…", "Search…");
  const groupLabel = groupLabelProp ?? t("จัดกลุ่ม", "Group");
  const countUnit = countUnitProp ?? t("รายการ", "items");
  const emptyText = emptyTextProp ?? t("ไม่มีข้อมูล", "No data");

  const sortable = columns.filter((c) => c.sortValue);
  const [closedG, setClosedG] = useState<Set<string>>(() => new Set());   // กลุ่มที่ย่ออยู่ (groupCollapsible)
  const [qInner, setQInner] = useState("");
  // คุมจากภายนอกถ้าส่ง searchValue มา (ไม่ส่ง = ตารางเก็บคำค้นเอง เหมือนเดิม)
  const q = searchValue ?? qInner;
  const setQ = (v: string) => { if (onSearchChange) onSearchChange(v); else setQInner(v); };
  const [sortKeyInner, setSortKeyInner] = useState<string>("");   // "" = ลำดับเดิม
  const [dirInner, setDirInner] = useState<Dir>("asc");
  // คุมจากภายนอกถ้าส่ง sortKey มา (แบบเดียวกับ searchValue / grouped)
  const sortKey = sortKeyProp ?? sortKeyInner;
  const dir = sortDirProp ?? dirInner;
  const setSort = (k: string, d: Dir) => { if (onSortChange) onSortChange(k, d); else { setSortKeyInner(k); setDirInner(d); } };
  const [groupedInner, setGroupedInner] = useState(defaultGrouped);
  const grouped = groupedProp ?? groupedInner;
  const setGrouped = (v: boolean) => { if (onGroupedChange) onGroupedChange(v); else setGroupedInner(v); };

  // ความกว้างที่ผู้ใช้ลากปรับ (px ต่อ key) — โหลด/บันทึกจาก localStorage ถ้ามี storageKey
  const [widthsInner, setWidthsInner] = useState<Record<string, number>>({});
  // ระหว่างลาก = ร่างในตารางเอง (ไม่ส่งออกทุกการขยับเมาส์ — หน้าใหญ่จะได้ไม่กระตุก) · ปล่อยเมาส์แล้วค่อยส่งออก
  const [dragW, setDragW] = useState<{ key: string; w: number } | null>(null);
  const widthsBase = widthsCtl ?? widthsInner;
  const widths = dragW ? { ...widthsBase, [dragW.key]: dragW.w } : widthsBase;
  const widthsRef = useRef(widthsBase); widthsRef.current = widthsBase;
  // ตั้งค่าแบบเดียวกับ setState (รับฟังก์ชันได้) — คุมจากข้างนอก = ส่งค่าใหม่ออกไป
  const setWidths = (next: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>)) => {
    const v = typeof next === "function" ? next(widthsRef.current) : next;
    widthsRef.current = v;
    if (onWidthsChange) onWidthsChange(v); else setWidthsInner(v);
  };
  const lsKey = storageKey && !onWidthsChange ? `minitable:w:${storageKey}` : "";
  useEffect(() => {
    if (!resizable || !lsKey) return;
    try { const s = localStorage.getItem(lsKey); if (s) setWidths(JSON.parse(s)); } catch { /* ignore */ }
  }, [resizable, lsKey]);
  useEffect(() => {
    if (!resizable || !lsKey) return;
    try { localStorage.setItem(lsKey, JSON.stringify(widthsBase)); } catch { /* ignore */ }
  }, [widthsBase, resizable, lsKey]);

  // ลากเส้นแบ่งหัวคอลัมน์เพื่อปรับความกว้าง — pointer = เมาส์ + นิ้ว (iPad) + ปากกา
  //   แตะ/คลิกเส้นแบ่ง 2 ครั้งติดกัน (ไม่ได้ลาก) = พอดีเนื้อหา
  const dragRef = useRef<{ key: string; startX: number; startW: number } | null>(null);
  const lastTapRef = useRef<{ key: string; t: number } | null>(null);
  const startResize = (key: string) => (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const headerCell = (e.currentTarget as HTMLElement).parentElement as HTMLElement;
    // เผื่อหน้าใช้ CSS zoom (ขนาดตัวอักษรของบอร์ด): ความกว้างจริง = offsetWidth · ระยะเมาส์ต้องหารด้วยอัตรา zoom
    const zoom = headerCell.offsetWidth ? headerCell.getBoundingClientRect().width / headerCell.offsetWidth || 1 : 1;
    dragRef.current = { key, startX: e.clientX, startW: headerCell.offsetWidth || headerCell.getBoundingClientRect().width };
    const pid = e.pointerId;
    let last: number | null = null;
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current; if (!d || ev.pointerId !== pid) return;
      if (last == null && Math.abs(ev.clientX - d.startX) < 3) return;   // ขยับนิดเดียว (มือสั่นตอนดับเบิลคลิก) ยังไม่นับว่าลาก
      last = Math.max(48, Math.round(d.startW + (ev.clientX - d.startX) / zoom));
      setDragW({ key: d.key, w: last });
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      const d = dragRef.current; dragRef.current = null;
      document.removeEventListener("pointermove", onMove); document.removeEventListener("pointerup", onUp); document.removeEventListener("pointercancel", onUp);
      document.body.style.cursor = ""; document.body.style.userSelect = "";
      if (d && last != null) { const w = last; setWidths((prev) => ({ ...prev, [d.key]: w })); lastTapRef.current = null; }
      else if (ev.type === "pointerup") {
        const now = Date.now(); const lt = lastTapRef.current;
        if (lt && lt.key === key && now - lt.t < 450) { lastTapRef.current = null; fitColumn(key); }
        else lastTapRef.current = { key, t: now };
      }
      setDragW(null);
    };
    document.addEventListener("pointermove", onMove); document.addEventListener("pointerup", onUp); document.addEventListener("pointercancel", onUp);
    document.body.style.cursor = "col-resize"; document.body.style.userSelect = "none";
  };
  const resetWidths = () => setWidths({});

  // ---- ล็อกหัว/คอลัมน์ซ้าย: วัดตำแหน่งจริงของหัวคอลัมน์ (ความกว้างแบบ fr ต้องวัดหลังวาง) ----
  const scrollerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const stickyCols = stickyColsProp || (stickyHeader ? 1 : 0);
  const pageHead = stickyHeader === "page" && !fill && layout !== "cards";   // หัวค้างแบบเลื่อนทั้งหน้า (components/data-table/page-sticky)
  usePageStickyHead(pageHead, scrollerRef, headerRef);
  const boxed = !!stickyHeader && !pageHead && !!maxHeightClass && !fill;   // หัวค้างในกรอบ: ย้ายความสูงสูงสุด + ที่เลื่อนไปไว้ที่ตัวตาราง
  const lockN = stickyCols > 0 ? stickyCols + (selectable ? 1 : 0) : 0;   // จำนวนช่อง (รวมช่องติ๊ก) ที่ล็อก
  const [lockLefts, setLockLefts] = useState<number[]>([]);
  const [rowMinW, setRowMinW] = useState(0);   // กว้างจริงที่ต้องใช้ → แถวทุกแถวกว้างเท่ากัน (หัว/พื้นไม่ขาดตอนเลื่อนขวา)
  const [viewW, setViewW] = useState(0);       // ความกว้างที่มองเห็น → แผงกางแถวกว้างเท่าจอ ไม่เลื่อนหายตอนเลื่อนขวา
  const measureOn = !!fill || lockN > 0;
  const colSig = columns.map((c) => `${c.key}:${c.width ?? ""}`).join("|") + JSON.stringify(widths) + (selectable ? "s" : "") + (fitContent ? "f" : "");
  useLayoutEffect(() => {
    if (!measureOn) return;
    const measure = () => {
      const h = headerRef.current, sc = scrollerRef.current;
      if (!h || !sc) return;
      const prev = h.style.minWidth; h.style.minWidth = "0px";
      const need = h.scrollWidth;
      // offsetLeft (หน่วย CSS จริงของแถวหัว) ไม่ใช่ getBoundingClientRect — หน้าที่ใช้ CSS zoom จะได้ไม่เพี้ยน
      const lefts = (Array.from(h.children) as HTMLElement[]).slice(0, lockN).map((k) => k.offsetLeft);
      h.style.minWidth = prev;
      setRowMinW(need > sc.clientWidth + 1 ? need : 0);
      setLockLefts((old) => (old.join() === lefts.join() ? old : lefts));
      setViewW(sc.clientWidth);
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && scrollerRef.current) ro.observe(scrollerRef.current);
    return () => ro?.disconnect();
  }, [measureOn, colSig, lockN, rows.length]);
  // ช่องที่ล็อก: sticky + พื้นทึบ + เงาสีพื้นถมขอบซ้าย/ช่องว่างขวา (ไม่งั้นเห็นเนื้อหาลอดใต้) + เส้นแบ่งหลังช่องสุดท้าย
  //   kind "cell"/"check" = ช่องในแถว → ยืดเต็มความสูงแถว (เดิมทึบแค่ตรงกลาง → ของคอลัมน์อื่นลอดบน/ล่าง ดูเป็นการ์ดลอย) + มุมเหลี่ยม
  const lockStyle = (i: number, bg: string, kind?: "cell" | "check"): CSSProperties | undefined => {
    // ตารางไม่ล้นจอ (ไม่มีเลื่อนซ้าย-ขวา) = ไม่ต้องล็อก — ไม่สร้างช่อง sticky หลายร้อยชิ้นให้เบราว์เซอร์แบกตอนเลื่อนขึ้นลง
    if (i >= lockN || lockLefts[i] == null || !rowMinW) return undefined;
    const sh = [`8px 0 0 0 ${bg}`];
    if (i === 0) sh.unshift(`-12px 0 0 0 ${bg}`);
    if (i === lockN - 1) { sh[sh.length - 1] = `7px 0 0 0 ${bg}`; sh.push("8px 0 0 0 #e2e8f0"); }   // เส้นแบ่งอยู่ในช่องว่าง gap-2 (8px) พอดี ไม่ล้นเข้าคอลัมน์ถัดไป
    const base: CSSProperties = { position: "sticky", left: lockLefts[i], zIndex: 5, backgroundColor: bg, boxShadow: sh.join(", ") };
    if (kind === "check") return { ...base, alignSelf: "stretch", display: "flex", alignItems: "center", justifyContent: "center" };
    // ตัดระยะยื่น -mx-1/px-1 (ไว้ไฮไลต์ตอนกดช่อง) ออก → กล่องเท่าช่องตารางพอดี เงาถมแค่ช่องว่าง ไม่ทับต้นคอลัมน์ถัดไป
    if (kind === "cell") return { ...base, alignSelf: "stretch", display: "flex", flexDirection: "column", justifyContent: "center", borderRadius: 0, marginLeft: 0, marginRight: 0, paddingLeft: 0, paddingRight: 0 };
    return base;
  };
  const rowW: CSSProperties | undefined = rowMinW ? { minWidth: rowMinW } : undefined;

  const sel = selected ?? EMPTY;
  const setSel = (next: Set<string>) => onSelectedChange?.(next);

  // กรองด้วยคำค้น
  const qq = q.trim().toLowerCase();
  const filtered = useMemo(
    () => (qq && searchText ? rows.filter((r) => searchText(r).toLowerCase().includes(qq)) : rows),
    [rows, qq, searchText],
  );

  // เรียงลำดับ
  const extraSort = extraSorts?.find((s) => s.key === sortKey);
  const sorted = useMemo(() => {
    if (extraSort) return [...filtered].sort(extraSort.compare);
    const col = sortable.find((c) => c.key === sortKey);
    if (!col?.sortValue) return filtered;
    const sv = col.sortValue;
    const mul = dir === "desc" ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const va = sv(a), vb = sv(b);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * mul;
      return String(va ?? "").localeCompare(String(vb ?? ""), "th") * mul;
    });
  }, [filtered, sortKey, dir, sortable, extraSort]);

  // จัดกลุ่ม
  const groups = useMemo<{ name: string; rows: T[] }[]>(() => {
    if (!groupBy || !grouped) return [{ name: "", rows: sorted }];
    const map = new Map<string, T[]>();
    const none = t("ไม่ระบุ", "Unspecified");
    for (const r of sorted) { const g = groupBy(r) || none; (map.get(g) ?? map.set(g, []).get(g)!).push(r); }
    return [...map.entries()].map(([name, rs]) => ({ name, rows: rs }))
      .sort((a, b) => (groupOrder ? groupOrder(a.name) - groupOrder(b.name) : 0) || a.name.localeCompare(b.name, "th"));
  }, [sorted, groupBy, grouped, groupOrder, t]);

  // คลิกหัวคอลัมน์เพื่อเรียง (เฉพาะคอลัมน์ที่มี sortValue) — สลับ asc/desc
  const toggleSort = (key: string) => {
    if (sortKey === key) setSort(key, dir === "asc" ? "desc" : "asc");
    else setSort(key, "asc");
  };

  const allKeys = sorted.map(rowKey);
  const allSel = allKeys.length > 0 && allKeys.every((k) => sel.has(k));
  const setKeys = (keys: string[], on: boolean) => { const n = new Set(sel); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); setSel(n); };
  // เลือกหลายแถว (ของกลาง select-mode): กดช่องติ๊ก/แถว = สลับ · Shift+กด = ทั้งช่วงตามลำดับที่เห็น (ข้ามกลุ่มที่พับ) · ติ๊กแล้วเข้าโหมดเลือกเอง (ไม่มีปุ่ม "เลือก") · มือถือกดค้าง
  const visibleKeys = useMemo(() => groups.filter((g) => !(groupCollapsible && closedG.has(g.name))).flatMap((g) => g.rows).map(rowKey),
    [groups, groupCollapsible, closedG, rowKey]);
  const visibleCbRef = useRef(onVisibleRowsChange); visibleCbRef.current = onVisibleRowsChange;
  useEffect(() => { visibleCbRef.current?.(groups.filter((g) => !(groupCollapsible && closedG.has(g.name))).flatMap((g) => g.rows)); }, [groups, groupCollapsible, closedG]);
  const sm = useSelectMode({ order: visibleKeys, selected: sel, onChange: setSel, enabled: !!selectable });
  const selMode = !!selectable && sm.mode;
  const pickKey = (k: string, e?: { shiftKey?: boolean }) => sm.pick(k, e);
  // ช่องติ๊กกดได้ทั้งช่อง (สูงเต็มแถว) — ไม่ต้องเล็งกล่องเล็ก · กดแล้วไม่เปิดรายละเอียด
  const checkProps = (k: string) => ({
    onClick: (e: React.MouseEvent) => { e.stopPropagation(); pickKey(k, e); },
    onMouseDown: (e: React.MouseEvent) => { if (e.shiftKey) e.preventDefault(); },
  });

  // grid template — เพิ่มช่อง checkbox นำหน้าถ้าเลือกได้ · คอลัมน์ที่ลากปรับแล้วใช้ px
  // พอดีเนื้อหา: minmax(ขั้นต่ำ, …fr) → ขั้นต่ำ · fr ล้วน → 10rem (แถวแต่ละแถวเป็น grid แยก ต้องเป็นค่าตายตัว ไม่งั้นคอลัมน์ไม่ตรงกัน)
  const fitTrack = (w: string) => {
    if (!/fr\b/.test(w)) return w;
    const m = w.match(/^minmax\(\s*([^,]+?)\s*,/);
    return m && !/fr\b/.test(m[1]) ? m[1] : "10rem";
  };
  const colTrack = (c: MiniColumn<T>) => (resizable && widths[c.key] != null ? `${widths[c.key]}px` : fitContent ? fitTrack(c.width ?? "1fr") : (c.width ?? "1fr"));
  const tmpl = (selectable ? "2.25rem " : "") + columns.map(colTrack).join(" ");
  const padY = touch ? "py-3" : dense ? "py-1.5" : "py-2";
  // แถวนอกจอ: เบราว์เซอร์ข้ามการจัดวาง/วาด · สูงประมาณไว้ก่อน แล้วจำความสูงจริงหลังเคยเห็น (auto) — แถบเลื่อนไม่กระโดด
  const lazyStyle: CSSProperties | undefined = lazyRows && measureOn ? { contentVisibility: "auto", containIntrinsicSize: `auto ${touch ? 72 : dense ? 44 : 56}px` } : undefined;
  const boxCls = touch || selMode ? "w-5 h-5 accent-rose-600" : "w-4 h-4 accent-rose-600";
  // ยืดช่องติ๊กให้สูงเต็มแถว (ชดเชย padding บน-ล่างของแถว) → พื้นที่กดกว้าง
  const checkStretch = touch ? "-my-3 py-3" : dense ? "-my-1.5 py-1.5" : "-my-2 py-2";
  const cards = layout === "cards" && !!renderCard;
  const alignCls = (a?: string) => (a === "right" ? "text-right justify-end" : a === "center" ? "text-center justify-center" : "");

  // ---- เมนูหัวคอลัมน์ (⋮) ----
  const [colMenu, setColMenu] = useState<string | null>(null);
  const colMenuAnchor = useRef<HTMLElement | null>(null);
  // พอดีเนื้อหา: วัดความกว้างจริงของทุกช่องในคอลัมน์นี้ (หัว + แถว) แบบ max-content แล้วตั้งเป็นความกว้างคอลัมน์
  const fitColumn = (key: string) => {
    const root = scrollerRef.current;
    if (!root) return;
    let max = 0;
    root.querySelectorAll<HTMLElement>(`[data-col="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : key}"]`).forEach((el) => {
      const prev = el.style.width;
      el.style.width = "max-content";
      max = Math.max(max, el.offsetWidth);
      el.style.width = prev;
    });
    if (max) setWidths((w) => ({ ...w, [key]: Math.max(48, Math.min(600, Math.ceil(max) + 6)) }));
  };
  const menuCol = colMenu ? columns.find((c) => c.key === colMenu) : undefined;
  const menuIdx = menuCol ? columns.indexOf(menuCol) : -1;
  const menuItem = "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-transparent";
  const closeMenu = () => setColMenu(null);
  const ColMenu = menuCol && (
    <FloatingDropdown anchorRef={colMenuAnchor} open onClose={closeMenu} minWidth={200}>
      <div className="rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
        <div className="px-3 pb-1 pt-0.5 text-[11px] text-slate-400">{typeof menuCol.header === "string" ? menuCol.header : t("คอลัมน์", "Column")}</div>
        {menuCol.sortValue && <>
          <button type="button" className={menuItem} onClick={() => { setSort(menuCol.key, "asc"); closeMenu(); }}>▲ {t("เรียง น้อย → มาก", "Sort low → high")}</button>
          <button type="button" className={menuItem} onClick={() => { setSort(menuCol.key, "desc"); closeMenu(); }}>▼ {t("เรียง มาก → น้อย", "Sort high → low")}</button>
          {sortKey === menuCol.key && <button type="button" className={menuItem} onClick={() => { setSort("", dir); closeMenu(); }}>↺ {t("เลิกเรียง (ลำดับเดิม)", "Clear sort")}</button>}
        </>}
        {columnMenu?.onMove && <>
          <div className="my-1 border-t border-slate-100" />
          <button type="button" className={menuItem} disabled={menuIdx <= 0} onClick={() => { columnMenu.onMove!(menuCol.key, -1); closeMenu(); }}>← {t("ย้ายไปซ้าย", "Move left")}</button>
          <button type="button" className={menuItem} disabled={menuIdx >= columns.length - 1} onClick={() => { columnMenu.onMove!(menuCol.key, 1); closeMenu(); }}>→ {t("ย้ายไปขวา", "Move right")}</button>
        </>}
        {resizable && <>
          <div className="my-1 border-t border-slate-100" />
          <button type="button" className={menuItem} onClick={() => { fitColumn(menuCol.key); closeMenu(); }}>↔ {t("พอดีเนื้อหา", "Fit to content")}</button>
          {widths[menuCol.key] != null && (
            <button type="button" className={menuItem} onClick={() => { setWidths((w) => { const n = { ...w }; delete n[menuCol.key]; return n; }); closeMenu(); }}>↺ {t("คืนความกว้างเดิม", "Reset width")}</button>
          )}
        </>}
        {columnMenu?.onHide && (columnMenu.canHide?.(menuCol.key) ?? true) && <>
          <div className="my-1 border-t border-slate-100" />
          <button type="button" className={`${menuItem} text-rose-600`} onClick={() => { columnMenu.onHide!(menuCol.key); closeMenu(); }}>🙈 {t("ซ่อนคอลัมน์นี้", "Hide column")}</button>
        </>}
      </div>
    </FloatingDropdown>
  );

  const HeaderCell = (
    <div ref={headerRef} className={`grid gap-2 px-3 py-2 bg-slate-100 text-[11px] font-semibold text-slate-600 ${fill || boxed ? "sticky top-0 z-20 shadow-[0_1px_0_0_#e2e8f0]" : pageHead ? "relative z-20 [&.dt-head-stuck]:shadow-[0_3px_6px_-3px_rgba(15,23,42,0.25)]" : measureOn ? "relative" : ""}`} style={{ gridTemplateColumns: tmpl, ...rowW }}>
      {selectable && (
        <span className="flex justify-center" style={lockStyle(0, HEAD_BG)}>
          <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(allKeys))} className={boxCls} />
        </span>
      )}
      {columns.map((c, ci) => {
        const ls = lockStyle(ci + (selectable ? 1 : 0), HEAD_BG);
        const canSort = !!c.sortValue;
        const active = sortKey === c.key;
        // เส้นแบ่งที่มองเห็นตลอด (เดิมเป็นแถบล่องหน เห็นเฉพาะตอนชี้) · ชี้/ลาก = เส้นเข้ม · iPad พื้นที่จับกว้างขึ้น
        const dragging = dragW?.key === c.key;
        const handle = resizable ? (
          <span onPointerDown={startResize(c.key)} title={t("ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = พอดีเนื้อหา", "Drag to resize · double-click to fit")}
            className={`group/rs absolute right-0 top-0 flex h-full ${touch ? "w-5" : "w-3"} cursor-col-resize touch-none justify-end`}>
            <span className={`h-full rounded-full transition-colors ${dragging ? "w-0.5 bg-rose-500" : "w-px bg-slate-300 group-hover/rs:w-0.5 group-hover/rs:bg-rose-400"}`} />
          </span>
        ) : null;
        const wrapCls = `group/h flex items-center gap-1 ${resizable ? `relative overflow-hidden ${touch ? "pr-5" : "pr-3"}` : ""} ${alignCls(c.align)}`;
        const head = resizable ? <span className="truncate">{c.header}</span> : c.header;   // truncate เฉพาะตอน resizable (กันกระทบตารางเดิม)
        const menuBtn = columnMenu ? (
          <button type="button" onClick={(e) => { e.stopPropagation(); colMenuAnchor.current = e.currentTarget; setColMenu((o) => (o === c.key ? null : c.key)); }}
            title={t("ตัวเลือกคอลัมน์ (เรียง · ย้าย · พอดีเนื้อหา · ซ่อน)", "Column options")}
            className={`shrink-0 rounded px-1 leading-none text-slate-400 hover:bg-slate-200 hover:text-slate-700 ${colMenu === c.key ? "bg-slate-200 text-slate-700" : touch ? "" : "opacity-0 group-hover/h:opacity-100 focus:opacity-100"}`}>⋮</button>
        ) : null;
        if (!canSort) return <span key={c.key} data-col={c.key} className={wrapCls} style={ls}>{head}{menuBtn}{handle}</span>;
        return (
          <span key={c.key} data-col={c.key} className={wrapCls} style={ls}>
            <button type="button" onClick={() => toggleSort(c.key)} title={t("คลิกเพื่อเรียง", "Click to sort")} className={`inline-flex items-center gap-1 min-w-0 hover:text-slate-900 ${active ? "text-rose-600" : ""}`}>
              {head}
              <span className="text-[9px] leading-none shrink-0">{active ? (dir === "asc" ? "▲" : "▼") : "↕"}</span>
            </button>
            {menuBtn}
            {handle}
          </span>
        );
      })}
    </div>
  );

  const Row = (r: T, idx: number) => {
    const k = rowKey(r);
    const on = sel.has(k);
    const open = !!renderExpanded && !!expandedKeys?.has(k);
    // พื้นทึบของช่องที่ล็อก = สีที่ตาเห็นจริงของแถว (พื้นแถวโปร่ง 30–40% บนขาว) → ต่อกับขอบบน/ล่างของแถวเนียน ไม่เห็นเป็นกล่อง
    const cur = !!activeRow?.(r);
    const lockBg = on ? "#fff9fa" : cur ? "#eef6ff" : open ? "#fafcff" : zebra && idx % 2 ? "#fdfeff" : "#ffffff";
    const line = (
      <div key={open ? undefined : k} onClick={selMode ? (e) => pickKey(k, e) : onRowClick ? () => onRowClick(r) : undefined}
        {...(selectable ? sm.pressProps(k) : {})}
        aria-current={cur || undefined} className={`grid gap-2 px-3 ${padY} items-center ${cur ? "shadow-[inset_3px_0_0_#0284c7]" : ""} ${on ? "bg-rose-50/40" : cur ? "bg-sky-50" : open ? "bg-blue-50/30" : zebra && idx % 2 ? "bg-slate-50/30" : "bg-white"} ${selMode ? "cursor-pointer select-none hover:bg-rose-50/30" : onRowClick ? "cursor-pointer hover:bg-blue-50/40" : ""}`}
        style={{ gridTemplateColumns: tmpl, ...rowW, ...lazyStyle }}>
        {selectable && (
          <span className={`flex cursor-pointer items-center justify-center self-stretch rounded hover:bg-slate-100/70 ${checkStretch}`} {...checkProps(k)} style={lockStyle(0, lockBg, "check")}>
            <input type="checkbox" checked={on} readOnly className={`${boxCls} pointer-events-none`} aria-label={t("เลือกแถวนี้", "Select row")} />
          </span>
        )}
        {columns.map((c, ci) => {
          const act = !!activeCell && activeCell(r) === c.key;
          return (
            <div key={c.key} data-col={c.key} style={lockStyle(ci + (selectable ? 1 : 0), act ? "#dbeafe" : lockBg, "cell")} onClick={onCellClick && !selMode ? (e) => { e.stopPropagation(); onCellClick(r, c.key); } : undefined}
              className={`min-w-0 text-sm text-slate-800 ${resizable ? "overflow-hidden" : ""} ${alignCls(c.align)} ${onCellClick ? `-mx-1 -my-1 rounded-md px-1 py-1 cursor-pointer ${act ? "bg-blue-100/70 ring-1 ring-blue-300" : "hover:bg-blue-50 hover:ring-1 hover:ring-blue-200"}` : ""}`}>
              {c.cell(r)}
            </div>
          );
        })}
      </div>
    );
    if (!open) return line;
    return (
      <div key={k} style={rowW}>
        {line}
        {/* แผงกาง: โหมดล็อก = กว้างเท่าจอที่เห็น + ติดซ้าย (เลื่อนตารางไปขวาแผงไม่หาย) */}
        <div className="px-3 pb-3 pt-1 bg-blue-50/30"
          style={{ paddingLeft: selectable ? "3.25rem" : undefined, ...(measureOn && viewW ? { position: "sticky", left: 0, width: viewW } : {}) }}>{renderExpanded!(r)}</div>
      </div>
    );
  };

  // โหมดการ์ด — 1 แถว = 1 การ์ด (เนื้อการ์ดมาจาก renderCard) · แตะการ์ด = onRowClick · ช่องติ๊กมุมซ้ายบน
  const Card = (r: T) => {
    const k = rowKey(r);
    const on = sel.has(k);
    const open = !!renderExpanded && !!expandedKeys?.has(k);
    if (cardPick) {
      return (
        <div key={k} onClick={(e) => (selMode ? pickKey(k, e) : onRowClick ? onRowClick(r) : selectable && pickKey(k, e))}
          {...(selectable ? sm.pressProps(k) : {})}
          className={`relative overflow-hidden rounded-xl border bg-white cursor-pointer ${selMode ? "select-none" : ""} ${on ? "border-rose-400 ring-2 ring-rose-300" : "border-slate-200 hover:border-slate-400"}`}>
          {selectable && (
            <span className="absolute top-1 left-1 z-10 flex cursor-pointer rounded-md bg-white/90 p-1.5 shadow-sm" {...checkProps(k)}>
              <input type="checkbox" checked={on} readOnly className={`${boxCls} pointer-events-none`} aria-label={t("เลือกรายการนี้", "Select item")} />
            </span>
          )}
          {renderCard!(r)}
        </div>
      );
    }
    return (
      <div key={k} onClick={selMode ? (e) => pickKey(k, e) : onRowClick ? () => onRowClick(r) : undefined} style={cardGrid && open ? { gridColumn: "1 / -1" } : undefined}
        {...(selectable ? sm.pressProps(k) : {})}
        aria-current={activeRow?.(r) || undefined} className={`relative rounded-xl border p-3 ${on ? "border-rose-300 bg-rose-50/40" : activeRow?.(r) ? "border-sky-400 bg-sky-50/60 ring-1 ring-sky-300" : open ? "border-blue-300 bg-white" : "border-slate-200 bg-white"} ${selMode ? "cursor-pointer select-none" : onRowClick ? "cursor-pointer active:bg-blue-50/40" : ""}`}>
        {selectable && (
          <span className="absolute top-1.5 left-1.5 z-10 flex cursor-pointer rounded-md p-1.5 hover:bg-slate-100/70" {...checkProps(k)}>
            <input type="checkbox" checked={on} readOnly className={`${boxCls} pointer-events-none`} aria-label={t("เลือกรายการนี้", "Select item")} />
          </span>
        )}
        <div className={selectable ? "pl-8" : ""}>{renderCard!(r)}</div>
        {open && <div className="mt-3 pt-3 border-t border-slate-100 cursor-default" onClick={(e) => e.stopPropagation()}>{renderExpanded!(r)}</div>}
      </div>
    );
  };
  // เนื้อโหมดการ์ดทั้งชุด (เลือกทั้งหมด + กลุ่ม + การ์ด) — grid = ค่า grid-template-columns (มาจาก cardGrid หรือ cardZoom)
  const CardsBody = (grid?: string) => (
    <div ref={scrollerRef} onScroll={onScroll} className={`space-y-2 ${fill ? "flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1" : ""}`}>
      {selectable && (
        <label className="inline-flex items-center gap-2 px-1 text-xs text-slate-500">
          <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(allKeys))} className={boxCls} /> {t("เลือกทั้งหมด", "Select all")}
        </label>
      )}
      {groups.map((g) => {
        const gKeys = g.rows.map(rowKey);
        const gSel = !!selectable && gKeys.length > 0 && gKeys.every((k) => sel.has(k));
        return (
          <div key={g.name || "_all"} className="space-y-2">
            {groupBy && grouped && GroupHead({ g, gSel, gKeys })}
            {gClosed(g.name) ? null : grid
              ? <div className="grid gap-2" style={{ gridTemplateColumns: grid }}>{g.rows.map((r) => Card(r))}</div>
              : g.rows.map((r) => Card(r))}
          </div>
        );
      })}
    </div>
  );
  const gClosed = (name: string) => !!groupCollapsible && closedG.has(name);
  const toggleG = (name: string) => setClosedG((s) => { const n = new Set(s); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const GroupHead = ({ g, gSel, gKeys }: { g: { name: string; rows: T[] }; gSel: boolean; gKeys: string[] }) => (
    <div onClick={groupCollapsible ? () => toggleG(g.name) : undefined} title={groupCollapsible ? (gClosed(g.name) ? t("กดเพื่อกาง", "Click to expand") : t("กดเพื่อย่อ", "Click to collapse")) : undefined}
      className={`flex items-center gap-2 px-3 ${touch ? "py-2" : "py-1.5"} bg-slate-50 border-y border-slate-100 ${cards ? "rounded-lg border-x" : ""} ${groupCollapsible ? "cursor-pointer hover:bg-slate-100" : ""}`}
      style={!cards && measureOn && viewW ? { position: "sticky", left: 0, width: viewW } : undefined}>
      {selectable && <input type="checkbox" checked={gSel} onChange={() => setKeys(gKeys, !gSel)} onClick={(e) => e.stopPropagation()} className={touch ? boxCls : "w-3.5 h-3.5 accent-rose-600"} />}
      {groupCollapsible && <span className="w-3 shrink-0 text-[10px] text-slate-400">{gClosed(g.name) ? "▸" : "▾"}</span>}
      {groupHead ? groupHead(g.name, g.rows) : <span className="text-xs font-semibold text-slate-600">{g.name}</span>}
      <span className="shrink-0 text-[10px] text-slate-400">({g.rows.length})</span>
      {groupActions && <span className="shrink-0" onClick={(e) => e.stopPropagation()}>{groupActions(g.name, g.rows)}</span>}
      {groupExtra && <span className="ml-auto shrink-0 text-[11px] text-slate-500">{groupExtra(g.rows)}</span>}
    </div>
  );
  // แถวสรุป (groupCells): หัวกลุ่มเป็นแถวตาราง — ชื่อกลุ่มคร่อมคอลัมน์ซ้ายที่ไม่มีช่องสรุป · คอลัมน์อื่นโชว์ยอดรวมตรงคอลัมน์
  const sumRow = !cards && !!groupCells && columns.some((c) => !!groupCells[c.key]);
  const labelSpan = sumRow ? Math.max(1, columns.findIndex((c) => !!groupCells![c.key])) : 0;
  const SumHead = ({ g, gSel, gKeys }: { g: { name: string; rows: T[] }; gSel: boolean; gKeys: string[] }) => {
    const off = selectable ? 1 : 0;
    // ชื่อกลุ่มคร่อมคอลัมน์ที่ล็อก → ติดซ้ายตอนเลื่อนขวา (เริ่มที่ช่องแรก · เงา/เส้นแบ่งตามช่องสุดท้ายที่ล็อก)
    const lastLock = Math.min(off + labelSpan - 1, lockN - 1);
    const base = off < lockN ? lockStyle(lastLock, GROUP_BG, "cell") : undefined;
    const labelLock: CSSProperties | undefined = base && lockLefts[off] != null
      ? { ...base, left: lockLefts[off], ...(off === 0 && lastLock !== 0 ? { boxShadow: `-12px 0 0 0 ${GROUP_BG}, ${base.boxShadow}` } : {}) }
      : undefined;
    return (
      <div onClick={groupCollapsible ? () => toggleG(g.name) : undefined} title={groupCollapsible ? (gClosed(g.name) ? t("กดเพื่อกาง", "Click to expand") : t("กดเพื่อพับ", "Click to collapse")) : undefined}
        className={`grid gap-2 px-3 ${touch ? "py-2" : "py-1.5"} items-center bg-slate-50 border-y border-slate-200 ${groupCollapsible ? "cursor-pointer" : ""}`}
        style={{ gridTemplateColumns: tmpl, ...rowW }}>
        {selectable && (
          <span className="flex justify-center" onClick={(e) => e.stopPropagation()} style={lockStyle(0, GROUP_BG, "check")}>
            <input type="checkbox" checked={gSel} onChange={() => setKeys(gKeys, !gSel)} className={boxCls} />
          </span>
        )}
        <div className="min-w-0" style={{ gridColumn: `span ${labelSpan}`, ...labelLock }}>
          <div className="flex min-w-0 items-center gap-2">
            {groupCollapsible && <span className="w-3 shrink-0 text-[10px] text-slate-400">{gClosed(g.name) ? "▸" : "▾"}</span>}
            {groupHead ? groupHead(g.name, g.rows) : <span className="truncate text-xs font-semibold text-slate-700">{g.name}</span>}
            <span className="shrink-0 text-[10px] text-slate-400">({g.rows.length})</span>
            {groupActions && <span className="shrink-0" onClick={(e) => e.stopPropagation()}>{groupActions(g.name, g.rows)}</span>}
          </div>
          {groupExtra && <div className="mt-0.5 truncate text-[11px] text-slate-500">{groupExtra(g.rows)}</div>}
        </div>
        {columns.slice(labelSpan).map((c, i) => (
          <div key={c.key} data-col={c.key} style={lockStyle(labelSpan + i + off, GROUP_BG, "cell")}
            className={`min-w-0 text-[12px] text-slate-700 ${resizable ? "overflow-hidden" : ""} ${alignCls(c.align)}`}>
            {groupCells![c.key]?.(g.rows) ?? null}
          </div>
        ))}
      </div>
    );
  };
  // ปุ่ม "กางทั้งหมด / พับทั้งหมด" (มีมากกว่า 1 กลุ่ม) — อยู่ในแถบเครื่องมือ (ซ่อนแถบ = ขึ้นเหนือตารางแทน)
  const manyG = !!groupBy && grouped && groups.length > 1;
  const allClosed = manyG && groups.every((g) => closedG.has(g.name));
  const noneClosed = manyG && groups.every((g) => !closedG.has(g.name));
  const segBtn = (on: boolean) => `px-2.5 py-1 ${on ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`;
  const CollapseBtns = groupCollapsible && manyG ? (
    <span className="inline-flex items-center gap-2 text-[11px] text-slate-500">
      <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-xs">
        <button type="button" onClick={() => setClosedG(new Set())} title={t("กางทุกกลุ่ม", "Expand every group")} className={segBtn(noneClosed)}>▾ {t("กางทั้งหมด", "Expand all")}</button>
        <button type="button" onClick={() => setClosedG(new Set(groups.map((g) => g.name)))} title={t("พับทุกกลุ่ม = เห็นแค่หัวกลุ่ม (ภาพรวม)", "Collapse every group (overview)")} className={`border-l border-slate-200 ${segBtn(allClosed)}`}>▸ {t("พับทั้งหมด", "Collapse all")}</button>
      </span>
      <span className="whitespace-nowrap">{t(`${groups.length} กลุ่ม`, `${groups.length} groups`)}</span>
    </span>
  ) : null;

  const total = rows.length, shown = sorted.length;
  const toolbarOn = !hideToolbar && !!((searchText && !hideSearch) || sortable.length > 0 || extraSorts?.length || groupBy || canExport) && total > 0;   // (ไม่มีปุ่ม "เลือก" แล้ว — ตารางติ๊กได้ไม่ต้องมีแถบเครื่องมือเปล่า)
  const doExport = async () => {
    if (!exportOpts || exporting) return;
    const picked = selectable && selected && selected.size > 0 ? sorted.filter((r) => selected.has(rowKey(r))) : sorted;
    const built = buildMiniExport(columns, picked);
    setExporting(true);
    try {
      const res = await exportTable({
        format: exportOpts.format ?? "excel", filename: exportOpts.filename, rows: built.rows, columns: built.columns,
        context: { entityType: exportOpts.entityType, mode: picked === sorted ? "visible" : "selected", totalRows: picked.length, filterDesc: q || undefined },
        can,
      });
      toast.success(t(`ส่งออกแล้ว ${res.exported} รายการ`, `Exported ${res.exported} rows`) + (res.blocked.length ? t(` (ไม่มีสิทธิ์ ${res.blocked.length} คอลัมน์)`, ` (${res.blocked.length} columns hidden)`) : ""));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("ส่งออกไม่สำเร็จ", "Export failed"), { details: e });
    } finally { setExporting(false); }
  };
  const actionsInToolbar = !!inlineActions && toolbarOn;   // แถวเดียว: เรียง/จัดกลุ่ม … ปุ่มของผู้เรียกชิดขวา
  const onScroll = onScrollTop ? (e: React.UIEvent<HTMLDivElement>) => onScrollTop(e.currentTarget.scrollTop, e.currentTarget) : undefined;

  return (
    <div className={`${boxed ? "" : maxHeightClass} ${maxHeightClass && !boxed ? "overflow-y-auto pr-1" : ""} ${fill ? "flex flex-col min-h-0 flex-1" : ""} ${className}`}>
      {(title || (actions && !actionsInToolbar)) && (
        <div className="flex shrink-0 items-center justify-between gap-3 mb-2 flex-wrap">
          {title ? <h3 className="text-sm font-semibold text-slate-700">{title} <span className="text-slate-400">({shown !== total ? `${shown}/${total}` : total} {countUnit})</span></h3> : <span />}
          {!actionsInToolbar && actions}
        </div>
      )}

      {toolbarOn && (
        <div className="flex shrink-0 items-center gap-2 mb-2 flex-wrap">
          {searchText && !hideSearch && (
            <div className="relative">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">🔍</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder}
                className="h-8 w-56 pl-7 pr-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-300" />
            </div>
          )}
          {(sortable.length > 0 || !!extraSorts?.length) && (
            <>
              <select value={sortKey} onChange={(e) => setSort(e.target.value, dir)} className="h-8 px-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-600">
                {extraSorts?.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                <option value="">{t("เรียง: ลำดับเดิม", "Sort: original order")}</option>
                {sortable.map((c) => <option key={c.key} value={c.key}>{t("เรียง:", "Sort:")} {c.sortLabel ?? (typeof c.header === "string" ? c.header : c.key)}</option>)}
              </select>
              {sortKey && !extraSort && (
                <button onClick={() => setSort(sortKey, dir === "asc" ? "desc" : "asc")} title={t("สลับทิศ", "Reverse")} className="h-8 px-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-500">{dir === "asc" ? t("▲ น้อย→มาก", "▲ Low→High") : t("▼ มาก→น้อย", "▼ High→Low")}</button>
              )}
            </>
          )}
          {groupBy && (
            <button onClick={() => setGrouped(!grouped)} className={`h-8 px-3 text-sm rounded-lg border ${grouped ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-white border-slate-200 text-slate-500"}`}>
              {grouped ? `▦ ${groupLabel}` : t("▤ ไม่จัดกลุ่ม", "▤ No grouping")}
            </button>
          )}
          {CollapseBtns}
          {resizable && Object.keys(widths).length > 0 && (
            <button onClick={resetWidths} title={t("คืนความกว้างคอลัมน์เป็นค่าเริ่มต้น", "Reset column widths to default")} className="h-8 px-2 text-xs text-slate-400 hover:text-slate-600 underline">{t("รีเซ็ตความกว้าง", "Reset widths")}</button>
          )}
          {canExport && (
            <button type="button" onClick={() => void doExport()} disabled={exporting}
              title={selectable && selected && selected.size > 0 ? t(`ส่งออก ${selected.size} แถวที่ติ๊ก`, `Export ${selected.size} selected rows`) : t("ส่งออกแถวที่เห็นเป็น Excel", "Export visible rows to Excel")}
              className="h-8 px-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-50">
              {exporting ? t("กำลังส่งออก…", "Exporting…") : "⬇ Excel"}
            </button>
          )}
          {actionsInToolbar && <div className="ml-auto">{actions}</div>}
        </div>
      )}

      {selMode && shown > 0 && (
        <SelectModeBar className="mb-2 shrink-0" count={sel.size} total={visibleKeys.length}
          onAll={sm.selectAll} onClear={() => setSel(new Set())} />
      )}

      {!toolbarOn && CollapseBtns && shown > 0 && <div className="mb-2 flex shrink-0 items-center">{CollapseBtns}</div>}

      {total === 0 ? (
        <div className="text-center py-16 text-slate-300">{emptyText}</div>
      ) : shown === 0 ? (
        <div className="text-center py-16 text-slate-300">{noMatchText ? noMatchText(q) : t(`ไม่พบรายการที่ตรงกับ “${q}”`, `Nothing matches “${q}”`)}</div>
      ) : cards && cardZoom ? (
        <CardZoom scope={cardZoom.scope} initial={cardZoom.initial} minPx={cardZoom.minPx} className={fill ? "flex min-h-0 flex-1 flex-col" : ""}>
          {(z) => CardsBody(z.template)}
        </CardZoom>
      ) : cards ? (
        CardsBody(cardGrid)
      ) : (
        // overflow-x-auto (ไม่ใช่ hidden) — คอลัมน์เยอะเกินจอ = เลื่อนซ้าย-ขวาได้ แทนที่จะโดนตัดหายเงียบ ๆ
        // fill = เลื่อนทั้งสองแกนในกล่องนี้ → หัวตาราง sticky ติดบนได้ (ถ้าเลื่อนที่กล่องแม่ หัวจะไม่ติด)
        <div ref={scrollerRef} onScroll={onScroll} className={`border border-slate-200 rounded-xl ${fill ? "flex-1 min-h-0 overflow-auto overscroll-contain" : boxed ? `overflow-auto overscroll-contain ${maxHeightClass}` : "overflow-x-auto"}`}>
          {HeaderCell}
          {ColMenu}
          {groups.map((g, gi) => {
            const gKeys = g.rows.map(rowKey);
            const gSel = !!selectable && gKeys.length > 0 && gKeys.every((k) => sel.has(k));
            let offset = 0; for (let i = 0; i < gi; i++) offset += groups[i].rows.length;
            return (
              <div key={g.name || "_all"} style={rowW}>
                {groupBy && grouped && (sumRow ? SumHead : GroupHead)({ g, gSel, gKeys })}
                {!gClosed(g.name) && <div className="divide-y divide-slate-50">{g.rows.map((r, i) => Row(r, offset + i))}</div>}
              </div>
            );
          })}
        </div>
      )}
      {footnote && <p className="text-[11px] text-slate-400 mt-2">{footnote}</p>}
    </div>
  );
}

const EMPTY: Set<string> = new Set();
const HEAD_BG = "#f1f5f9";   // = bg-slate-100 ของหัวตาราง (ช่องหัวที่ล็อกต้องทึบสีเดียวกัน)
const GROUP_BG = "#f8fafc";  // = bg-slate-50 ของแถวสรุปกลุ่ม

export { useColumnPrefs, ColumnChooser, type ColumnPrefsState } from "./column-chooser";
export { LayoutSwitch, useMiniTableLayout, type MiniLayout } from "./layout-switch";
