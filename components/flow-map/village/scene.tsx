"use client";

/**
 * 🎨 ชิ้นภาพของหมู่บ้าน (SVG ล้วน ไม่ใช้ไลบรารี) — ฉากสำรองเมื่อยังไม่มีภาพ AI · บ้าน 9 แบบ · บ้านในแผน (ร่างดินสอ)
 *   นกส่งจดหมาย · แมวหน้าร้าน · โคมไฟ · หิ่งห้อย · ควันปล่อง — ตัวละครคิดใหม่ทั้งหมด (ไม่อิงผลงานของสตูดิโอใด)
 *   ท่าขยับ = CSS (class fv-*) + SMIL animateMotion (นกบินตามทาง) · ปิดเองเมื่อ prefers-reduced-motion (ตัวแม่ไม่วาดของขยับ)
 */
import { memo } from "react";
import type { HouseStyle, VillageTime } from "@/lib/flow-village";
import { VILLAGE_W, VILLAGE_H } from "@/lib/flow-village";

export const VILLAGE_CSS = `
.fv-bounce{transform-box:fill-box;transform-origin:50% 100%;animation:fv-bounce .9s cubic-bezier(.34,1.56,.64,1) both}
@keyframes fv-bounce{0%{transform:scale(1,1)}25%{transform:scale(1.06,.9)}55%{transform:scale(.96,1.08) translateY(-10px)}80%{transform:scale(1.02,.98)}100%{transform:scale(1,1)}}
.fv-smoke circle{transform-box:fill-box;transform-origin:center;animation:fv-smoke 4.2s ease-out infinite;opacity:0}
.fv-smoke circle:nth-child(2){animation-delay:1.4s}.fv-smoke circle:nth-child(3){animation-delay:2.8s}
@keyframes fv-smoke{0%{transform:translate(0,0) scale(.4);opacity:0}15%{opacity:.75}100%{transform:translate(18px,-70px) scale(1.6);opacity:0}}
.fv-fly{animation:fv-fly 6s ease-in-out infinite alternate}
@keyframes fv-fly{0%{opacity:.1;transform:translate(0,0)}50%{opacity:1}100%{opacity:.2;transform:translate(14px,-18px)}}
.fv-wing{transform-box:fill-box;transform-origin:50% 100%;animation:fv-wing .28s ease-in-out infinite alternate}
@keyframes fv-wing{from{transform:scaleY(1)}to{transform:scaleY(-.55)}}
.fv-tail{transform-box:fill-box;transform-origin:0% 100%;animation:fv-tail 2.6s ease-in-out infinite}
@keyframes fv-tail{0%,100%{transform:rotate(0deg)}50%{transform:rotate(-16deg)}}
.fv-blink{transform-box:fill-box;transform-origin:center;animation:fv-blink 5s infinite}
@keyframes fv-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
.fv-glow{animation:fv-glow 3s ease-in-out infinite alternate}
@keyframes fv-glow{from{opacity:.55}to{opacity:1}}
.fv-cloud{animation:fv-cloud 60s linear infinite alternate}
@keyframes fv-cloud{from{transform:translateX(-30px)}to{transform:translateX(40px)}}
.fv-house{cursor:pointer;transition:opacity .45s ease,filter .45s ease}
.fv-house:focus-visible{outline:none}
.fv-house:focus-visible .fv-plaque rect,.fv-house:hover .fv-plaque rect{stroke:#7c3aed;stroke-width:2}
.fv-pop{animation:fv-pop .35s cubic-bezier(.34,1.56,.64,1) both}
@keyframes fv-pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
.fv-cap{animation:fv-cap .45s cubic-bezier(.22,1,.36,1) both}
@keyframes fv-cap{from{transform:translateY(14px);opacity:0}to{transform:translateY(0);opacity:1}}
@media (prefers-reduced-motion: reduce){.fv-bounce,.fv-smoke circle,.fv-fly,.fv-wing,.fv-tail,.fv-blink,.fv-glow,.fv-cloud,.fv-pop,.fv-cap{animation:none!important}.fv-smoke circle{opacity:.4}}
`;

/** ฉากสำรอง (ยังไม่มีภาพ AI) — ฟ้า เมฆ หมู่บ้านไกล เนินหญ้าซ้อนชั้น ต้นไม้ใหญ่ */
export const FallbackBackdrop = memo(function FallbackBackdrop({ time, motion }: { time: VillageTime; motion: boolean }) {
  const sky = time === "night" ? ["#0f1d45", "#2b3f7a"] : time === "dusk" ? ["#f3a46b", "#fbd7a1"] : ["#3fb4ea", "#bfe9fb"];
  const hill = time === "night" ? ["#284a46", "#1f3c3a", "#173230"] : time === "dusk" ? ["#9fb35a", "#86a24c", "#6f8e3f"] : ["#9fd36a", "#7fc055", "#63a845"];
  const cloud = time === "night" ? "#3c4f86" : time === "dusk" ? "#ffe6c8" : "#ffffff";
  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id="fv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={sky[0]} /><stop offset="1" stopColor={sky[1]} /></linearGradient>
        <radialGradient id="fv-sun" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={time === "night" ? "#fffbe6" : "#fff7c2"} /><stop offset="1" stopColor={time === "night" ? "#fffbe6" : "#fff7c2"} stopOpacity="0" /></radialGradient>
      </defs>
      <rect width={VILLAGE_W} height={VILLAGE_H} fill="url(#fv-sky)" />
      <circle cx={time === "dusk" ? 1180 : 1260} cy={time === "dusk" ? 330 : 150} r={130} fill="url(#fv-sun)" />
      <circle cx={time === "dusk" ? 1180 : 1260} cy={time === "dusk" ? 330 : 150} r={time === "night" ? 30 : 46} fill={time === "night" ? "#fdf6d8" : time === "dusk" ? "#ffcf7a" : "#fff6b8"} />
      {time === "night" && Array.from({ length: 70 }, (_, i) => <circle key={i} cx={(i * 211) % VILLAGE_W} cy={(i * 97) % 330} r={i % 5 === 0 ? 1.8 : 1} fill="#fff" opacity={0.5 + (i % 3) * 0.2} />)}
      <g className={motion ? "fv-cloud" : undefined} fill={cloud} opacity={time === "night" ? 0.5 : 0.95}>
        {[[230, 150, 1], [700, 95, 1.3], [1050, 210, 0.9], [420, 260, 0.7]].map(([x, y, s], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
            <ellipse cx="0" cy="20" rx="120" ry="38" /><circle cx="-50" cy="0" r="46" /><circle cx="10" cy="-26" r="62" /><circle cx="70" cy="2" r="44" />
          </g>
        ))}
      </g>
      {/* หมู่บ้านไกลหลังคาส้มอิฐ */}
      <path d="M0 400 Q 260 330 520 372 T 1040 352 T 1536 380 V 470 H0Z" fill={hill[0]} opacity={0.75} />
      {Array.from({ length: 14 }, (_, i) => {
        const x = 520 + i * 34 + (i % 3) * 6, y = 356 + (i % 4) * 4;
        return <g key={i}><rect x={x} y={y} width={18} height={12} fill={time === "night" ? "#7d7a8c" : "#f2e3c6"} /><path d={`M${x - 3} ${y} L${x + 9} ${y - 9} L${x + 21} ${y}Z`} fill={time === "night" ? "#7a4b3a" : "#c8643a"} />{time === "night" && i % 2 === 0 && <rect x={x + 6} y={y + 4} width={5} height={4} fill="#ffd36b" />}</g>;
      })}
      <path d="M0 450 Q 300 400 640 440 T 1536 430 V 640 H0Z" fill={hill[0]} />
      <path d="M0 560 Q 420 480 860 560 T 1536 540 V 800 H0Z" fill={hill[1]} />
      <path d="M0 720 Q 500 640 1000 720 T 1536 700 V 1024 H0Z" fill={hill[2]} />
      {/* ต้นไม้ใหญ่ขวา */}
      <g transform="translate(1440 520)">
        <path d="M-14 0 C -18 -80 -10 -150 0 -200 L 16 -200 C 22 -140 26 -70 22 0Z" fill={time === "night" ? "#3a2c24" : "#7a5638"} />
        {[[-70, -230, 90], [40, -260, 100], [-10, -320, 95], [90, -200, 70], [-110, -170, 60]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={time === "night" ? "#1f4034" : i % 2 ? "#4f9a4a" : "#5fae54"} />)}
      </g>
    </g>
  );
});

/** โทนทับตามช่วงเวลา (ใช้เมื่อมีแค่ภาพกลางวัน) */
export function TimeTint({ time }: { time: VillageTime }) {
  if (time === "day") return null;
  return <rect width={VILLAGE_W} height={VILLAGE_H} fill={time === "night" ? "#0a1838" : "#ff8a3d"} opacity={time === "night" ? 0.55 : 0.22} style={{ mixBlendMode: "multiply" }} pointerEvents="none" />;
}

const WALL = "#f6e7c8", WALL_DK = "#e3cfa6", WOOD = "#9a6a43", WOOD_DK = "#6e4a2e", WIN = "#cfe6f2";

function Win({ x, y, w = 18, h = 20, lit }: { x: number; y: number; w?: number; h?: number; lit: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill={lit ? "#ffd36b" : WIN} stroke={WOOD_DK} strokeWidth={2} />
      {lit && <rect x={x - 6} y={y - 6} width={w + 12} height={h + 12} rx={8} fill="#ffd36b" opacity={0.25} className="fv-glow" />}
      <path d={`M${x + w / 2} ${y}V${y + h}M${x} ${y + h / 2}H${x + w}`} stroke={WOOD_DK} strokeWidth={1.5} />
    </g>
  );
}
function Door({ x, y, w = 20, h = 30, c = WOOD }: { x: number; y: number; w?: number; h?: number; c?: string }) {
  return <g><path d={`M${x} ${y + h}V${y + 8}Q${x} ${y} ${x + w / 2} ${y}Q${x + w} ${y} ${x + w} ${y + 8}V${y + h}Z`} fill={c} stroke={WOOD_DK} strokeWidth={2} /><circle cx={x + w - 5} cy={y + h / 2 + 3} r={1.8} fill="#f5d27a" /></g>;
}
function Flowers({ x, y }: { x: number; y: number }) {
  return <g><rect x={x} y={y} width={22} height={7} rx={2} fill="#b0623a" />{[3, 9, 15, 20].map((dx, i) => <circle key={i} cx={x + dx} cy={y - 2} r={3.2} fill={["#f25f7a", "#ffd23f", "#f78fb3", "#ff8a3d"][i]} />)}</g>;
}

/** บ้าน 1 หลัง — จุด (0,0) = กลางฐาน · กว้างราว 130 สูงราว 120 */
export const HouseArt = memo(function HouseArt({ style, roof, lit, smoke, label }: { style: HouseStyle; roof: string; lit: boolean; smoke: boolean; label: string }) {
  const shadow = <ellipse cx={0} cy={2} rx={72} ry={10} fill="#2c3b1d" opacity={0.18} />;
  switch (style) {
    case "shop": return (
      <g>{shadow}
        <rect x={-58} y={-86} width={116} height={86} rx={4} fill="#5fa877" stroke="#2f6b45" strokeWidth={2.5} />
        <path d="M-66 -86 L0 -128 L66 -86Z" fill={roof} stroke="#2f6b45" strokeWidth={2.5} strokeLinejoin="round" />
        <rect x={-40} y={-104} width={80} height={14} rx={3} fill="#fff6dc" stroke="#2f6b45" strokeWidth={1.5} />
        <text x={0} y={-94} textAnchor="middle" fontSize={10} fontWeight={700} fill="#2f6b45">{label.slice(0, 12)}</text>
        {/* กันสาดลายทาง */}
        <path d="M-60 -66 H60 L54 -52 H-54Z" fill="#fff6dc" />
        {[-48, -24, 0, 24].map((x) => <path key={x} d={`M${x - 6} -66 H${x + 6} L${x + 5} -52 H${x - 5}Z`} fill="#e8604c" />)}
        <rect x={-48} y={-46} width={50} height={32} rx={3} fill={lit ? "#ffd36b" : WIN} stroke="#2f6b45" strokeWidth={2} />
        {lit && <rect x={-54} y={-52} width={62} height={44} rx={8} fill="#ffd36b" opacity={0.25} className="fv-glow" />}
        <Door x={18} y={-40} w={24} h={40} c="#3f7f56" />
        {/* ไม้เลื้อยออกดอก */}
        <path d="M-58 -10 C -66 -40 -52 -60 -62 -84" stroke="#3d7f3a" strokeWidth={3} fill="none" />
        {[[-62, -30], [-57, -52], [-63, -72]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4} fill={i % 2 ? "#f78fb3" : "#ffd23f"} />)}
        <Flowers x={-50} y={-8} /><Flowers x={46} y={-6} />
      </g>
    );
    case "factory": return (
      <g>{shadow}
        <rect x={34} y={-150} width={18} height={60} fill="#a2563a" stroke={WOOD_DK} strokeWidth={2} />
        {smoke && <g className="fv-smoke" fill="#f4f1ea">{[0, 1, 2].map((i) => <circle key={i} cx={43} cy={-156} r={9} />)}</g>}
        <rect x={-66} y={-80} width={132} height={80} rx={3} fill="#d98a5f" stroke={WOOD_DK} strokeWidth={2.5} />
        <path d="M-70 -80 L-40 -108 L-40 -80 L-10 -108 L-10 -80 L20 -108 L20 -80 L70 -80" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        {[-52, -20, 12].map((x) => <Win key={x} x={x} y={-64} w={20} h={18} lit={lit} />)}
        <rect x={40} y={-44} width={22} height={44} fill={WOOD} stroke={WOOD_DK} strokeWidth={2} />
        <path d="M40 -44 L62 0 M62 -44 L40 0" stroke={WOOD_DK} strokeWidth={1.5} />
        <Win x={-52} y={-34} w={20} h={18} lit={lit} />
      </g>
    );
    case "barn": return (
      <g>{shadow}
        <path d="M-62 0 V-72 L-40 -104 H40 L62 -72 V0Z" fill="#c9553f" stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        <path d="M-70 -70 L-42 -110 H42 L70 -70" fill="none" stroke={roof} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
        <rect x={-24} y={-52} width={48} height={52} fill="#f2dfbf" stroke={WOOD_DK} strokeWidth={2} />
        <path d="M-24 -52 L24 0 M24 -52 L-24 0" stroke={WOOD_DK} strokeWidth={2} />
        <Win x={-10} y={-90} w={20} h={18} lit={lit} />
        <g transform="translate(-58 -2)"><rect x={0} y={-16} width={20} height={16} fill="#e7c27d" stroke={WOOD_DK} strokeWidth={1.5} /><rect x={6} y={-28} width={16} height={12} fill="#d9b06a" stroke={WOOD_DK} strokeWidth={1.5} /></g>
      </g>
    );
    case "workshop": return (
      <g>{shadow}
        <rect x={-58} y={-72} width={116} height={72} rx={3} fill="#c8955f" stroke={WOOD_DK} strokeWidth={2.5} />
        {[-40, -20, 0, 20, 40].map((x) => <path key={x} d={`M${x} -72V0`} stroke="#a87a48" strokeWidth={1.2} />)}
        <path d="M-68 -66 L-40 -112 H48 L68 -66Z" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        <Win x={-44} y={-56} w={24} h={20} lit={lit} />
        <Door x={10} y={-38} w={26} h={38} />
        <g transform="translate(46 -60)"><circle r={9} fill="#f2dfbf" stroke={WOOD_DK} strokeWidth={2} /><path d="M-5 -5 L5 5 M5 -5 L-5 5" stroke={WOOD_DK} strokeWidth={2} /></g>
        <rect x={-60} y={-10} width={28} height={10} fill={WOOD} stroke={WOOD_DK} strokeWidth={1.5} />
      </g>
    );
    case "tower": return (
      <g>{shadow}
        <rect x={-34} y={-118} width={68} height={118} rx={3} fill={WALL} stroke={WOOD_DK} strokeWidth={2.5} />
        <path d="M-44 -118 L0 -166 L44 -118Z" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        <Win x={-10} y={-104} w={20} h={22} lit={lit} />
        <Win x={-10} y={-70} w={20} h={18} lit={lit} />
        <Door x={-11} y={-34} w={22} h={34} />
        <g transform="translate(46 -82)"><circle r={11} fill="#fff6dc" stroke={WOOD_DK} strokeWidth={2.5} /><path d="M8 8 L16 16" stroke={WOOD_DK} strokeWidth={4} strokeLinecap="round" /></g>
        <Flowers x={-56} y={-8} />
      </g>
    );
    case "office": return (
      <g>{shadow}
        <rect x={-62} y={-104} width={124} height={104} rx={3} fill={WALL} stroke={WOOD_DK} strokeWidth={2.5} />
        <path d="M-70 -104 L0 -136 L70 -104Z" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        {[-44, -9, 26].map((x) => <Win key={`a${x}`} x={x} y={-92} w={18} h={20} lit={lit} />)}
        {[-44, 26].map((x) => <Win key={`b${x}`} x={x} y={-52} w={18} h={20} lit={lit} />)}
        <Door x={-12} y={-42} w={24} h={42} c="#8a5a3a" />
        <path d="M-62 -60 H62" stroke={WALL_DK} strokeWidth={3} />
      </g>
    );
    case "shed": return (
      <g>{shadow}
        <rect x={-50} y={-62} width={84} height={62} rx={3} fill="#d9b48a" stroke={WOOD_DK} strokeWidth={2.5} />
        <path d="M-58 -58 L-8 -96 L42 -58Z" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        <Win x={-38} y={-48} w={18} h={18} lit={lit} />
        <Door x={-4} y={-34} w={22} h={34} />
        {/* รถเข็นส่งของ */}
        <g transform="translate(52 -4)"><rect x={-4} y={-22} width={30} height={16} fill="#e7c27d" stroke={WOOD_DK} strokeWidth={1.5} /><rect x={2} y={-34} width={18} height={12} fill="#d9b06a" stroke={WOOD_DK} strokeWidth={1.5} /><circle cx={2} cy={-3} r={5} fill={WOOD_DK} /><circle cx={22} cy={-3} r={5} fill={WOOD_DK} /></g>
      </g>
    );
    case "bank": return (
      <g>{shadow}
        <rect x={-56} y={-82} width={112} height={82} rx={3} fill={WALL} stroke={WOOD_DK} strokeWidth={2.5} />
        <path d="M-62 -82 Q0 -140 62 -82Z" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} />
        {[-42, -18, 18, 42].map((x) => <rect key={x} x={x - 4} y={-76} width={8} height={70} fill="#efe1c4" stroke={WALL_DK} strokeWidth={1.2} />)}
        <Door x={-11} y={-36} w={22} h={36} c="#8a5a3a" />
        <g transform="translate(0 -104)"><circle r={10} fill="#f5c84b" stroke="#a87a1e" strokeWidth={2} /><text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#8a5a12">฿</text></g>
        <Win x={-34} y={-62} w={14} h={18} lit={lit} /><Win x={20} y={-62} w={14} h={18} lit={lit} />
      </g>
    );
    default: return (
      <g>{shadow}
        <rect x={-54} y={-74} width={108} height={74} rx={4} fill={WALL} stroke={WOOD_DK} strokeWidth={2.5} />
        <path d="M-64 -72 L0 -122 L64 -72Z" fill={roof} stroke={WOOD_DK} strokeWidth={2.5} strokeLinejoin="round" />
        <rect x={24} y={-112} width={12} height={22} fill="#a2563a" stroke={WOOD_DK} strokeWidth={1.5} />
        <Win x={-40} y={-56} w={20} h={20} lit={lit} />
        <Win x={22} y={-56} w={20} h={20} lit={lit} />
        <Door x={-11} y={-34} w={22} h={34} />
        <Flowers x={-46} y={-8} /><Flowers x={26} y={-8} />
      </g>
    );
  }
});

/** บ้านในแผน (ยังไม่มีในระบบ) — โครงไม้ร่างดินสอ เส้นประ */
export const PlanArt = memo(function PlanArt({ status }: { status: "plan" | "doing" | "live" }) {
  const c = status === "live" ? "#2f7d4a" : status === "doing" ? "#a8641e" : "#6b5b4b";
  const fill = status === "live" ? "#e6f4ea" : status === "doing" ? "#fdf1df" : "#fbf7ee";
  return (
    <g>
      <ellipse cx={0} cy={2} rx={62} ry={8} fill="#2c3b1d" opacity={0.12} />
      <path d="M-52 0 V-70 L0 -114 L52 -70 V0Z" fill={fill} fillOpacity={0.7} stroke={c} strokeWidth={2.2} strokeDasharray="7 5" strokeLinejoin="round" />
      <path d="M-52 -70 H52 M-52 -35 H52 M-26 0 V-70 M26 0 V-70 M-52 -70 L0 -35 M52 -70 L0 -35" stroke={c} strokeWidth={1.2} strokeDasharray="3 4" opacity={0.65} />
      {status === "doing" && <path d="M58 -96 L70 -120 M64 -100 L78 -116" stroke={c} strokeWidth={2} strokeLinecap="round" />}
    </g>
  );
});

/** นกส่งจดหมาย (คิดใหม่: นกกลมสีฟ้าคาบซองจดหมาย) */
export function Bird({ path, dur, delay }: { path: string; dur: number; delay: number }) {
  return (
    <g>
      <g>
        <path d="M-9 0 C -9 -8 7 -10 10 -2 C 12 4 4 8 -4 7 C -8 6 -9 3 -9 0Z" fill="#5aa9e6" stroke="#2d6e9e" strokeWidth={1.2} />
        <path className="fv-wing" d="M-3 -4 C -2 -14 6 -16 7 -6Z" fill="#8ccaf5" stroke="#2d6e9e" strokeWidth={1} />
        <circle cx={6} cy={-2} r={1.4} fill="#1d2a3a" />
        <path d="M10 -1 L15 1 L10 2Z" fill="#f2a33a" />
        <rect x={9} y={2} width={9} height={6} rx={1} fill="#fff8e6" stroke="#b9925a" strokeWidth={0.8} transform="rotate(12 13 5)" />
        <animateMotion dur={`${dur}s`} begin={`-${delay}s`} repeatCount="indefinite" rotate="auto" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.55 1" path={path} />
      </g>
    </g>
  );
}

/** แมวหน้าบ้าน (คิดใหม่: แมวส้มครีมตัวกลม หางม้วน) — นั่งหน้าบ้านที่เพิ่งมีงานเข้า */
export function Cat({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="fv-pop" aria-hidden="true">
      <ellipse cx={0} cy={1} rx={16} ry={4} fill="#2c3b1d" opacity={0.2} />
      <path className="fv-tail" d="M10 -4 C 22 -4 24 -16 18 -20" stroke="#e8954f" strokeWidth={5} fill="none" strokeLinecap="round" />
      <path d="M-12 0 C -14 -16 -8 -24 0 -24 C 8 -24 14 -16 12 0Z" fill="#f2a65e" stroke="#9a5a26" strokeWidth={1.4} />
      <path d="M-5 0 C -5 -8 5 -8 5 0Z" fill="#fde6c8" />
      <g transform="translate(0 -28)">
        <path d="M-11 -2 L-10 -14 L-3 -8 L3 -8 L10 -14 L11 -2 C 11 7 -11 7 -11 -2Z" fill="#f2a65e" stroke="#9a5a26" strokeWidth={1.4} strokeLinejoin="round" />
        <g className="fv-blink"><circle cx={-4} cy={-1} r={1.6} fill="#2a1c12" /><circle cx={4} cy={-1} r={1.6} fill="#2a1c12" /></g>
        <path d="M-1.5 2 L1.5 2 L0 3.5Z" fill="#d9677a" />
        <path d="M-6 3 H-13 M-6 4.5 L-12 6 M6 3 H13 M6 4.5 L12 6" stroke="#9a5a26" strokeWidth={0.7} />
      </g>
    </g>
  );
}

/** โคมไฟหน้าบ้าน (บ้านที่มีกฎอัตโนมัติใช้งานอยู่) */
export function Lantern({ x, y, night }: { x: number; y: number; night: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      <path d="M0 0 V-46 H10" stroke="#4a3a2c" strokeWidth={3} fill="none" strokeLinecap="round" />
      <circle cx={10} cy={-34} r={night ? 20 : 12} fill="#ffcf5a" opacity={night ? 0.35 : 0.25} className="fv-glow" />
      <path d="M5 -42 H15 L16 -28 H4Z" fill="#ffd36b" stroke="#4a3a2c" strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M4 -42 H16 L10 -47Z" fill="#4a3a2c" />
    </g>
  );
}

/** หิ่งห้อย (กลางคืน) */
export function Fireflies({ motion }: { motion: boolean }) {
  return (
    <g aria-hidden="true" pointerEvents="none">
      {Array.from({ length: 26 }, (_, i) => {
        const x = 60 + ((i * 263) % 1420), y = 470 + ((i * 131) % 500);
        return <circle key={i} cx={x} cy={y} r={2.6} fill="#fff3a0" className={motion ? "fv-fly" : undefined} style={motion ? { animationDelay: `${(i % 7) * 0.8}s`, animationDuration: `${5 + (i % 5)}s` } : { opacity: 0.7 }} />;
      })}
    </g>
  );
}
