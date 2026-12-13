import { describe, expect, it } from "vitest";
import {
  DEFAULT_EMBOSS_FX,
  DEFAULT_FOIL_FX,
  PERSONALIZE_MAX_EXTRA_SHADOWS,
  makeFxShadow,
  normalizeEmbossFx,
  normalizeFoilFx,
  normalizeFxShadows,
  personalizeEmbossFilter,
  personalizeFoilFilter,
} from "../website-personalize";
import { FX_PRESETS_MAX, normalizeFxPresets, trimFxPresets, type PersonalizeFxPreset } from "../personalize-fx-presets";

describe("เงาซ้อน (extra shadows)", () => {
  it("ค่าเริ่ม = ไม่มีเงาซ้อน · ค่าเก่าที่ไม่มี extra อ่านได้", () => {
    expect(DEFAULT_EMBOSS_FX.extra).toEqual([]);
    expect(normalizeEmbossFx({ depth: 100 }).extra).toEqual([]);
    expect(normalizeFoilFx({}, "gold").extra).toEqual([]);
  });

  it("กรองค่าผิด · จำกัดช่วง", () => {
    const raw = [
      { kind: "drop", on: true, color: "#ff0000", opacity: 500, angle: -10, distance: 999, size: 5 },
      { kind: "glow", on: true },
      { kind: "inner", on: false, color: "red", opacity: 30, angle: 90, distance: 4, size: 4 },
      makeFxShadow("drop"),
      makeFxShadow("inner"),
    ];
    const out = normalizeFxShadows(raw);
    expect(out).toHaveLength(4);
    expect(out[0]).toMatchObject({ kind: "drop", color: "#ff0000", opacity: 100, angle: 0, distance: 60 });
    expect(out[1].kind).toBe("inner");
    expect(out[1].on).toBe(false);
    expect(out[1].color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(normalizeFxShadows("x")).toEqual([]);
  });

  it("เพิ่มได้หลายชั้น (เกิน 3) แต่ไม่เกินเพดานกันเครื่องค้าง", () => {
    expect(PERSONALIZE_MAX_EXTRA_SHADOWS).toBeGreaterThanOrEqual(20);
    const many = Array.from({ length: PERSONALIZE_MAX_EXTRA_SHADOWS + 5 }, (_, i) => makeFxShadow(i % 2 ? "inner" : "drop"));
    expect(normalizeFxShadows(many)).toHaveLength(PERSONALIZE_MAX_EXTRA_SHADOWS);
    expect(normalizeFxShadows(many.slice(0, 7))).toHaveLength(7);
  });

  it("ตัวกรองพิมพ์จม/ทอง มีชั้นเงาซ้อนเฉพาะชั้นที่เปิด", () => {
    const fx = { ...DEFAULT_EMBOSS_FX, extra: [makeFxShadow("drop"), { ...makeFxShadow("inner"), on: false }] };
    const svg = personalizeEmbossFilter(fx, 40);
    expect(svg).toContain("xd0");
    expect(svg).not.toContain("xi1");
    const foil = { ...DEFAULT_FOIL_FX.gold, extra: [makeFxShadow("inner")] };
    expect(personalizeFoilFilter(foil, 40)).toContain("xi0");
    expect(personalizeEmbossFilter(DEFAULT_EMBOSS_FX, 40)).not.toContain("xd0");
  });
});

describe("ชุดเอฟเฟกต์ของฉัน", () => {
  const base = { id: "11111111-2222-3333-4444-555555555555", name: "  จมลึก   Louis ", style: "emboss", fx: { depth: 200 }, created_at: "2026-12-13T00:00:00.000Z" };

  it("อ่านก้อนจาก DB · ตัดตัวที่ผิดรูปแบบ · เอฟเฟกต์ผ่านตัวกรองตามแบบ", () => {
    const out = normalizeFxPresets({ presets: [base, { ...base }, { id: "bad id", name: "x", style: "emboss" }, { ...base, id: "aaaaaaaa-1", style: "neon" }] });
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("จมลึก Louis");
    expect(out[0].name_en).toBe("");
    expect(out[0].deleted_at).toBeNull();
    expect((out[0].fx as { depth: number }).depth).toBe(200);
    expect((out[0].fx as { extra: unknown[] }).extra).toEqual([]);
  });

  it("เกินจำนวน → ตัดตัวที่ลบแล้วเก่าสุดก่อน ตัวที่ใช้อยู่ไม่ถูกตัด", () => {
    const mk = (i: number, deleted: string | null): PersonalizeFxPreset => ({
      id: `${String(i).padStart(8, "0")}-0000`, name: `p${i}`, name_en: "", style: "gold", fx: DEFAULT_FOIL_FX.gold,
      created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z", deleted_at: deleted,
    });
    const list = Array.from({ length: FX_PRESETS_MAX + 2 }, (_, i) => mk(i, i < 3 ? `2026-12-0${i + 1}T00:00:00.000Z` : null));
    const out = trimFxPresets(list);
    expect(out).toHaveLength(FX_PRESETS_MAX);
    expect(out.some((p) => p.id === list[0].id)).toBe(false);
    expect(out.some((p) => p.id === list[1].id)).toBe(false);
    expect(out.some((p) => p.id === list[2].id)).toBe(true);
  });
});
