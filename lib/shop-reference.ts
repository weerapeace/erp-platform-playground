import { SHOP_CATALOG, itemFromCatalog, ITEM_LIMIT, type PlanData, type PlanItem } from "./shop-planner";

export function referenceItems(input: unknown, room: PlanData["room"]): PlanItem[] {
  const out: PlanItem[] = [];
  if (!Array.isArray(input)) return out;
  for (const o of input.slice(0,24)) {
    if (!o || !SHOP_CATALOG.some(c=>c.key===o.cat && !c.ceiling) ||
        ![o.x,o.y,o.w,o.d,o.h].every(Number.isFinite) || Math.min(o.w,o.d,o.h)<1) continue;
    const it = itemFromCatalog(o.cat,0,0,room.h);
    it.elev = 0;
    it.price = 0;
    it.w = Math.min(room.w,ITEM_LIMIT.max,Math.round(o.w));
    it.d = Math.min(room.d,ITEM_LIMIT.max,Math.round(o.d));
    it.h = Math.min(room.h,Math.round(o.h));
    it.x = Math.max(it.w/2,Math.min(room.w-it.w/2,Math.round(o.x)));
    it.y = Math.max(it.d/2,Math.min(room.d-it.d/2,Math.round(o.y)));
    if (typeof o.color==="string" && /^#[0-9a-f]{6}$/i.test(o.color)) it.color=o.color;
    out.push(it);
  }
  return out;
}
