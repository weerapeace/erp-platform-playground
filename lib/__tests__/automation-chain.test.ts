import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  CHAIN_DOCS, CHAIN_DOC_KEYS, CHAIN_TARGETS, CHAIN_RPC, BUILTIN_AUTOMATIONS, chainCycle, chainLoop, chainProblems, chainRequests, cleanChains, linked, linkedDocs,
  evalIf, chainLabel, sibKey, type ChainRule, type ChainAction,
} from "@/lib/automation-chain";
import { cleanFlowSteps, cleanInbox } from "@/lib/flow-steps";
import { AS_USER_FNS } from "@/lib/rpc-as-user";

const ST = (doc: "qt" | "so" | "iv" | "mo" | "dn" | "bn", status: string, mode: "confirm" | "auto" = "confirm"): ChainAction => ({ id: "a1", type: "status", mode, doc, status });
const R = (p: Partial<ChainRule> = {}): ChainRule => ({ id: "c_test1", title: "", on: true, when: [{ doc: "mo", kind: "status", to: "done" }], if: { join: "and", items: [] }, then: [ST("so", "shipped")], ...p });
/** กฎแบบเดิม (ก่อน 2026-12-13) */
const OLD = (p: Record<string, unknown> = {}) => ({ id: "c_old1", title: "", on: true, when: { doc: "mo", status: "done" }, all: true, then: { doc: "so", status: "shipped" }, mode: "confirm", ...p });

describe("automation-chain", () => {
  it("every target status exists in its document", () => {
    for (const d of CHAIN_DOC_KEYS) for (const [s, tg] of Object.entries(CHAIN_TARGETS[d])) {
      expect(CHAIN_DOCS[d].statuses[s], `${d}.${s}`).toBeTruthy();
      for (const f of tg.from) expect(CHAIN_DOCS[d].statuses[f], `${d}.${s} from ${f}`).toBeTruthy();
    }
  });
  it("auto targets always have a DB gate allowed for erp_rpc_as_user", () => {
    for (const d of CHAIN_DOC_KEYS) for (const tg of Object.values(CHAIN_TARGETS[d])) if (tg.auto) {
      expect(CHAIN_RPC[d], d).toBeTruthy();
      expect((AS_USER_FNS as readonly string[]).includes(CHAIN_RPC[d]!)).toBe(true);
    }
  });
  it("migration whitelists the same gates", () => {
    const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/202702120900_automation_status_events.sql"), "utf8");
    for (const fn of Object.values(CHAIN_RPC)) expect(sql).toContain(`when '${fn}'`);
    for (const d of CHAIN_DOC_KEYS) expect(sql).toContain(`erp_log_status_event('${d}')`);
  });
  it("links are symmetric", () => {
    expect(linked("mo", "so")).toBe(true);
    expect(linked("so", "mo")).toBe(true);
    expect(linked("mo", "bn")).toBe(false);
    expect(linkedDocs("iv").sort()).toEqual(["bn", "dn", "qt", "so"]);
  });
  it("old rules convert to the new shape with a reason", () => {
    const [r] = cleanChains([OLD({ owner: { id: "u1", name: "A" } })]);
    expect(r.when).toEqual([{ doc: "mo", kind: "status", to: "done" }]);
    expect(r.if).toEqual({ join: "and", items: [{ type: "siblings", via: "so", status: "done" }] });
    expect(r.then).toEqual([{ id: "a1", type: "status", mode: "confirm", doc: "so", status: "shipped" }]);
    expect(r.converted).toContain("แบบเดิม");
    expect(r.owner?.id).toBe("u1");
    expect(cleanChains([OLD({ all: false, mode: "auto" })])[0].if.items).toEqual([]);
    expect(cleanChains([OLD({ then: { doc: "so", status: "nope" } })])).toEqual([]);
  });
  it("cleanChains keeps many events/conditions/actions and drops bad ones", () => {
    const out = cleanChains([
      R({ when: [{ doc: "mo", kind: "status", to: "done" }, { doc: "mo", kind: "overdue" }, { doc: "zz" as never, kind: "create" }],
        if: { join: "or", items: [{ type: "field", col: "qty", op: "gt", value: "10" }, { type: "field", rel: "so", col: "grand_total", op: "gt", value: "30000" }, { type: "field", col: "x", op: "bogus" as never }] },
        then: [ST("so", "shipped"), { id: "a1", type: "task", mode: "auto", title: "เช็ก {เลขที่}", due_days: 2 }, { id: "n1", type: "note", mode: "confirm", text: "x" }, { type: "nope" } as never] }),
      R({ id: "c_empty1", then: [] }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].when).toHaveLength(2);
    expect(out[0].if.join).toBe("or");
    expect(out[0].if.items).toHaveLength(2);
    expect(out[0].then.map((a) => a.type)).toEqual(["status", "task", "note"]);
    expect(new Set(out[0].then.map((a) => a.id)).size).toBe(3);
  });
  it("problems: unlinked docs, auto not allowed, notes need a comment place", () => {
    expect(chainProblems(R(), [])).toEqual([]);
    expect(chainProblems(R({ then: [ST("bn", "issued")] })).join()).toContain("ไม่ได้ผูกกัน");
    expect(chainProblems(R({ then: [ST("so", "shipped", "auto")] })).join()).toContain("ต้องให้คนยืนยัน");
    expect(chainProblems(R({ when: [{ doc: "bn", kind: "status", to: "paid" }], then: [ST("iv", "completed", "auto")] }))).toEqual([]);
    expect(chainProblems(R({ then: [{ id: "n1", type: "note", mode: "auto", text: "x" }] })).join()).toContain("ช่องความเห็น");
    expect(chainProblems(R({ when: [{ doc: "task", kind: "create" }], then: [{ id: "n1", type: "note", mode: "auto", text: "x" }] }))).toEqual([]);
    expect(chainProblems(R({ then: [{ id: "t1", type: "notify", mode: "auto", channels: ["app"], users: [] }] })).join()).toContain("คนรับ");
    expect(chainProblems(R({ if: { join: "and", items: [{ type: "field", rel: "bn", col: "grand_total", op: "gt", value: "1" }] } })).join()).toContain("ไม่ได้ผูก");
  });
  it("loop detection (warning) across rules, incl. any-status and comments", () => {
    const a = R({ id: "c_a1", when: [{ doc: "bn", kind: "status", to: "paid" }], then: [ST("iv", "completed")] });
    const b = R({ id: "c_b1", when: [{ doc: "iv", kind: "status", to: "completed" }], then: [ST("bn", "paid")] });
    expect(chainCycle([a])).toBeNull();
    expect(chainLoop([a, b]).map((r) => r.id).sort()).toEqual(["c_a1", "c_b1"]);
    expect(chainCycle([a, { ...b, on: false }])).toBeNull();
    const any = R({ id: "c_c1", when: [{ doc: "iv", kind: "status" }], then: [ST("bn", "paid")] });
    expect(chainCycle([a, any])).not.toBeNull();
    const self = R({ id: "c_d1", when: [{ doc: "task", kind: "comment" }], then: [{ id: "n1", type: "note", mode: "auto", text: "x" }] });
    expect(chainLoop([self]).map((r) => r.id)).toEqual(["c_d1"]);
    const mk = R({ id: "c_e1", when: [{ doc: "task", kind: "create" }], then: [{ id: "t1", type: "task", mode: "auto", title: "x", due_days: 0 }] });
    expect(chainCycle([mk])).not.toBeNull();
  });
  it("evalIf: and/or, related docs (any), siblings, which ones failed", () => {
    const iff = { join: "and" as const, items: [
      { type: "field" as const, col: "qty", op: "gt" as const, value: "10" },
      { type: "field" as const, rel: "so" as const, col: "grand_total", op: "gt" as const, value: "30000" },
      { type: "siblings" as const, via: "so" as const, status: "done" },
    ] };
    const d = { row: { qty: 20 }, rel: { so: [{ grand_total: 100 }, { grand_total: 50000 }] }, sib: { [sibKey("so", "done")]: true } };
    expect(evalIf(iff, d)).toEqual({ pass: true, failed: [] });
    expect(evalIf(iff, { ...d, row: { qty: 2 }, sib: {} })).toEqual({ pass: false, failed: [0, 2] });
    expect(evalIf({ ...iff, join: "or" }, { ...d, row: { qty: 2 }, sib: {} }).pass).toBe(true);
    expect(evalIf({ join: "and", items: [] }, d).pass).toBe(true);
  });
  it("labels are bilingual", () => {
    const r = R({ when: [{ doc: "mo", kind: "status", to: "done" }, { doc: "mo", kind: "create" }] });
    expect(chainLabel(r)).toContain("ใบสั่งผลิต");
    expect(chainLabel(r, (_a, b) => b)).toContain("Production order");
  });
  it("chainRequests go through existing gates", () => {
    expect(chainRequests("bn", "paid", ["x"])).toEqual([{ url: "/api/billing-notes/x/transition", method: "POST", body: { action: "pay" } }]);
    expect(chainRequests("mo", "done", ["a", "b"])).toEqual([{ url: "/api/mo/bulk-status", method: "POST", body: { ids: ["a", "b"], action: "close" } }]);
    expect(chainRequests("so", "shipped", ["s"])[0]).toEqual({ url: "/api/so-orders/s", method: "PATCH", body: { action: "ship" } });
    for (const q of [...chainRequests("qt", "sent", ["1"]), ...chainRequests("iv", "ready", ["1"]), ...chainRequests("dn", "delivered", ["1"])]) {
      const p = resolve(__dirname, "../..", "app" + q.url.replace("/1/", "/[id]/") + "/route.ts");
      expect(existsSync(p), p).toBe(true);
    }
  });
  it("scene keeps chains; inbox accepts chain cards", () => {
    expect(cleanFlowSteps({ rules: [], chains: [R()] }).chains).toHaveLength(1);
    expect(cleanFlowSteps({ rules: [], chains: [OLD()] }).chains[0].then[0].type).toBe("status");
    expect(cleanFlowSteps({ rules: [] }).chains).toEqual([]);
    const card = { id: "k1", rule_id: "c_test1", rule: "x", step: "auto", type: "so", source: { kind: "so", id: "s1", no: "SO1" }, title: "t", link: "/sales/orders", created_at: new Date().toISOString(), state: "open", chain: { doc: "so", status: "shipped", from: "confirmed" } };
    expect(cleanInbox({ cards: [card] }).cards).toHaveLength(1);
    expect(cleanInbox({ cards: [{ ...card, chain: { doc: "so", status: "bogus", from: "x" } }] }).cards).toHaveLength(0);
    const { chain: _c, ...plain } = card; void _c;
    expect(cleanInbox({ cards: [{ ...plain, cact: { act: "a1", act_type: "task", doc: "mo", label: "x" } }] }).cards).toHaveLength(1);
    expect(cleanInbox({ cards: [{ ...plain, cact: { act: "a1", act_type: "bogus", doc: "mo", label: "x" } }] }).cards).toHaveLength(0);
  });
  it("built-in list is bilingual", () => {
    for (const b of BUILTIN_AUTOMATIONS) { expect(b.th).toBeTruthy(); expect(b.en).toBeTruthy(); }
  });
});
