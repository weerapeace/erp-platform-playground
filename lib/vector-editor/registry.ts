/**
 * Vector Editor — ทะเบียนกลางของ "เครื่องมือ · แผง · หมวดในแผงคุณสมบัติ" (เจ้าของสั่ง 2026-12-09: โชว์ครบทุกตัวที่คุยไว้ ตัวที่ยังไม่มาเป็นสีเทา)
 *   แต่ละตัวบอกว่ามาในเซสชันไหน (session) และใช้ได้แล้วหรือยัง (enabled)
 *   เซสชันถัดไปแค่สลับ enabled: true + ต่อการทำงาน — ห้ามสร้างรายการแยกในหน้า
 *   แถบเครื่องมือซ้าย · เมนู "หน้าต่าง" · แผงขวา · หัวข้อในแผงคุณสมบัติ อ่านจากไฟล์นี้ที่เดียว
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx · components/vector-editor/editor-dock.tsx · docs/vector-editor/HANDOFF.md ("ทะเบียนเครื่องมือ")
 */

export type EditorSession = "2" | "3a" | "3b" | "4" | "5" | "6a" | "6b" | "7" | "8" | "9" | "10" | "11" | "12";

// ───────────── เครื่องมือ (แถบซ้าย) ─────────────
/** เครื่องมือที่ผ้าใบรู้จักตอนนี้ (vector-canvas CanvasTool) — ตัวอื่นเพิ่มตอนเปิดใช้ */
export type EditorToolId =
  | "select" | "direct" | "hand" | "zoom" | "measure"
  | "rect" | "ellipse" | "line" | "polygon" | "rotate" | "scale" | "align" | "group" | "clone"
  | "text" | "eyedropper"
  | "pen" | "anchor" | "scissors" | "knife" | "artboard"
  | "shapeBuilder" | "gradient"
  | "ruler" | "guides" | "dimension"
  | "trace"
  | "stitch" | "notch" | "punch";

export type EditorTool = {
  id: EditorToolId;
  label: string;
  /** ชื่อไอคอนในชุดไอคอนกลาง (<Icon name=…>) */
  icon: string;
  /** ปุ่มลัดที่โชว์ (ตัวจริงอยู่ lib/vector-editor/shortcuts.ts) */
  key?: string;
  session: EditorSession;
  enabled: boolean;
  /** กลุ่มบนแถบซ้าย (เครื่องมือกลุ่มเดียวกันซ้อนในปุ่มเดียว แบบ Illustrator) */
  group: string;
  hint?: string;
  /** เครื่องมือแบบลิงก์: กดแล้วเปิดหน้านี้ในแท็บใหม่ (ไม่เปลี่ยนเครื่องมือบนผ้าใบ · งานที่เปิดอยู่ไม่หาย) */
  href?: string;
};

export const EDITOR_TOOLS: EditorTool[] = [
  { id: "select", label: "เลือก (ทั้งกลุ่ม)", icon: "pointer", key: "V", session: "2", enabled: true, group: "select" },
  { id: "direct", label: "เลือกจุด / ชิ้นในกลุ่ม", icon: "direct-select", key: "A", session: "2", enabled: true, group: "select" },
  { id: "rect", label: "สี่เหลี่ยม", icon: "square", key: "M", session: "3a", enabled: true, group: "shape" },
  { id: "ellipse", label: "วงรี", icon: "circle", key: "L", session: "3a", enabled: true, group: "shape" },
  { id: "line", label: "เส้นตรง", icon: "line", key: "\\", session: "3a", enabled: true, group: "shape" },
  { id: "polygon", label: "รูปหลายเหลี่ยม", icon: "hexagon", session: "3a", enabled: true, group: "shape", hint: "ลากจากจุดกลาง · จำนวนเหลี่ยมตั้งที่หมวดลักษณะ (ตอนไม่ได้เลือกชิ้น)" },
  { id: "pen", label: "ปากกา", icon: "vector-bezier", key: "P", session: "6a", enabled: true, group: "pen" },
  { id: "anchor", label: "แก้จุดโหนด (เพิ่ม/ลบ/แปลงจุด)", icon: "anchor-add", key: "+", session: "6a", enabled: true, group: "pen" },
  { id: "scissors", label: "กรรไกร (ตัดเส้นที่จุด)", icon: "scissors", key: "C", session: "6a", enabled: true, group: "pen" },
  { id: "knife", label: "มีด (ลากผ่ารูปทรงให้ขาด)", icon: "arrows-split-2", session: "6b", enabled: true, group: "pen" },
  { id: "text", label: "ข้อความไทย", icon: "typography", key: "T", session: "3b", enabled: true, group: "text" },
  { id: "eyedropper", label: "ดูดสี / ดูดลักษณะ", icon: "color-picker", key: "I", session: "3b", enabled: true, group: "paint" },
  { id: "artboard", label: "อาร์ตบอร์ด (ลากขอบหน้าเพื่อปรับขนาด)", icon: "crop", key: "Shift+O", session: "7", enabled: true, group: "paint", hint: "ลากจุดที่ขอบ/มุมหน้า · Shift = คงสัดส่วน · ตั้งเลขขนาดได้ที่แผงคุณสมบัติ" },
  { id: "measure", label: "วัดระยะ", icon: "ruler-measure", key: "Shift+I", session: "2", enabled: true, group: "paint" },
  { id: "shapeBuilder", label: "Shape Builder (ลากผ่านส่วนทับ = รวม · Alt+ลาก = ลบ)", icon: "shape", key: "Shift+M", session: "6b", enabled: true, group: "build", hint: "เลือกรูปทรงปิดตั้งแต่ 2 ชิ้นก่อน — เส้นประฟ้า = ส่วนที่แบ่งได้" },
  { id: "gradient", label: "ไล่สี", icon: "paint", key: "G", session: "6b", enabled: false, group: "build" },
  { id: "rotate", label: "หมุน (พิมพ์องศา)", icon: "arrows-exchange", key: "R", session: "3a", enabled: true, group: "arrange", hint: "ไปที่ช่องหมุนในแผงคุณสมบัติ · หรือลากปุ่มกลมเหนือกรอบที่เลือก (Shift = ทีละ 15°)" },
  { id: "scale", label: "ย่อ/ขยาย (พิมพ์ขนาด มม. / %)", icon: "dimensions", key: "S", session: "3a", enabled: true, group: "arrange", hint: "ไปที่ช่องกว้าง/สูงในแผงคุณสมบัติ · หรือลากจุดจับที่กรอบ (Shift = คงสัดส่วน · Alt = จากกลาง)" },
  { id: "align", label: "จัดชิด / กระจาย", icon: "align-center", session: "3a", enabled: true, group: "arrange" },
  { id: "group", label: "จัดกลุ่ม", icon: "folders", key: "Ctrl+G", session: "3a", enabled: true, group: "arrange" },
  { id: "clone", label: "โคลน / ทำซ้ำเป็นแถว / กลับด้าน", icon: "copy", key: "Ctrl+D", session: "3a", enabled: true, group: "arrange" },
  { id: "ruler", label: "ไม้บรรทัด + เส้นไกด์", icon: "ruler", key: "Ctrl+R", session: "7", enabled: true, hint: "ลากจากไม้บรรทัดบน/ซ้าย = เส้นไกด์ · ลากไกด์กลับเข้าไม้บรรทัด = ลบ · ชิ้นที่ลากย้ายดูดติดไกด์", group: "guide" },
  { id: "guides", label: "เส้นไกด์ + ดูดติด", icon: "line-dashed", key: "Ctrl+;", session: "7", enabled: false, group: "guide" },
  { id: "dimension", label: "เส้นบอกขนาด (Dimension)", icon: "ruler-measure", session: "7", enabled: false, group: "guide" },
  { id: "trace", label: "แปลงรูปเป็นเส้น (Trace)", icon: "wand", session: "8", enabled: true, group: "trace", hint: "เลือกรูปบนผ้าใบแล้วกด — แผงแปลงลอยข้างรูป (ดับเบิลคลิก/คลิกขวารูปก็ได้)" },
  { id: "stitch", label: "เส้นเย็บ (Stitch)", icon: "needle-thread", session: "9", enabled: true, group: "factory" },
  { id: "notch", label: "บากรอยต่อ (Notch)", icon: "triangle", session: "9", enabled: true, group: "factory" },
  { id: "punch", label: "เจาะรู (Punch)", icon: "circle-dot", session: "9", enabled: true, group: "factory" },
  { id: "hand", label: "เลื่อนภาพ (มือ)", icon: "hand-stop", key: "H · Space ค้าง", session: "2", enabled: true, group: "view" },
  { id: "zoom", label: "ซูม", icon: "zoom-in", key: "Z", session: "2", enabled: true, group: "view" },
];

/** ลำดับกลุ่มบนแถบซ้าย + เส้นคั่นหลังกลุ่ม */
export const TOOL_GROUPS: { id: string; label: string; divider?: boolean }[] = [
  { id: "select", label: "เลือก" },
  { id: "shape", label: "รูปทรง" },
  { id: "pen", label: "ปากกา / แก้เส้น" },
  { id: "text", label: "ข้อความ" },
  { id: "paint", label: "ดูดสี / วัด" },
  { id: "build", label: "รวมรูปทรง / ไล่สี", divider: true },
  { id: "arrange", label: "จัดการชิ้น" },
  { id: "guide", label: "ขนาดจริง" },
  { id: "trace", label: "แปลงรูป" },
  { id: "factory", label: "งานโรงงาน", divider: true },
  { id: "view", label: "มุมมอง" },
];

export function toolsInGroup(group: string): EditorTool[] { return EDITOR_TOOLS.filter((t) => t.group === group); }
export function toolById(id: string): EditorTool | undefined { return EDITOR_TOOLS.find((t) => t.id === id); }
export function soonLabel(session: EditorSession): string { return `มาในเซสชัน ${session}`; }

// ───────────── แผงขวา (เมนู "หน้าต่าง") ─────────────
export type EditorPanelId = "layers" | "props" | "info" | "versions" | "pages" | "images" | "history" | "comments";
export type EditorPanel = {
  id: EditorPanelId; title: string; icon: string; key?: string;
  session: EditorSession; enabled: boolean;
  defaultShown: boolean; defaultOpen: boolean;
};
export const EDITOR_PANELS: EditorPanel[] = [
  { id: "layers", title: "เลเยอร์", icon: "stack-2", key: "F7", session: "2", enabled: true, defaultShown: true, defaultOpen: true },
  { id: "props", title: "คุณสมบัติ", icon: "adjustments-horizontal", key: "Ctrl+F3", session: "2", enabled: true, defaultShown: true, defaultOpen: true },
  { id: "info", title: "ข้อมูลงาน", icon: "info-circle", session: "2", enabled: true, defaultShown: false, defaultOpen: true },
  { id: "versions", title: "เวอร์ชัน", icon: "history", session: "2", enabled: true, defaultShown: false, defaultOpen: true },
  { id: "pages", title: "หน้า", icon: "crop", session: "2", enabled: true, defaultShown: false, defaultOpen: false },
  { id: "images", title: "รูปฝัง", icon: "photo", session: "2", enabled: true, defaultShown: false, defaultOpen: false },
  { id: "history", title: "ประวัติการแก้", icon: "clock", session: "5", enabled: true, defaultShown: false, defaultOpen: true },
  { id: "comments", title: "คอมเมนต์", icon: "message-circle", session: "10", enabled: false, defaultShown: false, defaultOpen: false },
];

// ───────────── หมวดในแผงคุณสมบัติ (เรียงแบบ Illustrator) ─────────────
export type PropSectionId = "artboard" | "transform" | "align" | "path" | "appearance" | "character" | "pathfinder" | "swatches" | "measure" | "factory" | "quick";
/** hint = คำอธิบายวิธีใช้ใน ⓘ ข้างหัวหมวด (ไม่โชว์ค้างในแผง · แบบ B) */
export type PropSection = { id: PropSectionId; title: string; session: EditorSession; enabled: boolean; /** ตอนนี้ดูได้อย่างเดียว */ readOnly?: boolean; note?: string; hint?: string };
export const PROP_SECTIONS: PropSection[] = [
  { id: "artboard", title: "เอกสาร", session: "7", enabled: true, note: "ตอนไม่ได้เลือกชิ้น หรือใช้เครื่องมืออาร์ตบอร์ด (Shift+O)",
    hint: "ขนาดหน้า (อาร์ตบอร์ด) · เปลี่ยนขนาดจากจุดกลาง ชิ้นงานไม่ขยับ · ลากขอบหน้าได้ด้วยเครื่องมืออาร์ตบอร์ด (Shift+O) · Ctrl+Z ย้อนได้" },
  { id: "transform", title: "ตำแหน่ง · ขนาด · จัดชิด", session: "3a", enabled: true, note: "พิมพ์ค่าแล้วกด Enter · ย่อขยายนับจากมุมซ้ายบน",
    hint: "X · Y · ก (กว้าง) · ส (สูง) หน่วย มม. · พิมพ์ค่าแล้วกด Enter · ย่อขยายนับจากมุมซ้ายบน · 🔗 = คงสัดส่วนกว้าง-สูง · ปุ่มจัดชิด: เลือกชิ้นเดียว = ชิดกับหน้า · หลายชิ้น = ชิดกันเอง (เปลี่ยนได้ใน “กระจาย · ทำซ้ำ”)" },
  { id: "align", title: "จัดชิด · กระจาย", session: "3a", enabled: true },
  { id: "appearance", title: "ลักษณะ", session: "3b", enabled: true, hint: "สีพื้น/เส้น · % ข้างสี = ความทึบของสีนั้น · “ทั้งชิ้น” = ความทึบทั้งชิ้น · มุมมน = เฉพาะสี่เหลี่ยม (ลากจุดกลมในกรอบบนผ้าใบได้ด้วย)" },
  { id: "character", title: "ตัวอักษร", session: "3b", enabled: true, hint: "ฟอนต์ · ขนาด · ระยะ ของข้อความ · ดับเบิลคลิกข้อความบนผ้าใบ = พิมพ์แก้" },
  { id: "path", title: "แก้เส้น", session: "6a", enabled: true, hint: "ลากจุด/มือจับ · Shift = ล็อก 45° · Alt+ลากมือจับ = หักมุม · ลูกศร = ขยับ 1 มม. (Shift 10) · คลิกบนเส้น = เพิ่มจุด · P = ปากกา · C = กรรไกร" },
  { id: "pathfinder", title: "รวม/ตัดรูปทรง", session: "6b", enabled: true, hint: "รวม/ลบ/ทับ/แบ่ง ใช้สีชิ้นล่างสุด · Trim/Merge แต่ละชิ้นคงสีเดิม · มีด (แถบเครื่องมือ) = ลากผ่าชิ้นให้ขาด · Shape Builder (Shift+M) = ลากผ่านส่วนทับเพื่อรวม · Ctrl+Z ย้อนได้" },
  { id: "swatches", title: "ชุดสี", session: "3b", enabled: true, hint: "กดสี = ใส่ให้ที่เลือก (เลือกพื้น/เส้นก่อน) · กดค้าง/คลิกขวาที่สีในไฟล์ = แทนสีนี้ทั้งไฟล์หรือเฉพาะที่เลือก" },
  { id: "factory", title: "งานโรงงาน · แปลงรูป", session: "9", enabled: true, hint: "เลือกเส้นขอบชิ้นงาน แล้วเลือกเครื่องมือ (เย็บ · เผื่อขอบ · บาก · เจาะ) ดูพรีวิวจางบนผ้าใบก่อนกดใช้ · เลือกรูปบนผ้าใบ = แปลงรูปเป็นเส้น" },
  { id: "measure", title: "วัดงาน", session: "7", enabled: true, hint: "นับชิ้น/จุด/สี ของที่เลือก · กดวัด = ความยาวเส้นรวม + พื้นที่ระบาย (ไฟล์ใหญ่ใช้เวลาสักครู่)" },
  { id: "quick", title: "คำสั่งด่วน", session: "3a", enabled: true, hint: "จัดกลุ่ม · เรียงชั้น · Pathfinder · แก้จุด (A) · ทำสำเนา · ลบ · เมนู “เส้น” = Compound/ตัดกรอบ/ต่อเส้น · Ctrl+Z ย้อนได้ทุกคำสั่ง" },
];
