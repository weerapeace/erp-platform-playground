/** ตัวช่วยหน้าตาร่วมของหน้าจ่ายงานเหมา (ทุกแท็บใช้ร่วม) */
import { bkkDate } from "@/lib/mo-sales-match";
export type PwPerson = { id: string; name: string; nickname?: string | null; code?: string | null; department_id?: string | null; photo?: string | null };
export const pwFmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });
export const pwToday = () => bkkDate(new Date().toISOString());
export const pwNewId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
export const pwBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm disabled:opacity-50";
export const pwPersonLabel = (p?: PwPerson | null) => (p ? p.nickname?.trim() || p.name : "");
