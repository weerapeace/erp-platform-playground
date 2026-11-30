import { describe, expect, it } from "vitest";
import { classifySaveLabel, decideSave, normalizeButtonLabel } from "@/lib/save-shortcut";

const h = (name: string, depth: number, on = true) => ({ name, depth, enabled: () => on });
const b = (label: string, disabled = false) => ({ label, disabled });

describe("ชื่อปุ่มบันทึก", () => {
  it("รู้จักปุ่มบันทึก ไม่สนไอคอน/คีย์ลัดห้อยท้าย", () => {
    expect(classifySaveLabel("บันทึก")).toBe("save");
    expect(classifySaveLabel("  💾 บันทึก ")).toBe("save");
    expect(classifySaveLabel("บันทึก (Ctrl+S)")).toBe("save");
    expect(classifySaveLabel("บันทึกการเปลี่ยนแปลง")).toBe("save");
    expect(classifySaveLabel("Save")).toBe("save");
    expect(normalizeButtonLabel("Save   Changes")).toBe("save changes");
  });
  it("ไม่นับปุ่มที่ทำอย่างอื่น", () => {
    expect(classifySaveLabel("บันทึกและส่ง")).toBeNull();
    expect(classifySaveLabel("บันทึกทั้งหมด (3)")).toBeNull();
    expect(classifySaveLabel("บันทึกแล้ว")).toBeNull();
    expect(classifySaveLabel("ยกเลิก")).toBeNull();
    expect(classifySaveLabel("")).toBeNull();
  });
  it("กำลังบันทึก = busy", () => {
    expect(classifySaveLabel("กำลังบันทึก…")).toBe("busy");
    expect(classifySaveLabel("Saving...")).toBe("busy");
  });
});

describe("decideSave — Ctrl+S บันทึกอะไร", () => {
  it("ไม่มีอะไรเลย → ปล่อยเบราว์เซอร์", () => {
    expect(decideSave({ handlers: [], popupDepth: 0, popupButtons: [] }).kind).toBe("none");
  });
  it("ตัวบนสุดที่กดได้ (ข้ามตัวที่ยังไม่มีอะไรให้บันทึก)", () => {
    const d = decideSave({ handlers: [h("page", 0), h("form", 0, false)], popupDepth: 0, popupButtons: [] });
    expect(d).toMatchObject({ kind: "handler", handler: { name: "page" } });
  });
  it("มีตัวบันทึกแต่ไม่มีตัวไหนกดได้ → แจ้งยังไม่มีอะไรให้บันทึก", () => {
    expect(decideSave({ handlers: [h("page", 0, false)], popupDepth: 0, popupButtons: [] }).kind).toBe("nothing");
  });
  it("ป๊อปเก่าเปิดทับหน้า → กดปุ่มบันทึกในป๊อป ไม่บันทึกหน้าข้างล่าง", () => {
    const save = b("บันทึก");
    const d = decideSave({ handlers: [h("page", 0)], popupDepth: 1, popupButtons: [b("ยกเลิก"), save] });
    expect(d).toEqual({ kind: "button", button: save });
  });
  it("ป๊อปที่ลงทะเบียนเอง (SaveButton/ERPForm ในป๊อป) → ใช้ตัวที่ลงทะเบียน", () => {
    const d = decideSave({ handlers: [h("page", 0), h("popup-form", 1)], popupDepth: 1, popupButtons: [b("บันทึก")] });
    expect(d).toMatchObject({ kind: "handler", handler: { name: "popup-form" } });
  });
  it("ป๊อปซ้อน 2 ชั้น: ชั้นบนไม่ลงทะเบียน → ปุ่มของชั้นบน", () => {
    const top = b("บันทึก");
    const d = decideSave({ handlers: [h("popup1-form", 1)], popupDepth: 2, popupButtons: [top] });
    expect(d).toEqual({ kind: "button", button: top });
  });
  it("ปุ่มบันทึกกดไม่ได้ → ยังไม่มีอะไรให้บันทึก", () => {
    expect(decideSave({ handlers: [h("page", 0)], popupDepth: 1, popupButtons: [b("บันทึก", true)] }).kind).toBe("nothing");
  });
  it("ป๊อปมีปุ่มบันทึก 2 ปุ่ม → ไม่กดเอง", () => {
    expect(decideSave({ handlers: [], popupDepth: 1, popupButtons: [b("บันทึก"), b("Save")] }).kind).toBe("ambiguous");
  });
  it("กำลังบันทึกอยู่ → ไม่ทำอะไร", () => {
    expect(decideSave({ handlers: [], popupDepth: 1, popupButtons: [b("กำลังบันทึก…", true)] }).kind).toBe("busy");
  });
  it("ป๊อปไม่มีปุ่มบันทึก (ป๊อปดูรูป) → บันทึกหน้าข้างล่างตามเดิม", () => {
    const d = decideSave({ handlers: [h("page", 0)], popupDepth: 1, popupButtons: [b("ปิด")] });
    expect(d).toMatchObject({ kind: "handler", handler: { name: "page" } });
  });
  it("ป๊อปไม่มีปุ่มบันทึก และหน้าไม่มีตัวบันทึก → ปล่อยเบราว์เซอร์", () => {
    expect(decideSave({ handlers: [], popupDepth: 1, popupButtons: [b("ปิด")] }).kind).toBe("none");
  });
});
