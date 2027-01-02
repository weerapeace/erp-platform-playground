import { describe, expect, it } from "vitest";
import { LETTER_ORDER, cleanLetterSet, cleanWord, fallbackChars, layoutWord, looksLikeLetters, missingChars, nineSlice, readLetters, renameGlyph, resizeWord, splitTouching, type LetterSet, type WordSpec } from "@/lib/letter-set";
import { cleanEl } from "@/lib/gift-card-design";

type B = { x: number; y: number; w: number; h: number };
const ROWS = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "abcdefghijklm", "nopqrstuvwxyz", "0123456789"];
/** แผ่นจำลอง: ตัวใหญ่สูง 60 · ตัวเล็กเตี้ย 40 · มีหาง/จุด */
function sheet(skip = "", extras = true): B[] {
  const out: B[] = [];
  ROWS.forEach((row, r) => [...row].forEach((c, i) => {
    if (skip.includes(c)) return;
    const base = 100 + r * 120, x = 20 + i * 70, tall = /[A-Z0-9bdfhklt]/.test(c), tail = "gjpqy".includes(c), h = tall ? 60 : 40;
    out.push({ x, y: base - h, w: /[Iil1]/.test(c) ? 12 : 40, h: h + (tail ? 16 : 0) });
    if ("ij".includes(c)) out.push({ x: x + 1, y: base - 60, w: 10, h: 10 });
  }));
  if (extras) out.push({ x: 20, y: 640, w: 200, h: 80 }, { x: 260, y: 640, w: 200, h: 80 }, { x: 500, y: 660, w: 300, h: 6 }, { x: 500, y: 676, w: 300, h: 6 });
  return out;
}
const set = (skip = ""): LetterSet => ({ src: "r2:studio/a.png", w: 1000, h: 800, ink: "#112233", ...readLetters(sheet(skip)) });
const word = (o: Partial<WordSpec>): WordSpec => ({ ...set(), text: "SALE", gap: 0.1, part: -1, ...o });
const measure = (t: string, s: number) => ({ w: t.length * s * 0.5, up: s * 0.8, down: s * 0.2 });

describe("ชุดตัวอักษรจากรูป", () => {
  it("อ่านครบ 62 ตัว จุด i j รวมกับตัว · กล่อง 2 เส้นคู่ 1", () => {
    const s = readLetters([...sheet()].reverse());
    expect(s.g.map((x) => x[0]).join("")).toBe(LETTER_ORDER + "."); expect(s.cap).toBe(60); expect(looksLikeLetters(s)).toBe(true); expect(missingChars(s)).toBe("");
    expect(s.g.find((x) => x[0] === "i")!.slice(2)).toEqual([280, 12, 60, 340]); expect(s.g.find((x) => x[0] === "g")![5]).toBe(340);
    expect(s.parts.map((p) => p.k)).toEqual(["box", "box", "line"]);
  });
  it("ตัวหายในแถวหนึ่ง ไม่ลามไปแถวอื่น · ไม่มีกล่องก็อ่านได้ · ของตกแต่งไม่ใช่แผ่นตัวอักษร", () => {
    const s = readLetters(sheet("m")); expect(s.g.filter((x) => /[A-Zn-z0-9]/.test(x[0]))).toHaveLength(26 + 13 + 10); expect(missingChars(s)).toBe("m");
    expect(readLetters(sheet("", false)).parts).toEqual([]);
    expect(looksLikeLetters(readLetters([0, 1, 2, 3, 4, 5].map((i) => ({ x: i * 150, y: (i % 2) * 200, w: 100, h: 100 }))))).toBe(false); expect(readLetters([]).g).toEqual([]);
  });
  it("จุดรบกวนของไฟล์ JPG เยอะกว่าตัวอักษร ก็ยังอ่านครบและกรอบไม่บวม", () => {
    const specks = Array.from({ length: 200 }, (_, i) => ({ x: (i * 37) % 950, y: 30 + ((i * 53) % 600), w: 4, h: 5 })), s = readLetters([...sheet(), ...specks]);
    expect(s.g).toEqual(readLetters(sheet()).g); expect(s.parts).toHaveLength(3);
  });
  it("สองตัวแตะกัน = ผ่าให้ ไม่คิดว่าเป็นกล่อง แถวต่อไปอ่านครบ", () => {
    const boxes = sheet(), w = boxes.findIndex((b) => b.x === 20 + 9 * 70 && b.y === 160), a = boxes[w], glued = { ...a, w: 40 + 70 + 24 };
    const list = [...boxes.slice(0, w), glued, ...boxes.slice(w + 2)];
    const s = readLetters(list, (b) => [{ ...b, w: 40 }, { ...b, x: b.x + 70, w: b.w - 70 }]);
    expect(s.g.map((x) => x[0]).join("")).toBe(LETTER_ORDER + "."); expect(s.parts).toHaveLength(3);
    // ผ่าตรงจุดที่หมึกบางสุด
    const mask = new Uint8Array(30 * 10); for (let y = 0; y < 10; y++) for (let x = 0; x < 30; x++) if (x < 12 || x > 15 || y === 5) mask[y * 30 + x] = 1;
    const [l, r] = splitTouching(mask, 30, { x: 0, y: 0, w: 30, h: 10 }); expect(l.x + l.w).toBeLessThanOrEqual(r.x); expect(r.x).toBeGreaterThanOrEqual(12); expect(r.x).toBeLessThanOrEqual(16);
  });
  it("เลขแบบโบราณห้อยใต้เส้น: 1.1 จุดอยู่บนเส้นเดียวกับเลข · จุดยืมจากตัว i", () => {
    const old = sheet().map((b) => (b.y === 520 && [3, 4, 5, 7, 9].includes((b.x - 20) / 70) ? { ...b, y: b.y + 16 } : b)), s = { ...set(), ...readLetters(old) };
    const [a, dot, c] = layoutWord({ ...s, text: "1.1", gap: 0.1, part: -1 }, measure)!.items as { t: string; y: number; h: number }[];
    expect(dot.t).toBe("glyph"); expect(dot.y + dot.h).toBeCloseTo(a.y + a.h); expect(c.y).toBe(a.y);
  });
  it("แก้ชื่อตัว = สลับกับตัวที่ใช้ชื่อนั้นอยู่", () => {
    const g = renameGlyph(set().g, 0, "B"); expect(g[0][0]).toBe("B"); expect(g[1][0]).toBe("A"); expect(renameGlyph(g, 0, "")[0][0]).toBe("");
  });
  it("เรียงคำบนเส้นฐานเดียวกัน · ระยะห่าง · หลายบรรทัด · กล่องครอบคำ", () => {
    const a = layoutWord(word({ text: "Ag" }), measure)!; const [A, g] = a.items as { y: number; h: number }[];
    expect(A.y + A.h).toBeCloseTo(g.y + g.h - 16);
    expect(layoutWord(word({ gap: 0.5 }), measure)!.w).toBeGreaterThan(layoutWord(word({ gap: 0 }), measure)!.w);
    expect(layoutWord(word({ text: "SALE\n50" }), measure)!.h).toBeGreaterThan(120); expect(layoutWord(word({ text: "  " }), measure)).toBeNull();
    const b = layoutWord(word({ part: 0 }), measure)!; expect(b.items[0]).toMatchObject({ t: "part", k: "box" }); expect((b.items[0] as { w: number }).w).toBeCloseTo(b.w); expect((b.items[0] as { h: number }).h).toBeCloseTo(b.h);
    const l = layoutWord(word({ part: 2 }), measure)!; expect(l.items[0]).toMatchObject({ t: "part", k: "line" }); expect(l.h).toBeGreaterThan(60);
  });
  it("ภาษาไทยและ ฿ ใช้ฟอนต์แทนเป็นก้อนเดียว (สระไม่หลุด) · ไม่มีตัวเล็กใช้ตัวใหญ่", () => {
    const s = word({ text: "ลดที่ 50฿" }); expect(fallbackChars(s, s.text)).toBe("ลดท฿");
    expect(layoutWord(s, measure)!.items.filter((i) => i.t === "font").map((i) => (i as { text: string }).text)).toEqual(["ลดที่", "฿"]);
    expect(fallbackChars(set("m"), "m")).toBe("");
  });
  it("กล่อง 9 ช่องเต็มพอดีปลายทาง · แก้คำแล้วขนาดตัวและจุดกลางเท่าเดิม ไม่ล้นผืน", () => {
    const n = nineSlice([0, 0, 100, 50], { x: 0, y: 0, w: 400, h: 100 }); expect(n).toHaveLength(9); expect(n[8][4] + n[8][6]).toBeCloseTo(400); expect(n[8][5] + n[8][7]).toBeCloseTo(100);
    expect(resizeWord({ x: 10, y: 10, w: 20, h: 10 }, 200, { w: 400, h: 100 }, 1, { w: 100, h: 100 })).toEqual({ x: 0, y: 10, w: 40, h: 10 });
    expect(resizeWord({ x: 10, y: 10, w: 20, h: 10 }, 200, { w: 4000, h: 100 }, 1, { w: 100, h: 100 }).w).toBe(100);
  });
  it("บันทึกในแบบร่างแล้วยังแก้คำได้ · ข้อมูลเพี้ยนถูกทิ้ง", () => {
    const w = word({ part: 0 }), e = cleanEl({ id: "a", kind: "image", x: 0, y: 0, w: 10, h: 5, src: "r2:w.png", word: w }, { w: 100, h: 100 });
    expect(e!.word).toEqual(w); expect(cleanWord({ ...w, src: "https://x/a.png" })).toBeNull(); expect(cleanWord({ ...w, text: "" })).toBeNull();
    expect(cleanLetterSet({ ...set(), g: [["A", -5, 0, 10, 10, 10], ["BB", 0, 0, 5, 5, 5]] })).toBeNull(); expect(cleanWord({ ...w, part: 99 })!.part).toBe(-1);
  });
});
