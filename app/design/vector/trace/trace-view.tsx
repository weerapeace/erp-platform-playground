"use client";
/**
 * แปลงรูปเป็นเส้น (Vector Editor เซสชัน 8) — PNG/JPG/WebP → เวกเตอร์ ในเบราว์เซอร์ (vtracer · ฟรี · ไม่ส่งรูปออกนอกเครื่อง)
 *   PC: แผงตั้งค่าซ้าย 300px (พรีเซ็ต · สีเดียว/หลายสี · ค่าปรับ · เตรียมภาพ · เตือนคุณภาพ · ปุ่มส่งต่อ) + พื้นที่เทียบก่อน/หลัง
 *   มือถือ: ภาพเทียบด้านบน · ตั้งค่าด้านล่าง · แถบปุ่มติดล่าง
 *   ส่งต่อ: ดาวน์โหลด SVG · "เปิดต่อในตัวแก้ไข" = บันทึก SVG เป็นงานใหม่ในคลัง (Drive) แล้วเปิดหน้าแก้ไข
 *   พักไว้ (D1): ขยายรูปด้วย AI / ลบพื้นหลังด้วย AI
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { LoadingState } from "@/components/state-views";
import { useMediaQuery } from "@/lib/use-media-query";
import { VectorPageLayout } from "@/components/vector-editor/vector-nav";
import { loadRawImage, rawToDataUrl } from "@/lib/font-creator/client";
import type { RawImage } from "@/lib/vector-editor/trace";
import {
  DEFAULT_PRESET, TRACE_PRESETS, buildTraceSvg, hasTransparency, qualityWarnings, traceRaster, resizeRaw,
  type TraceResult, type TraceSettings,
} from "@/lib/vector-editor/trace-color";
import { uploadVectorBlob } from "@/lib/vector-editor/client";
import { CompareView, COMPARE_MODES, type CompareMode } from "./compare-view";

const BORDER = "#E6E5E1";
const ACCEPT = /\.(png|jpe?g|webp|gif|bmp)$/i;
type Src = { name: string; url: string; img: RawImage };

/** ฝังในตัวแก้ไข: ส่งผลกลับให้ใส่ลงผ้าใบ (ไม่เปลี่ยนหน้า) */
export type TraceEmbed = { onInsert: (svg: string, name: string) => boolean; onClose: () => void };

/** หน้าเต็ม (/design/vector/trace) */
export function TraceView() {
  const { can, permsReady } = useAuth();
  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <div className="p-8 text-sm text-[#6B6B66]">คุณไม่มีสิทธิ์ใช้ Vector Editor</div>;
  return <TraceInner canSave={can("vector.edit")} />;
}

/** ตัวแปลงรูปแบบฝัง — ใช้ในตัวแก้ไข เปิดเป็นหน้าต่างทับผ้าใบ */
export function TraceEmbedded({ embed }: { embed: TraceEmbed }) {
  return <TraceInner canSave embed={embed} />;
}

function TraceInner({ canSave, embed }: { canSave: boolean; embed?: TraceEmbed }) {
  const router = useRouter();
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const [src, setSrc] = useState<Src | null>(null);
  const [preset, setPreset] = useState(DEFAULT_PRESET.key);
  const [s, setS] = useState<TraceSettings>(DEFAULT_PRESET.s);
  const [res, setRes] = useState<TraceResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<CompareMode>("split");
  const [zoom, setZoom] = useState<"fit" | 1 | 2>("fit");
  const [checker, setChecker] = useState(false);
  const [withRef, setWithRef] = useState(!embed);
  const [saving, setSaving] = useState(false);
  const runId = useRef(0);
  const lastPush = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<TraceSettings[]>([]);

  /* รับรูป */
  const takeFile = useCallback(async (f: File) => {
    if (!ACCEPT.test(f.name) && !f.type.startsWith("image/")) { toast.warning("รับเฉพาะรูป PNG / JPG / WebP"); return; }
    if (/svg/i.test(f.type) || /\.svg$/i.test(f.name)) { toast.info("ไฟล์ SVG เป็นเวกเตอร์อยู่แล้ว — เปิดในคลังไฟล์ได้เลย"); return; }
    setErr(null); setRes(null); setBusy("กำลังอ่านรูป…");
    try {
      const img = await loadRawImage(f, 4000);
      setSrc((old) => { if (old) URL.revokeObjectURL(old.url); return { name: f.name.replace(/\.[^.]+$/, ""), url: URL.createObjectURL(f), img }; });
      if (hasTransparency(img)) setChecker(true);
    } catch (e) { setErr((e as Error).message || "อ่านรูปไม่ได้"); } finally { setBusy(null); }
  }, [toast]);
  const drop = useFileDrop((files) => { if (files[0]) void takeFile(files[0]); }, { accept: "image/", paste: false, onReject: () => toast.warning("รับเฉพาะรูป PNG / JPG / WebP") });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (f) { e.preventDefault(); void takeFile(f); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [takeFile]);

  /* แปลง (หน่วง 350ms หลังปรับค่า · งานเก่าที่ยังไม่จบ = ทิ้งผล) */
  useEffect(() => {
    if (!src) return;
    const id = ++runId.current;
    const t = setTimeout(async () => {
      setBusy("กำลังแปลง…"); setErr(null);
      try {
        const r = await traceRaster(src.img, s, (msg, pct) => { if (id === runId.current) setBusy(`${msg} ${pct}%`); });
        if (id === runId.current) setRes(r);
      } catch (e) { if (id === runId.current) setErr((e as Error).message); }
      finally { if (id === runId.current) setBusy(null); }
    }, 350);
    return () => clearTimeout(t);
  }, [src, s]);

  const svgUrl = useMemo(() => (res ? URL.createObjectURL(new Blob([res.svg], { type: "image/svg+xml" })) : null), [res]);
  useEffect(() => () => { if (svgUrl) URL.revokeObjectURL(svgUrl); }, [svgUrl]);
  const warnings = useMemo(() => (src ? qualityWarnings(src.img, res, s) : []), [src, res, s]);

  // ลากแถบเลื่อนต่อเนื่อง = นับเป็น 1 ขั้นย้อน (เว้น 0.8 วินาที)
  const change = (patch: Partial<TraceSettings>) => { const now = Date.now(); if (now - lastPush.current > 800) setHistory((h) => [...h.slice(-29), s]); lastPush.current = now; setS({ ...s, ...patch }); setPreset("custom"); };
  const pickPreset = (k: string) => { const p = TRACE_PRESETS.find((x) => x.key === k); if (!p) return; setHistory((h) => [...h.slice(-29), s]); setPreset(k); setS(p.s); };
  const undo = () => { const prev = history[history.length - 1]; if (!prev) return; setHistory(history.slice(0, -1)); setS(prev); setPreset(TRACE_PRESETS.find((p) => JSON.stringify(p.s) === JSON.stringify(prev))?.key ?? "custom"); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyZ") && !(e.target as HTMLElement)?.closest?.("input[type=text],textarea")) { e.preventDefault(); undo(); }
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
  const openInEditor = async () => {
    if (!res || !src) return;
    setSaving(true);
    try {
      const file = new File([finalSvg()], `${src.name}-vector.svg`, { type: "image/svg+xml" });
      const row = await uploadVectorBlob(file, { kind: "original", tags: ["แปลงจากรูป"] });
      toast.success("บันทึกเป็นงานใหม่ในคลังแล้ว — กำลังเปิดตัวแก้ไข");
      router.push(`/design/vector/${row.id}`);
    } catch (e) { toast.error((e as Error).message); setSaving(false); }
  };
  const insertHere = () => {
    if (!res || !src || !embed) return;
    if (embed.onInsert(finalSvg(), src.name)) { toast.success("ใส่ลงผ้าใบแล้ว — กด Ctrl+Z เพื่อย้อน"); embed.onClose(); }
  };
  const clear = () => { if (src) URL.revokeObjectURL(src.url); setSrc(null); setRes(null); setErr(null); };

  /* ───── ส่วนประกอบ ───── */
  const slider = (label: string, v: number, min: number, max: number, on: (n: number) => void, hint?: string) => (
    <label className="block">
      <div className="flex justify-between text-xs"><span className="text-[#3E3E3A]">{label}</span><span className="tabular-nums text-[#8A8A84]">{v}</span></div>
      <input type="range" min={min} max={max} value={v} onChange={(e) => on(Number(e.target.value))} className="w-full" aria-label={label} />
      {hint && <div className="-mt-0.5 text-[11px] text-[#A8A7A1]">{hint}</div>}
    </label>
  );
  const check = (label: string, v: boolean, on: (b: boolean) => void, hint?: string) => (
    <label className="flex items-start gap-2 text-[13px] text-[#3E3E3A]"><input type="checkbox" className="mt-0.5" checked={v} onChange={(e) => on(e.target.checked)} /><span>{label}{hint && <span className="block text-[11px] text-[#A8A7A1]">{hint}</span>}</span></label>
  );
  const settings = (
    <div className="space-y-4">
      <section>
        <div className="mb-1.5 text-xs font-semibold text-[#6B6B66]">พรีเซ็ต</div>
        <div className="flex flex-wrap gap-1.5">
          {TRACE_PRESETS.map((p) => (
            <button key={p.key} type="button" title={p.hint} onClick={() => pickPreset(p.key)}
              className={`h-8 rounded-full px-3 text-xs ${preset === p.key ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A]"}`}>{p.th}</button>
          ))}
          {preset === "custom" && <span className="flex h-8 items-center rounded-full border border-dashed border-[#BEBDB7] px-3 text-xs text-[#6B6B66]">ปรับเอง</span>}
        </div>
        <div className="mt-1 text-[11px] text-[#8A8A84]">{TRACE_PRESETS.find((p) => p.key === preset)?.hint ?? "ค่าที่ปรับเอง"}</div>
      </section>
      <section>
        <div className="mb-1.5 text-xs font-semibold text-[#6B6B66]">แบบผลลัพธ์</div>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F0EFEB] p-1">
          {(["mono", "color"] as const).map((m) => (
            <button key={m} type="button" onClick={() => change({ mode: m })} className={`h-8 rounded-md text-xs ${s.mode === m ? "bg-white font-medium text-[#1C1C1B] shadow-sm" : "text-[#6B6B66]"}`}>{m === "mono" ? "สีเดียว" : "หลายสี"}</button>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        {s.mode === "mono"
          ? <>{slider("ความเข้มของหมึก", s.threshold, 20, 240, (n) => change({ threshold: n }), "มาก = นับสีอ่อนเป็นเส้นด้วย")}
              {check("หมึกสว่างบนพื้นเข้ม", s.invert, (b) => change({ invert: b }), "เช่น โลโก้ขาวบนพื้นดำ")}</>
          : slider("จำนวนสี", s.colors, 2, 12, (n) => change({ colors: n }), "รวมสีพื้นหลัง")}
        {slider("ทิ้งจุดเล็ก", s.speckle, 0, 40, (n) => change({ speckle: n }), "มาก = ฝุ่น/จุดรบกวนหาย แต่รายละเอียดเล็กก็หายด้วย")}
        {slider("ความเรียบของเส้น", s.smooth, 0, 100, (n) => change({ smooth: n }), "น้อย = มุมคม · มาก = โค้งเนียน")}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F0EFEB] p-1">
          {(["spline", "polygon"] as const).map((m) => (
            <button key={m} type="button" onClick={() => change({ curve: m })} className={`h-8 rounded-md text-xs ${s.curve === m ? "bg-white font-medium text-[#1C1C1B] shadow-sm" : "text-[#6B6B66]"}`}>{m === "spline" ? "เส้นโค้ง" : "เส้นตรงหักมุม"}</button>
          ))}
        </div>
      </section>
      <section className="space-y-2">
        <div className="text-xs font-semibold text-[#6B6B66]">เตรียมภาพ (ไม่ใช้ AI)</div>
        {check("ลบพื้นหลัง", s.dropBg, (b) => change({ dropBg: b }), "ไม่เอาสีที่ติดขอบรูป")}
        {check("ขยายรูปเล็ก ×2", s.upscale, (b) => change({ upscale: b }), "ช่วยให้ขอบเนียนขึ้น")}
        {check("ลดจุดรบกวน", s.denoise, (b) => change({ denoise: b }), "ช่วยรูป JPG ที่มีเม็ดสี")}
        <div className="text-[11px] text-[#A8A7A1]">ขยายด้วย AI / ลบพื้นหลังด้วย AI — พักไว้ก่อน (ใช้แบบฟรีเท่านั้น)</div>
      </section>
      <div className="flex gap-2">
        <button type="button" onClick={undo} disabled={!history.length} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs disabled:opacity-40">↶ ย้อนค่า</button>
        <button type="button" onClick={() => pickPreset(preset === "custom" ? DEFAULT_PRESET.key : preset)} className="h-8 rounded-lg border border-[#DCDBD6] bg-white px-2.5 text-xs">คืนค่าพรีเซ็ต</button>
      </div>
    </div>
  );
  const warnBox = warnings.length > 0 && (
    <div className="space-y-1.5">
      {warnings.map((w, i) => (
        <div key={i} className={`flex gap-1.5 rounded-lg p-2 text-xs ${w.level === "warn" ? "bg-[#FFF6E5] text-[#8A5A00]" : "bg-[#EEF2FC] text-[#2B4A9A]"}`}>
          <Icon value={w.level === "warn" ? "i:alert-triangle" : "i:info-circle"} size={14} /><span>{w.text}</span>
        </div>
      ))}
    </div>
  );
  const stats = res && (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#6B6B66]">
      <span>{res.stats.colors} สี</span><span>{res.stats.paths.toLocaleString()} ชิ้น</span><span>{res.stats.nodes.toLocaleString()} จุด</span><span>{(res.stats.ms / 1000).toFixed(1)} วินาที</span>
    </div>
  );
  const actions = (
    <div className="space-y-2">
      {!embed && check("ใส่รูปต้นฉบับเป็นชั้นอ้างอิง (จาง)", withRef, setWithRef, "ช่วยเทียบตอนแก้ต่อ · ลบชั้นนี้ในตัวแก้ไขได้")}
      <div className="flex gap-2">
        <button type="button" onClick={download} disabled={!res || !!busy} className="h-10 flex-1 rounded-lg border border-[#DCDBD6] bg-white text-sm disabled:opacity-40">ดาวน์โหลด SVG</button>
        {embed ? (
          <button type="button" onClick={insertHere} disabled={!res || !!busy || res.stats.paths === 0}
            title="ใส่ผลแปลงลงผ้าใบของไฟล์นี้ (ย้อนได้)"
            className="h-10 flex-1 rounded-lg bg-[#1C1C1B] text-sm font-medium text-white disabled:opacity-40">ใส่ลงผ้าใบ</button>
        ) : (
          <button type="button" onClick={() => void openInEditor()} disabled={!res || !!busy || saving || !canSave || res.stats.paths === 0}
            title={canSave ? "บันทึกเป็นงานใหม่ในคลังไฟล์ แล้วเปิดตัวแก้ไข" : "ต้องมีสิทธิ์แก้ Vector Editor"}
            className="h-10 flex-1 rounded-lg bg-[#1C1C1B] text-sm font-medium text-white disabled:opacity-40">{saving ? "กำลังบันทึก…" : "เปิดต่อในตัวแก้ไข"}</button>
        )}
      </div>
    </div>
  );
  const toolbar = src && (
    <div className="flex flex-wrap items-center gap-2 border-b bg-white px-3 py-2" style={{ borderColor: BORDER }}>
      <div className="flex rounded-lg bg-[#F0EFEB] p-0.5">
        {COMPARE_MODES.map((m) => (
          <button key={m.key} type="button" onClick={() => setMode(m.key)} className={`h-7 rounded-md px-2.5 text-xs ${mode === m.key ? "bg-white font-medium shadow-sm" : "text-[#6B6B66]"}`}>{m.th}</button>
        ))}
      </div>
      {!phone && (
        <div className="flex rounded-lg bg-[#F0EFEB] p-0.5">
          {(["fit", 1, 2] as const).map((z) => (
            <button key={String(z)} type="button" onClick={() => setZoom(z)} className={`h-7 rounded-md px-2.5 text-xs ${zoom === z ? "bg-white font-medium shadow-sm" : "text-[#6B6B66]"}`}>{z === "fit" ? "พอดีจอ" : `${z * 100}%`}</button>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setChecker(!checker)} aria-pressed={checker} className={`h-7 rounded-md px-2.5 text-xs ${checker ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#6B6B66]"}`}>พื้นตาราง</button>
      <div className="flex-1" />
      <span className="max-w-[40%] truncate text-xs text-[#6B6B66]" title={src.name}>{src.name} · {src.img.width}×{src.img.height}</span>
      <button type="button" onClick={() => fileRef.current?.click()} className="h-7 rounded-md border border-[#DCDBD6] bg-white px-2.5 text-xs">เปลี่ยนรูป</button>
      <button type="button" onClick={clear} className="h-7 px-1.5 text-xs text-[#A32626]">ล้าง</button>
    </div>
  );
  const empty = (
    <div {...drop.zone("trace")} className="relative flex h-full min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className={`flex w-full max-w-lg flex-col items-center gap-3 rounded-2xl border-2 border-dashed bg-white p-8 ${drop.over === "trace" ? "border-[#2B55C8] bg-[#EEF2FC]" : "border-[#DCDBD6]"}`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F0EFEB]"><Icon value="i:scan" size={24} /></div>
        <div className="text-[15px] font-semibold text-[#1C1C1B]">วางรูปที่จะแปลงเป็นเส้น</div>
        <div className="text-[13px] text-[#6B6B66]">ลากรูปมาวาง · กด Ctrl+V · หรือเลือกไฟล์ (PNG / JPG / WebP)</div>
        <button type="button" onClick={() => fileRef.current?.click()} className="h-10 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white">เลือกรูป</button>
        <div className="text-[11px] text-[#A8A7A1]">แปลงในเครื่องนี้ ไม่ส่งรูปออกไปที่ไหน · ได้ผลดีกับโลโก้/ลายเส้น/ตัวอักษร พื้นเรียบ</div>
      </div>
      {err && <div className="text-sm text-[#A32626]">{err}</div>}
      {busy && <div className="text-sm text-[#6B6B66]">{busy}</div>}
    </div>
  );
  const fileInput = <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void takeFile(f); }} />;
  const stage = src ? (
    <div {...drop.zone("trace")} className="relative min-h-0 flex-1 bg-[#F4F4F2]">
      <CompareView srcUrl={src.url} svgUrl={svgUrl} width={src.img.width} height={src.img.height} mode={mode} zoom={phone ? "fit" : zoom} checker={checker} busy={busy} />
      {err && <div className="absolute left-3 top-3 rounded-lg bg-[#FDECEC] px-3 py-2 text-xs text-[#A32626]">{err}</div>}
      <FileDropHint show={!!drop.over} label="วางเพื่อเปลี่ยนรูป" />
    </div>
  ) : empty;

  /* ───── ฝังในตัวแก้ไข: หน้าต่างเต็มจอทับผ้าใบ (ไม่เปลี่ยนหน้า · งานในผ้าใบไม่หาย) ───── */
  if (embed) {
    const head = (
      <div className="flex h-12 shrink-0 items-center gap-2 border-b bg-white px-3" style={{ borderColor: BORDER }}>
        <button type="button" onClick={embed.onClose} className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-[#F6F6F4]" aria-label="ปิด กลับตัวแก้ไข"><Icon value="i:x" size={18} /></button>
        <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-semibold text-[#1C1C1B]">แปลงรูปเป็นเส้น</div><div className="truncate text-[11px] text-[#6B6B66]">ผลจะใส่ลงผ้าใบของไฟล์นี้ · ทำในเครื่อง ไม่เสียเงิน</div></div>
      </div>
    );
    return (
      <div className="fixed inset-0 z-[60] flex flex-col bg-[#FAFAF8]" role="dialog" aria-modal="true" aria-label="แปลงรูปเป็นเส้น">
        {fileInput}
        {head}
        {phone ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {toolbar}
            <div className="flex h-[48vh] min-h-[240px] shrink-0 flex-col">{stage}</div>
            {src && <div className="space-y-3 p-3">{stats}{warnBox}{settings}</div>}
            {src && <div className="sticky bottom-0 mt-auto border-t bg-white p-3" style={{ borderColor: BORDER }}>{actions}</div>}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <aside className="flex w-[300px] shrink-0 flex-col border-r bg-white" style={{ borderColor: BORDER }}>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3">
                {src ? <>{settings}{warnBox}</> : <div className="text-[13px] text-[#8A8A84]">วางรูปก่อน แล้วค่อยปรับค่า · เลือกพรีเซ็ตให้ตรงงานจะได้ผลเร็วสุด</div>}
              </div>
              <div className="space-y-2 border-t px-4 py-3" style={{ borderColor: BORDER }}>{stats}{actions}</div>
            </aside>
            <main className="flex min-w-0 flex-1 flex-col">{toolbar}{stage}</main>
          </div>
        )}
      </div>
    );
  }

  /* ───── มือถือ ───── */
  if (phone) {
    return (
      <VectorPageLayout active="trace">
        {fileInput}
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col">
          <div className="border-b bg-white px-3 py-2.5" style={{ borderColor: BORDER }}>
            <div className="text-[15px] font-semibold">แปลงรูปเป็นเส้น</div>
            <div className="text-[11px] text-[#6B6B66]">PNG/JPG → เวกเตอร์ · ทำในเครื่อง ฟรี</div>
          </div>
          {toolbar}
          <div className="flex h-[52vh] min-h-[260px] flex-col">{stage}</div>
          {src && <div className="space-y-3 p-3">{stats}{warnBox}{settings}</div>}
          {src && <div className="sticky bottom-0 border-t bg-white p-3" style={{ borderColor: BORDER }}>{actions}</div>}
        </div>
      </VectorPageLayout>
    );
  }

  /* ───── PC ───── */
  return (
    <VectorPageLayout active="trace">
      {fileInput}
      <div className="flex h-[calc(100dvh-3.5rem)] min-h-0">
        <aside className="flex w-[300px] shrink-0 flex-col border-r bg-white" style={{ borderColor: BORDER }}>
          <div className="border-b px-4 py-3" style={{ borderColor: BORDER }}>
            <div className="text-[15px] font-semibold text-[#1C1C1B]">แปลงรูปเป็นเส้น</div>
            <div className="text-xs text-[#6B6B66]">PNG/JPG → เวกเตอร์ · ทำในเครื่อง ไม่เสียเงิน</div>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3">
            {src ? <>{settings}{warnBox}</> : <div className="text-[13px] text-[#8A8A84]">วางรูปก่อน แล้วค่อยปรับค่า · เลือกพรีเซ็ตให้ตรงงานจะได้ผลเร็วสุด</div>}
          </div>
          <div className="space-y-2 border-t px-4 py-3" style={{ borderColor: BORDER }}>{stats}{actions}</div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          {toolbar}
          {stage}
        </main>
      </div>
    </VectorPageLayout>
  );
}
