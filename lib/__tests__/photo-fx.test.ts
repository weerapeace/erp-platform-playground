import { describe, expect, it } from "vitest";
import { PRESETS, cleanPhotoLook, combineFx, fxUid, hasFx, isEmptyLook, lookForCopy, renderFx, resolveLook, scaleFx } from "@/lib/photo-fx";

const okSrc = (s: unknown) => (typeof s === "string" && s.startsWith("r2:") ? s : null);

describe("photo-fx", () => {
  it("ไม่มีค่า = ไม่วาดอะไร", () => {
    expect(isEmptyLook(undefined)).toBe(true);
    expect(renderFx(resolveLook({}), "x", 4)).toEqual({ defs: "" });
    expect(hasFx({ sat: 0, curve: { lo: 0, mid: 0, hi: 0 } })).toBe(false);
  });

  it("ความแรงชุดสำเร็จรูป: 50% = ตัวเลขครึ่งหนึ่ง สีคงเดิม · 0 = ไม่มี", () => {
    const half = scaleFx(PRESETS.vintage.fx, 0.5);
    expect(half.sat).toBe(-17.5);
    expect(half.overlay).toEqual({ color: "#c8a165", amount: 10, blend: "multiply" });
    expect(scaleFx(PRESETS.vintage.fx, 0)).toEqual({});
  });

  it("ปรับเองบวกทับชุด · null = ปิดเอฟเฟกต์ของชุด", () => {
    const f = combineFx({ sat: -100, shadow: { color: "#000000", x: 1, y: 1, blur: 1, amount: 40 } }, { sat: 30, shadow: null });
    expect(f.sat).toBe(-70);
    expect(f.shadow).toBeUndefined();
    expect(combineFx({ sat: -100 }, { sat: -100 }).sat).toBe(-100); // ไม่เกินช่วง
    const look = resolveLook({ preset: "bw", amt: 50, adj: { bright: 20 } });
    expect(look).toEqual({ sat: -50, contrast: 7.5, bright: 20 });
  });

  it("วาด: สีปรับใน CSS · เส้นโค้ง/ทับสี/ขอบ = SVG filter · เงา/เรือง = drop-shadow ตามหน่วย px", () => {
    const r = renderFx({ hue: 10, sat: 20, bright: 10, curve: { lo: 20, mid: 0, hi: 0 }, overlay: { color: "#ff0000", amount: 50, blend: "multiply" }, stroke: { color: "#ffffff", size: 1 }, shadow: { color: "#000000", x: 1, y: 2, blur: 1, amount: 50 }, blur: 0.5, blend: "multiply", flipY: true }, "u1", 4);
    expect(r.filter).toBe("hue-rotate(10deg) saturate(1.2) brightness(1.1) url(#u1) drop-shadow(4px 8px 4px rgba(0,0,0,0.5)) blur(2px)");
    expect(r.defs).toContain('<filter id="u1"');
    expect(r.defs).toContain("feComponentTransfer");
    expect(r.defs).toContain('mode="multiply"');
    expect(r.defs).toContain('radius="4"');
    expect(r.blend).toBe("multiply");
    expect(r.flipY).toBe(true);
  });

  it("ทับไล่สี = รูปไล่สีในตัว (data URL) ไม่พึ่งลิงก์ภายนอก", () => {
    const r = renderFx({ gradient: { from: "#ffffff", to: "#000000", angle: 90, amount: 60, blend: "color" } }, "g1", 3);
    expect(r.defs).toContain('href="data:image/svg+xml');
    expect(r.defs).not.toContain("http://e");
    expect(r.filter).toBe("url(#g1)");
  });

  it("ทำความสะอาด: ค่าเพี้ยนถูกตัด · ชุดไม่รู้จักทิ้ง · ยางลบต้องเป็นที่อยู่รูปที่ถูก", () => {
    expect(cleanPhotoLook({ preset: "xx", adj: { sat: 999, blend: "weird", shadow: { color: "red", amount: 50 } } }, okSrc))
      .toEqual({ adj: { sat: 100, shadow: { color: "#000000", x: 0, y: 0, blur: 0, amount: 50 } } });
    expect(cleanPhotoLook({ preset: "gold", amt: 100 }, okSrc)).toEqual({ preset: "gold" });
    expect(cleanPhotoLook({ erase: { orig: "javascript:x", mask: "r2:m" } }, okSrc)).toBeUndefined();
    expect(cleanPhotoLook({ erase: { orig: "r2:a", mask: "r2:m" }, adj: { stroke: null } }, okSrc)).toEqual({ adj: { stroke: null }, erase: { orig: "r2:a", mask: "r2:m" } });
    expect(cleanPhotoLook("nope", okSrc)).toBeUndefined();
  });

  it("คัดลอก/ชุดของฉัน ไม่พายางลบไปด้วย · id ฟิลเตอร์ไม่ชนกันต่างขนาด", () => {
    expect(lookForCopy({ preset: "soft", erase: { orig: "r2:a", mask: "r2:b" } })).toEqual({ preset: "soft" });
    expect(lookForCopy({ erase: { orig: "r2:a", mask: "r2:b" } })).toBeUndefined();
    expect(fxUid("e1", 3.78)).not.toBe(fxUid("e1", 12));
    expect(fxUid("e1", 4, "gold")).toBe("pfx_e1_400_gold");
  });
});
