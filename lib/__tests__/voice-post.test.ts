import { describe, expect, it } from "vitest";
import { normalizePostPlatforms, normalizePostWhen, parsePostIntent, postConfirmPath, postIntentLabel, postWhenLabel, postedTodaySay, thaiNowForAi } from "@/lib/voice-post";
import { normalizeVoiceReply, buildVoiceUserPayload, DEFAULT_VOICE_SETTINGS } from "@/lib/voice-assistant";

// 2026-12-06 12:00 เวลาไทย
const NOW = Date.UTC(2026, 11, 6, 5, 0);

describe("voice-post", () => {
  it("จับแพลตฟอร์มจากคำพูด · ไม่ระบุ = ทั้งสอง", () => {
    expect(normalizePostPlatforms(["ไอจี"])).toEqual(["instagram"]);
    expect(normalizePostPlatforms("fb,instagram")).toEqual(["facebook", "instagram"]);
    expect(normalizePostPlatforms([])).toEqual(["facebook", "instagram"]);
    expect(normalizePostPlatforms(["tiktok"])).toEqual(["facebook", "instagram"]);
  });
  it("เวลา: รับเฉพาะอนาคต ≥1 นาที ≤180 วัน · วันที่มีจริง", () => {
    expect(normalizePostWhen("2026-12-07T20:00", NOW)).toBe("2026-12-07T20:00");
    expect(normalizePostWhen("2026-12-06 11:00", NOW)).toBeNull();      // ผ่านไปแล้ว
    expect(normalizePostWhen("2026-11-31T10:00", NOW)).toBeNull();      // ไม่มีวันนี้
    expect(normalizePostWhen("2027-12-07T10:00", NOW)).toBeNull();      // ไกลเกิน
    expect(normalizePostWhen("พรุ่งนี้", NOW)).toBeNull();
  });
  it("ลิงก์ไป-กลับได้ค่าเดิม", () => {
    const p = postConfirmPath("abc", { platforms: ["facebook", "instagram"], at: "2026-12-07T20:00" });
    expect(p).toBe("/tasks/content-calendar?content=abc&post=facebook%2Cinstagram&at=2026-12-07T20%3A00");
    const u = new URL(p, "https://x.test");
    expect(parsePostIntent(u.searchParams.get("post"), u.searchParams.get("at"), NOW)).toEqual({ platforms: ["facebook", "instagram"], at: "2026-12-07T20:00" });
    expect(postConfirmPath("abc", { platforms: ["instagram"], at: null })).toBe("/tasks/content-calendar?content=abc&post=instagram");
  });
  it("ข้อความไทย", () => {
    expect(postWhenLabel("2026-12-07T20:00")).toBe("7 ธ.ค. 20:00");
    expect(postIntentLabel({ platforms: ["facebook", "instagram"], at: "2026-12-07T20:00" })).toBe("Facebook + Instagram · ตั้งคิว 7 ธ.ค. 20:00");
    expect(thaiNowForAi(NOW)).toBe("2026-12-06T12:00 (วันอาทิตย์)");
    expect(postedTodaySay({ posted: 0, queued: 0, failed: 0, nextAt: null, failedTitles: [] })).toContain("ยังไม่มีโพสต์");
    expect(postedTodaySay({ posted: 2, queued: 1, failed: 1, nextAt: "2026-12-06T20:00", failedTitles: ["Ma tote"] })).toBe("วันนี้ลงแล้ว 2 โพสต์ · รอคิว 1 (ถัดไป 6 ธ.ค. 20:00) · ล้ม 1 ที่ล้มคือ Ma tote กดดูในคิวโพสต์ได้ครับ");
  });
  it("ผู้ช่วยเสียง: post_social ต้องมีคำค้น · ไม่มีสิทธิ์ = ไม่ทำ · เวลาเพี้ยนทิ้ง", () => {
    const base = { pages: [], choices: [], canAddSku: true, settings: DEFAULT_VOICE_SETTINGS };
    expect(normalizeVoiceReply({ action: "post_social" }, base).action).toBe("none");
    expect(normalizeVoiceReply({ action: "post_social", query: "Ma tote" }, { ...base, canPostSocial: false }).action).toBe("none");
    const r = normalizeVoiceReply({ action: "post_social", query: "Ma tote", platforms: ["instagram"], when: "bad" }, base);
    expect(r).toMatchObject({ action: "post_social", query: "Ma tote", platforms: ["instagram"], when: null });
    expect(normalizeVoiceReply({ action: "posted_today" }, base).action).toBe("posted_today");
    expect(JSON.parse(buildVoiceUserPayload({ text: "x", history: [], choices: [], nowMs: NOW })).now).toBe("2026-12-06T12:00 (วันอาทิตย์)");
  });
});
