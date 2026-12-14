import { describe, expect, it } from "vitest";
import {
  defaultRules, dueDate, firstMatch, gmailQuery, htmlToText, matchRule, mergeKey, normalizeConfig, normalizeRule,
  platformOf, ruleError, skuCandidates, taskTitle, boxesToCheck, type MailInput,
} from "./mail-task";

const mail = (p: Partial<MailInput> = {}): MailInput => ({
  id: "m1", from: "Shopee Seller Centre <noreply@shopee.co.th>", subject: "แจ้งเตือน: สินค้าของคุณอยู่ในหมวดหมู่ไม่ถูกต้อง",
  text: "สินค้า WL46-13 กระเป๋าสตางค์ อยู่ในหมวดหมู่ไม่ถูกต้อง กรุณาแก้ไขภายใน 3 วัน", date: "2026-12-14T02:00:00.000Z", ...p,
});
const on = (id: string) => ({ ...defaultRules().find((r) => r.id === id)!, enabled: true });

describe("mail-task rules", () => {
  it("default rules are off and valid", () => {
    const rs = defaultRules();
    expect(rs).toHaveLength(3);
    expect(rs.every((r) => !r.enabled && r.act.task_type === "other" && !ruleError(r))).toBe(true);
  });

  it("matches wrong-category email from Shopee", () => {
    expect(matchRule(on("tpl_category"), mail(), "a@gmail.com")).toBe(true);
  });

  it("disabled or trashed rule never matches", () => {
    expect(matchRule(defaultRules()[0], mail(), "a@gmail.com")).toBe(false);
    expect(matchRule({ ...on("tpl_category"), deleted_at: "2026-12-14" }, mail(), "a@gmail.com")).toBe(false);
  });

  it("sender filter, exclude words and mailbox filter", () => {
    const r = on("tpl_category");
    expect(matchRule(r, mail({ from: "Someone <x@other.com>" }), "a@gmail.com")).toBe(false);
    expect(matchRule(r, mail({ text: "โปรโมชั่น หมวดหมู่ไม่ถูกต้อง" }), "a@gmail.com")).toBe(false);
    expect(matchRule({ ...r, boxes: ["b@gmail.com"] }, mail(), "a@gmail.com")).toBe(false);
    expect(matchRule({ ...r, boxes: ["b@gmail.com"] }, mail(), "B@gmail.com")).toBe(true);
  });

  it("is case and whitespace insensitive for English", () => {
    expect(matchRule(on("tpl_category"), mail({ subject: "Your listing has a WRONG   category", text: "" }), "a@x.co")).toBe(true);
  });

  it("first matching rule wins in list order", () => {
    const a = on("tpl_category"), b = { ...on("tpl_fix_info"), words_any: ["กรุณาแก้ไข"] };
    expect(firstMatch([b, a], mail(), "a@x.co")?.id).toBe("tpl_fix_info");
    expect(firstMatch([a, b], mail(), "a@x.co")?.id).toBe("tpl_category");
  });

  it("rule validation needs words and an action", () => {
    const r = normalizeRule({ name: "x", words_any: [] });
    expect(ruleError(r)).not.toBeNull();
    expect(ruleError(normalizeRule({ name: "x", words_any: ["a"], act: { task: false } }))).not.toBeNull();
    expect(ruleError(normalizeRule({ name: "x", words_any: ["a"] }))).toBeNull();
  });

  it("normalizeRule clamps bad values", () => {
    const r = normalizeRule({ id: "z", act: { due_days: 9999, priority: "boss", merge_days: -3 }, boxes: ["not-an-email", "A@B.CO"] });
    expect(r.act.due_days).toBe(365);
    expect(r.act.priority).toBe("normal");
    expect(r.act.merge_days).toBe(0);
    expect(r.boxes).toEqual(["a@b.co"]);
    expect(r.enabled).toBe(false);
  });

  it("empty config falls back to default rules", () => {
    expect(normalizeConfig(null).rules.map((r) => r.id)).toEqual(["tpl_category", "tpl_suspended", "tpl_fix_info"]);
    expect(normalizeConfig({ boxes: [], rules: [] }).rules).toEqual([]);
  });
});

describe("mail-task helpers", () => {
  it("finds SKU-looking codes", () => {
    const c = skuCandidates("สินค้า WL46-13 และ mgn116 ส่ง 2026");
    expect(c).toContain("WL46-13");
    expect(c).toContain("WL46");
    expect(c).toContain("MGN116");
    expect(c).not.toContain("2026");
  });

  it("merge key prefers SKUs, else subject without numbers", () => {
    expect(mergeKey("r", ["B1", "A1"], "x")).toBe("r|sku:A1,B1");
    expect(mergeKey("r", [], "Re: Order 123 wrong category")).toBe(mergeKey("r", [], "order 456 wrong category"));
  });

  it("platform name and task title", () => {
    expect(platformOf("noreply@lazada.co.th")).toBe("Lazada");
    expect(platformOf('"ร้านเอ" <a@b.com>')).toBe("ร้านเอ");
    expect(taskTitle("[{platform}] {subject} {sku}", { platform: "Shopee", subject: "หมวดหมู่ผิด", sku: "" })).toBe("[Shopee] หมวดหมู่ผิด");
    expect(taskTitle("", { platform: "", subject: "", sku: "" })).toBe("งานจากอีเมล");
  });

  it("due date in Thai time", () => {
    expect(dueDate("2026-12-14T20:00:00.000Z", 3)).toBe("2026-12-18");   // 15 ธ.ค. 03:00 ไทย + 3
    expect(dueDate(null, null)).toBeNull();
  });

  it("gmail query narrows to senders when every live rule has one", () => {
    expect(gmailQuery([on("tpl_category")], 100)).toBe("{from:shopee from:lazada from:tiktok} after:100");
    expect(gmailQuery([{ ...on("tpl_category"), from_any: [] }], 100)).toBe("after:100");
    expect(gmailQuery(defaultRules(), 5)).toBe("after:5");
  });

  it("boxes to check include rule-specific boxes of live rules", () => {
    const cfg = { boxes: ["a@x.co"], rules: [{ ...on("tpl_category"), boxes: ["b@x.co"] }, { ...defaultRules()[1], boxes: ["c@x.co"] }] };
    expect(boxesToCheck(cfg).sort()).toEqual(["a@x.co", "b@x.co"]);
  });

  it("html to text", () => {
    expect(htmlToText("<style>x{}</style><p>หมวดหมู่&nbsp;ไม่ถูกต้อง</p><br>ok")).toBe("หมวดหมู่ ไม่ถูกต้อง\nok");
  });
});
