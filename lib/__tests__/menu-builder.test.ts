import { describe, it, expect } from "vitest";
import {
  buildState, appTree, dropMenus, removeFromApp, trashMenus, restoreMenus, reorderApps, renameSection, addSection,
  setMenuApps, setParent, looseMenus, trashedMenus, matchesFilter, nobodySees, planSave, type MBApp,
  createApp, trashApp, restoreApp, nudgeApp, suggestAppKey, updateApp,
} from "@/lib/menu-builder";
import { mergeAppOverride, applyAppOverrides } from "@/lib/app-menu-layout";

const apps: MBApp[] = [
  { id: "A1", key: "tasks", label: "จัดการงาน", icon: null, sort_order: 10 },
  { id: "A2", key: "master", label: "Master", icon: null, sort_order: 20 },
  { id: "A3", key: "buy", label: "จัดซื้อ", icon: null, sort_order: 30 },
];
const menu = (id: string, app_keys: string[], extra: Record<string, unknown> = {}) =>
  ({ id, label: id, href: `/${id}`, icon: null, section: "หลัก", sort_order: 10, app_keys, is_active: true, show_in_sidebar: true, ...extra });
const base = () => buildState(apps, [
  menu("t1", ["tasks"], { sort_order: 10 }), menu("t2", ["tasks"], { sort_order: 20 }), menu("t3", ["tasks"], { sort_order: 30, section: "ตั้งค่า" }),
  menu("sku", ["master", "buy"], { sort_order: 10 }), menu("po", ["buy"], { sort_order: 20 }),
  menu("lost", []), menu("off", ["tasks"], { is_active: false }),
], [{ app_key: "tasks", name: "หลัก", sort_order: 10 }, { app_key: "tasks", name: "ตั้งค่า", sort_order: 20 }]);
const ids = (s: ReturnType<typeof base>, app: string) => appTree(s, app).map((sec) => `${sec.name}:${sec.items.map((i) => i.menu.id).join(",")}`);

describe("จัดเมนูแบบลากวาง — ร่าง", () => {
  it("ต้นไม้ของแอป: หมวดตามลำดับ · เมนูหลักตามลำดับ · ไม่รวมเมนูที่ทิ้งแล้ว", () => {
    expect(ids(base(), "tasks")).toEqual(["หลัก:t1,t2", "ตั้งค่า:t3"]);
    expect(looseMenus(base()).map((m) => m.id)).toEqual(["lost"]);
    expect(trashedMenus(base()).map((m) => m.id)).toEqual(["off"]);
  });

  it("ย้ายข้ามแอป = ออกจากแอปเดิม · ก๊อป = อยู่ทั้งสองแอป", () => {
    const moved = dropMenus(base(), ["t2"], "tasks", { app: "buy", section: "หลัก", beforeId: "po" }, "move").state;
    expect(moved.menus.t2.app_keys).toEqual(["buy"]);
    expect(ids(moved, "buy")).toEqual(["หลัก:sku,t2,po"]);
    const copied = dropMenus(base(), ["t2"], "tasks", { app: "buy", section: "หลัก" }, "copy").state;
    expect(copied.menus.t2.app_keys).toEqual(["tasks", "buy"]);
    expect(ids(copied, "tasks")).toEqual(["หลัก:t1,t2", "ตั้งค่า:t3"]);
  });

  it("เรียงในแอปหนึ่ง ไม่กระทบลำดับของอีกแอป (เมนูหลายแอป)", () => {
    const s = dropMenus(base(), ["po"], "buy", { app: "buy", section: "หลัก", beforeId: "sku" }, "move").state;
    expect(ids(s, "buy")).toEqual(["หลัก:po,sku"]);
    expect(s.menus.sku.sort_order).toBe(10);           // ลำดับกลางไม่แตะ
    expect(s.menus.sku.app_overrides.master).toBeUndefined();
  });

  it("ลากหลายเมนูพร้อมกัน + ย้ายข้ามหมวด", () => {
    const s = dropMenus(base(), ["t1", "t2"], "tasks", { app: "tasks", section: "ตั้งค่า" }, "move").state;
    expect(ids(s, "tasks")).toEqual(["ตั้งค่า:t3,t1,t2"]);   // หมวดเดิมที่ว่างแล้ว ไม่โชว์
    expect(s.menus.t1.section).toBe("หลัก");             // หมวดกลางไม่แตะ → ตั้งเฉพาะแอปนี้
    expect(s.menus.t1.app_overrides.tasks.section).toBe("ตั้งค่า");
  });

  it("ลากจาก 'ยังไม่อยู่ในแอปไหน' เข้าแอป · หมวดใหม่ถูกสร้าง", () => {
    const s = dropMenus(base(), ["lost"], null, { app: "tasks", section: "ใหม่" }, "move").state;
    expect(s.menus.lost.app_keys).toEqual(["tasks"]);
    expect(looseMenus(s)).toEqual([]);
    expect(ids(s, "tasks")).toEqual(["หลัก:t1,t2", "ตั้งค่า:t3", "ใหม่:lost"]);
  });

  it("ซ้อนเมนู 2 ชั้น · ห้ามชั้นที่ 3 · แม่ย้ายแอป ลูกตามไป", () => {
    const r = dropMenus(base(), ["t2"], "tasks", { app: "tasks", section: "หลัก", parentId: "t1" }, "move");
    expect(r.error).toBeUndefined();
    expect(appTree(r.state, "tasks")[0].items[0].kids.map((k) => k.id)).toEqual(["t2"]);
    expect(dropMenus(r.state, ["t3"], "tasks", { app: "tasks", section: "หลัก", parentId: "t2" }, "move").error).toMatch(/2 ชั้น/);
    expect(dropMenus(r.state, ["t1"], "tasks", { app: "tasks", section: "หลัก", parentId: "t3" }, "move").error).toMatch(/2 ชั้น/);
    const moved = dropMenus(r.state, ["t1"], "tasks", { app: "buy", section: "หลัก" }, "move").state;
    expect(moved.menus.t2.app_keys).toEqual(["buy"]);
    expect(setParent(r.state, "t2", null, "tasks").state.menus.t2.parent_id).toBeNull();
  });

  it("เอาออก / ทิ้ง / กู้คืน ไม่ลบแถว · ทิ้งแม่ = ลูกไปด้วย", () => {
    const nested = dropMenus(base(), ["t2"], "tasks", { app: "tasks", section: "หลัก", parentId: "t1" }, "move").state;
    const out = removeFromApp(nested, ["t1"], "tasks");
    expect(out.menus.t1.app_keys).toEqual([]);
    expect(out.menus.t2.app_keys).toEqual([]);
    const tr = trashMenus(nested, ["t1"]);
    expect([tr.menus.t1.is_active, tr.menus.t2.is_active]).toEqual([false, false]);
    expect(restoreMenus(tr, ["t1"]).menus.t1.is_active).toBe(true);
  });

  it("เรียงแอป / หมวด / ป้ายแอป", () => {
    expect(reorderApps(base(), "buy", "tasks").apps.map((a) => `${a.key}:${a.sort_order}`)).toEqual(["buy:10", "tasks:20", "master:30"]);
    const rn = renameSection(base(), "tasks", "ตั้งค่า", "หลัก");   // ชื่อซ้ำ = รวม
    expect(ids(rn, "tasks")).toEqual(["หลัก:t1,t2,t3"]);
    const added = addSection(base(), "tasks", "ว่าง");
    expect(added.secOrder.tasks).toEqual(["หลัก", "ตั้งค่า", "ว่าง"]);
    expect(ids(added, "tasks")).toEqual(["หลัก:t1,t2", "ตั้งค่า:t3", "ว่าง:"]);   // หมวดใหม่ว่าง = ที่วาง
    const ap = setMenuApps(base(), "sku", ["buy", "tasks"]);
    expect(ap.menus.sku.app_keys).toEqual(["buy", "tasks"]);
  });

  it("ตัวกรอง: ค้นหา · ไม่อยู่แอปไหน · ไม่มีใครเห็น · หลายแอป", () => {
    const s = base();
    expect(matchesFilter(s.menus.lost, "loose", "")).toBe(true);
    expect(matchesFilter(s.menus.sku, "multi", "SK")).toBe(true);
    expect(matchesFilter(s.menus.sku, "all", "zzz")).toBe(false);
    expect(nobodySees({ ...s.menus.t1, audience: { roles: ["admin"] } })).toBe(true);
    expect(nobodySees({ ...s.menus.t1, audience: { roles: ["admin", "staff"] } })).toBe(false);
  });
});

describe("แผนบันทึก", () => {
  it("ไม่มีอะไรเปลี่ยน = ไม่ยิงอะไร", () => expect(planSave(base(), base())).toEqual([]));

  it("ย้ายข้ามแอป → แก้ app_keys + ลำดับเฉพาะแอปปลายทาง · ยิงผ่าน API เดิม", () => {
    const o = base();
    const d = dropMenus(o, ["t2"], "tasks", { app: "buy", section: "หลัก" }, "move").state;
    const plan = planSave(o, d).filter((x) => x.kind === "menu" && x.id === "t2");
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ patch: { app_keys: ["buy"] }, app_override: { app_key: "buy", set: { sort: 30 } } });
  });

  it("ย้อนการบันทึก = แผนกลับทาง แล้วผลลัพธ์บนเซิร์ฟเวอร์เท่าของเดิม", () => {
    const o = base();
    const d = renameSection(reorderApps(dropMenus(o, ["po"], "buy", { app: "buy", section: "อื่น", beforeId: null }, "move").state, "buy", "tasks"), "tasks", "หลัก", "งาน");
    // จำลองเซิร์ฟเวอร์: ยิงแผนไป-กลับ ด้วย mergeAppOverride ตัวเดียวกับ PATCH /api/menu
    const apply = (st: typeof o, steps: ReturnType<typeof planSave>) => {
      const n = JSON.parse(JSON.stringify(st)) as typeof o;
      for (const s of steps) {
        if (s.kind === "app") Object.assign(n.apps.find((a) => a.id === s.id)!, s.patch);
        if (s.kind === "sections") n.secOrder[s.app_key] = s.order;
        if (s.kind === "menu") {
          const m = n.menus[s.id];
          if (s.patch) Object.assign(m, s.patch);
          if (s.app_override) m.app_overrides = mergeAppOverride(m.app_overrides, s.app_override.app_key, s.app_override.set);
        }
      }
      return n;
    };
    const saved = apply(o, planSave(o, d));
    expect(planSave(saved, d)).toEqual([]);
    const back = apply(saved, planSave(saved, o));
    expect(planSave(back, o)).toEqual([]);
  });

  it("หมวดต่อแอปไหลไปถึงแถบจริง (applyAppOverrides)", () => {
    const d = dropMenus(base(), ["t1"], "tasks", { app: "tasks", section: "ตั้งค่า" }, "move").state;
    const [row] = applyAppOverrides([d.menus.t1], "tasks");
    expect(row.section).toBe("ตั้งค่า");
    expect(mergeAppOverride({ tasks: { section: "x", sort: 5 } }, "tasks", { section: null, sort: null })).toEqual({});
  });
});

describe("แตะให้น้อยที่สุด", () => {
  it("ย้ายเมนูเดียวในแอปเดียว = แก้แค่เมนูนั้น (ถ้ามีช่องว่าง)", () => {
    const o = base();
    const d = dropMenus(o, ["t2"], "tasks", { app: "tasks", section: "หลัก", beforeId: "t1" }, "move").state;
    expect(ids(d, "tasks")).toEqual(["หลัก:t2,t1", "ตั้งค่า:t3"]);
    expect(planSave(o, d).map((s) => (s as { id: string }).id)).toEqual(["t2"]);
  });
});

describe("จัดการแอปในแผงเดียว (2026-12-10)", () => {
  it("เพิ่มแอปในร่าง → แผนบันทึกสร้างแอปก่อน แล้วค่อยเพิ่มเมนูเข้า · ก๊อปเมนูจากแอปอื่นได้", () => {
    const o = base();
    const r = createApp(o, { key: "acct", label: "บัญชี", label_en: "Accounting" }, "buy");
    expect(r.error).toBeUndefined();
    expect(ids(r.state, "acct")).toEqual(ids(o, "buy"));
    expect(r.state.menus.po.app_keys).toEqual(["buy", "acct"]);
    const plan = planSave(o, r.state);
    expect(plan[0]).toMatchObject({ kind: "app-create", key: "acct", item: { label: "บัญชี", label_en: "Accounting" } });
    expect([...new Set(plan.filter((s) => s.kind === "menu").map((s) => (s as { id: string }).id))].sort()).toEqual(["po", "sku"]);
  });

  it("รหัสแอปซ้ำ/ผิดรูป = ไม่ให้สร้าง · รหัสแนะนำไม่ชนของเดิม", () => {
    expect(createApp(base(), { key: "tasks", label: "x" }).error).toBeTruthy();
    expect(createApp(base(), { key: "9bad", label: "x" }).error).toBeTruthy();
    expect(suggestAppKey(base(), "จัดการงาน", "Tasks")).toBe("tasks1");
    expect(suggestAppKey(base(), "บัญชี", "")).toBe("app1");
  });

  it("ลบแอป = ถังขยะ (deleted_at + ซ่อน) · กู้คืนได้ · แอปใหม่ในร่างที่ลบ = หายไปเลย ไม่มีคำสั่งบันทึก", () => {
    const o = base();
    const t = trashApp(o, "master", "2026-12-10T00:00:00.000Z");
    expect(t.apps.map((a) => a.key)).toEqual(["tasks", "buy"]);
    expect(planSave(o, t)).toContainEqual({ kind: "app", id: "A2", label: "Master", patch: { is_active: false, deleted_at: "2026-12-10T00:00:00.000Z" } });
    const back = restoreApp(t, "master");
    expect(back.apps.find((a) => a.key === "master")?.is_active).toBe(true);
    const n = createApp(o, { key: "acct", label: "บัญชี" }, "buy").state;
    const gone = trashApp(n, "acct");
    expect(planSave(o, gone)).toEqual([]);
    expect(gone.menus.po.app_keys).toEqual(["buy"]);
  });

  it("ย้อนการบันทึกที่สร้างแอป = ทิ้งแอปนั้นลงถังขยะ", () => {
    const before = base();
    const after = { ...before, apps: [...before.apps, { id: "A9", key: "acct", label: "บัญชี", icon: null, sort_order: 40 }] };
    const undo = planSave(after, before);
    expect(undo).toHaveLength(1);
    expect(undo[0]).toMatchObject({ kind: "app", id: "A9", patch: { is_active: false } });
  });

  it("แก้ชื่ออังกฤษ/หน้าแรก/ซ่อน + ขยับลำดับ = แก้เฉพาะช่องที่เปลี่ยน", () => {
    const o = base();
    const d = nudgeApp(updateApp(o, "buy", { label_en: "Purchasing", default_href: "/po", is_active: false }), "buy", -1);
    expect(d.apps.map((a) => a.key)).toEqual(["tasks", "buy", "master"]);
    const buy = planSave(o, d).find((s) => s.kind === "app" && s.id === "A3");
    expect(buy).toMatchObject({ patch: { label_en: "Purchasing", default_href: "/po", is_active: false, sort_order: 20 } });
  });
});
