"use client";

/** 🔤 ตัวหนังสือแต่งแบนเนอร์ — โหลด/เขียนผ่าน /api/studio/letterings (หน้าไม่ query ฐานข้อมูลเอง) */
import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { Lettering } from "@/lib/studio-lettering";

export function useLetterings(trash = false) {
  const [rows, setRows] = useState<Lettering[]>([]);
  const [can, setCan] = useState({ edit: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/studio/letterings${trash ? "?trash=1" : ""}`), j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดตัวหนังสือไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the lettering, please try again"));
      setRows(j.data); setCan(j.can);
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [trash]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);
  return { rows, can, loading, error, reload };
}

/** ปุ่มย้อนกลับที่บอกเมื่อย้อนไม่ได้ (เช่น มีคนแก้ต่อไปแล้ว) */
export function useSafeUndo() {
  const toast = useToast();
  return (msg: string, fn: () => void | Promise<void>) => toast.undo(msg, async () => { try { await fn(); } catch (e) { toast.error((e as Error).message); } });
}

/** ส่งรูป + ค่า (multipart) */
export async function sendLettering<T>(path: string, method: "POST" | "PATCH", file: Blob, fields: Record<string, string>): Promise<T> {
  const fd = new FormData();
  fd.append("file", new File([file], "lettering.png", { type: "image/png" }));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const res = await apiFetch(path, { method, body: fd }), j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Couldn't save, please try again"));
  return j.data as T;
}
