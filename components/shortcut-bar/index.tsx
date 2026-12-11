"use client";

/**
 * แถบเมนูลัด (ของกลาง) — แถวไอคอนสี่เหลี่ยมมุมมน (ไอคอนสี + ชื่อใต้ไอคอน) บนสุดของหน้าแดชบอร์ด · มือถือ = 4 คอลัมน์
 *   <ShortcutBar scope="production" appKey="production" defaults={[...]} badges={{ "/master/work-board": 12 }} />
 *
 * - ปุ่ม "ตั้งค่าเมนู" → ลากสลับลำดับ · × เอาออก · + เพิ่ม (เมนูในแอปนี้ก่อน เลือกแอปอื่นได้ · เฉพาะเมนูที่มีสิทธิ์) · กดปุ่มเพื่อแก้ชื่อ/ไอคอน/สี (IconField)
 * - ทุกการแก้บันทึกทันทีเป็น "ของฉัน" + ปุ่มย้อนกลับในแจ้งผล · "คืนชุดกลาง" = ใช้ชุดที่แอดมินตั้ง
 * - แอดมิน (admin.users): "ตั้งเป็นชุดกลาง" / "ล้างชุดกลาง" → ui_config `admin_shortcut_bar_<scope>` (PATCH /api/ui-config ลง audit setting_change)
 * - ตัวเลขบนไอคอน (badges) ให้หน้าที่ใช้ส่งมา — โหลดทีหลังได้ ไม่ถ่วงหน้า
 * - extras = ปุ่มพิเศษของหน้านั้น (กดแล้วเปิดป๊อป ไม่ใช่ลิงก์) ต่อท้ายแถว · ไม่ลากสลับ ไม่บันทึกลงชุด เช่น ปุ่ม "เส้นทางงาน" แดชบอร์ดผลิต
 * กติกา pure: lib/shortcut-bar.ts · ข้อมูลเมนู: /api/menu + /api/menu/apps · เก็บต่อคน: useUserPref
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { ERPModal } from "@/components/modal";
import { menuVisibleTo } from "@/lib/menu-audience";
import {
  canOpenShortcut, moveShortcut, parseShortcutSet, pickShortcutSet, resolveShortcuts, shortcutSceneIcon, shortcutPrefKey, shortcutTeamKey, SHORTCUT_MAX,
  type ResolvedShortcut, type ShortcutItem, type ShortcutMenu, type ShortcutSet,
} from "@/lib/shortcut-bar";
import { shortcutTeamCacheKey, SHORTCUT_SCENES } from "@/lib/shortcut-scopes";
import "./shortcut-bar.css";

// ไอคอนขยับพร้อมกัน 1 ครั้งต่อการโหลดหน้า (ไม่ใช่ทุก re-render / ไม่ใช่ทุกครั้งที่สลับหน้าในแอป)
let introPlayed = false;
const sceneIcon = (item: ResolvedShortcut) => shortcutSceneIcon(item, SHORTCUT_SCENES);

type AppRow = { key: string; label: string; label_en?: string | null };
type Perm = Parameters<ReturnType<typeof useAuth>["can"]>[0];

export type ShortcutExtra = { key: string; label: string; label_en?: string; icon: string; onClick: () => void; badge?: number };

export function ShortcutBar({ scope, appKey, defaults, badges, extras, className = "" }: {
  /** ชื่อชุด (แต่ละหน้าแยกกัน) เช่น "production" */
  scope: string;
  /** แอปที่ใช้เป็นค่าเริ่มต้นตอนกด + เพิ่ม */
  appKey?: string;
  /** ชุดในโค้ด (ใช้เมื่อแอดมินยังไม่ตั้งชุดกลาง) — label/icon ใช้เป็นสำรองถ้าหน้าไม่อยู่ในเมนู */
  defaults: ShortcutItem[];
  /** ตัวเลขแจ้งงานต่อ href */
  badges?: Record<string, number>;
  /** ปุ่มพิเศษ (เปิดป๊อป) ต่อท้ายแถว — ไม่อยู่ในชุดที่บันทึก */
  extras?: ShortcutExtra[];
  className?: string;
}) {
  const t = useT();
  const toast = useToast();
  const { can: canRaw, permsReady, user } = useAuth();
  const can = useCallback((p: string) => canRaw(p as Perm), [canRaw]);
  const isAdmin = permsReady && can("admin.users");
  const [mine, setMine] = useUserPref<ShortcutSet | null>(shortcutPrefKey(scope), null, parseShortcutSet);
  const [team, setTeam] = useState<ShortcutSet | null>(null);
  const [menus, setMenus] = useState<ShortcutMenu[]>([]);
  const [apps, setApps] = useState<AppRow[]>([]);
  const [editing, setEditing] = useState(false);
  const [intro] = useState(() => { const v = !introPlayed; introPlayed = true; return v; });
  const [adding, setAdding] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/ui-config?key=${shortcutTeamKey(scope)}`).then((r) => r.json()).then((j) => {
      const v = parseShortcutSet(j?.value);
      if (alive) setTeam(v);
      // จำไว้ในเครื่อง → ปุ่ม "กลับแดชบอร์ด" ในแถบหัวกลางรู้ชุดกลางโดยไม่ต้องยิงเซิร์ฟเวอร์ทุกหน้า
      try { if (v && v.items.length) localStorage.setItem(shortcutTeamCacheKey(scope), JSON.stringify(v)); else localStorage.removeItem(shortcutTeamCacheKey(scope)); } catch { /* ignore */ }
    }).catch(() => undefined);
    apiFetch("/api/menu").then((r) => r.json()).then((j) => { if (alive) setMenus(((j?.data ?? []) as ShortcutMenu[]).filter((m) => m.is_active !== false)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [scope]);
  useEffect(() => {
    if (!adding || apps.length) return;
    apiFetch("/api/menu/apps").then((r) => r.json()).then((j) => setApps(((j?.data ?? []) as AppRow[]))).catch(() => undefined);
  }, [adding, apps.length]);

  const viewer = useMemo(() => ({ id: user?.id ?? null, role: (user as { role?: string | null } | null)?.role ?? null }), [user]);
  const visibleMenus = useMemo(() => menus.filter((m) => menuVisibleTo(m.audience, viewer)), [menus, viewer]);
  const picked = pickShortcutSet(mine, team, defaults);
  const shown: ResolvedShortcut[] = useMemo(() => permsReady ? resolveShortcuts(picked.items, visibleMenus, defaults, can) : [], [picked.items, visibleMenus, defaults, can, permsReady]);

  /** บันทึกเป็น "ของฉัน" + ย้อนกลับได้ */
  const saveMine = useCallback((items: ShortcutItem[], msg: string) => {
    const prev = mine;
    setMine({ items: items.slice(0, SHORTCUT_MAX) });
    toast.undo(msg, () => setMine(prev));
  }, [mine, setMine, toast]);
  const current = (): ShortcutItem[] => shown.map(({ href, label, label_en, icon }) => ({ href, label, label_en, icon }));

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const items = current();
    const from = items.findIndex((x) => x.href === e.active.id), to = items.findIndex((x) => x.href === e.over!.id);
    saveMine(moveShortcut(items, from, to), t("ย้ายเมนูแล้ว", "Menu moved"));
  };
  const removeAt = (i: number) => { const items = current(); const name = shown[i]?.name ?? ""; items.splice(i, 1); saveMine(items, t(`เอา "${name}" ออกแล้ว`, `Removed "${name}"`)); };
  const resetToTeam = () => { const prev = mine; setMine(null); toast.undo(t("คืนชุดกลางแล้ว", "Reset to team set"), () => setMine(prev)); };

  const setTeamSet = async (value: ShortcutSet | null) => {
    const before = team;
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: shortcutTeamKey(scope), value: value ?? { items: [] } }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); toast.error(j?.error || t("บันทึกไม่สำเร็จ", "Couldn't save")); return; }
    setTeam(value);
    try { if (value && value.items.length) localStorage.setItem(shortcutTeamCacheKey(scope), JSON.stringify(value)); else localStorage.removeItem(shortcutTeamCacheKey(scope)); } catch { /* ignore */ }
    toast.undo(value ? t("ตั้งเป็นชุดกลางแล้ว — ทุกคนที่ยังไม่ปรับเองจะเห็นชุดนี้", "Set as team set — everyone without their own set sees this") : t("ล้างชุดกลางแล้ว (กลับไปใช้ค่าเริ่มต้น)", "Team set cleared"),
      async () => { await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: shortcutTeamKey(scope), value: before ?? { items: [] } }) }); setTeam(before); });
  };

  const sourceText = picked.source === "mine" ? t("ชุดของฉัน", "My set") : picked.source === "team" ? t("ชุดกลาง", "Team set") : t("ค่าเริ่มต้น", "Default");

  if (!permsReady) return <div className={`h-[84px] rounded-xl bg-slate-50 animate-pulse ${className}`} />;

  return (
    <div className={className}>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-xs text-slate-400">{t("เมนูลัด", "Shortcuts")} · {sourceText}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {editing && picked.source === "mine" && (
            <button type="button" onClick={resetToTeam} className="text-xs px-2 py-1 rounded-md border hover:bg-slate-50">{t("คืนชุดกลาง", "Reset to team set")}</button>
          )}
          {editing && isAdmin && (
            <>
              <button type="button" onClick={() => void setTeamSet({ items: current() })} className="text-xs px-2 py-1 rounded-md border hover:bg-slate-50">{t("ตั้งเป็นชุดกลาง", "Set as team set")}</button>
              {team && <button type="button" onClick={() => void setTeamSet(null)} className="text-xs px-2 py-1 rounded-md border hover:bg-slate-50">{t("ล้างชุดกลาง", "Clear team set")}</button>}
            </>
          )}
          <button type="button" onClick={() => setEditing((v) => !v)}
            className={`text-xs px-2 py-1 rounded-md border inline-flex items-center gap-1 ${editing ? "bg-slate-900 text-white border-slate-900" : "hover:bg-slate-50"}`}>
            <Icon name={editing ? "done" : "settings"} />{editing ? t("เสร็จ", "Done") : t("ตั้งค่าเมนู", "Edit shortcuts")}
          </button>
        </div>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map((s) => s.href)} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-4 sm:flex sm:flex-wrap sm:justify-center gap-2">
            {shown.map((s, i) => (
              <Tile key={s.href} item={s} name={t(s.name, s.name_en)} badge={badges?.[s.href]} editing={editing} intro={intro}
                onRemove={() => removeAt(i)} onEdit={() => setEditIdx(i)} removeLabel={t("เอาออก", "Remove")} />
            ))}
            {!editing && extras?.map((x) => (
              <button key={x.key} type="button" onClick={x.onClick}
                className="sb-tile sb-live relative sm:w-[88px] h-[84px] rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-1.5 hover:border-slate-300 hover:bg-slate-50">
                <span className="relative text-[26px] leading-none"><span className={`sb-bounce ${intro ? "sb-intro" : ""}`}><Icon value={x.icon} /></span>
                  {!!x.badge && x.badge > 0 && <span className="sb-badge absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center">{x.badge > 99 ? "99+" : x.badge}</span>}
                </span>
                <span className="text-[11px] leading-tight text-slate-700 text-center line-clamp-2 px-1">{t(x.label, x.label_en ?? x.label)}</span>
              </button>
            ))}
            {editing && shown.length < SHORTCUT_MAX && (
              <button type="button" onClick={() => setAdding(true)}
                className="sm:w-[88px] h-[84px] rounded-xl border-2 border-dashed border-slate-300 text-slate-500 hover:bg-slate-50 flex flex-col items-center justify-center gap-1 text-xs">
                <Icon name="add" />{t("เพิ่ม", "Add")}
              </button>
            )}
            {!shown.length && !editing && <div className="col-span-4 text-xs text-slate-400 py-3">{t("ยังไม่มีเมนูลัด — กด ตั้งค่าเมนู เพื่อเพิ่ม", "No shortcuts yet — tap Edit shortcuts to add")}</div>}
          </div>
        </SortableContext>
      </DndContext>
      {editing && <div className="text-[11px] text-slate-400 mt-1">{t("ลากเพื่อสลับลำดับ · กดปุ่มเพื่อแก้ชื่อ/ไอคอน/สี", "Drag to reorder · tap to edit name/icon/color")}</div>}

      {adding && (
        <AddModal onClose={() => setAdding(false)} menus={visibleMenus} apps={apps} appKey={appKey} can={can}
          taken={new Set(shown.map((s) => s.href))}
          onAdd={(m) => { saveMine([...current(), { href: m.href }], t(`เพิ่ม "${m.label}" แล้ว`, `Added "${m.label}"`)); }} />
      )}
      {editIdx != null && shown[editIdx] && (
        <EditModal item={shown[editIdx]} onClose={() => setEditIdx(null)}
          onSave={(patch) => { const items = current(); items[editIdx] = { ...items[editIdx], ...patch }; saveMine(items, t("แก้เมนูแล้ว", "Shortcut updated")); setEditIdx(null); }} />
      )}
    </div>
  );
}

function Tile({ item, name, badge, editing, intro, onRemove, onEdit, removeLabel }: {
  item: ResolvedShortcut; name: string; badge?: number; editing: boolean; intro: boolean; onRemove: () => void; onEdit: () => void; removeLabel: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.href, disabled: !editing });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined };
  const scene = sceneIcon(item);
  const body = (
    <>
      <span className="relative text-[26px] leading-none">
        {/* ไอคอนฉากขยับตามความหมาย (วนตอนชี้ค้าง) · ไอคอนที่ตั้งเอง/เมนูอื่น = ท่าเด้ง */}
        {scene ? <Icon value={scene} animate={editing ? "hover" : "hoverloop"} intro={intro} />
          : <span className={`sb-bounce ${intro ? "sb-intro" : ""}`}>{item.iconUrl ? <img src={item.iconUrl} alt="" className="w-7 h-7 object-contain" /> : <Icon value={item.iconValue ?? "i:category"} />}</span>}
        {!!badge && badge > 0 && (
          <span className="sb-badge absolute -top-2 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center">{badge > 99 ? "99+" : badge}</span>
        )}
      </span>
      <span className="text-[11px] leading-tight text-slate-700 text-center line-clamp-2 px-1">{name}</span>
    </>
  );
  const cls = `sb-tile ${editing ? "" : "sb-live"} relative sm:w-[88px] h-[84px] rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-1.5 ${editing ? "cursor-grab ring-1 ring-dashed ring-slate-300" : "hover:border-slate-300 hover:bg-slate-50"} ${isDragging ? "shadow-lg" : ""}`;
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="relative">
      {editing ? (
        <button type="button" onClick={onEdit} className={`${cls} w-full`}>{body}</button>
      ) : (
        <Link href={item.href} className={`${cls} w-full`}>{body}</Link>
      )}
      {editing && (
        <button type="button" aria-label={removeLabel} onClick={(e) => { e.stopPropagation(); onRemove(); }} onPointerDown={(e) => e.stopPropagation()}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-700 text-white text-xs flex items-center justify-center">×</button>
      )}
    </div>
  );
}

function AddModal({ onClose, menus, apps, appKey, can, taken, onAdd }: {
  onClose: () => void; menus: ShortcutMenu[]; apps: AppRow[]; appKey?: string; can: (p: string) => boolean; taken: Set<string>; onAdd: (m: ShortcutMenu) => void;
}) {
  const t = useT();
  const [app, setApp] = useState<string>(appKey ?? "all");
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const seen = new Set<string>();
    return menus.filter((m) => (app === "all" || (m.app_keys ?? []).includes(app)) && canOpenShortcut(m.href, m, can)
      && (!s || m.label.toLowerCase().includes(s) || m.href.toLowerCase().includes(s)) && !seen.has(m.href) && (seen.add(m.href), true));
  }, [menus, app, q, can]);
  return (
    <ERPModal open onClose={onClose} title={t("เพิ่มเมนูลัด", "Add shortcut")} size="md">
      <div className="space-y-2">
        <div className="flex gap-2">
          <select value={app} onChange={(e) => setApp(e.target.value)} className="border rounded-md px-2 py-1.5 text-sm">
            <option value="all">{t("ทุกแอป", "All apps")}</option>
            {apps.map((a) => <option key={a.key} value={a.key}>{t(a.label, a.label_en || a.label)}</option>)}
            {appKey && !apps.some((a) => a.key === appKey) && <option value={appKey}>{appKey}</option>}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อเมนู", "Search menus")} className="flex-1 border rounded-md px-2 py-1.5 text-sm" />
        </div>
        <div className="max-h-[50vh] overflow-auto divide-y border rounded-md">
          {list.map((m) => {
            const has = taken.has(m.href);
            return (
              <button key={m.href} type="button" disabled={has} onClick={() => onAdd(m)}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-slate-50 disabled:opacity-40">
                <Icon value={m.icon ?? "i:category"} /><span className="flex-1">{m.label}</span>
                <span className="text-xs text-slate-400">{has ? t("มีแล้ว", "Added") : t("เพิ่ม", "Add")}</span>
              </button>
            );
          })}
          {!list.length && <div className="p-3 text-sm text-slate-400">{t("ไม่พบเมนูที่คุณมีสิทธิ์", "No menus you can open")}</div>}
        </div>
      </div>
    </ERPModal>
  );
}

function EditModal({ item, onClose, onSave }: { item: ResolvedShortcut; onClose: () => void; onSave: (p: Partial<ShortcutItem>) => void }) {
  const t = useT();
  const [label, setLabel] = useState(item.label ?? "");
  const [labelEn, setLabelEn] = useState(item.label_en ?? "");
  const [icon, setIcon] = useState<string | null>(item.icon ?? null);
  const dirty = label !== (item.label ?? "") || labelEn !== (item.label_en ?? "") || icon !== (item.icon ?? null);
  return (
    <ERPModal open onClose={onClose} title={t("แก้เมนูลัด", "Edit shortcut")} size="sm" hasUnsavedChanges={dirty}
      footer={<div className="flex justify-end gap-2">
        <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <button type="button" className="px-3 py-1.5 rounded-md text-sm bg-slate-900 text-white" onClick={() => onSave({ label: label.trim() || null, label_en: labelEn.trim() || null, icon })}>{t("บันทึก", "Save")}</button>
      </div>}>
      <div className="space-y-3 text-sm">
        <div className="text-xs text-slate-500 font-mono">{item.href}</div>
        <label className="block">{t("ชื่อ (ว่าง = ใช้ชื่อเมนู)", "Name (blank = menu name)")}
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={item.name} className="mt-1 w-full border rounded-md px-2 py-1.5" />
        </label>
        <label className="block">{t("ชื่ออังกฤษ", "English name")}
          <input value={labelEn} onChange={(e) => setLabelEn(e.target.value)} placeholder={item.name_en} className="mt-1 w-full border rounded-md px-2 py-1.5" />
        </label>
        <div>
          <div className="mb-1">{t("ไอคอน + สี (ว่าง = ใช้ของเมนู)", "Icon + color (blank = menu icon)")}</div>
          <IconField value={icon ?? ""} onChange={(v) => setIcon(v || null)} suggestFrom={item.name} title={t("เลือกไอคอน", "Pick icon")} />
        </div>
      </div>
    </ERPModal>
  );
}
