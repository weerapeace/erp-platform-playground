"use client";

/** 🎀 หน้ารวมตัวละคร + เปิดตัวทำ (?character=<id> | new | new-<ตัวที่มีให้>) · แก้ชื่อ · ทำสำเนา · ถังขยะ (กู้คืน / ลบถาวรพิมพ์ชื่อ) · สิทธิ์ mascot.view / .edit */
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/components/auth";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { MascotModeTabs } from "@/components/mascot-mode-tabs";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { BUILTINS, isBuiltin, MASCOT_EDIT, MASCOT_VIEW, type BuiltinId, type MascotDoc } from "@/lib/mascot/rig";
import { r2ImageUrl } from "@/lib/r2-image";
import { createCharacter, destroyCharacter, duplicateCharacter, fmtWhen, patchCharacter, useCharacters, type Character } from "./store";

const Editor = dynamic(() => import("./editor").then((m) => m.MascotEditor), { ssr: false, loading: () => <LoadingState /> });
const inp = "w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-blue-400 focus:outline-none";
const btn = "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs hover:bg-slate-50";
const thumb = (d: MascotDoc) => (d.builtin ? `/mascot-studio/${d.builtin}-still.webp` : r2ImageUrl(d.src?.pic, 320) ?? "");
const readParam = () => new URLSearchParams(window.location.search).get("character");

export function MascotStudioApp() {
  const t = useT(), { lang } = useLang(), toast = useToast(), { can, permsReady } = useAuth();
  const canView = can(MASCOT_VIEW), canEdit = can(MASCOT_EDIT);
  const { ready, error, reload, active, trash } = useCharacters(permsReady && canView);
  const [tab, setTab] = useState<"all" | "trash">("all"), [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ row: Character; name: string; nameEn: string; note: string } | null>(null), [hardDel, setHardDel] = useState<Character | null>(null);
  const session = useRef({ param: "", key: "", fresh: "" }), dirty = useRef(false), cur = useRef<string | null>(null);
  cur.current = openId;
  useEffect(() => {
    setOpenId(readParam());
    const pop = () => {
      if (dirty.current && !window.confirm(t("งานยังไม่ได้บันทึก ออกเลยไหม", "You have unsaved work. Leave anyway?"))) { const u = new URL(window.location.href); u.searchParams.set("character", cur.current ?? "new"); window.history.pushState({}, "", u.toString()); return; }
      dirty.current = false; setOpenId(readParam());
    };
    window.addEventListener("popstate", pop); return () => window.removeEventListener("popstate", pop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** keep = ตัวใหม่เพิ่งบันทึก: เปลี่ยนแค่ลิงก์ ไม่เปิดหน้าใหม่ (ประวัติย้อนกลับอยู่ครบ) */
  const go = (id: string | null, keep = false) => {
    const u = new URL(window.location.href); if (id) u.searchParams.set("character", id); else u.searchParams.delete("character");
    window.history[keep ? "replaceState" : "pushState"]({}, "", u.toString());
    if (keep) { session.current.param = id ?? ""; session.current.fresh = id ?? ""; } // fresh = เพิ่งบันทึกครั้งแรก รายชื่อยังโหลดไม่ทัน ห้ามปิดหน้าแก้
    setOpenId(id);
  };
  const fail = (e: unknown) => { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่ได้", "Something went wrong")); };

  if (!permsReady) return <div className="p-4"><LoadingState /></div>;
  if (!canView) return <div className="p-4"><EmptyState icon="i:lock" title={t("ยังไม่มีสิทธิ์เปิดหน้าทำตัวละคร", "You can't open Mascot Studio yet")} hint={t("ขอสิทธิ์ ดูตัวละครขยับได้ จากแอดมิน", "Ask an admin for the mascot view permission")} /></div>;
  if (openId) {
    const isNew = openId === "new" || openId.startsWith("new-"), starter = openId.slice(4), row = isNew ? null : active.find((r) => r.id === openId) ?? trash.find((r) => r.id === openId);
    if (session.current.param !== openId) session.current = { param: openId, key: `${openId}:${Date.now()}`, fresh: "" };
    if (!isNew && !row && session.current.fresh !== openId) return !ready ? <LoadingState /> : error ? <ErrorState hint={error} onRetry={() => void reload()} /> : <div className="p-6"><EmptyState title={t("ไม่พบตัวละครนี้", "Character not found")} hint={t("อาจถูกลบถาวรแล้ว", "It may have been deleted forever")} action={{ label: t("กลับหน้ารวม", "Back to characters"), onClick: () => go(null) }} /></div>;
    return <Editor key={session.current.key} row={row ?? null} starter={isNew && isBuiltin(starter) ? starter : null} canEdit={canEdit && !row?.deletedAt} onDirty={(v) => { dirty.current = v; }} onCreated={(id) => go(id, true)} onBack={() => { dirty.current = false; go(null); }} />;
  }

  const saveForm = async () => {
    if (!form) return; if (!form.name.trim()) { toast.error(t("ตั้งชื่อตัวละครก่อน", "Name the character first")); return; }
    const { row } = form;
    try { await patchCharacter(row.id, { name: form.name.trim(), nameEn: form.nameEn.trim(), note: form.note.trim() }); setForm(null); toast.undo(t("แก้ชื่อแล้ว", "Renamed"), () => patchCharacter(row.id, { name: row.name, nameEn: row.nameEn, note: row.note }).then(() => {}, fail)); } catch (e) { fail(e); }
  };
  const copy = async (d: Character) => { try { const c = await duplicateCharacter(d.id, `${d.name} (${t("สำเนา", "copy")})`.slice(0, 80)); toast.undo(t(`ทำสำเนาแล้ว: ${d.name}`, `Duplicated: ${d.name}`), () => patchCharacter(c.id, { trashed: true }).then(() => {}, fail)); } catch (e) { fail(e); } };
  const bin = async (d: Character) => { try { await patchCharacter(d.id, { trashed: true }); toast.undo(t(`ย้าย "${d.name}" เข้าถังขยะแล้ว`, `Moved "${d.name}" to trash`), () => patchCharacter(d.id, { trashed: false }).then(() => {}, fail)); } catch (e) { fail(e); } };
  const restore = async (d: Character) => { try { await patchCharacter(d.id, { trashed: false }); toast.success(t(`กู้คืน "${d.name}" แล้ว`, `Restored "${d.name}"`)); } catch (e) { fail(e); } };
  const destroy = async () => {
    const d = hardDel; if (!d) return;
    try { await destroyCharacter(d.id); setHardDel(null); toast.undo(t("ลบถาวรแล้ว", "Deleted forever"), () => createCharacter(d.id, { name: d.name, nameEn: d.nameEn, note: d.note }, d.doc).then(() => {}, fail)); } catch (e) { fail(e); }
  };
  const rows = tab === "all" ? active : trash;
  const card = "flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white", pic = "h-44 w-full bg-slate-50 object-contain p-2";
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-xl font-semibold"><Icon name="sparkles" />{t("ทำตัวละครขยับได้", "Mascot Studio")}</h1>
          <p className="text-sm text-slate-500">{t("วางภาพตัวละคร แล้วทำให้โบกมือ ขยิบตา ส่ายหัว กระโดด · ส่งไปหน้าร้านหรือเก็บเป็นไฟล์ได้", "Drop a character picture and make it wave, wink, shake its head and jump. Send it to a shop or save a file")}</p>
        </div>
        {canEdit && <button type="button" onClick={() => go("new")} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon name="add" />{t("ตัวละครใหม่", "New character")}</button>}
      </div>
      <MascotModeTabs mode="simple" />
      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "all" | "trash")} items={[{ key: "all", label: t("ตัวละครของเรา", "Our characters"), count: active.length }, { key: "trash", label: t("ถังขยะ", "Trash"), count: trash.length || null }]} />
      {!ready ? <LoadingState variant="cards" /> : error ? <ErrorState title={t("โหลดตัวละครไม่ได้", "Couldn't load characters")} hint={error} onRetry={() => void reload()} /> : !rows.length ? (
        tab === "trash" ? <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} /> : <EmptyState title={t("ยังไม่มีตัวละครที่บันทึกไว้", "No saved characters yet")} hint={t("เริ่มจากภาพของคุณ หรือหยิบตัวที่มีให้ด้านล่าง", "Start with your own picture, or pick a ready-made one below")} onCreate={canEdit ? () => go("new") : undefined} createLabel={t("ตัวละครใหม่", "New character")} />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {rows.map((d) => (
            <div key={d.id} className={card}>
              <button type="button" onClick={() => go(d.id)} className="text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb(d.doc)} alt="" loading="lazy" className={pic} />
                <span className="block px-3 pt-2"><span className="block truncate font-medium">{t(d.name, d.nameEn || d.name)}</span><span className="block text-xs text-slate-500">{fmtWhen(tab === "all" ? d.updatedAt : d.deletedAt, lang)}</span>{d.note && <span className="block truncate text-xs text-slate-400">{d.note}</span>}</span>
              </button>
              {canEdit && <div className="mt-auto flex flex-wrap gap-1 p-3 pt-2">{tab === "all" ? <>
                <button type="button" className={btn} onClick={() => setForm({ row: d, name: d.name, nameEn: d.nameEn, note: d.note })}><Icon name="edit" />{t("แก้ชื่อ", "Rename")}</button>
                <button type="button" className={btn} onClick={() => void copy(d)} title={t("ทำสำเนา", "Duplicate")} aria-label={t("ทำสำเนา", "Duplicate")}><Icon name="copy" /></button>
                <button type="button" className={`${btn} text-red-600`} onClick={() => void bin(d)} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")}><Icon name="trash" /></button>
              </> : <><button type="button" className={btn} onClick={() => void restore(d)}>{t("กู้คืน", "Restore")}</button><button type="button" className={`${btn} text-red-600`} onClick={() => setHardDel(d)}>{t("ลบถาวร", "Delete forever")}</button></>}</div>}
            </div>
          ))}
        </div>
      )}
      {tab === "all" && canEdit && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-700">{t("ตัวละครที่มีให้ พร้อมขยับ", "Ready-made characters")}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {(Object.keys(BUILTINS) as BuiltinId[]).map((id) => (
              <button key={id} type="button" onClick={() => go(`new-${id}`)} className={`${card} text-left hover:border-indigo-300`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/mascot-studio/${id}-still.webp`} alt="" loading="lazy" className={pic} />
                <span className="px-3 pb-3 pt-2"><span className="block text-sm font-medium">{t(BUILTINS[id].th, BUILTINS[id].en)}</span><span className="text-xs text-indigo-600">{t("ใช้ตัวนี้", "Use this one")}</span></span>
              </button>
            ))}
          </div>
        </section>
      )}
      {form && (
        <ERPModal open onClose={() => setForm(null)} size="sm" title={t("แก้ชื่อตัวละคร", "Rename character")} hasUnsavedChanges={form.name !== form.row.name || form.nameEn !== form.row.nameEn || form.note !== form.row.note}
          footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={saveForm} /></div>}>
          <div className="space-y-3 text-sm">
            <label className="block">{t("ชื่อ", "Name")}<input autoFocus maxLength={80} className={inp} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block">{t("ชื่ออังกฤษ (ว่างได้)", "English name (optional)")}<input maxLength={80} className={inp} value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} /></label>
            <label className="block">{t("โน้ต", "Note")}<textarea rows={2} maxLength={1000} className={inp} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          </div>
        </ERPModal>
      )}
      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={destroy} variant="danger" title={t("ลบตัวละครถาวร", "Delete character forever")} requireTyped={hardDel?.name} confirmText={t("ลบถาวร", "Delete forever")}
        message={t(`ลบ "${hardDel?.name}" และประวัติทุกเวอร์ชัน · หน้าร้านที่ใช้ตัวนี้อยู่ยังแสดงได้ตามปกติ · พิมพ์ชื่อเพื่อยืนยัน`, `Delete "${hardDel?.name}" and all its versions. Shops already using it keep working. Type the name to confirm`)} />
    </div>
  );
}
