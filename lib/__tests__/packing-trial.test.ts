import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildTrialSamples, createTrialState, findTrialSample, resetTrialState, trialHandle, trialLabels, trialPackedCount, trialSummary, withTrialPacked,
  TRIAL_FLAG_KEY, TRIAL_WRONG_CODE, isTrialId, type TrialItem, type TrialReply, type TrialState,
} from "@/lib/packing-trial";
import { parsePackCommand } from "@/lib/packing";

const NOW = Date.UTC(2026, 11, 16, 5, 0, 0);
const item = (n: number): TrialItem => ({ id: `real-${n}`, name: `สินค้าจริง ${n}`, shop_code: `LM-${n}`, sku_code: `LM-${n}`, color: null, qty: 3, image_key: null, matched: true, level: "sku", box: null, codes: [`LM-${n}`] });
const boxes = [{ name: "B1", width_cm: 10, length_cm: 10, height_cm: 10 }];

function setup(): TrialState {
  return createTrialState({ id: "u1", name: "Ai Test" }, buildTrialSamples([item(1), item(2), item(3)], boxes, NOW));
}
const call = (s: TrialState, method: string, url: string, body?: Record<string, unknown>, now = NOW): TrialReply => {
  const u = new URL(url, "http://x");
  return trialHandle(s, { method, path: u.pathname, params: u.searchParams, body: body ?? null }, now);
};
const json = (r: TrialReply) => { if (r.kind !== "reply") throw new Error("expected reply"); return r.json as Record<string, any>; };

describe("ออเดอร์ตัวอย่าง", () => {
  it("มีครบ 6 แบบ ทุกแบบเป็น id จำลอง และใช้สินค้าจริงที่ยืมมา", () => {
    const s = setup();
    expect(s.samples.map((d) => d.trial_kind)).toEqual(["normal", "block", "special", "multi", "wrong", "nobox"]);
    expect(s.samples.every((d) => isTrialId(d.order.id))).toBe(true);
    expect(s.samples[0].items[0].codes).toEqual(["LM-1"]);
    expect(s.samples[0].items[0].qty).toBe(1);               // ยืมมาแค่ 1 ชิ้น ไม่ใช่จำนวนในออเดอร์จริง
    expect(s.samples[3].items.reduce((n, i) => n + i.qty, 0)).toBe(4);
  });
  it("ห้ามแพ็ค = ด่านบล็อก · งานพิเศษมีสลักชื่อ · ยังไม่ได้ตั้งกล่อง = ไม่มีกล่อง", () => {
    const s = setup();
    expect(s.samples[1].gate.level).toBe("block");
    expect(s.samples[2].instructions?.[0].engrave).toBe(true);
    expect(s.samples[5].missing_box).toBe(true);
    expect(s.samples[5].box).toBeNull();
    expect(s.samples[5].items.every((i) => i.box === null)).toBe(true);
  });
  it("คิวว่าง = ใช้สินค้าจำลอง ยังซ้อมได้", () => {
    const samples = buildTrialSamples([], [], NOW);
    expect(samples).toHaveLength(6);
    expect(samples[0].items[0].codes[0]).toMatch(/^TRIAL-SKU-/);
  });
  it("รหัสตัวอย่างไม่ใช่การ์ดคำสั่ง (ไม่ขึ้นต้น *PK-)", () => {
    const s = setup();
    for (const d of s.samples) expect(parsePackCommand(d.order.tracking_no!)).toBeNull();
    expect(parsePackCommand(TRIAL_WRONG_CODE)).toBeNull();
  });
  it("หาออเดอร์ตัวอย่างจากรหัสที่ยิง (ตัวเล็กก็เจอ) และจาก id", () => {
    const s = setup();
    expect(findTrialSample(s, { code: "trial-0003" })?.trial_kind).toBe("special");
    expect(findTrialSample(s, { orderId: s.samples[0].order.id })?.trial_kind).toBe("normal");
    expect(findTrialSample(s, { code: "SPX123" })).toBeNull();
  });
  it("ใบปะหน้าตัวอย่างมีบาร์โค้ดสินค้า", () => {
    const l = trialLabels(setup().samples);
    expect(l[0]).toMatchObject({ code: "TRIAL-0001", items: [{ code: "LM-1", qty: 1 }] });
  });
});

describe("ด่านเดียว: คำขอเขียนไม่หลุดไปของจริง", () => {
  it("แพ็คครบวง: เริ่ม → รับทราบ → จบ → แท็บแพ็คแล้วเพิ่ม", () => {
    const s = setup();
    const start = call(s, "POST", "/api/packing", { action: "start", order_id: s.samples[2].order.id, station: "A" });
    const sid = json(start).session.id as string;
    expect(isTrialId(sid)).toBe(true);
    expect(json(call(s, "POST", "/api/packing", { action: "ack", session_id: sid, method: "card" })).ok).toBe(true);
    expect(json(call(s, "POST", "/api/packing", { action: "finish", session_id: sid, status: "done", box_used: "B1", checks: { wrong_scans: ["X", "Y"], over_scans: 1 }, clip: { store: "local" } }, NOW + 75_000)).ok).toBe(true);
    expect(trialPackedCount(s)).toBe(1);
    const today = json(call(s, "GET", "/api/packing?today=1"));
    expect(today.sessions).toHaveLength(1);
    expect(today.sessions[0]).toMatchObject({ status: "done", duration_sec: 75, has_clip: true, can_edit: true });
    const sum = trialSummary(s);
    expect(sum).toMatchObject({ orders: 1, done: 1, wrongScans: 2, overScans: 1, avgSec: 75, acks: 1 });
  });
  it("จบซ้ำไม่ได้ · มีปัญหา · ย้อนกลับ (voided) · แก้บันทึก", () => {
    const s = setup();
    const sid = json(call(s, "POST", "/api/packing", { action: "start", order_id: s.samples[0].order.id })).session.id;
    call(s, "POST", "/api/packing", { action: "finish", session_id: sid, status: "problem", problem: "missing" });
    expect(call(s, "POST", "/api/packing", { action: "finish", session_id: sid, status: "done" })).toMatchObject({ status: 409 });
    expect(json(call(s, "POST", "/api/packing", { action: "edit", session_id: sid, status: "done", box_used: "B1" })).ok).toBe(true);
    expect(s.sessions[0]).toMatchObject({ status: "done", problem: null, box_used: "B1" });
    expect(json(call(s, "POST", "/api/packing", { action: "reopen", session_id: sid })).order_id).toBe(s.samples[0].order.id);
    expect(trialPackedCount(s)).toBe(0);
  });
  it("แพ็คแล้วในโหมดซ้อม → ยิงซ้ำขึ้น 'แพ็คไปแล้ว' และหายจากคิว", () => {
    const s = setup();
    const o = s.samples[0];
    const sid = json(call(s, "POST", "/api/packing", { action: "start", order_id: o.order.id })).session.id;
    call(s, "POST", "/api/packing", { action: "finish", session_id: sid, status: "done" });
    const again = json(call(s, "GET", "/api/packing?code=TRIAL-0001"));
    expect(again.gate.level).toBe("warn");
    expect(again.order.packed_at).toBeTruthy();
    const q = call(s, "GET", "/api/packing?queue=1");
    expect(q.kind).toBe("pass");
    if (q.kind === "pass") {
      const out = q.after!({ queue: [{ id: "real-a" }] }, 200);
      const ids = (out.queue as { id: string }[]).map((r) => r.id);
      expect(ids).not.toContain(o.order.id);
      expect(ids[ids.length - 1]).toBe("real-a");
      expect(ids).toHaveLength(6);
    }
  });
  it("ออเดอร์จริง: อ่านของจริงได้ (pass) แต่ 'แพ็คแล้ว' ที่ซ้อมไปไม่ลงของจริง", () => {
    const s = setup();
    const r = call(s, "GET", "/api/packing?code=SPX123");
    expect(r.kind).toBe("pass");
    const sid = json(call(s, "POST", "/api/packing", { action: "start", order_id: "real-uuid-1", scanned_code: "SPX123" })).session.id;
    call(s, "POST", "/api/packing", { action: "finish", session_id: sid, status: "done" });
    if (r.kind === "pass") {
      const real = { order: { id: "real-uuid-1", status: "ready", packed_at: null, packed_by_name: null }, gate: { level: "ok", reasons: [] } };
      const out = r.after!(real as unknown as Record<string, unknown>, 200) as any;
      expect(out.gate.level).toBe("warn");
      expect(out.order.packed_by_name).toBe("Ai Test");
    }
  });
  it("ของเสีย: สร้าง · เลือกทางไปต่อ · ย้อนกลับ — อยู่ในหน่วยความจำ", () => {
    const s = setup();
    const o = s.samples[0];
    const c = json(call(s, "POST", "/api/packing/defects", { action: "create", sku: "LM-1", qty: 1, defect_code: "D01", found_at: "packing", platform_order_id: o.order.id })).case;
    expect(c.case_no).toMatch(/^TRIAL-D/);
    expect(json(call(s, "GET", `/api/packing/defects?order_id=${o.order.id}`)).cases).toHaveLength(1);
    expect(json(call(s, "GET", "/api/packing/defects?stats=1")).stats.open).toBe(1);
    expect(json(call(s, "POST", "/api/packing/defects", { action: "order_action", id: c.id, order_action: "replace" })).case.order_action).toBe("replace");
    call(s, "POST", "/api/packing/defects", { action: "delete", id: c.id });
    expect(json(call(s, "GET", "/api/packing/defects?stats=1")).stats.open).toBe(0);
    expect(call(s, "GET", "/api/packing/defects?codes=1").kind).toBe("pass");   // รายการรหัส D… อ่านของจริง
  });
  it("งานด่วน: รับทราบแค่ในหน้านี้ — กรองออกจากผลจริง", () => {
    const s = setup();
    call(s, "POST", "/api/packing/urgent", { action: "ack", ids: ["o1"] });
    const r = call(s, "GET", "/api/packing/urgent");
    if (r.kind !== "pass") throw new Error("pass");
    expect((r.after!({ orders: [{ id: "o1" }, { id: "o2" }] }, 200).orders as { id: string }[]).map((o) => o.id)).toEqual(["o2"]);
    call(s, "POST", "/api/packing/urgent", { action: "unack", ids: ["o1"] });
    expect(s.urgentAcks).toEqual([]);
  });
  it("ทุกการเขียนที่ไม่รู้จักถูกกัน (ตั้งค่า เสียง บรรจุภัณฑ์ นัดส่ง) — ไม่มีอันไหนเป็น pass", () => {
    const s = setup();
    const writes: [string, string, Record<string, unknown>?][] = [
      ["PUT", "/api/packing/config"], ["PUT", "/api/packing/sounds"], ["POST", "/api/packing/packaging", { action: "save" }], ["POST", "/api/platform-orders/arrange", { ids: ["x"] }],
      ["PUT", "/api/packing/urgent"], ["POST", "/api/packing/defects", { action: "decide", id: "x" }], ["POST", "/api/packing", { action: "nuke" }], ["DELETE", "/api/packing"], ["PATCH", "/api/anything"],
    ];
    for (const [m, u, b] of writes) {
      const r = call(s, m, u, b);
      expect(r.kind).toBe("reply");
      if (r.kind === "reply") expect(r.status).toBeGreaterThanOrEqual(400);
    }
    expect(trialSummary(s).blocked).toBeGreaterThanOrEqual(7);
  });
  it("เริ่มใหม่ = ล้างผล เก็บออเดอร์ตัวอย่าง", () => {
    const s = setup();
    const sid = json(call(s, "POST", "/api/packing", { action: "start", order_id: s.samples[0].order.id })).session.id;
    call(s, "POST", "/api/packing", { action: "finish", session_id: sid, status: "done" });
    const r = resetTrialState(s);
    expect(r.sessions).toEqual([]);
    expect(r.samples).toHaveLength(6);
  });
  it("withTrialPacked ไม่แตะออเดอร์ที่ยังไม่ได้ซ้อม", () => {
    const s = setup();
    const real = { ...s.samples[0], order: { ...s.samples[0].order, id: "real-2", packed_at: "2026-12-15T01:00:00Z" }, gate: { level: "warn" as const, reasons: ["x"] } };
    expect(withTrialPacked(s, real).gate.reasons).toEqual(["x"]);
  });
});

describe("ธงโหมดทดลองที่ป๊อปงานด่วนอ่าน", () => {
  it("urgent-api ใช้คีย์เดียวกับ lib/packing-trial", () => {
    const src = readFileSync(join(__dirname, "../../components/packing-station/urgent-api.ts"), "utf8");
    expect(src).toContain(`URGENT_TRIAL_FLAG_KEY = "${TRIAL_FLAG_KEY}"`);
  });
  it("สถานีแพ็คไม่เรียก apiFetch ตรง ๆ แล้ว (ทุกทางผ่าน packFetch)", () => {
    const dir = join(__dirname, "../../components/packing-station");
    for (const f of ["index.tsx", "defect-report.tsx", "defects-tab.tsx", "packaging.tsx", "queue.tsx", "scanner-test.tsx", "sound-bank.ts", "summary.tsx", "today-list.tsx", "urgent-settings.tsx", "use-pack-config.ts", "arrange-after-pack.ts"]) {
      expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/\bapiFetch\(/);
    }
  });
});
