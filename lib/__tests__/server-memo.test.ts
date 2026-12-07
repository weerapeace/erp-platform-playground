import { describe, expect, it, vi } from "vitest";
import { memoForget, memoQuery, memoTtl } from "@/lib/server-memo";

describe("server-memo", () => {
  it("ถามซ้อนพร้อมกัน key เดียว = ยิงจริงครั้งเดียว + จำภายใน ttl", async () => {
    const fn = vi.fn(async () => 42);
    const [a, b] = await Promise.all([memoTtl("t1", 1000, fn), memoTtl("t1", 1000, fn)]);
    expect([a, b]).toEqual([42, 42]);
    expect(await memoTtl("t1", 1000, fn)).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("พ้น ttl = ถามใหม่", async () => {
    vi.useFakeTimers();
    try {
      const fn = vi.fn(async () => "x");
      await memoTtl("t2", 50, fn);
      vi.advanceTimersByTime(60);
      await memoTtl("t2", 50, fn);
      expect(fn).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  it("พัง = ไม่จำ ครั้งหน้าถามใหม่", async () => {
    let n = 0;
    const fn = vi.fn(async () => { n++; if (n === 1) throw new Error("db down"); return "ok"; });
    await expect(memoTtl("t3", 1000, fn)).rejects.toThrow("db down");
    expect(await memoTtl("t3", 1000, fn)).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("memoQuery คืน {data,error} เหมือนเดิม · error ไม่จำ", async () => {
    const bad = vi.fn(async () => ({ data: null, error: { message: "boom" } }));
    expect(await memoQuery("t4", 1000, bad)).toEqual({ data: null, error: { message: "boom" } });
    const good = vi.fn(async () => ({ data: [1, 2], error: null }));
    expect(await memoQuery("t4", 1000, good)).toEqual({ data: [1, 2], error: null });
    expect(await memoQuery("t4", 1000, good)).toEqual({ data: [1, 2], error: null });
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
  });

  it("memoForget ลืมตาม prefix", async () => {
    const fn = vi.fn(async () => 1);
    await memoTtl("grp:a", 1000, fn);
    memoForget("grp:");
    await memoTtl("grp:a", 1000, fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
