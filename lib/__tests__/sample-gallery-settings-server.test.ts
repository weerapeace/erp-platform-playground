import { beforeEach, describe, expect, it, vi } from "vitest";
const audit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audit", async (orig) => ({ ...(await orig<object>()), writeAudit: audit }));
import { defaultSettings } from "@/lib/sample-gallery-settings";
import { brandSettings, saveBrandSettings } from "@/lib/sample-gallery-settings-server";

const B = "00000000-0000-4000-8000-0000000000ff", who = { id: null, name: "ทีม" };
type Row = { brand_id: string; settings: unknown; version: number };
/** ตารางจำลอง 1 แถว · missing = ยังไม่ได้เพิ่มตาราง · before = มีคนบันทึกแทรกหลังอ่าน */
function fake(o: { row?: Row; missing?: boolean; before?: () => void }) {
  const st = { row: o.row ?? null as Row | null };
  const from = () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => (o.missing ? { data: null, error: { code: "42P01", message: "x" } } : { data: st.row && { ...st.row }, error: null }) }) }),
    insert: (r: Row) => ({ select: async () => { o.before?.(); if (st.row) return { data: null, error: { code: "23505", message: "dup" } }; st.row = r; return { data: [{ version: r.version }], error: null }; } }),
    update: (r: Row) => ({ eq: () => ({ eq: (_c: string, v: number) => ({ select: async () => { o.before?.(); if (st.row?.version !== v) return { data: [], error: null }; st.row = { ...st.row, ...r }; return { data: [{ version: r.version }], error: null }; } }) }) }),
  });
  return { st, admin: { from } as unknown as Parameters<typeof brandSettings>[0] };
}
const send = (version: number, title = "ใหม่") => ({ brand_id: B, version, settings: { ...defaultSettings(), title } });

describe("บันทึกค่ากลางหน้าลูกค้า", () => {
  beforeEach(() => audit.mockClear());
  it("ยังไม่มีตาราง = ค่าเริ่มต้น เปิดหน้าได้ แต่บันทึกบอกตรง ๆ", async () => {
    const { admin } = fake({ missing: true });
    expect(await brandSettings(admin, B)).toEqual({ ready: false, settings: defaultSettings(), version: 0 });
    await expect(saveBrandSettings(admin, send(0), who)).rejects.toThrow("ยังบันทึกไม่ได้");
    expect(audit).not.toHaveBeenCalled();
  });
  it("บันทึกครั้งแรกและครั้งต่อไป รุ่นเพิ่มทีละ 1 + ลงประวัติเฉพาะที่เปลี่ยน", async () => {
    const { admin, st } = fake({});
    expect((await saveBrandSettings(admin, send(0), who)).version).toBe(1);
    expect((await saveBrandSettings(admin, send(1, "สอง"), who)).version).toBe(2);
    expect(st.row).toMatchObject({ brand_id: B, version: 2, settings: { title: "สอง" } });
    expect(JSON.stringify(audit.mock.calls[1][1].metadata.changes)).toContain("สอง");
    expect(JSON.stringify(audit.mock.calls[1][1].metadata.changes)).not.toContain("intro");
  });
  it("รุ่นเก่า หรือมีคนบันทึกแทรก = ไม่ทับของเขา", async () => {
    const old = fake({ row: { brand_id: B, settings: {}, version: 3 } });
    await expect(saveBrandSettings(old.admin, send(2), who)).rejects.toThrow("มีคนอื่นเพิ่งบันทึก");
    const race = fake({ row: { brand_id: B, settings: {}, version: 3 }, before: () => { race.st.row = { brand_id: B, settings: { title: "ของเขา" }, version: 4 }; } });
    await expect(saveBrandSettings(race.admin, send(3), who)).rejects.toThrow("มีคนอื่นเพิ่งบันทึก");
    expect(race.st.row).toMatchObject({ version: 4, settings: { title: "ของเขา" } });
    const first = fake({ before: () => { first.st.row = { brand_id: B, settings: {}, version: 1 }; } });
    await expect(saveBrandSettings(first.admin, send(0), who)).rejects.toThrow("มีคนอื่นเพิ่งบันทึก");
    expect(audit).not.toHaveBeenCalled();
  });
});
