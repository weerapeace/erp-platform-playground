"use client";

/**
 * 🎨 Creative Studio รอบ 13 — Freepik เข้า Photoshop ตรง (เจ้าของเลือกข้อ 1–4 · 2026-12-05)
 *   ค้น Freepik ใน ERP (ไอคอน/สติกเกอร์ หรือ PNG พื้นใส · เติมคำให้ได้ภาพเดี่ยว) → "ส่ง PS" = เข้าคิว
 *   แผง ISG Studio ใน Photoshop ขอลิงก์ดาวน์โหลดใหม่ แล้ววางเป็นเลเยอร์ในเอกสารที่เปิดอยู่ — ERP ไม่เก็บไฟล์ (ไม่ใช้ R2)
 *   ประวัติ: สถานะ · ส่งซ้ำ · ยกเลิก · ลบลงถัง (ย้อนได้) · กู้คืน · ป้ายสิทธิ์ใช้ทุกชิ้น
 *   ใช้ใน: ป๊อปทำป้าย (แท็บหาใน Freepik) + ปุ่ม "Freepik → Photoshop" ในแท็บแบบร่าง (FreepikPsModal)
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ToneChip } from "@/components/tone-chip";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import {
  FREEPIK_KINDS, FREEPIK_SEND_MAX, LICENSE_INFO, enrichTerm, sendStatusInfo,
  type FreepikKind, type FreepikResult, type FreepikSend,
} from "@/lib/creative-studio-freepik";
import { studioWrite } from "./use-studio";
import { tr } from "@/lib/lang";

const chip = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
const btn = "inline-flex h-7 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const when = (iso: string) => new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const checker = "bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:16px_16px]";

export function FreepikPs({ projectId, initialTerm = "", phone = false }: { projectId: string; initialTerm?: string; phone?: boolean }) {
  const t = useT();
  const toast = useToast();
  const [gate, setGate] = useState<{ available: boolean; reason: string | null } | null>(null);
  const [term, setTerm] = useState(initialTerm);
  const [kind, setKind] = useState<FreepikKind>("icon");
  const [hits, setHits] = useState<FreepikResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sends, setSends] = useState<FreepikSend[] | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);

  useEffect(() => {
    apiFetch("/api/studio/freepik").then((r) => r.json()).then((j) => setGate(j.data ?? { available: false, reason: null })).catch(() => setGate({ available: false, reason: null }));
  }, []);
  const loadSends = useCallback(async () => {
    setSendErr(null);
    try {
      const r = await apiFetch(`/api/studio/freepik/sends?project=${projectId}${trash ? "&trash=1" : ""}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("โหลดประวัติไม่สำเร็จ", "Couldn't load history"));
      setSends(j.data as FreepikSend[]);
    } catch (e) { setSendErr((e as Error).message); setSends([]); }
  }, [projectId, trash, t]);
  useEffect(() => { void loadSends(); }, [loadSends]);
  // คิวที่ยังรอ → เช็กสถานะทุก 15 วินาที (เห็นตอนแผงวางเสร็จ)
  useEffect(() => {
    if (trash || !sends?.some((s) => s.status === "queued" || s.status === "placing")) return;
    const h = setInterval(() => void loadSends(), 15000);
    return () => clearInterval(h);
  }, [sends, trash, loadSends]);

  const search = async () => {
    if (!term.trim()) { toast.info(t("พิมพ์คำที่จะค้นก่อน", "Type something to search")); return; }
    setBusy("search");
    try {
      const r = await apiFetch(`/api/studio/freepik?term=${encodeURIComponent(term.trim())}&kind=${kind}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("ค้นไม่สำเร็จ", "Search failed"));
      setHits((j.data.hits ?? []) as FreepikResult[]);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  const send = async (items: FreepikResult[]) => {
    setBusy(items.length === 1 ? items[0].id : "many");
    try {
      const j = await studioWrite<{ data: FreepikSend[] }>("/api/studio/freepik/sends", "POST", { project_id: projectId, items: items.slice(0, FREEPIK_SEND_MAX) });
      if (!trash) setSends((s) => [...j.data, ...(s ?? [])]);
      const ids = j.data.map((x) => x.id);
      toast.undo(t(`ส่ง ${ids.length} ชิ้นเข้า Photoshop แล้ว — เปิดแผง ISG Studio แล้วกด "วาง"`, `Sent ${ids.length} to Photoshop — open the ISG Studio panel and press "Place"`), async () => {
        for (const id of ids) await studioWrite(`/api/studio/freepik/sends/${id}`, "PATCH", { action: "cancel" }).catch(() => null);
        void loadSends();
      });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  const act = async (s: FreepikSend, action: "cancel" | "requeue" | "restore") => {
    setBusy(s.id);
    try {
      await studioWrite(`/api/studio/freepik/sends/${s.id}`, "PATCH", { action });
      await loadSends();
      if (action === "cancel") toast.undo(t("ยกเลิกแล้ว", "Cancelled"), async () => { await studioWrite(`/api/studio/freepik/sends/${s.id}`, "PATCH", { action: "requeue" }); void loadSends(); });
      else toast.success(action === "requeue" ? t("ส่งเข้าคิวอีกครั้งแล้ว", "Queued again") : t("กู้คืนแล้ว", "Restored"));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const del = async (s: FreepikSend) => {
    setBusy(s.id);
    try {
      await studioWrite(`/api/studio/freepik/sends/${s.id}`, "DELETE");
      setSends((l) => (l ?? []).filter((x) => x.id !== s.id));
      toast.undo(t("ย้ายไปถังขยะแล้ว", "Moved to trash"), async () => { await studioWrite(`/api/studio/freepik/sends/${s.id}`, "PATCH", { action: "restore" }); void loadSends(); });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  const lic = (l: FreepikResult["license"]) => <ToneChip tone={LICENSE_INFO[l].tone} title={t(LICENSE_INFO[l].hint, LICENSE_INFO[l].hint_en)}>{t(LICENSE_INFO[l].th, LICENSE_INFO[l].en)}</ToneChip>;
  const enriched = term.trim() ? enrichTerm(term, kind) : "";

  return (
    <div className={`grid gap-3 text-[13px] ${phone ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_260px]"}`}>
      <section className="space-y-2">
        {gate && !gate.available && <p className="rounded-lg bg-amber-50 p-2 text-[12px] text-amber-800">{gate.reason || t("ยังไม่ได้เชื่อม Freepik API", "Freepik API isn't connected yet")}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          <input value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void search(); }} maxLength={100}
            placeholder={t("เช่น star, ribbon, sale tag", "e.g. star, ribbon, sale tag")} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-[13px]" />
          <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-800 px-3 text-[12px] text-white disabled:opacity-50" disabled={!gate?.available || busy === "search"} onClick={() => void search()}>
            <Icon name="search" /> {busy === "search" ? t("กำลังค้น…", "Searching…") : t("ค้น Freepik", "Search Freepik")}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {FREEPIK_KINDS.map((k) => <button key={k.key} type="button" className={chip(kind === k.key)} onClick={() => { setKind(k.key); setHits(null); }}>{t(k.th, k.en)}</button>)}
          {enriched && enriched !== term.trim() && <span className="text-[11px] text-slate-400">{t(`ค้นจริง: "${enriched}" · กรองเฉพาะภาพเดี่ยวพื้นใส`, `Searching: "${enriched}" · single transparent images only`)}</span>}
        </div>
        {hits === null ? <p className="text-[12px] text-slate-400">{t("ค้นแล้วกด \"ส่ง PS\" — ไฟล์ไปอยู่ใน Photoshop/PSD เลย ไม่เก็บในระบบ · คำอังกฤษเจอง่ายกว่า", "Search, then press \"Send to PS\" — files go straight into Photoshop/PSD, not stored in the ERP · English words work best")}</p>
          : !hits.length ? <EmptyState icon={<Icon name="search" />} title={t("ไม่เจอ", "Nothing found")} hint={t("ลองคำอื่น หรือสลับชนิด", "Try other words or switch type")} />
          : <>
            <div className={`grid gap-2 ${phone ? "grid-cols-2" : "grid-cols-3 sm:grid-cols-4"}`}>
              {hits.map((h) => (
                <div key={h.id} className="rounded-lg border border-slate-200 p-1.5">
                  <div className={`aspect-square overflow-hidden rounded ${checker}`}><img src={h.thumb} alt={h.title} className="h-full w-full object-contain" loading="lazy" /></div>
                  <div className="mt-1 truncate text-[11px] text-slate-600" title={h.title}>{h.title || `#${h.id}`}</div>
                  <div className="mt-0.5 flex items-center justify-between gap-1">
                    {lic(h.license)}
                    <button type="button" className={btn} disabled={!!busy} onClick={() => void send([h])}><Icon name="send" /> {busy === h.id ? "…" : t("ส่ง PS", "To PS")}</button>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">{t("ไฟล์ฟรีของ Freepik ต้องใส่เครดิตผู้สร้างเมื่อเอาไปใช้ · ดาวน์โหลดคิดค่าใช้จ่ายตอนแผงวาง (log ที่ศูนย์ AI)", "Free Freepik files need author credit · downloads are counted when the panel places them (AI Center log)")}</p>
          </>}
      </section>

      <section className="rounded-xl border border-slate-200 p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-medium text-slate-700"><Icon name="send" /> {trash ? t("ถังขยะ", "Trash") : t("ส่งเข้า Photoshop", "Sent to Photoshop")}</span>
          <span className="flex gap-2 text-[11px]">
            <button type="button" className="text-slate-500 underline" onClick={() => void loadSends()}>{t("โหลดใหม่", "Reload")}</button>
            <button type="button" className="text-slate-500 underline" onClick={() => setTrash((v) => !v)}>{trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>
          </span>
        </div>
        {sends === null ? <LoadingState /> : sendErr ? <ErrorState title={t("โหลดไม่สำเร็จ", "Couldn't load")} hint={sendErr} onRetry={() => void loadSends()} />
          : !sends.length ? <p className="py-4 text-center text-[12px] text-slate-400">{trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่ได้ส่งชิ้นไหน", "Nothing sent yet")}</p>
          : <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {sends.map((s) => {
              const st = sendStatusInfo(s.status);
              return (
                <div key={s.id} className="flex gap-2 rounded-lg border border-slate-100 p-1.5">
                  <div className={`h-10 w-10 shrink-0 overflow-hidden rounded ${checker}`}>{s.thumb_url && <img src={s.thumb_url} alt="" className="h-full w-full object-contain" loading="lazy" />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px]" title={s.title}>{s.title || `Freepik #${s.freepik_id}`}</div>
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                      <ToneChip tone={st.tone}>{t(st.th, st.en)}</ToneChip>{lic(s.license)}
                      <span>{when(s.created_at)}{s.requested_by_name ? ` · ${s.requested_by_name}` : ""}</span>
                    </div>
                    {s.error && <div className="text-[11px] text-rose-600">{s.error}</div>}
                    <div className="mt-0.5 flex flex-wrap gap-2 text-[11px]">
                      {trash ? <button type="button" className="text-violet-700 underline" disabled={busy === s.id} onClick={() => void act(s, "restore")}>{t("กู้คืน", "Restore")}</button> : <>
                        {(s.status === "queued" || s.status === "placing" || s.status === "failed") && <button type="button" className="text-slate-600 underline" disabled={busy === s.id} onClick={() => void act(s, "cancel")}>{t("ยกเลิก", "Cancel")}</button>}
                        {(s.status === "failed" || s.status === "cancelled" || s.status === "done") && <button type="button" className="text-violet-700 underline" disabled={busy === s.id} onClick={() => void act(s, "requeue")}>{t("ส่งซ้ำ", "Send again")}</button>}
                        {s.page_url && <a href={s.page_url} target="_blank" rel="noopener noreferrer" className="text-slate-500 underline">{t("หน้า Freepik", "Freepik page")}</a>}
                        <button type="button" className="text-rose-600 underline" disabled={busy === s.id} onClick={() => void del(s)}>{t("ลบ", "Delete")}</button>
                      </>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>}
        <p className="mt-2 text-[11px] text-slate-400">{t("ERP เก็บแค่ ID · ชื่อ · สถานะ · สิทธิ์ใช้ แผงดาวน์โหลดลงเครื่องแล้ววางเป็นเลเยอร์ในงานที่เปิดอยู่ (ต้องใช้แผง ISG Studio 1.2 ขึ้นไป)", "The ERP keeps only ID, name, status and licence — the panel downloads and places it as a layer (ISG Studio panel 1.2+)")}</p>
      </section>
    </div>
  );
}

export function FreepikPsModal({ open, onClose, projectId, phone }: { open: boolean; onClose: () => void; projectId: string; phone: boolean }) {
  const t = useT();
  return (
    <ERPModal open={open} onClose={onClose} size="xl" title={t("Freepik → Photoshop", "Freepik → Photoshop")}
      description={t("ค้นชิ้นตกแต่งจาก Freepik แล้วส่งเข้า Photoshop ตรง — ไฟล์อยู่ในเครื่อง/PSD ไม่เก็บในระบบ", "Find decorations on Freepik and send them straight into Photoshop — files stay on the computer/PSD, not in the ERP")}>
      <FreepikPs projectId={projectId} phone={phone} />
    </ERPModal>
  );
}
