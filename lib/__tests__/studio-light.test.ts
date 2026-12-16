import { describe, expect, it } from "vitest";
import { applyShot, captureShot, shotInfo, shotLetter } from "../studio-light";
import { dofRange, fitDistance, frameRect, subjectDistance, subjectScale } from "../studio-light";
import { RECIPES, SUN_ID, applyRecipe, backdropOf, cameraResult, beamAt, explain, canUseMod, cleanSetup, computeStudio, defaultSetup, fitMod, gearList, kelvinRgb, modSpec, shadeAt, type StudioLight, type StudioSetup } from "../studio-light";

const one = (patch: Partial<StudioLight>, extra: Partial<StudioSetup> = {}): StudioSetup => ({
  ...defaultSetup(), ambient: 0, ...extra,
  items: [{ id: "k", kind: "light", type: "cob", mod: "bare", a: 45, d: 1, h: 0, power: 100, k: 5600, tilt: 0, ...patch }],
});

describe("studio-light", () => {
  it("แสงลดตามระยะยกกำลังสอง: ถอยไฟ 2 เท่า แสงเหลือ 1/4", () => {
    const e1 = computeStudio(one({ d: 1 })).lights[0].e;
    const e2 = computeStudio(one({ d: 2 })).lights[0].e;
    expect(e2 / e1).toBeCloseTo(0.25, 5);
  });

  it("ตัวปรับแสงใหญ่/ใกล้ = นุ่มกว่า", () => {
    const bare = computeStudio(one({ mod: "bare" })).lights[0].soft;
    const octaNear = computeStudio(one({ mod: "octa", d: 1 })).lights[0].soft;
    const octaFar = computeStudio(one({ mod: "octa", d: 2.5 })).lights[0].soft;
    expect(octaNear).toBeGreaterThan(octaFar);
    expect(octaFar).toBeGreaterThan(bare);
  });

  it("ไฟจากขวา: ผิวด้านขวาสว่างกว่าด้านซ้าย", () => {
    const r = computeStudio(one({ a: 60 }));
    const R = shadeAt(r, [0.7, 0, 0.7]), L = shadeAt(r, [-0.7, 0, 0.7]);
    expect(R[1]).toBeGreaterThan(L[1]);
    expect(r.ratio!).toBeGreaterThan(2);
  });

  it("รีเฟล็กขาวเปิดเงา → อัตราส่วนไฟลดลง · V-flat ดำ → เพิ่มขึ้น", () => {
    const base = computeStudio(one({ a: 60 }, { ambient: 0.4 })).ratio!;
    const refl = computeStudio({ ...one({ a: 60 }, { ambient: 0.4 }), items: [...one({ a: 60 }).items, { id: "r", kind: "refl-white", a: -60, d: 0.8 }] }).ratio!;
    const neg = computeStudio({ ...one({ a: 60 }, { ambient: 0.4 }), items: [...one({ a: 60 }).items, { id: "v", kind: "vflat", a: -60, d: 0.8 }] }).ratio!;
    expect(refl).toBeLessThan(base);
    expect(neg).toBeGreaterThan(base);
  });

  it("Flag ที่ขวางทางไฟ บังแสงถึงตัวแบบ", () => {
    const s = one({ a: 0, d: 2 });
    const blocked = computeStudio({ ...s, items: [...s.items, { id: "f", kind: "flag", a: 0, d: 1 }] });
    expect(blocked.lights[0].blocked).toBe(true);
    const aside = computeStudio({ ...s, items: [...s.items, { id: "f", kind: "flag", a: 90, d: 1 }] });
    expect(aside.lights[0].blocked).toBe(false);
  });

  it("ตัวแบบห่างฉากมากขึ้น ฉากหลังมืดลง", () => {
    const near = computeStudio(one({ a: 20, d: 1.5, mod: "softbox" }, { bgDist: 0.5 })).bgE;
    const far = computeStudio(one({ a: 20, d: 1.5, mod: "softbox" }, { bgDist: 2.5 })).bgE;
    expect(far).toBeLessThan(near);
  });

  it("สีแสง: 3200K ส้มกว่า 5600K", () => {
    expect(kelvinRgb(3200)[2]).toBeLessThan(kelvinRgb(5600)[2]);
  });

  it("cleanSetup ซ่อมค่าผิดและจำกัดจำนวนชิ้น", () => {
    const s = cleanSetup({ subject: "x", lens: 9999, items: Array.from({ length: 30 }, () => ({ kind: "light", a: 999, d: -1 })) });
    expect(s.subject).toBe("bag");
    expect(s.lens).toBe(200);
    expect(s.items.length).toBe(10);
    expect(s.items[0].a).toBe(180);
  });

  it("ไฟแต่ละชนิดใส่ได้เฉพาะตัวปรับแสงที่ใส่ได้จริง (ค่าผิดถูกซ่อม)", () => {
    expect(canUseMod("tube", "octa")).toBe(false);
    expect(fitMod("tube", "octa")).toBe("bare");
    expect(fitMod("window", "softbox")).toBe("window");
    const s = cleanSetup({ items: [{ kind: "light", type: "tube", mod: "octa" }, { kind: "light", type: "panel", mod: "dish" }] });
    expect(s.items.map((i) => (i as StudioLight).mod)).toEqual(["bare", "bare"]);
    expect(modSpec({ type: "tube", mod: "bare" }).shape).toBe("strip");
  });

  it("เอียงหัวไฟออก (feathering): ตัวแบบได้แสงน้อยลงแต่นุ่มขึ้น · เงยขึ้น = ฉากหลังได้แสงมากขึ้น", () => {
    const base = computeStudio(one({ mod: "softbox", a: 30, h: 30 })).lights[0];
    const up = computeStudio(one({ mod: "softbox", a: 30, h: 30, tilt: 30 })).lights[0];
    const down = computeStudio(one({ mod: "softbox", a: 30, h: 30, tilt: -30 })).lights[0];
    expect(up.e).toBeLessThan(base.e);
    expect(up.soft).toBeGreaterThan(base.soft);
    expect(up.bgE).toBeGreaterThan(down.bgE);
    expect(beamAt(0, 50)).toBe(1);
  });

  it("ทุกสูตรไฟใช้ได้ (ผ่านการตรวจค่า + มีไฟ + มีรายการอุปกรณ์)", () => {
    for (const f of RECIPES) {
      const rc = f();
      const s = applyRecipe(rc, defaultSetup());
      expect(s.items.some((i) => i.kind === "light") || s.location === "outdoor", rc.key).toBe(true);
      expect(computeStudio(s).fstop, rc.key).not.toBeNull();
      expect(gearList(s).length, rc.key).toBeGreaterThan(1);
      expect(explain(s, computeStudio(s)).length, rc.key).toBeGreaterThan(1);
    }
  });

  it("กลางแจ้ง: แดดจัดเงาแข็ง · สกริมทำให้นุ่มและอ่อนลง · แดดเย็นสีส้มกว่าเที่ยง", () => {
    const base = { ...defaultSetup(), location: "outdoor" as const, items: [] as StudioSetup["items"] };
    const clear = computeStudio({ ...base, sun: { time: 12, az: 30, sky: "clear" } });
    const sun = clear.lights.find((l) => l.id === SUN_ID)!;
    expect(sun.soft).toBeLessThan(0.1);
    const scr = computeStudio({ ...base, sun: { time: 12, az: 30, sky: "clear" }, items: [{ id: "s", kind: "scrim", a: 15, d: 0.7 }] });
    const sun2 = scr.lights.find((l) => l.id === SUN_ID)!;
    expect(sun2.soft).toBeGreaterThan(0.6);
    expect(sun2.e).toBeLessThan(sun.e);
    const eve = computeStudio({ ...base, sun: { time: 17.5, az: 30, sky: "clear" } }).lights.find((l) => l.id === SUN_ID)!;
    expect(eve.rgb[2]).toBeLessThan(sun.rgb[2]);
    // ฟ้าครึ้ม: ไม่มีแดดตรง แต่ยังถ่ายได้ (มีแสงฟ้า)
    const oc = computeStudio({ ...base, sun: { time: 10, az: 0, sky: "overcast" } });
    expect(oc.lights.some((l) => l.id === SUN_ID)).toBe(false);
    expect(oc.fstop).not.toBeNull();
    // รีเฟล็กหันรับแดดได้ → เปิดเงา (อัตราส่วนไฟลดลง)
    const withRefl = computeStudio({ ...base, sun: { time: 15, az: 70, sky: "clear" }, items: [{ id: "r", kind: "refl-white", a: -60, d: 0.8 }] });
    const noRefl = computeStudio({ ...base, sun: { time: 15, az: 70, sky: "clear" } });
    expect(withRefl.ratio!).toBeLessThan(noRefl.ratio!);
  });
  it("ค่ากล้อง: อัตโนมัติพอดี · หรี่รูรับแสง 2 สต็อป = มืดลง 2 · ISO สูงมีน้อยส์ · f กว้าง+เลนส์ยาว = ฉากหลังเบลอกว่า", () => {
    const base = one({ mod: "softbox", a: 40, d: 1.2 }, { subject: "face" });
    const auto = cameraResult(base, computeStudio(base));
    expect(Math.abs(auto.ev)).toBeLessThan(0.6);
    const m = { ...base, cam: { mode: "manual" as const, f: auto.f, shutter: auto.shutter, iso: auto.iso } };
    const m2 = { ...m, cam: { ...m.cam, f: auto.f * 2 } };
    const e1 = cameraResult(m, computeStudio(m)).ev, e2 = cameraResult(m2, computeStudio(m2)).ev;
    expect(e1 - e2).toBeCloseTo(2, 0);
    expect(cameraResult({ ...m, cam: { ...m.cam, iso: 6400 } }, computeStudio(m)).noise).toBeGreaterThan(0.5);
    const wide = { ...m, lens: 135, cam: { ...m.cam, f: 1.4 } }, deep = { ...m, lens: 35, cam: { ...m.cam, f: 11 } };
    expect(cameraResult(wide, computeStudio(wide)).blur).toBeGreaterThan(cameraResult(deep, computeStudio(deep)).blur * 5);
  });

  it("วิดีโอ: แฟลชถูกพัก · ชัตเตอร์ล็อก 1/50 · ไฟต่อเนื่องยังใช้ได้", () => {
    const s = { ...one({ type: "flash", mod: "softbox" }), media: "video" as const };
    s.items.push({ id: "c", kind: "light", type: "cob", mod: "softbox", a: -40, d: 1.5, h: 20, power: 60, k: 5600, tilt: 0 });
    const r = computeStudio(s);
    expect(r.paused).toEqual(["k"]);
    expect(r.lights.map((l) => l.id)).toEqual(["c"]);
    expect(cameraResult(s, r).shutter).toBe(50);
  });

  it("cleanSetup ซ่อมท่าตัวแบบ/ค่ากล้อง", () => {
    const s = cleanSetup({ pose: { turn: 400, head: -90, nod: 3 }, cam: { mode: "manual", f: 3, shutter: 100, iso: 900 }, media: "x" });
    expect(s.pose).toEqual({ turn: 180, head: -45, nod: 3 });
    expect(s.cam).toEqual({ mode: "manual", f: 2.8, shutter: 125, iso: 800 });
    expect(s.media).toBe("photo");
  });
  it("ไฟส่องฉาก: ฉากสว่างแต่ตัวแบบแทบไม่โดน · ไฟ RGB ไม่ถูกไวต์บาลานซ์อัตโนมัติหักสี", () => {
    const base = { ...defaultSetup(), ambient: 0, bgDist: 1.4 };
    const behind: StudioLight = { id: "b", kind: "light", type: "cob", mod: "grid", a: 180, d: 0.6, h: -10, power: 70, k: 5600, tilt: 0 };
    const atSubj = computeStudio({ ...base, items: [behind] }).lights[0];
    const atBg = computeStudio({ ...base, items: [{ ...behind, aim: "bg" }] }).lights[0];
    expect(atBg.bgE).toBeGreaterThan(atSubj.bgE * 3);
    expect(atBg.e).toBeLessThan(0.05);
    const key: StudioLight = { id: "k", kind: "light", type: "cob", mod: "softbox", a: 40, d: 1.2, h: 30, power: 100, k: 5600, tilt: 0 };
    const pink = computeStudio({ ...base, items: [key, { ...key, id: "p", a: -140, color: "#ff2f92" }] });
    expect(pink.wbRgb).toEqual(computeStudio({ ...base, items: [key] }).wbRgb);
    expect(pink.lights[1].rgb).toEqual([255, 47, 146]);
  });

  it("ฉากสีเอง + ฉากเก่า (อิฐ/ไม้/ปูน) กลายเป็นเทา", () => {
    const s = cleanSetup({ backdrop: "custom", bgColor: "#123456" });
    expect(backdropOf(s).rgb).toEqual([18, 52, 86]);
    expect(cleanSetup({ backdrop: "brick" }).backdrop).toBe("gray");
    const l = cleanSetup({ items: [{ kind: "light", color: "#ABCDEF", aim: "bg" }, { kind: "light", color: "red", aim: "x" }] }).items as StudioLight[];
    expect([l[0].color, l[0].aim, l[1].color, l[1].aim]).toEqual(["#abcdef", "bg", undefined, undefined]);
  });

  it("กล้อง 2026-12-16: เซนเซอร์เล็กเบลอน้อยลง · มือถือ f/1.8 คงที่ · โฟกัสฉากหลัง = ตัวแบบเบลอ · ระยะชัด · ล็อกระยะกล้อง · กรอบภาพ", () => {
    const base = one({ mod: "softbox", a: 40, d: 1.2 }, { subject: "half" });
    const m = { ...base, cam: { mode: "manual" as const, f: 2, shutter: 125, iso: 400 } };
    const ff = cameraResult(m, computeStudio(m));
    const aps = cameraResult({ ...m, sensor: "aps" }, computeStudio(m));
    expect(aps.blur).toBeLessThan(ff.blur);
    expect(aps.blur).toBeGreaterThan(ff.blur / 2);
    const ph = { ...base, sensor: "phone" as const };
    const phone = cameraResult(ph, computeStudio(ph));
    expect(phone.f).toBe(1.8);
    expect(Math.abs(phone.ev)).toBeLessThan(1);
    // โฟกัสที่ฉากหลัง: ฉากหลังคม ตัวแบบเบลอ
    const bg = cameraResult({ ...m, focus: "bg" }, computeStudio(m));
    expect(ff.blurSubj).toBe(0);
    expect(bg.blurSubj).toBeGreaterThan(0);
    expect(bg.blur).toBeCloseTo(0, 5);
    expect(bg.dof.at).toBeCloseTo(ff.dof.at + m.bgDist, 5);
    // ระยะชัดคร่อมจุดโฟกัส · รูรับแสงแคบ = ชัดลึกขึ้น
    expect(ff.dof.near).toBeLessThan(ff.dof.at);
    expect(ff.dof.far).toBeGreaterThan(ff.dof.at);
    const d8 = cameraResult({ ...m, cam: { ...m.cam, f: 8 } }, computeStudio(m)).dof;
    expect(d8.far - d8.near).toBeGreaterThan(ff.dof.far - ff.dof.near);
    // สูตรมาตรฐาน: 50mm f/2.8 ที่ 3 ม. (c 0.03) ≈ 2.73–3.33 ม. (ตรงกับเครื่องคิดระยะชัดทั่วไป)
    const r = dofRange(50, 2.8, 3, 0.03);
    expect(r.near).toBeCloseTo(2.73, 1); expect(r.far).toBeCloseTo(3.33, 1);
    expect(dofRange(24, 16, 5, 0.03).far).toBe(Infinity);
    // ล็อกระยะกล้อง: เลนส์ยาวขึ้น ตัวแบบใหญ่ขึ้น · ไม่ล็อก = พอดีกรอบเสมอ
    const locked = { ...m, camDist: fitDistance(m) };
    expect(subjectScale(locked)).toBeCloseTo(1, 5);
    expect(subjectScale({ ...locked, lens: m.lens * 2 })).toBeCloseTo(2, 5);
    expect(subjectDistance({ ...m, lens: 135 })).toBeGreaterThan(subjectDistance({ ...m, lens: 35 }));
    expect(subjectScale({ ...m, lens: 135 })).toBe(1);
    // ค่าใหม่ผ่าน cleanSetup
    const c = cleanSetup({ frame: "9:16", sensor: "phone", focus: "bg", camDist: 99 });
    expect([c.frame, c.sensor, c.focus, c.camDist]).toEqual(["9:16", "phone", "bg", 20]);
    const d = cleanSetup({ frame: "3:1", sensor: "x" });
    expect([d.frame, d.sensor, d.focus, d.camDist]).toEqual(["4:3", "ff", "subject", null]);
    // กรอบ 9:16 ในจอ 4:3: เต็มความสูง กว้างราว 42%
    const f = frameRect("9:16");
    expect(f.h).toBe(1); expect(f.w).toBeCloseTo(0.421875, 4); expect(f.x + f.w / 2).toBeCloseTo(0.5, 5);
    expect(frameRect("16:9").w).toBe(1);
  });

  it("ช็อตลิสต์ + คนและพร็อพ 2026-12-16: เก็บ/ใช้มุม · ขนาดภาพบอกเอง · ใครอยู่ในเฟรม · cleanSetup", () => {
    const base = { ...defaultSetup(), subject: "full" as const, lens: 50, camA: 0 };
    const sh = captureShot(base, "เปิดฉาก");
    expect(shotInfo(base, sh).size).toBe("เต็มตัว");
    expect(shotInfo({ ...base, subject: "face" }, sh).size).toBe("ภาพใกล้");
    // ล็อกระยะกล้องไกล + เลนส์สั้น = ภาพกว้าง
    const wide = captureShot({ ...base, lens: 24, camDist: 6 }, "กว้าง");
    expect(shotInfo(base, wide).size).toBe("ภาพกว้าง");
    // ใช้มุม: เปลี่ยนแค่กล้อง ไฟเท่าเดิม
    const moved = applyShot({ ...base, camA: 60, lens: 135 }, sh);
    expect([moved.camA, moved.lens, moved.items.length]).toEqual([0, 50, base.items.length]);
    // คนเพิ่มข้าง ๆ อยู่ในเฟรมภาพกว้าง · คนด้านหลังกล้องไม่อยู่
    const withCast = { ...base, extras: [
      { id: "p2", kind: "person" as const, name: "นางแบบ 2", a: 90, d: 0.6, turn: 0 },
      { id: "t", kind: "table" as const, name: "", a: 0, d: 30, turn: 0 },
    ] };
    const inf = shotInfo(withCast, wide);
    expect(inf.inFrame).toContain("นางแบบ 2");
    expect(inf.inFrame).not.toContain("โต๊ะ");
    expect(shotLetter(0) + shotLetter(2)).toBe("AC");
    // cleanSetup: ช็อต/พร็อพผิด ๆ ถูกกรอง · โมเดลไม่มีไฟล์ตัดทิ้ง · จำนวนจำกัด
    const c = cleanSetup({ shots: [{ name: "x", lens: 999, camA: 170, frame: "bad" }, null], extras: [{ kind: "model" }, { kind: "sofa", d: 99 }, ...Array(10).fill({ kind: "chair" })] });
    expect(c.shots!.length).toBe(1);
    expect([c.shots![0].lens, c.shots![0].camA, c.shots![0].frame]).toEqual([200, 90, "4:3"]);
    expect(c.extras!.length).toBe(5);   // 6 ช่อง − โมเดลไม่มีไฟล์ 1
    expect(c.extras![0]).toMatchObject({ kind: "sofa", d: 4 });
    expect(cleanSetup({}).shots).toEqual([]);
  });
});
