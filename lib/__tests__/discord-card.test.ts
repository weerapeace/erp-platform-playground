import { describe, it, expect } from "vitest";
import { DEFAULT_CARD, buildCardMessage, cardAfterAction, cardColor, cleanCard, confirmTargets, parseCardCustomId, cardCustomId, statusTone, type DiscordCardSpec } from "@/lib/discord-card";
import { EV_DOCS, EV_DOC_KEYS } from "@/lib/doc-events";
import { emojiName, moveTitleIcons } from "@/lib/discord-emoji-server";
import { gateErrorText } from "@/lib/discord-card-actions-server";
import { buildDiscordMessage, discordEventDef } from "@/lib/discord-events";

const ID = "11111111-2222-3333-4444-555555555555";
const base = { title: "ใบเสนอราคา QT-001", body: "<:erp_coin:1> 12,000 บาท", fields: [{ name: "ลูกค้า", value: "ร้านสมใจ" }], color: "#059669", open: "https://x.test/quotations", print: "https://x.test/print/quotation/" + ID, image: "https://x.test/img.jpg", doc: "qt" as const, id: ID, footer: "กฎทดสอบ" };

describe("discord-card (การ์ด Discord กลาง)", () => {
  it("สีตามสถานะ: อนุมัติ=เขียว · ยกเลิก=แดง · รอ=ส้ม · อื่น=ฟ้า · เลือกเองได้", () => {
    expect(statusTone("accepted")).toBe("ok");
    expect(statusTone("cancelled")).toBe("bad");
    expect(statusTone("waiting")).toBe("warn");
    expect(statusTone("draft")).toBe("info");
    expect(cardColor({ color: "bad" }, "accepted")).toBe("#dc2626");
  });
  it("ปุ่มยืนยันเฉพาะเอกสารที่มีประตูสถานะ · cleanCard ตัดปุ่มยืนยันที่ใช้ไม่ได้", () => {
    expect(confirmTargets("qt").map((x) => x.status)).toContain("accepted");
    expect(confirmTargets("mo")).toEqual([]);                    // ใบสั่งผลิตยังไม่มีประตูแบบ RPC
    expect(cleanCard({ buttons: ["confirm", "open"], confirm_to: "accepted" }, "qt")?.buttons).toEqual(["open", "confirm"]);
    expect(cleanCard({ buttons: ["confirm", "open"], confirm_to: "done" }, "mo")?.buttons).toEqual(["open"]);
    expect(cleanCard({ layout: "zzz", fields: [{ name: "a", value: "b" }, { name: "", value: "" }] })).toMatchObject({ layout: "card", fields: [{ name: "a", value: "b" }] });
  });
  it("custom_id ของปุ่ม ไป-กลับได้ · รูปแบบผิด = null", () => {
    expect(parseCardCustomId(cardCustomId("c", "qt", ID, "accepted"))).toEqual({ act: "c", doc: "qt", id: ID, status: "accepted" });
    expect(parseCardCustomId(cardCustomId("a", "so", ID))).toEqual({ act: "a", doc: "so", id: ID });
    expect(parseCardCustomId(`fcm:task:${ID}`)).toEqual({ act: "m", doc: "task", id: ID });
    expect(parseCardCustomId("fc:c:qt:" + ID)).toBeNull();
    expect(parseCardCustomId("rt:" + ID)).toBeNull();
    expect(cardCustomId("c", "qt", ID, "rejected").length).toBeLessThanOrEqual(100);
  });
  it("การ์ด: รูป · ช่องตาราง · ปุ่มลิงก์ + ยืนยัน/รับทราบ/ตอบกลับ", () => {
    const spec: DiscordCardSpec = { ...DEFAULT_CARD, layout: "table", buttons: ["open", "pdf", "confirm", "ack", "reply"], confirm_to: "accepted" };
    const m = buildCardMessage({ spec, ...base });
    expect(m.embeds?.[0]).toMatchObject({ title: base.title, url: base.open, color: 0x059669, thumbnail: { url: base.image }, footer: { text: "กฎทดสอบ" } });
    expect(m.embeds?.[0].fields?.[0]).toMatchObject({ name: "ลูกค้า", inline: true });
    const b = m.components?.[0].components ?? [];
    expect(b.map((x) => x.label)).toEqual(["เปิดเอกสาร", "PDF / พิมพ์", "ยืนยัน → ลูกค้าตอบรับ", "รับทราบ", "ตอบกลับ"]);
    expect(b[2].custom_id).toBe(`fc:c:qt:${ID}:accepted`);
  });
  it("แท็กคน: ใส่ในข้อความบนการ์ด + อนุญาตเฉพาะคนนั้น · id แปลก = ทิ้ง", () => {
    const m = buildCardMessage({ spec: DEFAULT_CARD, ...base, ping: ["123456789012", "@everyone"] });
    expect(m.content).toBe("<@123456789012>");
    expect(m.allowed_mentions).toEqual({ parse: [], users: ["123456789012"] });
    expect(buildCardMessage({ spec: DEFAULT_CARD, ...base }).allowed_mentions).toEqual({ parse: [] });
  });
  it("รอบ 3: รูปเล็กข้าง / รูปใหญ่ / หลายรูป (การ์ดลิงก์เดียวกัน)", () => {
    const imgs = ["https://x.test/a.webp", "https://x.test/b.webp", "https://x.test/c.webp"];
    expect(buildCardMessage({ spec: DEFAULT_CARD, ...base, imageMode: "thumb", images: imgs }).embeds?.[0].thumbnail?.url).toBe(imgs[0]);
    const big = buildCardMessage({ spec: DEFAULT_CARD, ...base, imageMode: "big", images: imgs });
    expect(big.embeds?.[0].image?.url).toBe(imgs[0]); expect(big.embeds).toHaveLength(1);
    const g = buildCardMessage({ spec: DEFAULT_CARD, ...base, open: "https://erp.test/doc", imageMode: "gallery", images: imgs });
    expect(g.embeds?.map((e) => e.image?.url)).toEqual(imgs);
    expect(new Set(g.embeds?.map((e) => e.url))).toEqual(new Set(["https://erp.test/doc"]));
  });
  it("ไม่มีรูป = ไม่มีกล่องรูป · บรรทัดสั้น = ข้อความเดียว ไม่มีการ์ด", () => {
    expect(buildCardMessage({ spec: DEFAULT_CARD, ...base, image: null }).embeds?.[0].thumbnail).toBeUndefined();
    const line = buildCardMessage({ spec: { ...DEFAULT_CARD, layout: "line" }, ...base });
    expect(line.embeds).toBeUndefined();
    expect(line.content).toBe("**ใบเสนอราคา QT-001** · <:erp_coin:1> 12,000 บาท");
  });
  it("หลังกดยืนยัน: ต่อท้าย \"✓ ยืนยันโดย\" + เอาปุ่มยืนยันออก (ปุ่มอื่นอยู่)", () => {
    const spec: DiscordCardSpec = { ...DEFAULT_CARD, buttons: ["open", "confirm", "ack"], confirm_to: "accepted" };
    const m = buildCardMessage({ spec, ...base });
    const after = cardAfterAction(m as never, "✓ ยืนยัน → ลูกค้าตอบรับ โดย ฝน · 13 ธ.ค. 14:05", "fc:c:");
    expect(after.embeds?.[0].fields?.at(-1)).toEqual({ name: "การดำเนินการ", value: "✓ ยืนยัน → ลูกค้าตอบรับ โดย ฝน · 13 ธ.ค. 14:05" });
    expect(after.components?.[0].components.map((c) => c.label)).toEqual(["เปิดเอกสาร", "รับทราบ"]);
    const again = cardAfterAction(after as never, "👍 รับทราบโดย มิ้นท์");
    expect(again.embeds?.[0].fields?.at(-1)?.value.split("\n")).toHaveLength(2);
  });
  it("คิว Discord ส่งการ์ดที่ประกอบมาแล้วตามนั้น (รายการเดียว)", () => {
    const card = buildCardMessage({ spec: DEFAULT_CARD, ...base });
    const out = buildDiscordMessage(discordEventDef("flow_rule")!, null, [{ id: "1", event_key: "flow_rule", vars: { title: "x", body: "y", card }, link: null, created_at: "" }]);
    expect(out).toMatchObject({ embeds: card.embeds });
  });
  it("อีโมจิของบอท: ชื่อไม่เกิน 32 ตัว · ไอคอนในหัวเรื่องย้ายไปเนื้อหา", () => {
    expect(emojiName("building-warehouse")).toBe("erp_building_warehouse");
    expect(emojiName("a".repeat(60)).length).toBe(32);
    expect(moveTitleIcons("{i:bell} ใบใหม่", "{i:coin} 100")).toEqual({ title: "ใบใหม่", body: "{i:bell} {i:coin} 100" });
  });
  it("ข้อความผิดพลาดของประตูเป็นภาษาคน", () => {
    expect(gateErrorText("permission denied for erp_can")).toContain("ไม่มีสิทธิ์");
    expect(gateErrorText("invalid transition from draft")).toContain("เปลี่ยนสถานะ");
  });
  it("หน้าพิมพ์ของเอกสารใช้ {id}", () => {
    for (const k of EV_DOC_KEYS) if (EV_DOCS[k].print) expect(EV_DOCS[k].print).toMatch(/^\/print\/[a-z-]+\/\{id\}$/);
  });
});

import { IS_COMPONENTS_V2, cardAfterAction as afterV2 } from "@/lib/discord-card";
import { buildDiscordMessage } from "@/lib/discord-events";
describe("การ์ด Components V2 (รอบ 7)", () => {
  const base = { spec: { ...DEFAULT_CARD, layout: "v2" as const, buttons: ["ack" as const], fields: [] }, title: "PR-1 รออนุมัติ", body: "**ด่วน**", color: "#dc2626", open: "https://x.test/pr/1", doc: "pr" as never, id: "11111111-2222-3333-4444-555555555555",
    fields: [{ name: "ร้าน", value: "ABC" }], footer: "กฎ A", imageMode: "thumb" as const, images: ["https://x.test/a.jpg"], gif: "https://x.test/g.gif", ping: ["123456789012"] };
  it("ไม่มี content/embeds · flags V2 · หัวใหญ่ · รูปเล็กข้าง · GIF ในแกลเลอรี · แท็กคนอยู่บนการ์ด", () => {
    const m = buildCardMessage(base);
    expect(m.flags).toBe(IS_COMPONENTS_V2);
    expect(m.content).toBeUndefined();
    expect(m.embeds).toBeUndefined();
    const s = JSON.stringify(m.components);
    expect(s).toContain("### [PR-1 รออนุมัติ](https://x.test/pr/1)");
    expect(s).toContain('"accessory":{"type":11,"media":{"url":"https://x.test/a.jpg"}}');
    expect(s).toContain('"type":12');
    expect(s).toContain("<@123456789012>");
    expect(m.allowed_mentions.users).toEqual(["123456789012"]);
  });
  it("หลังกดปุ่ม: บรรทัดการดำเนินการอยู่ในกรอบ · ยังเป็น V2", () => {
    const m = buildCardMessage(base);
    const a = afterV2({ components: m.components }, "👍 รับทราบโดย ก", undefined);
    expect(a.flags).toBe(IS_COMPONENTS_V2);
    expect(JSON.stringify(a.components)).toContain(JSON.stringify("**การดำเนินการ**\n👍 รับทราบโดย ก").slice(1, -1));
    const b = afterV2({ components: a.components }, "💬 ข: ok");
    expect(JSON.stringify(b.components)).toContain(JSON.stringify("รับทราบโดย ก\n💬 ข: ok").slice(1, -1));
  });
  it("คิวส่ง Discord: ส่งการ์ด V2 ตามนั้น + คงคนที่แท็ก", () => {
    const card = buildCardMessage(base);
    const out = buildDiscordMessage({ key: "flow_rule", label: "x", kind: "card" } as never, null, [{ id: "1", event_key: "flow_rule", vars: { card }, link: null, created_at: "" }]) as Record<string, unknown>;
    expect(out.flags).toBe(IS_COMPONENTS_V2);
    expect(out.allowed_mentions).toEqual({ parse: [], users: ["123456789012"] });
  });
});
