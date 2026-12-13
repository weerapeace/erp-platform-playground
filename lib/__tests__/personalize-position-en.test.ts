// ชื่อตำแหน่งปั๊มภาษาอังกฤษ (label_en) — เก็บ/ตัดความยาว/ใช้ในป้ายตะกร้าโหมดอังกฤษ
import { describe, expect, it } from "vitest";
import { normalizePersonalize, personalizeLabel } from "@/lib/website-personalize";

describe("personalize position label_en", () => {
  it("keeps the English name, trims it, caps 40 chars, defaults to empty", () => {
    const cfg = normalizePersonalize({ enabled: true, positions: [{ key: "center", label: "ใต้โลโก้", label_en: "  Under the logo  " }, { key: "right", label: "มุมขวาล่าง", label_en: "x".repeat(60) }] });
    expect(cfg.positions.find((p) => p.key === "center")?.label_en).toBe("Under the logo");
    expect(cfg.positions.find((p) => p.key === "right")?.label_en).toHaveLength(40);
    expect(normalizePersonalize({ enabled: true }).positions[0].label_en).toBe("");
  });

  it("uses the English name in the English cart label, falls back to the standard name", () => {
    const cfg = normalizePersonalize({ enabled: true, positions: [{ key: "center", label: "ใต้โลโก้", label_en: "Under the logo" }] });
    expect(personalizeLabel({ text: "ANN", style: "gold", position: "center" }, cfg, "en")).toBe('Name stamp "ANN" · Gold foil · Under the logo');
    expect(personalizeLabel({ text: "ANN", style: "gold", position: "right" }, cfg, "en")).toBe('Name stamp "ANN" · Gold foil · Bottom right');
    expect(personalizeLabel({ text: "ANN", style: "gold", position: "center" }, cfg, "th")).toBe('ปั๊ม "ANN" · พิมพ์ทอง · ใต้โลโก้');
  });
});
