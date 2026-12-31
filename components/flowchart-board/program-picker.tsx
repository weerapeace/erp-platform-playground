"use client";

// แผงเล็กของปุ่ม "โปรแกรม" บนกระดาน flowchart (ใช้ภายใน components/flowchart-board · เจ้าของเลือกแบบ A 2026-12-31)
//   พิมพ์ = ค้นหา หรือใช้ชื่อนั้นเลย (จำไว้ในรายการให้ถ้ามีสิทธิ์) · กดชื่อ = วางเลย · ตั้งค่า = แก้/ลบชื่อที่จำไว้
// + ป๊อปเล็ก "วิธีใช้" ของกล่อง (ProgramHowto)

import { useEffect, useRef, useState } from "react";
import { ERPInput } from "@/components/form";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Popover } from "@/components/popover";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { FILE_KIND_NAME_MAX, fileKindName, fileKindOwnName, type FileKind } from "@/lib/file-kinds";
import type { FlowNodeData } from "@/lib/flowchart";
import { PROGRAM_ICON, PROG_TYPED, findProgram, programChoice, programName, programVersion, rememberProgramName, type FlowProgram, type ProgramChoice } from "@/lib/flow-programs";
import { FileKindSettings, type FileKindAnchor } from "./file-kind-picker";
import { reloadFileKinds, saveFileKinds, useFileKinds } from "./use-file-kinds";
import { reloadPrograms, usePrograms } from "./use-programs";

const W = 316;
const row = "flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px]";

export function ProgramPicker({ anchor, editing, inserting, onClose, onPick }: {
  anchor: FileKindAnchor;
  /** กล่องที่กำลังแก้ · null = วางกล่องใหม่ */
  editing: FlowNodeData | null;
  inserting?: boolean;
  onClose: () => void;
  onPick: (choice: ProgramChoice, own: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const progs = usePrograms(true);
  const names = useFileKinds(true, "program");
  useEffect(() => { void reloadPrograms(); void reloadFileKinds("program"); }, []);
  // เปิดมาพิมพ์ได้เลย (แผงซ่อนอยู่ตอนวางตำแหน่ง → รอแป๊บ) · จอสัมผัสไม่เด้งคีย์บอร์ดบังรายการ
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const h = setTimeout(() => form.current?.querySelector("input")?.focus(), 30);
    return () => clearTimeout(h);
  }, []);
  const [setup, setSetup] = useState(false);
  const [q, setQ] = useState("");
  const [own, setOwn] = useState(() => (editing ? fileKindOwnName(editing) : ""));
  const typed = q.replace(/\s+/g, " ").trim(), qq = typed.toLowerCase();
  const match = (x: { name: string; name_en?: string | null }) => !qq || x.name.toLowerCase().includes(qq) || (x.name_en ?? "").toLowerCase().includes(qq);
  const saved = (names.set?.kinds ?? []).filter((k) => !k.hidden && match(k));
  const list = (progs.list ?? []).filter(match);
  const pickKind = (k: FileKind) => onPick({ key: k.key, name: k.name, icon: k.icon }, own);

  /** ใช้ชื่อที่พิมพ์: ตรงกับที่มี = ใช้ตัวนั้น · ใหม่ = วางเลย แล้วจำไว้เบื้องหลัง */
  const commitTyped = () => {
    if (!typed) return;
    const sys = findProgram(progs.list ?? [], typed);
    if (sys) { onPick(programChoice(sys), own); return; }
    if (!names.set || !names.canEdit) {
      const hit = names.set?.kinds.find((k) => !k.hidden && k.name.toLowerCase() === qq);
      if (hit) pickKind(hit); else onPick({ key: PROG_TYPED, name: typed, icon: PROGRAM_ICON }, own);
      return;
    }
    const r = rememberProgramName(names.set.kinds, typed);
    pickKind(r.kind);
    if (r.changed) void saveFileKinds(r.kinds, "program").then((err) => { if (err) toast.warning(t(`วางกล่องแล้ว แต่ยังไม่ได้จำชื่อไว้ในรายการ: ${err}`, `Box added, but the name was not saved to the list: ${err}`)); });
  };

  if (setup && names.set) return <FileKindSettings which="program" kinds={names.set.kinds} openKey={null} onBack={() => setSetup(false)} onClose={onClose} />;
  const loading = !progs.list || !names.set, error = (!progs.list && !progs.loading && progs.error) || (!names.set && !names.loading && names.error);
  const head = "px-2 pb-0.5 pt-1.5 text-[11px] text-slate-500";
  return (
    <Popover at={anchor} width={W} onClose={onClose} panelClassName="p-2">
      {() => (
        <div style={{ width: W - 18 }} role="dialog" aria-label={t("เลือกโปรแกรม", "Choose a program")}>
          {inserting && <p className="mb-1.5 px-1 text-[12px] text-slate-600">{t("เลือกโปรแกรมที่จะแทรกกลางเส้นนี้", "Choose the program to insert on this line")}</p>}
          <form ref={form} className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); commitTyped(); }}>
            <ERPInput value={q} maxLength={FILE_KIND_NAME_MAX} onChange={(e) => setQ(e.target.value)} aria-label={t("ชื่อโปรแกรม", "Program name")} placeholder={t("ค้นหา หรือพิมพ์ชื่อโปรแกรม", "Search or type a program name")} leftIcon={<Icon value="i:search" />} />
            <ERPInput value={own} maxLength={80} onChange={(e) => setOwn(e.target.value)} aria-label={t("โน้ตใต้ชื่อ", "Note under the name")} placeholder={t("ใช้ทำอะไร เช่น ตัดพื้นหลัง (ไม่ใส่ก็ได้)", "What for, e.g. cut out background (optional)")} />
            <button type="submit" hidden />
          </form>
          {loading ? (error ? <ErrorState title={error} onRetry={() => { void reloadPrograms(); void reloadFileKinds("program"); }} /> : <LoadingState className="py-8 text-sm" />) : (
            <div className="mt-1 max-h-[300px] overflow-y-auto">
              {typed && <button type="button" onClick={commitTyped} className={`${row} text-violet-700 hover:bg-violet-50`}><Icon value="i:plus" /><span className="min-w-0 flex-1 truncate">{t(`ใช้ชื่อ "${typed}"`, `Use "${typed}"`)}</span></button>}
              {saved.length > 0 && <div className={head}>{t("ชื่อที่เคยพิมพ์", "Names you added")}</div>}
              {saved.map((k) => (
                <button key={k.key} type="button" aria-pressed={k.key === editing?.prog} onClick={() => pickKind(k)} className={`${row} ${k.key === editing?.prog ? "bg-violet-100" : "hover:bg-slate-100"}`}>
                  <Icon value={k.icon} size={18} /><span className="min-w-0 flex-1 truncate">{fileKindName(k, t)}</span>
                </button>
              ))}
              {list.length > 0 && <div className={head}>{t("โปรแกรมของเรา", "Our programs")}</div>}
              {list.map((p) => (
                <button key={p.id} type="button" aria-pressed={p.id === editing?.prog} onClick={() => onPick(programChoice(p), own)} className={`${row} ${p.id === editing?.prog ? "bg-violet-100" : "hover:bg-slate-100"}`}>
                  <Icon value={p.kind === "nas" ? "i:folder" : "i:download"} /><span className="min-w-0 flex-1 truncate" title={programName(p, t)}>{programName(p, t)}</span>
                  <span className="shrink-0 text-[11px] text-slate-500">{programVersion(p)}</span>
                </button>
              ))}
              {!saved.length && !list.length && !typed && <p className="py-3 text-center text-[12px] text-slate-500">{t("ยังไม่มีโปรแกรมในรายการ พิมพ์ชื่อด้านบนได้เลย", "No programs yet. Type a name above.")}</p>}
            </div>
          )}
          {names.canEdit && !!names.set?.kinds.length && (
            <div className="mt-1.5 flex justify-end border-t border-slate-100 pt-1.5 text-[12px]">
              <button type="button" onClick={() => setSetup(true)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100"><Icon value="i:settings" />{t("แก้ชื่อที่จำไว้", "Edit saved names")}</button>
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}

/** วิธีใช้ของโปรแกรมในกล่อง */
export function ProgramHowto({ anchor, program, onClose }: { anchor: FileKindAnchor; program: FlowProgram; onClose: () => void }) {
  const t = useT();
  const how = t(program.howto ?? "", program.howto_en || program.howto || "");
  return (
    <Popover at={anchor} width={W} onClose={onClose} panelClassName="p-3">
      {() => (
        <div style={{ width: W - 26 }} role="dialog" aria-label={t("วิธีใช้", "How to use")} className="space-y-2 text-[13px] text-slate-700">
          <p className="font-medium text-slate-800">{programName(program, t)}</p>
          {how && <p className="whitespace-pre-line leading-relaxed">{how}</p>}
          {program.howto_url && <a href={program.howto_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-violet-700 hover:underline"><Icon value="i:external-link" />{t("ไปหน้าที่ใช้ใน ERP", "Open the ERP page")}</a>}
          {program.kind === "nas" && <p className="text-[11px] text-slate-500">{t("กดเปิดโฟลเดอร์แล้วไม่ขึ้น ให้ติดตั้งตัวเปิดโฟลเดอร์ก่อน (ครั้งเดียวต่อเครื่อง)", "If the folder does not open, install the folder opener first (once per PC)")} <a href="/erp-open-folder.reg" download className="underline">.reg</a></p>}
        </div>
      )}
    </Popover>
  );
}
