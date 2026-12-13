import { describe, it, expect } from "vitest";
import { MSG_ICON_SETS, MSG_STARTER_ICONS, iconEmoji, isMsgIcon, iconsIn, iconsToEmoji, plainChannelText, stripMarks, discordMarks, searchMsgIcons } from "@/lib/msg-icons";
import { EV_DOCS, EV_DOC_KEYS, defaultBody, defaultTitle, fieldIcon, type EvChannel } from "@/lib/doc-events";

describe("msg-icons (ไอคอนในข้อความแจ้งเตือน)", () => {
  it("ชุดเริ่มต้น ~60 ตัว · ทุกตัวมีในคลังกลาง + มีอีโมจิคู่ (LINE/อีเมล)", () => {
    expect(MSG_STARTER_ICONS.length).toBeGreaterThanOrEqual(55);
    expect(MSG_ICON_SETS.map((s) => s.key)).toEqual(["doc", "status", "money", "people", "time", "goods", "general"]);
    for (const k of MSG_STARTER_ICONS) {
      expect(isMsgIcon(k), k).toBe(true);
      expect(iconEmoji(k), k).not.toBe("");
    }
  });
  it("แปลงไอคอนเป็นอีโมจิ · ไม่รู้จัก = ตัดทิ้ง · ไม่ทิ้งช่องว่างหัวบรรทัด", () => {
    expect(iconsToEmoji("{i:coin} 1,200 บาท")).toBe("🪙 1,200 บาท");
    expect(iconsToEmoji("{i:nope-x} ลูกค้า")).toBe("ลูกค้า");
    expect(iconsIn("{i:coin} {i:coin} {i:clock} {i:nope-x}")).toEqual(["coin", "clock"]);
  });
  it("จัดข้อความ: ตัวหนา/เส้นคั่น ตัดออกสำหรับช่องทางอื่น · Discord ใช้เส้นตัวอักษร", () => {
    expect(stripMarks("**ด่วน** มาก\n---\nจบ")).toBe("ด่วน มาก\n──────────\nจบ");
    expect(discordMarks("a\n---\nb")).toBe("a\n━━━━━━━━━━━━\nb");
    expect(plainChannelText("**{i:user-star} ร้านสมใจ**")).toBe("👤 ร้านสมใจ");
  });
  it("ค้นทั้งคลัง (ไทย/อังกฤษ)", () => {
    expect(searchMsgIcons("truck")).toContain("truck");
    expect(searchMsgIcons("").length).toBeGreaterThan(40);
  });
});

describe("ข้อความเริ่มต้นมีไอคอนหัวบรรทัด (ข้อ C)", () => {
  it("ใบเสนอราคา: ลูกค้า · ยอด · กำหนด · สถานะ", () => {
    const b = defaultBody({ doc: "qt", kind: "status" }, "discord");
    expect(b.split("\n")).toEqual(["{i:user-star} {ลูกค้า}", "{i:coin} {ยอดรวม} บาท", "{i:clock} ยืนราคาถึง {ยืนราคาถึง}", "{i:arrows-exchange} {สถานะเดิม} → {สถานะใหม่}"]);
    expect(b).not.toContain("{ลิงก์}");                       // Discord มีปุ่มเปิดเอกสารแทน
    expect(defaultBody({ doc: "qt", kind: "create" }, "line")).toContain("{i:link} {ลิงก์}");
  });
  it("ทุกชนิดเอกสาร/ช่องทาง: ทุกบรรทัดขึ้นต้นด้วยไอคอนที่มีจริง · ทีวี = บรรทัดเดียว", () => {
    for (const doc of EV_DOC_KEYS) for (const ch of ["app", "line", "email", "discord", "tv"] as EvChannel[]) {
      const b = defaultBody({ doc, kind: "create" }, ch);
      if (ch === "tv") expect(b.includes("\n")).toBe(false);
      for (const line of b.split(ch === "tv" ? " · " : "\n")) {
        const m = /^\{i:([a-z0-9-]+)\}/.exec(line);
        expect(m, `${doc}/${ch}: ${line}`).not.toBeNull();
        expect(isMsgIcon(m![1]), m![1]).toBe(true);
      }
      expect(defaultTitle({ doc, kind: "create" })).toContain("{เลขที่}");
    }
  });
  it("fieldIcon ทุกช่องของทุกเอกสารเป็นไอคอนที่มีจริง", () => {
    for (const doc of EV_DOC_KEYS) for (const [c, f] of Object.entries(EV_DOCS[doc].fields)) expect(isMsgIcon(fieldIcon(c, f)), `${doc}.${c}`).toBe(true);
  });
});
