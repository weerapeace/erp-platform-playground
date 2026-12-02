import { describe, expect, it } from "vitest";
import {
  areaStats, checklistStatus, cleanPlanData, defaultPlanData, footprint, itemFromCatalog, placeInRoom, planSummary, planWarnings,
  SHOP_CATALOG, SHOP_CHECKLIST, CATALOG_BY_KEY, wallGaps, type PlanData,
} from "@/lib/shop-planner";

const plan = (items: PlanData["items"], extra: Partial<PlanData> = {}): PlanData => ({ ...defaultPlanData(), items, ...extra });

describe("คลังเฟอร์นิเจอร์", () => {
  it("key ไม่ซ้ำ และเช็กลิสต์อ้างถึงของที่มีจริง", () => {
    expect(new Set(SHOP_CATALOG.map((c) => c.key)).size).toBe(SHOP_CATALOG.length);
    for (const c of SHOP_CHECKLIST) for (const k of c.cats) expect(CATALOG_BY_KEY[k], `${c.key}→${k}`).toBeTruthy();
  });
  it("ไฟเพดานวางสูงตามห้อง", () => {
    const it1 = itemFromCatalog("downlight", 100, 100, 300);
    expect(it1.elev).toBe(295);
  });
});

describe("ตำแหน่ง", () => {
  it("หมุน 90° สลับกว้าง/ลึก", () => {
    expect(footprint({ w: 120, d: 40, rot: 90 })).toEqual({ w: 40, d: 120 });
  });
  it("ดึงเข้าห้อง + ชิดผนังเมื่อใกล้", () => {
    const it1 = { ...itemFromCatalog("wall-shelf-120", 63, 24), rot: 0 };
    expect(placeInRoom(it1, { w: 600, d: 400, h: 270 })).toEqual({ x: 60, y: 20 });
    const out = { ...it1, x: 900, y: -50 };
    expect(placeInRoom(out, { w: 600, d: 400, h: 270 })).toEqual({ x: 540, y: 20 });
    expect(wallGaps({ ...it1, x: 60, y: 20 }, { w: 600, d: 400, h: 270 })).toEqual({ w: 0, e: 480, n: 0, s: 360 });
  });
});

describe("ตัวเตือน", () => {
  it("ชนกัน / ทางเดินแคบ / บังประตู", () => {
    const a = { ...itemFromCatalog("table-center", 200, 200), id: "a" };
    const b = { ...itemFromCatalog("table-center", 260, 200), id: "b" };   // ทับ a
    const c = { ...itemFromCatalog("table-center", 200, 330), id: "c" };   // ห่าง a 50 ซม. (แคบ)
    const d = { ...itemFromCatalog("plinth-round", 300, 370), id: "d" };    // หน้าประตู (ประตู 255-345 ผนังล่าง)
    const w = planWarnings(plan([a, b, c, d]));
    expect(w.some((x) => x.kind === "overlap" && x.ids.includes("a") && x.ids.includes("b"))).toBe(true);
    expect(w.some((x) => x.kind === "aisle" && x.ids.includes("a") && x.ids.includes("c"))).toBe(true);
    expect(w.some((x) => x.kind === "door" && x.ids.includes("d"))).toBe(true);
  });
  it("ไฟเพดานเหนือโต๊ะไม่นับว่าชน", () => {
    const t = itemFromCatalog("table-center", 200, 200);
    const l = itemFromCatalog("downlight", 200, 200);
    expect(planWarnings(plan([t, l])).filter((x) => x.kind === "overlap")).toHaveLength(0);
  });
  it("ล้นห้อง", () => {
    const t = { ...itemFromCatalog("table-center", 590, 200), id: "t" };
    expect(planWarnings(plan([t])).some((x) => x.kind === "outside")).toBe(true);
  });
});

describe("เช็กลิสต์ + สรุป", () => {
  it("นับของที่มี / ขาด / ไม่ต้องมี", () => {
    const p = plan([itemFromCatalog("cashier-160", 300, 100), itemFromCatalog("wall-shelf-120", 60, 20)], { checklistSkip: ["fitting"] });
    const rows = checklistStatus(p);
    expect(rows.find((r) => r.key === "cashier")?.state).toBe("ok");
    expect(rows.find((r) => r.key === "display")?.state).toBe("few");
    expect(rows.find((r) => r.key === "mirror")?.state).toBe("missing");
    expect(rows.find((r) => r.key === "fitting")?.state).toBe("skip");
  });
  it("รวมแถวชื่อ+ขนาดเดียวกัน ไม่นับเสา", () => {
    const p = plan([itemFromCatalog("wall-shelf-120", 60, 20), itemFromCatalog("wall-shelf-120", 180, 20), itemFromCatalog("column-sq", 300, 200)]);
    const s = planSummary(p);
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0].qty).toBe(2);
    expect(s.totalPrice).toBe(13000);
    expect(areaStats(p).room).toBe(24);
  });
});

describe("cleanPlanData", () => {
  it("ดึงค่าเพี้ยนเข้ากรอบ ไม่ทิ้งผัง", () => {
    const r = cleanPlanData({ room: { w: 50, d: "400", h: 9999 }, items: [{ cat: "x", w: -5, rot: 95, color: "red" }], openings: [{ kind: "window", wall: "zz" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.room).toEqual({ w: 100, d: 400, h: 1000 });
    expect(r.data.items[0].w).toBe(1);
    expect(r.data.items[0].rot).toBe(90);
    expect(r.data.items[0].color).toBe("#94a3b8");
    expect(r.data.openings[0].wall).toBe("s");
  });
  it("ปฏิเสธข้อมูลที่ไม่ใช่ผัง", () => {
    expect(cleanPlanData(null).ok).toBe(false);
  });
});

describe("freeSpot", () => {
  it("วางชิ้นใหม่ไม่ทับของเดิม", async () => {
    const { freeSpot, itemBox: box } = await import("@/lib/shop-planner");
    const a = itemFromCatalog("table-center", 300, 200);
    const b = itemFromCatalog("table-center", 0, 0);
    const pos = freeSpot(plan([a]), b);
    const nb = box({ ...b, ...pos }), na = box(a);
    const overlapX = Math.min(na.x2, nb.x2) - Math.max(na.x1, nb.x1), overlapY = Math.min(na.y2, nb.y2) - Math.max(na.y1, nb.y1);
    expect(overlapX <= 1 || overlapY <= 1).toBe(true);
  });
});
