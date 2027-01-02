import { describe, it, expect } from "vitest";
import { activeLinks, commonRatios, linkAllFrom, linkPiece, linkTargets, pieceUnits, setPieceFreq, undoPlan, unlinkPiece, type PlanPieces } from "@/lib/marketing/mass-links";
import { DEFAULT_PIECE_TYPES as T, askedPieces, cleanLinks, cleanRecipe } from "@/lib/marketing/mass-pieces";
import { readDraftData } from "@/lib/marketing/mass-drafts";
import { briefCount, briefProduction, buildMassPlanPrompt, groupMassPlan, type MassPlanBrief } from "@/lib/marketing/mass-plan";
import { sampleMassRows } from "@/lib/content-trial-samples";

const w = (n: number) => ({ n, unit: "week" as const });
const piece = (id: string) => T.find((x) => x.id === id)!;
const PL = ["instagram", "facebook", "tiktok", "x", "youtube", "shopee"];
const start: PlanPieces = { freq: { ig_single: w(1), ig_album: w(3), ig_reels: w(2), ig_story: w(7) }, links: [] };

describe("เชื่อมข้ามช่องทาง", () => {
  it("ตัวเลือก = แบบเดียวกัน ช่องทางละ 1 · ร้านค้าไม่ปนโซเชียล · สตอรี่ไม่มีใน TikTok", () => {
    expect(linkTargets(T, [], piece("ig_album"), PL).map((x) => x.id)).toEqual(["fb_album", "tt_album"]);
    expect(linkTargets(T, [], piece("ig_story"), PL).map((x) => x.id)).toEqual(["fb_story"]);
    expect(linkTargets(T, [], piece("ig_reels"), PL).map((x) => x.id)).toEqual(["fb_reels", "tt_video", "x_video", "yt_short"]);
    expect(linkTargets(T, [], piece("sp_main"), PL)).toEqual([]);
    expect(linkTargets(T, [["ig_reels", "yt_video"]], piece("ig_reels"), ["youtube"])[0].id).toBe("yt_video");
  });
  it("เชื่อม = จำนวนตามกัน แก้ที่ไหนก็เปลี่ยนทั้งกลุ่ม · เลิกเชื่อม = จำนวนเดิมอยู่", () => {
    let s = linkPiece(start, T, "ig_album", "fb_album");
    expect(s.freq.fb_album).toEqual(w(3));
    s = setPieceFreq(s, "fb_album", w(5)); expect(s.freq.ig_album).toEqual(w(5));
    expect(setPieceFreq(s, "ig_album", null).freq.fb_album).toBeUndefined();
    s = linkPiece(s, T, "tt_album", "fb_album"); expect(s.links).toEqual([["ig_album", "fb_album", "tt_album"]]);
    s = unlinkPiece(s, "fb_album"); expect(s.links).toEqual([["ig_album", "tt_album"]]); expect(s.freq.fb_album).toEqual(w(5));
  });
  it("ช่องทางเดียวกันในกลุ่มมีได้ตัวเดียว · ย้ายกลุ่มไม่ค้างกลุ่มเก่า", () => {
    let s = linkPiece(start, T, "ig_reels", "yt_short"); s = linkPiece(s, T, "ig_reels", "yt_video");
    expect(s.links).toEqual([["ig_reels", "yt_video"]]);
    const two = linkPiece(linkPiece(start, T, "ig_reels", "fb_reels"), T, "tt_video", "x_video");
    expect(linkPiece(two, T, "ig_reels", "tt_video").links).toEqual([["ig_reels", "fb_reels", "tt_video"]]);
  });
  it("ใช้ชุดเดียวกับ Instagram ทุกประเภทในทีเดียว", () => {
    const r = linkAllFrom(start, T, "instagram", "facebook");
    expect(r.linked).toBe(4); expect(r.next.links).toHaveLength(4); expect(r.next.freq.fb_story).toEqual(w(7));
    expect(linkAllFrom(r.next, T, "instagram", "facebook").next).toEqual(r.next);
  });
  it("ย้อนอันเก่าไม่ทับของที่แก้ทีหลัง · ย้อนทันที = เหมือนเดิมทุกอย่าง", () => {
    const a = linkPiece(start, T, "ig_album", "fb_album"), b = setPieceFreq(linkPiece(a, T, "ig_reels", "tt_video"), "ig_story", w(2));
    expect(undoPlan(a, start, a)).toEqual(start);
    const back = undoPlan(b, start, a);
    expect(back.links).toEqual([["ig_reels", "tt_video"]]); expect(back.freq.fb_album).toBeUndefined(); expect(back.freq.ig_story).toEqual(w(2));
    expect(undoPlan(unlinkPiece(a, "fb_album"), a, unlinkPiece(a, "fb_album")).links).toEqual([["ig_album", "fb_album"]]);
  });
  it("ขนาดร่วม · ไม่มีร่วม = [] · ไม่ได้ตั้ง = บอกไม่ได้", () => {
    expect(commonRatios([piece("ig_album"), piece("tt_album")])).toEqual(["4:5", "1:1"]);
    expect(commonRatios([piece("ig_single"), piece("pin_image")])).toEqual([]);
    expect(commonRatios([piece("ig_single"), piece("x_image")])).toBeNull();
  });
  it("สูตร/ดราฟต์จำการเชื่อม · ค่าเพี้ยนตัดทิ้ง · ของเก่าไม่มี = ว่าง", () => {
    expect(cleanLinks([["a", "b", "b"], ["b", "c"], ["x y", "d"], 3])).toEqual([["a", "b"]]);
    expect(cleanRecipe({ id: "r", name: "ก", pieces: start.freq, links: [["ig_album", "fb_album"]] })?.links).toEqual([["ig_album", "fb_album"]]);
    expect(cleanRecipe({ id: "r", name: "ก", pieces: start.freq })?.links).toEqual([]);
    expect(readDraftData({ v: 1, start: "2027-01-01", end: "2027-01-31" })?.links).toEqual([]);
  });
});

describe("แผนที่เชื่อมไว้", () => {
  const plan = linkAllFrom(start, T, "instagram", "facebook").next;
  const asked = askedPieces(T, { ...plan.freq, tt_video: w(1) }), links = activeLinks(asked, plan.links);
  const P = [["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"]].map(([code, label]) => ({ code, label, useCaption: true, useHashtags: true }));
  const brief = { brandName: "A", start: "2027-01-01", end: "2027-01-28", freq: {}, pieces: asked, links, share: true, platforms: P, pillars: [], campaign: "", specialDays: [] } as unknown as MassPlanBrief;
  const ctx = { platforms: P, pillars: [], todayKey: "2027-01-01", existing: [], pieces: { types: T, asked, links } };
  const row = (o: object) => ({ line: 1, date: "2027-01-05", time: "19:00", platform: "Instagram", pillar: "", title: "ก", caption: "ข", hashtags: "", idea: "", piece: "อัลบั้มหลายรูป", ...o });

  it("นับงานจริง = กลุ่มละ 1 ชิ้น · ลงรวมนับทุกช่องทาง", () => {
    expect(pieceUnits(asked, links)).toHaveLength(5);
    expect(briefProduction(brief)).toEqual({ min: 56, max: 56 });
    expect(P.reduce((n, p) => n + briefCount(brief, p.code), 0)).toBe(108);
    expect(buildMassPlanPrompt(brief)).toContain("Instagram อัลบั้มหลายรูป + Facebook อัลบั้มหลายรูป");
  });
  it("แผนตัวอย่าง: ทุกใบที่เชื่อมมีครบทุกช่องทาง จำนวนใบ = งานจริง", () => {
    const r = sampleMassRows({ start: brief.start, end: brief.end, platforms: P.map((p) => p.code), freq: {}, share: true, pillars: [] }, { pieces: asked, links });
    if ("error" in r) throw new Error(r.error);
    const { posts } = groupMassPlan(r.rows, ctx);
    expect(posts).toHaveLength(56);
    expect(posts.filter((p) => p.captions.length === 2)).toHaveLength(52);
  });
  it("AI ภายนอกตอบหัวข้อไม่ตรงในวันเดียวกัน → รวมเป็นใบเดียว", () => {
    const { posts } = groupMassPlan([row({}), row({ platform: "Facebook", title: "ก อีกแบบ", time: "20:00" })], ctx);
    expect(posts).toHaveLength(1); expect(posts[0].captions.map((c) => c.piece)).toEqual(["ig_album", "fb_album"]);
  });
  it("ขาดแถวของช่องทางที่เชื่อม → เติมให้ · อยู่คนละวัน → เตือน ไม่เติมซ้ำ", () => {
    const one = groupMassPlan([row({})], ctx).posts;
    expect(one[0].captions.map((c) => c.platform)).toEqual(["instagram", "facebook"]);
    const two = groupMassPlan([row({}), row({ platform: "Facebook", date: "2027-01-09" })], ctx).posts;
    expect(two.map((p) => p.captions.length)).toEqual([1, 1]); expect(two[0].issues.some((i) => i.level === "warn" && i.text.includes("เชื่อมไว้"))).toBe(true);
  });
  it("หัวข้อซ้ำแต่คนละชิ้นงาน = คนละใบ หัวข้อไม่ชนกัน · กลุ่มเดียวกันยังรวมใบ", () => {
    const { posts } = groupMassPlan([row({}), row({ platform: "TikTok", piece: "วิดีโอ" }), row({ platform: "Facebook" })], ctx);
    expect(posts.map((p) => p.captions.length).sort()).toEqual([1, 2]);
    expect(new Set(posts.map((p) => p.title)).size).toBe(2);
  });
});
