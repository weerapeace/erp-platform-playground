"use client";

/**
 * 🚚 ป๊อป "พร้อมส่ง" (นัดส่ง) — ของกลาง · 2026-11-30 (เจ้าของเลือก widget แบบ A + ข้อ 1–5)
 *   ใช้ใน: ศูนย์ออเดอร์ /master/platform-orders (ปุ่มในแถบเลือกหลายใบ + เมนู ⋮ ของแถว)
 *   1) ถามตัวเลือกต่อร้าน (GET /api/platform-orders/arrange) → แยกตามร้าน: นัดรับถึงร้าน (ที่อยู่ + วันรับ) / ไปส่งเองที่จุดรับ
 *      ค่าเริ่ม = ที่จำไว้ในเครื่องนี้ต่อร้าน (ข้อ 1) → ที่อยู่รับของร้าน + รอบที่ร้านแนะนำ
 *   2) ยืนยัน (⚠️ ย้อนจากระบบไม่ได้) · เกิน 20 ใบต้องพิมพ์ "พร้อมส่ง" · ส่งทีละ 10 ใบ (POST) แสดงความคืบหน้า
 *   3) ผล: สำเร็จกี่ใบ · ใบที่พลาด + เหตุผล + ลองใหม่เฉพาะใบที่พลาด · "พิมพ์ใบปะหน้าต่อเลย" เปิดหน้าพิมพ์ใบจริงให้ (หน้าต่างเปิดตอนกดยืนยัน — เบราว์เซอร์ไม่กัน)
 *   ออเดอร์จากเมล / ยกเลิก / นัดแล้ว / ร้านที่ยังไม่เปิด = แยกออกพร้อมเหตุผล ไม่ส่งไปร้าน
 *   กติกา = lib/ship-arrange · คู่มือ docs/ship-arrange.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  ARRANGE_BATCH, ARRANGE_CONFIRM_WORD, labelPrintUrl, ARRANGE_METHOD_LABEL, ARRANGE_PREF_KEY, ARRANGE_SOURCES, ARRANGE_TYPE_CONFIRM_AT, defaultChoice,
  type ArrangeBlocked, type ArrangeChoice, type ArrangeGroup, type ArrangeMethod, type ArrangeResult,
} from "@/lib/ship-arrange";

const PRINT_KEY = "ship-arrange.print-after";
const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* เก็บไม่ได้ = ข้าม */ } };
type Prefs = Record<string, Partial<ArrangeChoice>>;
const readPrefs = (): Prefs => { try { const v = JSON.parse(safeGet(ARRANGE_PREF_KEY) ?? "{}"); return v && typeof v === "object" ? v as Prefs : {}; } catch { return {}; } };

export function ArrangeModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone?: (okIds: string[]) => void }) {
  const toast = useToast();
  const [groups, setGroups] = useState<ArrangeGroup[] | null>(null);
  const [blocked, setBlocked] = useState<ArrangeBlocked[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, ArrangeChoice>>({});
  const [printAfter, setPrintAfter] = useState(() => (typeof window !== "undefined" ? safeGet(PRINT_KEY) !== "0" : true));
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<ArrangeResult[] | null>(null);
  const [doneOk, setDoneOk] = useState<ArrangeResult[]>([]);   // ใบที่สำเร็จจากรอบก่อน (กด "ลองใหม่เฉพาะใบที่พลาด")
  const printWin = useRef<Window | null>(null);

  const load = useCallback(async (list: string[]) => {
    setGroups(null); setErr(null);
    try {
      const j = await apiFetch(`/api/platform-orders/arrange?ids=${encodeURIComponent(list.join(","))}`).then((r) => r.json());
      if (j.error) { setErr(j.error); return; }
      const gs = (j.groups ?? []) as ArrangeGroup[];
      const prefs = readPrefs();
      setGroups(gs); setBlocked((j.blocked ?? []) as ArrangeBlocked[]);
      setChoices(Object.fromEntries(gs.map((g) => [g.key, defaultChoice(g, prefs[g.key])]).filter(([, c]) => !!c)) as Record<string, ArrangeChoice>);
    } catch { setErr("ถามตัวเลือกการส่งไม่สำเร็จ — ลองใหม่"); }
  }, []);
  useEffect(() => { void load(ids); }, [ids, load]);

  const ready = useMemo(() => (groups ?? []).filter((g) => !g.error && choices[g.key]), [groups, choices]);
  const readyIds = useMemo(() => ready.flatMap((g) => g.order_ids), [ready]);
  const needType = readyIds.length > ARRANGE_TYPE_CONFIRM_AT;
  const allDemo = ready.length > 0 && ready.every((g) => g.demo);
  const setChoice = (key: string, patch: Partial<ArrangeChoice>) => setChoices((c) => ({ ...c, [key]: { ...c[key], ...patch } as ArrangeChoice }));
  const setMethod = (g: ArrangeGroup, m: ArrangeMethod) => setChoices((c) => ({ ...c, [g.key]: defaultChoice(g, { ...readPrefs()[g.key], method: m }) ?? c[g.key] }));

  const run = async (list: string[]) => {
    setConfirming(false);
    // เปิดหน้าต่างพิมพ์ไว้ก่อน (ตอนผู้ใช้กด) แล้วค่อยพาไปหน้าใบปะหน้าเมื่อเสร็จ — เปิดทีหลังเบราว์เซอร์จะกัน
    printWin.current = printAfter && !allDemo ? window.open("about:blank", "_blank") : null;
    const prefs = readPrefs();
    for (const g of ready) { const c = choices[g.key]; prefs[g.key] = { method: c.method, address_id: c.address_id, branch_id: c.branch_id }; }
    safeSet(ARRANGE_PREF_KEY, JSON.stringify(prefs));
    setBusy({ done: 0, total: list.length });
    const out: ArrangeResult[] = [];
    for (let i = 0; i < list.length; i += ARRANGE_BATCH) {
      const part = list.slice(i, i + ARRANGE_BATCH);
      try {
        const j = await apiFetch("/api/platform-orders/arrange", { method: "POST", body: JSON.stringify({ ids: part, choices, confirm: true }) }).then((r) => r.json());
        if (j.error) part.forEach((id) => out.push({ id, order_no: null, ok: false, reason: j.error }));
        else out.push(...((j.results ?? []) as ArrangeResult[]));
      } catch { part.forEach((id) => out.push({ id, order_no: null, ok: false, reason: "เชื่อมต่อไม่สำเร็จ — ลองใหม่" })); }
      setBusy({ done: Math.min(list.length, i + part.length), total: list.length });
    }
    setBusy(null);
    const merged = [...doneOk.filter((r) => !list.includes(r.id)), ...out];
    setResults(merged);
    const okIds = merged.filter((r) => r.ok).map((r) => r.id);
    const w = printWin.current; printWin.current = null;
    if (w) { if (okIds.length) w.location.href = labelPrintUrl(okIds); else w.close(); }
    if (okIds.length) { toast.success(`${allDemo ? "(ทดลอง) " : ""}พร้อมส่งแล้ว ${okIds.length} ใบ`); onDone?.(okIds); }
  };

  const okRows = (results ?? []).filter((r) => r.ok);
  const badRows = (results ?? []).filter((r) => !r.ok);
  const noByOrder = (id: string) => badRows.find((r) => r.id === id)?.order_no ?? id.slice(0, 8);
  const canConfirm = readyIds.length > 0 && !busy && (!needType || typed.trim() === ARRANGE_CONFIRM_WORD);

  return (
    <ERPModal open onClose={busy ? () => {} : onClose} closeOnBackdrop={false} title={results ? "ผลพร้อมส่ง" : `พร้อมส่ง ${ids.length} ออเดอร์`} size="lg" defaultExpanded={false} storageKey="ship-arrange"
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {results ? (
            <>
              {okRows.length > 0 && <a href={labelPrintUrl(okRows.map((r) => r.id))} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"><Icon value="i:printer" />พิมพ์ใบปะหน้า {okRows.length} ใบ</a>}
              {badRows.length > 0 && <button type="button" onClick={() => { const list = badRows.map((r) => r.id); setDoneOk(okRows); setResults(null); void load(list); }} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50">ลองใหม่เฉพาะใบที่พลาด</button>}
              <div className="flex-1" />
              <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ปิด</button>
            </>
          ) : (
            <>
              <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={printAfter} onChange={(e) => { setPrintAfter(e.target.checked); safeSet(PRINT_KEY, e.target.checked ? "1" : "0"); }} />พิมพ์ใบปะหน้าต่อเลย</label>
              <div className="flex-1" />
              <button type="button" onClick={onClose} disabled={!!busy} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
              <button type="button" onClick={() => setConfirming(true)} disabled={!canConfirm} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
                <Icon value="i:truck-delivery" />{busy ? `กำลังนัดส่ง ${busy.done}/${busy.total}…` : `ยืนยันพร้อมส่ง ${readyIds.length} ใบ`}
              </button>
            </>
          )}
        </div>
      }>
      <div className="space-y-3 text-sm">
        {err && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{err}</p>}
        {!groups && !err && <p className="py-8 text-center text-slate-400">กำลังถามวิธีส่งจากร้าน…</p>}

        {results ? (
          <div className="space-y-2">
            {okRows.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">
                <Icon value="i:circle-check" className="mr-1.5" />{allDemo ? "(ทดลอง ไม่ได้ส่งขึ้นร้าน) " : ""}นัดส่งแล้ว {okRows.length} ใบ
                {okRows.some((r) => !r.tracking_no) && <span className="mt-1 block text-xs text-emerald-700">บางใบร้านยังไม่ออกเลขพัสดุ — ปกติได้ภายใน 1–2 นาที หน้าพิมพ์ใบปะหน้าลองใหม่ได้</span>}
              </div>
            )}
            {badRows.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-white px-4 py-3">
                <p className="font-medium text-rose-700">ไม่สำเร็จ {badRows.length} ใบ</p>
                <ul className="mt-1 divide-y divide-slate-100">{badRows.map((r) => <li key={r.id} className="flex flex-col gap-0.5 py-1.5 sm:flex-row sm:gap-3"><span className="shrink-0 font-mono text-xs text-slate-800 sm:w-36">{noByOrder(r.id)}</span><span className="text-xs text-slate-600">{r.reason}</span></li>)}</ul>
              </div>
            )}
          </div>
        ) : groups && (
          <>
            {allDemo ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon value="i:flask" className="mr-1" />โหมดทดลอง — ลองกดได้ ไม่ส่งอะไรขึ้นร้าน</p>
              : readyIds.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon value="i:alert-triangle" className="mr-1" />กดยืนยันแล้วร้านแจ้งขนส่งทันที — <b>ย้อนจากระบบไม่ได้</b> (ยกเลิกได้ที่ Seller Centre เท่านั้น) · ไม่ตัดสต๊อก</p>}

            {groups.map((g) => {
              const c = choices[g.key];
              const pk = g.methods.pickup, dr = g.methods.dropoff;
              return (
                <div key={g.key} className="rounded-xl border border-slate-200 p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{g.name}</span>
                    {g.shop && <span className="text-xs text-slate-500">{g.shop}</span>}
                    <span className="rounded-md bg-slate-100 px-1.5 text-xs text-slate-600">{g.order_ids.length} ใบ</span>
                  </div>
                  {g.note && !g.error && <p className="mb-2 text-[11px] text-slate-500"><Icon value="i:info-circle" className="mr-1" />{g.note}</p>}
                  {g.error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{g.error} {ARRANGE_SOURCES[g.source] && <a href={ARRANGE_SOURCES[g.source].sellerCenter} target="_blank" rel="noopener noreferrer" className="underline">เปิด Seller Centre</a>}</p> : c && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="วิธีส่ง">
                        {(["pickup", "dropoff"] as const).map((m) => {
                          const avail = m === "pickup" ? !!pk : !!dr;
                          return (
                            <button key={m} type="button" role="radio" aria-checked={c.method === m} disabled={!avail || !!busy} onClick={() => setMethod(g, m)}
                              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm disabled:opacity-40 ${c.method === m ? "border-sky-500 bg-sky-50 text-sky-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                              <Icon value={m === "pickup" ? "i:truck" : "i:building-store"} />{ARRANGE_METHOD_LABEL[m]}{!avail && <span className="text-[11px]">(ร้านนี้ไม่มี)</span>}
                            </button>
                          );
                        })}
                      </div>
                      {c.method === "pickup" && pk && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="block text-xs text-slate-500">ที่อยู่รับของ
                            {pk.addresses.length > 1
                              ? <select value={c.address_id ?? ""} onChange={(e) => setChoice(g.key, { address_id: e.target.value })} disabled={!!busy} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">{pk.addresses.map((a) => <option key={a.id} value={a.id}>{a.text}</option>)}</select>
                              : <span className="mt-1 block rounded-lg bg-slate-50 px-2 py-2 text-sm text-slate-700">{pk.addresses[0]?.text ?? "ที่อยู่รับของที่ตั้งไว้ในร้าน"}</span>}
                          </label>
                          <label className="block text-xs text-slate-500">วันรับ
                            <select value={c.date ?? ""} onChange={(e) => setChoice(g.key, { date: e.target.value })} disabled={!!busy} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">
                              <option value="">{pk.dates.length ? "รอบที่ร้านแนะนำ (เร็วสุด)" : "ร้านเลือกรอบให้เอง"}</option>
                              {pk.dates.map((d) => <option key={d.date} value={d.date}>{d.label}{d.recommended ? " · แนะนำ" : ""}</option>)}
                            </select>
                          </label>
                          <p className="text-[11px] text-slate-400 sm:col-span-2">ขนส่งแต่ละเจ้ามีรอบต่างกัน — ระบบเลือกรอบในวันที่เลือกให้แต่ละใบเอง · จำวิธีส่งของร้านนี้ไว้ในเครื่องนี้</p>
                        </div>
                      )}
                      {c.method === "dropoff" && dr && (dr.branches.length
                        ? <label className="block text-xs text-slate-500">จุดรับพัสดุ<select value={c.branch_id ?? ""} onChange={(e) => setChoice(g.key, { branch_id: e.target.value })} disabled={!!busy} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">{dr.branches.map((b) => <option key={b.id} value={b.id}>{b.text}</option>)}</select></label>
                        : <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">นำพัสดุไปส่งที่จุดรับของขนส่งเจ้านั้นได้เลย (ดูชื่อขนส่งบนใบปะหน้า)</p>)}
                    </div>
                  )}
                </div>
              );
            })}

            {blocked.length > 0 && (
              <details className="rounded-xl border border-slate-200 px-3 py-2" open={!groups.length}>
                <summary className="cursor-pointer text-slate-700">ข้าม {blocked.length} ใบ (กดพร้อมส่งไม่ได้)</summary>
                <ul className="mt-1 divide-y divide-slate-100">{blocked.map((b) => <li key={b.id} className="flex flex-col gap-0.5 py-1.5 sm:flex-row sm:gap-3"><span className="shrink-0 font-mono text-xs text-slate-800 sm:w-36">{b.order_no ?? b.id.slice(0, 8)}</span><span className="text-xs text-slate-600">{b.reason}</span></li>)}</ul>
              </details>
            )}

            {needType && (
              <label className="block rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">เลือกไว้ {readyIds.length} ใบ (เกิน {ARRANGE_TYPE_CONFIRM_AT}) — พิมพ์คำว่า <b>{ARRANGE_CONFIRM_WORD}</b> เพื่อยืนยัน
                <input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-amber-300 bg-white px-2 text-sm text-slate-800" placeholder={ARRANGE_CONFIRM_WORD} />
              </label>
            )}
          </>
        )}
      </div>
      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={() => void run(readyIds)} variant={allDemo ? "default" : "danger"}
        title={`ยืนยันพร้อมส่ง ${readyIds.length} ใบ?`}
        message={<>
          {ready.map((g) => <span key={g.key} className="block">{g.name} {g.order_ids.length} ใบ · {ARRANGE_METHOD_LABEL[choices[g.key].method]}{choices[g.key].method === "pickup" ? ` · ${g.methods.pickup?.dates.find((d) => d.date === choices[g.key].date)?.label ?? "รอบที่ร้านแนะนำ"}` : ""}</span>)}
          <span className="mt-1 block">{allDemo ? "โหมดทดลอง ไม่ส่งอะไรขึ้นร้าน" : "ร้านจะแจ้งขนส่งทันที ย้อนจากระบบไม่ได้"}</span>
        </>}
        confirmText="ยืนยันพร้อมส่ง" cancelText="กลับไปแก้" />
    </ERPModal>
  );
}
