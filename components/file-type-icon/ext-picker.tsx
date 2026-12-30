"use client";

// ============================================================
// ExtPickField — ช่องเลือกนามสกุลไฟล์แบบกะทัดรัด: เห็นเป็นป้ายเล็ก (PSD · JPG) กดแล้วมีแผงเล็กให้ติ๊ก (เจ้าของสั่ง 2026-12-29)
//
// ใช้:      <ExtPickField value={["psd","jpg"]} onChange={setExts} className="w-[140px]" />
// ใช้เมื่อ:  ตั้งค่า "เก็บเป็นไฟล์ชนิดไหนบ้าง" ในแถว/ฟอร์มที่มีหลายแถว
// ห้ามใช้:   ต้องตั้งชื่อกล่องไปด้วย หรือเลือกยกกลุ่ม → FileTypePickerModal (ไฟล์ index)
// แผงลอย = Popover กลาง · รายชื่อ/สี = lib/file-types
// ============================================================

import { useState } from "react";
import { ERPInput } from "@/components/form";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Popover } from "@/components/popover";
import { COMMON_EXTS, FILE_GROUP_META, FILE_TYPES, FILE_TYPE_GROUPS, fileTypeOf, normalizeExt } from "@/lib/file-types";
import { FileTypeIcon } from "./index";

export function ExtPickField({ value, onChange, max = 12, show = 3, className = "", label }: {
  value: string[];
  onChange: (exts: string[]) => void;
  max?: number;
  /** โชว์กี่ป้ายก่อนย่อเป็น +n */
  show?: number;
  className?: string;
  /** ชื่อของช่องไว้ให้โปรแกรมอ่านจอ */
  label?: string;
}) {
  const t = useT();
  const name = label ?? t("นามสกุลไฟล์", "File types");
  return (
    <div className={`[&>div]:block ${className}`}>
      <Popover width={284} panelClassName="w-[284px] p-2"
        trigger={(toggle, open) => (
          <button type="button" onClick={toggle} aria-haspopup="dialog" aria-expanded={open}
            aria-label={`${name}: ${value.map((e) => e.toUpperCase()).join(", ") || t("ยังไม่เลือก", "none")}`} title={value.map((e) => e.toUpperCase()).join(" · ") || name}
            className={`flex h-9 w-full items-center gap-1 rounded-lg border bg-white px-1.5 sm:h-8 ${open ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-300"}`}>
            <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
              {value.length === 0 && <span className="truncate text-[12px] text-slate-400">{t("เลือกไฟล์", "Pick types")}</span>}
              {value.slice(0, show).map((e) => { const d = fileTypeOf(e); return <span key={e} className="shrink-0 rounded px-1 text-[11px] font-medium leading-[18px]" style={{ color: d.color, background: d.fill }}>{e.toUpperCase()}</span>; })}
              {value.length > show && <span className="shrink-0 text-[11px] text-slate-500">+{value.length - show}</span>}
            </span>
            <Icon value="i:chevron-down" className="shrink-0 text-[12px] text-slate-400" />
          </button>
        )}>
        {(close) => <ExtPanel value={value} onChange={onChange} max={max} name={name} close={close} />}
      </Popover>
    </div>
  );
}

function ExtPanel({ value, onChange, max, name, close }: { value: string[]; onChange: (v: string[]) => void; max: number; name: string; close: () => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const qq = q.trim().toLowerCase().replace(/^\./, "");
  const full = value.length >= max;
  const toggle = (e: string) => { if (value.includes(e)) onChange(value.filter((x) => x !== e)); else if (!full) onChange([...value, e]); };
  const hit = (e: string) => { const d = fileTypeOf(e), g = FILE_GROUP_META[d.group]; return !qq || [e, d.th, d.en, g.th, g.en].some((s) => s.toLowerCase().includes(qq)); };
  const known = (e: string) => fileTypeOf(e).known;
  const groups = [
    { key: "own", title: t("เพิ่มเอง", "Added by you"), items: value.filter((e) => !known(e)) },
    { key: "common", title: t("ใช้บ่อย", "Common"), items: COMMON_EXTS },
    ...FILE_TYPE_GROUPS.filter((g) => g !== "other").map((g) => ({ key: g as string, title: t(FILE_GROUP_META[g].th, FILE_GROUP_META[g].en), items: FILE_TYPES.filter((d) => d.group === g && !COMMON_EXTS.includes(d.ext)).map((d) => d.ext) })),
  ].map((g) => ({ ...g, items: g.items.filter(hit) })).filter((g) => g.items.length);
  const found = groups.flatMap((g) => g.items);
  const typed = normalizeExt(q);
  const canAdd = !!typed && !known(typed) && !value.includes(typed) && !full;
  const enter = () => {
    const one = typed && found.includes(typed) ? typed : found.length === 1 ? found[0] : "";
    if (one) toggle(one); else if (canAdd && !found.length) toggle(typed); else return;
    setQ("");
  };
  return (
    <div role="dialog" aria-label={name}>
      <div className="mb-1.5 flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <ERPInput value={q} autoFocus={window.matchMedia("(hover: hover)").matches} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enter(); } }}
            className="!h-8" placeholder={t("ค้นหา หรือพิมพ์เพิ่มเอง", "Search or type your own")} aria-label={t("ค้นหานามสกุลไฟล์", "Search file types")} />
        </div>
        <button type="button" onClick={close} className="h-8 shrink-0 rounded-lg border border-slate-200 px-2.5 text-[13px] text-slate-700 hover:bg-slate-50">{t("เสร็จ", "Done")}</button>
      </div>
      {full && <p className="mb-1 text-[11px] text-amber-700">{t(`เลือกได้สูงสุด ${max} ชนิด`, `Up to ${max} types`)}</p>}
      <div className="max-h-[264px] overflow-y-auto">
        {groups.map((g) => (
          <div key={g.key} className="mb-1.5">
            <div className="mb-0.5 text-[11px] text-slate-500">{g.title}</div>
            <div className="grid grid-cols-5 gap-0.5">
              {g.items.map((e) => { const on = value.includes(e), d = fileTypeOf(e); return (
                <button key={e} type="button" aria-pressed={on} onClick={() => toggle(e)} aria-label={`${e.toUpperCase()} ${t(d.th, d.en)}`}
                  className={`flex flex-col items-center gap-0.5 rounded-md border py-1 text-[11px] ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-transparent text-slate-600 hover:bg-slate-100"}`}>
                  <FileTypeIcon ext={e} size={20} />{e.toUpperCase()}
                </button>
              ); })}
            </div>
          </div>
        ))}
        {!found.length && !canAdd && <p className="py-3 text-center text-[12px] text-slate-500">{t("ไม่พบ ลองพิมพ์เป็นนามสกุล เช่น heif", "Nothing found. Try an extension such as heif")}</p>}
      </div>
      {canAdd && <button type="button" onClick={() => { toggle(typed); setQ(""); }} className="mt-1 w-full rounded-md py-1.5 text-[12px] text-violet-700 hover:bg-violet-50"><Icon value="i:plus" /> {t(`เพิ่ม ${typed.toUpperCase()}`, `Add ${typed.toUpperCase()}`)}</button>}
    </div>
  );
}
