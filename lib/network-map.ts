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
 */

export const NET_ENTITY_TYPE = "network_map";
export const NET_ENTITY_ID = "main";
export const NET_SCENE_KIND = "network_map";

export type NetStatus = "active" | "broken" | "spare";
export type NetLinkKind = "lan" | "wifi";

export type NetBuilding = { id: string; name: string; name_en?: string; x: number; y: number; w: number; h: number; deleted_at?: string | null };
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
  x: number; y: number;
  deleted_at?: string | null;
};
export type NetLink = { id: string; from: string; to: string; kind?: NetLinkKind; note?: string; deleted_at?: string | null };
export type NetDeviceType = { key: string; label: string; label_en?: string; icon: string; ports?: number; deleted_at?: string | null };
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
  { key: "laptop", label: "โน้ตบุ๊ก", label_en: "Laptop", icon: "i:device-laptop" },
  { key: "printer", label: "ปริ้นเตอร์", label_en: "Printer", icon: "i:printer" },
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

const now0 = (): string => new Date().toISOString();
export const newNetId = (prefix = "n"): string => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const isLive = <T extends { deleted_at?: string | null }>(x: T): boolean => !x.deleted_at;

// ─── ข้อมูลตั้งต้น (ตามสเปก Network-Map-ERP-Spec.md) ─────────────────────────
export function seedNetworkMap(): NetScene {
  const D = (id: string, name: string, name_en: string, type: string, building: string, x: number, y: number, extra: Partial<NetDevice> = {}): NetDevice =>
    ({ id, name, name_en, type, building, x, y, status: "active", ...extra });
  const pcs1 = [1, 2, 3, 4, 5, 6].map((i) => D(`b1-pc${i}`, `คอม ${i}`, `PC ${i}`, "pc", "b1", 14 + (i - 1) * 66, 560, { floor: i <= 5 ? "1" : "2" }));
  const devices: NetDevice[] = [
    D("inet", "อินเทอร์เน็ต", "Internet", "internet", "b1", 40, 50),
    D("modem", "โมเด็ม", "Modem", "modem", "b1", 40, 130, { floor: "1" }),
    D("router", "เราเตอร์", "Router", "router", "b1", 40, 210, { floor: "1", ports: 4, note: "แจก IP ตัวเดียว · DHCP .100–.199" }),
    D("sw-main", "สวิตช์หลัก 8 ช่อง", "Main switch (8-port)", "switch", "b1", 40, 290, { floor: "1", ports: 8 }),
    D("nas-main", "Synology NAS หลัก", "Main Synology NAS", "nas", "b1", 14, 390, { floor: "1", note: "IP คงที่: (ใส่เลข IP จริง เช่น 192.168.1.10)" }),
    D("sw-2", "สวิตช์ 2", "Switch 2", "switch", "b1", 14, 470, { floor: "1", ports: 8 }),
    D("b1-ap1", "AP ชั้น 1", "AP floor 1", "ap", "b1", 230, 390, { floor: "1", mesh: "A" }),
    D("b1-ap2", "AP ชั้น 2", "AP floor 2", "ap", "b1", 230, 470, { floor: "2", mesh: "A" }),
    D("b1-ap-spare", "เมชสำรอง", "Spare mesh", "ap", "b1", 250, 130, { mesh: "A", status: "spare", note: "สำรอง 1 ตัว (ชุด A)" }),
    ...pcs1,
    D("b2-ap1", "AP ชั้น 1", "AP floor 1", "ap", "b2", 480, 390, { floor: "1", mesh: "B" }),
    D("b2-ap2", "AP ชั้น 2", "AP floor 2", "ap", "b2", 480, 470, { floor: "2", mesh: "B" }),
    D("b2-pc", "คอมพิวเตอร์", "Computer", "pc", "b2", 610, 560, { floor: "1", note: "ต่อช่องแลนของ AP ชั้น 1" }),
    D("b3-ap1", "AP ชั้น 1", "AP floor 1", "ap", "b3", 770, 390, { floor: "1", mesh: "C" }),
    D("b3-ap2", "AP ชั้น 2", "AP floor 2", "ap", "b3", 770, 470, { floor: "2", mesh: "C" }),
    D("b3-sw", "สวิตช์เล็ก 5 ช่อง", "Small switch (5-port)", "switch", "b3", 930, 390, { floor: "1", ports: 5 }),
    D("b3-pc", "คอมพิวเตอร์", "Computer", "pc", "b3", 900, 560, { floor: "1" }),
    D("b3-nas", "NAS เล็ก", "Small NAS", "nas", "b3", 980, 560, { floor: "1", small: true, note: "ข้อมูลคนละชุดกับ NAS หลัก · IP คงที่: (ใส่เลข IP จริง)" }),
    D("b4-ap1", "AP ชั้นล่าง", "AP ground floor", "ap", "b4", 1120, 390, { floor: "1", mesh: "B" }),
    D("b4-sw", "สวิตช์เล็ก 5 ช่อง", "Small switch (5-port)", "switch", "b4", 1120, 470, { floor: "1", ports: 5 }),
    D("b4-pc", "คอมพิวเตอร์", "Computer", "pc", "b4", 1110, 560, { floor: "1" }),
    D("b4-nas", "NAS สำรอง", "Backup NAS", "nas", "b4", 1200, 560, { floor: "1", small: true, note: "สำรองจาก NAS หลักด้วย Hyper Backup · IP คงที่: (ใส่เลข IP จริง)" }),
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
  ];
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
      { id: "b1", name: "ตึก 1", name_en: "Building 1", x: 0, y: 0, w: 420, h: 640 },
      { id: "b2", name: "ตึก 2", name_en: "Building 2", x: 450, y: 0, w: 260, h: 640 },
      { id: "b3", name: "ตึก 3", name_en: "Building 3", x: 740, y: 0, w: 330, h: 640 },
      { id: "b4", name: "ตึก 4 (ชั้นเดียว)", name_en: "Building 4 (single floor)", x: 1100, y: 0, w: 260, h: 640 },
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
  };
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
  const links = liveLinks(s);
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
    for (const k of ["name", "name_en", "type", "building", "floor", "mesh", "status", "ports", "note", "small"] as const) {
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
  }
  for (const o of b.links) if (!al.has(o.id)) out.push({ field: `link:${o.id}`, old: `${o.from}→${o.to}`, new: null, label: "ลบสายถาวร" });
  const bb = idx(b.buildings);
  for (const x of after.buildings) {
    const o = bb.get(x.id);
    if (!o) out.push({ field: `building:${x.id}`, old: null, new: x.name, label: "เพิ่มตึก" });
    else if (o.name !== x.name || (o.name_en ?? "") !== (x.name_en ?? "") || !!o.deleted_at !== !!x.deleted_at) out.push({ field: `building:${x.id}`, old: `${o.name}${o.deleted_at ? " (ลบ)" : ""}`, new: `${x.name}${x.deleted_at ? " (ลบ)" : ""}`, label: "แก้ตึก" });
  }
  const bt = new Map(b.types.map((t) => [t.key, t]));
  for (const t of after.types) { const o = bt.get(t.key); if (!o || o.label !== t.label || o.icon !== t.icon || !!o.deleted_at !== !!t.deleted_at) out.push({ field: `type:${t.key}`, old: o?.label ?? null, new: t.deleted_at ? null : t.label, label: "ชนิดอุปกรณ์" }); }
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
export function networkMapSvg(s: NetScene, opts: { t: (th: string, en: string) => string; building?: string | null; iconPaths?: (icon: string) => string[] | null; dark?: boolean }): string {
  const { t } = opts;
  const fg = opts.dark ? "#e6ecee" : "#1d2528", muted = opts.dark ? "#9aa9ad" : "#5d6a6e", panel = opts.dark ? "#1c2326" : "#ffffff", edge = opts.dark ? "#3a464a" : "#cfd8da", bg = opts.dark ? "#14191b" : "#f5f6f4";
  const devs = s.devices.filter((d) => isLive(d) && (!opts.building || d.building === opts.building));
  const ids = new Set(devs.map((d) => d.id));
  const blds = s.buildings.filter((b) => isLive(b) && (!opts.building || b.id === opts.building));
  const boxes = [...blds.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })), ...devs.map((d) => ({ x: d.x, y: d.y, ...deviceSize(d) }))];
  if (!boxes.length) return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"></svg>`;
  const minX = Math.min(...boxes.map((b) => b.x)) - 20, minY = Math.min(...boxes.map((b) => b.y)) - 20;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 20, maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 20;
  const W = maxX - minX, H = maxY - minY;
  const parts: string[] = [];
  parts.push(`<rect x="${minX}" y="${minY}" width="${W}" height="${H}" fill="${bg}"/>`);
  for (const b of blds) {
    parts.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="none" stroke="${edge}" stroke-width="1.5" stroke-dasharray="6 4"/>`);
    parts.push(`<text x="${b.x + 14}" y="${b.y + 24}" font-size="15" font-weight="700" fill="${fg}">${esc(t(b.name, b.name_en || b.name))}</text>`);
  }
  const byId = new Map(devs.map((d) => [d.id, d]));
  for (const l of liveLinks(s)) {
    if (!ids.has(l.from) || !ids.has(l.to)) continue;
    const a = byId.get(l.from) as NetDevice, b = byId.get(l.to) as NetDevice;
    const both = a.type === "ap" && b.type === "ap" && a.mesh && a.mesh === b.mesh;
    const col = both ? meshColor(s, a.mesh) ?? NET_LAN_COLOR : NET_LAN_COLOR;
    parts.push(`<path d="${linkPath({ x: a.x, y: a.y, ...deviceSize(a) }, { x: b.x, y: b.y, ...deviceSize(b) })}" fill="none" stroke="${col}" stroke-width="2.5"${l.kind === "wifi" ? ` stroke-dasharray="5 5"` : ""}/>`);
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
    if (d.status && d.status !== "active") parts.push(`<circle cx="${d.x + w - 7}" cy="${d.y + 7}" r="4" fill="${NET_STATUS_META[d.status].color}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${W} ${H}" width="${W}" height="${H}" font-family="'Noto Sans Thai','Sarabun',system-ui,sans-serif">${parts.join("")}</svg>`;
}

/** เอกสารพิมพ์ (ภาพผัง + ตารางอุปกรณ์) — ใช้ทั้งบันทึกรูป และพิมพ์/บันทึก PDF */
export function networkMapPrintHtml(s: NetScene, opts: { t: (th: string, en: string) => string; building?: string | null; iconPaths?: (icon: string) => string[] | null; title?: string }): string {
  const { t } = opts;
  const svg = networkMapSvg(s, { t, building: opts.building, iconPaths: opts.iconPaths });
  const bName = (id: string) => { const b = s.buildings.find((x) => x.id === id); return b ? t(b.name, b.name_en || b.name) : id; };
  const dName = (id: string) => { const d = s.devices.find((x) => x.id === id); return d ? t(d.name, d.name_en || d.name) : id; };
  const rows = s.devices.filter((d) => isLive(d) && (!opts.building || d.building === opts.building)).map((d) => {
    const up = liveLinks(s).filter((l) => l.to === d.id).map((l) => dName(l.from)).join(", ");
    const ty = typeOf(s, d.type);
    return `<tr><td>${esc(t(d.name, d.name_en || d.name))}</td><td>${esc(t(ty.label, ty.label_en || ty.label))}</td><td>${esc(bName(d.building))}</td><td>${esc(d.floor ?? "")}</td><td>${esc(d.mesh ?? "")}</td><td>${esc(up)}</td><td>${d.ports ? `${portsUsed(s, d.id)}/${d.ports}` : ""}</td><td>${esc(t(NET_STATUS_META[d.status ?? "active"].label, NET_STATUS_META[d.status ?? "active"].label_en))}</td><td>${esc(d.note ?? "")}</td></tr>`;
  }).join("");
  const title = esc(opts.title ?? t("ผังอินเทอร์เน็ต", "Network map"));
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;600;700&display=swap">
<style>@page{size:A4 landscape;margin:10mm}body{font-family:'Noto Sans Thai','Sarabun',system-ui,sans-serif;color:#1d2528;margin:0;padding:16px;background:#fff}
h1{font-size:20px;margin:0 0 8px}.map svg{width:100%;height:auto;border:1px solid #d5dcdd;border-radius:8px}
table{width:100%;border-collapse:collapse;font-size:11px;margin-top:12px}th,td{border:1px solid #d5dcdd;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f1f4f4}
.note{font-size:11px;color:#5d6a6e;margin-top:6px}</style></head><body>
<h1>${title}</h1><div class="map">${svg}</div>
<table><thead><tr><th>${t("อุปกรณ์", "Device")}</th><th>${t("ชนิด", "Type")}</th><th>${t("ตึก", "Building")}</th><th>${t("ชั้น", "Floor")}</th><th>${t("เมช", "Mesh")}</th><th>${t("ต่อกับ", "Connected to")}</th><th>${t("ช่อง", "Ports")}</th><th>${t("สถานะ", "Status")}</th><th>${t("หมายเหตุ", "Note")}</th></tr></thead><tbody>${rows}</tbody></table>
<div class="note">${t("พิมพ์จากแอปผังอินเทอร์เน็ต", "Printed from the Network map app")} · ${new Date().toLocaleString()}</div>
</body></html>`;
}
