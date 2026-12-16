import { describe, expect, it } from "vitest";
import { BUILTIN_ALERTS, builtinLineBoxes, builtinNeedsSetup, builtinOn, type BuiltinState } from "@/lib/builtin-alerts";
import { NOTIFY_BELL_SWITCH_EVENTS, NOTIFY_LABEL_EN, NOTIFY_TOPICS } from "@/lib/flow-map-notify";
import { LINE_ALL_EVENTS } from "@/lib/line-registry";
import { DISCORD_EVENTS, isDiscordEventKey } from "@/lib/discord-events";

describe("built-in alerts registry", () => {
  it("every switch points at a real, switchable store", () => {
    for (const a of BUILTIN_ALERTS) for (const c of a.channels) {
      if (c.sw.kind === "bell") for (const e of c.sw.events) expect(NOTIFY_BELL_SWITCH_EVENTS.has(e), `${a.id} ${e}`).toBe(true);
      if (c.sw.kind === "line") expect(LINE_ALL_EVENTS).toContain(c.sw.event);
      if (c.sw.kind === "discord") expect(isDiscordEventKey(c.sw.key), c.sw.key).toBe(true);
    }
  });
  it("reject / revise bells can now be switched off", () => {
    expect(NOTIFY_BELL_SWITCH_EVENTS.has("task_reject")).toBe(true);
    expect(NOTIFY_BELL_SWITCH_EVENTS.has("task_revise")).toBe(true);
  });
  it("on / needs-setup logic", () => {
    const s: BuiltinState = { bellOff: { task_mention: true }, lineOff: {}, lineSlots: { production: true }, discord: { desc_done: { on: false, channel: null, channel_id: null } }, ready: { on: true, channel: "x", channel_id: "1" }, review: { on: true }, discordAll: true, lineAll: true };
    expect(builtinOn({ kind: "bell", events: ["task_mention"] }, s)).toBe(false);
    expect(builtinOn({ kind: "bell", events: ["task_approve", "task_reject"] }, s)).toBe(true);
    expect(builtinNeedsSetup({ kind: "discord", key: "desc_done" }, s)).toBe(true);
    expect(builtinNeedsSetup({ kind: "line", event: "new_task" }, s)).toBe(true);
    expect(builtinNeedsSetup({ kind: "ready" }, s)).toBe(false);
    expect(builtinNeedsSetup({ kind: "line", event: "wo_dispatched", slot: "production" }, s)).toBe(false);
    expect(builtinNeedsSetup({ kind: "line", event: "qc_pending", slot: "qc" }, s)).toBe(true);
  });
  it("every LINE event shows somewhere", () => {
    const shown = new Set(BUILTIN_ALERTS.flatMap((a) => a.channels.map((c) => (c.sw.kind === "line" ? c.sw.event : ""))));
    for (const e of LINE_ALL_EVENTS) expect(shown.has(e), e).toBe(true);
  });
  it("every Discord event shows in the all-systems list", () => {
    const shown = new Set(BUILTIN_ALERTS.filter((a) => a.flow === "discord").map((a) => a.id));
    for (const e of DISCORD_EVENTS) expect(shown.has(`discord_${e.key}`), e.key).toBe(true);
  });
  it("LINE badges sit on the right boxes and hide when off / no group", () => {
    const s: BuiltinState = { bellOff: {}, lineOff: {}, lineSlots: { creative: true }, discord: {}, ready: { on: false, channel: null, channel_id: null }, review: { on: false }, discordAll: true, lineAll: true };
    expect(builtinLineBoxes("task", s, "todo", false)).toEqual({ todo: ["สร้างงานใหม่"], need_review: ["ส่งตรวจ (กดส่งงาน)", "งานย่อย: มอบ / ขอเข้าร่วม / ส่งงาน"] });
    expect(builtinLineBoxes("task", { ...s, lineOff: { new_task: true } }, "todo", true)).toEqual({ need_review: ["Sent for review (Submit)", "Subtasks: assigned / joined / submitted"] });
    expect(builtinLineBoxes("task", { ...s, lineSlots: {} }, "todo", false)).toEqual({});
  });
  it("every notification topic has an English name", () => {
    for (const x of NOTIFY_TOPICS) expect(NOTIFY_LABEL_EN[x.id], x.id).toBeTruthy();
  });
});
