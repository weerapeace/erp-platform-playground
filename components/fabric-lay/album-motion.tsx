"use client";
/**
 * ✂️ ภาพขยับหน้าอัลบั้มของลูกค้า /lay/<slug> — เจ้าของเลือก 2026-12-23 (ชี้ผ้าแบบ A · พื้นหลัง 2 · ข้อ 1-3)
 *   ClothBackdrop = พื้นหลังผ้าขาวพลิ้วทั้งจอ (กระเพื่อมตามเมาส์/การเลื่อน) — แท็บอัลบั้มผ้า + แผนวาง ไม่ใส่ในหน้าจัดวาง
 *   HoverCloth    = ชี้รูปในกริด → ผ้าทั้งผืนแขวนราวพลิ้วในกรอบเดิม · จอสัมผัส: ผืนใกล้กลางจอพลิ้วเองเมื่อหยุดเลื่อน
 *     กริดใส่ data-cloth={image_key} data-ar={กว้าง/สูง} ที่ปุ่มรูป · ใช้ WebGL ชุดเดียวย้ายไปตามใบที่ชี้ (ผ้า 30 ผืนก็ไม่หนักขึ้น)
 *   onSlow = วาดไม่ทัน/ไม่มี WebGL2 → ตัวแม่ปิดภาพขยับ (หน้าใช้งานได้ปกติ เห็นรูปเดิม)
 */
import { useEffect, useRef, type RefObject } from "react";
import { imgUrl } from "./shared";
import { Cloth, clothProgram, clothTexture, ease, type Mouse } from "./cloth-stage";

const QUAD = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;
const FOLDS = `#version 300 es
precision highp float;uniform vec2 R;uniform float t,s,e;uniform vec2 m;out vec4 o;
float h(vec2 q){float y=q.y+s;
float f=sin(q.x*.0105+sin(y*.0032+t*.21)*1.5+t*.33)+.55*sin(q.x*.0231-y*.0042-t*.27+sin(y*.0061)*.9)+.3*sin(q.x*.041+y*.009+t*.45);
vec2 d=q-m;float l=length(d);return f*21.+e*exp(-l*l/42000.)*(26.+9.*sin(l*.045-t*5.));}
void main(){vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)*2.;float a=h(q);
vec3 n=normalize(vec3(a-h(q+vec2(3,0)),a-h(q+vec2(0,3)),3.4));
float d=dot(n,normalize(vec3(-.5,-.35,.8)));float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
float v=clamp(.888+.122*d+g*.006,0.,1.);o=vec4(v*.992,v*.996,v,1);}`;

export function ClothBackdrop({ watch, onSlow }: { /** วัดว่าเครื่องไหวไหม (ผู้ใช้กดเปิดเองแล้ว = ไม่ต้องวัด) */ watch: boolean; onSlow: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const slowRef = useRef(onSlow); slowRef.current = onSlow;
  const watchRef = useRef(watch); watchRef.current = watch;
  useEffect(() => {
    const host = box.current; if (!host) return;
    const cv = document.createElement("canvas"); cv.className = "h-full w-full"; host.appendChild(cv);
    const gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    const prog = gl && clothProgram(gl, QUAD, FOLDS);
    if (!gl || !prog) { cv.remove(); slowRef.current(); return; }
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(prog, n), uR = U("R"), ut = U("t"), us = U("s"), ue = U("e"), um = U("m");
    let raf = 0, last = 0, drawn = 0, T = 0, e = 0, want = 0, sy = scrollY, seen = 0, slow = 0;
    const born = performance.now(), M = { x: innerWidth / 2, y: innerHeight / 2 }, at = { ...M };
    // วาดครึ่งความละเอียด (รอยพับนุ่มอยู่แล้ว) ประหยัดแรงเครื่อง/แบต
    const size = () => { cv.width = Math.max(1, Math.ceil(host.clientWidth / 2)); cv.height = Math.max(1, Math.ceil(host.clientHeight / 2)); gl.viewport(0, 0, cv.width, cv.height); };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const gap = now - last; last = now;
      if (watchRef.current && now - born > 2500 && seen < 60 && gap < 400) { seen++; if (gap > 50) slow++; if (seen === 60 && slow > 32) { slowRef.current(); return; } }
      if (now - drawn < 30) return;   // ~30 ภาพ/วิ พอสำหรับพื้นหลัง
      T += Math.min(60, now - drawn) / 1000; drawn = now;
      at.x += (M.x - at.x) * 0.12; at.y += (M.y - at.y) * 0.12; want *= 0.97; e += (want - e) * 0.08; sy += (scrollY - sy) * 0.12;
      gl.uniform2f(uR, cv.width, cv.height); gl.uniform1f(ut, T); gl.uniform1f(us, sy * 0.35); gl.uniform1f(ue, e); gl.uniform2f(um, at.x, at.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const move = (ev: PointerEvent) => { M.x = ev.clientX; M.y = ev.clientY; want = Math.min(1.2, want + 0.12); };
    const lost = (ev: Event) => { ev.preventDefault(); cancelAnimationFrame(raf); cv.style.display = "none"; };
    const ro = new ResizeObserver(size); ro.observe(host); size();
    window.addEventListener("pointermove", move, { passive: true }); cv.addEventListener("webglcontextlost", lost);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("pointermove", move); cv.removeEventListener("webglcontextlost", lost); gl.getExtension("WEBGL_lose_context")?.loseContext(); cv.remove(); };
  }, []);
  return <div ref={box} className="pointer-events-none fixed inset-0 -z-10" aria-hidden />;
}

const VW = 300;        // กรอบการ์ด = 300 หน่วยเสมอ แรงลมจึงเท่ากันทุกขนาดจอ
const RAIL = 30;       // ราวอยู่ต่ำกว่าขอบบนอย่างน้อยเท่านี้ (ผ้าเตี้ย = เลื่อนลงมาให้อยู่กลางกรอบ)
const KEEP = 12;       // จำรูปผ้าในการ์ดจอไว้กี่ผืน
export function HoverCloth({ grid }: { grid: RefObject<HTMLElement | null> }) {
  useEffect(() => {
    const root = grid.current; if (!root) return;
    const touch = window.matchMedia("(hover: none)").matches;
    const lay = document.createElement("span"); lay.setAttribute("aria-hidden", "true");
    lay.className = "pointer-events-none absolute inset-0 z-[1] block bg-slate-100 transition-opacity duration-200";
    const rail = document.createElement("span"); rail.className = "absolute inset-x-0 h-[3px] bg-slate-500";
    const cv = document.createElement("canvas"); cv.className = "absolute inset-0 h-full w-full"; lay.append(rail, cv);
    let gl: WebGL2RenderingContext | null = null, dead = false, U: Record<string, WebGLUniformLocation | null> = {}, prog: WebGLProgram | null = null;
    const texs = new Map<string, WebGLTexture>();
    let host: HTMLElement | null = null, cloth: Cloth | null = null, tex: WebGLTexture | null = null, raf = 0, last = 0, acc = 0, T = 0, born = 0, wait = 0, hide = 0;
    const M: Mouse = { on: false, x: 0, y: 0, vx: 0, vy: 0, r: 70 };

    const start = () => {
      if (gl || dead) return !!gl;
      gl = cv.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true }); prog = gl && clothProgram(gl);
      if (!gl || !prog) { gl = null; dead = true; return false; }
      gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
      for (const n of ["R", "m", "r", "ca", "cb", "A", "B"]) U[n] = gl.getUniformLocation(prog, n);
      gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 0); gl.uniform1f(U.m, 0); gl.uniform4f(U.ca, 0, 0, 1, 1); gl.uniform4f(U.cb, 0, 0, 1, 1); gl.uniform2f(U.R, VW, VW);
      return true;
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; lay.remove(); cloth?.dispose(); cloth = null; };
    const frame = (now: number) => {
      if (!gl || !cloth || !tex || !lay.isConnected) { raf = 0; return; }
      raf = requestAnimationFrame(frame);
      acc += Math.min(50, now - last); last = now;
      for (let n = 0; acc >= 16.6 && n < 3; n++) { acc -= 16.6; T += 0.0166; cloth.step(T, M); M.vx *= 0.86; M.vy *= 0.86; }
      cloth.roll = 0.25 + 0.75 * ease((now - born) / 650); cloth.upload();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(U.r, cloth.roll);
      gl.drawElements(gl.TRIANGLES, cloth.count, gl.UNSIGNED_SHORT, 0);
    };
    const leave = () => {
      clearTimeout(wait); if (!host) return; host = null; M.on = false;
      lay.style.opacity = "0"; clearTimeout(hide); hide = window.setTimeout(() => { if (!host) stop(); }, 220);
    };
    const enter = (el: HTMLElement) => {
      if (el === host) return;
      leave(); host = el;
      // หน่วงนิดเดียว: กวาดเมาส์ผ่านเร็ว ๆ ไม่ต้องโหลดทุกผืน
      wait = window.setTimeout(async () => {
        const key = el.dataset.cloth, src = key ? imgUrl(key, 600) : null; if (!key || !src || !start() || !gl || !prog) return;
        try { if (!texs.has(key)) texs.set(key, (await clothTexture(gl, src, () => !dead))!.tex); } catch { return; }
        if (host !== el || dead || !el.isConnected) return;   // เมาส์ไปแล้วระหว่างรอรูป (รูปเก็บไว้ใช้ครั้งหน้า)
        tex = texs.get(key)!; texs.delete(key); texs.set(key, tex);
        for (const [k, x] of texs) { if (texs.size <= KEEP) break; gl.deleteTexture(x); texs.delete(k); }
        clearTimeout(hide); stop();
        const ar = Number(el.dataset.ar) || 1.4, w = Math.min(VW * 0.88, (VW - RAIL - 26) * ar), top = Math.max(RAIL, (VW - w / ar) * 0.4), px = Math.min(2, devicePixelRatio || 1) * el.clientWidth;
        cv.width = cv.height = Math.max(1, Math.round(px)); gl.viewport(0, 0, cv.width, cv.height);
        cloth = new Cloth(gl, prog, w, w / ar, (VW - w) / 2, top, 26, 20, { w: 0.965, sag: 2, tilt: 0, z: 11, n: 4, wind: 0.42, it: 5, k: 0.009, push: 0.55 }, 1, 0);
        rail.style.top = `${((top - 3) / VW) * 100}%`; lay.style.opacity = "0"; el.appendChild(lay); born = last = performance.now(); acc = 0; raf = requestAnimationFrame(frame);
        requestAnimationFrame(() => { if (host === el) lay.style.opacity = "1"; });
      }, 70);
    };

    const card = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>("[data-cloth]") ?? null;
    const over = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; const c = card(e); if (c) enter(c); else leave(); };
    const move = (e: PointerEvent) => {
      if (!host || e.pointerType !== "mouse") return;
      const r = host.getBoundingClientRect(), k = VW / (r.width || 1), x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
      if (M.on) { M.vx += (x - M.x) * 0.35; M.vy += (y - M.y) * 0.35; } M.x = x; M.y = y; M.on = true;
    };
    // จอสัมผัส: หยุดเลื่อนแล้ว ผืนที่ใกล้กลางจอที่สุดพลิ้ว
    let idle = 0;
    const centre = () => {
      let best: HTMLElement | null = null, d = innerHeight * 0.4;
      for (const el of root.querySelectorAll<HTMLElement>("[data-cloth]")) { const r = el.getBoundingClientRect(), q = Math.abs(r.top + r.height / 2 - innerHeight / 2); if (q < d - 1) { d = q; best = el; } }
      if (best) enter(best); else leave();
    };
    const scroll = () => { clearTimeout(idle); idle = window.setTimeout(centre, 160); };
    const lost = (e: Event) => { e.preventDefault(); dead = true; host = null; stop(); };
    cv.addEventListener("webglcontextlost", lost);
    if (touch) { window.addEventListener("scroll", scroll, { passive: true }); idle = window.setTimeout(centre, 900); }
    else { root.addEventListener("pointerover", over); root.addEventListener("pointermove", move); root.addEventListener("pointerleave", leave); }
    return () => {
      dead = true; host = null; clearTimeout(wait); clearTimeout(hide); clearTimeout(idle);
      window.removeEventListener("scroll", scroll); root.removeEventListener("pointerover", over); root.removeEventListener("pointermove", move); root.removeEventListener("pointerleave", leave);
      cv.removeEventListener("webglcontextlost", lost); stop(); gl?.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [grid]);
  return null;
}
