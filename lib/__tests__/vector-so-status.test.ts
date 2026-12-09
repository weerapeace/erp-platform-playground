import { describe, expect, it } from "vitest";
import { countSoVectorStatus, filterSoVectorFiles, soVectorReadiness, soVectorStatus, soVectorWhen } from "@/lib/vector-editor/so-status";

const f = (o: number, v: number, e: number) => ({ version_count: o + v + e, kind_counts: { original: o, version: v, export: e } });

describe("so-status", () => {
  it("สถานะจากชนิดเวอร์ชัน", () => {
    expect(soVectorStatus(f(1, 0, 0))).toBe("original");
    expect(soVectorStatus(f(1, 2, 0))).toBe("editing");
    expect(soVectorStatus(f(1, 2, 1))).toBe("ready");
    expect(soVectorStatus({ version_count: 3 })).toBe("editing");
    expect(soVectorStatus({ version_count: 1 })).toBe("original");
  });
  it("นับ/กรอง/ความพร้อม", () => {
    const rows = [f(1, 0, 0), f(1, 1, 0), f(1, 1, 1), f(1, 0, 1)];
    expect(countSoVectorStatus(rows)).toEqual({ all: 4, ready: 2, editing: 1, original: 1 });
    expect(filterSoVectorFiles(rows, "ready")).toHaveLength(2);
    expect(filterSoVectorFiles(rows, "all")).toHaveLength(4);
    expect(soVectorReadiness(rows)).toEqual({ ready: 2, total: 4, pct: 50 });
    expect(soVectorReadiness([])).toEqual({ ready: 0, total: 0, pct: 0 });
  });
  it("เวลาไทย วันนี้/เมื่อวาน", () => {
    const now = new Date("2026-12-09T05:00:00Z"); // 12:00 ไทย
    expect(soVectorWhen("2026-12-09T03:12:00Z", now)).toMatch(/^วันนี้ 10:12$/);
    expect(soVectorWhen("2026-12-08T09:40:00Z", now)).toMatch(/^เมื่อวาน 16:40$/);
    expect(soVectorWhen("2026-12-08T18:00:00Z", now)).toMatch(/^วันนี้ 01:00$/); // ข้ามเที่ยงคืน UTC แต่เป็นวันนี้ในไทย
    expect(soVectorWhen("bad", now)).toBe("");
  });
});
