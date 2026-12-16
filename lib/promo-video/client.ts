"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — เรียก API จากหน้าเว็บ
 */
import { apiFetch } from "@/lib/api";
import type { PromoProject, PromoTemplate } from "./types";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j.data as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const listPromoProjects = (trash = false) => call<PromoProject[]>(`/api/promo-video${trash ? "?trash=1" : ""}`);
export const createPromoProject = (b: Partial<PromoProject>) => call<PromoProject>("/api/promo-video", json("POST", b));
export const getPromoProject = (id: string) => call<PromoProject>(`/api/promo-video/${id}`);
export const updatePromoProject = (id: string, b: Partial<PromoProject>) => call<PromoProject>(`/api/promo-video/${id}`, json("PATCH", b));
export const deletePromoProject = (id: string) => call<{ id: string }>(`/api/promo-video/${id}`, { method: "DELETE" });
export const restorePromoProject = (id: string) => call<{ id: string }>(`/api/promo-video/${id}`, json("POST", { action: "restore" }));
export const duplicatePromoProject = (id: string) => call<PromoProject>(`/api/promo-video/${id}`, json("POST", { action: "duplicate" }));
export const listPromoTemplates = () => call<PromoTemplate[]>("/api/promo-video/templates");
