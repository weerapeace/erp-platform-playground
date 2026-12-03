/**
 * ⚠️ ผู้ซื้อเสี่ยง — ข้อมูล (server เท่านั้น) · กติกา lib/risky-buyers · ตาราง risky_buyers · RPC risky_buyer_candidates / risky_buyer_order_ids / risky_buyer_for_orders
 * อ่าน platform_orders / after_sales_cases อย่างเดียว · ทุกการเขียนลง audit (changes) · ลบ = deleted_at (ถังขยะ)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { buyerNameKey, cleanReason, isMaskedBuyer, isRiskLevel, riskLevelLabel, suggestLevel, suggestReasons, suggestScore, type BuyerStats, type RiskLevel, type RiskRowLevel } from "@/lib/risky-buyers";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
type Actor = { id: string | null; name: string | null };

const T = "risky_buyers";
const ENTITY = "risky_buyer";
const COLS = "id, platform_id, brand_id, buyer_name, name_key, level, reason, stats, source, sample_order_id, created_by_name, created_at, updated_by_name, updated_at, deleted_at, deleted_by_name";
const str = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => Number(v) || 0;

export type RiskyRow = {
  id: string; platform_id: string; platform: string | null; brand_id: string | null; brand: string | null;
  buyer_name: string; level: RiskRowLevel; reason: string | null; source: string;
  stats: BuyerStats | null;            // ประวัติตอนนี้ (365 วัน) — ไม่มี = ใช้ตอนเพิ่ม
  sample_order_id: string | null; sample_order_no: string | null;
  created_by_name: string | null; created_at: string; updated_by_name: string | null; updated_at: string;
  deleted_at: string | null; deleted_by_name: string | null;
};
export type Suggestion = {
  key: string; platform_id: string; platform: string | null; brand_id: string | null; brand: string | null;
  buyer_name: string; stats: BuyerStats; reasons: string[]; level: RiskLevel; score: number;
  last_order_at: string | null; sample_order_id: string | null; sample_order_no: string | null;
};

const keyOf = (platformId: string, brandId: string | null, nameKey: string) => `${platformId}|${brandId ?? ""}|${nameKey}`;

async function names(admin: Admin, platformIds: string[], brandIds: string[], orderIds: string[]) {
  const [pf, br, os] = await Promise.all([
    platformIds.length ? admin.from("erp_platforms").select("id, name_th, code").in("id", platformIds) : Promise.resolve({ data: [] as Rec[] }),
    brandIds.length ? admin.from("brands").select("id, name").in("id", brandIds) : Promise.resolve({ data: [] as Rec[] }),
    orderIds.length ? admin.from("platform_orders").select("id, order_no, external_order_id").in("id", orderIds) : Promise.resolve({ data: [] as Rec[] }),
  ]);
  return {
    platform: new Map(((pf.data ?? []) as Rec[]).map((r) => [str(r.id), str(r.name_th) || str(r.code)])),
    brand: new Map(((br.data ?? []) as Rec[]).map((r) => [str(r.id), str(r.name)])),
    order: new Map(((os.data ?? []) as Rec[]).map((r) => [str(r.id), str(r.order_no) || str(r.external_order_id)])),
  };
}

type Cand = { platform_id: string; brand_id: string | null; buyer_name: string; name_key: string; stats: BuyerStats; last_order_at: string | null; sample_order_id: string | null };
async function candidates(admin: Admin): Promise<Cand[]> {
  const { data, error } = await admin.rpc("risky_buyer_candidates", { p_days: 365 });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Rec[]).map((r) => ({
    platform_id: str(r.platform_id), brand_id: str(r.brand_id) || null, buyer_name: str(r.buyer_name), name_key: str(r.name_key),
    stats: { orders: num(r.orders), buyer_cancels: num(r.buyer_cancels), after_ship_cancels: num(r.after_ship_cancels), cases: num(r.cases) },
    last_order_at: str(r.last_order_at) || null, sample_order_id: str(r.sample_order_id) || null,
  }));
}

/** รายชื่อ (trash = ถังขยะ) พร้อมประวัติปัจจุบัน */
export async function listRisky(admin: Admin, trash: boolean): Promise<RiskyRow[]> {
  let q = admin.from(T).select(COLS).order("updated_at", { ascending: false }).limit(1000);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);   // "ไม่ใช่" (ignored) อยู่ในรายการด้วย หน้าเว็บกรองเอง
  const [{ data, error }, cands] = await Promise.all([q, candidates(admin).catch(() => [] as Cand[])]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Rec[];
  const live = new Map(cands.map((c) => [keyOf(c.platform_id, c.brand_id, c.name_key), c.stats]));
  const nm = await names(admin, [...new Set(rows.map((r) => str(r.platform_id)))], [...new Set(rows.map((r) => str(r.brand_id)).filter(Boolean))], [...new Set(rows.map((r) => str(r.sample_order_id)).filter(Boolean))]);
  return rows.map((r) => {
    const brandId = str(r.brand_id) || null;
    // brand ว่าง = ทุกร้านของช่องทางนี้ → รวมประวัติทุกร้าน
    const liveStats = brandId ? live.get(keyOf(str(r.platform_id), brandId, str(r.name_key)))
      : cands.filter((c) => c.platform_id === str(r.platform_id) && c.name_key === str(r.name_key)).reduce<BuyerStats | undefined>((a, c) => ({
        orders: (a?.orders ?? 0) + c.stats.orders, buyer_cancels: (a?.buyer_cancels ?? 0) + c.stats.buyer_cancels,
        after_ship_cancels: (a?.after_ship_cancels ?? 0) + c.stats.after_ship_cancels, cases: (a?.cases ?? 0) + c.stats.cases }), undefined);
    return {
      id: str(r.id), platform_id: str(r.platform_id), platform: nm.platform.get(str(r.platform_id)) ?? null, brand_id: brandId, brand: brandId ? nm.brand.get(brandId) ?? null : null,
      buyer_name: str(r.buyer_name), level: str(r.level) as RiskRowLevel, reason: str(r.reason) || null, source: str(r.source),
      stats: liveStats ?? ((r.stats as BuyerStats | null) ?? null),
      sample_order_id: str(r.sample_order_id) || null, sample_order_no: nm.order.get(str(r.sample_order_id)) ?? null,
      created_by_name: str(r.created_by_name) || null, created_at: str(r.created_at), updated_by_name: str(r.updated_by_name) || null, updated_at: str(r.updated_at),
      deleted_at: str(r.deleted_at) || null, deleted_by_name: str(r.deleted_by_name) || null,
    };
  });
}

/** ระบบเสนอ (ข้อเสนอ 1): ผู้ซื้อที่เข้าเกณฑ์ และยังไม่อยู่ในรายชื่อ (รวมที่กด "ไม่ใช่") */
export async function listSuggestions(admin: Admin): Promise<Suggestion[]> {
  const [cands, { data: existing }] = await Promise.all([candidates(admin), admin.from(T).select("platform_id, brand_id, name_key").is("deleted_at", null)]);
  const ex = new Set(((existing ?? []) as Rec[]).flatMap((r) => [keyOf(str(r.platform_id), str(r.brand_id) || null, str(r.name_key)), `${str(r.platform_id)}|*|${str(r.name_key)}`]));
  const picked = cands.filter((c) => suggestReasons(c.stats).length && !ex.has(keyOf(c.platform_id, c.brand_id, c.name_key))
    && !(ex.has(keyOf(c.platform_id, null, c.name_key))))   // ใส่ไว้แบบทุกร้านแล้ว
    .map((c) => ({ c, score: suggestScore(c.stats) })).sort((a, b) => b.score - a.score).slice(0, 200);
  const nm = await names(admin, [...new Set(picked.map((p) => p.c.platform_id))], [...new Set(picked.map((p) => p.c.brand_id).filter(Boolean) as string[])], picked.map((p) => p.c.sample_order_id).filter(Boolean) as string[]);
  return picked.map(({ c, score }) => ({
    key: keyOf(c.platform_id, c.brand_id, c.name_key), platform_id: c.platform_id, platform: nm.platform.get(c.platform_id) ?? null,
    brand_id: c.brand_id, brand: c.brand_id ? nm.brand.get(c.brand_id) ?? null : null, buyer_name: c.buyer_name, stats: c.stats,
    reasons: suggestReasons(c.stats), level: suggestLevel(c.stats), score, last_order_at: c.last_order_at,
    sample_order_id: c.sample_order_id, sample_order_no: c.sample_order_id ? nm.order.get(c.sample_order_id) ?? null : null,
  }));
}

export type AddInput = {
  order_id?: string | null;   // เพิ่มจากออเดอร์ (ข้อเสนอ 5) — หาช่องทาง/ร้าน/ชื่อให้เอง
  platform_id?: string | null; brand_id?: string | null; buyer_name?: string | null;
  level: RiskRowLevel; reason?: string | null; source?: "manual" | "suggested"; stats?: BuyerStats | null;
};
type AddResult = { ok: true; row: Rec; existed: boolean; before: Rec | null } | { ok: false; error: string };

/** เพิ่ม (หรือปรับระดับ/เหตุผลถ้ามีอยู่แล้ว) */
export async function addRisky(admin: Admin, input: AddInput, actor: Actor): Promise<AddResult> {
  let platformId = str(input.platform_id), brandId = str(input.brand_id) || null, name = str(input.buyer_name), sampleId: string | null = null;
  if (input.order_id) {
    const { data: o } = await admin.from("platform_orders").select("id, platform_id, brand_id, customer_name, source").eq("id", input.order_id).maybeSingle();
    const r = o as Rec | null;
    if (!r) return { ok: false, error: "ไม่พบออเดอร์" };
    platformId = str(r.platform_id); brandId = str(r.brand_id) || null; name = str(r.customer_name); sampleId = str(r.id);
    if (!platformId) return { ok: false, error: "ออเดอร์นี้ไม่ได้มาจากร้านออนไลน์ — ใช้แบล็กลิสต์ไม่ได้" };
  }
  if (!platformId) return { ok: false, error: "เลือกช่องทางขายก่อน" };
  if (isMaskedBuyer(name)) return { ok: false, error: name ? `ร้านปิดบังชื่อผู้ซื้อ (${name}) — จับคนเดิมไม่ได้แม่น จึงใส่แบล็กลิสต์ไม่ได้` : "ออเดอร์นี้ไม่มีชื่อผู้ซื้อ (เช่น มาจากอีเมล) — ใส่แบล็กลิสต์ไม่ได้" };
  const level: RiskRowLevel = isRiskLevel(input.level) || input.level === "ignored" ? input.level : "watch";
  const nameKey = buyerNameKey(name);
  const reason = cleanReason(input.reason);
  const now = new Date().toISOString();

  const curQ = admin.from(T).select(COLS).eq("platform_id", platformId).eq("name_key", nameKey).is("deleted_at", null);
  const { data: cur } = await (brandId ? curQ.eq("brand_id", brandId) : curQ.is("brand_id", null)).maybeSingle();
  const before = cur as Rec | null;
  if (before) {
    const patch: Rec = { level, ...(reason !== null || input.reason === "" ? { reason } : {}), updated_by_name: actor.name, updated_at: now };
    const { data, error } = await admin.from(T).update(patch).eq("id", str(before.id)).select(COLS).single();
    if (error) return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่" };
    await audit(admin, "update", str(before.id), actor, { buyer: name, changes: diff(before, patch) });
    return { ok: true, row: data as Rec, existed: true, before };
  }
  const { data, error } = await admin.from(T).insert({
    platform_id: platformId, brand_id: brandId, buyer_name: name, name_key: nameKey, level, reason,
    stats: input.stats ?? null, source: input.source === "suggested" ? "suggested" : "manual", sample_order_id: sampleId,
    created_by: actor.id, created_by_name: actor.name, updated_by_name: actor.name,
  }).select(COLS).single();
  if (error) return { ok: false, error: error.code === "23505" ? "ผู้ซื้อคนนี้อยู่ในรายชื่อแล้ว" : "บันทึกไม่สำเร็จ ลองใหม่" };
  const row = data as Rec;
  await audit(admin, "create", str(row.id), actor, { buyer: name, source: row.source, changes: [{ field: "level", old: null, new: level, label: `เพิ่มผู้ซื้อเสี่ยง (${riskLevelLabel(level)})` }] });
  return { ok: true, row, existed: false, before: null };
}

/** แก้ระดับ / เหตุผล */
export async function updateRisky(admin: Admin, id: string, p: { level?: unknown; reason?: unknown }, actor: Actor): Promise<{ ok: true; before: Rec } | { ok: false; error: string }> {
  const { data: cur } = await admin.from(T).select(COLS).eq("id", id).maybeSingle();
  const before = cur as Rec | null;
  if (!before || before.deleted_at) return { ok: false, error: "ไม่พบรายชื่อนี้ (อาจถูกลบแล้ว)" };
  const patch: Rec = { updated_by_name: actor.name, updated_at: new Date().toISOString() };
  if (p.level !== undefined) { if (!isRiskLevel(p.level) && p.level !== "ignored") return { ok: false, error: "ระดับไม่ถูกต้อง" }; patch.level = p.level; }
  if (p.reason !== undefined) patch.reason = cleanReason(p.reason);
  const { error } = await admin.from(T).update(patch).eq("id", id);
  if (error) return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่" };
  await audit(admin, "update", id, actor, { buyer: before.buyer_name, changes: diff(before, patch) });
  return { ok: true, before };
}

/** เอาออก (ถังขยะ) / กู้คืน */
export async function trashRisky(admin: Admin, id: string, restore: boolean, actor: Actor): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: cur } = await admin.from(T).select(COLS).eq("id", id).maybeSingle();
  const r = cur as Rec | null;
  if (!r) return { ok: false, error: "ไม่พบรายชื่อนี้" };
  const now = new Date().toISOString();
  const patch: Rec = restore ? { deleted_at: null, deleted_by_name: null, updated_at: now, updated_by_name: actor.name } : { deleted_at: now, deleted_by_name: actor.name, updated_at: now };
  const { error } = await admin.from(T).update(patch).eq("id", id);
  if (error) return { ok: false, error: error.code === "23505" ? "กู้คืนไม่ได้ — ผู้ซื้อคนนี้มีรายชื่อใหม่อยู่แล้ว" : "ทำไม่สำเร็จ ลองใหม่" };
  await audit(admin, restore ? "restore" : "delete", id, actor, { buyer: r.buyer_name, changes: [{ field: "deleted_at", old: r.deleted_at ?? null, new: patch.deleted_at, label: restore ? "กู้คืนจากถังขยะ" : "เอาออก (ถังขยะ)" }] });
  return { ok: true };
}

export type OrderRisk = { order_id: string; risky_id: string; level: RiskLevel; reason: string | null };
/** ออเดอร์เหล่านี้เป็นของผู้ซื้อเสี่ยงไหม (ป้ายศูนย์ออเดอร์ / สถานีแพ็ค / หน้าออเดอร์) — แบล็กลิสต์ทับเฝ้าระวัง */
export async function riskForOrders(admin: Admin, ids: string[]): Promise<OrderRisk[]> {
  const uniq = [...new Set(ids)].filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500);
  if (!uniq.length) return [];
  const { data, error } = await admin.rpc("risky_buyer_for_orders", { p_ids: uniq });
  if (error) throw new Error(error.message);
  const best = new Map<string, OrderRisk>();
  for (const r of (data ?? []) as Rec[]) {
    const it: OrderRisk = { order_id: str(r.order_id), risky_id: str(r.risky_id), level: str(r.level) as RiskLevel, reason: str(r.reason) || null };
    const cur = best.get(it.order_id);
    if (!cur || (cur.level === "watch" && it.level === "blacklist")) best.set(it.order_id, it);
  }
  return [...best.values()];
}

/** ออเดอร์ทั้งหมดของผู้ซื้อเสี่ยง (ตัวกรองในศูนย์ออเดอร์ · ข้อเสนอ 4) */
export async function riskyOrderIds(admin: Admin): Promise<string[]> {
  const { data, error } = await admin.rpc("risky_buyer_order_ids");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[]).map((x) => (typeof x === "string" ? x : str((x as Rec)?.risky_buyer_order_ids))).filter(Boolean);
}

function diff(before: Rec, patch: Rec) {
  const LABEL: Record<string, string> = { level: "ระดับ", reason: "เหตุผล" };
  return Object.keys(LABEL).filter((k) => k in patch && (before[k] ?? null) !== (patch[k] ?? null))
    .map((k) => ({ field: k, old: k === "level" ? riskLevelLabel(str(before[k])) : before[k] ?? null, new: k === "level" ? riskLevelLabel(str(patch[k])) : patch[k] ?? null, label: LABEL[k] }));
}
async function audit(admin: Admin, action: string, id: string, actor: Actor, metadata: Rec) {
  await writeAudit(admin, { action, entityType: ENTITY, entityId: id, actorId: actor.id, actorName: actor.name, metadata });
}

export type FoundBuyer = { order_id: string; order_no: string; platform: string | null; brand: string | null; buyer_name: string | null; masked: boolean };
/** "เพิ่มเอง": ค้นออเดอร์จากเลข → ผู้ซื้อ (ไม่เกิน 5 ใบ) */
export async function findOrderBuyer(admin: Admin, raw: string): Promise<FoundBuyer[]> {
  const code = raw.replace(/["(),*%\\]/g, "").trim().slice(0, 60);
  if (code.length < 4) return [];
  const v = `"${code}","${code.toUpperCase()}"`;
  const { data } = await admin.from("platform_orders").select("id, order_no, external_order_id, platform_id, brand_id, customer_name")
    .or(`order_no.in.(${v}),external_order_id.in.(${v}),tracking_no.in.(${v})`).not("platform_id", "is", null).limit(5);
  const rows = (data ?? []) as Rec[];
  const nm = await names(admin, [...new Set(rows.map((r) => str(r.platform_id)))], [...new Set(rows.map((r) => str(r.brand_id)).filter(Boolean))], []);
  return rows.map((r) => ({
    order_id: str(r.id), order_no: str(r.order_no) || str(r.external_order_id), platform: nm.platform.get(str(r.platform_id)) ?? null,
    brand: nm.brand.get(str(r.brand_id)) ?? null, buyer_name: str(r.customer_name) || null, masked: isMaskedBuyer(str(r.customer_name)),
  }));
}
