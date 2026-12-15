import { describe, it, expect } from "vitest";
import { codeCandidates, codeFromFileName, groupPhotos, autoJoin, addToGroup, mergeGroups, splitGroup, removePhotos, fillDates, addDays, groupIssues, emptyGroup, type PlanPhoto } from "../content-plan-photos";

const ph = (name: string): PlanPhoto => ({ key: `k/${name}`, name, code: codeFromFileName(name) });

describe("codeFromFileName", () => {
  it("reads product codes", () => {
    expect(codeFromFileName("BT01_front.jpg")).toBe("BT01");
    expect(codeFromFileName("kcpb018-2.png")).toBe("KCPB018");
    expect(codeFromFileName("ชุดใหม่ TTM002 ดำ.webp")).toBe("TTM002");
  });
  it("skips camera names", () => {
    expect(codeFromFileName("IMG_0042.jpg")).toBeNull();
    expect(codeFromFileName("DSC01234.JPG")).toBeNull();
    expect(codeFromFileName("PXL20261201.jpg")).toBeNull();
    expect(codeFromFileName("photo.png")).toBeNull();
  });
});

describe("codeCandidates", () => {
  it("tries hyphenated and short codes, longest first", () => {
    expect(codeCandidates("IG-KEY001_1.jpg")).toEqual(["IG-KEY001", "KEY001"]);
    expect(codeCandidates("CTL106-03 front.jpg")).toEqual(["CTL106-03", "CTL106"]);
    expect(codeCandidates("ZT3.png")).toEqual(["ZT3"]);
    expect(codeCandidates("BT01_2.jpg")).toEqual(["BT01"]);
  });
  it("skips camera names", () => {
    expect(codeCandidates("IMG_0042.jpg")).toEqual([]);
    expect(codeCandidates("DSC01234.JPG")).toEqual([]);
  });
});

describe("groupPhotos", () => {
  const list = ["BT01_1.jpg", "BT01_2.jpg", "MB22.jpg", "IMG_1.jpg", "IMG_2.jpg"].map(ph);
  it("by product → unknown last", () => {
    const g = groupPhotos(list, "product");
    expect(g.map((x) => [x.code, x.photos.length])).toEqual([["BT01", 2], ["MB22", 1], [null, 2]]);
  });
  it("each / all", () => {
    expect(groupPhotos(list, "each")).toHaveLength(5);
    expect(groupPhotos(list, "all")).toHaveLength(1);
    expect(groupPhotos([], "all")).toEqual([]);
  });
});

describe("join / merge / split", () => {
  const base = groupPhotos(["BT01_1.jpg", "MB22.jpg"].map(ph), "product");
  it("auto-joins same code, returns the rest", () => {
    const r = autoJoin(base, ["BT01_9.jpg", "ZZ99.jpg", "IMG_3.jpg"].map(ph));
    expect(r.joined).toBe(1);
    expect(r.groups[0].photos).toHaveLength(2);
    expect(r.rest.map((p) => p.name)).toEqual(["ZZ99.jpg", "IMG_3.jpg"]);
  });
  it("uses the picked product code", () => {
    const g = [{ ...emptyGroup([ph("IMG_1.jpg")]), product: { id: "p", code: "XY10", name: "x" } }];
    expect(autoJoin(g, [ph("xy10-a.jpg")]).joined).toBe(1);
  });
  it("adds without duplicates", () => {
    const g = addToGroup(base, base[1].id, [ph("MB22.jpg"), ph("x.jpg")]);
    expect(g[1].photos).toHaveLength(2);
  });
  it("merges into the first picked", () => {
    const m = mergeGroups(base, new Set([base[1].id, base[0].id]));
    expect(m).toHaveLength(1);
    expect(m[0].id).toBe(base[0].id);
    expect(m[0].photos).toHaveLength(2);
    expect(mergeGroups(base, new Set([base[0].id]))).toBe(base);
  });
  it("splits ticked photos into a new group after it", () => {
    const g = groupPhotos(["BT01_1.jpg", "BT01_2.jpg", "BT01_3.jpg"].map(ph), "product");
    const r = splitGroup(g, g[0].id, new Set(["k/BT01_2.jpg"]));
    expect(r.groups.map((x) => x.photos.length)).toEqual([2, 1]);
    expect(r.groups[1].code).toBe("BT01");
    expect(splitGroup(g, g[0].id, new Set(g[0].photos.map((p) => p.key))).newId).toBeNull();
  });
  it("removing the last photo drops the group", () => {
    expect(removePhotos(base, new Set(["k/MB22.jpg"]))).toHaveLength(1);
  });
});

describe("dates", () => {
  it("adds days across months", () => { expect(addDays("2026-12-31", 1)).toBe("2027-01-01"); });
  it("fills one plan per day after the last used date", () => {
    const g = groupPhotos(["A1B.jpg", "BT01.jpg", "MB22.jpg"].map(ph), "each");
    g[0].date = "2026-12-20";
    expect(fillDates(g, "2026-12-16").map((x) => x.date)).toEqual(["2026-12-20", "2026-12-21", "2026-12-22"]);
    expect(fillDates(groupPhotos([ph("BT01.jpg")], "all"), "2026-12-16")[0].date).toBe("2026-12-16");
  });
  it("issues", () => {
    expect(groupIssues({ ...emptyGroup([]), date: "2026-01-01" }, "2026-12-15")).toEqual(["no_photo", "no_title", "past"]);
  });
});
