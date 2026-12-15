import { describe, it, expect } from "vitest";
import { TV_CENTRAL_ONLY_KEYS,
  DEFAULT_TV_SETTINGS, cleanTvSettings, cleanTvOverride, mergeTvSettings, overrideGroups, pickOverride,
  cleanTvLive, announceForDevice, TV_SETTING_GROUPS, TV_SETTING_GROUP_KEYS,
} from "@/lib/tv-dashboard";

// ทีวีตั้งค่าแยกเครื่อง (เจ้าของเลือก 2026-12-07)
describe("ทีวีตั้งค่าแยกเครื่อง", () => {
  const base = cleanTvSettings(null);

  it("ไม่มีค่าเฉพาะเครื่อง = ใช้ค่ากลางทั้งหมด", () => {
    expect(mergeTvSettings(base, null)).toEqual(base);
    expect(mergeTvSettings(base, {})).toEqual(base);
    expect(overrideGroups(cleanTvOverride({}))).toEqual([]);
  });

  it("ตั้งเองบางหัวข้อ — หัวข้ออื่นตามค่ากลาง", () => {
    const ov = { sound: { ...base.sound, on: false, volume: 20 } };
    const m = mergeTvSettings(base, ov);
    expect(m.sound.on).toBe(false);
    expect(m.sound.volume).toBe(20);
    expect(m.look).toEqual(base.look);
    expect(m.playlist).toEqual(base.playlist);
    // แก้ค่ากลางแล้ว หัวข้อที่ไม่ได้ตั้งเองเปลี่ยนตาม
    const base2 = { ...base, look: { ...base.look, theme: "classic" as const } };
    expect(mergeTvSettings(base2, ov).look.theme).toBe("classic");
    expect(mergeTvSettings(base2, ov).sound.volume).toBe(20);
  });

  it("หัวข้อที่มีช่องเดียว = เก็บครบทั้งหัวข้อ · ช่องแปลก/offlineMin ถูกทิ้ง", () => {
    const ov = cleanTvOverride({ staleMin: 9, offlineMin: 60, hacker: 1 });
    expect(overrideGroups(ov)).toEqual(["options"]);
    expect(Object.keys(ov).sort()).toEqual([...TV_SETTING_GROUPS.options.keys].sort());
    expect(ov.staleMin).toBe(9);
    expect("offlineMin" in ov).toBe(false);
    expect(mergeTvSettings({ ...base, offlineMin: 30 }, { offlineMin: 999 }).offlineMin).toBe(30);
  });

  it("ค่าเสียถูกทำความสะอาด (เหมือนค่ากลาง)", () => {
    const ov = cleanTvOverride({ sound: { volume: 999 }, playlist: [{ dept: "nope" }] });
    expect(ov.sound?.volume).toBe(100);
    expect(ov.playlist?.every((p) => (p.dept as string) !== "nope")).toBe(true);
    expect(cleanTvOverride("x")).toEqual({});
    expect(cleanTvOverride([1, 2])).toEqual({});
  });

  it("pickOverride ↔ cleanTvOverride ไปกลับได้ตรงกัน", () => {
    const own = mergeTvSettings(base, { look: { ...base.look, mode: "off" }, playlist: base.playlist.map((p, i) => ({ ...p, on: i === 0 })) });
    const picked = pickOverride(own, ["look", "playlist"]);
    expect(overrideGroups(picked).sort()).toEqual(["look", "playlist"]);
    expect(mergeTvSettings(base, cleanTvOverride(picked))).toEqual(own);
    expect(JSON.stringify(cleanTvOverride(picked))).toBe(JSON.stringify(cleanTvOverride(JSON.parse(JSON.stringify(picked)))));
  });

  it("ทุกช่องของค่าตั้ง (ยกเว้น offlineMin) อยู่ในหัวข้อใดหัวข้อหนึ่ง", () => {
    const covered = new Set(TV_SETTING_GROUP_KEYS.flatMap((g) => TV_SETTING_GROUPS[g].keys));
    const missing = Object.keys(DEFAULT_TV_SETTINGS).filter((k) => !TV_CENTRAL_ONLY_KEYS.includes(k as keyof typeof DEFAULT_TV_SETTINGS) && !covered.has(k as keyof typeof DEFAULT_TV_SETTINGS));
    expect(TV_CENTRAL_ONLY_KEYS.every((k) => !covered.has(k))).toBe(true);
    expect("shift" in cleanTvOverride({ shift: { start: "07:00" }, staleMin: 9 })).toBe(false);
    expect(missing).toEqual([]);
  });

  it("ประกาศเลือกเครื่องได้", () => {
    const live = cleanTvLive({ announce: { id: "1", text: "ประชุม", until: null, at: "2026-12-07T00:00:00Z", devices: ["a"] } });
    expect(live.announce?.devices).toEqual(["a"]);
    expect(announceForDevice(live.announce, "a")?.text).toBe("ประชุม");
    expect(announceForDevice(live.announce, "b")).toBeNull();
    expect(announceForDevice(live.announce, null)?.text).toBe("ประชุม");   // ดูตัวอย่างรวมใน ERP
    const all = cleanTvLive({ announce: { id: "2", text: "ทุกคน", until: null, at: "2026-12-07T00:00:00Z" } });
    expect(all.announce?.devices).toBeUndefined();
    expect(announceForDevice(all.announce, "b")?.text).toBe("ทุกคน");
  });
});
