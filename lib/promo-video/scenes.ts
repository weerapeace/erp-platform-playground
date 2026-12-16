"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — แปลงงานที่บันทึก → ฉากที่พร้อมวาด (ใช้ร่วม: หน้าแก้งาน · ส่งออกทีละหลายงาน)
 *   sceneDataOf = ฉากที่บันทึก (ว่าง = ฉากเดียวจาก template_key — งานระยะ 1)
 *   buildScenes = ฉาก + รูปสินค้าที่โหลดแล้ว + ท่าเคลื่อนไหว → PromoScene[] ให้ drawVideoFrame
 *   loadProjectItems = โหลดรูปสินค้าทุกชิ้นของงาน (รูปตัดพื้นก่อน ถ้ามี) — แบบไม่ใช้ hook
 */
import { loadPromoImage } from "./media";
import { resolveFx, resolveMotion } from "./motions";
import type { ResolvedFx } from "./fx";
import { FX_SINGLE_SLOTS, type PromoSceneFx } from "./motion-catalog";
import { resolveItemFx } from "./item-fx";
import type { PromoScene, SceneItem } from "./render";
import type { PromoItem, PromoMotion, PromoProject, PromoSceneData, PromoTemplate } from "./types";

export const itemImageKey = (it: PromoItem) => it.cutout_key || it.image_key;

export function sceneDataOf(p: Pick<PromoProject, "scenes" | "template_key">): PromoSceneData[] {
  return p.scenes.length ? p.scenes : [{ id: "s1", template_key: p.template_key, item_ids: null, duration: null }];
}
export function itemsOfScene(p: Pick<PromoProject, "items">, sd: PromoSceneData): PromoItem[] {
  if (!sd.item_ids) return p.items;
  return sd.item_ids.map((i) => p.items.find((x) => x.sku_id === i)).filter((x): x is PromoItem => !!x);
}
export type MotionMap = Record<string, { base: string; params: PromoMotion["params"] }>;
export const motionMapOf = (ms: PromoMotion[]): MotionMap => Object.fromEntries(ms.map((m) => [m.id, { base: m.base, params: m.params }]));

/** ท่าหมวดอื่นของฉาก → พร้อมวาด · ไม่มีอะไรเลย = null */
export function resolveSceneFx(fx: PromoSceneFx | undefined, motions: MotionMap = {}): ResolvedFx | null {
  if (!fx) return null;
  const r = Object.fromEntries(FX_SINGLE_SLOTS.map((k) => [k, resolveFx(fx[k], k, motions)])) as Omit<ResolvedFx, "deco" | "badge">;
  const deco = (fx.deco ?? []).map((k) => resolveFx(k, "deco", motions)).filter((x): x is NonNullable<typeof x> => !!x);
  if (!deco.length && FX_SINGLE_SLOTS.every((k) => !r[k])) return null;
  return { ...r, deco, badge: fx.badge };
}

/** สินค้าในฉาก (รูปที่โหลดแล้ว) + ท่าเข้า/ออกรายชิ้นของฉากนี้ (item_fx · item-fx.ts) */
export function sceneItemsOf(p: Pick<PromoProject, "items">, sd: PromoSceneData, byId: Record<string, SceneItem>, motions: MotionMap = {}): SceneItem[] {
  return itemsOfScene(p, sd).map((it) => {
    const base = byId[it.sku_id]; if (!base) return null;
    const fx = sd.item_fx?.[it.sku_id]; if (!fx) return base;
    const r = resolveItemFx(fx, (k) => resolveMotion(k, motions), (k) => resolveFx(k, "out", motions));
    return { ...base, fxIn: r.fxIn, exit: r.exit };
  }).filter((x): x is SceneItem => !!x);
}

export function buildScenes(p: PromoProject, templates: PromoTemplate[], byId: Record<string, SceneItem>, font: string, motions: MotionMap = {}): PromoScene[] {
  const tplOf = (key: string) => templates.find((x) => x.key === key) ?? templates[0];
  return sceneDataOf(p).map((sd) => ({
    engine: tplOf(sd.template_key)?.engine ?? "pop",
    items: sceneItemsOf(p, sd, byId, motions),
    texts: p.texts, options: p.options, font, timing: sd.timing, duration: sd.duration,
    motion: sd.motion ? resolveMotion(sd.motion, motions) : null,
    fx: resolveSceneFx(sd.fx, motions),
    elements: sd.elements,
  }));
}

export async function loadProjectItems(p: Pick<PromoProject, "items">): Promise<Record<string, SceneItem>> {
  const out: Record<string, SceneItem> = {};
  await Promise.all(p.items.map(async (it) => {
    const r = await loadPromoImage(itemImageKey(it));
    out[it.sku_id] = { name: it.name, code: it.code, img: r.img, transparent: it.cutout_key ? true : r.transparent };
  }));
  return out;
}
