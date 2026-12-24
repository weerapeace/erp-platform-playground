"use client";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export type Brand = { id: string; name: string; color: string | null };
export const INPUT = "h-9 max-w-full rounded-md border border-slate-300 bg-white px-2 text-[13px] text-slate-700";
export function useBrands(): Brand[] {
  const [list, setList] = useState<Brand[]>([]);
  useEffect(() => {
    let live = true;
    apiFetch("/api/brands").then((r) => (r.ok ? r.json() : { data: [] })).then((j: { data?: Brand[] }) => { if (live) setList(j.data ?? []); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return list;
}
