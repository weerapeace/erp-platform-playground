"use client";
/**
 * 📚 ชั้นหนังสือ 3D — /book-library/shelves  (เจ้าของเลือก 2026-12-06: ผังแบบ A วางตู้/กล่องในห้องเอง + ข้อเสนอ 1-6)
 *
 * ภาพห้อง 3D (เครื่องวาดของกลาง components/warehouse-3d ตัวเดียวกับคลัง 3D) · ป้ายลอยเหนือตู้/กล่อง = ชุดที่อยู่ข้างใน
 * กดตู้/ชั้น/กล่อง → แผงข้าง (มือถือ = ใต้ภาพ) โชว์เล่ม: มีรูปสัน = สันเรียง · ไม่มี = ปกซ้อน + ชื่อเรื่องที่ขอบชั้น
 * ค้นชื่อเรื่อง = ตู้/ชั้น/กล่องที่มีเรื่องนั้นขึ้นกรอบส้ม (ข้อเสนอ 1) · ใส่ทั้งชุดเป็นช่วงเล่ม (2) · ลากเรียง/ย้าย (4)
 * ป้าย QR (5) = /book-library/shelves/labels · ตัดรูปสันจากรูปทั้งแถว (6) = SpineCutModal (AI อ่านรูปตัวเดิม)
 * โหมด "จัดผัง": ลากตู้/กล่องย้ายในห้อง · หมุน · เพิ่ม/แก้/ลบ (ลงถังขยะ กู้คืนได้) · ทุกอย่างมีปุ่ม "ย้อนกลับ" + audit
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
import { Warehouse3D } from "@/components/warehouse-3d";
import { apiFetch } from "@/lib/api";
import { clearBookNav, onBooksChanged, setBookNav } from "@/lib/book-nav-store";
import { loadImage, toJpeg } from "@/app/book-library/cover-image";
import {
  PLACE_DEFAULTS, PLACE_LABEL, booksAt, canPlaceAt, footprint, freeSpot, nextPlaceName, placedAt, seriesLine, seriesOf,
  type BookPlace, type BookPlaceKind, type BookSpot, type ShelfBook,
} from "@/lib/book-places";
import { roomModel, type ShelfSel } from "@/components/book-library/shelf-3d-model";
import { ShelfStrip, type BookAction } from "./shelf-panel";
import { MovePickModal, PickBooksModal, PlaceEditModal, SpineCutModal, type MoveTarget } from "./shelf-modals";

const MasterRecordDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });

type Data = { places: BookPlace[]; books: ShelfBook[]; canEdit: boolean };
type Undo = { places?: BookPlace[]; books?: BookSpot[]; spines?: { id: string; spine_r2_key: string | null }[]; delete?: string };
const ROOM_KEY = "book-shelves.room";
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

  const model = useMemo(() => (room ? roomModel(room, places, books, { editable: edit && canEdit, sel, hits }) : null), [room, places, books, edit, canEdit, sel, hits]);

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
  const done = useCallback(async (msg: string, undo?: Undo) => {
    await load();
    if (undo) toast.undo(msg, async () => { const r = await post({ op: "restore", ...undo }); if (r) { toast.success("ย้อนกลับแล้ว"); await load(); } });
    else toast.success(msg);
  }, [load, post, toast]);

  // ── ที่เก็บ
  const newPlace = (kind: BookPlaceKind) => {
    if (kind !== "room" && !room) { toast.warning("สร้างห้องก่อน"); return; }
    setPlaceForm({ kind, name: nextPlaceName(kind, active), ...PLACE_DEFAULTS[kind], parent_id: kind === "room" ? null : room!.id, parent_level: null, color: null, note: null, rot: 0 });
  };
  const savePlace = async (v: Partial<BookPlace>) => {
    const isNew = !v.id;
    let pos = {};
    if (isNew && v.kind !== "room" && v.parent_id) {
      const r = byId.get(v.parent_id);
      if (r?.kind === "room") pos = freeSpot(r, footprint({ width: Number(v.width), depth: Number(v.depth), rot: 0 }), active);
    }
    const r = await post({ op: "save_place", place: { ...v, ...pos } });
    if (!r) return;
    setPlaceForm(null);
    const p = r.place as BookPlace;
    if (isNew && p.kind === "room") pickRoom(p.id);
    if (isNew && p.kind === "case") setSel({ kind: "case", id: p.id, level: 1 });
    if (isNew && p.kind === "box") setSel({ kind: "box", id: p.id });
    await done(isNew ? `เพิ่ม${PLACE_LABEL[p.kind]} ${p.name} แล้ว` : `แก้${PLACE_LABEL[p.kind]} ${p.name} แล้ว`, r.undo);
  };
  const delPlace = async (id: string) => {
    const p = byId.get(id); setDelId(null); setPlaceForm(null);
    const r = await post({ op: "delete_place", id });
    if (!r || !p) return;
    if (sel?.id === id) setSel(null);
    const out = Number(r.books_out ?? 0);
    await done(`ลบ${PLACE_LABEL[p.kind]} ${p.name} แล้ว${out ? ` · เอาหนังสือออก ${out} เล่ม (ยังอยู่ในคลัง)` : ""}`, r.undo);
  };
  const movePlace = async (id: string, x: number, y: number) => {
    const p = byId.get(id); if (!p) return;
    const r = await post({ op: "save_place", place: { id, pos_x: x, pos_y: y } });
    if (r) await done(`ย้าย${PLACE_LABEL[p.kind]} ${p.name} แล้ว`, r.undo);
  };
  const rotatePlace = async (p: BookPlace) => {
    const rot = (p.rot + 1) % 4;
    const turned = { ...p, rot };
    let pos = { pos_x: p.pos_x, pos_y: p.pos_y };
    if (room && !canPlaceAt(turned, p.pos_x, p.pos_y, room, active)) { const f = freeSpot(room, footprint(turned), active.filter((o) => o.id !== p.id)); pos = { pos_x: f.x, pos_y: f.y }; }
    const r = await post({ op: "save_place", place: { id: p.id, rot, ...pos } });
    if (r) await done(`หมุน${PLACE_LABEL[p.kind]} ${p.name} แล้ว`, r.undo);
  };
  const restorePlace = async (p: BookPlace) => {
    const r = await post({ op: "restore", places: [{ ...p, is_active: true }] });
    if (r) { toast.success(`กู้${PLACE_LABEL[p.kind]} ${p.name} คืนแล้ว (หนังสือที่เคยอยู่ข้างใน ต้องใส่กลับเอง หรือกดย้อนกลับตอนลบ)`); await load(); }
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

  if (!canView) return <AccessDenied />;
  if (error && !data) return <div className="p-6"><ErrorState title="โหลดชั้นหนังสือไม่ได้" hint={error} onRetry={load} /></div>;
  if (!data) return <LoadingState label="กำลังเปิดห้องหนังสือ…" />;

  const unplacedCount = books.filter((b) => !b.place_id || !byId.get(b.place_id)?.is_active).length;
  const trash = places.filter((p) => !p.is_active);
  const roomItems = room ? active.filter((p) => p.parent_id === room.id && p.kind !== "room") : [];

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
            {trash.length > 0 && <button onClick={() => setTrashOpen((t) => !t)} className={btn}><Icon name="trash" />ถังขยะ ({trash.length})</button>}
          </>
        )}
      </div>
      {trashOpen && edit && (
        <div className="mb-2 flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
          {trash.map((p) => <button key={p.id} onClick={() => restorePlace(p)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 hover:border-emerald-400"><Icon name="arrow-back-up" className="mr-1" />กู้{PLACE_LABEL[p.kind]} {p.name}</button>)}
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
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div>
            {model && (
              <Warehouse3D model={model} className="h-[300px] sm:h-[420px] lg:h-[560px]"
                onPick={(p) => {
                  if (!p) { setSel(null); return; }
                  const [k, id, lv] = p.split(":");
                  if (k === "x") setSel({ kind: "box", id });
                  else if (k === "c") setSel({ kind: "case", id, level: lv ? Number(lv) : (sel?.id === id && sel.kind === "case" ? sel.level : 1) });
                }}
                canPlace={(id, x, y) => { const p = byId.get(id); return !!p && canPlaceAt(p, x, y, room, active); }}
                onDragEnd={(id, x, y) => { void movePlace(id, x, y); }}>
                {edit && <span className="rounded-md bg-blue-600/90 px-2 py-0.5 text-xs text-white">โหมดจัดผัง: ลากตู้/กล่องย้ายได้</span>}
              </Warehouse3D>
            )}
            {!roomItems.length && <p className="mt-2 text-center text-sm text-slate-500">ห้องนี้ยังว่าง{canEdit ? " — กด \"จัดผัง\" แล้ว \"เพิ่มตู้\" / \"เพิ่มกล่อง\"" : ""}</p>}
          </div>

          {/* แผงข้าง */}
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
            {selPlace && selPlace.is_active ? (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h2 className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name={selPlace.kind === "box" ? "box" : "books"} />{selPlace.kind === "case" ? `ตู้ ${selPlace.name}` : `กล่อง ${selPlace.name}`}</h2>
                  {selPlace.kind === "box" && <span className="text-xs text-slate-500">{placedAt(selPlace, places)}</span>}
                  <div className="flex-1" />
                  {canEdit && <button onClick={() => setPlaceForm({ ...selPlace })} className="h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100" title="แก้ชื่อ/ขนาด/ที่วาง"><Icon name="pencil" /></button>}
                  {canEdit && selPlace.parent_id === room.id && <button onClick={() => rotatePlace(selPlace)} disabled={busy} className="h-8 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100" title="หมุน 90°"><Icon name="refresh" /></button>}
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
      )}

      {placeForm && (
        <PlaceEditModal open onClose={() => setPlaceForm(null)} place={placeForm} places={places} onSave={savePlace}
          onDelete={placeForm.id ? () => setDelId(placeForm.id!) : undefined} />
      )}
      <PickBooksModal open={pickOpen} onClose={() => setPickOpen(false)} books={books} places={places} target={selTitle}
        onPick={(ids) => { setPickOpen(false); if (sel) void placeBooks(ids, { place_id: sel.id, level: selLevel }); }} />
      <MovePickModal open={!!moveIds} onClose={() => setMoveIds(null)} places={places} count={moveIds?.length ?? 0}
        onPick={(t) => { const ids = moveIds ?? []; setMoveIds(null); void placeBooks(ids, t, "ย้าย"); }} />
      <SpineCutModal open={cutOpen} onClose={() => setCutOpen(false)} books={selBooks.length ? selBooks : books} title={selTitle}
        onSaved={(undo) => { setCutOpen(false); void done(`ใส่รูปสัน ${undo.length} เล่มแล้ว`, { spines: undo }); }} />
      <ConfirmDialog open={!!delId} onClose={() => setDelId(null)} onConfirm={() => delId && delPlace(delId)} variant="danger"
        title={`ลบ${delId ? PLACE_LABEL[byId.get(delId)?.kind ?? "case"] : ""} ${delId ? byId.get(delId)?.name ?? "" : ""}?`}
        message="ย้ายไปถังขยะ (กู้คืนได้) · หนังสือข้างในจะถูกเอาออกจากที่เก็บ แต่ยังอยู่ในคลัง · กด ย้อนกลับ ในแจ้งเตือนเพื่อคืนทั้งหมด"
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
  const items = places.filter((p) => p.parent_id === room.id && p.kind !== "room").sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "th", { numeric: true }) : a.kind === "case" ? -1 : 1));
  const boxesOn = (id: string) => places.filter((p) => p.kind === "box" && p.parent_id === id);
  return (
    <div>
      <h2 className="mb-1 font-semibold text-slate-800">{room.name}</h2>
      <p className="mb-3 text-xs text-slate-500">กดตู้/กล่องในภาพ หรือในรายการนี้ เพื่อดูหนังสือ</p>
      <div className="space-y-2">
        {[...items, ...items.flatMap((p) => boxesOn(p.id))].map((p) => {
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
        {!items.length && <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีตู้/กล่อง</div>}
      </div>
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
