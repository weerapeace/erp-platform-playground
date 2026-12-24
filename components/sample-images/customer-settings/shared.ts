import { apiFetch } from "@/lib/api";
import type { SettingsBoard, SettingsCard } from "@/lib/sample-gallery-server";
import { catsOf, inTab, systemCatLabel, isSystemCat, type GalleryCategory, type GallerySettings, type StoredLike } from "@/lib/sample-gallery-settings";

export type { SettingsBoard, SettingsCard };
type T = (th: string, en: string) => string;
async function call<R>(url: string, init?: RequestInit): Promise<R> {
  const r = await apiFetch(url, init), j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
  return j.data as R;
}
const send = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const loadBoard = (brandId: string) => call<SettingsBoard>(`/api/sample-gallery/settings?brand=${brandId}`);
export const storeSettings = (brand_id: string, version: number, settings: GallerySettings) => call<StoredLike>("/api/sample-gallery/settings", send("PATCH", { brand_id, version, settings }));
export const linksApi = <R,>(method: "GET" | "POST", query: string, body?: unknown) => call<R>(`/api/sample-gallery/links${query}`, body ? send(method, body) : undefined);

export type NumberedCard = SettingsCard & { no: number };
export const cardName = (c: NumberedCard, t: T) => c.customer_name || (c.name ? t(c.name, c.name_en || c.name) : t(`ชุดที่ ${c.no}`, `Set ${c.no}`));
export const catName = (c: Pick<GalleryCategory, "key" | "name" | "name_en">, t: T) => {
  if (isSystemCat(c.key)) { const l = systemCatLabel(c.key); return t(l.th, l.en); }
  return t(c.name || c.name_en || "", c.name_en || c.name || "");
};
/** จำนวนชุดในหมวด (ที่ถูกใจขึ้นกับลูกค้าแต่ละเครื่อง · แยกเดือนนับเป็นเดือน) */
export const catCount = (key: string, cards: readonly NumberedCard[], cats: readonly GalleryCategory[]) => cards.filter((c) => inTab(key, { ...c, liked: false, cats: catsOf(c, cats) })).length;
export const btn = "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50 max-sm:h-11";
export const field = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-violet-400 focus:outline-none disabled:bg-slate-50 max-sm:h-11 max-sm:text-base";
