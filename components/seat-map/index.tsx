"use client";

/**
 * เลือกคนแบบ "ห้องแผนก" + จัดที่นั่ง (ของกลาง · จ่ายงานเหมา 2026-12-11 · หน้าแผนกพนักงานใช้ร่วมได้)
 *   <SeatPersonPicker open onClose people departments busyCounts onPick canArrange scope="production" />
 *   - แถว "ล่าสุด" (lib/recent-picks seatPeople) · ค้นชื่อ / ชื่อเล่น / รหัส
 *   - แต่ละแผนก = ห้อง มีโต๊ะ คนนั่งพร้อมรูปหน้า (ไม่มีรูป = วงกลมตัวอักษร) · จุดเขียว = ว่าง · จุดส้ม + "ค้าง N งาน"
 *   - ปุ่ม "จัดที่นั่ง" (canArrange): ลากคนไปโต๊ะ/ห้องอื่น (มือถือ: แตะคน → แตะโต๊ะ) · + โต๊ะ · เปลี่ยนชื่อโต๊ะ · ลบโต๊ะ (คนกลับไป "ยังไม่มีโต๊ะ")
 *     ทุกการเปลี่ยนบันทึกทันที + ย้อนกลับในแจ้งผล · ผังเก็บแยก (lib/seat-layout · /api/seat-layout) ไม่แตะแผนกจริงของพนักงาน
 *   ใช้เมื่อ: เลือกคนรับงานที่อยากเห็นเป็นห้อง/โต๊ะ · ห้ามใช้เมื่อ: เลือกพนักงานในฟอร์ม HR (RealEmployeePicker) · เลือกหลายคนพร้อมกัน (CrewPick)
 */
import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { SearchableSelect } from "@/components/searchable-select";
import { askConfirm } from "@/components/modal/ask-dialog";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";
import type { PersonChibi } from "@/lib/avatar-parts";
import { avatarStageStyle } from "@/components/avatar-maker/stage";
import { NO_DEPT, emptySeatLayout, seatAddTable, seatMove, seatRemoveTable, seatRenameTable, seatRooms, type SeatLayout, type SeatScope } from "@/lib/seat-layout";

export type SeatPickPerson = { id: string; name: string; nickname?: string | null; code?: string | null; department_id?: string | null; photo?: string | null;
  /** ตัวละครจิบิพร้อมวาด (API ส่งมาให้ · มี = โชว์ตัวละครแทนรูป/ตัวอักษร) */
  chibi?: PersonChibi };
type Dept = { id: string; name: string };

const cache: Partial<Record<SeatScope, SeatLayout>> = {};
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export function useSeatLayout(scope: SeatScope, enabled = true) {
  const [layout, setLayout] = useState<SeatLayout>(cache[scope] ?? emptySeatLayout());
  useEffect(() => {
    if (!enabled) return;
    apiFetch(`/api/seat-layout?scope=${scope}`).then((r) => r.json()).then((j) => { /* ไม่มีสิทธิ์/หลุดล็อกอิน = API ส่ง data: [] → ใช้ผังว่าง ไม่ให้หน้าพัง */ if (j?.data?.rooms) { cache[scope] = j.data; setLayout(j.data); } }).catch(() => {});
  }, [scope, enabled]);
  const save = useCallback(async (next: SeatLayout) => {
    const prev = cache[scope] ?? emptySeatLayout();
    cache[scope] = next; setLayout(next);
    const r = await apiFetch("/api/seat-layout", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, layout: next }) });
    if (!r.ok) { cache[scope] = prev; setLayout(prev); throw new Error("save"); }
  }, [scope]);
  return { layout, save };
}

/** ขยับเบา ๆ ตอนชี้/แตะ (keyframes ttBob ใน globals.css) — ใส่ class "group" ที่ปุ่มแม่ */
const BOB = "transition-transform group-hover:[animation:ttBob_0.7s_ease-in-out_infinite] group-active:[animation:ttBob_0.7s_ease-in-out_infinite]";

// ตัววาดจิบิ (./chibi → avatar-maker) โหลดเมื่อมีคนที่มีตัวละครจริงเท่านั้น — ครั้งเดียวทั้งหน้า
// ไม่ติดไปกับทุกหน้าที่โชว์หน้าคน (วัดแล้ว 2026-12-13) · ระหว่างโหลดโชว์วงพื้นหลังแบบเดียวกับตอนตัวละครกำลังวาด
type ChibiMod = typeof import("./chibi");
let chibiMod: ChibiMod | null = null;
let chibiLoading: Promise<ChibiMod> | null = null;
const loadChibi = () => (chibiLoading ??= import("./chibi").then((m) => (chibiMod = m), (e) => { chibiLoading = null; throw e; }));
/** null = ยังโหลดอยู่ · "failed" = โหลดไม่ได้ (ถอยไปรูปถ่าย/ตัวอักษร) */
function useChibiMod(need: boolean): ChibiMod | null | "failed" {
  const [mod, setMod] = useState<ChibiMod | null | "failed">(chibiMod);
  useEffect(() => {
    if (!need || mod) return;
    let live = true;
    loadChibi().then((m) => { if (live) setMod(m); }, () => { if (live) setMod("failed"); });
    return () => { live = false; };
  }, [need, mod]);
  return mod;
}

/** หน้าคน: ตัวละครจิบิ (ถ้ามี) → รูปถ่าย → ตัวอักษรแรก · busy = งานค้าง (ว่างยิ้ม · ค้างเยอะหน้าบึ้ง) */
export function PersonAvatar({ p, size = 32, busy }: { p: SeatPickPerson; size?: number; busy?: number }) {
  const label = (p.nickname?.trim() || p.name).trim();
  const mod = useChibiMod(!!p.chibi);
  if (p.chibi && mod !== "failed") {
    return <span className={`inline-block ${BOB}`}>{mod ? <mod.ChibiFace chibi={p.chibi} size={size} busy={busy} /> : (
      // วงพื้นหลังรอ — โครงเดียวกับ ChibiMoodFrame > AvatarPartThumb (ขนาด/ตำแหน่งไม่ขยับตอนตัวละครขึ้น)
      <span className="relative inline-block"><span className="block"><span className="relative block shrink-0 overflow-hidden rounded-full ring-1 ring-slate-200" style={{ width: size, height: size, ...avatarStageStyle(p.chibi.cfg.bg) }} /></span></span>
    )}</span>;
  }
  return p.photo
    ? <img src={p.photo} alt="" width={size} height={size} draggable={false} className="shrink-0 rounded-full object-cover ring-1 ring-slate-200" style={{ width: size, height: size }} />
    : <span className="flex shrink-0 items-center justify-center rounded-full bg-violet-100 font-semibold text-violet-700" style={{ width: size, height: size, fontSize: size * 0.42 }}>{label.slice(0, 1)}</span>;
}

/** ตัวละครเต็มตัวยืน (ไม่มีจิบิ = รูปหน้าใหญ่แทน) — กล่อง 56×78 · ใช้ที่แคนวาส Workflow (คนรับผิดชอบขั้น) */
export function PersonFigure({ p, busy = 0 }: { p: SeatPickPerson; busy?: number }) {
  if (!p.chibi) return <span className="flex h-[78px] w-[56px] items-end justify-center pb-1"><PersonAvatar p={p} size={46} busy={busy} /></span>;
  return <ChibiFigure chibi={p.chibi} busy={busy} />;
}

/** ตัวละครเต็มตัว (ครอปถึงสะโพก — ยืนหลังขอบโต๊ะ) */
function ChibiFigure({ chibi, busy, desk }: { chibi: PersonChibi; busy: number; desk?: boolean }) {
  const mod = useChibiMod(true);
  return (
    <span className="relative block h-[78px] w-[56px]">
      {mod && mod !== "failed" && <mod.ChibiBody chibi={chibi} busy={busy} className={BOB} />}
      {/* ขอบโต๊ะ (ชิ้นต่อกันเป็นโต๊ะยาวเมื่อนั่งเรียงกัน) */}
      {desk && <span aria-hidden className="absolute -inset-x-[20px] bottom-0 h-3 bg-amber-300/85" />}
    </span>
  );
}
const FULL_KEY = "seat-picker-chibi-full";

export function SeatPersonPicker({ open, onClose, people, departments, busyCounts = {}, onPick, canArrange = false, scope = "production", title, deptFilter = false, noteOf, footer }: {
  open: boolean;
  onClose: () => void;
  people: SeatPickPerson[];
  departments: Dept[];
  /** งานค้างต่อคน (id → จำนวน) */
  busyCounts?: Record<string, number>;
  onPick: (p: SeatPickPerson) => void;
  canArrange?: boolean;
  scope?: SeatScope;
  title?: string;
  /** ช่องกรองแผนก (ข้างช่องค้น) */
  deptFilter?: boolean;
  /** ข้อความใต้ชื่อแทน "ว่าง/ค้าง N งาน" · on = จุดส้ม (เช่น อยู่ขั้นอื่นแล้ว) */
  noteOf?: (p: SeatPickPerson) => { text: string; on: boolean } | null;
  footer?: ReactNode;
}) {
  const t = useT();
  const toast = useToast();
  const { layout, save } = useSeatLayout(scope, open);
  const recent = useRecentPicks<{ id: string }>(RECENT_KEYS.seatPeople, open);
  const [q, setQ] = useState("");
  const [arrange, setArrange] = useState(false);
  const [held, setHeld] = useState<string | null>(null);   // มือถือ: แตะคนแล้วแตะโต๊ะ
  // เต็มตัว / แบบย่อ — จำค่าไว้ในเครื่อง (ค่าเริ่มต้น = เต็มตัว)
  const [full, setFull] = useState(true);
  useEffect(() => { try { setFull(localStorage.getItem(FULL_KEY) !== "0"); } catch { /* ignore */ } }, []);
  const toggleFull = (v: boolean) => { setFull(v); try { localStorage.setItem(FULL_KEY, v ? "1" : "0"); } catch { /* ignore */ } };
  const anyChibi = people.some((p) => p.chibi);
  const [renaming, setRenaming] = useState<{ room: string; id: string; name: string; name_en: string } | null>(null);
  useEffect(() => { if (open) { setQ(""); setArrange(false); setHeld(null); setRenaming(null); } }, [open]);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const deptName = (id: string) => (id === NO_DEPT ? t("ไม่ระบุแผนก", "No department") : departments.find((d) => d.id === id)?.name ?? t("แผนกอื่น", "Other department"));
  const rooms = useMemo(() => seatRooms(layout, departments.map((d) => d.id), people)
    .filter((r) => r.unseated.length || r.tables.length), [layout, departments, people]);
  const [dept, setDept] = useState("");
  const inDept = (p: SeatPickPerson) => !dept || (p.department_id ?? NO_DEPT) === dept;
  const s = q.trim().toLowerCase();
  const hits = s ? people.filter((p) => inDept(p)).filter((p) => `${p.name} ${p.nickname ?? ""} ${p.code ?? ""}`.toLowerCase().includes(s)).slice(0, 60) : [];
  const recentPeople = recent.recent.map((r) => byId.get(r.id)).filter((p): p is SeatPickPerson => !!p && inDept(p));

  const pick = (p: SeatPickPerson) => { if (arrange) { setHeld(held === p.id ? null : p.id); return; } recent.remember({ id: p.id }); onPick(p); onClose(); };
  const commit = async (next: SeatLayout, msg: string) => {
    const prev = layout;
    try { await save(next); toast.undo(msg, () => save(prev).catch(() => toast.error(t("ย้อนกลับไม่สำเร็จ", "Undo failed")))); }
    catch { toast.error(t("บันทึกผังที่นั่งไม่สำเร็จ", "Couldn't save the seating plan")); }
  };
  const place = (personId: string, room: string, table: string | null) => {
    const p = byId.get(personId); if (!p) return;
    setHeld(null);
    void commit(seatMove(layout, personId, room, table), table ? t(`ย้าย ${p.nickname || p.name} แล้ว`, `Moved ${p.nickname || p.name}`) : t(`เอา ${p.nickname || p.name} ออกจากโต๊ะแล้ว`, `Removed ${p.nickname || p.name} from the table`));
  };
  const addTable = (room: string) => {
    const n = (layout.rooms[room]?.tables.length ?? 0) + 1;
    void commit(seatAddTable(layout, room, { id: newId(), name: t(`โต๊ะ ${n}`, `Table ${n}`), seats: [] }), t("เพิ่มโต๊ะแล้ว", "Table added"));
  };
  const removeTable = async (room: string, id: string, name: string, count: number) => {
    if (count && !(await askConfirm({ title: t(`ลบ ${name}?`, `Delete ${name}?`), variant: "danger", confirmText: t("ลบโต๊ะ", "Delete table"),
      message: t(`${count} คนในโต๊ะนี้จะกลับไปกลุ่ม "ยังไม่มีโต๊ะ" ของแผนกตัวเอง (ย้อนกลับได้)`, `${count} people go back to "No table" in their own department (undo available)`) }))) return;
    void commit(seatRemoveTable(layout, room, id), t("ลบโต๊ะแล้ว", "Table deleted"));
  };

  const dragProps = (id: string) => arrange ? {
    draggable: true,
    onDragStart: (e: DragEvent) => { e.dataTransfer.setData("text/seat-person", id); e.dataTransfer.effectAllowed = "move"; },
  } : {};
  const dropProps = (room: string, table: string | null) => arrange ? {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes("text/seat-person")) { e.preventDefault(); e.currentTarget.classList.add("ring-2", "ring-violet-400"); } },
    onDragLeave: (e: DragEvent) => e.currentTarget.classList.remove("ring-2", "ring-violet-400"),
    onDrop: (e: DragEvent) => { e.preventDefault(); e.currentTarget.classList.remove("ring-2", "ring-violet-400"); const id = e.dataTransfer.getData("text/seat-person"); if (id) place(id, room, table); },
    onClick: () => { if (held) place(held, room, table); },
  } : {};

  const chip = (id: string, atDesk = false) => {
    const p = byId.get(id); if (!p) return null;
    const note = noteOf?.(p), busy = note ? 0 : busyCounts[id] ?? 0, amber = note ? note.on : !!busy;
    return (
      <button key={id} type="button" {...dragProps(id)} onClick={(e) => { e.stopPropagation(); pick(p); }}
        title={`${p.code ? `[${p.code}] ` : ""}${p.name}`}
        className={`group flex w-[84px] flex-col items-center gap-1 rounded-xl p-1.5 text-center hover:bg-violet-50 ${held === id ? "bg-violet-100 ring-2 ring-violet-500" : ""} ${arrange ? "cursor-grab active:cursor-grabbing" : ""}`}>
        <span className="relative">
          {full && p.chibi ? <ChibiFigure chibi={p.chibi} busy={busy} desk={atDesk} /> : <PersonAvatar p={p} size={40} busy={busy} />}
          <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${amber ? "bg-amber-500" : "bg-emerald-500"}`} />
        </span>
        <span className="w-full truncate text-xs font-medium text-slate-800">{p.nickname?.trim() || p.name}</span>
        <span className={`text-[10px] leading-none ${amber ? "text-amber-700" : "text-emerald-700"}`}>{note ? note.text : busy ? t(`ค้าง ${busy} งาน`, `${busy} pending`) : t("ว่าง", "Free")}</span>
      </button>
    );
  };

  return (
    <ERPModal open={open} onClose={onClose} size="xl" storageKey="seat-person-picker" footer={footer} title={title ?? t("เลือกคน", "Pick a person")}
      description={arrange ? t("ลากคนไปโต๊ะ/ห้องอื่น (มือถือ: แตะคน แล้วแตะโต๊ะ) · ผังนี้ไม่เปลี่ยนแผนกจริงของพนักงาน", "Drag people to another table/room (phone: tap a person, then a table) · this plan doesn't change anyone's real department") : undefined}
      headerActions={(canArrange || anyChibi) ? (<span className="flex items-center gap-1.5">
        {anyChibi && (
          <span className="inline-flex h-8 overflow-hidden rounded-md border text-xs">
            {([[true, t("เต็มตัว", "Full body")], [false, t("แบบย่อ", "Compact")]] as const).map(([v, label]) => (
              <button key={String(v)} type="button" aria-pressed={full === v} onClick={() => toggleFull(v)} className={`px-2 ${full === v ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{label}</button>
            ))}
          </span>
        )}
        {canArrange && <button type="button" onClick={() => { setArrange((v) => !v); setHeld(null); }} className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs ${arrange ? "border-violet-600 bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
          <Icon value={arrange ? "i:check" : "i:armchair"} size={14} />{arrange ? t("เสร็จ", "Done") : t("จัดที่นั่ง", "Arrange seats")}
        </button>}
      </span>) : undefined}>
      <div className="space-y-3">
        {!arrange && <div className="flex flex-wrap gap-2">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อ / ชื่อเล่น / รหัส", "Search name / nickname / code")} className={`h-10 rounded-lg border border-slate-200 px-3 text-sm ${deptFilter ? "min-w-[12rem] flex-1" : "w-full"}`} />
          {deptFilter && <SearchableSelect className="w-full sm:w-56" value={dept} placeholder={t("ทุกแผนก", "All departments")} options={departments.filter((d) => people.some((p) => p.department_id === d.id)).map((d) => ({ value: d.id, label: d.name }))} onChange={(v) => setDept(v ?? "")} />}
        </div>}
        {s ? (
          hits.length ? <div className="flex flex-wrap gap-1">{hits.map((p) => chip(p.id))}</div>
            : <div className="py-8 text-center text-sm text-slate-400">{t("ไม่พบคนที่ค้น ลองพิมพ์ชื่อเล่นหรือรหัส", "No one found. Try a nickname or code")}</div>
        ) : (
          <>
            {!arrange && recentPeople.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">{t("ล่าสุด", "Recent")}</div>
                <div className="flex flex-wrap gap-1">{recentPeople.map((p) => chip(p.id))}</div>
              </div>
            )}
            {!people.length && <div className="py-8 text-center text-sm text-slate-400">{t("ยังไม่มีรายชื่อคน", "No people yet")}</div>}
            <div className="grid gap-3 lg:grid-cols-2">
              {rooms.filter((r) => !dept || r.id === dept).map((r) => (
                <section key={r.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
                  <div className="mb-2 flex items-center gap-2">
                    <Icon value="i:door" size={16} />
                    <span className="text-sm font-semibold text-slate-800">{deptName(r.id)}</span>
                    <span className="text-xs text-slate-400">{t(`${r.unseated.length + r.tables.reduce((a, x) => a + x.people.length, 0)} คน`, `${r.unseated.length + r.tables.reduce((a, x) => a + x.people.length, 0)} people`)}</span>
                    {arrange && r.id !== NO_DEPT && <button type="button" onClick={() => addTable(r.id)} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border bg-white px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:plus" size={12} />{t("โต๊ะ", "Table")}</button>}
                  </div>
                  <div className="space-y-2">
                    {r.tables.map(({ table, people: ps }) => (
                      <div key={table.id} {...dropProps(r.id, table.id)} className={`rounded-xl border border-amber-200 bg-amber-50/50 p-1.5 ${held ? "cursor-pointer" : ""}`}>
                        <div className="flex items-center gap-1.5 px-1 text-xs font-medium text-amber-800">
                          <Icon value="i:table" size={13} />
                          {renaming?.id === table.id ? (
                            <form className="flex flex-1 flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void commit(seatRenameTable(layout, r.id, table.id, renaming.name, renaming.name_en), t("เปลี่ยนชื่อโต๊ะแล้ว", "Table renamed")); setRenaming(null); }}>
                              <input autoFocus value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} className="h-7 w-28 rounded border px-1.5 text-xs" aria-label={t("ชื่อโต๊ะ", "Table name")} />
                              <input value={renaming.name_en} onChange={(e) => setRenaming({ ...renaming, name_en: e.target.value })} placeholder="English" className="h-7 w-24 rounded border px-1.5 text-xs" aria-label={t("ชื่ออังกฤษ", "English name")} />
                              <button type="submit" className="h-7 rounded bg-slate-900 px-2 text-white">{t("บันทึก", "Save")}</button>
                              <button type="button" onClick={() => setRenaming(null)} className="h-7 rounded border bg-white px-2">{t("ยกเลิก", "Cancel")}</button>
                            </form>
                          ) : (
                            <>
                              <span className="truncate">{t(table.name, table.name_en || table.name)}</span>
                              {arrange && <>
                                <button type="button" onClick={(e) => { e.stopPropagation(); setRenaming({ room: r.id, id: table.id, name: table.name, name_en: table.name_en ?? "" }); }} aria-label={t("เปลี่ยนชื่อโต๊ะ", "Rename table")} className="ml-auto rounded p-1 hover:bg-amber-100"><Icon value="i:pencil" size={12} /></button>
                                <button type="button" onClick={(e) => { e.stopPropagation(); void removeTable(r.id, table.id, table.name, ps.length); }} aria-label={t("ลบโต๊ะ", "Delete table")} className="rounded p-1 hover:bg-rose-100 hover:text-rose-600"><Icon value="i:trash" size={12} /></button>
                              </>}
                            </>
                          )}
                        </div>
                        <div className="flex min-h-[3rem] flex-wrap">{ps.map((x) => chip(x, true))}{!ps.length && <span className="px-2 py-3 text-xs text-slate-400">{arrange ? t("ลากคนมาวางที่นี่", "Drop people here") : t("ยังไม่มีคนนั่ง", "Nobody seated")}</span>}</div>
                      </div>
                    ))}
                    {(r.unseated.length > 0 || arrange) && (
                      <div {...dropProps(r.id, null)} className={`rounded-xl border border-dashed border-slate-300 p-1.5 ${held ? "cursor-pointer" : ""}`}>
                        {r.tables.length > 0 && <div className="px-1 text-xs text-slate-500">{t("ยังไม่มีโต๊ะ", "No table")}</div>}
                        <div className="flex min-h-[2.5rem] flex-wrap">{r.unseated.map((x) => chip(x))}</div>
                      </div>
                    )}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </ERPModal>
  );
}
