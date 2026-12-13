import { describe, expect, it } from "vitest";
import { FLOW_STEP_IDS, cleanFlowSteps, flowStepsDiff, emptyFlowSteps } from "@/lib/flow-steps";
import { EV_DOCS } from "@/lib/doc-events";
import { stepRules, STEP_DOC, cleanStepAbout, stepAbout, stepAboutDefault, stepNeighbors } from "@/lib/flow-step-about";

describe("flow-step-about", () => {
  it("every step has a document and default text in both languages", () => {
    for (const id of FLOW_STEP_IDS) {
      expect(STEP_DOC[id], id).toBeDefined();
      expect(EV_DOCS[STEP_DOC[id]], id).toBeDefined();
      const d = stepAboutDefault(id);
      for (const f of ["what", "who", "next"] as const) { expect(d.th[f].length, `${id}.${f}`).toBeGreaterThan(0); expect(d.en[f].length, `${id}.${f} en`).toBeGreaterThan(0); }
    }
  });
  it("neighbours follow the flow order", () => {
    const first = FLOW_STEP_IDS[0], last = FLOW_STEP_IDS[FLOW_STEP_IDS.length - 1];
    expect(stepNeighbors(first).prev).toBeUndefined();
    expect(stepNeighbors(first).next).toBe(FLOW_STEP_IDS[1]);
    expect(stepNeighbors(last).next).toBeUndefined();
    expect(stepNeighbors(last).index).toBe(FLOW_STEP_IDS.length - 1);
  });
  it("edited text wins; blank English falls back to edited Thai, then system English", () => {
    const d = stepAboutDefault("mo");
    expect(stepAbout("mo", undefined, false).what).toBe(d.th.what);
    const a = stepAbout("mo", { who: "ฝ่ายผลิต คุณเอ" }, true);
    expect(a.who).toBe("ฝ่ายผลิต คุณเอ");
    expect(a.edited.who).toBe(true);
    expect(a.what).toBe(d.en.what);
    expect(stepAbout("mo", { who: "ไทย", who_en: "Eng" }, true).who).toBe("Eng");
  });
  it("cleans unknown steps, empty blocks and long text", () => {
    const c = cleanStepAbout({ mo: { what: "  x ".repeat(400), junk: 1 }, nope: { what: "a" }, so: { what: "" }, qt: "bad" });
    expect(Object.keys(c)).toEqual(["mo"]);
    expect(c.mo.what!.length).toBeLessThanOrEqual(600);
  });
  it("scene keeps about and the audit diff lists changed steps", () => {
    const s = cleanFlowSteps({ rules: [], chains: [], about: { mo: { what: "นับใบเปิด" } } });
    expect(s.about?.mo?.what).toBe("นับใบเปิด");
    expect(cleanFlowSteps({ rules: [], chains: [] }).about).toBeUndefined();
    expect(flowStepsDiff(emptyFlowSteps(), s).about).toEqual(["mo"]);
    expect(flowStepsDiff(s, s).about).toBeUndefined();
  });
  it("stepRules picks alerts of the step and chains from/to its document", () => {
    const sc = cleanFlowSteps({ rules: [{ id: "r_aaaa1", step: "mo", title: "x", auto: { when: { key: "mo_opened" }, acts: [{ key: "notify_app" }], status: "live" }, to: { users: [], emails: [] } }], chains: [
      { id: "c_from", title: "", on: true, when: [{ doc: "mo", kind: "create" }], if: { join: "and", items: [] }, then: [{ id: "a1", type: "notify", mode: "auto", channels: ["app"], users: [] }] },
      { id: "c_to", title: "", on: true, when: [{ doc: "so", kind: "create" }], if: { join: "and", items: [] }, then: [{ id: "a1", type: "status", mode: "confirm", doc: "mo", status: "done" }] },
      { id: "c_other", title: "", on: true, when: [{ doc: "qt", kind: "create" }], if: { join: "and", items: [] }, then: [{ id: "a1", type: "notify", mode: "auto", channels: ["app"], users: [] }] },
    ] });
    const r = stepRules(sc, "mo");
    expect(r.alerts.map((x) => x.id)).toEqual(["r_aaaa1"]);
    expect(r.chains.map((x) => x.id).sort()).toEqual(["c_from", "c_to"]);
    expect(stepRules(sc, "qc").alerts).toEqual([]);
  });
});
