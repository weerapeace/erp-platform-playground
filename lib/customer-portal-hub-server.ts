/**
 * หน้า "พอร์ทัลลูกค้า" ฝั่งพนักงาน — หลังบ้าน (server only) · กติกา lib/customer-portal-hub.ts
 *   hubList  → ร้านที่เกี่ยวกับพอร์ทัล (ร้านประจำแบรนด์ + ร้านที่มีคนผูก/ขอผูกไลน์ + ร้านที่มีใบสั่งขาย 180 วัน) + สถานะเมนูไลน์
 *   hubLinks → ลิงก์ QR รายร้าน (สแกน = เพิ่มเพื่อน + ผูกร้านทันที + เปิดพอร์ทัล) + ลิงก์สั้นของลิงก์นั้น (ของกลาง short links · แสดงเป็น isgtrading.com/c/<code>)
 * ไม่มีต้นทุน/ราคา — นับจำนวนอย่างเดียว
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { brandCustomerIds } from "@/lib/brand-customers";
import { loadLineConfig } from "@/lib/line-send";
import { companyBotKeyOf, companyLayoutOf, companyMenusOf } from "@/lib/line-company-server";
import { companyQrLink, shopQrCode } from "@/lib/line-company-qr";
import { ensureCompanyQrState } from "@/lib/line-company-qr-server";
import { adminShopChoices } from "@/lib/line-customer-view-server";
import { ensureShortLinks } from "@/lib/short-links-db";
import { accessOfPartners } from "@/lib/customer-portal-access-server";
import { appBaseUrl } from "@/lib/app-url";
import { menuReadiness, portalShortUrl, shortCodeOf, type HubGlobal, type HubPerson, type HubShop } from "@/lib/customer-portal-hub";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chunks = <T,>(a: T[], size = 200) => Array.from({ length: Math.ceil(a.length / size) }, (_, i) => a.slice(i * size, i * size + size));

export async function hubList(admin: Admin): Promise<{ shops: HubShop[]; global: HubGlobal }> {
  const [brandsRes, linksRes, recent, cfg] = await Promise.all([
    admin.from("brands").select("id,name,parent_brand_id,is_active,default_customer_id,default_customer_ids"),
    admin.from("line_customer_links").select("id,status,partner_id,line_user_id,contact_name,contact_role,portal_sections,line_display_name")
      .in("status", ["linked", "blocked", "pending"]).limit(2000),
    adminShopChoices(admin),
    loadLineConfig(admin),
  ]);
  if (brandsRes.error || linksRes.error) throw new Error("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");

  // แบรนด์ต่อร้าน (+ แบรนด์ลูก)
  const brands = ((brandsRes.data ?? []) as Row[]).filter((b) => b.is_active !== false);
  const brandsOf = new Map<string, Map<string, string>>();
  for (const b of brands) {
    const kids = brands.filter((k) => t(k.parent_brand_id) === t(b.id));
    for (const pid of brandCustomerIds(b as { default_customer_ids?: unknown; default_customer_id?: unknown })) {
      const m = brandsOf.get(pid) ?? new Map<string, string>();
      for (const x of [b, ...kids]) m.set(t(x.id), t(x.name));
      brandsOf.set(pid, m);
    }
  }

  const links = (linksRes.data ?? []) as Row[];
  const ids = new Set<string>([...brandsOf.keys(), ...recent.map((r) => r.id), ...links.map((l) => t(l.partner_id)).filter(Boolean)]);
  const idList = [...ids].filter((x) => UUID.test(x));

  // ชื่อร้าน + งานค้าง + บิลวางแล้วยังไม่จ่าย
  const names = new Map<string, Row>(); const openSo = new Map<string, number>(); const openBn = new Map<string, number>();
  for (const c of chunks(idList)) {
    const [p, so, bn] = await Promise.all([
      admin.from("partners_v2").select("id,display_name,code,is_active").in("id", c),
      admin.from("so_orders").select("customer_id").in("customer_id", c).not("status", "in", "(cancelled,shipped)").is("merged_into_id", null).limit(5000),
      admin.from("erp_playground_billing_notes").select("customer_id").in("customer_id", c).eq("status", "issued").limit(5000),
    ]);
    if (p.error || so.error || bn.error) throw new Error("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
    for (const r of (p.data ?? []) as Row[]) names.set(t(r.id), r);
    for (const r of (so.data ?? []) as Row[]) openSo.set(t(r.customer_id), (openSo.get(t(r.customer_id)) ?? 0) + 1);
    for (const r of (bn.data ?? []) as Row[]) openBn.set(t(r.customer_id), (openBn.get(t(r.customer_id)) ?? 0) + 1);
  }

  // ห้องแชตของไลน์ลูกค้า (บอทไลน์บริษัท)
  const botKey = companyBotKeyOf(cfg);
  const convOf = new Map<string, string>();
  const lineIds = [...new Set(links.map((l) => t(l.line_user_id)).filter(Boolean))];
  if (botKey && lineIds.length) {
    for (const c of chunks(lineIds)) {
      const { data } = await admin.from("chat_conversations").select("id,external_id").eq("channel", "line").eq("account_ref", botKey).in("external_id", c);
      for (const r of (data ?? []) as Row[]) convOf.set(t(r.external_id), t(r.id));
    }
  }

  const access = await accessOfPartners(admin, idList);
  const shops: HubShop[] = idList.flatMap((id) => {
    const p = names.get(id);
    if (!p || p.is_active === false) return [];
    const people: HubPerson[] = links.filter((l) => t(l.partner_id) === id).map((l) => ({
      id: t(l.id), status: t(l.status) as HubPerson["status"],
      name: t(l.contact_name) || t(l.line_display_name) || "ไม่มีชื่อ", role: t(l.contact_role) || null,
      sections: Array.isArray(l.portal_sections) ? (l.portal_sections as string[]) : null,
      conversation_id: convOf.get(t(l.line_user_id)) ?? null,
    }));
    return [{
      id, name: t(p.display_name) || t(p.code) || "ร้านไม่มีชื่อ", code: t(p.code),
      brands: [...(brandsOf.get(id) ?? new Map()).entries()].map(([bid, name]) => ({ id: bid, name })),
      people, open_orders: openSo.get(id) ?? 0, open_bills: openBn.get(id) ?? 0, access: access.get(id) ?? null,
    }];
  });
  // ร้านที่มีแบรนด์/มีคนผูกขึ้นก่อน แล้วตามงานค้าง
  const score = (s: HubShop) => (s.brands.length ? 4 : 0) + (s.people.some((x) => x.status === "linked") ? 2 : 0) + (s.open_orders ? 1 : 0);
  shops.sort((a, b) => score(b) - score(a) || b.open_orders - a.open_orders || a.name.localeCompare(b.name, "th"));

  const layout = companyLayoutOf(cfg); const menus = companyMenusOf(cfg);
  const mr = menuReadiness({
    layoutCustomer: layout.layout.customer, layoutSavedAt: layout.saved_at,
    publishedCustomer: !!menus.customer, publishedAt: menus.published_at ?? null, publishedLayoutSavedAt: menus.layout_saved_at ?? null,
  });
  return { shops, global: { menu_ready: mr.ready, menu_has_portal: mr.has_portal, menu_published_at: menus.published_at ?? null, company_bot: !!botKey } };
}

/** ลิงก์ QR รายร้าน + ลิงก์สั้น (ใช้ลิงก์สั้นเดิมซ้ำถ้ามี) */
export async function hubLinks(admin: Admin, input: { partner_id: unknown; actorId: string | null; actorName: string | null }): Promise<{ link: string; short: string | null; shop_name: string }> {
  const pid = t(input.partner_id);
  if (!UUID.test(pid)) throw new Error("เลือกร้านก่อน");
  const { data } = await admin.from("partners_v2").select("display_name,code,is_active").eq("id", pid).maybeSingle();
  const p = data as Row | null;
  if (!p || p.is_active === false) throw new Error("ไม่พบร้านนี้ หรือร้านปิดใช้งานแล้ว");
  const shop = t(p.display_name) || t(p.code);
  const st = await ensureCompanyQrState(admin).catch(() => null);
  const code = st ? shopQrCode(pid, st) : null;
  if (!code) throw new Error("สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่");
  const link = companyQrLink(code);
  let short: string | null = null;
  try {
    const r = await ensureShortLinks(admin, [link], { label: `พอร์ทัลลูกค้า · ${shop}`.slice(0, 120), sourceModule: "customer_portal", sourceId: pid, userId: input.actorId });
    const code = shortCodeOf(r.map[link]);
    short = code ? portalShortUrl(appBaseUrl(), code) : null;   // isgtrading.com/c/<code> (เจ้าของขอ 2026-12-03)
    for (const row of r.created) {
      await writeAudit(admin, { action: "create", entityType: "short_links", entityId: row.id, actorId: input.actorId, actorName: input.actorName, metadata: { code: row.code, source: "customer_portal", partner_id: pid } });
    }
  } catch (e) { console.warn("[customer-portal-hub] short link", e instanceof Error ? e.message : e); }
  return { link, short, shop_name: shop };
}
