"use client";

/**
 * แผง "พนักงาน" ข้างผังคลัง 3D (2026-12-30 · เจ้าของเลือกแบบ B + ข้อเสนอ 1-5)
 *   โหมดจัดผัง: กด/ลากชื่อ แล้วกดจักร/โต๊ะในภาพ = คนไปอยู่ที่นั่น · วางทั้งแผนก · เอาออก · เปลี่ยนหน้าตา
 *   โหมดดูของ: ดูว่าใครอยู่ไหน กดชื่อ = กล้องไปหา · กติกา lib/warehouse-people · รายชื่อ /api/inventory/layout/people
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import { Popover } from "@/components/popover";
import { SearchableSelect } from "@/components/searchable-select";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ErrorState, LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import { findPeople, LOOK_NAME, PEOPLE_LOOKS, personLabel, type PersonLook, type WhPerson, type WhPeopleResponse } from "@/lib/warehouse-people";

/** tags = เปิดป้ายชื่อค้างไว้ทุกคน (ปกติปิด — ชี้/แตะที่ตัวคนแล้วค่อยขึ้น · เจ้าของสั่ง 2026-12-30) */
export type PeoplePrefs = { show: boolean; tags: boolean };
export const parsePeoplePrefs = (v: unknown): PeoplePrefs | null => (v && typeof v === "object" ? { show: (v as PeoplePrefs).show !== false, tags: (v as PeoplePrefs).tags === true } : null);
/** ชนิดข้อมูลตอนลากชื่อเข้าภาพ */
export const PERSON_DRAG = "application/x-wh-person";
export type PersonPlace = { floorId: string; itemId: string; text: string };

/** รูปตัวละคร (ช่องหนึ่งของแถบรูป 10 ตัว) · own = ตัวที่เจ้าตัวแต่งไว้ */
export function LookPic({ look, own, size = 36 }: { look: PersonLook; own?: string | null; size?: number }) {
  const n = PEOPLE_LOOKS.length, i = PEOPLE_LOOKS.indexOf(look), h = (size * 5) / 3;
  const st = own ? { backgroundImage: `url("${r2ImageUrl(own, 0)}")`, backgroundSize: "1200% 100%", backgroundPosition: "0 0" }
    : { backgroundImage: "url(/flow-people/people-faces.webp)", backgroundSize: `${n * 100}% 100%`, backgroundPosition: `${(i / (n - 1)) * 100}% 0` };
  return <span aria-hidden className="block shrink-0 rounded-lg bg-slate-100 bg-no-repeat" style={{ width: size, height: h, ...st }} />;
}

function LookPicker({ p, busy, onLook, close }: { p: WhPerson; busy: boolean; onLook: (v: PersonLook | "random" | null) => void; close: () => void }) {
  const t = useT();
  const pick = (v: PersonLook | "random" | null) => { close(); onLook(v); };
  return (
    <div className="space-y-2 p-3">
      <div className="text-sm font-medium text-slate-800">{t(`หน้าตาของ${personLabel(p)}`, `Look for ${personLabel(p)}`)}</div>
      <div className="grid grid-cols-5 gap-1.5">
        {PEOPLE_LOOKS.map((k) => { const on = k === p.look && !p.own; return (
          <button key={k} type="button" disabled={busy} aria-pressed={on} title={t(...LOOK_NAME[k])} aria-label={t(...LOOK_NAME[k])} onClick={() => pick(k)}
            className={`flex justify-center rounded-lg border p-0.5 disabled:opacity-50 ${on ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-400"}`}><LookPic look={k} size={42} /></button>
        ); })}
      </div>
      <div className="flex gap-1.5">
        <button type="button" disabled={busy} className={btn} onClick={() => pick("random")}><Icon value="i:refresh" />{t("สุ่มใหม่", "Shuffle")}</button>
        {p.picked && <button type="button" disabled={busy} className={btn} onClick={() => pick(null)}>{t("กลับแบบเดิม", "Use default")}</button>}
      </div>
    </div>
  );
}
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const iconBtn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800";

/** แถวผลค้นชื่อพนักงานใน "ของอยู่ไหน" */
export function PeopleHits({ people, query, placeOf, onGoto }: { people: WhPerson[]; query: string; placeOf: (id: string) => PersonPlace | null; onGoto: (id: string) => void }) {
  const t = useT();
  const list = query.trim().length < 2 ? [] : findPeople(people, query).slice(0, 8);
  if (!list.length) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-violet-200 bg-white">
      <div className="bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800">{t("พนักงาน", "People")}</div>
      {list.map((p) => { const at = placeOf(p.id); return (
        <button key={p.id} type="button" disabled={!at} onClick={() => onGoto(p.id)} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-violet-50/60 disabled:cursor-default disabled:hover:bg-white">
          <LookPic look={p.look} own={p.own} size={24} />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-800">{personLabel(p)}</span><span className="block truncate text-[11px] text-slate-500">{at?.text ?? t("ยังไม่มีที่ในผัง", "No place yet")}</span></span>
          {at && <Icon name="chevron-right" className="shrink-0 text-slate-300" />}
        </button>
      ); })}
    </div>
  );
}

export function PeoplePanel({ data, error, onRetry, editable, prefs, setPrefs, placeOf, armed, onArm, onGoto, onRemove, onFill, onLook, busyLook, selCount }: {
  data: WhPeopleResponse | null; error: string | null; onRetry: () => void; editable: boolean;
  prefs: PeoplePrefs; setPrefs: (v: PeoplePrefs) => void;
  placeOf: (id: string) => PersonPlace | null;
  /** คนที่หยิบอยู่ (รอกดจักร/โต๊ะ) */
  armed: string | null; onArm: (id: string | null) => void;
  onGoto: (id: string) => void; onRemove: (id: string) => void;
  onFill: (ids: string[], deptId: string) => void;
  onLook: (p: WhPerson, v: PersonLook | "random" | null) => void; busyLook: string | null;
  /** เลือกชิ้นที่นั่งได้ไว้กี่ชิ้น (วางทั้งแผนก = ลงเฉพาะชิ้นที่เลือก) */
  selCount: number;
}) {
  const t = useT();
  const [q, setQ] = useState(""), [dept, setDept] = useState(""), [show, setShow] = useState<"all" | "no" | "yes">("all");
  const people = data?.people;
  const inDept = useMemo(() => findPeople((people ?? []).filter((p) => !dept || p.department_id === dept), q), [people, dept, q]);
  if (error && !data) return <ErrorState title={t("โหลดรายชื่อไม่ได้", "Couldn't load people")} hint={error} onRetry={onRetry} />;
  if (!data) return <LoadingState rows={4} />;
  const no = inDept.filter((p) => !placeOf(p.id)), list = show === "no" ? no : show === "yes" ? inDept.filter((p) => placeOf(p.id)) : inDept;
  const waiting = dept ? data.people.filter((p) => p.department_id === dept && !placeOf(p.id)).map((p) => p.id) : [];
  const dName = (id: string | null) => { const d = data.departments.find((x) => x.id === id); return d ? t(d.name, d.name_en || d.name) : ""; };
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-slate-700">
        <ToggleSwitch size="sm" on={prefs.show} onChange={(v) => setPrefs({ ...prefs, show: v })} label={t("โชว์คน", "Show people")} />
        <ToggleSwitch size="sm" on={prefs.tags} disabled={!prefs.show} onChange={(v) => setPrefs({ ...prefs, tags: v })} label={t("ป้ายชื่อค้างไว้", "Always show names")} />
      </div>
      {prefs.show && !prefs.tags && <p className="-mt-1 text-xs text-slate-500">{t("ชี้หรือแตะที่ตัวคน = เห็นชื่อ", "Point at or tap a person to see the name")}</p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อ / รหัสพนักงาน", "Search name / code")} aria-label={t("ค้นชื่อพนักงาน", "Search people")}
        className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400" />
      <SearchableSelect value={dept} onChange={setDept} placeholder={t("ทุกแผนก", "All departments")} options={[{ value: "", label: t("ทุกแผนก", "All departments") }, ...data.departments.filter((d) => data.people.some((p) => p.department_id === d.id)).map((d) => ({ value: d.id, label: t(d.name, d.name_en || d.name) }))]} />
      <Choice use="one" fill collapseAtMobile={false} value={show} onChange={setShow} options={[{ key: "all", label: "ทั้งหมด", label_en: "All", count: inDept.length }, { key: "no", label: "ยังไม่มีที่", label_en: "No place", count: no.length }, { key: "yes", label: "มีที่แล้ว", label_en: "Placed", count: inDept.length - no.length }]} />
      {editable && !!waiting.length && (
        <button type="button" onClick={() => onFill(waiting, dept)} className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
          <Icon value="i:users" />{selCount ? t(`วาง ${waiting.length} คนลง ${selCount} ชิ้นที่เลือก`, `Place ${waiting.length} on ${selCount} selected`) : t(`วางทั้งแผนกในชั้นนี้ (${waiting.length} คน)`, `Place whole department here (${waiting.length})`)}
        </button>
      )}
      {editable && <p className="text-xs text-slate-500">{armed ? t("กดจักรหรือโต๊ะในภาพ (กรอบส้ม = ยังว่าง)", "Press a machine or table (orange = free)") : t("กดหรือลากชื่อ แล้ววางที่จักรหรือโต๊ะ", "Press or drag a name onto a machine or table")}</p>}
      {!list.length ? <p className="py-4 text-center text-sm text-slate-400">{t("ไม่พบพนักงาน", "No people found")}</p> : (
        <ul className="-mx-1 space-y-0.5 px-1 lg:max-h-[55vh] lg:overflow-y-auto">
          {list.map((p) => {
            const at = placeOf(p.id), on = armed === p.id;
            return (
              <li key={p.id} className={`flex items-center gap-1 rounded-lg ${on ? "bg-amber-50 ring-1 ring-amber-300" : "hover:bg-slate-50"}`}>
                <button type="button" draggable={editable} aria-pressed={editable ? on : undefined} disabled={!editable && !at}
                  onDragStart={(e) => { e.dataTransfer.setData(PERSON_DRAG, p.id); e.dataTransfer.effectAllowed = "move"; setTimeout(() => onArm(p.id), 0); /* แก้หน้าจอทันทีตอนเริ่มลาก = Chrome ยกเลิกการลาก */ }} onDragEnd={() => onArm(null)}
                  onClick={() => (editable ? onArm(on ? null : p.id) : onGoto(p.id))}
                  className={`flex min-w-0 flex-1 items-center gap-2 p-1 text-left disabled:cursor-default ${editable ? "cursor-grab active:cursor-grabbing" : ""}`}>
                  <LookPic look={p.look} own={p.own} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-800">{personLabel(p)}{p.nickname && p.nickname !== p.name && <span className="ml-1 text-xs text-slate-400">{p.name}</span>}</span>
                    <span className={`block truncate text-[11px] ${at ? "text-emerald-700" : "text-slate-400"}`}>{at?.text ?? (dept ? t("ยังไม่มีที่", "No place yet") : `${t("ยังไม่มีที่", "No place yet")}${p.department_id ? ` · ${dName(p.department_id)}` : ""}`)}</span>
                  </span>
                </button>
                {editable && at && <button type="button" className={iconBtn} title={t("ไปดูที่นั่ง", "Go to place")} aria-label={t(`ไปที่ของ${personLabel(p)}`, `Go to ${personLabel(p)}`)} onClick={() => onGoto(p.id)}><Icon name="map-pin" /></button>}
                {editable && <Popover align="right" width={280} panelClassName="w-[280px]" trigger={(toggle) => <button type="button" disabled={busyLook === p.id} className={iconBtn} title={t("เปลี่ยนหน้าตา", "Change look")} aria-label={t(`เปลี่ยนหน้าตา${personLabel(p)}`, `Change look for ${personLabel(p)}`)} onClick={toggle}><Icon value="i:shirt" /></button>}>{(close) => <LookPicker p={p} busy={busyLook === p.id} onLook={(v) => onLook(p, v)} close={close} />}</Popover>}
                {editable && at && <button type="button" className={iconBtn} title={t("เอาออกจากที่นี่", "Remove from place")} aria-label={t(`เอา${personLabel(p)}ออก`, `Remove ${personLabel(p)}`)} onClick={() => onRemove(p.id)}><Icon value="i:x" /></button>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
