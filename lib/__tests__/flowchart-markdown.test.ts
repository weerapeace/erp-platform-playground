import { describe, expect, it } from "vitest";
import { markdownToBoardOps, parseArrowChain, sceneToMarkdown, stripInline } from "@/lib/flowchart-markdown";
import { applyBoardOps, summarizeBoard } from "@/lib/flowchart-voice";
import type { FlowScene } from "@/lib/flowchart";

const empty: FlowScene = { kind: "flowchart", v: 1, nodes: [], edges: [] };
const center = { x: 0, y: 0 };
const apply = (md: string, scene = empty, zones = true) => {
  const { summary, refs } = summarizeBoard(scene);
  const r = markdownToBoardOps(md, summary, { zones });
  return { ...r, res: applyBoardOps(scene, r.ops, refs, { by: "test", center }) };
};

const CHAT = `
สรุปแผนเปิดร้านใหม่ครับ 👇

# ก่อนเปิดร้าน
## เตรียมสินค้า
- [x] **สั่งของ** จากโรงงาน
- [ ] ถ่ายรูปสินค้า
  - [ ] รูปหน้าร้าน
- หมายเหตุ: ใช้ฉากขาว

## ตั้งค่าร้าน
1. สมัคร Shopee
2. ผูกบัญชี

# หลังเปิดร้าน
## ยิงโฆษณา

## เส้นเชื่อม
- เตรียมสินค้า → ตั้งค่าร้าน → ยิงโฆษณา : เปิดขาย
- รูปหน้าร้าน → ยิงโฆษณา

\`\`\`js
const x = "ไม่ใช่กล่อง";
\`\`\`
`;

describe("markdownToBoardOps", () => {
  it("หัวข้อ 2 ระดับ = กรอบโซน + กล่อง · ติ๊ก/ข้อย่อย/คำอธิบาย/เลขลำดับ · เส้นเชื่อม", () => {
    const { stats, res, ops } = apply(CHAT);
    expect(stats).toEqual({ boxes: 4, items: 6, edges: 3, zones: 2 });   // โน้ต 1 + 3 กล่องหัวข้อ
    const nodes = res.scene.nodes;
    const prep = nodes.find((n) => n.data.label === "เตรียมสินค้า")!;
    expect(prep.type).toBe("todo");
    expect(prep.data.items?.map((i) => [i.text, !!i.done, i.lv ?? 0, !!i.desc])).toEqual([
      ["สั่งของ จากโรงงาน", true, 0, false], ["ถ่ายรูปสินค้า", false, 0, false], ["รูปหน้าร้าน", false, 1, false], ["หมายเหตุ: ใช้ฉากขาว", false, 0, true],
    ]);
    const shop = nodes.find((n) => n.data.label === "ตั้งค่าร้าน")!;
    expect(shop.type).toBe("bullet"); expect(shop.data.num).toBe(true);
    expect(nodes.find((n) => n.data.label === "ยิงโฆษณา")!.type).toBe("step");
    expect(nodes.find((n) => n.type === "note")!.data.label).toContain("สรุปแผนเปิดร้านใหม่");
    expect(nodes.filter((n) => n.type === "zone").map((n) => n.data.label)).toEqual(["ก่อนเปิดร้าน", "หลังเปิดร้าน"]);
    expect(nodes.some((n) => String(n.data.label).includes("ไม่ใช่กล่อง"))).toBe(false);
    // เส้นจากข้อ "รูปหน้าร้าน" ต่อจากจุดของข้อ
    const fromItem = res.scene.edges.find((e) => e.sourceHandle?.startsWith("i:"));
    expect(fromItem?.source).toBe(prep.id);
    expect(res.scene.edges.find((e) => e.label === "เปิดขาย")).toBeTruthy();
    expect(ops.at(-1)?.op).toBe("group");
  });

  it("กล่องอยู่ในกรอบโซนของตัวเองจริง (ตำแหน่ง)", () => {
    const { res } = apply(CHAT);
    const zone = res.scene.nodes.find((n) => n.data.label === "หลังเปิดร้าน")!;
    const ad = res.scene.nodes.find((n) => n.data.label === "ยิงโฆษณา")!;
    expect(ad.position.x).toBeGreaterThanOrEqual(zone.position.x);
    expect(ad.position.y).toBeGreaterThan(zone.position.y);
    expect(ad.position.x + ad.width).toBeLessThanOrEqual(zone.position.x + zone.width);
    expect(ad.position.y + ad.height).toBeLessThanOrEqual(zone.position.y + zone.height);
  });

  it("ปิดกรอบโซน = หัวข้อใหญ่เป็นกล่องธรรมดา", () => {
    const { stats } = apply(CHAT, empty, false);
    expect(stats.zones).toBe(0);
    expect(stats.boxes).toBe(6);
  });

  it("ต่อเส้นเข้ากล่องเดิมบนกระดาน + วางก้อนใหม่ทางขวาของเดิม", () => {
    const board: FlowScene = { kind: "flowchart", v: 1, nodes: [{ id: "n-old", type: "step", position: { x: 0, y: 0 }, width: 170, height: 64, data: { label: "รับออเดอร์" } }], edges: [] };
    const { res, stats } = apply("- รับออเดอร์ → แพ็กของ → ส่งของ", board);
    expect(stats.boxes).toBe(2);
    const pack = res.scene.nodes.find((n) => n.data.label === "แพ็กของ")!;
    expect(res.scene.edges.some((e) => e.source === "n-old" && e.target === pack.id)).toBe(true);
    expect(pack.position.x).toBeGreaterThan(170);
  });

  it("ตาราง = กล่องบุลเล็ต 1 แถว 1 ข้อ · ข้อความว่าง = ไม่มีคำสั่ง", () => {
    const { res } = apply("| สินค้า | ราคา |\n|---|---|\n| เสื้อ | 199 |\n| กางเกง | 299 |");
    const t = res.scene.nodes.find((n) => n.type === "bullet")!;
    expect(t.data.items?.map((i) => i.text)).toEqual(["สินค้า · ราคา", "เสื้อ · 199", "กางเกง · 299"]);
    expect(markdownToBoardOps("   \n\n", null).ops).toEqual([]);
  });
});

describe("helpers", () => {
  it("stripInline + parseArrowChain", () => {
    expect(stripInline("**หนา** _เอียง_ `code` [ลิงก์](http://x)")).toBe("หนา เอียง code ลิงก์");
    expect(parseArrowChain("A -> B => C : ป้าย")).toEqual({ names: ["A", "B", "C"], label: "ป้าย" });
    expect(parseArrowChain("ไม่มีลูกศร")).toBeNull();
  });
});

describe("sceneToMarkdown", () => {
  it("ส่งออกแล้วนำกลับเข้ามาได้เหมือนเดิม (กล่อง ข้อ ติ๊ก โซน เส้น)", () => {
    const first = apply(CHAT).res.scene;
    const md = sceneToMarkdown(first);
    expect(md).toContain("# ก่อนเปิดร้าน");
    expect(md).toContain("- [x] สั่งของ จากโรงงาน");
    expect(md).toContain("  - [ ] รูปหน้าร้าน");
    expect(md).toContain("1. สมัคร Shopee");
    expect(md).toContain("- เตรียมสินค้า → ตั้งค่าร้าน");
    const again = apply(md).res.scene;
    const sig = (s: FlowScene) => ({
      kinds: s.nodes.map((n) => `${n.type}:${String(n.data.label).split("\n")[0]}`).sort(),
      items: s.nodes.flatMap((n) => (n.data.items ?? []).map((i) => `${i.text}|${!!i.done}|${i.lv ?? 0}|${!!i.desc}`)).sort(),
      edges: s.edges.length,
    });
    expect(sig(again)).toEqual(sig(first));
  });
});
