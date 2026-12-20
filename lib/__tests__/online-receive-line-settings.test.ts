import { describe, it, expect } from "vitest";
import { ORL_DEFAULTS, cleanOrlSettings, validateOrlSettings, diffOrlSettings, fillMsg, orlOpenAt, orlHoursLabel, orlOffHoursText, orlLinkMinutes } from "@/lib/online-receive-line-settings";
import { parseReceiveText, parseQtyOnly, splitPrefixes, isUndoText, analyzeText, type LineCandidate } from "@/lib/online-receive-line";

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
    expect(validateOrlSettings({ ...ORL_DEFAULTS, require_trigger: true, triggers: [], mention_trigger: false }).length).toBe(1);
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
    expect(parseReceiveText("TTM131 ส่ง 7", { ...ORL_DEFAULTS, bare_number: false })).toBeNull();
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

describe("เลขโดด ๆ = จำนวน + ตอบแค่จำนวน (เจ้าของขอ 2026-12-19)", () => {
  it("“WK44 30” / “ทดลอง รับงาน wk44 30” = 30", () => {
    expect(parseReceiveText("WK44 30")).toMatchObject({ good: 30, tokens: ["wk44"] });
    expect(parseReceiveText("รับงาน wk44 30")?.good).toBe(30);
    expect(parseReceiveText("TTM 131 ดำ 12")).toMatchObject({ good: 12, tokens: ["ttm131", "ดำ"] });
    expect(parseReceiveText("TTM131-04 30")?.good).toBe(30);
  });
  it("ไม่มีรหัส / ปิดค่าตั้ง = ไม่เดา", () => {
    expect(parseReceiveText("กินข้าว 30")).toBeNull();
    expect(parseReceiveText("WK44 30", { ...ORL_DEFAULTS, bare_number: false })).toBeNull();
    expect(parseReceiveText("WK44")).toBeNull();
  });
  it("ตอบแค่จำนวน", () => {
    expect(parseQtyOnly("30")).toEqual({ good: 30, bad: [] });
    expect(parseQtyOnly("30 ใบ ค่ะ")).toEqual({ good: 30, bad: [] });
    expect(parseQtyOnly("เข้า 29 เสีย 1 ด้ายหลุด")).toMatchObject({ good: 29, bad: [{ qty: 1 }] });
    expect(parseQtyOnly("WK44 30")).toBeNull();
    expect(parseQtyOnly("0")).toBeNull();
  });
  it("ข้อความบอทเป็นผู้หญิง", () => {
    expect(ORL_DEFAULTS.msgs.pick_guess).toContain("คะ?");
    expect(JSON.stringify(ORL_DEFAULTS.msgs)).not.toContain("ครับ");
  });
});

describe("คำทดลองไว้ท้าย", () => {
  it("“Wk44 30 ทดลอง” = ทดลอง + 30", () => {
    const r = splitPrefixes("Wk44 30 ทดลอง", ORL_DEFAULTS);
    expect(r).toMatchObject({ trial: true, text: "Wk44 30" });
    expect(parseReceiveText(r.text)?.good).toBe(30);
    expect(splitPrefixes("ผ้าทดลอง", ORL_DEFAULTS).trial).toBe(false);
  });
});

describe("แท็กบอท = คำเรียก", () => {
  const cands = [cand("WK44", 40)];
  it("บังคับคำเรียก + แท็กบอท → อ่านได้ · ปิดแท็ก → เงียบ", () => {
    const on = { ...ORL_DEFAULTS, require_trigger: true };
    expect(analyzeText("@ลูก้า WK44 30", on, cands).lines.some((l) => l.th.startsWith("เจอ WK44"))).toBe(true);
    expect(analyzeText("@ลูก้า WK44 30", { ...on, mention_trigger: false }, cands).reply).toBeNull();
    expect(validateOrlSettings({ ...on, triggers: [] })).toEqual([]);
    expect(validateOrlSettings({ ...on, triggers: [], mention_trigger: false }).length).toBe(1);
  });
});

describe("ลิงก์หน้าเล็ก (flow)", () => {
  it("ค่าเริ่ม = link · chat ได้ · ค่าแปลกกลับเป็น link", async () => {
    const { ORL_DEFAULTS, cleanOrlSettings } = await import("@/lib/online-receive-line-settings");
    expect(ORL_DEFAULTS.flow).toBe("link");
    expect(cleanOrlSettings({ flow: "chat" }).flow).toBe("chat");
    expect(cleanOrlSettings({ flow: "x" }).flow).toBe("link");
  });
  it("การ์ดจัดการ: ปุ่มเดียวเปิดลิงก์ + บอกจำนวน", async () => {
    const { linkCardMessage } = await import("@/lib/online-receive-line");
    const c = { mo_id: "m1", mo_no: "MO-1", code: "WK44", name: "กระเป๋า", waiting: 40, image_key: null };
    const m = linkCardMessage("https://liff.line.me/x?orl=s1", [c], { good: 30, bad: [] }, null, false) as { altText: string };
    const j = JSON.stringify(m);
    expect(j).toContain("https://liff.line.me/x?orl=s1");
    expect(j).toContain("จัดการ ›");
    expect(j).toContain("รับเข้า 30");
    expect(m.altText).toContain("WK44");
    const two = JSON.stringify(linkCardMessage("u", [c, { ...c, mo_id: "m2", code: "WK45" }], { good: 0, bad: [] }, null, true));
    expect(two).toContain("เลือกในหน้าจัดการ (2 ตัว)");
    expect(two).toContain("ยังไม่ใส่จำนวน");
  });
});

describe("⏰ หมวดเวลา", () => {
  // เวลาไทย → ms (UTC+7)
  const bkk = (iso: string) => Date.parse(`${iso}+07:00`);
  const H = { ...ORL_DEFAULTS, hours_on: true, hours_from: "08:00", hours_to: "18:00", hours_days: [1, 2, 3, 4, 5, 6], holidays: [] as string[] };
  it("ค่าเริ่ม: ไม่จำกัดเวลา = เปิดตลอด · ค่าเสีย = ค่าเริ่ม", () => {
    expect(orlOpenAt(ORL_DEFAULTS, bkk("2026-12-20T03:00:00"))).toBe(true);
    const s = cleanOrlSettings({ hours_from: "25:00", hours_days: [9, 1, 1, "3"], holidays: ["2026-04-13", "x"], recent_days: 500, link_minutes: 1, off_mode: "hold" });
    expect(s.hours_from).toBe("08:00");
    expect(s.hours_days).toEqual([1, 3]);
    expect(s.holidays).toEqual(["2026-04-13"]);
    expect(s.recent_days).toBe(90);
    expect(s.link_minutes).toBe(10);
    expect(s.off_mode).toBe("reply");
  });
  it("ในเวลา / นอกเวลา / วันอาทิตย์ / วันหยุดพิเศษ", () => {
    expect(orlOpenAt(H, bkk("2026-12-21T09:00:00"))).toBe(true);    // จันทร์
    expect(orlOpenAt(H, bkk("2026-12-21T18:00:00"))).toBe(false);   // ถึงเวลาเลิกพอดี = ปิด
    expect(orlOpenAt(H, bkk("2026-12-21T07:59:00"))).toBe(false);
    expect(orlOpenAt(H, bkk("2026-12-20T10:00:00"))).toBe(false);   // อาทิตย์
    expect(orlOpenAt({ ...H, holidays: ["2026-12-21"] }, bkk("2026-12-21T10:00:00"))).toBe(false);
  });
  it("ข้ามเที่ยงคืน นับวันตามวันที่เริ่มกะ", () => {
    const N = { ...H, hours_from: "20:00", hours_to: "02:00", hours_days: [6] };   // คืนวันเสาร์
    expect(orlOpenAt(N, bkk("2026-12-19T21:00:00"))).toBe(true);    // เสาร์ 21:00
    expect(orlOpenAt(N, bkk("2026-12-20T01:00:00"))).toBe(true);    // ตี 1 ของอาทิตย์ = กะเสาร์
    expect(orlOpenAt(N, bkk("2026-12-20T21:00:00"))).toBe(false);   // อาทิตย์ 21:00
  });
  it("ป้ายเวลา + ข้อความนอกเวลา (อังกฤษต่อท้ายเมื่อใส่)", () => {
    expect(orlHoursLabel(H)).toBe("จ–ส 08:00–18:00");
    expect(orlHoursLabel({ ...H, hours_days: [0, 1, 2, 3, 4, 5, 6] }, "en")).toBe("Every day 08:00–18:00");
    expect(orlHoursLabel({ ...H, hours_days: [1, 3] })).toBe("จ พ 08:00–18:00");
    expect(orlOffHoursText(H)).toContain("จ–ส 08:00–18:00");
    expect(orlOffHoursText(H).includes("\n")).toBe(false);
    const en = { ...H, msgs: { ...H.msgs, off_hours_en: "Closed now ({เวลา})" } };
    expect(orlOffHoursText(en).split("\n")[1]).toBe("Closed now (Mon–Sat 08:00–18:00)");
    expect(cleanOrlSettings({ msgs: { off_hours_en: "" } }).msgs.off_hours_en).toBe("");
  });
  it("ลิงก์ไม่สั้นกว่าเวลายกเลิก · เตือนเลือกวันไม่ครบ", () => {
    expect(orlLinkMinutes({ link_minutes: 30, undo_minutes: 60 })).toBe(60);
    expect(validateOrlSettings({ ...H, hours_days: [] }).length).toBe(1);
    expect(validateOrlSettings({ ...H, hours_to: "08:00" }).length).toBe(1);
  });
});
