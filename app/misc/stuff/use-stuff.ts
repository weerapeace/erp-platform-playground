"use client";

/**
 * 📦 ของของฉัน — โหลดข้อมูล + สั่งเขียนผ่าน API กลาง /api/stuff/* (หน้าไม่แตะฐานข้อมูลตรง)
 *   ทุกการเขียนมีปุ่ม "ย้อนกลับ" ในแจ้งเตือน → /api/stuff/undo (ย้อนจากขั้นที่เซิร์ฟเวอร์จดไว้ใน audit — ครบทุกแถวที่โดน เช่นลบกล่องแล้วย้ายของ)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import type { StuffData, StuffKind } from "@/lib/stuff";

const EMPTY: StuffData = { items: [], boxes: [], statuses: [] };
type Resp = { data?: unknown; error?: string | null; audit_id?: string | null; in_use?: number; moved?: number };

async function call(url: string, method: string, body?: unknown): Promise<Resp> {
  const res = await apiFetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = (await res.json().catch(() => ({ error: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง" }))) as Resp;
  if (!res.ok && !json.error) json.error = "บันทึกไม่ได้ ลองใหม่อีกครั้ง";
  return json;
}

export function useStuffData() {
  const [all, setAll] = useState<StuffData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const r = await call("/api/stuff", "GET");
      if (r.error) throw new Error(r.error);
      setAll({ ...EMPTY, ...((r.data ?? {}) as Partial<StuffData>) });
      setError(null);
    } catch (e) { setError((e as Error).message || "โหลดข้อมูลไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  // แยกของที่ใช้งาน / ถังขยะ (ข้อมูลส่วนตัวมีไม่มาก โหลดทีเดียวทั้งชุด)
  const active = useMemo<StuffData>(() => ({
    items: all.items.filter((x) => x.is_active), boxes: all.boxes.filter((x) => x.is_active), statuses: all.statuses.filter((x) => x.is_active),
  }), [all]);
  const trash = useMemo<StuffData>(() => ({
    items: all.items.filter((x) => !x.is_active), boxes: all.boxes.filter((x) => !x.is_active), statuses: all.statuses.filter((x) => !x.is_active),
  }), [all]);
  return { all, active, trash, loading, error, reload };
}

export type InUse = { kind: StuffKind; id: string; count: number };

/** ตัวสั่งเขียน + แจ้งผลพร้อมปุ่มย้อนกลับ · after = โหลดใหม่หลังเขียน */
export function useStuffWrite(after: () => void | Promise<void>) {
  const toast = useToast();
  const t = useT();

  const offerUndo = useCallback((msg: string, auditId: string | null | undefined) => {
    if (!auditId) { toast.success(msg); return; }
    toast.undo(msg, async () => {
      const u = await call("/api/stuff/undo", "POST", { audit_id: auditId });
      if (u.error) toast.error(u.error); else { await after(); toast.info(t("ย้อนกลับแล้ว", "Undone")); }
    }, { ms: 8000 });
  }, [toast, after, t]);

  const create = useCallback(async (kind: StuffKind, body: Record<string, unknown>, msg?: string) => {
    const r = await call(`/api/stuff/${kind}`, "POST", body);
    if (r.error) { toast.error(r.error); return null; }
    await after();
    offerUndo(msg ?? t("เพิ่มแล้ว", "Added"), r.audit_id);
    return r.data as Record<string, unknown>;
  }, [toast, after, offerUndo, t]);

  const update = useCallback(async (kind: StuffKind, id: string, patch: Record<string, unknown>, msg?: string) => {
    const r = await call(`/api/stuff/${kind}/${id}`, "PATCH", patch);
    if (r.error) { toast.error(r.error); return false; }
    await after();
    offerUndo(msg ?? t("บันทึกแล้ว", "Saved"), r.audit_id);
    return true;
  }, [toast, after, offerUndo, t]);

  /** ลบเข้าถังขยะ · moveTo: undefined = ไม่ระบุ (มีของค้าง → คืน in_use ให้หน้าถาม) · null = ไม่มีกล่อง/สถานะ */
  const remove = useCallback(async (kind: StuffKind, id: string, moveTo?: string | null): Promise<true | false | InUse> => {
    const q = moveTo === undefined ? "" : `?move_to=${encodeURIComponent(moveTo ?? "none")}`;
    const r = await call(`/api/stuff/${kind}/${id}${q}`, "DELETE");
    if (r.in_use) return { kind, id, count: r.in_use };
    if (r.error) { toast.error(r.error); return false; }
    await after();
    offerUndo(r.moved ? t(`ย้ายเข้าถังขยะแล้ว (ย้ายของ ${r.moved} ชิ้น)`, `Moved to trash (${r.moved} items moved)`) : t("ย้ายเข้าถังขยะแล้ว", "Moved to trash"), r.audit_id);
    return true;
  }, [toast, after, offerUndo, t]);

  const restore = useCallback(async (kind: StuffKind, id: string) => {
    const r = await call(`/api/stuff/${kind}/${id}`, "PATCH", { is_active: true });
    if (r.error) { toast.error(r.error); return false; }
    await after();
    offerUndo(t("กู้คืนแล้ว", "Restored"), r.audit_id);
    return true;
  }, [toast, after, offerUndo, t]);

  const purge = useCallback(async (kind: StuffKind, id: string) => {
    const r = await call(`/api/stuff/${kind}/${id}?hard=1`, "DELETE");
    if (r.error) { toast.error(r.error); return false; }
    await after();
    toast.success(t("ลบถาวรแล้ว", "Deleted for good"));
    return true;
  }, [toast, after, t]);

  /** ย้ายบางส่วน: qty < จำนวนที่มี = แยกเป็นรายการใหม่ในกล่องปลายทาง (ย้อนได้) */
  const moveSome = useCallback(async (id: string, qty: number, boxId: string | null, msg: string) => {
    const r = await call("/api/stuff/move", "POST", { id, qty, box_id: boxId });
    if (r.error) { toast.error(r.error); return false; }
    await after();
    offerUndo(msg, r.audit_id);
    return true;
  }, [toast, after, offerUndo]);

  return { create, update, remove, restore, purge, moveSome };
}

/** AI ดูรูปบอกชื่อของ (ปุ่มมีป้ายราคา · ไม่บันทึกเอง) */
export async function identifyPhoto(keys: string[]): Promise<{ name: string; name_en: string; guess: string } | { error: string }> {
  const r = await call("/api/stuff/identify", "POST", { image_keys: keys }) as Resp & { name?: string; name_en?: string; guess?: string };
  if (r.error) return { error: r.error };
  return { name: r.name ?? "", name_en: r.name_en ?? "", guess: r.guess ?? "" };
}
