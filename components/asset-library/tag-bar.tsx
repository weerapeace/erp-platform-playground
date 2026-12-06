"use client";
/**
 * แถบแท็กของคลังไฟล์ (แถบซ้าย PC · ลิ้นชักมือถือใช้ตัวเดียวกัน) — เจ้าของเลือกแบบ 2026-12-06
 * - เรียง "ใช้บ่อย / ก-ฮ" (จำรายคน) · ช่องค้นหาแท็ก · แท็กที่เลือกขึ้นแถว "กำลังกรอง" บนสุด (x ทีละอัน + ล้างทั้งหมด)
 * - เลือกได้หลายแท็ก: "มีแท็กใดก็ได้" / "ต้องมีทุกแท็ก"
 * - ปกติโชว์ 10 อันดับ → "ดูทั้งหมด" = แยกตามกลุ่ม พับ/กางได้ (จำรายคน · กลุ่มระบบพับไว้ก่อน)
 * - ลิงก์ "จัดการแท็ก" + คำใบ้ แท็กชื่อคล้ายกัน / ไม่มีไฟล์
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useUserPref } from "@/lib/use-user-pref";
import type { AssetTag, AssetTagGroup } from "@/app/api/assets/tags/route";
import { groupTags, similarTagGroups, sortTags, tagColor, type TagSort } from "./tag-utils";

const TOP_N = 10;

export function TagChip({ tag, color, on, onClick, showCount = true }: { tag: AssetTag; color: string; on: boolean; onClick: () => void; showCount?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={tag.aliases.length ? `ชื่อเก่า: ${tag.aliases.join(", ")}` : undefined}
      className={`inline-flex items-center gap-1 h-6 max-w-full px-2 rounded-full border text-[11px] leading-none ${on
        ? "bg-indigo-600 border-indigo-600 text-white"
        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {!on && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />}
      <span className="truncate">{tag.name}</span>
      {showCount && <span className={on ? "text-indigo-200" : "text-slate-400"}>{tag.count.toLocaleString("th-TH")}</span>}
      {on && <Icon name="x" className="w-3 h-3" />}
    </button>
  );
}

export function AssetTagBar({ tags, groups, selected, onChange, mode, onMode, canManage, onManage }: {
  tags: AssetTag[]; groups: AssetTagGroup[];
  selected: string[]; onChange: (ids: string[]) => void;
  mode: "any" | "all"; onMode: (m: "any" | "all") => void;
  canManage: boolean; onManage: () => void;
}) {
  const t = useT();
  const [sort, setSort] = useUserPref<TagSort>("assets_tag_sort", "count", (r) => (r === "count" || r === "az" ? r : null));
  const [closed, setClosed] = useUserPref<string[] | null>("assets_tag_closed_groups", null, (r) => (Array.isArray(r) ? r.map(String) : null));
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const selSet = useMemo(() => new Set(selected), [selected]);
  const byId = useMemo(() => new Map(tags.map((x) => [x.id, x])), [tags]);
  const sel = selected.map((id) => byId.get(id)).filter((x): x is AssetTag => !!x);
  const rest = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return sortTags(tags.filter((x) => !selSet.has(x.id) && (!ql || x.name.toLowerCase().includes(ql) || x.aliases.some((a) => a.toLowerCase().includes(ql)))), sort);
  }, [tags, selSet, q, sort]);
  const hints = useMemo(() => ({ similar: new Set(similarTagGroups(tags).values()).size, unused: tags.filter((x) => x.count === 0).length }), [tags]);
  // กลุ่มที่พับ: ยังไม่เคยตั้ง → พับกลุ่มระบบไว้ก่อน
  const closedSet = new Set(closed ?? groups.filter((g) => g.is_system).map((g) => g.id));
  const toggleGroup = (id: string) => { const n = new Set(closedSet); if (n.has(id)) n.delete(id); else n.add(id); setClosed([...n]); };

  const toggle = (id: string) => onChange(selSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const chip = (x: AssetTag) => <TagChip key={x.id} tag={x} color={tagColor(x, groupById)} on={selSet.has(x.id)} onClick={() => toggle(x.id)} />;

  if (!tags.length) return null;
  return (
    <div className="text-[12px]">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[11px] font-medium text-slate-400">{t("แท็ก", "Tags")} <span className="font-normal">{tags.length}</span></p>
        <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
          {([["count", t("ใช้บ่อย", "Most used")], ["az", t("ก-ฮ", "A-Z")]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setSort(k)}
              className={`px-1.5 h-5 text-[10.5px] ${sort === k ? "bg-slate-100 text-slate-700 font-medium" : "text-slate-400 hover:text-slate-600"}`}>{label}</button>
          ))}
        </div>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาแท็ก…", "Search tags…")}
        className="w-full h-7 px-2 mb-1.5 text-[12px] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500" />

      {sel.length > 0 && (
        <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-1.5 mb-1.5">
          <div className="flex items-center justify-between text-[11px] text-indigo-700 mb-1">
            <span>{t("กำลังกรอง", "Filtering")} ({sel.length})</span>
            <button type="button" onClick={() => onChange([])} className="hover:underline">{t("ล้างทั้งหมด", "Clear all")}</button>
          </div>
          <div className="flex flex-wrap gap-1">{sel.map(chip)}</div>
          {sel.length > 1 && (
            <div className="inline-flex mt-1.5 rounded-md border border-indigo-200 overflow-hidden bg-white">
              {([["any", t("มีแท็กใดก็ได้", "Any tag")], ["all", t("ต้องมีทุกแท็ก", "All tags")]] as const).map(([k, label]) => (
                <button key={k} type="button" onClick={() => onMode(k)}
                  className={`px-2 h-5 text-[10.5px] ${mode === k ? "bg-indigo-600 text-white" : "text-indigo-600 hover:bg-indigo-50"}`}>{label}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {q.trim() ? (
        <div className="flex flex-wrap gap-1">{rest.length ? rest.map(chip) : <span className="text-[11px] text-slate-400">{t("ไม่พบแท็กนี้", "No matching tag")}</span>}</div>
      ) : !all ? (
        <>
          <div className="flex flex-wrap gap-1">{rest.slice(0, TOP_N).map(chip)}</div>
          {rest.length > TOP_N && (
            <button type="button" onClick={() => setAll(true)} className="mt-1.5 text-[11px] text-indigo-600 hover:underline inline-flex items-center gap-0.5">
              {t("ดูทั้งหมด", "See all")} ({rest.length}) · {t("แยกตามกลุ่ม", "by group")} <Icon name="chevron-down" className="w-3 h-3" />
            </button>
          )}
        </>
      ) : (
        <>
          <div className="max-h-[50vh] overflow-y-auto -mx-1 px-1">
            {groupTags(rest, groups).map(({ group, tags: list }) => {
              const open = !closedSet.has(group.id);
              return (
                <div key={group.id} className="border-t border-slate-100 first:border-t-0">
                  <button type="button" onClick={() => toggleGroup(group.id)} className="w-full flex items-center justify-between py-1.5 text-[11px] text-slate-500 hover:text-slate-700">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: group.color ?? "#cbd5e1" }} />
                      <span className="truncate">{group.name}</span> <span className="text-slate-400">{list.length}</span>
                    </span>
                    <Icon name={open ? "chevron-up" : "chevron-down"} className="w-3 h-3 shrink-0" />
                  </button>
                  {open && <div className="flex flex-wrap gap-1 pb-2">{list.map(chip)}</div>}
                </div>
              );
            })}
          </div>
          <button type="button" onClick={() => setAll(false)} className="mt-1 text-[11px] text-indigo-600 hover:underline inline-flex items-center gap-0.5">
            {t("ย่อกลับ", "Collapse")} <Icon name="chevron-up" className="w-3 h-3" />
          </button>
        </>
      )}

      {canManage && (
        <button type="button" onClick={onManage} className="mt-2 pt-1.5 w-full text-left border-t border-slate-100 text-[11px] text-slate-500 hover:text-indigo-600 inline-flex items-center gap-1 flex-wrap">
          <Icon name="settings" className="w-3 h-3" /> {t("จัดการแท็ก", "Manage tags")}
          {(hints.similar > 0 || hints.unused > 0) && (
            <span className="text-amber-600">· {hints.similar > 0 ? `${t("คล้ายกัน", "similar")} ${hints.similar}` : ""}{hints.similar > 0 && hints.unused > 0 ? " · " : ""}{hints.unused > 0 ? `${t("ไม่มีไฟล์", "unused")} ${hints.unused}` : ""}</span>
          )}
        </button>
      )}
    </div>
  );
}
