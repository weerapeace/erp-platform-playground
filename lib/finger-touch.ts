/**
 * โหมดนิ้ว (ของกลาง) — ทำให้เมาส์ในหน้าเว็บทำตัวเหมือนนิ้วบนมือถือ
 * ใช้ใน: หน้าต่างลอย "ดูแบบ iPhone / iPad" (components/device-preview) — ใส่ลงใน iframe เว็บเดียวกันตอนหน้าโหลด
 *
 * เจ้าของสั่ง 2026-12-13: "อยากให้เคอร์เซอร์เหมือนนิ้วจริง ๆ กดแล้วลากขึ้นกลายเป็นเลื่อน"
 *   - เคอร์เซอร์ = วงกลมกึ่งใสขนาดปลายนิ้ว · กดแล้ววงยุบ
 *   - กดค้างแล้วลาก = เลื่อนหน้า (ขึ้นลง / ซ้ายขวาในส่วนที่เลื่อนข้างได้) ปล่อยแล้วไหลต่อ (แรงเฉื่อย) · ไม่เลือกข้อความ
 *   - แตะ = คลิก + วงระลอก · กดค้างนิ่ง ~0.5 วิ = เมนูกดค้าง (contextmenu) และลากต่อ = ลากวางของในหน้าได้ตามปกติ
 *   - ซ่อนแถบเลื่อนเหมือนมือถือจริง
 * ข้อจำกัด: หน้ายังรู้ว่าเป็นคอม (media query hover/pointer ไม่เปลี่ยน) · ซูมสองนิ้วไม่ได้ ·
 *   ลากบนช่องพิมพ์ / canvas / [data-finger-ignore] = ทำงานแบบเมาส์ปกติ (ไม่เลื่อน)
 *
 * ส่วนบน = ตัวคำนวณล้วน (เทสต์ได้) · installFingerTouch(win) = ใส่ลงหน้าจริง คืนฟังก์ชันถอดออก
 */

export const FINGER_TOUCH = {
  /** ขยับเกินกี่ px ถึงนับว่าเป็นการลาก (ไม่ใช่แตะ) */
  dragThreshold: 6,
  /** กดค้างนิ่งนานเท่าไหร่ = กดค้าง */
  longPressMs: 500,
  /** แรงเสียดทานต่อเฟรมตอนไหลต่อ (ยิ่งใกล้ 1 ยิ่งไหลไกล) */
  friction: 0.95,
  /** ช้ากว่านี้ (px/เฟรม) = หยุด */
  minVelocity: 0.3,
  /** ใช้ตำแหน่งย้อนหลังกี่ ms คิดความเร็วตอนปล่อย */
  velocityWindowMs: 100,
  /** นิ่งก่อนปล่อยนานกว่านี้ = ไม่ไหลต่อ */
  idleStopMs: 80,
} as const;

export type FingerSample = { t: number; x: number; y: number };

/** ความเร็วตอนปล่อยนิ้ว (px ต่อเฟรม 16ms) ทิศเดียวกับการลาก · นิ่งก่อนปล่อย = 0 */
export function flingVelocity(samples: FingerSample[], now: number): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const last = samples[samples.length - 1];
  if (now - last.t > FINGER_TOUCH.idleStopMs) return { vx: 0, vy: 0 };
  const recent = samples.filter((s) => last.t - s.t <= FINGER_TOUCH.velocityWindowMs);
  const first = recent.length >= 2 ? recent[0] : samples[samples.length - 2];
  const dt = Math.max(16, last.t - first.t);
  return { vx: ((last.x - first.x) / dt) * 16, vy: ((last.y - first.y) / dt) * 16 };
}

/** เลือกทิศเลื่อน: ลากแนวนอนเด่นกว่า + มีที่เลื่อนข้างได้ = x · นอกนั้น y (ถ้าเลื่อนแนวตั้งไม่ได้แต่ข้างได้ = x) */
export function pickAxis(dx: number, dy: number, canX: boolean, canY: boolean): "x" | "y" | null {
  const horizontal = Math.abs(dx) > Math.abs(dy);
  if (horizontal && canX) return "x";
  if (canY) return "y";
  if (canX) return "x";
  return null;
}

/** ระยะไหลต่อทั้งหมดโดยประมาณ (ใช้เทสต์ว่าแรงเฉื่อยหยุดเองได้) */
export function inertiaFrames(v0: number): number {
  let v = Math.abs(v0), n = 0;
  while (v >= FINGER_TOUCH.minVelocity && n < 10_000) { v *= FINGER_TOUCH.friction; n++; }
  return n;
}

// ───────────────────────── ใส่ลงหน้าจริง ─────────────────────────

const STYLE_ID = "__finger-touch-style";
const CSS = `
html, html * { cursor: none !important; }
html, html * { scrollbar-width: none !important; }
html *::-webkit-scrollbar { display: none !important; }
body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
input, textarea, select, [contenteditable=""], [contenteditable="true"] { -webkit-user-select: text; user-select: text; }
.__ft-finger { position: fixed; left: 0; top: 0; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%;
  background: rgba(100,116,139,.26); border: 1.5px solid rgba(71,85,105,.55); pointer-events: none; z-index: 2147483647;
  transition: transform .12s ease, background-color .12s ease; display: none; }
.__ft-finger.__ft-down { transform: scale(.72); background: rgba(71,85,105,.42); }
.__ft-finger.__ft-long { transform: scale(1.15); background: rgba(124,58,237,.25); border-color: rgba(124,58,237,.6); }
.__ft-ripple { position: fixed; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%; pointer-events: none;
  border: 2px solid rgba(124,58,237,.6); z-index: 2147483646; animation: __ft-rip .45s ease-out forwards; }
@keyframes __ft-rip { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
`;

type WinWithFlag = Window & { __fingerTouchCleanup?: () => void };

function isEditable(el: Element | null): boolean {
  if (!el) return false;
  return !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}
/** ลากบนสิ่งเหล่านี้ = ใช้แบบเมาส์ปกติ (วาด/ลากแถบเลื่อนค่า/ช่องพิมพ์) */
function isPassThrough(el: Element | null): boolean {
  if (!el) return true;
  return isEditable(el) || !!el.closest('canvas, video, input[type="range"], [data-finger-ignore]');
}

function scrollable(win: Window, el: Element, axis: "x" | "y"): boolean {
  const cs = win.getComputedStyle(el);
  const ov = axis === "y" ? cs.overflowY : cs.overflowX;
  const isRoot = el === win.document.scrollingElement || el === win.document.documentElement || el === win.document.body;
  if (!isRoot && !/(auto|scroll|overlay)/.test(ov)) return false;
  if (isRoot && ov === "hidden") return false;
  return axis === "y" ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1;
}

function findScroller(win: Window, start: Element | null, axis: "x" | "y"): Element | null {
  for (let el = start; el; el = el.parentElement) {
    if (scrollable(win, el, axis)) return el;
  }
  const root = win.document.scrollingElement;
  return root && scrollable(win, root, axis) ? root : null;
}

/** ใส่โหมดนิ้วลงหน้าต่าง (เช่น iframe.contentWindow ที่อยู่เว็บเดียวกัน) · เรียกซ้ำได้ (ถอดตัวเก่าก่อน) · คืนฟังก์ชันถอดออก */
export function installFingerTouch(win: Window): () => void {
  const w = win as WinWithFlag;
  w.__fingerTouchCleanup?.();
  const doc = win.document;
  if (!doc?.documentElement) return () => {};
  // คลาสของหน้าต่างในกรอบ (instanceof ข้าม iframe ต้องใช้ของหน้าต่างนั้น)
  const G = win as unknown as typeof globalThis;
  const asEl = (t: EventTarget | null): Element | null => (t instanceof G.Element ? t : null);

  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  (doc.head ?? doc.documentElement).appendChild(style);
  const finger = doc.createElement("div");
  finger.className = "__ft-finger";
  doc.documentElement.appendChild(finger);

  type Down = {
    id: number; x: number; y: number; target: Element | null; samples: FingerSample[];
    drag: boolean; long: boolean; axis: "x" | "y" | null; el: Element | null; lx: number; ly: number; timer: number;
  };
  let down: Down | null = null;
  let raf = 0;
  let suppressClick = false;

  const stopInertia = () => { if (raf) { win.cancelAnimationFrame(raf); raf = 0; } };
  const place = (x: number, y: number) => { finger.style.display = "block"; finger.style.left = `${x}px`; finger.style.top = `${y}px`; };
  const block = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const ripple = (x: number, y: number) => {
    const r = doc.createElement("div");
    r.className = "__ft-ripple";
    r.style.left = `${x}px`; r.style.top = `${y}px`;
    doc.documentElement.appendChild(r);
    win.setTimeout(() => r.remove(), 500);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    stopInertia();
    place(e.clientX, e.clientY);
    finger.classList.add("__ft-down");
    const target = asEl(e.target);
    if (isPassThrough(target)) { down = null; return; }
    const d: Down = {
      id: e.pointerId, x: e.clientX, y: e.clientY, target, samples: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }],
      drag: false, long: false, axis: null, el: null, lx: e.clientX, ly: e.clientY, timer: 0,
    };
    d.timer = win.setTimeout(() => {
      if (down !== d || d.drag) return;
      d.long = true;
      finger.classList.remove("__ft-down");
      finger.classList.add("__ft-long");
      // มือถือจริงกดค้าง = contextmenu · หน้าไหนมีเมนูกดค้างก็เปิดเอง
      d.target?.dispatchEvent(new G.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: d.x, clientY: d.y, button: 2, buttons: 0 }));
    }, FINGER_TOUCH.longPressMs);
    down = d;
  };

  const onMove = (e: PointerEvent | MouseEvent) => {
    if ("pointerType" in e && e.pointerType !== "mouse") return;
    if (e.type === "pointermove" || e.type === "mousemove") place(e.clientX, e.clientY);
    const d = down;
    if (!d || d.long) return;
    if (!d.drag) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) <= FINGER_TOUCH.dragThreshold) return;
      win.clearTimeout(d.timer);
      const sx = findScroller(win, d.target, "x"), sy = findScroller(win, d.target, "y");
      const axis = pickAxis(dx, dy, !!sx, !!sy);
      if (!axis) { down = null; return; } // ไม่มีอะไรให้เลื่อน → ปล่อยให้หน้าทำงานเอง
      d.drag = true; d.axis = axis; d.el = axis === "x" ? sx : sy; d.lx = e.clientX; d.ly = e.clientY;
      win.getSelection()?.removeAllRanges();
    }
    if (e.type === "pointermove") {
      if (d.axis === "x") d.el!.scrollLeft -= e.clientX - d.lx;
      else d.el!.scrollTop -= e.clientY - d.ly;
      d.lx = e.clientX; d.ly = e.clientY;
      d.samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      if (d.samples.length > 8) d.samples.shift();
    }
    block(e); // หน้าไม่เห็นการลาก (กันตัวลากวางของหน้าเริ่มทำงาน)
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    finger.classList.remove("__ft-down", "__ft-long");
    const d = down;
    down = null;
    if (!d) return;
    win.clearTimeout(d.timer);
    if (d.drag && d.el) {
      suppressClick = true;
      win.setTimeout(() => { suppressClick = false; }, 60);
      const { vx, vy } = flingVelocity(d.samples, e.timeStamp);
      let v = d.axis === "x" ? vx : vy;
      const el = d.el, axis = d.axis;
      const step = () => {
        if (Math.abs(v) < FINGER_TOUCH.minVelocity) { raf = 0; return; }
        if (axis === "x") el.scrollLeft -= v; else el.scrollTop -= v;
        v *= FINGER_TOUCH.friction;
        raf = win.requestAnimationFrame(step);
      };
      step();
      return;
    }
    if (d.long) {
      // กดค้างแล้วปล่อยเฉย ๆ = ไม่คลิก (เหมือนมือถือ) · ลากต่อหลังกดค้าง = หน้าจัดการเอง
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= FINGER_TOUCH.dragThreshold) {
        suppressClick = true;
        win.setTimeout(() => { suppressClick = false; }, 60);
      }
      return;
    }
    ripple(e.clientX, e.clientY);
  };

  const onClick = (e: MouseEvent) => { if (suppressClick) { suppressClick = false; block(e); } };
  const onDragStart = (e: DragEvent) => { if (!down?.long) e.preventDefault(); }; // รูป/ลิงก์ไม่ลากหลุดเอง ยกเว้นกดค้างก่อน
  const onSelectStart = (e: Event) => { if (down && !isEditable(asEl(e.target))) e.preventDefault(); };
  const onLeave = (e: MouseEvent) => { if (!e.relatedTarget) finger.style.display = "none"; };
  const onWheel = () => stopInertia();

  const opts = { capture: true } as const;
  const passive = { capture: true, passive: true } as const;
  win.addEventListener("pointerdown", onPointerDown, opts);
  win.addEventListener("pointermove", onMove, opts);
  win.addEventListener("mousemove", onMove, opts);
  win.addEventListener("pointerup", onPointerUp, opts);
  win.addEventListener("pointercancel", onPointerUp, opts);
  win.addEventListener("click", onClick, opts);
  win.addEventListener("dragstart", onDragStart, opts);
  win.addEventListener("selectstart", onSelectStart, opts);
  win.addEventListener("wheel", onWheel, passive);
  doc.addEventListener("mouseout", onLeave, opts);

  const cleanup = () => {
    stopInertia();
    if (down) win.clearTimeout(down.timer);
    down = null;
    try {
      win.removeEventListener("pointerdown", onPointerDown, opts);
      win.removeEventListener("pointermove", onMove, opts);
      win.removeEventListener("mousemove", onMove, opts);
      win.removeEventListener("pointerup", onPointerUp, opts);
      win.removeEventListener("pointercancel", onPointerUp, opts);
      win.removeEventListener("click", onClick, opts);
      win.removeEventListener("dragstart", onDragStart, opts);
      win.removeEventListener("selectstart", onSelectStart, opts);
      win.removeEventListener("wheel", onWheel, passive);
      doc.removeEventListener("mouseout", onLeave, opts);
      style.remove();
      finger.remove();
    } catch { /* หน้าในกรอบถูกปิด/เปลี่ยนไปแล้ว */ }
    if (w.__fingerTouchCleanup === cleanup) delete w.__fingerTouchCleanup;
  };
  w.__fingerTouchCleanup = cleanup;
  return cleanup;
}
