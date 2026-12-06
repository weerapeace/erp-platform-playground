"use client";
/**
 * ป๊อปของหน้าชั้นหนังสือ 3D (ของกลาง ERPModal ทุกตัว)
 *   PickBooksModal  — ใส่หนังสือเข้าชั้น/กล่อง: ค้น · เลือกทั้งชุดเป็นช่วงเล่ม (ข้อเสนอ 2) · ติ๊กทีละเล่ม
 *   PlaceEditModal  — สร้าง/แก้ ห้อง ตู้ กล่อง ผนัง ประตู หน้าต่าง เฟอร์นิเจอร์ (ชื่อ · แบบ · จำนวนชั้น · ขนาด · สี · อยู่ที่ไหน · โน้ต)
 *                     ตู้/กล่อง: แบบสำเร็จ (ข้อเสนอ 4 รอบ 2) กดแล้วเติมขนาด · บันทึกเป็นแบบของเรา · ลบแบบของเรา (ย้อนกลับได้)
 *   MovePickModal   — เลือกที่ปลายทาง (ตู้+ชั้น / กล่อง)
 *   SpineCutModal   — ถ่ายรูปสันทั้งแถว → AI อ่าน (ของเดิม /api/book-library/read-photo) → ตัดเป็นรูปสันรายเล่ม (ข้อเสนอ 6)
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { CameraButton } from "@/components/photo-capture";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { BOOK_PHOTO_THB, type BookPhotoDraft } from "@/lib/book-photo";
import { loadImage, toJpeg } from "@/app/book-library/cover-image";
import {
  FURNITURE, FURNITURE_STYLES, PLACE_COLORS, PLACE_LABEL, furnStyle, isPart, locationText, placedAt, roomIdOf, stackAbove, matchSpine, templateSize, volNum,
  type BookPlace, type BookPlaceKind, type PlaceTemplate, type ShelfBook,
} from "@/lib/book-places";

const inp = "h-9 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-blue-400 focus:outline-none";
const btn = "h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primary = "h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";

/* ───────────── ใส่หนังสือ ───────────── */
export function PickBooksModal({ open, onClose, books, places, target, onPick }: {
  open: boolean; onClose: () => void; books: ShelfBook[]; places: BookPlace[];
  target: string; onPick: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [onlyFree, setOnlyFree] = useState(true);
  useEffect(() => { if (open) { setQ(""); setPicked(new Set()); } }, [open]);
  const groups = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const m = new Map<string, ShelfBook[]>();
    for (const b of books) {
      if (onlyFree && b.place_id) continue;
      if (qq && !`${b.title} ${b.series} ${b.volume}`.toLowerCase().includes(qq)) continue;
      const k = b.series || "(ไม่ได้จัดชุด)"; const a = m.get(k) ?? []; a.push(b); m.set(k, a);
    }
    return [...m.entries()].map(([name, list]) => ({ name, list: list.sort((a, b) => volNum(a.volume) - volNum(b.volume)) })).sort((a, b) => a.name.localeCompare(b.name, "th"));
  }, [books, q, onlyFree]);
  const toggle = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; });

  return (
    <ERPModal open={open} onClose={onClose} title={`ใส่หนังสือ → ${target}`} size="lg" defaultExpanded={false} storageKey="book-shelves-pick"
      footer={<div className="flex w-full items-center gap-2"><span className="text-sm text-slate-500">เลือก {picked.size} เล่ม</span><div className="flex-1" />
        <button className={btn} onClick={onClose}>ยกเลิก</button>
        <button className={primary} disabled={!picked.size} onClick={() => onPick([...picked])}>ใส่ {picked.size} เล่ม</button></div>}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input autoFocus className={`${inp} flex-1`} placeholder="ค้นชื่อเรื่อง / ชุด / เล่มที่" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />เฉพาะเล่มที่ยังไม่มีที่เก็บ</label>
      </div>
      {!groups.length && <div className="py-10 text-center text-sm text-slate-500">ไม่พบเล่ม{onlyFree ? " (ลองเอาติ๊ก \"เฉพาะเล่มที่ยังไม่มีที่เก็บ\" ออก)" : ""}</div>}
      <div className="space-y-3">
        {groups.map((g) => <SeriesPick key={g.name} name={g.name} list={g.list} places={places} picked={picked} toggle={toggle} />)}
      </div>
    </ERPModal>
  );
}

function SeriesPick({ name, list, places, picked, toggle }: { name: string; list: ShelfBook[]; places: BookPlace[]; picked: Set<string>; toggle: (ids: string[], on: boolean) => void }) {
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const all = list.every((b) => picked.has(b.id));
  const pickRange = () => {
    const a = parseFloat(from), z = parseFloat(to || from);
    if (!Number.isFinite(a)) return;
    toggle(list.filter((b) => { const v = volNum(b.volume); return v >= Math.min(a, z) && v <= Math.max(a, z); }).map((b) => b.id), true);
  };
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="flex flex-1 items-center gap-2 text-sm font-medium text-slate-800"><input type="checkbox" checked={all} onChange={(e) => toggle(list.map((b) => b.id), e.target.checked)} />{name} <span className="font-normal text-slate-400">{list.length} เล่ม</span></label>
        <span className="text-xs text-slate-500">เล่ม</span>
        <input className="h-8 w-14 rounded-lg border border-slate-200 px-2 text-sm" inputMode="decimal" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="1" />
        <span className="text-xs text-slate-500">ถึง</span>
        <input className="h-8 w-14 rounded-lg border border-slate-200 px-2 text-sm" inputMode="decimal" value={to} onChange={(e) => setTo(e.target.value)} placeholder="12" />
        <button className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50" onClick={pickRange}>เลือกช่วงนี้</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {list.map((b) => {
          const where = locationText(b, places); const on = picked.has(b.id);
          return (
            <button key={b.id} type="button" onClick={() => toggle([b.id], !on)} title={`${b.title}${where ? ` · อยู่ที่ ${where}` : ""}`}
              className={`relative h-[62px] w-[44px] overflow-hidden rounded border-2 ${on ? "border-blue-600" : "border-transparent"}`}>
              {b.cover_r2_key
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={r2ImageUrl(b.cover_r2_key, 100) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
                : <span className="flex h-full w-full items-center justify-center bg-slate-200 text-[11px] text-slate-600">{b.volume || "—"}</span>}
              <span className="absolute bottom-0 right-0 rounded-tl bg-black/60 px-1 text-[10px] text-white">{b.volume}</span>
              {where && <span className="absolute left-0 top-0 rounded-br bg-amber-500 px-0.5 text-[9px] text-white" title={where}>มีที่</span>}
              {on && <span className="absolute inset-0 bg-blue-600/20" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── สร้าง/แก้ ที่เก็บ ───────────── */
export function PlaceEditModal({ open, onClose, place, places, onSave, onDelete, templates = [], onSaveTemplate, onDeleteTemplate }: {
  open: boolean; onClose: () => void;
  place: Partial<BookPlace> & { kind: BookPlaceKind };
  places: BookPlace[];
  onSave: (p: Partial<BookPlace>) => void;
  onDelete?: () => void;
  /** แบบสำเร็จ (ระบบ + ของเรา) — โชว์เฉพาะตู้/กล่อง */
  templates?: PlaceTemplate[];
  onSaveTemplate?: (t: PlaceTemplate) => void;
  onDeleteTemplate?: (t: PlaceTemplate) => void;
}) {
  const [tplName, setTplName] = useState<string | null>(null);
  const [v, setV] = useState(place);
  useEffect(() => { if (open) setV(place); }, [open, place]);
  const set = (k: keyof BookPlace, val: unknown) => setV((p) => ({ ...p, [k]: val }));
  const rooms = places.filter((p) => p.is_active && p.kind === "room");
  const cases = places.filter((p) => p.is_active && p.kind === "case" && p.id !== v.id);
  const label = v.kind === "furniture" ? FURNITURE[furnStyle(v.style)].label : PLACE_LABEL[v.kind];
  const part = isPart(v.kind);
  const tpls = templates.filter((t) => t.kind === v.kind);
  const applyTpl = (t: PlaceTemplate) => setV((p) => ({ ...p, width: t.width, depth: t.depth, height: t.height, levels: t.levels, ...(t.color ? { color: t.color } : {}) }));
  const sameTpl = (t: PlaceTemplate) => t.width === v.width && t.depth === v.depth && t.height === v.height && (v.kind !== "case" || t.levels === v.levels);
  const dirty = JSON.stringify(v) !== JSON.stringify(place);
  const numIn = (k: "width" | "depth" | "height", t: string) => (
    <label className="text-xs text-slate-500">{t}
      <input className={inp} type="number" step="0.05" min="0.1" value={v[k] ?? ""} onChange={(e) => set(k, e.target.value === "" ? undefined : Number(e.target.value))} />
    </label>
  );
  // กล่องวางบนกล่องอื่นได้ (กองซ้อน) — ยกเว้นตัวเองและกล่องที่ซ้อนอยู่บนตัวเอง
  const mine = new Set(v.id ? [v.id, ...stackAbove(v.id, places)] : []);
  const otherBoxes = places.filter((p) => p.is_active && p.kind === "box" && !mine.has(p.id));
  const parentKind = places.find((p) => p.id === v.parent_id)?.kind;
  const where = !v.parent_id ? "" : parentKind === "room" ? `r:${v.parent_id}` : parentKind === "box" ? `b:${v.parent_id}` : v.parent_level === 0 ? `t:${v.parent_id}` : `c:${v.parent_id}`;
  return (
    <ERPModal open={open} onClose={onClose} title={v.id ? `แก้${label} ${place.name ?? ""}` : `เพิ่ม${label}`} size="md" defaultExpanded={false} hasUnsavedChanges={dirty} storageKey="book-shelves-place"
      footer={<div className="flex w-full items-center gap-2">
        {onDelete && <button className="h-9 rounded-lg px-3 text-sm text-rose-600 hover:bg-rose-50" onClick={onDelete}><Icon name="trash" className="mr-1" />ลบ{label}</button>}
        <div className="flex-1" />
        <button className={btn} onClick={onClose}>ยกเลิก</button>
        <button className={primary} disabled={!String(v.name ?? "").trim()} onClick={() => onSave(v)}>บันทึก</button>
      </div>}>
      <div className="grid grid-cols-2 gap-3">
        {(v.kind === "case" || v.kind === "box") && tpls.length > 0 && (
          <div className="col-span-2">
            <div className="mb-1 text-xs text-slate-500">แบบสำเร็จ (กดเพื่อใช้ขนาดนี้)</div>
            <div className="flex flex-wrap gap-1.5">
              {tpls.map((t) => (
                <span key={(t.system ? "s:" : "u:") + t.name} className={`inline-flex items-center rounded-lg border text-xs ${sameTpl(t) ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-700"}`}>
                  <button type="button" onClick={() => applyTpl(t)} className="px-2 py-1 text-left" title={templateSize(t)}>
                    <span className="block font-medium">{t.name}{!t.system && <span className="ml-1 font-normal text-emerald-600">ของเรา</span>}</span>
                    <span className="block text-[11px] text-slate-500">{templateSize(t)}</span>
                  </button>
                  {!t.system && onDeleteTemplate && <button type="button" onClick={() => onDeleteTemplate(t)} className="px-1.5 text-slate-400 hover:text-rose-600" aria-label={`ลบแบบ ${t.name}`}><Icon name="x" /></button>}
                </span>
              ))}
            </div>
            {onSaveTemplate && (tplName == null
              ? <button type="button" onClick={() => setTplName("")} className="mt-1.5 text-xs text-blue-600 hover:underline">+ บันทึกขนาดตอนนี้เป็นแบบของเรา</button>
              : <div className="mt-1.5 flex gap-1.5">
                  <input autoFocus className={`${inp} h-8`} value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="ชื่อแบบ เช่น ตู้ขาวห้องนอน (ชื่อซ้ำ = บันทึกทับ)" />
                  <button type="button" className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white disabled:opacity-50" disabled={!tplName.trim()}
                    onClick={() => { onSaveTemplate({ name: tplName.trim(), kind: v.kind as "case" | "box", width: Number(v.width) || 0.5, depth: Number(v.depth) || 0.3, height: Number(v.height) || 0.3, levels: Number(v.levels) || 1, color: v.color ?? null }); setTplName(null); }}>บันทึกแบบ</button>
                  <button type="button" className="h-8 rounded-lg px-2 text-xs text-slate-500" onClick={() => setTplName(null)}>ยกเลิก</button>
                </div>)}
          </div>
        )}
        {v.kind === "furniture" && (
          <label className="col-span-2 text-xs text-slate-500">แบบ
            <select className={inp} value={furnStyle(v.style)} onChange={(e) => {
              const st = furnStyle(e.target.value), d = FURNITURE[st], prev = FURNITURE[furnStyle(v.style)];
              setV((p) => ({ ...p, style: st, ...(p.id ? {} : { width: d.w, depth: d.d, height: d.h }), name: !p.name || p.name === prev.label ? d.label : p.name }));
            }}>
              {FURNITURE_STYLES.map((st) => <option key={st} value={st}>{FURNITURE[st].label}</option>)}
            </select>
          </label>
        )}
        <label className="col-span-2 text-xs text-slate-500">ชื่อ{v.kind === "furniture" ? "" : label}
          <input autoFocus className={inp} value={v.name ?? ""} onChange={(e) => set("name", e.target.value)} placeholder={v.kind === "room" ? "เช่น ห้องนอน" : v.kind === "case" ? "เช่น A" : "เช่น 01"} />
        </label>
        {v.kind === "case" && (
          <label className="text-xs text-slate-500">จำนวนชั้น
            <input className={inp} type="number" min="1" max="30" value={v.levels ?? 5} onChange={(e) => set("levels", Number(e.target.value))} />
          </label>
        )}
        {v.kind !== "room" && !part && v.kind !== "furniture" && (
          <label className={`${v.kind === "case" ? "" : "col-span-2"} text-xs text-slate-500`}>อยู่ที่
            <select className={inp} value={where} onChange={(e) => {
              const val = e.target.value;
              setV((p) => ({ ...p, parent_id: val ? val.slice(2) : null, parent_level: val.startsWith("c:") ? (p.parent_level || 1) : val.startsWith("t:") ? 0 : null }));
            }}>
              {rooms.map((r) => <option key={r.id} value={`r:${r.id}`}>พื้น{r.name}</option>)}
              {v.kind === "box" && cases.map((c) => <option key={c.id} value={`c:${c.id}`}>ในช่องตู้ {c.name}</option>)}
              {v.kind === "box" && cases.map((c) => <option key={"t" + c.id} value={`t:${c.id}`}>บนหลังตู้ {c.name}</option>)}
              {v.kind === "box" && otherBoxes.map((b) => <option key={"b" + b.id} value={`b:${b.id}`}>ซ้อนบนกล่อง {b.name}</option>)}
            </select>
          </label>
        )}
        {v.kind === "box" && where.startsWith("c:") && (
          <label className="col-span-2 text-xs text-slate-500">วางบนชั้นที่
            <select className={inp} value={v.parent_level ?? 1} onChange={(e) => set("parent_level", Number(e.target.value))}>
              {Array.from({ length: cases.find((c) => c.id === v.parent_id)?.levels ?? 5 }, (_, i) => <option key={i} value={i + 1}>ชั้น {i + 1}</option>)}
            </select>
          </label>
        )}
        <div className="col-span-2 grid grid-cols-3 gap-2">
          {numIn("width", part ? "ยาว (ม.)" : "กว้าง (ม.)")}{numIn("depth", part ? "หนา (ม.)" : "ลึก (ม.)")}{v.kind !== "room" ? numIn("height", v.kind === "window" ? "สูงบานหน้าต่าง (ม.)" : "สูง (ม.)") : <span />}
        </div>
        {v.kind !== "room" && (
          <div className="col-span-2">
            <div className="mb-1 text-xs text-slate-500">สี</div>
            <div className="flex gap-1.5">
              {PLACE_COLORS.map((c) => <button key={c} type="button" onClick={() => set("color", c)} className={`h-7 w-7 rounded-full border-2 ${v.color === c ? "border-blue-600" : "border-white shadow"}`} style={{ background: c }} aria-label={`สี ${c}`} />)}
              <button type="button" onClick={() => set("color", null)} className="h-7 rounded-full border border-slate-200 px-2 text-xs text-slate-500">ค่าเริ่ม</button>
            </div>
          </div>
        )}
        <label className="col-span-2 text-xs text-slate-500">โน้ต
          <input className={inp} value={v.note ?? ""} onChange={(e) => set("note", e.target.value)} placeholder="เช่น ใต้เตียง / มุมซ้ายประตู" />
        </label>
      </div>
    </ERPModal>
  );
}

/* ───────────── เลือกที่ปลายทาง ───────────── */
export type MoveTarget = { place_id: string; level: number | null };
export function MovePickModal({ open, onClose, places, count, onPick }: {
  open: boolean; onClose: () => void; places: BookPlace[]; count: number; onPick: (t: MoveTarget) => void;
}) {
  const act = places.filter((p) => p.is_active);
  const rooms = act.filter((p) => p.kind === "room");
  const nameOf = (id: string | null) => act.find((p) => p.id === id)?.name ?? "";
  return (
    <ERPModal open={open} onClose={onClose} title={`ย้าย ${count} เล่ม ไปที่…`} size="md" defaultExpanded={false} storageKey="book-shelves-move">
      <div className="space-y-4">
        {rooms.map((r) => {
          const cases = act.filter((p) => p.kind === "case" && p.parent_id === r.id);
          const byId = new Map(act.map((p) => [p.id, p]));
          const boxes = act.filter((p) => p.kind === "box" && roomIdOf(p, byId) === r.id);
          return (
            <div key={r.id}>
              <div className="mb-1.5 text-sm font-medium text-slate-700"><Icon name="home" className="mr-1" />{r.name}</div>
              <div className="space-y-1.5">
                {cases.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center gap-1.5">
                    <span className="w-16 text-sm text-slate-600">ตู้ {c.name}</span>
                    {Array.from({ length: c.levels }, (_, i) => (
                      <button key={i} className="h-8 min-w-9 rounded-lg border border-slate-200 px-2 text-sm hover:border-blue-400 hover:bg-blue-50" onClick={() => onPick({ place_id: c.id, level: i + 1 })}>ชั้น {i + 1}</button>
                    ))}
                  </div>
                ))}
                {boxes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {boxes.map((b) => (
                      <button key={b.id} className="h-8 rounded-lg border border-amber-200 bg-amber-50 px-2 text-sm text-amber-800 hover:border-amber-400" onClick={() => onPick({ place_id: b.id, level: null })}>
                        <Icon name="box" className="mr-1" />กล่อง {b.name}{act.find((p) => p.id === b.parent_id)?.kind !== "room" ? ` (${placedAt(b, act)})` : ""}
                      </button>
                    ))}
                  </div>
                )}
                {!cases.length && !boxes.length && <div className="text-sm text-slate-400">ยังไม่มีตู้/กล่องในห้องนี้</div>}
              </div>
            </div>
          );
        })}
      </div>
    </ERPModal>
  );
}

/* ───────────── ตัดรูปสันจากรูปทั้งแถว (ข้อเสนอ 6) ───────────── */
type Cut = { key: string; draft: BookPhotoDraft; img: string; bookId: string };
export function SpineCutModal({ open, onClose, books, title, onSaved }: {
  open: boolean; onClose: () => void; books: ShelfBook[]; title: string;
  onSaved: (undo: { id: string; spine_r2_key: string | null }[]) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => { if (open) { setCuts([]); setPhoto(null); setBusy(null); } }, [open]);

  const read = async (f: File | undefined) => {
    if (!f) return;
    setBusy("กำลังให้ AI หาสันแต่ละเล่ม…"); setCuts([]);
    const url = URL.createObjectURL(f);
    try {
      const img = await loadImage(url);
      const small = toJpeg(img, 1600, null, 0.85);
      setPhoto(small);
      const res = await apiFetch("/api/book-library/read-photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: small }) });
      const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` })) as { books?: BookPhotoDraft[]; error?: string | null };
      if (j.error) { toast.error(j.error); return; }
      const found = (j.books ?? []).filter((d) => d.box);
      if (!found.length) { toast.warning("AI หาสันหนังสือในรูปไม่เจอ — ลองถ่ายให้ใกล้ขึ้น เห็นสันตรง ๆ"); return; }
      const taken = new Set<string>();
      const out: Cut[] = found.sort((a, b) => (a.box![0] - b.box![0])).map((d, i) => {
        const m = matchSpine(d, books, taken); if (m) taken.add(m.id);
        return { key: String(i), draft: d, img: toJpeg(img, 600, d.box, 0.88), bookId: m?.id ?? "" };
      });
      setCuts(out);
    } catch (e) { toast.error((e as Error).message ?? "อ่านรูปไม่สำเร็จ"); }
    finally { URL.revokeObjectURL(url); setBusy(null); }
  };

  const save = async () => {
    const todo = cuts.filter((c) => c.bookId);
    if (!todo.length) return;
    const undo: { id: string; spine_r2_key: string | null }[] = [];
    let fail = 0;
    for (let i = 0; i < todo.length; i++) {
      setBusy(`กำลังบันทึกรูปสัน ${i + 1}/${todo.length}…`);
      const res = await apiFetch("/api/book-library/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "save_spine", id: todo[i].bookId, data: todo[i].img }) });
      const j = await res.json().catch(() => ({ error: "x" })) as { error?: string | null; undo?: { spines?: { id: string; spine_r2_key: string | null }[] } };
      if (j.error) fail++; else undo.push(...(j.undo?.spines ?? []));
    }
    setBusy(null);
    if (fail) toast.error(`บันทึกไม่ได้ ${fail} เล่ม`);
    onSaved(undo);
  };

  const sorted = [...books].sort((a, b) => (a.series || a.title).localeCompare(b.series || b.title, "th") || volNum(a.volume) - volNum(b.volume));
  return (
    <ERPModal open={open} onClose={onClose} title={`ตัดรูปสันจากรูปทั้งแถว — ${title}`} size="lg" defaultExpanded={false} hasUnsavedChanges={cuts.length > 0} storageKey="book-shelves-spine-cut"
      footer={<div className="flex w-full items-center gap-2"><span className="text-xs text-slate-500">ใช้ AI อ่านรูป ~{BOOK_PHOTO_THB} บาท/รูป</span><div className="flex-1" />
        <button className={btn} onClick={onClose}>ปิด</button>
        <button className={primary} disabled={!!busy || !cuts.some((c) => c.bookId)} onClick={save}>บันทึกรูปสัน {cuts.filter((c) => c.bookId).length} เล่ม</button></div>}>
      <p className="mb-3 text-sm text-slate-600">ถ่ายรูปสันหนังสือทั้งแถวให้ตรง ๆ → AI หาสันแต่ละเล่ม แล้วจับคู่กับเล่มในชั้นนี้ให้ ตรวจ/แก้คู่ก่อนกดบันทึก (รูปสันเดิมยังเก็บ ย้อนกลับได้)</p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className={`${btn} inline-flex cursor-pointer items-center gap-1.5`}><Icon name="upload" />เลือกรูป
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <CameraButton multiple={false} onFiles={(fs) => read(fs[0])} className={btn} />
        {busy && <span className="text-sm text-blue-700">{busy}</span>}
      </div>
      {photo && !cuts.length && !busy && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="mb-3 max-h-48 rounded-lg" />
      )}
      {cuts.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {cuts.map((c) => (
            <div key={c.key} className={`w-[120px] rounded-lg border p-1.5 ${c.bookId ? "border-emerald-300" : "border-slate-200 opacity-70"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.img} alt="" className="mx-auto h-[140px] w-auto max-w-full object-contain" />
              <div className="mt-1 truncate text-[11px] text-slate-500" title={`${c.draft.series || c.draft.title} ${c.draft.volume}`}>AI อ่าน: {c.draft.series || c.draft.title} {c.draft.volume}</div>
              <select className="mt-1 h-8 w-full rounded border border-slate-200 text-xs" value={c.bookId} onChange={(e) => setCuts((p) => p.map((x) => (x.key === c.key ? { ...x, bookId: e.target.value } : x)))}>
                <option value="">— ไม่ใช้ —</option>
                {sorted.map((b) => <option key={b.id} value={b.id}>{(b.series || b.title).slice(0, 18)} {b.volume}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}
