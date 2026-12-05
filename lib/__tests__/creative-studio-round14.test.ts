import { describe, expect, it } from "vitest";
import { STUDIO_READ_KEY, normalizeResult } from "@/lib/creative-studio-refs";
import { elementBatchPrompt, elementHint, elementZones, parseReadPaste, readPastePrompt, readSummary } from "@/lib/creative-studio-read-paste";
import { promptButton } from "@/lib/ai-prompt-mode";

const FONTS = ["Kanit", "Prompt", "Playfair Display"];

describe("Creative Studio round 14 — read via ChatGPT", () => {
  it("prompt lists our fonts, asks for art + one json block, and admin wrap works", () => {
    const p = readPastePrompt(FONTS);
    expect(p).toContain("Kanit, Prompt, Playfair Display");
    expect(p).toContain("\"art\"");
    expect(p).toContain("```json");
    expect(readPastePrompt(FONTS, "ก่อน\n{{prompt}}\nหลัง").startsWith("ก่อน")).toBe(true);
  });

  it("parses a fenced ChatGPT reply, snaps fonts, keeps art only on decoration boxes", () => {
    const reply = "นี่คือผลครับ\n```json\n" + JSON.stringify({
      palette: [{ hex: "#FF0000", name: "แดง" }, { hex: "00f", name: "น้ำเงิน" }],
      zones: [
        { t: "headline", x: 0.08, y: 0.06, w: 0.6, h: 0.16, c: "ลดแรง 50%", font: "kanit", art: "should be dropped" },
        { t: "badge", x: 70, y: 6, w: 22, h: 14, c: "ริบบิ้น", art: "Red ribbon banner #e11d48 with white text SALE" },
        { t: "deco", x: 0.1, y: 0.9, w: 0.2, h: 0.05, c: "", n: 5 },
      ],
      fonts: [{ name: "Unknown Font", role: "หัวข้อ" }, { name: "Prompt", role: "ข้อความ" }],
      mood: "สดใส",
    }, null, 1) + "\n```\nหวังว่าจะช่วยได้";
    const got = parseReadPaste(reply, FONTS);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const r = got.value;
    expect(r.palette.map((c) => c.hex)).toEqual(["#ff0000", "#0000ff"]);
    expect(r.zones[0].font).toBe("Kanit");
    expect(r.zones[0].art).toBeUndefined();
    expect(r.zones[1]).toMatchObject({ t: "badge", x: 0.7, art: "Red ribbon banner #e11d48 with white text SALE" });
    expect(r.fonts).toEqual([{ name: "Prompt", role: "ข้อความ" }]);
    expect(readSummary(r)).toEqual({ zones: 3, colors: 2, fonts: 1, elements: 2 });
  });

  it("rejects empty / broken replies with a plain-language reason", () => {
    const a = parseReadPaste("", FONTS);
    expect(a.ok).toBe(false);
    const b = parseReadPaste("```json\n{\"palette\":[],\"zones\":[]}\n```", FONTS);
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.error).toContain("ไม่มีกล่อง");
    const c = parseReadPaste("{\"zones\":[{\"t\":\"text\",", FONTS);
    expect(c.ok).toBe(false);
  });

  it("decoration list + hint + batch prompt numbering", () => {
    const r = normalizeResult({ zones: [
      { t: "headline", x: 0, y: 0, w: 0.5, h: 0.1, c: "A" },
      { t: "icon", x: 0.1, y: 0.1, w: 0.1, h: 0.1, c: "ดาว", art: "Gold star" },
      { t: "deco", x: 0.2, y: 0.2, w: 0.1, h: 0.1, c: "จุด" },
    ] });
    const els = elementZones(r);
    expect(els.map((e) => e.i)).toEqual([1, 2]);
    expect(elementHint(els[0].z)).toBe("Gold star");
    expect(elementHint(els[1].z)).toBe("จุด");
    const p = elementBatchPrompt(els, ["#112233", "bad"], "มินิมอล");
    expect(p).toContain("2 images");
    expect(p).toMatch(/1\. Gold star/);
    expect(p).toMatch(/2\. จุด/);
    expect(p).toContain("#112233");
    expect(p).not.toContain("bad");
    expect(p).toContain("transparent background");
  });

  it("read button is registered for prompt mode", () => {
    const b = promptButton(STUDIO_READ_KEY);
    expect(b?.result).toBe("text");
    expect(b?.defaultPrompt).toBe("{{prompt}}");
  });
});
