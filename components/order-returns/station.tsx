"use client";

/**
 * ↩️ สถานีรับของคืน — ยิงเลขออเดอร์/เลขพัสดุที่กล่อง → กล้องอัดคลิปตอนแกะกล่อง + ถ่ายรูป → ติ๊กของที่ได้คืน (ครบ/ขาด/เสียหาย) → บันทึก
 * ใช้ของเดิมของสถานีแพ็ค: useClipRecorder (ตัวหนังสือฝังในคลิป) · ที่เก็บคลิปในเครื่อง (ฐานแยก "erp-returns") · useScanGun (คีย์บอร์ดไทย)
 * รูป → ตัวอัปกลาง uploadFileByRule หมวด return_evidence (Supabase ส่วนตัว) · ⚠️ ไม่แตะสต็อก (แบบ A · lib/order-returns)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { uploadFileByRule } from "@/lib/file-upload";
import { useScanGun } from "@/components/scan-input/use-scan-gun";
import { useScanFocus, ScanReadyBadge } from "@/components/scan-input/scan-focus";
import { RiskyBuyerButton } from "@/components/risky-buyer";
import { useClipRecorder } from "@/components/packing-station/use-clip-recorder";
import { createClipStore, sha256Hex, requestPersist } from "@/components/packing-station/clip-store";
import { loadSettings } from "@/components/packing-station/station-settings";
import { CameraButton } from "@/components/photo-capture";
import { useFileRefResolver } from "@/components/file-ref";
import { HoverImage } from "@/components/hover-image";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import {
  bumpLine, linesUnchecked, returnSummary, setLineState, RETURN_DESTINATION, RETURN_LINE_STATES,
  type ReturnLine, type ReturnLineState,
} from "@/lib/order-returns";
import { caseStatusInfo } from "@/lib/order-ops";
import { problemTypeLabel } from "@/lib/order-problems";

export const returnClipStore = createClipStore("erp-returns");
const MAX_SEC = 180;
const CAM_KEY = "erp-returns-cam";

type LookupOrder = { id: string; order_no: string; platform: string | null; customer_name: string | null; status: string | null; platform_status: string | null; tracking_no: string | null; source: string | null; ordered_at: string | null; shop_reason: string | null; cause: string; needs_return: boolean; before_ship: boolean };
type CaseRow = { id: string; status: string; note: string | null; return_reason: string | null; received_at: string | null; received_by_name: string | null; evidence: { photos?: string[]; clips?: unknown[] } | null };
/** เรื่องปัญหาที่รอลูกค้าส่งของกลับ (หน้าปัญหา ข้อเสนอ 4) — บันทึกรับคืนแล้วเรื่องเลื่อนเป็น "ได้ของกลับ" */
type ProblemHit = { id: string; status: string; problem_type: string | null; return_tracking_no: string | null };
type Lookup = { order: LookupOrder | null; lines: ReturnLine[]; case: CaseRow | null; refund_ref: string | null; problem?: ProblemHit | null };

const jpost = (body: Record<string, unknown>) => apiFetch("/api/order-ops/returns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "-");
const TONE: Record<ReturnLineState, string> = {
  ok: "border-emerald-500 bg-emerald-50 text-emerald-800",
  missing: "border-amber-500 bg-amber-50 text-amber-800",
  damaged: "border-red-500 bg-red-50 text-red-700",
};

/** pending = เลขที่กดมาจากรายการ ("สแกนรับ" / "ตรวจ/ติ๊กของ") → เปิดให้เอง */
export function ReturnStation({ userName, reasons, onSaved, active, pending }: { userName: string; reasons: string[]; onSaved: () => void; active: boolean; pending?: { code: string; at: number } | null }) {
  const toast = useToast();
  const fileUrl = useFileRefResolver();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(null);
  const [data, setData] = useState<Lookup | null>(null);
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [camOn, setCamOn] = useState(() => { try { return localStorage.getItem(CAM_KEY) !== "0"; } catch { return true; } });
  const station = useRef(loadSettings());
  const inputRef = useRef<HTMLInputElement>(null);

  const rec = useClipRecorder({ deviceId: station.current.deviceId || undefined, enabled: camOn && active, maxSec: MAX_SEC, onAutoStop: () => { void rec.stop().then((c) => { autoClip.current = c; }); setMsg({ tone: "warn", text: `ครบ ${MAX_SEC / 60} นาที — หยุดอัดแล้ว (ติ๊กของต่อได้)` }); } });
  const recRef = useRef(rec);
  useEffect(() => { recRef.current = rec; });
  const autoClip = useRef<Awaited<ReturnType<typeof rec.stop>>>(null);
  const wantRec = useRef<Lookup | null>(null);
  useEffect(() => {
    if (rec.status === "on" && wantRec.current && !rec.recording) { const d = wantRec.current; wantRec.current = null; if (recRef.current.start(overlayOf(d))) setMsg({ tone: "ok", text: `กล้องพร้อม — เริ่มอัดออเดอร์ ${d.order?.order_no ?? ""}` }); }
  }, [rec.status, rec.recording]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void requestPersist(); void returnClipStore.pruneClips(120).catch(() => {}); }, []);
  useEffect(() => { try { localStorage.setItem(CAM_KEY, camOn ? "1" : "0"); } catch { /* ไม่มีที่เก็บ */ } }, [camOn]);

  const overlayOf = useCallback((d: Lookup) => ({ order: d.order?.order_no ?? "-", tracking: d.order?.tracking_no ?? "", packer: userName, station: station.current.station, label: "รับคืนโดย", title: "รับคืน" }), [userName]);

  const reset = useCallback(async (discardClip: boolean) => {
    if (discardClip) await recRef.current.stop({ discard: true });
    recRef.current.setOverlay(null);
    wantRec.current = null;
    autoClip.current = null;
    setData(null); setLines([]); setNote(""); setReason(null); setPhotos([]); setDirty(false);
  }, []);

  const open = useCallback(async (raw: string) => {
    const c = raw.trim();
    if (!c) return;
    if (dirty && data && !(await askConfirm({ title: "ทิ้งผลที่ติ๊กไว้?", message: `ออเดอร์ ${data.order?.order_no ?? ""} ยังไม่ได้บันทึก — เปิดใบใหม่จะทิ้งผลที่ติ๊กและคลิปที่อัดอยู่`, confirmText: "ทิ้งแล้วเปิดใบใหม่", variant: "danger" }))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch(`/api/order-ops/returns?lookup=${encodeURIComponent(c)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ tone: "error", text: j.error || "ค้นออเดอร์ไม่สำเร็จ" }); return; }
      await reset(true);
      const d = j as Lookup;
      setData(d);
      setLines(d.lines);
      setNote(d.case?.note ?? ""); setReason(d.case?.return_reason ?? (d.problem ? `เรื่องปัญหา: ${problemTypeLabel(d.problem.problem_type)}` : null));
      setCode("");
      const started = camOn ? recRef.current.start(overlayOf(d)) : false;
      wantRec.current = camOn && !started ? d : null;   // กล้องยังเปิดไม่เสร็จ → เริ่มอัดเองเมื่อพร้อม
      const warn = d.problem ? `ออเดอร์นี้มีเรื่องปัญหา (${problemTypeLabel(d.problem.problem_type)}) รอลูกค้าส่งกลับ — บันทึกแล้วเรื่องจะเลื่อนเป็น "ได้ของกลับ" ให้เอง`
        : d.order?.before_ship ? "ออเดอร์นี้ยกเลิกก่อนส่ง ปกติไม่มีของกลับ — ตรวจให้แน่ใจว่าเป็นกล่องนี้"
        : d.case && ["checked", "closed"].includes(d.case.status) ? `ใบนี้บันทึกรับคืนไปแล้ว (${caseStatusInfo("return", d.case.status).label}) — แก้ผลแล้วบันทึกทับได้`
        : d.order && !d.order.needs_return && d.order.status !== "cancelled" ? "ออเดอร์นี้ร้านยังไม่ได้แจ้งยกเลิก/คืน — ถ้าลูกค้าส่งคืนเอง บันทึกได้ตามปกติ" : null;
      setMsg(warn ? { tone: "warn", text: warn } : { tone: "ok", text: `เปิดออเดอร์ ${d.order?.order_no ?? ""}${camOn && !started ? " · กล้องไม่พร้อม (ไม่มีคลิป)" : ""}` });
    } catch { setMsg({ tone: "error", text: "เน็ตหลุด — ค้นออเดอร์ไม่ได้ ลองใหม่" }); }
    finally { setBusy(false); }
  }, [camOn, data, dirty, overlayOf, reset]);

  // เครื่องยิง: เคอร์เซอร์อยู่ในช่องก็อ่านแป้นไทยถูก (allowIn) · PC เปิดแท็บ = เคอร์เซอร์รอในช่องยิงเอง (ของกลาง useScanFocus · เจ้าของสั่ง 2026-12-01)
  useScanGun((c) => { setCode(""); void open(c); }, { enabled: active && !saving, allowIn: inputRef });
  const scanFocus = useScanFocus(inputRef, { enabled: active, onEscape: () => setCode("") });
  const lastPending = useRef(0);
  useEffect(() => { if (pending && pending.at !== lastPending.current) { lastPending.current = pending.at; void open(pending.code); } }, [pending, open]);

  // ── รูป: จากกล้องโต๊ะ (ภาพมีตัวหนังสือฝัง) หรือกล้องมือถือ ──
  const uploadPhoto = useCallback(async (file: File) => {
    setUploading((n) => n + 1);
    try {
      const ref = await uploadFileByRule({ category: "return_evidence", file, r2Folder: "returns" });
      setPhotos((p) => [...p, ref]); setDirty(true);
    } catch (e) { toast.error((e as Error).message || "อัปโหลดรูปไม่สำเร็จ"); }
    finally { setUploading((n) => Math.max(0, n - 1)); }
  }, [toast]);
  const snap = useCallback(async () => {
    const b = await recRef.current.snapshot();
    if (!b) { toast.error("กล้องยังไม่พร้อม — ใช้ปุ่มถ่ายรูปจากมือถือแทนได้"); return; }
    await uploadPhoto(new File([b], `return-${data?.order?.order_no ?? "x"}-${Date.now()}.jpg`, { type: "image/jpeg" }));
  }, [data, toast, uploadPhoto]);

  const setLine = (i: number, fn: (l: ReturnLine) => ReturnLine) => { setLines((ls) => ls.map((l, k) => (k === i ? fn(l) : l))); setDirty(true); };
  const allOk = () => { setLines((ls) => ls.map((l) => setLineState(l, "ok"))); setDirty(true); };
  const left = linesUnchecked(lines);
  const sum = returnSummary(lines);

  const save = useCallback(async () => {
    if (!data || saving) return;
    if (left > 0 && !(await askConfirm({ title: `ยังไม่ได้ติ๊ก ${left} ชิ้น`, message: "บันทึกเป็น \"ได้รับคืน รอตรวจ\" ไว้ก่อน แล้วค่อยกลับมาติ๊กให้ครบได้", confirmText: "บันทึกไว้ก่อน" }))) return;
    setSaving(true);
    const r = recRef.current;
    let clip = r.recording ? await r.stop({ snapshot: true }) : autoClip.current;
    autoClip.current = null;
    r.setOverlay(null);
    let clipMeta: Record<string, unknown> | null = null;
    try {
      if (clip) {
        const sha = await sha256Hex(clip.blob);
        const id = `ret-${data.order?.id ?? data.case?.id ?? "x"}-${Date.now()}`;
        await returnClipStore.saveClip({
          id, session_id: null, order_id: data.order?.id ?? data.case?.id ?? "", order_no: data.order?.order_no ?? null, tracking_no: data.order?.tracking_no ?? null,
          packer: userName, station: station.current.station || null, status: "return", created_at: new Date().toISOString(),
          mime: clip.mime, size: clip.blob.size, duration_sec: clip.duration_sec, sha256: sha, video: clip.blob, snapshot: clip.snapshot,
        });
        clipMeta = { local_id: id, station: station.current.station || null, size: clip.blob.size, duration_sec: clip.duration_sec, mime: clip.mime, sha256: sha };
      }
    } catch { toast.error("เก็บคลิปในเครื่องไม่สำเร็จ (ที่เก็บเต็ม?) — ผลรับคืนยังบันทึกต่อ"); }
    clip = null;
    try {
      const res = await jpost({ action: "receive", order_id: data.order?.id ?? null, case_id: data.order ? null : data.case?.id ?? null, lines, note, return_reason: reason, photos, clip: clipMeta, problem_id: data.problem?.id ?? null });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "บันทึกรับคืนไม่สำเร็จ"); setSaving(false); return; }
      const caseId = String(j.case?.id ?? "");
      const label = `บันทึกรับคืนแล้ว · ${data.order?.order_no ?? ""} · ${sum.text}${j.problem ? " · เรื่องปัญหา → ได้ของกลับ" : ""}`;
      toast.action(label, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "undo", case_id: caseId, created: j.created === true, before: j.before, problem: j.problem ?? null });
        if (u.ok) { toast.success("ย้อนการบันทึกแล้ว"); onSaved(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { variant: sum.complete ? "success" : "warning", ms: 12_000, more: [{ label: "พิมพ์ใบรับคืน", onClick: () => window.open(`/print/return-receipt?ids=${caseId}`, "_blank") }] });
      await reset(false);
      setMsg({ tone: "ok", text: "พร้อมรับกล่องถัดไป — ยิงเลขออเดอร์/เลขพัสดุ" });
      onSaved();
    } catch { toast.error("เน็ตหลุด — บันทึกไม่สำเร็จ ลองกดบันทึกอีกครั้ง"); }
    finally { setSaving(false); }
  }, [data, left, lines, note, onSaved, photos, reason, reset, saving, sum.complete, sum.text, toast, userName]);

  const o = data?.order;
  return (
    <div className="space-y-3">
      {/* ช่องสแกน */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <Icon name="scan" className="text-xl text-sky-600" />
        <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); void open(code); }}>
          <input ref={inputRef} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ยิง/พิมพ์ เลขออเดอร์ · เลขพัสดุ · เลขคำขอคืนเงิน"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" inputMode="text" autoComplete="off" />
          <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">{busy ? "กำลังค้น…" : "เปิด"}</button>
        </form>
        <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={camOn} onChange={(e) => setCamOn(e.target.checked)} /> กล้องอัดคลิป</label>
        <ScanReadyBadge state={scanFocus} className="basis-full sm:basis-auto" />
      </div>
      {msg && <div className={`rounded-lg px-3 py-2 text-sm ${msg.tone === "ok" ? "bg-emerald-50 text-emerald-800" : msg.tone === "warn" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`}>{msg.text}</div>}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* กล้อง */}
        <div className={`rounded-xl border border-slate-200 bg-white p-3 ${camOn ? "" : "hidden md:block"}`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-800"><Icon name="camera" /> กล้องแกะกล่อง</span>
            {rec.recording ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">● อัดอยู่ {Math.floor(rec.elapsed / 60)}:{String(rec.elapsed % 60).padStart(2, "0")} / {MAX_SEC / 60}:00</span>
              : <span className="text-xs text-slate-400">{!camOn ? "ปิดกล้องอยู่" : rec.status === "on" ? "พร้อม" : rec.status === "starting" ? "กำลังเปิด…" : rec.status === "error" ? "เปิดไม่ได้" : ""}</span>}
          </div>
          <div className="relative aspect-video overflow-hidden rounded-lg bg-slate-900">
            <video ref={rec.videoRef} className="hidden" muted playsInline />
            <canvas ref={rec.canvasRef} className="h-full w-full object-contain" />
            {(!camOn || rec.status !== "on") && <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-slate-300">{!camOn ? "เปิด \"กล้องอัดคลิป\" ด้านบนเพื่ออัดหลักฐาน" : rec.error ?? "กำลังเปิดกล้อง…"}</div>}
          </div>
          {rec.status === "error" && <button type="button" onClick={() => void rec.retry()} className="mt-2 text-xs text-sky-700 underline">ลองเปิดกล้องอีกครั้ง</button>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {data && camOn && (rec.recording
              ? <button type="button" onClick={() => void rec.stop().then((c) => { autoClip.current = c; })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"><Icon name="square" /> หยุดอัด</button>
              : <button type="button" onClick={() => { if (!recRef.current.start(overlayOf(data))) toast.error("กล้องยังไม่พร้อม"); }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"><Icon name="circle-dot" /> อัดใหม่</button>)}
            {data && <button type="button" onClick={() => void snap()} disabled={!camOn || rec.status !== "on"} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"><Icon name="camera" /> ถ่ายรูปจากกล้องนี้</button>}
            {data && <CameraButton onFiles={(fs) => { for (const f of fs) void uploadPhoto(f); }} label="ถ่ายรูป (มือถือ)" multiple />}
            <span className="text-[11px] text-slate-400">ตัวหนังสือ เลขออเดอร์·เวลา ฝังในคลิป · คลิปเก็บในเครื่องนี้</span>
          </div>
          {(photos.length > 0 || uploading > 0) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {photos.map((p) => (
                <div key={p} className="relative">
                  <HoverImage url={fileUrl(p) ?? null} size={56} rounded="rounded-md" fallback="" />
                  <button type="button" aria-label="เอารูปออก" onClick={() => setPhotos((ps) => ps.filter((x) => x !== p))} className="absolute -right-1.5 -top-1.5 rounded-full bg-white px-1 text-xs text-slate-500 shadow">✕</button>
                </div>
              ))}
              {uploading > 0 && <span className="self-center text-xs text-slate-500">กำลังอัปรูป {uploading}…</span>}
            </div>
          )}
        </div>

        {/* รายการสินค้า */}
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          {!data ? (
            <div className="py-10 text-center text-sm text-slate-500">
              <Icon name="package-import" className="mb-2 text-3xl text-slate-300" />
              <div>ยิงเลขออเดอร์หรือเลขพัสดุที่กล่อง</div>
              <div className="text-xs text-slate-400">กล้องเริ่มอัดเอง · แล้วติ๊กของที่ได้คืนจริง</div>
            </div>
          ) : (
            <>
              <div className="mb-1 flex flex-wrap items-center gap-1.5 text-sm">
                {o?.platform && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{o.platform}</span>}
                <span className="font-mono font-medium">{o?.order_no ?? "-"}</span>
                {o?.customer_name && <span className="text-slate-600">· {o.customer_name}</span>}
                {o?.id && <RiskyBuyerButton orderId={o.id} buyerName={o.customer_name} />}
              </div>
              <div className="mb-2 text-xs text-slate-500">
                {o?.cause}{o?.shop_reason ? ` · เหตุจากร้าน: ${o.shop_reason}` : ""}{data.refund_ref ? ` · คำขอคืนเงิน ${data.refund_ref}` : ""}{o?.tracking_no ? ` · พัสดุ ${o.tracking_no}` : ""}
                {data.case?.received_at ? ` · รับไว้แล้ว ${when(data.case.received_at)} (${data.case.received_by_name ?? "-"})` : ""}
              </div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs text-slate-500">ติ๊กของที่ได้คืนจริง</span>
                <button type="button" onClick={allOk} className="text-xs text-emerald-700 underline">ครบ สภาพดีทั้งหมด</button>
              </div>
              <div className="divide-y divide-slate-100">
                {lines.map((l, i) => {
                  const one = l.qty === 1;
                  const st: ReturnLineState | null = l.ok === l.qty ? "ok" : l.missing === l.qty ? "missing" : l.damaged === l.qty ? "damaged" : null;
                  return (
                    <div key={l.key} className="flex flex-wrap items-center gap-2 py-2">
                      <HoverImage url={r2ImageUrl(l.image_key, 160)} size={40} rounded="rounded-md" />
                      <div className="min-w-[8rem] flex-1">
                        <div className="font-mono text-xs text-slate-800">{l.sku_code ?? "ไม่มีรหัส"} <span className="text-slate-500">×{l.qty}</span></div>
                        <div className="line-clamp-1 text-xs text-slate-500">{l.name ?? ""}</div>
                      </div>
                      <div className="flex gap-1">
                        {RETURN_LINE_STATES.map((s) => (
                          one || st === s.key
                            ? <button key={s.key} type="button" onClick={() => setLine(i, (x) => setLineState(x, s.key))}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs ${st === s.key ? TONE[s.key] : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{s.key === "ok" ? "ครบ" : s.label}</button>
                            : <div key={s.key} className={`flex items-center rounded-lg border ${l[s.key] ? TONE[s.key] : "border-slate-200 text-slate-600"}`}>
                                <button type="button" aria-label={`ลด ${s.label}`} onClick={() => setLine(i, (x) => bumpLine(x, s.key, -1))} className="px-1.5 py-1.5 text-xs">−</button>
                                <span className="min-w-[3.2rem] text-center text-xs">{s.key === "ok" ? "ครบ" : s.label} {l[s.key]}</span>
                                <button type="button" aria-label={`เพิ่ม ${s.label}`} onClick={() => setLine(i, (x) => bumpLine(x, s.key, 1))} className="px-1.5 py-1.5 text-xs">+</button>
                              </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {!lines.length && <div className="py-4 text-center text-xs text-slate-500">ออเดอร์นี้ไม่มีรายการสินค้าในระบบ — จดในหมายเหตุแทน</div>}
              </div>
              <div className="mt-2 text-xs text-slate-500">
                สภาพดี → <b className="font-medium text-slate-700">{RETURN_DESTINATION.ok.label}</b> · เสียหาย → <b className="font-medium text-slate-700">{RETURN_DESTINATION.damaged.label}</b>
                <span className="text-slate-400"> (ตอนนี้จดไว้ก่อน ยังไม่ย้ายสต็อก)</span>
              </div>
              {reasons.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="self-center text-xs text-slate-500">เหตุผลคืน:</span>
                  {reasons.map((r) => (
                    <button key={r} type="button" onClick={() => { setReason((x) => (x === r ? null : r)); setDirty(true); }}
                      className={`rounded-full border px-2.5 py-1 text-xs ${reason === r ? "border-sky-500 bg-sky-50 text-sky-800" : "border-slate-200 text-slate-600"}`}>{r}</button>
                  ))}
                </div>
              )}
              <input value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} placeholder="หมายเหตุ เช่น กล่องบุบ ซองยังไม่แกะ ได้ของผิดรุ่นมา"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <div className="sticky bottom-16 z-[35] mt-3 flex gap-2 bg-white pt-1 md:static">
                <button type="button" onClick={() => void reset(true).then(() => setMsg(null))} className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-600">ปิดใบนี้</button>
                <button type="button" onClick={() => void save()} disabled={saving || uploading > 0}
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-medium text-white disabled:opacity-50">
                  {saving ? "กำลังบันทึก…" : uploading > 0 ? "รออัปรูป…" : <><Icon name="check" /> บันทึกรับคืน · {sum.text}</>}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
