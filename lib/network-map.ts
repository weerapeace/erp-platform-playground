/**
 * 🌐 ผังอินเทอร์เน็ต (Network Map) — กติกาล้วน (pure · ไม่มี import ฝั่ง UI)
 *
 * เจ้าของสั่ง 2026-12-12 · widget แบบ A (PC 3 ช่อง) + ข้อเสนอ 1,2,3,4,5,6,8 · คู่มือ docs/network-map.md
 * หน้าจอ app/misc/network-map · เก็บข้อมูลในตารางกลางของกระดาน erp_canvas_sketches
 *   (entity_type = "network_map", entity_id = "main") ผ่าน /api/canvas-sketch — ไม่มีตารางใหม่
 *
 * ข้อมูล 1 ผัง = NetScene: กรอบตึก · อุปกรณ์ · สาย · ชนิดอุปกรณ์ที่เพิ่มเอง · ของที่ต้องเตรียม · วิธีตั้งค่า
 * ลบ = เก็บไว้ก่อน (deleted_at) → ถังขยะ กู้คืนได้ · ลบถาวรเฉพาะของในถังขยะ
 * ⚠️ ห้ามเก็บรหัสไวไฟ/รหัสผ่านในผัง — looksLikeSecret() เตือนตอนพิมพ์หมายเหตุ
 *
 * รอบ 2 (เจ้าของเลือก 2026-12-12 ข้อเสนอ 1-7): แบ่งชั้นในตึกเป็นแถบ (building.floors บน→ล่าง · แถบล่างสุดกินที่เหลือ)
 *   · สายไฟ/USB ของ UPS (ไม่นับช่องสวิตช์ · ไม่ใช่เส้นทางเน็ต) · อุปกรณ์รองรับไวไฟ (wifi) · ป้ายสายขึ้นชั้น
 */

export const NET_ENTITY_TYPE = "network_map";
export const NET_ENTITY_ID = "main";
export const NET_SCENE_KIND = "network_map";

export type NetStatus = "active" | "broken" | "spare";
export type NetLinkKind = "lan" | "wifi" | "power" | "usb";

/** ชั้นในตึก (เรียงบน→ล่าง) · h = ความสูงแถบ (แถบล่างสุดใช้ที่เหลือของกรอบ) */
export type NetFloor = { id: string; name: string; name_en?: string; h?: number };
export type NetBuilding = { id: string; name: string; name_en?: string; x: number; y: number; w: number; h: number; floors?: NetFloor[]; deleted_at?: string | null };
export type NetDevice = {
  id: string; name: string; name_en?: string;
  type: string;                 // key ของชนิด (NET_BUILTIN_TYPES หรือ scene.types)
  building: string;             // id ตึก
  floor?: string;
  mesh?: string;                // ชุดเมช "A" | "B" | "C" | ""
  status?: NetStatus;
  ports?: number;               // จำนวนช่องแลน (สวิตช์/เราเตอร์) · 0/ไม่ใส่ = ไม่นับ
  note?: string;                // เช่น IP คงที่ของ NAS
  small?: boolean;              // วาดเป็นกล่องเล็ก (ไอคอน + ชื่อใต้ไอคอน) — อุปกรณ์ปลายสาย
  wifi?: boolean;               // รองรับไวไฟ (ไม่ใส่ = ตามชนิด)
  x: number; y: number;
  deleted_at?: string | null;
};
export type NetLink = { id: string; from: string; to: string; kind?: NetLinkKind; note?: string; color?: string; deleted_at?: string | null };
/** ความหมายของสีสาย (ผู้ใช้ตั้งเอง) — โชว์เป็นคำอธิบายมุมผัง + ภาพส่งออก */
export type NetCableColor = { color: string; label: string; label_en?: string };
export type NetDeviceType = { key: string; label: string; label_en?: string; icon: string; ports?: number; wifi?: boolean; deleted_at?: string | null };
export type NetCheckItem = { id: string; group: "device" | "tool" | "software" | "setup"; text: string; text_en?: string; detail?: string; detail_en?: string; done?: boolean; deleted_at?: string | null };
export type NetMeshSet = { key: string; color: string; label?: string };

export type NetScene = {
  kind: typeof NET_SCENE_KIND;
  v: 1;
  buildings: NetBuilding[];
  devices: NetDevice[];
  links: NetLink[];
  types: NetDeviceType[];       // ชนิดที่ผู้ใช้เพิ่มเอง (ชนิดในตัวอยู่ใน NET_BUILTIN_TYPES)
  meshes: NetMeshSet[];
  checklist: NetCheckItem[];
  cableColors?: NetCableColor[];
};

/** ชนิดอุปกรณ์ในตัว — ไอคอน = ค่าของระบบไอคอนกลาง ("i:<key>" ทะเบียน lib/erp-icons) */
export const NET_BUILTIN_TYPES: NetDeviceType[] = [
  { key: "internet", label: "อินเทอร์เน็ต", label_en: "Internet", icon: "i:world" },
  { key: "modem", label: "โมเด็ม", label_en: "Modem", icon: "i:antenna" },
  { key: "router", label: "เราเตอร์", label_en: "Router", icon: "i:router", ports: 4 },
  { key: "switch", label: "สวิตช์", label_en: "Switch", icon: "i:server-2", ports: 8 },
  { key: "ap", label: "AP / เมช", label_en: "AP / Mesh", icon: "i:access-point" },
  { key: "nas", label: "NAS", label_en: "NAS", icon: "i:database" },
  { key: "pc", label: "คอมพิวเตอร์", label_en: "Computer", icon: "i:devices-pc" },
  { key: "laptop", label: "โน้ตบุ๊ก", label_en: "Laptop", icon: "i:device-laptop", wifi: true },
  { key: "printer", label: "ปริ้นเตอร์", label_en: "Printer", icon: "i:printer", wifi: true },
  { key: "camera", label: "กล้องวงจรปิด", label_en: "CCTV camera", icon: "i:camera" },
  { key: "tv", label: "ทีวี / จอ", label_en: "TV / Display", icon: "i:device-tv" },
  { key: "ups", label: "UPS / ปลั๊ก", label_en: "UPS / Power", icon: "i:plug" },
  { key: "other", label: "อื่น ๆ", label_en: "Other", icon: "i:box" },
];

export const NET_STATUS_META: Record<NetStatus, { label: string; label_en: string; color: string }> = {
  active: { label: "ใช้งาน", label_en: "Active", color: "#16a34a" },
  broken: { label: "เสีย", label_en: "Broken", color: "#dc2626" },
  spare: { label: "สำรอง", label_en: "Spare", color: "#94a3b8" },
};

export const NET_LAN_COLOR = "#2f6f8f";
export const NET_NAS_COLOR = "#b7791f";
export const NET_POWER_COLOR = "#d97706";
/** สายที่ไม่ใช่เครือข่าย (ไฟ/USB จาก UPS) */
export const isPowerLink = (l: { kind?: NetLinkKind }): boolean => l.kind === "power" || l.kind === "usb";
export const NET_LINK_KIND_META: Record<NetLinkKind, { label: string; label_en: string }> = {
  lan: { label: "สายแลน (เส้นทึบ)", label_en: "LAN cable (solid)" },
  wifi: { label: "ไร้สาย (เส้นประ + ไอคอนไวไฟ)", label_en: "Wireless (dashed + Wi-Fi icon)" },
  power: { label: "สายไฟจาก UPS (จุดสีส้ม)", label_en: "Power from UPS (orange dots)" },
  usb: { label: "USB (UPS สั่ง NAS ปิดเครื่อง)", label_en: "USB (UPS tells NAS to shut down)" },
};

const now0 = (): string => new Date().toISOString();
export const newNetId = (prefix = "n"): string => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const isLive = <T extends { deleted_at?: string | null }>(x: T): boolean => !x.deleted_at;

// ─── ข้อมูลตั้งต้น (ตามสเปก Network-Map-ERP-Spec.md) ─────────────────────────
export function seedNetworkMap(): NetScene {
  const D = (id: string, name: string, name_en: string, type: string, building: string, x: number, y: number, extra: Partial<NetDevice> = {}): NetDevice =>
    ({ id, name, name_en, type, building, x, y, status: "active", ...extra });
  // แถบชั้น: หัวตึก 34 · ชั้น 2 = y 34–214 · ชั้น 1 = y 214–720 · อินเทอร์เน็ตอยู่นอกตึก (เหนือตึก 1)
  const pcs1 = [1, 2, 3, 4, 5].map((i) => D(`b1-pc${i}`, `คอม ${i}`, `PC ${i}`, "pc", "b1", 14 + (i - 1) * 70, 646, { floor: "1" }));
  const devices: NetDevice[] = [
    D("inet", "อินเทอร์เน็ต", "Internet", "internet", "b1", 40, -96),
    D("modem", "โมเด็ม", "Modem", "modem", "b1", 40, 240, { floor: "1" }),
    D("router", "เราเตอร์", "Router", "router", "b1", 40, 320, { floor: "1", ports: 4, note: "แจก IP ตัวเดียว · DHCP .100–.199" }),
    D("sw-main", "สวิตช์หลัก 8 ช่อง", "Main switch (8-port)", "switch", "b1", 40, 400, { floor: "1", ports: 8 }),
    D("ups", "UPS สำรองไฟ", "UPS (backup power)", "ups", "b1", 240, 320, { floor: "1", note: "เสียบไฟโมเด็ม เราเตอร์ สวิตช์หลัก NAS · สาย USB ไป NAS = ไฟดับนานแล้ว NAS ปิดเครื่องเอง" }),
    D("nas-main", "Synology NAS หลัก", "Main Synology NAS", "nas", "b1", 14, 500, { floor: "1", note: "IP คงที่: (ใส่เลข IP จริง เช่น 192.168.1.10)" }),
    D("sw-2", "สวิตช์ 2", "Switch 2", "switch", "b1", 14, 572, { floor: "1", ports: 8 }),
    D("b1-ap1", "AP ชั้น 1", "AP floor 1", "ap", "b1", 240, 500, { floor: "1", mesh: "A" }),
    D("b1-ap-spare", "เมชสำรอง", "Spare mesh", "ap", "b1", 240, 240, { floor: "1", mesh: "A", status: "spare", note: "สำรอง 1 ตัว (ชุด A)" }),
    ...pcs1,
    D("b1-ap2", "AP ชั้น 2", "AP floor 2", "ap", "b1", 240, 80, { floor: "2", mesh: "A" }),
    D("b1-pc6", "คอม 6", "PC 6", "pc", "b1", 40, 120, { floor: "2" }),
    D("b2-ap2", "AP ชั้น 2", "AP floor 2", "ap", "b2", 480, 80, { floor: "2", mesh: "B" }),
    D("b2-ap1", "AP ชั้น 1", "AP floor 1", "ap", "b2", 480, 500, { floor: "1", mesh: "B" }),
    D("b2-pc", "คอมพิวเตอร์", "Computer", "pc", "b2", 610, 646, { floor: "1", note: "ต่อช่องแลนของ AP ชั้น 1" }),
    D("b3-ap2", "AP ชั้น 2", "AP floor 2", "ap", "b3", 770, 80, { floor: "2", mesh: "C" }),
    D("b3-ap1", "AP ชั้น 1", "AP floor 1", "ap", "b3", 770, 500, { floor: "1", mesh: "C" }),
    D("b3-sw", "สวิตช์เล็ก 5 ช่อง", "Small switch (5-port)", "switch", "b3", 920, 572, { floor: "1", ports: 5 }),
    D("b3-pc", "คอมพิวเตอร์", "Computer", "pc", "b3", 900, 646, { floor: "1" }),
    D("b3-nas", "NAS เล็ก", "Small NAS", "nas", "b3", 980, 646, { floor: "1", small: true, note: "ข้อมูลคนละชุดกับ NAS หลัก · IP คงที่: (ใส่เลข IP จริง)" }),
    D("b4-ap1", "AP ชั้นล่าง", "AP ground floor", "ap", "b4", 1120, 500, { floor: "1", mesh: "B" }),
    D("b4-sw", "สวิตช์เล็ก 5 ช่อง", "Small switch (5-port)", "switch", "b4", 1120, 572, { floor: "1", ports: 5 }),
    D("b4-pc", "คอมพิวเตอร์", "Computer", "pc", "b4", 1110, 646, { floor: "1" }),
    D("b4-nas", "NAS สำรอง", "Backup NAS", "nas", "b4", 1200, 646, { floor: "1", small: true, note: "สำรองจาก NAS หลักด้วย Hyper Backup · IP คงที่: (ใส่เลข IP จริง)" }),
  ];
  const L = (from: string, to: string, note?: string): NetLink => ({ id: `l-${from}-${to}`, from, to, kind: "lan", ...(note ? { note } : {}) });
  const links: NetLink[] = [
    L("inet", "modem"), L("modem", "router"), L("router", "sw-main"),
    L("sw-main", "nas-main"), L("sw-main", "b1-ap1"), L("sw-main", "b1-ap2"), L("sw-main", "sw-2"),
    L("sw-main", "b2-ap1", "Cat6 กลางแจ้ง ร้อยท่อ ≤ 20 ม."), L("sw-main", "b3-ap1", "Cat6 กลางแจ้ง ร้อยท่อ ≤ 20 ม."), L("sw-main", "b4-ap1", "Cat6 กลางแจ้ง ร้อยท่อ ≤ 20 ม."),
    ...[1, 2, 3, 4, 5, 6].map((i) => L("sw-2", `b1-pc${i}`)),
    L("b2-ap1", "b2-ap2"), L("b2-ap1", "b2-pc"),
    L("b3-ap1", "b3-ap2"), L("b3-ap1", "b3-sw"), L("b3-sw", "b3-pc"), L("b3-sw", "b3-nas"),
    L("b4-ap1", "b4-sw"), L("b4-sw", "b4-pc"), L("b4-sw", "b4-nas"),
    { id: "l-ups-modem", from: "ups", to: "modem", kind: "power" }, { id: "l-ups-router", from: "ups", to: "router", kind: "power" },
    { id: "l-ups-sw-main", from: "ups", to: "sw-main", kind: "power" },
    { id: "l-ups-nas-main", from: "ups", to: "nas-main", kind: "usb", note: "สายไฟ + USB (สั่ง NAS ปิดเครื่องเมื่อไฟดับนาน)" },
  ];
  const floor1 = (): NetFloor => ({ id: "1", name: "ชั้น 1", name_en: "Floor 1" });
  const two = (): NetFloor[] => [{ id: "2", name: "ชั้น 2", name_en: "Floor 2", h: 180 }, floor1()];
  const C = (id: string, group: NetCheckItem["group"], text: string, text_en: string, detail?: string, detail_en?: string): NetCheckItem =>
    ({ id, group, text, text_en, ...(detail ? { detail } : {}), ...(detail_en ? { detail_en } : {}), done: false });
  const checklist: NetCheckItem[] = [
    C("k1", "device", "สวิตช์กิกะบิต 8 ช่อง เพิ่ม 1 ตัว (สวิตช์ 2 ตึก 1)", "1 extra 8-port gigabit switch (switch 2, building 1)"),
    C("k2", "device", "สวิตช์เล็กกิกะบิต 5 ช่อง 2 ตัว (ตึก 3 และตึก 4)", "2 small 5-port gigabit switches (buildings 3 and 4)"),
    C("k3", "device", "Synology NAS เล็ก (ตึก 3) + NAS สำรอง (ตึก 4) พร้อมฮาร์ดดิสก์", "Small Synology NAS (bldg 3) + backup NAS (bldg 4) with drives"),
    C("k4", "device", "สาย Cat6 กลางแจ้ง กันน้ำ ราว 75 ม. (3 เส้น ไปตึก 2, 3, 4)", "Outdoor waterproof Cat6 ~75 m (3 runs to bldgs 2, 3, 4)"),
    C("k5", "device", "สาย Cat6 ในอาคาร ราว 50 ม. (ขึ้นชั้น 2 และเดินในตึก)", "Indoor Cat6 ~50 m (to 2nd floors and inside)"),
    C("k6", "device", "ท่อร้อยสาย (PVC/HDPE) ยาวเท่าสายกลางแจ้ง + ข้อต่อ กล่องพักสาย", "Conduit (PVC/HDPE) for outdoor runs + fittings, junction boxes"),
    C("k7", "device", "หัว RJ45 Cat6 และบูทครอบหัว อย่างละ 50 ชิ้น", "Cat6 RJ45 plugs and boots, 50 each"),
    C("k8", "device", "สายแลนสั้นสำเร็จรูป ~15 เส้น (คอม NAS เมช)", "~15 short patch cables (PCs, NAS, mesh)"),
    C("k9", "device", "ปลั๊กรางและ UPS ที่ตึก 1 (โมเด็ม เราเตอร์ สวิตช์ NAS)", "Power strip and UPS in bldg 1 (modem, router, switch, NAS)"),
    C("t1", "tool", "คีมเข้าหัว RJ45 และคีมปอกสาย", "RJ45 crimper and cable stripper"),
    C("t2", "tool", "เครื่องเทสสายแลน", "LAN cable tester"),
    C("t3", "tool", "ลวดนำสาย / สายร้อยท่อ", "Fish tape / cable puller"),
    C("t4", "tool", "สว่านและดอกเจาะผนัง", "Drill and masonry bits"),
    C("t5", "tool", "เคเบิลไทร์ แคลมป์ยึดสาย เทปพันสาย", "Cable ties, clamps, tape"),
    C("t6", "tool", "ป้าย/ปากกาเขียนสาย ติดทั้งสองปลาย", "Cable labels on both ends"),
    C("t7", "tool", "ตลับเมตร / เครื่องวัดระยะ (วัดก่อนซื้อสาย)", "Tape measure / laser meter (measure before buying)"),
    C("s1", "software", "แอปของเมชทั้ง 3 ยี่ห้อ ในมือถือ", "Mesh apps for all 3 brands on a phone"),
    C("s2", "software", "Synology Assistant หรือ find.synology.com", "Synology Assistant or find.synology.com"),
    C("s3", "software", "Advanced IP Scanner / Angry IP Scanner", "Advanced IP Scanner / Angry IP Scanner"),
    C("s4", "software", "แล็ปท็อปที่มีช่องแลน (ตั้งค่าและทดสอบ)", "Laptop with LAN port (setup and testing)"),
    C("s5", "software", "แอปวัดความเร็ว เช่น Speedtest", "Speed test app, e.g. Speedtest"),
    C("st1", "setup", "เดินสายตามผัง", "Run cables as in the map",
      "ใช้ Cat6 และสวิตช์กิกะบิตทั้งหมด ต่อเมชเข้าช่อง LAN ของเมช ไม่ใช่ช่อง WAN / Internet", "Use Cat6 and gigabit switches everywhere. Plug mesh into its LAN port, not WAN / Internet."),
    C("st2", "setup", "ตั้งเราเตอร์ตัวหลัก", "Set up the main router",
      "วง IP เช่น 192.168.1.1 · เปิด DHCP แจก .100–.199 · เว้น .2–.99 ไว้ให้อุปกรณ์ IP คงที่ เช่น NAS", "IP range e.g. 192.168.1.1 · DHCP .100–.199 · keep .2–.99 for static devices like NAS."),
    C("st3", "setup", "ตั้งเมชทุกชุดเป็นโหมดแอคเซสพอยท์", "Set every mesh set to Access Point mode",
      "เลือก Access Point / Bridge mode ปิด DHCP และ NAT ทำโหนดแรกของชุดก่อน แล้วค่อยเพิ่มโหนดที่เหลือ", "Choose Access Point / Bridge mode, turn off DHCP and NAT. Do the first node of each set, then add the rest."),
    C("st4", "setup", "ชื่อไวไฟเดียวกันทุกชุด", "Same Wi-Fi name on every set",
      "ใช้ความปลอดภัยแบบเดียวกัน (WPA2) · ตึกที่ติดกันตั้งช่อง 2.4GHz เป็น 1, 6, 11 · ไม่ต้องจดรหัสไวไฟในระบบนี้", "Same security (WPA2). Neighbouring buildings use 2.4GHz channels 1, 6, 11. Don't store the Wi-Fi password in this system."),
    C("st5", "setup", "ตั้ง IP คงที่ให้ NAS", "Give each NAS a static IP",
      "DSM › Control Panel › Network › Network Interface › Edit › Use manual configuration ใส่ IP ช่วง .2–.99 ไม่ซ้ำกัน แล้วจดเลข IP ในหมายเหตุของ NAS ในผัง", "DSM › Control Panel › Network › Network Interface › Edit › manual configuration, IP in .2–.99 (unique). Note the IP on the NAS in this map."),
    C("st6", "setup", "เข้า NAS จากทุกเครื่อง", "Reach the NAS from every computer",
      "เปิด http://IP-ของ-NAS:5000 หรือ Synology Assistant · Windows: Map network drive ไป \\\\IP-ของ-NAS\\ชื่อโฟลเดอร์", "Open http://NAS-IP:5000 or Synology Assistant. Windows: Map network drive to \\\\NAS-IP\\folder."),
    C("st7", "setup", "ทดสอบทีละตึก", "Test each building",
      "ต่อมือถือกับไวไฟในแต่ละตึก IP ต้องขึ้นต้นวงเดียวกัน (192.168.1.x) และเปิดหน้า NAS ได้ · ได้วงอื่น = เมชชุดนั้นยังเป็นโหมดเราเตอร์", "Join Wi-Fi in each building: the IP must be in the same range (192.168.1.x) and the NAS page must open. A different range means that mesh is still in router mode."),
  ];
  return {
    kind: NET_SCENE_KIND, v: 1,
    buildings: [
      { id: "b1", name: "ตึก 1", name_en: "Building 1", x: 0, y: 0, w: 420, h: 720, floors: two() },
      { id: "b2", name: "ตึก 2", name_en: "Building 2", x: 450, y: 0, w: 260, h: 720, floors: two() },
      { id: "b3", name: "ตึก 3", name_en: "Building 3", x: 740, y: 0, w: 330, h: 720, floors: two() },
      { id: "b4", name: "ตึก 4 (ชั้นเดียว)", name_en: "Building 4 (single floor)", x: 1100, y: 0, w: 260, h: 720, floors: [floor1()] },
    ],
    devices, links, types: [],
    meshes: [
      { key: "A", color: "#c2571a" }, { key: "B", color: "#2f7d5b" }, { key: "C", color: "#6a4fb3" },
    ],
    checklist,
  };
}

// ─── อ่าน/ตรวจข้อมูล ─────────────────────────────────────────────────────
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v.filter(isObj) as unknown as T[]) : []);

/** scene จากฐานข้อมูล → NetScene (ไม่ใช่ผังเครือข่าย = null) */
export function parseNetScene(raw: unknown): NetScene | null {
  if (!isObj(raw) || raw.kind !== NET_SCENE_KIND) return null;
  const s: NetScene = {
    kind: NET_SCENE_KIND, v: 1,
    buildings: arr<NetBuilding>(raw.buildings).filter((b) => typeof b.id === "string"),
    devices: arr<NetDevice>(raw.devices).filter((d) => typeof d.id === "string" && Number.isFinite(d.x) && Number.isFinite(d.y)),
    links: arr<NetLink>(raw.links).filter((l) => typeof l.id === "string" && typeof l.from === "string" && typeof l.to === "string"),
    types: arr<NetDeviceType>(raw.types).filter((t) => typeof t.key === "string"),
    meshes: arr<NetMeshSet>(raw.meshes).filter((m) => typeof m.key === "string"),
    checklist: arr<NetCheckItem>(raw.checklist).filter((c) => typeof c.id === "string"),
    cableColors: arr<NetCableColor>(raw.cableColors).filter((c) => typeof c.color === "string" && /^#[0-9a-f]{6}$/i.test(c.color)),
  };
  // ผังที่บันทึกก่อนมีระบบชั้น → สร้างรายการชั้นจากค่า "ชั้น" ของอุปกรณ์ในตึก (ผิดแถบ = กด "จัดเข้าชั้น" ได้)
  s.buildings = s.buildings.map((b) => {
    if (Array.isArray(b.floors)) return { ...b, floors: b.floors.filter((f) => isObj(f) && typeof f.id === "string") };
    const ids = [...new Set(s.devices.filter((d) => d.building === b.id && d.floor).map((d) => String(d.floor)))]
      .sort((x, y) => (Number(y) || 0) - (Number(x) || 0) || y.localeCompare(x));
    const list = ids.length ? ids : ["1"];
    return { ...b, floors: list.map((id, i) => ({ id, name: `ชั้น ${id}`, name_en: `Floor ${id}`, ...(i < list.length - 1 ? { h: 180 } : {}) })) };
  });
  return s;
}

export function allTypes(s: NetScene): NetDeviceType[] {
  const custom = s.types.filter((t) => !NET_BUILTIN_TYPES.some((b) => b.key === t.key));
  return [...NET_BUILTIN_TYPES, ...custom];
}
export function typeOf(s: NetScene, key: string): NetDeviceType {
  return allTypes(s).find((t) => t.key === key) ?? NET_BUILTIN_TYPES[NET_BUILTIN_TYPES.length - 1];
}
export const meshColor = (s: NetScene, key?: string): string | null => (key ? s.meshes.find((m) => m.key === key)?.color ?? null : null);

/** สีอัตโนมัติของสาย: สายไฟ/USB = ส้ม · สายระหว่างไวไฟชุดเดียวกัน = สีชุดเมช · อื่น ๆ = สีสายแลน */
export function autoLinkColor(s: NetScene, l: NetLink): string {
  if (isPowerLink(l)) return NET_POWER_COLOR;
  const a = s.devices.find((d) => d.id === l.from), b = s.devices.find((d) => d.id === l.to);
  if (a && b && a.type === "ap" && b.type === "ap" && a.mesh && a.mesh === b.mesh) return meshColor(s, a.mesh) ?? NET_LAN_COLOR;
  return NET_LAN_COLOR;
}
/** สีที่ใช้วาดจริง — ผู้ใช้ตั้งเอง ก่อนสีอัตโนมัติ */
export const linkColor = (s: NetScene, l: NetLink): string => (l.color && /^#[0-9a-f]{6}$/i.test(l.color) ? l.color.toLowerCase() : autoLinkColor(s, l));
/** ความหมายของสี (ไม่ได้ตั้ง = "") */
export function cableColorLabel(s: NetScene, color: string, t: (th: string, en: string) => string): string {
  const c = (s.cableColors ?? []).find((x) => x.color.toLowerCase() === color.toLowerCase());
  return c ? t(c.label, c.label_en || c.label) : "";
}
/** คำอธิบายสีที่มีสายใช้อยู่จริง (ตั้งความหมายไว้แล้วเท่านั้น) */
export function usedCableLegend(s: NetScene, linkIds?: Set<string>): NetCableColor[] {
  const used = new Set(liveLinks(s).filter((l) => !linkIds || linkIds.has(l.id)).map((l) => linkColor(s, l)));
  return (s.cableColors ?? []).filter((c) => c.label.trim() && used.has(c.color.toLowerCase()));
}
/** ตั้ง/แก้/ลบ ความหมายของสี (label ว่าง = ลบ) */
export function setCableColorLabel(s: NetScene, color: string, label: string, label_en?: string): NetScene {
  const key = color.toLowerCase();
  const rest = (s.cableColors ?? []).filter((c) => c.color.toLowerCase() !== key);
  return { ...s, cableColors: label.trim() || (label_en ?? "").trim() ? [...rest, { color: key, label, ...(label_en ? { label_en } : {}) }] : rest };
}

/** สายที่ยังใช้อยู่ (ไม่อยู่ถังขยะ และอุปกรณ์ทั้ง 2 ปลายยังอยู่) */
export function liveLinks(s: NetScene): NetLink[] {
  const live = new Set(s.devices.filter(isLive).map((d) => d.id));
  return s.links.filter((l) => isLive(l) && live.has(l.from) && live.has(l.to));
}

/** ช่องที่ใช้ของอุปกรณ์ = จำนวนสายแลนที่ต่ออยู่ */
export function portsUsed(s: NetScene, id: string): number {
  return liveLinks(s).filter((l) => (l.kind ?? "lan") === "lan" && (l.from === id || l.to === id)).length;
}

export type PortAlert = { id: string; used: number; total: number; level: "full" | "over" | "near" };
/** อุปกรณ์ที่ช่องเต็ม/เกิน/ใกล้เต็ม (เหลือ 1 ช่อง) */
export function portAlerts(s: NetScene): PortAlert[] {
  const out: PortAlert[] = [];
  for (const d of s.devices) {
    if (!isLive(d) || !d.ports || d.ports <= 0) continue;
    const used = portsUsed(s, d.id);
    if (used > d.ports) out.push({ id: d.id, used, total: d.ports, level: "over" });
    else if (used === d.ports) out.push({ id: d.id, used, total: d.ports, level: "full" });
    else if (used === d.ports - 1) out.push({ id: d.id, used, total: d.ports, level: "near" });
  }
  return out;
}

/** เส้นทางจากอุปกรณ์ถึงอินเทอร์เน็ต (BFS · สั้นที่สุด) — ใช้ไฮไลต์ตอนกดอุปกรณ์ */
export function pathToInternet(s: NetScene, id: string): { devices: string[]; links: string[] } | null {
  const links = liveLinks(s).filter((l) => !isPowerLink(l));
  const targets = new Set(s.devices.filter((d) => isLive(d) && d.type === "internet").map((d) => d.id));
  if (!targets.size || !s.devices.some((d) => d.id === id && isLive(d))) return null;
  const prev = new Map<string, { node: string; link: string } | null>([[id, null]]);
  const q = [id];
  while (q.length) {
    const cur = q.shift() as string;
    if (targets.has(cur)) {
      const devs: string[] = []; const ls: string[] = [];
      let k: string | undefined = cur;
      while (k) { devs.push(k); const p = prev.get(k); if (!p) break; ls.push(p.link); k = p.node; }
      return { devices: devs.reverse(), links: ls.reverse() };
    }
    for (const l of links) {
      const nxt = l.from === cur ? l.to : l.to === cur ? l.from : null;
      if (nxt && !prev.has(nxt)) { prev.set(nxt, { node: cur, link: l.id }); q.push(nxt); }
    }
  }
  return null;
}

/** นับเมชแต่ละชุด (รวมตัวสำรอง) */
export function meshSummary(s: NetScene): { key: string; color: string; total: number; spare: number }[] {
  return s.meshes.map((m) => {
    const list = s.devices.filter((d) => isLive(d) && d.mesh === m.key);
    return { key: m.key, color: m.color, total: list.length, spare: list.filter((d) => d.status === "spare").length };
  });
}

/** ข้อความที่ดูเหมือนรหัสผ่าน/รหัสไวไฟ → เตือนไม่ให้เก็บ */
export function looksLikeSecret(text: string | null | undefined): boolean {
  if (!text) return false;
  return /(รหัส\s*(ผ่าน|ไวไฟ|wifi|wi-fi)?\s*[:=]|password|passwd|pwd\s*[:=]|wpa\s*key|psk\s*[:=]|pass\s*[:=])/i.test(text);
}

/** ตึกที่จุด (x,y) อยู่ข้างใน — ลากอุปกรณ์ข้ามตึก = เปลี่ยนตึกให้เอง */
export function buildingAt(s: NetScene, x: number, y: number): string | null {
  const b = s.buildings.filter(isLive).find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  return b?.id ?? null;
}

// ─── ชั้นในตึก ─────────────────────────────────────────────────────────
export const NET_FLOOR_TOP = 34;      // หัวกรอบตึก (ชื่อตึก) ก่อนแถบชั้นแรก
export const NET_FLOOR_MIN = 70;      // แถบชั้นเตี้ยสุด
export const liveFloors = (b?: NetBuilding | null): NetFloor[] => (b?.floors ?? []).filter((f) => f && typeof f.id === "string");
/** แถบของแต่ละชั้น (พิกัดจริงบนผัง) — วาดแถบเมื่อมีตั้งแต่ 2 ชั้น · แถบล่างสุดกินที่เหลือ */
export function floorBands(b: NetBuilding): { id: string; top: number; bottom: number; floor: NetFloor }[] {
  const fs = liveFloors(b);
  let y = b.y + NET_FLOOR_TOP;
  return fs.map((f, i) => {
    const last = i === fs.length - 1;
    const top = y;
    const bottom = last ? Math.max(b.y + b.h, top + 20) : top + Math.max(NET_FLOOR_MIN, f.h ?? 160);
    y = bottom;
    return { id: f.id, top: i === 0 ? b.y : top, bottom, floor: f };
  });
}
/** ชั้นที่จุด y อยู่ (ในตึกนั้น) · ตึกไม่มีชั้น = null */
export function floorAt(s: NetScene, buildingId: string, y: number): string | null {
  const b = s.buildings.find((x) => x.id === buildingId);
  if (!b) return null;
  const bands = floorBands(b);
  if (!bands.length) return null;
  return (bands.find((x) => y >= x.top && y < x.bottom) ?? (y < bands[0].top ? bands[0] : bands[bands.length - 1])).id;
}
/** ชื่อชั้นของอุปกรณ์ (ไม่เจอในรายการชั้น = แสดงค่าที่เก็บไว้) */
export function floorLabel(s: NetScene, d: NetDevice, t: (th: string, en: string) => string): string {
  if (!d.floor) return "";
  const f = liveFloors(s.buildings.find((b) => b.id === d.building)).find((x) => x.id === d.floor);
  return f ? t(f.name, f.name_en || f.name) : t(`ชั้น ${d.floor}`, `Floor ${d.floor}`);
}
/** ตั้งรายการชั้นใหม่ของตึก — อุปกรณ์ในแต่ละชั้นเลื่อนตามแถบของชั้นตัวเอง · ใช้กับ เพิ่ม/ลบ/เรียง/ปรับความสูงชั้น */
export function setBuildingFloors(s: NetScene, bid: string, floors: NetFloor[], h?: number): NetScene {
  const b = s.buildings.find((x) => x.id === bid);
  if (!b) return s;
  const nb: NetBuilding = { ...b, floors, h: h ?? b.h };
  const oldTop = new Map(floorBands(b).map((x) => [x.id, x.top]));
  const newTop = new Map(floorBands(nb).map((x) => [x.id, x.top]));
  return {
    ...s,
    buildings: s.buildings.map((x) => (x.id === bid ? nb : x)),
    devices: s.devices.map((d) => {
      if (d.building !== bid || !d.floor || !oldTop.has(d.floor) || !newTop.has(d.floor)) return d;
      const dy = (newTop.get(d.floor) as number) - (oldTop.get(d.floor) as number);
      return dy ? { ...d, y: d.y + dy } : d;
    }),
  };
}
/** ปรับความสูงชั้นที่ index (ลากเส้นแบ่ง) — กรอบตึกสูงขึ้น/ลดลงเท่ากัน ชั้นที่อยู่ล่างเลื่อนตาม */
export function resizeFloor(s: NetScene, bid: string, index: number, newH: number): NetScene {
  const b = s.buildings.find((x) => x.id === bid);
  const fs = liveFloors(b);
  if (!b || index < 0 || index >= fs.length - 1) return s;
  const band = floorBands(b)[index];
  const curH = band.bottom - (index === 0 ? b.y + NET_FLOOR_TOP : band.top);
  const h = Math.max(NET_FLOOR_MIN, Math.round(newH));
  const floors = fs.map((f, i) => (i === index ? { ...f, h } : f));
  return setBuildingFloors(s, bid, floors, b.h + (h - curH));
}
/** ความสูงจริงของแต่ละแถบชั้น (แถบแรกไม่รวมหัวตึก) */
export function floorHeights(b: NetBuilding): number[] {
  return floorBands(b).map((x, i) => x.bottom - (i === 0 ? b.y + NET_FLOOR_TOP : x.top));
}
/** เลื่อนชั้นขึ้น/ลง — ความสูงติดไปกับชั้น · อุปกรณ์ย้ายตาม */
export function moveFloor(s: NetScene, bid: string, index: number, dir: -1 | 1): NetScene {
  const b = s.buildings.find((x) => x.id === bid);
  const fs = liveFloors(b);
  const j = index + dir;
  if (!b || j < 0 || j >= fs.length) return s;
  const hs = floorHeights(b);
  const withH = fs.map((f, i) => ({ ...f, h: hs[i] }));
  [withH[index], withH[j]] = [withH[j], withH[index]];
  return setBuildingFloors(s, bid, withH.map((f, i) => (i === withH.length - 1 ? { ...f, h: undefined } : f)));
}
/** เพิ่มชั้นบนสุด (กรอบสูงขึ้น · ของเดิมเลื่อนลง) */
export function addFloorTop(s: NetScene, bid: string, floor: NetFloor): NetScene {
  const b = s.buildings.find((x) => x.id === bid);
  if (!b) return s;
  const fs = liveFloors(b);
  if (!fs.length) return setBuildingFloors(s, bid, [floor]);
  const h = floor.h ?? 160;
  return setBuildingFloors(s, bid, [{ ...floor, h }, ...fs.map((f, i) => (i === fs.length - 1 ? f : { ...f, h: floorHeights(b)[i] }))], b.h + h);
}
/** ลบชั้น (ต้องไม่มีอุปกรณ์ · เหลืออย่างน้อย 1 ชั้น) — กรอบเตี้ยลง ของชั้นล่างเลื่อนขึ้น */
export function removeFloor(s: NetScene, bid: string, floorId: string): NetScene {
  const b = s.buildings.find((x) => x.id === bid);
  const fs = liveFloors(b);
  const i = fs.findIndex((f) => f.id === floorId);
  if (!b || i < 0 || fs.length < 2 || s.devices.some((d) => isLive(d) && d.building === bid && d.floor === floorId)) return s;
  const hs = floorHeights(b);
  const rest = fs.map((f, k) => ({ ...f, h: hs[k] })).filter((_, k) => k !== i);
  return setBuildingFloors(s, bid, rest.map((f, k) => (k === rest.length - 1 ? { ...f, h: undefined } : f)), Math.max(NET_FLOOR_TOP + NET_FLOOR_MIN, b.h - hs[i]));
}
/** อุปกรณ์ที่อยู่ผิดแถบชั้นของตัวเอง (ตึกที่มีตั้งแต่ 2 ชั้น) */
export function misplacedInFloors(s: NetScene, bid: string): NetDevice[] {
  const b = s.buildings.find((x) => x.id === bid);
  if (!b || liveFloors(b).length < 2) return [];
  const bands = new Map(floorBands(b).map((x) => [x.id, x]));
  return s.devices.filter((d) => {
    if (!isLive(d) || d.building !== bid || d.type === "internet") return false;
    const cx = d.x + deviceSize(d).w / 2, cy0 = d.y + deviceSize(d).h / 2;
    if (cx < b.x || cx > b.x + b.w || cy0 < b.y || cy0 > b.y + b.h + 40) return false;   // อยู่นอกกรอบตึก = ไม่นับ
    const band = d.floor ? bands.get(d.floor) : undefined;
    if (!band) return true;
    const cy = d.y + deviceSize(d).h / 2;
    return cy < band.top || cy >= band.bottom;
  });
}
/** จัดอุปกรณ์เข้าแถบชั้นของตัวเอง — ไม่มีชั้น/ชั้นไม่อยู่ในรายการ = ใช้ชั้นตามตำแหน่ง · ที่ผิดแถบย้ายไปแถวว่างในแถบ */
export function arrangeIntoFloors(s: NetScene, bid: string): NetScene {
  const b = s.buildings.find((x) => x.id === bid);
  if (!b || liveFloors(b).length < 2) return s;
  const bands = new Map(floorBands(b).map((x) => [x.id, x]));
  const out = s.devices.map((d) => {
    if (!isLive(d) || d.building !== bid || (d.floor && bands.has(d.floor))) return { ...d };
    return { ...d, floor: floorAt(s, bid, d.y + deviceSize(d).h / 2) ?? d.floor };
  });
  const placed = out.filter((d) => isLive(d) && d.building === bid);
  const overlaps = (x: number, y: number, w: number, h: number, self: string) =>
    placed.some((o) => o.id !== self && x < o.x + deviceSize(o).w + 8 && x + w + 8 > o.x && y < o.y + deviceSize(o).h + 8 && y + h + 8 > o.y);
  const bad = new Set(misplacedInFloors({ ...s, devices: out }, bid).map((d) => d.id));
  for (const d of placed) {
    if (!bad.has(d.id)) continue;
    const band = bands.get(d.floor as string);
    if (!band) continue;
    const { w, h } = deviceSize(d);
    let spot: { x: number; y: number } | null = null;
    for (let y = band.top + (band.top === b.y ? NET_FLOOR_TOP : 0) + 12; y + h <= band.bottom - 4 && !spot; y += 18)
      for (let x = b.x + 14; x + w <= b.x + b.w - 8 && !spot; x += 18) if (!overlaps(x, y, w, h, d.id)) spot = { x, y };
    const p = spot ?? { x: Math.min(Math.max(d.x, b.x + 14), b.x + b.w - w - 8), y: band.top + (band.top === b.y ? NET_FLOOR_TOP : 0) + 12 };
    d.x = p.x; d.y = p.y;
  }
  return { ...s, devices: out };
}
/** สายที่ต่อข้ามชั้นในตึกเดียวกัน = ต้องเดินสายขึ้นชั้น */
export function isRiser(s: NetScene, l: NetLink): boolean {
  if (isPowerLink(l) || l.kind === "wifi") return false;
  const a = s.devices.find((d) => d.id === l.from), b = s.devices.find((d) => d.id === l.to);
  return !!a && !!b && a.building === b.building && !!a.floor && !!b.floor && a.floor !== b.floor;
}
/** อุปกรณ์รองรับไวไฟไหม (ติ๊กเอง > ตามชนิด) */
export const supportsWifi = (s: NetScene, d: NetDevice): boolean => d.wifi ?? typeOf(s, d.type).wifi ?? false;

export const NET_NODE_W = 150;
export const NET_NODE_H = 46;
export const NET_SMALL = 62;
/** อุปกรณ์ปลายทาง (คอม/NAS ปลายสาย) วาดเป็นกล่องเล็ก */
export const isSmallDevice = (d: NetDevice): boolean => d.small ?? ["pc", "laptop", "printer", "camera", "tv"].includes(d.type);
export const deviceSize = (d: NetDevice): { w: number; h: number } => (isSmallDevice(d) ? { w: NET_SMALL, h: NET_SMALL } : { w: NET_NODE_W, h: NET_NODE_H });

// ─── สรุปการเปลี่ยนแปลง (ลง audit) ───────────────────────────────────────
export type NetChange = { field: string; old: unknown; new: unknown; label?: string };
export function netSceneChanges(before: NetScene | null, after: NetScene): NetChange[] {
  const out: NetChange[] = [];
  const b = before ?? { ...after, devices: [], links: [], buildings: [], types: [], checklist: [] };
  const idx = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
  const bd = idx(b.devices); const ad = idx(after.devices);
  for (const d of after.devices) {
    const o = bd.get(d.id);
    if (!o) { out.push({ field: `device:${d.id}`, old: null, new: d.name, label: "เพิ่มอุปกรณ์" }); continue; }
    if (!o.deleted_at && d.deleted_at) { out.push({ field: `device:${d.id}`, old: d.name, new: null, label: "ลบอุปกรณ์ (ถังขยะ)" }); continue; }
    if (o.deleted_at && !d.deleted_at) { out.push({ field: `device:${d.id}`, old: null, new: d.name, label: "กู้คืนอุปกรณ์" }); continue; }
    for (const k of ["name", "name_en", "type", "building", "floor", "mesh", "status", "ports", "note", "small", "wifi"] as const) {
      if ((o[k] ?? "") !== (d[k] ?? "")) out.push({ field: `device:${d.id}.${k}`, old: o[k] ?? null, new: d[k] ?? null, label: `${d.name} · ${k}` });
    }
  }
  for (const o of b.devices) if (!ad.has(o.id)) out.push({ field: `device:${o.id}`, old: o.name, new: null, label: "ลบอุปกรณ์ถาวร" });
  const bl = idx(b.links); const al = idx(after.links);
  for (const l of after.links) {
    const o = bl.get(l.id);
    if (!o) out.push({ field: `link:${l.id}`, old: null, new: `${l.from}→${l.to}`, label: "เพิ่มสาย" });
    else if (!o.deleted_at && l.deleted_at) out.push({ field: `link:${l.id}`, old: `${l.from}→${l.to}`, new: null, label: "ลบสาย (ถังขยะ)" });
    else if (o.deleted_at && !l.deleted_at) out.push({ field: `link:${l.id}`, old: null, new: `${l.from}→${l.to}`, label: "กู้คืนสาย" });
    else if ((o.kind ?? "lan") !== (l.kind ?? "lan") || (o.note ?? "") !== (l.note ?? "")) out.push({ field: `link:${l.id}`, old: `${o.kind ?? "lan"} ${o.note ?? ""}`, new: `${l.kind ?? "lan"} ${l.note ?? ""}`, label: "แก้สาย" });
    else if ((o.color ?? "") !== (l.color ?? "")) out.push({ field: `link:${l.id}.color`, old: o.color ?? null, new: l.color ?? null, label: "สีสาย" });
  }
  for (const o of b.links) if (!al.has(o.id)) out.push({ field: `link:${o.id}`, old: `${o.from}→${o.to}`, new: null, label: "ลบสายถาวร" });
  const bb = idx(b.buildings);
  for (const x of after.buildings) {
    const o = bb.get(x.id);
    if (!o) out.push({ field: `building:${x.id}`, old: null, new: x.name, label: "เพิ่มตึก" });
    else if (o.name !== x.name || (o.name_en ?? "") !== (x.name_en ?? "") || !!o.deleted_at !== !!x.deleted_at) out.push({ field: `building:${x.id}`, old: `${o.name}${o.deleted_at ? " (ลบ)" : ""}`, new: `${x.name}${x.deleted_at ? " (ลบ)" : ""}`, label: "แก้ตึก" });
    else {
      const fl = (b: NetBuilding) => liveFloors(b).map((f) => f.name).join(" / ");
      if (fl(o) !== fl(x)) out.push({ field: `building:${x.id}.floors`, old: fl(o), new: fl(x), label: `${x.name} · ชั้น` });
    }
  }
  const cc = (x: NetScene) => (x.cableColors ?? []).map((c) => `${c.color}=${c.label}/${c.label_en ?? ""}`).sort().join(", ");
  if (cc(b) !== cc(after)) out.push({ field: "cableColors", old: cc(b) || null, new: cc(after) || null, label: "ความหมายสีสาย" });
  const bt = new Map(b.types.map((t) => [t.key, t]));
  for (const t of after.types) { const o = bt.get(t.key); if (!o || o.label !== t.label || o.icon !== t.icon || !!o.wifi !== !!t.wifi || !!o.deleted_at !== !!t.deleted_at) out.push({ field: `type:${t.key}`, old: o?.label ?? null, new: t.deleted_at ? null : t.label, label: "ชนิดอุปกรณ์" }); }
  const bc = idx(b.checklist);
  for (const c of after.checklist) {
    const o = bc.get(c.id);
    if (!o) out.push({ field: `check:${c.id}`, old: null, new: c.text, label: "เพิ่มรายการ" });
    else if (!!o.done !== !!c.done) out.push({ field: `check:${c.id}`, old: !!o.done, new: !!c.done, label: c.text });
    else if (o.text !== c.text || (o.detail ?? "") !== (c.detail ?? "") || !!o.deleted_at !== !!c.deleted_at) out.push({ field: `check:${c.id}`, old: o.text, new: c.deleted_at ? null : c.text, label: "แก้รายการ" });
  }
  return out.slice(0, 60);
}

/** ลบอุปกรณ์ = ย้ายเข้าถังขยะ พร้อมสายที่ต่ออยู่ (กู้คืนอุปกรณ์ = สายกลับมาด้วย) */
export function trashDevice(s: NetScene, id: string, at = now0()): NetScene {
  return {
    ...s,
    devices: s.devices.map((d) => (d.id === id ? { ...d, deleted_at: at } : d)),
    links: s.links.map((l) => ((l.from === id || l.to === id) && !l.deleted_at ? { ...l, deleted_at: at } : l)),
  };
}
export function restoreDevice(s: NetScene, id: string): NetScene {
  const at = s.devices.find((d) => d.id === id)?.deleted_at;
  return {
    ...s,
    devices: s.devices.map((d) => (d.id === id ? { ...d, deleted_at: null } : d)),
    // สายที่ถูกลบพร้อมกัน (เวลาเดียวกัน) กลับมาด้วย
    links: s.links.map((l) => ((l.from === id || l.to === id) && at && l.deleted_at === at ? { ...l, deleted_at: null } : l)),
  };
}
/** ลบถาวร (เฉพาะของในถังขยะ) */
export function purgeDevice(s: NetScene, id: string): NetScene {
  const d = s.devices.find((x) => x.id === id);
  if (!d || !d.deleted_at) return s;
  return { ...s, devices: s.devices.filter((x) => x.id !== id), links: s.links.filter((l) => l.from !== id && l.to !== id) };
}

/** มีสายระหว่าง 2 อุปกรณ์นี้แล้ว (ไม่สนทิศ) */
export const hasLink = (s: NetScene, a: string, b: string): boolean =>
  s.links.some((l) => isLive(l) && ((l.from === a && l.to === b) || (l.from === b && l.to === a)));

// ─── ภาพผัง (SVG) สำหรับส่งออกรูป/PDF ───────────────────────────────────
const esc = (v: string): string => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** เส้นหักมุมจากใต้กล่องต้นทาง → เหนือกล่องปลายทาง (ใช้ทั้งหน้าจอและภาพส่งออก) */
export function linkPath(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): string {
  const ax = a.x + a.w / 2, ay = a.y + a.h, bx = b.x + b.w / 2, by = b.y;
  if (by >= ay + 8) { const my = by - 14; return `M${ax} ${ay}V${my}H${bx}V${by}`; }
  // ปลายทางอยู่สูงกว่า/ระดับเดียวกัน → ออกด้านข้าง
  const right = bx >= ax;
  const sx = right ? a.x + a.w : a.x, sy = a.y + a.h / 2, ex = right ? b.x : b.x + b.w, ey = b.y + b.h / 2;
  const mx = (sx + ex) / 2;
  return `M${sx} ${sy}H${mx}V${ey}H${ex}`;
}

/**
 * วาดผังเป็น SVG (string) — ใช้ส่งออกรูป/พิมพ์ PDF · ไอคอนวาดจาก path ที่ส่งเข้ามา (iconPaths: key → d[])
 * opts.t = ตัวเลือกภาษา · opts.building = กรองตึกเดียว
 */
export function networkMapSvg(s: NetScene, opts: { t: (th: string, en: string) => string; building?: string | null; floor?: string | null; iconPaths?: (icon: string) => string[] | null; dark?: boolean }): string {
  const { t } = opts;
  const fg = opts.dark ? "#e6ecee" : "#1d2528", muted = opts.dark ? "#9aa9ad" : "#5d6a6e", panel = opts.dark ? "#1c2326" : "#ffffff", edge = opts.dark ? "#3a464a" : "#cfd8da", bg = opts.dark ? "#14191b" : "#f5f6f4";
  const devs = s.devices.filter((d) => isLive(d) && (!opts.building || d.building === opts.building) && (!opts.floor || d.floor === opts.floor));
  const ids = new Set(devs.map((d) => d.id));
  const blds = s.buildings.filter((b) => isLive(b) && (!opts.building || b.id === opts.building));
  const boxes = [...blds.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })), ...devs.map((d) => ({ x: d.x, y: d.y, ...deviceSize(d) }))];
  if (!boxes.length) return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"></svg>`;
  const minX = Math.min(...boxes.map((b) => b.x)) - 20, minY = Math.min(...boxes.map((b) => b.y)) - 20;
  const shown = new Set(liveLinks(s).filter((l) => ids.has(l.from) && ids.has(l.to)).map((l) => l.id));
  const legend = usedCableLegend(s, shown);
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 20, maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 20 + (legend.length ? legend.length * 16 + 8 : 0);
  const W = maxX - minX, H = maxY - minY;
  const parts: string[] = [];
  parts.push(`<rect x="${minX}" y="${minY}" width="${W}" height="${H}" fill="${bg}"/>`);
  for (const b of blds) {
    parts.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="none" stroke="${edge}" stroke-width="1.5" stroke-dasharray="6 4"/>`);
    parts.push(`<text x="${b.x + 14}" y="${b.y + 24}" font-size="15" font-weight="700" fill="${fg}">${esc(t(b.name, b.name_en || b.name))}</text>`);
    const bands = floorBands(b);
    if (bands.length > 1) bands.forEach((band, i) => {
      if (i) parts.push(`<line x1="${b.x + 6}" y1="${band.top}" x2="${b.x + b.w - 6}" y2="${band.top}" stroke="${edge}" stroke-width="1.2" stroke-dasharray="4 4"/>`);
      parts.push(`<text x="${b.x + b.w - 12}" y="${(i ? band.top : b.y + NET_FLOOR_TOP) + 16}" text-anchor="end" font-size="11" fill="${muted}">${esc(t(band.floor.name, band.floor.name_en || band.floor.name))}</text>`);
    });
  }
  const byId = new Map(devs.map((d) => [d.id, d]));
  for (const l of liveLinks(s)) {
    if (!ids.has(l.from) || !ids.has(l.to)) continue;
    const a = byId.get(l.from) as NetDevice, b = byId.get(l.to) as NetDevice;
    const pw = isPowerLink(l);
    const col = linkColor(s, l);
    parts.push(`<path d="${linkPath({ x: a.x, y: a.y, ...deviceSize(a) }, { x: b.x, y: b.y, ...deviceSize(b) })}" fill="none" stroke="${col}" stroke-width="${pw ? 2 : 2.5}"${l.kind === "wifi" ? ` stroke-dasharray="5 5"` : pw ? ` stroke-dasharray="2 4" stroke-linecap="round"` : ""}/>`);
  }
  for (const d of devs) {
    const { w, h } = deviceSize(d);
    const ty = typeOf(s, d.type);
    const stroke = d.type === "nas" ? NET_NAS_COLOR : meshColor(s, d.mesh) ?? (opts.dark ? "#5f6f74" : "#9aa7ab");
    const dash = d.status === "spare" ? ` stroke-dasharray="5 4"` : "";
    parts.push(`<rect x="${d.x}" y="${d.y}" width="${w}" height="${h}" rx="8" fill="${panel}" stroke="${stroke}" stroke-width="2"${dash}/>`);
    const paths = opts.iconPaths?.(ty.icon) ?? null;
    const small = isSmallDevice(d);
    const ix = small ? d.x + w / 2 - 11 : d.x + 10, iy = small ? d.y + 8 : d.y + h / 2 - 11;
    if (paths) parts.push(`<g transform="translate(${ix} ${iy}) scale(${22 / 24})" fill="none" stroke="${fg}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths.map((p) => `<path d="${p}"/>`).join("")}</g>`);
    const name = esc(t(d.name, d.name_en || d.name));
    if (small) parts.push(`<text x="${d.x + w / 2}" y="${d.y + h - 9}" text-anchor="middle" font-size="11" font-weight="600" fill="${fg}">${name}</text>`);
    else {
      parts.push(`<text x="${d.x + 40}" y="${d.y + (d.mesh || d.ports ? 20 : 28)}" font-size="13" font-weight="600" fill="${fg}">${name}</text>`);
      const sub = [d.mesh ? t(`ชุด ${d.mesh}`, `Set ${d.mesh}`) : "", d.ports ? `${portsUsed(s, d.id)}/${d.ports} ${t("ช่อง", "ports")}` : ""].filter(Boolean).join(" · ");
      if (sub) parts.push(`<text x="${d.x + 40}" y="${d.y + 36}" font-size="11" fill="${muted}">${esc(sub)}</text>`);
    }
    if (supportsWifi(s, d)) parts.push(`<text x="${d.x + w - 4}" y="${d.y - 3}" text-anchor="end" font-size="10" fill="${NET_LAN_COLOR}">Wi-Fi</text>`);
    if (d.status && d.status !== "active") parts.push(`<circle cx="${d.x + w - 7}" cy="${d.y + 7}" r="4" fill="${NET_STATUS_META[d.status].color}"/>`);
  }
  // คำอธิบายสีสาย (ใต้ผัง มุมขวา — เผื่อที่ไว้แล้วตอนคิดขนาด)
  legend.forEach((c, i) => {
    const y = minY + H - 14 - (legend.length - 1 - i) * 16;
    const x = minX + W - 190;
    parts.push(`<line x1="${x}" y1="${y - 4}" x2="${x + 22}" y2="${y - 4}" stroke="${c.color}" stroke-width="3"/><text x="${x + 28}" y="${y}" font-size="11" fill="${fg}">${esc(t(c.label, c.label_en || c.label))}</text>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${W} ${H}" width="${W}" height="${H}" font-family="'Noto Sans Thai','Sarabun',system-ui,sans-serif">${parts.join("")}</svg>`;
}

/** เอกสารพิมพ์ (ภาพผัง + ตารางอุปกรณ์) — ใช้ทั้งบันทึกรูป และพิมพ์/บันทึก PDF */
/** ส่วนที่จะพิมพ์ (ผู้ใช้เลือกเอง) — ไม่ส่ง = พิมพ์ผัง + ตารางอุปกรณ์ */
export type NetPrintParts = { map: boolean; devices: boolean; cables: boolean };
export const NET_PRINT_DEFAULT: NetPrintParts = { map: true, devices: true, cables: false };

export function networkMapPrintHtml(s: NetScene, opts: { t: (th: string, en: string) => string; building?: string | null; floor?: string | null; iconPaths?: (icon: string) => string[] | null; title?: string; parts?: NetPrintParts }): string {
  const { t } = opts;
  const parts = opts.parts && (opts.parts.map || opts.parts.devices || opts.parts.cables) ? opts.parts : NET_PRINT_DEFAULT;
  const svg = networkMapSvg(s, { t, building: opts.building, floor: opts.floor, iconPaths: opts.iconPaths });
  const bName = (id: string) => { const b = s.buildings.find((x) => x.id === id); return b ? t(b.name, b.name_en || b.name) : id; };
  const dName = (id: string) => { const d = s.devices.find((x) => x.id === id); return d ? t(d.name, d.name_en || d.name) : id; };
  const rows = s.devices.filter((d) => isLive(d) && (!opts.building || d.building === opts.building) && (!opts.floor || d.floor === opts.floor)).map((d) => {
    const up = liveLinks(s).filter((l) => l.to === d.id && !isPowerLink(l)).map((l) => dName(l.from)).join(", ");
    const ty = typeOf(s, d.type);
    return `<tr><td>${esc(t(d.name, d.name_en || d.name))}</td><td>${esc(t(ty.label, ty.label_en || ty.label))}</td><td>${esc(bName(d.building))}</td><td>${esc(floorLabel(s, d, t))}</td><td>${esc(d.mesh ?? "")}</td><td>${esc(up)}</td><td>${d.ports ? `${portsUsed(s, d.id)}/${d.ports}` : ""}</td><td>${esc(t(NET_STATUS_META[d.status ?? "active"].label, NET_STATUS_META[d.status ?? "active"].label_en))}</td><td>${esc(d.note ?? "")}</td></tr>`;
  }).join("");
  const inScope = (id: string) => { const d = s.devices.find((x) => x.id === id); return !!d && (!opts.building || d.building === opts.building) && (!opts.floor || d.floor === opts.floor); };
  const cableRows = liveLinks(s).filter((l) => inScope(l.from) || inScope(l.to)).map((l) => {
    const c = linkColor(s, l); const m = NET_LINK_KIND_META[l.kind ?? "lan"];
    return `<tr><td>${esc(dName(l.from))}</td><td>${esc(dName(l.to))}</td><td>${esc(t(m.label, m.label_en))}</td><td><span style="display:inline-block;width:18px;height:4px;background:${c};vertical-align:middle;margin-right:4px"></span>${esc(cableColorLabel(s, c, t))}</td><td>${isRiser(s, l) ? "↕" : ""}</td><td>${esc(l.note ?? "")}</td></tr>`;
  }).join("");
  const title = esc(opts.title ?? t("ผังอินเทอร์เน็ต", "Network map"));
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;600;700&display=swap">
<style>@page{size:A4 landscape;margin:10mm}body{font-family:'Noto Sans Thai','Sarabun',system-ui,sans-serif;color:#1d2528;margin:0;padding:16px;background:#fff}
h1{font-size:20px;margin:0 0 8px}.map svg{width:100%;height:auto;border:1px solid #d5dcdd;border-radius:8px}
table{width:100%;border-collapse:collapse;font-size:11px;margin-top:12px}th,td{border:1px solid #d5dcdd;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f4f4}
.note{font-size:11px;color:#5d6a6e;margin-top:6px}</style></head><body>
<h1>${title}</h1>${parts.map ? `<div class="map">${svg}</div>` : ""}
${parts.devices ? `<table><thead><tr><th>${t("อุปกรณ์", "Device")}</th><th>${t("ชนิด", "Type")}</th><th>${t("ตึก", "Building")}</th><th>${t("ชั้น", "Floor")}</th><th>${t("เมช", "Mesh")}</th><th>${t("ต่อกับ", "Connected to")}</th><th>${t("ช่อง", "Ports")}</th><th>${t("สถานะ", "Status")}</th><th>${t("หมายเหตุ", "Note")}</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
${parts.cables ? `<table><thead><tr><th>${t("ต้นทาง", "From")}</th><th>${t("ปลายทาง", "To")}</th><th>${t("ชนิดสาย", "Type")}</th><th>${t("สีสาย", "Color")}</th><th>${t("ขึ้นชั้น", "Riser")}</th><th>${t("หมายเหตุ", "Note")}</th></tr></thead><tbody>${cableRows}</tbody></table>` : ""}
<div class="note">${t("พิมพ์จากแอปผังอินเทอร์เน็ต", "Printed from the Network map app")} · ${new Date().toLocaleString()}</div>
</body></html>`;
}
