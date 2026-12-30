import { describe, expect, it } from "vitest";
import { DEFAULT_FILE_KINDS, applyFileKinds, cleanFileKinds, fileKindData, fileKindOwnName, fileKindProblems, fileKindView, findPlaceNode, newFileKindKey, readFileKindSet, searchFileSubs, sidesBetween, stillIconValue } from "@/lib/file-kinds";
import { flowSceneToHtml } from "@/components/flowchart-board/export-html";
import { FILE_SUB_BOX, cloneFlowSceneAt, handlePoint, itemHandleId, refitIconBox, setFileSubsFold, freeSpotNear, setFileExtsShown, isIconValue, makeFlowNode, parseFlowScene, type FlowScene } from "@/lib/flowchart";
import { erpIconDef } from "@/lib/erp-icons";
import { LOTTIE_OSS } from "@/lib/lottie-oss";

const th = (a: string) => a;
const en = (_: string, b: string) => b;
const banner = DEFAULT_FILE_KINDS[0];
const at = { x: 0, y: 0 };

describe("ประเภทงานของไฟล์", () => {
  it("ชุดเริ่มต้นใช้ได้ทุกตัว + ไอคอนมีจริงในคลัง", () => {
    expect(cleanFileKinds(DEFAULT_FILE_KINDS)).toEqual(DEFAULT_FILE_KINDS);
    const lt = new Set(LOTTIE_OSS.map((x) => x.key));
    for (const k of DEFAULT_FILE_KINDS) {
      expect(isIconValue(k.icon)).toBe(true);
      expect(lt.has(k.icon.replace("a:lt-", "").split("#")[0])).toBe(true);
      const still = stillIconValue(k.icon, (x) => !!erpIconDef(x));
      expect(erpIconDef(still.slice(2).split("#")[0])).toBeTruthy();
      expect(still.endsWith(k.icon.slice(-7))).toBe(true);
    }
  });
  it("ไม่เคยตั้ง = ชุดเริ่มต้น · ค่าเสียถูกตัด", () => {
    expect(readFileKindSet(null)).toEqual({ rev: 0, kinds: DEFAULT_FILE_KINDS });
    expect(cleanFileKinds([{ key: "A B", name: "x" }, { key: "a", name: " " }, { key: "b", name: "ข", icon: "javascript:1", place: "zzz", exts: ["PSD", 1] }, { key: "b", name: "ซ้ำ" }]))
      .toEqual([{ key: "b", name: "ข", name_en: "", icon: "i:file-text", exts: ["psd"], place: "", subs: [] }]);
  });
  it("ชื่อซ้ำ/ว่างฟ้อง · ที่อยู่ในถังขยะไม่นับ", () => {
    const k = (key: string, name: string, hidden?: boolean) => ({ ...banner, key, name, hidden });
    expect(fileKindProblems([k("a", "โลโก้"), k("b", " โลโก้ "), k("c", ""), k("d", "โลโก้", true)])).toEqual({ b: "duplicate", c: "empty" });
  });
  it("กล่องเก็บ-โหลดกลับ-ทำซ้ำ ข้อมูลอยู่ครบ", () => {
    const n = makeFlowNode("file", at, th, fileKindData(banner));
    const s = parseFlowScene(JSON.parse(JSON.stringify({ kind: "flowchart", nodes: [n], edges: [] })))!;
    expect(s.nodes[0].data).toMatchObject({ fileKind: "banner", kindLabel: "แบนเนอร์", label: "แบนเนอร์", exts: ["psd", "jpg"], icon: banner.icon });
    expect(cloneFlowSceneAt(s, s).nodes[0].data.fileKind).toBe("banner");
  });
  it("เปลี่ยนชื่อประเภท → กล่องตาม · ชื่อที่ตั้งเองคงไว้ · ประเภทหาย = ใช้สำเนา", () => {
    const kinds = [{ ...banner, name: "ป้ายโฆษณา", name_en: "Ads", icon: "i:photo", exts: ["png"] }];
    const auto = makeFlowNode("file", at, th, fileKindData(banner)).data;
    const own = makeFlowNode("file", at, th, fileKindData(banner, "แบนเนอร์ 12.12")).data;
    expect(fileKindView(auto, kinds, th)).toEqual({ label: "ป้ายโฆษณา", icon: "i:photo", exts: [] });
    expect(fileKindView({ ...auto, showExts: true }, kinds, th)!.exts).toEqual(["png"]);
    expect(fileKindView(auto, kinds, en)!.label).toBe("Ads");
    expect(fileKindView(own, kinds, en)!.label).toBe("Ads\nแบนเนอร์ 12.12");
    expect(fileKindView(own, [], th)!.label).toBe("แบนเนอร์\nแบนเนอร์ 12.12");
    expect([fileKindOwnName(auto), fileKindOwnName(own)]).toEqual(["", "แบนเนอร์ 12.12"]);
    expect(fileKindView(auto, [], th)).toMatchObject({ label: "แบนเนอร์", icon: banner.icon });
    expect(fileKindView({ label: "x", exts: ["jpg"] }, kinds, th)).toBeNull();
    const s = { kind: "flowchart", v: 1, nodes: [{ ...makeFlowNode("file", at, th), data: auto }], edges: [] } as FlowScene;
    expect(applyFileKinds(s, kinds, th).nodes[0].data.label).toBe("ป้ายโฆษณา");
    expect(s.nodes[0].data.label).toBe("แบนเนอร์");
  });
  it("เปิด/ปิดนามสกุล: เก็บค่าไว้ครบ กล่องยืด/หดกลับเท่าเดิม", () => {
    const n = makeFlowNode("file", at, th, fileKindData(banner));
    const on = setFileExtsShown(n, true)!;
    expect(on.height).toBeGreaterThan(n.height);
    const saved = parseFlowScene(JSON.parse(JSON.stringify({ kind: "flowchart", nodes: [{ ...n, ...on }], edges: [] })))!.nodes[0];
    expect(saved.data).toMatchObject({ showExts: true, exts: ["psd", "jpg"] });
    const off = setFileExtsShown({ ...n, ...on }, false)!;
    expect(off).toEqual({ data: n.data, width: n.width, height: n.height });
    expect(setFileExtsShown(makeFlowNode("step", at, th), true)).toBeNull();
  });
  it("หากล่องที่เก็บใกล้สุด รวมกล่องที่พิมพ์ชื่อเอง", () => {
    const far = { ...makeFlowNode("storage", { x: 900, y: 0 }, th, { place: "nas" }), id: "far" };
    const near = { ...makeFlowNode("storage", { x: 200, y: 0 }, th, { label: "NAS ออฟฟิศ" }), id: "near" };
    expect(findPlaceNode([far, near], "nas", at)).toBe("near");
    expect(findPlaceNode([far], "drive", at)).toBeNull();
  });
  it("วางกล่องใหม่ไม่ทับของเดิม", () => {
    const size = { w: 180, h: 160 };
    expect(freeSpotNear({ x: 0, y: 0 }, size, [])).toEqual({ x: 0, y: 0 });
    const others: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const s = freeSpotNear({ x: 0, y: 0 }, size, others);
      const r = { x: s.x - 90, y: s.y - 80, ...size };
      expect(others.some((o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y)).toBe(false);
      others.push(r);
    }
  });
  it("ด้านของเส้นตามตำแหน่งจริง", () => {
    const b = (x: number, y: number) => ({ x, y, w: 100, h: 100 });
    expect(sidesBetween(b(0, 0), b(-400, 50))).toEqual({ from: "l", to: "r" });
    expect(sidesBetween(b(0, 0), b(50, 400))).toEqual({ from: "b", to: "t" });
  });
  const product = { ...DEFAULT_FILE_KINDS[1], place: "nas", subs: DEFAULT_FILE_KINDS[1].subs.map((x) => (x.key === "description" ? { ...x, place: "drive" } : x)) };
  const box = (keys: string[], show = true) => makeFlowNode("file", at, th, fileKindData(product, "KCPB018", show, keys));
  const reload = (n: ReturnType<typeof box>) => parseFlowScene(JSON.parse(JSON.stringify({ kind: "flowchart", nodes: [n], edges: [] })))!.nodes[0];
  it("ประเภทย่อย: ทุกประเภทมีชุดตั้งต้น · ที่เก็บของแถว ว่าง = ตามประเภท · เก็บ-โหลดกลับครบ", () => {
    for (const k of DEFAULT_FILE_KINDS) { expect(k.subs.length).toBeGreaterThan(1); expect(fileKindProblems([k])).toEqual({}); }
    expect(newFileKindKey("s")).toMatch(/^[a-z0-9_-]{1,40}$/);
    const n = box(["raw", "description"]);
    expect(n.data.subs).toEqual([{ key: "raw", name: "ไฟล์ RAW", exts: ["cr2"], place: "nas" }, { key: "description", name: "Description", exts: ["docx"], place: "drive" }]);
    expect(n.height).toBe(FILE_SUB_BOX.head + 2 * FILE_SUB_BOX.row + FILE_SUB_BOX.pad);
    expect(reload(n)).toEqual(n);
    const bad = reload({ ...n, data: { ...n.data, subs: [{ key: "A B", name: "x" }, { key: "raw", name: " " }, { key: "ok", name: "ดี", place: "zzz" }] } });
    expect(bad.data.subs).toEqual([{ key: "ok", name: "ดี" }]);
  });
  it("ประเภทย่อย: แก้ชื่อ/ลำดับที่ชุดกลาง กล่องตาม · ตัวที่หายใช้สำเนา · ซ่อนนามสกุลได้", () => {
    const d = box(["sku_image", "raw"]).data;
    const kinds = [{ ...product, subs: [{ ...product.subs[2], name: "ดิบ", name_en: "Raw", exts: ["dng"], place: "" }] }];
    expect(fileKindView(d, kinds, en)!.subs).toEqual([{ key: "raw", name: "Raw", exts: ["dng"], place: "nas" }, { key: "sku_image", name: "รูป SKU", exts: ["psd", "jpg"], place: "nas" }]);
    expect(fileKindView({ ...d, showExts: undefined }, kinds, th)!.subs!.every((r) => !r.exts!.length)).toBe(true);
  });
  it("ประเภทย่อย: จุดเริ่มเส้นตรงแถว · พับแล้วรวมที่หัวกล่อง กางกลับเท่าเดิม", () => {
    const n = box(["sku_image", "raw"]);
    expect(handlePoint(n, itemHandleId("raw", "r"))).toEqual({ x: n.position.x + n.width, y: n.position.y + 52 + 28 + 14, side: "r" });
    const f = setFileSubsFold(n, true)!;
    expect(f.height).toBe(FILE_SUB_BOX.head);
    expect(handlePoint({ ...n, ...f }, itemHandleId("raw", "l"))).toEqual({ x: n.position.x, y: n.position.y + 26, side: "l" });
    expect(reload({ ...n, ...f }).data.subsFold).toBe(true);
    expect(setFileSubsFold({ ...n, ...f }, false)).toEqual({ data: n.data, width: n.width, height: n.height });
    expect(setFileSubsFold(makeFlowNode("file", at, th, fileKindData(banner)), true)).toBeNull();
  });
  it("ประเภทย่อย: เปลี่ยนเป็นกล่องธรรมดา/มีรายการ ขนาดพอดีทั้งสองทาง", () => {
    const plain = makeFlowNode("file", at, th, fileKindData(product)), list = box(["raw"]);
    expect(refitIconBox(list, plain.data)).toEqual({ width: plain.width, height: plain.height });
    expect(refitIconBox(plain, list.data)).toEqual({ width: list.width, height: list.height });
  });
  it("ประเภทย่อย: ชื่อว่าง/ซ้ำในประเภทเดียวกันฟ้อง · ซ้ำข้ามประเภทได้", () => {
    const k = { ...banner, subs: [{ ...product.subs[0], key: "a" }, { ...product.subs[0], key: "b" }, { ...product.subs[0], key: "c", name: "" }, { ...product.subs[0], key: "d", hidden: true }] };
    expect(fileKindProblems([k, product])).toEqual({ "banner/b": "duplicate", "banner/c": "empty" });
  });
  it("ค้นหาประเภทย่อย: ชื่อไทย/อังกฤษ/นามสกุล รวมข้ามประเภท", () => {
    const a = { ...box(["raw"]), id: "a" }, b = { ...makeFlowNode("file", at, th, fileKindData(DEFAULT_FILE_KINDS[5], "", false, ["raw", "final"])), id: "b" };
    expect(searchFileSubs([a, b], [product, DEFAULT_FILE_KINDS[5]], "raw", th)).toEqual([{ name: "ไฟล์ RAW", ids: ["a", "b"] }]);
    expect(searchFileSubs([a, b], null, "cr2", th)[0].ids).toEqual(["a", "b"]);
    expect(searchFileSubs([a, b], null, " ", th)).toEqual([]);
  });
  it("บันทึกเป็นรูป: ชื่อประเภทอยู่เหนือชื่อเอง · มีทุกแถว + ที่เก็บ · พับแล้วไม่มีแถว", () => {
    const n = box(["raw", "description"]);
    const html = (x: typeof n) => flowSceneToHtml(applyFileKinds({ kind: "flowchart", v: 1, nodes: [x], edges: [] }, [product], th)).html;
    const h = html(n);
    expect(h.indexOf("สินค้าใหม่")).toBeGreaterThan(-1);
    expect(h.indexOf("KCPB018")).toBeGreaterThan(h.indexOf("สินค้าใหม่"));
    expect(h).toContain("ไฟล์ RAW"); expect(h).toContain("→ NAS");
    expect(html({ ...n, ...setFileSubsFold(n, true)! })).not.toContain("ไฟล์ RAW");
    const own = makeFlowNode("file", at, th, fileKindData(banner, "12.12"));
    expect(html(own).indexOf("12.12")).toBeGreaterThan(html(own).indexOf("แบนเนอร์"));
  });
});
