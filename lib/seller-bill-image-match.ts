/**
 * ของกลางฝั่ง server — "เทียบรูปสินค้า" ตอนจับคู่บิลร้านจีนกับใบสั่งซื้อ (ข้อ 4 ที่เจ้าของเลือก 2026-12-04)
 *
 * ปัญหา: บิล/หน้าคำสั่งซื้อ Taobao ไม่มีรหัสสินค้า และชื่อจีนของเข็มกลัด/ของลายต่าง ๆ คล้ายกันหมด
 *   → จับคู่ด้วยราคา/จำนวน/ชื่อแล้วยังเหลือแถวที่ไม่เจอ (หรือจับได้แต่ชื่อไม่เข้ากันเลย)
 * วิธี: ส่ง "รูปบิล" + "รูปย่อ SKU ของใบสั่งซื้อที่ยังค้าง (≤ 20 รูป)" ให้ AI ดูรอบเดียว → AI บอกว่าแถวไหนคือรูปไหน
 *   → ใส่เป็น ai_pick (ai_by = "image") แล้วตัวจับคู่กลาง (lib/seller-bill-match) ให้คะแนนตามปกติ (ป้าย "รูปตรง (AI)")
 *
 * กติกา:
 *   - ทำอัตโนมัติ "เฉพาะแถวที่วิธีฟรีจับไม่ได้" — ทุกแถวเจอแล้ว = ไม่เรียก AI (0 บาท)
 *   - เปิด/ปิดที่ศูนย์บริการ AI คีย์ ai.seller_bill_image · ปิด = ข้ามเงียบ ๆ (จับคู่แบบเดิม)
 *   - ล้มเหลว (รูปโหลดไม่ได้ / AI ล่ม) = คืนแถวเดิม ไม่ทำให้การอ่านบิลล้ม
 *   - เป็นแค่ "ข้อเสนอ" — คนยังต้องกดยืนยันแถวเหมือนเดิม
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiChat, serviceOn, type UseCtx } from "@/lib/paid-services-server";
import { billFileParts } from "@/lib/bill-file-parts";
import { r2GetObject } from "@/lib/r2";
import { driveThumbnail } from "@/lib/google-drive";
import { toEmbedJpeg } from "@/lib/image-embed-server";
import { matchBillLines, nameMismatch, type AliasRow, type PoGroup, type SellerBillLine } from "@/lib/seller-bill-match";

export const IMAGE_MATCH_SERVICE = "ai.seller_bill_image";
const MAX_CANDIDATES = 20;
const MIN_CONF = 0.6;
const THUMB_PX = 256;

const str = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** แถวที่ควรให้ AI ดูรูป: ยังไม่เจอ หรือเจอแต่ชื่อไม่เข้ากันเลย (ยังไม่ได้ตัดสิน) */
export function rowsNeedingImage(matched: SellerBillLine[], groups: PoGroup[]): number[] {
  const byKey = new Map(groups.map((g) => [g.key, g]));
  return matched.flatMap((l, i) => {
    if (l.is_fee || l.decision || l.manual || l.alias_hit) return [];
    if (!l.match_key) return [i];
    const g = byKey.get(l.match_key);
    const th = [l.name_th, l.spec_th].filter(Boolean).join(" ");
    return l.level !== "ok" && g && nameMismatch(th, g.item_name) ? [i] : [];
  });
}

/** เลือกรูปผู้สมัคร: ของที่ยังค้าง มีรูป ไม่ถูกแถวอื่นจับ · ใบสั่งซื้อเดียวกับแถวที่จับได้ก่อน แล้วราคาใกล้แถวที่เหลือก่อน */
export function pickImageCandidates(matched: SellerBillLine[], rows: number[], groups: PoGroup[]): PoGroup[] {
  const rowSet = new Set(rows);
  const taken = new Set(matched.flatMap((l, i) => (!rowSet.has(i) && l.match_key ? [l.match_key] : [])));
  const involvedPo = new Set(groups.filter((g) => taken.has(g.key)).map((g) => g.po_id));
  const prices = rows.map((i) => num(matched[i].unit_price)).filter((p) => p > 0);
  const gap = (g: PoGroup) => {
    const gp = num(g.unit_price);
    if (!(gp > 0) || prices.length === 0) return 9;
    return Math.min(...prices.map((p) => Math.abs(p - gp) / Math.max(p, gp)));
  };
  return groups
    .filter((g) => g.remaining > 0 && !!g.image_url && !taken.has(g.key))
    .sort((a, b) => Number(involvedPo.has(b.po_id)) - Number(involvedPo.has(a.po_id)) || gap(a) - gap(b))
    .slice(0, MAX_CANDIDATES);
}

/** /api/r2-image?key=... → key */
function keyOfImageUrl(url: string | null): string | null {
  if (!url) return null;
  try { return new URL(url, "http://x").searchParams.get("key"); } catch { return null; }
}

async function thumbDataUrl(url: string | null): Promise<string | null> {
  const key = keyOfImageUrl(url);
  if (!key) return null;
  try {
    let bytes: Uint8Array | null = null;
    if (key.startsWith("drive:")) bytes = (await driveThumbnail(key.slice(6), THUMB_PX))?.bytes ?? null;
    else {
      const obj = await r2GetObject(key);
      if (obj) bytes = new Uint8Array(await new Response(obj.body as ReadableStream).arrayBuffer());
    }
    if (!bytes || bytes.length === 0) return null;
    const jpg = await toEmbedJpeg(bytes, THUMB_PX);
    return `data:image/jpeg;base64,${jpg.toString("base64")}`;
  } catch { return null; }
}

const SYSTEM = `คุณเป็นผู้ช่วยฝ่ายจัดซื้อ งานนี้ "เทียบรูป" อย่างเดียว
มีรูปบิล/หน้าคำสั่งซื้อจากร้านจีน (มีรูปสินค้าเล็ก ๆ ในแต่ละแถว) และรูปสินค้าในใบสั่งซื้อของเรา (รหัส P1, P2, …)
ให้บอกว่าแถวในบิลที่ระบุ (รหัส R1, R2, …) คือสินค้ารูปไหน — ดูลาย รูปทรง สี ตัวอักษรบนสินค้า เป็นหลัก · ราคา/ชื่อใช้ประกอบ
ตอบ JSON เท่านั้น: { "picks": [ { "row": "R1", "candidate": "P3 หรือ null", "confidence": 0.0-1.0 } ] }
กฎ: เลือกได้เฉพาะรหัส P… ที่ให้ · ไม่แน่ใจว่าเป็นชิ้นเดียวกันจริง = null (ห้ามเดาให้ครบ) · 1 รูป P ใช้กับแถวเดียว ยกเว้นบิลมีสินค้าเดียวกันหลายแถวจริง`;

/**
 * ใส่ ai_pick จากการเทียบรูปให้แถวที่วิธีฟรีจับไม่ได้ — คืนแถว (ยังไม่จับคู่) ให้ผู้เรียกส่งต่อ matchAndSplit
 * ปิดบริการ / ไม่มีแถวต้องดู / ไม่มีรูปผู้สมัคร / AI ล้ม = คืนแถวเดิม
 */
export async function withImagePicks(admin: SupabaseClient, refs: string[], lines: SellerBillLine[], groups: PoGroup[], aliases: AliasRow[], who?: UseCtx): Promise<{ lines: SellerBillLine[]; asked: number; picked: number }> {
  const none = { lines, asked: 0, picked: 0 };
  try {
    if (refs.length === 0 || groups.length === 0) return none;
    const matched = matchBillLines(lines, groups, aliases);
    const rows = rowsNeedingImage(matched, groups);
    if (rows.length === 0) return none;
    if (!(await serviceOn(IMAGE_MATCH_SERVICE, who?.place))) return none;
    const cands = pickImageCandidates(matched, rows, groups);
    const thumbs = await Promise.all(cands.map((g) => thumbDataUrl(g.image_url)));
    const usable = cands.map((g, k) => ({ g, url: thumbs[k] })).filter((x): x is { g: PoGroup; url: string } => !!x.url);
    if (usable.length === 0) return none;

    const rowText = rows.map((i, k) => {
      const l = lines[i];
      return `R${k + 1} | แถว #${l.no ?? i + 1} | ${str(l.name_cn)} ${str(l.spec_cn)} | ${str(l.name_th)} ${str(l.spec_th)} | ${l.qty ?? "?"} × ¥${l.unit_price ?? "?"}`;
    }).join("\n");
    const content: unknown[] = [{ type: "text", text: `แถวในบิลที่ต้องหาคู่ (${rows.length} แถว):\n${rowText}\n\nรูปสินค้าในใบสั่งซื้อของเรา:` }];
    usable.forEach(({ g }, k) => {
      content.push({ type: "text", text: `P${k + 1} | ${g.code || "-"} ${g.item_name} | ${g.unit_price != null ? `¥${g.unit_price}` : "ไม่มีราคา"} | ค้าง ${g.remaining}` });
      content.push({ type: "image_url", image_url: { url: usable[k].url, detail: "low" } });
    });
    content.push({ type: "text", text: "รูปบิล/หน้าคำสั่งซื้อ:" }, ...(await billFileParts(admin, refs)));

    const raw = await aiChat(IMAGE_MATCH_SERVICE, SYSTEM, content, 1200, undefined, who);
    const picks = Array.isArray(raw.picks) ? (raw.picks as Record<string, unknown>[]) : [];
    const out = lines.slice();
    let picked = 0;
    for (const p of picks) {
      const r = /^R(\d+)$/i.exec(str(p.row)); const c = /^P(\d+)$/i.exec(str(p.candidate));
      const conf = Math.max(0, Math.min(1, num(p.confidence)));
      if (!r || !c || conf < MIN_CONF) continue;
      const i = rows[Number(r[1]) - 1]; const g = usable[Number(c[1]) - 1]?.g;
      if (i == null || !g) continue;
      out[i] = { ...out[i], ai_pick: g.key, ai_conf: conf, ai_by: "image" };
      picked++;
    }
    return { lines: out, asked: rows.length, picked };
  } catch {
    return none;
  }
}
