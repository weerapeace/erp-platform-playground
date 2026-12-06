"use client";
/**
 * ตัวจัดการแท็กของคลังไฟล์ (เจ้าของเลือกแบบ 2026-12-06) — แอดมิน (assets.manage)
 * แท็บ "แท็ก": เปลี่ยนชื่อ (ชื่อเดิมถูกจำ) · ตั้งกลุ่ม · รวมแท็กที่ซ้ำ · ลบ · คำใบ้ "ชื่อคล้ายกัน" / "ไม่มีไฟล์"
 * แท็บ "กลุ่ม": ตั้งชื่อ · สี · ลำดับ · เพิ่ม/ลบกลุ่ม
 * ทุกการลบ/รวม/ย้ายกลุ่ม มีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ · ทุกอย่างลงประวัติ (audit) ที่ API
 */
import { useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import type { AssetTag, AssetTagGroup, AssetTagMergeUndo, AssetTagSnapshot } from "@/app/api/assets/tags/route";
import { similarTagGroups, sortTags, tagColor, UNGROUPED_ID } from "./tag-utils";

type Filter = "all" | "similar" | "unused" | "ungrouped";
const JSON_H = { "Content-Type": "application/json" };

async function call<T = Record<string, unknown>>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await apiFetch(url, { method, headers: JSON_H, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j as T;
}

export function TagManagerModal({ tags, groups, onClose, onChanged }: {
  tags: AssetTag[]; groups: AssetTagGroup[];
  onClose: () => void;
  /** โหลดแท็ก/กลุ่มใหม่ · removedIds = แท็กที่หายไป (ให้แถบกรองเอาออก) */
  onChanged: (removedIds?: string[]) => void | Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<"tags" | "groups">("tags");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeInto, setMergeInto] = useState<string>("");
  const [delAsk, setDelAsk] = useState<AssetTag | null>(null);

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const similar = useMemo(() => similarTagGroups(tags), [tags]);
  const counts = { similar: similar.size, unused: tags.filter((x) => x.count === 0).length, ungrouped: tags.filter((x) => !x.group_id || !groupById.has(x.group_id)).length };
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    let list = tags.filter((x) => !ql || x.name.toLowerCase().includes(ql) || x.aliases.some((a) => a.toLowerCase().includes(ql)));
    if (filter === "similar") list = list.filter((x) => similar.has(x.id));
    if (filter === "unused") list = list.filter((x) => x.count === 0);
    if (filter === "ungrouped") list = list.filter((x) => !x.group_id || !groupById.has(x.group_id));
    list = sortTags(list, "count");
    if (filter === "similar") list.sort((a, b) => (similar.get(a.id) ?? 0) - (similar.get(b.id) ?? 0) || b.count - a.count);
    return list;
  }, [tags, q, filter, similar, groupById]);
  const pickedTags = tags.filter((x) => picked.has(x.id));

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusy(false); }
  };

  // ── เปลี่ยนชื่อ ──
  const saveName = () => run(async () => {
    if (!edit) return;
    const cur = tags.find((x) => x.id === edit.id);
    const name = edit.name.trim();
    if (!cur || !name || name === cur.name) { setEdit(null); return; }
    await call("/api/assets/tags", "PATCH", { id: cur.id, name });
    setEdit(null); await onChanged();
    toast.undo(`${t("เปลี่ยนชื่อเป็น", "Renamed to")} “${name}” · ${t("ชื่อเดิมถูกจำไว้", "old name remembered")}`, async () => {
      await call("/api/assets/tags", "PATCH", { id: cur.id, name: cur.name }); await onChanged();
    });
  });

  // ── ย้ายกลุ่ม (1 ตัวหรือหลายตัว) ──
  const setGroup = (ids: string[], groupId: string | null) => run(async () => {
    const j = await call<{ data: { before: { id: string; group_id: string | null }[] } }>("/api/assets/tags", "PATCH", { ids, group_id: groupId });
    await onChanged();
    const gName = groupId ? groupById.get(groupId)?.name ?? "" : t("ยังไม่จัดกลุ่ม", "Ungrouped");
    toast.undo(`${t("ย้าย", "Moved")} ${ids.length} ${t("แท็กไป", "tags to")} “${gName}”`, async () => {
      const by = new Map<string | null, string[]>();
      for (const b of j.data.before ?? []) by.set(b.group_id, [...(by.get(b.group_id) ?? []), b.id]);
      for (const [g, list] of by) await call("/api/assets/tags", "PATCH", { ids: list, group_id: g });
      await onChanged();
    });
  });

  // ── ลบ ──
  const deleteTags = (list: AssetTag[]) => run(async () => {
    const snaps: AssetTagSnapshot[] = [];
    for (const x of list) {
      const j = await call<{ snapshot: AssetTagSnapshot }>(`/api/assets/tags?id=${encodeURIComponent(x.id)}`, "DELETE");
      snaps.push(j.snapshot);
    }
    setPicked(new Set()); setDelAsk(null);
    await onChanged(list.map((x) => x.id));
    toast.undo(list.length === 1 ? `${t("ลบแท็ก", "Deleted tag")} “${list[0].name}” ${t("แล้ว (ไฟล์ไม่ถูกลบ)", "(files kept)")}` : `${t("ลบแล้ว", "Deleted")} ${list.length} ${t("แท็ก (ไฟล์ไม่ถูกลบ)", "tags (files kept)")}`, async () => {
      for (const s of snaps) await call("/api/assets/tags", "POST", { action: "restore", snapshot: s });
      await onChanged();
    }, { ms: 10000 });
  });

  // ── รวม ──
  const openMerge = () => { setMergeInto(sortTags(pickedTags, "count")[0]?.id ?? ""); setMergeOpen(true); };
  const doMerge = () => run(async () => {
    const into = tags.find((x) => x.id === mergeInto);
    if (!into) return;
    const from = pickedTags.filter((x) => x.id !== into.id);
    const j = await call<{ data: { files_added: number }; undo: AssetTagMergeUndo }>("/api/assets/tags", "POST", { action: "merge", into_id: into.id, from_ids: from.map((x) => x.id) });
    setMergeOpen(false); setPicked(new Set());
    await onChanged(from.map((x) => x.id));
    toast.undo(`${t("รวม", "Merged")} ${from.length} ${t("แท็กเข้า", "tags into")} “${into.name}” (+${j.data.files_added} ${t("ไฟล์", "files")})`, async () => {
      await call("/api/assets/tags", "POST", { action: "unmerge", undo: j.undo }); await onChanged();
    }, { ms: 10000 });
  });

  const togglePick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = rows.length > 0 && rows.every((x) => picked.has(x.id));

  return (
    <ERPModal open onClose={onClose} title={t("จัดการแท็ก", "Manage tags")} size="lg" storageKey="asset-tag-manager"
      description={t("เปลี่ยนชื่อ · ตั้งกลุ่ม · รวมแท็กที่ซ้ำ · ลบแท็กที่ไม่ใช้ — ไฟล์ไม่ถูกลบ และกดย้อนกลับได้", "Rename · group · merge duplicates · delete unused — files are never deleted, and you can undo")}>
      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "tags" | "groups")} className="mb-3"
        items={[{ key: "tags", label: t("แท็ก", "Tags"), count: tags.length }, { key: "groups", label: t("กลุ่ม", "Groups"), count: groups.length }]} />

      {tab === "groups" ? <GroupsPanel groups={groups} tags={tags} onChanged={onChanged} /> : (
        <>
          <div className="flex items-center gap-1.5 flex-wrap mb-2">
            {([["all", t("ทั้งหมด", "All"), tags.length, ""], ["similar", t("ชื่อคล้ายกัน", "Similar names"), counts.similar, "amber"], ["unused", t("ไม่มีไฟล์", "Unused"), counts.unused, "rose"], ["ungrouped", t("ยังไม่จัดกลุ่ม", "Ungrouped"), counts.ungrouped, ""]] as const).map(([k, label, n, tone]) => (
              <button key={k} type="button" onClick={() => setFilter(k)}
                className={`h-7 px-2.5 rounded-full border text-[12px] ${filter === k ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium"
                  : tone === "amber" && n ? "border-amber-200 text-amber-700 bg-amber-50/50" : tone === "rose" && n ? "border-rose-200 text-rose-700 bg-rose-50/50" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                {label} <span className="opacity-70">{n}</span>
              </button>
            ))}
            <div className="flex-1" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาแท็ก…", "Search tags…")}
              className="h-7 w-44 max-sm:w-full px-2 text-[12px] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          {filter === "similar" && <p className="text-[11px] text-amber-700 mb-2">{t("แท็กที่ชื่อคล้ายกันได้เลขเดียวกัน — ติ๊กแล้วกด \"รวม\" ถ้าเป็นแท็กเดียวกัน (ระบบไม่รวมเอง)", "Tags with the same number look alike — tick and press \"Merge\" if they are the same (nothing is merged automatically)")}</p>}

          {picked.size > 0 && (
            <div className="sticky top-0 z-10 flex items-center gap-1.5 flex-wrap rounded-lg bg-slate-800 text-white px-2.5 py-1.5 mb-2 text-[12px]">
              <span className="mr-1">{t("เลือก", "Selected")} {picked.size}</span>
              <button type="button" disabled={picked.size < 2 || busy} onClick={openMerge} className="h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/20 disabled:opacity-40 inline-flex items-center gap-1"><Icon name="git-merge" /> {t("รวมเป็นแท็กเดียว", "Merge")}</button>
              <select disabled={busy} value="" onChange={(e) => { if (e.target.value) void setGroup([...picked], e.target.value === UNGROUPED_ID ? null : e.target.value); }}
                className="h-7 px-1.5 rounded-md bg-white/10 text-white text-[12px] [&>option]:text-slate-800">
                <option value="">{t("ย้ายเข้ากลุ่ม…", "Move to group…")}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                <option value={UNGROUPED_ID}>{t("ยังไม่จัดกลุ่ม", "Ungrouped")}</option>
              </select>
              <button type="button" disabled={busy} onClick={() => { const list = pickedTags; if (list.every((x) => x.count === 0)) void deleteTags(list); else setDelAsk(list.length === 1 ? list[0] : { ...list[0], id: "__many__", name: `${list.length} ${t("แท็ก", "tags")}`, count: list.reduce((s, x) => s + x.count, 0) }); }}
                className="h-7 px-2.5 rounded-md bg-white/10 hover:bg-rose-500/80 inline-flex items-center gap-1"><Icon name="trash" /> {t("ลบ", "Delete")}</button>
              <div className="flex-1" />
              <button type="button" onClick={() => setPicked(new Set())} className="h-7 px-2 rounded-md hover:bg-white/10">{t("ยกเลิก", "Clear")}</button>
            </div>
          )}

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="hidden sm:grid grid-cols-[28px_minmax(0,1fr)_70px_150px_110px_56px] items-center gap-2 px-2 py-1.5 bg-slate-50 text-[11px] text-slate-500">
              <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((x) => x.id)))} aria-label={t("เลือกทั้งหมด", "Select all")} />
              <span>{t("ชื่อแท็ก", "Tag")}</span><span className="text-right">{t("ไฟล์", "Files")}</span><span>{t("กลุ่ม", "Group")}</span><span>{t("ข้อสังเกต", "Hint")}</span><span />
            </div>
            {rows.length === 0 && <p className="px-3 py-6 text-center text-[12px] text-slate-400">{t("ไม่มีแท็กในหมวดนี้", "No tags here")}</p>}
            {rows.map((x) => (
              <div key={x.id} className="grid grid-cols-[28px_minmax(0,1fr)_56px] sm:grid-cols-[28px_minmax(0,1fr)_70px_150px_110px_56px] items-center gap-x-2 gap-y-1 px-2 py-1.5 border-t border-slate-100 first:border-t-0 text-[12.5px]">
                <input type="checkbox" checked={picked.has(x.id)} onChange={() => togglePick(x.id)} aria-label={x.name} />
                <div className="min-w-0">
                  {edit?.id === x.id ? (
                    <input autoFocus value={edit.name} onChange={(e) => setEdit({ id: x.id, name: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") void saveName(); if (e.key === "Escape") setEdit(null); }} onBlur={() => void saveName()}
                      className="w-full h-7 px-2 text-[12.5px] border border-indigo-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  ) : (
                    <button type="button" onClick={() => setEdit({ id: x.id, name: x.name })} className="flex items-center gap-1.5 min-w-0 text-left hover:text-indigo-700" title={t("กดเพื่อเปลี่ยนชื่อ", "Click to rename")}>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tagColor(x, groupById) }} />
                      <span className="truncate">{x.name}</span>
                      <Icon name="edit" className="w-3 h-3 text-slate-300 shrink-0" />
                    </button>
                  )}
                  {x.aliases.length > 0 && <p className="text-[10.5px] text-slate-400 truncate pl-3.5">{t("ชื่อเก่า", "Old names")}: {x.aliases.join(", ")}</p>}
                  <p className="sm:hidden text-[11px] text-slate-400 pl-3.5">{x.count.toLocaleString("th-TH")} {t("ไฟล์", "files")}{similar.has(x.id) ? ` · ${t("คล้ายกลุ่ม", "similar #")} ${similar.get(x.id)}` : ""}{x.count === 0 ? ` · ${t("ไม่มีไฟล์", "unused")}` : ""}</p>
                </div>
                <span className="hidden sm:block text-right tabular-nums text-slate-600">{x.count.toLocaleString("th-TH")}</span>
                <select value={x.group_id && groupById.has(x.group_id) ? x.group_id : UNGROUPED_ID} disabled={busy}
                  onChange={(e) => void setGroup([x.id], e.target.value === UNGROUPED_ID ? null : e.target.value)}
                  className="col-start-2 sm:col-start-auto h-7 px-1 text-[12px] border border-slate-200 rounded-md bg-white">
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  <option value={UNGROUPED_ID}>{t("ยังไม่จัดกลุ่ม", "Ungrouped")}</option>
                </select>
                <span className="hidden sm:block text-[11px]">
                  {similar.has(x.id) && <span className="text-amber-700">{t("คล้ายกลุ่ม", "Similar #")} {similar.get(x.id)}</span>}
                  {x.count === 0 && <span className="text-rose-600">{similar.has(x.id) ? " · " : ""}{t("ไม่มีไฟล์", "Unused")}</span>}
                </span>
                <div className="row-start-1 col-start-3 sm:row-start-auto sm:col-start-auto flex justify-end">
                  <button type="button" disabled={busy} onClick={() => (x.count === 0 ? void deleteTags([x]) : setDelAsk(x))} title={t("ลบแท็ก", "Delete tag")}
                    className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"><Icon name="trash" /></button>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">{t("รวมแท็ก = ไฟล์ย้ายไปแท็กหลัก และจำชื่อเก่าไว้ ถ้าระบบอัปไฟล์มาด้วยชื่อเก่าจะติดแท็กหลักให้เอง · เปลี่ยนชื่อก็จำชื่อเดิมเหมือนกัน", "Merging moves files to the main tag and remembers the old names, so uploads that still use an old name get the main tag · renaming remembers the old name too")}</p>
        </>
      )}

      {mergeOpen && (
        <ERPModal open onClose={() => setMergeOpen(false)} title={`${t("รวม", "Merge")} ${pickedTags.length} ${t("แท็กเป็นแท็กเดียว", "tags into one")}`} size="sm"
          footer={<div className="flex justify-end gap-2 w-full">
            <button onClick={() => setMergeOpen(false)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button onClick={() => void doMerge()} disabled={!mergeInto || busy} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">{t("รวมแท็ก", "Merge")}</button>
          </div>}>
          <p className="text-[12px] text-slate-500 mb-2">{t("เลือกแท็กหลักที่จะเก็บไว้ — ตัวอื่นจะถูกรวมเข้าไป (ไฟล์ย้ายตาม · ชื่อเดิมถูกจำ)", "Pick the tag to keep — the others merge into it (files follow · old names remembered)")}</p>
          <div className="flex flex-col gap-1">
            {sortTags(pickedTags, "count").map((x) => (
              <label key={x.id} className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer text-[13px] ${mergeInto === x.id ? "border-indigo-300 bg-indigo-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <input type="radio" checked={mergeInto === x.id} onChange={() => setMergeInto(x.id)} />
                <span className="flex-1 truncate">{x.name}</span><span className="text-slate-400 text-[12px]">{x.count.toLocaleString("th-TH")} {t("ไฟล์", "files")}</span>
              </label>
            ))}
          </div>
        </ERPModal>
      )}

      <ConfirmDialog open={!!delAsk} onClose={() => setDelAsk(null)} variant="danger" loading={busy}
        title={t("ลบแท็ก", "Delete tag")}
        message={delAsk ? `${t("ลบ", "Delete")} “${delAsk.name}”? ${delAsk.count.toLocaleString("th-TH")} ${t("ไฟล์จะหลุดแท็กนี้ (ตัวไฟล์ไม่ถูกลบ) · กดย้อนกลับได้ภายใน 10 วินาที", "files lose this tag (files are kept) · undo within 10 seconds")}` : ""}
        confirmText={t("ลบแท็ก", "Delete")}
        onConfirm={() => { if (delAsk) void deleteTags(delAsk.id === "__many__" ? pickedTags : [delAsk]); }} />
    </ERPModal>
  );
}

// ── แท็บกลุ่ม: ชื่อ · สี · ลำดับ · เพิ่ม/ลบ ──
function GroupsPanel({ groups, tags, onChanged }: { groups: AssetTagGroup[]; tags: AssetTag[]; onChanged: () => void | Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const tagCount = (id: string) => tags.filter((x) => x.group_id === id).length;

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Action failed")); }
    finally { setBusy(false); }
  };
  const patch = (g: AssetTagGroup, p: Partial<AssetTagGroup>) => run(async () => { await call("/api/assets/tag-groups", "PATCH", { id: g.id, ...p }); await onChanged(); });
  const move = (i: number, dir: -1 | 1) => run(async () => {
    const order = groups.map((g) => g.id);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    await call("/api/assets/tag-groups", "PATCH", { order }); await onChanged();
  });
  const add = () => run(async () => {
    const name = newName.trim(); if (!name) return;
    await call("/api/assets/tag-groups", "POST", { name, color: "#64748b" });
    setNewName(""); await onChanged();
  });
  const remove = (g: AssetTagGroup) => run(async () => {
    const j = await call<{ group: AssetTagGroup; tag_ids: string[] }>(`/api/assets/tag-groups?id=${encodeURIComponent(g.id)}`, "DELETE");
    await onChanged();
    toast.undo(`${t("ลบกลุ่ม", "Deleted group")} “${g.name}” · ${j.tag_ids.length} ${t("แท็กไปอยู่ \"ยังไม่จัดกลุ่ม\"", "tags now ungrouped")}`, async () => {
      await call("/api/assets/tag-groups", "POST", { action: "restore", group: j.group, tag_ids: j.tag_ids }); await onChanged();
    }, { ms: 10000 });
  });

  return (
    <div>
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        {groups.map((g, i) => (
          <div key={g.id} className="flex items-center gap-2 px-2 py-1.5 border-t border-slate-100 first:border-t-0 text-[13px]">
            <div className="flex flex-col">
              <button type="button" disabled={busy || i === 0} onClick={() => void move(i, -1)} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" aria-label={t("เลื่อนขึ้น", "Move up")}><Icon name="chevron-up" className="w-3.5 h-3.5" /></button>
              <button type="button" disabled={busy || i === groups.length - 1} onClick={() => void move(i, 1)} className="text-slate-400 hover:text-slate-700 disabled:opacity-30" aria-label={t("เลื่อนลง", "Move down")}><Icon name="chevron-down" className="w-3.5 h-3.5" /></button>
            </div>
            <input type="color" value={g.color ?? "#94a3b8"} disabled={busy} onChange={(e) => void patch(g, { color: e.target.value })}
              className="w-7 h-7 rounded border border-slate-200 p-0.5 bg-white cursor-pointer" title={t("สีของกลุ่ม", "Group colour")} />
            <input value={names[g.id] ?? g.name} onChange={(e) => setNames((s) => ({ ...s, [g.id]: e.target.value }))}
              onBlur={() => { const n = (names[g.id] ?? g.name).trim(); if (n && n !== g.name) void patch(g, { name: n }); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              className="flex-1 min-w-0 h-8 px-2 border border-transparent hover:border-slate-200 focus:border-indigo-300 rounded-md focus:outline-none" />
            <span className="text-[11px] text-slate-400 whitespace-nowrap">{tagCount(g.id)} {t("แท็ก", "tags")}{g.is_system ? ` · ${t("ระบบ", "system")}` : ""}</span>
            {g.is_system
              ? <span className="w-7" title={t("กลุ่มของระบบลบไม่ได้", "System group cannot be deleted")} />
              : <button type="button" disabled={busy} onClick={() => void remove(g)} className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50" title={t("ลบกลุ่ม (แท็กไม่ถูกลบ)", "Delete group (tags kept)")}><Icon name="trash" /></button>}
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-2">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} placeholder={t("ชื่อกลุ่มใหม่ เช่น คอลเลกชัน", "New group name")}
          className="flex-1 h-8 px-2 text-[13px] border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <button type="button" disabled={busy || !newName.trim()} onClick={() => void add()} className="h-8 px-3 text-[13px] rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 inline-flex items-center gap-1"><Icon name="plus" /> {t("เพิ่มกลุ่ม", "Add group")}</button>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">{t("ลบกลุ่มแล้วแท็กข้างในไม่หาย ไปอยู่ \"ยังไม่จัดกลุ่ม\" · กลุ่ม \"ที่มา (ระบบตั้งให้)\" = แท็กที่ระบบติดเองตามที่อัปไฟล์ แท็กใหม่แบบนี้จะเข้ากลุ่มนี้อัตโนมัติ", "Deleting a group keeps its tags (they become ungrouped) · the system group holds tags the system adds by upload source; new ones go there automatically")}</p>
    </div>
  );
}
