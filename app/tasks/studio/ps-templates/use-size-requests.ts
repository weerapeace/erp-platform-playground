"use client";

/** 📐 คำขอขนาดเพิ่ม — ใช้ร่วมกันทั้งหน้ารวมและหน้าตัวแก้ · ยังไม่มีตารางในฐานข้อมูล = เก็บในเบราว์เซอร์เครื่องนี้ (local) */
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import type { ContextMenuItem } from "@/components/context-menu";
import { askLabel, missingSizes, type SizeRequest } from "@/lib/studio-size-requests";
import type { PsdTemplate } from "@/lib/studio-psd-templates";
import { studioWrite } from "../use-studio";
import { get } from "./use-ps-templates";

const KEY = "studio-size-requests:v1", API = "/api/studio/size-requests";
const readLocal = (): SizeRequest[] => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; } };

export type SizeRequests = ReturnType<typeof useSizeRequests>;
export function useSizeRequests(canEdit: boolean, canManage: boolean) {
  const t = useT(), toast = useToast();
  const [rows, setRows] = useState<SizeRequest[]>([]), [local, setLocal] = useState(false), [busy, setBusy] = useState(""), lock = useRef(false);
  const reload = useCallback(async () => {
    try { const j = await get<{ data: SizeRequest[]; ready: boolean }>(API); setLocal(!j.ready); setRows(j.ready ? j.data : readLocal()); } catch { /* คำขอเป็นของเสริม หน้าหลักต้องใช้ได้ */ }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const saveLocal = (next: SizeRequest[]) => { localStorage.setItem(KEY, JSON.stringify(next)); setRows(next); };
  const of = (code: string, size: string) => rows.filter((r) => r.template_code === code && r.size_key === size);
  const run = async (key: string, fn: () => Promise<void>) => { if (lock.current) return; lock.current = true; setBusy(key); try { await fn(); } catch (e) { toast.error((e as Error).message); await reload(); } finally { lock.current = false; setBusy(""); } };

  const add = (code: string, size: string) => run(`${code}|${size}`, async () => {
    const label = askLabel(size);
    if (local) {
      const r: SizeRequest = { id: crypto.randomUUID(), template_code: code, size_key: size, mine: true, by_name: null, created_at: new Date().toISOString() };
      saveLocal([...readLocal(), r]);
      toast.undo(t(`ขอขนาด ${label} แล้ว (เก็บในเครื่องนี้)`, `${label} requested (kept on this device)`), async () => saveLocal(readLocal().filter((x) => x.id !== r.id)));
      return;
    }
    const { data } = await studioWrite<{ data: { id: string } }>(API, "POST", { template_code: code, size_key: size });
    await reload();
    toast.undo(t(`ขอขนาด ${label} แล้ว จะแจ้งเมื่อพร้อมใช้`, `${label} requested. We'll tell you when it's ready`), async () => { await studioWrite(`${API}?id=${data.id}`, "DELETE"); await reload(); });
  });
  const cancel = (list: SizeRequest[]) => run(`${list[0]?.template_code}|${list[0]?.size_key}`, async () => {
    if (!list.length) return;
    const ids = list.map((r) => r.id), msg = t(`ยกเลิกคำขอ ${askLabel(list[0].size_key)} แล้ว`, `${askLabel(list[0].size_key)} request cancelled`);
    if (local) { saveLocal(readLocal().filter((r) => !ids.includes(r.id))); toast.undo(msg, async () => saveLocal([...readLocal(), ...list])); return; }
    for (const id of ids) await studioWrite(`${API}?id=${id}`, "DELETE");
    await reload();
    toast.undo(msg, async () => { for (const id of ids) await studioWrite(API, "PATCH", { id }); await reload(); });
  });
  /** กดกรอบ/เมนู: ของฉันมีแล้ว = ยกเลิกของฉัน · ไม่มี = ขอ (คนอื่นขอไว้แล้วก็ขอเพิ่มได้ จะได้รับแจ้งด้วย) */
  const toggle = (code: string, size: string) => { const mine = of(code, size).filter((r) => r.mine); void (mine.length ? cancel(mine) : add(code, size)); };
  const menu = (tpl: PsdTemplate): ContextMenuItem[] => {
    const miss = canEdit ? missingSizes(tpl) : [];
    return !miss.length ? [] : [
      { type: "section", key: "ask", label: t("ขอขนาดเพิ่ม", "Request a size") },
      ...miss.map((s): ContextMenuItem => ({ type: "check", key: `ask-${s.key}`, label: s.label, checked: of(tpl.code, s.key).some((r) => r.mine), onSelect: () => toggle(tpl.code, s.key) })),
    ];
  };
  return { rows, local, busy, canEdit, canManage, of, toggle, cancel, menu, reload };
}
