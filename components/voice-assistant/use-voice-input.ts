"use client";

/**
 * useVoiceInput — กดค้างแล้วพูด → ได้ข้อความ (ใช้ร่วม: ปุ่มไมค์มุมจอ + "ลองพูดทดสอบ" ในหน้าตั้งค่าผู้ช่วยเสียง)
 *
 * กดได้ 2 แบบ: กดค้างแล้วปล่อย (เหมือนวิทยุ) · หรือแตะครั้งเดียวเริ่มฟัง แตะอีกครั้งส่ง (มือถือพูดยาวสะดวก · หยุดเองเมื่อครบ 60 วิ)
 * ตัวฟัง: OpenAI (/api/voice-assistant/transcribe · แม่น) → ถ้าปิด/เกินงบ/เบราว์เซอร์อัดเสียงไม่ได้ ใช้ตัวฟังฟรีของเบราว์เซอร์ → ไม่มีเลย = พิมพ์
 *   const v = useVoiceInput({ listenAvailable, onText: setDraft, onInterim: setDraft });
 *   <button onPointerDown={v.start} onPointerUp={v.stop}>…</button>
 */
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";

export type ListenMode = "openai" | "browser" | "none";
/** starting = กำลังเปิดไมค์ (ยังไม่อัด — พูดตอนนี้คำแรกจะหาย) */
export type VoiceInputPhase = "idle" | "starting" | "recording" | "transcribing";
const TAP_MS = 400;            // กดสั้นกว่านี้ = แตะ (ฟังค้าง)
const LATCH_MAX_MS = 60_000;   // ฟังค้างนานสุด

// ตัวฟังฟรีของเบราว์เซอร์ (Chrome/Edge/Safari) — ชนิดขั้นต่ำที่ใช้
type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };
const browserSpeech = (): (new () => SpeechRec) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const canRecord = () => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(m)) ?? "";

export function useVoiceInput({ listenAvailable, onText, onInterim, disabled }: {
  /** ศูนย์ AI เปิดตัวฟังของ OpenAI ให้คนนี้ไหม (GET /api/voice-assistant/command → listen) */
  listenAvailable: boolean;
  /** ได้ข้อความสุดท้ายแล้ว */
  onText: (text: string) => void;
  /** ข้อความระหว่างพูด (ตัวฟังของเบราว์เซอร์) */
  onInterim?: (text: string) => void;
  disabled?: boolean;
}) {
  const toast = useToast();
  const [phase, setPhase] = useState<VoiceInputPhase>("idle");
  const [listenMode, setListenMode] = useState<ListenMode>("none");
  const recRef = useRef<MediaRecorder | null>(null);
  const srRef = useRef<SpeechRec | null>(null);
  const pressing = useRef(false);
  const startedAt = useRef(0);
  const downAt = useRef(0);
  const [latched, setLatched] = useState(false);   // แตะครั้งเดียว = ฟังค้างจนแตะอีกครั้ง
  const latchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ระดับเสียงสด (0-1 · แท่งคลื่นขยับตามเสียงจริง) + เวลาที่พูด (วินาที)
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const meterRef = useRef<{ ctx: AudioContext | null; raf: number; tick: ReturnType<typeof setInterval> } | null>(null);
  const stopMeter = () => {
    const m = meterRef.current;
    if (!m) return;
    clearInterval(m.tick); cancelAnimationFrame(m.raf); m.ctx?.close().catch(() => {});
    meterRef.current = null; setLevel(0); setElapsed(0);
  };
  const startMeter = (stream?: MediaStream) => {
    stopMeter();
    const t0 = Date.now();
    const m = { ctx: null as AudioContext | null, raf: 0, tick: setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 250) };
    meterRef.current = m;
    if (!stream) return;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      m.ctx = ctx;
      const buf = new Uint8Array(an.fftSize);
      let last = 0;
      const loop = (ts: number) => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const d = (buf[i] - 128) / 128; sum += d * d; }
        if (ts - last > 90) { last = ts; setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 5)); }
        m.raf = requestAnimationFrame(loop);
      };
      m.raf = requestAnimationFrame(loop);
    } catch { /* เบราว์เซอร์วัดระดับเสียงไม่ได้ = แท่งคลื่นขยับเอง */ }
  };
  useEffect(() => () => stopMeter(), []);
  const cb = useRef({ onText, onInterim });
  cb.current = { onText, onInterim };

  useEffect(() => {
    setListenMode(listenAvailable && canRecord() ? "openai" : browserSpeech() ? "browser" : "none");
  }, [listenAvailable]);

  const upload = async (blob: Blob, seconds: number) => {
    setPhase("transcribing");
    try {
      const fd = new FormData();
      fd.append("audio", blob, "voice");
      fd.append("seconds", String(Math.round(seconds * 10) / 10));
      const res = await apiFetch("/api/voice-assistant/transcribe", { method: "POST", body: fd });
      const j = (await res.json().catch(() => ({}))) as { text?: string; error?: string; fallback?: boolean };
      if (!res.ok) {
        if (j.fallback) { setListenMode(browserSpeech() ? "browser" : "none"); toast.info(`${j.error ?? "ตัวฟังหลักใช้ไม่ได้"} — เปลี่ยนไปใช้ตัวฟังของเบราว์เซอร์`); }
        else toast.error(j.error || "ฟังเสียงไม่สำเร็จ ลองใหม่อีกครั้ง");
        return;
      }
      const text = (j.text ?? "").trim();
      if (!text) { toast.info("ไม่ได้ยินคำพูด ลองพูดใกล้ไมค์อีกครั้ง"); return; }
      cb.current.onText(text);
    } catch {
      toast.error("ส่งเสียงไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setPhase((p) => (p === "transcribing" ? "idle" : p));
    }
  };

  const stop = () => {
    pressing.current = false;
    setLatched(false);
    if (latchTimer.current) { clearTimeout(latchTimer.current); latchTimer.current = null; }
    if (recRef.current && recRef.current.state === "recording") { recRef.current.stop(); recRef.current = null; return; }
    if (srRef.current) srRef.current.stop();
  };

  const start = async () => {
    if (phase !== "idle" || disabled) return;
    pressing.current = true;
    window.speechSynthesis?.cancel();
    if (listenMode === "openai") {
      setPhase("starting");
      try {
        // ตัดเสียงก้อง/เสียงรบกวน + ปรับความดังอัตโนมัติ (มือถือถือห่างปากก็ยังได้ยิน)
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
        const mime = pickMime();
        const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 64_000 });
        const chunks: Blob[] = [];
        mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        mr.onstop = () => {
          stopMeter();
          stream.getTracks().forEach((t) => t.stop());
          const secs = (Date.now() - startedAt.current) / 1000;
          if (secs < 0.5 || !chunks.length) { setPhase("idle"); toast.info("พูดสั้นเกินไป ลองใหม่อีกครั้ง"); return; }
          void upload(new Blob(chunks, { type: mr.mimeType || mime || "audio/webm" }), secs);
        };
        recRef.current = mr;
        startedAt.current = Date.now();
        mr.start();
        startMeter(stream);
        setPhase("recording");
        if (!pressing.current) stop();   // ปล่อยนิ้วก่อนไมค์พร้อม
      } catch {
        stopMeter();
        pressing.current = false;
        setPhase("idle");
        toast.error("เปิดไมค์ไม่ได้ — อนุญาตให้เว็บนี้ใช้ไมโครโฟนก่อน (ไอคอนแม่กุญแจข้างชื่อเว็บ)");
      }
      return;
    }
    const SR = browserSpeech();
    if (listenMode === "browser" && SR) {
      const sr = new SR();
      sr.lang = "th-TH"; sr.interimResults = true; sr.continuous = true;
      let last = "";
      sr.onresult = (e) => { last = Array.from(e.results).map((r) => r[0]?.transcript ?? "").join(""); cb.current.onInterim?.(last); };
      sr.onerror = (e) => { if (e.error === "not-allowed") toast.error("เปิดไมค์ไม่ได้ — อนุญาตให้เว็บนี้ใช้ไมโครโฟนก่อน"); };
      sr.onend = () => { stopMeter(); srRef.current = null; setPhase("idle"); if (last.trim()) cb.current.onText(last.trim()); };
      srRef.current = sr;
      try { sr.start(); startMeter(); setPhase("recording"); } catch { setPhase("idle"); }
      return;
    }
    pressing.current = false;
  };

  /** props ปุ่มไมค์ (เมาส์/นิ้ว): กดค้าง-ปล่อย = ส่ง · แตะสั้น = ฟังค้าง แตะอีกครั้ง = ส่ง */
  const holdProps = {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      if (pressing.current || phase === "recording" || phase === "starting") { stop(); return; }   // แตะครั้งที่ 2 = ส่ง
      downAt.current = Date.now();
      void start();
    },
    onPointerUp: () => {
      if (!pressing.current) return;
      if (Date.now() - downAt.current < TAP_MS) {   // แตะสั้น → ฟังต่อจนแตะอีกครั้ง
        setLatched(true);
        latchTimer.current = setTimeout(stop, LATCH_MAX_MS);
        return;
      }
      stop();
    },
    onPointerLeave: () => { if (!latched && Date.now() - downAt.current >= TAP_MS && phase === "recording") stop(); },
    onPointerCancel: () => { if (!latched) stop(); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  /** level = ระดับเสียงสด 0-1 (null = วัดไม่ได้ เช่นตัวฟังของเบราว์เซอร์) · elapsed = วินาทีที่พูด · maxSeconds = โหมดแตะหยุดเองที่ */
  return { phase, listenMode, latched, level: listenMode === "openai" ? level : null, elapsed, maxSeconds: LATCH_MAX_MS / 1000, start, stop, holdProps };
}
