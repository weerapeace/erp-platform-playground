"use client";
/**
 * หน้าเล็ก "รับของเข้า" ในไลน์ — เปิดจากการ์ด "จัดการ ›" ของบอทรับของ (LIFF /a?orl=<sid>) · เจ้าของเลือก 2026-12-19
 *   รู้ว่าไลน์ใครกดจาก LIFF (ไม่ต้องล็อกอินเว็บ) · เลือกตัว / แก้จำนวน / ของเสีย / แนบรูป → บันทึก
 *   บันทึกแล้วส่งสรุปเข้ากลุ่ม "ในชื่อพนักงานเอง" (liff.sendMessages · ไม่กินโควตาบอท · ต้องเปิดสิทธิ์ chat_message.write ที่ LIFF) · ส่งไม่ได้ = โชว์ผลในหน้านี้
 *   ย้อนได้ภายในเวลาที่ตั้ง · API = /api/online-stock/line-mini · ของกลาง: liff-client · PhotoCapture · liff-parts
 *   👀 preview = ตัวเดียวกันโชว์ในหน้าตั้งค่าบอท (แท็บลองพิมพ์) · ไม่โหลด LIFF ไม่เรียก API · กดปุ่มแล้วบอกว่าเป็นพรีวิว
 *   แก้หลังบันทึก (เจ้าของเลือก 2026-12-20): เพิ่มจำนวน · ลดจำนวน (กันติดลบ) · เปลี่ยนรหัส · ย้อนทั้งใบ → สรุปส่งเข้ากลุ่มเหมือนตอนบันทึก
 *   ?fix=add|reduce|move&to=<คำค้น> = เปิดแผงแก้ไว้ให้เลย (จากคำพิมพ์ "ย้าย …" ในกลุ่ม)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { PhotoCapture } from "@/components/photo-capture";
import { Box, Skeleton } from "./liff-parts";
import { initLiffIdToken, liffParam, type LiffSdk } from "@/lib/liff-client";
import type { OrlMiniView, OrlMiniCand } from "@/lib/online-receive-line-mini";

type Gate = "not_linked" | "wait_hr" | "blocked";
type Done = { summary: string; sent: "yes" | "no" | "skip"; note?: string; undo_until: string | null; undone?: boolean };
/** โหมดพรีวิว (หน้าตั้งค่าบอท) — เปลี่ยนสถานะ = ให้ key ใหม่ */
export type OrlMiniPreview = { view: OrlMiniView | null; gate?: Gate | null; done?: Done | null };
type Fix = "add" | "reduce" | "move" | "undo";
type Bad = { reason: string; qty: number };
const API = "/api/online-stock/line-mini";

export function OrlMiniPage({ preview }: { preview?: OrlMiniPreview } = {}) {
  const t = useT();
  const pv = preview ?? null;
  const [sid] = useState(() => (pv ? "preview" : liffParam("orl")));
  const [liff, setLiff] = useState<LiffSdk | null>(null);
  const [idToken, setIdToken] = useState("");
  const [gate, setGate] = useState<Gate | null>(null);
  const [view, setView] = useState<OrlMiniView | null>(null);
  const [err, setErr] = useState("");
  const [moId, setMoId] = useState<string | null>(null);
  const [good, setGood] = useState(0);
  const [bad, setBad] = useState<Bad[]>([]);
  const [busy, setBusy] = useState("");
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState(0);
  const [authed, setAuthed] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [fix, setFix] = useState<Fix | null>(() => { if (pv) return null; const f = liffParam("fix"); return f === "add" || f === "reduce" || f === "move" ? f : null; });
  const [fixQty, setFixQty] = useState(1);
  const [moveQ, setMoveQ] = useState(() => (pv ? "" : liffParam("to")));
  const [moveList, setMoveList] = useState<OrlMiniCand[] | null>(null);
  const [moveTo, setMoveTo] = useState<OrlMiniCand | null>(null);

  const call = useCallback(async <T,>(payload: Record<string, unknown>, token = idToken): Promise<T> => {
    if (pv) throw new Error(t("พรีวิว — ปุ่มนี้ไม่บันทึกจริง", "Preview — this button doesn't save"));
    const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_token: token, sid, ...payload }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
    return j.data as T;
  }, [idToken, sid, pv, t]);

  const apply = (v: OrlMiniView, keepEdits = false) => {
    setView(v); setPhotos(v.attachments);
    if (!keepEdits) { setMoId(v.mo_id); setGood(v.good); setBad(v.bad.map((b) => ({ ...b }))); }
    if (v.step === "done" && v.undo_until) setDone((d) => d ? { ...d, undo_until: v.undo_until } : { summary: t("รายการนี้บันทึกแล้ว", "Already saved"), sent: "skip", undo_until: v.undo_until });
  };

  useEffect(() => {
    if (pv) { if (pv.view) apply(pv.view); setGate(pv.gate ?? null); if (pv.done) setDone(pv.done); setAuthed(true); return; }
    if (!sid) { setErr(t("ลิงก์ไม่ครบ — กดการ์ดในกลุ่มใหม่อีกครั้ง", "Incomplete link — tap the card again")); return; }
    // ยิงพร้อมกัน: ดูรายการ (ไม่ต้องรอไลน์) + เปิด LIFF ยืนยันตัวตน → หน้าขึ้นทันที ปุ่มบันทึกรอยืนยันเสร็จ
    let peeked = false;
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid, op: "peek" }) })
      .then((r) => r.json()).then((j) => { if (j?.data?.view) { peeked = true; setView((cur) => cur ?? j.data.view); setMoId((m) => m ?? j.data.view.mo_id); setGood((g) => g || j.data.view.good); setBad((b) => (b.length ? b : j.data.view.bad)); } })
      .catch(() => undefined);
    (async () => {
      try {
        const r = await initLiffIdToken();
        if (!r) return;   // กำลังพาไปล็อกอิน LINE
        setLiff(r.liff); setIdToken(r.idToken);
        const d = await call<{ gate: string; view?: OrlMiniView }>({ op: "load" }, r.idToken);
        if (d.gate !== "ok") setGate(d.gate as Gate); else if (d.view) { apply(d.view, peeked); setAuthed(true); }
      } catch (e) { setErr((e as Error).message); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid]);

  const cand = useMemo(() => view?.candidates.find((c) => c.mo_id === moId) ?? null, [view, moId]);
  const badQty = bad.reduce((s, b) => s + (b.qty || 0), 0);
  const over = cand ? good + badQty > cand.waiting : false;
  const hasBad = bad.some((b) => b.qty > 0);

  /** ส่งสรุปเข้ากลุ่มในชื่อพนักงาน (ฟรี) · ไม่ได้ = บอกเหตุผล */
  const postToChat = async (text: string): Promise<{ sent: "yes" | "no"; note?: string }> => {
    try {
      if (!liff?.sendMessages || !liff.isInClient?.()) return { sent: "no", note: t("เปิดนอกแอปไลน์ (เช่น ไลน์บนคอม) — ส่งสรุปเข้ากลุ่มเองไม่ได้", "Opened outside the LINE app — can't post the summary") };
      await liff.sendMessages([{ type: "text", text }]);
      return { sent: "yes" };
    } catch (e) {
      return { sent: "no", note: t(`ส่งสรุปเข้ากลุ่มไม่ได้ (${(e as Error).message ?? ""}) — ผลบันทึกแล้วตามนี้`, `Couldn't post the summary (${(e as Error).message ?? ""}) — the receipt is saved`) };
    }
  };

  const save = async (op: "o" | "c" | "k") => {
    if (!cand) { setErr(t("เลือกสินค้าก่อน", "Pick a product first")); return; }
    if (good + (op === "c" ? 0 : badQty) < 1) { setErr(t("ใส่จำนวนอย่างน้อย 1 ชิ้น", "Enter at least 1")); return; }
    setBusy(op); setErr("");
    try {
      const r = await call<{ summary: string; undo_until: string }>({ op: "save", mo_id: cand.mo_id, good, bad: op === "c" ? [] : bad, mode: op });
      const p = await postToChat(r.summary);
      setDone({ summary: r.summary, sent: p.sent, note: p.note, undo_until: r.undo_until });
      call<{ gate: string; view?: OrlMiniView }>({ op: "load" }).then((d) => { if (d.view) apply(d.view, true); }).catch(() => undefined);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  };

  /** แก้หลังบันทึก → ส่งสรุปเข้ากลุ่ม */
  const runFix = async (kind: "add" | "reduce" | "move") => {
    setBusy(kind); setErr("");
    try {
      const r = await call<{ summary: string; view: OrlMiniView }>({ op: "edit", kind, qty: kind === "move" ? undefined : fixQty, to_mo_id: moveTo?.mo_id });
      apply(r.view, true);
      const p = await postToChat(r.summary);
      setDone((d) => ({ summary: r.summary, sent: p.sent, note: p.note, undo_until: r.view.undo_until ?? d?.undo_until ?? null }));
      setFix(null); setFixQty(1); setMoveTo(null); setMoveList(null); setMoveQ("");
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  };
  const searchMove = async (q = moveQ) => {
    if (!q.trim()) { setErr(t("พิมพ์รหัสที่ถูกก่อน", "Type the correct code first")); return; }
    setBusy("s"); setErr("");
    try { const r = await call<{ list: OrlMiniCand[] }>({ op: "search", q }); setMoveList(r.list); if (r.list.length === 1) setMoveTo(r.list[0]); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  };
  useEffect(() => { if (fix === "move" && moveQ && authed && moveList === null) void searchMove(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [fix, authed]);

  const undo = async () => {
    setBusy("u"); setErr("");
    try {
      const r = await call<{ summary: string }>({ op: "undo" });
      const p = await postToChat(r.summary);
      setDone({ summary: r.summary, sent: p.sent, note: p.note, undo_until: null, undone: true });
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  };

  /** ลิงก์หมดเวลา → ขอลิงก์ใหม่ (นับเวลาใหม่ ไม่ต้องพิมพ์ในกลุ่มใหม่) */
  const renew = async () => {
    setBusy("r"); setErr("");
    try {
      await call({ op: "renew" });
      const d = await call<{ gate: string; view?: OrlMiniView }>({ op: "load" });
      if (d.view) apply(d.view);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(""); }
  };

  const upload = async (files: File[]) => {
    if (pv) { setErr(t("พรีวิว — ไม่แนบรูปจริง", "Preview — photos aren't attached")); return; }
    setUploading(true); setErr("");
    try {
      for (const f of files) {
        const fd = new FormData(); fd.append("id_token", idToken); fd.append("sid", sid); fd.append("file", f);
        const r = await fetch(API, { method: "POST", body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
        setPhotos(j.data.count);
      }
    } catch (e) { setErr((e as Error).message); }
    finally { setUploading(false); }
  };

  const shell = (body: React.ReactNode) => (
    <div className={pv ? "bg-slate-50" : "min-h-dvh bg-slate-50"}>
      <div className={pv ? "p-3 space-y-3" : "mx-auto max-w-md p-4 space-y-3"}>
        <div className="flex items-center gap-2">
          <h1 className="text-base font-semibold text-slate-900">{t("รับของเข้า", "Receive goods")}</h1>
          {view?.is_trial && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">{t("ทดลอง — ไม่แตะสต็อก", "Trial — no stock change")}</span>}
          <span className="flex-1" />
          {view && <span className="text-xs text-slate-500">{view.me}</span>}
        </div>
        {body}
      </div>
    </div>
  );

  if (gate) {
    const g = {
      not_linked: [t("ไลน์นี้ยังไม่ได้ผูกกับบัญชี ERP", "This LINE isn't linked to an ERP account"), t("ผูกครั้งเดียว แล้วกดการ์ดในกลุ่มอีกครั้ง", "Link once, then tap the card again")],
      wait_hr: [t("รอฝ่ายบุคคลยืนยันตัวตน", "Waiting for HR"), t("ติดต่อ HR หรือผูกเองที่หน้าผูกไลน์", "Contact HR or link it yourself")],
      blocked: [t("บัญชีถูกระงับ", "Account blocked"), t("ติดต่อผู้ดูแลระบบ", "Contact an admin")],
    }[gate];
    return shell(<Box tone="warning" title={g[0]} body={g[1]} action={gate === "blocked" ? undefined : { label: t("ผูกไลน์กับบัญชีของฉัน", "Link my LINE"), onClick: () => { if (!pv) window.location.href = "/account/line"; } }} />);
  }
  const ready = !!pv || (authed && !!idToken);
  if (!view) return shell(err ? <Box tone="danger" title={t("เปิดรายการไม่ได้", "Couldn't open")} body={err} /> : <Skeleton />);

  if (done) {
    const ed = view.edit ?? null;
    const canUndo = !done.undone && !!done.undo_until && Date.parse(done.undo_until) > Date.now() && (!ed || ed.can);
    const until = done.undo_until ? new Date(done.undo_until).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) : "";
    const step = (v: number, max?: number) => (
      <div className="flex items-center justify-center gap-2">
        <button type="button" onClick={() => setFixQty((q) => Math.max(1, q - 1))} className="h-10 w-10 rounded-lg border border-slate-300 text-lg" aria-label={t("ลด", "Less")}>−</button>
        <input type="number" inputMode="numeric" value={v || ""} onChange={(e) => setFixQty(Math.max(0, Math.min(max ?? 99999, Math.floor(Number(e.target.value) || 0))))} className="h-10 w-20 rounded-lg border border-slate-300 text-center text-base" />
        <button type="button" onClick={() => setFixQty((q) => Math.min(max ?? 99999, q + 1))} className="h-10 w-10 rounded-lg border border-slate-300 text-lg" aria-label={t("เพิ่ม", "More")}>+</button>
      </div>
    );
    const tabs: { k: Fix; th: string; en: string }[] = [
      { k: "add", th: "เพิ่มจำนวน", en: "Add" }, { k: "reduce", th: "ลดจำนวน", en: "Reduce" },
      { k: "move", th: "เปลี่ยนรหัส", en: "Wrong code" }, { k: "undo", th: "ย้อนทั้งใบ", en: "Undo all" },
    ];
    return shell(
      <div className="space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center space-y-2">
          <div className={`text-3xl ${done.undone ? "text-slate-500" : "text-emerald-600"}`}>{done.undone ? "↩" : "✓"}</div>
          <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">{done.summary}</p>
          <p className="text-xs text-slate-500">{done.sent === "yes" ? t("ส่งสรุปเข้ากลุ่มแล้ว", "Summary posted to the group") : done.note ?? ""}</p>
        </div>

        {!done.undone && ed && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
            <div className="flex items-start gap-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-900">{ed.code} · {ed.qty} {t("ชิ้น", "pcs")}{ed.bad ? <span className="font-normal text-rose-700"> · {t("เสีย", "defect")} {ed.bad}</span> : null}</div>
                <div className="truncate text-xs text-slate-500">{ed.name} · {ed.mo_no}</div>
              </div>
              {ed.can && until && <span className="flex-none text-[11px] text-slate-500">{t(`แก้ได้ถึง ${until}`, `Editable until ${until}`)}</span>}
            </div>
            {ed.edits.length > 0 && (
              <ul className="space-y-0.5 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                {ed.edits.slice(-4).map((e, i) => <li key={i}>{new Date(e.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} · {e.kind === "add" ? t("เพิ่ม", "added") : e.kind === "reduce" ? t("ลด", "reduced") : t(`ย้ายไป ${e.to_code ?? ""}`, `moved to ${e.to_code ?? ""}`)} {e.from} → {e.to}</li>)}
              </ul>
            )}
            {!ed.can ? <p className="text-xs text-amber-700">{ed.why}</p> : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {tabs.map((x) => (
                    <button key={x.k} type="button" onClick={() => { setFix(fix === x.k ? null : x.k); setErr(""); setFixQty(1); }}
                      className={`h-11 rounded-xl border text-sm ${fix === x.k ? "border-blue-500 bg-blue-50 text-blue-800" : x.k === "undo" ? "border-slate-300 text-rose-700" : "border-slate-300 text-slate-700"}`}>{t(x.th, x.en)}</button>
                  ))}
                </div>
                {fix === "add" && (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-center">
                    <p className="text-xs text-slate-600">{t("ใส่ขาด — เพิ่มอีกกี่ชิ้น", "Entered too few — how many more?")}</p>
                    {step(fixQty)}
                    <p className="text-sm text-slate-800">{t("รวมใหม่", "New total")} <b>{ed.qty + fixQty}</b></p>
                    <button type="button" onClick={() => void runFix("add")} disabled={busy !== "" || fixQty < 1} className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white disabled:opacity-50">{busy === "add" ? "…" : t(`บันทึกเพิ่ม ${fixQty}`, `Add ${fixQty}`)}</button>
                  </div>
                )}
                {fix === "reduce" && (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-center">
                    {ed.max_reduce < 1 ? <p className="text-xs text-amber-700">{ed.why_reduce}</p> : (
                      <>
                        <p className="text-xs text-slate-600">{t(`ใส่เกิน — ลดออกกี่ชิ้น (ลดได้สูงสุด ${ed.max_reduce})`, `Entered too many — reduce by (max ${ed.max_reduce})`)}</p>
                        {step(fixQty, ed.max_reduce)}
                        <p className="text-sm text-slate-800">{t("เหลือ", "Left")} <b>{ed.qty - fixQty}</b></p>
                        <button type="button" onClick={() => void runFix("reduce")} disabled={busy !== "" || fixQty < 1 || fixQty > ed.max_reduce} className="h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-50">{busy === "reduce" ? "…" : t(`บันทึกลด ${fixQty}`, `Reduce ${fixQty}`)}</button>
                      </>
                    )}
                  </div>
                )}
                {fix === "move" && (
                  <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-600">{t(`ใส่รหัสผิด — ย้าย ${ed.qty} ชิ้นจาก ${ed.code} ไปรหัสที่ถูก (ย้อนตัวเดิม + รับเข้าตัวใหม่ในครั้งเดียว)`, `Wrong code — move ${ed.qty} pcs from ${ed.code} (undo + receive in one step)`)}</p>
                    <div className="flex gap-2">
                      <input value={moveQ} onChange={(e) => setMoveQ(e.target.value.slice(0, 60))} onKeyDown={(e) => { if (e.key === "Enter") void searchMove(); }} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm" placeholder={t("รหัสที่ถูก เช่น WK45 ดำ", "Correct code, e.g. WK45")} />
                      <button type="button" onClick={() => void searchMove()} disabled={busy !== ""} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">{busy === "s" ? "…" : t("ค้น", "Find")}</button>
                    </div>
                    {moveList && moveList.length === 0 && <p className="text-xs text-amber-700">{t("ไม่เจอในใบสั่งงานที่รอ QC", "Not found among orders waiting for QC")}</p>}
                    {moveList?.map((c) => (
                      <button key={c.mo_id} type="button" onClick={() => setMoveTo(c)} className={`flex w-full items-center gap-2 rounded-xl border bg-white p-2 text-left ${moveTo?.mo_id === c.mo_id ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200"}`}>
                        {c.image ? <img src={c.image} alt="" className="h-10 w-10 flex-none rounded-md object-cover" /> : <div className="h-10 w-10 flex-none rounded-md bg-slate-100" />}
                        <div className="min-w-0 flex-1 text-sm"><div className="font-semibold">{c.code}</div><div className="truncate text-xs text-slate-500">{c.name} · {t("รอ QC", "waiting")} {c.waiting}</div></div>
                      </button>
                    ))}
                    <button type="button" onClick={() => void runFix("move")} disabled={busy !== "" || !moveTo} className="h-11 w-full rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-50">{busy === "move" ? "…" : moveTo ? t(`ย้ายไป ${moveTo.code}`, `Move to ${moveTo.code}`) : t("เลือกรหัสที่ถูกก่อน", "Pick the correct code")}</button>
                  </div>
                )}
                {fix === "undo" && (
                  <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-center">
                    <p className="text-xs text-rose-800">{t(`ย้อนทั้งใบ ${ed.code} ${ed.qty} ชิ้น — ของกลับไปรอ QC รับ`, `Undo all ${ed.qty} pcs of ${ed.code} — back to waiting for QC`)}</p>
                    <button type="button" onClick={() => void undo()} disabled={busy !== "" || !canUndo} className="h-11 w-full rounded-xl bg-rose-600 text-sm font-semibold text-white disabled:opacity-50">{busy === "u" ? "…" : t("ยืนยันย้อนทั้งใบ", "Confirm undo")}</button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {!done.undone && !ed && ready === false && <p className="text-center text-xs text-slate-500">{t("กำลังยืนยันบัญชีไลน์…", "Checking your LINE account…")}</p>}
        {!done.undone && !ed && ready && canUndo && <button type="button" onClick={() => void undo()} disabled={busy !== ""} className="h-11 w-full rounded-xl border border-slate-300 text-sm text-slate-700 disabled:opacity-50">{busy === "u" ? "…" : t("ย้อน", "Undo")}</button>}
        {err && <p className="text-center text-sm text-rose-600">{err}</p>}
        <button type="button" onClick={() => { if (!pv) liff?.closeWindow?.(); }} className="h-11 w-full rounded-xl bg-slate-900 text-sm text-white">{t("ปิด", "Close")}</button>
      </div>,
    );
  }

  if (view.step === "done" && !ready) return shell(<Skeleton />);
  if (view.expired || !["pick", "confirm_qc", "confirm_online", "need_qty"].includes(view.step)) {
    return shell(<>
      <Box tone="muted" title={view.expired ? t("ลิงก์หมดเวลาแล้ว", "This link expired") : t("รายการนี้ปิดไปแล้ว", "This item is closed")}
        body={view.expired ? t("กดขอลิงก์ใหม่ หรือพิมพ์รายการในกลุ่มใหม่", "Get a new link, or type it in the group again") : t("พิมพ์รายการในกลุ่มใหม่ได้เลย", "Type it in the group again")}
        action={view.expired && busy !== "r" ? { label: t("ขอลิงก์ใหม่", "Get a new link"), onClick: () => void renew() } : undefined} />
      {busy === "r" && <p className="mt-2 text-center text-xs text-slate-500">{t("กำลังขอลิงก์ใหม่…", "Renewing…")}</p>}
      {err && <p className="mt-2 text-center text-xs text-rose-600 whitespace-pre-wrap">{err}</p>}
    </>);
  }

  const sellBtn = hasBad ? t(`บันทึก QC + เปิดขาย (${good})`, `QC + put on sale (${good})`) : t(`เปิดขายเลย (${good})`, `Put on sale (${good})`);
  return shell(
    <>
      <div className="space-y-2">
        {view.candidates.length > 1 && <p className="text-xs text-slate-500">{t("เลือกตัวที่รับเข้า", "Pick the item")}</p>}
        {view.candidates.map((c) => (
          <button key={c.mo_id} type="button" onClick={() => setMoId(c.mo_id)}
            className={`flex w-full items-center gap-3 rounded-2xl border bg-white p-3 text-left ${c.mo_id === moId ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200"}`}>
            {c.image ? <img src={c.image} alt="" className="h-14 w-14 flex-none rounded-lg object-cover" /> : <div className="h-14 w-14 flex-none rounded-lg bg-slate-100" />}
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-semibold text-slate-900">{c.code}{c.sample && <span className="ml-1 text-[11px] font-normal text-amber-700">{t("ตัวอย่าง", "sample")}</span>}</div>
              <div className="truncate text-slate-600">{c.name}</div>
              <div className="text-xs text-slate-500">{c.mo_no} · {t("รอ QC", "waiting")} {c.waiting}</div>
            </div>
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm text-slate-700">{t("รับเข้า", "Receive")}</span>
          <button type="button" onClick={() => setGood((g) => Math.max(0, g - 1))} className="h-10 w-10 rounded-lg border border-slate-300 text-lg" aria-label={t("ลด", "Less")}>−</button>
          <input type="number" inputMode="numeric" value={good || ""} onChange={(e) => setGood(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="h-10 w-20 rounded-lg border border-slate-300 text-center text-base" placeholder="0" />
          <button type="button" onClick={() => setGood((g) => g + 1)} className="h-10 w-10 rounded-lg border border-slate-300 text-lg" aria-label={t("เพิ่ม", "More")}>+</button>
        </div>
        {over && cand && (
          <p className="text-xs text-amber-700">{t(`เกินที่รอ QC (${cand.waiting})`, `More than waiting (${cand.waiting})`)} · <button type="button" className="underline" onClick={() => setGood(Math.max(0, cand.waiting - badQty))}>{t(`ใช้ ${Math.max(0, cand.waiting - badQty)}`, `Use ${Math.max(0, cand.waiting - badQty)}`)}</button></p>
        )}
        {bad.map((b, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-xs text-rose-700">{t("เสีย", "Defect")}</span>
            <input type="number" inputMode="numeric" value={b.qty || ""} onChange={(e) => setBad((x) => x.map((y, j) => (j === i ? { ...y, qty: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : y)))} className="h-9 w-16 rounded-lg border border-slate-300 text-center" placeholder="0" />
            <input value={b.reason} onChange={(e) => setBad((x) => x.map((y, j) => (j === i ? { ...y, reason: e.target.value.slice(0, 80) } : y)))} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm" placeholder={t("สาเหตุ เช่น ด้ายหลุด", "Reason, e.g. loose thread")} />
            <button type="button" onClick={() => setBad((x) => x.filter((_, j) => j !== i))} className="h-9 w-9 text-slate-400" aria-label={t("ลบ", "Remove")}>✕</button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setBad((x) => [...x, { reason: "", qty: 1 }])} className="text-sm text-rose-700">+ {t("ของเสีย", "Defect")}</button>
          <PhotoCapture onFiles={(f) => void upload(f)} maxSide={1600} size="sm" disabled={uploading || !ready} />
          <span className="text-xs text-slate-500">{uploading ? t("กำลังแนบรูป…", "Uploading…") : photos ? t(`แนบแล้ว ${photos} รูป`, `${photos} photo(s)`) : ""}</span>
        </div>
      </div>

      {view.online != null && cand && !cand.sample && <p className="text-xs text-slate-500">{t("คลังออนไลน์", "Online stock")} {view.online} → {view.online + good}</p>}
      {err && <p className="text-sm text-rose-600">{err}</p>}
      {!ready && !err && <p className="text-center text-xs text-slate-500">{t("กำลังยืนยันบัญชีไลน์…", "Checking your LINE account…")}</p>}
      {ready && !view.can.receive && <Box tone="warning" title={t("ยังไม่มีสิทธิ์รับของเข้า QC", "No QC receive permission")} body={t("ขอสิทธิ์จากหัวหน้าก่อน", "Ask your lead for access")} />}

      {(!ready || view.can.receive) && (
        <div className="space-y-2">
          {(!ready || view.can.sell) && <button type="button" onClick={() => void save("o")} disabled={!ready || busy !== "" || !cand} className="h-12 w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white disabled:opacity-50">{busy === "o" ? "…" : sellBtn}</button>}
          <div className="flex gap-2">
            {(!ready || view.can.sell) && !hasBad && <button type="button" onClick={() => void save("c")} disabled={!ready || busy !== "" || !cand} className="h-11 flex-1 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 disabled:opacity-50">{busy === "c" ? "…" : t("ตรวจแล้ว ดีหมด", "Checked, all good")}</button>}
            <button type="button" onClick={() => void save("k")} disabled={!ready || busy !== "" || !cand} className="h-11 flex-1 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 disabled:opacity-50">{busy === "k" ? "…" : t("QC อย่างเดียว", "QC only")}</button>
          </div>
          {ready && !view.can.sell && <p className="text-xs text-slate-500">{t("ยังไม่มีสิทธิ์ปรับสต็อก — เปิดขายให้หัวหน้าทำในเว็บ", "No stock-adjust permission — your lead can put it on sale on the web")}</p>}
        </div>
      )}
    </>,
  );
}
