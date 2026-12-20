"use client";

/**
 * กล่อง "คน" บนกระดาน flowchart (เจ้าของเลือก 2026-12-20 แบบ ข + ข้อ 1-6 · ผังวางแผนระบบ)
 *   ตัวละครเต็มตัว (PersonFigure ของกลาง components/seat-map — ไม่วาดตัวละครใหม่) + ชื่อ · วางที่ไหนก็ได้
 *   ลากจุดข้างตัวไปกล่อง = เส้น "รับผิดชอบหลัก" (เส้นส้มทึบ) · กดเส้นสลับ "สำรอง" (เส้นส้มประ) — แบบเดียวกับแคนวาส Workflow lay.links
 *   คนที่เพิ่งเพิ่มเด้งขึ้นมา (ข้อ 1 · ลดการเคลื่อนไหว = ไม่เด้ง) · กล่องงานที่ไม่มีใครดูแล = ป้าย "ยังไม่มีคนดูแล" (ข้อ 4 · OwnerBadge)
 *   ข้อมูลตัวละคร/ชื่อ/แผนก หน้าแม่ส่งมาทาง prop people ของ FlowchartBoard (ตัวละครยังไม่แต่ง = ชุดแผนก · ช่วงเทศกาล = ชุดเทศกาล — ฝั่งเซิร์ฟเวอร์ resolvePersonChibi)
 *   ไม่มี prop people = กระดานไม่มีปุ่มเพิ่มคน · ฉากที่มีคนอยู่แล้วโชว์เป็นวงกลมตัวอักษร
 */
import { createContext, useContext, useState } from "react";
import { Handle, NodeToolbar, Position, type NodeProps } from "@xyflow/react";
import { Icon } from "@/components/icon";
import { PersonFigure, type SeatPickPerson } from "@/components/seat-map";
import { OWNED_KINDS, PERSON_ROLE_META, type FlowNodeData, type FlowPersonRole } from "@/lib/flowchart";
import type { FlowRFNode } from "./nodes";

/** ข้อมูลคนที่หน้าแม่หาให้ (ชื่อ · รูป · ตัวละคร · แผนก) */
export type FlowPersonInfo = SeatPickPerson & { dept?: string | null; dept_en?: string | null };
/** หน้าแม่เปิดใช้คนบนกระดาน */
export type FlowBoardPeople = {
  /** หาข้อมูลของกล่องคน (uid / eid) · null = ยังโหลดอยู่ / ไม่รู้จัก → วงกลมตัวอักษรจากชื่อในกล่อง */
  info: (d: Pick<FlowNodeData, "uid" | "eid" | "label">) => FlowPersonInfo | null;
  /** ป้าย "ยังไม่มีคนดูแล" บนกล่องหน้า/กล่อง/รายการงาน (โชว์เมื่อผังมีคนอย่างน้อย 1 คน) */
  ownerBadge?: boolean;
};
export type FlowPeopleCtxValue = FlowBoardPeople & {
  t: (th: string, en: string) => string;
  readOnly: boolean;
  /** กล่องที่มีเส้นจากคนมาหา */
  owned: Set<string>;
  hasPeople: boolean;
  /** เวลาที่กระดานโหลดเสร็จ — คนที่โผล่หลังจากนี้ = เพิ่งเพิ่ม → เด้ง */
  readySince: number;
  setRole: (edgeId: string, role: FlowPersonRole) => void;
  removeNodes: (ids: string[]) => void;
  openPerson?: (id: string) => void;
};
export const FlowPeopleCtx = createContext<FlowPeopleCtxValue | null>(null);

const HANDLES: [string, Position][] = [["t", Position.Top], ["r", Position.Right], ["b", Position.Bottom], ["l", Position.Left]];

export function PersonNodeView({ id, data, selected }: NodeProps<FlowRFNode>) {
  const ctx = useContext(FlowPeopleCtx);
  const info = ctx?.info(data) ?? null;
  const name = (info?.nickname?.trim() || data.label || info?.name || "?").trim();
  // เด้งเฉพาะคนที่โผล่หลังกระดานโหลดเสร็จ (เพิ่มเอง · ผู้ช่วยเพิ่ม · ย้อนกลับ) — ตอนเปิดหน้าไม่เด้งทั้งผัง
  const [pop] = useState(() => !!ctx && ctx.readySince > 0 && Date.now() - ctx.readySince > 600);
  const readOnly = ctx?.readOnly ?? true;
  const t = ctx?.t ?? ((th: string) => th);
  const p: SeatPickPerson = info ?? { id: data.uid ?? data.eid ?? id, name };
  return (
    <>
      {!readOnly && ctx && (
        <NodeToolbar isVisible={selected} position={Position.Top} offset={6}>
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 text-[12px] text-slate-600 shadow-md">
            {ctx.openPerson && <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-slate-100" onClick={() => ctx.openPerson!(id)}><Icon value="i:id-badge-2" />{t("โปรไฟล์ + งาน", "Profile + boxes")}</button>}
            <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-rose-50 hover:text-rose-600" onClick={() => ctx.removeNodes([id])} title={t("เอาคนนี้ออกจากผัง (ย้อน Ctrl+Z ได้)", "Remove from the map (Ctrl+Z to undo)")}><Icon value="i:trash" /></button>
          </div>
        </NodeToolbar>
      )}
      <div className={`fc-person group flex h-full w-full flex-col items-center justify-end ${pop ? "fc-person-pop" : ""}`}
        title={t("ลากจุดข้างตัวไปกล่องที่ดูแล = เส้นรับผิดชอบ", "Drag a dot to a box this person handles")}>
        <span className={`rounded-2xl ${selected ? "ring-2 ring-orange-400 ring-offset-2" : ""}`}><PersonFigure p={p} /></span>
        <span className="mt-0.5 max-w-full truncate rounded-full border border-orange-200 bg-white px-1.5 text-[11px] font-semibold leading-5 text-slate-800 shadow-sm">{name}</span>
      </div>
      {HANDLES.map(([hid, pos]) => <Handle key={hid} id={hid} type="source" position={pos} className="fc-h" isConnectable={!readOnly} />)}
    </>
  );
}

/** ป้ายเล็ก "ยังไม่มีคนดูแล" มุมขวาบนของกล่องงาน (ข้อ 4) — ไม่ขึ้นบนกรอบโซน/ข้อความ/โน้ต */
export function OwnerBadge({ id, kind }: { id: string; kind: string }) {
  const ctx = useContext(FlowPeopleCtx);
  if (!ctx?.ownerBadge || !ctx.hasPeople || !OWNED_KINDS.includes(kind) || ctx.owned.has(id)) return null;
  return (
    <span className="pointer-events-none absolute -right-1 -top-[18px] z-[2] inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-orange-200 bg-orange-50 px-1.5 text-[10px] font-medium leading-4 text-orange-700 shadow-sm">
      <Icon value="i:user-question" />{ctx.t("ยังไม่มีคนดูแล", "No owner")}
    </span>
  );
}

/** ปุ่มสลับ หลัก / สำรอง บนเส้นจากคน (โชว์ตอนเลือกเส้น) */
export function RoleSwitch({ edgeId, role }: { edgeId: string; role: FlowPersonRole }) {
  const ctx = useContext(FlowPeopleCtx);
  if (!ctx || ctx.readOnly) return null;
  return (
    <>
      {(Object.keys(PERSON_ROLE_META) as FlowPersonRole[]).map((r) => (
        <button key={r} type="button" onClick={() => ctx.setRole(edgeId, r)} aria-pressed={role === r}
          className={`h-6 rounded-md px-1.5 text-[11px] ${role === r ? "bg-orange-100 text-orange-800 font-semibold" : "hover:bg-slate-100"}`}>
          {ctx.t(PERSON_ROLE_META[r].th, PERSON_ROLE_META[r].en)}
        </button>
      ))}
      <span className="mx-0.5 h-4 w-px bg-slate-200" />
    </>
  );
}
