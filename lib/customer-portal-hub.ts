/**
 * หน้า "พอร์ทัลลูกค้า" ฝั่งพนักงาน (/sales/customer-portal) — กติกาล้วน (เทสต์ lib/__tests__/customer-portal-hub.test.ts)
 * เจ้าของเลือก 2026-12-03 (widget ทางเข้า): แบบ A หน้าเดียวในเมนูขาย + ข้อ 1 ลิงก์สั้น/QR สแกนครั้งเดียวเข้าพอร์ทัล · 2 ส่งลิงก์จากห้องแชต · 3 เช็กลิสต์พร้อมใช้
 * หลังบ้าน lib/customer-portal-hub-server.ts · API /api/admin/customer-portal/hub
 */
import { APP_URL_DEFAULT, APP_URL_LEGACY, appBaseUrl } from "@/lib/app-url";
import type { PortalAccessInfo } from "@/lib/customer-portal-access";


/** วันที่ปุ่ม "ร้านของฉัน" (portal) เข้าเมนูลูกค้าค่าตั้งต้น — เมนูที่สร้างก่อนวันนี้ยังเป็นชุดเก่า */
export const PORTAL_MENU_SINCE = "2026-12-03T00:00:00Z";

export type HubPerson = {
  id: string; status: "linked" | "blocked" | "pending"; name: string; role: string | null; sections: string[] | null;
  /** ห้องแชตของไลน์นี้ (ส่งข้อความ/ลิงก์จาก /chat) */
  conversation_id: string | null;
};
export type HubShop = {
  id: string; name: string; code: string;
  brands: { id: string; name: string }[];
  people: HubPerson[];
  open_orders: number; open_bills: number;
  /** เข้าด้วยรหัสลูกค้า (null = ยังไม่ตั้ง) */
  access: PortalAccessInfo | null;
};
export type HubGlobal = { menu_ready: boolean; menu_has_portal: boolean; menu_published_at: string | null; company_bot: boolean };

export type ReadyKey = "brand" | "people" | "menu";
export type ReadyStep = { key: ReadyKey; done: boolean; label: string; hint: string };

/** เช็กลิสต์ "ร้านนี้พร้อมใช้พอร์ทัลไหม" (ข้อ 3) */
export function shopReadiness(shop: Pick<HubShop, "brands" | "people">, g: HubGlobal): ReadyStep[] {
  const linked = shop.people.filter((p) => p.status === "linked").length;
  const pending = shop.people.filter((p) => p.status === "pending").length;
  return [
    {
      key: "brand", done: shop.brands.length > 0,
      label: shop.brands.length ? `ตั้งแบรนด์แล้ว (${shop.brands.map((b) => b.name).join(", ")})` : "ยังไม่ได้ตั้งแบรนด์ของร้านนี้",
      hint: shop.brands.length ? "" : "ไม่ตั้ง = ลูกค้าไม่เห็นสินค้า/รูป/งานตัวอย่าง · ตั้งที่หน้าแบรนด์ → ลูกค้าประจำแบรนด์",
    },
    {
      key: "people", done: linked > 0,
      label: linked ? `มีคนผูกไลน์ ${linked} คน` : pending ? `มีคำขอผูกรอยืนยัน ${pending} คน` : "ยังไม่มีคนผูกไลน์",
      hint: linked ? "" : pending ? "กดยืนยันในห้องแชต หรือหน้าจัดการ LINE" : "ส่งลิงก์/QR ร้านนี้ให้ลูกค้า (สแกนแล้วผูกทันที)",
    },
    {
      key: "menu", done: g.menu_ready,
      label: g.menu_ready ? "เมนูไลน์มีปุ่ม \"ร้านของฉัน\" แล้ว" : "เมนูไลน์ยังเป็นชุดเก่า (ไม่มีปุ่มร้านของฉัน)",
      hint: g.menu_ready ? "" : g.menu_has_portal ? "กด \"สร้างเมนูในไลน์\" ที่หน้าจัดการ LINE" : "เพิ่มปุ่ม \"ร้านของฉัน\" ในเมนูลูกค้า แล้วกดสร้างเมนูในไลน์",
    },
  ];
}
export const readyCount = (steps: ReadyStep[]) => steps.filter((s) => s.done).length;

/** เมนูไลน์ชุดลูกค้าที่ใช้อยู่มีปุ่มพอร์ทัล + ถูกสร้างหลังเปลี่ยนเลย์เอาต์ล่าสุดไหม */
export function menuReadiness(input: {
  layoutCustomer: { act: string; hidden?: boolean }[]; layoutSavedAt: string | null;
  publishedCustomer: boolean; publishedAt: string | null; publishedLayoutSavedAt: string | null;
}): { has_portal: boolean; ready: boolean } {
  const has = input.layoutCustomer.some((b) => b.act === "portal" && !b.hidden);
  const published = input.publishedCustomer && !!input.publishedAt;
  // เลย์เอาต์ที่บันทึกเอง: ต้องสร้างเมนูจากชุดนั้น · ค่าตั้งต้น: ต้องสร้างหลังวันที่ปุ่ม portal เข้าค่าตั้งต้น
  const fresh = input.layoutSavedAt
    ? (input.publishedLayoutSavedAt ?? null) === input.layoutSavedAt
    : !!input.publishedAt && input.publishedAt >= PORTAL_MENU_SINCE;
  return { has_portal: has, ready: has && published && fresh };
}

/** ข้อความที่ส่งให้ลูกค้าในไลน์ (ข้อ 2) */
export const portalInviteText = (shop: string, link: string) =>
  `เปิดดูงานของร้าน ${shop} ได้ที่นี่ครับ: สถานะงาน · สั่งของ · รูปสินค้า · งานตัวอย่าง · ยอดค้าง\n${link}`;

// ---------- ลิงก์สั้นโดเมนบริษัท (เจ้าของขอ 2026-12-03: isgtrading.com เฉพาะพอร์ทัลลูกค้า) ----------
/** ทางลัดบนเว็บ ERP: isgtrading.com/c/<code> (route app/c/[code]) — ใช้ตารางลิงก์สั้นกลางตัวเดิม (นับคลิกเหมือนกัน) */
export const PORTAL_SHORT_PATH = "/c/";
export const portalShortUrl = (base: string, code: string) => `${base.replace(/\/+$/, "")}${PORTAL_SHORT_PATH}${code}`;
/** ลิงก์สั้นตัวไหนเปิดผ่าน /c/ ได้ — เฉพาะปลายทางที่เป็นพอร์ทัลลูกค้า (QR รายร้าน ?cq=shop. หรือ ?me=portal) กันโดเมนบริษัทพาไปเว็บอื่น */
export function isPortalTarget(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    const ours = [appBaseUrl(), APP_URL_DEFAULT, APP_URL_LEGACY].map((x) => { try { return new URL(x).hostname; } catch { return ""; } });
    const okHost = u.hostname === "liff.line.me" || (u.pathname === "/a" && ours.includes(u.hostname));
    const cq = u.searchParams.get("cq") ?? "";
    return okHost && (cq.startsWith("shop.") || u.searchParams.get("me") === "portal");
  } catch { return false; }
}
/** รหัสลิงก์สั้นจาก URL เต็ม (…/go/<code>) */
export const shortCodeOf = (shortUrl: string | null | undefined): string | null => {
  const c = String(shortUrl ?? "").split("/").pop() ?? "";
  return /^[a-z0-9][a-z0-9-]{1,39}$/.test(c) ? c : null;
};

// ---------- จัดกลุ่มรายชื่อร้านตามแบรนด์ (เจ้าของขอ 2026-12-03 "บางทีมีหลายสาขา") ----------
export const NO_BRAND_GROUP = "__none__";
export type HubBrandGroup = { key: string; name: string; shops: HubShop[]; linked: number; pending: number };
/** แบรนด์ละกลุ่ม (ร้านที่มีหลายแบรนด์ = อยู่ทุกกลุ่มของมัน) · เรียงตามชื่อแบรนด์ · ร้านที่ยังไม่ตั้งแบรนด์ = กลุ่มท้ายสุด · ลำดับร้านในกลุ่มคงตามที่ส่งมา */
export function groupShopsByBrand(shops: HubShop[]): HubBrandGroup[] {
  const map = new Map<string, HubBrandGroup>();
  const add = (key: string, name: string, s: HubShop) => {
    const g = map.get(key) ?? { key, name, shops: [], linked: 0, pending: 0 };
    g.shops.push(s);
    g.linked += s.people.filter((p) => p.status === "linked").length;
    g.pending += s.people.filter((p) => p.status === "pending").length;
    map.set(key, g);
  };
  for (const s of shops) {
    if (!s.brands.length) add(NO_BRAND_GROUP, "ยังไม่ตั้งแบรนด์", s);
    for (const b of s.brands) add(b.id, b.name, s);
  }
  return [...map.values()].sort((a, b) => (a.key === NO_BRAND_GROUP ? 1 : 0) - (b.key === NO_BRAND_GROUP ? 1 : 0) || a.name.localeCompare(b.name, "th"));
}
