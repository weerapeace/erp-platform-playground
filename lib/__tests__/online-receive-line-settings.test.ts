import { describe, it, expect } from "vitest";
import { ORL_DEFAULTS, cleanOrlSettings, validateOrlSettings, diffOrlSettings, fillMsg } from "@/lib/online-receive-line-settings";
import { parseReceiveText, splitPrefixes, isUndoText, analyzeText, type LineCandidate } from "@/lib/online-receive-line";

const cand = (code: string, waiting: number, extra: Partial<LineCandidate> = {}): LineCandidate =>
  ({ mo_id: code, mo_no: `MO-2026-${code}`, code, name: `${code} สีดำ`, waiting, image: null, ...extra } as LineCandidate);

describe("ค่าตั้งบอทไลน์รับของ", () => {
  it("ค่าเสีย/หาย = ค่าเริ่มต้น · ตัดซ้ำ/ช่องว่าง · จำกัดตัวเลข", () => {
    const s = cleanOrlSettings({ good_words: [" เข้า ", "เข้า", ""], suggest_max: 99, undo_minutes: "abc", msgs: { no_qty: "  " } });
    expect(s.good_words).toEqual(["เข้า"]);
    expect(s.suggest_max).toBe(10);
    expect(s.undo_minutes).toBe(ORL_DEFAULTS.undo_minutes);
    expect(s.msgs.no_qty).toBe(ORL_DEFAULTS.msgs.no_qty);
    expect(cleanOrlSettings(null)).toEqual(ORL_DEFAULTS);
  });
  it("เตือนเมื่อบังคับคำเรียกแต่ไม่มีคำ", () => {
    expect(validateOrlSettings(ORL_DEFAULTS)).toEqual([]);
    expect(validateOrlSettings({ ...ORL_DEFAULTS, require_trigger: true, triggers: [] }).length).toBe(1);
  });
  it("diff บอกช่องที่เปลี่ยน + ข้อความ", () => {
    const d = diffOrlSettings(ORL_DEFAULTS, { ...ORL_DEFAULTS, ask_sale: false, msgs: { ...ORL_DEFAULTS.msgs, undone: "x" } });
    expect(d.map((x) => x.field)).toEqual(["ask_sale", "msgs.undone"]);
  });
  it("เติมตัวแปร", () => { expect(fillMsg("{รหัส} +{ดี} {ไม่มี}", { รหัส: "TTM131", ดี: 5 })).toBe("TTM131 +5 "); });

  it("คำของดี/หน่วยที่เพิ่มเอง อ่านได้", () => {
    const s = { ...ORL_DEFAULTS, good_words: [...ORL_DEFAULTS.good_words, "ส่ง"], units: [...ORL_DEFAULTS.units, "โหล"] };
    expect(parseReceiveText("TTM131 ส่ง 7", s)?.good).toBe(7);
    expect(parseReceiveText("TTM131 3 โหล", s)?.good).toBe(3);
    expect(parseReceiveText("TTM131 ส่ง 7")).toBeNull();
  });
  it("คำเรียก: บังคับแล้วไม่ขึ้นต้น = ไม่ผ่าน · ทดลองสลับลำดับได้", () => {
    const s = { ...ORL_DEFAULTS, require_trigger: true };
    expect(splitPrefixes("TTM131 เข้า 5", s).triggered).toBe(false);
    expect(splitPrefixes("รับ TTM131 เข้า 5", s)).toMatchObject({ triggered: true, trial: false, text: "TTM131 เข้า 5" });
    expect(splitPrefixes("ทดลอง รับ TTM131 เข้า 5", s)).toMatchObject({ triggered: true, trial: true, text: "TTM131 เข้า 5" });
    expect(splitPrefixes("รับงาน TTM131 5 ใบ", s).triggered).toBe(false);   // "รับงาน" ไม่ใช่ "รับ" + เว้นวรรค
    expect(splitPrefixes("TTM131 เข้า 5", ORL_DEFAULTS).triggered).toBe(true);
  });
  it("คำยกเลิกแก้ได้", () => {
    expect(isUndoText("ถอย", { undo_words: ["ถอย"] })).toBe(true);
    expect(isUndoText("ยกเลิก", { undo_words: ["ถอย"] })).toBe(false);
  });
  it("ลองพิมพ์: เจอ / เกิน / รหัสผิด / ไม่มีคำเรียก", () => {
    const cands = [cand("TTM131", 50), cand("TTM133", 20)];
    expect(analyzeText("TTM131 ดำ เข้า 10", ORL_DEFAULTS, cands).lines.some((l) => l.th.startsWith("เจอ TTM131"))).toBe(true);
    expect(analyzeText("TTM131 ดำ เข้า 80", ORL_DEFAULTS, cands).reply).toContain("แค่ 50");
    expect(analyzeText("TTM132 เข้า 5", ORL_DEFAULTS, cands).lines.some((l) => l.tone === "warn")).toBe(true);
    const r = analyzeText("TTM131 เข้า 5", { ...ORL_DEFAULTS, require_trigger: true }, cands);
    expect(r.reply).toBeNull();
    expect(r.lines[0].tone).toBe("stop");
  });
});
