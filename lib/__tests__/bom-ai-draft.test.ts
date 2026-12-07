import { describe, expect, it } from "vitest";
import { CONFIRM_BELOW, confirmReasons, isReservedFreeTextKind, matchAlias, needsConfirm, parseAliasNote, parseDraft } from "@/lib/bom-ai-draft";

describe("parseDraft — พิมพ์สั่ง", () => {
  it("รับข้อเพิ่ม/เปลี่ยน/ลบ + สูตรฐาน และทิ้ง target_index ที่ไม่มีจริง", () => {
    const d = parseDraft({
      summary: "เปลี่ยนซิป เพิ่มหนัง ลบกุ้น", base_sku: "CTL110-01",
      ops: [
        { action: "change", target_index: 2, raw: "เปลี่ยนซิปเป็น 30", name: "ซิป 30", keywords: ["ซิป", "30"], qty: 1, uom: "เส้น" },
        { action: "add", target_index: null, raw: "เพิ่มหนังครีม .12", name: "หนังครีม", keywords: ["หนัง", "ครีม"], qty: "0.12", uom: "ตร.ม." },
        { action: "remove", target_index: 99, raw: "เอากุ้นออก", name: "กุ้น" },
      ],
    }, 5, "chat");
    expect(d.base_sku).toBe("CTL110-01");
    expect(d.ops).toHaveLength(3);
    expect(d.ops[0]).toMatchObject({ action: "change", target_index: 2, confidence: 1 });
    expect(d.ops[1].qty).toBe(0.12);
    // ลบ แต่ชี้บรรทัดที่ไม่มี → ไม่รู้ว่าบรรทัดไหน = ต้องให้คนเลือก
    expect(d.ops[2].target_index).toBeNull();
    expect(d.ops[2].unclear).toContain("name");
    expect(d.ops[2].confidence).toBeLessThan(CONFIRM_BELOW);
  });

  it("ไม่เดาจำนวน: qty ติดลบ/ผิดรูป = null + ติดธง", () => {
    const d = parseDraft({ ops: [{ action: "add", name: "ผ้า", qty: -3 }] }, 0, "chat");
    expect(d.ops[0].qty).toBeNull();
    expect(d.ops[0].unclear).toContain("qty");
  });

  it("base_sku ตัดอักขระแปลก", () => {
    expect(parseDraft({ base_sku: "AB'; drop", ops: [] }, 0, "chat").base_sku).toBe("ABdrop");
  });
});

describe("parseDraft — รูปโน้ต", () => {
  it("ทุกข้อเป็น add · ความมั่นใจ 0–100 แปลงเป็น 0–1 · unclear ดึงความมั่นใจลง", () => {
    const d = parseDraft({ base_sku: "X", ops: [
      { action: "remove", target_index: 0, raw: "ซิป #5 30ซม 1 เส้น", name: "ซิป #5 30ซม", qty: 1, uom: "เส้น", confidence: 94 },
      { raw: "กุ้น 3.5 ห?", name: "กุ้น", qty: 3.5, uom: null, confidence: 0.9, unclear: ["uom", "bogus"] },
    ] }, 3, "note");
    expect(d.base_sku).toBeNull();
    expect(d.ops[0]).toMatchObject({ action: "add", target_index: null, confidence: 0.94 });
    expect(d.ops[1].unclear).toEqual(["uom"]);
    expect(d.ops[1].confidence).toBeLessThan(CONFIRM_BELOW);
  });
});

describe("กติกายืนยัน", () => {
  it("ต้องยืนยันเมื่อความมั่นใจต่ำ / อ่านไม่ชัด / วัตถุดิบไม่มีรูป", () => {
    expect(needsConfirm({ confidence: 0.95, unclear: [] }, { image_key: "a.jpg" })).toBe(false);
    expect(needsConfirm({ confidence: 0.6, unclear: [] }, { image_key: "a.jpg" })).toBe(true);
    expect(needsConfirm({ confidence: 0.95, unclear: ["qty"] })).toBe(true);
    expect(needsConfirm({ confidence: 0.95, unclear: [] }, { image_key: null })).toBe(true);
    expect(confirmReasons({ confidence: 0.95, unclear: ["uom"] }, { image_key: null })).toEqual(["หน่วยอ่านไม่ชัด", "วัตถุดิบนี้ไม่มีรูปให้เทียบ"]);
  });
});

describe("คำเรียกช่าง", () => {
  const A = (name: string, sku: string, status: "approved" | "pending" = "approved") => ({ name, note: { sku_id: sku, sku, sku_name: "", status } });
  it("ตรงทั้งคำก่อน แล้วคำที่ยาวสุดที่อยู่ในข้อความ · ข้ามคำที่ยังรออนุมัติ", () => {
    const list = [A("ซิป", "Z1"), A("ซิป 30", "Z30"), A("กุ้น", "K1", "pending")];
    expect(matchAlias("ซิป30", list)?.note.sku).toBe("Z30");
    expect(matchAlias("ซิป #5 30ซม", list)?.note.sku).toBe("Z1");
    expect(matchAlias("กุ้น", list)).toBeNull();
  });
  it("note ต้องเป็น JSON ที่มี sku_id/sku", () => {
    expect(parseAliasNote('{"sku_id":"u","sku":"A","status":"approved"}')?.status).toBe("approved");
    expect(parseAliasNote("ข้อความธรรมดา")).toBeNull();
  });
  it("kind ที่จองไว้", () => {
    expect(isReservedFreeTextKind("bom_alias")).toBe(true);
    expect(isReservedFreeTextKind("bom_material")).toBe(false);
  });
});
