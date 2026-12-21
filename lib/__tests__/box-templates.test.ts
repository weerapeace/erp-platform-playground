/**
 * เทสต์คลังแบบกล่อง (lib/box-templates) — ทุกแบบที่ลงทะเบียนต้องผ่านชุดนี้อัตโนมัติ
 *   ค่าเริ่มไม่มี error · สร้างชิ้นได้ · เส้นผ่านการตรวจ · ฉาก 3D ตอนพับเสร็จมีครบทุกแผง · cleanDoc เปิดงานกลับได้เหมือนเดิม
 */
import { describe, expect, it } from "vitest";
import { apply4, checkGeometry, cleanDoc, defaultDoc, fieldDef, generateParts, kitScene, phasesFor, sizeFromCrease, creaseFromSize, templateDoc, templateIds, templateMeta, validateParameters, type BoxDoc } from "@/lib/box-studio";
import { allTemplates, categories, getTemplate, libraryEntries } from "@/lib/box-templates";
import { buildPart, foldMatrices, rect } from "@/lib/box-templates/fold-kit";
import { erpIconDef } from "@/lib/erp-icons";

const errs = (d: BoxDoc) => validateParameters(d).filter((i) => i.level === "error");

describe("ทะเบียนคลังแบบ", () => {
  it("รหัสไม่ซ้ำ · หมวดมีจริง · ไอคอนมีจริง · มีชื่อ 2 ภาษา", () => {
    const ids = templateIds();
    expect(new Set(ids).size).toBe(ids.length);
    const cats = new Set(categories().map((c) => c.id));
    for (const t of allTemplates()) {
      expect(cats.has(t.category), `${t.id} หมวด ${t.category}`).toBe(true);
      expect(erpIconDef(t.icon.replace(/^i:/, "")) ?? erpIconDef(t.icon), `${t.id} ไอคอน ${t.icon}`).toBeTruthy();
      expect(t.th && t.en && t.hintTh && t.hintEn).toBeTruthy();
    }
    const keys = libraryEntries().map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("งานเก่า (ไม่มี templateId) เปิดเป็นทรงลาด · แบบที่ไม่รู้จักถูกปฏิเสธ", () => {
    const { templateId: _drop, ...old } = defaultDoc();
    const r = cleanDoc(old);
    expect(r.ok && r.doc.templateId).toBe("sloped-bin");
    expect(cleanDoc({ ...defaultDoc(), templateId: "no-such-box" }).ok).toBe(false);
  });
  it("ถาดผนังตรงอยู่ในคลังเป็นขนาดตั้งต้นของทรงลาด", () => {
    const e = libraryEntries().find((x) => x.key === "sloped-bin/straight-tray");
    expect(e).toBeTruthy();
    const d = e!.doc();
    expect(d.parameters.F).toBe(d.parameters.H);
  });
});

describe.each(templateIds())("แบบ %s", (id) => {
  const tpl = getTemplate(id)!;
  it("ค่าเริ่มไม่มี error · สร้างชิ้นได้ · เส้นผ่านการตรวจ", () => {
    const d = templateDoc(id);
    expect(d.templateId).toBe(id);
    expect(errs(d)).toEqual([]);
    const g = generateParts(d);
    expect(g.parts[0].code).toBe("body");
    expect(checkGeometry(g.parts)).toEqual([]);
    for (const p of g.parts) for (const pt of p.outline) { expect(Number.isFinite(pt[0]) && Number.isFinite(pt[1])).toBe(true); }
  });
  it("cleanDoc เปิดงานกลับมาได้ค่าเดิม", () => {
    const d = templateDoc(id);
    const r = cleanDoc(JSON.parse(JSON.stringify(d)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(generateParts(r.doc).parts.map((p) => [p.code, p.w, p.h])).toEqual(generateParts(d).parts.map((p) => [p.code, p.w, p.h]));
  });
  it("ขั้นพับเรียง 0→100 · ฉากพับเสร็จมีทุกแผงของชิ้นที่มีรอยพับ", () => {
    const d = templateDoc(id);
    const ph = phasesFor(d);
    expect(ph[0].from).toBe(0);
    expect(Math.round(ph[ph.length - 1].to)).toBe(100);
    if (!tpl.scene) return;
    const g = generateParts(d);
    const sc = kitScene(d, g, 100);
    for (const p of g.parts.filter((x) => x.creases.length)) for (const pn of p.panels) expect(sc.some((s) => s.code === p.code && s.panel === pn.id), `${p.code}:${pn.id}`).toBe(true);
  });
  it("กล่องพับเสร็จใน 3D ขนาดตรงกับขนาดภายนอก (envelope) · ก้นอยู่ที่ Y = 0", () => {
    if (!tpl.scene) return;
    const d = templateDoc(id), g = generateParts(d);
    const pts = kitScene(d, g, 100).flatMap((s) => s.poly.map((q) => apply4(s.m, [q[0], 0, q[1]])));
    const ext = [0, 1, 2].map((i) => Math.max(...pts.map((q) => q[i])) - Math.min(...pts.map((q) => q[i])));
    const tol = 4 * d.parameters.t + 2;
    expect(Math.abs(ext[0] - g.envelope[0]), "กว้าง X").toBeLessThan(tol);
    expect(Math.abs(ext[2] - g.envelope[1]), "ลึก Z").toBeLessThan(tol);
    expect(Math.abs(ext[1] - g.envelope[2]), "สูง Y").toBeLessThan(tol);
    expect(Math.min(...pts.map((q) => q[1]))).toBeGreaterThan(-tol);
  });
  it("ช่องในแผงซ้ายมีป้ายทุกช่อง · ป้ายแบบมี 2 ภาษา", () => {
    for (const keys of Object.values(tpl.fields)) for (const k of keys ?? []) { const f = fieldDef(k, id); expect(f.th !== k || f.en !== k, `${id}.${k}`).toBe(true); }
    expect(templateMeta(id).th).toBe(tpl.th);
  });
});

describe("ขนาดด้านใน/นอก", () => {
  it("แปลงไป-กลับได้ค่าเดิม · ด้านใน < แนวรอยพับ < ด้านนอก", () => {
    const d = templateDoc("lid-box");
    const inn = sizeFromCrease(d, "W", "inner"), out = sizeFromCrease(d, "W", "outer");
    expect(inn).toBeLessThan(d.parameters.W);
    expect(out).toBeGreaterThan(d.parameters.W);
    expect(creaseFromSize(d, "W", inn, "inner")).toBeCloseTo(d.parameters.W, 6);
    d.options.foldAllow = 5;
    expect(sizeFromCrease(d, "W", "inner")).toBeCloseTo(d.parameters.W - 5, 6);
  });
});

describe("fold-kit", () => {
  // กากบาท: ฐาน 100×60 + ผนัง 4 ด้านสูง 30
  const part = buildPart({
    code: "body", th: "ตัว", en: "Body", root: "base",
    panels: [
      { id: "base", th: "ฐาน", en: "Base", poly: rect(30, 30, 130, 90) },
      { id: "back", th: "หลัง", en: "Back", poly: rect(30, 0, 130, 30) },
      { id: "front", th: "หน้า", en: "Front", poly: rect(30, 90, 130, 120) },
      { id: "left", th: "ซ้าย", en: "Left", poly: rect(0, 30, 30, 90) },
      { id: "right", th: "ขวา", en: "Right", poly: rect(130, 30, 160, 90) },
    ],
  });
  it("รอยพับ 4 · เส้นรอบนอก 12 จุด · กรอบ 160×120", () => {
    expect(part.creases.length).toBe(4);
    expect(part.outline.length).toBe(12);
    expect([part.w, part.h]).toEqual([160, 120]);
    expect(checkGeometry([part])).toEqual([]);
  });
  it("พับ 90° แล้วผนังตั้งขึ้น (+Y) ทุกด้าน", () => {
    const m = foldMatrices(part, () => Math.PI / 2);
    for (const id of ["back", "front", "left", "right"]) {
      const pn = part.panels.find((p) => p.id === id)!;
      const far = pn.poly.reduce((best, p) => { const c = [80, 60]; const d = Math.hypot(p[0] - c[0], p[1] - c[1]); return d > best.d ? { p, d } : best; }, { p: pn.poly[0], d: -1 }).p;
      const M = m[id];
      const y = M[1] * far[0] + M[5] * 0 + M[9] * far[1] + M[13];
      expect(y, id).toBeCloseTo(30, 4);
    }
  });
});

describe("ตารางวัสดุ + แบบของบริษัท (lib/box-library)", async () => {
  const { applyMaterial, materialOf, validateCompanyTemplate, validateMaterial } = await import("@/lib/box-library");
  it("ตรวจวัสดุ: ต้องมีชื่อ · หนา 0–20 · แก้บางช่องได้", () => {
    expect(validateMaterial({ kind: "corrugated", name: "ลอน B", thickness: 3 }).ok).toBe(true);
    expect(validateMaterial({ kind: "corrugated", name: "", thickness: 3 }).ok).toBe(false);
    expect(validateMaterial({ kind: "corrugated", name: "x", thickness: 0 }).ok).toBe(false);
    expect(validateMaterial({ fold_allow: 2 }, { partial: true }).ok).toBe(true);
    expect(validateMaterial({ fold_allow: 30 }, { partial: true }).ok).toBe(false);
  });
  it("เลือกวัสดุแล้วใส่ชื่อ ความหนา ค่าเผื่อพับ · ขนาดแนวรอยพับไม่เปลี่ยน · หาแถวจากชื่อได้", () => {
    const d = templateDoc("fefco-0201");
    const n = applyMaterial(d, { name: "ลูกฟูก 5 ชั้น ลอน BC", thickness: 6.5, fold_allow: 7 });
    expect([n.material, n.parameters.t, n.options.foldAllow, n.parameters.W]).toEqual(["ลูกฟูก 5 ชั้น ลอน BC", 6.5, 7, d.parameters.W]);
    expect(sizeFromCrease(n, "W", "inner")).toBeCloseTo(d.parameters.W - 7, 6);
    const list = [{ id: "1", name: "ลูกฟูก 5 ชั้น ลอน BC", name_en: "BC" }] as Parameters<typeof materialOf>[0];
    expect(materialOf(list, "ลูกฟูก5ชั้น ลอนBC")?.id).toBe("1");
  });
  it("แบบของบริษัท: ต้องมีชื่อ · doc ต้องเปิดได้ · แบบตรงกับ doc", () => {
    const d = templateDoc("fefco-0427");
    expect(validateCompanyTemplate({ name: "ไซซ์ M", template_id: "fefco-0427", doc: d }).ok).toBe(true);
    expect(validateCompanyTemplate({ name: "", template_id: "fefco-0427", doc: d }).ok).toBe(false);
    expect(validateCompanyTemplate({ name: "x", template_id: "fefco-0201", doc: d }).ok).toBe(false);
    expect(validateCompanyTemplate({ name: "x", template_id: "no", doc: { ...d, templateId: "no" } }).ok).toBe(false);
    expect(validateCompanyTemplate({ name: "ใหม่" }, { partial: true }).ok).toBe(true);
  });
  it("งานเก่าที่ไม่มี sizeMode/foldAllow เปิดได้ (ค่าเริ่ม แนวรอยพับ · ใช้ความหนา)", () => {
    const d = JSON.parse(JSON.stringify(templateDoc("lid-box")));
    delete d.options.sizeMode; delete d.options.foldAllow; delete d.options.flags;
    const r = cleanDoc(d);
    expect(r.ok && [r.doc.options.sizeMode, r.doc.options.foldAllow]).toEqual(["crease", null]);
  });
});

describe("ไฟล์ผลิต DXF แยกชั้น + ตรวจก่อนส่งร้าน (lib/box-production)", async () => {
  const { preflight, productionDxf, readDxfCounts, setDxf } = await import("@/lib/box-production");
  const { partSvg, readSvgPaths } = await import("@/lib/box-studio-export");
  it("ทุกแบบในคลัง ค่าเริ่มต้นตรวจผ่าน ไม่มี 'ต้องแก้'", () => {
    for (const id of templateIds()) expect(preflight(generateParts(templateDoc(id))).filter((x) => x.level === "error"), id).toEqual([]);
  });
  it("DXF มีชั้น CUT/CREASE/BLEED/SAFE · ชื่อชั้นตามโปรไฟล์ร้าน · ปิดชั้นได้", () => {
    const g = generateParts(templateDoc("fefco-0201"));
    const c = readDxfCounts(setDxf(g, "prototype", 1));
    expect(c.CUT).toBe(g.body.outline.length);
    expect(c.CREASE).toBe(g.body.creases.length);
    expect(c.BLEED).toBeGreaterThan(0); expect(c.SAFE).toBeGreaterThan(0);
    const c2 = readDxfCounts(setDxf(g, "production", 3, { layers: { cutName: "KNIFE", cutColor: "#f00", creaseName: "FOLD", creaseColor: "#00f", strokeWidth: 0.25 }, include: { BLEED: false, SAFE: false, GLUE: false } }));
    expect([c2.KNIFE, c2.FOLD, c2.BLEED, c2.SAFE]).toEqual([3 * g.body.outline.length * g.body.perSet, 3 * g.body.creases.length * g.body.perSet, undefined, undefined]);
  });
  it("เส้นปรุ/ตัดครึ่งลงชั้นของตัวเองทั้ง DXF และ SVG", () => {
    const g = generateParts(templateDoc("fefco-0201"));
    const b = g.body, [x0, y0] = [b.w * 0.3, b.h * 0.5];
    const part = { ...b, lines: [{ kind: "perf" as const, a: [x0, y0] as [number, number], b: [x0 + 20, y0] as [number, number] }, { kind: "half" as const, a: [x0, y0 + 5] as [number, number], b: [x0 + 20, y0 + 5] as [number, number] }] };
    const c = readDxfCounts(productionDxf([part], () => 1));
    expect([c.PERF, c.HALF]).toEqual([1, 1]);
    const svg = readSvgPaths(partSvg(part));
    expect([svg.groups.PERF?.length, svg.groups.HALF?.length]).toEqual([1, 1]);
    expect(preflight({ parts: [part] }).filter((x) => x.level === "error")).toEqual([]);
  });
  it("จับปัญหาได้ พร้อมจุดให้ชี้: เส้นเปิด · รอยพับซ้ำ · เส้นตัดซ้ำ · ปรุหลุดนอกชิ้น · พับปลายลอย", () => {
    const b = generateParts(templateDoc("fefco-0201")).body;
    const lvl = (p: typeof b) => preflight({ parts: [p] }).map((x) => [x.level, x.en.split(": ")[1], !!x.at]);
    expect(lvl({ ...b, outline: b.outline.slice(0, 2) })[0]).toEqual(["error", "cut line is not closed (open path)", true]);
    expect(lvl({ ...b, creases: [...b.creases, { ...b.creases[0], id: "dup" }] })).toContainEqual(["error", "duplicate crease", true]);
    expect(lvl({ ...b, outline: [...b.outline, b.outline[0], b.outline[1]] }).some((x) => x[1] === "duplicate cut line")).toBe(true);
    expect(lvl({ ...b, lines: [{ kind: "perf", a: [-50, -50], b: [-10, -10] }] })).toContainEqual(["error", "line runs outside the part", true]);
    const c = b.creases[0];
    const half: [number, number] = [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
    expect(lvl({ ...b, creases: [...b.creases, { ...c, id: "x", a: half, b: [half[0] + (c.a[1] === c.b[1] ? 0 : 5), half[1] + (c.a[1] === c.b[1] ? 5 : 0)] }] }).some((x) => x[0] === "warning")).toBe(true);
  });
});
