"use client";
/** 🎀 ส่งตัวละครเข้าหน้าร้าน (ใช้ร่วม: ทำตัวละครขยับได้แบบง่าย + ขยับรูปวาดแบบเต็มตัว) · หน้าจอ = components/mascot-shop-send */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { placeMascot, type Placement } from "./place";
import type { MascotDoc } from "./rig";

export type Shop = { id: string; name: string; slug: string };

export async function sendJson(url: string, method = "GET", body?: unknown): Promise<Record<string, unknown>> {
  let res: Response;
  const form = body instanceof FormData;
  try { res = await apiFetch(url, { method, headers: body && !form ? { "Content-Type": "application/json" } : undefined, body: body ? (form ? body : JSON.stringify(body)) : undefined }); }
  catch { throw new Error(tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect. Please try again")); }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.error) throw new Error(typeof json.error === "string" ? json.error : tr("ทำรายการไม่ได้ ลองใหม่อีกครั้ง", "Something went wrong. Please try again"));
  return json;
}

/* ─────────── ส่งเข้าหน้าร้าน (ร่างเท่านั้น — ลูกค้ายังไม่เห็นจนกว่าจะกดเผยแพร่ในหน้าจัดการเว็บ) ─────────── */
export const listShops = async () => ((await sendJson("/api/website/shops")).shops as Shop[]) ?? [];
type Block = Record<string, unknown> & { type: string };
/** ใส่ตัวละครใน Section "ตัวละครขยับได้" ของหน้าแรก (ไม่มี = เพิ่มใหม่ท้ายหน้า) · คืนโครงเดิมไว้ย้อนกลับ */
export async function placeInShop(shop: Shop, ref: string, lines: MascotDoc["lines"], at: Placement): Promise<{ undo: () => Promise<void> }> {
  const [{ newBlock }, cur] = await Promise.all([import("@/lib/website-blocks"), sendJson(`/api/website/layout?shop=${encodeURIComponent(shop.slug)}`)]);
  const before = (cur.draft ?? cur.published) as Block[], hadDraft = cur.hasDraft === true;
  const next = placeMascot(before, ref, lines, at, () => newBlock("mascot", before.length + 1, { uniqueId: true }) as unknown as Block);
  await sendJson("/api/website/layout", "PUT", { shopId: shop.id, blocks: next, mode: "draft" });
  return { undo: async () => { await (hadDraft ? sendJson("/api/website/layout", "PUT", { shopId: shop.id, blocks: before, mode: "draft" }) : sendJson(`/api/website/layout?shopId=${encodeURIComponent(shop.id)}`, "DELETE")); } };
}
