"use client";
/**
 * 🖼 ผูกชุดปกกับโปรจริง (ข้อ 5.7) — เลือกโปรของร้าน (ศูนย์โปรโมชัน) → ใช้วันเริ่ม/จบเดียวกัน · โปรปิด/เลื่อนวัน = เตือน
 *   ลิงก์เก็บในโน้ตชุด "promo:<platform|kind|promo_id>" (ตัวเดียวกับปุ่ม "ทำปกโปร" ในหน้าโปรโมชัน · ไม่เพิ่มคอลัมน์)
 *   แก้ได้ (เปลี่ยนโปร) · เลิกผูกได้ (ย้อนกลับด้วยปุ่มในแจ้งผล) · ทุกครั้งลงประวัติผ่าน PATCH ชุดเดิม
 */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { PLATFORM_LABEL, setPromoLink, thTime, type PromoPlatform } from "@/lib/promo-cover";
import { listLinkablePromos, patchCampaign, type Full, type LinkablePromo } from "./api";
import { Pill } from "./parts";

const btnSm = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const pfName = (p: string) => PLATFORM_LABEL[p as PromoPlatform] ?? p;
const range = (a: string | null, b: string | null) => `${a ? thTime(a) : "ไม่ระบุ"} → ${b ? thTime(b) : "ไม่ระบุ"}`;

/** เวลาที่จะตั้งให้ชุดปกตามโปร — ชุดกำลังใช้ เปลี่ยนได้แค่เวลาจบ */
function datesFor(status: string, p: { start_at: string | null; end_at: string | null }): Record<string, unknown> {
  if (status === "live") return p.end_at ? { ends_at: p.end_at } : {};
  return { ...(p.start_at ? { starts_at: p.start_at } : {}), ...(p.end_at ? { ends_at: p.end_at } : {}) };
}

export function PromoLinkBox({ full, canEdit, onChanged }: { full: Full; canEdit: boolean; onChanged: (f: Full) => void }) {
  const toast = useToast();
  const c = full.campaign;
  const linked = full.linked ?? null;
  const open = c.status !== "ended" && c.status !== "cancelled" && !c.deleted_at;
  const can = canEdit && open;
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(false);
  if (!linked && !can) return null;

  const run = async (body: Record<string, unknown>, ok: string, undo?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const f = await patchCampaign(c.id, body);
      onChanged(f);
      if (undo) toast.undo(ok, async () => { try { onChanged(await patchCampaign(c.id, undo)); } catch (e) { toast.error((e as Error).message); } });
      else toast.success(ok);
      if ((f as { back_to_draft?: boolean }).back_to_draft) toast.warning("เวลาเริ่มเปลี่ยน → ชุดกลับเป็นร่าง ต้องกดตรวจก่อน/หลัง แล้วยืนยันใหม่");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const before = { note: c.note, ...(c.status === "live" ? { ends_at: c.ends_at } : { starts_at: c.starts_at, ends_at: c.ends_at }) };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm text-slate-800">
          <p><Icon name="link" size={14} className="mr-1 inline text-slate-500" /><span className="font-medium">ผูกกับโปรจริง:</span>{" "}
            {!linked ? <span className="text-slate-500">ยังไม่ได้ผูก</span>
              : linked.promo ? <>{linked.promo.title} <Pill tone="neutral">{pfName(linked.promo.platform)}</Pill></>
              : <span className="text-amber-700">ไม่พบโปรที่ผูกไว้</span>}
          </p>
          {linked?.promo && <p className="mt-0.5 text-[12px] text-slate-500">ช่วงโปร {range(linked.promo.start_at, linked.promo.end_at)}</p>}
        </div>
        {can && (
          <div className="flex flex-wrap gap-1.5">
            {linked?.promo && linked.warnings.length > 0 && (
              <button type="button" className={btnSm} disabled={busy} onClick={() => void run(datesFor(c.status, linked.promo!), "ปรับเวลาตามโปรแล้ว", before)}><Icon name="calendar" /> ใช้วันของโปร</button>
            )}
            <button type="button" className={btnSm} disabled={busy} onClick={() => setPick(true)}><Icon name={linked ? "edit" : "link"} /> {linked ? "เปลี่ยนโปร" : "เลือกโปร"}</button>
            {linked && <button type="button" className={btnSm} disabled={busy} onClick={() => void run({ note: setPromoLink(c.note, null) }, "เลิกผูกโปรแล้ว", { note: c.note })}><Icon name="cancel" /> เลิกผูก</button>}
          </div>
        )}
      </div>
      {linked?.warnings.map((w) => <p key={w} className="mt-1.5 flex items-start gap-1 text-[12px] text-amber-700"><Icon name="warning" size={13} className="mt-0.5 shrink-0" />{w}</p>)}
      {!linked && can && <p className="mt-1 text-[11px] text-slate-500">ผูกแล้ว ชุดปกจะใช้วันเริ่ม/จบเดียวกับโปร · ถ้าโปรถูกปิดหรือเลื่อนวัน ระบบจะเตือนที่นี่</p>}
      {pick && <PromoPickModal status={c.status} current={linked?.key ?? null} onClose={() => setPick(false)}
        onPick={(p, withDates) => { setPick(false); void run({ note: setPromoLink(c.note, p.key), ...(withDates ? datesFor(c.status, p) : {}) }, `ผูกกับ "${p.title}" แล้ว`, before); }} />}
    </div>
  );
}

function PromoPickModal({ status, current, onClose, onPick }: { status: string; current: string | null; onClose: () => void; onPick: (p: LinkablePromo, withDates: boolean) => void }) {
  const [rows, setRows] = useState<LinkablePromo[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pf, setPf] = useState("");
  const [withDates, setWithDates] = useState(true);
  const load = () => { setErr(null); setRows(null); listLinkablePromos().then(setRows).catch((e) => setErr((e as Error).message)); };
  useEffect(load, []);
  const pfs = useMemo(() => [...new Set((rows ?? []).map((r) => r.platform))], [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (!pf || r.platform === pf) && (!s || r.title.toLowerCase().includes(s)));
  }, [rows, q, pf]);
  return (
    <ERPModal open onClose={onClose} size="md" title="เลือกโปรจริงที่จะผูก" description="โปรของร้านที่เปิดใช้ ที่ยังไม่จบ (จากศูนย์โปรโมชัน)" defaultExpanded={false} storageKey="promo-cover-link-pick">
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อโปร…" className="h-9 min-w-[10rem] flex-1 rounded-lg border border-slate-300 px-3 text-sm" aria-label="ค้นชื่อโปร" />
          <select value={pf} onChange={(e) => setPf(e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" aria-label="ร้าน">
            <option value="">ทุกร้าน</option>
            {pfs.map((p) => <option key={p} value={p}>{pfName(p)}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-slate-700">
          <input type="checkbox" checked={withDates} onChange={(e) => setWithDates(e.target.checked)} />
          {status === "live" ? "ตั้งเวลาจบตามโปรด้วย (ชุดกำลังใช้ เปลี่ยนเวลาเริ่มไม่ได้)" : "ตั้งเวลาเริ่ม/จบตามโปรด้วย"}
        </label>
        {err ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-700">{err} <button type="button" className="ml-2 underline" onClick={load}>ลองใหม่</button></div>
        ) : !rows ? (
          <div className="space-y-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div>
        ) : !shown.length ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-[13px] text-slate-500">{rows.length ? "ไม่พบโปรที่ตรงคำค้น" : "ยังไม่มีโปรที่ยังไม่จบในร้านที่เปิดใช้"}</p>
        ) : (
          <ul className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {shown.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => onPick(p, withDates)} className={`flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-sky-50 ${p.key === current ? "bg-sky-50" : ""}`}>
                  <Pill tone="neutral" className="mt-0.5">{pfName(p.platform)}</Pill>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-slate-800">{p.title}{p.key === current && <span className="ml-1 text-[11px] text-sky-700">(ผูกอยู่)</span>}</span>
                    <span className="block text-[11px] text-slate-500">{range(p.start_at, p.end_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ERPModal>
  );
}
