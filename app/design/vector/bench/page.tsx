"use client";
/**
 * /design/vector/bench — ชุดวัดความลื่นของผ้าใบ Vector Editor (เซสชัน 2 · ไฟล์ทดสอบชุดเดียวกับ spike)
 *   สร้างไฟล์ทดสอบในเครื่อง (2 หมื่น / 5 หมื่น / 1 แสนจุด / 1 แสนจุดชิ้นเล็กเยอะ) → วัด ซูม · เลื่อน · ลาก (fps) + เวลาวาดเต็มหลังหยุด
 *   วัด 3 รอบ เอาค่ากลาง · ผ่าน = ซูม/เลื่อน/ลาก ≥ 55 fps และวาดเต็ม ≤ 120 ms (benchVerdict)
 *   ไม่แตะข้อมูลจริง ไม่อัปโหลดอะไร · สิทธิ์ = vector.view
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { VectorScene } from "@/lib/vector-editor/scene";
import { BENCH_FILES, benchVerdict, fpsOf, makeBenchSvg, median, type BenchFileKey } from "@/lib/vector-editor/bench-gen";
import { VectorCanvas, type CanvasApi } from "@/components/vector-editor/vector-canvas";

type Result = { key: BenchFileKey; buildMs: number; firstRenderMs: number; zoomFps: number; panFps: number; dragFps: number; dragSnapMs: number; settleMs: number };
const FRAMES = 90;
const raf = () => new Promise<number>((r) => requestAnimationFrame(r));

async function frames(n: number, step: (i: number) => void): Promise<number[]> {
  const out: number[] = [];
  let last = await raf();
  for (let i = 0; i < n; i++) { step(i); const t = await raf(); out.push(t - last); last = t; }
  return out;
}

export default function VectorBenchPage() {
  return <PlaygroundShell><Bench /></PlaygroundShell>;
}

function Bench() {
  const { can, permsReady } = useAuth();
  const [fileKey, setFileKey] = useState<BenchFileKey>("50k");
  const [scene, setScene] = useState<VectorScene | null>(null);
  const [buildMs, setBuildMs] = useState(0);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const api = useRef<CanvasApi>(null);
  const spec = useMemo(() => BENCH_FILES.find((f) => f.key === fileKey)!, [fileKey]);

  useEffect(() => {
    if (!permsReady || !can("vector.view")) return;
    setScene(null);
    const t = setTimeout(() => {
      const t0 = performance.now();
      const g = makeBenchSvg(spec.nodes, spec.many);
      const sc = new VectorScene(g.svg, g.tree, { width: g.width, height: g.height, mmPerUnit: 0.1 });
      setBuildMs(performance.now() - t0);
      setScene(sc);
    }, 30);
    return () => clearTimeout(t);
  }, [spec, permsReady, can]);

  const runOnce = async (): Promise<Omit<Result, "key" | "buildMs">> => {
    const a = api.current!;
    a.fit();
    const firstRenderMs = await a.bench.whenSettled();
    const vw = window.innerWidth / 2, vh = window.innerHeight / 2;
    setStep("ซูม");
    const zoom = await frames(FRAMES, (i) => a.zoomBy(i < FRAMES / 2 ? 1.03 : 1 / 1.03, { x: vw, y: vh }));
    const settleMs = await a.bench.whenSettled();
    setStep("เลื่อน");
    const pan = await frames(FRAMES, (i) => a.panBy(i < FRAMES / 2 ? 9 : -9, i % 2 ? 4 : -4));
    await a.bench.whenSettled();
    setStep("ลาก");
    const vids = scene!.root.children.flatMap((l) => l.children.slice(0, 3).map((c) => c.vid)).slice(0, 6);
    const dragSnapMs = a.bench.dragStart(vids);
    const drag = await frames(FRAMES, (i) => a.bench.dragTo(i * 3, i * 1.5));
    a.bench.dragCancel();
    await a.bench.whenSettled();
    return { firstRenderMs, zoomFps: fpsOf(zoom), panFps: fpsOf(pan), dragFps: fpsOf(drag), dragSnapMs, settleMs };
  };

  const run = async () => {
    if (!scene || !api.current) return;
    setRunning(true);
    try {
      const runs: Omit<Result, "key" | "buildMs">[] = [];
      for (let i = 0; i < 3; i++) { setStep(`รอบ ${i + 1}/3`); runs.push(await runOnce()); }
      const m = (k: keyof (typeof runs)[number]) => Math.round(median(runs.map((r) => r[k])) * 10) / 10;
      setResults((rs) => [{ key: fileKey, buildMs: Math.round(buildMs), firstRenderMs: m("firstRenderMs"), zoomFps: m("zoomFps"), panFps: m("panFps"), dragFps: m("dragFps"), dragSnapMs: m("dragSnapMs"), settleMs: m("settleMs") }, ...rs.filter((r) => r.key !== fileKey)]);
    } finally { setRunning(false); setStep(""); }
  };

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์เปิด Vector Editor" />;

  return (
    <div className="flex h-[calc(100dvh-56px)] min-h-[520px] flex-col bg-[#F6F6F4]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6E5E1] bg-white px-3 py-2 text-[13px]">
        <a href="/design/vector" className="text-[#6B6B66] hover:text-[#1C1C1B]">← คลังไฟล์</a>
        <h1 className="font-semibold">วัดความลื่นผ้าใบ</h1>
        <span className="text-[#8A8984]">ไฟล์ทดสอบสร้างในเครื่อง ไม่แตะข้อมูลจริง</span>
        <span className="flex-1" />
        {BENCH_FILES.map((f) => (
          <button key={f.key} type="button" disabled={running} onClick={() => setFileKey(f.key)}
            className={`h-8 rounded-md border px-2.5 ${fileKey === f.key ? "border-[#1C1C1B] bg-[#1C1C1B] text-white" : "border-[#E6E5E1] hover:bg-[#F6F6F4]"}`}>{f.label}</button>
        ))}
        <button type="button" disabled={!scene || running} onClick={() => void run()} className="h-8 rounded-md bg-[#2B55C8] px-3 font-medium text-white disabled:opacity-40">
          {running ? `กำลังวัด… ${step}` : "เริ่มวัด (3 รอบ)"}
        </button>
      </div>
      <div className="relative min-h-0 flex-1" style={{ background: "#E9E8E4" }}>
        {scene ? (
          <VectorCanvas ref={api} scene={scene} rev={0} selection={[]} tool="select" isolate={null} wheelMode="zoom" pageLabel={`ไฟล์ทดสอบ ${spec.label}`} className="absolute inset-0" />
        ) : <div className="absolute inset-0 flex items-center justify-center text-[13px] text-[#6B6B66]">กำลังสร้างไฟล์ทดสอบ {spec.label}…</div>}
      </div>
      <div className="max-h-[40%] overflow-auto border-t border-[#E6E5E1] bg-white p-3 text-[13px]">
        {results.length === 0 ? <p className="text-[#8A8984]">กด &ldquo;เริ่มวัด&rdquo; — ระหว่างวัดอย่าขยับเมาส์ · เกณฑ์ผ่าน: ซูม/เลื่อน/ลาก ≥ 55 fps · วาดเต็มหลังหยุด ≤ 120 ms</p> : (
          <table className="w-full text-left tabular-nums">
            <thead className="text-[11px] text-[#8A8984]"><tr><th>ไฟล์</th><th>สร้างฉาก</th><th>วาดครั้งแรก</th><th>ซูม</th><th>เลื่อน</th><th>ลาก</th><th>ถ่ายภาพก่อนลาก</th><th>วาดเต็มหลังหยุด</th><th>ผล</th></tr></thead>
            <tbody>
              {results.map((r) => {
                const v = benchVerdict(r);
                return (
                  <tr key={r.key} className="border-t border-[#EEEDE9]">
                    <td className="py-1">{BENCH_FILES.find((f) => f.key === r.key)?.label}</td>
                    <td>{r.buildMs} ms</td><td>{r.firstRenderMs} ms</td>
                    <td>{r.zoomFps} fps</td><td>{r.panFps} fps</td><td>{r.dragFps} fps</td>
                    <td>{r.dragSnapMs} ms</td><td>{r.settleMs} ms</td>
                    <td className={v.ok ? "text-[#2E7D3A]" : "text-[#B4321F]"}>{v.ok ? "ผ่าน" : v.notes.join(" · ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
