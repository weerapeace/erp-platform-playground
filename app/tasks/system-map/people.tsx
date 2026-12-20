"use client";
/**
 * 🧑 คนบนผังวางแผนระบบ (เจ้าของเลือก 2026-12-20 แบบ ข + ข้อ 1-6)
 *   usePlanPeople     ข้อมูลตัวละคร/ชื่อ/แผนกของกล่องคนบนผัง (/api/system-plan/people) → prop people ของ FlowchartBoard
 *   AddPersonModal    เพิ่มคน / เปลี่ยนคน — เลือกจากพนักงานจริง (RealEmployeePicker · ค่าเริ่ม) หรือผู้ใช้ระบบ (UserPicker)
 *   PersonCard        กดตัวละคร → การ์ดโปรไฟล์ + กล่องที่ดูแล (หลัก/สำรอง · เลิกผูก · พาไปกล่อง) — แบบเดียวกับการ์ดรายละเอียด (./detail-card)
 *   BoxOwners         ในการ์ดกล่อง: ใครดูแล + ผูกคนบนผังกับกล่องนี้ (ทางเลือกของการลากเส้น · ใช้บนมือถือ)
 *   ตัวละคร = ของกลาง PersonFigure (components/seat-map) · ไม่แตะประวัติพนักงาน / avatar_config · แก้ทุกอย่างผ่านกระดาน = ย้อน Ctrl+Z ได้
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { BottomSheet, ERPModal } from "@/components/modal";
import { Choice } from "@/components/choice";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { RealEmployeePicker, type EmployeePickerValue } from "@/components/real-employee-picker";
import { PersonFigure } from "@/components/seat-map";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { PERSON_ROLE_META, type FlowNodeData, type FlowPersonRole, type FlowScene } from "@/lib/flowchart";
import { ownersOf, planPeople } from "@/lib/system-plan-people";
import type { FlowBoardDetailApi, FlowBoardPeople, FlowPersonInfo } from "@/components/flowchart-board";
import type { PlanPersonInfo } from "@/lib/system-plan-people-server";

const keyOf = (d: Pick<FlowNodeData, "uid" | "eid">) => (d.eid ? `e:${d.eid}` : d.uid ? `u:${d.uid}` : "");

/** ข้อมูลคนบนผัง — โหลดเฉพาะคนที่ยังไม่มีข้อมูล (เพิ่มคนใหม่ = โหลดเพิ่มทีละคน) */
export function usePlanPeople(scene: FlowScene | null): { board: FlowBoardPeople; infoOf: (d: Pick<FlowNodeData, "uid" | "eid" | "label">) => FlowPersonInfo | null; raw: Record<string, PlanPersonInfo> } {
  const [map, setMap] = useState<Record<string, PlanPersonInfo>>({});
  const asked = useRef(new Set<string>());
  const want = useMemo(() => {
    const u = new Set<string>(), e = new Set<string>();
    for (const n of scene?.nodes ?? []) if (n.type === "person") { if (n.data.eid) e.add(n.data.eid); else if (n.data.uid) u.add(n.data.uid); }
    return { u: [...u].filter((x) => !asked.current.has(`u:${x}`)).sort(), e: [...e].filter((x) => !asked.current.has(`e:${x}`)).sort() };
  }, [scene]);
  const wantKey = `${want.u.join(",")}|${want.e.join(",")}`;
  useEffect(() => {
    if (!want.u.length && !want.e.length) return;
    for (const x of want.u) asked.current.add(`u:${x}`);
    for (const x of want.e) asked.current.add(`e:${x}`);
    apiFetch(`/api/system-plan/people?u=${want.u.join(",")}&e=${want.e.join(",")}`).then((r) => r.json())
      .then((j) => { if (j?.data) setMap((m) => ({ ...m, ...j.data })); })
      .catch(() => { for (const x of want.u) asked.current.delete(`u:${x}`); for (const x of want.e) asked.current.delete(`e:${x}`); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantKey]);
  const infoOf = useMemo(() => (d: Pick<FlowNodeData, "uid" | "eid" | "label">): FlowPersonInfo | null => {
    const i = map[keyOf(d)] ?? (d.uid ? map[`u:${d.uid}`] : undefined);
    return i ? { id: i.id, name: i.name, nickname: i.nickname, code: i.code, photo: i.photo, chibi: i.chibi, dept: i.dept, dept_en: i.dept_en } : null;
  }, [map]);
  const board = useMemo<FlowBoardPeople>(() => ({ info: infoOf, ownerBadge: true }), [infoOf]);
  return { board, infoOf, raw: map };
}

export type PickedPerson = { uid?: string | null; eid?: string | null; name: string };

/** เพิ่มคน / เปลี่ยนคน — พนักงานจริงเป็นค่าเริ่ม (พนักงานส่วนใหญ่ไม่มีบัญชีล็อกอิน) */
export function AddPersonModal({ change, onClose, onPick }: { change?: string | null; onClose: () => void; onPick: (p: PickedPerson) => void }) {
  const t = useT();
  const [src, setSrc] = useState<"emp" | "user">("emp");
  const pickEmp = (v: EmployeePickerValue | null) => { if (v) onPick({ eid: v.id, name: String((v as { nickname?: string | null }).nickname || v.name) }); };
  const pickUser = (v: UserPickerValue | null) => { if (v) onPick({ uid: v.id, name: v.name }); };
  return (
    <ERPModal open onClose={onClose} size="sm" title={change ? t(`เปลี่ยนคน (แทน ${change})`, `Change person (replacing ${change})`) : t("เพิ่มคนบนผัง", "Add a person to the map")}
      description={t("ตัวละครของคนนั้นขึ้นบนผัง · ยังไม่แต่งตัว = ใส่ชุดแผนกให้ · ไม่แก้ข้อมูลพนักงาน", "Their character appears on the map · not dressed yet = department look · employee records are not changed")}>
      <div className="space-y-3 text-[13px]">
        <Choice use="one" label={t("เลือกจาก", "Pick from")} value={src} onChange={(v) => setSrc(v as "emp" | "user")} collapseAt={false}
          options={[{ key: "emp", label: "พนักงาน", label_en: "Employees" }, { key: "user", label: "ผู้ใช้ระบบ (ล็อกอินได้)", label_en: "System users" }]} />
        {src === "emp"
          ? <RealEmployeePicker value={null} onChange={pickEmp} disableCreate placeholder={t("ค้นชื่อ / ชื่อเล่น / รหัส / แผนก", "Search name / nickname / code / department")} />
          : <UserPicker value={null} onChange={pickUser} placeholder={t("ค้นชื่อ / อีเมล", "Search name / email")} />}
        <p className="text-[12px] text-slate-500">{t("วางแล้วลากจุดข้างตัวละครไปกล่องที่เขาดูแล หรือกดกล่องแล้วเลือก \"เพิ่มคนดูแล\"", "Then drag a dot from the character to the boxes they handle, or tap a box and choose \"Add owner\"")}</p>
      </div>
    </ERPModal>
  );
}

/** การ์ดคน (ข้อ 3) — คอม = การ์ดลอยมุมขวาบน · มือถือ = แผ่นเลื่อนขึ้นจากล่าง (แบบเดียวกับ ./detail-card) */
export function PersonCard({ personId, scene, info, api, editable, onClose, onChangePerson }: {
  personId: string; scene: FlowScene; info: PlanPersonInfo | null; api: FlowBoardDetailApi | null; editable: boolean; onClose: () => void; onChangePerson: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const wide = useMediaQuery("(min-width: 1024px)");
  const node = scene.nodes.find((n) => n.id === personId && n.type === "person");
  const me = useMemo(() => planPeople(scene).find((p) => p.id === personId), [scene, personId]);
  if (!node || !me) return null;
  const name = info?.nickname || node.data.label || info?.name || "—";
  const can = editable && !!api;
  const remove = () => {
    api!.removeBox(personId); onClose();
    toast.undo(t(`เอา ${name} ออกจากผังแล้ว`, `Removed ${name} from the map`), () => api!.undo());
  };
  const body = (
    <div className="space-y-3 text-[13px]">
      <div className="flex items-end gap-3">
        <span className="shrink-0 scale-125 origin-bottom-left"><PersonFigure p={{ id: info?.id ?? personId, name, photo: info?.photo ?? null, chibi: info?.chibi }} /></span>
        <div className="min-w-0 pl-3">
          <div className="font-semibold text-slate-900 text-[15px] truncate">{name}</div>
          {info && info.name !== name && <div className="text-slate-600 truncate">{info.name}</div>}
          <div className="text-[12px] text-slate-500 truncate">{[t(info?.dept ?? "", info?.dept_en || info?.dept || ""), info?.code].filter(Boolean).join(" · ") || t("ไม่ระบุแผนก", "No department")}</div>
          {info?.left && <span className="mt-1 inline-flex rounded-full border border-rose-200 bg-rose-50 px-2 text-[11px] text-rose-700">{t("ไม่ได้ทำงานแล้ว — ควรเปลี่ยนคน", "No longer active — consider changing")}</span>}
        </div>
      </div>
      <section>
        <h4 className="text-[12px] text-slate-500 flex items-center gap-1"><Icon value="i:route" />{t("กล่องที่ดูแล", "Boxes they handle")} <b className="text-slate-800">{me.boxes.length}</b></h4>
        {me.boxes.length === 0 ? (
          <p className="mt-1 text-slate-400">{t("ยังไม่ได้ดูแลกล่องไหน — ลากจุดข้างตัวละครไปกล่อง หรือกดกล่องแล้ว \"เพิ่มคนดูแล\"", "Not handling any box yet — drag a dot from the character to a box, or tap a box and \"Add owner\"")}</p>
        ) : (
          <ul className="mt-1.5 space-y-1">
            {me.boxes.map((b) => (
              <li key={b.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
                <button type="button" onClick={() => api?.focusBox(b.id)} className="flex-1 min-w-0 truncate text-left text-slate-800 hover:text-violet-700" title={t("พาไปที่กล่อง", "Go to the box")}>{b.label || t("(ไม่มีชื่อ)", "(untitled)")}</button>
                {can ? <RoleToggle role={b.role} onChange={(r) => api!.setPersonLink(personId, b.id, r)} />
                  : <RoleChip role={b.role} />}
                {can && <button type="button" onClick={() => { api!.setPersonLink(personId, b.id, null); toast.undo(t("เลิกผูกแล้ว", "Unassigned"), () => api!.undo()); }} aria-label={t("เลิกผูก", "Unassign")} title={t("เลิกผูก", "Unassign")} className="h-7 w-7 shrink-0 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center"><Icon value="i:unlink" /></button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {can && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" onClick={onChangePerson} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"><Icon value="i:user-edit" />{t("เปลี่ยนคน", "Change person")}</button>
          <button type="button" onClick={remove} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-700"><Icon value="i:trash" />{t("เอาออกจากผัง", "Remove from map")}</button>
        </div>
      )}
    </div>
  );
  if (!wide) return <BottomSheet open onClose={onClose} title={name} backKey="system-map-person">{body}</BottomSheet>;
  return (
    <div className="absolute right-3 top-36 z-20 w-80 max-h-[calc(100%-10rem)] overflow-y-auto rounded-xl border border-orange-200 bg-white p-3 shadow-lg">
      <div className="flex items-start gap-2 mb-1">
        <h3 className="flex-1 min-w-0 font-semibold text-slate-500 text-[12px] leading-snug flex items-center gap-1"><Icon value="i:user" />{t("คนบนผัง", "Person on the map")}</h3>
        <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="h-7 w-7 rounded-md hover:bg-slate-100 text-slate-500 flex items-center justify-center"><Icon name="x" /></button>
      </div>
      {body}
    </div>
  );
}

function RoleChip({ role }: { role: FlowPersonRole }) {
  const t = useT();
  return <span className={`shrink-0 rounded-full border px-1.5 text-[11px] ${role === "main" ? "border-orange-300 bg-orange-50 text-orange-800" : "border-dashed border-orange-300 text-orange-700"}`}>{t(PERSON_ROLE_META[role].short, PERSON_ROLE_META[role].en)}</span>;
}

function RoleToggle({ role, onChange }: { role: FlowPersonRole; onChange: (r: FlowPersonRole) => void }) {
  return (
    <span className="shrink-0">
      <Choice use="one" value={role} onChange={(v) => onChange(v as FlowPersonRole)} collapseAt={false}
        options={(Object.keys(PERSON_ROLE_META) as FlowPersonRole[]).map((r) => ({ key: r, label: PERSON_ROLE_META[r].short, label_en: PERSON_ROLE_META[r].en }))} />
    </span>
  );
}

/** ในการ์ดกล่อง: ใครดูแลกล่องนี้ + ผูกคนบนผัง (เลือกคน + บทบาท) — ทางเลือกของการลากเส้น (มือถือ) */
export function BoxOwners({ nodeId, scene, api, editable, infoOf, onOpenPerson }: {
  nodeId: string; scene: FlowScene; api: FlowBoardDetailApi | null; editable: boolean;
  infoOf: (d: Pick<FlowNodeData, "uid" | "eid" | "label">) => FlowPersonInfo | null; onOpenPerson: (id: string) => void;
}) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState("");
  const [role, setRole] = useState<FlowPersonRole>("main");
  const owners = ownersOf(scene, nodeId);
  const free = scene.nodes.filter((n) => n.type === "person" && !owners.some((o) => o.id === n.id));
  const can = editable && !!api;
  return (
    <section className="rounded-lg border border-orange-100 bg-orange-50/40 p-2">
      <div className="text-[12px] text-slate-600 flex items-center gap-1"><Icon value="i:users" />{t("คนดูแล", "Owners")}
        {!owners.length && <span className="ml-1 rounded-full border border-orange-200 bg-white px-1.5 text-[11px] text-orange-700">{t("ยังไม่มีคนดูแล", "No owner")}</span>}</div>
      {owners.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {owners.map((o) => {
            const node = scene.nodes.find((n) => n.id === o.id)!;
            const i = infoOf(node.data);
            return (
              <li key={o.id}>
                <button type="button" onClick={() => onOpenPerson(o.id)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-0.5 pr-2 hover:bg-slate-50">
                  <span className="inline-flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-[11px] font-semibold text-violet-700">
                    {i?.photo ? <img src={i.photo} alt="" className="h-6 w-6 object-cover" /> : (o.name || "?").slice(0, 1)}
                  </span>
                  <span className="text-[12px] text-slate-800">{o.name}</span><RoleChip role={o.role} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {can && !adding && (
        <button type="button" onClick={() => { setAdding(true); setPick(free[0]?.id ?? ""); }} disabled={!free.length}
          title={!free.length ? t("ยังไม่มีคนอื่นบนผัง — กด \"เพิ่มคน\" ด้านบนก่อน", "No other people on the map — use \"Add person\" first") : undefined}
          className="mt-1.5 inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-orange-200 bg-white text-[12px] text-orange-800 hover:bg-orange-50 disabled:opacity-50"><Icon name="plus" />{t("เพิ่มคนดูแล", "Add owner")}</button>
      )}
      {can && adding && free.length > 0 && (
        <div className="mt-2 space-y-2">
          <Choice use="one" label={t("คนบนผัง", "Person on the map")} value={pick} onChange={setPick} collapseAt={6}
            options={free.map((n) => ({ key: n.id, label: n.data.label || "—", label_en: n.data.label || "—" }))} />
          <Choice use="one" label={t("บทบาท", "Role")} value={role} onChange={(v) => setRole(v as FlowPersonRole)} collapseAt={false}
            options={(Object.keys(PERSON_ROLE_META) as FlowPersonRole[]).map((r) => ({ key: r, label: PERSON_ROLE_META[r].th, label_en: PERSON_ROLE_META[r].en }))} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12px]">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={!pick} onClick={() => { api!.setPersonLink(pick, nodeId, role); setAdding(false); }} className="h-8 px-3 rounded-lg bg-orange-500 text-white hover:bg-orange-600 text-[12px] disabled:opacity-50">{t("ผูก", "Assign")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
