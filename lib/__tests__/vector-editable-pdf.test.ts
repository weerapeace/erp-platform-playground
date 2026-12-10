// บั๊ก "จับกลุ่มแล้วบันทึก เปิดใหม่กลุ่มหาย": งานหลายอาร์ตบอร์ดบันทึกเป็น PDF → ฝังสำเนาแก้ต่อได้ แล้วเปิดกลับได้ครบ
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { embedEditablePdf, readEditablePdf } from "@/lib/vector-editor/editable-pdf";
import { importVectorBytes } from "@/lib/vector-editor/import";
import type { VTreeNode } from "@/lib/vector-editor/import-svg";

const PDF = new Uint8Array(readFileSync(path.resolve(__dirname, "../../docs/vector-editor/test-files/sample-multipage.pdf")));
const AB = JSON.stringify([{ n: "01 - Artboard 1", b: [0, 0, 100, 100], s: 0 }, { n: "02 - Artboard 2", b: [120, 0, 220, 100], s: 1 }]).replace(/"/g, "&quot;");
// เอกสารแบบที่ตัวแก้ไขบันทึก: 2 อาร์ตบอร์ด · เลเยอร์ชื่อไทย (ล็อก) · เลเยอร์ซ่อน · กลุ่มซ้อนกลุ่มบนอาร์ตบอร์ดที่ 2 · ตำแหน่งเส้นด้านนอก
const SCENE = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 100" width="220mm" height="100mm" data-ve-artboards="${AB}">
<g data-layer="ลายแพะ" data-name="ลายแพะ" data-ve-locked="1"><rect x="10" y="10" width="30" height="30" fill="#f00" data-name="กรอบบน"/></g>
<g data-layer="ไกด์" data-name="ไกด์" data-ve-hidden="1"><path d="M0 50H220" stroke="#0af" fill="none"/></g>
<g data-layer="งาน" data-name="งาน">
  <g data-name="แพะทั้งตัว"><g data-name="หัวแพะ"><circle cx="150" cy="30" r="10" fill="#222"/><rect x="145" y="40" width="10" height="5" fill="#222" stroke="#000" stroke-width="2" data-stroke-align="outside"/></g><path d="M130 60h40v20h-40z" fill="#555"/></g>
</g></svg>`;

const find = (n: VTreeNode, pred: (x: VTreeNode) => boolean): VTreeNode | null => {
  if (pred(n)) return n;
  for (const k of n.children ?? []) { const r = find(k, pred); if (r) return r; }
  return null;
};

describe("PDF ที่บันทึกจากตัวแก้ไข = เปิดกลับได้ครบ", () => {
  it("ฝังแล้วอ่านกลับได้ข้อความเดิมทุกตัวอักษร (รวมภาษาไทย)", async () => {
    const out = await embedEditablePdf(PDF, { v: 1, svg: SCENE });
    expect(out.length).toBeGreaterThan(PDF.length);
    expect((await readEditablePdf(out))?.svg).toBe(SCENE);
    expect(await readEditablePdf(PDF)).toBeNull();
  });

  it("เปิดใหม่: กลุ่มซ้อนกลุ่มบนอาร์ตบอร์ด 2 · ชื่อเลเยอร์ · ล็อก/ซ่อน · ตำแหน่งเส้น · อาร์ตบอร์ดครบ", async () => {
    const doc = await importVectorBytes(await embedEditablePdf(PDF, { v: 1, svg: SCENE }), "pdf", { imageCodec: null });
    expect(doc.pages).toHaveLength(1);   // เอกสารเดียว อาร์ตบอร์ดอยู่ใน data-ve-artboards (ตัวแก้ไขกางเป็น 2 อาร์ตบอร์ดเอง)
    const p = doc.pages[0];
    expect(p.svg).toContain("data-ve-artboards");
    expect(p.svg).toContain("02 - Artboard 2");
    const goat = find(p.tree, (n) => n.name === "แพะทั้งตัว");
    expect(goat?.type).toBe("group");
    expect(goat?.children?.find((k) => k.name === "หัวแพะ")?.type).toBe("group");
    expect(doc.layers).toEqual(expect.arrayContaining(["ลายแพะ", "ไกด์", "งาน"]));
    expect(p.svg).toMatch(/data-layer="ลายแพะ"[^>]*data-ve-locked="1"/);
    expect(p.svg).toMatch(/data-layer="ไกด์"[^>]*data-ve-hidden="1"/);
    expect(p.svg).toContain(`data-stroke-align="outside"`);
    expect(doc.issues.find((i) => i.code === "ai-regrouped")).toBeUndefined();
  });

  it("โปรแกรมอื่นแก้ต่อท้ายไฟล์ (บันทึกแบบต่อท้าย) = ไม่ใช้สำเนาเก่า เปิดจาก PDF ตามเดิม", async () => {
    const out = await embedEditablePdf(PDF, { v: 1, svg: SCENE });
    const appended = new Uint8Array([...out, ...new TextEncoder().encode("\n1 0 obj\n<<>>\nendobj\nxref\n0 1\nstartxref\n123\n%%EOF\n")]);
    expect(await readEditablePdf(appended)).toBeNull();   // → import.ts เปิดจากภาพใน PDF ตามเดิม (MuPDF · เทสต์ใน node โหลดไม่ได้)
  });

  it("สำเนาเสีย = ไม่ล้ม เปิดจาก PDF ตามเดิม", async () => {
    const out = await embedEditablePdf(PDF, { v: 1, svg: SCENE });
    const s = new TextDecoder("latin1").decode(out).replace(/(%VE-EDITABLE-1\n%)(.{10})/, "$1@@@@@@@@@@");
    const bad = Uint8Array.from(s, (c) => c.charCodeAt(0));
    expect(await readEditablePdf(bad)).toBeNull();
  });
});
