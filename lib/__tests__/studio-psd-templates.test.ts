import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canEditJob, cleanJobInput, cleanTplEdit, cleanTplSizes, coverRect, isTplKey, psdDownloadHref, type TplSize } from "../studio-psd-templates";
import { DEFAULT_WORDS, WORD_GROUPS, WORD_LANGS, applyWords, caseLike, cleanWords, nextDouble, reshapeWords, shapeLike, wordTitle, wordsFromConfig, wordsValue } from "../studio-tpl-words";
import { applyLut } from "@/app/tasks/studio/ps-templates/preview-render";

const size = {
  key: "3x4", label: "3:4", w: 2160, h: 2880, psd_file_id: "1AbCdEfGhIjKlMn", psd_bytes: 5, cover_key: "studio/psd-templates/a.jpg", preview_key: "studio/psd-templates/a.json",
  slots: [{ n: "1", th: "รูป 1", en: "Photo 1" }, { n: "2", th: "รูป 2", en: "Photo 2" }],
  texts: [{ id: "[ข้อความ] หัวเรื่องบน {สีหลัก}", label: "หัวเรื่องบน", label_en: "Top", text: "CARRY" }, { id: "[ข้อความ] เมนู 1", label: "เมนู 1", label_en: "", text: "SEARCH" }],
  color: "#4a12ff", fonts: ["Cinzel"],
} satisfies TplSize;
const safe = (k: string) => !k.includes("..");

describe("เทมเพลต Photoshop", () => {
  it("รับเฉพาะขนาดที่มี PSD ใน Drive และมีช่องรูป", () => {
    expect(cleanTplSizes([size])).toMatchObject({ ok: true, sizes: [size] });
    expect(cleanTplSizes([{ ...size, psd_file_id: "" }]).ok).toBe(false);
    expect(cleanTplSizes([{ ...size, slots: [] }]).ok).toBe(false);
    expect(cleanTplSizes([size, size]).ok).toBe(false);
    expect(isTplKey("assets/x.jpg")).toBe(false);
  });
  it("ส่งงานต้องมีรูปครบ · เก็บเฉพาะคำ/สีที่ต่างจากแบบ", () => {
    const tpl = { name: "กระดาษฉีก", sizes: [size] }, photos = { 1: { key: "assets/a.jpg" }, 2: { key: "assets/b.jpg" } };
    expect(cleanJobInput({ size_key: "3x4", photos: { 1: photos[1] } }, tpl, safe).ok).toBe(false);
    expect(cleanJobInput({ size_key: "3x4", photos: { ...photos, 2: { key: "../x" } } }, tpl, safe).ok).toBe(false);
    const el = { id: "e1", key: "decor:gift", label: "", ratio: 1, x: 0.5, y: 0.5, w: 0.2, rot: 10, opacity: 80, flip: false, back: true };
    const withEl = cleanJobInput({ size_key: "3x4", photos, words: {}, elements: [el] }, tpl, safe);
    expect(withEl.ok && withEl.input.elements).toEqual([el]);
    expect(cleanJobInput({ size_key: "3x4", photos, words: {}, elements: [{ ...el, key: "../x" }] }, tpl, safe).ok).toBe(false);
    const r = cleanJobInput({ size_key: "3x4", photos, words: { [size.texts[0].id]: "NEW", [size.texts[1].id]: "SEARCH", hack: "x" }, color: "#4A12FF" }, tpl, safe);
    expect(r).toMatchObject({ ok: true, input: { title: "กระดาษฉีก", words: { [size.texts[0].id]: "NEW" }, color: "#4a12ff", project_id: null } });
    if (r.ok) expect(Object.keys(r.input.words)).toHaveLength(1);
  });
  it("แก้ได้เฉพาะงานที่ Photoshop ยังไม่หยิบ", () => { expect(["queued", "building", "done", "failed", "cancelled"].filter((s) => canEditJob(s as never))).toEqual(["queued", "failed", "cancelled"]); });
  it("ชื่อว่างบันทึกไม่ได้", () => { expect(cleanTplEdit({ name: " " }).ok).toBe(false); expect(cleanTplEdit({ note: "x" })).toEqual({ ok: true, patch: { note: "x" } }); });
  it("โหลด PSD จาก Google Drive ไม่ใช่ R2", () => { expect(psdDownloadHref("abc", "a/b")).toBe("/api/drive-video/abc?dl=a%20b.psd"); });
  it("จัดรูปเต็มช่องโดยไม่บิด", () => { expect(coverRect(200, 100, 100, 100)).toEqual({ sx: 50, sy: 0, sw: 100, sh: 100 }); });
  it("ตารางสีเดิม = สีเดิม", () => {
    const lut = new Uint8ClampedArray(64 * 64 * 4);
    for (let b = 0; b < 16; b++) for (let g = 0; g < 16; g++) for (let r = 0; r < 16; r++) { const i = ((Math.floor(b / 4) * 16 + g) * 64 + (b % 4) * 16 + r) * 4; lut[i] = r * 17; lut[i + 1] = g * 17; lut[i + 2] = b * 17; }
    const px = new Uint8ClampedArray([10, 120, 250, 255, 255, 0, 93, 255]);
    applyLut(px, lut);
    expect([...px]).toEqual([10, 120, 250, 255, 255, 0, 93, 255]);
  });
});

describe("คลังคำ", () => {
  it("ทุกหมวดประจำเดือนมีอย่างน้อย 5 สำนวน และผ่านตัวตรวจของตัวเองโดยไม่ถูกตัด", () => {
    for (const g of WORD_GROUPS.filter((x) => x.key !== "other")) expect(DEFAULT_WORDS.filter((w) => w.group === g.key).length, g.key).toBeGreaterThanOrEqual(5);
    expect(cleanWords(DEFAULT_WORDS)).toEqual({ ok: true, words: DEFAULT_WORDS });
  });
  it("Double Digit ใส่เลขรอบให้ และเลือกรอบถัดไป", () => {
    const w = DEFAULT_WORDS.find((x) => x.group === "double")!;
    expect(wordTitle(w, 11)).toBe("11.11 mega SALE");
    expect(applyWords([{ id: "a", label: "ตัวอักษรสติกเกอร์ 1", label_en: "", text: "N" }, { id: "m", label: "เมนู 1", label_en: "", text: "HOME" }], w, 2)).toEqual({ a: "2" });
    expect([new Date(2027, 0, 1), new Date(2027, 0, 2), new Date(2027, 11, 13)].map(nextDouble)).toEqual([1, 2, 1]);
  });
  it("ตรุษจีน: ทุกคำมีครบ 3 ภาษา · อักษรจีนจัดบรรทัดตามแบบ", () => {
    const cny = DEFAULT_WORDS.filter((w) => w.group === "cny");
    for (const l of WORD_LANGS) expect(cny.filter((w) => w.lang === l.key).map((w) => w.zh)).toEqual(cny.filter((w) => w.lang === "th").map((w) => w.zh));
    const tx = (id: string, label: string, text: string) => ({ id, label, label_en: "", text }), w = cny.find((x) => x.lang === "en" && x.zh === "羊年大吉")!;
    expect(applyWords([tx("z", "อักษรจีน", "三\n羊\n开\n泰"), tx("t", "หัวเรื่องบน", "x"), tx("b", "หัวเรื่องล่าง", "x"), tx("p", "หัวเรื่องปก", "x"), tx("y", "ปีจีน", "丁")], w, 1)).toEqual({ z: "羊\n年\n大\n吉", t: "LUCKY", b: "GOAT YEAR", p: "LUCKY GOAT YEAR" });
    expect([shapeLike("羊年\n大吉", "三羊开泰"), shapeLike("三羊开泰", "羊\n年\n大\n吉")]).toEqual(["三羊\n开泰", "羊年大吉"]);
    expect(reshapeWords([tx("z", "อักษรจีน", "三羊开泰")], { z: "羊\n年\n大\n吉", o: "a" })).toEqual({ z: "羊年大吉", o: "a" });
    expect(reshapeWords([tx("z", "อักษรจีน", "三羊开泰")], { z: "三\n羊\n开\n泰" })).toEqual({});
  });
  it("หัวเรื่องลายมือไม่ใช้ตัวพิมพ์ใหญ่ล้วน · แบบตัวใหญ่ ตัวเลข ไทย คำกลาง ไม่เปลี่ยน", () => {
    const tx = (id: string, label: string, text: string) => ({ id, label, label_en: "", text }), w = DEFAULT_WORDS.find((x) => x.id === "payday-2")!;
    expect(applyWords([tx("t", "หัวเรื่องบน", "Sneak"), tx("b", "หัวเรื่องล่าง", "peek"), tx("l", "บรรทัดเล็ก", "The online store")], w, 1)).toEqual({ t: "Payday", b: "Sale", l: "PAYDAY SALE IS ON" });
    expect(applyWords([tx("t", "หัวเรื่องบน", "CARRY"), tx("b", "หัวเรื่องล่าง", "STORY")], w, 1)).toEqual({ t: "PAYDAY", b: "SALE" });
    expect(["2.2", "โชคดี", "IT'S NEW", "Mixed"].map((v) => caseLike("หัวเรื่องบน", "Sneak", v))).toEqual(["2.2", "โชคดี", "It's New", "Mixed"]);
    expect(caseLike("คำกลาง", "Your", "BIG")).toBe("BIG");
  });
  it("หมวดใหม่เติมให้ทีมที่แก้คลังคำไว้แล้ว · ลบทั้งหมวดแล้วไม่โผล่กลับ", () => {
    const mine = DEFAULT_WORDS.filter((w) => w.group === "payday"), old = wordsFromConfig({ words: mine });
    expect([old.filter((w) => w.group === "cny").length, old.filter((w) => w.group === "double").length]).toEqual([24, 0]);
    expect(wordsFromConfig(wordsValue(mine))).toEqual(mine);
  });
  it("สำนวนที่ไม่มีหัวเรื่องบันทึกไม่ได้ · ค่าเสีย = ชุดตั้งต้น", () => { expect(cleanWords([{ mid: "x" }]).ok).toBe(false); expect(wordsFromConfig(null)).toBe(DEFAULT_WORDS); });
});

describe("แผง Photoshop", () => {
  const host = readFileSync("desktop/isg-studio-panel/jsx/host.jsx", "utf8"), panel = readFileSync("desktop/isg-studio-panel/js/panel.js", "utf8");
  it("เลขรุ่นของแผงกับสคริปต์ตรงกัน", () => { expect(/isgVersion\(\) \{ return "(\d+)"/.exec(host)?.[1]).toBe(/WANT_HOST = "(\d+)"/.exec(panel)?.[1]); });
  it("ไม่กลับไปใช้ขั้นตอนที่ทำรูปเสียเป็นแผ่น (rasterize)", () => { 
    expect(host).toContain("putPhoto(so,file)");
    // ใช้ได้ที่เดียว: ตัวตรวจรูปเสีย ทำกับสำเนาชั่วคราวที่ปิดทิ้ง ไม่แตะงานจริง
    const check = host.slice(host.indexOf("function binsOfLayer"), host.indexOf("function diff("));
    expect(check).toContain("RasterizeType"); expect(check).toContain("DONOTSAVECHANGES");
    expect(host.replace(check, "")).not.toContain("RasterizeType");
  });
  it("ใส่รูปแล้วต้องตรวจรูปเสียทุกครั้ง", () => { expect(host).toMatch(/function fill\(doc,layer,file,th,cut\)\{for\(.*binsOfLayer\(doc,layer\)/); });
});
