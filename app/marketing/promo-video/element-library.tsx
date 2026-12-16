"use client";
/**
 * คลังของแต่ง (หน้าจอ) — สตูดิโอวิดีโอโปรโมท (เจ้าของเลือก 2026-12-16 · แบบ A + ข้อเสนอ 1-8)
 *   LibrarySection  = ส่วน "คลังทีม" บนสุดของแท็บ ป้าย / สติกเกอร์ / ข้อความ / กรอบ+พื้นหลัง: ชิปหมวดย่อย (เพิ่ม/แก้ชื่อ 2 ภาษา/ลบ) · รูปย่อ
 *                     แตะ = ใส่ลงฉาก (ขนาด+ท่าขยับที่บันทึกไว้) · ดาว = ขึ้นก่อน (จำรายคน) · คลิกขวา/กดค้าง = แก้ชื่อ · ย้ายหมวด · ทีม/เฉพาะฉัน · แก้ต่อด้วย Claude · ลบ (ย้อนกลับได้)
 *   SaveActions     = แถบบันทึกในแท็บสร้าง: หมวด (ตั้งให้ตามประเภทตอนวาด) · หมวดย่อย (+ใหม่) · ทั้งทีม/เฉพาะฉัน · ใส่ลงฉาก / บันทึกเข้าคลัง / ทั้งสองอย่าง
 *   useElementLibrary = โหลดครั้งเดียวต่อหน้า แชร์ทุกส่วน · ทุกคำสั่งผ่าน /api/promo-video/library (audit + ถังขยะ)
 */
import { useEffect, useMemo, useState, useSyncExternalStore, type HTMLAttributes } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { useUserPref } from "@/lib/use-user-pref";
import { SVG_ART_KINDS } from "@/lib/promo-video/svg-art";
import type { PromoElement } from "@/lib/promo-video/elements";
import { libKindLabel, libKindsOfTab, libToElement, searchLib, sortLib, type LibCat, type LibItem, type LibKind, type LibScope } from "@/lib/promo-video/element-library";

/* ───────── ข้อมูลกลางของหน้า (โหลดครั้งเดียว) ───────── */
type Lib = { items: LibItem[]; cats: LibCat[]; loaded: boolean; error: string | null };
let store: Lib = { items: [], cats: [], loaded: false, error: null };
const subs = new Set<() => void>();
const emit = (next: Partial<Lib>) => { store = { ...store, ...next }; subs.forEach((f) => f()); };
let loading: Promise<void> | null = null;
async function load(force = false) {
  if (loading && !force) return loading;
  loading = (async () => {
    try {
      const r = await apiFetch("/api/promo-video/library"); const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "โหลดคลังของแต่งไม่สำเร็จ");
      emit({ items: j.data.items, cats: j.data.cats, loaded: true, error: null });
    } catch (e) { emit({ loaded: true, error: e instanceof Error ? e.message : String(e) }); loading = null; }
  })();
  return loading;
}
async function call<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch("/api/promo-video/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
  return j.data as T;
}
export const libApi = {
  create: async (b: Record<string, unknown>) => { const it = await call<LibItem>({ action: "create", ...b }); emit({ items: [it, ...store.items] }); return it; },
  update: async (id: string, b: Record<string, unknown>) => { const it = await call<LibItem>({ action: "update", id, ...b }); emit({ items: store.items.map((x) => (x.id === id ? it : x)) }); return it; },
  remove: async (it: LibItem) => { await call({ action: "delete", id: it.id }); emit({ items: store.items.filter((x) => x.id !== it.id) }); },
  restore: async (it: LibItem) => { await call({ action: "restore", id: it.id }); emit({ items: [it, ...store.items.filter((x) => x.id !== it.id)] }); },
  catCreate: async (kind: LibKind, name: string, name_en?: string) => { const c = await call<LibCat>({ action: "cat_create", kind, name, name_en }); emit({ cats: [...store.cats, c] }); return c; },
  catUpdate: async (id: string, b: Record<string, unknown>) => { const c = await call<LibCat>({ action: "cat_update", id, ...b }); emit({ cats: store.cats.map((x) => (x.id === id ? c : x)) }); },
  catRemove: async (c: LibCat) => { await call({ action: "cat_delete", id: c.id }); emit({ cats: store.cats.filter((x) => x.id !== c.id) }); },
  catRestore: async (c: LibCat) => { await call({ action: "cat_restore", id: c.id }); emit({ cats: [...store.cats.filter((x) => x.id !== c.id), c] }); },
};
export function useElementLibrary(): Lib {
  const lib = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => store, () => store);
  useEffect(() => { void load(); }, []);
  return lib;
}
const parseIds = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 300) : null);
export const useStarred = () => useUserPref<string[]>("promo_video_lib_star", [], parseIds);
/** ชื่อตามภาษา (ว่างอังกฤษ = ใช้ไทย) */
const nm = (t: (a: string, b: string) => string, x: { name: string; name_en: string | null }) => t(x.name, x.name_en || x.name);

/* ───────── แก้ชื่อ 2 ภาษา (ใช้ทั้งชิ้นและหมวดย่อย) ───────── */
function NameEditor({ name, nameEn, onSave, onCancel }: { name: string; nameEn: string | null; onSave: (n: string, en: string) => void; onCancel: () => void }) {
  const t = useT();
  const [a, setA] = useState(name); const [b, setB] = useState(nameEn ?? "");
  const cls = "h-7 w-full rounded border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1.5 text-[12px]";
  return (
    <div className="space-y-1 rounded-lg border border-[var(--ui-accent)] bg-[var(--ui-panel)] p-1.5" onKeyDown={(e) => { if (e.key === "Escape") onCancel(); if (e.key === "Enter" && a.trim()) onSave(a, b); }}>
      <input autoFocus value={a} onChange={(e) => setA(e.target.value)} placeholder={t("ชื่อไทย", "Thai name")} className={cls} />
      <input value={b} onChange={(e) => setB(e.target.value)} placeholder={t("ชื่ออังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)")} className={cls} />
      <div className="flex justify-end gap-1">
        <button onClick={onCancel} className="h-6 rounded px-2 text-[11.5px] text-[var(--ui-text-2)]">{t("ยกเลิก", "Cancel")}</button>
        <button disabled={!a.trim()} onClick={() => onSave(a, b)} className="h-6 rounded bg-[var(--ui-accent)] px-2 text-[11.5px] text-white disabled:opacity-50">{t("บันทึก", "Save")}</button>
      </div>
    </div>
  );
}

/* ───────── ส่วนคลังในแท็บ ───────── */
export function LibrarySection({ tab, canEdit, onAdd, onEditWithClaude, compact = false }: {
  tab: string; canEdit: boolean; onAdd: (el: Omit<PromoElement, "id">) => void;
  onEditWithClaude: (it: LibItem) => void; compact?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const menu = useContextMenu();
  const lib = useElementLibrary();
  const [starred, setStarred] = useStarred();
  const kinds = libKindsOfTab(tab);
  const [kindF, setKindF] = useState<LibKind | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ type: "item" | "cat"; id: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const cats = lib.cats.filter((c) => kinds.includes(c.kind) && (!kindF || c.kind === kindF));
  const items = useMemo(() => sortLib(lib.items.filter((i) => kinds.includes(i.kind) && (!kindF || i.kind === kindF) && (!cat || i.cat_id === cat)), starred),
    [lib.items, kinds, kindF, cat, starred]);
  if (!kinds.length) return null;
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
  const star = (id: string) => setStarred(starred.includes(id) ? starred.filter((x) => x !== id) : [id, ...starred]);
  const del = (it: LibItem) => libApi.remove(it).then(() => toast.undo(t(`ลบ "${it.name}" ลงถังขยะแล้ว`, `"${nm(t, it)}" moved to trash`), () => libApi.restore(it).catch(fail))).catch(fail);
  const itemMenu = (it: LibItem): ContextMenuItem[] => {
    const own = lib.cats.filter((c) => c.kind === it.kind);
    return [
      { key: "add", label: t("ใส่ลงฉาก", "Add to scene"), icon: "plus", onSelect: () => onAdd(libToElement(it)) },
      { key: "star", label: starred.includes(it.id) ? t("เลิกติดดาว", "Unstar") : t("ติดดาว (ขึ้นก่อน)", "Star (show first)"), icon: "star", onSelect: () => star(it.id) },
      ...(canEdit ? [
        { key: "ren", label: t("แก้ชื่อ", "Rename"), icon: "pencil", onSelect: () => setEdit({ type: "item", id: it.id }) },
        { key: "mv", type: "submenu" as const, label: t("ย้ายหมวด", "Move to"), icon: "folder", items: [
          { type: "section" as const, key: "s1", label: t("หมวดย่อย", "Subcategory") },
          { key: "none", type: "radio" as const, checked: !it.cat_id, label: t("ไม่มีหมวดย่อย", "No subcategory"), onSelect: () => void libApi.update(it.id, { cat_id: null }).catch(fail) },
          ...own.map((c) => ({ key: c.id, type: "radio" as const, checked: it.cat_id === c.id, label: nm(t, c), onSelect: () => void libApi.update(it.id, { cat_id: c.id }).catch(fail) })),
          { type: "section" as const, key: "s2", label: t("หมวดใหญ่", "Category") },
          ...SVG_ART_KINDS.map((k) => ({ key: "k" + k.key, type: "radio" as const, checked: it.kind === k.key, label: t(k.th, k.en),
            onSelect: () => void libApi.update(it.id, { kind: k.key, cat_id: null }).catch(fail) })),
        ] },
        { key: "scope", type: "toggle" as const, on: it.scope === "team", label: t("ให้ทั้งทีมเห็น", "Shared with the team"), onSelect: () => void libApi.update(it.id, { scope: it.scope === "team" ? "me" : "team" }).catch(fail) },
        ...(it.svg ? [{ key: "claude", label: t("แก้ต่อด้วย Claude", "Edit with Claude"), icon: "wand", onSelect: () => onEditWithClaude(it) }] : []),
        { key: "del", label: t("ลบ (ย้อนกลับได้)", "Delete (undoable)"), icon: "trash", danger: true, onSelect: () => void del(it) },
      ] : []),
    ];
  };
  const catMenu = (c: LibCat): ContextMenuItem[] => canEdit ? [
    { key: "ren", label: t("แก้ชื่อหมวดย่อย", "Rename subcategory"), icon: "pencil", onSelect: () => setEdit({ type: "cat", id: c.id }) },
    { key: "del", label: t("ลบหมวดย่อย (ชิ้นข้างในไม่หาย)", "Delete subcategory (pieces stay)"), icon: "trash", danger: true,
      onSelect: () => void libApi.catRemove(c).then(() => { if (cat === c.id) setCat(null); toast.undo(t(`ลบหมวด "${c.name}" แล้ว`, `Deleted "${nm(t, c)}"`), () => libApi.catRestore(c).catch(fail)); }).catch(fail) },
  ] : [];
  const chip = (on: boolean) => `h-7 shrink-0 rounded-full border px-2.5 text-[11.5px] ${on ? "border-[var(--ui-info-text)] bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-text-2)]"}`;
  const editingCat = edit?.type === "cat" ? lib.cats.find((c) => c.id === edit.id) : null;
  const editingItem = edit?.type === "item" ? lib.items.find((c) => c.id === edit.id) : null;

  return (
    <div className="space-y-1.5 border-b border-[var(--ui-border-soft)] pb-2.5">
      <div className="flex items-center justify-between text-[11.5px] text-[var(--ui-text-3)]">
        <span><Icon name="books" /> {t("คลังของแต่ง", "Element library")}{lib.loaded && ` · ${items.length}`}</span>
        {kinds.length > 1 && (
          <span className="flex gap-1">{[null, ...kinds].map((k) => <button key={k ?? "all"} className={chip(kindF === k)} onClick={() => { setKindF(k); setCat(null); }}>{k ? t(...libKindLabel(k)) : t("ทั้งหมด", "All")}</button>)}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        <button className={chip(cat === null)} onClick={() => setCat(null)}>{t("ทั้งหมด", "All")}</button>
        {cats.map((c) => <button key={c.id} {...menu.bind(() => catMenu(c), { title: nm(t, c) })} className={chip(cat === c.id)} onClick={() => setCat(c.id)}>{nm(t, c)}</button>)}
        {canEdit && <button className={chip(false)} onClick={() => setAdding(true)} title={t("เพิ่มหมวดย่อย", "Add subcategory")} aria-label={t("เพิ่มหมวดย่อย", "Add subcategory")}><Icon name="plus" /></button>}
      </div>
      {adding && <NameEditor name="" nameEn={null} onCancel={() => setAdding(false)}
        onSave={(n, en) => void libApi.catCreate(kindF ?? kinds[0], n, en).then((c) => { setAdding(false); setCat(c.id); }).catch(fail)} />}
      {editingCat && <NameEditor name={editingCat.name} nameEn={editingCat.name_en} onCancel={() => setEdit(null)}
        onSave={(n, en) => void libApi.catUpdate(editingCat.id, { name: n, name_en: en }).then(() => setEdit(null)).catch(fail)} />}
      {editingItem && <NameEditor name={editingItem.name} nameEn={editingItem.name_en} onCancel={() => setEdit(null)}
        onSave={(n, en) => void libApi.update(editingItem.id, { name: n, name_en: en }).then(() => setEdit(null)).catch(fail)} />}
      {!lib.loaded ? <div className="text-[11.5px] text-[var(--ui-muted)]">{t("กำลังโหลด…", "Loading…")}</div>
        : lib.error ? <div className="text-[11.5px] text-[var(--ui-danger-text)]">{lib.error} <button className="underline" onClick={() => void load(true)}>{t("ลองใหม่", "Retry")}</button></div>
        : !items.length ? <div className="text-[11.5px] text-[var(--ui-muted)]">{t("ยังไม่มีชิ้นในหมวดนี้ — วาดหรือแยกชิ้นในแท็บ \"สร้าง\" แล้วกดบันทึกเข้าคลัง", "Nothing here yet — make one in the Create tab and save it to the library")}</div>
        : <LibGrid items={items} starred={starred} onPick={(it) => onAdd(libToElement(it))} onStar={star} bind={(it) => menu.bind(() => itemMenu(it), { title: nm(t, it) })} compact={compact} canEdit={canEdit} />}
      {menu.element}
    </div>
  );
}

function LibGrid({ items, starred, onPick, onStar, bind, compact, canEdit }: {
  items: LibItem[]; starred: string[]; onPick: (it: LibItem) => void; onStar: (id: string) => void;
  bind: (it: LibItem) => HTMLAttributes<HTMLDivElement>; compact: boolean; canEdit: boolean;
}) {
  const t = useT();
  return (
    <div className={`grid gap-1.5 ${compact ? "grid-cols-4" : "grid-cols-3"}`}>
      {items.map((it) => (
        <div key={it.id} className="group relative" {...bind(it)}>
          <button disabled={!canEdit} onClick={() => onPick(it)} title={nm(t, it)}
            className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-[var(--ui-border-soft)] bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:12px_12px] p-1 hover:border-[var(--ui-accent)] disabled:opacity-60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r2ImageUrl(it.image_key, 160) ?? ""} alt={nm(t, it)} loading="lazy" className="max-h-full max-w-full object-contain" />
          </button>
          <button onClick={() => onStar(it.id)} aria-label={t("ติดดาว", "Star")} aria-pressed={starred.includes(it.id)}
            className={`absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white/85 text-[11px] ${starred.includes(it.id) ? "text-amber-500" : "text-[var(--ui-muted)] opacity-0 group-hover:opacity-100"}`}>
            <Icon name="star" />
          </button>
          {it.scope === "me" && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/55 px-1 text-[9.5px] text-white">{t("ของฉัน", "Mine")}</span>}
          <div className="truncate text-center text-[10.5px] text-[var(--ui-text-2)]">{nm(t, it)}</div>
        </div>
      ))}
    </div>
  );
}

/** ผลค้นจากคลัง (ช่องค้นของแต่งเดิม) */
export function LibrarySearch({ q, canEdit, onAdd }: { q: string; canEdit: boolean; onAdd: (el: Omit<PromoElement, "id">) => void }) {
  const t = useT();
  const lib = useElementLibrary();
  const [starred, setStarred] = useStarred();
  const found = useMemo(() => sortLib(searchLib(lib.items, lib.cats, q), starred).slice(0, 30), [lib, q, starred]);
  if (!found.length) return null;
  return (
    <div className="space-y-1">
      <div className="text-[11.5px] text-[var(--ui-text-3)]"><Icon name="books" /> {t("จากคลังของแต่ง", "From the library")}</div>
      <LibGrid items={found} starred={starred} onPick={(it) => onAdd(libToElement(it))} canEdit={canEdit} compact={false}
        onStar={(id) => setStarred(starred.includes(id) ? starred.filter((x) => x !== id) : [id, ...starred])} bind={() => ({})} />
    </div>
  );
}

/* ───────── แถบบันทึก (แท็บสร้าง) ───────── */
export type SaveTarget = { kind: LibKind; catId: string | null; scope: LibScope };
export type SaveMode = "place" | "save" | "both";
export function SaveActions({ defaultKind, count = 1, busy, disabled, onRun, overwrite }: {
  defaultKind: LibKind; count?: number; busy: boolean; disabled?: boolean;
  onRun: (mode: SaveMode, target: SaveTarget) => void;
  /** ชิ้นนี้มาจากคลัง (แก้ต่อด้วย Claude) → มีปุ่ม "บันทึกทับของเดิม" */
  overwrite?: { name: string; onRun: (target: SaveTarget) => void } | null;
}) {
  const t = useT();
  const toast = useToast();
  const lib = useElementLibrary();
  const [kind, setKind] = useState<LibKind>(defaultKind);
  const [catId, setCatId] = useState<string | null>(null);
  const [me, setMe] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => { setKind(defaultKind); setCatId(null); }, [defaultKind]);
  const cats = lib.cats.filter((c) => c.kind === kind);
  const target: SaveTarget = { kind, catId, scope: me ? "me" : "team" };
  const sel = "h-7 min-w-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1 text-[12px]";
  const n = count > 1 ? ` ${count}` : "";
  return (
    <div className="space-y-1.5 rounded-lg border border-[var(--ui-border-soft)] bg-[var(--ui-page)] p-2">
      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
        <span>{t("บันทึกเข้า", "Save to")}</span>
        <select value={kind} onChange={(e) => { setKind(e.target.value as LibKind); setCatId(null); }} className={sel} aria-label={t("หมวด", "Category")}>
          {SVG_ART_KINDS.map((k) => <option key={k.key} value={k.key}>{t(k.th, k.en)}</option>)}
        </select>
        <select value={catId ?? ""} onChange={(e) => { if (e.target.value === "+") { setAdding(true); return; } setCatId(e.target.value || null); }} className={sel + " max-w-[9rem]"} aria-label={t("หมวดย่อย", "Subcategory")}>
          <option value="">{t("ไม่มีหมวดย่อย", "No subcategory")}</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{nm(t, c)}</option>)}
          <option value="+">{t("＋ หมวดย่อยใหม่…", "＋ New subcategory…")}</option>
        </select>
        <label className="flex items-center gap-1"><input type="checkbox" checked={me} onChange={(e) => setMe(e.target.checked)} /> {t("เฉพาะฉัน", "Only me")}</label>
      </div>
      {adding && <NameEditor name="" nameEn={null} onCancel={() => setAdding(false)}
        onSave={(a, b) => void libApi.catCreate(kind, a, b).then((c) => { setCatId(c.id); setAdding(false); }).catch((e) => toast.error(e instanceof Error ? e.message : String(e)))} />}
      <div className="grid grid-cols-3 gap-1">
        {([["place", "plus", t("ใส่ลงฉาก", "Add to scene")], ["save", "device-floppy", t("บันทึกเข้าคลัง", "Save")], ["both", "check", t("ทั้งสองอย่าง", "Both")]] as const).map(([m, ic, label]) => (
          <button key={m} disabled={busy || disabled} onClick={() => onRun(m, target)}
            className={`flex h-8 items-center justify-center gap-1 rounded-md text-[12px] disabled:opacity-50 ${m === "both" ? "bg-[var(--ui-accent)] font-medium text-white" : "border border-[var(--ui-border)] bg-[var(--ui-panel)]"}`}>
            <Icon name={busy ? "refresh" : ic} className={busy ? "animate-spin" : ""} /> {label}{m !== "save" ? "" : n}
          </button>
        ))}
      </div>
      {overwrite && (
        <button disabled={busy || disabled} onClick={() => overwrite.onRun(target)} className="h-7 w-full rounded-md border border-dashed border-[var(--ui-border)] text-[11.5px] text-[var(--ui-text-2)] disabled:opacity-50">
          <Icon name="refresh" /> {t(`บันทึกทับ "${overwrite.name}" ในคลัง`, `Replace "${overwrite.name}" in the library`)}
        </button>
      )}
    </div>
  );
}
