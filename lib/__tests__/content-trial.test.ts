import { describe, expect, it } from "vitest";
import { TRIAL_KEEP_MS, addTrialSamples, emptyTrial, handleTrialRequest, isTrialId, parseTrial, removeTrialItems, runTrialQueue, type TrialAnswer, type TrialState } from "@/lib/content-trial";
import { sampleMassRows } from "@/lib/content-trial-samples";

const NOW = Date.parse("2026-12-28T05:00:00Z");
const REAL = "11111111-1111-4111-8111-111111111111";
const reads: string[] = [];
const get = async (url: string) => {
  reads.push(url);
  if (url === "/api/brands") return { data: [{ id: "b1", name: "LM", color: "#123456" }] };
  if (url.startsWith("/api/pickers/parent-skus")) return { data: [{ id: "p1", code: "KC1", name: "กระเป๋า", image_key: "a.jpg" }] };
  if (url.startsWith("/api/creative-content?")) return { data: [{ id: REAL, title: "ของจริง", scheduled_at: "2026-12-30T10:00" }] };
  return { data: [] };
};
const call = (st: TrialState, method: string, url: string, body: Record<string, unknown> = {}, now = NOW): Promise<TrialAnswer> => {
  const u = new URL(url, "http://x");
  return handleTrialRequest({ method, path: u.pathname, query: u.searchParams, body }, st, { now, get });
};
const data = (a: TrialAnswer) => { if (a.pass) throw new Error("ส่งของจริง"); return a.body.data as Record<string, never>; };
const mk = async (st: TrialState, extra: Record<string, unknown> = {}) => {
  const a = await call(st, "POST", "/api/creative-content", { title: "ทดสอบ", brand_id: "b1", platforms: ["facebook", "instagram"], scheduled_at: "2026-12-30T10:00", captions: [{ platform: "facebook", caption: "ก" }], ...extra });
  return String(a.body?.id);
};

describe("ด่านกั้น: ไม่มีการเขียนจริงหลุดออกไป", () => {
  // เขียนที่ยอมส่งจริง = อ่านอย่างเดียวบนเซิร์ฟเวอร์ เท่านั้น
  const ALLOW = ["/api/marketing/mass-plan-context", "/api/assets/find-duplicates", "/api/drive-video/resolve"];
  const paths = ["/api/creative-content", `/api/creative-content/${REAL}`, "/api/creative-content/bulk", `/api/creative-content/${REAL}/attachments`, `/api/creative-content/${REAL}/album`, "/api/creative-content/trial-x", "/api/marketing/content-plan/mass",
    "/api/ai/mass-plan", "/api/ai/mass-ideas", "/api/ai/plan-ideas", "/api/ai/caption-options", "/api/ai/caption-draft", "/api/ai/caption-all", "/api/ai/desc-memory", "/api/marketing/photo-describe", "/api/user-prefs", "/api/meta/publish", "/api/meta/ig-finalize",
    "/api/social-publish/jobs", "/api/social-publish/jobs/abc", "/api/social-publish/story", "/api/content-plan-items", "/api/creative-recurring", "/api/creative-tasks", "/api/brands/b1", "/api/hashtags", "/api/admin/upload", "/api/files/upload-target", "/api/whatever/new"];
  it("ทุกปลายทาง ทุกคำสั่งเขียน", async () => {
    for (const p of paths) for (const m of ["POST", "PUT", "PATCH", "DELETE"]) for (const body of [{}, { ids: [REAL], action: "delete" }, { content_id: REAL, platform: "facebook", platforms: ["facebook"], apply: true }]) {
      const a = await call(emptyTrial(), m, p, body);
      expect(a.pass ?? false, `${m} ${p}`).toBe(false);
    }
    for (const p of ALLOW) { expect((await call(emptyTrial(), "POST", p)).pass).toBe(true); expect((await call(emptyTrial(), "DELETE", p)).pass).toBeFalsy(); }
  });
  it("โพสต์จริงแก้/ลบ/โพสต์ไม่ได้ และบอกเหตุผล", async () => {
    const st = emptyTrial();
    for (const a of [await call(st, "PATCH", `/api/creative-content/${REAL}`, { title: "x" }), await call(st, "DELETE", `/api/creative-content/${REAL}`), await call(st, "POST", "/api/meta/publish", { content_id: REAL, platform: "facebook" })]) {
      expect(a.status).toBe(409); expect(String(a.body?.error)).toContain("ดูได้อย่างเดียว");
    }
  });
  it("ขอ prompt ของโพสต์จริง = ฟรี ส่งต่อได้ · ให้ AI เขียนจริง = ตัวอย่าง", async () => {
    expect((await call(emptyTrial(), "POST", "/api/ai/caption-options", { content_id: REAL, prompt_only: true })).pass).toBe(true);
    expect((await call(emptyTrial(), "POST", "/api/ai/caption-options", { content_id: REAL, platforms: ["facebook"] })).pass).toBeFalsy();
  });
  it("อ่าน: ไม่ส่ง id ทดลองไปเซิร์ฟเวอร์ และตัดคำสั่งสร้างงานประจำ", async () => {
    const st = emptyTrial(); const id = await mk(st);
    for (const p of [`/api/creative-content/${id}`, `/api/creative-content/${id}/attachments`, `/api/social-publish/jobs?content_id=${id}`, `/api/social-publish/story?content_id=${id}`, `/api/unknown?content_id=${id}`, `/api/unknown/${id}`]) expect((await call(st, "GET", p)).pass, p).toBeFalsy();
    const slots = await call(st, "GET", `/api/creative-content/day-slots?day=2026-12-30&kind=post&exclude=${id}`);
    expect(slots.url).not.toContain("trial-");
    const warn = await call(st, "GET", `/api/creative-content/caption-warnings?ids=${id},${REAL}`);
    expect(warn.url).toBe(`/api/creative-content/caption-warnings?ids=${REAL}`);
    expect((await call(st, "GET", "/api/creative-recurring?run=1")).url).toBe("/api/creative-recurring");
  });
});

describe("งานที่ลอง", () => {
  it("สร้าง → เห็นในรายการพร้อมของจริง → แก้แคปชั่น/ย้ายวัน → ติ๊กเช็กลิสต์ → ลบและกู้คืน", async () => {
    const st = emptyTrial(); const id = await mk(st, { parent_sku_id: "p1" });
    expect(isTrialId(id)).toBe(true);
    const list = await call(st, "GET", "/api/creative-content");
    const rows = list.merge!({ data: [{ id: REAL }], error: null }).data as Record<string, unknown>[];
    expect(rows.map((r) => r.id)).toEqual([id, REAL]);
    expect(rows[0]).toMatchObject({ brand_label: "LM", parent_sku_code: "KC1", caption_platforms: ["facebook"] });
    await call(st, "PATCH", `/api/creative-content/${id}`, { captions: [{ platform: "facebook", caption: "ก" }] });
    expect(st.steps.caption).toBeUndefined();   // ไม่ได้แก้อะไร = ยังไม่ติ๊ก
    await call(st, "PATCH", `/api/creative-content/${id}`, { captions: [{ platform: "facebook", caption: "ข" }] });
    await call(st, "PATCH", `/api/creative-content/${id}`, { scheduled_at: "2026-12-31T10:00" });
    await call(st, "GET", `/api/creative-content/${id}/attachments`);
    expect(st.steps).toEqual({ plan: true, caption: true, move: true, review: true });
    await call(st, "DELETE", `/api/creative-content/${id}`);
    expect((await call(st, "GET", `/api/creative-content/${id}`)).status).toBe(404);
    await call(st, "PATCH", `/api/creative-content/${id}`, { restore: true });
    expect((await call(st, "GET", `/api/creative-content/${id}`)).status).toBe(200);
  });
  it("แผน Mass: ลงของที่ลอง ข้ามวันเก่าและหัวข้อซ้ำกับของจริง", async () => {
    const st = emptyTrial(); const p = (date: string, title: string) => ({ date, time: "10:00", title, captions: [{ platform: "facebook", caption: "x", hashtags: "" }], ref: title, parent_sku_ids: ["p1"] });
    const d = data(await call(st, "POST", "/api/marketing/content-plan/mass", { brand_id: "b1", posts: [p("2026-12-29", "ใหม่"), p("2026-12-01", "เก่า"), p("2026-12-30", "ของจริง")] })) as unknown as { created: number; refs: { ref: string }[]; skipped: unknown[] };
    expect(d.created).toBe(1); expect(d.refs[0].ref).toBe("ใหม่"); expect(d.skipped).toHaveLength(2);
  });
  it("ร่างไอเดีย: ซ่อนจากรายการปกติ เห็นเมื่อขอเฉพาะไอเดีย", async () => {
    const st = emptyTrial();
    await call(st, "POST", "/api/ai/plan-ideas", { month: "2026-12", count: 4, platforms: [{ code: "facebook" }] });
    expect(((await call(st, "GET", "/api/creative-content")).merge!({ data: [] }).data as unknown[]).length).toBe(0);
    expect(((await call(st, "GET", "/api/creative-content?proposals=only")).merge!({ data: [] }).data as unknown[]).length).toBe(4);
    expect(st.items.every((x) => String(x.scheduled_at) >= "2026-12-28")).toBe(true);
  });
});

describe("จำลองโพสต์", () => {
  it("โพสต์ครบทุกที่ = เผยแพร่ · แก้เนื้อหาไม่ได้แล้ว", async () => {
    const st = emptyTrial(); const id = await mk(st);
    const a = await call(st, "POST", "/api/meta/publish", { content_id: id, platform: "facebook" });
    expect(a.body).toMatchObject({ ok: true, url: `/tasks/content-calendar?content=${id}` });
    await call(st, "POST", "/api/meta/publish", { content_id: id, platform: "instagram" });
    expect(st.items[0].status).toBe("published"); expect(st.steps.post).toBe(true);
    expect((await call(st, "PATCH", `/api/creative-content/${id}`, { title: "y" })).status).toBe(400);
  });
  it("โพสต์ไม่ผ่านครั้งแรก ส่งใหม่แล้วผ่าน", async () => {
    const st = emptyTrial(); st.failMode = true; const id = await mk(st);
    const first = await call(st, "POST", "/api/meta/publish", { content_id: id, platform: "facebook" });
    expect(first.status).toBe(400); expect(String(first.body?.error)).toContain("จำลอง");
    expect((await call(st, "POST", "/api/meta/publish", { content_id: id, platform: "facebook" })).status).toBe(200);
  });
  it("คิว: ยังไม่ถึงเวลาไม่โพสต์ · กดถึงเวลา = โพสต์ · ล้มแล้ว retry ผ่าน", async () => {
    const st = emptyTrial(); st.failMode = true; const id = await mk(st);
    await call(st, "POST", "/api/social-publish/jobs", { content_id: id, items: [{ platform: "facebook", caption_text: "x", media: [], run_at: "2026-12-30T03:00:00Z" }] });
    expect(runTrialQueue(st, NOW)).toEqual({ posted: 0, failed: 0 });
    expect(runTrialQueue(st, NOW, true)).toEqual({ posted: 0, failed: 1 });
    expect(st.jobs[0].last_error).toBeTruthy();
    await call(st, "PATCH", `/api/social-publish/jobs/${st.jobs[0].id}`, { action: "retry" });
    expect(st.jobs[0].status).toBe("posted");
  });
  it("Story ลงทันที", async () => {
    const st = emptyTrial(); const id = await mk(st);
    await call(st, "POST", `/api/creative-content/${id}/attachments`, { kind: "image", r2_key: "data:image/jpeg;base64,AA" });
    const d = data(await call(st, "POST", "/api/social-publish/story", { content_id: id, platforms: ["instagram"], settings: { keys: ["data:image/jpeg;base64,AA"] } })) as unknown as { now: boolean; jobs: { status: string }[] };
    expect(d.now).toBe(true); expect(d.jobs[0].status).toBe("posted");
    expect((st.items[0].post_status as Record<string, string>).instagram_story).toBe("posted");
  });
});

describe("แผนตัวอย่าง + ความจำในเครื่อง", () => {
  const base = { start: "2026-12-28", end: "2027-01-10", platforms: ["facebook", "instagram"], freq: { facebook: { n: 7, unit: "week" }, instagram: { n: 3, unit: "week" } }, pillars: ["A", "B"] };
  it("ข้ามวันที่ไม่ลง · หัวข้อ/วัน/เวลาไม่ซ้ำ · ใช้แนวที่ให้", () => {
    const r = sampleMassRows({ ...base, skip_days: ["2027-01-01", "2027-01-02"], skip_mode: "drop" }, { productCodes: ["KC1"] });
    if ("error" in r) throw new Error(r.error);
    expect(r.rows.some((x) => ["2027-01-01", "2027-01-02"].includes(x.date))).toBe(false);
    expect(r.rows.filter((x) => x.platform === "facebook")).toHaveLength(12);
    expect(new Set(r.rows.map((x) => x.title)).size).toBe(r.posts);
    expect(new Set(r.rows.map((x) => x.pillar))).toEqual(new Set(["A", "B"]));
  });
  it("เนื้อหาชุดเดียวลงหลายที่: โพสต์ไม่เพิ่ม และจำนวนต่อที่ครบ", () => {
    const r = sampleMassRows({ ...base, share: true });
    if ("error" in r) throw new Error(r.error);
    expect(r.posts).toBe(14);
    expect(r.rows.filter((x) => x.platform === "instagram")).toHaveLength(6);
  });
  it("ไม่เลือกแพลตฟอร์ม = บอกเหตุผล", () => { expect(sampleMassRows({ ...base, platforms: [] })).toHaveProperty("error"); });
  it("จำ 7 วัน · เกินแล้วเริ่มใหม่ · อ่านไม่ออกไม่พัง", async () => {
    const st = emptyTrial(); await mk(st); st.savedAt = NOW;
    const raw = JSON.stringify(st);
    expect(parseTrial(raw, NOW + TRIAL_KEEP_MS - 1).items).toHaveLength(1);
    expect(parseTrial(raw, NOW + TRIAL_KEEP_MS).items).toHaveLength(0);
    expect(parseTrial("{พัง", NOW).items).toHaveLength(0);
  });
  it("ชุดตัวอย่าง: มีครบโพสต์แล้ว/ในคิว/ไม่ผ่าน · ไม่ติ๊กเช็กลิสต์ · เอาออกได้หมด", () => {
    const st = emptyTrial(); const ids = addTrialSamples(st, NOW, { id: "b1", name: "LM" });
    expect(ids).toHaveLength(8); expect(st.steps).toEqual({});
    expect(new Set(st.jobs.map((j) => j.status))).toEqual(new Set(["queued", "failed"]));
    expect(st.items.some((x) => x.status === "published")).toBe(true);
    removeTrialItems(st, ids); expect([st.items.length, st.jobs.length]).toEqual([0, 0]);
  });
});
