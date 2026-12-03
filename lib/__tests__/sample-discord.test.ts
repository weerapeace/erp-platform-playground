import { describe, it, expect } from "vitest";
import { cleanSampleDiscordSettings, orderSampleNews, sampleAlbumMessage, sampleNewsHeadline, sampleOverflowMessage, type SampleAlbumNews } from "@/lib/sample-discord";
import { describeDiscordHistory, isDiscordHistoryRow } from "@/lib/discord-admin";

const photo = (i: number, by = "นุ่น") => ({ id: `p${i}`, r2_key: `k/${i}.jpg`, created_at: `2026-12-03T07:${String(10 + i).padStart(2, "0")}:00Z`, uploaded_by: by });
const news = (over: Partial<SampleAlbumNews> = {}): SampleAlbumNews => ({
  album_id: "a1", path: ["LOUIS · 3 ธ.ค. 2569", "กระเป๋าหนัง"], brand: "LOUIS", products: ["KCPB018"], is_new_album: false, photos: [], ...over,
});
const opts = { albumUrl: "https://x/tasks/samples?album=a1", imageUrl: (k: string) => `https://x/img?key=${k}` };

describe("ค่าตั้งแจ้ง SAMPLE Image เข้า Discord", () => {
  it("เปิดได้เฉพาะเมื่อมีห้องที่ถูกต้อง", () => {
    expect(cleanSampleDiscordSettings({ enabled: true }).enabled).toBe(false);
    expect(cleanSampleDiscordSettings({ enabled: true, channel_id: "abc" }).enabled).toBe(false);
    const s = cleanSampleDiscordSettings({ enabled: true, channel_id: "123456789012345678", channel_name: "workinmeow" });
    expect(s.enabled).toBe(true);
    expect(s.channel_name).toBe("workinmeow");
    expect(cleanSampleDiscordSettings(null).last).toBeNull();
  });
});

describe("ข้อความ Discord ต่ออัลบั้ม", () => {
  it("12 รูป → การ์ดแรก + 3 การ์ดรูป (กริด 4) ลิงก์เดียวกัน · บอกจำนวนที่เหลือ · ไม่แท็กใคร", () => {
    const m = sampleAlbumMessage(news({ photos: Array.from({ length: 12 }, (_, i) => photo(i)) }), opts);
    expect(m.embeds).toHaveLength(4);
    expect(m.embeds.every((e) => e.url === opts.albumUrl)).toBe(true);
    const first = m.embeds[0] as Record<string, unknown>;
    expect(first.title).toBe("LOUIS · 3 ธ.ค. 2569 › กระเป๋าหนัง");
    expect(String(first.description)).toContain("แบรนด์ LOUIS · ลงโดย นุ่น");
    expect(String(first.description)).toContain("สินค้า KCPB018");
    expect(String(first.description)).toContain("และอีก 8 รูป");
    expect((first.image as { url: string }).url).toBe("https://x/img?key=k/0.jpg");
    expect(m.allowed_mentions.parse).toEqual([]);
  });
  it("อัลบั้มใหม่ที่ยังไม่มีรูป → การ์ดเดียว บอกว่ายังไม่มีรูป", () => {
    const m = sampleAlbumMessage(news({ is_new_album: true, brand: null, products: [] }), opts);
    expect(m.embeds).toHaveLength(1);
    expect(String((m.embeds[0] as Record<string, unknown>).description)).toContain("ยังไม่มีรูป");
    expect(sampleNewsHeadline({ is_new_album: true, photos: [] })).toBe("SAMPLE Image · อัลบั้มใหม่");
  });
  it("หลายคนลง → รวมชื่อไม่ซ้ำ · ทดสอบ = มีป้าย", () => {
    const m = sampleAlbumMessage(news({ photos: [photo(1, "A"), photo(2, "B"), photo(3, "A")] }), { ...opts, test: true });
    const first = m.embeds[0] as Record<string, unknown>;
    expect(String(first.description)).toContain("ลงโดย A, B");
    expect((first.author as { name: string }).name.startsWith("🧪 ทดสอบ")).toBe(true);
  });
  it("เรียงรูปมากก่อน · ข้อความสรุปส่วนที่เกิน", () => {
    const list = orderSampleNews([news({ album_id: "x", photos: [photo(1)] }), news({ album_id: "y", photos: [photo(1), photo(2)] })]);
    expect(list.map((n) => n.album_id)).toEqual(["y", "x"]);
    const o = sampleOverflowMessage(list, "https://x/tasks/samples");
    expect(o.embeds[0].title).toBe("และอีก 2 อัลบั้ม · 3 รูป");
  });
});

describe("ประวัติ Discord — แจ้งเมื่อมีเหตุการณ์", () => {
  const row = (metadata: Record<string, unknown>) => ({ id: "1", action: "update", entity_type: "discord_alert", created_at: "2026-12-03T00:00:00Z", metadata });
  it("เปิด / ย้ายห้อง", () => {
    const on = row({ name: "SAMPLE Image", before: { enabled: false, channel: null }, after: { enabled: true, channel: "#workinmeow" } });
    expect(isDiscordHistoryRow(on)).toBe(true);
    expect(describeDiscordHistory(on).text).toBe("เปิดแจ้ง SAMPLE Image → #workinmeow");
    const mv = row({ name: "SAMPLE Image", before: { enabled: true, channel: "#a" }, after: { enabled: true, channel: "#b" } });
    expect(describeDiscordHistory(mv).text).toBe("ย้ายห้องแจ้ง SAMPLE Image: #a → #b");
    expect(isDiscordHistoryRow(row({ before: { enabled: true, channel: "#a" }, after: { enabled: true, channel: "#a" } }))).toBe(false);
  });
});
