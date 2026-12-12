import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FLOW_EDGES, FLOW_NODES } from "@/lib/flow-map";
import { AUTO_TRIGGERS, AUTO_ACTIONS } from "@/lib/flow-automation";
import { movesFor, moveRequests,
  FLOW_STEP_IDS, FLOW_STEP_JOURNEY, FLOW_STEP_SHORT, LIVE_TRIGGERS, LIVE_ACTIONS,
  cleanFlowSteps, flowStepPlays, liveSteps, ruleProblems, flowStepsDiff, emptyFlowSteps, condsPass, fillTaskTitle, FLOW_RULE_TEMPLATES,
  FLOW_DOC_TYPES, docTypesFor, docCreateLink, cleanInbox, type FlowRule, type FlowCard,
  TIME_TRIGGERS, TIME_DOCS, isTimeTrigger, isLiveTrigger, timeWindow, scheduleRunsOn, dueForRepeat, timeDocFor, TRIGGER_FIELDS,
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

describe("รอบ 2 · สร้างเอกสาร (รอยืนยัน)", () => {
  const base = { auto: { when: { key: "quote_accepted" }, acts: [{ key: "create_doc" }], status: "live" as const }, to: { users: [], emails: [] } };
  it("ประเภทเอกสารผูกกับเหตุการณ์ที่มีใบต้นทาง", () => {
    expect(docTypesFor("quote_accepted")).toEqual(["so"]);
    expect(docTypesFor("so_created")).toEqual(["mo"]);
    expect(docTypesFor("dn_shipped")).toEqual(["bn"]);
    expect(docTypesFor("pr_submitted")).toEqual([]);
    for (const k of Object.keys(FLOW_DOC_TYPES) as (keyof typeof FLOW_DOC_TYPES)[]) expect(LIVE_TRIGGERS).toHaveProperty(FLOW_DOC_TYPES[k].from);
  });
  it("ลิงก์สร้างจริงไปหน้าสร้างปกติที่หน้านั้นอ่านค่าได้", () => {
    expect(docCreateLink("so", { kind: "quote", id: "q1", no: "QT-1" })).toBe("/sales/orders?new=1&from_quote=QT-1");
    expect(docCreateLink("mo", { kind: "so", id: "s1", no: "SO-1" })).toBe("/sales/orders?open=s1");
    expect(docCreateLink("bn", { kind: "dn", id: "d1", no: "DN-1", ids: ["a", "b"] })).toBe("/billing-notes?new=1&so=a%2Cb");
    expect(docCreateLink("bn", { kind: "dn", id: "d1", no: "DN-1", ids: [] })).toBe("/billing-notes?new=1");
    expect(read("app/sales/orders/page.tsx")).toContain('get("from_quote")');
    expect(read("app/billing-notes/page.tsx")).toContain('get("so")');
  });
  it("ruleProblems: ต้องเลือกประเภท และต้องตรงกับเหตุการณ์", () => {
    expect(ruleProblems(base).join()).toContain("ยังไม่ได้เลือกประเภท");
    expect(ruleProblems({ ...base, doc: { type: "so" } })).toEqual([]);
    expect(ruleProblems({ ...base, doc: { type: "bn" } }).length).toBe(1);
  });
  it("cleanFlowSteps เก็บ doc · ทิ้งประเภทแปลก", () => {
    const r = (doc: unknown) => cleanFlowSteps({ rules: [{ id: "r_doc1", step: "qt", title: "x", ...base, doc }] }).rules[0] as FlowRule;
    expect(r({ type: "so", assignee: { id: "u1", name: "เอ" } }).doc).toEqual({ type: "so", assignee: { id: "u1", name: "เอ" } });
    expect(r({ type: "zzz" }).doc).toBeUndefined();
  });
  it("cleanInbox: ทิ้งการ์ดเสีย/ลิงก์นอกระบบ · การ์ดปิดเก่าเกิน 30 วันหาย · การ์ดเปิดอยู่ต่อ", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    const card = (o: Partial<FlowCard>): FlowCard => ({ id: "c", rule_id: "r", rule: "x", step: "qt", type: "so", source: { kind: "quote", id: "q", no: "QT-1" }, title: "t", link: "/sales/orders", created_at: "2026-10-01T00:00:00Z", state: "open", ...o });
    const out = cleanInbox({ cards: [card({ id: "a" }), card({ id: "b", link: "https://evil" }), card({ id: "c", state: "done", state_at: "2026-10-02T00:00:00Z" }), card({ id: "d", state: "dismissed", state_at: "2026-12-10T00:00:00Z" }), { junk: 1 }] }, now);
    expect(out.cards.map((c) => c.id).sort()).toEqual(["a", "d"]);
  });
  it("แม่แบบกฎ 3 คู่ใหม่ผ่านตัวตรวจ", () => {
    for (const id of ["qt_to_so", "so_to_mo", "dn_to_bn"]) {
      const tp = FLOW_RULE_TEMPLATES.find((x) => x.id === id)!;
      expect(ruleProblems({ ...tp.make(), to: { users: [], emails: [] } }), id).toEqual([]);
    }
  });
  it("API การ์ด: มีด่านสิทธิ์ + audit · ป๊อปมีแท็บรอสร้าง · แดชบอร์ดใช้ตัวนับไฟล์เล็ก", () => {
    const api = read("app/api/flow-map/steps/inbox/route.ts");
    expect(api).toContain('guardApi(request, "products.view")');
    expect(api).toContain("writeAuditFor");
    expect(read("components/flow-map/steps/index.tsx")).toContain("<FlowInbox");
    expect(read("app/master/production-home/page.tsx")).toContain("flow-map/steps/inbox-count");
  });
});

describe("รอบ 3 · เหตุการณ์ทุกกล่อง + ตามเวลา", () => {
  it("ทุกกล่องมีเหตุการณ์ที่ต่อจริงอย่างน้อย 1 ตัว (ยกเว้นทางเข้าที่ใช้กฎเวลา)", () => {
    const covered = new Set(Object.values(LIVE_TRIGGERS).map((v) => v.step));
    for (const id of FLOW_STEP_IDS) expect(covered.has(id), id).toBe(true);
  });
  it("ทุกเหตุการณ์มีช่อง “ถ้า” ที่ส่งค่ามา", () => {
    for (const k of [...Object.keys(LIVE_TRIGGERS), ...Object.keys(TIME_TRIGGERS)]) expect(TRIGGER_FIELDS[k], k).toBeTruthy();
  });
  it("กฎตามเวลา: มีในทะเบียน · นับเป็นใช้ได้จริง · cron เรียก runTimeRules · ตั้งใน vercel.json 08:00 ไทย", () => {
    const keys = new Set(AUTO_TRIGGERS.map((a) => a.key));
    for (const k of Object.keys(TIME_TRIGGERS)) { expect(keys.has(k), k).toBe(true); expect(isTimeTrigger(k)).toBe(true); expect(isLiveTrigger(k)).toBe(true); }
    expect(read("app/api/cron/flow-rules/route.ts")).toContain("runTimeRules");
    expect(read("app/api/cron/flow-rules/route.ts")).toContain("isTrustedCron");
    const crons = (JSON.parse(read("vercel.json")).crons as { path: string; schedule: string }[]);
    expect(crons.find((c) => c.path === "/api/cron/flow-rules")?.schedule).toBe("0 1 * * *");
  });
  it("ใบวางบิล: POST + batch เรียกตัวช่วยกฎ", () => {
    expect(read("app/api/billing-notes/route.ts")).toContain("fireBnCreated(");
    expect(read("app/api/billing-notes/batch/route.ts")).toContain("fireBnCreated(");
    expect(read("app/api/billing-notes/route.ts")).not.toMatch(/^export async function fireBnCreated/m);
  });
  it("ช่วงวัน: เกินกำหนด / ใกล้ครบ / วันนี้", () => {
    const today = "2026-12-12";
    expect(timeWindow("doc_overdue", { doc: "mo", days: 2 }, today)).toEqual({ from: null, to: "2026-12-10" });
    expect(timeWindow("doc_due_soon", { doc: "bn", days: 3 }, today)).toEqual({ from: "2026-12-12", to: "2026-12-15" });
    expect(timeWindow("schedule", { doc: "po", days: 0 }, today)).toEqual({ from: today, to: today });
  });
  it("วันในสัปดาห์ + เตือนซ้ำ", () => {
    expect(scheduleRunsOn({ doc: "po", days: 0, weekdays: [1, 2, 3, 4, 5] }, "2026-12-12")).toBe(false);   // เสาร์
    expect(scheduleRunsOn({ doc: "po", days: 0, weekdays: [6] }, "2026-12-12")).toBe(true);
    expect(scheduleRunsOn({ doc: "po", days: 0 }, "2026-12-13")).toBe(true);
    expect(dueForRepeat(undefined, 3, "2026-12-12")).toBe(true);
    expect(dueForRepeat("2026-12-10", 3, "2026-12-12")).toBe(false);
    expect(dueForRepeat("2026-12-09", 3, "2026-12-12")).toBe(true);
    expect(dueForRepeat("2026-12-11", undefined, "2026-12-12")).toBe(true);
  });
  it("cleanFlowSteps เก็บ time · ruleProblems เช็กเอกสาร · แม่แบบเวลาผ่านตัวตรวจ", () => {
    const base = { id: "r_time1", step: "mo", title: "x", auto: { when: { key: "doc_overdue" }, acts: [{ key: "notify_line" }], status: "on" }, to: { users: [], emails: [], line: "production" } };
    const r = cleanFlowSteps({ rules: [{ ...base, time: { doc: "mo", days: 999, weekdays: [9, 1, 1], repeat_days: 2 } }] }).rules[0] as FlowRule;
    expect(r.time).toEqual({ doc: "mo", days: 90, weekdays: [1, 6], repeat_days: 2 });
    expect(cleanFlowSteps({ rules: [{ ...base, time: { doc: "zzz", days: 1 } }] }).rules[0].time).toBeUndefined();
    expect(ruleProblems(cleanFlowSteps({ rules: [base] }).rules[0]).join()).toContain("ยังไม่ได้เลือกเอกสาร");
    expect(timeDocFor("bn")).toBe("bn"); expect(timeDocFor("gr")).toBe("po"); expect(timeDocFor("zz")).toBe("task");
    for (const id of ["mo_overdue", "bn_due_soon", "po_daily"]) {
      const tp = FLOW_RULE_TEMPLATES.find((x) => x.id === id)!;
      expect(tp.make().time?.doc, id).toBeTruthy();
      expect(TIME_DOCS[tp.make().time!.doc]).toBeTruthy();
    }
  });
});

describe("round 4 · status move / assign / discord", () => {
  it("moves fit only their trigger", () => {
    expect(movesFor("bn_created")).toEqual(["bn_issue"]);
    expect(movesFor("wo_submitted")).toEqual(["mo_close"]);
    expect(movesFor("so_created")).toEqual([]);
  });
  it("moveRequests uses the existing status gates", () => {
    expect(moveRequests("bn_issue", { kind: "bn", id: "a", no: "BN1", ids: ["a", "b"] }).map((q) => q.url)).toEqual(["/api/billing-notes/a/transition", "/api/billing-notes/b/transition"]);
    expect(moveRequests("mo_close", { kind: "mo", id: "m1", no: "MO1" })).toEqual([{ url: "/api/mo/bulk-status", body: { ids: ["m1"], action: "close" } }]);
  });
  it("cleanFlowSteps keeps move/assign, drops junk", () => {
    const base = { id: "r_m1", step: "bn", title: "x", auto: { status: "live", when: { key: "bn_created" }, acts: [{ key: "set_status" }] }, to: { users: [], emails: [] } };
    const s = cleanFlowSteps({ rules: [{ ...base, move: { key: "bn_issue" }, assign: { user: { id: "u1", name: "B" } } }, { ...base, id: "r_m2", move: { key: "nope" } }] });
    expect(s.rules[0].move).toEqual({ key: "bn_issue" });
    expect(s.rules[0].assign?.user.id).toBe("u1");
    expect(s.rules[1].move).toBeUndefined();
  });
  it("ruleProblems flags bad move / assign", () => {
    const to = { users: [], emails: [] };
    expect(ruleProblems({ auto: { status: "live", when: { key: "so_created" }, acts: [{ key: "set_status" }] }, to, move: { key: "bn_issue" } }).length).toBeGreaterThan(0);
    expect(ruleProblems({ auto: { status: "live", when: { key: "bn_created" }, acts: [{ key: "set_status" }] }, to, move: { key: "bn_issue" } })).toEqual([]);
    expect(ruleProblems({ auto: { status: "live", when: { key: "mo_done" }, acts: [{ key: "assign" }] }, to, assign: { user: { id: "u", name: "u" } } }).length).toBeGreaterThan(0);
    expect(ruleProblems({ auto: { status: "live", when: { key: "doc_overdue" }, acts: [{ key: "assign" }] }, to, assign: { user: { id: "u", name: "u" } }, time: { doc: "task", days: 3 } })).toEqual([]);
  });
});
