import { describe, expect, it } from "vitest";
import {
  NO_IDEAS, addIdeas, applyFixed, attachFixed, cleanAsks, cleanFixed, cleanIdeas, clearUnused, fixedPosts, ideaPool, ideaPromptLines, optionsOf, patchSlot, pickIdea, readIdeaAnswer, removeIdea, restoreIdeas,
  slotDone, slotFilled, moveSlot, fillEmptyDays, spreadSlots, spreadTogether, usedIn, type MassIdeas, type SlotUnit,
} from "@/lib/marketing/mass-ideas";
import { buildMassPlanContext, massPostBrief, openDays, type FixedPost, type MassPlanBrief, type MassPost } from "@/lib/marketing/mass-plan";
import { readDraftData } from "@/lib/marketing/mass-drafts";
import { sampleDayIdeas, sampleMassRows } from "@/lib/content-trial-samples";
import { DEFAULT_PIECE_TYPES as T, askedPieces } from "@/lib/marketing/mass-pieces";

const R = { start: "2027-01-04", end: "2027-01-10" }, ALL = openDays(R.start, R.end, new Set());
const U: SlotUnit[] = [{ id: "ig_album", ids: ["ig_album", "fb_album"], count: 3 }, { id: "ig_story", ids: ["ig_story"], count: 7 }];
const sl = (m: MassIdeas, units = U, open = ALL) => spreadSlots(units, open, m.slots, R);
let n = 0; const id = () => `i${++n}`;
const got = (slot: string, ...t: string[]) => t.map((title) => ({ slot, title, idea: `ทำ ${title}`, reason: "r", product: null }));
const P = { id: "p1", code: "KC1", name: "กระเป๋า" };

describe("ลากย้ายวัน", () => {
  it("ย้ายใบเดียว ใบอื่นอยู่วันเดิมทุกใบ · ย้อนแล้วเหมือนเดิม", () => {
    const before = sl(NO_IDEAS), a = before.find((x) => x.unit === "ig_album")!, to = ALL.find((d) => !before.some((x) => x.unit === "ig_album" && x.date === d))!;
    const m = moveSlot(NO_IDEAS, before, a.key, to), after = sl(m);
    const at = (s: typeof before) => Object.fromEntries(s.map((x) => [x.key, x.date]));
    expect(at(after)).toEqual({ ...at(before), [a.key]: to });
    expect(at(sl(patchSlot(m, a, { date: a.date, moved: false })))).toEqual(at(before));
  });
  it("วันที่ลากไว้ไปถึงร่างจริง แม้ยังไม่ได้เลือกเรื่อง · เก็บในดราฟต์ได้", () => {
    const before = sl(NO_IDEAS), a = before[0], m = cleanIdeas(JSON.parse(JSON.stringify(moveSlot(NO_IDEAS, before, a.key, ALL[6]))));
    const f = fixedPosts(m, sl(m), U);
    expect(f).toHaveLength(1); expect(f[0]).toMatchObject({ date: ALL[6], title: "", idea: "" });
    const ai = [{ date: ALL[1], title: "เรื่องของ AI", pieces: f[0].pieces, idea: "x", products: [] as string[] }];
    expect(applyFixed(ai, f, () => ai[0], (x) => x)).toEqual([{ ...ai[0], date: ALL[6] }]);
  });
});

describe("โพสต์ตกวันไหน", () => {
  it("จำนวนครบ กระจายห่างกัน กุญแจไม่ซ้ำ", () => {
    const s = sl(NO_IDEAS);
    expect(s).toHaveLength(10); expect(new Set(s.map((x) => x.key)).size).toBe(10);
    expect(new Set(s.filter((x) => x.unit === "ig_story").map((x) => x.date)).size).toBe(7);
  });
  it("โพสต์มากกว่าจำนวนวัน = ไม่มีวันว่าง ไม่กอง และวันเดียวไม่ซ้ำประเภท (เคสจริง 30 วัน 39 โพสต์)", () => {
    for (const counts of [[9, 17, 13], [13, 13, 13], [30, 4, 5], [4, 9, 9, 9], [31, 1]]) for (const d of [30, 31]) {
      const per = spreadTogether(counts, d), load = Array.from({ length: d }, (_, i) => per.flat().filter((x) => x === i).length);
      expect(per.map((x) => x.length)).toEqual(counts); expect(Math.max(...load)).toBeLessThanOrEqual(2);
      if (per.flat().length >= d) expect(Math.min(...load)).toBe(1);
      counts.forEach((n, u) => { if (n <= d) expect(new Set(per[u]).size).toBe(n); });
    }
  });
  it("สตอรี่ทุกวันไม่ช่วยบังวันที่ไม่มีโพสต์ · ช่องที่ทีมใส่ไว้กองวันเดียว ที่เหลือย้ายมาเติมวันว่าง", () => {
    const units: SlotUnit[] = [{ id: "a", ids: ["a"], count: 4 }, { id: "b", ids: ["b"], count: 4 }, { id: "s", ids: ["s"], count: 7, kind: "story" }];
    const posts = (m: MassIdeas) => new Set(sl(m, units).filter((x) => x.unit !== "s").map((x) => x.date)).size;
    expect(posts(NO_IDEAS)).toBe(7);
    const two = [0, 1].reduce((m, i) => patchSlot(m, { key: `z${i}`, unit: "a", date: ALL[0] }, { note: "x" }), NO_IDEAS);
    expect(posts(two)).toBe(7);
  });
  it("เติมวันว่างของร่าง AI: ไม่ย้ายใบที่ล็อก ไม่มีให้ย้าย = ปล่อยว่าง", () => {
    const x = (date: string, k: string) => ({ date, k }), o = { movable: (y: { k: string }) => y.k !== "ล็อก", kindOf: (y: { k: string }) => y.k };
    expect(fillEmptyDays([x("1", "ล็อก"), x("1", "ก"), x("3", "ข")], ["1", "2", "3"], o)).toEqual([x("1", "ล็อก"), x("2", "ก"), x("3", "ข")]);
    expect(fillEmptyDays([x("1", "ก")], ["1", "2"], o)).toEqual([x("1", "ก")]);
  });
  it("วันที่ใส่ไอเดียแล้วไม่ขยับ แม้เพิ่ม/ลดจำนวน เปลี่ยนการเชื่อม หรือข้ามวันอื่น", () => {
    const a = sl(NO_IDEAS).filter((x) => x.unit === "ig_album")[1];
    const m = patchSlot(NO_IDEAS, a, { note: "ถ่ายบนโต๊ะ" });
    for (const c of [1, 2, 5]) { const s = sl(m, [{ ...U[0], count: c }]); expect(s).toHaveLength(c); expect(s.find((x) => x.key === a.key)?.date).toBe(a.date); }
    expect(sl(m, [{ id: "fb_album", ids: ["fb_album", "ig_album"], count: 3 }]).find((x) => x.key === a.key)?.date).toBe(a.date);
    const other = ALL.find((d) => d !== a.date)!;
    expect(sl(m, U, ALL.filter((d) => d !== other)).find((x) => x.key === a.key)?.date).toBe(a.date);
  });
  it("ข้ามวันนั้นเอง = ย้ายไปวันใกล้สุด · เอากลับ = กลับที่เดิม · จำนวน 0 = ข้อมูลยังอยู่", () => {
    const a = sl(NO_IDEAS).filter((x) => x.unit === "ig_album")[1], m = patchSlot(NO_IDEAS, a, { note: "x" });
    const moved = sl(m, U, ALL.filter((d) => d !== a.date)).find((x) => x.key === a.key)!;
    expect(moved.date).not.toBe(a.date); expect(sl(m).find((x) => x.key === a.key)?.date).toBe(a.date);
    expect(sl(m, [{ ...U[0], count: 0 }])).toHaveLength(0); expect(m.slots).toHaveLength(1);
    expect(sl(m, U, [])).toHaveLength(0);
  });
});

describe("เลือกไอเดียและคลัง", () => {
  const [a, b] = sl(NO_IDEAS);
  const m = addIdeas(NO_IDEAS, [a, b], [...got(a.key, "A1", "A2", "A3"), ...got(b.key, "B1"), ...got("ไม่มีช่องนี้", "X")], id);
  const A = optionsOf(m, a.key);
  it("ไอเดียเข้าช่องตัวเอง · เลือก/เลิก หัวข้อตามไอเดีย แต่ไม่ทับที่พิมพ์เอง", () => {
    expect(A.map((x) => x.title)).toEqual(["A1", "A2", "A3"]); expect(m.ideas).toHaveLength(4);
    let c = pickIdea(m, a, A[0].id); expect(c.slots.find((x) => x.id === a.key)?.title).toBe("A1");
    c = pickIdea(c, a, A[1].id); expect(c.slots.find((x) => x.id === a.key)?.title).toBe("A2");
    expect(slotDone(sl(c).find((x) => x.key === a.key)?.plan)).toBe(true);
    c = patchSlot(c, a, { title: "ตั้งเอง" }); c = pickIdea(c, a, A[2].id); expect(c.slots.find((x) => x.id === a.key)?.title).toBe("ตั้งเอง");
    const off = pickIdea(pickIdea(m, a, A[0].id), a, A[0].id).slots.find((x) => x.id === a.key)!; expect([off.pick, off.title]).toEqual([null, ""]); expect(slotFilled(off)).toBe(false);
  });
  it("คลัง = ที่ยังไม่มีวันไหนใช้ · เอาไปใช้วันอื่นได้", () => {
    const c = pickIdea(m, b, A[2].id);
    expect(usedIn(sl(c), A[2].id)?.key).toBe(b.key);
    expect(ideaPool(c, sl(c)).map((x) => x.title)).toEqual(["A1", "A2", "B1"]);
    expect(ideaPool(c, sl(c), b.key).map((x) => x.title)).toEqual(["A1", "A2"]);
    expect(clearUnused(c).ideas.map((x) => x.title)).toEqual(["A3"]);
  });
  it("ขอใหม่: อันเดิมเข้าคลัง อันที่เลือกไว้ไม่หาย · ลบแล้วย้อนได้", () => {
    const c = addIdeas(pickIdea(m, a, A[0].id), [a], got(a.key, "N1"), id);
    expect(optionsOf(c, a.key).map((x) => x.title)).toEqual(["A1", "N1"]); expect(c.ideas).toHaveLength(5);
    const del = removeIdea(c, A[0].id); expect(del.slots.find((x) => x.id === a.key)?.pick).toBeNull();
    expect(restoreIdeas(del, c).slots.find((x) => x.id === a.key)?.pick).toBe(A[0].id);
  });
  it("เก็บในดราฟต์แล้วเปิดกลับครบ · ดราฟต์เก่า/ข้อมูลเพี้ยนไม่พัง", () => {
    const c = patchSlot(pickIdea(m, a, A[0].id), a, { images: ["r2/a.jpg"], links: [{ url: "https://x.co/1" }], products: [P] });
    expect(cleanIdeas(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(readDraftData({ v: 1, start: R.start, end: R.end })?.ideas).toEqual(NO_IDEAS);
    expect(cleanIdeas({ ideas: [{ id: "1" }, null], slots: [{ id: "s", unit: "u", date: "x" }, { id: "s", unit: "u", date: "2027-01-04", pick: "หาย", links: [{ url: "javascript:1" }] }] }).slots).toMatchObject([{ pick: null, links: [] }]);
  });
});

describe("ถามและอ่านคำตอบ AI", () => {
  const asks = cleanAsks([{ key: "a", date: "2027-01-05", label: "IG อัลบั้ม", products: [P], note: "โทนอุ่น", avoid: ["เก่า"] }, { key: "b", date: "2027-01-06", label: "Story" }, { key: "นอกช่วง", date: "2027-02-01" }, { key: "a", date: "2027-01-07" }], R.start, R.end);
  it("คำถามมีวัน สินค้า โน้ต และเรื่องที่มีแล้ว", () => {
    expect(asks.map((x) => x.key)).toEqual(["a", "b"]);
    const p = ideaPromptLines(asks, { taken: ["มีแล้ว"] }).join("\n");
    for (const w of ["KC1 กระเป๋า", "โทนอุ่น", "- มีแล้ว", "ไม่เอาซ้ำกับ: เก่า"]) expect(p).toContain(w);
  });
  it("อ่าน JSON ที่มีข้อความห่อ · ตัดซ้ำ เกิน 3 และเลขช่องผิด", () => {
    const r = ["หนึ่ง", "สอง", "หนึ่ง!", "มีแล้ว", "สาม", "สี่"].map((title) => ({ i: 1, title, product: "KC1" }));
    const out = readIdeaAnswer("ได้เลย\n```json\n" + JSON.stringify({ ideas: [...r, { i: 2, title: "ห้า" }, { i: 9, title: "หก" }] }) + "\n```", asks, ["มีแล้ว"]);
    expect(out.map((x) => `${x.slot}:${x.title}`)).toEqual(["a:หนึ่ง", "a:สอง", "a:สาม", "b:ห้า"]);
    expect(readIdeaAnswer("ไม่ใช่ json", asks)).toEqual([]); expect(readIdeaAnswer(null, asks)).toEqual([]);
  });
});

describe("ไอเดียที่เลือกไปถึงร่างจริง", () => {
  const f: FixedPost = { date: "2027-01-06", pieces: ["ig_album", "fb_album"], title: "เรื่องที่เลือก", idea: "ถ่ายบนโต๊ะ", products: [P], images: ["r.jpg"], links: [{ url: "https://x.co" }] };
  it("รวมไอเดีย + โน้ต + สินค้า เป็นโพสต์ที่ต้องมี · ช่องว่างไม่ส่ง", () => {
    const a = sl(NO_IDEAS).find((x) => x.unit === "ig_album")!;
    let m = addIdeas(NO_IDEAS, [a], [{ ...got(a.key, "A1")[0], product: P }], id);
    expect(fixedPosts(m, sl(m), U)).toEqual([]);
    m = patchSlot(pickIdea(m, a, m.ideas[0].id), a, { note: "แสงเช้า" });
    expect(fixedPosts(m, sl(m), U)).toMatchObject([{ date: a.date, pieces: ["ig_album", "fb_album"], title: "A1", idea: "ทำ A1\nแสงเช้า", products: [P] }]);
    expect(cleanFixed([f, { ...f, date: "2030-01-01" }, { ...f, pieces: ["zz"] }], R.start, R.end, (x) => x !== "zz")).toHaveLength(1);
  });
  it("ร่าง AI: จำนวนเท่าเดิม วัน/หัวข้อตรงที่เลือก · ไม่มีใบให้ใช้ = เพิ่ม", () => {
    const row = (date: string, title: string, pieces: string[]) => ({ date, title, pieces, idea: "เดิม", products: [] as string[] });
    const make = (x: FixedPost) => row(x.date, x.title, x.pieces), only = <T extends { pieces: string[] }>(x: T, pieces: string[]) => ({ ...x, pieces });
    const out = applyFixed([row("2027-01-04", "ก", ["ig_album", "fb_album"]), row("2027-01-07", "ข", ["ig_album", "fb_album"]), row("2027-01-06", "ค", ["ig_story"])], [f], make, only);
    expect(out).toHaveLength(3); expect(out[1]).toMatchObject({ date: "2027-01-06", title: "เรื่องที่เลือก", idea: "ถ่ายบนโต๊ะ", products: ["KC1"] }); expect(out[0].title).toBe("ก"); expect(out[2].title).toBe("ค");
    expect(applyFixed([row("2027-01-06", "ค", ["ig_story"])], [f], make, only)).toHaveLength(2);
    expect(applyFixed([row("2027-01-05", "รวม", ["ig_single", "ig_album"])], [{ ...f, pieces: ["ig_album"] }], make, only)).toMatchObject([{ title: "เรื่องที่เลือก", pieces: ["ig_album"] }, { title: "รวม", date: "2027-01-05", pieces: ["ig_single"] }]);
  });
  const post = (o: Partial<MassPost>): MassPost => ({ key: "k", date: "2027-01-06", time: "10:00", title: "เรื่องที่เลือก", pillarId: null, pillarRaw: "", trend: "", productIds: [], captions: [{ platform: "instagram", caption: "c", hashtags: "", idea: "ถ่ายบนโต๊ะ", piece: "ig_album" }], issues: [], rowIssues: [], include: true, blocked: false, lines: [], ...o });
  const o = { platformOf: (x: string) => T.find((y) => y.id === x)?.platform ?? null, isStory: (x: string) => x === "ig_story", time: "19:00" };
  it("หน้าตรวจ: ติดไอเดีย/รูปอ้างอิง/สินค้า ไม่เขียนไอเดียซ้ำในบรีฟ", () => {
    const [p] = attachFixed([post({})], [f], o);
    expect(p).toMatchObject({ refImages: ["r.jpg"], refLinks: f.links, productIds: ["p1"], ideaNote: "ถ่ายบนโต๊ะ", rowIssues: [] });
    expect(massPostBrief(p, (c) => c)?.match(/ถ่ายบนโต๊ะ/g)).toHaveLength(1);
  });
  it("AI ข้างนอกเปลี่ยนหัวข้อ = ใช้หัวข้อที่เลือกพร้อมเตือน · ไม่เขียนให้ = เพิ่มใบว่างพร้อมเตือน", () => {
    const [p] = attachFixed([post({ title: "เรื่องอื่น" })], [f], o); expect(p.title).toBe("เรื่องที่เลือก"); expect(p.rowIssues).toHaveLength(1);
    const two = attachFixed([post({ date: "2027-01-09", title: "เรื่องอื่น" })], [f], o);
    expect(two).toHaveLength(2); expect(two[0]).toMatchObject({ title: "เรื่องที่เลือก", date: "2027-01-06", time: "19:00", refImages: ["r.jpg"] }); expect(two[0].captions.map((c) => c.platform)).toEqual(["instagram", "facebook"]); expect(two[0].rowIssues).toHaveLength(1);
  });
  it("แผนตัวอย่าง (โหมดทดลอง) และ prompt ใช้ไอเดียที่เลือก", () => {
    const pieces = { ig_album: { n: 3, unit: "week" as const }, fb_album: { n: 3, unit: "week" as const } };
    const pl = ["instagram", "facebook"], asked = askedPieces(T, pieces);
    const r = sampleMassRows({ ...R, platforms: pl, pieces, links: [["ig_album", "fb_album"]], share: false }, { pieces: asked, links: [["ig_album", "fb_album"]], fixed: [f] });
    if ("error" in r) throw new Error(r.error);
    expect(r.posts).toBe(3); expect(r.rows.filter((x) => x.title === "เรื่องที่เลือก" && x.date === "2027-01-06")).toHaveLength(2);
    const brief = { brandName: "LM", ...R, freq: {}, share: false, pieces: asked, links: [["ig_album", "fb_album"]], platforms: pl.map((c) => ({ code: c, label: c })), pillars: [], specialDays: [], campaign: "", extra: "", fixed: [f] } as unknown as MassPlanBrief;
    expect(buildMassPlanContext(brief).join("\n")).toContain("เรื่องที่เลือก");
    const s = sampleDayIdeas([{ key: "a", date: R.start, label: "", products: [P], note: "", avoid: [] }, { key: "b", date: R.start, label: "", products: [], note: "", avoid: [] }]);
    expect(s).toHaveLength(6); expect(new Set(s.map((x) => x.title)).size).toBe(6); expect(s[0].product?.code).toBe("KC1");
  });
});
