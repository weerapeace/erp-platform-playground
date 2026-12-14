import { describe, expect, it } from "vitest";
import { parseMsgLine, toPlainText, toDiscordText, discordSizePrefix, msgFontOptions, msgFont, isMsgFont, msgFontHref, capNote, channelCan, timeToken, mentionToken, mentionsIn, timeText } from "@/lib/msg-format";

describe("msg-format", () => {
  it("ของเก่ายังเหมือนเดิม (หนา · เส้นคั่น · ไอคอน)", () => {
    expect(toPlainText("**ด่วน** มาก\n---\nจบ")).toBe("ด่วน มาก\n──────────\nจบ");
    expect(toDiscordText("{i:clock} **ด่วน**\n---")).toBe("{i:clock} **ด่วน**\n━━━━━━━━━━━━");
    expect(toPlainText("• {เลขที่} {i:bell}")).toBe("• {เลขที่} {i:bell}");
  });
  it("เครื่องหมายใหม่ → ตัดทิ้งในข้อความธรรมดา", () => {
    expect(toPlainText("*เอียง* __ใต้__ ~~ฆ่า~~ `CT-01` {c:#ff0000}แดง{/c} {h:#fef08a}ไฮ{/h} {z:20}ใหญ่{/z} {l}บาง{/l} {g:#f59e0b-#dc2626}ไล่{/g} {sh}เงา{/sh}"))
      .toBe("เอียง ใต้ ฆ่า CT-01 แดง ไฮ ใหญ่ บาง ไล่ เงา");
  });
  it("Discord: เก็บที่ทำได้ · ตัดที่ทำไม่ได้", () => {
    expect(toDiscordText("*a* __b__ ~~c~~ `d` {c:#ff0000}e{/c} {l}f{/l}")).toBe("*a* __b__ ~~c~~ `d` e f");
    expect(toDiscordText("{z:22}**หัวข้อ**{/z}")).toBe("# **หัวข้อ**");
    expect(toDiscordText("{z:10}ตัวเล็ก{/z}")).toBe("-# ตัวเล็ก");
    expect(toDiscordText("ก่อน {z:22}กลาง{/z}")).toBe("ก่อน กลาง");
  });
  it("ซ้อนกัน + ตัวหนาเอียง", () => {
    expect(toDiscordText("***หนาเอียง***")).toBe("***หนาเอียง***");
    expect(toPlainText("**a {c:#112233}b{/c} c**")).toBe("a b c");
    const n = parseMsgLine("**a *b***");
    expect(n[0]).toMatchObject({ k: "b" });
  });
  it("เปิดไม่ปิด = ตัวอักษรเดิม", () => {
    expect(toPlainText("ราคา 2*3 = 6")).toBe("ราคา 2*3 = 6");
    expect(toPlainText("**ค้าง")).toBe("**ค้าง");
    expect(toPlainText("{c:#ff0000}ค้าง")).toBe("{c:#ff0000}ค้าง");
    expect(toPlainText("{/c} หลง")).toBe("{/c} หลง");
    expect(toPlainText("a * b * c")).toBe("a * b * c");
  });
  it("ขนาด → หัวบรรทัด Discord", () => {
    expect(discordSizePrefix(24)).toBe("# ");
    expect(discordSizePrefix(18)).toBe("## ");
    expect(discordSizePrefix(13)).toBe("");
    expect(discordSizePrefix(10)).toBe("-# ");
  });
  it("ฟอนต์: โมโน + ไทย", () => {
    const o = msgFont("mono:ibm-plex-mono");
    expect(o?.css).toContain("IBM Plex Mono");
    expect(o?.css).toContain("IBM Plex Sans Thai");
    expect(isMsgFont("kanit")).toBe(true);
    expect(isMsgFont("nope")).toBe(false);
    expect(msgFontHref("mono:ibm-plex-mono")).toContain("IBM+Plex+Mono");
    expect(msgFontHref(null)).toBeNull();
    expect(new Set(msgFontOptions().map((x) => x.value)).size).toBe(msgFontOptions().length);
  });
  it("ความสามารถช่องทาง", () => {
    const t = (th: string) => th;
    expect(channelCan("discord", "bold")).toBe(true);
    expect(capNote("discord", "bold", t)).toBeNull();
    expect(capNote("discord", "color", t)).toContain("Discord");
    expect(capNote("line", "bold", t)).toBeNull();
    expect(capNote("line", "code", t)).toContain("LINE");
    expect(capNote("email", "special", t)).toContain("อีเมล");
  });

  it("รอบ 2: ซ่อน · กรอบอ้างอิง · เวลา · แท็กคน", () => {
    const id = "11111111-2222-3333-4444-555555555555";
    const tok = timeToken("2026-12-20");
    expect(tok).toBe("{t:R:1797699600}");
    const txt = `> ||ลับ|| ครบ ${tok} ${mentionToken(id, "สมชาย")}`;
    expect(toDiscordText(txt)).toBe("> ||ลับ|| ครบ <t:1797699600:R> @สมชาย");
    expect(toDiscordText(txt, (_i, n) => "<@99>" + n)).toContain("<@99>สมชาย");
    const plain = toPlainText(txt);
    expect(plain.startsWith("│ ลับ ครบ ")).toBe(true);
    expect(plain.endsWith("@สมชาย")).toBe(true);
    expect(mentionsIn(txt)).toEqual([id]);
    expect(timeText(1000, "R", 1000 + 2 * 86400e3)).toBe("2 วันที่แล้ว");
    expect(timeText(1000 + 3 * 3600, "R", 1000e3)).toBe("อีก 3 ชม.");
    expect(timeToken("ไม่ใช่วันที่")).toBeNull();
    // spoiler ไม่ปิด = ตัวอักษรเดิม
    expect(toPlainText("a || b")).toBe("a || b");
  });
});
