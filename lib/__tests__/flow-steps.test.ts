import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FLOW_EDGES, FLOW_NODES } from "@/lib/flow-map";
import { AUTO_TRIGGERS, AUTO_ACTIONS } from "@/lib/flow-automation";
import {
  FLOW_STEP_IDS, FLOW_STEP_JOURNEY, FLOW_STEP_SHORT, LIVE_TRIGGERS, LIVE_ACTIONS,
  cleanFlowSteps, flowStepPlays, liveSteps, ruleProblems, flowStepsDiff, emptyFlowSteps,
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

describe("เส้นทางงาน — อยู่ในแดชบอร์ดผลิต", () => {
  it("หน้า production-home มีหมวด flow", () => {
    const s = read("app/master/production-home/page.tsx");
    expect(s).toContain("FlowStepsStrip");
    expect(s).toMatch(/SECTION_IDS = \[[^\]]*"flow"/);
  });
});
