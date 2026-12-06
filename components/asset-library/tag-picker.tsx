"use client";
/**
 * ตัวเลือกแท็กของคลังไฟล์ (มีกลุ่ม + ค้นหา + สร้างแท็กใหม่) — ใช้ในป๊อปอัปโหลด และป๊อป "ติดแท็ก" หลายไฟล์
 * แสดงผลด้วยของกลาง TagColumns (หมวดซ้าย · แท็กขวา · มือถือแตะหมวดแล้วเข้าไป)
 * value = ชื่อแท็ก (ชื่อใหม่ที่ยังไม่มี = สร้างให้ตอนบันทึก ที่ API)
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { TagColumns, type TagColGroup, type TagColTag } from "@/components/tag-columns";
import type { AssetTag, AssetTagGroup } from "@/app/api/assets/tags/route";

export function AssetTagPicker({ value, onChange, tags: tagsIn, groups: groupsIn, allowCreate = true }: {
  value: string[]; onChange: (names: string[]) => void;
  /** ส่งมาถ้าผู้เรียกโหลดไว้แล้ว — ไม่ส่ง = โหลดเองจาก /api/assets/tags */
  tags?: AssetTag[]; groups?: AssetTagGroup[];
  allowCreate?: boolean;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [loaded, setLoaded] = useState<{ tags: AssetTag[]; groups: AssetTagGroup[] } | null>(null);
  useEffect(() => {
    if (tagsIn) return;
    let alive = true;
    apiFetch("/api/assets/tags").then((r) => r.json()).then((j) => { if (alive) setLoaded({ tags: j.data ?? [], groups: j.groups ?? [] }); }).catch(() => { if (alive) setLoaded({ tags: [], groups: [] }); });
    return () => { alive = false; };
  }, [tagsIn]);
  const tags = tagsIn ?? loaded?.tags ?? [];
  const groups = groupsIn ?? loaded?.groups ?? [];

  const colGroups: TagColGroup[] = useMemo(() => groups.map((g) => ({ id: g.id, name: g.name, parent_group_id: null, sort_order: g.sort_order })), [groups]);
  const known = useMemo(() => new Set(groups.map((g) => g.id)), [groups]);
  const colTags: TagColTag[] = useMemo(() => tags.slice().sort((a, b) => b.count - a.count)
    .map((x, i) => ({ id: x.id, label: x.name, group_id: x.group_id && known.has(x.group_id) ? x.group_id : null, sort_order: i })), [tags, known]);
  const nameById = useMemo(() => new Map(tags.map((x) => [x.id, x.name])), [tags]);
  const lower = new Set(value.map((v) => v.toLowerCase()));
  const selectedIds = tags.filter((x) => lower.has(x.name.toLowerCase())).map((x) => x.id);

  const toggle = (name: string) => onChange(lower.has(name.toLowerCase()) ? value.filter((v) => v.toLowerCase() !== name.toLowerCase()) : [...value, name]);
  const typed = q.trim();
  const exact = typed && tags.some((x) => x.name.toLowerCase() === typed.toLowerCase() || x.aliases.some((a) => a.toLowerCase() === typed.toLowerCase()));
  const addTyped = () => { if (!typed) return; const hit = tags.find((x) => x.name.toLowerCase() === typed.toLowerCase() || x.aliases.some((a) => a.toLowerCase() === typed.toLowerCase())); if (!lower.has((hit?.name ?? typed).toLowerCase())) onChange([...value, hit?.name ?? typed]); setQ(""); };

  return (
    <div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {value.map((v) => (
            <button key={v} type="button" onClick={() => toggle(v)} className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] bg-indigo-600 text-white">
              {v}{!tags.some((x) => x.name.toLowerCase() === v.toLowerCase()) && <span className="text-indigo-200">({t("ใหม่", "new")})</span>}<Icon name="x" className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-1.5 mb-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (allowCreate || exact) addTyped(); } }}
          placeholder={allowCreate ? t("ค้นหา หรือพิมพ์แท็กใหม่แล้วกด Enter", "Search or type a new tag + Enter") : t("ค้นหาแท็ก…", "Search tags…")}
          className="flex-1 h-8 px-2.5 text-[13px] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        {allowCreate && typed && !exact && (
          <button type="button" onClick={addTyped} className="h-8 px-2.5 text-[12px] rounded-md border border-indigo-300 text-indigo-700 hover:bg-indigo-50 whitespace-nowrap inline-flex items-center gap-1">
            <Icon name="plus" /> {t("แท็กใหม่", "New tag")} “{typed}”
          </button>
        )}
      </div>
      <div className="border border-slate-200 rounded-lg overflow-hidden max-h-[45vh] overflow-y-auto">
        <TagColumns groups={colGroups} tags={colTags} query={q} selectedIds={selectedIds} storageKey="asset-tag-picker"
          emptyText={loaded === null && !tagsIn ? t("กำลังโหลด…", "Loading…") : t("ไม่พบแท็ก", "No tags")}
          renderTag={(x) => {
            const name = nameById.get(x.id) ?? x.label;
            const on = lower.has(name.toLowerCase());
            return (
              <button key={x.id} type="button" onClick={() => toggle(name)}
                className={`inline-flex items-center gap-1 h-6 px-2 m-0.5 rounded-full border text-[11px] ${on ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                {on && <Icon name="check" className="w-3 h-3" />}{name}
                <span className={on ? "text-indigo-200" : "text-slate-400"}>{tags.find((y) => y.id === x.id)?.count.toLocaleString("th-TH")}</span>
              </button>
            );
          }} />
      </div>
      {groups.length === 0 && tags.length > 0 && <p className="mt-1 text-[11px] text-slate-400">{t("ยังไม่มีกลุ่มแท็ก — ตั้งได้ที่ \"จัดการแท็ก\"", "No tag groups yet — set them in Manage tags")}</p>}
    </div>
  );
}
