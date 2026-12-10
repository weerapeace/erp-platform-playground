"use client";
/**
 * แปลงรูปเป็นเส้น — PNG/JPG/WebP → เวกเตอร์ ในเบราว์เซอร์ (vtracer · ฟรี · ไม่ส่งรูปออกนอกเครื่อง)
 *   รอบออกแบบใหม่ (เจ้าของอนุมัติ 2026-12-10 · mock docs/vector-editor/design/RedesignTrace.dc.html)
 *   PC: หัว (ชื่อไฟล์/ขนาด/ที่มา · เปลี่ยนรูป · ดาวน์โหลด · บันทึกเข้าคลัง · เปิดต่อใน Editor)
 *       ซ้าย 300px: 1 เลือกแบบงาน (6 แบบ) · 2 ปรับละเอียด (จำนวนสี/ความละเอียด/มุมโค้งมน/ตัดจุดเล็ก + สวิตช์) · ตั้งค่าเพิ่ม
 *       กลาง: มุมมอง เทียบ/ต้นฉบับ/ผลลัพธ์/เส้นอย่างเดียว · ซูม · แถบความคืบหน้า + ยกเลิก
 *       ล่าง: จำนวนชิ้น · จุด · สีที่ได้ · ป้ายคุณภาพ (จากตัวเลขจริง)
 *   มือถือ: หัวย่อ · ภาพ · แถบผล · แถบปุ่มติดล่าง (ตั้งค่า = แผ่นล่าง)
 *   แปลงใหม่เองหลังปรับค่า (หน่วง 350ms) ใน Web Worker (T3) · จำแบบงานล่าสุดต่อผู้ใช้ (ในเครื่อง)
 */
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { LoadingState } from "@/components/state-views";
import { BottomSheet } from "@/components/modal";
import { Popover } from "@/components/popover";
import { useMediaQuery } from "@/lib/use-media-query";
import { VectorPageLayout } from "@/components/vector-editor/vector-nav";
import { loadRawImage, rawToDataUrl } from "@/lib/font-creator/client";
import type { RawImage } from "@/lib/vector-editor/trace";
import {
  DETAIL_LABELS, TRACE_JOBS, buildTraceSvg, hasTransparency, qualityWarnings, resizeRaw, uiColors, withUiColors,
  type TraceResult, type TraceSettings,
} from "@/lib/vector-editor/trace-color";
import { uploadVectorBlob } from "@/lib/vector-editor/client";
import { fetchR2Blob } from "@/lib/r2-image";
import { apiFetch } from "@/lib/api";
import type { AssetRow } from "@/app/api/assets/shared";
import { isTraceCancelled, traceInBackground, type TraceJob as RunJob } from "@/lib/vector-editor/trace-run";
import { CompareView, COMPARE_MODES, type CompareMode } from "./compare-view";

// คลังรูปกลาง — โหลดโค้ดตอนกดเปิดเท่านั้น
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const BORDER = "#E6E5E1";
const ACCEPT = /\.(png|jpe?g|webp|gif|bmp)$/i;
type From = "upload" | "library" | "paste";
const FROM_LABEL: Record<From, string> = { upload: "อัปโหลดจากเครื่อง", library: "จากคลังรูป", paste: "วางจากคลิปบอร์ด" };
type Src = { name: string; url: string; img: RawImage; size: number; from: From };
const DEFAULT_JOB = TRACE_JOBS[0];
const memoKey = (uid: string | undefined) => `vector-trace:job:${uid ?? "me"}`;
const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** ป้ายคุณภาพจากตัวเลขจริง */
function quality(r: TraceResult | null): { text: string; tone: "ok" | "warn" | "info" } | null {
  if (!r) return null;
  if (r.stats.paths === 0) return { text: "ไม่ได้เส้นเลย ลองเพิ่มจำนวนสี/ความเข้ม", tone: "warn" };
  if (r.stats.nodes > 20000) return { text: "จุดเยอะ ไฟล์หนัก ลองลดความละเอียด", tone: "warn" };
  if (r.stats.nodes > 8000 || r.stats.paths > 1500) return { text: "จุดค่อนข้างเยอะ แก้ต่อได้แต่ช้าหน่อย", tone: "info" };
  return { text: "จุดพอดี เหมาะส่งผลิต", tone: "ok" };
}
const TONE = { ok: "bg-[#E3F2E8] text-[#1E5A33]", warn: "bg-[#FBF0D9] text-[#6E4300]", info: "bg-[#EEF2FD] text-[#1D3E9A]" };

export function TraceView() {
  const { can, permsReady } = useAuth();
  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <div className="p-8 text-sm text-[#6B6B66]">คุณไม่มีสิทธิ์ใช้ Vector Editor</div>;
  return <TraceInner canSave={can("vector.edit")} />;
}

function TraceInner({ canSave }: { canSave: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const phone = useMediaQuery("(max-width: 767px)");
  const [src, setSrc] = useState<Src | null>(null);
  const [preset, setPreset] = useState(DEFAULT_JOB.key);
  const [s, setS] = useState<TraceSettings>(DEFAULT_JOB.s);
  const [res, setRes] = useState<TraceResult | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ msg: string; pct: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<CompareMode>("split");
  const [zoom, setZoom] = useState<"fit" | 1 | 2>("fit");
  const [checker, setChecker] = useState(false);
  const [withRef, setWithRef] = useState(true);
  const [saving, setSaving] = useState<"save" | "editor" | null>(null);
  const [saved, setSaved] = useState<{ res: TraceResult; id: string } | null>(null);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState(false);
  const runId = useRef(0);
  const jobRef = useRef<RunJob | null>(null);
  const lastPush = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<{ preset: string; s: TraceSettings }[]>([]);
  const [pickOpen, setPickOpen] = useState(false);
  const sp = useSearchParams();

  /* จำแบบงานล่าสุด (ต่อผู้ใช้ · ในเครื่อง) */
  const memo = memoKey(user?.id);
  useEffect(() => {
    try {
      const m = JSON.parse(localStorage.getItem(memo) ?? "null") as { preset?: string; s?: TraceSettings } | null;
      if (!m) return;
      const job = TRACE_JOBS.find((j) => j.key === m.preset);
      if (job) { setPreset(job.key); setS(job.s); } else if (m.preset === "custom" && m.s) { setPreset("custom"); setS({ ...DEFAULT_JOB.s, ...m.s }); }
    } catch { /* ค่าเสีย = ใช้ค่าเริ่มต้น */ }
  }, [memo]);
  useEffect(() => {
    try { localStorage.setItem(memo, JSON.stringify(preset === "custom" ? { preset, s } : { preset })); } catch { /* เต็ม/ปิด */ }
  }, [memo, preset, s]);

  /* รับรูป */
  const takeFile = useCallback(async (f: File, from: From = "upload") => {
    if (/svg/i.test(f.type) || /\.svg$/i.test(f.name)) { toast.info("ไฟล์ SVG เป็นเวกเตอร์อยู่แล้ว — เปิดในคลังไฟล์ได้เลย"); return; }
    if (!ACCEPT.test(f.name) && !f.type.startsWith("image/")) { toast.warning("รับเฉพาะรูป PNG / JPG / WebP"); return; }
    setErr(null); setRes(null); setLoading("กำลังอ่านรูป…");
    try {
      const img = await loadRawImage(f, 4000);
      const name = (f.name || "รูปที่วาง.png").replace(/\.[^.]+$/, "") || "รูปที่วาง";
      setSrc((old) => { if (old) URL.revokeObjectURL(old.url); return { name, url: URL.createObjectURL(f), img, size: f.size, from }; });
      setChecker(hasTransparency(img));
    } catch (e) { setErr((e as Error).message || "อ่านรูปไม่ได้"); } finally { setLoading(null); }
  }, [toast]);
  /* รูปจากคลังรูปกลาง (T1) — ปุ่ม "เลือกจากคลังรูป" หรือเปิดหน้าด้วย ?asset=<id> */
  const takeAsset = useCallback(async (a: Pick<AssetRow, "url" | "file_name" | "title">) => {
    if (!a.url) { toast.warning("รายการนี้ไม่มีรูปให้แปลง"); return; }
    setErr(null); setLoading("กำลังโหลดรูปจากคลัง…");
    try {
      const blob = await fetchR2Blob(a.url);
      const name = a.file_name || `${a.title || "รูปจากคลัง"}.png`;
      setLoading(null);
      await takeFile(new File([blob], name, { type: blob.type || "image/png" }), "library");
    } catch (e) { setLoading(null); setErr((e as Error).message || "โหลดรูปจากคลังไม่ได้"); }
  }, [takeFile, toast]);
  const assetParam = sp.get("asset");
  useEffect(() => {
    if (!assetParam) return;
    let off = false;
    (async () => {
      setLoading("กำลังโหลดรูปจากคลัง…");
      try {
        const r = await apiFetch(`/api/assets/${encodeURIComponent(assetParam)}`);
        const j = (await r.json().catch(() => ({}))) as { data?: AssetRow | null; error?: string | null };
        if (!r.ok || !j.data) throw new Error(r.status === 401 || r.status === 403 ? "ไม่มีสิทธิ์ดูรูปนี้ในคลังไฟล์" : j.error || "ไม่พบรูปในคลัง");
        if (!off) await takeAsset(j.data);
      } catch (e) { if (!off) { setLoading(null); setErr((e as Error).message); } }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetParam]);
  const drop = useFileDrop((files) => { if (files[0]) void takeFile(files[0]); }, { accept: "image/", paste: false, onReject: () => toast.warning("รับเฉพาะรูป PNG / JPG / WebP") });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (f) { e.preventDefault(); void takeFile(f, "paste"); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);
  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) { const b = await it.getType(type); await takeFile(new File([b], `รูปที่วาง.${type.split("/")[1] || "png"}`, { type }), "paste"); return; }
      }
      toast.info("ในคลิปบอร์ดยังไม่มีรูป — คัดลอกรูปก่อน แล้วกด Ctrl+V ในหน้านี้ได้เลย");
    } catch { toast.info("เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด — กด Ctrl+V ในหน้านี้แทน"); }
  };

  /* แปลงเบื้องหลัง (Web Worker · หน่วง 350ms หลังปรับค่า) · ปรับค่าใหม่ระหว่างแปลง = ยกเลิกงานเก่าทันที · กด "ยกเลิก" ได้ */
  useEffect(() => {
    if (!src) return;
    const id = ++runId.current;
    jobRef.current?.cancel(); jobRef.current = null;
    const t = setTimeout(() => {
      setErr(null); setProgress({ msg: "กำลังแปลง", pct: 0 });
      const job = traceInBackground(src.img, s, (msg, pct) => { if (id === runId.current) setProgress({ msg, pct }); });
      jobRef.current = job;
      job.promise
        .then((r) => { if (id === runId.current) setRes(r); })
        .catch((e) => { if (id === runId.current && !isTraceCancelled(e)) setErr((e as Error).message); })
        .finally(() => { if (id === runId.current) { setProgress(null); jobRef.current = null; } });
    }, 350);
    return () => clearTimeout(t);
  }, [src, s]);
  useEffect(() => () => jobRef.current?.cancel(), []);
  const cancelTrace = () => {
    runId.current++;
    jobRef.current?.cancel(); jobRef.current = null;
    setProgress(null);
    toast.info(res ? "ยกเลิกแล้ว — ยังเห็นผลรอบก่อน · ปรับค่าเมื่อไรจะแปลงใหม่" : "ยกเลิกแล้ว — ปรับค่า (เช่น ลดจำนวนสี) แล้วจะแปลงใหม่");
  };

  const svgUrl = useMemo(() => (res ? URL.createObjectURL(new Blob([res.svg], { type: "image/svg+xml" })) : null), [res]);
  useEffect(() => () => { if (svgUrl) URL.revokeObjectURL(svgUrl); }, [svgUrl]);
  // เส้นอย่างเดียว: ขอบของทุกชิ้น (ไม่เติมสี)
  const outlineUrl = useMemo(() => {
    if (!res || mode !== "outline") return null;
    const d = res.layers.map((l) => l.d).join(" ");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${res.width}" height="${res.height}" viewBox="0 0 ${res.width} ${res.height}"><path d="${d}" fill="none" stroke="#2B55C8" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg>`;
    return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  }, [res, mode]);
  useEffect(() => () => { if (outlineUrl) URL.revokeObjectURL(outlineUrl); }, [outlineUrl]);
  const warnings = useMemo(() => (src ? qualityWarnings(src.img, res, s) : []), [src, res, s]);
  const qual = quality(res);
  const swatches = useMemo(() => Array.from(new Set((res?.layers ?? []).map((l) => l.color))), [res]);

  // ลากแถบเลื่อนต่อเนื่อง = นับเป็น 1 ขั้นย้อน (เว้น 0.8 วินาที)
  const change = (patch: Partial<TraceSettings> | ((x: TraceSettings) => TraceSettings)) => {
    const now = Date.now();
    if (now - lastPush.current > 800) setHistory((h) => [...h.slice(-29), { preset, s }]);
    lastPush.current = now;
    setS(typeof patch === "function" ? patch(s) : { ...s, ...patch }); setPreset("custom");
  };
  const pickJob = (k: string) => { const j = TRACE_JOBS.find((x) => x.key === k); if (!j) return; setHistory((h) => [...h.slice(-29), { preset, s }]); setPreset(k); setS(j.s); };
  const undo = () => { const prev = history[history.length - 1]; if (!prev) return; setHistory(history.slice(0, -1)); setS(prev.s); setPreset(prev.preset); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ" && !(e.target as HTMLElement)?.closest?.("input[type=text],textarea")) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const finalSvg = useCallback(() => {
    if (!res || !src) return "";
    let ref: string | null = null;
    if (withRef) {
      const long = Math.max(src.img.width, src.img.height);
      const k = Math.min(1, 1600 / long);
      ref = rawToDataUrl(k < 1 ? resizeRaw(src.img, src.img.width * k, src.img.height * k) : src.img);
    }
    return buildTraceSvg(res, { title: src.name, refDataUrl: ref });
  }, [res, src, withRef]);
  const download = () => {
    if (!res || !src) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([finalSvg()], { type: "image/svg+xml" }));
    a.download = `${src.name}-vector.svg`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  /** บันทึกเข้าคลังไฟล์ (ผลเดิมบันทึกแล้ว = ใช้ไฟล์เดิม ไม่สร้างซ้ำ) */
  const saveToLibrary = async (then: "save" | "editor") => {
    if (!res || !src) return;
    if (saved?.res === res) { if (then === "editor") router.push(`/design/vector/${saved.id}`); else toast.info("ผลนี้บันทึกในคลังไฟล์แล้ว"); return; }
    setSaving(then);
    try {
      const file = new File([finalSvg()], `${src.name}-vector.svg`, { type: "image/svg+xml" });
      const row = await uploadVectorBlob(file, { kind: "original", tags: ["แปลงจากรูป"] });
      setSaved({ res, id: row.id });
      if (then === "editor") { toast.success("บันทึกเป็นงานใหม่ในคลังแล้ว — กำลังเปิดตัวแก้ไข"); router.push(`/design/vector/${row.id}`); }
      else toast.success("บันทึกเข้าคลังไฟล์แล้ว (ป้าย \"แปลงจากรูป\") — ลบได้ที่คลังไฟล์ · กู้คืนได้จากถังขยะ");
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(null); }
  };
  const clear = () => { if (src) URL.revokeObjectURL(src.url); setSrc(null); setRes(null); setErr(null); setSaved(null); };

  const ready = !!res && !progress;
  const noSaveWhy = !canSave ? "ต้องมีสิทธิ์แก้ Vector Editor" : !res ? "รอผลแปลงก่อน" : res.stats.paths === 0 ? "ยังไม่ได้เส้น" : undefined;

  /* ───── ส่วนประกอบ ───── */
  const btn = "h-9 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] disabled:opacity-40";
  const slider = (label: string, value: string, v: number, min: number, max: number, on: (n: number) => void, step = 1) => (
    <label className="block text-[13px]">
      <div className="flex justify-between"><span>{label}</span><b className="font-medium tabular-nums">{value}</b></div>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} aria-label={label} className="w-full" />
    </label>
  );
  const toggle = (label: string, on: boolean, flip: () => void) => (
    <button type="button" role="switch" aria-checked={on} onClick={flip} className="flex items-center gap-2.5 text-left text-[13px]">
      <span className={`relative h-5 w-[34px] shrink-0 rounded-full ${on ? "bg-[#2B55C8]" : "bg-[#CFCEC8]"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-4" : "left-0.5"}`} /></span>
      {label}
    </button>
  );
  const check = (label: string, v: boolean, on: (b: boolean) => void, hint?: string) => (
    <label className="flex items-start gap-2 text-[13px] text-[#3E3E3A]"><input type="checkbox" className="mt-0.5" checked={v} onChange={(e) => on(e.target.checked)} /><span>{label}{hint && <span className="block text-[11px] text-[#A8A7A1]">{hint}</span>}</span></label>
  );
  const nColors = uiColors(s);
  const settings = (
    <div className="flex flex-col gap-4">
      <section>
        <div className="mb-2 flex items-center text-xs font-semibold text-[#3E3E3A]"><span className="flex-1">1 · เลือกแบบงาน</span>
          {preset === "custom" && <span className="rounded-full border border-dashed border-[#BEBDB7] px-2 py-0.5 text-[11px] font-normal text-[#6B6B66]">ปรับเอง</span>}</div>
        <div className="grid grid-cols-2 gap-2">
          {TRACE_JOBS.map((j) => {
            const on = preset === j.key;
            return (
              <button key={j.key} type="button" title={j.hint} onClick={() => pickJob(j.key)} aria-pressed={on}
                className={`flex flex-col items-start gap-[3px] rounded-[10px] p-2.5 text-left ${on ? "border-2 border-[#2B55C8] bg-[#EEF2FD] text-[#1D3E9A]" : "border border-[#E6E5E1] bg-white text-[#3E3E3A]"}`}>
                <svg width="40" height="28" viewBox="0 0 40 28" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d={j.icon} /></svg>
                <span className="text-[13px] font-medium">{j.th}</span>
                <span className="text-[11px] leading-tight text-[#8A8984]">{j.sub}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <div className="text-xs font-semibold text-[#3E3E3A]">2 · ปรับละเอียด</div>
        {slider("จำนวนสี", nColors === 1 ? "1 (สีเดียว)" : String(nColors), nColors, 1, 12, (n) => change((x) => withUiColors(x, n)))}
        {slider("ความละเอียดเส้น", DETAIL_LABELS[(s.detail ?? 3) - 1], s.detail ?? 3, 1, 5, (n) => change({ detail: n }))}
        {slider("มุมโค้งมน", `${s.smooth}%`, s.smooth, 0, 100, (n) => change({ smooth: n }), 10)}
        {slider("ตัดจุดเล็กกว่า", `${s.speckle} px`, s.speckle, 0, 20, (n) => change({ speckle: n }))}
        {toggle("ลบพื้นหลังสีขาว", s.dropBg, () => change({ dropBg: !s.dropBg }))}
        {toggle("รวมสีที่ใกล้กันอัตโนมัติ", !!s.mergeNear, () => change({ mergeNear: !s.mergeNear }))}
      </section>
      <section>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center text-xs font-semibold text-[#6B6B66]">
          <span className="flex-1 text-left">ตั้งค่าเพิ่ม</span><span>{more ? "▴" : "▾"}</span>
        </button>
        {more && (
          <div className="mt-2.5 flex flex-col gap-2.5">
            {s.mode === "mono" && <>
              {slider("ความเข้มของหมึก (สีเดียว)", String(s.threshold), s.threshold, 20, 240, (n) => change({ threshold: n }))}
              {check("หมึกสว่างบนพื้นเข้ม", s.invert, (b) => change({ invert: b }), "เช่น โลโก้ขาวบนพื้นดำ")}
            </>}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F0EFEB] p-1">
              {(["spline", "polygon"] as const).map((m) => (
                <button key={m} type="button" onClick={() => change({ curve: m })} className={`h-8 rounded-md text-xs ${s.curve === m ? "bg-white font-medium text-[#1C1C1B] shadow-sm" : "text-[#6B6B66]"}`}>{m === "spline" ? "เส้นโค้ง" : "เส้นตรงหักมุม"}</button>
              ))}
            </div>
            {check("ขยายรูปเล็ก ×2", s.upscale, (b) => change({ upscale: b }), "ช่วยให้ขอบเนียนขึ้น")}
            {check("ลดจุดรบกวน", s.denoise, (b) => change({ denoise: b }), "ช่วยรูป JPG ที่มีเม็ดสี")}
            {check("ใส่รูปต้นฉบับเป็นชั้นอ้างอิง (จาง)", withRef, setWithRef, "ตอนบันทึก/ดาวน์โหลด · ลบชั้นนี้ในตัวแก้ไขได้")}
          </div>
        )}
      </section>
      <div className="flex gap-2">
        <button type="button" onClick={undo} disabled={!history.length} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs disabled:opacity-40">↶ ย้อนค่า</button>
        <button type="button" onClick={() => pickJob(preset === "custom" ? DEFAULT_JOB.key : preset)} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs">คืนค่าแบบงาน</button>
      </div>
      {warnings.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {warnings.map((w, i) => (
            <div key={i} className={`flex gap-1.5 rounded-lg p-2 text-xs ${w.level === "warn" ? "bg-[#FFF6E5] text-[#8A5A00]" : "bg-[#EEF2FC] text-[#2B4A9A]"}`}>
              <Icon value={w.level === "warn" ? "i:alert-triangle" : "i:info-circle"} size={14} /><span>{w.text}</span>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-[10px] bg-[#F6F6F4] px-3 py-2.5 text-xs leading-relaxed text-[#5E5E59]">แปลงในเครื่องคุณ ไม่ส่งรูปออกนอกระบบ · ปรับค่าแล้วผลเปลี่ยนเองใน 1-2 วินาที</div>
    </div>
  );
  const changeMenu = (cls: string, label = "เปลี่ยนรูป") => (
    <Popover align="right" panelClassName="w-56 p-1.5" trigger={(t) => <button type="button" onClick={t} className={cls}>{label}</button>}>
      {(close) => (
        <div className="flex flex-col text-[13px]">
          <button type="button" className="rounded-md px-2.5 py-2 text-left hover:bg-[#F3F2EF]" onClick={() => { close(); fileRef.current?.click(); }}>อัปโหลดจากเครื่อง</button>
          <button type="button" className="rounded-md px-2.5 py-2 text-left hover:bg-[#F3F2EF]" onClick={() => { close(); setPickOpen(true); }}>เลือกจากคลังรูป</button>
          <button type="button" className="rounded-md px-2.5 py-2 text-left hover:bg-[#F3F2EF]" onClick={() => { close(); void pasteFromClipboard(); }}>วางจากคลิปบอร์ด <span className="text-[11px] text-[#8A8984]">(Ctrl+V)</span></button>
          {src && <button type="button" className="rounded-md px-2.5 py-2 text-left text-[#A32626] hover:bg-[#FDECEC]" onClick={() => { close(); clear(); }}>เอารูปออก</button>}
        </div>
      )}
    </Popover>
  );
  const meta = src ? `${src.name} · ${src.img.width} × ${src.img.height} px · ${fmtSize(src.size)} · ${FROM_LABEL[src.from]}` : "PNG / JPG / WebP → เวกเตอร์ · ทำในเครื่อง ฟรี";
  const viewTabs = (
    <div role="tablist" aria-label="มุมมอง" className="flex gap-1 rounded-[10px] bg-[#ECEBE7] p-[3px]">
      {COMPARE_MODES.map((m) => (
        <button key={m.key} type="button" role="tab" aria-selected={mode === m.key} onClick={() => setMode(m.key)}
          className={`h-[30px] rounded-lg px-3 text-[13px] ${mode === m.key ? "bg-white font-medium text-[#1C1C1B]" : "text-[#5E5E59]"} ${phone ? "px-2 text-xs" : ""}`}>{m.th}</button>
      ))}
    </div>
  );
  const progressBar = progress && (
    <span className="inline-flex items-center gap-2 text-[13px] text-[#1D3E9A]">
      {!phone && <span className="h-1.5 w-[120px] overflow-hidden rounded-full bg-[#DCE5FB]"><span className="block h-1.5 bg-[#2B55C8] transition-all" style={{ width: `${Math.max(4, progress.pct)}%` }} /></span>}
      <span className="whitespace-nowrap">{phone ? `${progress.pct}%` : `${progress.msg} ${progress.pct}%`}</span>
      <button type="button" onClick={cancelTrace} className="h-7 rounded-md border border-[#DCDBD6] bg-white px-2.5 text-xs text-[#1C1C1B]">ยกเลิก</button>
    </span>
  );
  const zoomCtl = !phone && (
    <div className="flex items-center gap-1">
      {(["fit", 1, 2] as const).map((z) => (
        <button key={String(z)} type="button" onClick={() => setZoom(z)} className={`h-7 rounded-md px-2 text-xs ${zoom === z ? "bg-[#1C1C1B] text-white" : "text-[#6B6B66] hover:bg-[#ECEBE7]"}`}>{z === "fit" ? "พอดีจอ" : `ซูม ${z * 100}%`}</button>
      ))}
      <button type="button" onClick={() => setChecker(!checker)} aria-pressed={checker} className={`h-7 rounded-md px-2 text-xs ${checker ? "bg-[#1C1C1B] text-white" : "text-[#6B6B66] hover:bg-[#ECEBE7]"}`}>พื้นตาราง</button>
    </div>
  );
  const statsBar = (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border bg-white px-3.5 py-2.5 text-[13px] ${phone ? "mx-3" : ""}`} style={{ borderColor: BORDER }}>
      <span className="text-[#6B6B66]">ผลลัพธ์</span>
      {res ? <>
        <span><b className="font-semibold">{res.stats.paths.toLocaleString()}</b> ชิ้น</span>
        <span><b className="font-semibold">{res.stats.nodes.toLocaleString()}</b> จุด</span>
        <span className="inline-flex flex-wrap items-center gap-1" aria-label={`${swatches.length} สี`}>
          {swatches.slice(0, 12).map((c) => <span key={c} title={c} className="h-[18px] w-[18px] rounded-[5px] border border-[#E6E5E1]" style={{ background: c }} />)}
        </span>
        <span className="flex-1" />
        {qual && <span className={`rounded-full px-2.5 py-[3px] text-xs ${TONE[qual.tone]}`}>{qual.text}</span>}
      </> : <span className="text-[#A8A7A1]">{src ? "กำลังรอผลแปลง…" : "ยังไม่มีรูป"}</span>}
    </div>
  );
  const empty = (
    <div {...drop.zone("trace")} className="relative flex h-full min-h-[300px] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className={`flex w-full max-w-lg flex-col items-center gap-3 rounded-2xl border-2 border-dashed bg-white p-8 ${drop.over === "trace" ? "border-[#2B55C8] bg-[#EEF2FC]" : "border-[#DCDBD6]"}`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F0EFEB]"><Icon value="i:scan" size={24} /></div>
        <div className="text-[15px] font-semibold text-[#1C1C1B]">วางรูปที่จะแปลงเป็นเส้น</div>
        <div className="text-[13px] text-[#6B6B66]">ลากรูปมาวาง · กด Ctrl+V · หรือเลือกไฟล์ (PNG / JPG / WebP)</div>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="h-10 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white">เลือกรูป</button>
          <button type="button" onClick={() => setPickOpen(true)} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-4 text-sm text-[#1C1C1B]">เลือกจากคลังรูป</button>
        </div>
        <div className="text-[11px] text-[#A8A7A1]">เลือกแบบงานด้านซ้ายก่อนก็ได้ · แปลงในเครื่องนี้ ไม่ส่งรูปออกไปที่ไหน</div>
      </div>
      {err && <div className="text-sm text-[#A32626]">{err}</div>}
      {loading && <div className="text-sm text-[#6B6B66]">{loading}</div>}
    </div>
  );
  const stage = src ? (
    <div {...drop.zone("trace")} className="relative min-h-0 flex-1 overflow-hidden rounded-xl border bg-white"
      style={{ borderColor: BORDER, backgroundImage: "radial-gradient(#E4E3DF 1px, transparent 1px)", backgroundSize: "16px 16px" }}>
      <CompareView srcUrl={src.url} svgUrl={svgUrl} outlineUrl={outlineUrl} width={src.img.width} height={src.img.height} mode={mode} zoom={phone ? "fit" : zoom} checker={checker} />
      {!res && progress && <div className="absolute inset-0 flex items-center justify-center bg-white/60 text-sm text-[#3E3E3A]">{progress.msg} {progress.pct}%</div>}
      {err && <div className="absolute left-3 top-3 rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#A32626]">{err}</div>}
      {loading && <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm text-[#3E3E3A]">{loading}</div>}
      <FileDropHint show={!!drop.over} label="วางเพื่อเปลี่ยนรูป" />
    </div>
  ) : empty;
  const picker = pickOpen && (
    <AssetPicker open onClose={() => setPickOpen(false)} typeFilter="image" title="เลือกรูปที่จะแปลงเป็นเส้น" favoriteKey="vector-trace" rememberAlbum
      onSelect={(rows) => { setPickOpen(false); if (rows[0]) void takeAsset(rows[0]); }} />
  );
  const fileInput = <><input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFile(f); }} />{picker}</>;

  /* ───── มือถือ ───── */
  if (phone) {
    const jobLabel = TRACE_JOBS.find((j) => j.key === preset)?.th ?? "ปรับเอง";
    return (
      <VectorPageLayout active="trace">
        {fileInput}
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col bg-[#F4F4F2]">
          <div className="flex items-center gap-2 border-b bg-white px-3 py-2.5" style={{ borderColor: BORDER }}>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">แปลงรูปเป็นเส้น</div>
              <div className="truncate text-[11px] text-[#6B6B66]" title={meta}>{meta}</div>
            </div>
            {changeMenu("h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs", src ? "เปลี่ยนรูป" : "ใส่รูป")}
            <button type="button" onClick={download} disabled={!ready} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs disabled:opacity-40">SVG</button>
          </div>
          {src && <div className="flex items-center gap-2 px-3 pt-2.5">{viewTabs}<span className="flex-1" />{progressBar}</div>}
          <div className="flex h-[52vh] min-h-[260px] flex-col p-3">{stage}</div>
          {src && statsBar}
          <div className="flex-1" />
          <div className="sticky bottom-0 mt-3 flex gap-2 border-t bg-white p-3" style={{ borderColor: BORDER }}>
            <button type="button" onClick={() => setSheet(true)} className="h-10 min-w-0 flex-1 truncate rounded-lg border border-[#DCDBD6] bg-white px-2 text-[13px]">ตั้งค่า · {jobLabel}</button>
            <button type="button" onClick={() => void saveToLibrary("save")} disabled={!ready || !!saving || !!noSaveWhy} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] disabled:opacity-40">{saving === "save" ? "…" : "บันทึก"}</button>
            <button type="button" onClick={() => void saveToLibrary("editor")} disabled={!ready || !!saving || !!noSaveWhy} className="h-10 rounded-lg bg-[#1C1C1B] px-3 text-[13px] font-medium text-white disabled:opacity-40">{saving === "editor" ? "กำลังเปิด…" : "เปิดใน Editor"}</button>
          </div>
        </div>
        <BottomSheet open={sheet} onClose={() => setSheet(false)} title="ตั้งค่าการแปลง" subtitle={progress ? `${progress.msg} ${progress.pct}%` : "ปรับแล้วผลเปลี่ยนเอง"} backKey="trace-settings">
          <div className="p-4">{settings}</div>
        </BottomSheet>
      </VectorPageLayout>
    );
  }

  /* ───── PC ───── */
  return (
    <VectorPageLayout active="trace">
      {fileInput}
      <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 flex-col bg-[#F4F4F2]">
        <header className="flex h-[60px] shrink-0 items-center gap-3 border-b bg-white px-5" style={{ borderColor: BORDER }}>
          <div className="min-w-0 flex-1">
            <div className="text-base font-semibold">แปลงรูปเป็นเส้น</div>
            <div className="truncate text-xs text-[#6B6B66]" title={meta}>{meta}</div>
          </div>
          {changeMenu(btn, src ? "เปลี่ยนรูป" : "ใส่รูป")}
          <button type="button" onClick={download} disabled={!ready} className={btn}>ดาวน์โหลด SVG</button>
          <button type="button" onClick={() => void saveToLibrary("save")} disabled={!ready || !!saving || !!noSaveWhy} title={noSaveWhy} className={btn}>
            {saving === "save" ? "กำลังบันทึก…" : saved?.res === res && res ? "บันทึกแล้ว ✓" : "บันทึกเข้าคลังไฟล์"}</button>
          <button type="button" onClick={() => void saveToLibrary("editor")} disabled={!ready || !!saving || !!noSaveWhy} title={noSaveWhy ?? "บันทึกเข้าคลังไฟล์ แล้วเปิดตัวแก้ไข"}
            className="h-9 rounded-lg bg-[#1C1C1B] px-4 text-[13px] font-medium text-white disabled:opacity-40">{saving === "editor" ? "กำลังเปิด…" : "เปิดต่อใน Editor"}</button>
        </header>
        <div className="flex min-h-0 flex-1">
          <aside className="w-[300px] shrink-0 overflow-y-auto overscroll-contain border-r bg-white p-4" style={{ borderColor: BORDER }}>{settings}</aside>
          <section className="flex min-w-0 flex-1 flex-col gap-3 px-[18px] py-3.5">
            <div className="flex items-center gap-2">
              {viewTabs}
              <span className="flex-1" />
              {progressBar}
              {zoomCtl}
            </div>
            {stage}
            {statsBar}
          </section>
        </div>
      </div>
    </VectorPageLayout>
  );
}
