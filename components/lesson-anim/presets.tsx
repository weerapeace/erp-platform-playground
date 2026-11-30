"use client";

/**
 * 🎞️ คลังภาพเคลื่อนไหวสอนสำเร็จรูป — ฉากกดเล่นได้ (แถบลาก / ปุ่มสลับ)
 *   ฉากเรื่องไฟ = สตูดิโอจำลอง (studio.tsx · ตาราง STUDIO ด้านล่าง) · ฉากอื่น = PRESETS
 *   รายชื่อ + คำอธิบาย = lib/lesson-anim.ts (ANIM_PRESETS) · เพิ่มฉาก: เพิ่มทั้ง 2 ที่
 *   วาดเป็น SVG ล้วน (ไม่โหลดไลบรารี เบา เปิดบนมือถือได้)
 */
import { useState, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { StudioSim, type StudioChip, type StudioConfig } from "./studio";
import dynamic from "next/dynamic";
// สตูดิโอตัวเต็มหนัก (ตัวคำนวณ + 3D + พิมพ์) — โหลดเมื่อบทเรียนเปิดภาพสอนนี้จริงเท่านั้น ไม่ให้หน้าศูนย์เรียนรู้หนักตาม
const StudioLab = dynamic(() => import("./studio-lab").then((m) => m.StudioLab), {
  ssr: false,
  loading: () => <div className="h-[420px] animate-pulse rounded-xl bg-slate-100" />,
});

type Ctl =
  | { kind: "range"; label: string; min: number; max: number; step: number; init: number; fmt?: (v: number) => string }
  | { kind: "buttons"; options: string[]; init?: number };

type SceneOut = {
  bg?: string; lampX?: number | null; color?: string; beam?: number; soft?: number;
  product?: string | null; productOpacity?: number; shadow?: number;
  extra?: ReactNode; caption: string;
};

type Preset = { ctl: Ctl; scene: (v: number) => SceneOut };

const PRESETS: Record<string, Preset> = {
  "light-sources": {
    ctl: { kind: "buttons", get options() { return [tr("แดด", "Sun"), tr("ไฟในเฟรม", "Practical"), tr("ไฟที่มีอยู่แล้ว", "Ambient")]; } },
    scene: (v) => v === 0
      ? { bg: "#85B7EB", lampX: null, extra: <circle cx={40} cy={44} r={14} fill="#FAC775" />, caption: tr("แสงธรรมชาติ — แดด จันทร์ ไฟ", "Natural light — sun, moon, fire") }
      : v === 1
        ? { lampX: null, extra: <g><rect x={90} y={54} width={10} height={60} fill="#5F5E5A" /><circle cx={95} cy={50} r={10} fill="#FAC775" /></g>, caption: tr("ไฟที่เห็นในภาพ (Practical) — โคมไฟ หลอดไฟ", "Practical light (visible in frame) — lamps, bulbs") }
        : { lampX: null, extra: <g><rect x={20} y={28} width={6} height={100} fill="#5F5E5A" /><circle cx={30} cy={30} r={7} fill="#FAC775" /></g>, caption: tr("ไฟที่มีอยู่แล้วในสถานที่ (Ambient) — ไฟถนน ป้ายไฟ", "Ambient light (already on location) — street lights, signs") },
  },
  "iso-noise": {
    ctl: { kind: "range", label: "ISO", min: 100, max: 6400, step: 100, init: 400 },
    scene: (v) => {
      const n = Math.round(v / 100);
      return {
        productOpacity: Math.min(1, 0.3 + v / 2000),
        extra: <g>{Array.from({ length: n }, (_, j) => <circle key={j} cx={(j * 53) % 320} cy={24 + ((j * 37) % 116)} r={1.3} fill="#fff" opacity={0.55} />)}</g>,
        caption: v > 2000 ? tr("สว่างขึ้น แต่ภาพเป็นเม็ดหยาบ — เพิ่มไฟดีกว่า", "Brighter, but noisy — better to add light") : tr("ภาพเนียน", "Clean image"),
      };
    },
  },
  histogram: {
    ctl: { kind: "range", get label() { return tr("ค่าแสง", "Exposure"); }, min: -3, max: 3, step: 0.5, init: 0, fmt: (v) => (v > 0 ? `+${v}` : `${v}`) },
    scene: (v) => ({
      lampX: null, product: null,
      extra: (
        <g>
          {[3, 6, 10, 14, 11, 7, 4].map((h, j) => <rect key={j} x={100 + j * 18 + v * 30} y={130 - h * 6} width={14} height={h * 6} fill="#B4B2A9" />)}
          <line x1={70} y1={130} x2={70} y2={34} stroke="#E24B4A" strokeWidth={2} />
          <line x1={250} y1={130} x2={250} y2={34} stroke="#E24B4A" strokeWidth={2} />
        </g>
      ),
      caption: v >= 2 ? tr("กราฟชนขอบขวา = ขาวโพลน", "Graph hits the right edge = blown out") : v <= -2 ? tr("กราฟชนขอบซ้าย = ดำมืด", "Graph hits the left edge = crushed blacks") : tr("กราฟอยู่กลาง ค่าแสงพอดี", "Graph in the middle = good exposure"),
    }),
  },
};

function Scene({ s }: { s: SceneOut }) {
  const lampX = s.lampX === undefined ? 190 : s.lampX;
  const color = s.color ?? "#FAC775";
  const soft = s.soft ?? 0;
  const spread = 12 + soft * 0.4;
  const product = s.product === undefined ? "#F1EFE8" : s.product;
  const shadow = (s.shadow ?? 0.6) - soft * 0.004;
  return (
    <svg viewBox="0 0 320 140" className="block h-auto w-full" role="img" aria-label={s.caption}>
      <rect width={320} height={140} rx={8} fill={s.bg ?? "#444441"} />
      {lampX !== null && (
        <>
          <polygon points={`${lampX + 9},80 240,${58 - spread} 240,${118 + spread}`} fill={color} opacity={s.beam ?? 0.25} />
          <g transform={`translate(${lampX},80)`}>
            <rect x={-9} y={-12} width={18} height={24} rx={3} fill="#888780" />
            <circle cx={9} cy={0} r={5} fill={color} />
          </g>
        </>
      )}
      {s.extra}
      {product !== null && (
        <>
          <ellipse cx={262} cy={122} rx={26 + soft * 0.35} ry={5} fill="#000" opacity={Math.max(0.05, shadow)} />
          <rect x={240} y={58} width={44} height={62} rx={4} fill={product} opacity={s.productOpacity ?? 1} />
        </>
      )}
    </svg>
  );
}

/** ปุ่มลัด: ข้อความเป็น getter → เปลี่ยนตามภาษา (set ไม่เปลี่ยน) */
const chip = (label: [string, string], set: StudioChip["set"], tip: [string, string]): StudioChip => ({
  get label() { return tr(label[0], label[1]); }, set, get tip() { return tr(tip[0], tip[1]); },
});

/** ฉากเรื่องไฟ = สตูดิโอจำลอง (ผังไฟ + จอกล้อง) · ฉากอื่น (ชนิดแหล่งแสง · ISO · Histogram) ใช้ฉากเดี่ยวด้านบน */
const STUDIO: Record<string, StudioConfig> = {
  "light-mood": { focus: "angle", init: { d: 2.2, a: 20, soft: 85, k: 5600 }, chips: [
    chip(["สดใส", "Bright"], { d: 2.2, a: 20, soft: 85, k: 5600 }, ["สดใส = ไฟนุ่ม อยู่ไกล เกือบตรงหน้า", "Bright = soft light, far away, almost head-on"]),
    chip(["ดราม่า", "Dramatic"], { d: 0.7, a: 100, soft: 10, k: 3200 }, ["ดราม่า = ไฟแข็ง ชิดสินค้า ส่องด้านข้าง", "Dramatic = hard light, close to the product, from the side"])] },
  "light-falloff": { focus: "dist", init: { a: 35, d: 1 }, exposure: "fixed" },
  "color-temp": { focus: "k", init: { a: 35 } },
  "key-contrast": { focus: "dist", chips: [
    chip(["High-key", "High-key"], { d: 2.6, a: 15, soft: 90, k: 5600 }, ["High-key = สว่างทั่ว เงาน้อย", "High-key = bright overall, few shadows"]),
    chip(["Low-key", "Low-key"], { d: 0.6, a: 85, soft: 20 }, ["Low-key = มืดเยอะ แสงเงาตัดกันแรง", "Low-key = mostly dark, strong contrast"])] },
  "hard-soft": { focus: "soft", init: { soft: 0, a: 45 } },
  "light-position": { focus: "angle", init: { a: 0, soft: 30 } },
  "light-types": { focus: "k", chips: [
    chip(["ทังสเตน", "Tungsten"], { k: 3200, soft: 20 }, ["ทังสเตน: แรง แสงอุ่นออกส้ม", "Tungsten: strong, warm orange light"]),
    chip(["HMI", "HMI"], { k: 5600, soft: 10, d: 2.5 }, ["HMI: แรงมาก แทนแสงแดด วางไกลได้", "HMI: very strong, stands in for sunlight, can sit far away"]),
    chip(["LED", "LED"], { k: 4400, soft: 60 }, ["LED: ปรับสีและความแรงได้ละเอียด", "LED: fine control of color and intensity"])] },
  diffusion: { focus: "soft", init: { soft: 0, a: 45 }, chips: [
    chip(["ไม่มีซอฟต์บ็อกซ์", "No softbox"], { soft: 0 }, ["ไฟเปล่า", "Bare light"]),
    chip(["ใส่ซอฟต์บ็อกซ์", "With softbox"], { soft: 90 }, ["ผ้า/กระดาษคั่นหน้าไฟ", "Fabric or paper diffuser in front of the light"])] },
  flag: { focus: "dist", init: { d: 1.6, a: 50 }, chips: [
    chip(["ไม่บัง", "No flag"], { flag: false }, ["แสงหกโดนฉากหลัง", "Light spills onto the background"]),
    chip(["ใส่ Flag", "Add flag"], { flag: true }, ["Flag บังแสงไม่ให้โดนฉากหลัง ฉากหลังมืดลง", "The flag keeps light off the background, so it gets darker"])] },
};

export function hasPreset(key: string) { return key in PRESETS || key in STUDIO || key === "studio-lab"; }

export function PresetAnim({ animKey }: { animKey: string }) {
  if (animKey === "studio-lab") return <StudioLab variant="embed" />;
  if (STUDIO[animKey]) return <StudioSim config={STUDIO[animKey]} />;
  return <ScenePreset animKey={animKey} />;
}

function ScenePreset({ animKey }: { animKey: string }) {
  const t = useT();
  const p = PRESETS[animKey];
  const init = p ? (p.ctl.kind === "range" ? p.ctl.init : (p.ctl.init ?? 0)) : 0;
  const [v, setV] = useState(init);
  if (!p) return <p className="text-[12px] text-slate-400">{t("ไม่พบภาพเคลื่อนไหว", "Animation not found:")} “{animKey}”</p>;
  const ctl = p.ctl;
  const scene = p.scene(v);
  return (
    <div>
      <p className="mb-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-center text-[13px] font-medium text-white" aria-live="polite">{scene.caption}</p>
      <Scene s={scene} />
      {ctl.kind === "range" ? (
        <div className="mt-2 flex items-center gap-2">
          <span className="w-16 shrink-0 text-[12px] text-slate-500">{ctl.label}</span>
          <input type="range" min={ctl.min} max={ctl.max} step={ctl.step} value={v} onChange={(e) => setV(Number(e.target.value))} className="min-w-0 flex-1 accent-indigo-600" aria-label={ctl.label} />
          <span className="w-16 shrink-0 text-right text-[12px] font-medium text-slate-700">{ctl.fmt ? ctl.fmt(v) : v}</span>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {ctl.options.map((o, j) => (
            <button key={o} type="button" onClick={() => setV(j)}
              className={`rounded-full border px-3 py-1 text-[12px] ${v === j ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
