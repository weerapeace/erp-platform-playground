"use client";
/**
 * 📥 แท็บ "รอสร้าง" ของป๊อปเส้นทางงาน — การ์ดจากกฎ "สร้างเอกสาร (รอยืนยัน)" (รอบ 2 · 2026-12-12)
 *   สร้างจริง ↗ = เปิดหน้าสร้างปกติที่กรอกค่าจากใบต้นทางไว้ (แท็บใหม่) → บันทึกแล้วกด "เสร็จแล้ว"
 *   ไม่สร้าง = ทิ้งการ์ด (ย้อนกลับได้จากแจ้งผล + กู้คืนในรายการล่าสุด) · ทุกการกดลง audit log ฝั่ง API
 *   การ์ดเปลี่ยนสถานะ (c.move จากกฎเส้นทางงาน · c.chain จากหน้า /master/automation): ยืนยัน = ประตูสถานะเดิม ด้วยสิทธิ์ของคนกด
 *   การ์ดการกระทำอื่น (c.cact · แจ้งเตือน/สร้างงาน/ความเห็น): ยืนยัน = POST /api/automation {op:"confirm"} ทำในนามคนกด
 *   ใช้ของกลาง: useT · Icon · useToast · apiFetch
 */
import { useCallback, useEffect, useState } from "react";
export { useFlowInboxCount } from "./inbox-count";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { FLOW_DOC_TYPES, FLOW_STATUS_MOVES, moveRequests, type FlowCard, type FlowCardState } from "@/lib/flow-steps";
import { CHAIN_DOCS, chainRequests } from "@/lib/automation-chain";

/** "ใบวางบิล BN-001: ร่าง → วางบิลแล้ว" */
function chainCardLine(c: FlowCard, t: (a: string, b: string) => string): string {
  const ch = c.chain!, D = CHAIN_DOCS[ch.doc], a = D.statuses[ch.from], b = D.statuses[ch.status];
  return t(`${D.th} ${c.source.no}: ${a?.th ?? ch.from} → ${b?.th ?? ch.status}`, `${D.en} ${c.source.no}: ${a?.en ?? ch.from} → ${b?.en ?? ch.status}`);
}
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export function FlowInbox({ onCount }: { onCount?: (n: number) => void }) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState<FlowCard[] | null>(null);
  const [recent, setRecent] = useState<FlowCard[]>([]);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const j = await apiFetch("/api/flow-map/steps/inbox").then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      setOpen(j.data.open as FlowCard[]); setRecent(j.data.recent as FlowCard[]); setErr(false);
      onCount?.((j.data.open as FlowCard[]).length);
    } catch { setErr(true); setOpen((o) => o ?? []); }
  }, [onCount]);
  useEffect(() => { void load(); }, [load]);

  const setState = async (c: FlowCard, state: FlowCardState, undoable: boolean) => {
    setBusy(c.id);
    try {
      const j = await apiFetch("/api/flow-map/steps/inbox", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, state }) }).then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      await load();
      const msg = state === "done" ? t("ทำเสร็จแล้ว", "Marked done") : state === "dismissed" ? t("ทิ้งการ์ดแล้ว", "Card dismissed") : t("กู้คืนแล้ว", "Restored");
      if (undoable) toast.undo(msg, async () => {
        const b = await apiFetch("/api/flow-map/steps/inbox", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, state: "open" }) }).then((r) => r.json()).catch(() => null);
        if (b?.ok) { toast.info(tr("ย้อนกลับแล้ว", "Undone")); void load(); }
      });
      else toast.success(msg);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(null); }
  };

  // การ์ดเปลี่ยนสถานะ: เรียกประตูสถานะเดิมของเอกสารด้วยสิทธิ์ของคนกด → สำเร็จแล้วปิดการ์ด
  const confirmMove = async (c: FlowCard) => {
    // การกระทำอื่นของกฎอัตโนมัติ (แจ้งเตือน/สร้างงาน/ความเห็น) — เซิร์ฟเวอร์ทำในนามคนกด แล้วปิดการ์ดเอง
    if (c.cact) {
      setBusy(c.id);
      try {
        const j = await apiFetch("/api/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "confirm", id: c.id }) }).then((r) => r.json());
        if (j?.error) throw new Error(j.error);
        toast.success(t("ทำแล้ว", "Done"));
        await load();
      } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำไม่สำเร็จ", "Failed")); }
      finally { setBusy(null); }
      return;
    }
    const reqs = c.chain ? chainRequests(c.chain.doc, c.chain.status, [c.source.id], tr(`อัตโนมัติจากกฎ: ${c.rule}`, `Automation rule: ${c.rule}`))
      : c.move ? moveRequests(c.move, c.source).map((q) => ({ ...q, method: "POST" as const })) : [];
    if (!reqs.length) return;
    setBusy(c.id);
    const errs: string[] = [];
    let ok = 0;
    for (const q of reqs) {
      try {
        const j = await apiFetch(q.url, { method: q.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(q.body) }).then((r) => r.json());
        if (j?.error) errs.push(String(j.error));
        else if (Array.isArray(j?.skipped) && j.skipped.length) errs.push(j.skipped.map((s: { reason?: string; error?: string }) => s.reason ?? s.error ?? "").filter(Boolean).join(" · ") || t("ข้ามบางใบ", "Some skipped"));
        else ok++;
      } catch { errs.push(t("เชื่อมต่อไม่สำเร็จ", "Network error")); }
    }
    setBusy(null);
    if (errs.length && !ok) { toast.error(errs[0]); return; }
    if (errs.length) toast.error(t(`สำเร็จบางส่วน: ${errs[0]}`, `Partly done: ${errs[0]}`));
    await setState(c, "done", false);
  };

  const typeChip = (c: FlowCard) => (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">{(c.chain || c.cact) ? t("อัตโนมัติ", "Automation") : c.move ? t("เปลี่ยนสถานะ", "Status") : t(FLOW_DOC_TYPES[c.type].th, FLOW_DOC_TYPES[c.type].en)}</span>
  );

  if (open == null) return <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-20 rounded-xl bg-amber-50/60 animate-pulse" />)}</div>;
  return (
    <div className="space-y-2 text-[13px]">
      <div className="rounded-lg bg-amber-50/60 px-3 py-2 text-[12px] text-amber-900 leading-relaxed">
        {t("การ์ดจากกฎ “สร้างเอกสาร” และ “เปลี่ยนสถานะ” — ระบบไม่ทำเอง · สร้างจริง = เปิดหน้าสร้างที่กรอกค่าไว้ ตรวจแล้วบันทึกเอง แล้วกด “เสร็จแล้ว” · ยืนยัน = เปลี่ยนสถานะด้วยสิทธิ์ของคุณ",
          "Cards from “Create document” and “Change status” rules — nothing happens on its own · Create opens the pre-filled form (save, then “Done”) · Confirm changes the status with your permissions")}
      </div>
      {err && <div className="text-[12px] text-amber-700">{t("โหลดรายการไม่สำเร็จ", "Couldn't load")} · <button type="button" className="underline" onClick={() => void load()}>{t("ลองใหม่", "Retry")}</button></div>}
      {open.length === 0 && !err && (
        <div className="py-6 text-center text-slate-500">
          <Icon value="i:inbox" size={22} className="mx-auto mb-1 text-amber-400" />
          {t("ไม่มีรายการรอยืนยัน — ตั้งกฎได้ที่หน้า ระบบอัตโนมัติ หรือกล่องขั้นงาน › ตั้งค่าเพิ่ม", "Nothing to confirm — set rules on the Automation page or a step › More settings")}
        </div>
      )}
      {open.map((c) => (
        <div key={c.id} className="rounded-xl border border-amber-100 bg-white px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">{typeChip(c)}<span className="font-medium text-slate-800">{c.chain ? chainCardLine(c, t) : c.cact ? c.cact.label : c.move ? t(FLOW_STATUS_MOVES[c.move].th, FLOW_STATUS_MOVES[c.move].en) + " · " + c.source.no : t(`จาก ${c.source.no}`, `from ${c.source.no}`)}</span></div>
          <div className="mt-0.5 text-[12px] text-slate-500">{c.title} · {when(c.created_at)}{c.assignee ? ` · ${t("รอ", "for")} ${c.assignee.name}` : ""}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(c.move || c.chain || c.cact) ? (<>
              <button type="button" disabled={busy === c.id} onClick={() => void confirmMove(c)}
                className="h-8 px-3 inline-flex items-center gap-1 rounded-lg bg-amber-500 text-white text-[12.5px] hover:bg-amber-600 disabled:opacity-50"><Icon value="i:check" size={13} />{t("ยืนยัน", "Confirm")}</button>
              <a href={c.link} target="_blank" rel="noopener" className="h-8 px-3 inline-flex items-center rounded-lg border border-slate-200 text-slate-600 text-[12.5px] hover:bg-slate-50">{t("เปิดดู", "Open")} ↗</a>
            </>) : (<>
            <a href={c.link} target="_blank" rel="noopener" onClick={() => setOpened((s) => new Set(s).add(c.id))}
              className="h-8 px-3 inline-flex items-center gap-1 rounded-lg bg-amber-500 text-white text-[12.5px] hover:bg-amber-600"><Icon value="i:file-plus" size={13} />{t("สร้างจริง", "Create")} ↗</a>
            {opened.has(c.id) && (
              <button type="button" disabled={busy === c.id} onClick={() => void setState(c, "done", true)}
                className="h-8 px-3 inline-flex items-center gap-1 rounded-lg border border-emerald-300 text-emerald-700 text-[12.5px] hover:bg-emerald-50 disabled:opacity-50"><Icon value="i:check" size={13} />{t("เสร็จแล้ว", "Done")}</button>
            )}
            </>)}
            <button type="button" disabled={busy === c.id} onClick={() => void setState(c, "dismissed", true)}
              className="h-8 px-3 rounded-lg border border-slate-200 text-slate-600 text-[12.5px] hover:bg-slate-50 disabled:opacity-50">{(c.move || c.chain || c.cact) ? t("ไม่ทำ", "Dismiss") : t("ไม่สร้าง", "Dismiss")}</button>
          </div>
        </div>
      ))}
      {recent.length > 0 && (
        <details className="pt-1">
          <summary className="cursor-pointer text-[12px] text-slate-500">{t(`ล่าสุด (${recent.length}) — เก็บ 30 วัน`, `Recent (${recent.length}) — kept 30 days`)}</summary>
          <div className="mt-1.5 space-y-1">
            {recent.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600">
                {typeChip(c)}<span>{c.source.no}</span>
                <span className="text-slate-400">· {c.state === "done" ? t("เสร็จแล้ว", "done") : t("ไม่สร้าง", "dismissed")} {c.state_by ? `· ${c.state_by}` : ""} · {when(c.state_at)}</span>
                <button type="button" disabled={busy === c.id} onClick={() => void setState(c, "open", false)} className="ml-auto text-amber-700 underline disabled:opacity-50">{t("กู้คืน", "Restore")}</button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
