import { describe, it, expect } from "vitest";
import {
  TV_COLS, TV_ROWS, WIDGET_DEFS, WIDGET_TYPES, clampWidget, cleanLayout, layoutProblems, findSpot, overlaps,
  kpiValue, alertValue, isAlert, templateFor, cleanTvSettings, DEFAULT_TV_SETTINGS, isNightAt, offlineCheckPaused,
  activeScreens, workDiff, rowsThatFit, parseTvSoundKey, pickTvSoundKey, alertSoundDue, type TvWidget,
  DEFAULT_TV_LOOK, lookFlags, lookForDept, editorLook,
  rowEvents, cleanTvLive, activeAnnounce, freshSoundTest, popEventsFor, DEFAULT_POP, mergeLook,
} from "@/lib/tv-dashboard";
const R = (id: string, daysOverdue: number | null = null): StatusRow =>
  ({ id, code: id, title: id, owner: null, status: "", statusKey: "", tone: "neutral", due: null, daysOverdue, progress: null, href: `/x/${id}` } as StatusRow);

describe("แอนิเมชันทีละอย่างแยกจอ", () => {
  it("ค่าเฉพาะจอทับค่าหลัก · ค่าเพี้ยนทิ้ง · ว่าง = ไม่เก็บ", () => {
    const base = cleanTvSettings({});
    const dept = base.playlist[0].dept;
    const s = cleanTvSettings({ ...base, playlist: base.playlist.map((p, i) => (i === 0 ? { ...p, look: { scan: false, grid: "x", nope: true } } : i === 1 ? { ...p, look: {} } : p)) });
    expect(s.playlist[0].look).toEqual({ scan: false });
    expect(s.playlist[1].look).toBeUndefined();
    expect(lookForDept(s, dept).scan).toBe(false);
    expect(lookForDept(s, dept).grid).toBe(true);
    expect(lookForDept(s, s.playlist[1].dept).scan).toBe(true);
    expect(mergeLook(DEFAULT_TV_LOOK, null)).toBe(DEFAULT_TV_LOOK);
  });
});

describe("ทีวีรอบ 2: จอเด้ง · ประกาศ · สรุปเช้า", () => {
  it("rowEvents: โหลดแรกไม่เด้ง · งานใหม่ · งานหาย(เสร็จ) · เพิ่งเลยกำหนด", () => {
    const next = new Map([["a", R("a", 1)], ["c", R("c")]]);
    expect(rowEvents(null, next)).toEqual({ added: [], removed: [], late: [] });
    const prev = new Map([["a", R("a", 0)], ["b", R("b")]]);
    const ev = rowEvents(prev, next);
    expect(ev.added.map((r) => r.id)).toEqual(["c"]);
    expect(ev.removed.map((r) => r.id)).toEqual(["b"]);
    expect(ev.late.map((r) => r.id)).toEqual(["a"]);
    expect(rowEvents(new Map([["a", R("a", 2)]]), new Map([["a", R("a", 3)]])).late).toEqual([]);
  });
  it("cleanTvLive: ของเสียทิ้ง · ประกาศว่างทิ้ง", () => {
    expect(cleanTvLive(null)).toEqual({ announce: null, soundTest: null });
    expect(cleanTvLive({ announce: { id: "1", text: "  " } }).announce).toBeNull();
    expect(cleanTvLive({ announce: { id: "1", text: "x".repeat(400), until: null } }).announce?.text.length).toBe(300);
    expect(cleanTvLive({ soundTest: { id: "1", kind: "boom" } }).soundTest).toBeNull();
  });
  it("activeAnnounce: หมดเวลา = หาย · ไม่มีเวลา = ค้าง", () => {
    const now = new Date("2026-12-07T05:00:00Z");
    const a = { id: "1", text: "hi", until: "2026-12-07T06:00:00Z", by: null, at: "" };
    expect(activeAnnounce({ announce: a, soundTest: null }, now)?.text).toBe("hi");
    expect(activeAnnounce({ announce: { ...a, until: "2026-12-07T04:00:00Z" }, soundTest: null }, now)).toBeNull();
    expect(activeAnnounce({ announce: { ...a, until: null }, soundTest: null }, now)?.text).toBe("hi");
    expect(activeAnnounce(null, now)).toBeNull();
  });
  it("freshSoundTest: เกิน 2 นาที = เก่า", () => {
    const now = new Date("2026-12-07T05:00:00Z");
    const t = (at: string) => ({ announce: null, soundTest: { id: "1", kind: "new" as const, dept: null, device: null, at } });
    expect(freshSoundTest(t("2026-12-07T04:59:00Z"), now)).not.toBeNull();
    expect(freshSoundTest(t("2026-12-07T04:50:00Z"), now)).toBeNull();
  });
  it("ค่าตั้งจอเด้ง/สรุปเช้า: ค่าเริ่ม + กรองค่าเพี้ยน · เหตุการณ์ต่อแผนก", () => {
    const d = cleanTvSettings({});
    expect(d.popup).toEqual({ on: true, seconds: 8, max: 3 });
    expect(d.morning).toEqual({ on: true, at: "08:00", seconds: 60 });
    const c = cleanTvSettings({ popup: { on: false, seconds: 99, max: 0 }, morning: { at: "25:99", seconds: 1 } });
    expect(c.popup).toEqual({ on: false, seconds: 30, max: 1 });
    expect(c.morning).toMatchObject({ at: "08:00", seconds: 15 });
    const dept = d.playlist[0].dept;
    expect(popEventsFor(d, dept)).toEqual(DEFAULT_POP);
    const s2 = cleanTvSettings({ ...d, playlist: d.playlist.map((p, i) => (i === 0 ? { ...p, pop: ["late"] } : p)) });
    expect(popEventsFor(s2, dept)).toEqual(["late"]);
  });
});

describe("หน้าตา + แอนิเมชันจอ", () => {
  it("ค่าตั้งเก่าที่ไม่มี look → ได้ค่าที่เจ้าของเลือก (ดิจิทัล · เต็ม)", () => {
    expect(cleanTvSettings({}).look).toEqual(DEFAULT_TV_LOOK);
    expect(cleanTvSettings({ look: { theme: "classic", mode: "lite", grid: false, weird: 1 } }).look).toMatchObject({ theme: "classic", mode: "lite", grid: false, scan: true });
    expect(cleanTvSettings({ look: { theme: "x", mode: "y" } }).look).toMatchObject({ theme: "digital", mode: "full" });
  });
  it("ประหยัดเครื่อง = ตัดเส้นสแกน + พื้นหลังขยับ · ปิด = นิ่งทั้งจอ แต่รูปยังอยู่", () => {
    const lite = lookFlags(DEFAULT_TV_LOOK, "lite");
    expect(lite).toMatchObject({ motion: true, scan: false, grid: false, scroll: true, pulse: true, countUp: true });
    const off = lookFlags(DEFAULT_TV_LOOK, "off");
    expect(off).toMatchObject({ motion: false, scan: false, grid: false, scroll: false, pulse: false, countUp: false, images: true, ticker: true });
    expect(lookFlags({ ...DEFAULT_TV_LOOK, images: false }).bigImages).toBe(false);
  });
  it("จอแผนกตั้งแอนิเมชันแยกได้ · หน้าแก้ layout นิ่งเสมอ", () => {
    const s = cleanTvSettings({ playlist: [{ dept: "production", seconds: 30, on: true, anim: "off" }, { dept: "design", seconds: 30, on: true, anim: "bad" }] });
    expect(s.playlist.find((p) => p.dept === "production")?.anim).toBe("off");
    expect(s.playlist.find((p) => p.dept === "design")?.anim).toBeUndefined();
    expect(lookForDept(s, "production").motion).toBe(false);
    expect(lookForDept(s, "design").scan).toBe(true);
    expect(editorLook(null)).toMatchObject({ theme: "digital", motion: false });
  });
});
import type { DeptSummary, StatusCard, StatusRow } from "@/lib/dept-status";

const row = (id: string, p: Partial<StatusRow> = {}): StatusRow => ({
  id, code: id, title: id, owner: null, status: "s", statusKey: "s", tone: "info", due: null, daysOverdue: null, progress: null, href: "/x", ...p,
});
const card = (p: Partial<StatusCard> = {}): StatusCard => ({
  key: "/a", label: "A", href: "/a", section: null, hasData: true, counts: [], rows: [], totalRows: 0, overdue: 0, noDue: 0, ...p,
});
const sum = (cards: StatusCard[]): DeptSummary => ({
  dept: "production", label: "ผลิต", icon: "i:x", path: "/status/production", generatedAt: "2026-12-06T00:00:00Z",
  totals: { cards: cards.length, withData: cards.filter((c) => c.hasData).length, open: cards.reduce((s, c) => s + c.totalRows, 0), overdue: cards.reduce((s, c) => s + c.overdue, 0), noDue: 0 },
  cards,
});
const W = (p: Partial<TvWidget>): TvWidget => ({ id: "w", type: "kpi", x: 0, y: 0, w: 3, h: 3, ...p });
// เวลาไทย = UTC+7
const bkk = (hhmm: string) => new Date(`2026-12-06T${hhmm}:00+07:00`);

describe("layout", () => {
  it("clampWidget keeps size inside the type's range and on screen", () => {
    const w = clampWidget(W({ type: "kpi", x: 15, y: 8, w: 99, h: 0 }));
    expect(w.w).toBe(WIDGET_DEFS.kpi.max[0]);
    expect(w.h).toBe(WIDGET_DEFS.kpi.min[1]);
    expect(w.x + w.w).toBeLessThanOrEqual(TV_COLS);
    expect(w.y + w.h).toBeLessThanOrEqual(TV_ROWS);
  });
  it("cleanLayout drops unknown widget types and junk", () => {
    const l = cleanLayout({ widgets: [{ type: "bogus" }, { type: "clock", x: 1, y: 1, w: 3, h: 2 }, null] });
    expect(l.widgets).toHaveLength(1);
    expect(l.widgets[0].type).toBe("clock");
    expect(cleanLayout(null).widgets).toEqual([]);
  });
  it("overlap blocks saving; long list only warns", () => {
    const a = W({ id: "a", x: 0, y: 0, w: 4, h: 3 });
    const b = W({ id: "b", x: 2, y: 1, w: 4, h: 3 });
    expect(overlaps(a, b)).toBe(true);
    const ps = layoutProblems({ widgets: [a, b] });
    expect(ps.some((p) => p.kind === "overlap" && p.blocking)).toBe(true);
    const list = W({ id: "l", type: "list", x: 0, y: 0, w: 6, h: 3, limit: 15 });
    const warn = layoutProblems({ widgets: [list] });
    expect(warn).toHaveLength(1);
    expect(warn[0].blocking).toBe(false);
    expect(rowsThatFit(list)).toBeLessThan(15);
    // แถวสุดท้ายต้องไม่โดนตัด: 10 แถว × 56 − 6 ≤ พื้นที่กล่องสูง 6 ช่อง
    const tall = W({ id: "t", type: "list", x: 0, y: 0, w: 8, h: 6 });
    expect(rowsThatFit(tall) * 56 - 6).toBeLessThanOrEqual(6 * (982 / 9) - 94);
  });
  it("touching edges is not overlap", () => {
    expect(overlaps(W({ x: 0, w: 4 }), W({ x: 4, w: 4 }))).toBe(false);
  });
  it("findSpot returns first free place, null when full", () => {
    const full = { widgets: [W({ id: "big", type: "list", x: 0, y: 0, w: 16, h: 9 })] };
    expect(findSpot(full, 2, 2)).toBeNull();
    expect(findSpot({ widgets: [W({ x: 0, y: 0, w: 4, h: 3 })] }, 3, 3)).toEqual({ x: 4, y: 0 });
  });
  it("every template fits the grid without problems", () => {
    for (const d of ["production", "design", "qc", "content", "production-wip"] as const) {
      const t = templateFor(d, sum([card(), card({ key: "/b", href: "/b", label: "B" })]));
      expect(layoutProblems(t).filter((p) => p.blocking)).toEqual([]);
    }
  });
  it("every widget type has a sane default size", () => {
    for (const t of WIDGET_TYPES) {
      const d = WIDGET_DEFS[t];
      expect(d.def[0]).toBeGreaterThanOrEqual(d.min[0]);
      expect(d.def[1]).toBeLessThanOrEqual(d.max[1]);
    }
  });
});

describe("numbers", () => {
  const rows = [row("1", { daysOverdue: 3, statusKey: "missing", tone: "warning" }), row("2", { daysOverdue: 0, statusKey: "ready", tone: "success" }), row("3")];
  const c = card({ rows, totalRows: 120, overdue: 17, noDue: 40, counts: [{ key: "ready", label: "ของครบ", n: 30, tone: "success" }, { key: "missing", label: "ขาด", n: 80, tone: "warning" }] });
  const s = sum([c]);
  it("uses card totals, not the trimmed rows", () => {
    expect(kpiValue(s, W({ card: "/a", metric: "open" }))).toBe(120);
    expect(kpiValue(s, W({ card: "/a", metric: "overdue" }))).toBe(17);
    expect(kpiValue(s, W({ card: "/a", metric: "status", status: "ready" }))).toBe(30);
    expect(kpiValue(s, W({ metric: "open" }))).toBe(120);   // ทั้งแผนก
  });
  it("dueToday counts from rows", () => {
    expect(kpiValue(s, W({ card: "/a", metric: "dueToday" }))).toBe(1);
  });
  it("alert rules", () => {
    expect(isAlert(s, W({ card: "/a", metric: "overdue", alertOver: 0 }))).toBe(true);
    expect(isAlert(s, W({ card: "/a", metric: "overdue", alertOver: 20 }))).toBe(false);
    expect(isAlert(s, W({ card: "/a", metric: "overdue", alertOver: null }))).toBe(false);
    expect(alertValue(s, W({ type: "ready", card: "/a" }))).toBe(80);
    expect(alertValue(s, W({ type: "list", card: "/a" }))).toBe(17);
    expect(isAlert(s, W({ type: "clock", alertOver: 0 }))).toBe(false);
  });
  it("no data = null (not zero)", () => {
    expect(kpiValue(null, W({}))).toBeNull();
    expect(kpiValue(sum([]), W({ metric: "open" }))).toBeNull();
  });
});

describe("settings", () => {
  it("defaults follow the owner's order at 30 seconds", () => {
    const s = cleanTvSettings(undefined);
    expect(s.playlist.filter((p) => p.on).map((p) => p.dept)).toEqual(["production", "design", "qc", "production-wip", "content"]);
    expect(s.playlist.every((p) => p.seconds === 30)).toBe(true);
    expect(s).toEqual(cleanTvSettings(DEFAULT_TV_SETTINGS));
  });
  it("cleans bad values", () => {
    const s = cleanTvSettings({ playlist: [{ dept: "qc", seconds: 2 }, { dept: "qc" }, { dept: "nope" }], resumeMin: 9999, night: { from: "25:00" } });
    expect(s.playlist[0]).toEqual({ dept: "qc", seconds: 10, on: true });
    expect(s.playlist.filter((p) => p.dept === "qc")).toHaveLength(1);
    expect(s.playlist.slice(1).every((p) => !p.on)).toBe(true);
    expect(s.resumeMin).toBe(120);
    expect(s.night.from).toBe(DEFAULT_TV_SETTINGS.night.from);
  });
  it("night crosses midnight (Bangkok time)", () => {
    const n = { on: true, from: "19:00", to: "07:30", mode: "clock" as const };
    expect(isNightAt(n, bkk("23:00"))).toBe(true);
    expect(isNightAt(n, bkk("06:00"))).toBe(true);
    expect(isNightAt(n, bkk("12:00"))).toBe(false);
    expect(isNightAt({ ...n, on: false }, bkk("23:00"))).toBe(false);
    expect(offlineCheckPaused(n, bkk("07:40"), 15)).toBe(true);
    expect(offlineCheckPaused(n, bkk("08:00"), 15)).toBe(false);
  });
  it("playlist skips empty screens but never goes fully black", () => {
    const s = cleanTvSettings(undefined);
    const screens = [
      { dept: "production" as const, summary: sum([card({ totalRows: 3 })]) },
      { dept: "qc" as const, summary: sum([]) },
    ];
    expect(activeScreens(s, screens).map((x) => x.dept)).toEqual(["production"]);
    expect(activeScreens({ ...s, skipEmpty: false }, screens).map((x) => x.dept)).toEqual(["production", "qc"]);
    expect(activeScreens(s, [{ dept: "qc" as const, summary: null }])).toHaveLength(1);
  });
  it("sound settings default + clean", () => {
    const d = cleanTvSettings({});
    expect(d.sound).toMatchObject({ alert: true, alertRepeatMin: 15, alertIgnoreQuiet: true, stale: false });
    expect(cleanTvSettings({ sound: { alertRepeatMin: 0, alert: false, stale: true } }).sound).toMatchObject({ alertRepeatMin: 0, alert: false, stale: true });
    expect(cleanTvSettings({ sound: { alertRepeatMin: 2 } }).sound.alertRepeatMin).toBe(5);
  });
  it("tv sound keys: general, per-dept, fallback", () => {
    expect(parseTvSoundKey("alert")).toEqual({ kind: "alert", dept: null });
    expect(parseTvSoundKey("done@production")).toEqual({ kind: "done", dept: "production" });
    expect(parseTvSoundKey("done@nope")).toBeNull();
    expect(parseTvSoundKey("boom")).toBeNull();
    expect(parseTvSoundKey("new@production@x")).toBeNull();
    const has = (k: string) => k === "done" || k === "new@qc";
    expect(pickTvSoundKey(has, "new", "qc")).toBe("new@qc");
    expect(pickTvSoundKey(has, "done", "qc")).toBe("done");
    expect(pickTvSoundKey(has, "alert", "qc")).toBeNull();
  });
  it("alert sound: new red box now, repeat after N min, never on first load", () => {
    const a = new Set(["w1"]), ab = new Set(["w1", "w2"]);
    expect(alertSoundDue(null, a, null, 0, 15)).toBe(false);
    expect(alertSoundDue(new Set(), a, null, 0, 15)).toBe(true);
    expect(alertSoundDue(a, ab, 0, 1000, 15)).toBe(true);
    expect(alertSoundDue(a, a, 0, 14 * 60_000, 15)).toBe(false);
    expect(alertSoundDue(a, a, 0, 15 * 60_000, 15)).toBe(true);
    expect(alertSoundDue(a, a, 0, 99 * 60_000, 0)).toBe(false);
    expect(alertSoundDue(a, new Set(), 0, 99 * 60_000, 15)).toBe(false);
  });
  it("workDiff counts new and finished work", () => {
    expect(workDiff(null, new Set(["a"]))).toEqual({ added: 0, removed: 0 });
    expect(workDiff(new Set(["a", "b"]), new Set(["b", "c", "d"]))).toEqual({ added: 2, removed: 1 });
  });
});
