import { describe, expect, it } from "vitest";
import { lineCard, lineSize, msgToFlex } from "@/lib/line-flex-msg";
import { toEmailHtml } from "@/lib/msg-format";

describe("การ์ด LINE (รอบ 5)", () => {
  it("แต่ง: หนา/เอียง/สี/ขนาด → span", () => {
    const [line] = msgToFlex("**ด่วน** {c:#dc2626}แดง{/c} {z:24}ใหญ่{/z}") as { contents: Record<string, unknown>[] }[];
    expect(line.contents[0]).toMatchObject({ text: "ด่วน", weight: "bold" });
    expect(line.contents.find((s) => s.text === "แดง")).toMatchObject({ color: "#dc2626" });
    expect(line.contents.find((s) => s.text === "ใหญ่")).toMatchObject({ size: "xxl" });
    expect(lineSize(12)).toBe("sm");
  });
  it("การ์ด: altText · ปุ่มเปิด (https เท่านั้น) · ปุ่มคัดลอก · รูปเล็กข้าง", () => {
    const m = lineCard({ title: "PR-1 รออนุมัติ", body: "ยอด 500", alt: "PR-1 รออนุมัติ · ยอด 500", color: "#2563eb", link: "https://x.test/pr/1", copy: "PR-1", images: ["https://x.test/a.jpg", "http://bad"], t: { open: "เปิดเอกสาร", copy: "คัดลอก" } });
    expect(m.type).toBe("flex");
    expect(m.altText).toBe("PR-1 รออนุมัติ · ยอด 500");
    const s = JSON.stringify(m);
    expect(s).toContain('"clipboardText":"PR-1"');
    expect(s).toContain('"uri":"https://x.test/pr/1"');
    expect(s).not.toContain("http://bad");
    expect(lineCard({ title: "a", body: "b", alt: "", color: "#000", link: "/rel", t: { open: "o", copy: "c" } }).contents).not.toHaveProperty("footer");
  });
});

describe("อีเมล (รอบ 5)", () => {
  it("escape ทุกตัว + แต่งได้", () => {
    const h = toEmailHtml("**<b>x</b>** {c:#dc2626}แดง{/c}\n> อ้างอิง");
    expect(h).toContain("<b>&lt;b&gt;x&lt;/b&gt;</b>");
    expect(h).toContain('color:#dc2626');
    expect(h).toContain("border-left:4px");
  });
});
