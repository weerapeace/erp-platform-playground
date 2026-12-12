import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  CHAIN_DOCS, CHAIN_DOC_KEYS, CHAIN_TARGETS, CHAIN_RPC, BUILTIN_AUTOMATIONS, chainCycle, chainProblems, chainRequests, cleanChains, linked, linkedDocs,
  type ChainRule,
} from "@/lib/automation-chain";
import { cleanFlowSteps, cleanInbox } from "@/lib/flow-steps";
import { AS_USER_FNS } from "@/lib/rpc-as-user";

const R = (p: Partial<ChainRule> = {}): ChainRule => ({ id: "c_test1", title: "", on: true, when: { doc: "mo", status: "done" }, all: true, then: { doc: "so", status: "shipped" }, mode: "confirm", ...p });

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
  it("cleanChains drops bad rules and keeps good ones", () => {
    const out = cleanChains([R(), { ...R({ id: "c_bad1" }), then: { doc: "so", status: "nope" } }, { id: "x" }, R({ id: "c_auto1", mode: "auto", owner: { id: "u1", name: "A" } })]);
    expect(out.map((r) => r.id)).toEqual(["c_test1", "c_auto1"]);
    expect(out[1].owner?.id).toBe("u1");
  });
  it("problems: unlinked docs, auto not allowed, same doc", () => {
    expect(chainProblems(R(), [])).toEqual([]);
    expect(chainProblems(R({ then: { doc: "bn", status: "issued" } }), []).join()).toContain("ไม่ได้ผูกกัน");
    expect(chainProblems(R({ mode: "auto" }), []).join()).toContain("ต้องให้คนยืนยัน");
    expect(chainProblems(R({ when: { doc: "bn", status: "paid" }, then: { doc: "iv", status: "completed" }, mode: "auto" }), [])).toEqual([]);
  });
  it("cycle detection", () => {
    const a = R({ id: "c_a1", when: { doc: "bn", status: "paid" }, then: { doc: "iv", status: "completed" } });
    const b = R({ id: "c_b1", when: { doc: "iv", status: "completed" }, then: { doc: "bn", status: "paid" } });
    expect(chainCycle([a])).toBeNull();
    expect(chainCycle([a, b])).not.toBeNull();
    expect(chainCycle([a, { ...b, on: false }])).toBeNull();
    expect(chainProblems(b, [a]).join()).toContain("วน");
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
    expect(cleanFlowSteps({ rules: [] }).chains).toEqual([]);
    const card = { id: "k1", rule_id: "c_test1", rule: "x", step: "auto", type: "so", source: { kind: "so", id: "s1", no: "SO1" }, title: "t", link: "/sales/orders", created_at: new Date().toISOString(), state: "open", chain: { doc: "so", status: "shipped", from: "confirmed" } };
    expect(cleanInbox({ cards: [card] }).cards).toHaveLength(1);
    expect(cleanInbox({ cards: [{ ...card, chain: { doc: "so", status: "bogus", from: "x" } }] }).cards).toHaveLength(0);
  });
  it("built-in list is bilingual", () => {
    for (const b of BUILTIN_AUTOMATIONS) { expect(b.th).toBeTruthy(); expect(b.en).toBeTruthy(); }
  });
});
