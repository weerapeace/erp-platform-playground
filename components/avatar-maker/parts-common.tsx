"use client";
/**
 * ของใช้ร่วมของหน้าคลังชิ้นส่วน (part-studio · parts-gallery · part-edit-modal)
 */
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import {
  AVATAR_DEFAULT, AVATAR_DEFAULT_M, normalizeAvatar,
  type AvatarCategory, type AvatarConfig, type AvatarExtraPart, type AvatarGender, type AvatarPartRow,
} from "@/lib/avatar-parts";

export const CATS: AvatarCategory[] = ["hair", "outfit", "held", "eyes", "brows", "mouth", "hat", "facc"];
export type PartTab = "pending" | "approved" | "rejected" | "trash";
export const PREVIEW_ID = "u-preview";

export function useCatLabel() {
  const t = useT();
  return (c: AvatarCategory) => ({
    hair: t("ผม", "Hair"), outfit: t("ชุด", "Outfit"), eyes: t("ตา", "Eyes"), brows: t("คิ้ว", "Brows"),
    mouth: t("ปาก", "Mouth"), hat: t("ของบนหัว", "Headwear"), facc: t("ของบนหน้า", "Face"), held: t("ของในมือ", "Held item"),
  })[c];
}
export const baseCfg = (g: AvatarGender): AvatarConfig => normalizeAvatar(g === "m" ? { ...AVATAR_DEFAULT, ...AVATAR_DEFAULT_M } : AVATAR_DEFAULT);
/** ตัวละครตั้งต้นที่ใส่ชิ้นนี้ */
export function cfgWith(cat: AvatarCategory, g: AvatarGender, id: string, extra: AvatarExtraPart[], over: Partial<AvatarConfig> = {}) {
  return normalizeAvatar({ ...baseCfg(g), ...over, [cat]: id }, extra);
}

export async function callParts(method: "PATCH" | "POST", body: FormData | Record<string, unknown>) {
  const isForm = body instanceof FormData;
  const res = await apiFetch("/api/avatar-parts", { method, body: isForm ? body : JSON.stringify(body), headers: isForm ? undefined : { "Content-Type": "application/json" } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "error");
  return j.data as AvatarPartRow;
}

export const chipCls = (on: boolean) => `h-8 rounded-full px-3 text-xs transition-colors ${on ? "bg-blue-600 text-white shadow-sm" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
export const fringeTone = (s: number) => (s < 1 ? "text-emerald-600" : s < 3 ? "text-amber-600" : "text-red-600");
