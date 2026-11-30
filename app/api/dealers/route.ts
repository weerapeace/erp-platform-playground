/**
 * 🤝 หลังบ้านตัวแทนจำหน่าย (/sales/dealers) — สิทธิ์ dealers.manage
 * GET  ?tier=<id>  → ค่าตั้ง · ระดับ · ร้านตัวแทน · สินค้าที่เปิดขาย (ราคาตามระดับที่เลือก + ยอดพร้อมขาย) · คำสั่งซื้อ · ตัวเลือกคลัง/บริษัท
 * POST { action, ... } → settings · tier_save · tier_active · account_add · account_save · catalog_add · catalog_active · price_set
 *                        · order_confirm · order_reject · order_reopen
 * ทุกการแก้ลง audit (changes: auditDiff) · ลบ = ปิดใช้งาน (is_active=false) เปิดคืนได้ · ราคาพิเศษ: ใส่ว่าง = กลับไปใช้ส่วนลดของระดับ
 * ยืนยันคำสั่งซื้อ = สร้าง+ยืนยันใบขายด้วยบัญชีคนกด (ต้องมีสิทธิ์ใบขาย so.create + so.confirm) · lib/dealer-portal-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import {
  confirmDealerOrder, listDealerOrders, loadDealerCatalog, loadDealerSettings, reopenDealerOrder, rejectDealerOrder,
} from "@/lib/dealer-portal-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => Number(v) || 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown, what: string) => { const s = t(v); if (!UUID.test(s)) throw new Error(`เลือก${what}ก่อน`); return s; };
const ids = (v: unknown, what: string) => { const a = (Array.isArray(v) ? v : []).map(t).filter((x) => UUID.test(x)); if (!a.length) throw new Error(`เลือก${what}ก่อน`); return [...new Set(a)].slice(0, 500); };
const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : v && typeof v === "object" ? (v as Row) : null);

export type DealerTier = { id: string; name: string; discount_pct: number; note: string | null; sort_order: number; is_active: boolean };
export type DealerAccountRow = { id: string; partner_id: string; shop: string; code: string; tier_id: string | null; is_active: boolean; note: string | null; line_linked: number; credit_limit: number | null; created_at: string };

async function actorOf(request: NextRequest) {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "dealers.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const settings = await loadDealerSettings(admin);
    const [tiersR, accR, whR, coR, orders] = await Promise.all([
      admin.from("dealer_tiers").select("id,name,discount_pct,note,sort_order,is_active").order("sort_order").order("name"),
      admin.from("dealer_accounts").select("id,partner_id,tier_id,is_active,note,created_at,partners_v2(display_name,code,credit_limit)").order("created_at"),
      admin.from("erp_playground_warehouses").select("id,code,name,kind").eq("active", true).order("code"),
      admin.from("companies").select("id,company_code,name_th,is_default").order("sort_order"),
      listDealerOrders(admin, { limit: 300 }),
    ]);
    if (tiersR.error || accR.error || whR.error || coR.error) throw new Error("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
    const tiers: DealerTier[] = ((tiersR.data ?? []) as Row[]).map((r) => ({ id: t(r.id), name: t(r.name), discount_pct: n(r.discount_pct), note: t(r.note) || null, sort_order: n(r.sort_order), is_active: r.is_active !== false }));
    const accRows = (accR.data ?? []) as Row[];
    const linked = new Map<string, number>();
    if (accRows.length) {
      const l = await admin.from("line_customer_links").select("partner_id").eq("status", "linked").in("partner_id", accRows.map((a) => t(a.partner_id)));
      for (const x of (l.data ?? []) as Row[]) linked.set(t(x.partner_id), (linked.get(t(x.partner_id)) ?? 0) + 1);
    }
    const accounts: DealerAccountRow[] = accRows.map((a) => {
      const p = one(a.partners_v2);
      return {
        id: t(a.id), partner_id: t(a.partner_id), shop: t(p?.display_name) || t(p?.code), code: t(p?.code), tier_id: t(a.tier_id) || null,
        is_active: a.is_active !== false, note: t(a.note) || null, line_linked: linked.get(t(a.partner_id)) ?? 0,
        credit_limit: p?.credit_limit == null ? null : n(p.credit_limit), created_at: t(a.created_at),
      };
    });
    const wantTier = t(request.nextUrl.searchParams.get("tier"));
    const tier = tiers.find((x) => x.id === wantTier) ?? tiers.find((x) => x.is_active) ?? null;
    const catalog = await loadDealerCatalog(admin, { tierId: tier?.id ?? null, discountPct: tier?.discount_pct ?? 0, staff: true, settings });
    const inactive = await admin.from("dealer_catalog").select("parent_sku_id,parent_skus_v2(code,name_th)").eq("is_active", false).limit(500);
    return NextResponse.json({
      data: {
        settings, tiers, accounts, catalog, catalog_tier_id: tier?.id ?? null, orders,
        catalog_hidden: ((inactive.data ?? []) as Row[]).map((r) => ({ id: t(r.parent_sku_id), code: t(one(r.parent_skus_v2)?.code), name: t(one(r.parent_skus_v2)?.name_th) })),
        warehouses: ((whR.data ?? []) as Row[]).map((w) => ({ id: t(w.id), label: `${t(w.code)} ${t(w.name)}`.trim(), kind: t(w.kind) })),
        companies: ((coR.data ?? []) as Row[]).map((c) => ({ id: t(c.id), label: t(c.name_th) || t(c.company_code), code: t(c.company_code) })),
      },
      error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ data: null, error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "dealers.manage"); if (denied) return denied;
  let b: Row;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = await actorOf(request);
  const now = () => new Date().toISOString();
  const audit = (action: string, entityType: string, entityId: string | null, metadata: Row) =>
    writeAudit(admin, { action, entityType, entityId, actorId: actor.id, actorName: actor.name, metadata });

  /** แก้ 1 แถว: อ่านค่าเดิม → บันทึก → audit จากอะไรเป็นอะไร · คืนค่าเดิม (ไว้ย้อนกลับ) */
  async function patchRow(table: string, id: string, patch: Row, label: Row): Promise<Row> {
    const keys = Object.keys(patch).join(",");
    const before = await admin.from(table).select(keys).eq("id", id).maybeSingle();
    if (!before.data) throw new Error("ไม่พบรายการนี้ ลองโหลดหน้าใหม่");
    const u = await admin.from(table).update({ ...patch, updated_at: now() }).eq("id", id);
    if (u.error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
    await audit("update", table, id, { ...label, ...auditChangeMeta(before.data as unknown as Row, patch) });
    return before.data as unknown as Row;
  }

  try {
    const action = t(b.action);
    switch (action) {
      case "settings": {
        const patch: Row = {};
        if ("warehouse_id" in b) patch.warehouse_id = uuid(b.warehouse_id, "คลัง");
        if ("company_id" in b) patch.company_id = uuid(b.company_id, "บริษัท");
        if ("low_qty" in b) { const q = Math.floor(n(b.low_qty)); if (q < 1 || q > 9999) throw new Error("เกณฑ์ 'เหลือน้อย' ต้องเป็น 1–9999"); patch.low_qty = q; }
        const before = await admin.from("dealer_settings").select("warehouse_id,company_id,low_qty").eq("id", 1).maybeSingle();
        const u = await admin.from("dealer_settings").upsert({ id: 1, ...patch, updated_at: now() });
        if (u.error) throw new Error("บันทึกค่าตั้งไม่สำเร็จ");
        await audit("update", "dealer_settings", null, auditChangeMeta(before.data as Row | null, patch));
        return NextResponse.json({ ok: true, before: before.data ?? null });
      }
      case "tier_save": {
        const name = t(b.name).slice(0, 60);
        if (!name) throw new Error("ตั้งชื่อระดับก่อน เช่น Gold");
        const pct = n(b.discount_pct);
        if (pct < 0 || pct >= 100) throw new Error("ส่วนลดต้องอยู่ระหว่าง 0–99.99%");
        const row = { name, discount_pct: Math.round(pct * 100) / 100, note: t(b.note).slice(0, 300) || null, sort_order: Math.floor(n(b.sort_order)) };
        if (t(b.id)) {
          const before = await patchRow("dealer_tiers", uuid(b.id, "ระดับ"), row, { name });
          return NextResponse.json({ ok: true, before });
        }
        const ins = await admin.from("dealer_tiers").insert(row).select("id").single();
        if (ins.error) throw new Error("เพิ่มระดับไม่สำเร็จ");
        await audit("create", "dealer_tiers", t((ins.data as Row).id), { name, discount_pct: row.discount_pct });
        return NextResponse.json({ ok: true, id: (ins.data as Row).id });
      }
      case "tier_active": {
        const before = await patchRow("dealer_tiers", uuid(b.id, "ระดับ"), { is_active: b.is_active === true }, { name: t(b.name) });
        return NextResponse.json({ ok: true, before });
      }
      case "account_add": {
        const partners = ids(b.partner_ids, "ร้าน");
        const tier = t(b.tier_id) ? uuid(b.tier_id, "ระดับ") : null;
        const exist = await admin.from("dealer_accounts").select("partner_id,is_active").in("partner_id", partners);
        const have = new Set(((exist.data ?? []) as Row[]).map((r) => t(r.partner_id)));
        const fresh = partners.filter((p) => !have.has(p));
        if (fresh.length) {
          const ins = await admin.from("dealer_accounts").insert(fresh.map((partner_id) => ({ partner_id, tier_id: tier })));
          if (ins.error) throw new Error("เพิ่มตัวแทนไม่สำเร็จ");
        }
        const back = partners.filter((p) => have.has(p));
        if (back.length) await admin.from("dealer_accounts").update({ is_active: true, ...(tier ? { tier_id: tier } : {}), updated_at: now() }).in("partner_id", back);
        await audit("create", "dealer_accounts", null, { partner_ids: partners, tier_id: tier, reopened: back.length });
        return NextResponse.json({ ok: true, added: fresh.length, reopened: back.length });
      }
      case "account_save": {
        const patch: Row = {};
        if ("tier_id" in b) patch.tier_id = t(b.tier_id) ? uuid(b.tier_id, "ระดับ") : null;
        if ("note" in b) patch.note = t(b.note).slice(0, 300) || null;
        if ("is_active" in b) patch.is_active = b.is_active === true;
        if (!Object.keys(patch).length) throw new Error("ไม่มีอะไรเปลี่ยน");
        const before = await patchRow("dealer_accounts", uuid(b.id, "ตัวแทน"), patch, { shop: t(b.shop) });
        return NextResponse.json({ ok: true, before });
      }
      case "catalog_add": {
        const parents = ids(b.parent_ids, "รุ่นสินค้า");
        const max = await admin.from("dealer_catalog").select("sort_order").order("sort_order", { ascending: false }).limit(1);
        let s = n(((max.data ?? []) as Row[])[0]?.sort_order);
        const up = await admin.from("dealer_catalog").upsert(parents.map((parent_sku_id) => ({ parent_sku_id, is_active: true, sort_order: ++s, updated_at: now() })), { onConflict: "parent_sku_id" });
        if (up.error) throw new Error("เพิ่มสินค้าไม่สำเร็จ");
        await audit("create", "dealer_catalog", null, { parent_ids: parents });
        return NextResponse.json({ ok: true, added: parents.length });
      }
      case "catalog_active": {
        const pid = uuid(b.parent_id, "รุ่นสินค้า");
        const on = b.is_active === true;
        const u = await admin.from("dealer_catalog").update({ is_active: on, updated_at: now() }).eq("parent_sku_id", pid);
        if (u.error) throw new Error("บันทึกไม่สำเร็จ");
        await audit(on ? "restore" : "archive", "dealer_catalog", pid, { code: t(b.code), changes: [{ field: "is_active", old: !on, new: on }] });
        return NextResponse.json({ ok: true });
      }
      case "price_set": {
        const tier = uuid(b.tier_id, "ระดับ"), sku = uuid(b.sku_id, "สินค้า");
        const before = await admin.from("dealer_prices").select("price").eq("tier_id", tier).eq("sku_id", sku).maybeSingle();
        const old = before.data ? n((before.data as Row).price) : null;
        const raw = b.price;
        if (raw === null || raw === "" || raw === undefined) {
          await admin.from("dealer_prices").delete().eq("tier_id", tier).eq("sku_id", sku);
        } else {
          const p = Number(raw);
          if (!Number.isFinite(p) || p < 0) throw new Error("ราคาไม่ถูกต้อง");
          const up = await admin.from("dealer_prices").upsert({ tier_id: tier, sku_id: sku, price: Math.round(p * 100) / 100, updated_at: now() }, { onConflict: "tier_id,sku_id" });
          if (up.error) throw new Error("บันทึกราคาไม่สำเร็จ");
        }
        const nu = raw === null || raw === "" || raw === undefined ? null : Math.round(Number(raw) * 100) / 100;
        await audit("update", "dealer_prices", sku, { tier_id: tier, code: t(b.code), changes: [{ field: "special_price", old, new: nu }] });
        return NextResponse.json({ ok: true, before: old });
      }
      case "order_confirm": {
        const r = await confirmDealerOrder(admin, supabaseFromRequest(request), uuid(b.id, "คำสั่งซื้อ"), actor);
        return NextResponse.json({ ok: true, ...r });
      }
      case "order_reject":
        await rejectDealerOrder(admin, uuid(b.id, "คำสั่งซื้อ"), t(b.reason), actor);
        return NextResponse.json({ ok: true });
      case "order_reopen":
        await reopenDealerOrder(admin, supabaseFromRequest(request), uuid(b.id, "คำสั่งซื้อ"), actor);
        return NextResponse.json({ ok: true });
      default:
        throw new Error("ไม่รู้จักคำสั่งนี้");
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 400 });
  }
}
