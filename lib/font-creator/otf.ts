/**
 * สร้างไฟล์ .otf (เส้นแบบ CFF) ด้วย opentype.js — โหลดจาก public/vendor ตอนกดส่งออกเท่านั้น (~240KB · MIT)
 *   .ttf ใช้ตัวเขียนของเราเอง (lib/font-creator/ttf.ts) · ทั้งสองแบบไม่มี GPOS (สระ/วรรณยุกต์ไทยวางตำแหน่งตายตัว)
 *   เทสต์ใน Node: ตั้ง globalThis.__OPENTYPE_URL__ = file URL ของ opentype.min.mjs
 */
import type { FontGlyphInput, FontMeta } from "@/lib/font-creator/ttf";
import { METRICS, UPM } from "@/lib/font-creator/glyphs";

export const OPENTYPE_SRC = "/vendor/opentype-2.0.0/opentype.min.mjs";

/* eslint-disable @typescript-eslint/no-explicit-any */
type OT = { Font: new (o: Record<string, unknown>) => { toArrayBuffer: () => ArrayBuffer }; Glyph: new (o: Record<string, unknown>) => unknown; Path: new () => any };
let loader: Promise<OT> | null = null;
function loadOpentype(): Promise<OT> {
  const url = (globalThis as { __OPENTYPE_URL__?: string }).__OPENTYPE_URL__ ?? OPENTYPE_SRC;
  loader ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url as string) as Promise<OT>).catch((e) => {
    loader = null;
    throw new Error("โหลดตัวสร้างไฟล์ OTF ไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่" + (e instanceof Error ? ` (${e.message})` : ""));
  });
  return loader;
}

export async function buildOtf(meta: FontMeta, glyphs: FontGlyphInput[]): Promise<Uint8Array> {
  const ot = await loadOpentype();
  const pathOf = (g: FontGlyphInput) => {
    const p = new ot.Path();
    for (const c of g.contours) {
      p.moveTo(c.start.x, c.start.y);
      for (const s of c.segs) {
        if (s.t === "L") p.lineTo(s.x, s.y);
        else if (s.t === "Q") p.quadraticCurveTo(s.x1, s.y1, s.x, s.y);
        else p.curveTo(s.x1, s.y1, s.x2, s.y2, s.x, s.y);
      }
      p.close();
    }
    return p;
  };
  const notdef = new ot.Path();
  notdef.moveTo(60, 0); notdef.lineTo(60, 700); notdef.lineTo(440, 700); notdef.lineTo(440, 0); notdef.close();
  const list = [
    new ot.Glyph({ name: ".notdef", unicode: 0, advanceWidth: 500, path: notdef }),
    new ot.Glyph({ name: "space", unicode: 32, advanceWidth: METRICS.spaceAdvance, path: new ot.Path() }),
    ...glyphs.filter((g) => g.ch !== " ").map((g) => {
      const cp = g.ch.codePointAt(0) ?? 0;
      return new ot.Glyph({ name: `uni${cp.toString(16).toUpperCase().padStart(4, "0")}`, unicode: cp, advanceWidth: Math.max(0, Math.round(g.advance)), path: pathOf(g) });
    }),
  ];
  const font = new ot.Font({
    familyName: meta.family, styleName: meta.style || "Regular", unitsPerEm: UPM,
    ascender: METRICS.ascender, descender: METRICS.descender, glyphs: list,
    weightClass: meta.weight ?? 400, designer: meta.designer, version: meta.version ?? "1.000",
  });
  return new Uint8Array(font.toArrayBuffer());
}
