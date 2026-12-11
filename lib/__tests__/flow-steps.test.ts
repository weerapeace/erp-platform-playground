import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FLOW_EDGES, FLOW_NODES } from "@/lib/flow-map";
import { AUTO_TRIGGERS, AUTO_ACTIONS } from "@/lib/flow-automation";
import {
  FLOW_STEP_IDS, FLOW_STEP_JOURNEY, FLOW_STEP_SHORT, LIVE_TRIGGERS, LIVE_ACTIONS,
  cleanFlowSteps, flowStepPlays, liveSteps, ruleProblems, flowStepsDiff, emptyFlowSteps, condsPass, fillTaskTitle, FLOW_RULE_TEMPLATES,
} from "@/lib/flow-steps";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("เส้นทางงาน — กล่อง", () => {
  it("เริ่มที่ใบงานออกแบบ → ใบเสนอราคา → ใบสั่งขาย · ทุกกล่องมีในทะเบียน · ไม่ซ้ำ", () => {
    expect(FLOW_STEP_IDS.slice(0, 3)).toEqual(["ds", "qt", "so"]);
    expect(new Set(FLOW_STEP_IDS).size).toBe(FLOW_STEP_IDS.length);
    for (const id of FLOW_STEP_IDS) { expect(FLOW_NODES[id], id).toBeTruthy(); expect(FLOW_STEP_SHORT[id], id).toBeTruthy(); }
    for (const s of FLOW_STEP_JOURNEY) for (const e of s.edges) expect(FLOW_EDGES[e], e).toBeTruthy();
  });
  it("เล่นทีละขั้นครบทุกขั้น เริ่มที่ใบงานออกแบบ", () => {
    const p = flowStepPlays();
    expect(p.length).toBe(FLOW_STEP_JOURNEY.length);
    expect(p[0].node).toBe("ds");
    for (const x of p) expect(x.text.length).toBeGreaterThan(0);
  });
});

describe("เส้นทางงาน — กฎที่ทำงานจริง", () => {
  it("ตัวกระตุ้นที่ต่อจริงมีในทะเบียน และไฟล์เรียก fireFlowRules ด้วย key นั้น", () => {
    const keys = new Set(AUTO_TRIGGERS.map((t) => t.key));
    for (const [k, v] of Object.entries(LIVE_TRIGGERS)) {
      expect(keys.has(k), k).toBe(true);
      expect(FLOW_STEP_IDS).toContain(v.step);
      for (const f of v.files) { const s = read(f); expect(s, f).toContain("fireFlowRules"); expect(s, f).toContain(`"${k}"`); expect(s, f).toContain("@/lib/flow-steps-server"); }
    }
  });
  it("การกระทำที่ทำงานจริงมีในทะเบียน", () => {
    const keys = new Set(AUTO_ACTIONS.map((a) => a.key));
    for (const a of LIVE_ACTIONS) expect(keys.has(a), a).toBe(true);
  });
  it("กฎไม่มีผู้รับ = เตือน · ครบ = ไม่เตือน", () => {
    expect(ruleProblems({ auto: { when: { key: "pr_submitted" }, acts: [{ key: "notify_app" }], status: "live" }, to: { users: [], emails: [] } }).length).toBeGreaterThan(0);
    expect(ruleProblems({ auto: { when: { key: "pr_submitted" }, acts: [{ key: "notify_app" }], status: "live" }, to: { users: [{ id: "u1", name: "A" }], emails: [] } })).toEqual([]);
  });
});

describe("เส้นทางงาน — cleanFlowSteps", () => {
  it("ทิ้งข้อมูลเสีย · ขั้นที่ไม่มี · ถังขยะเกิน 30 วัน · อีเมลตัวเล็ก", () => {
    const now = Date.parse("2026-12-11T00:00:00Z");
    const s = cleanFlowSteps({ rules: [
      { id: "r_0001", step: "pr", title: "แจ้งฝ่ายซื้อ", auto: { when: { key: "pr_submitted" }, acts: [{ key: "notify_app" }], status: "live" }, to: { users: [{ id: "u1", name: "A" }], emails: ["A@X.CO", "bad"] } },
      { id: "r_0002", step: "ghost", auto: {} },
      { id: "bad id!", step: "pr" },
      { id: "r_0003", step: "gr", title: "เก่า", deleted_at: "2026-10-01T00:00:00Z" },
    ] }, now);
    expect(s.rules.map((r) => r.id)).toEqual(["r_0001"]);
    expect(s.rules[0].to.emails).toEqual(["a@x.co"]);
    expect([...liveSteps(s)]).toEqual(["pr"]);
    expect((flowStepsDiff(emptyFlowSteps(), s).rules as { added: string[] }).added).toEqual(["r_0001"]);
  });
});

describe("เส้นทางงาน — ถ้า / สร้างงาน / กฎสำเร็จรูป", () => {
  it("เงื่อนไข: และ/หรือ · ตัวเลขมีจุลภาค · ข้อความมีคำว่า · ไม่มีค่า = ไม่ผ่าน", () => {
    const d = { count: 3, amount: 12500, supplier: "ร้านผ้าดี" };
    expect(condsPass(undefined, undefined, d)).toBe(true);
    expect(condsPass([{ field: "amount", op: "gt", value: "10,000" }], "and", d)).toBe(true);
    expect(condsPass([{ field: "amount", op: "gt", value: "10000" }, { field: "count", op: "gt", value: "5" }], "and", d)).toBe(false);
    expect(condsPass([{ field: "amount", op: "gt", value: "10000" }, { field: "count", op: "gt", value: "5" }], "or", d)).toBe(true);
    expect(condsPass([{ field: "supplier", op: "contains", value: "ผ้า" }], "and", d)).toBe(true);
    expect(condsPass([{ field: "doc_no", op: "eq", value: "x" }], "and", d)).toBe(false);
  });
  it("ชื่องานแทนค่า", () => {
    expect(fillTaskTitle("ตรวจ {เลขใบ} ({ร้าน})", { title: "e", data: { doc_no: "GR-1", supplier: "A" } })).toBe("ตรวจ GR-1 (A)");
    expect(fillTaskTitle("{เลขใบ}", { title: "เหตุการณ์" })).toBe("เหตุการณ์");
  });
  it("cleanFlowSteps เก็บเงื่อนไข/งานที่ถูก ทิ้งที่ผิด", () => {
    const s = cleanFlowSteps({ rules: [{ id: "r_0009", step: "gr", title: "x", auto: {}, conds: [{ field: "amount", op: "contains", value: "1" }, { field: "count", op: "gt", value: "2" }, { field: "count", op: "gt", value: "" }], task: { title: "ตรวจ", due_days: 999 } }] });
    expect(s.rules[0].conds).toEqual([{ field: "count", op: "gt", value: "2" }]);
    expect(s.rules[0].task?.due_days).toBe(60);
  });
  it("กฎสำเร็จรูปผ่าน cleanFlowSteps ได้", () => {
    for (const tp of FLOW_RULE_TEMPLATES) {
      const r = cleanFlowSteps({ rules: [{ id: "r_tpl1", step: tp.step, to: { users: [], emails: [] }, ...tp.make() }] }).rules[0];
      expect(r, tp.id).toBeTruthy();
      expect(r.auto.when?.key, tp.id).toBeTruthy();
    }
  });
});

describe("เส้นทางงาน — อยู่ในแดชบอร์ดผลิต", () => {
  it("เป็นปุ่มในเมนูลัด เปิดป๊อป (ไม่มีหมวดแยกแล้ว)", () => {
    const s = read("app/master/production-home/page.tsx");
    expect(s).toContain("FlowStepsPopup");
    expect(s).toContain('extras={[{ key: "flow"');
    expect(s).not.toMatch(/SECTION_IDS = \[[^\]]*"flow"/);
  });
});
