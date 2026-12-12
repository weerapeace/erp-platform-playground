import { describe, expect, it } from "vitest";
import {
  seedNetworkMap, parseNetScene, portsUsed, portAlerts, pathToInternet, meshSummary, looksLikeSecret,
  trashDevice, restoreDevice, purgeDevice, buildingAt, netSceneChanges, networkMapSvg, hasLink, liveLinks,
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
    for (const d of s.devices) expect(buildingAt(s, d.x + 5, d.y + 5)).toBe(d.building);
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
