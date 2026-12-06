"use client";
/**
 * 📚 ชั้นหนังสือ 3D — /book-library/shelves  (เจ้าของเลือก 2026-12-06: ผังแบบ A วางตู้/กล่องในห้องเอง + ข้อเสนอ 1-6)
 *
 * ภาพห้อง 3D (เครื่องวาดของกลาง components/warehouse-3d ตัวเดียวกับคลัง 3D) · ป้ายลอยเหนือตู้/กล่อง = ชุดที่อยู่ข้างใน
 * กดตู้/ชั้น/กล่อง → แผงข้าง (มือถือ = ใต้ภาพ) โชว์เล่ม: มีรูปสัน = สันเรียง · ไม่มี = ปกซ้อน + ชื่อเรื่องที่ขอบชั้น
 * ค้นชื่อเรื่อง = ตู้/ชั้น/กล่องที่มีเรื่องนั้นขึ้นกรอบส้ม (ข้อเสนอ 1) · ใส่ทั้งชุดเป็นช่วงเล่ม (2) · ลากเรียง/ย้าย (4)
 * ป้าย QR (5) = /book-library/shelves/labels · ตัดรูปสันจากรูปทั้งแถว (6) = SpineCutModal (AI อ่านรูปตัวเดิม)
 * โหมด "จัดผัง": ลากตู้/กล่องย้ายในห้อง · หมุน · เพิ่ม/แก้/ลบ (ลงถังขยะ กู้คืนได้) · ทุกอย่างมีปุ่ม "ย้อนกลับ" + audit
 * รอบ 2 (เจ้าของเลือก 2026-12-06 ข้อ 1-7): ย้อน/ทำซ้ำ Ctrl+Z/Ctrl+Y + คีย์ลัด · กล่องเครื่องมือกลาง (board-kit) + เต็มจอ
 *   จุดจับยืด/หด/หมุน (เครื่องมือ "ปรับขนาด" S) + กดค้างลากวน = หมุน · แบบตู้สำเร็จ + ทำสำเนา Ctrl+D · ผนัง/ประตู/หน้าต่าง + เฟอร์นิเจอร์
 *   Shift+คลิก / ตีกรอบ = เลือกหลายชิ้น → จัดแนว/เว้นระยะ · บอกระยะห่างตอนลาก
 * รอบ 3: ป้ายชื่อโชว์เฉพาะชิ้นที่เลือก/ค้นเจอ + ปุ่ม "ป้ายชื่อ" เปิดทั้งหมดชั่วคราว · ลากกล่องไปปล่อยบนกล่อง = ซ้อน · ปล่อยบนตู้ = วางบนหลังตู้ · ลากลื่น
 * ข้อมูล: /api/book-library/places · ตัวช่วย lib/book-places · ภาพ components/book-library/shelf-3d-model · คู่มือ docs/book-shelves-3d.md
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { LoadingState, ErrorState } from "@/components/state-views";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { Warehouse3D, type StageRect, type StageTool } from "@/components/warehouse-3d";
import { BoardToolbox, BoardFullscreenButton, type BoardToolGroup } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { shortcutKey } from "@/lib/shortcut-key";
import { isTypingTarget } from "@/lib/board-kit";
import { useUserPref } from "@/lib/use-user-pref";
import { apiFetch } from "@/lib/api";
import { clearBookNav, onBooksChanged, setBookNav } from "@/lib/book-nav-store";
import { loadImage, toJpeg } from "@/app/book-library/cover-image";
import {
  ALIGN_LABEL, FURNITURE, PLACE_DEFAULTS, PLACE_LABEL, SYSTEM_TEMPLATES, alignPlaces, booksAt, canPlaceAt, footprint, freeSpot, furnStyle, gapsAround,
  boxWorld, isPart, isStorage, nextPlaceName, roomIdOf, stackAbove, parseTemplates, placeTitle, placedAt, seriesLine, seriesOf,
  type AlignMode, type BookPlace, type BookPlaceKind, type BookSpot, type PlaceTemplate, type ShelfBook,
} from "@/lib/book-places";
import { roomModel, type ShelfSel } from "@/components/book-library/shelf-3d-model";
import { ShelfStrip, type BookAction } from "./shelf-panel";
import { MovePickModal, PickBooksModal, PlaceEditModal, SpineCutModal, type MoveTarget } from "./shelf-modals";

const MasterRecordDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

type Data = { places: BookPlace[]; books: ShelfBook[]; canEdit: boolean };
type Undo = { places?: BookPlace[]; books?: BookSpot[]; spines?: { id: string; spine_r2_key: string | null }[]; delete?: string };
type HistEntry = { label: string; undo: Undo };
const ROOM_KEY = "book-shelves.room";
const EDIT_TOOLS: StageTool[] = ["box", "resize", "wall"];
const r2 = (v: number) => Math.round(v * 100) / 100;
const snap5 = (v: number) => Math.round(v * 20) / 20;
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";

function Inner() {
  const sp = useSearchParams();
  const canView = usePermission("books.view");
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [sel, setSel] = useState<ShelfSel>(null);
  const [edit, setEdit] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [placeForm, setPlaceForm] = useState<(Partial<BookPlace> & { kind: BookPlaceKind }) | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [cutOpen, setCutOpen] = useState(false);
  const [delId, setDelId] = useState<string | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [drawerKey, setDrawerKey] = useState(0);
  const spineFor = useRef<ShelfBook | null>(null);
  const spineInput = useRef<HTMLInputElement>(null);
  const firstLoad = useRef(true);
  const [tool, setTool] = useState<StageTool>("select");
  const [multi, setMulti] = useState<string[]>([]);
  // ระยะตอนลาก: ส่งตรงเข้าป้ายเล็ก (GapBadge) — ไม่ให้ทั้งหน้าวาดใหม่ทุกครั้งที่ขยับ (ลากลื่น · เจ้าของขอ 2026-12-06)
  const setGap = useRef<(g: DragInfo | null) => void>(() => {});
  const [allLabels, setAllLabels] = useState(false);
  const past = useRef<HistEntry[]>([]), future = useRef<HistEntry[]>([]);
  const [hist, setHist] = useState({ u: 0, r: 0 });
  const syncHist = () => setHist({ u: past.current.length, r: future.current.length });
  const dataRef = useRef<Data | null>(null);
  dataRef.current = data;
  const running = useRef(false);
  const fs = useFullscreenStage("book_shelves_fullscreen", { phoneAlways: false });
  const [myTpl, setMyTpl] = useUserPref<PlaceTemplate[]>("book_shelves_templates", [], parseTemplates);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/book-library/places");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      setData(j); setError(null);
    } catch (e) { setError((e as Error).message ?? "โหลดไม่ได้"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => onBooksChanged(() => { void load(); }), [load]);

  const places = data?.places ?? [];
  const active = useMemo(() => places.filter((p) => p.is_active), [places]);
  const rooms = useMemo(() => active.filter((p) => p.kind === "room"), [active]);
  const books = data?.books ?? [];
  const canEdit = !!data?.canEdit;
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);

  /** ห้องที่ของชิ้นนี้อยู่ (กล่องบนตู้ = ห้องของตู้) */
  const roomOf = useCallback((id: string | null | undefined): string | null => {
    let p = id ? byId.get(id) : undefined;
    for (let i = 0; p && i < 5; i++) { if (p.kind === "room") return p.id; p = p.parent_id ? byId.get(p.parent_id) : undefined; }
    return null;
  }, [byId]);

  // เลือกห้องตอนเปิด: ?place= / ?book= (จาก QR / หน้าดูหนังสือ) → ห้องที่จำไว้ → ห้องแรก
  useEffect(() => {
    if (!data) return;
    if (firstLoad.current) {
      firstLoad.current = false;
      const placeQ = sp.get("place"), bookQ = sp.get("book");
      const b = bookQ ? data.books.find((x) => x.id === bookQ) : undefined;
      const target = placeQ ? byId.get(placeQ) : b?.place_id ? byId.get(b.place_id) : undefined;
      if (target) {
        setRoomId(roomOf(target.id));
        setSel(target.kind === "box" ? { kind: "box", id: target.id } : target.kind === "case" ? { kind: "case", id: target.id, level: b?.place_level ?? 1 } : null);
        if (b) setQ(b.series || b.title);
        return;
      }
      let saved: string | null = null;
      try { saved = window.localStorage.getItem(ROOM_KEY); } catch { /* ไม่เป็นไร */ }
      setRoomId(rooms.find((r) => r.id === saved)?.id ?? rooms[0]?.id ?? null);
    } else if (!roomId || !rooms.some((r) => r.id === roomId)) setRoomId(rooms[0]?.id ?? null);
  }, [data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pickRoom = (id: string) => { setRoomId(id); setSel(null); try { window.localStorage.setItem(ROOM_KEY, id); } catch { /* ไม่เป็นไร */ } };
  const room = roomId ? byId.get(roomId) ?? null : null;

  // ค้นเรื่อง → ไฮไลต์ (ข้อเสนอ 1)
  const hits = useMemo(() => {
    const s = new Set<string>(); const qq = q.trim().toLowerCase();
    if (!qq) return s;
    for (const b of books) {
      if (!b.place_id || !`${b.title} ${b.series}`.toLowerCase().includes(qq)) continue;
      s.add(`b:${b.id}`); s.add(b.place_id);
      const p = byId.get(b.place_id); if (p?.kind === "box" && p.parent_id) s.add(p.parent_id);
    }
    return s;
  }, [q, books, byId]);
  const hitRooms = useMemo(() => new Set([...hits].filter((h) => !h.startsWith("b:")).map((h) => roomOf(h)).filter(Boolean) as string[]), [hits, roomOf]);

  const editable = edit && canEdit;
  useEffect(() => { if (!editable) { setMulti([]); setTool((t) => (EDIT_TOOLS.includes(t) ? "select" : t)); } }, [editable]);
  const model = useMemo(() => (room ? roomModel(room, places, books, { editable, sel, hits, multi, handles: tool === "resize", boxSelect: editable, labels: allLabels ? "all" : "focus" }) : null), [room, places, books, editable, sel, hits, multi, tool, allLabels]);
  const world = useMemo(() => boxWorld(places), [places]);

  /** ลากกล่องมาปล่อยตรงนี้ = ซ้อนบนกล่องไหน / วางบนหลังตู้ไหน (จุดกลางกล่องอยู่เหนือของนั้น) · null = วางพื้น */
  const dropTarget = (id: string, x: number, y: number): { kind: "box" | "roof"; on: BookPlace } | null => {
    const p = byId.get(id); if (!p || p.kind !== "box" || !room) return null;
    const f = footprint(p), cx = x + f.w / 2, cy = y + f.d / 2;
    const mine = new Set([id, ...stackAbove(id, active)]);
    const inside = (r: { x: number; y: number; w: number; d: number }) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.d;
    const under = active.filter((b) => b.kind === "box" && !mine.has(b.id) && world.has(b.id) && roomIdOf(b, byId) === room.id && inside(world.get(b.id)!))
      .sort((a, b) => world.get(b.id)!.z - world.get(a.id)!.z);
    if (under[0]) {
      let top = under[0];   // ไล่ขึ้นไปใบบนสุดของกองนั้น
      for (let i = 0; i < 12; i++) { const up = active.find((b) => b.kind === "box" && b.parent_id === top.id && !mine.has(b.id)); if (!up) break; top = up; }
      return { kind: "box", on: top };
    }
    const cs = active.find((c) => c.kind === "case" && c.parent_id === room.id && inside({ x: c.pos_x, y: c.pos_y, ...footprint(c) }));
    return cs ? { kind: "roof", on: cs } : null;
  };
  /** ปล่อยกล่อง: ซ้อน / ขึ้นหลังตู้ / ลงพื้น (ทั้งกองข้างบนตามไปด้วย) */
  const dropBox = async (p: BookPlace, x: number, y: number) => {
    if (!room) return;
    const t = dropTarget(p.id, x, y);
    if (t) {
      const lv = t.kind === "roof" ? 0 : null;
      if (p.parent_id === t.on.id && p.parent_level === lv) { await load(); return; }
      patchPlaces([{ id: p.id, parent_id: t.on.id, parent_level: lv }]);
      const r = await post({ op: "save_place", place: { id: p.id, parent_id: t.on.id, parent_level: lv } });
      if (!r) { await load(); return; }
      await done(t.kind === "box" ? `ซ้อนกล่อง ${p.name} บนกล่อง ${t.on.name}` : `วางกล่อง ${p.name} บนหลังตู้ ${t.on.name}`, r.undo);
      return;
    }
    if (p.parent_id === room.id) { await moveMany([{ id: p.id, pos_x: x, pos_y: y }], `ย้ายกล่อง ${p.name}`); return; }
    patchPlaces([{ id: p.id, parent_id: room.id, parent_level: null, pos_x: x, pos_y: y }]);
    const r = await post({ op: "save_place", place: { id: p.id, parent_id: room.id, parent_level: null, pos_x: x, pos_y: y } });
    if (!r) { await load(); return; }
    await done(`ยกกล่อง ${p.name} ลงพื้น`, r.undo);
  };

  // ── บันทึก + ย้อนกลับ
  const post = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/book-library/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      if (j.error) { toast.error(String(j.error)); return null; }
      return j as Record<string, unknown> & { undo?: Undo };
    } catch (e) { toast.error((e as Error).message ?? "บันทึกไม่สำเร็จ"); return null; }
    finally { setBusy(false); }
  }, [toast]);
  /** สถานะตอนนี้ของสิ่งที่ undo จะแตะ — เก็บไว้ทำ "ทำซ้ำ" (Ctrl+Y) */
  const snapshot = (u: Undo): Undo => {
    const d = dataRef.current; if (!d) return {};
    const out: Undo = {};
    const ids = [...(u.places ?? []).map((p) => p.id), ...(u.delete ? [u.delete] : [])];
    const ps = ids.map((id) => d.places.find((p) => p.id === id)).filter((p): p is BookPlace => !!p);
    if (ps.length) out.places = ps;
    if (u.books?.length) out.books = u.books.map((b) => { const c = d.books.find((x) => x.id === b.id); return { id: b.id, place_id: c?.place_id ?? null, place_level: c?.place_level ?? null, place_pos: c?.place_pos ?? null }; });
    if (u.spines?.length) out.spines = u.spines.map((x) => ({ id: x.id, spine_r2_key: d.books.find((b) => b.id === x.id)?.spine_r2_key ?? null }));
    return out;
  };
  const step = async (from: typeof past, to: typeof past, verb: string) => {
    if (running.current) return;
    const e = from.current[from.current.length - 1];
    if (!e) { toast.info(verb === "ย้อน" ? "ไม่มีอะไรให้ย้อนแล้ว" : "ไม่มีอะไรให้ทำซ้ำ"); return; }
    running.current = true;
    try {
      const snap = snapshot(e.undo);
      const r = await post({ op: "restore", ...e.undo });
      if (!r) return;
      from.current.pop(); to.current.push({ label: e.label, undo: snap }); syncHist();
      await load();
      toast.success(`${verb}แล้ว: ${e.label}`);
    } finally { running.current = false; }
  };
  const undoStep = () => step(past, future, "ย้อน");
  const redoStep = () => step(future, past, "ทำซ้ำ");
  const done = useCallback(async (msg: string, undo?: Undo) => {
    await load();
    if (!undo) { toast.success(msg); return; }
    const entry = { label: msg, undo };
    past.current.push(entry); if (past.current.length > 50) past.current.shift();
    future.current = []; syncHist();
    toast.undo(msg, async () => {
      if (past.current[past.current.length - 1] !== entry) { toast.info("มีการแก้ที่ใหม่กว่านี้แล้ว — กด ย้อน (Ctrl+Z) ทีละขั้นแทน"); return; }
      await undoStep();
    });
  }, [load, toast]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── ที่เก็บ
  const newPlace = (kind: BookPlaceKind) => {
    if (kind !== "room" && !room) { toast.warning("สร้างห้องก่อน"); return; }
    const fd = kind === "furniture" ? FURNITURE.bed : null;
    const size = fd ? { width: fd.w, depth: fd.d, height: fd.h, levels: 1 } : PLACE_DEFAULTS[kind];
    // ผนัง/ประตู/หน้าต่าง: เริ่มที่ผนังหลัง กลางห้อง (ลากย้ายทีหลังได้)
    const pos = isPart(kind) && room ? { pos_x: r2(Math.max(0, (room.width - size.width) / 2)), pos_y: 0 } : {};
    setPlaceForm({ kind, style: fd ? "bed" : null, name: fd ? fd.label : nextPlaceName(kind, active), ...size, ...pos, parent_id: kind === "room" ? null : room!.id, parent_level: null, color: null, note: null, rot: 0 });
  };
  const savePlace = async (v: Partial<BookPlace>) => {
    const isNew = !v.id;
    let pos = {};
    if (isNew && v.kind && v.kind !== "room" && !isPart(v.kind) && v.parent_id) {
      const r = byId.get(v.parent_id);
      if (r?.kind === "room") { const f = freeSpot(r, footprint({ width: Number(v.width), depth: Number(v.depth), rot: 0 }), active); pos = { pos_x: f.x, pos_y: f.y }; }
    }
    const r = await post({ op: "save_place", place: { ...v, ...pos } });
    if (!r) return;
    setPlaceForm(null);
    const p = r.place as BookPlace;
    if (isNew && p.kind === "room") pickRoom(p.id);
    if (isNew && p.kind === "case") setSel({ kind: "case", id: p.id, level: 1 });
    if (isNew && p.kind === "box") setSel({ kind: "box", id: p.id });
    if (isNew && !isStorage(p.kind) && p.kind !== "room") setSel({ kind: "part", id: p.id });
    await done(isNew ? `เพิ่ม${placeTitle(p)} แล้ว` : `แก้${placeTitle(p)} แล้ว`, r.undo);
  };
  const delPlace = async (id: string) => {
    const p = byId.get(id); setDelId(null); setPlaceForm(null);
    const r = await post({ op: "delete_place", id });
    if (!r || !p) return;
    if (sel?.id === id) setSel(null);
    setMulti((m) => m.filter((x) => x !== id));
    const out = Number(r.books_out ?? 0);
    await done(`ลบ${placeTitle(p)} แล้ว${out ? ` · เอาหนังสือออก ${out} เล่ม (ยังอยู่ในคลัง)` : ""}`, r.undo);
  };
  const patchPlaces = (items: (Partial<BookPlace> & { id: string })[]) => {
    const d = dataRef.current; if (!d) return;
    const m = new Map(items.map((i) => [i.id, i]));
    const next = { ...d, places: d.places.map((p) => (m.has(p.id) ? { ...p, ...m.get(p.id) } : p)) };
    dataRef.current = next; setData(next);
  };
  const moveMany = async (items: { id: string; pos_x: number; pos_y: number; rot?: number }[], msg: string) => {
    if (!items.length) return;
    // ขยับในจอทันที (ไม่รอเซิร์ฟเวอร์) — เดิมปล่อยแล้วชิ้นเด้งกลับที่เดิมแวบหนึ่งก่อนไปที่ใหม่ = ดูกระตุก
    patchPlaces(items);
    const r = await post({ op: "move_places", items });
    if (!r) { await load(); return; }
    if (r) await done(msg, r.undo);
  };
  /** ย้ายกลุ่มที่เลือก (ลากตัวใดตัวหนึ่ง) ไปด้วยกัน — ทุกชิ้นต้องวางได้ */
  const groupFits = (id: string, x: number, y: number) => {
    const p = byId.get(id); if (!p || !room) return false;
    if (!(multi.length > 1 && multi.includes(id))) return canPlaceAt(p, x, y, room, active);
    const dx = x - p.pos_x, dy = y - p.pos_y;
    return multi.every((m) => { const q = byId.get(m); return !!q && canPlaceAt(q, r2(q.pos_x + dx), r2(q.pos_y + dy), room, active, multi); });
  };
  const movePlace = async (id: string, x: number, y: number) => {
    const p = byId.get(id); if (!p) return;
    if (multi.length > 1 && multi.includes(id)) {
      const dx = x - p.pos_x, dy = y - p.pos_y;
      await moveMany(multi.map((m) => byId.get(m)!).filter(Boolean).map((q) => ({ id: q.id, pos_x: r2(q.pos_x + dx), pos_y: r2(q.pos_y + dy) })), `ย้าย ${multi.length} ชิ้น`);
      return;
    }
    await moveMany([{ id, pos_x: x, pos_y: y }], `ย้าย${placeTitle(p)}`);
  };
  /** หมุนรอบจุดกลาง (turns ครั้ง ทีละ 90°) · ที่เดิมแคบไป = เลื่อนไปที่ว่างใกล้สุด */
  const turnedAt = (p: BookPlace, turns: number) => {
    const rot = (p.rot + turns) % 4, f0 = footprint(p), turned = { ...p, rot }, f1 = footprint(turned);
    return { rot, turned, x: snap5(p.pos_x + f0.w / 2 - f1.w / 2), y: snap5(p.pos_y + f0.d / 2 - f1.d / 2) };
  };
  const rotatePlace = async (p: BookPlace, turns = 1) => {
    const t = turnedAt(p, turns);
    let pos = { pos_x: t.x, pos_y: t.y };
    if (room && !canPlaceAt(t.turned, t.x, t.y, room, active)) {
      if (canPlaceAt(t.turned, p.pos_x, p.pos_y, room, active)) pos = { pos_x: p.pos_x, pos_y: p.pos_y };
      else { const f = freeSpot(room, footprint(t.turned), active.filter((o) => o.id !== p.id)); pos = { pos_x: f.x, pos_y: f.y }; toast.info("ที่เดิมแคบไป — เลื่อนไปที่ว่างให้แล้ว (Ctrl+Z ย้อนได้)"); }
    }
    await moveMany([{ id: p.id, rot: t.rot, ...pos }], `หมุน${placeTitle(p)}`);
  };
  /** จุดจับยืด/หด (ข้อเสนอ 3) — กรอบใหม่บนพื้น → กว้าง/ลึกตามทิศที่หมุน */
  const sized = (p: BookPlace, r: StageRect) => ({ ...p, pos_x: r2(r.x), pos_y: r2(r.y), width: r2(p.rot % 2 ? r.d : r.w), depth: r2(p.rot % 2 ? r.w : r.d) });
  const resizePlace = async (id: string, r: StageRect) => {
    const p = byId.get(id); if (!p) return;
    const n = sized(p, r);
    patchPlaces([{ id, pos_x: n.pos_x, pos_y: n.pos_y, width: n.width, depth: n.depth }]);
    const res = await post({ op: "save_place", place: { id, pos_x: n.pos_x, pos_y: n.pos_y, width: n.width, depth: n.depth } });
    if (!res) { await load(); return; }
    if (res) await done(`ปรับขนาด${placeTitle(p)} เป็น ${Math.round(n.width * 100)}×${Math.round(n.depth * 100)} ซม.`, res.undo);
  };
  /** ทำสำเนา (Ctrl+D) — ตู้/กล่องได้ชื่อถัดไป · วางขวามือตัวเดิม (เต็ม = ที่ว่างใกล้สุด) · หนังสือไม่ตามมา */
  const duplicate = async (p: BookPlace) => {
    if (!room || p.parent_id !== room.id) { toast.info("ทำสำเนาได้เฉพาะของที่วางบนพื้นห้อง"); return; }
    const f = footprint(p);
    let x = r2(p.pos_x + f.w + 0.05), y = p.pos_y;
    if (isPart(p.kind)) { x = r2(p.pos_x + 0.3); y = r2(p.pos_y + 0.3); }
    else if (!canPlaceAt(p, x, y, room, active)) { const s2 = freeSpot(room, f, active); x = s2.x; y = s2.y; }
    const r = await post({ op: "save_place", place: { kind: p.kind, style: p.style ?? null, name: isStorage(p.kind) ? nextPlaceName(p.kind, active) : p.name, parent_id: p.parent_id, parent_level: p.parent_level,
      pos_x: x, pos_y: y, rot: p.rot, width: p.width, depth: p.depth, height: p.height, levels: p.levels, color: p.color, note: p.note } });
    if (!r) return;
    const n = r.place as BookPlace;
    setMulti([]); setSel(n.kind === "case" ? { kind: "case", id: n.id, level: 1 } : n.kind === "box" ? { kind: "box", id: n.id } : { kind: "part", id: n.id });
    await done(`ทำสำเนา${placeTitle(p)} → ${placeTitle(n)}`, r.undo);
  };
  const align = async (mode: AlignMode) => {
    const list = multi.map((m) => byId.get(m)).filter((p): p is BookPlace => !!p && p.parent_id === room?.id);
    const moves = alignPlaces(list, mode);
    if (!moves.length) { toast.info("เรียงอยู่แล้ว"); return; }
    if (room) {
      const after = list.map((p) => ({ ...p, ...(moves.find((m) => m.id === p.id) ?? {}) }));
      const bad = after.filter((p) => !canPlaceAt(p, p.pos_x, p.pos_y, room, [...active.filter((o) => !multi.includes(o.id)), ...after]));
      if (bad.length) { toast.warning(`จัดแล้วจะชนกัน/ล้นห้อง (${bad.map(placeTitle).join(", ")}) — ลองแบบอื่น`); return; }
    }
    await moveMany(moves, `${ALIGN_LABEL[mode]} ${list.length} ชิ้น`);
  };
  // ลูกศรขยับ (ทีละ 5 ซม. · Shift = 50 ซม.) — ขยับในจอทันที บันทึกครั้งเดียวเมื่อหยุดกด
  const nudgeT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nudgeBase = useRef<Map<string, BookPlace>>(new Map());
  const nudge = (dx: number, dy: number) => {
    const d = dataRef.current; if (!d || !room) return;
    const ids = multi.length > 1 ? multi : sel ? [sel.id] : [];
    const list = ids.map((id) => d.places.find((p) => p.id === id)).filter((p): p is BookPlace => !!p && p.parent_id === room.id);
    if (!list.length) return;
    const actNow = d.places.filter((p) => p.is_active);
    if (!list.every((p) => canPlaceAt(p, r2(p.pos_x + dx), r2(p.pos_y + dy), room, actNow, ids))) return;
    for (const p of list) if (!nudgeBase.current.has(p.id)) nudgeBase.current.set(p.id, p);
    setData({ ...d, places: d.places.map((p) => (ids.includes(p.id) ? { ...p, pos_x: r2(p.pos_x + dx), pos_y: r2(p.pos_y + dy) } : p)) });
    if (nudgeT.current) clearTimeout(nudgeT.current);
    nudgeT.current = setTimeout(() => {
      const base = nudgeBase.current; nudgeBase.current = new Map();
      const cur = dataRef.current?.places ?? [];
      const items = [...base.keys()].map((id) => cur.find((p) => p.id === id)).filter((p): p is BookPlace => !!p).map((p) => ({ id: p.id, pos_x: p.pos_x, pos_y: p.pos_y }));
      void moveMany(items, items.length > 1 ? `ขยับ ${items.length} ชิ้น` : `ขยับ${placeTitle(base.values().next().value!)}`);
    }, 600);
  };
  const saveTemplate = (t: PlaceTemplate) => {
    const rest = myTpl.filter((x) => !(x.kind === t.kind && x.name === t.name));
    setMyTpl([...rest, t]);
    toast.success(`บันทึกแบบ "${t.name}" แล้ว${rest.length < myTpl.length ? " (ทับของเดิม)" : ""}`);
  };
  const deleteTemplate = (t: PlaceTemplate) => {
    const before = myTpl;
    setMyTpl(myTpl.filter((x) => !(x.kind === t.kind && x.name === t.name)));
    toast.undo(`ลบแบบ "${t.name}" แล้ว`, () => setMyTpl(before));
  };
  const restorePlace = async (p: BookPlace) => {
    const r = await post({ op: "restore", places: [{ ...p, is_active: true }] });
    if (r) await done(`กู้${placeTitle(p)} คืนแล้ว${isStorage(p.kind) ? " (หนังสือที่เคยอยู่ข้างใน ต้องใส่กลับเอง)" : ""}`, { places: [p] });
  };

  // ── เล่ม
  const selPlace = sel ? byId.get(sel.id) ?? null : null;
  const selLevel = sel?.kind === "case" ? sel.level : null;
  const selBooks = useMemo(() => (sel ? booksAt(books, sel.id, selLevel) : []), [books, sel, selLevel]);
  const selTitle = selPlace ? (selPlace.kind === "case" ? `ตู้ ${selPlace.name} · ชั้น ${selLevel}` : `กล่อง ${selPlace.name}`) : "";
  useEffect(() => {
    const order = selBooks.length ? selBooks : books;
    setBookNav({ books: order, order: order.map((b) => b.id), open: (id: string) => { setOpenId(id); setDrawerKey((k) => k + 1); } });
  }, [selBooks, books]);
  useEffect(() => () => clearBookNav(), []);

  const placeBooks = async (ids: string[], t: MoveTarget, verb = "ใส่") => {
    const r = await post({ op: "place_books", ids, place_id: t.place_id, level: t.level });
    if (!r) return;
    const p = byId.get(t.place_id);
    await done(`${verb} ${ids.length} เล่ม → ${p ? (p.kind === "case" ? `ตู้ ${p.name} ชั้น ${t.level}` : `กล่อง ${p.name}`) : ""}`, r.undo);
  };
  const reorder = async (ids: string[]) => {
    if (!sel) return;
    const r = await post({ op: "reorder", place_id: sel.id, level: selLevel, ids });
    if (r) await done("เรียงลำดับใหม่แล้ว", r.undo);
  };
  const unplace = async (ids: string[]) => {
    const r = await post({ op: "unplace", ids });
    if (r) await done(`เอาออก ${ids.length} เล่ม (ยังอยู่ในคลัง)`, r.undo);
  };
  const onBook = async (b: ShelfBook, a: BookAction) => {
    if (a === "open") { setOpenId(b.id); setDrawerKey((k) => k + 1); return; }
    if (a === "spine") { spineFor.current = b; spineInput.current?.click(); return; }
    if (a === "spine_remove") { const r = await post({ op: "remove_spine", id: b.id }); if (r) await done("ลบรูปสันแล้ว (รูปเดิมยังเก็บ)", r.undo); return; }
    if (a === "move") { setMoveIds([b.id]); return; }
    if (a === "unplace") { await unplace([b.id]); return; }
    const ids = selBooks.map((x) => x.id); const i = ids.indexOf(b.id); const j = a === "left" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await reorder(ids);
  };
  const saveSpineFile = async (f: File | undefined) => {
    const b = spineFor.current; if (!f || !b) return;
    try {
      const url = URL.createObjectURL(f);
      const img = await loadImage(url); URL.revokeObjectURL(url);
      const data = toJpeg(img, 700);
      const r = await post({ op: "save_spine", id: b.id, data });
      if (r) await done(`ใส่รูปสัน ${b.series || b.title} ${b.volume} แล้ว`, r.undo);
    } catch (e) { toast.error((e as Error).message ?? "ใช้รูปนี้ไม่ได้"); }
  };

  // ── ชิ้นที่กำลังเลือก (หมุน/สำเนา/ลบ ใช้ตัวนี้)
  const target = sel && multi.length < 2 ? byId.get(sel.id) ?? null : null;
  const onFloor = !!(target && room && target.parent_id === room.id);

  // ── คีย์ลัด (ข้อเสนอ 1): Ctrl+Z ย้อน · Ctrl+Y / Ctrl+Shift+Z ทำซ้ำ · Ctrl+D สำเนา · ลูกศรขยับ · Delete ลบ · Esc ยกเลิกเลือก
  //    ตัวอักษรเดียว (V H O B S M W R) = กล่องเครื่องมือกลางผูกให้เอง
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target as HTMLElement | null) || document.querySelector("[role='dialog'][aria-modal='true']")) return;
    const k = shortcutKey(e), mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") { if (multi.length || sel) { setMulti([]); setSel(null); } return; }
    if (!canEdit) return;
    if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); void undoStep(); return; }
    if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); void redoStep(); return; }
    if (!editable) return;
    if (mod && k === "d") { e.preventDefault(); if (target) void duplicate(target); return; }
    if (!mod && (e.key === "Delete" || e.key === "Backspace") && target) { e.preventDefault(); setDelId(target.id); return; }
    if (!mod && e.key.startsWith("Arrow")) {
      const st = e.shiftKey ? 0.5 : 0.05;
      const d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (d && (target || multi.length > 1)) { e.preventDefault(); nudge(d[0], d[1]); }
    }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current(e); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);

  if (!canView) return <AccessDenied />;
  if (error && !data) return <div className="p-6"><ErrorState title="โหลดชั้นหนังสือไม่ได้" hint={error} onRetry={load} /></div>;
  if (!data) return <LoadingState label="กำลังเปิดห้องหนังสือ…" />;

  const unplacedCount = books.filter((b) => !b.place_id || !byId.get(b.place_id)?.is_active).length;
  const trash = places.filter((p) => !p.is_active);
  const roomItems = room ? active.filter((p) => p.parent_id === room.id && p.kind !== "room") : [];
  const toolGroups: BoardToolGroup[] = [
    { key: "tool", label: "เครื่องมือ", tools: [
      { key: "select", icon: "i:pointer", label: editable ? "เลือก / ย้าย" : "เลือก", hotkey: "V", active: tool === "select", onClick: () => setTool("select") },
      { key: "hand", icon: "i:hand-stop", label: "มือ เลื่อนภาพ", hotkey: "H", hint: "Space ค้าง", active: tool === "hand", onClick: () => setTool("hand") },
      { key: "orbit", icon: "i:cube", label: "หมุนมุมมอง", hotkey: "O", active: tool === "orbit", onClick: () => setTool("orbit") },
      ...(editable ? [
        { key: "box", icon: "i:direct-select", label: "ตีกรอบเลือก", hotkey: "B", hint: "มือถือ", active: tool === "box", onClick: () => setTool("box") },
        { key: "resize", icon: "i:dimensions", label: "ปรับขนาด", hotkey: "S", active: tool === "resize", onClick: () => setTool("resize") },
      ] : []),
      { key: "measure", icon: "i:ruler-measure", label: "วัดระยะ", hotkey: "M", active: tool === "measure", onClick: () => setTool("measure") },
      ...(editable ? [{ key: "wall", icon: "i:wall", label: "วาดผนัง", hotkey: "W", active: tool === "wall", onClick: () => setTool("wall") }] : []),
    ] },
    ...(editable ? [{ key: "obj", label: "ชิ้นที่เลือก", tools: [
      { key: "rotate", icon: "i:refresh", label: "หมุน 90°", hotkey: "R", disabled: !onFloor, onClick: () => { if (target && onFloor) void rotatePlace(target); } },
      { key: "dup", icon: "i:copy", label: "ทำสำเนา", hint: "Ctrl+D", disabled: !onFloor, onClick: () => { if (target) void duplicate(target); } },
      { key: "del", icon: "i:trash", label: "ลบ (ลงถังขยะ)", hint: "Delete", disabled: !target, onClick: () => { if (target) setDelId(target.id); } },
    ] }] : []),
    ...(canEdit ? [{ key: "hist", label: "ประวัติ", tools: [
      { key: "undo", icon: "i:arrow-back-up", label: "ย้อน", hint: "Ctrl+Z", disabled: !hist.u, onClick: () => { void undoStep(); } },
      { key: "redo", icon: "i:arrow-forward-up", label: "ทำซ้ำ", hint: "Ctrl+Y", disabled: !hist.r, onClick: () => { void redoStep(); } },
    ] }] : []),
  ];
  const toolHint: Partial<Record<StageTool, string>> = {
    hand: "มือ: ลากเพื่อเลื่อนภาพ", orbit: "หมุนมุมมอง: ลากเพื่อหมุน", box: "ตีกรอบ: ลากรอบชิ้นที่จะเลือก · Shift = เพิ่ม · Ctrl = เอาออก",
    resize: "ปรับขนาด: แตะชิ้นแล้วลากสี่เหลี่ยมที่ขอบ · วงกลม = หมุน", measure: "วัดระยะ: กดค้างที่พื้นแล้วลาก · แตะ = ล้างเส้น", wall: "วาดผนัง: กดค้างที่พื้นแล้วลากตามแนวผนัง",
  };
  const multiPlaces = multi.map((m) => byId.get(m)).filter((p): p is BookPlace => !!p);

  return (
    <div className="mx-auto max-w-[1500px] p-3 md:p-5">
      <input ref={spineInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void saveSpineFile(e.target.files?.[0]); e.target.value = ""; }} />
      {/* หัวหน้า */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <a href="/book-library" className={btn}><Icon name="arrow-left" /><span className="hidden sm:inline">คลังหนังสือ</span></a>
        <div className="min-w-[160px] flex-1">
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-800"><Icon name="books" />ชั้นหนังสือ 3D</h1>
          <p className="text-xs text-slate-500">กดตู้/ชั้น/กล่อง เพื่อดูหนังสือข้างใน · ยังไม่มีที่เก็บ {unplacedCount} เล่ม</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Icon name="search" className="absolute left-2.5 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเรื่อง → ชี้ว่าอยู่ตรงไหน" className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-8 text-sm" />
          {q && <button onClick={() => setQ("")} className="absolute right-2 top-2 text-slate-400" aria-label="ล้างคำค้น"><Icon name="x" /></button>}
        </div>
        {canEdit && (
          <div className="flex gap-1">
            <button onClick={() => void undoStep()} disabled={!hist.u} className={`${btn} !px-2`} title="ย้อน (Ctrl+Z)" aria-label="ย้อน"><Icon name="arrow-back-up" /></button>
            <button onClick={() => void redoStep()} disabled={!hist.r} className={`${btn} !px-2`} title="ทำซ้ำ (Ctrl+Y)" aria-label="ทำซ้ำ"><Icon name="arrow-forward-up" /></button>
          </div>
        )}
        {canEdit && (
          <button onClick={() => setEdit((e) => !e)} className={`${btn} ${edit ? "!border-blue-300 !bg-blue-50 !text-blue-700" : ""}`}>
            <Icon name="pencil" />{edit ? "เสร็จ (ออกจากจัดผัง)" : "จัดผัง"}
          </button>
        )}
      </div>

      {/* ห้อง */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {rooms.map((r) => (
          <button key={r.id} onClick={() => pickRoom(r.id)}
            className={`h-8 rounded-full border px-3 text-sm ${r.id === roomId ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"} ${hitRooms.has(r.id) && r.id !== roomId ? "!border-amber-400 !bg-amber-50" : ""}`}>
            <Icon name="home" className="mr-1" />{r.name}
          </button>
        ))}
        {canEdit && edit && (
          <>
            <button onClick={() => newPlace("room")} className="h-8 rounded-full border border-dashed border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="plus" className="mr-1" />ห้อง</button>
            {room && <button onClick={() => setPlaceForm({ ...room })} className="h-8 rounded-full px-2 text-sm text-slate-500 hover:bg-slate-100"><Icon name="pencil" className="mr-1" />แก้ห้องนี้</button>}
            <div className="flex-1" />
            {room && <button onClick={() => newPlace("case")} className={btn}><Icon name="books" />เพิ่มตู้</button>}
            {room && <button onClick={() => newPlace("box")} className={btn}><Icon name="box" />เพิ่มกล่อง</button>}
            {room && (
              <div className="flex flex-wrap gap-1 rounded-lg border border-dashed border-slate-300 p-0.5">
                <button onClick={() => newPlace("wall")} className="h-8 rounded-md px-2 text-sm text-slate-600 hover:bg-slate-100" title="หรือกด W แล้วลากวาดในภาพ"><Icon name="wall" className="mr-1" />ผนัง</button>
                <button onClick={() => newPlace("door")} className="h-8 rounded-md px-2 text-sm text-slate-600 hover:bg-slate-100"><Icon name="door" className="mr-1" />ประตู</button>
                <button onClick={() => newPlace("window")} className="h-8 rounded-md px-2 text-sm text-slate-600 hover:bg-slate-100"><Icon name="layout-grid" className="mr-1" />หน้าต่าง</button>
                <button onClick={() => newPlace("furniture")} className="h-8 rounded-md px-2 text-sm text-slate-600 hover:bg-slate-100"><Icon name="bed" className="mr-1" />เฟอร์นิเจอร์</button>
              </div>
            )}
            {trash.length > 0 && <button onClick={() => setTrashOpen((t) => !t)} className={btn}><Icon name="trash" />ถังขยะ ({trash.length})</button>}
          </>
        )}
      </div>
      {trashOpen && edit && (
        <div className="mb-2 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
          {trash.map((p) => <button key={p.id} onClick={() => restorePlace(p)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 hover:border-emerald-400"><Icon name="arrow-back-up" className="mr-1" />กู้{placeTitle(p)}</button>)}
        </div>
      )}

      {!room ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Icon name="home" size="2em" className="mx-auto mb-2 text-slate-400" />
          <div className="font-medium text-slate-700">เริ่มจากสร้างห้องที่เก็บหนังสือ</div>
          <p className="mb-4 text-sm text-slate-500">แล้วเพิ่มตู้/กล่อง วางให้ตรงกับห้องจริง จากนั้นใส่หนังสือเข้าแต่ละชั้น</p>
          {canEdit ? <button onClick={() => { setEdit(true); newPlace("room"); }} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"><Icon name="plus" className="mr-1" />สร้างห้อง</button>
            : <p className="text-sm text-slate-400">ยังไม่มีใครจัดห้องไว้</p>}
        </div>
      ) : (
        <FullscreenStage fs={fs} className="">
        <div className={`grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] ${fs.on ? "min-h-0 flex-1" : ""}`}>
          <div className={fs.on ? "flex min-h-0 flex-col" : ""}>
            {model && (
              <Warehouse3D model={model} tool={tool} className={fs.on ? "min-h-[320px] flex-1 lg:h-full" : "h-[320px] sm:h-[440px] lg:h-[580px]"}
                onPick={(p, mods) => {
                  if (!p) { if (!mods.shift) { setSel(null); setMulti([]); } return; }
                  const [k, id, lv] = p.split(":");
                  const next: ShelfSel = k === "x" ? { kind: "box", id } : k === "p" ? { kind: "part", id } : k === "c" ? { kind: "case", id, level: lv ? Number(lv) : (sel?.id === id && sel.kind === "case" ? sel.level : 1) } : null;
                  if (!next) return;
                  // Shift+คลิก (จัดผัง) = เลือกเพิ่ม/เอาออก (ข้อเสนอ 7) · เฉพาะของบนพื้นห้อง
                  if (editable && mods.shift && byId.get(id)?.parent_id === room.id) {
                    const base = multi.length ? multi : sel && byId.get(sel.id)?.parent_id === room.id ? [sel.id] : [];
                    const m = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
                    if (m.length > 1) { setMulti(m); return; }
                    setMulti([]); const one = m[0] ? byId.get(m[0]) : null;
                    setSel(one ? (one.kind === "case" ? { kind: "case", id: one.id, level: 1 } : one.kind === "box" ? { kind: "box", id: one.id } : { kind: "part", id: one.id }) : null);
                    return;
                  }
                  if (multi.length > 1 && multi.includes(id)) return;   // กดในกลุ่ม = คงกลุ่ม (ลากย้ายทั้งกลุ่มได้)
                  setMulti([]); setSel(next);
                }}
                canPlace={(id, x, y) => {
                  const p = byId.get(id);
                  // กล่องเดี่ยว: ปล่อยบนกล่อง/ตู้ได้ (ซ้อน) หรือที่ว่างบนพื้น
                  if (p?.kind === "box" && !(multi.length > 1 && multi.includes(id))) return !!dropTarget(id, x, y) || canPlaceAt({ ...p, parent_id: room.id }, x, y, room, active);
                  return groupFits(id, x, y);
                }}
                onDragMove={(id, x, y) => {
                  const p = id ? byId.get(id) : null;
                  if (!p) { setGap.current(null); return; }
                  const solo = !(multi.length > 1 && multi.includes(p.id));
                  const t = solo && p.kind === "box" ? dropTarget(p.id, x, y) : null;
                  if (t) { setGap.current({ drop: t.kind === "box" ? `ปล่อย = ซ้อนบนกล่อง ${t.on.name}` : `ปล่อย = วางบนหลังตู้ ${t.on.name}` }); return; }
                  const ign = solo ? [p.id, ...stackAbove(p.id, active)] : multi;
                  setGap.current(gapsAround({ x, y, ...footprint(p) }, room, active.filter((o) => !ign.includes(o.id))));
                }}
                onDragEnd={(id, x, y) => { const p = byId.get(id); if (p?.kind === "box" && !(multi.length > 1 && multi.includes(id))) void dropBox(p, x, y); else void movePlace(id, x, y); }}
                canResize={(id, r) => { const p = byId.get(id); if (!p) return false; const n = sized(p, r); return canPlaceAt(n, n.pos_x, n.pos_y, room, active); }}
                onResize={(id, r) => { void resizePlace(id, r); }}
                onRotate={(id) => { const p = byId.get(id); if (p) void rotatePlace(p); }}
                canSpin={(id) => editable && byId.get(id)?.parent_id === room.id}
                spinFits={(id, t) => { const p = byId.get(id); if (!p) return false; const tt = turnedAt(p, t); return canPlaceAt(tt.turned, tt.x, tt.y, room, active); }}
                onSpin={(id, t) => { const p = byId.get(id); if (p) void rotatePlace(p, t); }}
                onBoxSelect={(ids, mode) => {
                  const ok = ids.filter((id) => byId.get(id)?.parent_id === room.id);
                  const base = multi.length ? multi : sel ? [sel.id] : [];
                  const m = mode === "replace" ? ok : mode === "add" ? [...new Set([...base, ...ok])] : base.filter((x) => !ok.includes(x));
                  if (m.length > 1) { setMulti(m); return; }
                  setMulti([]); const one = m[0] ? byId.get(m[0]) : null;
                  setSel(one ? (one.kind === "case" ? { kind: "case", id: one.id, level: 1 } : one.kind === "box" ? { kind: "box", id: one.id } : { kind: "part", id: one.id }) : null);
                }}
                onDrawWall={(r) => {
                  const long = r.w >= r.d;
                  void (async () => {
                    const res = await post({ op: "save_place", place: { kind: "wall", name: nextPlaceName("wall", active), parent_id: room.id, pos_x: r2(r.x), pos_y: r2(r.y), rot: long ? 0 : 1, width: r2(Math.max(r.w, r.d)), depth: r2(Math.min(r.w, r.d)), height: room.height } });
                    if (!res) return;
                    setSel({ kind: "part", id: (res.place as BookPlace).id });
                    await done(`วาดผนังยาว ${r2(Math.max(r.w, r.d))} ม.`, res.undo);
                  })();
                }}
                toolbox={<BoardToolbox prefKey="book_shelves_toolbox" groups={toolGroups} extraShortcuts={[{ keys: "Space ค้าง", label: "มือชั่วคราว" }, { keys: "Shift+คลิก", label: "เลือกหลายชิ้น" }, { keys: "ลูกศร", label: "ขยับชิ้นที่เลือก 5 ซม. (Shift = 50 ซม.)" }, { keys: "Delete", label: "ลบชิ้นที่เลือก" }, { keys: "Esc", label: "ยกเลิกเลือก" }]} />}
                corner={<div className="flex gap-1">
                  <button type="button" onClick={() => setAllLabels((v) => !v)} aria-pressed={allLabels} title={allLabels ? "ซ่อนป้าย (เหลือเฉพาะที่เลือก/ค้นเจอ)" : "โชว์ป้ายชื่อทุกตู้/กล่องชั่วคราว"}
                    className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs shadow-sm ${allLabels ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50"}`}>
                    <Icon name="tag" />ป้ายชื่อ{allLabels ? ": เปิด" : ""}
                  </button>
                  <BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />
                </div>}>
                {toolHint[tool] && <span className="rounded-md bg-slate-800/85 px-2 py-0.5 text-xs text-white">{toolHint[tool]}</span>}
                {edit && !toolHint[tool] && <span className="rounded-md bg-blue-600/90 px-2 py-0.5 text-xs text-white">โหมดจัดผัง: ลากย้าย · กดค้างลากวน = หมุน · Shift+คลิก = เลือกหลายชิ้น</span>}
                <GapBadge bind={setGap} />
                {multi.length > 1 && <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs text-white">เลือก {multi.length} ชิ้น — ลากตัวไหนก็ย้ายไปด้วยกัน</span>}
              </Warehouse3D>
            )}
            {!roomItems.length && <p className="mt-2 text-center text-sm text-slate-500">ห้องนี้ยังว่าง{canEdit ? " — กด \"จัดผัง\" แล้ว \"เพิ่มตู้\" / \"เพิ่มกล่อง\"" : ""}</p>}
          </div>

          {/* แผงข้าง */}
          <div className={`min-w-0 rounded-xl border border-slate-200 bg-white p-3 ${fs.on ? "max-h-[40vh] overflow-y-auto lg:max-h-none" : ""}`}>
            {multiPlaces.length > 1 ? (
              <MultiPanel list={multiPlaces} onAlign={(m) => void align(m)} onClear={() => setMulti([])} busy={busy} />
            ) : selPlace && selPlace.is_active && !isStorage(selPlace.kind) ? (
              <PartPanel p={selPlace} canEdit={editable} busy={busy} onEdit={() => setPlaceForm({ ...selPlace })} onRotate={() => void rotatePlace(selPlace)}
                onDup={() => void duplicate(selPlace)} onDelete={() => setDelId(selPlace.id)} />
            ) : selPlace && selPlace.is_active ? (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h2 className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name={selPlace.kind === "box" ? "box" : "books"} />{selPlace.kind === "case" ? `ตู้ ${selPlace.name}` : `กล่อง ${selPlace.name}`}</h2>
                  {selPlace.kind === "box" && <span className="text-xs text-slate-500">{placedAt(selPlace, places)}</span>}
                  <div className="flex-1" />
                  {canEdit && <button onClick={() => setPlaceForm({ ...selPlace })} className="h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100" title="แก้ชื่อ/ขนาด/ที่วาง"><Icon name="pencil" /></button>}
                  {canEdit && selPlace.parent_id === room.id && <button onClick={() => rotatePlace(selPlace)} disabled={busy} className="h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100" title="หมุน 90° (R)"><Icon name="refresh" /></button>}
                  {canEdit && selPlace.parent_id === room.id && <button onClick={() => duplicate(selPlace)} disabled={busy} className="h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100" title="ทำสำเนา (Ctrl+D) — หนังสือไม่ตามไป"><Icon name="copy" /></button>}
                  <a href={`/book-library/shelves/labels?ids=${selPlace.id}`} target="_blank" rel="noopener noreferrer" className="h-8 rounded-lg px-2 pt-1.5 text-sm text-slate-600 hover:bg-slate-100" title="พิมพ์ป้าย QR"><Icon name="qrcode" /></a>
                  {canEdit && <button onClick={() => setDelId(selPlace.id)} className="h-8 rounded-lg px-2 text-sm text-rose-600 hover:bg-rose-50" title="ลบ (ลงถังขยะ)"><Icon name="trash" /></button>}
                </div>
                {selPlace.note && <p className="mb-2 text-xs text-slate-500">{selPlace.note}</p>}
                {selPlace.kind === "case" && (
                  <div className="mb-2 flex flex-wrap items-center gap-1">
                    <span className="mr-1 text-xs text-slate-500">ชั้น</span>
                    {Array.from({ length: selPlace.levels }, (_, i) => i + 1).map((lv) => {
                      const n = booksAt(books, selPlace.id, lv).length;
                      const hit = booksAt(books, selPlace.id, lv).some((b) => hits.has(`b:${b.id}`));
                      return (
                        <button key={lv} onClick={() => setSel({ kind: "case", id: selPlace.id, level: lv })}
                          className={`h-8 min-w-10 rounded-lg border px-2 text-sm ${lv === selLevel ? "border-blue-600 bg-blue-50 text-blue-700" : hit ? "border-amber-400 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                          {lv}{n ? <span className="ml-1 text-[11px] text-slate-400">{n}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                )}
                <ShelfStrip books={selBooks} canEdit={canEdit} hits={hits} onReorder={reorder} onBook={onBook}
                  onSeries={(bs, a) => (a === "move" ? setMoveIds(bs.map((b) => b.id)) : void unplace(bs.map((b) => b.id)))} />
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button onClick={() => setPickOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"><Icon name="plus" />ใส่หนังสือ / ทั้งชุด</button>
                    {selBooks.length > 0 && <button onClick={() => setMoveIds(selBooks.map((b) => b.id))} className={btn}><Icon name="arrows-exchange" />ย้ายทั้งหมด</button>}
                    <button onClick={() => setCutOpen(true)} className={btn} title="ถ่ายรูปสันทั้งแถว → AI ตัดเป็นรูปสันรายเล่ม"><Icon name="scissors" />ตัดสันจากรูป</button>
                  </div>
                )}
                <p className="mt-2 text-[11px] text-slate-400">กดเล่ม = เมนู (เปิดดู · รูปสัน · เลื่อน · ย้าย · เอาออก) · ลากเล่มสลับลำดับได้ · กดชื่อใต้ขอบชั้น = ทำทั้งกลุ่ม</p>
              </>
            ) : (
              <RoomSummary room={room} places={active} books={books} hits={hits} onPick={setSel} />
            )}
          </div>
        </div>
        </FullscreenStage>
      )}

      {placeForm && (
        <PlaceEditModal open onClose={() => setPlaceForm(null)} place={placeForm} places={places} onSave={savePlace}
          templates={[...SYSTEM_TEMPLATES, ...myTpl]} onSaveTemplate={saveTemplate} onDeleteTemplate={deleteTemplate}
          onDelete={placeForm.id ? () => setDelId(placeForm.id!) : undefined} />
      )}
      <PickBooksModal open={pickOpen} onClose={() => setPickOpen(false)} books={books} places={places} target={selTitle}
        onPick={(ids) => { setPickOpen(false); if (sel) void placeBooks(ids, { place_id: sel.id, level: selLevel }); }} />
      <MovePickModal open={!!moveIds} onClose={() => setMoveIds(null)} places={places} count={moveIds?.length ?? 0}
        onPick={(t) => { const ids = moveIds ?? []; setMoveIds(null); void placeBooks(ids, t, "ย้าย"); }} />
      <SpineCutModal open={cutOpen} onClose={() => setCutOpen(false)} books={selBooks.length ? selBooks : books} title={selTitle}
        onSaved={(undo) => { setCutOpen(false); void done(`ใส่รูปสัน ${undo.length} เล่มแล้ว`, { spines: undo }); }} />
      <ConfirmDialog open={!!delId} onClose={() => setDelId(null)} onConfirm={() => delId && delPlace(delId)} variant="danger"
        title={`ลบ${delId && byId.get(delId) ? placeTitle(byId.get(delId)!) : ""}?`}
        message={delId && byId.get(delId) && !isStorage(byId.get(delId)!.kind) ? "ย้ายไปถังขยะ (กู้คืนได้) · กด ย้อน (Ctrl+Z) เพื่อคืน" : "ย้ายไปถังขยะ (กู้คืนได้) · หนังสือข้างในจะถูกเอาออกจากที่เก็บ แต่ยังอยู่ในคลัง · กด ย้อน (Ctrl+Z) เพื่อคืนทั้งหมด"}
        confirmText="ลบ" />
      {openId && (
        <MasterRecordDrawer key={drawerKey} moduleKey="book_library" apiPath="book_library" title="คลังหนังสือ" icon="📚"
          recordId={openId} navIds={(selBooks.length ? selBooks : books).map((b) => b.id)}
          permissions={{ view: "books.view", create: "books.edit", edit: "books.edit" }}
          onClose={() => setOpenId(null)} onChanged={load} />
      )}
    </div>
  );
}

/** ไม่ได้เลือกอะไร = สรุปทั้งห้อง: ตู้/กล่อง + ชุดที่อยู่ข้างใน (กดไปดูได้) */
function RoomSummary({ room, places, books, hits, onPick }: { room: BookPlace; places: BookPlace[]; books: ShelfBook[]; hits: Set<string>; onPick: (s: ShelfSel) => void }) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const byName = (a: BookPlace, b: BookPlace) => a.name.localeCompare(b.name, "th", { numeric: true });
  const items = places.filter((p) => p.parent_id === room.id && p.kind === "case").sort(byName);
  const boxes = places.filter((p) => p.kind === "box" && roomIdOf(p, byId) === room.id).sort(byName);
  return (
    <div>
      <h2 className="mb-1 font-semibold text-slate-800">{room.name}</h2>
      <p className="mb-3 text-xs text-slate-500">กดตู้/กล่องในภาพ หรือในรายการนี้ เพื่อดูหนังสือ</p>
      <div className="space-y-2">
        {[...items, ...boxes].map((p) => {
          const ser = seriesOf(books.filter((b) => b.place_id === p.id));
          return (
            <button key={p.id} onClick={() => onPick(p.kind === "case" ? { kind: "case", id: p.id, level: 1 } : { kind: "box", id: p.id })}
              className={`block w-full rounded-lg border px-3 py-2 text-left hover:bg-slate-50 ${hits.has(p.id) ? "border-amber-400 bg-amber-50" : "border-slate-200"}`}>
              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800"><Icon name={p.kind === "box" ? "box" : "books"} />{PLACE_LABEL[p.kind]} {p.name}
                <span className="font-normal text-slate-400">· {books.filter((b) => b.place_id === p.id).length} เล่ม{p.kind === "case" ? ` · ${p.levels} ชั้น` : ""}</span></div>
              {ser.length > 0 && <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{ser.map(seriesLine).join(" · ")}</div>}
            </button>
          );
        })}
        {!items.length && !boxes.length && <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีตู้/กล่อง</div>}
      </div>
    </div>
  );
}

/** ระหว่างลาก: ระยะห่างรอบตัว หรือ "ปล่อย = ซ้อนบนกล่อง …" */
type DragInfo = Partial<ReturnType<typeof gapsAround>> & { drop?: string };
/** ป้ายระหว่างลาก — state ของตัวเอง (หน้าแม่ไม่ต้องวาดใหม่ = ลากลื่น) */
function GapBadge({ bind }: { bind: { current: (g: DragInfo | null) => void } }) {
  const [g, setG] = useState<DragInfo | null>(null);
  useEffect(() => { bind.current = (v) => setG((o) => (o && v && JSON.stringify(o) === JSON.stringify(v) ? o : v)); return () => { bind.current = () => {}; }; }, [bind]);
  if (!g) return null;
  if (g.drop) return <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs text-white">{g.drop}</span>;
  return <span className="rounded-md bg-orange-600 px-2 py-0.5 text-xs text-white">ซ้าย {g.left} · ขวา {g.right} · หลัง {g.back} · หน้า {g.front} ม.</span>;
}

/** เลือกหลายชิ้น → จัดแนว / เว้นระยะ (ข้อเสนอ 7) */
function MultiPanel({ list, onAlign, onClear, busy }: { list: BookPlace[]; onAlign: (m: AlignMode) => void; onClear: () => void; busy: boolean }) {
  const modes: AlignMode[] = ["left", "right", "back", "front", "center-x", "center-y", "spread-x", "spread-y"];
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="font-semibold text-slate-800">เลือก {list.length} ชิ้น</h2>
        <div className="flex-1" />
        <button onClick={onClear} className="h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100">ยกเลิกเลือก (Esc)</button>
      </div>
      <p className="mb-2 line-clamp-2 text-xs text-slate-500">{list.map(placeTitle).join(" · ")}</p>
      <div className="mb-1 text-xs text-slate-500">จัดแนว</div>
      <div className="grid grid-cols-2 gap-1.5">
        {modes.map((m) => (
          <button key={m} onClick={() => onAlign(m)} disabled={busy || (m.startsWith("spread") && list.length < 3)}
            className="h-9 rounded-lg border border-slate-200 px-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            title={m.startsWith("spread") && list.length < 3 ? "ต้องเลือก 3 ชิ้นขึ้นไป" : undefined}>{ALIGN_LABEL[m]}</button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">ลากชิ้นไหนก็ได้ = ย้ายทั้งกลุ่ม · ลูกศร = ขยับทั้งกลุ่ม · ทุกอย่างย้อนได้ (Ctrl+Z)</p>
    </div>
  );
}

/** ผนัง / ประตู / หน้าต่าง / เฟอร์นิเจอร์ */
function PartPanel({ p, canEdit, busy, onEdit, onRotate, onDup, onDelete }: { p: BookPlace; canEdit: boolean; busy: boolean; onEdit: () => void; onRotate: () => void; onDup: () => void; onDelete: () => void }) {
  const icon = p.kind === "wall" ? "wall" : p.kind === "door" ? "door" : p.kind === "window" ? "layout-grid" : "bed";
  const ib = "h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-40";
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name={icon} />{placeTitle(p)}</h2>
        <span className="text-xs text-slate-500">{p.kind === "furniture" ? FURNITURE[furnStyle(p.style)].label : PLACE_LABEL[p.kind]}</span>
        <div className="flex-1" />
        {canEdit && <>
          <button onClick={onEdit} className={ib} title="แก้ชื่อ/ขนาด/สี"><Icon name="pencil" /></button>
          <button onClick={onRotate} disabled={busy} className={ib} title="หมุน 90° (R)"><Icon name="refresh" /></button>
          <button onClick={onDup} disabled={busy} className={ib} title="ทำสำเนา (Ctrl+D)"><Icon name="copy" /></button>
          <button onClick={onDelete} className="h-8 rounded-lg px-2 text-sm text-rose-600 hover:bg-rose-50" title="ลบ (ลงถังขยะ)"><Icon name="trash" /></button>
        </>}
      </div>
      <p className="text-sm text-slate-600">{isPart(p.kind) ? "ยาว" : "กว้าง"} {Math.round(p.width * 100)} · {isPart(p.kind) ? "หนา" : "ลึก"} {Math.round(p.depth * 100)} · สูง {Math.round(p.height * 100)} ซม.{p.kind === "window" ? " (ขอบล่างสูงจากพื้น 90 ซม.)" : ""}</p>
      {p.note && <p className="mt-1 text-xs text-slate-500">{p.note}</p>}
      <p className="mt-3 text-[11px] text-slate-400">{p.kind === "furniture" ? "เฟอร์นิเจอร์ไว้กะตำแหน่งในห้อง — ใส่หนังสือไม่ได้" : "ส่วนของห้อง — วางทับเส้นขอบห้องได้ · ไม่ชนกับตู้"}{canEdit ? " · เครื่องมือ ปรับขนาด (S) = ลากยืดในภาพ" : ""}</p>
    </div>
  );
}

export default function BookShelves3DPage() {
  return (
    <PlaygroundShell>
      <Suspense fallback={<LoadingState label="กำลังเปิดห้องหนังสือ…" />}><Inner /></Suspense>
    </PlaygroundShell>
  );
}
