import { describe, expect, it } from "vitest";
import { NO_DEPT, cleanSeatLayout, seatAddTable, seatMove, seatRemoveTable, seatRenameTable, seatRooms } from "@/lib/seat-layout";

const people = [{ id: "a", department_id: "d1" }, { id: "b", department_id: "d1" }, { id: "c", department_id: "d2" }, { id: "e", department_id: null }];

describe("seat layout", () => {
  it("unseated people go to their real department room", () => {
    const v = seatRooms({ rooms: {} }, ["d1", "d2"], people);
    expect(v.find((r) => r.id === "d1")?.unseated).toEqual(["a", "b"]);
    expect(v.find((r) => r.id === NO_DEPT)?.unseated).toEqual(["e"]);
  });
  it("moving across rooms keeps the real department untouched and seats once", () => {
    let l = seatAddTable({ rooms: {} }, "d2", { id: "t1", name: "โต๊ะ 1", seats: [] });
    l = seatMove(l, "a", "d2", "t1");
    l = seatMove(l, "a", "d2", "t1", 0);
    const v = seatRooms(l, ["d1", "d2"], people);
    expect(v.find((r) => r.id === "d2")?.tables[0].people).toEqual(["a"]);
    expect(v.find((r) => r.id === "d1")?.unseated).toEqual(["b"]);
  });
  it("removing a table returns its people to their own department", () => {
    let l = seatAddTable({ rooms: {} }, "d1", { id: "t1", name: "x", seats: ["a", "c"] });
    l = seatRemoveTable(l, "d1", "t1");
    const v = seatRooms(l, ["d1", "d2"], people);
    expect(v.find((r) => r.id === "d2")?.unseated).toEqual(["c"]);
  });
  it("rename keeps old name when blank; resigned people hidden; clean drops duplicates", () => {
    let l = seatAddTable({ rooms: {} }, "d1", { id: "t1", name: "โต๊ะ", seats: ["a", "zzz"] });
    l = seatRenameTable(l, "d1", "t1", "  ", "Desk");
    expect(l.rooms.d1.tables[0]).toMatchObject({ name: "โต๊ะ", name_en: "Desk" });
    expect(seatRooms(l, ["d1"], people)[0].tables[0].people).toEqual(["a"]);
    const c = cleanSeatLayout({ rooms: { d1: { tables: [{ id: "t1", name: "x", seats: ["a"] }, { id: "t2", name: "y", seats: ["a", 5] }] } } });
    expect(c.rooms.d1.tables[1].seats).toEqual([]);
    expect(cleanSeatLayout("bad")).toEqual({ rooms: {} });
  });
});
