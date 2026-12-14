import { describe, expect, it } from "vitest";
import { MAX_TEAM_PRESETS, activeTeam, applyTeamOp, cleanTeamPresets, trashTeam, type TeamPreset } from "@/lib/photo-fx-team";

const NOW = "2026-12-14T10:00:00.000Z";
let n = 0;
const id = () => `t${++n}`;
const look = { preset: "vintage" as const };
const ok = (r: ReturnType<typeof applyTeamOp>) => { if (!r.ok) throw new Error(r.error); return r; };

describe("photo-fx team presets", () => {
  it("cleans stored value: drops junk, duplicates and eraser data", () => {
    const items = cleanTeamPresets({ items: [
      { id: "a", name: "A", look: { preset: "vintage", erase: { orig: "r2:x", mask: "r2:y" } } },
      { id: "a", name: "dup", look },
      { id: "b", name: "", look },
      { id: "c", name: "C", look: {} },
      "x",
    ] });
    expect(items).toEqual([{ id: "a", name: "A", look: { preset: "vintage" } }]);
    expect(cleanTeamPresets(null)).toEqual([]);
  });
  it("add / edit / remove → trash / restore / purge", () => {
    let all: TeamPreset[] = [];
    all = ok(applyTeamOp(all, { op: "add", name: " ลุคแบรนด์ ", name_en: "Brand", look }, "me", NOW, id)).items;
    expect(all[0]).toMatchObject({ name: "ลุคแบรนด์", name_en: "Brand", created_by: "me" });
    const pid = all[0].id;
    const ed = ok(applyTeamOp(all, { op: "edit", id: pid, name: "ใหม่", name_en: "" }, "me", NOW, id));
    expect(ed.after).toMatchObject({ name: "ใหม่" });
    expect(ed.after?.name_en).toBeUndefined();
    all = ok(applyTeamOp(ed.items, { op: "remove", id: pid }, "me", NOW, id)).items;
    expect(activeTeam(all)).toHaveLength(0);
    expect(trashTeam(all)[0]).toMatchObject({ id: pid, deleted_by: "me" });
    expect(applyTeamOp(all, { op: "edit", id: pid, name: "x" }, "me", NOW, id).ok).toBe(false);
    const back = ok(applyTeamOp(all, { op: "restore", id: pid }, "me", NOW, id)).items;
    expect(activeTeam(back)[0].deleted_at).toBeUndefined();
    expect(applyTeamOp(back, { op: "purge", id: pid }, "me", NOW, id).ok).toBe(false);   // only from trash
    expect(ok(applyTeamOp(all, { op: "purge", id: pid }, "me", NOW, id)).items).toHaveLength(0);
  });
  it("rejects empty name / empty look / over the limit", () => {
    expect(applyTeamOp([], { op: "add", name: "", look }, "", NOW, id).ok).toBe(false);
    expect(applyTeamOp([], { op: "add", name: "x", look: {} }, "", NOW, id).ok).toBe(false);
    const full = Array.from({ length: MAX_TEAM_PRESETS }, (_, i) => ({ id: `p${i}`, name: `P${i}`, look }));
    expect(applyTeamOp(full, { op: "add", name: "x", look }, "", NOW, id).ok).toBe(false);
  });
  it("reorder keeps unknown items at the end and the trash untouched", () => {
    const all: TeamPreset[] = [{ id: "a", name: "A", look }, { id: "b", name: "B", look }, { id: "c", name: "C", look }, { id: "z", name: "Z", look, deleted_at: NOW }];
    const r = ok(applyTeamOp(all, { op: "reorder", ids: ["c", "a"] }, "", NOW, id));
    expect(r.items.map((p) => p.id)).toEqual(["c", "a", "b", "z"]);
  });
});
