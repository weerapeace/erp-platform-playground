"use client";

/**
 * 🗂 อัลบั้มอัตโนมัติ (คลังไฟล์กลาง) — ระบบจัดกลุ่มให้เองจาก "ที่มาตอนอัป" + "หน้าที่ใช้" · ไม่ย้าย/ไม่ก๊อปไฟล์
 *
 *   useAutoGroups(source)   = จำนวนต่อกลุ่ม (นับที่ฐานข้อมูล · /api/assets/auto-groups)
 *   AutoAlbumSections       = แถบซ้าย PC: หมวด "ที่มาตอนอัป" + "หน้าที่ใช้" (ซ่อน/ปักหมุด/เรียง/พับ จำต่อคน)
 *   AutoSubChips            = กลุ่มย่อย (ร้าน/สินค้า/งาน) เหนือกริด
 *   AutoAlbumMobileBar      = มือถือ: หัวแถบสลับ 3 หมวด + ชิปเลื่อนข้าง
 *   useGroupPref            = ค่าตั้งต่อคน (useUserPref) + ลงประวัติ + ย้อนกลับ
 *
 * ชื่อ/ไอคอน/การรวมโฟลเดอร์ = ทะเบียน lib/asset-auto-groups.ts ที่เดียว
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useUserPref } from "@/lib/use-user-pref";
import {
  ASSET_GROUP_PREF_KEY, DEFAULT_GROUP_PREF, arrangeGroups, parseGroupPref,
  type AssetGroupPref, type AutoGroup,
} from "@/lib/asset-auto-groups";

/** กลุ่มที่เลือกอยู่ (ส่งให้ตัวโหลดไฟล์) */
export type AutoSel = {
  id: string;
  kind: AutoGroup["kind"];
  th: string;
  en: string;
  icon: string;
  folders?: string[];
  modules?: string[];
  sub?: string | null;
  subTh?: string;
  subEn?: string;
};
export const selOf = (g: AutoGroup): AutoSel => ({ id: g.id, kind: g.kind, th: g.th, en: g.en, icon: g.icon, folders: g.folders, modules: g.modules, sub: null, subTh: g.subTh, subEn: g.subEn });
/** ใส่ตัวกรองของกลุ่มลงพารามิเตอร์ของ /api/assets */
export function applyAutoParams(p: URLSearchParams, s: AutoSel) {
  p.set("auto_kind", s.kind);
  if (s.kind === "folder" && s.folders?.length) p.set("auto_folders", s.folders.join(","));
  if (s.kind === "usage" && s.modules?.length) p.set("auto_modules", s.modules.join(","));
  if (s.sub) p.set("auto_sub", s.sub);
}

type GroupsResp = { folder: AutoGroup[]; usage: AutoGroup[]; unknownFolders: { folder: string; n: number }[] };
const EMPTY: GroupsResp = { folder: [], usage: [], unknownFolders: [] };

export function useAutoGroups(source: string, enabled: boolean, reloadKey: number) {
  const [data, setData] = useState<GroupsResp>(EMPTY);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    apiFetch(`/api/assets/auto-groups?source=${encodeURIComponent(source)}`).then((r) => r.json())
      .then((j) => { if (alive && !j.error) setData({ folder: j.folder ?? [], usage: j.usage ?? [], unknownFolders: j.unknownFolders ?? [] }); })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [source, enabled, reloadKey]);
  return { ...data, loading };
}

/** กลุ่มย่อยของกลุ่มที่เลือก (ร้าน / สินค้า / งาน) — จาก asset_usages.record_label */
export function useAutoSubs(source: string, sel: AutoSel | null) {
  const [subs, setSubs] = useState<{ label: string; n: number }[]>([]);
  const key = sel ? `${sel.id}|${(sel.folders ?? []).join(",")}|${(sel.modules ?? []).join(",")}` : "";
  useEffect(() => {
    setSubs([]);
    if (!sel || sel.kind === "unused") return;
    let alive = true;
    const p = new URLSearchParams({ sub: "1", source });
    if (sel.kind === "folder" && sel.folders?.length) p.set("folders", sel.folders.join(","));
    if (sel.kind === "usage" && sel.modules?.length) p.set("modules", sel.modules.join(","));
    apiFetch(`/api/assets/auto-groups?${p.toString()}`).then((r) => r.json())
      .then((j) => { if (alive) setSubs((j.subs ?? []) as { label: string; n: number }[]); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, source]);
  return subs;
}

/** ค่าตั้งต่อคน + ลงประวัติทุกครั้งที่เปลี่ยน + ย้อนกลับ (toast) */
export function useGroupPref() {
  const t = useT();
  const toast = useToast();
  const [pref, setPrefRaw] = useUserPref<AssetGroupPref>(ASSET_GROUP_PREF_KEY, DEFAULT_GROUP_PREF, parseGroupPref);
  const prefRef = useRef(pref);
  prefRef.current = pref;
  const audit = (before: AssetGroupPref, after: AssetGroupPref) => {
    void apiFetch("/api/assets/auto-groups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ before, after }) }).catch(() => {});
  };
  /** เปลี่ยนค่าตั้ง · msg = มีปุ่มย้อนกลับ (ซ่อน/เรียง/คืนค่า) */
  const setPref = useCallback((next: AssetGroupPref, msg?: string) => {
    const before = prefRef.current;
    setPrefRaw(next);
    audit(before, next);
    if (msg) toast.undo(msg, () => { setPrefRaw(before); audit(next, before); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setPrefRaw, toast]);
  const toggleCollapsed = (k: "folder" | "usage" | "mine") => {
    const p = prefRef.current;
    setPref({ ...p, collapsed: { ...p.collapsed, [k]: !p.collapsed[k] } });
  };
  return { pref, setPref, toggleCollapsed, t };
}

type PrefApi = ReturnType<typeof useGroupPref>;

// ── แถบซ้าย PC ──
export function AutoAlbumSections({ groups, active, onSelect, subs, prefApi, canManage }: {
  groups: ReturnType<typeof useAutoGroups>;
  active: AutoSel | null;
  onSelect: (s: AutoSel | null) => void;
  subs: { label: string; n: number }[];
  prefApi: PrefApi;
  canManage: boolean;
}) {
  const t = useT();
  const sections: { k: "folder" | "usage"; th: string; en: string; list: AutoGroup[] }[] = [
    { k: "folder", th: "จัดให้อัตโนมัติ · ที่มาตอนอัป", en: "Auto · where uploaded", list: groups.folder },
    { k: "usage", th: "จัดให้อัตโนมัติ · หน้าที่ใช้", en: "Auto · where used", list: groups.usage },
  ];
  return (
    <>
      {sections.map((s) => {
        const collapsed = !!prefApi.pref.collapsed[s.k];
        const list = arrangeGroups(s.list, prefApi.pref);
        const hiddenN = s.list.length - list.length;
        return (
          <div key={s.k} className="mb-3">
            <SectionHead label={t(s.th, s.en)} collapsed={collapsed} onToggle={() => prefApi.toggleCollapsed(s.k)}
              extra={<GroupSettings groups={s.list} prefApi={prefApi} />} />
            {!collapsed && (
              <div className="flex flex-col gap-0.5">
                {groups.loading && !s.list.length && <p className="px-2 py-1 text-[11px] text-slate-400">{t("กำลังนับ…", "Counting…")}</p>}
                {list.map((g) => {
                  const on = active?.id === g.id;
                  return (
                    <div key={g.id}>
                      <AutoRow icon={g.icon} label={t(g.th, g.en)} n={g.n} active={on && !active?.sub} pinned={prefApi.pref.pinned.includes(g.id)}
                        onClick={() => onSelect(on && !active?.sub ? null : selOf(g))} />
                      {on && subs.length > 0 && (
                        <div className="ml-5 border-l border-slate-200 pl-1.5 my-0.5 flex flex-col gap-0.5">
                          {subs.slice(0, 8).map((x) => (
                            <button key={x.label} onClick={() => onSelect({ ...selOf(g), sub: active?.sub === x.label ? null : x.label })}
                              className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[12px] text-left ${active?.sub === x.label ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-500 hover:bg-slate-50"}`}>
                              <span className="truncate flex-1">{x.label}</span><span className="text-[10px] text-slate-400">{x.n.toLocaleString("th-TH")}</span>
                            </button>
                          ))}
                          {subs.length > 8 && <p className="px-1.5 text-[10px] text-slate-400">{t(`อีก ${subs.length - 8} กลุ่ม — ดูที่ชิปเหนือรูป`, `${subs.length - 8} more — see chips above the grid`)}</p>}
                        </div>
                      )}
                    </div>
                  );
                })}
                {hiddenN > 0 && <p className="px-2 text-[10px] text-slate-400">{t(`ซ่อนไว้ ${hiddenN} กลุ่ม`, `${hiddenN} hidden`)}</p>}
                {s.k === "folder" && canManage && groups.unknownFolders.length > 0 && <UnknownFolderNote items={groups.unknownFolders} />}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

/** หัวหมวด: กดเพื่อพับ/กาง + ปุ่มเสริมด้านขวา */
export function SectionHead({ label, collapsed, onToggle, extra }: { label: string; collapsed: boolean; onToggle: () => void; extra?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-1 mb-1">
      <button onClick={onToggle} className="flex items-center gap-1 min-w-0 text-[11px] font-medium text-slate-400 hover:text-slate-600">
        <span className="text-[9px] w-2.5">{collapsed ? "▸" : "▾"}</span><span className="truncate">{label}</span>
      </button>
      {extra}
    </div>
  );
}

function AutoRow({ icon, label, n, active, pinned, onClick }: { icon: string; label: string; n: number; active: boolean; pinned?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[13px] text-left ${active ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-600 hover:bg-slate-50"}`}>
      <span className="text-[14px] shrink-0"><Icon value={icon} /></span>
      <span className="truncate flex-1">{label}</span>
      {pinned && <span className="text-[10px] text-slate-400"><Icon value="i:pin" /></span>}
      <span className="text-[11px] text-slate-400">{n.toLocaleString("th-TH")}</span>
    </button>
  );
}

/** ⚙️ ตั้งค่ากลุ่มในหมวด: โชว์/ซ่อน · ปักหมุด · เลื่อนขึ้นลง · คืนค่าเริ่มต้น (ย้อนกลับได้) */
function GroupSettings({ groups, prefApi }: { groups: AutoGroup[]; prefApi: PrefApi }) {
  const t = useT();
  const { pref, setPref } = prefApi;
  const ordered = arrangeGroups(groups, pref, true);
  const ids = groups.map((g) => g.id);
  const move = (id: string, dir: -1 | 1) => {
    const cur = ordered.map((g) => g.id);
    const i = cur.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= cur.length) return;
    [cur[i], cur[j]] = [cur[j], cur[i]];
    const rest = pref.order.filter((x) => !ids.includes(x));
    setPref({ ...pref, order: [...rest, ...cur] });
  };
  const toggle = (field: "hidden" | "pinned", id: string, g: AutoGroup) => {
    const has = pref[field].includes(id);
    const next = { ...pref, [field]: has ? pref[field].filter((x) => x !== id) : [...pref[field], id] };
    const name = t(g.th, g.en);
    setPref(next, field === "hidden"
      ? (has ? t(`โชว์ “${name}” แล้ว`, `Showing “${name}”`) : t(`ซ่อน “${name}” แล้ว`, `Hid “${name}”`))
      : undefined);
  };
  const reset = () => setPref({
    ...pref,
    hidden: pref.hidden.filter((x) => !ids.includes(x)), pinned: pref.pinned.filter((x) => !ids.includes(x)), order: pref.order.filter((x) => !ids.includes(x)),
  }, t("คืนค่าเริ่มต้นของหมวดนี้แล้ว", "Reset this section"));
  if (!groups.length) return null;
  return (
    <Popover align="right" panelClassName="rounded-xl border border-slate-200 bg-white shadow-xl w-64"
      trigger={(toggleOpen) => (
        <button type="button" onClick={toggleOpen} title={t("ตั้งค่ากลุ่ม: ซ่อน / ปักหมุด / เรียง", "Group settings: hide / pin / order")}
          aria-label={t("ตั้งค่ากลุ่ม", "Group settings")} className="text-[12px] text-slate-400 hover:text-indigo-600 px-1"><Icon value="i:adjustments" /></button>
      )}>
      {() => (
        <div className="p-2">
          <p className="px-1 pb-1.5 text-[11px] text-slate-500">{t("ตั้งค่าเฉพาะของคุณ (จำทุกเครื่อง)", "Your own settings (all devices)")}</p>
          <div className="max-h-72 overflow-y-auto flex flex-col gap-0.5">
            {ordered.map((g, i) => {
              const hidden = pref.hidden.includes(g.id), pinned = pref.pinned.includes(g.id);
              return (
                <div key={g.id} className={`flex items-center gap-1 px-1 py-1 rounded-md ${hidden ? "opacity-50" : ""} hover:bg-slate-50`}>
                  <span className="text-[13px]"><Icon value={g.icon} /></span>
                  <span className="flex-1 min-w-0 truncate text-[12px] text-slate-700">{t(g.th, g.en)}</span>
                  <IconBtn icon={hidden ? "i:eye-off" : "i:eye"} title={hidden ? t("โชว์", "Show") : t("ซ่อน", "Hide")} onClick={() => toggle("hidden", g.id, g)} />
                  <IconBtn icon="i:pin" title={pinned ? t("เลิกปักหมุด", "Unpin") : t("ปักหมุดไว้บนสุด", "Pin to top")} on={pinned} onClick={() => toggle("pinned", g.id, g)} />
                  <IconBtn icon="i:chevron-up" title={t("เลื่อนขึ้น", "Move up")} disabled={i === 0} onClick={() => move(g.id, -1)} />
                  <IconBtn icon="i:chevron-down" title={t("เลื่อนลง", "Move down")} disabled={i === ordered.length - 1} onClick={() => move(g.id, 1)} />
                </div>
              );
            })}
          </div>
          <button onClick={reset} className="mt-1.5 w-full h-7 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50">{t("คืนค่าเริ่มต้น", "Reset to default")}</button>
        </div>
      )}
    </Popover>
  );
}

function IconBtn({ icon, title, onClick, on, disabled }: { icon: string; title: string; onClick: () => void; on?: boolean; disabled?: boolean }) {
  return (
    <button type="button" title={title} aria-label={title} disabled={disabled} onClick={onClick}
      className={`w-6 h-6 inline-flex items-center justify-center rounded text-[12px] disabled:opacity-30 ${on ? "text-indigo-600 bg-indigo-50" : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"}`}>
      <Icon value={icon} />
    </button>
  );
}

/** แอดมิน: โฟลเดอร์ใหม่ที่ยังไม่มีชื่อในทะเบียน → อยู่กลุ่ม "อื่น ๆ" จนกว่าจะตั้งชื่อ */
function UnknownFolderNote({ items }: { items: { folder: string; n: number }[] }) {
  const t = useT();
  return (
    <div className="mt-1 mx-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
      <p className="flex items-center gap-1 font-medium"><Icon value="i:alert-triangle#d97706" />{t("โฟลเดอร์ใหม่ยังไม่มีชื่อ", "New folders without a name")}</p>
      <p className="mt-0.5 font-mono break-all">{items.slice(0, 6).map((x) => `${x.folder} (${x.n})`).join(" · ")}{items.length > 6 ? " …" : ""}</p>
      <p className="mt-0.5 text-amber-700">{t("ตอนนี้อยู่กลุ่ม “อื่น ๆ” — แจ้งทีมพัฒนาให้ตั้งชื่อในทะเบียน lib/asset-auto-groups.ts", "Shown under “Other” for now — ask the dev team to name them in lib/asset-auto-groups.ts")}</p>
    </div>
  );
}

/** ชิปกลุ่มย่อยเหนือกริด (ร้าน / สินค้า / งาน) + หัวกลุ่มที่เลือก */
export function AutoSubChips({ sel, subs, total, onSub, onClear }: {
  sel: AutoSel; subs: { label: string; n: number }[]; total: number; onSub: (s: string | null) => void; onClear: () => void;
}) {
  const t = useT();
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[16px]"><Icon value={sel.icon} /></span>
        <p className="text-[13px] font-medium text-slate-700">{t(sel.th, sel.en)}{sel.sub ? <> · <span className="text-indigo-700">{sel.sub}</span></> : null}</p>
        <span className="text-[11px] text-slate-400">{total.toLocaleString("th-TH")} {t("ไฟล์", "files")} · {t("จัดให้อัตโนมัติ ไม่ได้ย้ายไฟล์", "auto-grouped, files not moved")}</span>
        <div className="flex-1" />
        <button onClick={onClear} className="text-[12px] text-slate-500 hover:text-indigo-600 inline-flex items-center gap-1"><Icon value="i:x" />{t("ออกจากกลุ่ม", "Leave group")}</button>
      </div>
      {sel.kind === "unused" && (
        <p className="mt-1 text-[11px] text-slate-500">{t("ไฟล์ที่ยังไม่มีหน้าไหนใช้ — ติ๊กไฟล์ที่ไม่ต้องการแล้วกด “ลบ” = ลงถังขยะ กู้คืนได้ 30 วัน", "Files no page uses yet — tick the ones you don't need and press “Delete” = moved to trash, restorable for 30 days")}</p>
      )}
      {subs.length > 0 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
          <Chip on={!sel.sub} label={t("ทั้งหมด", "All")} onClick={() => onSub(null)} />
          {subs.map((x) => <Chip key={x.label} on={sel.sub === x.label} label={x.label} n={x.n} onClick={() => onSub(sel.sub === x.label ? null : x.label)} />)}
        </div>
      )}
    </div>
  );
}

function Chip({ on, label, n, icon, onClick }: { on: boolean; label: string; n?: number; icon?: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[12px] whitespace-nowrap ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {icon && <Icon value={icon} />}{label}{n != null && <span className="text-[10px] text-slate-400">{n.toLocaleString("th-TH")}</span>}
    </button>
  );
}

/** มือถือ: หัวแถบ 3 หมวด (ที่มาตอนอัป · หน้าที่ใช้ · อัลบั้มของฉัน) + ชิปเลื่อนข้าง */
export function AutoAlbumMobileBar({ groups, active, onSelect, prefApi, albums, albumId, onAlbum, onNewAlbum }: {
  groups: ReturnType<typeof useAutoGroups>;
  active: AutoSel | null;
  onSelect: (s: AutoSel | null) => void;
  prefApi: PrefApi;
  albums: { id: string; name: string; count?: number }[];
  albumId: string | null;
  onAlbum: (id: string | null) => void;
  onNewAlbum?: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<"folder" | "usage" | "mine">(albumId ? "mine" : active?.kind === "folder" ? "folder" : active ? "usage" : "folder");
  const list = useMemo(() => tab === "folder" ? arrangeGroups(groups.folder, prefApi.pref) : tab === "usage" ? arrangeGroups(groups.usage, prefApi.pref) : [], [tab, groups, prefApi.pref]);
  const tabs: [typeof tab, string][] = [["folder", t("ที่มาตอนอัป", "Where uploaded")], ["usage", t("หน้าที่ใช้", "Where used")], ["mine", t("อัลบั้มของฉัน", "My albums")]];
  return (
    <div className="md:hidden mb-3">
      <div className="flex gap-4 border-b border-slate-200 mb-2 text-[13px]">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`pb-1.5 -mb-px border-b-2 ${tab === k ? "border-indigo-600 text-indigo-700 font-medium" : "border-transparent text-slate-500"}`}>{label}</button>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
        <Chip on={!active && !albumId} label={t("ทั้งหมด", "All")} onClick={() => { onSelect(null); onAlbum(null); }} />
        {tab !== "mine" && list.map((g) => <Chip key={g.id} icon={g.icon} on={active?.id === g.id} label={t(g.th, g.en)} n={g.n} onClick={() => onSelect(active?.id === g.id ? null : selOf(g))} />)}
        {tab === "mine" && <>
          <Chip on={albumId === "none"} label={t("ไม่อยู่อัลบั้ม", "No album")} onClick={() => onAlbum("none")} />
          {albums.map((a) => <Chip key={a.id} icon="i:folder" on={albumId === a.id} label={a.name} n={a.count} onClick={() => onAlbum(a.id)} />)}
          {onNewAlbum && <Chip on={false} icon="i:plus" label={t("ใหม่", "New")} onClick={onNewAlbum} />}
        </>}
      </div>
    </div>
  );
}
