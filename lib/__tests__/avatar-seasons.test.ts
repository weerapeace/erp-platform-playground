import { describe, it, expect } from "vitest";
import { AVATAR_DEFAULT, normalizeAvatar, type AvatarExtraPart } from "@/lib/avatar-parts";
import {
  activeSeason, applySeason, bkkInputValue, isoFromBkkInput, normalizePick, overlapWith, seasonPartCounts, seasonRangeError,
  seasonStatus, seasonWindow, seasonsOverlap, shiftYears, type AvatarSeason,
} from "@/lib/avatar-seasons";

// เวลาไทย → ms
const bkk = (s: string) => new Date(`${s}+07:00`).getTime();
const iso = (s: string) => new Date(bkk(s)).toISOString();
const season = (o: Partial<AvatarSeason> = {}): AvatarSeason => ({
  id: "s1", name_th: "คริสต์มาส", name_en: "Christmas", tag_id: "tag-x",
  starts_at: iso("2026-12-20T00:00:00"), ends_at: iso("2026-12-27T00:00:00"), repeat_yearly: false,
  cats: ["outfit", "hat", "held", "facc"], seed: 0, early_start_at: null, early_end_at: null, status: "active", ...o,
});
const part = (id: string, cat: AvatarExtraPart["cat"], tags: string[], g: AvatarExtraPart["g"] = null): AvatarExtraPart =>
  ({ id, cat, g, th: id, en: id, src: `/x/${id}.png`, tags });

describe("avatar-seasons · ช่วงเวลา", () => {
  it("ไม่วนซ้ำ: รอเริ่ม → กำลังใช้ → จบแล้ว", () => {
    const s = season();
    expect(seasonStatus(s, bkk("2026-12-19T23:00:00"))).toBe("upcoming");
    expect(seasonStatus(s, bkk("2026-12-22T10:00:00"))).toBe("active");
    expect(seasonStatus(s, bkk("2026-12-27T00:00:01"))).toBe("ended");
    expect(seasonWindow(s, bkk("2026-12-22T10:00:00"))?.occ).toBe("2026-12-20");
  });
  it("วนทุกปี: ปีหน้าใช้วันเดิม · occ เปลี่ยนตามปี", () => {
    const s = season({ repeat_yearly: true });
    const w = seasonWindow(s, bkk("2027-03-01T00:00:00"));
    expect(w?.occ).toBe("2027-12-20");
    expect(seasonStatus(s, bkk("2028-12-25T12:00:00"))).toBe("active");
    expect(seasonWindow(s, bkk("2028-12-25T12:00:00"))?.occ).toBe("2028-12-20");
  });
  it("ข้ามปี (31 ธ.ค. → 2 ม.ค.) วนทุกปีได้", () => {
    const s = season({ starts_at: iso("2026-12-31T00:00:00"), ends_at: iso("2027-01-02T00:00:00"), repeat_yearly: true });
    expect(seasonStatus(s, bkk("2028-01-01T08:00:00"))).toBe("active");
    expect(seasonWindow(s, bkk("2028-01-01T08:00:00"))?.occ).toBe("2027-12-31");
  });
  it("เริ่มตอนนี้ = รอบที่ยังไม่เริ่มเริ่มเร็วขึ้น (occ เดิม)", () => {
    const s = season({ early_start_at: iso("2026-12-15T09:00:00") });
    expect(seasonStatus(s, bkk("2026-12-15T09:30:00"))).toBe("active");
    expect(seasonWindow(s, bkk("2026-12-15T09:30:00"))?.occ).toBe("2026-12-20");
    expect(seasonStatus(s, bkk("2026-12-15T08:30:00"))).toBe("upcoming");
  });
  it("จบก่อนเวลา = รอบนี้จบ · วนทุกปีไปรอบปีหน้า", () => {
    const one = season({ early_end_at: iso("2026-12-23T12:00:00") });
    expect(seasonStatus(one, bkk("2026-12-23T13:00:00"))).toBe("ended");
    const yearly = season({ repeat_yearly: true, early_end_at: iso("2026-12-23T12:00:00") });
    expect(seasonStatus(yearly, bkk("2026-12-23T13:00:00"))).toBe("upcoming");
    expect(seasonWindow(yearly, bkk("2026-12-23T13:00:00"))?.occ).toBe("2027-12-20");
    // ปีหน้าเต็มรอบ (จบก่อนเวลาไม่ตามไป)
    expect(seasonWindow(yearly, bkk("2027-12-25T00:00:00"))?.end).toBe(bkk("2027-12-27T00:00:00"));
  });
  it("activeSeason ข้ามถังขยะ", () => {
    const now = bkk("2026-12-22T00:00:00");
    expect(activeSeason([season({ status: "trash" })], now)).toBeNull();
    expect(activeSeason([season()], now)?.season.id).toBe("s1");
  });
  it("29 ก.พ. ปีที่ไม่มี = 1 มี.ค.", () => {
    expect(new Date(shiftYears(bkk("2028-02-29T10:00:00"), 1) + 7 * 3600_000).toISOString().slice(0, 10)).toBe("2029-03-01");
  });
  it("ช่อง datetime-local เวลาไทย ↔ ISO", () => {
    const v = "2026-12-20T08:30";
    expect(bkkInputValue(isoFromBkkInput(v))).toBe(v);
    expect(isoFromBkkInput("bad")).toBeNull();
  });
  it("ตรวจค่าช่วงเวลา", () => {
    expect(seasonRangeError({ starts_at: iso("2026-12-20T00:00:00"), ends_at: iso("2026-12-19T00:00:00"), repeat_yearly: false })?.th).toContain("หลังวันเริ่ม");
    expect(seasonRangeError({ starts_at: iso("2026-01-01T00:00:00"), ends_at: iso("2027-01-02T00:00:00"), repeat_yearly: true })).not.toBeNull();
    expect(seasonRangeError(season())).toBeNull();
  });
});

describe("avatar-seasons · ห้ามซ้อน", () => {
  const now = bkk("2026-12-01T00:00:00");
  it("ทับกันในปีเดียว = ซ้อน · ติดกันพอดี = ไม่ซ้อน", () => {
    const a = season();
    expect(seasonsOverlap(a, season({ id: "s2", starts_at: iso("2026-12-26T00:00:00"), ends_at: iso("2027-01-02T00:00:00") }), now)).toBe(true);
    expect(seasonsOverlap(a, season({ id: "s2", starts_at: iso("2026-12-27T00:00:00"), ends_at: iso("2027-01-02T00:00:00") }), now)).toBe(false);
  });
  it("วนทุกปีชนกับเทศกาลปีหน้า = ซ้อน", () => {
    const xmas = season({ repeat_yearly: true });
    const next = season({ id: "s2", starts_at: iso("2027-12-24T00:00:00"), ends_at: iso("2027-12-26T00:00:00") });
    expect(seasonsOverlap(xmas, next, now)).toBe(true);
    expect(overlapWith(next, [xmas, next], now)?.id).toBe("s1");
  });
  it("เทศกาลที่จบไปแล้วไม่นับ · ถังขยะไม่นับ", () => {
    const old = season({ id: "s0", starts_at: iso("2025-12-20T00:00:00"), ends_at: iso("2025-12-27T00:00:00") });
    expect(seasonsOverlap(season(), old, now)).toBe(false);
    expect(overlapWith(season(), [season({ id: "s2", status: "trash" })], now)).toBeNull();
  });
});

describe("avatar-seasons · ใส่ชุด", () => {
  const extra = [
    part("u-xo1", "outfit", ["tag-x"]), part("u-xo2", "outfit", ["tag-x"]), part("u-xh1", "hat", ["tag-x"]),
    part("u-xm", "outfit", ["tag-x"], "m"), part("u-other", "outfit", ["tag-y"]),
  ];
  const base = normalizeAvatar({ ...AVATAR_DEFAULT, held: "", facc: "" }, extra);
  const active = { season: season(), window: { start: 0, end: Infinity, occ: "2026-12-20" } };
  it("ไม่มีเทศกาล = ตัวเดิม", () => { expect(applySeason(base, null, { personKey: "p1", extra })).toBe(base); });
  it("ใส่เฉพาะชิ้นในแท็ก ที่เพศนี้ใส่ได้ · หมวดที่ไม่มีชิ้น = ของเดิม", () => {
    const c = applySeason(base, active, { personKey: "p1", extra });
    expect(["u-xo1", "u-xo2"]).toContain(c.outfit);
    expect(c.hat).toBe("u-xh1");
    expect(c.held).toBe(base.held);
    expect(c.hair).toBe(base.hair);
  });
  it("คงที่ต่อคน · กดสุ่มใหม่ได้ · เลือกเองได้", () => {
    const a = applySeason(base, active, { personKey: "p1", extra });
    expect(applySeason(base, active, { personKey: "p1", extra }).outfit).toBe(a.outfit);
    const outs = new Set(Array.from({ length: 12 }, (_, i) => applySeason(base, active, { personKey: "p1", extra, pick: { picks: {}, reroll: i } }).outfit));
    expect(outs.size).toBe(2);
    expect(applySeason(base, active, { personKey: "p1", extra, pick: { picks: { outfit: "u-xo2" }, reroll: 0 } }).outfit).toBe("u-xo2");
    // เลือกชิ้นที่ไม่อยู่ในแท็ก = ไม่สน
    expect(["u-xo1", "u-xo2"]).toContain(applySeason(base, active, { personKey: "p1", extra, pick: { picks: { outfit: "u-other" }, reroll: 0 } }).outfit);
  });
  it("ปิดหมวด = ไม่เปลี่ยนหมวดนั้น และหมวดอื่นไม่เปลี่ยนตาม", () => {
    const all = applySeason(base, active, { personKey: "p9", extra });
    const noHat = applySeason(base, { ...active, season: season({ cats: ["outfit"] }) }, { personKey: "p9", extra });
    expect(noHat.hat).toBe(base.hat);
    expect(noHat.outfit).toBe(all.outfit);
  });
  it("นับชิ้นในแท็กต่อหมวด", () => {
    expect(seasonPartCounts(extra, "tag-x")).toEqual({ outfit: 3, hat: 1, held: 0, facc: 0 });
  });
  it("normalizePick กรองค่าแปลก", () => {
    expect(normalizePick({ picks: { outfit: "u-a", hat: "cap", bad: "u-b" }, reroll: "2" })).toEqual({ picks: { outfit: "u-a" }, reroll: 2 });
    expect(normalizePick(null)).toEqual({ picks: {}, reroll: 0 });
  });
});
