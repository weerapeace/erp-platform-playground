"use client";
/**
 * แปลงรูปเป็นเส้น — PNG/JPG/WebP → เวกเตอร์ ในเบราว์เซอร์ (vtracer · ฟรี · ไม่ส่งรูปออกนอกเครื่อง)
 *   รอบออกแบบใหม่ (เจ้าของอนุมัติ 2026-12-10 · mock docs/vector-editor/design/RedesignTrace.dc.html)
 *   PC: หัว (ชื่อไฟล์/ขนาด/ที่มา · เปลี่ยนรูป · ดาวน์โหลด · บันทึกเข้าคลัง · เปิดต่อใน Editor)
 *       ซ้าย 300px: 1 เลือกแบบงาน (6 แบบ) · 2 ปรับละเอียด (จำนวนสี/ความละเอียด/มุมโค้งมน/ตัดจุดเล็ก + สวิตช์) · ตั้งค่าเพิ่ม
 *       กลาง: มุมมอง เทียบ/ต้นฉบับ/ผลลัพธ์/เส้นอย่างเดียว · ซูม · แถบความคืบหน้า + ยกเลิก
 *       ล่าง: จำนวนชิ้น · จุด · สีที่ได้ · ป้ายคุณภาพ (จากตัวเลขจริง)
 *   มือถือ: หัวย่อ · ภาพ · แถบผล · แถบปุ่มติดล่าง (ตั้งค่า = แผ่นล่าง)
 *   AI เพิ่มความคม (เจ้าของเลือกแบบ A + ข้อ 1,2,5 · 2026-12-26): ปิด/2×/4× ในแผงซ้าย · เตือนรูปเล็ก · สลับดูก่อน/หลัง AI · ภาพอยู่ใน WorkStage กลาง
 *   แปลงใหม่เองหลังปรับค่า (หน่วง 350ms) ใน Web Worker (T3) · จำแบบงานล่าสุดต่อผู้ใช้ (ในเครื่อง)
 */
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { WorkStage, useWorkStage } from "@/components/work-stage";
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
  DETAIL_LABELS, DETAIL_LABELS_EN, TRACE_JOBS, buildTraceSvg, hasTransparency, qualityWarnings, resizeRaw, uiColors, withUiColors,
  type TraceResult, type TraceSettings,
} from "@/lib/vector-editor/trace-color";
import { sharpenChoices, sharpenRaw, sharpenSuggest, type SharpenFactor } from "@/lib/vector-editor/trace-sharpen";
import { onnxAvailable } from "@/lib/onnx-run";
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
const fromLabel = (f: From) => (f === "upload" ? tr("อัปโหลดจากเครื่อง", "Uploaded") : f === "library" ? tr("จากคลังรูป", "From image library") : tr("วางจากคลิปบอร์ด", "Pasted"));
type Ai = 0 | SharpenFactor;
type Snap = { preset: string; s: TraceSettings; ai: Ai };
/** ข้อความความคืบหน้าจากตัวแปลง (Web Worker ไม่รู้ภาษา) → ภาษาปัจจุบัน */
const stepText = (m: string) => {
  const c = /^แปลงสีที่ (\S+)$/.exec(m);
  if (c) return tr(m, `Tracing colour ${c[1]}`);
  const en: Record<string, string> = { "กำลังแปลง": "Tracing", "เตรียมภาพ": "Preparing", "แปลงเป็นเส้น": "Tracing lines", "ลดสี": "Reducing colours", "เสร็จ": "Done" };
  return tr(m, en[m] ?? "Tracing");
};
type Src = { name: string; url: string; img: RawImage; size: number; from: From };
const DEFAULT_JOB = TRACE_JOBS[0];
const memoKey = (uid: string | undefined) => `vector-trace:job:${uid ?? "me"}`;
const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** ป้ายคุณภาพจากตัวเลขจริง */
function quality(r: TraceResult | null): { text: string; tone: "ok" | "warn" | "info" } | null {
  if (!r) return null;
  if (r.stats.paths === 0) return { text: tr("ไม่ได้เส้นเลย ลองเพิ่มจำนวนสี/ความเข้ม", "No lines found — try more colours or darker ink"), tone: "warn" };
  if (r.stats.nodes > 20000) return { text: tr("จุดเยอะ ไฟล์หนัก ลองลดความละเอียด", "Too many points, heavy file — lower the detail"), tone: "warn" };
  if (r.stats.nodes > 8000 || r.stats.paths > 1500) return { text: tr("จุดค่อนข้างเยอะ แก้ต่อได้แต่ช้าหน่อย", "Quite a few points — editable but slower"), tone: "info" };
  return { text: tr("จุดพอดี เหมาะส่งผลิต", "Good point count, ready for production"), tone: "ok" };
}
const TONE = { ok: "bg-[#E3F2E8] text-[#1E5A33]", warn: "bg-[#FBF0D9] text-[#6E4300]", info: "bg-[#EEF2FD] text-[#1D3E9A]" };

export function TraceView() {
  const { can, permsReady } = useAuth();
  const t = useT();
  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <div className="p-8 text-sm text-[#6B6B66]">{t("คุณไม่มีสิทธิ์ใช้ Vector Editor", "You don't have access to Vector Editor")}</div>;
  return <TraceInner canSave={can("vector.edit")} />;
}

function TraceInner({ canSave }: { canSave: boolean }) {
  const router = useRouter();
  const t = useT();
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
  const [split, setSplit] = useState(50);
  /* AI เพิ่มความคม: ai = เท่าที่เลือก · aiBefore = กำลังดู "ก่อนใช้ AI" · รูปที่คมแล้วเก็บไว้ในหน้า (ปิด/เปิดใหม่ไม่ต้องรอ) */
  const [ai, setAi] = useState<Ai>(0);
  const [aiBefore, setAiBefore] = useState(false);
  const [aiRun, setAiRun] = useState<{ factor: SharpenFactor; pct: number; msg: string } | null>(null);
  const [aiHintOff, setAiHintOff] = useState(false);
  const [aiOk, setAiOk] = useState(false);
  useEffect(() => { setAiOk(onnxAvailable()); }, []);
  const sharp = useRef<Partial<Record<SharpenFactor, RawImage>>>({});
  const aiAbort = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, TraceResult>());   // ผลแปลงล่าสุด → สลับก่อน/หลัง AI ได้ทันที
  const factor: 1 | SharpenFactor = ai && !aiBefore ? ai : 1;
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
  const [history, setHistory] = useState<Snap[]>([]);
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

  /** รูปใหม่/เอารูปออก = หยุด AI + ทิ้งรูปที่คมของรูปเก่า */
  const resetAi = useCallback(() => {
    aiAbort.current?.abort(); aiAbort.current = null;
    sharp.current = {}; cache.current.clear();
    setAi(0); setAiBefore(false); setAiRun(null); setAiHintOff(false);
  }, []);
  useEffect(() => () => aiAbort.current?.abort(), []);

  /* รับรูป */
  const takeFile = useCallback(async (f: File, from: From = "upload") => {
    if (/svg/i.test(f.type) || /\.svg$/i.test(f.name)) { toast.info(tr("ไฟล์ SVG เป็นเวกเตอร์อยู่แล้ว — เปิดในคลังไฟล์ได้เลย", "SVG is already a vector — open it in the file library")); return; }
    if (!ACCEPT.test(f.name) && !f.type.startsWith("image/")) { toast.warning(tr("รับเฉพาะรูป PNG / JPG / WebP", "PNG / JPG / WebP images only")); return; }
    setErr(null); setRes(null); setLoading(tr("กำลังอ่านรูป…", "Reading image…"));
    try {
      const img = await loadRawImage(f, 4000);
      const name = (f.name || "รูปที่วาง.png").replace(/\.[^.]+$/, "") || "รูปที่วาง";
      setSrc((old) => { if (old) URL.revokeObjectURL(old.url); return { name, url: URL.createObjectURL(f), img, size: f.size, from }; });
      resetAi();
      setChecker(hasTransparency(img));
    } catch (e) { setErr((e as Error).message || tr("อ่านรูปไม่ได้", "Can't read this image")); } finally { setLoading(null); }
  }, [toast, resetAi]);
  /* รูปจากคลังรูปกลาง (T1) — ปุ่ม "เลือกจากคลังรูป" หรือเปิดหน้าด้วย ?asset=<id> */
  const takeAsset = useCallback(async (a: Pick<AssetRow, "url" | "file_name" | "title">) => {
    if (!a.url) { toast.warning(tr("รายการนี้ไม่มีรูปให้แปลง", "This item has no image to trace")); return; }
    setErr(null); setLoading(tr("กำลังโหลดรูปจากคลัง…", "Loading from the library…"));
    try {
      const blob = await fetchR2Blob(a.url);
      const name = a.file_name || `${a.title || "รูปจากคลัง"}.png`;
      setLoading(null);
      await takeFile(new File([blob], name, { type: blob.type || "image/png" }), "library");
    } catch (e) { setLoading(null); setErr((e as Error).message || tr("โหลดรูปจากคลังไม่ได้", "Can't load the image from the library")); }
  }, [takeFile, toast]);
  const assetParam = sp.get("asset");
  useEffect(() => {
    if (!assetParam) return;
    let off = false;
    (async () => {
      setLoading(tr("กำลังโหลดรูปจากคลัง…", "Loading from the library…"));
      try {
        const r = await apiFetch(`/api/assets/${encodeURIComponent(assetParam)}`);
        const j = (await r.json().catch(() => ({}))) as { data?: AssetRow | null; error?: string | null };
        if (!r.ok || !j.data) throw new Error(r.status === 401 || r.status === 403 ? tr("ไม่มีสิทธิ์ดูรูปนี้ในคลังไฟล์", "You don't have access to this image") : j.error || tr("ไม่พบรูปในคลัง", "Image not found in the library"));
        if (!off) await takeAsset(j.data);
      } catch (e) { if (!off) { setLoading(null); setErr((e as Error).message); } }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetParam]);
  const drop = useFileDrop((files) => { if (files[0]) void takeFile(files[0]); }, { accept: "image/", paste: false, onReject: () => toast.warning(tr("รับเฉพาะรูป PNG / JPG / WebP", "PNG / JPG / WebP images only")) });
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
      toast.info(tr("ในคลิปบอร์ดยังไม่มีรูป — คัดลอกรูปก่อน แล้วกด Ctrl+V ในหน้านี้ได้เลย", "No image in the clipboard — copy one, then press Ctrl+V here"));
    } catch { toast.info(tr("เบราว์เซอร์ไม่ให้อ่านคลิปบอร์ด — กด Ctrl+V ในหน้านี้แทน", "The browser blocked clipboard access — press Ctrl+V here instead")); }
  };

  /* แปลงเบื้องหลัง (Web Worker · หน่วง 350ms หลังปรับค่า) · ปรับค่าใหม่ระหว่างแปลง = ยกเลิกงานเก่าทันที · กด "ยกเลิก" ได้ */
  useEffect(() => {
    if (!src) return;
    const id = ++runId.current;
    jobRef.current?.cancel(); jobRef.current = null;
    const key = `${factor}|${JSON.stringify(s)}`;
    const hit = cache.current.get(key);
    if (hit) { setErr(null); setProgress(null); setRes(hit); return; }
    const input = factor > 1 ? sharp.current[factor as SharpenFactor] ?? src.img : src.img;
    const conf = input === src.img ? s : { ...s, srcScale: factor };
    const timer = setTimeout(() => {
      setErr(null); setProgress({ msg: "กำลังแปลง", pct: 0 });
      const job = traceInBackground(input, conf, (msg, pct) => { if (id === runId.current) setProgress({ msg, pct }); });
      jobRef.current = job;
      job.promise
        .then((r) => {
          if (id !== runId.current) return;
          cache.current.set(key, r);
          if (cache.current.size > 6) cache.current.delete(cache.current.keys().next().value!);
          setRes(r);
        })
        .catch((e) => { if (id === runId.current && !isTraceCancelled(e)) setErr((e as Error).message); })
        .finally(() => { if (id === runId.current) { setProgress(null); jobRef.current = null; } });
    }, 350);
    return () => clearTimeout(timer);
  }, [src, s, factor]);
  useEffect(() => () => jobRef.current?.cancel(), []);
  const cancelTrace = () => {
    runId.current++;
    jobRef.current?.cancel(); jobRef.current = null;
    setProgress(null);
    toast.info(res ? tr("ยกเลิกแล้ว — ยังเห็นผลรอบก่อน · ปรับค่าเมื่อไรจะแปลงใหม่", "Cancelled — still showing the previous result. Change a setting to trace again") : tr("ยกเลิกแล้ว — ปรับค่า (เช่น ลดจำนวนสี) แล้วจะแปลงใหม่", "Cancelled — change a setting (e.g. fewer colours) to trace again"));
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
  const warnings = useMemo(() => (src ? qualityWarnings(src.img, res, s, { ai: factor > 1 }) : []), [src, res, s, factor]);
  const qual = quality(res);
  const swatches = useMemo(() => Array.from(new Set((res?.layers ?? []).map((l) => l.color))), [res]);

  // ลากแถบเลื่อนต่อเนื่อง = นับเป็น 1 ขั้นย้อน (เว้น 0.8 วินาที)
  const change = (patch: Partial<TraceSettings> | ((x: TraceSettings) => TraceSettings)) => {
    const now = Date.now();
    if (now - lastPush.current > 800) setHistory((h) => [...h.slice(-29), { preset, s, ai }]);
    lastPush.current = now;
    setS(typeof patch === "function" ? patch(s) : { ...s, ...patch }); setPreset("custom");
  };
  const pickJob = (k: string) => { const j = TRACE_JOBS.find((x) => x.key === k); if (!j) return; setHistory((h) => [...h.slice(-29), { preset, s, ai }]); setPreset(k); setS(j.s); };
  const undo = () => { const prev = history[history.length - 1]; if (!prev) return; setHistory(history.slice(0, -1)); setS(prev.s); setPreset(prev.preset); setAi(prev.ai && sharp.current[prev.ai] ? prev.ai : 0); setAiBefore(false); };

  /* ───── AI เพิ่มความคม ───── */
  const applyAi = (n: Ai) => { setHistory((h) => [...h.slice(-29), { preset, s, ai }]); setAi(n); setAiBefore(false); };
  const cancelAi = () => { aiAbort.current?.abort(); aiAbort.current = null; setAiRun(null); };
  const pickAi = async (n: Ai) => {
    if (!src || (n === ai && !aiRun)) return;
    cancelAi();
    if (n === ai) return;
    if (n === 0 || sharp.current[n]) { applyAi(n); return; }
    const ac = new AbortController();
    aiAbort.current = ac;
    setAiRun({ factor: n, pct: 0, msg: tr("กำลังเตรียม AI…", "Preparing the AI…") });
    try {
      const out = await sharpenRaw(src.img, n, (p) => {
        if (ac.signal.aborted) return;
        setAiRun(p.downloading != null
          ? { factor: n, pct: Math.round(p.downloading), msg: tr("กำลังโหลด AI (ครั้งแรก 2.5 MB)", "Downloading the AI (first time, 2.5 MB)") }
          : { factor: n, pct: Math.round((p.done / p.total) * 100), msg: p.etaSec && p.done < p.total ? tr(`กำลังเพิ่มความคม · เหลือราว ${p.etaSec} วิ`, `Sharpening · about ${p.etaSec}s left`) : tr("กำลังเพิ่มความคม", "Sharpening") });
      }, ac.signal);
      if (ac.signal.aborted) return;
      sharp.current[n] = out;
      applyAi(n);
    } catch (e) {
      if (!ac.signal.aborted) { console.error("trace sharpen", e); toast.error(tr("AI เพิ่มความคมไม่สำเร็จ — ยังใช้รูปเดิมอยู่ ลองใหม่อีกครั้ง", "AI sharpening failed — still using the original image. Please try again")); }
    } finally { if (aiAbort.current === ac) { aiAbort.current = null; setAiRun(null); } }
  };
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
    if (saved?.res === res) { if (then === "editor") router.push(`/design/vector/${saved.id}`); else toast.info(tr("ผลนี้บันทึกในคลังไฟล์แล้ว", "This result is already saved")); return; }
    setSaving(then);
    try {
      const file = new File([finalSvg()], `${src.name}-vector.svg`, { type: "image/svg+xml" });
      const row = await uploadVectorBlob(file, { kind: "original", tags: ["แปลงจากรูป"] });
      setSaved({ res, id: row.id });
      if (then === "editor") { toast.success(tr("บันทึกเป็นงานใหม่ในคลังแล้ว — กำลังเปิดตัวแก้ไข", "Saved to the library — opening the editor")); router.push(`/design/vector/${row.id}`); }
      else toast.success(tr("บันทึกเข้าคลังไฟล์แล้ว (ป้าย \"แปลงจากรูป\") — ลบได้ที่คลังไฟล์ · กู้คืนได้จากถังขยะ", "Saved to the file library — you can delete it there and restore it from the trash"));
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(null); }
  };
  const clear = () => { if (src) URL.revokeObjectURL(src.url); setSrc(null); setRes(null); setErr(null); setSaved(null); resetAi(); };

  const ready = !!res && !progress;
  const noSaveWhy = !canSave ? t("ต้องมีสิทธิ์แก้ Vector Editor", "Needs Vector Editor edit access") : !res ? t("รอผลแปลงก่อน", "Wait for the result") : res.stats.paths === 0 ? t("ยังไม่ได้เส้น", "No lines yet") : undefined;

  const ws = useWorkStage({ prefKey: phone ? undefined : "vector-trace", content: { w: src?.img.width ?? 1, h: src?.img.height ?? 1 }, realScale: 1, pad: 30 });
  const aiChoices = src && aiOk ? sharpenChoices(src.img.width, src.img.height) : [];
  const suggest = src ? sharpenSuggest(src.img.width, src.img.height) : null;
  const aiSuggest = suggest && aiChoices.includes(suggest) ? suggest : null;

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
  const seg = (on: boolean) => `h-8 flex-1 rounded-md px-2 text-xs ${on ? "bg-white font-medium text-[#1C1C1B] shadow-sm" : "text-[#6B6B66]"}`;
  const aiBox = (
    <section className="flex flex-col gap-2 rounded-[10px] border border-[#C9D6F7] bg-[#F7F9FF] p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D3E9A]"><Icon value="i:sparkles" size={14} /><span className="flex-1">{t("AI เพิ่มความคม", "AI sharpen")}</span><span className="font-normal text-[#6B6B66]">{t("ฟรี · ในเครื่องนี้", "Free · on this device")}</span></div>
      {aiChoices.length > 0 ? (
        <div className="flex gap-1 rounded-lg bg-[#E9EDF8] p-1" role="group" aria-label={t("AI เพิ่มความคม", "AI sharpen")}>
          {([0, ...aiChoices] as Ai[]).map((n) => { const on = (aiRun?.factor ?? ai) === n; return <button key={n} type="button" aria-pressed={on} onClick={() => void pickAi(n)} className={seg(on)}>{n ? `${n}×` : t("ปิด", "Off")}</button>; })}
        </div>
      ) : <div className="text-xs text-[#6B6B66]">{aiOk ? t("รูปนี้ใหญ่พอแล้ว ไม่ต้องใช้ AI", "This image is already large enough") : t("เครื่องนี้ใช้ AI ในเบราว์เซอร์ไม่ได้", "This device can't run the in-browser AI")}</div>}
      {aiRun ? (
        <div className="flex items-center gap-2 text-xs text-[#1D3E9A]">
          <span className="min-w-0 flex-1">{aiRun.msg} {aiRun.pct}%<span className="mt-1 block h-1 overflow-hidden rounded-full bg-[#DCE5FB]"><span className="block h-1 bg-[#2B55C8] transition-all" style={{ width: `${Math.max(3, aiRun.pct)}%` }} /></span></span>
          <button type="button" onClick={cancelAi} className="h-7 rounded-md border border-[#DCDBD6] bg-white px-2.5 text-[#1C1C1B]">{t("ยกเลิก", "Cancel")}</button>
        </div>
      ) : ai ? (
        <>
          <div className="flex gap-1 rounded-lg bg-[#E9EDF8] p-1" role="group" aria-label={t("ดูก่อน/หลังใช้ AI", "Before / after AI")}>
            <button type="button" aria-pressed={aiBefore} onClick={() => setAiBefore(true)} className={seg(aiBefore)}>{t("ก่อนใช้ AI", "Before AI")}</button>
            <button type="button" aria-pressed={!aiBefore} onClick={() => setAiBefore(false)} className={seg(!aiBefore)}>{t("หลังใช้ AI", "After AI")}</button>
          </div>
          <div className="text-[11px] text-[#8A8984]">{t("ดาวน์โหลด/บันทึกได้ผลตามแบบที่กำลังดู", "Download and save use the version you are viewing")}</div>
        </>
      ) : aiChoices.length > 0 && <div className="text-[11px] text-[#8A8984]">{aiSuggest ? t(`รูปนี้เล็ก แนะนำ ${aiSuggest}×`, `Small image — ${aiSuggest}× recommended`) : t("ช่วยให้ขอบที่เบลอหรือแตกเรียบขึ้น", "Cleans up blurry or jagged edges")}</div>}
    </section>
  );
  const aiHint = src && aiSuggest && !ai && !aiRun && !aiHintOff && (
    <div className="flex items-center gap-2 rounded-lg bg-[#FFF6E5] px-3 py-2 text-xs text-[#8A5A00]">
      <Icon value="i:alert-triangle" size={14} />
      <span className="min-w-0 flex-1">{t(`รูปเล็ก (${src.img.width}×${src.img.height} px) เส้นอาจหยัก`, `Small image (${src.img.width}×${src.img.height} px) — lines may look jagged`)}</span>
      <button type="button" onClick={() => void pickAi(aiSuggest)} className="h-7 shrink-0 rounded-md bg-[#1C1C1B] px-2.5 font-medium text-white">{t(`เปิด AI ${aiSuggest}×`, `Use AI ${aiSuggest}×`)}</button>
      <button type="button" onClick={() => setAiHintOff(true)} aria-label={t("ปิดคำเตือน", "Dismiss")} className="h-7 w-7 shrink-0"><Icon value="i:x" size={14} /></button>
    </div>
  );
  const settings = (
    <div className="flex flex-col gap-4">
      <section>
        <div className="mb-2 flex items-center text-xs font-semibold text-[#3E3E3A]"><span className="flex-1">{t("1 · เลือกแบบงาน", "1 · Job type")}</span>
          {preset === "custom" && <span className="rounded-full border border-dashed border-[#BEBDB7] px-2 py-0.5 text-[11px] font-normal text-[#6B6B66]">{t("ปรับเอง", "Custom")}</span>}</div>
        <div className="grid grid-cols-2 gap-2">
          {TRACE_JOBS.map((j) => {
            const on = preset === j.key;
            return (
              <button key={j.key} type="button" title={t(j.hint, j.hintEn)} onClick={() => pickJob(j.key)} aria-pressed={on}
                className={`flex flex-col items-start gap-[3px] rounded-[10px] p-2.5 text-left ${on ? "border-2 border-[#2B55C8] bg-[#EEF2FD] text-[#1D3E9A]" : "border border-[#E6E5E1] bg-white text-[#3E3E3A]"}`}>
                <svg width="40" height="28" viewBox="0 0 40 28" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d={j.icon} /></svg>
                <span className="text-[13px] font-medium">{t(j.th, j.en)}</span>
                <span className="text-[11px] leading-tight text-[#8A8984]">{t(j.sub, j.subEn)}</span>
              </button>
            );
          })}
        </div>
      </section>
      {src && aiBox}
      <section className="flex flex-col gap-3">
        <div className="text-xs font-semibold text-[#3E3E3A]">{t("2 · ปรับละเอียด", "2 · Fine-tune")}</div>
        {slider(t("จำนวนสี", "Colours"), nColors === 1 ? t("1 (สีเดียว)", "1 (single)") : String(nColors), nColors, 1, 12, (n) => change((x) => withUiColors(x, n)))}
        {slider(t("ความละเอียดเส้น", "Line detail"), t(DETAIL_LABELS[(s.detail ?? 3) - 1], DETAIL_LABELS_EN[(s.detail ?? 3) - 1]), s.detail ?? 3, 1, 5, (n) => change({ detail: n }))}
        {slider(t("มุมโค้งมน", "Roundness"), `${s.smooth}%`, s.smooth, 0, 100, (n) => change({ smooth: n }), 10)}
        {slider(t("ตัดจุดเล็กกว่า", "Remove dots under"), `${s.speckle} px`, s.speckle, 0, 20, (n) => change({ speckle: n }))}
        {toggle(t("ลบพื้นหลังสีขาว", "Remove white background"), s.dropBg, () => change({ dropBg: !s.dropBg }))}
        {toggle(t("รวมสีที่ใกล้กันอัตโนมัติ", "Merge similar colours"), !!s.mergeNear, () => change({ mergeNear: !s.mergeNear }))}
      </section>
      <section>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center text-xs font-semibold text-[#6B6B66]">
          <span className="flex-1 text-left">{t("ตั้งค่าเพิ่ม", "More settings")}</span><span>{more ? "▴" : "▾"}</span>
        </button>
        {more && (
          <div className="mt-2.5 flex flex-col gap-2.5">
            {s.mode === "mono" && <>
              {slider(t("ความเข้มของหมึก (สีเดียว)", "Ink darkness (single colour)"), String(s.threshold), s.threshold, 20, 240, (n) => change({ threshold: n }))}
              {check(t("หมึกสว่างบนพื้นเข้ม", "Light ink on dark"), s.invert, (b) => change({ invert: b }), t("เช่น โลโก้ขาวบนพื้นดำ", "e.g. white logo on black"))}
            </>}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F0EFEB] p-1">
              {(["spline", "polygon"] as const).map((m) => (
                <button key={m} type="button" onClick={() => change({ curve: m })} className={`h-8 rounded-md text-xs ${s.curve === m ? "bg-white font-medium text-[#1C1C1B] shadow-sm" : "text-[#6B6B66]"}`}>{m === "spline" ? t("เส้นโค้ง", "Curves") : t("เส้นตรงหักมุม", "Straight corners")}</button>
              ))}
            </div>
            {check(t("ขยายรูปเล็ก ×2", "Enlarge small images ×2"), s.upscale, (b) => change({ upscale: b }), t("ช่วยให้ขอบเนียนขึ้น", "Smoother edges"))}
            {check(t("ลดจุดรบกวน", "Reduce noise"), s.denoise, (b) => change({ denoise: b }), t("ช่วยรูป JPG ที่มีเม็ดสี", "Helps grainy JPGs"))}
            {check(t("ใส่รูปต้นฉบับเป็นชั้นอ้างอิง (จาง)", "Add the original as a faded reference layer"), withRef, setWithRef, t("ตอนบันทึก/ดาวน์โหลด · ลบชั้นนี้ในตัวแก้ไขได้", "On save/download · can be deleted in the editor"))}
          </div>
        )}
      </section>
      <div className="flex gap-2">
        <button type="button" onClick={undo} disabled={!history.length} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs disabled:opacity-40">{t("↶ ย้อนค่า", "↶ Undo")}</button>
        <button type="button" onClick={() => pickJob(preset === "custom" ? DEFAULT_JOB.key : preset)} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs">{t("คืนค่าแบบงาน", "Reset to job type")}</button>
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
      <div className="rounded-[10px] bg-[#F6F6F4] px-3 py-2.5 text-xs leading-relaxed text-[#5E5E59]">{t("แปลงในเครื่องคุณ ไม่ส่งรูปออกนอกระบบ · ปรับค่าแล้วผลเปลี่ยนเองใน 1-2 วินาที", "Runs on your device; the image is never sent out · results update by themselves in 1–2 seconds")}</div>
    </div>
  );
  const changeMenu = (cls: string, label = t("เปลี่ยนรูป", "Change image")) => (
    <Popover align="right" panelClassName="w-56 p-1.5" trigger={(open) => <button type="button" onClick={open} className={cls}>{label}</button>}>
      {(close) => (
        <div className="flex flex-col text-[13px]">
          <button type="button" className="rounded-md px-2.5 py-2 text-left hover:bg-[#F3F2EF]" onClick={() => { close(); fileRef.current?.click(); }}>{t("อัปโหลดจากเครื่อง", "Upload from device")}</button>
          <button type="button" className="rounded-md px-2.5 py-2 text-left hover:bg-[#F3F2EF]" onClick={() => { close(); setPickOpen(true); }}>{t("เลือกจากคลังรูป", "Choose from library")}</button>
          <button type="button" className="rounded-md px-2.5 py-2 text-left hover:bg-[#F3F2EF]" onClick={() => { close(); void pasteFromClipboard(); }}>{t("วางจากคลิปบอร์ด", "Paste from clipboard")} <span className="text-[11px] text-[#8A8984]">(Ctrl+V)</span></button>
          {src && <button type="button" className="rounded-md px-2.5 py-2 text-left text-[#A32626] hover:bg-[#FDECEC]" onClick={() => { close(); clear(); }}>{t("เอารูปออก", "Remove image")}</button>}
        </div>
      )}
    </Popover>
  );
  const meta = src ? `${src.name} · ${src.img.width} × ${src.img.height} px${factor > 1 ? ` → AI ${factor}×` : ""} · ${fmtSize(src.size)} · ${fromLabel(src.from)}` : t("PNG / JPG / WebP → เวกเตอร์ · ทำในเครื่อง ฟรี", "PNG / JPG / WebP → vector · on your device, free");
  const viewTabs = (
    <div role="tablist" aria-label={t("มุมมอง", "View")} className="flex gap-1 rounded-[10px] bg-[#ECEBE7] p-[3px]">
      {COMPARE_MODES.map((m) => (
        <button key={m.key} type="button" role="tab" aria-selected={mode === m.key} onClick={() => setMode(m.key)}
          className={`h-[30px] rounded-lg px-3 text-[13px] ${mode === m.key ? "bg-white font-medium text-[#1C1C1B]" : "text-[#5E5E59]"} ${phone ? "px-2 text-xs" : ""}`}>{t(m.th, m.en)}</button>
      ))}
    </div>
  );
  const progressBar = progress && (
    <span className="inline-flex items-center gap-2 text-[13px] text-[#1D3E9A]">
      {!phone && <span className="h-1.5 w-[120px] overflow-hidden rounded-full bg-[#DCE5FB]"><span className="block h-1.5 bg-[#2B55C8] transition-all" style={{ width: `${Math.max(4, progress.pct)}%` }} /></span>}
      <span className="whitespace-nowrap">{phone ? `${progress.pct}%` : `${stepText(progress.msg)} ${progress.pct}%`}</span>
      <button type="button" onClick={cancelTrace} className="h-7 rounded-md border border-[#DCDBD6] bg-white px-2.5 text-xs text-[#1C1C1B]">{t("ยกเลิก", "Cancel")}</button>
    </span>
  );
  const checkerBtn = (
    <button type="button" onClick={() => setChecker(!checker)} aria-pressed={checker} className={`h-7 rounded-md px-1.5 ${checker ? "bg-sky-100 text-sky-700" : "text-slate-600 hover:bg-slate-100"}`}>{t("พื้นตาราง", "Grid")}</button>
  );
  const splitSlider = src && mode === "split" && (
    <input type="range" min={2} max={98} value={Math.round(split)} onChange={(e) => setSplit(Number(e.target.value))} aria-label={t("ตำแหน่งเส้นเทียบ", "Compare position")} className={phone ? "mx-3 mb-2" : "w-full"} />
  );
  const statsBar = (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border bg-white px-3.5 py-2.5 text-[13px] ${phone ? "mx-3" : ""}`} style={{ borderColor: BORDER }}>
      <span className="text-[#6B6B66]">{t("ผลลัพธ์", "Result")}</span>
      {res ? <>
        <span><b className="font-semibold">{res.stats.paths.toLocaleString()}</b> {t("ชิ้น", "pieces")}</span>
        <span><b className="font-semibold">{res.stats.nodes.toLocaleString()}</b> {t("จุด", "points")}</span>
        <span className="inline-flex flex-wrap items-center gap-1" aria-label={t(`${swatches.length} สี`, `${swatches.length} colours`)}>
          {swatches.slice(0, 12).map((c) => <span key={c} title={c} className="h-[18px] w-[18px] rounded-[5px] border border-[#E6E5E1]" style={{ background: c }} />)}
        </span>
        <span className="flex-1" />
        {qual && <span className={`rounded-full px-2.5 py-[3px] text-xs ${TONE[qual.tone]}`}>{qual.text}</span>}
      </> : <span className="text-[#A8A7A1]">{src ? t("กำลังรอผลแปลง…", "Waiting for the result…") : t("ยังไม่มีรูป", "No image yet")}</span>}
    </div>
  );
  const empty = (
    <div {...drop.zone("trace")} className="relative flex h-full min-h-[300px] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className={`flex w-full max-w-lg flex-col items-center gap-3 rounded-2xl border-2 border-dashed bg-white p-8 ${drop.over === "trace" ? "border-[#2B55C8] bg-[#EEF2FC]" : "border-[#DCDBD6]"}`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F0EFEB]"><Icon value="i:scan" size={24} /></div>
        <div className="text-[15px] font-semibold text-[#1C1C1B]">{t("วางรูปที่จะแปลงเป็นเส้น", "Drop an image to trace")}</div>
        <div className="text-[13px] text-[#6B6B66]">{t("ลากรูปมาวาง · กด Ctrl+V · หรือเลือกไฟล์ (PNG / JPG / WebP)", "Drag an image here · press Ctrl+V · or choose a file (PNG / JPG / WebP)")}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="h-10 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white">{t("เลือกรูป", "Choose image")}</button>
          <button type="button" onClick={() => setPickOpen(true)} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-4 text-sm text-[#1C1C1B]">{t("เลือกจากคลังรูป", "Choose from library")}</button>
        </div>
        <div className="text-[11px] text-[#A8A7A1]">{t("เลือกแบบงานด้านซ้ายก่อนก็ได้ · แปลงในเครื่องนี้ ไม่ส่งรูปออกไปที่ไหน", "You can pick a job type first · runs on this device, nothing is uploaded")}</div>
      </div>
      {err && <div className="text-sm text-[#A32626]">{err}</div>}
      {loading && <div className="text-sm text-[#6B6B66]">{loading}</div>}
    </div>
  );
  const stage = src ? (
    <div {...drop.zone("trace")} className="relative flex min-h-0 flex-1 overflow-hidden rounded-xl border bg-white" style={{ borderColor: BORDER }}>
      <WorkStage ws={ws} className="flex-1" viewportClassName="bg-[#F0EFEB]" toolbarExtra={checkerBtn}
        minimap={<img src={src.url} alt="" className="h-full w-full" style={{ objectFit: "fill" }} />}>
        <CompareView srcUrl={src.url} svgUrl={svgUrl} outlineUrl={outlineUrl} width={src.img.width * ws.scale} height={src.img.height * ws.scale} mode={mode} checker={checker} split={split} onSplit={setSplit} />
      </WorkStage>
      {!res && progress && <div className="absolute inset-0 flex items-center justify-center bg-white/60 text-sm text-[#3E3E3A]">{stepText(progress.msg)} {progress.pct}%</div>}
      {err && <div className="absolute left-3 top-3 rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#A32626]">{err}</div>}
      {loading && <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm text-[#3E3E3A]">{loading}</div>}
      <FileDropHint show={!!drop.over} label={t("วางเพื่อเปลี่ยนรูป", "Drop to change image")} />
    </div>
  ) : empty;
  const picker = pickOpen && (
    <AssetPicker open onClose={() => setPickOpen(false)} typeFilter="image" title={t("เลือกรูปที่จะแปลงเป็นเส้น", "Choose an image to trace")} favoriteKey="vector-trace" rememberAlbum
      onSelect={(rows) => { setPickOpen(false); if (rows[0]) void takeAsset(rows[0]); }} />
  );
  const fileInput = <><input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFile(f); }} />{picker}</>;

  /* ───── มือถือ ───── */
  if (phone) {
    const job = TRACE_JOBS.find((j) => j.key === preset);
    const jobLabel = job ? t(job.th, job.en) : t("ปรับเอง", "Custom");
    return (
      <VectorPageLayout active="trace">
        {fileInput}
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col bg-[#F4F4F2]">
          <div className="flex items-center gap-2 border-b bg-white px-3 py-2.5" style={{ borderColor: BORDER }}>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{t("แปลงรูปเป็นเส้น", "Image to vector")}</div>
              <div className="truncate text-[11px] text-[#6B6B66]" title={meta}>{meta}</div>
            </div>
            {changeMenu("h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs", src ? t("เปลี่ยนรูป", "Change image") : t("ใส่รูป", "Add image"))}
            <button type="button" onClick={download} disabled={!ready} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs disabled:opacity-40">SVG</button>
          </div>
          {src && <div className="flex items-center gap-2 px-3 pt-2.5">{viewTabs}<span className="flex-1" />{progressBar}</div>}
          {aiHint && <div className="px-3 pt-2.5">{aiHint}</div>}
          {aiRun && !sheet && <div className="px-3 pt-2.5">{aiBox}</div>}
          <div className="flex h-[52vh] min-h-[260px] flex-col p-3">{stage}</div>
          {splitSlider}
          {src && statsBar}
          <div className="flex-1" />
          <div className="sticky bottom-0 mt-3 flex gap-2 border-t bg-white p-3" style={{ borderColor: BORDER }}>
            <button type="button" onClick={() => setSheet(true)} className="h-10 min-w-0 flex-1 truncate rounded-lg border border-[#DCDBD6] bg-white px-2 text-[13px]">{t("ตั้งค่า", "Settings")} · {jobLabel}</button>
            <button type="button" onClick={() => void saveToLibrary("save")} disabled={!ready || !!saving || !!noSaveWhy} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] disabled:opacity-40">{saving === "save" ? "…" : t("บันทึก", "Save")}</button>
            <button type="button" onClick={() => void saveToLibrary("editor")} disabled={!ready || !!saving || !!noSaveWhy} className="h-10 rounded-lg bg-[#1C1C1B] px-3 text-[13px] font-medium text-white disabled:opacity-40">{saving === "editor" ? t("กำลังเปิด…", "Opening…") : t("เปิดใน Editor", "Open in Editor")}</button>
          </div>
        </div>
        <BottomSheet open={sheet} onClose={() => setSheet(false)} title={t("ตั้งค่าการแปลง", "Trace settings")} subtitle={progress ? `${stepText(progress.msg)} ${progress.pct}%` : t("ปรับแล้วผลเปลี่ยนเอง", "Results update by themselves")} backKey="trace-settings">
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
            <div className="text-base font-semibold">{t("แปลงรูปเป็นเส้น", "Image to vector")}</div>
            <div className="truncate text-xs text-[#6B6B66]" title={meta}>{meta}</div>
          </div>
          {changeMenu(btn, src ? t("เปลี่ยนรูป", "Change image") : t("ใส่รูป", "Add image"))}
          <button type="button" onClick={download} disabled={!ready} className={btn}>{t("ดาวน์โหลด SVG", "Download SVG")}</button>
          <button type="button" onClick={() => void saveToLibrary("save")} disabled={!ready || !!saving || !!noSaveWhy} title={noSaveWhy} className={btn}>
            {saving === "save" ? t("กำลังบันทึก…", "Saving…") : saved?.res === res && res ? t("บันทึกแล้ว ✓", "Saved ✓") : t("บันทึกเข้าคลังไฟล์", "Save to library")}</button>
          <button type="button" onClick={() => void saveToLibrary("editor")} disabled={!ready || !!saving || !!noSaveWhy} title={noSaveWhy ?? t("บันทึกเข้าคลังไฟล์ แล้วเปิดตัวแก้ไข", "Save to the library, then open the editor")}
            className="h-9 rounded-lg bg-[#1C1C1B] px-4 text-[13px] font-medium text-white disabled:opacity-40">{saving === "editor" ? t("กำลังเปิด…", "Opening…") : t("เปิดต่อใน Editor", "Open in Editor")}</button>
        </header>
        <div className="flex min-h-0 flex-1">
          <aside className="w-[300px] shrink-0 overflow-y-auto overscroll-contain border-r bg-white p-4" style={{ borderColor: BORDER }}>{settings}</aside>
          <section className="flex min-w-0 flex-1 flex-col gap-3 px-[18px] py-3.5">
            <div className="flex items-center gap-2">
              {viewTabs}
              <span className="flex-1" />
              {progressBar}
            </div>
            {aiHint}
            {stage}
            {splitSlider}
            {statsBar}
          </section>
        </div>
      </div>
    </VectorPageLayout>
  );
}
