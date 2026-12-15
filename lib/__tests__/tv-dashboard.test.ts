import { describe, it, expect } from "vitest";
import { bkkDayRange, cheerStep, cheerText, cleanGoalX, goalLookOf, goalStreak, goalTargetX, planTargetFor, ymdDow, ymdShift, type TvGoalFeed } from "@/lib/tv-goal";
import {
  TV_COLS, TV_ROWS, WIDGET_DEFS, WIDGET_TYPES, clampWidget, cleanLayout, layoutProblems, findSpot, overlaps,
  kpiValue, alertValue, isAlert, templateFor, cleanTvSettings, DEFAULT_TV_SETTINGS, isNightAt, offlineCheckPaused,
  activeScreens, workDiff, goalStateX, rowsThatFit, parseTvSoundKey, pickTvSoundKey, alertSoundDue, type TvWidget,
  DEFAULT_TV_LOOK, lookFlags, lookForDept, editorLook, boxLook, calendarFit,
  rowEvents, cleanTvLive, activeAnnounce, freshSoundTest, popEventsFor, DEFAULT_POP, mergeLook,
  calendarDays, calendarRange, bucketByDue, calItemFit, rowsForTv,
  cleanTvUrgent, urgentState, activeUrgent, urgentForFeed, type TvUrgent, cleanUrgentAnim, urgentAnimOf, DEFAULT_URGENT_ANIM,
  layoutPages, pageWidgets, tvPageCount, deptCycleSeconds, pageSeconds, nextSlide, addPage, duplicatePage, removePage, patchPage, movePage, moveWidgetToPage, setRotate, DEFAULT_TV_PAGE,
  DEFAULT_TV_HEAD, headForLayout, setLayoutHead,
} from "@/lib/tv-dashboard";
const R = (id: string, daysOverdue: number | null = null): StatusRow =>
  ({ id, code: id, title: id, owner: null, status: "", statusKey: "", tone: "neutral", due: null, daysOverdue, progress: null, href: `/x/${id}` } as StatusRow);

describe("แอนิเมชันต่อกล่อง + ปฏิทินขยายเด่น", () => {
  it("กล่องตั้งแอนิเมชันเอง · หน้าจัดจอหยุด = นิ่ง · ค่าเพี้ยนทิ้ง", () => {
    const L = lookFlags(DEFAULT_TV_LOOK, "off");
    expect(boxLook(L, {}).motion).toBe(false);
    expect(boxLook(L, { anim: "full" }).scroll).toBe(true);
    expect(boxLook({ ...L, frozen: true }, { anim: "full" }).motion).toBe(false);
    expect(boxLook(lookFlags(DEFAULT_TV_LOOK, "full"), { anim: "off" }).pulse).toBe(false);
    const lay = cleanLayout({ widgets: [{ id: "a", type: "calendar", x: 0, y: 0, w: 8, h: 6, anim: "zzz", calAnim: "none", calImg: 999, calQty: 10 }] });
    expect(lay.widgets[0]).toMatchObject({ calAnim: "none", calImg: 150, calQty: 40 });
    expect(lay.widgets[0].anim).toBeUndefined();
  });
  it("รูปใหญ่ขึ้น = งานต่อช่องลดลง · เล็กลง = ย่อรูป", () => {
    const base = { w: 8, h: 6, calMode: "month" as const };
    const a = calendarFit(base, 5), big = calendarFit({ ...base, calImg: 150 }, 5), small = calendarFit({ ...base, calImg: 50 }, 5);
    expect(big.n).toBeLessThanOrEqual(a.n);
    expect(small.size).toBeLessThan(a.size);
  });
});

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

describe("ปฏิทินทีวี (เริ่มวันจันทร์ · เวลาไทย)", () => {
  // 2026-12-07 = จันทร์ · ธ.ค. 2569 เริ่มวันอังคาร 1 → ช่องแรก = จ 30 พ.ย.
  it("ทั้งเดือน: เริ่มจันทร์ ครบสัปดาห์ · ช่องนอกเดือนจาง · วันนี้ถูกต้อง", () => {
    const ds = calendarDays(new Date("2026-12-07T05:00:00Z"), "month");
    expect(ds.length % 7).toBe(0);
    expect(ds[0]).toMatchObject({ ymd: "2026-11-30", dow: 0, inMonth: false });
    expect(ds[1]).toMatchObject({ ymd: "2026-12-01", day: 1, dow: 1, inMonth: true });
    expect(ds[ds.length - 1].dow).toBe(6);
    expect(ds.filter((d) => d.inMonth).length).toBe(31);
    expect(ds.find((d) => d.isToday)?.ymd).toBe("2026-12-07");
    expect(ds.filter((d) => d.isPast && d.inMonth).map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ds.length).toBe(35);
  });
  it("timezone: 23:30 UTC = เช้าวันใหม่ไทย → ข้ามเดือนตามเวลาไทย", () => {
    // 2026-11-30T17:30Z = 1 ธ.ค. 00:30 ไทย → ต้องเป็นเดือน ธ.ค. แล้ว
    const ds = calendarDays(new Date("2026-11-30T17:30:00Z"), "month");
    expect(ds.find((d) => d.isToday)?.ymd).toBe("2026-12-01");
    expect(ds.filter((d) => d.inMonth)[0].ymd).toBe("2026-12-01");
    // 16:59Z = 23:59 ไทย ยังเป็น 30 พ.ย.
    expect(calendarDays(new Date("2026-11-30T16:59:00Z"), "month").find((d) => d.isToday)?.ymd).toBe("2026-11-30");
  });
  it("เดือนที่เริ่มวันจันทร์ / ก.พ. 28 วันพอดี 4 แถว", () => {
    const feb = calendarDays(new Date("2027-02-10T03:00:00Z"), "month"); // 1 ก.พ. 2027 = จันทร์
    expect(feb[0].ymd).toBe("2027-02-01");
    expect(feb.length).toBe(28);
    const aug = calendarDays(new Date("2026-08-15T03:00:00Z"), "month"); // 1 ส.ค. 2026 = เสาร์ → 6 แถว
    expect(aug.length).toBe(42);
    expect(aug[0].ymd).toBe("2026-07-27");
  });
  it("สัปดาห์เดียว: จันทร์-อาทิตย์ของสัปดาห์นี้ แม้วันนี้เป็นอาทิตย์ · ข้ามเดือน", () => {
    const wk = calendarDays(new Date("2026-12-06T05:00:00Z"), "week"); // อาทิตย์ 6 ธ.ค.
    expect(wk.map((d) => d.ymd)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(wk.every((d) => d.inMonth)).toBe(true);
    expect(wk[6].isToday).toBe(true);
    expect(calendarRange(new Date("2026-12-07T05:00:00Z"), "week")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
  });
  it("จัดงานลงวันตาม due · ก่อนช่องแรก = before · ไม่มีกำหนด = ข้าม", () => {
    const ds = calendarDays(new Date("2026-12-07T05:00:00Z"), "week");
    const rows = [{ ...R("a", 0), due: "2026-12-07" }, { ...R("b", -3), due: "2026-12-10" }, { ...R("c", 20), due: "2026-11-17" }, R("d")];
    const { byDay, before } = bucketByDue(rows, ds);
    expect(byDay.get("2026-12-07")!.map((r) => r.id)).toEqual(["a"]);
    expect(byDay.get("2026-12-10")!.map((r) => r.id)).toEqual(["b"]);
    expect(before.map((r) => r.id)).toEqual(["c"]);
  });
  it("ขนาดรูป: ช่องกว้างใส่ได้หลายรูป · ช่องเล็กเหลือ 1 · ไม่เกิน maxN", () => {
    expect(calItemFit(240, 120, 3).n).toBe(3);
    expect(calItemFit(60, 60, 3)).toMatchObject({ n: 1 });
    const tall = calItemFit(180, 600, 4);
    expect(tall.n).toBe(4);
    expect(tall.size).toBeGreaterThanOrEqual(80);
    expect(calItemFit(240, 120, 3, 48).n).toBeLessThanOrEqual(3);
  });
  it("แถวส่งทีวี: 40 แถวแรก + งานในช่วงปฏิทิน · cleanLayout เก็บโหมด/เปิดปิดชื่อรหัส", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ ...R(`r${i}`), due: i < 50 ? "2026-10-01" : "2026-12-15" }));
    expect(rowsForTv(rows, 40).length).toBe(40);
    expect(rowsForTv(rows, 40, { from: "2026-11-30", to: "2027-01-03" }).length).toBe(50);
    const l = cleanLayout({ widgets: [{ id: "c", type: "calendar", x: 0, y: 0, w: 8, h: 5, calMode: "week", showCode: true, showName: "yes" }] });
    expect(l.widgets[0]).toMatchObject({ calMode: "week", showCode: true });
    expect(l.widgets[0].showName).toBeUndefined();
    expect(cleanLayout({ widgets: [{ id: "c", type: "calendar", x: 0, y: 0, w: 8, h: 5, calMode: "year" }] }).widgets[0].calMode).toBeUndefined();
    expect(layoutProblems({ widgets: [{ id: "c", type: "calendar", x: 0, y: 0, w: 8, h: 4 } as TvWidget] }).some((p) => p.kind === "small")).toBe(true);
  });
});

describe("ประกาศด่วน", () => {
  const now = new Date("2026-12-08T05:00:00Z");
  const U = (p: Partial<TvUrgent>): TvUrgent => cleanTvUrgent({ id: "u1", title: "ด่วน", startAt: "2026-12-08T04:00:00Z", by: "เอ", ...p })!;
  it("ทำความสะอาด: ไม่มีหัวข้อ = ทิ้ง · จำนวนติดลบ/ตัวอักษรเป็นว่าง · จำกัดจำนวน", () => {
    expect(cleanTvUrgent({ id: "x", title: "  " })).toBeNull();
    const u = cleanTvUrgent({ id: "x", title: "ส่งของ", items: [{ code: "A1", name: "กระเป๋า", qty: "120", unit: "ใบ" }, { name: "", code: "" }, { name: "ผ้า", qty: -3 }], images: ["k1", "", 5], devices: ["d1", 2] })!;
    expect(u.items).toHaveLength(2);
    expect(u.items[0].qty).toBe(120);
    expect(u.items[1].qty).toBeNull();
    expect(u.images).toEqual(["k1"]);
    expect(u.devices).toEqual(["d1"]);
    expect(cleanTvUrgent({ id: "x", title: "t", items: Array.from({ length: 12 }, (_, i) => ({ name: `n${i}` })) })!.items).toHaveLength(8);
  });
  it("สถานะ: ตั้งเวลา / ขึ้นจอ / หมดเวลา / เอาลง / ถังขยะ", () => {
    expect(urgentState(U({}), now)).toBe("live");
    expect(urgentState(U({ startAt: "2026-12-08T06:00:00Z" }), now)).toBe("scheduled");
    expect(urgentState(U({ until: "2026-12-08T04:30:00Z" }), now)).toBe("ended");
    expect(urgentState(U({ endedAt: "2026-12-08T04:10:00Z" }), now)).toBe("ended");
    expect(urgentState(U({ deletedAt: "2026-12-08T04:10:00Z", endedAt: "2026-12-08T04:10:00Z" }), now)).toBe("trash");
  });
  it("ขึ้นเฉพาะเครื่องที่เลือก · ดูตัวอย่างรวมเห็นทุกอัน · ล่าสุดก่อน · ส่งไปทีวีเก็บอันตั้งเวลาไว้", () => {
    const live = cleanTvLive({ announce: null, soundTest: null, urgent: [
      U({ id: "a", devices: ["d1"] }), U({ id: "b", startAt: "2026-12-08T04:30:00Z" }), U({ id: "c", startAt: "2026-12-08T09:00:00Z" }), U({ id: "d", endedAt: "2026-12-08T04:40:00Z" }),
    ] });
    expect(activeUrgent(live, now, "d2").map((u) => u.id)).toEqual(["b"]);
    expect(activeUrgent(live, now, "d1").map((u) => u.id)).toEqual(["b", "a"]);
    expect(activeUrgent(live, now, null).map((u) => u.id)).toEqual(["b", "a"]);
    expect(urgentForFeed(live.urgent, "d2", now).map((u) => u.id)).toEqual(["b", "c"]);
    expect(cleanTvLive({ announce: null, soundTest: null }).urgent).toBeUndefined();
  });
});

describe("แอนิเมชันประกาศด่วน", () => {
  it("ค่าเพี้ยนทิ้ง · เรียงตามลำดับมาตรฐาน · ตั้งเอง > ค่ากลาง > ค่าระบบ", () => {
    expect(cleanUrgentAnim({ enter: "zzz", loop: ["bar", "x", "ring"], calmAfter: 9999 })).toEqual({ enter: [], loop: ["ring", "bar"], calmAfter: 600 });
    // ของเก่า enter ข้อความเดียว → อาร์เรย์ · "none" ทิ้ง · ตอนขึ้นหลายแบบเรียงตามลำดับมาตรฐาน · ธีม original = ไม่เก็บ
    expect(cleanUrgentAnim({ enter: "drop", loop: [], calmAfter: 0 })!.enter).toEqual(["drop"]);
    expect(cleanUrgentAnim({ enter: "none", loop: [], calmAfter: 0 })!.enter).toEqual([]);
    expect(cleanUrgentAnim({ enter: ["fade", "pop", "x"], loop: [], calmAfter: -1, theme: "neon" })).toEqual({ enter: ["pop", "fade"], loop: [], calmAfter: -1, theme: "neon" });
    expect(cleanUrgentAnim({ enter: ["pop"], loop: [], theme: "original" })).not.toHaveProperty("theme");
    expect(cleanUrgentAnim({})!.enter).toEqual(DEFAULT_URGENT_ANIM.enter);
    expect(cleanUrgentAnim(null)).toBeNull();
    const own = { enter: ["drop" as const], loop: [], calmAfter: 0 };
    const mid = { enter: ["slide" as const], loop: ["ring" as const], calmAfter: 30 };
    expect(urgentAnimOf({ anim: own }, { urgentAnim: mid })).toBe(own);
    expect(urgentAnimOf({}, { urgentAnim: mid })).toBe(mid);
    expect(urgentAnimOf({}, null)).toBe(DEFAULT_URGENT_ANIM);
    expect(cleanTvUrgent({ id: "a", title: "t", anim: own })!.anim).toEqual(own);
    expect(cleanTvLive({ announce: null, soundTest: null, urgentAnim: mid }).urgentAnim).toEqual(mid);
  });
});

describe("หลายหน้าต่อจอแผนก (pages + pg)", () => {
  const k = (id: string, x: number, pg?: number) => ({ id, type: "kpi", x, y: 0, w: 3, h: 2, pg });
  it("layout เก่า (ไม่มี pages) = หน้าเดียว · JSON เหมือนเดิม · pg ที่ค้างอยู่ถูกตัดทิ้ง", () => {
    const old = cleanLayout({ widgets: [k("a", 0), k("b", 4, 3)] });
    expect(old.pages).toBeUndefined();
    expect(old.rotate).toBeUndefined();
    expect(old.widgets.every((w) => w.pg === undefined)).toBe(true);
    expect(layoutPages(old)).toEqual([DEFAULT_TV_PAGE]);
    expect(tvPageCount(old)).toBe(1);
    expect(deptCycleSeconds(old, 45)).toBe(45);
    expect(pageSeconds(old, 0, 45)).toBe(45);
  });
  it("cleanLayout ตรวจหน้า: วินาที 10–600 · การเปลี่ยนหน้าแปลก = slide · ชื่อว่าง = หน้า N · pg เกินหน้า = หน้าสุดท้าย", () => {
    const l = cleanLayout({
      pages: [{ name: "ภาพรวม", seconds: 3, transition: "fade" }, { name: "", seconds: 9999, transition: "spin" }, "x"],
      widgets: [k("a", 0, 0), k("b", 0, 1), k("c", 0, 7), k("d", 4, -2)],
      rotate: false,
    });
    expect(l.pages).toEqual([{ name: "ภาพรวม", seconds: 10, transition: "fade" }, { name: "หน้า 2", seconds: 600, transition: "slide" }]);
    expect(l.widgets.map((w) => w.pg)).toEqual([undefined, 1, 1, undefined]);
    expect(l.rotate).toBe(false);
    expect(tvPageCount(l)).toBe(1);
    expect(deptCycleSeconds(l, 30)).toBe(30);
  });
  it("ทับกันได้ถ้าอยู่คนละหน้า · หน้าเดียวกันยังห้าม · findSpot ดูเฉพาะหน้านั้น", () => {
    const l = cleanLayout({ pages: [{ name: "1", seconds: 15 }, { name: "2", seconds: 20 }], widgets: [k("a", 0, 0), k("b", 0, 1)] });
    expect(layoutProblems(l).filter((p) => p.blocking)).toEqual([]);
    const bad = cleanLayout({ pages: [{ name: "1" }, { name: "2" }], widgets: [k("a", 0, 1), k("b", 1, 1)] });
    expect(layoutProblems(bad).some((p) => p.kind === "overlap" && p.msg.startsWith('"2 › '))).toBe(true);
    expect(findSpot(l, 3, 2, undefined, 1)).toEqual({ x: 3, y: 0 });
    expect(findSpot(l, 3, 2, undefined, 0)).toEqual({ x: 3, y: 0 });
    expect(findSpot({ widgets: [] }, 3, 2, undefined, 1)).toEqual({ x: 0, y: 0 });
  });
  it("เวลา: หลายหน้า = รวมทุกหน้า · หน้าถัดไป/แผนกถัดไป", () => {
    const l = cleanLayout({ pages: [{ name: "a", seconds: 20 }, { name: "b", seconds: 15 }, { name: "c", seconds: 25 }], widgets: [] });
    expect(deptCycleSeconds(l, 30)).toBe(60);
    expect(pageSeconds(l, 1, 30)).toBe(15);
    expect(pageSeconds(l, 9, 30)).toBe(25);
    expect(nextSlide(0, 3, 0, 4)).toEqual({ pg: 1, dept: 0, newDept: false });
    expect(nextSlide(2, 3, 3, 4)).toEqual({ pg: 0, dept: 0, newDept: true });
    expect(nextSlide(2, 3, 0, 1)).toEqual({ pg: 0, dept: 0, newDept: false });
    expect(nextSlide(0, 1, 1, 2)).toEqual({ pg: 0, dept: 0, newDept: true });
  });
  it("เพิ่ม · ทำสำเนา · ลบ · เปลี่ยนชื่อ/วินาที · สลับลำดับ · ย้ายกล่องไปหน้าอื่น", () => {
    const base = cleanLayout({ widgets: [k("a", 0), k("b", 4)] });
    const two = addPage(base)!;
    expect(layoutPages(two).map((p) => p.name)).toEqual(["หน้า 1", "หน้า 2"]);
    expect(pageWidgets(two, 1)).toEqual([]);
    const dup = duplicatePage(two, 0)!;
    expect(layoutPages(dup).map((p) => p.name)).toEqual(["หน้า 1", "หน้า 1 (สำเนา)", "หน้า 2"]);
    expect(pageWidgets(dup, 1).length).toBe(2);
    expect(pageWidgets(dup, 1).some((w) => w.id === "a")).toBe(false);
    expect(cleanLayout(dup)).toEqual(dup);
    const moved = moveWidgetToPage(dup, "a", 2)!;
    expect(pageWidgets(moved, 2).map((w) => [w.id, w.x])).toEqual([["a", 0]]);
    const del = removePage(moved, 1)!;
    expect(layoutPages(del).length).toBe(2);
    expect(del.widgets.map((w) => [w.id, w.pg ?? 0])).toEqual([["a", 1], ["b", 0]]);
    expect(removePage(base, 0)).toBeNull();
    const named = patchPage(del, 1, { name: "กราฟ", seconds: 5, transition: "none" });
    expect(layoutPages(named)[1]).toEqual({ name: "กราฟ", seconds: 10, transition: "none" });
    const swapped = movePage(named, 1, 0);
    expect(layoutPages(swapped).map((p) => p.name)).toEqual(["กราฟ", "หน้า 1"]);
    expect(swapped.widgets.map((w) => [w.id, w.pg ?? 0])).toEqual([["a", 0], ["b", 1]]);
    const off = setRotate(swapped, false);
    expect(off.rotate).toBe(false);
    expect(setRotate(off, true).rotate).toBeUndefined();
  });
  it("ย้ายไปหน้าที่ตำแหน่งเดิมไม่ว่าง → ที่ว่างแรก · เต็ม = null · ครบ 10 หน้า = เพิ่มไม่ได้", () => {
    const l = cleanLayout({ pages: [{ name: "1" }, { name: "2" }], widgets: [k("a", 0, 0), k("b", 0, 1)] });
    expect(pageWidgets(moveWidgetToPage(l, "a", 1)!, 1).find((w) => w.id === "a")).toMatchObject({ x: 3, y: 0 });
    const full = cleanLayout({ pages: [{ name: "1" }, { name: "2" }], widgets: [k("a", 0, 0), { id: "big", type: "list", x: 0, y: 0, w: 16, h: 9, pg: 1 }] });
    expect(moveWidgetToPage(full, "a", 1)).toBeNull();
    let many = cleanLayout({ widgets: [] });
    for (let i = 0; i < 20; i++) many = addPage(many) ?? many;
    expect(layoutPages(many).length).toBe(10);
    expect(addPage(many)).toBeNull();
  });
});

// ── กล่องนาฬิกา (เจ้าของเลือก 2026-12-15) · lib/tv-clock ──
import {
  cleanClock, clockSeconds, clockText, clockDateText, handAngles, cleanShift, shiftEvents, DEFAULT_TV_SHIFT,
  hourglassState, countdownFrac, hgIsRed, fmtLeft, autoBottomText, nextAt, bkkMidnight,
} from "@/lib/tv-clock";
/** เวลาไทย → Date (ไม่พึ่ง timezone ของเครื่องที่รันเทสต์) */
const BKK = (s: string) => new Date(`${s}+07:00`);

describe("นาฬิกา: ค่าตั้งกล่อง (cleanClock)", () => {
  it("ไม่มีค่า = undefined (กล่องเก่าวาดแบบเดิม) · ค่าเพี้ยนทิ้ง · ช่องค่าเริ่มไม่เก็บ", () => {
    expect(cleanClock(undefined)).toBeUndefined();
    expect(cleanClock("x")).toBeUndefined();
    expect(cleanClock([])).toBeUndefined();
    expect(cleanClock({})).toEqual({ style: "digital", date: "full", zones: ["th"] });
    const c = cleanClock({ style: "watch", format: "bad", date: "short", zones: ["cn", "th", "cn", "us"], numColor: "#ABCDEF", dateColor: "red", dial: "sport", tone: "rose", sweep: false, logo: true, hgRed: true, top: "  ", bottom: "พัก 12:00" });
    expect(c).toEqual({ style: "watch", date: "short", zones: ["cn", "th"], numColor: "#abcdef", dial: "sport", tone: "rose", sweep: false, logo: true, bottom: "พัก 12:00" });
  });
  it("cleanLayout: clk เก็บเฉพาะกล่องนาฬิกา · cdLook เฉพาะนับถอยหลัง · layout เก่าไม่มี clk", () => {
    const l = cleanLayout({ widgets: [
      { id: "a", type: "clock", x: 0, y: 0, w: 3, h: 2, clk: { style: "hourglass", hgTarget: "lunch" } },
      { id: "b", type: "text", x: 4, y: 0, w: 3, h: 2, clk: { style: "watch" }, cdLook: "hourglass" },
      { id: "c", type: "countdown", x: 8, y: 0, w: 3, h: 2, cdLook: "hourglass" },
      { id: "d", type: "clock", x: 12, y: 0, w: 3, h: 2 },
    ] });
    expect(l.widgets[0].clk).toEqual({ style: "hourglass", date: "full", zones: ["th"], hgTarget: "lunch" });
    expect(l.widgets[1].clk).toBeUndefined();
    expect(l.widgets[1].cdLook).toBeUndefined();
    expect(l.widgets[2].cdLook).toBe("hourglass");
    expect(l.widgets[3].clk).toBeUndefined();
  });
  it("วินาที: ตั้งรูปแบบเอง = ตามนั้น · ไม่ตั้ง = ตามสวิตช์จอ (กล่องเก่า)", () => {
    expect(clockSeconds("hms", false)).toBe(true);
    expect(clockSeconds("hm", true)).toBe(false);
    expect(clockSeconds("12h", true)).toBe(false);
    expect(clockSeconds(undefined, true)).toBe(true);
    expect(clockSeconds(undefined, false)).toBe(false);
  });
});

describe("นาฬิกา: รูปแบบเวลา + วันที่ (เวลาไทย)", () => {
  const d = BKK("2026-12-16T14:35:08");
  it("4 รูปแบบ + เวลาจีนเร็วกว่า 1 ชม.", () => {
    expect(clockText(d, "hm")).toBe("14:35");
    expect(clockText(d, "hms")).toBe("14:35:08");
    expect(clockText(d, "12h")).toBe("2:35 PM");
    expect(clockText(d, "thai")).toBe("14.35 น.");
    expect(clockText(d, "hm", "cn")).toBe("15:35");
    expect(clockText(BKK("2026-12-16T00:05:00"), "12h")).toBe("12:05 AM");
    expect(clockText(BKK("2026-12-16T12:00:00"), "12h")).toBe("12:00 PM");
  });
  it("วันที่ไทยเต็ม/สั้น (พ.ศ.) · ตอนเที่ยงคืน UTC ยังเป็นวันไทยที่ถูก", () => {
    expect(clockDateText(d, "full", "th", "th")).toBe("พุธที่ 16 ธันวาคม");
    expect(clockDateText(d, "short", "th", "th")).toBe("16/12/69");
    expect(clockDateText(d, "short", "th", "en")).toBe("16/12/26");
    expect(clockDateText(d, "full", "th", "en")).toBe("Wednesday 16 December");
    expect(clockDateText(d, "none")).toBe("");
    // 23:30 ไทย 31 ธ.ค. = 16:30 UTC · จีนข้ามปีแล้ว (00:30 1 ม.ค.)
    const nye = BKK("2026-12-31T23:30:00");
    expect(clockDateText(nye, "short", "th", "th")).toBe("31/12/69");
    expect(clockDateText(nye, "short", "cn", "th")).toBe("01/01/70");
  });
  it("มุมเข็ม", () => {
    expect(handAngles(BKK("2026-12-16T03:00:00"))).toEqual({ h: 90, m: 0, s: 0 });
    expect(handAngles(BKK("2026-12-16T15:30:30")).m).toBeCloseTo(183, 5);
  });
});

describe("นาฬิกา: เวลางาน + นาฬิกาทราย", () => {
  it("cleanShift: ค่าเริ่ม · เลิกก่อนเริ่ม = ค่าเริ่ม · พักผิดทิ้ง · พักเที่ยงได้ช่วงเดียว · เรียงเวลา", () => {
    expect(cleanShift(undefined)).toEqual(DEFAULT_TV_SHIFT);
    expect(cleanShift({ start: "18:00", end: "08:00" })).toEqual(DEFAULT_TV_SHIFT);
    const s = cleanShift({ start: "08:00", end: "17:00", breaks: [
      { label: "บ่าย", from: "15:00", to: "15:15", lunch: true },
      { label: "เที่ยง", from: "12:00", to: "13:00", lunch: true },
      { label: "ผิด", from: "13:00", to: "12:00" },
      { label: "นอกเวลา", from: "07:00", to: "07:30" },
      { label: "x", from: "25:00", to: "26:00" },
    ] });
    expect(s.breaks.map((b) => b.label)).toEqual(["เที่ยง", "บ่าย"]);
    expect(s.breaks.filter((b) => b.lunch).map((b) => b.label)).toEqual(["บ่าย"]);
    expect(shiftEvents(s).map((e) => `${e.kind}@${e.min}`)).toEqual(["start@480", "break@720", "back@780", "break@900", "back@915", "end@1020"]);
  });
  it("เที่ยงคืนไทย + ครั้งถัดไป (ไม่เพี้ยนเพราะ UTC)", () => {
    const now = BKK("2026-12-16T06:30:00").getTime();   // = 23:30 UTC วันก่อน
    expect(bkkMidnight(now)).toBe(BKK("2026-12-16T00:00:00").getTime());
    expect(nextAt(8 * 60, now)).toBe(BKK("2026-12-16T08:00:00").getTime());
    expect(nextAt(6 * 60, now)).toBe(BKK("2026-12-17T06:00:00").getTime());
  });
  const S = DEFAULT_TV_SHIFT;   // 08:00 · พักเที่ยง 12:00–13:00 · 17:30
  it("ช่วงถัดไปอัตโนมัติ: 11:35 → พักเที่ยง 12:00 · ทรายจาก 08:00", () => {
    const now = BKK("2026-12-16T11:35:00").getTime();
    const h = hourglassState({ hgTarget: "next" }, S, now)!;
    expect(h.at).toBe(BKK("2026-12-16T12:00:00").getTime());
    expect(h.from).toBe(BKK("2026-12-16T08:00:00").getTime());
    expect(h.label).toBe("พักเที่ยง 12:00");
    expect(h.left).toBe(25 * 60_000);
    expect(h.frac).toBeCloseTo(25 / 240, 5);
  });
  it("ช่วงถัดไป: ระหว่างพัก → กลับเข้างาน · หลังเลิก → เริ่มงานพรุ่งนี้ (ครบเวลา = พลิกไปช่วงใหม่ key เปลี่ยน)", () => {
    const inLunch = hourglassState({}, S, BKK("2026-12-16T12:20:00").getTime())!;
    expect(inLunch.label).toBe("กลับเข้างาน 13:00");
    expect(inLunch.from).toBe(BKK("2026-12-16T12:00:00").getTime());
    const night = hourglassState({}, S, BKK("2026-12-16T22:00:00").getTime())!;
    expect(night.at).toBe(BKK("2026-12-17T08:00:00").getTime());
    expect(night.from).toBe(BKK("2026-12-16T17:30:00").getTime());
    const justBefore = hourglassState({}, S, BKK("2026-12-16T11:59:59").getTime())!;
    const atNoon = hourglassState({}, S, BKK("2026-12-16T12:00:00").getTime())!;
    expect(justBefore.key).not.toBe(atNoon.key);
    expect(atNoon.frac).toBe(1);
  });
  it("พักเที่ยง / เลิกงาน / เวลาตั้งเอง · ไม่มีพักเที่ยง = null · ป้ายตั้งเอง", () => {
    const now = BKK("2026-12-16T13:30:00").getTime();
    expect(hourglassState({ hgTarget: "lunch" }, S, now)!.at).toBe(BKK("2026-12-17T12:00:00").getTime());
    expect(hourglassState({ hgTarget: "end" }, S, now)!.label).toBe("เลิกงาน 17:30");
    expect(hourglassState({ hgTarget: "custom", hgAt: "15:00", hgLabel: "ส่งของ" }, S, now)).toMatchObject({ at: BKK("2026-12-16T15:00:00").getTime(), label: "ส่งของ" });
    expect(hourglassState({ hgTarget: "custom" }, S, now)).toBeNull();
    expect(hourglassState({ hgTarget: "lunch" }, { ...S, breaks: [] }, now)).toBeNull();
  });
  it("5 นาทีสุดท้ายแดง · เวลาที่เหลือ · ทรายกล่องนับถอยหลัง", () => {
    expect(hgIsRed(5 * 60_000)).toBe(true);
    expect(hgIsRed(5 * 60_000 + 1)).toBe(false);
    expect(hgIsRed(0)).toBe(false);
    expect(fmtLeft(25 * 60_000 + 8000)).toBe("25:08");
    expect(fmtLeft(3600_000 + 25 * 60_000 + 8000)).toBe("1:25:08");
    expect(fmtLeft(-5)).toBe("00:00");
    expect(countdownFrac(30 * 60_000)).toBeCloseTo(0.5, 5);
    expect(countdownFrac(12 * 3600_000)).toBeCloseTo(0.5, 5);
    expect(countdownFrac(0)).toBe(0);
    expect(countdownFrac(999 * 86400_000)).toBe(1);
  });
  it("ข้อความล่างเปลี่ยนตามเวลา", () => {
    expect(autoBottomText(S, BKK("2026-12-16T11:35:00").getTime())).toBe("อีก 25 นาทีพักเที่ยง");
    expect(autoBottomText(S, BKK("2026-12-16T12:10:00").getTime())).toBe("พักเที่ยง ถึง 13:00");
    expect(autoBottomText(S, BKK("2026-12-16T16:45:00").getTime())).toBe("อีก 45 นาทีเลิกงาน");
    expect(autoBottomText(S, BKK("2026-12-16T09:30:00").getTime())).toBeNull();
  });
});

describe("ค่าตั้งทีวี: เวลางาน + ค่าเริ่มนาฬิกา + นาฬิกาหัวจอ", () => {
  it("ค่าเก่าไม่มี = ค่าเริ่ม · ไม่อยู่ในค่าตั้งแยกเครื่อง", () => {
    const s = cleanTvSettings({});
    expect(s.shift).toEqual(DEFAULT_TV_SHIFT);
    expect(s.clockDef).toBeNull();
    expect(s.head.fmt).toBeUndefined();
    const s2 = cleanTvSettings({ clockDef: { style: "watch" }, head: { fmt: "12h", clockColor: "#FF0000" }, shift: { start: "07:30", end: "16:30", breaks: [] } });
    expect(s2.clockDef).toEqual({ style: "watch", date: "full", zones: ["th"] });
    expect(s2.head.fmt).toBe("12h");
    expect(s2.head.clockColor).toBe("#ff0000");
    expect(s2.shift).toEqual({ start: "07:30", end: "16:30", breaks: [] });
    expect(cleanTvSettings({ head: { fmt: "x" } }).head.fmt).toBeUndefined();
  });
});

// ── กล่องรายการ/ปฏิทิน: หน้าตาแถว · กระดานพลิก · ปฏิทินแบบรายการ ──
import {
  cleanRowFmt, patchRowFmt, cleanJobColors, jobColorOf, TV_JOB_PALETTE, flipSets, isLateRow,
  bkkYmd, dueDateText, charClusters, initialsOf, calCycleDays, calListLines,
} from "@/lib/tv-rows";
import { cleanRowPresets, NEW_LIST_FIELDS } from "@/lib/tv-dashboard";

const RD = (id: string, due: string | null, daysOverdue: number | null = null): StatusRow =>
  ({ ...R(id, daysOverdue), due } as StatusRow);
// 14 ธ.ค. 17:30 UTC = 15 ธ.ค. 00:30 เวลาไทย (กับดักเขตเวลา)
const NOW_BKK = new Date("2026-12-14T17:30:00Z");

describe("หน้าตาแถว (rowFmt) + สีประเภทงาน + ชุดหน้าตา", () => {
  it("cleanRowFmt: ค่าแปลกทิ้ง · ว่างหมด = undefined (แบบเดิม)", () => {
    expect(cleanRowFmt(undefined)).toBeUndefined();
    expect(cleanRowFmt({})).toBeUndefined();
    expect(cleanRowFmt({ image: { size: "xl", shape: "blob" } })).toBeUndefined();
    expect(cleanRowFmt({ title: { size: "l", lines: 2, bold: true, color: "#AABBCC" } })).toEqual({ title: { size: "l", lines: 2, bold: true, color: "#aabbcc" } });
    expect(cleanRowFmt({ title: { lines: 3, bold: "yes", color: "red" } })).toBeUndefined();
    expect(cleanRowFmt({ progress: { thick: 99 } })).toEqual({ progress: { thick: 16 } });
    expect(cleanRowFmt({ progress: { thick: 0 } })).toEqual({ progress: { thick: 2 } });
    expect(cleanRowFmt({ status: { pos: "before" } })).toBeUndefined(); // สถานะวางหน้าชื่อไม่ได้
    expect(cleanRowFmt({ status: { pos: "under", style: "dot" } })).toEqual({ status: { pos: "under", style: "dot" } });
    expect(cleanRowFmt({ jobType: { style: "chip", pos: "before" } })).toEqual({ jobType: { style: "chip", pos: "before" } });
  });
  it("patchRowFmt: แก้ช่องเดียว · null = คืนค่าเริ่มช่องนั้น", () => {
    const a = patchRowFmt(undefined, "image", { size: "l" });
    expect(a).toEqual({ image: { size: "l" } });
    const b = patchRowFmt(a, "image", { shape: "circle" });
    expect(b).toEqual({ image: { size: "l", shape: "circle" } });
    const c = patchRowFmt(b, "due", { style: "both" });
    expect(patchRowFmt(c, "image", null)).toEqual({ due: { style: "both" } });
    expect(patchRowFmt(patchRowFmt(undefined, "code", { size: "s" }), "code", null)).toBeUndefined();
  });
  it("สีประเภทงาน: ตั้งเอง > สีชุดตั้งต้นตาม key (คงที่) · ค่าเสียทิ้ง", () => {
    expect(jobColorOf("opt", { opt: "#123456" })).toBe("#123456");
    expect(TV_JOB_PALETTE).toContain(jobColorOf("opt"));
    expect(jobColorOf("opt")).toBe(jobColorOf("opt"));
    expect(cleanJobColors({ opt: "#ABCDEF", bad: "blue", "": "#000000" })).toEqual({ opt: "#abcdef" });
    expect(cleanJobColors([])).toBeUndefined();
    expect(cleanJobColors({ x: 1 })).toBeUndefined();
  });
  it("cleanRowPresets: ต้องมี id+ชื่อ · id ซ้ำทิ้ง · ช่องเพี้ยนทิ้ง", () => {
    expect(cleanRowPresets(undefined)).toBeUndefined();
    expect(cleanRowPresets([{ id: "a", name: " " }])).toBeUndefined();
    const p = cleanRowPresets([
      { id: "a", name: "แบบโรงงาน", cols: ["image", "title", "bogus"], fmt: { image: { size: "l" } } },
      { id: "a", name: "ซ้ำ" },
      { id: "b", name: "เปล่า", fmt: { nope: 1 } },
    ]);
    expect(p).toEqual([{ id: "a", name: "แบบโรงงาน", cols: ["image", "title"], fmt: { image: { size: "l" } } }, { id: "b", name: "เปล่า" }]);
  });
  it("cleanTvSettings: เก็บ jobColors/rowPresets · ไม่มี = ไม่เพิ่มคีย์ (ของเดิมไม่เปลี่ยน)", () => {
    const base = cleanTvSettings({});
    expect("jobColors" in base).toBe(false);
    expect("rowPresets" in base).toBe(false);
    const s = cleanTvSettings({ jobColors: { opt: "#111111" }, rowPresets: [{ id: "x", name: "X" }] });
    expect(s.jobColors).toEqual({ opt: "#111111" });
    expect(s.rowPresets).toEqual([{ id: "x", name: "X" }]);
  });
});

describe("cleanLayout: ค่าใหม่ของกล่องรายการ/ปฏิทิน", () => {
  const L = (w: Record<string, unknown>): TvWidget => cleanLayout({ widgets: [{ id: "a", type: "list", x: 0, y: 0, w: 6, h: 6, ...w }] }).widgets[0];
  it("ผังเก่า (ไม่มีค่าใหม่) = เหมือนเดิมทุกตัว ไม่มีคีย์ใหม่โผล่", () => {
    const w = L({ cols: ["code", "title"] });
    for (const k of ["calLook", "calSpeed", "calNear", "calHold", "rowFmt", "listAnim", "flipStyle", "flipSec", "flipRows", "flipBoard"]) expect((w as Record<string, unknown>)[k]).toBeUndefined();
    expect(w.cols).toEqual(["code", "title"]);
  });
  it("รับค่าถูก · ตัดค่าเพี้ยน · จำกัดช่วง", () => {
    const w = L({ listAnim: "flip", flipStyle: "char", flipSec: 999, flipRows: 0, flipBoard: true, rowFmt: { image: { size: "s" } }, cols: ["jobType", "title"] });
    expect(w.listAnim).toBe("flip");
    expect(w.flipStyle).toBe("char");
    expect(w.flipSec).toBe(60);
    expect(w.flipRows).toBe(1);
    expect(w.flipBoard).toBe(true);
    expect(w.rowFmt).toEqual({ image: { size: "s" } });
    expect(w.cols).toEqual(["jobType", "title"]);
    const bad = L({ listAnim: "spin", flipStyle: "x", rowFmt: { junk: 1 } });
    expect(bad.listAnim).toBeUndefined();
    expect(bad.flipStyle).toBeUndefined();
    expect(bad.rowFmt).toBeUndefined();
  });
  it("ปฏิทิน: แบบ/แอนิเมชัน/ความเร็ว/near/hold", () => {
    const c = cleanLayout({ widgets: [{ id: "c", type: "calendar", x: 0, y: 0, w: 8, h: 6, calLook: "swap", calAnim: "corner", calSpeed: 5, calNear: true, calHold: false }] }).widgets[0];
    expect(c.calLook).toBe("swap");
    expect(c.calAnim).toBe("corner");
    expect(c.calSpeed).toBe(5);
    expect(c.calNear).toBe(true);
    expect(c.calHold).toBe(false);
    const d = cleanLayout({ widgets: [{ id: "c", type: "calendar", x: 0, y: 0, w: 8, h: 6, calLook: "3d", calAnim: "zoom", calSpeed: 4 }] }).widgets[0];
    expect(d.calLook).toBeUndefined();
    expect(d.calAnim).toBeUndefined();
    expect(d.calSpeed).toBeUndefined();
  });
  it("กล่องรายการใหม่ตั้งต้น = รูป + ชื่องาน (ไม่มีรหัส)", () => {
    expect(NEW_LIST_FIELDS).toContain("image");
    expect(NEW_LIST_FIELDS).toContain("title");
    expect(NEW_LIST_FIELDS).not.toContain("code");
  });
});

describe("กระดานพลิก: แบ่งชุด + งานเลยกำหนดติดบน", () => {
  const rows = (n: number, late: number[] = []) => Array.from({ length: n }, (_, i) => RD(`r${i}`, null, late.includes(i) ? 2 : null));
  it("ไม่มีแถว = [] · ชุดละ N แถว", () => {
    expect(flipSets([], 5, isLateRow)).toEqual([]);
    const s = flipSets(rows(12), 5, isLateRow);
    expect(s.map((x) => x.length)).toEqual([5, 5, 2]);
  });
  it("งานเลยกำหนดติดบนทุกชุด (ไม่เกินครึ่งชุด ที่เกินไปวนในชุดปกติ)", () => {
    const s = flipSets(rows(10, [3, 7, 8, 9]), 4, isLateRow);
    for (const set of s) expect(set.slice(0, 2).map((r) => r.id)).toEqual(["r3", "r7"]);
    const all = s.flatMap((x) => x.slice(2).map((r) => r.id));
    expect(all).toContain("r8");
    expect(all).toContain("r9");
    expect(s.every((x) => x.length <= 4)).toBe(true);
  });
  it("ทุกแถวเลยกำหนด/ชุดละ 1 แถว ยังทำงาน", () => {
    expect(flipSets(rows(2, [0, 1]), 6, isLateRow)).toEqual([rows(2, [0, 1]).slice(0, 2)].map((x) => x.map((r) => expect.objectContaining({ id: r.id }))));
    expect(flipSets(rows(3, [0]), 1, isLateRow).length).toBe(3);
  });
});

describe("ตัวช่วยข้อความ + เวลาไทย", () => {
  it("bkkYmd: ตีกลับวันตามเวลาไทย ไม่ใช่ UTC", () => {
    expect(bkkYmd(NOW_BKK)).toBe("2026-12-15");
    expect(bkkYmd(NOW_BKK, 7)).toBe("2026-12-22");
    expect(bkkYmd(new Date("2026-12-31T18:00:00Z"), 0)).toBe("2027-01-01");
  });
  it("dueDateText / charClusters / initialsOf", () => {
    expect(dueDateText("2026-12-17")).toBe("17 ธ.ค.");
    expect(dueDateText("2026-01-01T00:00:00Z")).toBe("1 ม.ค.");
    expect(dueDateText(null)).toBe("");
    expect(charClusters("ที่นี่")).toEqual(["ที่", "นี่"]);
    expect(charClusters("AB 1")).toEqual(["A", "B", " ", "1"]);
    expect(initialsOf("สมชาย ใจดี")).toBe("สจ");
    expect(initialsOf("Ai Test")).toBe("AT");
    expect(initialsOf("")).toBe("?");
    expect(initialsOf("แก้ว, บี")).toBe("ก");
  });
});

describe("ปฏิทิน: วันที่วน (near) + แบบรายการ", () => {
  it("calCycleDays: วนจากวันนี้ · near = วันนี้–+7 + วันที่มีงานเลยกำหนด", () => {
    const days = calendarDays(NOW_BKK, "month");
    const by = new Map<string, StatusRow[]>([
      ["2026-12-03", [RD("old", "2026-12-03", 12)]],
      ["2026-12-05", [RD("done-ish", "2026-12-05")]],
      ["2026-12-15", [RD("today", "2026-12-15")]],
      ["2026-12-22", [RD("wk", "2026-12-22")]],
      ["2026-12-28", [RD("far", "2026-12-28")]],
    ]);
    expect(calCycleDays(days, by, NOW_BKK).map((d) => d.ymd)).toEqual(["2026-12-15", "2026-12-22", "2026-12-28", "2026-12-03", "2026-12-05"]);
    expect(calCycleDays(days, by, NOW_BKK, true).map((d) => d.ymd)).toEqual(["2026-12-15", "2026-12-22", "2026-12-03"]);
  });
  it("calListLines: เลยกำหนดบนสุด (เลยนานก่อน) → วันนี้/พรุ่งนี้/วันถัดไป · ไม่มีกำหนดไม่โชว์", () => {
    const rows = [
      RD("n", null), RD("late2", "2026-12-13", 2), RD("late9", "2026-12-06", 9), RD("pastok", "2026-12-10"),
      RD("d17", "2026-12-17"), RD("tom", "2026-12-16"), RD("tod", "2026-12-15"), RD("far", "2026-12-30"),
    ];
    const all = calListLines(rows, NOW_BKK, "2026-12-31");
    expect(all.map((l) => l.r.id)).toEqual(["late9", "late2", "tod", "tom", "d17", "far"]);
    expect(all[0].label).toBe("เลยกำหนด");
    expect(all[2].label).toBe("วันนี้ · 15 ธ.ค.");
    expect(all[3].label).toBe("พรุ่งนี้ · 16 ธ.ค.");
    expect(all[4].label).toBe("พฤ. 17 ธ.ค.");
    expect(calListLines(rows, NOW_BKK, "2026-12-31", true).map((l) => l.r.id)).toEqual(["late9", "late2", "tod", "tom", "d17"]);
  });
});

// ── กล่องเป้า 9 หน้าตา + โพสต์/งานวันนี้ (lib/tv-goal · 2026-12-15) ──

describe("กล่องเป้า — หน้าตาใหม่ + โพสต์วันนี้", () => {
  const goalW = (p: Partial<TvWidget> = {}): TvWidget => ({ id: "g", type: "goal", x: 0, y: 0, w: 6, h: 4, ...p });

  it("layout เก่า (bar/ring/big ไม่มี gx) อ่านแล้วเหมือนเดิม · ไม่มีช่อง gx โผล่", () => {
    const old = { widgets: [{ id: "a", type: "goal", x: 0, y: 0, w: 6, h: 2, goalStyle: "ring", goalTarget: 300 }] };
    const w = cleanLayout(old).widgets[0];
    expect(w.goalStyle).toBe("ring");
    expect(w.gx).toBeUndefined();
    expect(goalLookOf(w)).toBeNull();
    expect(JSON.stringify(cleanLayout(cleanLayout(old)))).toBe(JSON.stringify(cleanLayout(old)));
  });

  it("cleanGoalX ตัดค่าเพี้ยน · ว่าง = undefined · หน้าตาใหม่ผ่าน goalStyle", () => {
    expect(cleanGoalX({})).toBeUndefined();
    expect(cleanGoalX({ kind: "x", fill: "red", split: "?" })).toBeUndefined();
    const g = cleanGoalX({ kind: "posts", tgt: "plan", streak: true, brands: ["b1", "b1", 5], plats: ["facebook"], fill: "#ABCDEF", cheer: { z: "  ", f: "เย้" } });
    expect(g).toEqual({ kind: "posts", tgt: "plan", streak: true, brands: ["b1"], plats: ["facebook"], fill: "#abcdef", cheer: { f: "เย้" } });
    const w = cleanLayout({ widgets: [{ id: "a", type: "goal", x: 0, y: 0, w: 6, h: 4, goalStyle: "battery", gx: { kind: "tasks" } }] }).widgets[0];
    expect(w.goalStyle).toBe("battery");
    expect(goalLookOf(w)).toBe("battery");
    expect(cleanLayout({ widgets: [{ id: "a", type: "goal", x: 0, y: 0, w: 6, h: 2, goalStyle: "nope" }] }).widgets[0].goalStyle).toBeUndefined();
    // กล่องอื่นไม่เก็บ gx
    expect(cleanLayout({ widgets: [{ id: "k", type: "kpi", x: 0, y: 0, w: 3, h: 3, gx: { kind: "posts" } }] }).widgets[0].gx).toBeUndefined();
    // กล่องโพสต์ที่ยังเป็นแบบเดิม = วงแหวน + รายการ
    expect(goalLookOf({ goalStyle: "bar", gx: { kind: "posts" } })).toBe("ring_list");
  });

  it("วันตัดรอบเวลาไทย (กับดัก UTC+7)", () => {
    expect(bkkYmd(new Date("2026-12-14T16:59:00Z"))).toBe("2026-12-14");   // 23:59 ไทย
    expect(bkkYmd(new Date("2026-12-14T17:00:00Z"))).toBe("2026-12-15");   // 00:00 ไทย
    expect(bkkDayRange("2026-12-15")).toEqual({ from: "2026-12-14T17:00:00.000Z", to: "2026-12-15T17:00:00.000Z" });
    expect(ymdShift("2026-03-01", -1)).toBe("2026-02-28");
    expect(ymdShift("2026-12-31", 1)).toBe("2027-01-01");
    expect(ymdDow("2026-12-13")).toBe(0);   // อาทิตย์
    expect(ymdDow("2026-12-15")).toBe(2);   // อังคาร
  });

  it("เป้าแยกวัน อา–ส · 0 = หยุดแม้มีแผน · แผน → ช่องโพสต์ / รายเดือน / ที่นัดไว้ / สำรอง", () => {
    const plan: TvGoalFeed["plan"] = { slots: [{ wd: 1, p: "facebook", b: "b1" }, { wd: 1, p: "instagram", b: "b1" }], targets: [{ b: "b2", p: "tiktok", m: 31 }] };
    const feed: TvGoalFeed = { day: "2026-12-15", plan };
    // อังคาร = wd 1 (0 = จันทร์)
    expect(planTargetFor(plan, undefined, "2026-12-15")).toBe(2);
    expect(planTargetFor(plan, { plats: ["instagram"] }, "2026-12-15")).toBe(1);
    expect(planTargetFor(plan, { brands: ["b2"] }, "2026-12-15")).toBe(1);   // 31/31 วัน
    expect(planTargetFor(plan, { brands: ["zz"] }, "2026-12-15")).toBe(0);
    const w = goalW({ gx: { kind: "posts", tgt: "plan" } });
    expect(goalTargetX(w, feed, "2026-12-15", 0)).toBe(2);
    expect(goalTargetX(goalW({ gx: { kind: "posts", tgt: "plan", brands: ["zz"] } }), feed, "2026-12-15", 4)).toBe(4);   // ไม่มีแผน → ที่นัดไว้
    expect(goalTargetX(goalW({ gx: { kind: "posts", tgt: "plan", brands: ["zz"] }, goalTarget: 3 }), feed, "2026-12-15", 0)).toBe(3);   // สำรอง
    expect(goalTargetX(goalW({ gx: { kind: "posts", tgt: "plan", brands: ["zz"] } }), feed, "2026-12-15", 0)).toBeNull();   // ไม่มีเป้า → คำแนะนำ
    const byDow = goalW({ gx: { kind: "posts", tgt: "plan" }, goalByDow: [0, 5, 5, 5, 5, 5, 0] });
    expect(goalTargetX(byDow, feed, "2026-12-13", 9)).toBe(0);   // อาทิตย์ = หยุด
    // ยอดผลิตแบบเดิม: ไม่ตั้ง = 100
    expect(goalTargetX(goalW(), null, "2026-12-15", 0)).toBe(100);
  });

  it("สถานะโพสต์วันนี้: นับที่ลงแล้ว · กรองแพลตฟอร์ม · แท่งย่อย", () => {
    const feed: TvGoalFeed = { day: "2026-12-15", posts: [
      { id: "1:facebook", t: "A", p: "facebook", b: "b1", done: true },
      { id: "1:instagram", t: "A", p: "instagram", b: "b1", done: false },
      { id: "2:tiktok", t: "B", p: "tiktok", b: "b2", done: true },
    ] };
    const now = new Date("2026-12-15T05:00:00Z");   // 12:00 ไทย
    const g = goalStateX({}, feed, goalW({ gx: { kind: "posts", tgt: "items" } }), now);
    expect([g.value, g.target, g.pct, g.done]).toEqual([2, 3, 67, false]);
    const ig = goalStateX({}, feed, goalW({ gx: { kind: "posts", plats: ["facebook"], tgt: "items", split: "platform" } }), now);
    expect([ig.value, ig.target, ig.done]).toEqual([1, 1, true]);
    expect(ig.groups).toEqual([{ key: "facebook", label: "FB", color: "#1877f2", done: 1, total: 1 }]);
    const none = goalStateX({}, { day: "2026-12-15", posts: [] }, goalW({ gx: { kind: "posts", tgt: "plan" } }), now);
    expect(none.noTarget).toBe(true);
    // ยังไม่มีข้อมูลเลย = ไม่มีค่า (ทีวีไม่เด้งฉลองรอบแรก)
    expect(goalStateX({}, null, goalW({ gx: { kind: "tasks" }, goalTarget: 2 }), now).value).toBeNull();
  });

  it("ครบเป้า N วันติด: นับย้อนจากเมื่อวาน · วันหยุดข้าม · วันไม่ครบตัดสาย · วันนี้ครบ +1", () => {
    const today = "2026-12-15";   // อังคาร
    const hist = [
      { d: "2026-12-14", n: 3 }, { d: "2026-12-12", n: 3 }, // จ ครบ · ส ครบ (อา ไม่มี = หยุด)
      { d: "2026-12-11", n: 1 },                            // ศ ไม่ครบ → ตัดสาย
      { d: "2026-12-10", n: 9 },
    ];
    const feed: TvGoalFeed = { day: today, hist: { posts: hist } };
    const w = goalW({ gx: { kind: "posts", streak: true }, goalByDow: [0, 3, 3, 3, 3, 3, 3] });
    expect(goalStreak(w, feed, ["posts"], "n", today, false)).toBe(2);
    expect(goalStreak(w, feed, ["posts"], "n", today, true)).toBe(3);
    expect(goalStreak(w, { day: today }, ["posts"], "n", today, true)).toBeNull();
    // ยอดผลิต นับเป็นชิ้น (q)
    const prod = goalW({ goalTarget: 10 });
    expect(goalStreak(prod, { day: today, hist: { mo_finished: [{ d: "2026-12-14", n: 1, q: 12 }, { d: "2026-12-13", n: 1, q: 4 }] } }, ["mo_finished"], "q", today, false)).toBe(1);
  });

  it("คำให้กำลังใจ 4 ขั้น · แก้เองได้ · อังกฤษว่าง = ใช้ไทย", () => {
    expect([cheerStep(0), cheerStep(10), cheerStep(50), cheerStep(100), cheerStep(130)]).toEqual(["z", "s", "h", "f", "f"]);
    expect(cheerText(undefined, 0, false)).toBe("เริ่มกันเลย วันนี้ยังไม่มี");
    expect(cheerText({ f: "เยี่ยม" }, 100, false)).toBe("เยี่ยม");
    expect(cheerText({ f: "เยี่ยม" }, 100, true)).toBe("เยี่ยม");
    expect(cheerText({ f: "เยี่ยม", fEn: "Great" }, 100, true)).toBe("Great");
    expect(cheerText(undefined, 60, true)).toBe("Past halfway, almost there!");
  });
});

describe("หัวจอเฉพาะจอนี้ (layout.head)", () => {
  const box = { id: "a", type: "kpi", x: 0, y: 0, w: 4, h: 3 };
  it("layout เก่าไม่มี head = ใช้ค่ากลางตรง ๆ (หน้าตาเหมือนเดิม)", () => {
    const l = cleanLayout({ widgets: [box] });
    expect(l.head).toBeUndefined();
    expect("head" in l).toBe(false);
    const g = { ...DEFAULT_TV_HEAD, logo: false };
    expect(headForLayout(g, l)).toBe(g);
    expect(headForLayout(g, null)).toBe(g);
  });
  it("cleanLayout ล้าง head ด้วย cleanHead (ค่าแปลกตัดทิ้ง · ช่องว่างใช้ค่าเริ่ม)", () => {
    const l = cleanLayout({ widgets: [box], head: { on: true, clock: false, announce: "zzz", fmt: "bad", clockColor: "red", junk: 1 } });
    expect(l.head).toEqual({ ...DEFAULT_TV_HEAD, clock: false });
    expect(cleanLayout({ widgets: [box], head: "yes" }).head).toBeUndefined();
    expect(cleanLayout({ widgets: [box], head: null }).head).toBeUndefined();
  });
  it("ค่าเฉพาะจอทับค่ากลาง", () => {
    const g = { ...DEFAULT_TV_HEAD, announce: "bottom" as const, clockColor: "#ff0000" };
    const l = cleanLayout({ widgets: [box], head: { ...DEFAULT_TV_HEAD, on: false, date: false } });
    const h = headForLayout(g, l);
    expect(h.on).toBe(false);
    expect(h.date).toBe(false);
    expect(h.announce).toBe("top");
  });
  it("setLayoutHead ตั้ง/ล้าง · แก้หน้า/วนหน้าแล้ว head ไม่หาย", () => {
    let l = cleanLayout({ widgets: [box] });
    l = setLayoutHead(l, { ...DEFAULT_TV_HEAD, logo: false });
    expect(l.head?.logo).toBe(false);
    l = addPage(l)!;
    l = setRotate(l, false);
    l = patchPage(l, 0, { name: "หน้าแรก" });
    expect(l.head?.logo).toBe(false);
    expect(cleanLayout(JSON.parse(JSON.stringify(l))).head?.logo).toBe(false);
    l = setLayoutHead(l, null);
    expect(l.head).toBeUndefined();
    expect(l.rotate).toBe(false);
    expect(l.pages?.length).toBe(2);
  });
});
