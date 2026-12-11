import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FLOW_EDGES, FLOW_NODES } from "@/lib/flow-map";
import { AUTO_TRIGGERS, AUTO_ACTIONS } from "@/lib/flow-automation";
import {
  VILLAGE_HOUSES, VILLAGE_HOUSE_IDS, VILLAGE_JOURNEY, VILLAGE_W, VILLAGE_H, LIVE_TRIGGERS, LIVE_ACTIONS, villageRoads, villageSteps, villageTimeOf,
  birdsFor, cleanVillage, artFor, ruleProblems, ART_STYLES, VILLAGE_TIMES,
} from "@/lib/flow-village";
import { villageArtPrompt, villageRelightPrompt, ART_FORBIDDEN } from "@/lib/flow-village-art";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("หมู่บ้าน — ทะเบียนบ้าน", () => {
  it("ทุกขั้นใน FLOW_JOURNEY มีบ้าน และอยู่ในฉาก · ทางเข้าเริ่มที่ใบงานออกแบบ", () => {
    expect(VILLAGE_JOURNEY[0].node).toBe("ds"); expect(VILLAGE_HOUSE_IDS.slice(0, 3)).toEqual(["ds", "qt", "so"]);
    for (const s of VILLAGE_JOURNEY) for (const e of s.edges) expect(FLOW_EDGES[e], e).toBeTruthy();
    for (const s of VILLAGE_JOURNEY) {
      const h = VILLAGE_HOUSES[s.node];
      expect(h, s.node).toBeTruthy();
      expect(h.x).toBeGreaterThan(0); expect(h.x).toBeLessThan(VILLAGE_W);
      expect(h.y).toBeGreaterThan(0); expect(h.y).toBeLessThan(VILLAGE_H);
    }
    for (const id of VILLAGE_HOUSE_IDS) expect(FLOW_NODES[id], id).toBeTruthy();
  });
  it("ทางเดินต่อบ้านที่มีจริง · เล่นทีละขั้นครบทุกบ้าน", () => {
    for (const r of villageRoads()) { expect(VILLAGE_HOUSES[r.a]).toBeTruthy(); expect(VILLAGE_HOUSES[r.b]).toBeTruthy(); expect(r.d.startsWith("M")).toBe(true); }
    expect(villageSteps().length).toBe(VILLAGE_JOURNEY.length);
    expect(villageSteps()[0].node).toBe("ds");
  });
  it("ช่วงเวลา + นก", () => {
    expect(villageTimeOf(10)).toBe("day"); expect(villageTimeOf(18)).toBe("dusk"); expect(villageTimeOf(23)).toBe("night"); expect(villageTimeOf(3)).toBe("night");
    expect(birdsFor(0, 400).n).toBe(0);
    expect(birdsFor(500, 400).n).toBeGreaterThanOrEqual(birdsFor(3, 400).n);
  });
});

describe("หมู่บ้าน — กฎที่ทำงานจริง", () => {
  it("ตัวกระตุ้นที่ต่อจริงมีอยู่ในทะเบียน และไฟล์เรียก fireFlowRules ด้วย key นั้น", () => {
    const keys = new Set(AUTO_TRIGGERS.map((t) => t.key));
    for (const [k, v] of Object.entries(LIVE_TRIGGERS)) {
      expect(keys.has(k), k).toBe(true);
      for (const f of v.files) { const s = read(f); expect(s, f).toContain("fireFlowRules"); expect(s, f).toContain(`"${k}"`); }
    }
  });
  it("การกระทำที่ทำงานจริงมีอยู่ในทะเบียน", () => {
    const keys = new Set(AUTO_ACTIONS.map((a) => a.key));
    for (const a of LIVE_ACTIONS) expect(keys.has(a), a).toBe(true);
  });
  it("กฎไม่มีผู้รับ = เตือน", () => {
    const p = ruleProblems({ auto: { when: "pr_submitted", acts: ["notify_app"], status: "live" }, to: { users: [], emails: [] } } as never);
    expect(p.length).toBeGreaterThan(0);
  });
});

describe("หมู่บ้าน — cleanVillage", () => {
  it("ทิ้งข้อมูลเสีย · ลิงก์ชี้บ้านที่ไม่มี · ถังขยะเกิน 30 วัน", () => {
    const now = Date.parse("2026-12-11T00:00:00Z");
    const s = cleanVillage({
      plans: [
        { id: "p_abc1", name: "ระบบสต็อก", x: 9999, y: 0, status: "weird", links: ["so", "nope_zz", "p_abc1"] },
        { id: "bad id!", name: "x" },
        { id: "p_old1", name: "เก่า", deleted_at: "2026-10-01T00:00:00Z" },
      ],
      rules: [
        { id: "r_0001", house: "pr", title: "แจ้งฝ่ายซื้อ", auto: { when: "pr_submitted", acts: ["notify_app"], status: "live" }, to: { users: [{ id: "u1", name: "A" }], emails: ["A@X.CO", "bad"] } },
        { id: "r_0002", house: "ghost", auto: {} },
      ],
      art: { chosen: "meadow", items: [{ id: "a_0001", style: "meadow", time: "day", key: "flow-map/village/meadow-day-1.webp", at: "2026-12-11T00:00:00Z" }, { id: "a_0002", style: "meadow", time: "day", key: "../evil.png", at: "2026-12-11T00:00:00Z" }] },
    }, now);
    expect(s.plans.map((p) => p.id)).toEqual(["p_abc1"]);
    expect(s.plans[0].status).toBe("plan");
    expect(s.plans[0].links).toEqual(["so"]);
    expect(s.plans[0].x).toBeLessThanOrEqual(VILLAGE_W);
    expect(s.rules.map((r) => r.id)).toEqual(["r_0001"]);
    expect(s.rules[0].to.emails).toEqual(["a@x.co"]);
    expect(s.art.items.length).toBe(1);
    expect(artFor(s, "meadow", "day")?.id).toBe("a_0001");
    expect(artFor(s, "meadow", "night")).toBeNull();
    expect(artFor({ ...s, art: { ...s.art, items: [{ ...s.art.items[0], hidden: true }] } }, "meadow", "day")).toBeNull();
  });
});

describe("หมู่บ้าน — prompt ภาพ", () => {
  it("ไม่มีชื่อสตูดิโอ/ตัวละคร", () => {
    const all = [...ART_STYLES.map(villageArtPrompt), ...VILLAGE_TIMES.filter((t) => t !== "day").map((t) => villageRelightPrompt(t as "dusk" | "night"))].join("\n").toLowerCase();
    for (const w of ART_FORBIDDEN) expect(all.includes(w), w).toBe(false);
  });
  it("ลงทะเบียนบริการเสียเงินแล้ว", () => {
    expect(read("lib/paid-services.ts")).toContain("ai.flow_village_art");
  });
});
