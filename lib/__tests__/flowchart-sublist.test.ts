import { describe, it, expect } from "vitest";
import { bulletMarks, checkTodoTree, cleanTodos, indentTodo, isBoardIconImg, isIconValue, makeFlowNode, parseFlowScene, todoHasKids, todoProgress, todoSubtreeEnd, toggleTodo, visibleTodos, openTodos, type FlowTodo } from "../flowchart";
import { pickIconHref, siteUrl } from "../board-icon";

const tt = (th: string) => th;
const L = (): FlowTodo[] => [
  { id: "a", text: "ถ่ายรูป" },
  { id: "a1", text: "หน้า", lv: 1 },
  { id: "a2", text: "หลัง", lv: 1 },
  { id: "a3", text: "ฉากขาว", lv: 1, desc: true },
  { id: "b", text: "แต่งรูป" },
  { id: "c", text: "ส่งภายในศุกร์", desc: true },
];

describe("รายการงาน — ข้อย่อย / ข้อคำอธิบาย (เจ้าของสั่ง 2026-12-04)", () => {
  it("cleanTodos เก็บ lv 1-2 · desc · fold · ค่าแปลกทิ้ง", () => {
    const r = cleanTodos([{ id: "x", text: "a", lv: 2, desc: true, fold: true }, { id: "y", text: "b", lv: 3, desc: "yes" }]);
    expect(r[0]).toMatchObject({ lv: 2, desc: true, fold: true });
    expect(r[1].lv).toBeUndefined(); expect(r[1].desc).toBeUndefined();
  });
  it("ความคืบหน้าไม่นับข้อคำอธิบาย", () => {
    expect(todoProgress(L())).toEqual({ done: 0, total: 4, allDone: false });
  });
  it("ช่วงข้อย่อย + มีข้อย่อยไหม", () => {
    expect(todoSubtreeEnd(L(), 0)).toBe(4);
    expect(todoHasKids(L(), 0)).toBe(true);
    expect(todoHasKids(L(), 4)).toBe(false);
  });
  it("ติ๊กข้อย่อยครบ = ข้อแม่ติ๊กเอง · เอาติ๊กข้อย่อยออก = ข้อแม่หลุด · ไม่ย้ายตำแหน่ง", () => {
    let s = toggleTodo(L(), "a1", true, "สมชาย");
    expect(s.find((i) => i.id === "a")!.done).toBeFalsy();
    s = toggleTodo(s, "a2", true, "สมชาย");
    expect(s.find((i) => i.id === "a")).toMatchObject({ done: true, by: "สมชาย" });
    expect(s.map((i) => i.id)).toEqual(["a", "a1", "a2", "a3", "b", "c"]);
    s = toggleTodo(s, "a1", false, "สมชาย");
    expect(s.find((i) => i.id === "a")!.done).toBeFalsy();
    expect(s.find((i) => i.id === "a1")!.by).toBeUndefined();
  });
  it("ติ๊กข้อแม่ = ข้อย่อยติ๊กหมด (ข้อคำอธิบายไม่มีช่องติ๊ก ไม่โดน)", () => {
    const s = checkTodoTree(L(), "a", true, "ก");
    expect(s.filter((i) => i.done).map((i) => i.id)).toEqual(["a", "a1", "a2"]);
    expect(s.find((i) => i.id === "a3")!.done).toBeUndefined();
  });
  it("รายการไม่มีข้อย่อย = ติ๊กแล้วย้ายลงล่างเหมือนเดิม", () => {
    const flat: FlowTodo[] = [{ id: "x", text: "1" }, { id: "y", text: "2" }];
    expect(toggleTodo(flat, "x", true, "").map((i) => i.id)).toEqual(["y", "x"]);
  });
  it("ย่อหน้าเข้า/ออก พาข้อย่อยไปด้วย · ข้อแรกเข้าไม่ได้ · ลึกไม่เกินข้อบน+1 และ 2 ชั้น", () => {
    expect(indentTodo(L(), "a", 1)).toEqual(L());                     // ข้อแรก
    const b = indentTodo(L(), "b", 1);
    expect(b.find((i) => i.id === "b")!.lv).toBe(1);
    const a1 = indentTodo(L(), "a2", 1);
    expect(a1.find((i) => i.id === "a2")!.lv).toBe(2);
    expect(indentTodo(a1, "a2", 1).find((i) => i.id === "a2")!.lv).toBe(2);   // เพดาน 2
    const out = indentTodo(L(), "a", -1);
    expect(out).toEqual(L());
    const parentOut = indentTodo(indentTodo(L(), "b", 1), "b", -1);
    expect(parentOut.find((i) => i.id === "b")!.lv).toBeUndefined();
  });
  it("พับข้อแม่ = ซ่อนข้อย่อยทั้งหมด", () => {
    const s = L().map((i) => (i.id === "a" ? { ...i, fold: true as const } : i));
    expect(visibleTodos(s).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });
  it("งานค้างทั้งผังไม่เอาข้อคำอธิบาย", () => {
    const list = openTodos([{ id: "n", type: "todo", position: { x: 0, y: 0 }, data: { label: "x", items: L() } }]);
    expect(list.map((x) => x.item.id)).toEqual(["a", "a1", "a2", "b"]);
  });
});

describe("บุลเล็ต", () => {
  it("จุดตามชั้น · ข้อคำอธิบายไม่มีจุด", () => {
    expect(bulletMarks(L(), false)).toEqual(["•", "◦", "◦", "", "•", ""]);
  });
  it("เลขลำดับ 1. a. i. นับใหม่เมื่อขึ้นข้อแม่ใหม่", () => {
    const items: FlowTodo[] = [{ id: "1", text: "x" }, { id: "2", text: "x", lv: 1 }, { id: "3", text: "x", lv: 2 }, { id: "4", text: "x", lv: 1 }, { id: "5", text: "x" }, { id: "6", text: "x", lv: 1 }];
    expect(bulletMarks(items, true)).toEqual(["1.", "a.", "i.", "b.", "2.", "a."]);
  });
  it("กล่องบุลเล็ต/ไอคอน/ไอคอนแอป บันทึกแล้วโหลดกลับได้ครบ · ค่าแปลกทิ้ง", () => {
    const s = parseFlowScene({ kind: "flowchart", nodes: [
      { id: "b", type: "bullet", position: { x: 0, y: 0 }, data: { label: "หัวข้อ", num: true, items: [{ id: "i", text: "a", lv: 1 }] } },
      { id: "i", type: "icon", position: { x: 0, y: 0 }, data: { label: "แจ้งเตือน", icon: "i:bell#d85a30", face: "circle" } },
      { id: "p", type: "appicon", position: { x: 0, y: 0 }, data: { label: "Shopee", img: "/api/r2-image?key=board-icons/abc.png", fill: "#ffffff" } },
      { id: "q", type: "appicon", position: { x: 0, y: 0 }, data: { label: "x", img: "javascript:alert(1)", icon: "<svg>" } },
    ], edges: [] })!;
    expect(s.nodes[0].data).toMatchObject({ num: true, items: [{ id: "i", lv: 1 }] });
    expect(s.nodes[1].data).toMatchObject({ icon: "i:bell#d85a30", face: "circle" });
    expect(s.nodes[2].data.img).toBe("/api/r2-image?key=board-icons/abc.png");
    expect(s.nodes[3].data.img).toBeUndefined(); expect(s.nodes[3].data.icon).toBeUndefined();
  });
  it("สร้างกล่องใหม่ได้ค่าตั้งต้น", () => {
    expect(makeFlowNode("icon", { x: 0, y: 0 }, tt).data.icon).toBe("a:bell");
    expect(makeFlowNode("bullet", { x: 0, y: 0 }, tt, { num: true }).data).toMatchObject({ label: "หัวข้อ", num: true, items: [] });
  });
  it("ตัวตรวจค่าไอคอน/รูปโลโก้", () => {
    expect(isIconValue("i:microphone#534ab7")).toBe(true);
    expect(isIconValue("x:bad")).toBe(false);
    expect(isBoardIconImg("/api/r2-image?key=board-icons/a1.ico")).toBe(true);
    expect(isBoardIconImg("https://evil.com/x.png")).toBe(false);
  });
});

describe("ดึงโลโก้จากชื่อเว็บ (lib/board-icon)", () => {
  it("ชื่อเว็บ → https://โดเมน/ · ที่อยู่ภายใน/ชื่อมั่ว = null", () => {
    expect(siteUrl("Shopee.co.th")).toBe("https://shopee.co.th/");
    expect(siteUrl("https://line.me/th/abc")).toBe("https://line.me/");
    expect(siteUrl("localhost")).toBeNull();
    expect(siteUrl("192.168.1.1")).toBeNull();
    expect(siteUrl("ไม่ใช่เว็บ")).toBeNull();
  });
  it("เลือก apple-touch-icon ก่อน · แล้ว icon ใหญ่สุด · ข้าม svg/mask · ไม่มีเลย = /favicon.ico", () => {
    const html = `<link rel="icon" href="/f32.png" sizes="32x32"><link rel="icon" href="/f192.png" sizes="192x192"><link rel="mask-icon" href="/m.svg"><link rel="apple-touch-icon" href="/apple.png">`;
    expect(pickIconHref(html, "https://x.co/")).toBe("https://x.co/apple.png");
    expect(pickIconHref(`<link rel="icon" href="/a.svg"><link rel="shortcut icon" href="/s.ico">`, "https://x.co/")).toBe("https://x.co/s.ico");
    expect(pickIconHref("", "https://x.co/")).toBe("https://x.co/favicon.ico");
  });
});

import { iconMotionOf, setIconMotion } from "../flowchart";
describe("กล่องไอคอน — นิ่ง / ชี้แล้วขยับ / ขยับตลอด", () => {
  it("สลับโหมดคงไอคอนและสีเดิม · กล่องใหม่ขยับเป็นค่าเริ่ม", () => {
    expect(iconMotionOf({ icon: "i:bell#d85a30" })).toBe("still");
    expect(setIconMotion({ icon: "i:bell#d85a30" }, "hover")).toEqual({ icon: "a:bell#d85a30", play: undefined });
    expect(setIconMotion({ icon: "a:bell~spin#d85a30" }, "loop")).toEqual({ icon: "a:bell~spin#d85a30", play: "loop" });
    expect(setIconMotion({ icon: "a:bell~spin#d85a30", play: "loop" }, "still")).toEqual({ icon: "i:bell#d85a30", play: undefined });
    expect(iconMotionOf({ icon: "a:bell", play: "loop" })).toBe("loop");
    expect(makeFlowNode("icon", { x: 0, y: 0 }, tt).data.icon).toBe("a:bell");
    const s = parseFlowScene({ kind: "flowchart", nodes: [{ id: "i", type: "icon", position: { x: 0, y: 0 }, data: { label: "", icon: "a:bell", play: "loop" } }, { id: "j", type: "icon", position: { x: 0, y: 0 }, data: { label: "", icon: "i:bell", play: "loop" } }], edges: [] })!;
    expect(s.nodes[0].data.play).toBe("loop");
    expect(s.nodes[1].data.play).toBeUndefined();
  });
});
