// รัน: node --test extensions/pinterest-chrome/test/core.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import "../core.js";
const C = globalThis.PinCore;
const H = "70d90a021966f788418799cfdc4f8804", D = "70/d9/0a";
const vid = (k) => ({ video_list: {
  V_HLSV4: { url: `https://v1.pinimg.com/videos/iht/hls/${D}/${H}.m3u8`, width: 720, height: 1280, thumbnail: "https://i.pinimg.com/t.jpg" },
  ...(k ? { V_360P: { url: `https://v1.pinimg.com/videos/iht/expMp4/${D}/${H}_360w.mp4`, width: 360, height: 640 }, V_720P: { url: `https://v1.pinimg.com/videos/iht/expMp4/${D}/${H}_720w.mp4`, width: 720, height: 1280 } } : {}),
} });
const img = (n) => ({ orig: { url: `https://i.pinimg.com/originals/${n}.png` } });

test("ชื่อไฟล์ใช้กับ Windows ได้", () => {
  assert.equal(C.safeName('กระเป๋า: "สาน" / ร้อน?', "x"), "กระเป๋า สาน ร้อน");
  assert.equal(C.safeName("../../a", "x"), "a");
  assert.equal(C.safeName("CON", "x"), "x");
  assert.equal(C.safeName("  ... ", "x"), "x");
  assert.equal(Array.from(C.safeName("👜".repeat(200), "x")).length, 80);
});
test("ตัดคำอธิบายรูปที่ไม่มีความหมาย", () => {
  assert.equal(C.cleanAlt("Pin"), "");
  assert.equal(C.cleanAlt("This may contain: a red bag"), "a red bag");
});
test("อ่านรหัสพินจากลิงก์", () => {
  assert.equal(C.pinIdFrom("/pin/99360735500167749/"), "99360735500167749");
  assert.equal(C.pinIdFrom("https://www.pinterest.com/pin/some-title--99360735500167749/?a=1"), "99360735500167749");
  assert.equal(C.pinIdFrom("/pin/e1_Afq/"), null);
});
test("เลือก MP4 ที่ใหญ่สุด และเดาได้เมื่อมีแต่ m3u8", () => {
  assert.match(C.mediaFromPin({ id: 1, videos: vid(true) }).media[0].urls[0], /_720w\.mp4$/);
  const g = C.mediaFromPin({ id: 1, videos: vid(false) }).media[0].urls;
  assert.ok(g.length && g.every((u) => u.endsWith(".mp4")));
});
test("พินหลายหน้า สไลด์ รูป และวิดีโอฝัง", () => {
  const story = { pages: [{ blocks: [{ video: vid(true) }] }, { blocks: [{ image: { images: { originals: { url: "https://i.pinimg.com/originals/b.jpg" } } } }] }, { blocks: [{ text: "x" }] }] };
  assert.deepEqual(C.mediaFromPin({ id: 1, story_pin_data: story }).media.map((m) => m.kind), ["video", "image"]);
  assert.equal(C.mediaFromPin({ id: 1, carousel_data: { carousel_slots: [{ images: img("a") }, { images: img("b") }] } }).media.length, 2);
  assert.equal(C.mediaFromPin({ id: 1, images: img("a") }).media[0].urls[0], img("a").orig.url);
  assert.equal(C.mediaFromPin({ id: 1, images: img("a"), embed: { type: "video", src: "https://www.youtube.com/embed/x" } }).error, "embedded");
});
test("รับเฉพาะลิงก์ของ Pinterest", () => {
  assert.equal(C.isPinimg("https://i.pinimg.com/a.jpg"), true);
  for (const u of ["http://i.pinimg.com/a", "https://evilpinimg.com/a", "https://pinimg.com.evil.com/a", "x"]) assert.equal(C.isPinimg(u), false);
});
