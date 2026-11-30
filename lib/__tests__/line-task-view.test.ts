import { describe, expect, it } from "vitest";
import { cleanReason, subtaskActionsFor, taskActionsFor, taskLiffLink, type TaskTransition } from "@/lib/line-task-view";
import { COMPANY_ACTIONS, DEFAULT_COMPANY_LAYOUT, LIFF_PAGE_ACTIONS, richMenuBody } from "@/lib/line-company";
import { normalizeVoiceReply, normalizeVoiceSettings, voiceLineCommandOn } from "@/lib/voice-assistant";

// เส้นทางจริงในระบบ (erp_creative_status_transitions · 2026-11-30)
const TR: TaskTransition[] = [
  { from_key: "backlog", to_key: "in_progress", label: "", kind: "normal" },
  { from_key: "in_progress", to_key: "need_review", label: "", kind: "normal" },
  { from_key: "in_progress", to_key: "blocked", label: "", kind: "block" },
  { from_key: "in_progress", to_key: "cancelled", label: "", kind: "normal" },
  { from_key: "need_review", to_key: "approved", label: "", kind: "approve" },
  { from_key: "need_review", to_key: "revision", label: "", kind: "revise" },
  { from_key: "need_review", to_key: "cancelled", label: "", kind: "normal" },
];
const L = (k: string) => ({ need_review: "รอตรวจ", cancelled: "ยกเลิก", in_progress: "กำลังทำ" } as Record<string, string>)[k] ?? k;

describe("ปุ่มเปลี่ยนสถานะงาน", () => {
  it("คนมีสิทธิ์อนุมัติ: รอตรวจ → อนุมัติ / ตีกลับ (ต้องเหตุผล) / ยกเลิก", () => {
    const a = taskActionsFor(TR, "need_review", { edit: true, approve: true }, false, L);
    expect(a.map((x) => x.label)).toEqual(["อนุมัติ", "ตีกลับให้แก้", "ยกเลิก"]);
    expect(a.find((x) => x.kind === "revise")?.needReason).toBe(true);
    expect(a.find((x) => x.kind === "approve")?.needReason).toBe(false);
  });
  it("ไม่มีสิทธิ์อนุมัติ = ไม่เห็นปุ่มตัดสิน", () => {
    expect(taskActionsFor(TR, "need_review", { edit: true, approve: false }, false, L).map((x) => x.kind)).toEqual(["normal"]);
  });
  it("งานมีงานย่อย = ตัดสินที่งานย่อย ไม่โชว์ปุ่มอนุมัติระดับงาน", () => {
    expect(taskActionsFor(TR, "need_review", { edit: true, approve: true }, true, L).some((x) => x.kind === "approve")).toBe(false);
  });
  it("ไม่มีสิทธิ์แก้งาน = ไม่มีปุ่มทั่วไป · ไม่โชว์ปุ่มติดขัด (block)", () => {
    expect(taskActionsFor(TR, "in_progress", { edit: false, approve: false }, false, L)).toEqual([]);
    expect(taskActionsFor(TR, "in_progress", { edit: true, approve: false }, false, L).map((x) => x.to)).toEqual(["need_review", "cancelled"]);
  });
});

describe("ปุ่มงานย่อย (ข้อ 4)", () => {
  it("คนทำ: เริ่ม/ส่งตรวจ · คนตรวจ: อนุมัติ/ขอแก้ (ขอแก้ต้องเหตุผล)", () => {
    expect(subtaskActionsFor("todo", { worker: true, reviewer: false }).map((x) => x.to)).toEqual(["in_progress", "submitted"]);
    expect(subtaskActionsFor("in_progress", { worker: true, reviewer: false }).map((x) => x.to)).toEqual(["submitted"]);
    const r = subtaskActionsFor("submitted", { worker: false, reviewer: true });
    expect(r.map((x) => x.to)).toEqual(["approved", "revision_requested"]);
    expect(r[1].needReason).toBe(true);
    expect(subtaskActionsFor("approved", { worker: true, reviewer: true })).toEqual([]);
  });
});

describe("ลิงก์ + เหตุผล", () => {
  it("ลิงก์หน้าเล็กผ่าน LIFF", () => {
    expect(taskLiffLink()).toMatch(/^https:\/\/liff\.line\.me\/[^?]+\?me=tasks$/);
    expect(taskLiffLink("abc")).toMatch(/\?me=tasks&task=abc$/);
  });
  it("เหตุผล: ตัดช่องว่าง/ยาวเกิน · ไม่ใช่ข้อความ = ว่าง", () => {
    expect(cleanReason("  สี  ไม่ตรง ")).toBe("สี ไม่ตรง");
    expect(cleanReason(5)).toBe("");
    expect(cleanReason("ก".repeat(900))).toHaveLength(500);
  });
});

describe("ปุ่มเมนูล่าง \"งานของฉัน\" (ข้อ 1)", () => {
  it("พนักงาน + แอดมินมีปุ่ม · เปิดหน้าเล็กตรง (uri)", () => {
    expect(COMPANY_ACTIONS.tasks.kinds).toEqual(["employee", "admin"]);
    expect(LIFF_PAGE_ACTIONS).toContain("tasks");
    expect(DEFAULT_COMPANY_LAYOUT.employee.some((b) => b.act === "tasks")).toBe(true);
    const body = richMenuBody("employee", DEFAULT_COMPANY_LAYOUT, { liffId: "123-abc" }) as { areas: { action: { type: string; uri?: string } }[] };
    expect(body.areas.some((a) => a.action.type === "uri" && a.action.uri === "https://liff.line.me/123-abc?me=tasks")).toBe(true);
  });
});

describe("คำสั่ง \"เหลืองานอะไร\"", () => {
  const base = { pages: [], choices: [], canAddSku: true, settings: normalizeVoiceSettings(null) };
  it("มีสิทธิ์ดูงาน = my_tasks · ไม่มี = บอกให้ขอสิทธิ์", () => {
    expect(normalizeVoiceReply({ action: "my_tasks", say: "" }, { ...base, canTasks: true }).action).toBe("my_tasks");
    expect(normalizeVoiceReply({ action: "my_tasks" }, { ...base, canTasks: false }).action).toBe("none");
  });
  it("ใช้ได้ใน LINE ตั้งแต่ค่าเริ่ม", () => {
    expect(voiceLineCommandOn(normalizeVoiceSettings(null), "my_tasks")).toBe(true);
  });
});
