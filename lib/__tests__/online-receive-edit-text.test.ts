import { describe, expect, it } from "vitest";
import { parseEditText, findCandidates, type LineCandidate } from "@/lib/online-receive-line";
import { ORL_DEFAULTS, cleanOrlSettings, orlEditUntil, orlEditWithin } from "@/lib/online-receive-line-settings";

const C = (code: string, name: string, mo: string, waiting = 50): LineCandidate => ({ mo_id: mo, mo_no: mo, code, name, waiting, image_key: null });

describe("แก้รายการรับของ: คำพิมพ์ในกลุ่ม", () => {
  it("แก้ รหัส จำนวน", () => {
    expect(parseEditText("แก้ WK44 25")).toEqual({ kind: "set", code: "WK44", qty: 25 });
    expect(parseEditText("แก้ WK44 เป็น 25 ชิ้น")).toEqual({ kind: "set", code: "WK44", qty: 25 });
    expect(parseEditText("แก้ไข TTM131 ดำ 40")).toEqual({ kind: "set", code: "TTM131 ดำ", qty: 40 });
  });
  it("แก้ จำนวน (ใบล่าสุด)", () => {
    expect(parseEditText("แก้ 25")).toEqual({ kind: "set", code: null, qty: 25 });
  });
  it("คุยทั่วไปที่มีคำว่าแก้ ไม่นับ", () => {
    expect(parseEditText("แก้งานให้หน่อย")).toBeNull();
    expect(parseEditText("แก้ไขแล้วนะ")).toBeNull();
    expect(parseEditText("แก้ WK44")).toBeNull();
    expect(parseEditText("แก้ WK44 0")).toBeNull();
  });
  it("ย้าย รหัสเดิม รหัสที่ถูก", () => {
    expect(parseEditText("ย้าย WK44 WK45")).toEqual({ kind: "move", code: "WK44", to: "WK45" });
    expect(parseEditText("ย้าย WK44 → WK45 ดำ")).toEqual({ kind: "move", code: "WK44", to: "WK45 ดำ" });
    expect(parseEditText("เปลี่ยนรหัส WK45")).toEqual({ kind: "move", code: null, to: "WK45" });
  });
  it("ปิดคำแก้ได้ในค่าตั้ง", () => {
    expect(parseEditText("แก้ WK44 25", { ...ORL_DEFAULTS, edit_words: [] })).toBeNull();
  });
});

describe("ค้นรหัสที่ถูก (เปลี่ยนรหัส)", () => {
  const pool = [C("WK44", "กระเป๋าครีม", "MO-1"), C("WK45", "กระเป๋าดำ", "MO-2"), C("TTM131", "ดำ", "MO-3")];
  it("เจอตรง", () => {
    const r = findCandidates("WK45", pool);
    expect(r.list[0].code).toBe("WK45"); expect(r.confident).toBe(true);
  });
  it("พิมพ์ผิดเล็กน้อย = เดาตัวใกล้", () => {
    const r = findCandidates("WK46", pool);
    expect(r.confident).toBe(false); expect(r.list.map((x) => x.code)).toContain("WK45");
  });
  it("ว่าง = ไม่มี", () => { expect(findCandidates("  ", pool).list).toEqual([]); });
});

describe("เวลาที่แก้ได้", () => {
  it("ทั้งวัน = ถึงเที่ยงคืนเวลาไทย", () => {
    const until = orlEditUntil("2026-12-20T03:00:00Z", { edit_scope: "day", undo_minutes: 10 });   // 10:00 ไทย
    expect(new Date(until).toISOString()).toBe("2026-12-20T16:59:59.999Z");
    const late = orlEditUntil("2026-12-20T18:00:00Z", { edit_scope: "day", undo_minutes: 10 });  // 01:00 ไทยวันที่ 21
    expect(new Date(late).toISOString()).toBe("2026-12-21T16:59:59.999Z");
  });
  it("ตามนาที", () => {
    expect(orlEditUntil("2026-12-20T03:00:00Z", { edit_scope: "minutes", undo_minutes: 10 })).toBe(Date.parse("2026-12-20T03:10:00Z"));
    expect(orlEditWithin({ edit_scope: "minutes", undo_minutes: 10 })).toContain("10 นาที");
  });
  it("ค่าตั้งเก่า: ข้อความยกเลิกแบบเดิมเป๊ะ → ใช้แบบใหม่ · แก้เอง = เก็บไว้", () => {
    const old = cleanOrlSettings({ msgs: { undo_hint: "พิมพ์ \"ยกเลิก\" ภายใน {นาที} นาทีเพื่อย้อน · {ลิงก์}" } });
    expect(old.msgs.undo_hint).toBe(ORL_DEFAULTS.msgs.undo_hint);
    expect(cleanOrlSettings({ msgs: { undo_hint: "ของฉันเอง" } }).msgs.undo_hint).toBe("ของฉันเอง");
    expect(cleanOrlSettings({}).edit_scope).toBe("day");
    expect(cleanOrlSettings({ edit_scope: "minutes" }).edit_scope).toBe("minutes");
  });
});
