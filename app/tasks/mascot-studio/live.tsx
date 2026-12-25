"use client";

/** 🎀 ตัวละครที่ขยับจริง (ตัวเดียวกับที่ลูกค้าเห็นบนเว็บ) — ภาพ/จุดเปลี่ยน = สร้างใหม่แล้วสลับเมื่อพร้อม · ท่า/ความแรงเปลี่ยนได้ทันที · พ้นจอ/สลับแท็บ = หยุดวาด */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Mascot, type MascotPose } from "@/lib/mascot/engine";
import type { MascotDoc } from "@/lib/mascot/rig";
import { useT } from "@/components/i18n";
import { buildLook, lookKey } from "./pictures";

export type LiveHandle = { go: (p: MascotPose) => void };
export const MascotLive = forwardRef<LiveHandle, { doc: MascotDoc; lang: string; auto?: boolean; className?: string }>(function MascotLive({ doc, lang, auto = true, className = "" }, ref) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null), cur = useRef<Mascot | null>(null), cfg = useRef({ doc, auto }), said = useRef(-1), clock = useRef(0);
  cfg.current = { doc, auto };
  if (cur.current) cur.current.play = doc.play;
  const [err, setErr] = useState(""), [busy, setBusy] = useState(true), [say, setSay] = useState("");
  const key = lookKey(doc);
  useEffect(() => {
    let dead = false; setBusy(true);
    void (async () => {
      let next: Mascot | null = null;
      try {
        const b = await buildLook(cfg.current.doc); if (dead) return;
        const cv = document.createElement("canvas");
        cv.style.cssText = "position:absolute;inset:0;margin:auto;max-width:100%;max-height:100%;visibility:hidden";
        next = new Mascot(cv, b.data, b.rig, cfg.current.doc.play, b.pad);
        cv.width = next.w; cv.height = next.h; await next.ready;
        if (dead || !host.current) { next.destroy(); return; }
        const old = host.current.querySelector("canvas"); host.current.prepend(cv);
        fit(host.current, cv, next); next.render(clock.current); cv.style.visibility = "visible";
        cur.current?.destroy(); old?.remove(); cur.current = next; setErr("");
      } catch (e) { next?.destroy(); if (!dead) setErr(e instanceof Error && !/webgl/i.test(e.message) ? e.message : t("เครื่องนี้แสดงตัวขยับไม่ได้ ลองเปิดด้วย Chrome", "This device can't show the animation. Try Chrome")); }
      if (!dead) setBusy(false);
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    const el = host.current; if (!el) return;
    let raf = 0, last = performance.now(), seen = true, next = 3;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); io.observe(el);
    const ro = new ResizeObserver(() => { const cv = el.querySelector("canvas"); if (cv && cur.current) fit(el, cv, cur.current); }); ro.observe(el);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000), m = cur.current; last = now;
      if (!seen || document.hidden || !m) return;
      const p = cfg.current.doc.play; clock.current += dt * p.speed;
      if (cfg.current.auto && p.auto && clock.current > next) { m.t = clock.current; m.random(); next = clock.current + p.auto * (0.7 + Math.random() * 0.6); }
      m.render(clock.current);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); cur.current?.destroy(); cur.current = null; el.querySelector("canvas")?.remove(); };
  }, []);
  useEffect(() => { if (!say) return; const id = setTimeout(() => setSay(""), 2500 + say.length * 60); return () => clearTimeout(id); }, [say]);
  useImperativeHandle(ref, () => ({ go: (p) => cur.current?.go(p) }), []);
  const tap = () => {
    cur.current?.hello();
    const lines = doc.lines.map((l) => (lang === "en" ? l.en || l.th : l.th || l.en).trim()).filter(Boolean); if (!lines.length) return;
    said.current = (said.current + 1) % lines.length; setSay(lines[said.current]);
  };
  return (
    <div className={`relative overflow-hidden ${className}`} onPointerMove={(e) => { const m = cur.current; if (m && e.pointerType === "mouse") { const r = e.currentTarget.getBoundingClientRect(); m.lookT = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2)); } }} onPointerLeave={() => { if (cur.current) cur.current.lookT = 0; }}>
      <div ref={host} className="absolute inset-0" />
      <button type="button" onClick={tap} className="absolute inset-0 h-full w-full cursor-pointer" aria-label={t("แตะตัวละคร", "Tap the mascot")} />
      {say && <p role="status" className="pointer-events-none absolute left-1/2 top-3 max-w-[85%] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-center text-sm text-slate-800 shadow">{say}</p>}
      {(busy || err) && <p className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-xs text-slate-500"><span className="rounded-full bg-white/90 px-2 py-0.5">{err || t("กำลังเตรียมตัวละคร…", "Preparing the mascot…")}</span></p>}
    </div>
  );
});
/** ขนาดบนจอ = พอดีกล่อง คงสัดส่วน */
function fit(el: HTMLElement, cv: HTMLCanvasElement, m: Mascot) {
  const k = Math.min(el.clientWidth / m.w, el.clientHeight / m.h);
  cv.style.width = `${Math.max(1, Math.floor(m.w * k))}px`; cv.style.height = `${Math.max(1, Math.floor(m.h * k))}px`;
}
