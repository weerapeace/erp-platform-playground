import { describe, expect, it } from "vitest";
import { cleanProgramPatch, myProgramLink, programMessage, recipientsOf, safeLink, uniqIds, type SendRow } from "@/lib/programs";

const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const U3 = "33333333-3333-3333-3333-333333333333";
const P = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const send = (user_id: string, sent_at: string, opened_at: string | null = null, extra: Partial<SendRow> = {}): SendRow =>
  ({ id: `${user_id}-${sent_at}`, program_id: P, user_id, sent_at, opened_at, reminded_at: null, remind_count: 0, line_sent: false, ...extra });

describe("safeLink", () => {
  it("รับ path ในเว็บ และ https", () => {
    expect(safeLink("/downloads/x.zip")).toBe("/downloads/x.zip");
    expect(safeLink("https://example.com/a")).toBe("https://example.com/a");
  });
  it("ไม่รับ javascript: / http: / //host", () => {
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("http://x.com")).toBeNull();
    expect(safeLink("//evil.com/x")).toBeNull();
  });
});

describe("cleanProgramPatch", () => {
  it("สร้างใหม่ต้องมีชื่อ", () => {
    expect(cleanProgramPatch({ kind: "download", url: "/a.zip" }, { creating: true }).error).toMatch(/ชื่อ/);
  });
  it("ดาวน์โหลดต้องมีลิงก์ · NAS ต้องมีที่อยู่", () => {
    expect(cleanProgramPatch({ name: "x", kind: "download" }, { creating: true }).error).toBeTruthy();
    expect(cleanProgramPatch({ name: "x", kind: "nas" }, { creating: true }).error).toBeTruthy();
    expect(cleanProgramPatch({ name: "x", kind: "nas", nas_path: '"Z:\\A\\B"' }, { creating: true })).toEqual({
      patch: { kind: "nas", name: "x", nas_path: "Z:\\A\\B" }, error: null,
    });
  });
  it("แก้บางช่อง = คืนเฉพาะช่องที่ส่งมา", () => {
    expect(cleanProgramPatch({ hidden: true }).patch).toEqual({ hidden: true });
    expect(cleanProgramPatch({ version: "  1.2 " }).patch).toEqual({ version: "1.2" });
  });
  it("ลิงก์ไม่ปลอดภัย = error · วันที่ผิดรูป = null", () => {
    expect(cleanProgramPatch({ url: "javascript:1" }).error).toBeTruthy();
    expect(cleanProgramPatch({ updated_on: "15/12/2026" }).patch.updated_on).toBeNull();
    expect(cleanProgramPatch({ updated_on: "2026-12-15" }).patch.updated_on).toBe("2026-12-15");
  });
});

describe("recipientsOf", () => {
  it("รวมหลายครั้งต่อคน · สถานะ ยังไม่เปิด < เปิดแล้ว < เชื่อมบัญชีแล้ว", () => {
    const r = recipientsOf([
      send(U1, "2026-12-01T00:00:00Z"),
      send(U1, "2026-12-02T00:00:00Z", "2026-12-02T01:00:00Z"),
      send(U2, "2026-12-01T00:00:00Z"),
      send(U3, "2026-12-01T00:00:00Z"),
    ], new Set([U3]), true);
    expect(r.map((x) => [x.user_id, x.status])).toEqual([[U2, "sent"], [U1, "opened"], [U3, "linked"]]);
    expect(r.find((x) => x.user_id === U1)?.sends).toBe(2);
    expect(r.find((x) => x.user_id === U3)?.pending).toBe(false);
    expect(r.find((x) => x.user_id === U1)?.pending).toBe(true);   // เปิดแล้วแต่ยังไม่เชื่อมบัญชี = ยังเตือนได้
  });
  it("โปรแกรมที่ไม่มีการเชื่อมบัญชี: เปิดแล้ว = จบ · ไม่นับ linked", () => {
    const r = recipientsOf([send(U1, "2026-12-01T00:00:00Z", "2026-12-01T02:00:00Z"), send(U2, "2026-12-01T00:00:00Z")], new Set([U1, U2]), false);
    expect(r.find((x) => x.user_id === U1)).toMatchObject({ status: "opened", pending: false });
    expect(r.find((x) => x.user_id === U2)).toMatchObject({ status: "sent", pending: true });
  });
  it("นับครั้งที่เตือนซ้ำ", () => {
    const r = recipientsOf([send(U1, "2026-12-01T00:00:00Z", null, { remind_count: 2, reminded_at: "2026-12-03T00:00:00Z" })], new Set(), false);
    expect(r[0]).toMatchObject({ sends: 3, reminded_at: "2026-12-03T00:00:00Z" });
  });
});

describe("ข้อความ", () => {
  it("มีชื่อ · ข้อความแอดมิน · ที่อยู่ NAS · วิธีใช้ · ลิงก์", () => {
    const m = programMessage({ name: "Louis Batch", kind: "nas", nas_path: "Z:\\P\\LB", howto: "1. รัน" }, "ติดตั้งก่อนศุกร์", "https://x/my-programs?open=1");
    expect(m).toContain("มีโปรแกรมให้ติดตั้ง: Louis Batch");
    expect(m).toContain("ติดตั้งก่อนศุกร์");
    expect(m).toContain("ที่อยู่: Z:\\P\\LB");
    expect(m).toContain("วิธีใช้:\n1. รัน");
    expect(m).toContain("เปิดดู: https://x/my-programs?open=1");
    expect(programMessage({ name: "A", kind: "download", nas_path: null, howto: null }, null, null, true)).toBe("เตือนอีกครั้ง: ติดตั้งโปรแกรม A");
  });
  it("ลิงก์โปรแกรมของฉัน + ตัด id ซ้ำ/ผิดรูป", () => {
    expect(myProgramLink(P)).toBe(`/my-programs?open=${P}`);
    expect(uniqIds([U1, U1, "x", null, U2])).toEqual([U1, U2]);
  });
});
