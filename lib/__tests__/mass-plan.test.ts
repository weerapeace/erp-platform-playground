import { describe, it, expect } from "vitest";
import { parseTableText } from "@/lib/paste-table";
import {
  buildMassPlanPrompt, specialDaysBetween, countForRange, freqFromMonthly, monthlyFromFreq, productionRange, monthRange, parseMassPlanText, matchPlatform, matchPillar,
  normTime, normalizeHashtagText, groupMassPlan, postLevel, briefFromCaptions, validateCreatePost, activeTrends, massPostBrief, selectableTrends, matchProductCodes, type MassPlatform,
} from "@/lib/marketing/mass-plan";

const PLATS: MassPlatform[] = [
  { code: "facebook", label: "Facebook", useCaption: true, useHashtags: true },
  { code: "instagram", label: "Instagram", useCaption: true, useHashtags: true },
  { code: "tiktok", label: "TikTok", useCaption: true, useHashtags: true },
  { code: "shopee", label: "Shopee", useCaption: false, useHashtags: false, note: "16:9 1 รูป" },
  { code: "line_oa", label: "LINE OA", useCaption: true, useHashtags: true },
  { code: "line_shopping", label: "LINE SHOPPING", useCaption: true, useHashtags: true },
  { code: "x", label: "X", useCaption: true, useHashtags: true },
];
const PILLARS = [{ id: "p1", name: "โชว์สินค้า" }, { id: "p2", name: "โปรโมชั่น" }, { id: "p3", name: "รีวิว/UGC" }];
const ctx = { platforms: PLATS, pillars: PILLARS, todayKey: "2026-11-01", existing: [] };

describe("parseTableText (ของกลาง paste-table)", () => {
  it("ตาราง Markdown ของ ChatGPT: ตัดเส้นคั่น · \\| ในเนื้อหาไม่แยกช่อง · <br> = ขึ้นบรรทัด", () => {
    const g = parseTableText("| วันที่ | หัวข้อ |\n|---|:---:|\n| 3/11/2569 | ลด 1\\|2 <br> ต่อ |\n");
    expect(g).toEqual([["วันที่", "หัวข้อ"], ["3/11/2569", "ลด 1|2 \n ต่อ"]]);
  });
  it("TSV ที่ช่องมีหลายบรรทัด (Excel ครอบด้วย \"...\") ไม่ทำให้แถวเพี้ยน", () => {
    const g = parseTableText('a\t"บรรทัด1\nบรรทัด2, มีจุลภาค"\tc\nd\te\tf');
    expect(g).toEqual([["a", "บรรทัด1\nบรรทัด2, มีจุลภาค", "c"], ["d", "e", "f"]]);
  });
  it("CSV + เครื่องหมายคำพูดซ้อน \"\"", () => {
    expect(parseTableText('x,"เขาว่า ""ดี""",y')).toEqual([["x", 'เขาว่า "ดี"', "y"]]);
  });
});

describe("mass-plan: prompt + วันสำคัญ", () => {
  it("วันสำคัญ พ.ย. 2569: 11.11 · เงินเดือนออก 25 · Black Friday 27", () => {
    const { start, end } = monthRange("2026-11");
    expect(end).toBe("2026-11-30");
    expect(specialDaysBetween(start, end)).toEqual([
      { date: "2026-11-11", label: "11.11" },
      { date: "2026-11-25", label: "เงินเดือนออก" },
      { date: "2026-11-27", label: "Black Friday" },
    ]);
    expect(specialDaysBetween("2026-12-01", "2026-12-31").map((d) => d.label)).toEqual(["วันพ่อ", "12.12", "คริสต์มาส · เงินเดือนออก", "ส่งท้ายปีเก่า"]);
  });
  it("จำนวนโพสต์ต่อแพลตฟอร์ม: ต่อสัปดาห์ / ต่อเดือน", () => {
    expect(countForRange({ n: 3, unit: "week" }, "2026-11-01", "2026-11-30")).toBe(13);
    expect(countForRange({ n: 2, unit: "month" }, "2026-11-01", "2026-11-30")).toBe(2);
    expect(countForRange({ n: 2, unit: "month" }, "2026-11-01", "2026-11-07")).toBe(1);   // อย่างน้อย 1
  });
  it("เป้ารายเดือน ↔ ความถี่ ไปกลับแล้วได้ค่าเดิม", () => {
    for (const n of [1, 3, 5, 7, 14, 21]) expect(freqFromMonthly(monthlyFromFreq({ n, unit: "week" }))).toEqual({ n, unit: "week" });
    for (const n of [1, 2, 3, 10]) expect(freqFromMonthly(monthlyFromFreq({ n, unit: "month" }))).toEqual({ n, unit: "month" });
    expect(monthlyFromFreq({ n: 3, unit: "week" })).toBe(13);
  });
  it("งานผลิตจริง: ลงเรื่องเดียวกันหลายที่ = อย่างน้อยเท่าช่องที่ลงบ่อยสุด", () => {
    expect(productionRange([13, 21, 2], true)).toEqual({ min: 21, max: 36 });
    expect(productionRange([13, 21, 2], false)).toEqual({ min: 36, max: 36 });
    expect(productionRange([5], true)).toEqual({ min: 5, max: 5 });
  });
  it("prompt มีกติกาแยกแพลตฟอร์ม + โน้ตรูป + คอลัมน์ที่ระบบอ่านได้", () => {
    const p = buildMassPlanPrompt({ brandName: "Louis Montini", start: "2026-11-01", end: "2026-11-30", freq: { tiktok: { n: 5, unit: "week" }, line_oa: { n: 2, unit: "month" } }, platforms: PLATS.slice(0, 4), pillars: ["โชว์สินค้า"], campaign: "11.11 ลด 11%", specialDays: specialDaysBetween("2026-11-01", "2026-11-30") });
    expect(p).toContain("Louis Montini");
    expect(p).toContain("Shopee: ไม่ต้องเขียนแคปชั่น");
    expect(p).toContain("16:9 1 รูป");
    expect(p).toContain("วันที่ | เวลา | แพลตฟอร์ม | แนว | หัวข้อ | แคปชั่น | แฮชแท็ก | ไอเดียรูป/คลิป");
    expect(p).toContain("11 พ.ย. 2569 11.11");
    expect(p).toContain("ใช้ \"หัวข้อ\" เดียวกันเป๊ะ");
    expect(p).toContain("- TikTok: 5 ครั้ง/สัปดาห์ (≈ 21 โพสต์ในช่วงนี้)");
    expect(p).toContain("- Facebook: 3 ครั้ง/สัปดาห์ (≈ 13 โพสต์ในช่วงนี้)");   // ไม่ได้ระบุ = ค่าตั้งต้นของแพลตฟอร์ม
    const own = buildMassPlanPrompt({ brandName: "B", start: "2026-11-01", end: "2026-11-30", freq: {}, share: false, platforms: PLATS.slice(0, 3), pillars: [], campaign: "", specialDays: [] });
    expect(own).toContain("ห้ามใช้หัวข้อหรือไอเดียรูปซ้ำข้ามแพลตฟอร์ม");
    expect(own).not.toContain("หัวข้อ\" เดียวกันเป๊ะ");
    expect(buildMassPlanPrompt({ brandName: "B", start: "2026-11-01", end: "2026-11-14", freq: {}, platforms: PLATS, pillars: [], campaign: "", specialDays: [] }, [PLATS[0]])).not.toContain("หัวข้อ\" เดียวกันเป๊ะ");
  });
});

describe("mass-plan: อ่านคำตอบ", () => {
  it("หัวตารางสลับคอลัมน์ได้ · ตัวหนา ** · \" // \" = ขึ้นบรรทัด (ลิงก์ https:// ไม่โดน)", () => {
    const rows = parseMassPlanText("| **หัวข้อ** | วันที่ | แพลตฟอร์ม | แคปชั่น |\n|---|---|---|---|\n| ของใหม่ | 3/11/2569 | IG | บรรทัดแรก // บรรทัดสอง https://x.co |");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "ของใหม่", date: "3/11/2569", platform: "IG", caption: "บรรทัดแรก\nบรรทัดสอง https://x.co", line: 2 });
  });
  it("ไม่มีหัวตาราง = ใช้ลำดับมาตรฐาน", () => {
    const rows = parseMassPlanText("3/11/2569\t19:00\tFacebook\tโปรโมชั่น\tลด\tข้อความ\t#a b\tแบนเนอร์");
    expect(rows[0]).toMatchObject({ date: "3/11/2569", time: "19:00", platform: "Facebook", pillar: "โปรโมชั่น", title: "ลด", hashtags: "#a b", idea: "แบนเนอร์", line: 1 });
  });
  it("จับชื่อแพลตฟอร์ม/แนว/เวลา/แฮชแท็ก", () => {
    expect(matchPlatform("IG", PLATS)).toBe("instagram");
    expect(matchPlatform("Line", PLATS)).toBe("line_oa");
    expect(matchPlatform("LINE SHOPPING", PLATS)).toBe("line_shopping");
    expect(matchPlatform("Twitter", PLATS)).toBe("x");
    expect(matchPlatform("Threads", PLATS)).toBeNull();
    expect(matchPillar("รีวิว", PILLARS)).toBe("p3");
    expect(matchPillar("โปรโมชัน ลดราคา", PILLARS)).toBeNull();
    expect(normTime("19.00 น.")).toBe("19:00");
    expect(normTime("9:5")).toBe("09:05");
    expect(normTime("25:00")).toBe("");
    expect(normalizeHashtagText("#A a, b", "#louis")).toBe("#A #b #louis");
  });
});

describe("mass-plan: รวมโพสต์ + ตรวจ", () => {
  const text = [
    "วันที่\tเวลา\tแพลตฟอร์ม\tแนว\tหัวข้อ\tแคปชั่น\tแฮชแท็ก\tไอเดียรูป/คลิป",
    "31/10/2569\t19:00\tFacebook\tโชว์สินค้า\tทีเซอร์\tเร็ว ๆ นี้\t#a\t",
    "3/11/2569\t19:00\tFacebook\tโชว์สินค้า\tกระเป๋าใหม่\tหนังแท้\t#a\tรูปโต๊ะไม้",
    "3/11/2569\t19:00\tIG\tโชว์สินค้า\tกระเป๋าใหม่\tทรงสวย\t#a #b\tCarousel",
    "3/11/2569\t19:00\tInstagram\tโชว์สินค้า\tกระเป๋าใหม่\tซ้ำ\t\t",
    "7/11/2569\t\tTikTok\tเทรนด์\tลุคศุกร์\t\t\t",
    "11/11/2569\t10:00\tShopee\tโปรโมชั่น\t11.11\t\t\tแบนเนอร์",
    "11/11/2569\t10:00\tThreads\tโปรโมชั่น\t11.11\tลด\t\t",
    "12/11/2569\t10:00\tX\tโปรโมชั่น\tยาว\t" + "ก".repeat(300) + "\t\t",
    "xx\t10:00\tX\tโปรโมชั่น\tวันผิด\tก\t\t",
  ].join("\n");

  it("รวมเรื่องเดียวกันเป็น 1 โพสต์ หลายแพลตฟอร์ม · เตือนซ้ำ/ไม่มีแคปชั่น/แพลตฟอร์มแปลก/เกินความยาว · วันผ่าน = ไม่ลง", () => {
    const { posts, errors } = groupMassPlan(parseMassPlanText(text), { ...ctx, defaultTime: (d) => (d === "2026-11-07" ? "20:00" : null) });
    expect(errors.map((e) => e.text)).toEqual(['บรรทัด 10: อ่านวันที่ "xx" ไม่ออก — ข้ามแถวนี้']);
    expect(posts.map((p) => `${p.date} ${p.time} ${p.title}`)).toEqual([
      "2026-10-31 19:00 ทีเซอร์", "2026-11-03 19:00 กระเป๋าใหม่", "2026-11-07 20:00 ลุคศุกร์", "2026-11-11 10:00 11.11", "2026-11-12 10:00 ยาว",
    ]);
    const [past, bag, look, sale, long] = posts;
    expect(past).toMatchObject({ blocked: true, include: false });
    expect(postLevel(past)).toBe("error");
    expect(bag.captions.map((c) => c.platform)).toEqual(["facebook", "instagram"]);
    expect(bag.pillarId).toBe("p1");
    expect(bag.issues.map((i) => i.text)).toContain("Instagram ซ้ำในชุด — ใช้แถวแรก");
    expect(look.issues.map((i) => i.text)).toEqual(["ไม่มีเวลา — ใช้ 20:00", 'ไม่รู้จักแนว "เทรนด์" — ลงแบบไม่ระบุแนว', "TikTok ยังไม่มีแคปชั่น — ลงเป็นร่างได้ เติมทีหลัง"]);
    expect(sale.captions.map((c) => c.platform)).toEqual(["shopee"]);   // Shopee ไม่ใช้แคปชั่น → ไม่เตือน
    expect(sale.issues.map((i) => i.text)).toEqual(['ไม่มีแพลตฟอร์ม "Threads" ในระบบ — ตัดออก']);
    expect(postLevel(sale)).toBe("warn");
    expect(long.issues[0].text).toBe("X ยาวเกิน 20 ตัวอักษร (ได้สูงสุด 280)");
  });

  it("ของเดิม: หัวข้อ+วันเดียวกัน = ไม่ติ๊กให้ · แค่แพลตฟอร์มชน = เตือน ลงเพิ่ม", () => {
    const { posts } = groupMassPlan(parseMassPlanText(text), {
      ...ctx,
      existing: [{ date: "2026-11-03", title: "กระเป๋าใหม่", platforms: ["facebook"] }, { date: "2026-11-11", title: "Flash sale", platforms: ["shopee"] }],
    });
    const bag = posts.find((p) => p.title === "กระเป๋าใหม่")!;
    expect(bag.include).toBe(false);
    expect(bag.blocked).toBe(false);
    const sale = posts.find((p) => p.title === "11.11")!;
    expect(sale.include).toBe(true);
    expect(sale.issues.map((i) => i.text)).toContain("วันนี้ Shopee มีโพสต์เดิมแล้ว — ลงเพิ่ม ไม่ทับ");
  });

  it("บรีฟจากไอเดีย: เหมือนกัน = บรรทัดเดียว · ต่างกัน = แยกตามแพลตฟอร์ม", () => {
    const lab = (c: string) => c.toUpperCase();
    expect(briefFromCaptions([{ platform: "facebook", caption: "", hashtags: "", idea: "แบนเนอร์" }, { platform: "x", caption: "", hashtags: "", idea: "แบนเนอร์" }], lab)).toBe("แบนเนอร์");
    expect(briefFromCaptions([{ platform: "facebook", caption: "", hashtags: "", idea: "รูป" }, { platform: "x", caption: "", hashtags: "", idea: "คลิป" }], lab)).toBe("FACEBOOK: รูป\nX: คลิป");
    expect(briefFromCaptions([{ platform: "facebook", caption: "", hashtags: "", idea: " " }], lab)).toBeNull();
  });

  it("ตรวจฝั่งเซิร์ฟเวอร์", () => {
    const ok = new Set(["facebook"]);
    const good = { date: "2026-11-03", time: "19:00", title: "x", pillar_id: null, brief: null, captions: [{ platform: "facebook", caption: "", hashtags: "" }] };
    expect(validateCreatePost(good, "2026-11-01", ok)).toBeNull();
    expect(validateCreatePost({ ...good, date: "2026-10-31" }, "2026-11-01", ok)).toBe("วันที่ผ่านไปแล้ว");
    expect(validateCreatePost({ ...good, date: "2026-02-31" }, "2026-01-01", ok)).toBe("วันที่ไม่ถูกต้อง");
    expect(validateCreatePost({ ...good, time: "x" }, "2026-11-01", ok)).toBe("เวลาไม่ถูกต้อง");
    expect(validateCreatePost({ ...good, captions: [{ platform: "threads", caption: "", hashtags: "" }] }, "2026-11-01", ok)).toBe("แพลตฟอร์มไม่ถูกต้อง");
  });
});

describe("mass-plan: เทรนด์ + การ์ดแบรนด์", () => {
  const base = { brandName: "B", start: "2026-11-01", end: "2026-11-30", freq: {}, platforms: PLATS.slice(0, 2), pillars: [], campaign: "", specialDays: [] };
  it("เทรนด์จากบอร์ด: เฉพาะที่เปิด · มาแรง/กำลังมา · แบรนด์นี้หรือทุกแบรนด์ · ช่วงวันทับกับแผน", () => {
    const rows = [
      { title: "Whimsy", heat: "hot", end_date: "2026-08-26" },                       // หมดอายุแล้ว
      { title: "Cool Blue", heat: "rising", end_date: null, source_url: "https://x.y" },
      { title: "เย็นลง", heat: "cooling" },
      { title: "ของแบรนด์อื่น", heat: "hot", brand_id: "other" },
      { title: "ปิดไว้", heat: "hot", is_active: false },
      { title: "Y2K", heat: "hot", start_date: "2026-11-20", end_date: "2026-12-10" },
    ];
    expect(activeTrends(rows, "me", "2026-11-01", "2026-11-30").map((t) => t.title)).toEqual(["Y2K", "Cool Blue"]);
  });
  it("prompt: การ์ดแบรนด์ + เทรนด์จากบอร์ด + สั่งค้นเว็บ + คอลัมน์เทรนด์", () => {
    const p = buildMassPlanPrompt({ ...base, brandProfile: ["ข้อมูลแบรนด์ (จากการ์ดรู้จักแบรนด์ — ใช้เป็นบริบท ห้ามแต่งข้อเท็จจริงเกินจากนี้):", "- ลูกค้าหลัก: สาวออฟฟิศ"],
      trends: [{ title: "Cool Blue", summary: "โทนฟ้า", heat: "rising", url: "https://x.y" }], searchTrends: true });
    expect(p).toContain("- ลูกค้าหลัก: สาวออฟฟิศ");
    expect(p).toContain("- Cool Blue (กำลังมา): โทนฟ้า · ที่มา https://x.y");
    expect(p).toContain("ขั้นที่ 1 — หาเทรนด์");
    expect(p).toContain("ห้ามแต่งเทรนด์ขึ้นเอง");
    expect(p).toContain("| ไอเดียรูป/คลิป | เทรนด์ที่ใช้");
    const plain = buildMassPlanPrompt(base);
    expect(plain).not.toContain("เทรนด์ที่ใช้");
    expect(plain).toContain("ตอบเป็นตารางอย่างเดียว");
  });
  it("อ่านคำตอบที่มีสรุปเทรนด์ + ตารางเทรนด์แยก + ตารางแผน → ใช้ตารางแผน และเก็บเทรนด์ลงบรีฟ", () => {
    const text = [
      "เทรนด์ที่เจอ:", "- Cool Blue — https://x.y", "",
      "| เทรนด์ | ลิงก์ |", "|---|---|", "| Cool Blue | https://x.y |", "",
      "แผนโพสต์:",
      "| วันที่ | เวลา | แพลตฟอร์ม | แนว | หัวข้อ | แคปชั่น | แฮชแท็ก | ไอเดียรูป/คลิป | เทรนด์ที่ใช้ |",
      "|---|---|---|---|---|---|---|---|---|",
      "| 3/11/2569 | 19:00 | Facebook | โชว์สินค้า | กระเป๋าฟ้า | ฟ้าใส // ใช้ได้ทุกวัน | #ฟ้า | ถ่ายกลางแจ้ง | Cool Blue (https://x.y) |",
      "| 3/11/2569 | 19:00 | Instagram | โชว์สินค้า | กระเป๋าฟ้า | ฟ้าใส | #ฟ้า | ถ่ายกลางแจ้ง | - |",
      "", "หวังว่าจะช่วยได้!",
    ].join("\n");
    const rows = parseMassPlanText(text);
    expect(rows).toHaveLength(2);
    expect(rows[0].trend).toBe("Cool Blue (https://x.y)");
    expect(rows[1].trend).toBe("");
    const g = groupMassPlan(rows, ctx);
    expect(g.posts).toHaveLength(1);
    expect(g.posts[0].trend).toBe("Cool Blue (https://x.y)");
    expect(massPostBrief(g.posts[0], (c) => c)).toBe("เทรนด์: Cool Blue (https://x.y)\nถ่ายกลางแจ้ง");
  });
});

describe("mass-plan: เลือกสินค้า + เลือกบอร์ดเทรนด์", () => {
  const prods = [{ id: "p1", code: "MGW313" }, { id: "p2", code: "MGW31" }, { id: "p3", code: "LM-BAG 01" }];
  it("จับรหัสสินค้า: ไม่สนตัวพิมพ์/ขีด/ช่องว่าง · รหัสยาวสุดก่อน · ไม่รู้จัก = แจ้ง", () => {
    expect(matchProductCodes("mgw313, lm bag01", prods)).toEqual({ ids: ["p1", "p3"], unknown: [] });
    expect(matchProductCodes("MGW313 เข็มขัดลายดอก", prods).ids).toEqual(["p1"]);
    expect(matchProductCodes("XYZ999", prods)).toEqual({ ids: [], unknown: ["XYZ999"] });
  });
  it("prompt มีรายการสินค้า + คอลัมน์รหัสสินค้า · ตารางคำตอบ → ผูกสินค้าต่อโพสต์", () => {
    const p = buildMassPlanPrompt({ brandName: "B", start: "2026-11-01", end: "2026-11-30", freq: {}, platforms: PLATS.slice(0, 2), pillars: [], campaign: "", specialDays: [],
      products: [{ id: "p1", code: "MGW313", name: "เข็มขัดลายดอก", label: "NEW IN" }] });
    expect(p).toContain("- รหัส MGW313: เข็มขัดลายดอก · NEW IN");
    expect(p).toContain("| ไอเดียรูป/คลิป | รหัสสินค้า");
    expect(p).toContain("สินค้า/แคมเปญช่วงนี้: ตามรายการสินค้าด้านล่าง");
    const rows = parseMassPlanText([
      "| วันที่ | เวลา | แพลตฟอร์ม | แนว | หัวข้อ | แคปชั่น | แฮชแท็ก | ไอเดียรูป/คลิป | รหัสสินค้า |",
      "|---|---|---|---|---|---|---|---|---|",
      "| 3/11/2569 | 19:00 | Facebook | โชว์สินค้า | เข็มขัดใหม่ | ก | #a | รูป | MGW313 |",
      "| 3/11/2569 | 19:00 | Instagram | โชว์สินค้า | เข็มขัดใหม่ | ข | #a | รูป | MGW313, ABC |",
      "| 4/11/2569 | 19:00 | Facebook | ไลฟ์สไตล์ | ไม่เกี่ยวสินค้า | ค | #a | รูป | - |",
    ].join("\n"));
    const g = groupMassPlan(rows, { ...ctx, products: prods });
    expect(g.posts[0].productIds).toEqual(["p1"]);
    expect(g.posts[0].rowIssues.some((i) => i.text.includes('"ABC"'))).toBe(true);
    expect(g.posts[1].productIds).toEqual([]);
  });
  it("บอร์ดเทรนด์ที่เลือกได้ = เปิดอยู่ + แบรนด์นี้/ทุกแบรนด์ · ที่ยังไม่หมดอายุขึ้นก่อน (หมดอายุแล้วยังเลือกได้)", () => {
    const rows = [
      { id: "a", title: "Whimsy", heat: "hot", end_date: "2026-08-26" },
      { id: "b", title: "Cool Blue", heat: "rising" },
      { id: "c", title: "ของแบรนด์อื่น", heat: "hot", brand_id: "other" },
      { id: "d", title: "เย็นลง", heat: "cooling" },
    ];
    expect(selectableTrends(rows, "me", "2026-11-01", "2026-11-30").map((r) => r.id)).toEqual(["b", "d", "a"]);
  });
});

import { trendSlotPosts } from "@/lib/marketing/mass-plan";
describe("trendSlotPosts (T1 เว้นช่องเทรนด์)", () => {
  it("วางช่องในวันที่โพสต์น้อยสุดของแต่ละสัปดาห์ ไม่วางวันที่ผ่านแล้ว", () => {
    const posts = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-20"].map((date) => ({ date }));
    const s = trendSlotPosts(posts, { start: "2026-12-14", end: "2026-12-27", todayKey: "2026-12-15", perWeek: 1, platforms: ["facebook"], time: "19:00", title: "slot" });
    expect(s.map((x) => x.date)).toEqual(["2026-12-19", "2026-12-24"]);
    expect(s[0].trendSlot).toBe(true);
    expect(s[0].captions[0]).toMatchObject({ platform: "facebook", caption: "" });
    expect(trendSlotPosts(posts, { start: "2026-12-14", end: "2026-12-27", todayKey: "2026-12-15", perWeek: 0, platforms: ["facebook"], time: "19:00", title: "x" })).toEqual([]);
  });
});

import { parsePhotoRefs, photoRef, rowsFromGrid as gridRows } from "@/lib/marketing/mass-plan";
describe("แผ่นรวมรูป R01… (C2 แจกรูปตามเลข)", () => {
  it("อ่านเลขรูป ไม่ซ้ำ ตัดเกิน", () => {
    expect(photoRef(3)).toBe("R03");
    expect(parsePhotoRefs("R01, r3 ,R12, R01, R099", 12)).toEqual([1, 3, 12]);
    expect(parsePhotoRefs("-", 5)).toEqual([]);
  });
  it("คอลัมน์ รูปที่ใช้ → รูปของโพสต์", () => {
    const rows = gridRows([["วันที่", "เวลา", "แพลตฟอร์ม", "หัวข้อ", "แคปชั่น", "รูปที่ใช้"], ["20/12/2569", "19:00", "facebook", "A", "x", "R02,R01"]]);
    expect(rows[0].photo).toBe("R02,R01");
    const g = groupMassPlan(rows, { platforms: [{ code: "facebook", label: "Facebook" }] as MassPlatform[], pillars: [], todayKey: "2026-12-15", existing: [], photos: [{ key: "k1", name: "a" }, { key: "k2", name: "b" }] });
    expect(g.posts[0].photos?.map((p) => p.key)).toEqual(["k2", "k1"]);
  });
});

import { freqOverHint, freqHintTextEn } from "@/lib/marketing/mass-plan";
describe("freqOverHint — เตือนตั้งเกินช่วงทั่วไป", () => {
  it("เกินเลขบนของช่วง = เตือน · ไม่เกิน = ไม่เตือน", () => {
    expect(freqOverHint("facebook", { n: 5, unit: "week" })).toBe(false);
    expect(freqOverHint("facebook", { n: 6, unit: "week" })).toBe(true);
    expect(freqOverHint("website", { n: 2, unit: "week" })).toBe(true);
  });
  it("ต่างหน่วยเทียบเป็นต่อเดือน · ไม่มีช่วงทั่วไป = ไม่เตือน", () => {
    expect(freqOverHint("line_oa", { n: 1, unit: "week" })).toBe(false);
    expect(freqOverHint("line_oa", { n: 2, unit: "week" })).toBe(true);
    expect(freqOverHint("unknown_platform", { n: 21, unit: "week" })).toBe(false);
  });
  it("แปลช่วงทั่วไปเป็นอังกฤษ", () => {
    expect(freqHintTextEn("2–4/เดือน (ข้อความมีโควตา)")).toBe("2–4/month (message quota)");
  });
});

import { buildMassPlanContext, checkPost, countForPlan, moveOffSkipDays, nearestOpenDay, normSkipDays, openDays } from "@/lib/marketing/mass-plan";
describe("วันที่ไม่ลง (skip days)", () => {
  const S = "2027-01-01", E = "2027-01-31";
  const skip = new Set(["2027-01-13", "2027-01-14"]);
  it("จำนวนโพสต์: ย้าย = เท่าเดิม · ตัดทิ้ง = ลดตามวันที่เหลือ · ข้ามครบ = 0 · ไม่ข้าม = เหมือนเดิม", () => {
    const f = { n: 5, unit: "week" as const };
    expect(countForPlan(f, S, E)).toBe(22);
    expect(countForPlan(f, S, E, { days: skip, mode: "move" })).toBe(22);
    expect(countForPlan(f, S, E, { days: skip, mode: "drop" })).toBe(21);
    expect(countForPlan(f, S, E, { days: new Set(openDays(S, E)), mode: "move" })).toBe(0);
  });
  it("รับเฉพาะวันจริงในช่วง ไม่ซ้ำ", () => {
    expect(normSkipDays(["2027-01-14", "2027-01-14", "2027-02-01", "2027-01-32", 5, null], S, E)).toEqual(["2027-01-14"]);
    expect(normSkipDays("x", S, E)).toEqual([]);
  });
  it("วันว่างใกล้สุด: ข้ามวันที่มีโพสต์ก่อน · เต็มหมด = วันที่น้อยสุด · ไม่มีวันเหลือ = null", () => {
    const o = { start: S, end: E, skip };
    expect(nearestOpenDay("2027-01-14", { ...o, load: new Map() })).toBe("2027-01-15");
    expect(nearestOpenDay("2027-01-14", { ...o, load: new Map([["2027-01-15", 1], ["2027-01-16", 1]]) })).toBe("2027-01-12");
    expect(nearestOpenDay("2027-01-13", { start: "2027-01-12", end: "2027-01-15", skip, load: new Map([["2027-01-12", 2], ["2027-01-15", 1]]) })).toBe("2027-01-15");
    expect(nearestOpenDay("2027-01-13", { start: "2027-01-13", end: "2027-01-14", skip, load: new Map() })).toBeNull();
  });
  it("ย้ายหลายโพสต์ไม่กองวันเดียวกัน และไม่แตะโพสต์วันอื่น", () => {
    const r = moveOffSkipDays([{ date: "2027-01-13" }, { date: "2027-01-14" }, { date: "2027-01-20" }], { start: S, end: E, skip });
    expect(r.moved).toBe(2);
    expect(r.items.map((x) => x.date)).toEqual(["2027-01-12", "2027-01-15", "2027-01-20"]);
  });
  it("prompt บอกวันที่ห้ามลง และไม่ชวนวางโพสต์วันสำคัญที่ข้าม · ไม่ตั้ง = ไม่มีบรรทัดนี้", () => {
    const b = { brandName: "A", start: S, end: E, freq: {}, platforms: PLATS.slice(0, 1), pillars: [], campaign: "", specialDays: specialDaysBetween(S, E) };
    const on = buildMassPlanContext({ ...b, skipDays: ["2027-01-25"] }).join("\n");
    expect(on).toMatch(/ห้ามลงโพสต์เด็ดขาด.*25 ม\.ค\. 2570/);
    expect(on).not.toContain("เงินเดือนออก");
    const off = buildMassPlanContext(b).join("\n");
    expect(off).not.toContain("ห้ามลงโพสต์เด็ดขาด");
    expect(off).toContain("เงินเดือนออก");
  });
  it("หน้าตรวจ: ตกวันที่ข้าม = เตือน + ไม่ติ๊ก (ไม่บล็อก) · ย้ายออกแล้วติ๊กกลับ", () => {
    const rows = parseMassPlanText("| วันที่ | เวลา | แพลตฟอร์ม | หัวข้อ | แคปชั่น |\n| 13/1/2570 | 19:00 | Facebook | เรื่อง A | hi |");
    const c = { ...ctx, skipDays: skip };
    const p = groupMassPlan(rows, c).posts[0];
    expect([p.include, p.blocked, postLevel(p)]).toEqual([false, false, "warn"]);
    expect(checkPost({ ...p, date: "2027-01-15" }, c).include).toBe(true);
  });
  it("ช่องเทรนด์ไม่ลงวันที่ข้าม", () => {
    const o = { start: "2027-01-11", end: "2027-01-17", todayKey: "2027-01-01", perWeek: 1, platforms: ["facebook"], time: "19:00", title: "x" };
    const normal = trendSlotPosts([], o)[0].date;
    expect(trendSlotPosts([], { ...o, skipDays: new Set([normal]) })[0].date).not.toBe(normal);
  });
});
