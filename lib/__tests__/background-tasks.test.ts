import { describe, expect, it, vi } from "vitest";
import { runBackgroundTask, getBgTasks, dismissBgTask, hasRunningBgTasks } from "@/lib/background-tasks";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("background tasks (งานเบื้องหลัง + กล่องมุมจอ)", () => {
  it("ขั้นที่กำลังทำ + ปุ่มจากผลลัพธ์ (เช่น เปิดโพสต์)", async () => {
    let release!: () => void;
    const open = vi.fn();
    runBackgroundTask({ label: "โพสต์", total: 3, run: async (report) => { report(2, 3, "ส่งขึ้น Facebook"); await new Promise<void>((r) => { release = r; }); return { ok: 1, action: { label: "เปิดโพสต์", run: open } }; } });
    await flush();
    const t = getBgTasks().at(-1)!;
    expect(t.step).toBe("ส่งขึ้น Facebook");
    expect(hasRunningBgTasks()).toBe(true);
    release(); await flush(); await flush();
    const done = getBgTasks().find((x) => x.id === t.id)!;
    expect(done.status).toBe("success");
    expect(done.action?.label).toBe("เปิดโพสต์");
    dismissBgTask(t.id);
  });
  it("พลาด = ปุ่มลองใหม่ + ค้างกล่องไว้ (keepOnError)", async () => {
    vi.useFakeTimers();
    runBackgroundTask({ label: "โพสต์", keepOnError: true, errorAction: { label: "ลองใหม่", run: () => {} }, run: async () => { throw new Error("โทเคนหมดอายุ"); } });
    await vi.advanceTimersByTimeAsync(1);
    const t = getBgTasks().at(-1)!;
    expect(t.status).toBe("error");
    expect(t.message).toBe("โทเคนหมดอายุ");
    expect(t.action?.label).toBe("ลองใหม่");
    await vi.advanceTimersByTimeAsync(20000);
    expect(getBgTasks().some((x) => x.id === t.id)).toBe(true);
    dismissBgTask(t.id);
    vi.useRealTimers();
  });
});
