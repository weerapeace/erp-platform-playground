import { describe, it, expect } from "vitest";
import {
  cleanParentPhotoSettings, groupPhotosByTask, orderParentPhotoNews, parentPhotoHeadline, parentPhotoMessage, parentPhotoOverflowMessage,
  type NewProductPhoto, type ParentPhotoNews,
} from "@/lib/parent-photo-discord";
import { describeDiscordHistory } from "@/lib/discord-admin";
import { ctDueLabel, ctEntries, ctGroups, ctUrgentSort, type CtTask } from "@/lib/email-report/source-creative-tasks";
import { EMAIL_REPORT_SOURCES, normalizeReportOptions } from "@/lib/email-report/shared";

const ph = (i: number, parent = "P1", on: "parent" | "sku" = "parent", by = "Patty"): NewProductPhoto =>
  ({ key: `k/${i}.jpg`, created_at: `2026-12-04T09:${String(10 + i).padStart(2, "0")}:00Z`, uploaded_by: by, parent_id: parent, on });
const news = (over: Partial<ParentPhotoNews> = {}): ParentPhotoNews => ({
  task_id: "t1", task_no: "CT-202612-0001", title: "MGN387", brand: "Louis Montini",
  parents: [{ id: "P1", code: "MGN387", name: "เข็มขัด" }], photos: [ph(1)], missing: ["รายละเอียดสินค้า", "ขนาด / น้ำหนัก"], ...over,
});
const opts = { taskUrl: "https://x/tasks?task=t1", productUrl: "https://x/master/parent-skus?open=P1", imageUrl: (k: string) => `https://x/img?key=${k}` };

describe("ค่าตั้งแจ้งรูป Parent SKU", () => {
  it("เปิดได้เฉพาะเมื่อมีห้องที่ถูกต้อง", () => {
    expect(cleanParentPhotoSettings({ enabled: true }).enabled).toBe(false);
    expect(cleanParentPhotoSettings({ enabled: true, channel_id: "abc" }).enabled).toBe(false);
    const s = cleanParentPhotoSettings({ enabled: true, channel_id: "1363111844465737821", channel_name: "workinmeow", last: { at: "2026-12-04T00:00:00Z", tasks: 2, photos: 9 } });
    expect(s.enabled).toBe(true);
    expect(s.last).toEqual({ at: "2026-12-04T00:00:00Z", tasks: 2, photos: 9, error: null });
  });
});

describe("จับรูปใหม่ใส่งาน", () => {
  it("รูปของ Parent ไหน ไปอยู่งานที่ผูก Parent นั้น · Parent เดียวอยู่ 2 งานได้", () => {
    const m = groupPhotosByTask([ph(1, "P1"), ph(2, "P2", "sku"), ph(3, "P9")], new Map([["t1", ["P1", "P2"]], ["t2", ["P2"]], ["t3", ["P5"]]]));
    expect(m.get("t1")?.map((p) => p.key)).toEqual(["k/1.jpg", "k/2.jpg"]);
    expect(m.get("t2")?.map((p) => p.key)).toEqual(["k/2.jpg"]);
    expect(m.has("t3")).toBe(false);
  });
});

describe("ข้อความ Discord รูป Parent SKU", () => {
  it("หัวข้อเล็กบอกแบรนด์ จำนวนรูป แยก Parent/SKU และคนอัป", () => {
    expect(parentPhotoHeadline(news({ photos: [ph(1), ph(2, "P1", "sku"), ph(3, "P1", "sku", "Mint")] })))
      .toBe("Louis Montini · รูปสินค้าใหม่ 3 รูป (Parent 1 · SKU 2) · อัปโดย Patty, Mint");
    expect(parentPhotoHeadline(news(), true)).toMatch(/^🧪 ทดสอบ/);
  });
  it("กริดสูงสุด 4 รูป ใช้ลิงก์เดียวกัน + บอกที่เหลือ + ยังขาดอะไร + ปุ่ม 2 ปุ่ม · ไม่แท็กใคร", () => {
    const m = parentPhotoMessage(news({ photos: [1, 2, 3, 4, 5, 6].map((i) => ph(i)) }), opts);
    expect(m.embeds).toHaveLength(4);
    expect(m.embeds.every((e) => (e as { url?: string }).url === opts.productUrl)).toBe(true);
    const d = String((m.embeds[0] as { description: string }).description);
    expect(d).toContain("ยังขาด: รายละเอียดสินค้า · ขนาด / น้ำหนัก");
    expect(d).toContain("และอีก 2 รูป");
    expect(String((m.embeds[0] as { title: string }).title)).toBe("MGN387 มีรูปแล้ว พร้อมทำรายละเอียดสินค้า");
    expect(m.components?.[0].components.map((b) => (b as { label: string }).label)).toEqual(["ทำรายละเอียด", "เปิดงาน"]);
    expect(m.allowed_mentions).toEqual({ parse: [] });
  });
  it("รูป Parent ขึ้นก่อนรูป SKU ในกริด", () => {
    const m = parentPhotoMessage(news({ photos: [ph(1, "P1", "sku"), ph(2, "P1", "parent")] }), opts);
    expect((m.embeds[0] as { image: { url: string } }).image.url).toContain("k/2.jpg");
  });
  it("เกินโควตา → ข้อความสรุป · เรียงรูปมากก่อน", () => {
    const o = parentPhotoOverflowMessage([news(), news({ task_id: "t2", photos: [ph(1), ph(2)] })], "https://x/tasks");
    expect(o.embeds[0].title).toBe("และอีก 2 งาน · 3 รูป");
    expect(orderParentPhotoNews([news(), news({ task_id: "t2", photos: [ph(1), ph(2)] })])[0].task_id).toBe("t2");
  });
  it("ประวัติหน้า Discord อธิบายการส่งทดสอบ", () => {
    const row = { id: "1", entity_type: "discord_test", action: "send", actor_name: "Gogo", created_at: "2026-12-04T00:00:00Z", metadata: { kind: "parent_photo", channel_name: "workinmeow" } };
    expect(describeDiscordHistory(row as never).text).toBe("ส่งทดสอบแจ้งรูป Parent SKU ในงานเข้า #workinmeow");
  });
});

// ── สรุปงานค้างทุกเช้า [CH-63b5fa] ──
const task = (id: string, over: Partial<CtTask> = {}): CtTask => ({
  id, task_no: `CT-${id}`, title: id, status: "in_progress", due_date: null, updated_at: "2026-12-04T00:00:00Z", created_at: "2026-11-01T00:00:00Z",
  priority: null, brand_id: null, assignee_id: null, cover_image_r2_key: null, ...over,
});
const NOW = new Date("2026-12-04T01:00:00Z");   // 08:00 เวลาไทย 4 ธ.ค.
const statuses = [{ key: "backlog", label: "รอคิว", color: null, sort_order: 1 }, { key: "in_progress", label: "กำลังทำ", color: "#3b82f6", sort_order: 2 }];

describe("รายงานงานค้างใน Tasks", () => {
  it("ป้ายกำหนดส่ง", () => {
    expect(ctDueLabel("2026-12-01", "2026-12-04")).toBe("เกิน 3 วัน");
    expect(ctDueLabel("2026-12-04", "2026-12-04")).toBe("ส่งวันนี้");
    expect(ctDueLabel("2026-12-05", "2026-12-04")).toBe("ส่งพรุ่งนี้");
    expect(ctDueLabel(null, "2026-12-04")).toBeNull();
  });
  it("ใกล้กำหนด / เกินกำหนด นับตามวันไทย", () => {
    const [a, b, c] = ctEntries([task("a", { due_date: "2026-12-06" }), task("b", { due_date: "2026-12-03" }), task("c")], new Map(), new Map(), NOW, 3, 7);
    expect([a.dueSoon, a.overdueDays]).toEqual([true, 0]);
    expect([b.dueSoon, b.overdueDays]).toEqual([false, 1]);
    expect([c.dueSoon, c.overdueDays]).toEqual([false, 0]);
  });
  it("ด่วนก่อน: ใกล้กำหนด → เกินกำหนด (เกินน้อยก่อน) → ไม่มีกำหนด", () => {
    const es = ctEntries([task("none"), task("old", { due_date: "2026-07-19" }), task("soon", { due_date: "2026-12-05" }), task("late", { due_date: "2026-12-01" })], new Map(), new Map(), NOW, 3, 7);
    expect(es.sort(ctUrgentSort).map((e) => e.t.id)).toEqual(["soon", "late", "old", "none"]);
  });
  it("จัดกลุ่มตามสถานะ: งานที่ยังไม่มีคนรับแยกไว้ท้าย ไม่ซ้ำกลุ่มสถานะ", () => {
    const es = ctEntries([task("a"), task("b", { status: "backlog" }), task("c")], new Map([["a", ["Mint"]], ["b", ["Ploy"]]]), new Map(), NOW, 3, 7);
    const g = ctGroups(es, "status", statuses);
    expect(g.map((x) => [x.label, x.list.map((e) => e.t.id)])).toEqual([["รอคิว", ["b"]], ["กำลังทำ", ["a"]], ["ยังไม่มีคนรับผิดชอบ", ["c"]]]);
    expect(ctGroups(es, "status_all", statuses).map((x) => x.list.length)).toEqual([1, 2]);
  });
  it("ประกาศแหล่งข้อมูลแล้ว + ค่าเริ่มต้นตามที่เจ้าของเลือก", () => {
    const def = EMAIL_REPORT_SOURCES.find((s) => s.key === "creative_tasks_pending");
    expect(def?.defaultTime).toBe("08:30");
    const o = normalizeReportOptions("creative_tasks_pending", {});
    expect(o.group_by).toBe("status");
    expect(o.sort_by).toBe("urgent_compact");
    expect(o.stats).toEqual(["total", "overdue", "due_soon", "no_owner"]);
  });
});
