"use client";
/** สตูดิโอขยับรูปวาด — ทำชุดสำหรับเว็บร้าน: ย่อทุกชั้นลงรูปเดียว + ภาพนิ่ง (คนเปิดหน้าร้านเห็นก่อนตัวขยับโหลดเสร็จ) */
import { MASCOT_PAD } from "@/lib/mascot/engine";
import { tr } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import { frameBox, motionTimes } from "./export";
import { PuppetGL } from "./gl";
import { blank } from "./images";
import { shelf } from "./pack-clean";
import type { PuppetPack } from "./player";
import type { PuppetDoc, PuppetPub, Srcs } from "./types";

const TOTAL = 4_100_000;   // เว็บรับครั้งละ ~4.5 MB
const webp = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("toBlob"))), "image/webp", q));
const half = (c: HTMLCanvasElement) => { const o = blank(Math.ceil(c.width / 2), Math.ceil(c.height / 2)), x = o.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, c.width / 2, c.height / 2); return o; };

/** ย้ายพิกัดทั้งงานไปอยู่ในกรอบ (มุมซ้ายบน x,y · ย่อ k เท่า) */
export function fitDoc(doc: PuppetDoc, x: number, y: number, k: number, W: number, H: number): PuppetDoc {
  const X = (v: number) => Math.round((v - x) * k * 100) / 100, Y = (v: number) => Math.round((v - y) * k * 100) / 100, S = (v: number) => Math.round(v * k * 100) / 100;
  return {
    ...doc, w: W, h: H, voice: null, pub: null,
    layers: doc.layers.map((l) => ({ ...l, left: X(l.left), top: Y(l.top), w: S(l.w), h: S(l.h) })),
    bones: doc.bones.map((b) => ({ ...b, x: X(b.x), y: Y(b.y), tx: X(b.tx), ty: Y(b.ty) })), eyes: doc.eyes.map((e) => ({ x: X(e.x), y: Y(e.y), w: S(e.w), h: S(e.h) })),
    tracks: Object.fromEntries(Object.entries(doc.tracks).map(([id, ks]) => [id, id.startsWith("@") ? ks.map((q) => ({ ...q, v: S(q.v) })) : ks])),
  };
}

export async function buildPack(doc: PuppetDoc, srcs: Srcs): Promise<FormData> {
  const shown = { ...doc, layers: doc.layers.filter((l) => !l.hidden && srcs.has(l.src)) };
  if (!shown.layers.length) throw new Error(tr("ไม่มีชั้นภาพที่เปิดอยู่", "There are no visible layers"));
  const rest = frameBox(shown, srcs, [0]), all = frameBox(shown, srcs, motionTimes(doc.dur));
  if (!rest || !all) throw new Error(tr("ยังไม่มีภาพให้ส่ง", "There is nothing to send yet"));
  const low = Math.max(rest.y + rest.h, all.y + all.h), boxH = low - rest.y;
  for (let k = Math.min(1, 1500 / boxH, 1200 / rest.w); k > 0.12; k *= 0.82) {
    const W = Math.max(10, Math.round(rest.w * k)), H = Math.max(10, Math.round(boxH * k)), hop = Math.round(H * 0.06), side = Math.max(rest.x - all.x, all.x + all.w - rest.x - rest.w, 0) * k;
    const pad = { x: Math.max(12, Math.ceil(side) + 8), top: Math.max(12, Math.ceil(Math.max(0, rest.y - all.y) * k) + hop + 8), bottom: MASCOT_PAD.bottom };
    const uniq = [...new Map(shown.layers.map((l) => [l.src, l])).values()], a = shelf(uniq.map((l) => ({ key: l.src, w: Math.max(1, Math.ceil(l.w * k)), h: Math.max(1, Math.ceil(l.h * k)) }))); if (!a) continue;
    const atlas = blank(a.w, a.h), x = atlas.getContext("2d")!; x.imageSmoothingQuality = "high";
    for (const [src, [px, py, w, h]] of Object.entries(a.rects)) x.drawImage(srcs.get(src)!, px, py, w, h);
    const small = fitDoc(shown, rest.x, rest.y, k, W, H), still = blank(W, H), gl = new PuppetGL(still);
    const flat = blank(W, H);
    try { gl.draw({ ...small, autoBlink: false }, srcs, 0, { x: 0, y: 0, scale: 1 }); flat.getContext("2d")!.drawImage(still, 0, 0); } finally { gl.dispose(); }
    for (const q of [0.9, 0.8, 0.68]) {
      const parts = { atlas: await webp(atlas, q), "atlas-s": await webp(half(atlas), q), still: await webp(flat, 0.85), "still-s": await webp(half(flat), 0.85) };
      if (Object.values(parts).reduce((n, b) => n + b.size, 0) > TOTAL) continue;
      const pack: PuppetPack = { kind: "puppet", W, H, pad, hop, atlas: [a.w, a.h], rects: a.rects, doc: small }, form = new FormData();
      form.append("pack", JSON.stringify(pack)); for (const [n, b] of Object.entries(parts)) form.append(n, new File([b], `${n}.webp`, { type: b.type })); return form;
    }
  }
  throw new Error(tr("ภาพใหญ่เกินไปสำหรับหน้าร้าน ลองลดจำนวนชั้น", "The artwork is too large for a shop page. Try fewer layers."));
}
export async function publishPuppet(id: string, form: FormData): Promise<PuppetPub> {
  const r = await apiFetch(`/api/puppet/${id}/publish`, { method: "POST", body: form }), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.data?.pub) throw new Error(j.error || tr("ส่งขึ้นเว็บไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't send it. Please try again."));
  return j.data.pub as PuppetPub;
}
