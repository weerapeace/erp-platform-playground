"use client";

// แผงเล็กของปุ่ม "งาน" บนกระดาน flowchart (ใช้ภายใน components/flowchart-board · เจ้าของเลือกแบบ A แคปซูล 2026-12-31)
//   กดงาน = วางเลย (lib/action-kinds) · เปิดจากปุ่มบนแถบ · คลิกขวาที่ว่าง · คลิกขวาเส้น (แทรกกลางเส้น) · คลิกขวากล่องงาน (เปลี่ยนงาน)
//   ตั้งค่า = หน้าเดียวกับประเภทไฟล์ (FileKindSettings which="action") — มีผลทุกกระดาน
// + ช่องวางที่อยู่ของกล่องโฟลเดอร์ (FolderPathPopover)

import { useEffect, useRef, useState } from "react";
import { AddPathForm } from "@/components/copy-path-button";
import { ERPInput } from "@/components/form";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Popover } from "@/components/popover";
import { ErrorState, LoadingState } from "@/components/state-views";
import { fileKindName, fileKindOwnName, type FileKind } from "@/lib/file-kinds";
import type { FlowNodeData } from "@/lib/flowchart";
import { FileKindSettings, type FileKindAnchor } from "./file-kind-picker";
import { reloadFileKinds, useFileKinds } from "./use-file-kinds";

const W = 316;

export function ActionPicker({ anchor, editing, inserting, onClose, onPick }: {
  /** กรอบที่แผงเกาะ (ปุ่ม · กล่อง · จุดคลิกขวา) */
  anchor: FileKindAnchor;
  /** กล่องที่กำลังแก้ · null = วางกล่องใหม่ */
  editing: FlowNodeData | null;
  /** กำลังแทรกกลางเส้น (เปลี่ยนแค่หัวข้อ) */
  inserting?: boolean;
  onClose: () => void;
  /** own "" = ใช้ชื่องาน */
  onPick: (kind: FileKind, own: string) => void;
}) {
  const t = useT();
  const { set, canEdit, error, loading } = useFileKinds(true, "action");
  useEffect(() => { void reloadFileKinds("action"); }, []);   // เปิดแผง = เอาชุดล่าสุด (มีคนอื่นแก้)
  const [setup, setSetup] = useState(false);
  const [q, setQ] = useState("");
  const [own, setOwn] = useState(() => (editing ? fileKindOwnName(editing) : ""));
  const kinds = (set?.kinds ?? []).filter((k) => !k.hidden || k.key === editing?.act);
  const current = kinds.find((k) => k.key === editing?.act) ?? null;
  const qq = q.trim().toLowerCase();
  const shown = kinds.filter((k) => !qq || k.name.toLowerCase().includes(qq) || k.name_en.toLowerCase().includes(qq));

  if (setup && set) return <FileKindSettings which="action" kinds={set.kinds} openKey={editing?.act ?? null} onBack={() => setSetup(false)} onClose={onClose} />;
  return (
    <Popover at={anchor} width={W} onClose={onClose} panelClassName="p-2">
      {() => (
        <div style={{ width: W - 18 }} role="dialog" aria-label={t("เลือกงาน", "Choose an action")}>
          {!set ? (error && !loading ? <ErrorState title={error} onRetry={() => void reloadFileKinds("action")} /> : <LoadingState className="py-8 text-sm" />) : (
            <>
              {inserting && <p className="mb-1.5 px-1 text-[12px] text-slate-600">{t("เลือกงานที่จะแทรกกลางเส้นนี้", "Choose the action to insert on this line")}</p>}
              {kinds.length > 15 && <div className="mb-1.5"><ERPInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหางาน", "Search")} leftIcon={<Icon value="i:search" />} /></div>}
              <form className="mb-1.5 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (current) onPick(current, own); }}>
                <div className="min-w-0 flex-1"><ERPInput value={own} maxLength={80} onChange={(e) => setOwn(e.target.value)} aria-label={t("ชื่อใต้งาน", "Name under the action")} placeholder={t("ชื่อใต้งาน เช่น ไดคัทพื้นหลัง (ไม่ใส่ก็ได้)", "Name, e.g. cut out background (optional)")} /></div>
                {current && <button type="submit" className="h-9 shrink-0 rounded-lg bg-violet-600 px-3 text-sm text-white hover:bg-violet-700">{t("ตกลง", "OK")}</button>}
              </form>
              <div className="grid max-h-[340px] grid-cols-3 gap-1 overflow-y-auto">
                {shown.map((k) => {
                  const on = k.key === current?.key;
                  return (
                    <button key={k.key} type="button" aria-pressed={on} onClick={() => onPick(k, own)}
                      className={`flex flex-col items-center gap-1 rounded-lg px-1 pb-1.5 pt-2 text-center ${on ? "bg-violet-100" : "hover:bg-slate-100"}`}>
                      <Icon value={k.icon} size={28} animate={on ? "loop" : "hover"} />
                      <span className="text-[12px] font-medium leading-tight text-slate-800">{fileKindName(k, t)}</span>
                    </button>
                  );
                })}
              </div>
              {!shown.length && <p className="py-3 text-center text-[12px] text-slate-400">{t("ไม่พบงานที่ค้นหา", "No matching action")}</p>}
              {canEdit && (
                <div className="mt-1.5 flex justify-end border-t border-slate-100 pt-1.5 text-[12px]">
                  <button type="button" onClick={() => setSetup(true)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100"><Icon value="i:settings" />{t("ตั้งค่า", "Settings")}</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Popover>
  );
}

/** โฟลเดอร์ที่ยังไม่มีที่อยู่: ช่องวาง path (ของกลาง AddPathForm — ตัดเครื่องหมายคำพูดจาก "Copy as path" ให้) */
export function FolderPathPopover({ anchor, onAdd, onClose }: { anchor: FileKindAnchor; onAdd: (path: string) => void; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const id = setTimeout(() => ref.current?.querySelector("input")?.focus(), 30); return () => clearTimeout(id); }, []);   // แผงซ่อนอยู่ตอนเกิด autoFocus เลยไม่ติด
  return (
    <Popover at={anchor} width={W} onClose={onClose} panelClassName="p-2">
      {(close) => <div ref={ref} style={{ width: W - 18 }}><AddPathForm first hint={t("วางที่อยู่โฟลเดอร์นี้", "Paste this folder's path")} onAdd={async (p) => onAdd(p)} onDone={close} /></div>}
    </Popover>
  );
}
