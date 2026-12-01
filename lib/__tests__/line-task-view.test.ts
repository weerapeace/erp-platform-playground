import { describe, expect, it } from "vitest";
import { cleanReason, isLineTaskTab, isTaskGroupAsk, subtaskActionsFor, taskActionsFor, taskLiffLink, teamTaskCard, type TaskTransition } from "@/lib/line-task-view";
import { pickTaskGroupAsks } from "@/lib/line-task-group-server";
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

describe("ถามงานในกลุ่มไลน์ (แบบ A + ข้อ 1-3)", () => {
  it("ตอบเฉพาะคำถามเรื่องงาน (ข้อ 2)", () => {
    for (const q of ["เหลืองานอะไรบ้าง", "เหลืองานอะไรบ้างคะ?", "งานค้าง", "@ISG ERP มีงานค้างไหม", "งานที่เหลือมีอะไร", "เหลือ งาน อะไร บ้าง"]) expect(isTaskGroupAsk(q), q).toBe(true);
    for (const q of ["สวัสดี", "ส่งรูปให้แล้วนะ", "เดี๋ยวกินข้าวก่อน", "", 5, null, "เมื่อวานคุยกับลูกค้าแล้วเขาบอกว่าเหลืองานอีกนิดหน่อยที่ต้องแก้ให้เสร็จก่อนวันศุกร์"]) expect(isTaskGroupAsk(q), String(q)).toBe(false);
  });
  it("เฉพาะกลุ่มงาน Creative · ไม่ตอบข้อความส่งซ้ำ · ตอบครั้งเดียวต่อรอบ (ข้อ 3)", () => {
    const ev = (groupId: string, text: string, extra: Record<string, unknown> = {}) => ({ type: "message", replyToken: "r", source: { type: "group", groupId, userId: "U1" }, message: { type: "text", text }, ...extra });
    expect(pickTaskGroupAsks("Cwork", [ev("Cwork", "เหลืองานอะไรบ้าง")])).toHaveLength(1);
    expect(pickTaskGroupAsks("Cwork", [ev("Cother", "เหลืองานอะไรบ้าง")])).toHaveLength(0);
    expect(pickTaskGroupAsks(undefined, [ev("Cwork", "เหลืองานอะไรบ้าง")])).toHaveLength(0);
    expect(pickTaskGroupAsks("Cwork", [ev("Cwork", "เหลืองานอะไรบ้าง", { deliveryContext: { isRedelivery: true } })])).toHaveLength(0);
    expect(pickTaskGroupAsks("Cwork", [ev("Cwork", "งานค้าง"), ev("Cwork", "เหลืองานอะไร")])).toHaveLength(1);
    expect(pickTaskGroupAsks("Cwork", [{ ...ev("Cwork", "งานค้าง"), source: { type: "user", userId: "U1" } }])).toHaveLength(0);
  });
  it("การ์ดในกลุ่มมีแค่ตัวเลข + ลิงก์แท็บทั้งทีม", () => {
    const link = taskLiffLink(null, "team");
    const card = teamTaskCard({ total: 34, overdue: 5, review: 24, unassigned: 0 }, link);
    const json = JSON.stringify(card);
    expect(json).toContain("ทั้งหมด 34");
    expect(json).toContain("เกินกำหนด 5");
    expect(json).not.toContain("ยังไม่มีคนรับ");
    expect(json).toContain(link);
    expect(JSON.stringify(teamTaskCard({ total: 0, overdue: 0, review: 0, unassigned: 0 }, link))).toContain("ไม่มีงานค้าง");
    expect(isLineTaskTab("team")).toBe(true);
    expect(isLineTaskTab("x")).toBe(false);
  });
});
