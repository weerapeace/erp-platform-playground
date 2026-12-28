import { describe, it, expect } from "vitest";
import { applyUiListAction } from "@/lib/ui-config-list";
import { DEFAULT_PIECE_TYPES, PIECE_TYPE_RULES, askedPieces, cleanPieceFreqs, matchPiece, normalizePieceTypes, parseRatio, pieceForRule, pieceFormat, ratioFits } from "@/lib/marketing/mass-pieces";
import { applyDraftAction, readDraftData, type MassDraftFull } from "@/lib/marketing/mass-drafts";
import { briefCount, buildMassPlanPrompt, groupMassPlan, massPlanColumns, parseMassPlanText, photosNeeded, photosReady, ratioIssues, recurringPost, type MassPlanBrief, type MassPost } from "@/lib/marketing/mass-plan";
import { sampleMassRows } from "@/lib/content-trial-samples";
import { emptyTrial, handleTrialRequest } from "@/lib/content-trial";

const T = DEFAULT_PIECE_TYPES;
const P = [["instagram", "Instagram"], ["facebook", "Facebook"], ["shopee", "Shopee"]].map(([code, label]) => ({ code, label, useCaption: code !== "shopee", useHashtags: code !== "shopee" }));
const freq = { ig_single: { n: 2, unit: "week" as const }, ig_story: { n: 3, unit: "week" as const }, fb_single: { n: 2, unit: "week" as const }, sp_main: { n: 1, unit: "month" as const } };
const asked = askedPieces(T, freq);
const ctx = { platforms: P, pillars: [], todayKey: "2027-01-01", existing: [], pieces: { types: T, asked } };
const row = (o: object) => ({ line: 1, date: "2027-01-05", time: "19:00", platform: "Instagram", pillar: "", title: "กระเป๋าใหม่", caption: "ก", hashtags: "", idea: "", ...o });

describe("ประเภทชิ้นงาน", () => {
  it("ค่าตั้งต้น: id ไม่ซ้ำ สะอาดผ่านตัวตรวจ · ยังไม่เคยเก็บ = ค่าตั้งต้น", () => {
    expect(new Set(T.map((x) => x.id)).size).toBe(T.length);
    expect(normalizePieceTypes({ items: T })).toHaveLength(T.length);
    expect(normalizePieceTypes(null)).toHaveLength(T.length);
    expect(normalizePieceTypes({ items: [] })).toEqual([]);
  });
  it("อ่านสัดส่วน + เทียบรูป (คลาดเคลื่อน 3%) · ไม่รู้ขนาด/ไม่ได้ตั้ง = ผ่าน", () => {
    expect(parseRatio("1200 x 600")).toBe(2); expect(parseRatio("4:5")).toBe(0.8); expect(parseRatio("ใหญ่")).toBeNull();
    expect(ratioFits("4:5, 1:1", { w: 1080, h: 1350 })).toBe(true); expect(ratioFits("4:5", { w: 1080, h: 1080 })).toBe(false);
    expect(ratioFits("9:16", {})).toBe(true); expect(ratioFits("", { w: 1, h: 9 })).toBe(true);
  });
  it("ชื่อซ้ำข้ามช่องทางได้ แต่ในช่องทางเดียวกันไม่ได้ · ขนาดอ่านไม่ออก = ไม่ให้เซฟ", () => {
    const go = (piece: object) => applyUiListAction(T, { action: "save", piece }, "piece", PIECE_TYPE_RULES, "n", null);
    expect(go({ platform: "tiktok", name: "Story", kind: "story" }).ok).toBe(true);
    expect(go({ platform: "instagram", name: "story", kind: "story" }).ok).toBe(false);
    expect(go({ platform: "shopee", name: "ใหม่", kind: "banner", ratios: "กว้าง ๆ" }).ok).toBe(false);
  });
  it("รูปแบบโพสต์จริง: สังคม = มี · ร้าน/ข้อความล้วน = ไม่มี", () => {
    const f = (id: string) => pieceFormat(T.find((x) => x.id === id)!);
    expect([f("ig_story"), f("fb_reels"), f("ig_album"), f("tt_video"), f("sp_main"), f("x_text")]).toEqual(["story", "reels", "carousel", "video", null, null]);
  });
  it("จับชื่อเฉพาะในช่องทางนั้น · รอบประจำวันเลขเบิ้ลเข้าแบนเนอร์โปร", () => {
    expect(matchPiece("Story", "facebook", T)?.id).toBe("fb_story"); expect(matchPiece("Reels", "shopee", T)).toBeNull();
    expect(pieceForRule("shopee", "double_day", T)?.id).toBe("sp_double"); expect(pieceForRule("shopee", "monthly_day", T)?.id).toBe("sp_main");
    expect(pieceForRule("instagram", "monthly_day", T)).toBeNull();
  });
  it("จำนวนจากหน้าเว็บถูกจำกัดและตัดค่าเพี้ยน", () => {
    expect(cleanPieceFreqs({ a: { n: 999, unit: "week" }, b: { n: -1 }, "x y": { n: 1 } })).toEqual({ a: { n: 21, unit: "week" } });
  });
});

describe("แผน Mass แยกประเภท", () => {
  const brief = { brandName: "A", start: "2027-01-01", end: "2027-01-28", freq: {}, pieces: asked, share: true, platforms: P, pillars: [], campaign: "", specialDays: [] } as unknown as MassPlanBrief;
  it("จำนวนช่องทาง = รวมทุกประเภท · prompt มีคอลัมน์และชื่อประเภท", () => {
    expect(briefCount(brief, "instagram")).toBe(20);
    expect(massPlanColumns(brief)).toContain("ประเภทชิ้นงาน");
    const p = buildMassPlanPrompt(brief);
    expect(p).toContain("Story"); expect(p).toContain("แบนเนอร์หลักหน้าร้าน");
    expect(massPlanColumns({ ...brief, pieces: undefined })).not.toContain("ประเภทชิ้นงาน");
  });
  it("คำตอบ AI มีคอลัมน์ประเภท → อ่านได้", () => {
    const r = parseMassPlanText("| วันที่ | เวลา | แพลตฟอร์ม | หัวข้อ | แคปชั่น | ประเภทชิ้นงาน |\n|---|---|---|---|---|---|\n| 5/1/2570 | 19:00 | Instagram | ก | ข | Story |");
    expect(r[0].piece).toBe("Story");
  });
  it("โพสต์หลายช่องทาง = ใบเดียว · Story แยกใบเสมอ แม้ชื่อเรื่องมีคำว่า Story", () => {
    const g = groupMassPlan([row({ piece: "โพสต์รูปเดียว" }), row({ platform: "Facebook" }), row({ piece: "Story", caption: "" })], ctx);
    expect(g.posts).toHaveLength(2);
    expect(g.posts[0].captions.map((c) => c.piece)).toEqual(["ig_single", "fb_single"]);
    expect(g.posts[1]).toMatchObject({ title: "กระเป๋าใหม่ · Story", captions: [{ piece: "ig_story" }] });
    expect(g.posts[1].issues.some((i) => /แคปชั่น/.test(i.text))).toBe(false);
    const s = groupMassPlan([row({ title: "เบื้องหลัง Story", platform: "Facebook" }), row({ title: "เบื้องหลัง Story", piece: "Story" })], ctx);
    expect(s.posts).toHaveLength(2);
  });
  it("ขอหลายประเภทแต่ AI ไม่บอก = เตือน ไม่เดา", () => {
    const g = groupMassPlan([row({})], ctx);
    expect(g.posts[0].captions[0].piece).toBeUndefined(); expect(g.posts[0].issues.length).toBeGreaterThan(0);
  });
  it("รูปครบ + เตือนสัดส่วน", () => {
    const p = (piece: string, photos: MassPost["photos"]) => ({ captions: [{ platform: "instagram", caption: "", hashtags: "", idea: "", piece }], photos });
    const ph = (w: number, h: number, key = "k") => ({ key, name: key, w, h });
    expect(photosNeeded(p("ig_album", []), T)).toBe(2); expect(photosReady(p("x_text", []), T)).toBe(true); expect(photosReady(p("ig_single", []), T)).toBe(false);
    expect(ratioIssues(p("ig_story", [ph(1000, 1000)]), T, String)).toHaveLength(1); expect(ratioIssues(p("ig_story", [ph(1080, 1920)]), T, String)).toHaveLength(0);
    expect(ratioIssues(p("ig_album", [ph(1080, 1350, "a"), ph(1920, 1080, "b")]), T, String)).toHaveLength(1);
  });
  it("แผนตัวอย่างโหมดทดลองลงครบทุกประเภทที่ขอ", () => {
    const r = sampleMassRows({ start: "2027-01-01", end: "2027-01-28", platforms: P.map((x) => x.code), freq: {}, share: true, pillars: [] }, { pieces: asked });
    const g = groupMassPlan(r.rows, ctx);
    const n = (id: string) => g.posts.flatMap((x) => x.captions).filter((c) => c.piece === id).length;
    expect([n("ig_single"), n("ig_story"), n("fb_single"), n("sp_main")]).toEqual([8, 12, 8, 1]);
  });
});

const data = { v: 1 as const, step: "review" as const, start: "2027-01-01", end: "2027-01-31", pieces: {}, share: true, skip: [], skipMode: "move" as const, recurOff: [], pillars: [], campaign: "", extra: "", products: [], trendSlots: 1, paste: "", sheetPhotos: [], posts: [], rowErrors: [] };
describe("ดราฟต์", () => {
  it("เซฟ → เลขเพิ่ม · เลขเก่า = ชนกัน ไม่ทับ · สำเนา/ลบ/กู้คืน", () => {
    const all: MassDraftFull[] = []; let k = 0;
    const go = (b: object) => applyDraftAction(all, b as Record<string, unknown>, { now: "2027-01-01T00:00:00Z", who: "A", newId: () => `d${++k}` });
    const s = { action: "save", name: "ม.ค.", brand_id: null, data, post_count: 1, ready_count: 0 };
    expect(go(s).status).toBe(200);
    expect(go({ ...s, id: "d1", rev: 1 }).body.data).toMatchObject({ rev: 2 });
    expect(go({ ...s, id: "d1", rev: 1, name: "ทับ" })).toMatchObject({ status: 409, body: { code: "conflict" } });
    expect(all[0].name).toBe("ม.ค.");
    expect(go({ action: "copy", id: "d1" }).body.data).toMatchObject({ id: "d2", rev: 1 });
    go({ action: "remove", id: "d1" }); expect(all[0].deleted_at).toBeTruthy();
    go({ action: "restore", id: "d1" }); expect(all[0].deleted_at).toBeNull();
    expect(go({ ...s, data: {} }).status).toBe(400); expect(readDraftData({ v: 2 })).toBeNull();
  });
  it("โหมดทดลอง: ดราฟต์/ประเภท/แบนเนอร์ประจำ จำลองในเครื่อง · ลบโพสต์แล้วรอบกลับมาว่าง", async () => {
    const st = emptyTrial();
    const call = (method: string, path: string, body: object = {}, q = "") => handleTrialRequest({ method, path, query: new URLSearchParams(q), body: body as Record<string, unknown> }, st, { now: Date.parse("2027-01-01"), en: false, get: async () => null });
    const d = await call("POST", "/api/marketing/content-plan/mass-drafts", { action: "save", name: "x", brand_id: null, data, post_count: 0, ready_count: 0 });
    const id = (d.body as { data: { id: string } }).data.id;
    expect(((await call("GET", "/api/marketing/content-plan/mass-drafts", {}, `id=${id}`)).body as { data: { data: { step: string } } }).data.data.step).toBe("review");
    await call("POST", "/api/content-calendar/piece-types", { action: "save", piece: { platform: "x", name: "โพล", kind: "text" } });
    expect(((await call("GET", "/api/content-calendar/piece-types")).body as { data: unknown[] }).data).toHaveLength(T.length + 1);
    const p = recurringPost({ ruleId: "r1", date: "2027-01-25", name: "แบนเนอร์เงินเดือนออก", pieces: [{ platform: "shopee", piece: "sp_main" }] });
    const body = { brand_id: "b", posts: [{ date: p.date, time: p.time, title: p.title, captions: p.captions, recurring: p.recurring, ref: p.key }] };
    const m = (await call("POST", "/api/marketing/content-plan/mass", body)).body as { data: { created: number; ids: string[] } };
    expect(m.data.created).toBe(1); expect(st.occ["r1|2027-01-25"]).toBe(m.data.ids[0]);
    expect(((await call("POST", "/api/marketing/content-plan/mass", { ...body, posts: [{ ...body.posts[0], title: "อีกใบ" }] })).body as { data: { created: number } }).data.created).toBe(0);
  });
});
