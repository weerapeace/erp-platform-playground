/**
 * ตัวเล่นรูปวาดเต็มตัวบนหน้าร้าน — หน้าตาเดียวกับ mascot-engine (ready · render · hello · random · destroy) ให้หน้าร้านใช้แทนกันได้
 *   อ่านชุดที่ส่งขึ้นเว็บ: pack.json (kind "puppet") + atlas.webp (ทุกชั้นอยู่ในรูปเดียว) · วาดด้วย PuppetGL ตัวเดียวกับหน้าแก้
 *   ⚠️ types · rig · anim · gl · player มีสำเนาตรงตัวในเว็บร้าน src/lib/puppet2d/ → แก้ที่ ERP แล้วคัดลอกไป (docs/puppet2d.md)
 */
import { mod, poseAt, sayAt } from "./anim";
import { PuppetGL } from "./gl";
import type { PuppetDoc, Say, Srcs } from "./types";

export type PuppetPack = {
  kind: "puppet"; W: number; H: number; pad: { x: number; top: number; bottom: number }; /** สูงแค่ไหนตอนเด้งรับแตะ */ hop: number;
  atlas: [number, number]; /** src → ตำแหน่งใน atlas */ rects: Record<string, [number, number, number, number]>; doc: PuppetDoc;
};
const HOP = 0.55, TALK = 1.8;

export class PuppetPlayer {
  play: { speed: number; auto: number };
  look = 0; lookT = 0;
  ready: Promise<void>;
  private gl: PuppetGL | null = null; private srcs: Srcs = new Map(); private t = 0; private hopAt = -9; private talking: PuppetDoc;
  constructor(private cv: HTMLCanvasElement, private d: PuppetPack, atlas: string) {
    this.play = { speed: d.doc.speed, auto: 0 };
    this.talking = { ...d.doc, voice: null, says: [{ id: "hi", t: 0, dur: d.doc.dur, th: "-", en: "" }] };
    this.ready = this.load(atlas);
  }
  private async load(url: string) {
    const im = new Image(); im.crossOrigin = "anonymous"; im.src = url; await im.decode();
    const k = im.naturalWidth / this.d.atlas[0];   // จอเล็กใช้ไฟล์ย่อครึ่งหนึ่ง
    for (const [src, [x, y, w, h]] of Object.entries(this.d.rects)) {
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext("2d")!.drawImage(im, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height); this.srcs.set(src, c);
    }
    this.gl = new PuppetGL(this.cv);
  }
  /** แตะ = เด้งรับ + ขยับปาก */
  hello() { this.hopAt = this.t; }
  random() { /* ท่าอยู่ในชุดที่ต่อไว้แล้ว ไม่ต้องสุ่ม */ }
  /** คำพูดของชุดท่า ณ ตอนนี้ */
  saying(): Say | null { return sayAt(this.d.doc.says, this.t, this.d.doc.dur); }
  render(clock: number) {
    const gl = this.gl; if (!gl) return;
    this.t = clock; this.look += (this.lookT - this.look) * 0.06;
    const { cv, d } = this, dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (w && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; }
    const t = mod(clock, d.doc.dur), u = (clock - this.hopAt) / HOP, pose = poseAt(d.doc, t);
    if (u >= 0 && u < 1) pose.y -= Math.sin(u * Math.PI) * d.hop;
    if (this.look) pose.rot.head = (pose.rot.head ?? 0) + this.look * 2.5;
    gl.draw(clock - this.hopAt < TALK && clock >= this.hopAt ? this.talking : d.doc, this.srcs, t, { x: -d.pad.x, y: -d.pad.top, scale: cv.width / (d.W + d.pad.x * 2) }, pose);
  }
  destroy() { this.gl?.dispose(); this.gl = null; this.srcs.clear(); }
}
