"use client";

/** 🗂 ดราฟต์ย่อย ฝั่งหน้าเว็บ — เปิดดราฟต์จากลิงก์ (?d=) · บันทึกเองหลังหยุดแก้ · เตือนก่อนปิดหน้าถ้ายังไม่ได้บันทึก (กติกา lib/studio-tpl-drafts.ts) */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { DraftDesk, draftKey, fitDraft, type DraftData, type SaveResult, type TplDraftRow } from "@/lib/studio-tpl-drafts";
import type { PsdTemplate } from "@/lib/studio-psd-templates";
import { studioWrite } from "../use-studio";
import type { Draft } from "./detail-parts";
import { wordsFor } from "./size-look";
import { get } from "./use-ps-templates";

const API = "/api/studio/tpl-drafts";
/** ย่อภาพบนจอเป็นรูปย่อของดราฟต์ · ยังวาดไม่เสร็จ/อ่านภาพไม่ได้ = ไม่มีรูปย่อ */
function snapshot(): string | null {
  const c = document.querySelector<HTMLCanvasElement>("canvas[data-draft-thumb]");
  if (!c || c.width < 10 || c.classList.contains("hidden")) return null;
  try {
    const k = Math.min(200 / c.width, 200 / c.height, 1), o = document.createElement("canvas"); o.width = Math.max(1, Math.round(c.width * k)); o.height = Math.max(1, Math.round(c.height * k));
    const g = o.getContext("2d"); if (!g) return null;
    g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, o.width, o.height);
    return o.toDataURL("image/jpeg", 0.7);
  } catch { return null; }
}
export const keyFor = (tpl: PsdTemplate) => (d: Draft) => draftKey(d, (w) => (tpl.sizes[0]?.pages ? w : wordsFor(tpl.sizes[0], w)));

export function useDraftCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  // โหลดจำนวนไม่ได้ = แค่ไม่มีป้ายบนการ์ด หน้ายังใช้ได้ปกติ
  const reload = useCallback(async () => { try { setCounts((await get<{ counts: Record<string, number> }>(API)).counts); } catch { /* ป้ายเฉย ๆ */ } }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { counts, reload };
}

export function useDraftRows(code: string, trash: boolean) {
  const [rows, setRows] = useState<TplDraftRow[] | null>(null), [error, setError] = useState<string | null>(null), run = useRef(0);
  const reload = useCallback(async () => {
    const me = ++run.current; setError(null);
    try { const j = await get<{ data: TplDraftRow[] }>(`${API}?code=${encodeURIComponent(code)}${trash ? "&trash=1" : ""}`); if (me === run.current) setRows(j.data); }
    catch (e) { if (me === run.current) setError((e as Error).message); }
  }, [code, trash]);
  useEffect(() => { setRows(null); void reload(); }, [reload]);
  return { rows, error, reload };
}

export const draftApi = {
  create: async (tpl: PsdTemplate, name: string, d: Draft) => (await studioWrite<{ data: TplDraftRow }>(API, "POST", { template_code: tpl.code, name, data: d, thumb: snapshot() })).data,
  copy: async (id: string, name: string) => (await studioWrite<{ data: TplDraftRow }>(API, "POST", { copy_of: id, name })).data,
  rename: (id: string, name: string) => studioWrite(`${API}/${id}`, "PATCH", { action: "rename", name }),
  restore: (id: string) => studioWrite(`${API}/${id}`, "PATCH", { action: "restore" }),
  remove: (id: string) => studioWrite(`${API}/${id}`, "DELETE"),
};

export function useDraftDesk({ tpl, draftId, blank, onMissing, onSaved }: { /** แบบที่เปิดอยู่ */ tpl: PsdTemplate | null; /** ?d= ในลิงก์ */ draftId: string | null; blank: Draft | null; onMissing: () => void; onSaved: () => void }) {
  const t = useT(), toast = useToast();
  const live = useRef({ t, toast, onMissing, onSaved }); live.current = { t, toast, onMissing, onSaved };
  const [desk] = useState(() => {
    const d: DraftDesk<Draft> = new DraftDesk<Draft>({
      save: async (o, draft, auto): Promise<SaveResult> => {
        const thumb = d.get().open?.id === o.id ? snapshot() : null;
        // ค้างเกิน 30 วินาที = ถือว่าไม่สำเร็จ จะได้ลองใหม่ (ไม่ค้างทั้งคิว)
        const res = await apiFetch(`${API}/${o.id}`, { method: "PATCH", signal: AbortSignal.timeout(30000), headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", rev: o.rev, data: draft, thumb, auto }) });
        const j = (await res.json().catch(() => ({}))) as { data?: { rev?: number }; by?: string | null };
        if (res.ok && j.data?.rev) { live.current.onSaved(); return { ok: true, rev: j.data.rev }; }
        return res.status === 409 ? { ok: false, why: "conflict", by: j.by ?? null } : res.status === 404 || res.status === 410 ? { ok: false, why: "gone" } : { ok: false, why: "error" };
      },
      onLost: (o, kept) => live.current.toast.error(kept
        ? live.current.t(`บันทึกดราฟต์ "${o.name}" ครั้งล่าสุดไม่สำเร็จ งานที่แก้ค้างอยู่ที่ตัวหลักของแบบนี้ เปิดแล้วบันทึกเป็นดราฟต์ใหม่ได้`, `The last changes to "${o.name}" weren't saved. They're kept on this design's main version; open it and save them as a new draft`)
        : live.current.t(`บันทึกดราฟต์ "${o.name}" ครั้งล่าสุดไม่สำเร็จ`, `The last changes to "${o.name}" weren't saved`)),
    });
    return d;
  });
  const snap = useSyncExternalStore(desk.subscribe, desk.get, desk.get);
  const [tries, setTries] = useState(0);

  const tplRef = useRef(tpl); tplRef.current = tpl;
  const tplId = tpl?.id ?? null;
  // ลิงก์เป็นตัวบอกว่าเปิดดราฟต์ไหน: ปุ่มย้อนของเบราว์เซอร์ รีเฟรช ส่งลิงก์ให้กัน ได้ดราฟต์เดียวกัน
  useEffect(() => {
    const x = tplRef.current, now = desk.get().open;
    if (!x || !draftId) { desk.leave(); return; }
    if (now?.id === draftId && now.tplId === x.id) return;
    desk.leave();
    let on = true;
    void (async () => {
      await desk.idle();   // เพิ่งออกจากดราฟต์นี้ ต้องรอบันทึกเสร็จก่อนค่อยโหลดกลับมา
      try {
        const r = (await get<{ data: TplDraftRow & { data: DraftData } }>(`${API}/${draftId}`)).data;
        if (!on) return;
        if (r.template_code !== x.code) throw new Error(live.current.t("ดราฟต์นี้เป็นของแบบอื่น", "This draft belongs to another design"));
        desk.show({ id: r.id, tplId: x.id, name: r.name, rev: r.rev, draft: { ...fitDraft(r.data, x), jobId: null }, keyOf: keyFor(x) });
      } catch (e) { if (on) { live.current.toast.error((e as Error).message); live.current.onMissing(); } }
    })();
    return () => { on = false; };
  }, [desk, draftId, tplId, tries]);
  useEffect(() => () => desk.leave(), [desk]);

  const open = snap.open && snap.open.tplId === tplId ? snap.open : null, main = tplId ? snap.main[tplId] ?? blank : null;
  const dirty = open ? open.keyOf(open.draft) !== open.saved : !!tpl && !!main && !!blank && keyFor(tpl)(main) !== keyFor(tpl)(blank);
  // สลับแท็บ/พับจอมือถือ = บันทึกทันที · ปิดหน้าทั้งที่ยังไม่ได้บันทึก = เบราว์เซอร์ถามก่อน
  const ask = useRef(false); ask.current = dirty;
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void desk.save(true); };
    const bye = (e: BeforeUnloadEvent) => { if (ask.current) { void desk.save(true); e.preventDefault(); } };
    document.addEventListener("visibilitychange", hide); window.addEventListener("beforeunload", bye);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("beforeunload", bye); };
  }, [desk]);

  return { desk, token: snap.token, open, draft: open ? open.draft : draftId ? null : main, dirty, /** ทิ้งที่แก้ แล้วโหลดของล่าสุด */ reload: () => { desk.leave(false); setTries((n) => n + 1); } };
}
