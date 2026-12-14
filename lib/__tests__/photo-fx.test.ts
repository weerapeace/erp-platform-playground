import { describe, expect, it } from "vitest";
import { PRESETS, cleanPhotoLook, combineFx, fxUid, hasFx, isEmptyLook, lookForCopy, neutralizeTemp, renderFx, resolveLook, scaleFx, tempGains } from "@/lib/photo-fx";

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

  it("รอบ 2: อุ่น/เย็น · ความคม · ขอบมืด · เกรน วาดเป็น SVG filter ตามลำดับ และหน่วย มม. → px", () => {
    const r = renderFx({ temp: 50, tint: -20, sharp: { amount: 40, radius: 0.5 }, vignette: { amount: 40, size: 50, soft: 50, color: "#000000" }, grain: { amount: 50, size: 1 } }, "r2", 4);
    expect(r.filter).toBe("url(#r2)");
    expect(r.defs).toContain('values="1.09 0 0 0 0 0 1.03 0 0 0 0 0 0.91 0 0 0 0 0 1 0"');
    expect(r.defs).toContain('stdDeviation="2"');                     // 0.5 มม. × 4 px
    expect(r.defs).toContain('k2="1.6" k3="-0.6"');
    expect(r.defs).toContain("radialGradient");
    expect(r.defs).toContain('baseFrequency="1.667"');                // 1 / (1 × 0.15 × 4)
    const order = ['result="tm"', 'result="sp"', 'result="vg"', 'result="gg"'].map((k) => r.defs.indexOf(k));
    expect(order.every((x) => x > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // ใบพิมพ์/PNG ความละเอียดสูงกว่า = เม็ดเกรนคิดตามขนาดจริง
    expect(renderFx({ grain: { amount: 50, size: 1 } }, "p", 12).defs).toContain('baseFrequency="0.556"');
  });

  it("รอบ 2: ค่าเก่าไม่มีช่องใหม่ = วาดเหมือนเดิมเป๊ะ · ทำความสะอาด/ความแรงชุดรองรับช่องใหม่", () => {
    const r = renderFx({ sat: -30, curve: { lo: 20, mid: 0, hi: 0 }, stroke: { color: "#ffffff", size: 1 } }, "o", 4);
    expect(r.defs).not.toContain("feTurbulence");
    expect(r.defs).not.toContain("feColorMatrix");
    expect(r.filter).toBe("saturate(0.7) url(#o)");
    expect(cleanPhotoLook({ adj: { temp: 999, sharp: { amount: 50, radius: 99 }, grain: { amount: 20, size: 1, color: "yes" }, vignette: { amount: 30, color: "x" } } }, okSrc))
      .toEqual({ adj: { temp: 100, sharp: { amount: 50, radius: 3 }, grain: { amount: 20, size: 1 }, vignette: { amount: 30, size: 50, soft: 50, color: "#000000" } } });
    expect(scaleFx({ temp: 40, grain: { amount: 60, size: 2 } }, 0.5)).toEqual({ temp: 20, grain: { amount: 30, size: 2 } });
    expect(hasFx({ temp: 0, sharp: { amount: 0, radius: 1 } })).toBe(false);
  });

  it("หลอดดูดสีจุดขาว: สีอมส้ม → ปรับไปทางเย็น · ถอดอุณหภูมิเดิมออกก่อนคิด", () => {
    expect(tempGains(0, 0)).toEqual([1, 1, 1]);
    const n = neutralizeTemp("#ffe0c0")!;
    expect(n.temp).toBeLessThan(0);
    const [gr, gg, gb] = tempGains(n.temp, n.tint);
    const out = [0xff * gr, 0xe0 * gg, 0xc0 * gb];
    expect(Math.max(...out) - Math.min(...out)).toBeLessThan(12);
    expect(neutralizeTemp("#808080")).toEqual({ temp: 0, tint: 0 });
    // จุดเทาอยู่แล้วตอนตั้งอุ่น 50 = ค่าเดิมถูกแล้ว → ได้ ~50 กลับมา
    expect(Math.abs(neutralizeTemp("#808080", { temp: 50 })!.temp - 50)).toBeLessThanOrEqual(1);
    expect(neutralizeTemp("nope")).toBeNull();
  });

  it("คัดลอก/ชุดของฉัน ไม่พายางลบไปด้วย · id ฟิลเตอร์ไม่ชนกันต่างขนาด", () => {
    expect(lookForCopy({ preset: "soft", erase: { orig: "r2:a", mask: "r2:b" } })).toEqual({ preset: "soft" });
    expect(lookForCopy({ erase: { orig: "r2:a", mask: "r2:b" } })).toBeUndefined();
    expect(fxUid("e1", 3.78)).not.toBe(fxUid("e1", 12));
    expect(fxUid("e1", 4, "gold")).toBe("pfx_e1_400_gold");
  });
});
