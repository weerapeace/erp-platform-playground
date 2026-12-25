/**
 * ศูนย์ร้านออนไลน์ (/master/channel-portal) — กติกาล้วน ๆ (ใช้ทั้ง server/client/เทสต์ · เทสต์ lib/__tests__/channel-portal.test.ts)
 * เจ้าของเลือก 2026-11-24 (widget รอบ 2): หน้าทางเข้าเดียวแทน BigSeller + ข้อ 1 หน้าแรกแอป "ช่องทางขาย" · 2 เพิ่มหน้าที่หลุดเมนู
 *   · 3 ปุ่มดึงออเดอร์บนการ์ดร้าน · 4 ปักหมุด = การ์ด "เมนูของฉัน" แถวบน · 6 ซ่อนทางลัดตามสิทธิ์ แบบ B (สิทธิ์ + "ใครเห็นเมนูไหน" ของแอป)
 *
 * - ทางลัดทุกหน้า (PORTAL_GROUPS) = หน้าเดิมที่มีอยู่แล้วทั้งหมด (ไม่สร้างหน้าใหม่ซ้ำ) · เพิ่มหน้าใหม่ → เพิ่มที่นี่ที่เดียว
 * - ใครเห็นทางลัด (portalLinkVisible) = กฎเดียวกับแถบเมนูของแอป (lib/menu-visibility) ถ้าหน้านั้นเป็นเมนูในแอป "ช่องทางขาย"
 *   ไม่เป็นเมนู = ดูสิทธิ์ของหน้าอย่างเดียว · ซ่อน ≠ ห้ามเข้า (กันจริงที่ API ของแต่ละหน้า)
 * - สถานะการ์ดร้าน (portalConnState) · งานที่ต้องทำ (buildPortalTodos) · หมุดของฉัน (parsePins/togglePin/movePin)
 * ตัวนับฝั่ง server = lib/channel-portal-server · หน้าตา = components/channel-portal
 */
import { menuVisibilityFor, type MenuViewer } from "@/lib/menu-visibility";

export const PORTAL_APP_KEY = "marketplace";
export const PORTAL_PATH = "/master/channel-portal";
/** ที่เก็บหมุดของฉัน (user_ui_prefs ผ่าน useUserPref) */
export const PORTAL_PINS_KEY = "channel_portal_pins";
export const PORTAL_PINS_MAX = 12;

export type PortalLink = { key: string; label: string; hint: string; href: string; icon: string; perm: string | null };
export type PortalGroup = { key: string; label: string; icon: string; links: PortalLink[] };

/** ทางลัดทุกหน้า แบ่งตามงาน (ชุดเดียวกับหมวดเมนูแอป — จัดใหม่ 2026-12-03: ออเดอร์ · ลูกค้า · สินค้า & สต๊อก · ยอดขาย & โปร · ตั้งค่า) · perm = สิทธิ์ที่หน้านั้น/API ของหน้านั้นใช้จริง (ตรงกับ permission_key ของเมนู) */
export const PORTAL_GROUPS: PortalGroup[] = [
  {
    key: "orders", label: "ออเดอร์", icon: "truck", links: [
      { key: "orders", label: "ศูนย์ออเดอร์", hint: "ออเดอร์ทุกร้าน + ใบปะหน้า", href: "/master/platform-orders", icon: "receipt", perm: "platform_orders.view" },
      { key: "packing", label: "แพ็คสินค้า", hint: "สแกน + อัดคลิปตอนแพ็ก", href: "/packing", icon: "package", perm: "packing.pack" },
      { key: "returns", label: "รับคืน & ยกเลิก", hint: "สแกนกล่องคืน · ออเดอร์ยกเลิก/คืน", href: "/order-ops/returns", icon: "package-import", perm: "order_ops.view" },
      { key: "after_sales", label: "ซ่อม · เปลี่ยน · รอของ", hint: "เคสซ่อม/เปลี่ยนคืน/รอของ", href: "/order-ops/after-sales", icon: "tool", perm: "order_ops.view" },
      { key: "gift_cards", label: "คำสั่งพิเศษ & การ์ด", hint: "การ์ด · ห่อ · สลักชื่อ · รอของ", href: "/order-ops/instructions", icon: "gift", perm: "order_ops.view" },
      { key: "customer_preview", label: "ทำตัวอย่างให้ลูกค้า", hint: "สลักชื่อ · การ์ด ให้ลูกค้าดูก่อนสั่ง", href: "/order-ops/customer-preview", icon: "wand", perm: "order_ops.view" },
    ],
  },
  {
    key: "customers", label: "ลูกค้า", icon: "users", links: [
      { key: "chat", label: "แชทลูกค้า", hint: "รวมแชททุกช่องทาง", href: "/chat", icon: "chat", perm: "chat.view" },
      { key: "risky_buyers", label: "ผู้ซื้อเสี่ยง", hint: "แบล็กลิสต์ · ยกเลิกบ่อย/ไม่รับของ", href: "/order-ops/risky-buyers", icon: "user-x", perm: "platform_orders.view" },
      { key: "reviews", label: "รีวิวสินค้า", hint: "รีวิวทุกร้าน · ตอบ · ลูกค้าบ่นอะไร", href: "/order-ops/reviews", icon: "star", perm: "reviews.view" },
      { key: "customers", label: "รายงานลูกค้า", hint: "ลูกค้าเก่า/ใหม่ ซื้อซ้ำ จังหวัด ลูกค้าประจำ", href: "/marketing/dashboard?tab=customers", icon: "users", perm: "marketing.dashboard.view" },
    ],
  },
  {
    key: "products", label: "สินค้า & สต๊อก", icon: "box", links: [
      { key: "catalog_shop", label: "สินค้าบนร้าน", hint: "ดูของบนร้านแบบหลังร้าน", href: "/master/platform-catalog?view=shop", icon: "store", perm: "products.platforms.view" },
      { key: "match", label: "จับคู่สินค้า", hint: "ของบนร้าน ↔ สินค้าในระบบ", href: "/master/platform-catalog?view=match", icon: "link", perm: "products.platforms.view" },
      { key: "cross", label: "เช็กข้ามร้าน", hint: "ลงครบทุกร้านไหม ราคาตรงไหม", href: "/master/platform-catalog?view=cross", icon: "table-view", perm: "products.platforms.view" },
      { key: "dupes", label: "สินค้าซ้ำ", hint: "1 รุ่นลงซ้ำหลายรายการ", href: "/master/platform-catalog?view=dupes", icon: "documents", perm: "products.platforms.view" },
      { key: "shop_cats", label: "หมวดในร้าน", hint: "จัดหมวดในหน้าร้าน", href: "/master/platform-catalog?view=cats", icon: "folder", perm: "products.platforms.view" },
      { key: "listing", label: "ลงสินค้าขึ้นร้าน", hint: "เตรียม + ส่งสินค้าขึ้นร้าน", href: "/master/platform-listing", icon: "upload", perm: "products.platforms.view" },
      { key: "sku_where", label: "สินค้าเราขายที่ไหน", hint: "รุ่นเรา × ทุกร้าน", href: "/master/platform-sku", icon: "map", perm: "products.platforms.view" },
      { key: "online_stock", label: "คลังสินค้าออนไลน์", hint: "ยอดแต่ละร้าน · ใกล้หมด · ไม่ตรงกัน", href: "/master/online-stock", icon: "warehouse", perm: "products.platforms.view" },
      { key: "sku_sets", label: "ชุดสินค้า (Bundle)", hint: "ขายหลายชิ้นเป็น 1 ชุด · ยอดนับจากชิ้นในชุด", href: "/master/sku-sets", icon: "gift", perm: "products.view" },
      { key: "online_receive", label: "รับสินค้าเข้า (ออนไลน์)", hint: "รับของ Louis Montini · Pixie Dustie เข้าคลังออนไลน์ ตามใบสั่งผลิต / ใบสั่งซื้อ", href: "/master/online-receive", icon: "box", perm: "stock.view" },
      { key: "online_receive_line", label: "บอทไลน์รับของ", hint: "เลือกกลุ่มไลน์ที่พนักงานพิมพ์รับของ (ยืนยัน 2 ครั้ง · เปิดขายก่อนตรวจ QC)", href: "/master/online-receive?line=1", icon: "message-circle", perm: "admin.users" },
      { key: "stock_sync", label: "ซิงค์สต๊อก (เทียบยอด)", hint: "เทียบสต๊อกระบบกับร้าน", href: "/master/stock-sync", icon: "exchange", perm: "products.platforms.view" },
      { key: "reorder", label: "แนะนำสั่งซื้อ / สั่งผลิต", hint: "ของจะหมดเมื่อไหร่ · ควรสั่งเท่าไร · เปิดใบขอซื้อ/สั่งผลิต", href: "/master/reorder", icon: "shopping-cart", perm: "products.platforms.view" },
      { key: "dead_stock", label: "สินค้าจมทุน + ขายดี", hint: "ไม่ขาย 7 วัน–1 ปี · มูลค่าที่จม · ขายดีประจำเดือน", href: "/master/dead-stock", icon: "box", perm: "products.platforms.view" },
    ],
  },
  {
    key: "sales", label: "ยอดขาย & โปร", icon: "tag", links: [
      { key: "dashboard", label: "แดชบอร์ดช่องทางขาย", hint: "ยอดขาย เป้า ร้านไหนขายดี", href: "/master/platform-dashboard", icon: "chart", perm: "products.platforms.view" },
      { key: "sales", label: "สินค้าที่ขายได้", hint: "ขายตัวไหนได้เท่าไร", href: "/master/platform-sales", icon: "trend-up", perm: "platform_orders.view" },
      { key: "profit", label: "กำไร-ขาดทุน", hint: "กำไรต่อออเดอร์ · ต่อวัน · ต่อร้าน", href: "/master/platform-profit", icon: "calc", perm: "platform_orders.view" },
      { key: "promotions", label: "โปรโมชันทุกร้าน", hint: "ปฏิทินโปร · คูปอง Flash Sale Bundle · เตือนทับ/ต่ำกว่าทุน", href: "/master/promotions", icon: "tag", perm: "products.platforms.view" },
      { key: "gift_rules", label: "ของแถมตามยอด", hint: "ยอดถึงเท่าไหร่แถมอะไร · โชว์ที่หน้าแพ็ค", href: "/master/gift-rules", icon: "gift", perm: "gift_rules.view" },
      { key: "promo_covers", label: "เปลี่ยนปกโปรทุกร้าน", hint: "ตั้งปกโปร + ส่งขึ้นร้าน", href: "/master/promo-covers", icon: "image", perm: "products.platforms.view" },
    ],
  },
  {
    key: "settings", label: "ตั้งค่า", icon: "settings", links: [
      { key: "accounts", label: "บัญชีร้าน + เชื่อมต่อ", hint: "เชื่อมร้าน / ต่ออายุ", href: "/admin/platform-accounts", icon: "plugin", perm: "products.platforms.manage_accounts" },
      { key: "sku_match", label: "จับคู่รหัส SKU", hint: "รหัสบนร้าน/ในออเดอร์ ↔ SKU · สร้าง SKU ใหม่", href: "/master/sku-match", icon: "link", perm: "products.platforms.view" },
      { key: "central_cats", label: "หมวดกลาง + จับคู่หมวด", hint: "หมวดกลาง ↔ หมวดแต่ละร้าน", href: "/master/platform-categories", icon: "folders", perm: "products.platforms.view" },
      { key: "lazada_cats", label: "หมวด Lazada", hint: "รายการหมวดของ Lazada", href: "/admin/lazada-categories", icon: "list", perm: "products.platforms.view" },
      { key: "pull_status", label: "สถานะดึงออเดอร์", hint: "ร้านไหนดึงล่าสุดเมื่อไหร่", href: "/master/platform-orders/pull-status", icon: "refresh", perm: "platform_orders.view" },
      { key: "email_orders", label: "ดึงออเดอร์จากเมล", hint: "ร้านที่ยังไม่มี API", href: "/admin/platform-email", icon: "mail", perm: "platform_orders.manage" },
      { key: "email_reports", label: "ส่งอีเมลรายงาน", hint: "รายงานยอดขายทางเมล", href: "/admin/email-reports", icon: "notify", perm: "admin.email_reports" },
      { key: "brand_hub", label: "หน้าแบรนด์", hint: "ทุกอย่างของ 1 แบรนด์", href: "/brand-hub", icon: "company", perm: "products.platforms.view" },
      { key: "website", label: "สินค้าบนเว็บ", hint: "เว็บร้านของเราเอง", href: "/website", icon: "web", perm: "website.access" },
    ],
  },
];

export const PORTAL_LINKS: PortalLink[] = PORTAL_GROUPS.flatMap((g) => g.links);
export const portalLinkByKey = (key: string): PortalLink | undefined => PORTAL_LINKS.find((l) => l.key === key);

/** แถวเมนูของแอปที่ใช้ตัดสินว่าเห็นไหม (ไม่มีกุญแจอะไร — ส่งไปหน้าเว็บได้) */
export type PortalMenuRow = { id: string; href: string; permission_key: string | null; parent_id: string | null; audience: unknown; app_overrides: unknown; is_active?: boolean | null };

const basePath = (h: string) => h.split("?")[0].replace(/\/+$/, "") || "/";

/** เมนูของแอปที่ตรงกับทางลัด: ลิงก์ตรงกันทุกตัวอักษรก่อน → ไม่มีค่อยดูหน้าเดียวกัน (ไม่สน ?view=) */
export function menuRowFor(link: Pick<PortalLink, "href">, rows: readonly PortalMenuRow[]): PortalMenuRow | null {
  return rows.find((r) => r.href === link.href)
    ?? rows.find((r) => basePath(r.href) === basePath(link.href) && !r.href.includes("?"))
    ?? rows.find((r) => basePath(r.href) === basePath(link.href))
    ?? null;
}

/**
 * คนนี้เห็นทางลัดนี้ไหม (แบบ B)
 * - หน้าเป็นเมนูในแอป "ช่องทางขาย" → เมนูถูกปิด (is_active=false) = ไม่เห็น · แล้วกฎแถบเมนูจริง: ซ่อนในแอป · ใครเห็นเมนู (ตำแหน่ง/รายคน) · สิทธิ์ของเมนู
 * - ไม่เป็นเมนู → สิทธิ์ของหน้าอย่างเดียว
 * - ทุกกรณีต้องมีสิทธิ์ของหน้าเอง (perm ของทางลัด) ด้วย — เมนูไม่มี permission_key ก็ยังกันได้
 * - can = ตัวเช็กสิทธิ์ฝั่งหน้าเว็บ (แอดมินผ่านเสมอ) · ยังไม่รู้ผู้ใช้ = เห็น (กันจอว่างตอนโหลด)
 */
export function portalLinkVisible(
  link: PortalLink,
  rows: readonly PortalMenuRow[],
  user: { id: string | null; role: string | null } | null,
  can: (perm: string) => boolean,
): boolean {
  if (!user) return true;
  if (link.perm && user.role !== "admin" && !can(link.perm)) return false;
  const row = menuRowFor(link, rows);
  if (!row) return true;
  // เมนูหน้านี้ถูกปิดในแอป (ปิดทั้งระบบ/อยู่ในถังขยะ) = เจ้าของตั้งใจเลิกโชว์ → ทางลัดก็ไม่โชว์
  if (row.is_active === false) return false;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const perms = new Set<string>();
  if (row.permission_key && can(row.permission_key)) perms.add(row.permission_key);
  const viewer: MenuViewer = { id: user.id, role: user.role, perms };
  return menuVisibilityFor(row, PORTAL_APP_KEY, viewer, { byId }).visible;
}

// ───────── หมุดของฉัน ─────────

/** ค่าที่อ่านมา → รายการ key ทางลัดที่ยังมีจริง (ไม่ซ้ำ · ไม่เกินเพดาน) · ผิดรูป = null */
export function parsePins(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const v of raw) if (typeof v === "string" && portalLinkByKey(v) && !out.includes(v)) out.push(v);
  return out.slice(0, PORTAL_PINS_MAX);
}

export function togglePin(pins: readonly string[], key: string): string[] {
  if (pins.includes(key)) return pins.filter((k) => k !== key);
  if (!portalLinkByKey(key) || pins.length >= PORTAL_PINS_MAX) return [...pins];
  return [...pins, key];
}

/** เลื่อนหมุดตำแหน่ง i ไป d ช่อง (−1 ซ้าย / +1 ขวา) · ออกนอกขอบ = เหมือนเดิม */
export function movePin(pins: readonly string[], i: number, d: number): string[] {
  const j = i + d;
  if (i < 0 || i >= pins.length || j < 0 || j >= pins.length) return [...pins];
  const out = [...pins];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// ───────── การ์ดร้าน ─────────

export type PortalPlatform = "shopee" | "lazada" | "tiktok" | "line_shopping" | "website";
export const PORTAL_PLATFORM_LABEL: Record<PortalPlatform, string> = {
  shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok Shop", line_shopping: "LINE SHOPPING", website: "เว็บร้าน",
};

/** connected = ใช้ได้ · expiring = ใกล้ต้องเชื่อมใหม่ (≤ RECONNECT_WARN_DAYS) · expired · file = นำเข้าไฟล์ (ไม่มี API) · email = ดึงจากเมล · direct = เว็บเราเอง · none */
export type PortalConn = "connected" | "expiring" | "expired" | "file" | "email" | "direct" | "none";
export const RECONNECT_WARN_DAYS = 30;
export const RECONNECT_DANGER_DAYS = 7;

export const PORTAL_CONN_LABEL: Record<PortalConn, string> = {
  connected: "เชื่อมแล้ว", expiring: "ใกล้หมดอายุ", expired: "หมดอายุ — เชื่อมใหม่", file: "นำเข้าไฟล์", email: "ดึงจากเมล", direct: "ระบบเรา", none: "ยังไม่เชื่อม",
};

/** วันที่เหลือก่อนต้องเชื่อมใหม่ (ปัดขึ้น · ผ่านไปแล้ว = ติดลบ) · ไม่รู้ = null */
export function daysLeft(expiresAtMs: number | null | undefined, now = Date.now()): number | null {
  if (expiresAtMs == null || !Number.isFinite(expiresAtMs)) return null;
  return Math.ceil((expiresAtMs - now) / 86_400_000);
}

export function portalConnState(mode: "api" | "email" | "direct" | "none", tokenDays: number | null, listings: number): PortalConn {
  if (mode === "direct") return "direct";
  if (mode === "api") {
    if (tokenDays != null && tokenDays <= 0) return "expired";
    if (tokenDays != null && tokenDays <= RECONNECT_WARN_DAYS) return "expiring";
    return "connected";
  }
  if (mode === "email") return "email";
  return listings > 0 ? "file" : "none";
}

/** การ์ดร้าน → ต้องไปเชื่อม/ต่ออายุไหม */
export const needsReconnect = (c: PortalConn): boolean => c === "expiring" || c === "expired";

export type PortalShop = {
  key: string;
  platform: PortalPlatform;
  brand_id: string | null;
  brand_name: string | null;
  shop_name: string | null;
  conn: PortalConn;
  token_expires_at: number | null;
  token_days_left: number | null;
  /** สถานะการดึงออเดอร์ (lib/order-pull-health) */
  pull: { state: string; headline: string; at: string | null } | null;
  /** null = ไม่มีสิทธิ์เห็นตัวเลขกลุ่มนี้ */
  listings: number | null;
  unmatched: number | null;
  dupes: number | null;
  listings_updated_at: string | null;
  today_orders: number | null;
  today_sales: number | null;
  to_ship: number | null;
};

export type PortalPriceLow = { listing_id: string; platform: string; brand_id: string | null; title: string | null; price: number };

export type PortalTotals = {
  today_orders: number | null;
  /** มูลค่าสินค้า (ราคาขายหลังส่วนลดร้าน × จำนวน — ตัวเดียวกับแดชบอร์ด) */
  today_sales: number | null;
  /** ลูกค้าจ่ายจริง (หลังคูปอง/เหรียญ) */
  today_paid: number | null;
  to_ship: number | null;
  /** ในรอจัดส่ง: ต้องส่งภายในวันนี้ / เลยกำหนดส่งแล้ว (lib/platform-order-status shipDue) · ไม่ส่งมา = ไม่รู้ */
  due_today?: number | null;
  late?: number | null;
  unmatched: number | null;
  dupes: number | null;
  price_low: number | null;
};

/**
 * ตัวนับ "งานวันนี้" ที่มาจากหน้าอื่น (โหลดแยกทีหลัง ไม่ให้หน้าแรกช้า) — GET /api/channel-portal/today · lib/channel-portal-today-server
 * null = ไม่มีสิทธิ์ หรือนับไม่สำเร็จ (การ์ดนั้นไม่โชว์)
 */
export type PortalToday = {
  /** สต็อกขายออนไลน์: ใกล้หมด/ควรเติม (lib/online-stock มุมมอง "low") */
  low_stock: number | null;
  /** ขายได้แต่บางร้านขึ้น 0 (มุมมอง "sold_out") */
  sold_out: number | null;
  /** รีวิวรอตอบ (ยังไม่ตอบ + ไม่ซ่อน) · ในนั้นดาว 1-3 */
  reviews_open: number | null;
  reviews_low: number | null;
  /** งานคืนของที่ยังไม่ปิด (รอของ/รับแล้ว/ตรวจแล้ว) · ในนั้นเลยวันเตือน */
  returns_open: number | null;
  returns_overdue: number | null;
  /** เคสซ่อม/เปลี่ยน/รอของ ที่ยังไม่ปิด (after_sales_cases ที่ไม่ใช่งานคืน) */
  cases_open: number | null;
};
export const EMPTY_PORTAL_TODAY: PortalToday = { low_stock: null, sold_out: null, reviews_open: null, reviews_low: null, returns_open: null, returns_overdue: null, cases_open: null };

export type PortalResponse = {
  ok: boolean;
  error: string | null;
  now: string;
  can: { listings: boolean; orders: boolean; pack: boolean };
  brands: { id: string; name: string }[];
  shops: PortalShop[];
  totals: PortalTotals;
  price_low: PortalPriceLow[];
  menus: PortalMenuRow[];
};

/** ลิงก์ของการ์ดร้าน: ยังไม่เชื่อม/หมดอายุ = หน้าเชื่อมร้าน · เว็บร้าน = หน้าสินค้าบนเว็บ · อื่น ๆ = หน้าร้านของร้านนั้น */
export function shopHref(s: Pick<PortalShop, "platform" | "brand_id" | "conn">): string {
  if (s.platform === "website") return "/website";
  const b = s.brand_id ? encodeURIComponent(s.brand_id) : "";
  if (s.conn === "none" || s.conn === "expired") return `/admin/platform-accounts${b ? `?brand=${b}` : ""}`;
  return `/master/platform-catalog?${b ? `brand=${b}&` : ""}platform=${encodeURIComponent(s.platform)}&view=shop`;
}

// ───────── งานที่ต้องทำ ─────────

export type PortalTodo = { key: string; label: string; hint: string; count: number; href: string; perm: string | null; tone: "danger" | "warning" | "info" | "neutral" };

/**
 * การ์ด "งานวันนี้" — เฉพาะที่มีงานจริง (count > 0) และรู้ตัวเลข · เรียงด่วนสุดก่อน (danger → warning → info → neutral · โทนเดียวกันคงลำดับเดิม)
 * today = ตัวนับจากหน้าอื่น (โหลดทีหลัง /api/channel-portal/today) — ยังไม่มา/ไม่มีสิทธิ์ = ไม่มีการ์ดกลุ่มนั้น
 */
export function buildPortalTodos(t: PortalTotals, shops: readonly PortalShop[], today: PortalToday = EMPTY_PORTAL_TODAY): PortalTodo[] {
  const reconnect = shops.filter((s) => needsReconnect(s.conn)).length;
  const expired = shops.filter((s) => s.conn === "expired").length;
  const stale = shops.filter((s) => s.conn === "file").length;
  const due = (t.due_today ?? 0) + (t.late ?? 0);
  const retHint = [
    today.returns_open ? `รอรับคืน ${today.returns_open}` : "",
    today.returns_overdue ? `เกินวัน ${today.returns_overdue}` : "",
    today.cases_open ? `ซ่อม/เปลี่ยน ${today.cases_open}` : "",
  ].filter(Boolean).join(" · ");
  const all: (PortalTodo | null)[] = [
    t.to_ship == null ? null : due > 0
      ? { key: "to_ship", label: "ต้องส่งวันนี้", hint: `${t.late ? `เลยกำหนดแล้ว ${t.late} · ` : ""}รอส่งทั้งหมด ${t.to_ship}`, count: due, href: `/master/platform-orders?card=${t.late ? "late" : "today"}`, perm: null, tone: "danger" }
      : { key: "to_ship", label: "ออเดอร์รอจัดส่ง", hint: "ลูกค้าจ่ายแล้ว รอแพ็ก/ส่ง", count: t.to_ship, href: "/master/platform-orders", perm: null, tone: "warning" },
    today.low_stock == null ? null : { key: "low_stock", label: "ของใกล้หมด", hint: today.sold_out ? `ขายได้แต่บางร้านหมดแล้ว ${today.sold_out}` : "เหลือน้อย หรือพอขายอีกไม่กี่วัน", count: today.low_stock + (today.sold_out ?? 0), href: "/master/online-stock?view=low", perm: "products.platforms.view", tone: today.sold_out ? "danger" : "warning" },
    today.reviews_open == null ? null : { key: "reviews", label: "รีวิวรอตอบ", hint: today.reviews_low ? `ดาว 1-3 อยู่ ${today.reviews_low}` : "ไม่มีรีวิวดาวต่ำ", count: today.reviews_open, href: "/order-ops/reviews", perm: "reviews.view", tone: today.reviews_low ? "danger" : "warning" },
    today.returns_open == null && today.cases_open == null ? null : { key: "returns", label: "ปัญหา / คืนของ", hint: retHint || "ยังไม่ปิดเคส", count: (today.returns_open ?? 0) + (today.cases_open ?? 0), href: today.returns_open || !today.cases_open ? "/order-ops/returns" : "/order-ops/after-sales", perm: "order_ops.view", tone: today.returns_overdue ? "danger" : "warning" },
    { key: "reconnect", label: "ร้านต้องเชื่อมใหม่", hint: expired ? `หมดอายุแล้ว ${expired} ร้าน` : `กุญแจร้านเหลือไม่เกิน ${RECONNECT_WARN_DAYS} วัน`, count: reconnect, href: "/admin/platform-accounts", perm: "products.platforms.manage_accounts", tone: expired ? "danger" : "warning" },
    t.price_low == null ? null : { key: "price_low", label: "ราคาบนร้าน ฿1 หรือต่ำกว่า", hint: "เปิดขายอยู่ — เช็กว่าตั้งใจไหม", count: t.price_low, href: "#price-low", perm: null, tone: "danger" },
    t.unmatched == null ? null : { key: "unmatched", label: "ยังไม่จับคู่สินค้า", hint: "ของบนร้านที่ยังไม่รู้ว่าเป็นตัวไหนในระบบ", count: t.unmatched, href: "/master/platform-catalog?view=match", perm: "products.platforms.view", tone: "neutral" },
    t.dupes == null ? null : { key: "dupes", label: "สินค้าซ้ำบนร้าน", hint: "1 รุ่นลงซ้ำหลายรายการ (กลุ่ม)", count: t.dupes, href: "/master/platform-catalog?view=dupes", perm: "products.platforms.view", tone: "neutral" },
    { key: "stale", label: "ร้านที่ข้อมูลเก่า", hint: "ยังไม่มี API — ใช้การนำเข้าไฟล์", count: stale, href: "/admin/platform-accounts", perm: "products.platforms.view", tone: "neutral" },
  ];
  const rank: Record<PortalTodo["tone"], number> = { danger: 0, warning: 1, info: 2, neutral: 3 };
  return all.filter((x): x is PortalTodo => !!x && x.count > 0)
    .map((x, i) => ({ x, i })).sort((a, b) => rank[a.x.tone] - rank[b.x.tone] || a.i - b.i).map(({ x }) => x);
}
