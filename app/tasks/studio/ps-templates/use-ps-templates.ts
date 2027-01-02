"use client";

/** 🖼 คลังเทมเพลต Photoshop — โหลดข้อมูลผ่าน /api/studio/psd-* (หน้าไม่ query ฐานข้อมูลเอง) */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { PsdJob, PsdTemplate } from "@/lib/studio-psd-templates";

export type TplCan = { edit: boolean; approve: boolean; manage: boolean };
export async function get<T>(path: string): Promise<T> {
  const res = await apiFetch(path), j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Couldn't load the data, please try again"));
  return j as T;
}

export function useTemplates(trash: boolean) {
  const [rows, setRows] = useState<PsdTemplate[]>([]);
  const [can, setCan] = useState<TplCan>({ edit: false, approve: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try { const j = await get<{ data: PsdTemplate[]; can: TplCan }>(`/api/studio/psd-templates${trash ? "?trash=1" : ""}`); setRows(j.data); setCan(j.can); }
    catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [trash]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  return { rows, can, loading, error, reload };
}

export function useTplJobs(open: boolean, all: boolean, trash: boolean) {
  const [jobs, setJobs] = useState<PsdJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try { setJobs((await get<{ data: PsdJob[] }>(`/api/studio/psd-jobs?${all ? "all=1" : ""}${trash ? "&trash=1" : ""}`)).data); }
    catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [all, trash]);
  useEffect(() => { if (open) { setLoading(true); void reload(); } }, [open, reload]);
  const waiting = jobs.some((j) => j.status === "queued" || j.status === "building");
  useEffect(() => {
    if (!open || trash || !waiting) return;
    const i = setInterval(() => void reload(), 15000);
    return () => clearInterval(i);
  }, [open, trash, waiting, reload]);
  return { jobs, loading, error, reload };
}
