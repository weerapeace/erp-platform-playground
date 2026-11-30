import { describe, expect, it } from "vitest";
import { metaEventToInbound, parseMetaWebhook } from "@/lib/chat/meta";

const PAGE = "204555343266986";
const PSID = "7712345678901234";
const T = 1764500000000;

describe("แยก webhook ของ Meta", () => {
  it("Messenger (page) / Instagram · object อื่นไม่ใช่แชท", () => {
    expect(parseMetaWebhook({ object: "page", entry: [{ id: PAGE, messaging: [{ a: 1 }] }] })).toEqual([{ channel: "facebook", accountId: PAGE, events: [{ a: 1 }] }]);
    expect(parseMetaWebhook({ object: "instagram", entry: [{ id: "17841404255462433", messaging: [{}] }] })[0].channel).toBe("instagram");
    expect(parseMetaWebhook({ object: "user", entry: [{ id: PAGE, messaging: [{}] }] })).toEqual([]);
    expect(parseMetaWebhook({ object: "page", entry: [{ id: "x", messaging: [{}] }, { id: PAGE, messaging: [] }] })).toEqual([]);
    expect(parseMetaWebhook(null)).toEqual([]);
  });
});

describe("event → ข้อความกลาง", () => {
  const msg = (message: Record<string, unknown>, sender = PSID, recipient = PAGE) => ({ sender: { id: sender }, recipient: { id: recipient }, timestamp: T, message });

  it("ข้อความลูกค้า", () => {
    const r = metaEventToInbound(msg({ mid: "m_1", text: "มีสีดำไหม" }), "facebook", PAGE);
    expect(r?.inbound).toMatchObject({ channel: "facebook", accountRef: PAGE, externalConvId: PSID, externalMessageId: "m_1", text: "มีสีดำไหม", direction: "in", sentAt: new Date(T).toISOString() });
    expect(r?.imageUrls).toEqual([]);
  });
  it("รูป = ลิงก์ให้ดึงลง R2 · สติกเกอร์ = รูปสติกเกอร์", () => {
    const r = metaEventToInbound(msg({ mid: "m_2", attachments: [{ type: "image", payload: { url: "https://cdn.fb/x.jpg" } }] }), "facebook", PAGE);
    expect(r?.imageUrls).toEqual(["https://cdn.fb/x.jpg"]);
    expect(r?.inbound.text).toBeNull();
    const s = metaEventToInbound(msg({ mid: "m_3", sticker_id: 369239263222822, attachments: [{ type: "image", payload: { url: "https://cdn.fb/like.png" } }] }), "facebook", PAGE);
    expect(s?.inbound.attachments).toEqual([{ kind: "sticker", url: "https://cdn.fb/like.png" }]);
  });
  it("เพจตอบเอง (echo) = out · ลูกค้าคือผู้รับ · ที่ ERP ส่งเอง (app_id แอปเรา) = ไม่บันทึกซ้ำ", () => {
    const e = metaEventToInbound(msg({ mid: "m_4", text: "ได้ค่ะ", is_echo: true, app_id: 263902037430900 }, PAGE, PSID), "facebook", PAGE, "1096494246374565");
    expect(e?.inbound).toMatchObject({ direction: "out", externalConvId: PSID });
    expect(metaEventToInbound(msg({ mid: "m_5", text: "x", is_echo: true, app_id: 1096494246374565 }, PAGE, PSID), "facebook", PAGE, "1096494246374565")).toBeNull();
  });
  it("กดปุ่ม = ข้อความลูกค้า · อ่านแล้ว/ลบ = ไม่ใช่ข้อความ", () => {
    const pb = metaEventToInbound({ sender: { id: PSID }, recipient: { id: PAGE }, timestamp: T, postback: { title: "เริ่มต้นใช้งาน", mid: "m_6" } }, "facebook", PAGE);
    expect(pb?.inbound).toMatchObject({ text: "[กดปุ่ม] เริ่มต้นใช้งาน", externalMessageId: "m_6" });
    expect(metaEventToInbound({ sender: { id: PSID }, recipient: { id: PAGE }, read: { watermark: T } }, "facebook", PAGE)).toBeNull();
    expect(metaEventToInbound(msg({ mid: "m_7", is_deleted: true }), "instagram", PAGE)).toBeNull();
  });
  it("IG แชร์โพสต์ / แท็กในสตอรี่ = ไฟล์แนบมีชื่อ · ชนิดที่ไม่รองรับ = บอกให้เปิดในแอป", () => {
    expect(metaEventToInbound(msg({ mid: "m_8", attachments: [{ type: "story_mention", payload: { url: "https://x" } }] }), "instagram", PAGE)?.inbound.attachments)
      .toEqual([{ kind: "file", label: "แท็กร้านในสตอรี่" }]);
    expect(metaEventToInbound(msg({ mid: "m_9", is_unsupported: true }), "instagram", PAGE)?.inbound.text).toContain("เปิดดูในแอป");
  });
  it("ไม่มี mid / ผู้ส่งคือเพจเอง (ไม่ใช่ echo) = ไม่ใช้", () => {
    expect(metaEventToInbound(msg({ text: "x" }), "facebook", PAGE)).toBeNull();
    expect(metaEventToInbound(msg({ mid: "m_10", text: "x" }, PAGE, PAGE), "facebook", PAGE)).toBeNull();
  });
});
