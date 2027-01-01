"use client";

/**
 * 🧍 หน้าโหลดตัวละคร 3D — ตัวละครจิ๋ววิ่งตามเมาส์/นิ้ว (กี่ตัว ตัวไหน = ตั้งที่หน้าคลัง runner-settings.tsx) ตัวที่กำลังเปิดวิ่งนำ (เจ้าของเลือกแบบ A 2026-12-27)
 *   รูปท่าวิ่ง = public/char3d/<ตัว>/run.webp (8 ช่องแนวนอน หันซ้าย)
 *   ช่วงจัดตัวละครขึ้นจอ เครื่องไม่ว่างฟังเมาส์ → heavy = คำนวณทางวิ่งล่วงหน้าแล้วส่งให้การ์ดจอเล่นเอง (element.animate) ตัวละครเลยไม่หยุด
 */
import { useEffect, useRef } from "react";
import { useT } from "@/components/i18n";
import { characterRun, runnersFor, type RunnerPref } from "@/lib/characters-3d";

type Runner = { box: HTMLElement; flip: HTMLElement; size: number; x: number; y: number; d: 1 | -1 };
const COLOR: Record<string, string> = { "pink-girl": "#f9a8d4", "blonde-pink": "#fcd34d", "punk-pink": "#c084fc", bunpink: "#fda4af", "lace-gold": "#fde68a", qipao: "#fca5a5" };
const place = (r: Runner) => `translate3d(${(r.x - r.size / 2).toFixed(1)}px,${(r.y - r.size * 0.62).toFixed(1)}px,0)`;

/** ขยับทุกตัว 1 จังหวะ: ตัวแรกไปหาเป้า ตัวถัดไปตามหลังตัวหน้า */
function chase(list: Runner[], target: [number, number], width: number, dt: number) {
  list.forEach((r, i) => {
    const lead = i ? list[i - 1] : null, dx = (lead ? lead.x - lead.d * r.size * 0.55 : target[0]) - r.x, dy = (lead ? lead.y + 4 : target[1]) - r.y;
    const far = Math.hypot(dx, dy); if (far <= 10) return;
    const v = Math.min(far * 4, width * 0.62 + i * 30);
    r.x += (dx / far) * v * dt; r.y += (dy / far) * v * dt;
    if (Math.abs(dx) > 12) r.d = dx > 0 ? 1 : -1;
  });
}
const roam = (ms: number, w: number, h: number): [number, number] => [w / 2 + Math.cos(ms / 1100) * w * 0.34, h / 2 + Math.sin(ms / 1100) * h * 0.32];

export function RunLoader({ lead, runners, value, stage, heavy }: { lead: string; runners: RunnerPref; value: number; stage: "load" | "setup"; heavy: boolean }) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null), heavyRef = useRef(heavy);
  const goHeavy = useRef<() => void>(() => {});
  const order = runnersFor(lead, runners), who = order.map((c) => c.key).join();

  useEffect(() => {
    const el = root.current; if (!el || !who) return;
    const boxes = [...el.querySelectorAll<HTMLElement>("[data-runner]")];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = el.clientWidth, h = el.clientHeight, raf = 0, last = performance.now(), puff = 0, pointer: [number, number, number] | null = null;
    const list: Runner[] = boxes.map((box, i) => ({ box, flip: box.firstElementChild as HTMLElement, size: 0, x: w * 0.3 - i * 60, y: h * 0.72, d: 1 }));
    const draw = () => list.forEach((r) => { r.box.style.transform = place(r); r.flip.style.transform = `scaleX(${-r.d})`; });
    const fit = () => { w = el.clientWidth; h = el.clientHeight; list.forEach((r, i) => { r.size = Math.min(150, w * 0.32, h * 0.6) * (i ? 0.82 : 1); r.box.style.width = r.box.style.height = `${r.size}px`; if (still) { r.x = w / 2 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * r.size * 0.8; r.y = h * 0.78; } }); draw(); };
    fit();
    const size = new ResizeObserver(fit); size.observe(el);
    if (still) return () => size.disconnect();

    const move = (e: PointerEvent) => { const b = el.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top, performance.now()]; };
    el.addEventListener("pointermove", move); el.addEventListener("pointerdown", move);
    const tick = (now: number) => {
      chase(list, pointer && now - pointer[2] < 2500 ? [pointer[0], pointer[1]] : roam(now, w, h), w, Math.min(0.05, (now - last) / 1000));
      last = now; draw();
      if (now - puff > 130) {
        puff = now; const r = list[list.length - 1], dot = document.createElement("span");
        dot.style.cssText = `position:absolute;width:12px;height:12px;border-radius:50%;pointer-events:none;background:${COLOR[r.box.dataset.runner ?? ""] ?? "#f9a8d4"};left:${r.x - r.d * r.size * 0.3}px;top:${r.y + r.size * 0.22}px`;
        el.append(dot); dot.animate([{ opacity: 0.9, transform: "scale(1)" }, { opacity: 0, transform: "translateY(14px) scale(.2)" }], { duration: 700, easing: "ease-out" }).onfinish = () => dot.remove();
      }
      raf = requestAnimationFrame(tick);
    };
    goHeavy.current = () => {
      cancelAnimationFrame(raf);
      const from = performance.now(), step = 100, count = 900, ghost = list.map((r) => ({ ...r }));
      const box = list.map(() => [] as Keyframe[]), flip = list.map(() => [] as Keyframe[]);
      for (let k = 0; k <= count; k++) {
        ghost.forEach((r, i) => { box[i].push({ transform: place(r) }); flip[i].push({ transform: `scaleX(${-r.d})`, easing: "steps(1,end)" }); });
        for (let s = 0; s < 4; s++) chase(ghost, roam(from + k * step + s * 25, w, h), w, 0.025);
      }
      list.forEach((r, i) => { const o = { duration: count * step, fill: "forwards" as const }; r.box.animate(box[i], o); r.flip.animate(flip[i], o); });
    };
    if (heavyRef.current) goHeavy.current(); else raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); size.disconnect(); el.removeEventListener("pointermove", move); el.removeEventListener("pointerdown", move); goHeavy.current = () => {}; };
  }, [who]);

  useEffect(() => { heavyRef.current = heavy; if (heavy) goHeavy.current(); }, [heavy]);

  const pct = Math.round(Math.min(1, value) * 100);
  return (
    <div ref={root} className="absolute inset-0 touch-none overflow-hidden bg-white">
      <style>{"@keyframes char3d-run{to{transform:translate3d(-100%,0,0)}}@media (prefers-reduced-motion:reduce){.char3d-run{animation:none!important}}"}</style>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("กำลังเปิดตัวละคร", "Opening the character")} className="text-6xl font-semibold leading-none tracking-tight text-slate-800 tabular-nums sm:text-7xl">{pct}%</div>
        <p className="mt-2 text-sm text-slate-600">{stage === "load" ? t("กำลังโหลดตัวละคร", "Loading the character") : t("กำลังจัดตัวละครขึ้นจอ", "Setting up the character")}</p>
        <p className="mt-1 max-w-xs text-xs text-slate-500">{t("ครั้งแรกอาจรอถึง 1 นาที ครั้งต่อไปเปิดได้เร็ว", "The first time can take up to a minute. After that it opens fast.")}</p>
      </div>
      {order.map((c, i) => (
        <div key={c.key} data-runner={c.key} aria-hidden className="pointer-events-none absolute left-0 top-0 will-change-transform" style={{ zIndex: 9 - i }}>
          <div className="relative h-full w-full">
            <span className="absolute inset-x-[26%] bottom-[2%] h-[7%] rounded-full bg-slate-900/10" />
            <div className="relative h-full w-full overflow-hidden">
              <div className="char3d-run absolute inset-y-0 left-0 w-[800%] will-change-transform" style={{ backgroundImage: `url(${characterRun(c.key)})`, backgroundSize: "100% 100%", animation: `char3d-run .64s steps(8) ${-i * 0.21}s infinite` }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
