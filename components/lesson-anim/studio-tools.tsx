"use client";

/**
 * 🔍 เครื่องมือใต้จอกล้อง ของสตูดิโอจำลอง (เจ้าของเลือก 2026-11-30 · ข้อ 3 4 5 6 + ง. ลากเส้นแบ่ง · จ. ลายเตือน+กราฟ · ฉ. วัดได้ 3 จุด)
 *   จำภาพนี้ / เทียบก่อน-หลัง (ลากเส้นแบ่ง) · เตือนสว่างเกิน(แดง)/ดำสนิท(ฟ้า) + กราฟความสว่าง · ไฟเดี่ยว (ปิดดวงอื่นชั่วคราว) · วัดแสงแตะจุด (สูงสุด 3 จุด)
 *   อ่านพิกเซลจากภาพที่จอกล้องวาดจริง (capture: 3D = วาดแล้วคัดลอก · 2D = แปลง svg เป็นรูป) — ไม่บันทึกอะไรลงระบบ (ค่าชั่วคราวในหน้า)
 *   ใช้โดย components/lesson-anim/studio-lab.tsx (CameraBox) เท่านั้น
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { tr } from "@/lib/lang";
import { F_LIST, LIGHT_TYPES, modSpec, type CameraResult, type StudioLight, type StudioResult, type StudioSetup } from "@/lib/studio-light";

type Capture = () => Promise<HTMLCanvasElement | null>;
const AW = 200, AH = 150;   // ขนาดภาพที่ใช้วิเคราะห์ (ย่อ)
const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lumAt = (d: Uint8ClampedArray, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

/** แปลงจอกล้องแบบ 2D (svg) เป็นรูป */
export async function svgToCanvas(svg: SVGSVGElement): Promise<HTMLCanvasElement | null> {
  try {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", "800"); clone.setAttribute("height", "600"); clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(); img.src = url; });
    const c = document.createElement("canvas"); c.width = 800; c.height = 600;
    c.getContext("2d")!.drawImage(img, 0, 0, 800, 600);
    URL.revokeObjectURL(url);
    return c;
  } catch { return null; }
}

/** ผลแสงแบบเปิดไฟดวงเดียว (ดวงอื่น + แสงสะท้อน + ฟ้า ปิดชั่วคราว) */
export function soloResult(r: StudioResult, id: string): StudioResult {
  return { ...r, lights: r.lights.map((l) => (l.id === id ? l : { ...l, e: 0, bgE: 0 })), bounce: [], sky: undefined, fillFloor: r.fillFloor * 0.15 };
}

type Point = { x: number; y: number };

export function useCameraTools({ s, r, cam, capture, watch }: { s: StudioSetup; r: StudioResult; cam: CameraResult; capture: Capture; watch: unknown[] }) {
  const [snap, setSnap] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [wipe, setWipe] = useState(0.5);
  const [zebra, setZebra] = useState(false);
  const [solo, setSolo] = useState(false);
  const [soloPick, setSoloPick] = useState<string | null>(null);
  const [meter, setMeter] = useState(false);
  const [pts, setPts] = useState<Point[]>([]);
  const [data, setData] = useState<ImageData | null>(null);
  const overRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const lights = s.items.filter((i): i is StudioLight => i.kind === "light" && r.lights.some((l) => l.id === i.id));
  const soloId = solo ? (soloPick && lights.some((l) => l.id === soloPick) ? soloPick : r.keyId ?? lights[0]?.id ?? null) : null;
  const analyse = zebra || meter;

  // อ่านภาพหลังจอกล้องวาดเสร็จ (หน่วงนิดให้ 3D อัปเดตก่อน)
  useEffect(() => {
    if (!analyse) { setData(null); return; }
    let alive = true;
    const t = setTimeout(async () => {
      const c = await capture(); if (!alive || !c) return;
      const sm = document.createElement("canvas"); sm.width = AW; sm.height = AH;
      const g = sm.getContext("2d", { willReadFrequently: true })!; g.drawImage(c, 0, 0, AW, AH);
      setData(g.getImageData(0, 0, AW, AH));
    }, 320);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyse, ...watch]);

  // ลายเตือน + จุดวัดแสง บนชั้นทับ
  useEffect(() => {
    const cv = overRef.current; if (!cv) return;
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (zebra && data) {
      const m = document.createElement("canvas"); m.width = AW; m.height = AH;
      const mg = m.getContext("2d")!; const out = mg.createImageData(AW, AH); const d = data.data;
      for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
        const i = (y * AW + x) * 4, L = lumAt(d, i), on = (x + y) % 6 < 3;
        if (!on) continue;
        if (L >= 250) { out.data[i] = 239; out.data[i + 1] = 68; out.data[i + 2] = 68; out.data[i + 3] = 220; }
        else if (L <= 4) { out.data[i] = 59; out.data[i + 1] = 130; out.data[i + 2] = 246; out.data[i + 3] = 200; }
      }
      mg.putImageData(out, 0, 0);
      g.imageSmoothingEnabled = false; g.drawImage(m, 0, 0, W, H);
    }
    if (meter && data) {
      pts.forEach((p, k) => {
        const x = p.x * W, y = p.y * H;
        g.strokeStyle = "#FDE047"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.stroke();
        g.fillStyle = "#0F172A"; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
        const rd = reading(p, k);
        const txt = `${k + 1}. ${rd.label}`;
        g.font = "600 11px system-ui, sans-serif"; const tw = g.measureText(txt).width;
        const bx = Math.min(W - tw - 12, x + 10), by = Math.max(4, y - 22);
        g.fillStyle = "rgba(15,23,42,0.85)"; g.fillRect(bx, by, tw + 10, 18);
        g.fillStyle = "#FDE047"; g.fillText(txt, bx + 5, by + 13);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zebra, meter, data, pts, cam.f]);

  const evAt = (p: Point): number | null => {
    if (!data) return null;
    const cx = Math.round(p.x * (AW - 1)), cy = Math.round(p.y * (AH - 1)); let sum = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= AW || y >= AH) continue;
      sum += lin(lumAt(data.data, (y * AW + x) * 4)); n++;
    }
    return n ? Math.log2(Math.max(1e-4, sum / n) / 0.18) : null;
  };
  /** ค่าที่จุดนั้น: ควรตั้ง f เท่าไรให้จุดนั้นเป็นเทากลาง · ต่างจากจุดแรกกี่สต็อป */
  const reading = (p: Point, k: number) => {
    const ev = evAt(p);
    if (ev === null) return { label: "…", ev: 0 };
    const f = cam.f * Math.pow(2, ev / 2);
    const fs = F_LIST.reduce((a, b) => (Math.abs(Math.log(b / f)) < Math.abs(Math.log(a / f)) ? b : a));
    const sign = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
    if (k === 0) return { label: `f/${fs} · ${sign(ev)}`, ev };
    const base = evAt(pts[0]) ?? 0;
    return { label: `f/${fs} · ${tr(`ต่างจุด 1 ${sign(ev - base)} สต็อป`, `${sign(ev - base)} stops vs 1`)}`, ev };
  };

  // กราฟความสว่าง + สัดส่วนจุดขาวเกิน/ดำสนิท
  let hist: number[] = [], hi = 0, lo = 0;
  if (zebra && data) {
    hist = new Array(32).fill(0); const d = data.data, N = AW * AH;
    for (let i = 0; i < d.length; i += 4) { const L = lumAt(d, i); hist[Math.min(31, Math.floor(L / 8))]++; if (L >= 250) hi++; else if (L <= 4) lo++; }
    hi = (hi / N) * 100; lo = (lo / N) * 100;
  }
  const hmax = Math.max(1, ...hist);

  const doSnap = async () => { const c = await capture(); if (c) { setSnap(c.toDataURL("image/jpeg", 0.88)); setCompare(true); setWipe(0.5); } };
  const pickPoint = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const b = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
    setPts((o) => (o.length >= 3 ? [...o.slice(1), p] : [...o, p]));
  };
  const wipeDrag = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const box = boxRef.current; if (!box) return;
    const mv = (ev: PointerEvent) => { const b = box.getBoundingClientRect(); setWipe(Math.max(0.02, Math.min(0.98, (ev.clientX - b.left) / b.width))); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  const overlay: ReactNode = (
    <div ref={boxRef} className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
      <canvas ref={overRef} className="absolute inset-0 h-full w-full" style={{ pointerEvents: meter ? "auto" : "none", cursor: meter ? "crosshair" : undefined }} onPointerDown={pickPoint} aria-label={meter ? tr("แตะจุดบนภาพเพื่อวัดแสง", "Tap the image to meter") : undefined} />
      {compare && snap && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={snap} alt={tr("ภาพที่จำไว้", "Remembered shot")} className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 0 0 ${wipe * 100}%)` }} />
          <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${wipe * 100}%` }} />
          <div onPointerDown={wipeDrag} className="pointer-events-auto absolute top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full bg-white text-[12px] text-slate-700 shadow" style={{ left: `${wipe * 100}%` }} role="slider" aria-label={tr("ลากเทียบก่อน-หลัง", "Drag to compare")} aria-valuenow={Math.round(wipe * 100)}>⇔</div>
          <span className="absolute left-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">{tr("ตอนนี้", "Now")}</span>
          <span className="absolute bottom-7 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">{tr("ที่จำไว้", "Remembered")}</span>
        </>
      )}
      {soloId && <span className="absolute bottom-7 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">{tr("ไฟเดี่ยว", "Solo")}: {(() => { const l = lights.find((q) => q.id === soloId); return l ? `${LIGHT_TYPES[l.type].label} · ${modSpec(l).label}` : ""; })()}</span>}
    </div>
  );

  const chip = (on: boolean) => `inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] ${on ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const bar: ReactNode = (
    <div className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={chip(!!snap)} onClick={() => void doSnap()} title={tr("จำภาพตอนนี้ไว้เทียบ", "Remember this shot to compare")}><Icon name="camera" /> {snap ? tr("จำใหม่", "Re-take") : tr("จำภาพนี้", "Remember shot")}</button>
        {snap && <button type="button" className={chip(compare)} onClick={() => setCompare((v) => !v)}>{tr("เทียบก่อน-หลัง", "Compare")}</button>}
        {snap && <button type="button" className="text-[11px] text-slate-400 hover:text-rose-600" onClick={() => { setSnap(null); setCompare(false); }} aria-label={tr("ลบภาพที่จำ", "Clear remembered shot")}><Icon name="cancel" /></button>}
        <button type="button" className={chip(zebra)} onClick={() => setZebra((v) => !v)} title={tr("ลายแดง = ขาวเกิน · ลายฟ้า = ดำสนิท", "Red stripes = blown out · blue = pure black")}>{tr("เตือนสว่าง/มืดเกิน", "Exposure warning")}</button>
        <button type="button" className={chip(solo)} onClick={() => setSolo((v) => !v)} disabled={!lights.length} title={tr("เปิดไฟดวงเดียว ดวงอื่นปิดชั่วคราว", "Only one light on; others off for now")}>{tr("ไฟเดี่ยว", "Solo light")}</button>
        <button type="button" className={chip(meter)} onClick={() => setMeter((v) => !v)} title={tr("แตะจุดบนภาพ (สูงสุด 3 จุด)", "Tap points on the image (up to 3)")}><Icon name="target" /> {tr("วัดแสง", "Meter")}</button>
      </div>
      {solo && lights.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
          <span>{tr("เปิดเฉพาะ:", "Only:")}</span>
          {lights.map((l) => (
            <button key={l.id} type="button" onClick={() => setSoloPick(l.id)} className={chip(l.id === soloId)}>
              {r.keyId === l.id ? tr("ไฟหลัก", "Key") : l.aim === "bg" ? tr("ไฟส่องฉาก", "Background") : LIGHT_TYPES[l.type].label} · {l.power}%
            </button>
          ))}
          <span>{tr("(ดวงอื่น + แสงสะท้อนปิดชั่วคราว)", "(others + bounce off for now)")}</span>
        </div>
      )}
      {meter && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          {pts.length ? pts.map((p, k) => <span key={k} className="rounded bg-slate-100 px-1.5 py-0.5">{k + 1}. {reading(p, k).label}</span>) : <span className="text-slate-400">{tr("แตะจุดบนภาพ เช่น แก้ม แล้วฉากหลัง", "Tap points like the cheek, then the backdrop")}</span>}
          {pts.length > 0 && <button type="button" className="text-slate-400 hover:text-slate-700" onClick={() => setPts([])}>{tr("ล้างจุด", "Clear points")}</button>}
          <span className="text-slate-400">{tr("· ค่า f = ตั้งเท่านี้แล้วจุดนั้นเป็นเทากลาง · +/− = สว่าง/มืดกว่าเทากลางกี่สต็อป", "· f = setting that makes that point mid-gray · +/− = stops brighter/darker than mid-gray")}</span>
        </div>
      )}
      {zebra && data && (
        <div>
          <div className="flex h-9 items-end gap-px rounded bg-slate-100 p-0.5" role="img" aria-label={tr("กราฟความสว่าง", "Brightness graph")}>
            {hist.map((v, i) => <i key={i} className="flex-1 rounded-sm" style={{ height: `${Math.max(2, (v / hmax) * 100)}%`, background: i === 0 && lo > 0.5 ? "#3B82F6" : i === 31 && hi > 0.5 ? "#EF4444" : "#94A3B8" }} />)}
          </div>
          <div className="mt-0.5 flex justify-between text-[10px] text-slate-400"><span>{tr("มืด", "Dark")}</span><span>{tr("กราฟความสว่าง", "Brightness")}</span><span>{tr("สว่าง", "Bright")}</span></div>
          {hi > 0.5 && <p className="text-[11px] text-rose-600">{tr(`ขาวจนหมดรายละเอียด ${hi.toFixed(1)}% ของภาพ — ลดไฟที่โดนจุดนั้น หรือหรี่รูรับแสง`, `${hi.toFixed(1)}% of the image is blown out — dim that light or close the aperture`)}</p>}
          {lo > 5 && <p className="text-[11px] text-sky-700">{tr(`ดำสนิท ${lo.toFixed(1)}% ของภาพ — ถ้าไม่ได้ตั้งใจ เพิ่มไฟเสริม/รีเฟล็ก`, `${lo.toFixed(1)}% is pure black — add fill or a reflector if that's not intended`)}</p>}
          {hi <= 0.5 && lo <= 5 && <p className="text-[11px] text-emerald-600">{tr("ไม่มีจุดขาวเกินหรือดำสนิท", "No blown highlights or pure blacks")}</p>}
        </div>
      )}
    </div>
  );

  return { overlay, bar, soloId };
}
