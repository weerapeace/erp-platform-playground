"use client";

/**
 * LiveCameraSearch — กล้องสดสำหรับค้นด้วยรูป (ส่วนหนึ่งของ components/image-search · เจ้าของสั่ง 2026-12-03 · ข้อเสนอ 1–5)
 *   เปิดกล้องค้างไว้ ไม่ต้องกดถ่าย → ตัดเฉพาะภาพใน "กรอบเขียว" ส่งให้ผู้เรียกค้น (onFrame) · ไม่บันทึกรูปที่ไหน (อยู่ในหน่วยความจำเท่านั้น)
 *   1) ค้นเฉพาะตอนภาพนิ่ง ~1 วิ (เทียบภาพย่อ 32×32 ทุก 0.25 วิ) — ขยับอยู่ไม่ค้น ประหยัดเงิน/ไม่ชนโควตา Google
 *   2) ภาพเดิมไม่ค้นซ้ำ · ไม่มีการขยับ 30 วิ = พักกล้อง (ไฟกล้องดับ) แตะเพื่อเริ่มใหม่
 *   3) ลาก/ย่อขยายกรอบได้ (มุมขวาล่าง) + ปุ่ม เล็ก/กลาง/ใหญ่ · จำขนาดล่าสุดในเครื่อง (localStorage)
 *   4) ไฟฉาย (ถ้ากล้องรองรับ) + สลับกล้องหน้า/หลัง
 * ข้อจำกัด: ต้อง https + อนุญาตกล้อง · เปิดไม่ได้ → onUnavailable (ผู้เรียกสลับไปโหมดถ่าย/อัปโหลด)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";

type Box = { x: number; y: number; w: number; h: number };   // สัดส่วน 0–1 ของภาพที่โชว์
const BOX_KEY = "erp.imageSearch.liveBox";
const PRESETS: Record<"s" | "m" | "l", [number, number]> = { s: [0.35, 0.35], m: [0.55, 0.55], l: [0.8, 0.8] };
const centered = (w: number, h: number): Box => ({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function loadBox(): Box {
  try {
    const b = JSON.parse(localStorage.getItem(BOX_KEY) ?? "null") as Box | null;
    if (b && [b.x, b.y, b.w, b.h].every((n) => typeof n === "number" && n >= 0 && n <= 1) && b.w >= 0.1 && b.h >= 0.1) return b;
  } catch { /* ไม่มี/อ่านไม่ได้ = ค่าเริ่ม */ }
  return centered(...PRESETS.m);
}
function saveBox(b: Box) { try { localStorage.setItem(BOX_KEY, JSON.stringify(b)); } catch { /* โหมดส่วนตัว */ } }

const TICK_MS = 250;
// 2026-12-03 แก้: เดิม 4 รอบ/≤7 เข้มเกิน — มือถือถือมือสั่นนิด ๆ ตลอด ไม่เคยนับว่านิ่ง เลยไม่ค้นเลย (เจ้าของเจอ)
const STILL_TICKS = 2;        // นิ่ง 2 รอบ (~0.5 วิ) ค่อยค้น
const STILL_DIFF = 18;        // ต่างจากรอบก่อนไม่เกินนี้ = นิ่ง (ค่าเฉลี่ยความต่างความสว่าง 0–255 ของภาพย่อ 32×32)
const SHAKY_DIFF = 40;        // มือสั่นแต่ไม่ได้ส่ายไปมา — ถ้าไม่ได้ค้นนาน FORCE_MS ก็ค้นไปเลย
const FORCE_MS = 3000;
const SAME_AS_SEARCHED = 10;  // ต่างจากภาพที่ค้นไปแล้วไม่เกินนี้ = ภาพเดิม ไม่ค้นซ้ำ
const IDLE_MS = 30_000;       // ไม่ขยับ/ไม่ค้น 30 วิ = พักกล้อง
const MIN_GAP_MS = 1500;      // เว้นระหว่างการค้นอย่างน้อย

function signature(src: HTMLVideoElement, sx: number, sy: number, sw: number, sh: number, c: HTMLCanvasElement): Uint8ClampedArray | null {
  c.width = 32; c.height = 32;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, 32, 32);
  const d = ctx.getImageData(0, 0, 32, 32).data;
  const g = new Uint8ClampedArray(32 * 32);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return g;
}
const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

export function LiveCameraSearch({ active, onFrame, onUnavailable, busy, className = "" }: {
  active: boolean;
  /** ภาพในกรอบ (JPEG ≤640px) ตอนภาพนิ่ง — ผู้เรียกค้นเอง · รอจน promise จบก่อนส่งภาพถัดไป */
  onFrame: (jpeg: Blob) => Promise<boolean | void>;
  /** เปิดกล้องไม่ได้ (ไม่อนุญาต/ไม่มีกล้อง) */
  onUnavailable?: (reason: string) => void;
  busy?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [torchOk, setTorchOk] = useState(false);
  const [torch, setTorch] = useState(false);
  const [box, setBox] = useState<Box>(() => (typeof window === "undefined" ? centered(...PRESETS.m) : loadBox()));
  const boxRef = useRef(box); boxRef.current = box;
  const [state, setState] = useState<"moving" | "still" | "searching" | "same">("moving");
  const [vdim, setVdim] = useState<{ w: number; h: number } | null>(null);
  const [adim, setAdim] = useState<{ w: number; h: number } | null>(null);
  const onFrameRef = useRef(onFrame); onFrameRef.current = onFrame;
  const forceRef = useRef(false);   // แตะกรอบ = ค้นภาพนี้ทันที

  const stop = useCallback(() => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setReady(false); setTorch(false); }, []);

  // เปิด/ปิดกล้อง
  useEffect(() => {
    if (!active || paused) { stop(); return; }
    let alive = true;
    setErr(null);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("unsupported"), { name: "Unsupported" });
        stop();
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
        if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        const track = s.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorchOk(!!caps.torch);
        const v = videoRef.current;
        if (v) { v.srcObject = s; await v.play().catch(() => {}); setReady(true); }
      } catch (e) {
        const n = (e as { name?: string }).name;
        const msg = n === "NotAllowedError" ? "ยังไม่ได้อนุญาตให้ใช้กล้อง — กดรูปกุญแจข้างช่องที่อยู่เว็บ แล้วเปิดสิทธิ์กล้อง"
          : n === "NotFoundError" || n === "OverconstrainedError" ? "ไม่พบกล้องในเครื่องนี้"
          : "เปิดกล้องสดไม่ได้ — ใช้โหมดถ่าย/อัปโหลดรูปแทน";
        if (alive) { setErr(msg); onUnavailable?.(msg); }
      }
    })();
    return () => { alive = false; };
  }, [active, paused, facing, stop]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop(), [stop]);

  // ไฟฉาย
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchOk) return;
    track.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] }).catch(() => setTorchOk(false));
  }, [torch, torchOk]);

  // ขนาดพื้นที่ → คำนวณขนาดภาพที่โชว์จริง (object-contain) ให้กรอบทับภาพพอดี
  useEffect(() => {
    const el = areaRef.current;
    if (!active || !el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setAdim({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [active]);
  const readDim = () => { const v = videoRef.current; if (v?.videoWidth) setVdim({ w: v.videoWidth, h: v.videoHeight }); };
  const shown = vdim && adim ? (() => { const k = Math.min(adim.w / vdim.w, adim.h / vdim.h); return { w: Math.round(vdim.w * k), h: Math.round(vdim.h * k) }; })() : null;

  // วนเช็กภาพนิ่ง → ส่งค้น
  useEffect(() => {
    if (!ready || paused) return;
    const small = document.createElement("canvas");
    let prev: Uint8ClampedArray | null = null;
    let searched: Uint8ClampedArray | null = null;
    let still = 0, inflight = false, lastSearch = 0, lastActive = Date.now();
    const t = setInterval(async () => {
      const v = videoRef.current;
      if (!v || !v.videoWidth || inflight) return;
      const b = boxRef.current;
      const sx = b.x * v.videoWidth, sy = b.y * v.videoHeight, sw = b.w * v.videoWidth, sh = b.h * v.videoHeight;
      const sig = signature(v, sx, sy, sw, sh, small);
      if (!sig) return;
      const moved = prev ? diff(sig, prev) : 255;
      prev = sig;
      const force = forceRef.current;   // แตะกรอบ = ค้นทันที
      const isNew = !searched || diff(sig, searched) > SAME_AS_SEARCHED;
      const stale = Date.now() - lastSearch > FORCE_MS;
      if (!force) {
        if (moved > STILL_DIFF) {
          still = 0; lastActive = Date.now();
          // มือสั่นเล็กน้อยค้างนาน → ค้นไปเลย (ไม่ต้องรอนิ่งสนิท)
          if (!(moved <= SHAKY_DIFF && stale && isNew)) { setState("moving"); return; }
        } else {
          if (Date.now() - lastActive > IDLE_MS) { setPaused(true); return; }
          if (++still < STILL_TICKS) { setState("still"); return; }
          if (!isNew) { setState("same"); return; }
        }
        if (Date.now() - lastSearch < MIN_GAP_MS) return;
      }
      forceRef.current = false;
      // ตัดภาพในกรอบ → JPEG ≤640px (อยู่ในหน่วยความจำ ไม่บันทึก)
      const s = Math.min(1, 640 / Math.max(sw, sh));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s));
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const jpeg = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
      if (!jpeg) return;
      inflight = true; setState("searching"); lastSearch = Date.now(); lastActive = Date.now();
      try { const ok = await onFrameRef.current(jpeg); if (ok !== false) searched = sig; else lastSearch = Date.now() + 5000; } finally { inflight = false; setState("same"); }
    }, TICK_MS);
    return () => clearInterval(t);
  }, [ready, paused]);

  // ลาก/ย่อขยายกรอบ · แตะกรอบเฉย ๆ (ไม่ลาก) = ค้นทันที
  const drag = useRef<{ resize: boolean; px: number; py: number; b: Box; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent, resize: boolean) => {
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { resize, px: e.clientX, py: e.clientY, b: boxRef.current, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !shown) return;
    if (Math.abs(e.clientX - d.px) + Math.abs(e.clientY - d.py) > 6) d.moved = true;
    if (!d.moved) return;
    const dx = (e.clientX - d.px) / shown.w, dy = (e.clientY - d.py) / shown.h;
    setBox(d.resize
      ? { ...d.b, w: clamp(d.b.w + dx, 0.15, 1 - d.b.x), h: clamp(d.b.h + dy, 0.15, 1 - d.b.y) }
      : { ...d.b, x: clamp(d.b.x + dx, 0, 1 - d.b.w), y: clamp(d.b.y + dy, 0, 1 - d.b.h) });
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (d.moved) saveBox(boxRef.current); else forceRef.current = true;
  };
  const preset = (k: keyof typeof PRESETS) => { const b = centered(...PRESETS[k]); setBox(b); saveBox(b); };

  const label = busy || state === "searching" ? "กำลังค้น…" : state === "moving" ? "ถือให้นิ่ง ๆ" : state === "still" ? "นิ่งแล้ว กำลังจับ…" : "จับแล้ว · ขยับไปชิ้นอื่นได้เลย";

  return (
    <div className={`space-y-2 ${className}`}>
      <div ref={areaRef} className="relative bg-black rounded-xl overflow-hidden flex items-center justify-center h-[46vh] sm:h-[52vh] min-h-[260px] select-none touch-none">
        <div className="relative" style={shown ? { width: shown.w, height: shown.h } : { width: "100%", height: "100%" }}>
          <video ref={videoRef} playsInline muted className="w-full h-full object-contain" onLoadedMetadata={readDim} onResize={readDim}
            style={facing === "user" ? { transform: "scaleX(-1)" } : undefined} />
          {ready && shown && (
            <div onPointerDown={(e) => onDown(e, false)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              className={`absolute rounded-lg border-2 cursor-move ${state === "moving" ? "border-white/80" : "border-emerald-400"}`}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, boxShadow: "0 0 0 9999px rgba(0,0,0,.35)" }}>
              <span onPointerDown={(e) => onDown(e, true)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                aria-label="ปรับขนาดกรอบ" className="absolute -right-2.5 -bottom-2.5 w-6 h-6 rounded-md bg-emerald-400 border-2 border-white cursor-nwse-resize" />
            </div>
          )}
        </div>
        {ready && !paused && (
          <span className="absolute left-2 top-2 text-[12px] px-2 py-0.5 rounded-md bg-black/55 text-white flex items-center gap-1">
            <Icon name={busy || state === "searching" ? "refresh" : "camera"} size={13} className={busy || state === "searching" ? "animate-spin" : ""} /> {label}
          </span>
        )}
        {ready && (
          <div className="absolute right-2 top-2 flex gap-1.5">
            {torchOk && (
              <button type="button" onClick={() => setTorch((x) => !x)} aria-pressed={torch} aria-label="ไฟฉาย"
                className={`w-9 h-9 rounded-full flex items-center justify-center ${torch ? "bg-amber-400 text-white" : "bg-black/55 text-white"}`}><Icon name="fast" size={18} /></button>
            )}
            <button type="button" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} aria-label="สลับกล้อง"
              className="w-9 h-9 rounded-full bg-black/55 text-white flex items-center justify-center"><Icon name="refresh" size={18} /></button>
          </div>
        )}
        {paused && (
          <button type="button" onClick={() => setPaused(false)} className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/90 text-sm bg-black/70">
            <Icon name="play" size={32} /> พักกล้องไว้ (ไม่มีการขยับ 30 วิ) — แตะเพื่อเริ่มใหม่
          </button>
        )}
        {err && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white/90">{err}</div>}
        {!err && !ready && !paused && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">กำลังเปิดกล้อง…</div>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
        <span className="text-slate-500">ขนาดกรอบ</span>
        {(["s", "m", "l"] as const).map((k) => (
          <button key={k} type="button" onClick={() => preset(k)} className="h-7 px-2.5 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50">{k === "s" ? "เล็ก" : k === "m" ? "กลาง" : "ใหญ่"}</button>
        ))}
        <span className="text-slate-400 ml-auto">แตะกรอบ = ค้นทันที<span className="hidden sm:inline"> · ลากกรอบ/มุมเขียวเพื่อปรับ · ไม่บันทึกรูป</span></span>
      </div>
    </div>
  );
}
