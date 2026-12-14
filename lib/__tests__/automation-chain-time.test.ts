import { describe, expect, it } from "vitest";
import {
  CHAIN_TEMPLATES, cleanChains, chainProblems, inWorkHours, nextWorkStart, settableFields, startLabels, templatesFor, timeLabel, type ChainRule,
} from "@/lib/automation-chain";
import { EV_DOC_KEYS } from "@/lib/doc-events";
import { AS_USER_FNS } from "@/lib/rpc-as-user";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const base = { id: "c_time1", title: "", on: true, if: { join: "and", items: [] } };
/** เวลาไทย (UTC+7) → ms */
const bkk = (iso: string) => Date.parse(`${iso}+07:00`);

describe("automation-chain · เวลา/รอ/ข้อจำกัด/ตั้งค่าช่อง", () => {
  it("กฎที่เริ่มจากเวลาอย่างเดียว (ไม่มี when) ผ่านตัวล้าง", () => {
    const [r] = cleanChains([{ ...base, when: [], time: { kind: "idle", doc: "mo", days: 3 }, then: [{ id: "a1", type: "task", mode: "auto", title: "x", due_days: 1 }] }]);
    expect(r?.time).toEqual({ kind: "idle", doc: "mo", days: 3 });
    expect(timeLabel(r!.time!)).toContain("3");
    expect(startLabels(r!).length).toBe(1);
  });
  it("ไม่มีทั้ง when และ time = ทิ้ง · เวลาแปลก ๆ กลับเป็น 08:00", () => {
    expect(cleanChains([{ ...base, when: [], then: [{ id: "a1", type: "note", mode: "auto", text: "x" }] }])).toEqual([]);
    const [r] = cleanChains([{ ...base, when: [{ doc: "mo", kind: "status", to: "done" }], time: { kind: "daily", doc: "mo", at: "25:99" }, then: [{ id: "a1", type: "note", mode: "auto", text: "x" }] }]);
    expect(r?.time).toEqual({ kind: "daily", doc: "mo", at: "08:00" });
  });
  it("รอก่อน ถูกจำกัดไม่เกิน 14 วัน · ข้อจำกัดเก็บแค่ค่าที่รู้จัก", () => {
    const [r] = cleanChains([{ ...base, when: [{ doc: "mo", kind: "status", to: "done" }], wait: { minutes: 999999, cancel_if_changed: true }, limits: { once: true, work_hours: true, junk: 1 }, then: [{ id: "a1", type: "note", mode: "auto", text: "x" }] }]);
    expect(r!.wait!.minutes).toBe(14 * 24 * 60);
    expect(r!.limits).toEqual({ once: true, work_hours: true });
  });
  it("ตั้งค่าช่อง: ช่องที่ไม่ใช่คน/วันที่ = ขึ้นปัญหา (เปิดกฎไม่ได้) · วันถูกจำกัด", () => {
    const f = settableFields("mo");
    expect(f.every(([, x]) => x.type === "user" || x.type === "date")).toBe(true);
    const date = f.find(([, x]) => x.type === "date")?.[0];
    if (!date) return;
    const [r] = cleanChains([{ ...base, when: [{ doc: "mo", kind: "status", to: "done" }], then: [{ id: "a1", type: "field", mode: "auto", sets: [{ col: date, days: 9999 }, { col: "grand_total", days: 1 }] }] }]);
    const a = r!.then[0];
    expect(a.type).toBe("field");
    if (a.type === "field") expect(a.sets[0]).toEqual({ col: date, days: 365 });
    expect(chainProblems(r!).join(" ")).toContain("ไม่มีช่องนี้");
    const [ok] = cleanChains([{ ...base, when: [{ doc: "mo", kind: "status", to: "done" }], then: [{ id: "a1", type: "field", mode: "auto", sets: [{ col: date, days: 2 }] }] }]);
    expect(chainProblems(ok!)).toEqual([]);
  });
  it("เวลาทำงาน จ.-ส. 08-18 เวลาไทย", () => {
    expect(inWorkHours(bkk("2026-12-14T09:00:00"))).toBe(true);   // จันทร์
    expect(inWorkHours(bkk("2026-12-14T19:00:00"))).toBe(false);
    expect(inWorkHours(bkk("2026-12-13T10:00:00"))).toBe(false);  // อาทิตย์
    expect(nextWorkStart(bkk("2026-12-13T10:00:00"))).toBe(bkk("2026-12-14T08:00:00"));
    expect(nextWorkStart(bkk("2026-12-14T19:00:00"))).toBe(bkk("2026-12-15T08:00:00"));
  });
  it("แบบสำเร็จทุกตัว สร้างกฎที่ผ่านตัวล้างและไม่มีปัญหา", () => {
    for (const d of EV_DOC_KEYS) for (const x of templatesFor(d)) {
      const m = x.make(d);
      const [r] = cleanChains([{ ...base, ...m } as ChainRule]);
      expect(r, `${x.id}@${d}`).toBeTruthy();
      expect(chainProblems(r!), `${x.id}@${d}`).toEqual([]);
    }
    expect(CHAIN_TEMPLATES.length).toBeGreaterThan(4);
  });
  it("เปิดใบส่งของร่าง: ใช้ได้กับใบขาย/ใบสั่งขาย/ใบเสนอราคา/ใบสั่งผลิต · เอกสารอื่นขึ้นปัญหา · ชนิดแปลกถูกทิ้ง", () => {
    const mk = (doc: string, make = "dn") => cleanChains([{ ...base, when: [{ doc, kind: "status", to: "done" }], then: [{ id: "a1", type: "draft", mode: "confirm", make }] }])[0];
    expect(mk("mo")!.then[0]).toEqual({ id: "a1", type: "draft", mode: "confirm", make: "dn" });
    expect(chainProblems(mk("mo")!)).toEqual([]);
    expect(chainProblems(mk("po")!).join(" ")).toContain("หาใบขายไม่ได้");
    expect(mk("mo", "gr")).toBeUndefined();
  });
  it("สร้างใบส่งของในนามผู้ใช้ได้ทั้งในโค้ดและฐานข้อมูล", () => {
    expect((AS_USER_FNS as readonly string[]).includes("erp_playground_delivery_note_create")).toBe(true);
    const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/202702142100_rpc_as_user_dn_create.sql"), "utf8");
    for (const fn of AS_USER_FNS) expect(sql, fn).toContain(`when '${fn}'`);
  });
});
