import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import {
  EV_DOCS, EV_DOC_KEYS, EV_DEPTS, kindsOf, evMatch, evCondsPass, fillTemplate, evContext, defaultTitle, cleanEvSpec, cleanEvConds, cleanEvWho, cleanEvTv, cleanDigest, watchPairs, channelOfAct, EV_CHANNELS, cleanImgSpec, imgSrcsOf } from "@/lib/doc-events";
import { cleanFlowSteps, ruleProblems, LIVE_ACTIONS, isLiveTrigger, DOC_EVENT_TRIGGER, FLOW_STEP_IDS } from "@/lib/flow-steps";
import { AUTO_ACTIONS, AUTO_TRIGGERS } from "@/lib/flow-automation";
import { cleanTvLive, flowForFeed } from "@/lib/tv-dashboard";

const mig = readFileSync("supabase/migrations/202702131000_doc_event_log.sql", "utf8") + readFileSync("supabase/migrations/202702141000_content_post_doc_event.sql", "utf8");

describe("ทะเบียนเหตุการณ์เอกสาร", () => {
  it("ทุกเอกสารมีแผนก · ตาราง · ช่องวันครบกำหนดอยู่ในช่อง", () => {
    for (const k of EV_DOC_KEYS) {
      const d = EV_DOCS[k];
      expect(EV_DEPTS[d.dept], k).toBeTruthy();
      for (const c of d.dueCols) expect(d.fields[c], `${k}.${c}`).toBeTruthy();
      expect(mig, `trigger ${k}`).toContain(d.table);
    }
  });
  it("แนบไฟล์/ความเห็น เฉพาะเอกสารที่มีตัวจดลูก", () => {
    expect(kindsOf("ds")).toContain("attach");
    expect(kindsOf("qt")).not.toContain("attach");
  });
  it("จับคู่เหตุการณ์", () => {
    expect(evMatch({ doc: "qt", kind: "status", to: "accepted" }, { doc: "qt", kind: "status", new_status: "accepted" })).toBe(true);
    expect(evMatch({ doc: "qt", kind: "status", to: "accepted" }, { doc: "qt", kind: "status", new_status: "sent" })).toBe(false);
    expect(evMatch({ doc: "qt", kind: "update", fields: ["notes"] }, { doc: "qt", kind: "update", changed: ["total"] })).toBe(false);
    expect(evMatch({ doc: "qt", kind: "update" }, { doc: "qt", kind: "update", changed: ["total"] })).toBe(true);
  });
  it("เงื่อนไข และ/หรือ", () => {
    const row = { total: 50000, status: "sent" };
    expect(evCondsPass([{ col: "total", op: "gt", value: "30000" }], "and", row)).toBe(true);
    expect(evCondsPass([{ col: "total", op: "gt", value: "90000" }, { col: "status", op: "eq", value: "sent" }], "or", row)).toBe(true);
    expect(evCondsPass([{ col: "total", op: "gt", value: "90000" }, { col: "status", op: "eq", value: "sent" }], "and", row)).toBe(false);
    expect(evCondsPass(undefined, undefined, row)).toBe(true);
  });
  it("แทนตัวแปรในข้อความ · ตัวที่ไม่รู้จักคงไว้", () => {
    const ctx = evContext("qt", { id: "x", status: "accepted" }, { kind: "status", old_status: "sent", new_status: "accepted" }, { link: "L", rule: "R" });
    expect(fillTemplate(defaultTitle({ doc: "qt", kind: "status" }), ctx)).not.toContain("{สถานะใหม่}");
    expect(fillTemplate("{ไม่มี}", ctx)).toBe("{ไม่มี}");
  });
  it("ล้างค่าที่ผิด", () => {
    expect(cleanEvSpec({ doc: "zzz", kind: "create" })).toBeUndefined();
    expect(cleanEvSpec({ doc: "qt", kind: "create" })).toEqual({ doc: "qt", kind: "create" });
    expect(cleanEvConds([{ col: "nope", op: "eq" }], "qt")).toEqual([]);
    expect(cleanEvWho({ rels: ["creator", "bad"] }, "task")?.rels).toEqual(["creator"]);
    expect(cleanEvTv({ secs: 999, tone: "x", sound: false })?.secs).toBeLessThanOrEqual(120);
    expect(cleanDigest(17)).toBe(0);
    expect(cleanDigest(30)).toBe(30);
  });
  it("สถานะ/เกินกำหนด ไม่ต้องจดเพิ่ม · สร้าง/แก้ ต้องจด", () => {
    expect(watchPairs([{ doc: "qt", kind: "status" }, { doc: "so", kind: "overdue" }])).toEqual([]);
    expect(watchPairs([{ doc: "qt", kind: "create" }])).toEqual([{ doc: "qt", kind: "create" }]);
  });
  it("ช่องทางแมปกับการกระทำในทะเบียน", () => {
    const acts = new Set(AUTO_ACTIONS.map((a) => a.key));
    for (const c of Object.values(EV_CHANNELS)) { expect(acts.has(c.act), c.act).toBe(true); expect(LIVE_ACTIONS.has(c.act), c.act).toBe(true); }
    expect(channelOfAct("notify_tv")).toBe("tv");
  });
});

describe("กฎเหตุการณ์เอกสารในก้อนกฎ", () => {
  const base = { id: "11111111-1111-4111-8111-111111111111", step: FIRST_STEP(), title: "x", auto: { when: { key: DOC_EVENT_TRIGGER }, acts: [{ key: "notify_tv" }], status: "live" }, to: { users: [], emails: [] } };
  it("ทริกเกอร์อยู่ในทะเบียน + ใช้ได้จริง", () => {
    expect(AUTO_TRIGGERS.some((x) => x.key === DOC_EVENT_TRIGGER)).toBe(true);
    expect(isLiveTrigger(DOC_EVENT_TRIGGER)).toBe(true);
  });
  it("บันทึกแล้วช่องใหม่ไม่หาย", () => {
    const r = cleanFlowSteps({ rules: [{ ...base, ev: { doc: "task", kind: "create" }, tv: { secs: 12, tone: "warn", sound: true }, digest: 30, msg: { tv: "hi" }, who: { rels: ["creator"] }, xconds: [{ col: "progress_percent", op: "gt", value: "1" }], discord: { channel_id: "123456789012", channel_name: "a" } }] }).rules[0];
    expect(r.ev).toEqual({ doc: "task", kind: "create" });
    expect(r.tv?.tone).toBe("warn");
    expect(r.digest).toBe(30);
    expect(r.msg?.tv).toBe("hi");
    expect(r.who?.rels).toEqual(["creator"]);
    expect(r.xconds?.length).toBe(1);
    expect(r.discord?.channel_id).toBe("123456789012");
  });
  it("ไม่มีเหตุการณ์ = เตือน", () => {
    expect(ruleProblems(base as never).length).toBeGreaterThan(0);
    expect(ruleProblems({ ...base, ev: { doc: "qt", kind: "create" } } as never)).toEqual([]);
  });
});

describe("ทีวี: แจ้งเตือนจากกฎ", () => {
  it("ล้างค่า + กรองตามจอ + เก่าไม่เด้ง", () => {
    const now = new Date("2026-12-13T10:00:00Z");
    const live = cleanTvLive({ announce: null, soundTest: null, flow: [
      { id: "a", title: "A", text: "", tone: "bad", sound: true, secs: 10, at: "2026-12-13T09:59:00Z" },
      { id: "b", title: "B", text: "", tone: "info", sound: true, secs: 10, devices: ["d2"], at: "2026-12-13T09:59:00Z" },
      { id: "c", title: "C", text: "", tone: "info", sound: true, secs: 10, at: "2026-12-13T08:00:00Z" },
      { id: "", title: "bad" },
    ] });
    expect(live.flow?.length).toBe(3);
    expect(flowForFeed(live.flow, "d1", now).map((x) => x.id)).toEqual(["a"]);
    expect(flowForFeed(live.flow, "d2", now).map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("รูปจากเอกสาร (รอบ 3)", () => {
  it("ค่าแปลก = ค่าปลอดภัย · หลายรูป 2-4 · แหล่งที่ใบไม่มี = ตัดทิ้ง", () => {
    expect(cleanImgSpec(null)).toBeUndefined();
    const g = cleanImgSpec({ mode: "gallery", max: 9, src: ["attach", "zzz", "attach"], chs: ["discord", "fax"] }, "pr")!;
    expect(g).toEqual({ mode: "gallery", src: ["attach"], max: 4, round: true, chs: ["discord"] });
    expect(cleanImgSpec({ mode: "big", max: 3 }, "pr")!.max).toBe(1);
    expect(cleanImgSpec({ src: ["product"] }, "pr")!.src).toEqual(["cover"]);
    expect(imgSrcsOf("mo")).toEqual(["cover", "product", "attach"]);
  });
});

function FIRST_STEP() { return FLOW_STEP_IDS[0]; }

describe("task message fields (2026-12-14)", () => {
  it("task type: code for conditions, name for messages; priority shows a label", async () => {
    const { evContext: ctxOf, varsOf: vOf } = await import("@/lib/doc-events");
    const keys = vOf("task").map((v) => v.key);
    expect(keys).toContain("ประเภทงาน");
    expect(keys).not.toContain("ประเภทงาน (รหัส)");
    expect(keys).toContain("แบรนด์");
    const ctx = ctxOf("task", { id: "x", task_type: "opt_1", priority: "high", platforms: ["shopee", "lazada"] }, { kind: "create" }, { link: "L", rule: "R", refs: { task_type: "เพิ่มสี" } });
    expect(ctx["ประเภทงาน"]).toBe("เพิ่มสี");
    expect(ctx["ประเภทงาน (รหัส)"]).toBe("opt_1");
    expect(ctx["ความด่วน"]).toBe("ด่วน");
    expect(ctx["ช่องทาง"]).toBe("shopee, lazada");
    const raw = ctxOf("task", { id: "x", task_type: "opt_1" }, { kind: "create" }, { link: "L", rule: "R" });
    expect(raw["ประเภทงาน"]).toBe("opt_1");
  });
});
