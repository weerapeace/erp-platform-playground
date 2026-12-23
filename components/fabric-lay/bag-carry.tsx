"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * 🤾 จับกระเป๋าแกว่ง/โยนบนจอ 3D กลาง (2026-12-23 · แบบ B + ข้อ 1, 2, 4, 5)
 *   makeCarry = ต่อสูตร lib/bag-swing เข้ากับเวทีของ Bag3DView (ขยับทั้งกลุ่ม rig · ตัวกระเป๋ายวบที่การ์ดจอ ไม่แตะจุดของโมเดล)
 *   CarryBar = แถวปุ่ม "แกว่งโชว์" + น้ำหนัก · น้ำหนักจำในเครื่อง (fl_3d_weight)
 *   ขยับแค่ภาพ ไม่บันทึกอะไรลงแบบตัด · ปิดโหมด = กระเป๋ากลับที่เดิม กล้องกลับระยะเดิม
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { SWING_H, SWING_WEIGHT, cleanWeight, newSwing, swingDrop, swingGrab, swingHome, swingShow, swingStep, swingTo, type SwingEnv } from "@/lib/bag-swing";

const WKEY = "fl_3d_weight";
export const readWeight = () => { try { return cleanWeight(localStorage.getItem(WKEY)); } catch { return SWING_WEIGHT; } };
export const saveWeight = (v: number) => { try { localStorage.setItem(WKEY, String(v)); } catch { /* ไม่มีที่เก็บ */ } };

export type Carry = {
  /** เปิดโหมดอยู่ */ on: boolean; weight: number;
  enable: () => void; disable: () => void; show: (on: boolean) => void;
  /** จุดบนจอ (NDC) โดนกระเป๋าไหม */ over: (nx: number, ny: number) => boolean;
  grab: (nx: number, ny: number) => boolean; move: (nx: number, ny: number) => void; drop: (cancel?: boolean) => void;
  /** 1 เฟรม → true = ต้องวาดใหม่ */ tick: () => boolean;
  /** ชิ้นถูกสร้างใหม่ */ patch: () => void; /** กลับท่าตั้งทันที (AR) */ reset: () => void; dispose: () => void;
};

/** s = เวทีของ Bag3DView (group/group2 ต้องอยู่ใน s.rig) */
export function makeCarry(s: any): Carry {
  const T = s.T, sw = newSwing();
  const uni = { uB: { value: 0 }, uR: { value: new T.Vector2(1, 0) }, uP: { value: 0 }, uH: { value: 1 } };
  let used = false, showOn = false, last = 0, u = 1, H = SWING_H, back: number | null = null, off = { x: 0, y: 0 }, half = 1;
  const piv = new T.Vector3(); let floor = 0, pts: number[] = [], rim: number[] = [];
  const R = new T.Vector3(1, 0, 0), F = new T.Vector3(0, 0, 1), ray = new T.Raycaster(), ndc = new T.Vector2(), plane = new T.Plane(), hit = new T.Vector3();
  const M = new T.Matrix4(), A = new T.Matrix4(), Q = new T.Matrix4();
  s.rig.matrixAutoUpdate = false;

  // ตัวกระเป๋ายวบ = ดันจุดที่การ์ดจอ (โมเดลจริงหลายหมื่นจุด คิดบนเครื่องจะกระตุก)
  const bend = (shader: any) => {
    Object.assign(shader.uniforms, uni);
    shader.vertexShader = `uniform float uB; uniform vec2 uR; uniform float uP; uniform float uH;\n${shader.vertexShader}`.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nfloat swD = max(0.0, (uP - position.y) / uH - 0.28) / 0.72;\ntransformed.xz += uR * (uB * swD * swD * 1.3);\ntransformed.y += abs(uB) * swD * 0.12;");
  };
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); depth.onBeforeCompile = bend;
  const patch = () => {
    if (!used) return;
    for (const g of [s.group, s.group2]) for (const m of g.children) if (m.material && !m.userData.sw) { m.userData.sw = true; m.material.onBeforeCompile = bend; m.material.needsUpdate = true; if (m.castShadow) m.customDepthMaterial = depth; }
  };
  /** วัดหู (จุดหมุน) + ขอบนอก จากท่าที่โชว์อยู่ */
  const measure = () => {
    const g = s.mix > 0.5 && s.group2.children.length ? s.group2 : s.group;
    let lo = Infinity, hi = -Infinity;
    const each = (f: (x: number, y: number, z: number) => void) => { for (const m of g.children) { const a = m.geometry?.attributes.position?.array; if (a) for (let i = 0; i < a.length; i += 3) f(a[i], a[i + 1], a[i + 2]); } };
    each((_x, y) => { if (y < lo) lo = y; if (y > hi) hi = y; });
    if (!(hi > lo)) return false;
    H = hi - lo; floor = lo; u = H / SWING_H;
    let x = 0, z = 0, n = 0; each((a, y, b) => { if (y > hi - H * 0.03) { x += a; z += b; n++; } });
    piv.set(x / n, hi, z / n);
    // จุดไกลสุด 26 ทิศ พอสำหรับกันจมพื้น
    const dirs: number[][] = []; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) if (a || b || c) dirs.push([a, b, c]);
    const best = dirs.map(() => -Infinity), at = dirs.map(() => [0, 0, 0]);
    each((a, y, b) => dirs.forEach((d, i) => { const v = a * d[0] + y * d[1] + b * d[2]; if (v > best[i]) { best[i] = v; at[i][0] = a; at[i][1] = y; at[i][2] = b; } }));
    pts = at.flatMap((p) => [(p[0] - piv.x) / u, (p[1] - piv.y) / u, (p[2] - piv.z) / u]);
    uni.uP.value = hi; uni.uH.value = H;
    return true;
  };
  const axes = () => {
    R.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw)); F.set(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    rim = []; half = 0; for (let i = 0; i < pts.length; i += 3) { const x = pts[i] * R.x + pts[i + 2] * R.z; half = Math.max(half, Math.abs(x)); rim.push(x, pts[i + 1]); }
  };
  const env = (): SwingEnv => { const h = (Math.tan((s.camera.fov * Math.PI) / 360) * s.dist) / u; return { weight: api.weight, halfW: Math.max(half * 0.8, h * s.camera.aspect), top: (s.target.y - floor) / u + h - 0.3, rim }; };
  /** จุดบนจอ → ตำแหน่งบนระนาบที่กระเป๋าแกว่ง (หน่วยของสูตร) */
  const at = (nx: number, ny: number) => {
    ndc.set(nx, ny); ray.setFromCamera(ndc, s.camera); plane.setFromNormalAndCoplanarPoint(F, piv);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: ((hit.x - piv.x) * R.x + (hit.z - piv.z) * R.z) / u, y: (hit.y - floor) / u };
  };
  const place = () => {
    const b = uni.uB; b.value = sw.b * u; uni.uR.value.set(R.x, R.z);
    M.makeTranslation(piv.x + R.x * sw.x * u, floor + sw.y * u, piv.z + R.z * sw.x * u);
    M.multiply(Q.makeRotationAxis(F, sw.a)).multiply(Q.makeRotationAxis(R, sw.f)).multiply(Q.makeRotationY(sw.t * 0.5)).multiply(A.makeTranslation(-piv.x, -piv.y, -piv.z));
    s.rig.matrix.copy(sw.mode === "rest" ? A.identity() : M); s.rig.matrixWorldNeedsUpdate = true;
  };
  const shadow = (k: number) => { const c = s.sun.shadow.camera, r = (s.r ?? 60) * 1.6 * k; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.updateProjectionMatrix(); };
  const ready = () => (sw.mode === "rest" ? measure() : pts.length > 0);

  const api: Carry = {
    on: false, weight: SWING_WEIGHT,
    enable: () => {
      if (!s.fitted || !ready()) return;
      api.on = true; if (!used) { used = true; patch(); }
      s.yawTo = null; s.pitch = Math.max(-0.05, Math.min(0.35, s.pitch));
      back ??= s.dist; s.distTo = Math.min(s.maxD, Math.max(s.dist, ((s.fit ?? s.dist) * 1.45) / Math.min(1, s.camera.aspect)));
      shadow(2.4); axes(); s.dirty = true;
    },
    disable: () => { api.on = false; showOn = false; if (sw.mode !== "rest") swingHome(sw); else shadow(1); if (back != null) s.distTo = back; back = null; s.dirty = true; },
    show: (on) => { showOn = on; if (on) { if (ready()) { axes(); swingShow(sw, true); } } else swingShow(sw, false); },
    over: (nx, ny) => {
      if (!api.on) return false; axes(); const p = at(nx, ny); if (!p) return false;
      const dx = p.x - sw.x, dy = p.y - sw.y, c = Math.cos(sw.a), n = Math.sin(sw.a), x = dx * c + dy * n, y = -dx * n + dy * c;
      return Math.abs(x) < half + 0.12 && y < 0.2 && y > -SWING_H - 0.15;
    },
    grab: (nx, ny) => {
      if (!api.over(nx, ny) || !ready()) return false;
      axes(); const p = at(nx, ny)!; off = { x: sw.x - p.x, y: Math.max(-0.2, Math.min(SWING_H, sw.y - p.y)) }; swingGrab(sw); return true;
    },
    move: (nx, ny) => { const p = at(nx, ny); if (p) swingTo(sw, p.x + off.x, p.y + off.y + 0.45, env()); },
    drop: (cancel) => { if (cancel) { if (sw.mode === "hold") swingHome(sw); } else swingDrop(sw); },
    tick: () => {
      const now = performance.now(), dt = last ? (now - last) / 1000 : 0; last = now;
      let moved = false;
      if (s.distTo != null) { const d = s.distTo - s.dist; if (Math.abs(d) < s.distTo * 0.003) { s.dist = s.distTo; s.distTo = null; } else s.dist += d * Math.min(1, dt * 7); moved = true; }
      if (showOn && sw.mode === "rest" && ready()) swingShow(sw, true);
      if (sw.mode === "rest") return moved;
      axes(); swingStep(sw, dt, env()); place();
      if ((sw.mode as string) === "rest" && !api.on) shadow(1);
      return true;
    },
    patch,
    reset: () => { showOn = false; Object.assign(sw, newSwing()); place(); shadow(1); },
    dispose: () => depth.dispose(),
  };
  return api;
}

export function CarryBar({ show, weight, onShow, onWeight }: { show: boolean; weight: number; onShow: () => void; onWeight: (v: number) => void }) {
  const t = useT();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" onClick={onShow} aria-pressed={show} className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs md:min-h-[36px] ${show ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value={show ? "i:player-pause" : "i:player-play"} /> {show ? t("หยุดแกว่ง", "Stop swinging") : t("แกว่งโชว์", "Auto swing")}</button>
      <div className="flex min-w-[170px] flex-1 items-center gap-1.5 text-xs text-slate-500">
        <span>{t("เบา", "Lighter")}</span>
        <div className="min-w-0 flex-1"><RangeInput ariaLabel={t("น้ำหนักกระเป๋า", "Bag weight")} value={weight} min={1} max={10} step={1} defaultValue={SWING_WEIGHT} onChange={onWeight} /></div>
        <span>{t("หนัก", "Heavier")}</span>
      </div>
    </div>
  );
}
