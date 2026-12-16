import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { choiceIndexFromKey } from "@/lib/packing";
import { ICON_MEANINGS } from "@/lib/icon-registry";

describe("big-choice keyboard", () => {
  it("1-9 → index, only within count", () => {
    expect(choiceIndexFromKey({ key: "1" }, 5)).toBe(0);
    expect(choiceIndexFromKey({ key: "5" }, 5)).toBe(4);
    expect(choiceIndexFromKey({ key: "6" }, 5)).toBeNull();
    expect(choiceIndexFromKey({ key: "0" }, 5)).toBeNull();
    expect(choiceIndexFromKey({ key: "a" }, 5)).toBeNull();
  });
  it("ignores keys with Ctrl/Meta/Alt", () => {
    expect(choiceIndexFromKey({ key: "1", ctrlKey: true }, 5)).toBeNull();
    expect(choiceIndexFromKey({ key: "1", metaKey: true }, 5)).toBeNull();
    expect(choiceIndexFromKey({ key: "1", altKey: true }, 5)).toBeNull();
  });
  it("every icon used by the two popups exists in the central icon set", () => {
    const keys = new Set(ICON_MEANINGS.map((m) => m.key));
    const src = readFileSync("components/packing-station/manual-tick.tsx", "utf8") + readFileSync("components/packing-station/index.tsx", "utf8");
    const used = [...src.matchAll(/(?:REASON_ICON|PROBLEM_ICON): Record<string, string> = \{([^}]+)\}/g)].flatMap((m) => [...m[1].matchAll(/:\s*"([a-z-]+)"/g)].map((x) => x[1]));
    expect(used.length).toBe(9);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });
});
