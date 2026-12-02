"use client";

/**
 * 🏭 คลัง 3D (/inventory/layout) — ผังคลังหลายสาขา / หลายตึก / หลายชั้น แบบ 3 มิติ
 *   ภาพรวมทุกตึก → แตะตึก = ทุกชั้นลอยซ้อนกัน → แตะชั้น = ผังชั้น (ชั้นวาง × ระดับ × ช่อง)
 *   โหมด "จัดผัง" (สิทธิ์ stock.layout_edit — แค่หัวหน้า): ลากย้าย · เพิ่ม/แก้/ลบ ตึก ชั้น ชั้นวาง โซนพื้น · คัดลอกผังชั้น · ถังขยะ · ย้อนกลับ (Ctrl+Z)
 *   บันทึกอัตโนมัติหลังแก้ ~0.5 วินาที (API /api/inventory/layout ส่งทั้งชุดของระดับนั้น → ย้อนกลับ = ส่งชุดเดิมซ้ำ)
 * ตัวหน้า = page.tsx (เช็กสิทธิ์ stock.view แล้วเรียก WarehouseView)
 * รอบ 1 = ผังอย่างเดียว · ของในช่อง/ป้าย QR/ใบหยิบ/นับรายชั้น = รอบถัดไป · คู่มือ docs/warehouse-layout-3d.md
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { Warehouse3D, siteModel, buildingModel, floorModel, parsePick } from "@/components/warehouse-3d";
import {
  canPlace, findFreeSpot, nextBuildingCode, nextFloorName, nextRackCode, copyFloorLayout, ZONE_KIND_LABEL,
  type WhLayoutResponse, type WhLayoutTree, type WhBuilding, type WhFloor, type WhRack, type WhFloorZone, type WhSite, type WhTrashItem, type WhZoneKind,
} from "@/lib/warehouse-layout";
import { ViewPanel, EditPanel, type EditApi, type Sel } from "./panels";

type Level = "site" | "building" | "floor";
type Nav = { level: Level; siteId: string | null; buildingId: string | null; floorId: string | null };
type Target = { kind: "sites" } | { kind: "site" | "building" | "floor"; id: string };
const RANK = { sites: 0, site: 1, building: 2, floor: 3 } as const;
const tKey = (t: Target) => (t.kind === "sites" ? "sites" : `${t.kind}:${t.id}`);
const newId = () => crypto.randomUUID();
const pickTree = (d: WhLayoutResponse): WhLayoutTree => ({ sites: d.sites, buildings: d.buildings, floors: d.floors, racks: d.racks, zones: d.zones });

function readNavFromUrl(): Partial<Nav> {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  return { siteId: q.get("site"), buildingId: q.get("b"), floorId: q.get("f") };
}

export function WarehouseView() {
  const toast = useToast();
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nav, setNav] = useState<Nav>({ level: "site", siteId: null, buildingId: null, floorId: null });
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [sel, setSel] = useState<Sel>(null);
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [undoCount, setUndoCount] = useState(0);
  const dataRef = useRef<WhLayoutResponse | null>(null);
  dataRef.current = data;
  const undoStack = useRef<{ tree: WhLayoutTree; targets: Target[]; label: string }[]>([]);
  const pending = useRef(new Map<string, Target>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);
  const version = useRef(0);

  // ── โหลด ──────────────────────────────────────────────────────────────────
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await apiFetch("/api/inventory/layout");
      const json = (await res.json()) as WhLayoutResponse;
      if (!res.ok || json.error) throw new Error(json.error ?? "โหลดไม่ได้");
      setData(json); setError(null);
      setNav((n) => {
        // ครั้งแรก = เปิดตามลิงก์ (?site=&b=&f=) · ครั้งต่อไป = อยู่ที่เดิม ถ้าที่เดิมหายไป (ถูกลบ) ถอยขึ้นหนึ่งระดับ
        const first = !n.siteId;
        const want = first ? { ...n, ...readNavFromUrl() } : n;
        const siteId = json.sites.some((s) => s.id === want.siteId) ? want.siteId! : json.sites[0]?.id ?? null;
        const b = json.buildings.find((x) => x.id === want.buildingId && x.site_id === siteId);
        const f = b ? json.floors.find((x) => x.id === want.floorId && x.building_id === b.id) : undefined;
        let level: Level = first ? (f ? "floor" : b ? "building" : "site") : n.level;
        if (level === "floor" && !f) level = b ? "building" : "site";
        if (level === "building" && !b) level = "site";
        return { level, siteId, buildingId: b?.id ?? null, floorId: f?.id ?? null };
      });
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // จำตำแหน่งที่ดูอยู่ไว้ในลิงก์ (รีเฟรช/ส่งลิงก์ให้คนอื่น = เปิดที่เดิม)
  useEffect(() => {
    if (!nav.siteId) return;
    const q = new URLSearchParams(window.location.search);
    q.set("site", nav.siteId);
    if (nav.level !== "site" && nav.buildingId) q.set("b", nav.buildingId); else q.delete("b");
    if (nav.level === "floor" && nav.floorId) q.set("f", nav.floorId); else q.delete("f");
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [nav]);

  // ── บันทึกอัตโนมัติ ─────────────────────────────────────────────────────────
  const payloadFor = (t: Target, d: WhLayoutTree): Record<string, unknown> => {
    if (t.kind === "sites") return { action: "save_sites", sites: d.sites };
    if (t.kind === "site") return { action: "save_site", site_id: t.id, buildings: d.buildings.filter((b) => b.site_id === t.id) };
    if (t.kind === "building") return { action: "save_building", building_id: t.id, floors: d.floors.filter((f) => f.building_id === t.id) };
    return { action: "save_floor", floor_id: t.id, racks: d.racks.filter((r) => r.floor_id === t.id), zones: d.zones.filter((z) => z.floor_id === t.id) };
  };
  const flush = useCallback(async () => {
    if (flushing.current) { timer.current = setTimeout(() => void flush(), 300); return; }
    const targets = [...pending.current.values()].sort((a, b) => RANK[a.kind] - RANK[b.kind]);
    pending.current.clear();
    if (!targets.length || !dataRef.current) return;
    flushing.current = true; setSaveState("saving");
    const v = version.current;
    try {
      for (const t of targets) {
        const d = dataRef.current;
        // ตัวที่ถูกลบไปแล้ว (เช่น บันทึกชั้นของตึกที่เพิ่งลบ) ไม่ต้องส่ง
        if (t.kind === "site" && !d.sites.some((s) => s.id === t.id)) continue;
        if (t.kind === "building" && !d.buildings.some((s) => s.id === t.id)) continue;
        if (t.kind === "floor" && !d.floors.some((s) => s.id === t.id)) continue;
        const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payloadFor(t, d)) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.error) throw new Error(json.error ?? "บันทึกไม่ได้");
      }
      setSaveState("saved");
      flushing.current = false;
      // ไม่มีอะไรแก้ต่อระหว่างบันทึก → ดึงถังขยะ/ข้อมูลล่าสุด (เผื่อคนอื่นแก้พร้อมกัน)
      if (version.current === v && !pending.current.size) void load(true);
    } catch (e) {
      flushing.current = false;
      setSaveState("error");
      toast.error(`บันทึกผังไม่ได้: ${e instanceof Error ? e.message : ""} — โหลดผังล่าสุดให้แล้ว ลองแก้อีกครั้ง`);
      undoStack.current = []; setUndoCount(0);
      void load(true);
    }
  }, [load, toast]);
  const queue = useCallback((targets: Target[]) => {
    for (const t of targets) pending.current.set(tKey(t), t);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 500);
  }, [flush]);
  // ปิดหน้าตอนยังบันทึกไม่เสร็จ → เตือนก่อน
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (pending.current.size || flushing.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  /** แก้ผัง 1 ครั้ง = จำของเดิมไว้ย้อน + บันทึกอัตโนมัติ */
  const commit = useCallback((fn: (t: WhLayoutTree) => WhLayoutTree, targets: Target[], label: string) => {
    const d = dataRef.current; if (!d) return;
    const before = pickTree(d);
    const next = fn(before);
    undoStack.current.push({ tree: before, targets, label });
    if (undoStack.current.length > 50) undoStack.current.shift();
    setUndoCount(undoStack.current.length);
    version.current++;
    const nd = { ...d, ...next };
    dataRef.current = nd; setData(nd);
    queue(targets);
  }, [queue]);
  const undo = useCallback(() => {
    const last = undoStack.current.pop(); setUndoCount(undoStack.current.length);
    const d = dataRef.current;
    if (!last || !d) { toast.info("ไม่มีอะไรให้ย้อนแล้ว"); return; }
    version.current++;
    const nd = { ...d, ...last.tree };
    dataRef.current = nd; setData(nd);
    queue(last.targets);
    setSel((s) => (s && !(s.kind === "building" ? nd.buildings : s.kind === "rack" ? nd.racks : nd.zones).some((x) => x.id === s.id) ? null : s));
    toast.info(`ย้อนกลับแล้ว: ${last.label}`);
  }, [queue, toast]);

  useEffect(() => {
    if (mode !== "edit") return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z") { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [mode, undo]);

  // ── ค่าที่ใช้บ่อย ────────────────────────────────────────────────────────────
  const tree = data ? pickTree(data) : null;
  const site = tree?.sites.find((s) => s.id === nav.siteId) ?? null;
  const building = tree?.buildings.find((b) => b.id === nav.buildingId) ?? null;
  const floor = tree?.floors.find((f) => f.id === nav.floorId) ?? null;
  const floorsOfBuilding = useMemo(() => (tree && building ? tree.floors.filter((f) => f.building_id === building.id).sort((a, b) => a.sort - b.sort) : []), [tree, building]);
  const editable = mode === "edit" && !!data?.canEdit;

  const model = useMemo(() => {
    if (!data || !site) return null;
    const t = pickTree(data);
    const o = { editable, stockZones: data.stockZones, zoneFilter, selected: sel };
    if (nav.level === "floor" && floor) return floorModel(t, floor.id, o);
    if (nav.level === "building" && building) return buildingModel(t, building.id, o);
    return siteModel(t, site.id, o);
  }, [data, site, building, floor, nav.level, editable, zoneFilter, sel]);

  const go = useCallback((level: Level, ids: Partial<Nav> = {}) => { setNav((n) => ({ ...n, ...ids, level })); setSel(null); }, []);
  const goBuilding = (id: string) => go("building", { buildingId: id });
  const goFloor = (id: string) => { const f = tree?.floors.find((x) => x.id === id); if (f) go("floor", { buildingId: f.building_id, floorId: id }); };
  const stepFloor = (dir: 1 | -1) => {
    const i = floorsOfBuilding.findIndex((f) => f.id === nav.floorId);
    const n = floorsOfBuilding[i + dir];
    if (!n) { toast.info(dir > 0 ? "นี่คือชั้นบนสุดแล้ว" : "นี่คือชั้นล่างสุดแล้ว"); return; }
    go("floor", { floorId: n.id });
  };

  // ── กดในภาพ / ลากในภาพ ────────────────────────────────────────────────────────
  const onPick = (p: string | null) => {
    const k = parsePick(p);
    if (!k) { setSel(null); return; }
    if (nav.level === "site" && k.kind === "building") { if (editable) setSel({ kind: "building", id: k.id }); else goBuilding(k.id); return; }
    if (nav.level === "building" && k.kind === "floor") { goFloor(k.id); return; }
    if (nav.level === "floor") {
      if (k.kind === "rack") setSel({ kind: "rack", id: k.id, level: editable ? undefined : k.level, bin: editable ? undefined : k.bin });
      else if (k.kind === "zone") setSel({ kind: "zone", id: k.id });
    }
  };
  const area = { w: building?.width ?? 0, d: building?.depth ?? 0 };
  const placeCheck = (id: string, x: number, y: number) => {
    if (!tree) return false;
    if (nav.level === "site" && site) {
      const b = tree.buildings.find((v) => v.id === id); if (!b) return false;
      return canPlace({ ...b, pos_x: x, pos_y: y }, tree.buildings.filter((v) => v.site_id === site.id), site.grid_w, site.grid_d);
    }
    if (nav.level === "floor" && floor) {
      const r = tree.racks.find((v) => v.id === id);
      if (r) return canPlace({ ...r, pos_x: x, pos_y: y }, tree.racks.filter((v) => v.floor_id === floor.id), area.w, area.d);
      const z = tree.zones.find((v) => v.id === id);
      if (z) return canPlace({ ...z, pos_x: x, pos_y: y }, tree.zones.filter((v) => v.floor_id === floor.id), area.w, area.d);
    }
    return false;
  };
  const onDragEnd = (id: string, x: number, y: number) => {
    if (!tree) return;
    if (nav.level === "site" && site) {
      const b = tree.buildings.find((v) => v.id === id);
      commit((t) => ({ ...t, buildings: t.buildings.map((v) => (v.id === id ? { ...v, pos_x: x, pos_y: y } : v)) }), [{ kind: "site", id: site.id }], `ย้าย ${b?.name ?? "ตึก"}`);
      setSel({ kind: "building", id });
    } else if (nav.level === "floor" && floor) {
      const isRack = tree.racks.some((v) => v.id === id);
      commit((t) => isRack
        ? { ...t, racks: t.racks.map((v) => (v.id === id ? { ...v, pos_x: x, pos_y: y } : v)) }
        : { ...t, zones: t.zones.map((v) => (v.id === id ? { ...v, pos_x: x, pos_y: y } : v)) }, [{ kind: "floor", id: floor.id }], isRack ? "ย้ายชั้นวาง" : "ย้ายโซนพื้น");
      setSel({ kind: isRack ? "rack" : "zone", id });
    }
  };

  // ── คำสั่งจัดผัง ─────────────────────────────────────────────────────────────
  const warn = (m: string) => toast.warning(m);
  const api: EditApi = {
    addSite: () => {
      const id = newId();
      const s: WhSite = { id, name: `สาขา ${(tree?.sites.length ?? 0) + 1}`, sort: (tree?.sites.length ?? 0), grid_w: 40, grid_d: 28 };
      commit((t) => ({ ...t, sites: [...t.sites, s] }), [{ kind: "sites" }], `เพิ่ม${s.name}`);
      go("site", { siteId: id, buildingId: null, floorId: null });
    },
    updateSite: (patch) => {
      if (!site || !tree) return;
      if ((patch.grid_w ?? site.grid_w) < Math.max(0, ...tree.buildings.filter((b) => b.site_id === site.id).map((b) => b.pos_x + b.width))
        || (patch.grid_d ?? site.grid_d) < Math.max(0, ...tree.buildings.filter((b) => b.site_id === site.id).map((b) => b.pos_y + b.depth))) { warn("พื้นที่เล็กกว่าตำแหน่งตึกที่มีอยู่ — ย้ายตึกเข้ามาก่อน"); return; }
      commit((t) => ({ ...t, sites: t.sites.map((s) => (s.id === site.id ? { ...s, ...patch } : s)) }), [{ kind: "sites" }], "แก้สาขา");
    },
    deleteSite: () => {
      if (!site || !tree) return;
      if (tree.sites.length <= 1) { warn("ต้องมีอย่างน้อย 1 สาขา"); return; }
      const rest = tree.sites.filter((s) => s.id !== site.id);
      commit((t) => ({ ...t, sites: t.sites.filter((s) => s.id !== site.id) }), [{ kind: "sites" }], `ลบ${site.name}`);
      go("site", { siteId: rest[0].id, buildingId: null, floorId: null });
      toast.undo(`ย้าย ${site.name} ไปถังขยะแล้ว (ตึกข้างในไปด้วย)`, undo);
    },
    addBuilding: () => {
      if (!site || !tree) return;
      const others = tree.buildings.filter((b) => b.site_id === site.id);
      const w = Math.min(12, site.grid_w), d = Math.min(8, site.grid_d);
      const spot = findFreeSpot(w, d, others, site.grid_w, site.grid_d, 1);
      if (!spot) { warn("พื้นที่สาขาเต็มแล้ว — ขยายพื้นที่ในแผงสาขาก่อน"); return; }
      const code = nextBuildingCode(others.map((b) => b.code));
      const b: WhBuilding = { id: newId(), site_id: site.id, code, name: `ตึก ${code}`, pos_x: spot.x, pos_y: spot.y, width: w, depth: d, sort: others.length };
      const f: WhFloor = { id: newId(), building_id: b.id, name: "1F", sort: 0 };
      commit((t) => ({ ...t, buildings: [...t.buildings, b], floors: [...t.floors, f] }), [{ kind: "site", id: site.id }, { kind: "building", id: b.id }], `เพิ่ม${b.name}`);
      setSel({ kind: "building", id: b.id });
    },
    updateBuilding: (id, patch) => {
      if (!site || !tree) return;
      const b = tree.buildings.find((v) => v.id === id); if (!b) return;
      const nb = { ...b, ...patch };
      if (!canPlace(nb, tree.buildings.filter((v) => v.site_id === site.id), site.grid_w, site.grid_d)) { warn("ขนาดใหม่ชนตึกอื่นหรือเกินพื้นที่สาขา — ลากตึกไปที่ว่างก่อน"); return; }
      if (patch.code && tree.buildings.some((v) => v.site_id === site.id && v.id !== id && v.code.toUpperCase() === patch.code)) { warn(`รหัส ${patch.code} มีตึกอื่นใช้แล้ว`); return; }
      const fIds = new Set(tree.floors.filter((f) => f.building_id === id).map((f) => f.id));
      const outside = [...tree.racks, ...tree.zones].some((r) => fIds.has(r.floor_id) && (r.pos_x + r.width > nb.width + 1e-6 || r.pos_y + r.depth > nb.depth + 1e-6));
      if (outside) { warn("มีชั้นวาง/โซนพื้นอยู่นอกขนาดใหม่ — ย้ายเข้ามาก่อนค่อยลดขนาด"); return; }
      commit((t) => ({ ...t, buildings: t.buildings.map((v) => (v.id === id ? nb : v)) }), [{ kind: "site", id: site.id }], `แก้${b.name}`);
    },
    deleteBuilding: (id) => {
      if (!site || !tree) return;
      const b = tree.buildings.find((v) => v.id === id); if (!b) return;
      commit((t) => ({ ...t, buildings: t.buildings.filter((v) => v.id !== id) }), [{ kind: "site", id: site.id }], `ลบ${b.name}`);
      setSel(null);
      toast.undo(`ย้าย ${b.name} ไปถังขยะแล้ว (ชั้นข้างในไปด้วย)`, undo);
    },
    enterBuilding: (id) => goBuilding(id),
    addFloor: (bId) => {
      if (!tree) return;
      const fl = tree.floors.filter((f) => f.building_id === bId);
      const f: WhFloor = { id: newId(), building_id: bId, name: nextFloorName(fl.map((x) => x.name)), sort: Math.max(-1, ...fl.map((x) => x.sort)) + 1 };
      commit((t) => ({ ...t, floors: [...t.floors, f] }), [{ kind: "building", id: bId }], `เพิ่มชั้น ${f.name}`);
    },
    updateFloor: (id, patch) => {
      if (!tree) return;
      const f = tree.floors.find((v) => v.id === id); if (!f) return;
      if (patch.name && tree.floors.some((v) => v.building_id === f.building_id && v.id !== id && v.name === patch.name)) { warn(`ชื่อชั้น ${patch.name} มีแล้วในตึกนี้`); return; }
      commit((t) => ({ ...t, floors: t.floors.map((v) => (v.id === id ? { ...v, ...patch } : v)) }), [{ kind: "building", id: f.building_id }], `แก้ชั้น ${f.name}`);
    },
    moveFloor: (id, dir) => {
      if (!tree) return;
      const f = tree.floors.find((v) => v.id === id); if (!f) return;
      const list = tree.floors.filter((v) => v.building_id === f.building_id).sort((a, b) => a.sort - b.sort);
      const i = list.findIndex((v) => v.id === id), j = i + dir;
      if (j < 0 || j >= list.length) return;
      const order = list.map((v) => v.id); [order[i], order[j]] = [order[j], order[i]];
      commit((t) => ({ ...t, floors: t.floors.map((v) => (order.includes(v.id) ? { ...v, sort: order.indexOf(v.id) } : v)) }), [{ kind: "building", id: f.building_id }], `เลื่อนชั้น ${f.name}`);
    },
    copyFloor: (id) => {
      if (!tree) return;
      const src = tree.floors.find((v) => v.id === id); if (!src) return;
      const fl = tree.floors.filter((f) => f.building_id === src.building_id);
      const nf: WhFloor = { id: newId(), building_id: src.building_id, name: nextFloorName(fl.map((x) => x.name)), sort: Math.max(...fl.map((x) => x.sort)) + 1 };
      const copy = copyFloorLayout(tree.racks.filter((r) => r.floor_id === id), tree.zones.filter((z) => z.floor_id === id), nf.id, newId);
      commit((t) => ({ ...t, floors: [...t.floors, nf], racks: [...t.racks, ...copy.racks], zones: [...t.zones, ...copy.zones] }),
        [{ kind: "building", id: src.building_id }, { kind: "floor", id: nf.id }], `คัดลอกผังชั้น ${src.name}`);
      toast.undo(`คัดลอกผังชั้น ${src.name} เป็นชั้น ${nf.name} แล้ว (${copy.racks.length} ชั้นวาง)`, undo);
    },
    deleteFloor: (id) => {
      if (!tree) return;
      const f = tree.floors.find((v) => v.id === id); if (!f) return;
      if (tree.floors.filter((v) => v.building_id === f.building_id).length <= 1) { warn("ตึกต้องมีอย่างน้อย 1 ชั้น — ถ้าไม่ใช้แล้วให้ลบทั้งตึก"); return; }
      commit((t) => ({ ...t, floors: t.floors.filter((v) => v.id !== id) }), [{ kind: "building", id: f.building_id }], `ลบชั้น ${f.name}`);
      toast.undo(`ย้ายชั้น ${f.name} ไปถังขยะแล้ว`, undo);
    },
    addRack: () => {
      if (!tree || !floor) return;
      const racks = tree.racks.filter((r) => r.floor_id === floor.id);
      const w = Math.min(3, area.w), d = Math.min(1, area.d);
      const spot = findFreeSpot(w, d, racks, area.w, area.d);
      if (!spot) { warn("พื้นชั้นนี้เต็มแล้ว"); return; }
      const fg = data?.stockZones.find((z) => z.kind === "fg");
      const r: WhRack = { id: newId(), floor_id: floor.id, code: nextRackCode(racks.map((x) => x.code)), pos_x: spot.x, pos_y: spot.y, width: w, depth: d, levels: 4, bins: 3, warehouse_id: zoneFilter ?? fg?.id ?? null };
      commit((t) => ({ ...t, racks: [...t.racks, r] }), [{ kind: "floor", id: floor.id }], `เพิ่มชั้นวาง ${r.code}`);
      setSel({ kind: "rack", id: r.id });
    },
    updateRack: (id, patch) => {
      if (!tree || !floor) return;
      const r = tree.racks.find((v) => v.id === id); if (!r) return;
      const nr = { ...r, ...patch };
      if (!canPlace(nr, tree.racks.filter((v) => v.floor_id === floor.id), area.w, area.d)) { warn("ขนาดใหม่ชนชั้นวางอื่นหรือเกินพื้น — ลากไปที่ว่างก่อน"); return; }
      if (patch.code && tree.racks.some((v) => v.floor_id === floor.id && v.id !== id && v.code === patch.code)) { warn(`รหัส ${patch.code} มีชั้นวางอื่นใช้แล้วในชั้นนี้`); return; }
      commit((t) => ({ ...t, racks: t.racks.map((v) => (v.id === id ? nr : v)) }), [{ kind: "floor", id: floor.id }], `แก้ชั้นวาง ${r.code}`);
    },
    rotateRack: (id) => {
      const r = tree?.racks.find((v) => v.id === id); if (!r) return;
      api.updateRack(id, { width: r.depth, depth: r.width });
    },
    deleteRack: (id) => {
      if (!tree || !floor) return;
      const r = tree.racks.find((v) => v.id === id); if (!r) return;
      commit((t) => ({ ...t, racks: t.racks.filter((v) => v.id !== id) }), [{ kind: "floor", id: floor.id }], `ลบชั้นวาง ${r.code}`);
      setSel(null);
      toast.undo(`ย้ายชั้นวาง ${r.code} ไปถังขยะแล้ว`, undo);
    },
    addZone: (kind: WhZoneKind) => {
      if (!tree || !floor) return;
      const zones = tree.zones.filter((z) => z.floor_id === floor.id);
      const w = Math.min(kind === "aisle" ? 6 : 3, area.w), d = Math.min(kind === "aisle" ? 1.5 : 2, area.d);
      const spot = findFreeSpot(w, d, zones, area.w, area.d);
      if (!spot) { warn("พื้นชั้นนี้เต็มแล้ว"); return; }
      const z: WhFloorZone = { id: newId(), floor_id: floor.id, label: ZONE_KIND_LABEL[kind], kind, pos_x: spot.x, pos_y: spot.y, width: w, depth: d };
      commit((t) => ({ ...t, zones: [...t.zones, z] }), [{ kind: "floor", id: floor.id }], `เพิ่ม${z.label}`);
      setSel({ kind: "zone", id: z.id });
    },
    updateZone: (id, patch) => {
      if (!tree || !floor) return;
      const z = tree.zones.find((v) => v.id === id); if (!z) return;
      const nz = { ...z, ...patch };
      if (!canPlace(nz, tree.zones.filter((v) => v.floor_id === floor.id), area.w, area.d)) { warn("ขนาดใหม่ชนโซนอื่นหรือเกินพื้น"); return; }
      commit((t) => ({ ...t, zones: t.zones.map((v) => (v.id === id ? nz : v)) }), [{ kind: "floor", id: floor.id }], `แก้${z.label}`);
    },
    deleteZone: (id) => {
      if (!tree || !floor) return;
      const z = tree.zones.find((v) => v.id === id); if (!z) return;
      commit((t) => ({ ...t, zones: t.zones.filter((v) => v.id !== id) }), [{ kind: "floor", id: floor.id }], `ลบ${z.label}`);
      setSel(null);
      toast.undo(`ย้าย${z.label}ไปถังขยะแล้ว`, undo);
    },
    restore: async (item: WhTrashItem) => {
      if (pending.current.size || flushing.current) { toast.info("รอบันทึกผังให้เสร็จก่อน แล้วกดคืนอีกครั้ง"); return; }
      const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", kind: item.kind, id: item.id }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) { toast.warning(json.error ?? "คืนไม่ได้"); return; }
      undoStack.current = []; setUndoCount(0);   // ผังเปลี่ยนจากฝั่งเซิร์ฟเวอร์ → ล้างประวัติย้อนกลับในเครื่อง
      await load(true);
      toast.success(`คืน ${item.label} แล้ว`);
    },
  };

  // ── เริ่มผังแรก ───────────────────────────────────────────────────────────
  const [starting, setStarting] = useState(false);
  const startFirst = async () => {
    setStarting(true);
    const s = { id: newId(), name: "สาขาหลัก", sort: 0, grid_w: 40, grid_d: 28 };
    const b = { id: newId(), site_id: s.id, code: "A", name: "ตึก A", pos_x: 4, pos_y: 4, width: 12, depth: 8, sort: 0 };
    const f = { id: newId(), building_id: b.id, name: "1F", sort: 0 };
    const post = (body: unknown) => apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error ?? "สร้างไม่ได้"); });
    try {
      await post({ action: "save_sites", sites: [s] });
      await post({ action: "save_site", site_id: s.id, buildings: [b] });
      await post({ action: "save_building", building_id: b.id, floors: [f] });
      await load(true);
      setMode("edit");
    } catch (e) { toast.error(e instanceof Error ? e.message : "สร้างไม่ได้"); }
    finally { setStarting(false); }
  };

  // ── วาดหน้า ───────────────────────────────────────────────────────────────
  const crumbBtn = "rounded-md px-1.5 py-0.5 text-blue-700 hover:bg-blue-50";
  const seg = (on: boolean) => `inline-flex h-8 items-center gap-1.5 px-3 text-sm ${on ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <>
      <div className="mx-auto max-w-[1500px] px-3 py-3 sm:px-5 sm:py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon name="building-warehouse" />คลัง 3D</h1>
            <p className="text-xs text-slate-500 sm:text-sm">ผังทุกสาขา ตึก ชั้น และชั้นวาง — แตะเพื่อเจาะดู · ลากเพื่อหมุน</p>
          </div>
          {data?.canEdit && (
            <div className="flex items-center gap-2">
              {mode === "edit" && (
                <>
                  <span className="text-xs text-slate-500">{saveState === "saving" ? "กำลังบันทึก…" : saveState === "saved" ? "บันทึกแล้ว" : saveState === "error" ? "บันทึกไม่ได้" : ""}</span>
                  <button type="button" onClick={undo} disabled={!undoCount} title="ย้อนกลับ (Ctrl+Z)"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="arrow-back-up" />ย้อน</button>
                </>
              )}
              <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                <button type="button" className={seg(mode === "view")} onClick={() => { setMode("view"); setSel(null); }}><Icon name="eye" />ดูของ</button>
                <button type="button" className={seg(mode === "edit")} onClick={() => { setMode("edit"); setSel(null); }}><Icon name="layout-grid" />จัดผัง</button>
              </div>
            </div>
          )}
        </div>

        {loading && !data ? <LoadingState label="กำลังโหลดผังคลัง…" />
          : error && !data ? <ErrorState title="โหลดผังคลังไม่ได้" hint={error} onRetry={() => void load()} />
          : data && !data.sites.length ? (
            <EmptyState title="ยังไม่มีผังคลัง" hint={data.canEdit ? "เริ่มจากสาขาหลัก 1 ตึก 1 ชั้น แล้วค่อยเพิ่มตึก/ชั้น/ชั้นวางในโหมดจัดผัง" : "ให้ผู้ที่มีสิทธิ์ปรับสต็อกเป็นคนสร้างผังก่อน"}
              action={data.canEdit ? { label: starting ? "กำลังสร้าง…" : "เริ่มสร้างผังคลัง", onClick: () => void startFirst(), disabled: starting } : undefined} />
          ) : data && tree && site && model ? (
            <>
              {/* ที่อยู่: สาขา › ตึก › ชั้น + กรองโซน */}
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-1">
                  <Icon name="map-pin" className="text-slate-400" />
                  {tree.sites.length > 1 || editable ? (
                    <select value={site.id} onChange={(e) => go("site", { siteId: e.target.value, buildingId: null, floorId: null })} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm">
                      {tree.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  ) : <button type="button" className={crumbBtn} onClick={() => go("site")}>{site.name}</button>}
                  {nav.level !== "site" && building && <><span className="text-slate-300">›</span><button type="button" className={nav.level === "floor" ? crumbBtn : "px-1.5 font-medium text-slate-800"} onClick={() => go("building")}>{building.name}</button></>}
                  {nav.level === "site" && <button type="button" className="ml-1 text-xs text-slate-500 underline" onClick={() => go("site")}>ทุกตึก</button>}
                  {nav.level === "floor" && floor && (
                    <>
                      <span className="text-slate-300">›</span><span className="px-1 font-medium text-slate-800">ชั้น {floor.name}</span>
                      <button type="button" onClick={() => stepFloor(1)} title="ชั้นบน" aria-label="ชั้นบน" className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white hover:bg-slate-50"><Icon name="chevron-up" /></button>
                      <button type="button" onClick={() => stepFloor(-1)} title="ชั้นล่าง" aria-label="ชั้นล่าง" className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white hover:bg-slate-50"><Icon name="chevron-down" /></button>
                    </>
                  )}
                </div>
                {nav.level !== "site" && (
                  <select value={zoneFilter ?? ""} onChange={(e) => setZoneFilter(e.target.value || null)} className="ml-auto h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm" aria-label="กรองโซนสต็อก">
                    <option value="">ทุกโซนสต็อก</option>
                    {data.stockZones.map((z) => <option key={z.id} value={z.id}>{z.code.replace(/^WH-/, "")} · {z.name}</option>)}
                  </select>
                )}
              </div>

              <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
                <Warehouse3D model={model} onPick={onPick} canPlace={placeCheck} onDragEnd={onDragEnd}
                  className="h-[52vh] min-h-[320px] border border-slate-200 lg:h-[calc(100vh-200px)]" />
                <div className="min-w-0 lg:max-h-[calc(100vh-200px)] lg:overflow-y-auto">
                  {editable
                    ? <EditPanel tree={tree} stockZones={data.stockZones} trash={data.trash} level={nav.level} site={site} building={building} floor={floor} sel={sel} api={api} onClear={() => setSel(null)} />
                    : <ViewPanel tree={tree} stockZones={data.stockZones} level={nav.level} siteId={site.id} building={building} floor={floor} sel={sel}
                        onGoBuilding={goBuilding} onGoFloor={goFloor} onSelectBin={(rackId, level, bin) => setSel({ kind: "rack", id: rackId, level, bin })} onClear={() => setSel(null)} />}
                </div>
              </div>
            </>
          ) : null}
      </div>
    </>
  );
}
