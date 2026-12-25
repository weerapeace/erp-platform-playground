import { describe, expect, it } from "vitest";
import { packSpecialItems, parsePackCommand, type SpecialInstruction } from "@/lib/packing";
import { cleanSpecialState, emptySpecialState, insMarkKey, instructionMoves, markKeys, mergeSpecialStates, specialJobs, specialLeft, specialTodo, specialUntickable, type SpecialState } from "@/lib/packing-special";
import { cleanPackClipConfig } from "@/lib/packing-config";
import { buildTrialSamples, createTrialState, trialHandle } from "@/lib/packing-trial";

const T1 = "2026-12-25T01:00:00.000Z", T2 = "2026-12-25T02:00:00.000Z", T3 = "2026-12-25T03:00:00.000Z";
const ins = (p: Partial<SpecialInstruction> = {}): SpecialInstruction => ({ id: "a1", commands: ["ห่อ"], engrave: true, engrave_text: "folk♥", engrave_type: "ฟอยทอง", engrave_position: "มุมขวา", status: "todo", ...p });
const st = (marks: SpecialState["marks"], unlock: SpecialState["unlock"] = null): SpecialState => ({ marks, unlock });

describe("🔒 ล็อกแพ็คจนกว่างานพิเศษเสร็จ", () => {
  it("เคสจริง 261225RHHHNFEB: สลัก + ห่อ ยังไม่ทำ = ติดล็อก 2 งาน", () => {
    expect(specialLeft(packSpecialItems([ins()]), emptySpecialState()).map((i) => i.label)).toEqual(["สลักชื่อ", "ห่อ"]);
  });
  it("ติ๊กทีละงาน · ครบแล้วคำสั่งเป็นเสร็จ · เลิกติ๊ก = กลับยังไม่ทำ", () => {
    const items = packSpecialItems([ins()]);
    const one = st(markKeys(items[0].keys, true, T1, "A"));
    expect(specialLeft(items, one)).toHaveLength(1);
    expect(instructionMoves([{ id: "a1", status: "todo" }], items, one)).toEqual({ close: [], reopen: [] });
    const all = mergeSpecialStates([one, st(markKeys(items[1].keys, true, T2, "A"))]);
    expect(specialLeft(items, all)).toHaveLength(0);
    expect(instructionMoves([{ id: "a1", status: "todo" }], items, all).close).toEqual(["a1"]);
    // หลังปิดคำสั่ง
    const closed = mergeSpecialStates([all, st(markKeys([insMarkKey("a1")], true, T2, "A"))]);
    const after = packSpecialItems([ins({ status: "done" })]);
    expect(specialLeft(after, closed)).toHaveLength(0);
    expect(specialJobs(after, closed)).toHaveLength(2);
    expect(specialUntickable(after[0], closed)).toBe(true);
    const un = mergeSpecialStates([closed, st(markKeys(after[0].keys, false, T3, "A"))]);
    expect(instructionMoves([{ id: "a1", status: "done" }], after, un).reopen).toEqual(["a1"]);
    const reopened = mergeSpecialStates([un, st(markKeys([insMarkKey("a1")], false, T3, "A"))]);
    expect(specialLeft(items, reopened).map((i) => i.label)).toEqual(["สลักชื่อ"]);
  });
  it("คนอื่นกดกลับเป็นยังไม่ทำที่หน้าคำสั่งพิเศษ = ติ๊กเก่าไม่นับ ต้องติ๊กใหม่ทุกงาน", () => {
    const items = packSpecialItems([ins()]);
    const keys = items.flatMap((i) => i.keys);
    const s = st({ ...markKeys(keys, true, T1, "A"), ...markKeys([insMarkKey("a1")], true, T1, "A") });
    expect(specialLeft(items, s)).toHaveLength(2);
    expect(specialLeft(items, mergeSpecialStates([s, st(markKeys(items[0].keys, true, T2, "B"))]))).toHaveLength(1);
  });
  it("หน้าคำสั่งพิเศษกดเสร็จเอง = ผ่านเลย และเลิกติ๊กจากหน้าแพ็คไม่ได้", () => {
    const items = packSpecialItems([ins({ status: "done" })]);
    expect(specialLeft(items, emptySpecialState())).toHaveLength(0);
    expect(specialUntickable(items[0], emptySpecialState())).toBe(false);
    expect(instructionMoves([{ id: "a1", status: "done" }], items, emptySpecialState())).toEqual({ close: [], reopen: [] });
  });
  it("แก้ข้อความสลักหลังติ๊ก = ต้องติ๊กใหม่", () => {
    const s = st(markKeys(packSpecialItems([ins()]).flatMap((i) => i.keys), true, T1, "A"));
    expect(specialLeft(packSpecialItems([ins({ engrave_text: "FOLK" })]), s).map((i) => i.label)).toEqual(["สลักชื่อ"]);
  });
  it("คีย์ไม่ขึ้นกับภาษา (เปิดอังกฤษแล้วติ๊ก หน้าไทยก็เสร็จ)", () => {
    const card = [{ id: "c1", message: "hi", done: false }];
    expect(packSpecialItems([ins()], card, false, "en").map((i) => i.keys)).toEqual(packSpecialItems([ins()], card).map((i) => i.keys));
  });
  it("หมายเหตุประกอบ/ที่อยู่/ข้อมูลทดลอง ไม่ต้องติ๊ก · หมายเหตุอย่างเดียว = ต้องติ๊ก", () => {
    const items = packSpecialItems([ins({ note: "ระวังรอย", address: "99/9" })]);
    expect(specialLeft(items, emptySpecialState())).toHaveLength(2);
    expect(specialLeft(packSpecialItems([ins({ is_trial: true })]), emptySpecialState())).toHaveLength(0);
    expect(specialLeft(packSpecialItems([ins({ engrave: false, commands: [], note: "ใส่ถุงแดง" })]), emptySpecialState())).toHaveLength(1);
  });
  it("งานเดียวกัน 2 ใบ = ติ๊กครั้งเดียวปิดทั้ง 2 ใบ · ใบหนึ่งเสร็จแล้ว อีกใบยัง = ยังติดล็อก", () => {
    const w = (id: string, status = "todo") => ins({ id, engrave: false, status });
    const items = packSpecialItems([w("a1"), w("a2")]);
    expect(items).toHaveLength(1);
    expect(instructionMoves([{ id: "a1", status: "todo" }, { id: "a2", status: "todo" }], items, st(markKeys(items[0].keys, true, T1, "A"))).close).toEqual(["a1", "a2"]);
    const half = packSpecialItems([w("a1", "done"), w("a2")]);
    expect(specialLeft(half, emptySpecialState())).toHaveLength(1);
    expect(specialLeft(half, st(markKeys(half[0].keys, true, T1, "A")))).toHaveLength(0);
  });
  it("หัวหน้าปลดล็อก = ข้ามได้เฉพาะงานตอนนั้น · งานเพิ่มทีหลังยังติด · ล็อกกลับได้", () => {
    const items = packSpecialItems([ins()]);
    const u = { on: true, at: T1, by: "หัวหน้า", reason: "ด่วน", keys: items.flatMap((i) => i.keys) };
    expect(specialLeft(items, st({}, u))).toHaveLength(0);
    expect(specialTodo(items, st({}, u))).toHaveLength(2);
    expect(specialLeft(packSpecialItems([ins(), ins({ id: "b1", engrave: false, commands: ["แก้ไซส์เข็มขัด"] })]), st({}, u))).toHaveLength(1);
    expect(specialLeft(items, mergeSpecialStates([st({}, { ...u, on: false, at: T2 }), st({}, u)]))).toHaveLength(2);
  });
  it("รวมหลายเครื่อง: ครั้งล่าสุดชนะ ไม่ขึ้นกับลำดับ · ข้อมูลเสีย = ว่าง", () => {
    const a = st(markKeys(["k"], true, T1, "A")), b = st(markKeys(["k"], false, T2, "B"));
    expect(mergeSpecialStates([a, b])).toEqual(mergeSpecialStates([b, a]));
    expect(mergeSpecialStates([a, b]).marks.k.on).toBe(false);
    expect(cleanSpecialState("x")).toEqual(emptySpecialState());
    expect(cleanSpecialState(JSON.parse(JSON.stringify(a)))).toEqual(a);
  });
  it("การ์ด *PK-SPDONE · สวิตช์ไม่เคยตั้ง = เปิดล็อก", () => {
    expect(parsePackCommand("*pk-spdone")).toEqual({ kind: "special_done" });
    expect(cleanPackClipConfig({ clipMin: 3, capMin: 5 }).specialLock).toBe(true);
    expect(cleanPackClipConfig({ specialLock: false }).specialLock).toBe(false);
  });
  it("โหมดทดลอง: ออเดอร์ตัวอย่างติดล็อก ติ๊ก/ปลดล็อกได้โดยไม่ออกไปของจริง", () => {
    const s = createTrialState({ id: null, name: "ซ้อม" }, buildTrialSamples([], [], Date.parse(T1)));
    const d = s.samples.find((x) => x.trial_kind === "special")!;
    const items = packSpecialItems(d.instructions ?? [], d.gift_cards ?? [], !!d.card_wanted);
    expect(specialLeft(items, emptySpecialState())).toHaveLength(2);
    const post = (body: Record<string, unknown>, at: string) => trialHandle(s, { method: "POST", path: "/api/packing", params: new URLSearchParams(), body }, Date.parse(at)) as { kind: string; status: number; json: Record<string, unknown> };
    const sid = (post({ action: "start", order_id: d.order.id }, T1).json.session as { id: string }).id;
    const r = post({ action: "special_tick", session_id: sid, on: true, keys: items.flatMap((i) => i.keys) }, T2);
    expect(r).toMatchObject({ kind: "reply", status: 200 });
    expect(specialLeft(items, r.json.special_state as SpecialState)).toHaveLength(0);
    expect(s.blocked).toEqual([]);
  });
});
