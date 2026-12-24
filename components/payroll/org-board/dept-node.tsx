"use client";

/**
 * กล่องแผนกบนผังพนักงาน — หัวกล่อง (ลากจัดลำดับ/ย้ายกรอบ) · ช่องหัวหน้า ⭐ (ลากคนมาวาง = ตั้งหัวหน้า) · ตัวละครลูกทีม
 * ซูมออกไกล (summary) = ยุบเหลือ จำนวนคน · เงินเดือนรวม · หน้าคนซ้อนกัน
 * จุดรับวาง: data-zone (ทั้งกล่อง = ย้ายเข้าแผนก) · data-head (ช่องหัวหน้า) · data-dept (จัดลำดับแผนก)
 */
import type { CSSProperties, PointerEvent as RPE, ReactNode } from "react";
import { AvatarPartThumb } from "@/components/avatar-maker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { FIG, NO_DEPT, type BoardCard } from "@/lib/payroll-board";
import type { OrgFace } from "./figure";

export const baht = (v: number) => `฿${Math.round(v).toLocaleString("th-TH")}`;

export function DeptNode({
  zoneKey, name, head, members, cols, summary, salary, canEdit, over, reorderOver, headChanged, showLines, printHref,
  renderFigure, faceOf, onGripDown, style, gripTitle,
}: {
  zoneKey: string; name: string;
  head: BoardCard | null; members: BoardCard[]; cols: number; summary: boolean;
  /** null = ไม่มีสิทธิ์เห็นเงินเดือน */
  salary: number | null;
  canEdit: boolean;
  /** กำลังลากคนผ่าน: zone = ทั้งกล่อง · head = ช่องหัวหน้า */
  over: "zone" | "head" | null;
  reorderOver: boolean;
  headChanged: boolean;
  showLines: boolean;
  printHref: string;
  renderFigure: (c: BoardCard, size: "md" | "lg") => ReactNode;
  faceOf: (c: BoardCard) => OrgFace;
  onGripDown?: (e: RPE<HTMLElement>) => void;
  style?: CSSProperties;
  gripTitle?: string;
}) {
  const t = useT();
  const none = zoneKey === NO_DEPT;
  const count = members.length + (head ? 1 : 0);
  const gridW = cols * FIG.cell;
  const width = gridW + FIG.pad * 2;
  const ring = over === "zone" ? "ring-4 ring-emerald-300/80 border-emerald-300" : reorderOver ? "ring-4 ring-sky-300/80 border-sky-300" : "";

  return (
    <section data-dept={zoneKey} data-zone={zoneKey}
      className={`relative shrink-0 rounded-2xl border shadow-[0_6px_24px_rgba(15,23,42,0.06)] transition-[box-shadow,border-color] ${none ? "border-dashed border-slate-300 bg-slate-50/90" : "border-slate-200 bg-white/95"} ${ring}`}
      style={{ width, ...style }}>
      <header data-dept-grip={canEdit ? zoneKey : undefined} onPointerDown={canEdit ? onGripDown : undefined} title={canEdit ? gripTitle : undefined}
        className={`flex items-start gap-1.5 px-3 pb-1.5 pt-2.5 ${canEdit ? "cursor-grab active:cursor-grabbing" : ""}`} style={canEdit ? { touchAction: "none" } : undefined}>
        {canEdit && <Icon value="i:grip-vertical" className="mt-0.5 shrink-0 text-slate-300" />}
        <div className="min-w-0 flex-1">
          <div className={`truncate font-semibold ${summary ? "text-2xl" : "text-[15px]"} ${none ? "text-slate-500" : "text-slate-800"}`}>{name}</div>
          {!summary && (
            <div className="text-[11px] text-slate-500">
              {t(`${count} คน`, `${count} ${count === 1 ? "person" : "people"}`)}
              {salary !== null && <> · <b className="tabular-nums text-slate-700">{baht(salary)}</b></>}
            </div>
          )}
        </div>
        <a href={printHref} target="_blank" rel="noreferrer" title={t(`พิมพ์รายชื่อ ${name}`, `Print ${name} list`)} aria-label={t("พิมพ์รายชื่อ", "Print list")}
          onPointerDown={(e) => e.stopPropagation()}
          className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon value="i:printer" /></a>
      </header>

      {summary ? (
        <SummaryBody count={count} salary={salary} head={head} members={members} faceOf={faceOf} />
      ) : (
        <>
          {!none && (
            <div data-head={zoneKey}
              className={`mx-3 flex min-h-[120px] flex-col items-center justify-center rounded-xl border-2 border-dashed py-1.5 transition-colors ${over === "head" ? "border-amber-400 bg-amber-50" : head ? (headChanged ? "border-amber-300 bg-amber-50/60" : "border-transparent bg-gradient-to-b from-amber-50/70 to-transparent") : "border-slate-200 bg-slate-50/60"}`}>
              {head ? renderFigure(head, "lg") : (
                <div className="flex flex-col items-center gap-1 px-2 text-center text-[11px] leading-tight text-slate-400">
                  <Icon value="i:star" size={18} />
                  {canEdit ? t("ลากคนมาวางตรงนี้ = ตั้งเป็นหัวหน้า", "Drop someone here to make them head") : t("ยังไม่มีหัวหน้า", "No head yet")}
                </div>
              )}
              {headChanged && <span className="mt-0.5 text-[10px] font-medium text-amber-700">{t("เปลี่ยนหัวหน้า · ยังไม่บันทึก", "Head changed · not saved")}</span>}
            </div>
          )}
          <MemberLines show={showLines && !!head && members.length > 0} cols={cols} n={members.length} />
          <div className={`grid gap-y-1.5 px-3 pb-3 ${none ? "pt-1" : ""}`} style={{ gridTemplateColumns: `repeat(${cols}, ${FIG.cell}px)` }}>
            {members.map((m) => renderFigure(m, "md"))}
            {members.length === 0 && (
              <div className="col-span-full py-4 text-center text-xs text-slate-300">{canEdit ? t("ลากพนักงานมาวางที่นี่", "Drag employees here") : t("ยังไม่มีพนักงาน", "No employees")}</div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** เส้นจากหัวหน้าลงมาหาลูกทีมแถวแรก */
function MemberLines({ show, cols, n }: { show: boolean; cols: number; n: number }) {
  if (!show) return <div className="h-2" />;
  const k = Math.min(n, cols);
  const mid = (cols * FIG.cell) / 2;
  const left = Math.min(FIG.cell / 2, mid), right = Math.max((k - 1) * FIG.cell + FIG.cell / 2, mid);
  return (
    <div aria-hidden className="relative mx-3 h-4">
      <span className="absolute top-0 h-2 border-l-2 border-amber-200" style={{ left: mid - 1 }} />
      <span className="absolute top-2 border-t-2 border-amber-200" style={{ left, width: right - left }} />
      {Array.from({ length: k }, (_, i) => (
        <span key={i} className="absolute top-2 h-2 border-l-2 border-amber-200" style={{ left: i * FIG.cell + FIG.cell / 2 - 1 }} />
      ))}
    </div>
  );
}

/** ซูมออกไกล — สรุปเป็นตัวเลขใหญ่ + หน้าคนซ้อนกัน */
function SummaryBody({ count, salary, head, members, faceOf }: { count: number; salary: number | null; head: BoardCard | null; members: BoardCard[]; faceOf: (c: BoardCard) => OrgFace }) {
  const t = useT();
  const people = head ? [head, ...members] : members;
  const shown = people.slice(0, 8);
  return (
    <div className="space-y-2 px-3 pb-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-4xl font-bold tabular-nums text-slate-800">{count}<span className="ml-1 text-xl font-medium text-slate-500">{t("คน", count === 1 ? "person" : "people")}</span></span>
        {salary !== null && <span className="text-2xl font-semibold tabular-nums text-slate-600">{baht(salary)}</span>}
      </div>
      {head && <div className="flex items-center gap-1 truncate text-xl text-amber-600"><Icon value="i:crown" />{head.nickname}</div>}
      {shown.length > 0 && (
        <div className="flex flex-wrap items-center pl-4">
          {shown.map((c) => {
            const f = faceOf(c);
            return f ? <AvatarPartThumb key={c.id} config={f.cfg} cat="hair" extra={f.extra} img3d={f.pic3d} size={56} lite className="-ml-4 ring-2 ring-white" />
              : <span key={c.id} className="-ml-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-600 ring-2 ring-white">{c.nickname.slice(0, 2)}</span>;
          })}
          {people.length > shown.length && <span className="-ml-2 flex h-14 min-w-14 items-center justify-center rounded-full bg-slate-800 px-2 text-sm font-semibold text-white ring-2 ring-white">+{people.length - shown.length}</span>}
        </div>
      )}
    </div>
  );
}
