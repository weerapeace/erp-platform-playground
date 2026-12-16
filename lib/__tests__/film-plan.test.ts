import { describe, expect, it } from "vitest";
import {
  backRoom, camFov, cleanPlan, defaultPlan, exposure, filmChecks, inView, insideRoom, keyAt, newShot, planAt, roomPreset, setKey, removeKey, shotRow, shotSize, shutterText, sideOf,
  type FilmPlan,
} from "@/lib/film-plan";

const base = (): FilmPlan => defaultPlan();

describe("film-plan · ห้อง + กล้อง", () => {
  it("ห้องสำเร็จรูปปิดรอบ + ตรวจในห้อง/นอกห้อง + ถอยกล้องได้กี่เมตร", () => {
    const r = roomPreset("living");
    expect(r.walls).toHaveLength(4);
    expect(r.openings.every((o) => r.walls.some((w) => w.id === o.wall))).toBe(true);
    const p = { ...base(), ...r };
    expect(insideRoom(p, { x: 3, y: 2 })).toBe(true);
    expect(insideRoom(p, { x: 7, y: 2 })).toBe(false);
    const cam = { ...p.cams[0], x: 3, y: 4, pan: -90 };   // หันขึ้น ผนังหลังอยู่ y = 4.5
    expect(backRoom(p, cam)).toBeCloseTo(0.5, 5);
  });
  it("มุมรับภาพ: 50mm FF จอ 16:9 กว้าง ~39.6° · ชัตเตอร์ 180° ที่ 24fps = 1/48", () => {
    const p = base();
    expect(camFov({ lens: 50 }, { ...p.video, aspect: "16:9" }).h).toBeCloseTo(39.6, 1);
    expect(camFov({ lens: 50 }, { ...p.video, aspect: "9:16" }).h).toBeLessThan(15);
    expect(shutterText({ fps: 24, angle: 180 })).toBe("1/48");
    expect(shutterText({ fps: 60, angle: 180 })).toBe("1/120");
  });
  it("ขนาดภาพ: เลนส์ยาวใกล้ = ภาพใกล้ · เลนส์กว้างไกล = ภาพกว้าง", () => {
    const p = base();
    const a = p.actors[0];
    const close = { ...p.cams[0], x: a.x, y: a.y + 1.5, pan: -90, lens: 85, focus: a.id };
    const wide = { ...p.cams[0], x: a.x, y: a.y + 6, pan: -90, lens: 18, focus: a.id };
    expect(["cu", "ecu", "mcu"]).toContain(shotSize(p, close).size);
    expect(shotSize(p, wide).size).toBe("ws");
    expect(inView(close, p.video, a)).toBe(true);
  });
  it("แสง: ไฟแรงขึ้น = สว่างขึ้น · ใส่ ND = มืดลง", () => {
    const p = base();
    const c = p.cams[0];
    const e1 = exposure(p, c);
    const brighter = { ...p, lights: p.lights.map((l) => ({ ...l, power: 100 })) };
    expect(exposure(brighter, c).stops).toBeGreaterThan(e1.stops);
    expect(exposure({ ...p, video: { ...p.video, nd: p.video.nd + 0.9 } }, c).stops).toBeCloseTo(e1.stops - 3, 1);
    expect(e1.dof).not.toBeNull();
  });
});

describe("film-plan · ไทม์ไลน์", () => {
  it("จุดตั้ง 2 จุด → กลางทางอยู่กึ่งกลาง · ก่อน/หลังติดจุดแรก/สุดท้าย · ลบจุดได้", () => {
    let p = base();
    const a = p.actors[1];
    p = setKey(p, a.id, { t: 0, x: 0, y: 0 });
    p = setKey(p, a.id, { t: 4, x: 4, y: 2 });
    expect(keyAt(p.tracks[0], 2)).toMatchObject({ x: 2, y: 1 });
    expect(keyAt(p.tracks[0], 9)).toMatchObject({ x: 4, y: 2 });
    expect(planAt(p, 2).actors[1]).toMatchObject({ x: 2, y: 1 });
    p = setKey(p, a.id, { t: 4.02, x: 5, y: 2 });   // ใกล้จุดเดิม = แทน
    expect(p.tracks[0].keys).toHaveLength(2);
    p = removeKey(removeKey(p, a.id, 0), a.id, 4);
    expect(p.tracks).toHaveLength(0);
  });
  it("กล้องตามนักแสดง หันหาเอง", () => {
    const p = base();
    const c = { ...p.cams[0], follow: p.actors[0].id };
    const pl = planAt({ ...p, cams: [c] }, 0);
    const want = (Math.atan2(p.actors[0].y - c.y, p.actors[0].x - c.x) * 180) / Math.PI;
    expect(pl.cams[0].pan).toBeCloseTo(want, 5);
  });
});

describe("film-plan · ตรวจภาษาหนัง", () => {
  it("กล้องข้ามเส้น 180° ถูกจับ · กด 'ตั้งใจข้าม' แล้วหาย", () => {
    const p = base();
    const [A, B] = p.actors;
    const c0 = { ...p.cams[0], x: 3, y: 4.2 };
    const c1 = { ...p.cams[1], x: 3, y: 0.6, pan: 90 };
    expect(sideOf(A, B, c0)).toBe(-sideOf(A, B, c1));
    const plan = { ...p, cams: [c0, c1] };
    expect(filmChecks(plan).some((x) => x.id === `cross-${c1.id}`)).toBe(true);
    expect(filmChecks({ ...plan, cams: [c0, { ...c1, crossOk: true }] }).some((x) => x.id.startsWith("cross-"))).toBe(false);
  });
  it("กล้องนอกห้อง · ไม่มีช็อต = แนะนำให้เก็บช็อต · ช็อตลิสต์บอกขนาดภาพ", () => {
    const p = base();
    const out = { ...p, cams: [{ ...p.cams[0], x: 3, y: 6 }] };
    expect(filmChecks(out).some((x) => x.id.startsWith("out-"))).toBe(true);
    expect(filmChecks(p).some((x) => x.id === "noshots")).toBe(true);
    const sp = { ...p, shots: [newShot(p.cams[1].id, 0)] };
    const row = shotRow(sp, sp.shots[0], 0);
    expect(row.cam).toBe("B");
    expect(row.size).not.toBe("");
  });
});

describe("film-plan · cleanPlan", () => {
  it("ค่าเพี้ยน/ข้อมูลอ้างถึงของที่ไม่มี ถูกตัดทิ้ง · ค่าเดิมผ่านครบ", () => {
    const p = base();
    const back = cleanPlan(JSON.parse(JSON.stringify(p)));
    expect(back.cams.map((c) => c.id)).toEqual(p.cams.map((c) => c.id));
    expect(back.openings).toHaveLength(p.openings.length);
    const bad = cleanPlan({ ...p, openings: [{ wall: "nope", t: 0.5, w: 1, kind: "door" }], shots: [{ cam: "nope", t: 1 }], cams: [{ ...p.cams[0], lens: 9999, follow: "ghost" }], trace: { src: "javascript:alert(1)" } });
    expect(bad.openings).toHaveLength(0);
    expect(bad.shots).toHaveLength(0);
    expect(bad.cams[0].lens).toBe(300);
    expect(bad.cams[0].follow).toBeNull();
    expect(bad.trace).toBeNull();
    expect(cleanPlan(null).cams.length).toBeGreaterThan(0);
  });
});
