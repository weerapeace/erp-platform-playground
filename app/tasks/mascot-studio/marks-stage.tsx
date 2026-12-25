"use client";

/** 🎀 ขั้น 2: ภาพนิ่ง + จุดลากได้ + แปรงระบายแขน/ผม · ปล่อยเมาส์ = ส่งค่า (1 ครั้ง = 1 ก้าวย้อนกลับ) · ซูม/เลื่อนใช้ของกลาง WorkStage */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useWorkStage, WorkStage } from "@/components/work-stage";
import type { Marks, MascotDoc, Oval, Pt } from "@/lib/mascot/rig";
import { addLocal, loadPic, mk, toCanvas, toImg } from "./pictures";

export type Tool = "points" | "arm" | "hair";
type Drag = { id: string; from: Pt; start: Marks };
const TINT = { arm: "#2563eb", hair: "#db2777" };

export function MarksStage({ doc, tool, erase, brush, disabled, onMarks, onMask }: {
  doc: MascotDoc; tool: Tool; erase: boolean; brush: number; disabled: boolean;
  onMarks: (m: Marks) => void; onMask: (which: "arm" | "hair", key: string) => void;
}) {
  const t = useT();
  const { W, H } = doc, content = useMemo(() => ({ w: W, h: H }), [W, H]);
  const ws = useWorkStage({ content, pad: 24, startScale: (v, c) => Math.min((v.w - 48) / c.w, (v.h / c.h) * 2.2), startTop: true }); // เริ่มที่ช่วงหัว-ลำตัว (จุดเกือบทั้งหมดอยู่ตรงนี้)
  const box = useRef<HTMLDivElement>(null), pic = useRef<HTMLCanvasElement>(null), paint = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState<Marks | null>(null), drag = useRef<Drag | null>(null), stroke = useRef<Pt | null>(null), mine = useRef(""); // mine = พื้นที่ที่เพิ่งระบายเอง อยู่บนจอแล้ว ไม่ต้องวาดใหม่ (กันเส้นถัดไปหาย)
  const m = live ?? doc.marks!, paintKey = tool === "points" ? null : (doc.src?.[tool] ?? null);
  useEffect(() => { let off = false; void loadPic(doc.src!.pic).then((i) => { if (!off) pic.current?.getContext("2d")!.drawImage(toCanvas(i), 0, 0); }).catch(() => {}); return () => { off = true; }; }, [doc.src?.pic, W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  // พื้นที่ที่ระบายไว้ (ย้อนกลับแล้วเปลี่ยนตาม)
  useEffect(() => {
    if (tool === "points") { mine.current = ""; return; }
    if (paintKey && paintKey === mine.current) return;
    let off = false; const g = paint.current!.getContext("2d")!; g.clearRect(0, 0, W, H);
    if (paintKey) void loadPic(paintKey).then((i) => {
      if (off) return; const c = toCanvas(i), x = c.getContext("2d")!; x.globalCompositeOperation = "source-in"; x.fillStyle = TINT[tool]; x.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H); g.drawImage(c, 0, 0);
    }).catch(() => {});
    return () => { off = true; };
  }, [paintKey, tool, W, H]);

  const at = (e: React.PointerEvent): Pt => { const r = box.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const move = (d: Drag, p: Pt): Marks => {
    const dx = p[0] - d.from[0], dy = p[1] - d.from[1], n = structuredClone(d.start), lim = (v: number, hi: number) => Math.max(0, Math.min(hi, v)), [k, part] = d.id.split(".");
    if (k === "head" || k === "eyeL" || k === "eyeR") { const o = n[k] as Oval; if (part === "size") { o[2] = Math.max(6, o[2] + dx); o[3] = Math.max(6, o[3] + dy); } else { o[0] = lim(o[0] + dx, W); o[1] = lim(o[1] + dy, H); } }
    else if (k === "chin") n.chin = lim(n.chin + dy, H);
    else if (k === "neck") n.neck = [lim(n.neck[0] + dx, W), lim(n.neck[1] + dy, H)];
    else { const q = n.arm[k as "shoulder" | "elbow" | "wrist"]; n.arm[k as "shoulder" | "elbow" | "wrist"] = [lim(q[0] + dx, W), lim(q[1] + dy, H)]; }
    return n;
  };
  const line = (a: Pt, b: Pt) => {
    const g = paint.current!.getContext("2d")!; g.globalCompositeOperation = erase ? "destination-out" : "source-over";
    g.strokeStyle = TINT[tool as "arm" | "hair"]; g.lineWidth = brush; g.lineCap = "round"; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0] + 0.01, b[1]); g.stroke();
  };
  const down = (e: React.PointerEvent) => {
    if (disabled || ws.hand || ws.space || e.button !== 0) return;
    const id = (e.target as Element).getAttribute("data-mark");
    if (tool === "points") { if (!id) return; drag.current = { id, from: at(e), start: doc.marks! }; }
    else { stroke.current = at(e); line(stroke.current, stroke.current); }
    e.stopPropagation(); e.preventDefault(); try { box.current!.setPointerCapture(e.pointerId); } catch { /* จำลองการกด */ }
  };
  const mv = (e: React.PointerEvent) => {
    if (drag.current) setLive(move(drag.current, at(e)));
    else if (stroke.current) { const p = at(e); line(stroke.current, p); stroke.current = p; }
  };
  const up = (e: React.PointerEvent) => {
    if (drag.current) { const n = move(drag.current, at(e)); drag.current = null; setLive(null); if (JSON.stringify(n) !== JSON.stringify(doc.marks)) onMarks(n); }
    else if (stroke.current) {
      stroke.current = null; const c = mk(W, H), g = c.getContext("2d")!;
      g.drawImage(paint.current!, 0, 0); g.globalCompositeOperation = "destination-in"; g.drawImage(pic.current!, 0, 0); // ระบายเลยตัวออกไป = ไม่นับ
      onMask(tool as "arm" | "hair", (mine.current = addLocal(toImg(c))));
    }
  };
  const r = Math.max(5, 7 / ws.scale), sw = 1.6 / ws.scale, fs = 12 / ws.scale, a = m.arm, hasArm = !!doc.src?.arm;
  const dot = (id: string, p: Pt, color: string, label: string, small = false) => (
    <g key={id}>
      <circle data-mark={id} cx={p[0]} cy={p[1]} r={r * 2.4} fill="transparent" style={{ cursor: small ? "nwse-resize" : "grab" }} />
      {small ? <rect x={p[0] - r * 0.7} y={p[1] - r * 0.7} width={r * 1.4} height={r * 1.4} fill="#fff" stroke={color} strokeWidth={sw * 1.4} pointerEvents="none" /> : <circle cx={p[0]} cy={p[1]} r={r} fill={color} stroke="#fff" strokeWidth={sw * 1.4} pointerEvents="none" />}
      {label && <text x={p[0] + r * 1.7} y={p[1] + fs * 0.35} fontSize={fs} fontWeight={600} fill={color} stroke="#fff" strokeWidth={fs * 0.28} paintOrder="stroke" pointerEvents="none">{label}</text>}
    </g>
  );
  const oval = (k: "head" | "eyeL" | "eyeR", c: string, label: string) => { const o = m[k]; return <g key={k}><ellipse cx={o[0]} cy={o[1]} rx={o[2]} ry={o[3]} fill="none" stroke={c} strokeWidth={sw} pointerEvents="none" />{dot(k, [o[0], k === "head" ? o[1] - o[3] : o[1]], c, label)}{dot(`${k}.size`, [o[0] + o[2] * 0.71, o[1] + o[3] * 0.71], c, "", true)}</g>; };
  return (
    <WorkStage ws={ws} className="h-full">
      <div ref={box} onPointerDown={down} onPointerMove={mv} onPointerUp={up} onPointerCancel={up} className="relative" style={{ width: W * ws.scale, height: H * ws.scale, touchAction: "none", cursor: tool === "points" ? undefined : "crosshair" }}>
        <canvas ref={pic} width={W} height={H} className="absolute inset-0 h-full w-full" />
        <canvas ref={paint} width={W} height={H} className={`absolute inset-0 h-full w-full ${tool === "points" ? "hidden" : "opacity-50"}`} />
        {tool === "points" && (
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full overflow-visible">
            {oval("head", "#7c3aed", t("หัว", "Head"))}{oval("eyeL", "#059669", t("ตา", "Eye"))}{oval("eyeR", "#059669", t("ตา", "Eye"))}
            {dot("chin", [m.neck[0], m.chin], "#d97706", t("คาง", "Chin"))}{dot("neck", m.neck, "#dc2626", t("คอ", "Neck"))}
            {hasArm && <><polyline points={[a.shoulder, a.elbow, a.wrist].map((p) => p.join(",")).join(" ")} fill="none" stroke="#2563eb" strokeWidth={sw * 1.5} pointerEvents="none" />{dot("shoulder", a.shoulder, "#2563eb", t("ไหล่", "Shoulder"))}{dot("elbow", a.elbow, "#2563eb", t("ศอก", "Elbow"))}{dot("wrist", a.wrist, "#2563eb", t("ข้อมือ", "Wrist"))}</>}
          </svg>
        )}
      </div>
    </WorkStage>
  );
}
