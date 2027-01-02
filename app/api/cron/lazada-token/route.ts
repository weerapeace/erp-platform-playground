/**
 * /api/cron/lazada-token — ต่ออายุกุญแจ Lazada + Shopee ทุกร้านวันละครั้ง (กันหลุดเงียบ)
 *
 * 🐛 ที่มา: access_token อยู่ได้ ~7 วัน · refresh_token ~30 วัน → ไม่มีใครเรียก API = ไม่มีใครต่ออายุ
 *    ร้าน IG หลุดเงียบตั้งแต่ 5 ส.ค. 2026 ขณะหน้าตั้งค่ายังขึ้น "เชื่อมต่อแล้ว"
 *
 * ทุกร้านที่ stage=connected:
 *   - ตัวต่ออายุหมดแล้ว → ข้าม (นับ expired · หน้าตั้งค่าจะขึ้นให้กดเชื่อมใหม่)
 *   - ยังไม่หมด → ต่ออายุเลย (ได้กุญแจใหม่ 7 วัน + ตัวต่ออายุใหม่จาก Lazada)
 *   - เหลือ ≤ 7 วัน → นับ expiring (หน้าตั้งค่า/หน้าสินค้าบนแพลตฟอร์มเตือนให้เชื่อมใหม่ก่อนหลุด)
 * + 2026-11-13: ต่ออายุกุญแจ Shopee ด้วย (ตัวต่ออายุของ Shopee อยู่ได้ 30 วันและใช้ได้ครั้งเดียว — ไม่มีใครต่อ = ร้านหลุด)
 *   รวมไว้ที่ตัวนี้ตัวเดียว (ออฟฟิศ AI โต๊ะเต็ม 20/20 · ไม่เพิ่มตัวตั้งเวลา) → app/api/shopee/shared.ts refreshAllShopee
 * + 2026-11-13: Lazada ต่ออายุด้วยแอปของแต่ละแบรนด์ (แบรนด์ที่ใส่แอปของตัวเอง เช่น Louis Montini · ไม่ใส่ = แอปกลาง env)
 * + 2026-12-03 (เจ้าของเลือก widget ข้อ 1–4): แจ้งเตือนสิทธิ์เชื่อมร้านใกล้หมด (เหลือ 7 · 3 · 1 · 0 วัน) + ต่ออายุไม่สำเร็จ (ทุกวัน) · Lazada + Shopee
 *   Lazada: ต่ออายุแล้ว "สิทธิ์เชื่อมร้าน" ไม่ยืด (หมด 30 วันนับจากวันกดเชื่อม) → ต้องล็อกอินร้านใหม่ · กติกา/ข้อความ = lib/platform-connection-alerts
 *   ส่ง: กระดิ่ง (กฎ platform.connection_expiring · ไม่ตั้งกฎ = แอดมิน) + LINE กลุ่มหลัก (สวิตช์ platform_connection_expiring ในศูนย์ LINE) · ?dry=1 ไม่ส่ง
 *
 * เรียกได้ 2 ทาง (ล้อ /api/cron/wo-due-soon):
 *   1. Vercel Cron (vercel.json) — ตรวจด้วย lib/cron-auth
 *   2. คนมีสิทธิ์ products.platforms.edit กดเอง · ?dry=1 = ดูสถานะเฉย ๆ ไม่ต่ออายุ
 * ไม่ส่งอะไรขึ้นร้าน — แค่ขอกุญแจใหม่จาก auth.lazada.com / partner.shopeemobile.com · ล้มแล้วไม่กระทบข้อมูลอื่น
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { writeAudit } from "@/lib/audit";
import { lazConfigured, lazConnHealth } from "@/lib/lazada";
import { shopeeConfigured } from "@/lib/shopee";
import { getPlatformId, loadLazConn, refreshLazConn } from "../../lazada/shared";
import { refreshAllShopee, type ShopeeRefreshResult } from "../../shopee/shared";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { checkPullerAlive } from "@/lib/order-pull-server";
import { ruleRecipients } from "@/lib/notify-recipients";
import { lineEventEnabled } from "@/lib/line-registry";
import { loadLineConfig, linePush, lineText } from "@/lib/line-send";
import { appBaseUrl } from "@/lib/app-url";
import {
  CONNECTION_ALERT_EVENT, CONNECTION_ALERT_LINE_EVENT, CONNECTION_ALERT_LINE_SLOT, CONNECTION_ALERT_LINK, connectionAlertLineTarget, connectionAlertBell, connectionAlertLineText, connectionAlerts, type ConnAlertInput,
} from "@/lib/platform-connection-alerts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Result = { brand_id: string; result: "refreshed" | "expired" | "failed" | "skipped"; days_left: number | null; error?: string };

const countOf = (rs: { result: Result["result"]; days_left: number | null }[]) => ({
  refreshed: rs.filter((x) => x.result === "refreshed").length,
  expiring: rs.filter((x) => (x.days_left ?? 99) <= 7 && x.result !== "expired").length,
  expired: rs.filter((x) => x.result === "expired").length,
  failed: rs.filter((x) => x.result === "failed").length,
});

async function run(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied; }
  const dry = new URL(request.url).searchParams.get("dry") === "1";
  const admin = supabaseAdmin();
  const actorName = cron ? "cron: lazada-token" : "manual: lazada-token";

  // ── Lazada ── แอปกลางไม่ได้ตั้งก็ยังทำต่อ — แบรนด์ที่มีแอปของตัวเองต่ออายุได้ · ร้านที่ไม่มีแอปให้ใช้ = failed พร้อมเหตุผล
  const results: Result[] = [];
  const lazNote = lazConfigured() ? null : "ยังไม่ได้ตั้ง LAZADA_APP_KEY/SECRET (แอปกลาง) — ต่ออายุได้เฉพาะแบรนด์ที่ใส่แอปของตัวเอง";
  const lazId = await getPlatformId(admin, "lazada");
  if (lazId) {
    const { data: rows } = await admin.from("platform_credentials").select("brand_id").eq("platform_id", lazId);
    for (const r of (rows ?? []) as { brand_id: string }[]) {
      const conn = await loadLazConn(admin, r.brand_id, lazId);
      if (!conn || conn.meta.stage !== "connected") continue;
      const h = lazConnHealth(conn.meta);
      if (h.state === "expired" || !conn.refreshToken) { results.push({ brand_id: r.brand_id, result: "expired", days_left: 0 }); continue; }
      if (!lazConfigured(conn.app)) {
        results.push({ brand_id: r.brand_id, result: "failed", days_left: h.days_left, error: conn.app ? "อ่านกุญแจแอปของแบรนด์ไม่ได้ (กรอก App Secret ใหม่)" : "ยังไม่ได้ตั้ง LAZADA_APP_KEY/SECRET" });
        continue;
      }
      if (dry) { results.push({ brand_id: r.brand_id, result: "skipped", days_left: h.days_left }); continue; }
      try {
        await refreshLazConn(admin, r.brand_id, lazId, { meta: conn.meta, refreshToken: conn.refreshToken, app: conn.app }, null);
        const after = await loadLazConn(admin, r.brand_id, lazId);
        results.push({ brand_id: r.brand_id, result: "refreshed", days_left: lazConnHealth(after?.meta).days_left });
      } catch (e) {
        results.push({ brand_id: r.brand_id, result: "failed", days_left: h.days_left, error: (e as Error).message });
      }
    }
  }

  // ── Shopee (ตัวต่ออายุใช้ได้ครั้งเดียว — refreshAllShopee กันชนกับคนกดปุ่มเอง) ──
  const spId = shopeeConfigured() ? await getPlatformId(admin, "shopee") : null;
  const shopee: ShopeeRefreshResult[] = spId ? await refreshAllShopee(admin, { dry, platformId: spId }) : [];

  if (!dry && results.length) await writeAudit(admin, { action: "update", entityType: "platform_credentials", entityId: null, actorId: null, actorName, metadata: { platform: "lazada", results } });
  if (!dry && shopee.length) await writeAudit(admin, { action: "update", entityType: "platform_credentials", entityId: null, actorId: null, actorName, metadata: { platform: "shopee", results: shopee } });
  // แจ้งเตือนสิทธิ์ใกล้หมด / ต่ออายุไม่สำเร็จ — หลังต่ออายุแล้ว (วันหมดล่าสุด) · ล้มไม่กระทบงานต่ออายุ
  const alertInfo = dry ? null : await sendConnectionAlerts(admin, [
    lazId ? { id: lazId, name: "Lazada", results } : null,
    spId ? { id: spId, name: "Shopee", results: shopee } : null,
  ]).catch((e) => { console.warn("[lazada-token] connection alerts", (e as Error).message); return null; });
  if (!dry) {
    const all = [...results, ...shopee];
    const failed = all.filter((x) => x.result === "failed").length, expired = all.filter((x) => x.result === "expired").length;
    const lazOk = countOf(results).refreshed, shpOk = countOf(shopee).refreshed;
    await recordWorkerRun(admin, "lazada-token", failed
      ? { ok: false, error: `ต่ออายุไม่สำเร็จ ${failed} ร้าน` }
      : { ok: true, warn: expired > 0 || (alertInfo?.alerts ?? 0) > 0, summary: `ต่ออายุแล้ว Lazada ${lazOk} · Shopee ${shpOk} ร้าน${expired ? ` · หมดอายุ ต้องเชื่อมใหม่ ${expired} ร้าน` : ""}${alertInfo?.alerts ? ` · เตือนสิทธิ์ใกล้หมด ${alertInfo.alerts} ร้าน` : ""}` });
    // 2026-11-20: ตรวจข้ามระบบ — ตัวดึงออเดอร์ทุก 15 นาที (pg_cron ใน Supabase) ยังทำงานไหม · หยุด = กระดิ่ง (ตัวมันเองเตือนตัวเองไม่ได้)
    await checkPullerAlive(admin);
  }
  return NextResponse.json({
    ok: true, dry, ...(lazNote ? { note: lazNote } : {}),
    ...countOf(results), results,
    shopee: { ...countOf(shopee), results: shopee },
    alerts: alertInfo,
    error: null,
  });
}

type PlatResults = { id: string; name: string; results: { brand_id: string; result: string; error?: string }[] };
/** หาร้านที่ต้องเตือนวันนี้ แล้วส่งกระดิ่ง + LINE (ข้อความเดียว) · คืนจำนวน + ส่งสำเร็จไหม */
async function sendConnectionAlerts(admin: ReturnType<typeof supabaseAdmin>, plats: (PlatResults | null)[]): Promise<{ alerts: number; bell: boolean; line: boolean }> {
  const list = plats.filter((p): p is PlatResults => !!p);
  if (!list.length) return { alerts: 0, bell: false, line: false };
  const [{ data: creds }, { data: brands }] = await Promise.all([
    admin.from("platform_credentials").select("brand_id, platform_id, meta").in("platform_id", list.map((p) => p.id)),
    admin.from("brands").select("id, name"),
  ]);
  const brandName = new Map(((brands ?? []) as { id: string; name: string | null }[]).map((b) => [b.id, b.name ?? "—"]));
  const inputs: ConnAlertInput[] = [];
  for (const c of (creds ?? []) as { brand_id: string; platform_id: string; meta: Record<string, unknown> | null }[]) {
    const p = list.find((x) => x.id === c.platform_id);
    if (!p || c.meta?.stage !== "connected") continue;
    const r = p.results.find((x) => x.brand_id === c.brand_id);
    inputs.push({
      platformName: p.name, brandName: brandName.get(c.brand_id) ?? "—",
      reconnectBy: Number(c.meta?.refresh_expires_at) || null,
      failedError: r?.result === "failed" ? (r.error || "ไม่ทราบสาเหตุ") : null,
    });
  }
  const alerts = connectionAlerts(inputs);
  if (!alerts.length) return { alerts: 0, bell: false, line: false };

  let bell = false;
  try {
    const { ids } = await ruleRecipients(admin, CONNECTION_ALERT_EVENT);
    for (const a of ids.length ? alerts : []) {
      const b = connectionAlertBell(a);
      const { error } = await admin.rpc("erp_notify", {
        p_user_ids: ids, p_event_type: CONNECTION_ALERT_EVENT, p_title: b.title, p_body: b.body,
        p_link_url: CONNECTION_ALERT_LINK, p_entity_type: "platform_credentials", p_entity_id: null, p_priority: b.priority,
      });
      if (!error) bell = true;
    }
  } catch { /* กระดิ่งล้ม = ยังส่ง LINE ต่อ */ }

  let line = false;
  try {
    const cfg = await loadLineConfig(admin);
    const target = connectionAlertLineTarget(cfg.groups);
    if (cfg.token && target && lineEventEnabled(cfg.disabled_events, CONNECTION_ALERT_LINE_EVENT)) {
      line = (await linePush(cfg, { to: target, slot: CONNECTION_ALERT_LINE_SLOT, messages: [lineText(connectionAlertLineText(alerts, `${appBaseUrl()}${CONNECTION_ALERT_LINK}`))] })).ok;
    }
  } catch { /* LINE ล้ม = เงียบ (กระดิ่งยังอยู่) */ }
  return { alerts: alerts.length, bell, line };
}

export const GET = run;
export const POST = run;
