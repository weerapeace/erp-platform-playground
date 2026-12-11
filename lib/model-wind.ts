/* eslint-disable @typescript-eslint/no-explicit-any -- three.js โหลดจาก public/vendor ไม่มีไฟล์ชนิดข้อมูล (ดู lib/three-loader) */
/**
 * 🌿 ลมพัดต้นไม้/พืช (คลังโมเดล 3D กลาง · รอบ 3)
 *   โมเดลในคลังที่ติ๊ก "ลมพัด" (shop_planner_models.wind) → ยอดไหวเบา ๆ ส่วนโคนนิ่ง (โค้งตามความสูงยกกำลังสอง)
 *   - ทำในการ์ดจอ (แก้ shader ของวัสดุ) ไม่แตะรูปทรงจริง · เงาไม่ไหวตาม (ตั้งใจ เพื่อความเบา)
 *   - ปิดเองบนมือถือ/จอสัมผัส · ผู้ใช้ตั้ง "ลดการเคลื่อนไหว" · ประหยัดข้อมูล · แท็บถูกซ่อน = หยุด
 *   - ตัวจับเวลาเดียวใช้ร่วมทุกฉาก — ฉากที่ไม่มีโมเดลลมพัด ไม่เสียแรงเครื่องเลย
 * ใช้: applyWind(object) ตอนใส่โมเดล (โมเดลจากคลังมีจุดกำเนิดที่ฐาน แกน y ขึ้น) · windTicker(render) ได้ฟังก์ชันหยุด
 * คู่มือ docs/models3d-library.md
 */

/** เปิดลมพัดได้ไหมบนเครื่องนี้ */
export function windAllowed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    if (window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(max-width: 640px)").matches) return false;
    const c = (navigator as any).connection;
    if (c?.saveData) return false;
  } catch { /* เครื่องเก่า = เปิดได้ */ }
  return true;
}

const time = { value: 0 };
const WIND_KEY = "erp-wind-v1";
/** ตั้งเวลาลมเอง (จอที่วนวาดอยู่แล้ว เช่น ตัวหมุนดูโมเดล) — วินาที */
export function setWindClock(sec: number) { time.value = sec; }

/** ทำให้โมเดลไหวตามลม (แก้วัสดุทุกชิ้นของโมเดลนี้ครั้งเดียว · โมเดลที่โคลนจากตัวเดียวกันไหวพร้อมกัน แต่เหลื่อมจังหวะตามตำแหน่ง) */
export function applyWind(obj: any, strength = 1): boolean {
  if (!obj || !windAllowed()) return false;
  let height = 0;
  obj.traverse((o: any) => {
    if (!o.isMesh || !o.geometry) return;
    o.geometry.computeBoundingBox?.();
    const b = o.geometry.boundingBox; if (b) height = Math.max(height, b.max.y);
  });
  if (!(height > 0)) return false;
  obj.traverse((o: any) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) {
      if (!m || m.userData?.wind) continue;
      m.userData.wind = true;
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (sh: any, r: any) => {
        prev?.call(m, sh, r);
        sh.uniforms.uWindTime = time;
        sh.uniforms.uWindSpan = { value: height };
        sh.uniforms.uWindAmp = { value: height * 0.035 * strength };
        sh.vertexShader = "uniform float uWindTime;\nuniform float uWindSpan;\nuniform float uWindAmp;\n" + sh.vertexShader.replace(
          "#include <begin_vertex>",
          [
            "#include <begin_vertex>",
            "float wH = clamp(transformed.y / max(uWindSpan, 0.0001), 0.0, 1.0); wH *= wH;",
            "float wP = modelMatrix[3][0] * 0.37 + modelMatrix[3][2] * 0.29;",
            "transformed.x += (sin(uWindTime * 1.6 + wP) + 0.35 * sin(uWindTime * 3.7 + wP * 2.1 + transformed.y)) * uWindAmp * wH;",
            "transformed.z += cos(uWindTime * 1.25 + wP * 1.3) * uWindAmp * 0.55 * wH;",
          ].join("\n"),
        );
      };
      m.customProgramCacheKey = () => WIND_KEY;
      m.needsUpdate = true;
    }
  });
  return true;
}

/** วนเวลาลม ~30 ภาพ/วิ ให้ฉากหนึ่ง (เรียก render ของฉากนั้น) — แท็บซ่อน/อยู่นอกจอ = หยุด · คืนฟังก์ชันหยุด */
export function windTicker(render: () => void, opts: { el?: Element | null } = {}): () => void {
  if (typeof window === "undefined" || !windAllowed()) return () => {};
  let raf = 0, last = 0, onScreen = true, stopped = false;
  const io = opts.el && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((e) => { onScreen = e.some((x) => x.isIntersecting); if (onScreen) kick(); }) : null;
  if (opts.el) io?.observe(opts.el);
  const tick = (t: number) => {
    raf = 0;
    if (stopped || document.hidden || !onScreen) return;
    if (t - last >= 33) { last = t; time.value = t / 1000; render(); }
    raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!raf && !stopped) raf = requestAnimationFrame(tick); };
  const vis = () => { if (!document.hidden) kick(); };
  document.addEventListener("visibilitychange", vis);
  kick();
  return () => { stopped = true; if (raf) cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener("visibilitychange", vis); };
}
