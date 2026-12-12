import { describe, expect, it } from "vitest";
import {
  autoLinkColor, cableColorLabel, linkColor, setCableColorLabel, usedCableLegend, networkMapPrintHtml, NET_POWER_COLOR,
  seedNetworkMap, parseNetScene, portsUsed, portAlerts, pathToInternet, meshSummary, looksLikeSecret,
  trashDevice, restoreDevice, purgeDevice, buildingAt, netSceneChanges, networkMapSvg, hasLink, liveLinks,
  floorAt, floorBands, misplacedInFloors, arrangeIntoFloors, resizeFloor, moveFloor, addFloorTop, removeFloor, isRiser, supportsWifi,
} from "@/lib/network-map";

const t = (th: string) => th;

describe("network-map seed (ตามสเปก)", () => {
  const s = seedNetworkMap();
  it("สวิตช์หลักใช้ 8/8 ช่อง และเตือนเต็ม", () => {
    expect(portsUsed(s, "sw-main")).toBe(8);
    expect(portAlerts(s).find((a) => a.id === "sw-main")?.level).toBe("full");
  });
  it("สวิตช์ 2 รับคอม 6 เครื่อง + สายจากสวิตช์หลัก = 7/8 (ใกล้เต็ม)", () => {
    expect(portsUsed(s, "sw-2")).toBe(7);
    expect(portAlerts(s).find((a) => a.id === "sw-2")?.level).toBe("near");
  });
  it("เมชรวม 8 ตัว: A 3 (สำรอง 1) · B 3 · C 2", () => {
    const m = Object.fromEntries(meshSummary(s).map((x) => [x.key, x]));
    expect(m.A.total).toBe(3); expect(m.A.spare).toBe(1);
    expect(m.B.total).toBe(3); expect(m.C.total).toBe(2);
  });
  it("มี 4 ตึก และทุกอุปกรณ์อยู่ในกรอบตึกของตัวเอง", () => {
    expect(s.buildings).toHaveLength(4);
    for (const d of s.devices) if (d.type !== "internet") expect(buildingAt(s, d.x + 5, d.y + 5)).toBe(d.building);
  });
  it("ไม่มีรหัสไวไฟในข้อมูลตั้งต้น", () => {
    for (const d of s.devices) expect(looksLikeSecret(d.note)).toBe(false);
  });
  it("parse กลับได้ครบ", () => {
    const p = parseNetScene(JSON.parse(JSON.stringify(s)));
    expect(p?.devices.length).toBe(s.devices.length);
    expect(parseNetScene({ kind: "flowchart" })).toBeNull();
  });
});

describe("เส้นทางถึงอินเทอร์เน็ต", () => {
  const s = seedNetworkMap();
  it("NAS เล็กตึก 3 → สวิตช์เล็ก → AP → สวิตช์หลัก → เราเตอร์ → โมเด็ม → อินเทอร์เน็ต", () => {
    const p = pathToInternet(s, "b3-nas");
    expect(p?.devices).toEqual(["b3-nas", "b3-sw", "b3-ap1", "sw-main", "router", "modem", "inet"]);
    expect(p?.links).toHaveLength(6);
  });
  it("เมชสำรองไม่ได้ต่อสาย = ไม่มีเส้นทาง", () => {
    expect(pathToInternet(s, "b1-ap-spare")).toBeNull();
  });
});

describe("ลบแบบเก็บไว้ก่อน", () => {
  it("ลบอุปกรณ์ = สายที่ต่อหายจากผังด้วย · กู้คืน = กลับมาครบ · ลบถาวรได้เฉพาะของในถังขยะ", () => {
    const s = seedNetworkMap();
    expect(purgeDevice(s, "sw-2")).toBe(s);
    const del = trashDevice(s, "sw-2", "2026-12-12T00:00:00Z");
    expect(portsUsed(del, "sw-main")).toBe(7);
    expect(liveLinks(del).some((l) => l.from === "sw-2")).toBe(false);
    const back = restoreDevice(del, "sw-2");
    expect(portsUsed(back, "sw-main")).toBe(8);
    expect(portsUsed(back, "sw-2")).toBe(7);
    const gone = purgeDevice(del, "sw-2");
    expect(gone.devices.some((d) => d.id === "sw-2")).toBe(false);
    expect(gone.links.some((l) => l.from === "sw-2" || l.to === "sw-2")).toBe(false);
  });
  it("hasLink ไม่สนทิศ", () => {
    const s = seedNetworkMap();
    expect(hasLink(s, "modem", "inet")).toBe(true);
    expect(hasLink(s, "inet", "b4-nas")).toBe(false);
  });
});

describe("กันรหัสผ่าน", () => {
  it.each([["รหัสไวไฟ: abc123", true], ["password=1234", true], ["PSK: x", true], ["IP คงที่ 192.168.1.10", false], ["รหัสพนักงาน", false]])("%s → %s", (txt, want) => {
    expect(looksLikeSecret(txt)).toBe(want);
  });
});

describe("สรุปการเปลี่ยนแปลง + ภาพส่งออก", () => {
  it("เปลี่ยนชื่อ + ลบ = 2 รายการขึ้นไป", () => {
    const a = seedNetworkMap();
    const b = trashDevice({ ...a, devices: a.devices.map((d) => (d.id === "modem" ? { ...d, name: "โมเด็ม AIS" } : d)) }, "b2-pc");
    const ch = netSceneChanges(a, b);
    expect(ch.some((c) => c.field === "device:modem.name" && c.new === "โมเด็ม AIS")).toBe(true);
    expect(ch.some((c) => c.field === "device:b2-pc" && c.new === null)).toBe(true);
  });
  it("SVG มีแถบชั้น · กรองชั้นได้", () => {
    const s = seedNetworkMap();
    expect(networkMapSvg(s, { t })).toContain("ชั้น 2");
    const f2 = networkMapSvg(s, { t, building: "b1", floor: "2" });
    expect(f2).toContain("AP ชั้น 2"); expect(f2).not.toContain("โมเด็ม");
  });
  it("SVG มีชื่อตึกและอุปกรณ์ · กรองตึกได้", () => {
    const s = seedNetworkMap();
    const all = networkMapSvg(s, { t });
    expect(all).toContain("ตึก 4 (ชั้นเดียว)");
    expect(all).toContain("สวิตช์หลัก 8 ช่อง");
    const b3 = networkMapSvg(s, { t, building: "b3" });
    expect(b3).toContain("NAS เล็ก");
    expect(b3).not.toContain("โมเด็ม");
  });
});

describe("ชั้นในตึก · สายไฟ UPS · ไวไฟ", () => {
  it("ข้อมูลตั้งต้น: ทุกอุปกรณ์อยู่ในแถบชั้นของตัวเอง", () => {
    const s = seedNetworkMap();
    for (const b of s.buildings) expect(misplacedInFloors(s, b.id)).toEqual([]);
  });
  it("floorAt: บน = ชั้น 2 · ล่าง = ชั้น 1 · ตึกชั้นเดียวก็ได้ชั้น 1", () => {
    const s = seedNetworkMap();
    expect(floorAt(s, "b1", 100)).toBe("2");
    expect(floorAt(s, "b1", 500)).toBe("1");
    expect(floorAt(s, "b4", 100)).toBe("1");
  });
  it("ลากเส้นแบ่ง: ชั้น 2 สูงขึ้น 60 → ตึกสูงขึ้น 60 และของชั้น 1 เลื่อนลง 60", () => {
    const s = seedNetworkMap();
    const r = resizeFloor(s, "b1", 0, 240);
    expect(r.buildings.find((b) => b.id === "b1")!.h).toBe(780);
    const y0 = s.devices.find((d) => d.id === "router")!.y;
    expect(r.devices.find((d) => d.id === "router")!.y).toBe(y0 + 60);
    expect(r.devices.find((d) => d.id === "b1-ap2")!.y).toBe(s.devices.find((d) => d.id === "b1-ap2")!.y);
    expect(misplacedInFloors(r, "b1")).toEqual([]);
  });
  it("เรียงชั้นใหม่ (สลับ) → อุปกรณ์ย้ายตามชั้นตัวเอง ไม่ผิดแถบ", () => {
    const s = seedNetworkMap();
    const r = moveFloor(s, "b2", 0, 1);
    expect(floorBands(r.buildings.find((x) => x.id === "b2")!)[0].id).toBe("1");
    expect(misplacedInFloors(r, "b2")).toEqual([]);
    expect(r.buildings.find((x) => x.id === "b2")!.h).toBe(720);
  });
  it("เพิ่มชั้นบนสุด / ลบชั้นว่าง → ของเดิมไม่ผิดแถบ · ลบชั้นที่มีของไม่ได้", () => {
    const s = seedNetworkMap();
    const a = addFloorTop(s, "b1", { id: "3", name: "ชั้น 3" });
    expect(floorBands(a.buildings.find((x) => x.id === "b1")!).map((x) => x.id)).toEqual(["3", "2", "1"]);
    expect(misplacedInFloors(a, "b1")).toEqual([]);
    const r = removeFloor(a, "b1", "3");
    expect(r.buildings.find((x) => x.id === "b1")!.h).toBe(720);
    expect(misplacedInFloors(r, "b1")).toEqual([]);
    expect(removeFloor(s, "b1", "2")).toBe(s);
  });
  it("จัดเข้าชั้น: อุปกรณ์ผิดแถบถูกย้ายเข้าแถบของตัวเอง (ไม่แก้ข้อมูลเดิม)", () => {
    const s = seedNetworkMap();
    const moved = { ...s, devices: s.devices.map((d) => (d.id === "b1-pc6" ? { ...d, y: 646 } : d)) };
    expect(misplacedInFloors(moved, "b1").map((d) => d.id)).toEqual(["b1-pc6"]);
    const r = arrangeIntoFloors(moved, "b1");
    expect(misplacedInFloors(r, "b1")).toEqual([]);
    expect(moved.devices.find((d) => d.id === "b1-pc6")!.y).toBe(646);
  });
  it("สายไฟ UPS ไม่นับช่องสวิตช์ และไม่ใช่เส้นทางเน็ต", () => {
    const s = seedNetworkMap();
    expect(portsUsed(s, "sw-main")).toBe(8);
    expect(pathToInternet(s, "ups")).toBeNull();
    expect(pathToInternet(s, "router")!.links.every((id) => !id.startsWith("l-ups"))).toBe(true);
  });
  it("สายขึ้นชั้น = ต่อข้ามชั้นในตึกเดียวกัน", () => {
    const s = seedNetworkMap();
    const risers = liveLinks(s).filter((l) => isRiser(s, l)).map((l) => l.id).sort();
    expect(risers).toEqual(["l-b2-ap1-b2-ap2", "l-b3-ap1-b3-ap2", "l-sw-2-b1-pc6", "l-sw-main-b1-ap2"]);
  });
  it("ไวไฟ: ปริ้นเตอร์รองรับตามชนิด · ติ๊กเองชนะ", () => {
    const s = seedNetworkMap();
    const p = { id: "p", name: "p", type: "printer", building: "b1", x: 0, y: 0 };
    expect(supportsWifi(s, p)).toBe(true);
    expect(supportsWifi(s, { ...p, wifi: false })).toBe(false);
    expect(supportsWifi(s, { ...p, type: "pc" })).toBe(false);
  });
});

describe("ผังเก่าที่ยังไม่มีชั้น", () => {
  it("parse แล้วได้รายการชั้นจากค่าชั้นของอุปกรณ์ (บน = เลขมาก)", () => {
    const s = seedNetworkMap();
    const old = { ...s, buildings: s.buildings.map(({ floors: _f, ...b }) => b) };
    const p = parseNetScene(JSON.parse(JSON.stringify(old)))!;
    expect(p.buildings.find((b) => b.id === "b1")!.floors!.map((f) => f.id)).toEqual(["2", "1"]);
    expect(p.buildings.find((b) => b.id === "b4")!.floors!.map((f) => f.id)).toEqual(["1"]);
  });
});

describe("สีสาย + ส่วนที่พิมพ์", () => {
  const t = (th: string) => th;
  it("สีที่ตั้งเองชนะสีอัตโนมัติ · ไม่ตั้ง = อัตโนมัติ", () => {
    const s = seedNetworkMap();
    const l = s.links.find((x) => x.id === "l-ups-modem")!;
    expect(linkColor(s, l)).toBe(NET_POWER_COLOR);
    expect(linkColor(s, { ...l, color: "#DC2626" })).toBe("#dc2626");
    expect(autoLinkColor(s, { ...l, color: "#dc2626" })).toBe(NET_POWER_COLOR);
  });
  it("ความหมายของสี: ตั้ง · แก้ · ลบ · โชว์เฉพาะสีที่มีสายใช้", () => {
    let s = seedNetworkMap();
    s = { ...s, links: s.links.map((l, i) => (i === 0 ? { ...l, color: "#dc2626" } : l)) };
    s = setCableColorLabel(s, "#DC2626", "สาย Cat6", "Cat6");
    expect(cableColorLabel(s, "#dc2626", t)).toBe("สาย Cat6");
    s = setCableColorLabel(s, "#123456", "ไม่มีใครใช้");
    expect(usedCableLegend(s).map((c) => c.color)).toEqual(["#dc2626"]);
    expect(networkMapSvg(s, { t })).toContain("สาย Cat6");
    s = setCableColorLabel(s, "#dc2626", "", "");
    expect(cableColorLabel(s, "#dc2626", t)).toBe("");
    expect(netSceneChanges(seedNetworkMap(), s).some((c) => c.label === "สีสาย")).toBe(true);
  });
  it("เลือกพิมพ์เฉพาะส่วน", () => {
    const s = seedNetworkMap();
    const onlyCables = networkMapPrintHtml(s, { t, parts: { map: false, devices: false, cables: true } });
    expect(onlyCables).not.toContain("<svg");
    expect(onlyCables).toContain("ต้นทาง");
    expect(networkMapPrintHtml(s, { t, parts: { map: true, devices: false, cables: false } })).not.toContain("<th>อุปกรณ์</th>");
    expect(networkMapPrintHtml(s, { t, parts: { map: false, devices: false, cables: false } })).toContain("<svg"); // ไม่เลือกเลย = ค่าเริ่มต้น
  });
});
