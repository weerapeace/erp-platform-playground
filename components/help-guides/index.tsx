"use client";
/**
 * Help Guides — คู่มือ "วิธีใช้งาน" ของกลาง (ตั้ง/แก้เองในเว็บ ไม่ต้องแก้โค้ด)
 *   <HelpButton guideKey="drive-link" /> — ปุ่ม "❓ วิธีใช้งาน" เล็ก ๆ วางตรงจุดที่เกี่ยวข้อง
 *   <HelpGuideModal guideKey=… onClose=… /> — ป๊อปอัปอ่านคู่มือ (แอดมินแก้ได้ในตัว)
 *   <HelpGuidesManager /> — หน้าเต็ม จัดการทุกคู่มือ (/master/help-guides)
 */
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useAuth } from "@/components/auth";
import type { HelpGuide } from "@/app/api/help-guides/route";
import { Icon } from "@/components/icon";
import { isLegacyIconValue } from "@/lib/icon-registry";

// ตัวแก้คู่มือ (แอดมิน) ดึงช่องรูป/ช่องไอคอนที่หนัก ~150KB — ไฟล์นี้อยู่ในเปลือกหน้าทุกหน้า (ค้นหารวม) → โหลดตอนกด "แก้คู่มือ" เท่านั้น
const GuideEditor = dynamic(() => import("./guide-editor").then((m) => m.GuideEditor), {
  ssr: false,
  loading: () => <p className="text-[13px] text-slate-400 py-8 text-center">{tr("กำลังโหลด…", "Loading…")}</p>,
});
const imgUrl = (k?: string | null) => (k ? `/api/r2-image?key=${encodeURIComponent(k)}` : null);

// ── อ่านคู่มือ (read-only) — การ์ดทีละขั้น คอลัมน์กลางจอ (อ่านง่ายแม้ป๊อปอัปเปิดเต็มจอ) ──
/** เนื้อหาขั้นตอน: แยกบรรทัดที่คั่นด้วย " · " เป็นหัวข้อย่อย (bullet) ให้กวาดตาง่าย · บรรทัดเดียวไม่มีตัวคั่น = ย่อหน้าธรรมดา */
function StepBody({ text }: { text: string }) {
  const parts = text.split(/\s·\s/).map((t) => t.trim()).filter(Boolean);
  if (parts.length <= 1) return <p className="text-[14px] leading-relaxed text-slate-600 whitespace-pre-wrap">{text}</p>;
  return (
    <ul className="space-y-1.5">
      {parts.map((p, i) => (
        <li key={i} className="flex gap-2 text-[14px] leading-relaxed text-slate-600">
          <span className="shrink-0 mt-[9px] w-1.5 h-1.5 rounded-full bg-indigo-300" />
          <span className="min-w-0 whitespace-pre-wrap">{p}</span>
        </li>
      ))}
    </ul>
  );
}

const isInternalLink = (u: string) => u.startsWith("/");

export function GuideReader({ guide }: { guide: HelpGuide }) {
  const t = useT();
  if (!guide.steps.length) return <p className="text-[13px] text-slate-400 py-6 text-center">{t("คู่มือนี้ยังไม่มีขั้นตอน", "This guide has no steps yet")}</p>;
  const total = guide.steps.length;
  return (
    <div className="mx-auto w-full max-w-2xl">
      {guide.description && (
        <div className="mb-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 px-4 py-3 text-[14px] leading-relaxed text-indigo-900">
          {guide.description}
        </div>
      )}
      <p className="mb-2 text-[12px] text-slate-400">{t(`${total} ขั้นตอน · ทำตามลำดับจากบนลงล่าง`, `${total} steps · follow them from top to bottom`)}</p>
      <ol className="relative space-y-3">
        {guide.steps.map((s, i) => (
          <li key={s.id} className="relative rounded-2xl border border-slate-200 bg-white shadow-sm px-4 py-4 sm:px-5">
            <div className="flex gap-3.5">
              <span className="shrink-0 w-9 h-9 rounded-full bg-indigo-600 text-white text-[15px] font-bold flex items-center justify-center shadow-sm">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-slate-900 leading-snug">{s.title}</p>
                {s.body && <div className="mt-1.5"><StepBody text={s.body} /></div>}
                {imgUrl(s.image_r2_key) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgUrl(s.image_r2_key)!} alt="" className="mt-3 max-w-full rounded-xl border border-slate-200" />
                )}
                {s.link_url && (
                  // ลิงก์ในระบบ (ขึ้นต้น /) เปิดแท็บเดิม · ลิงก์นอก เปิดแท็บใหม่
                  <a href={s.link_url} {...(isInternalLink(s.link_url) ? {} : { target: "_blank", rel: "noreferrer" })}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[13px] font-medium text-indigo-700 hover:bg-indigo-100">
                    {isInternalLink(s.link_url) ? t("ไปหน้านี้", "Go to page") : t("เปิดลิงก์", "Open link")} <span aria-hidden>→</span>
                  </a>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-center text-[12px] text-slate-400">{t("จบคู่มือ · ถ้าขั้นไหนไม่ตรงกับหน้าจอจริง แจ้งแอดมินแก้ได้ที่ปุ่ม ✏️ แก้คู่มือ", "End of guide · if a step doesn't match the real screen, ask an admin to fix it with ✏️ Edit guide")}</p>
    </div>
  );
}

// ── ป๊อปอัปคู่มือ (เปิดจากปุ่ม ❓) ──
export function HelpGuideModal({ guideKey, guideId, onClose }: { guideKey?: string; guideId?: string; onClose: () => void }) {
  const t = useT();
  const { can } = useAuth();
  const canEdit = can("assets.manage" as Parameters<typeof can>[0]);
  const [guide, setGuide] = useState<HelpGuide | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const j = await (await apiFetch(`/api/help-guides${guideKey ? `?key=${encodeURIComponent(guideKey)}` : ""}`)).json();
      const list = (j.data ?? []) as HelpGuide[];
      setGuide(guideId ? list.find((g) => g.id === guideId) ?? null : list[0] ?? null);
    } catch { setGuide(null); }
    finally { setLoading(false); }
  }, [guideKey, guideId]);
  useEffect(() => { void load(); }, [load]);

  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="help-guide"
      title={guide ? `${guide.icon ? (isLegacyIconValue(guide.icon) ? `${guide.icon} ` : "") : "📖 "}${guide.title}` : t("📖 วิธีใช้งาน", "📖 How to use")}
      description={editing ? guide?.description ?? undefined : undefined}
      footer={
        <div className="flex items-center justify-between w-full">
          {canEdit && guide && !editing ? <button onClick={() => setEditing(true)} className="text-[12px] text-indigo-600 hover:underline">✏️ {t("แก้คู่มือ", "Edit guide")}</button> : <span />}
          <button onClick={onClose} className="h-9 px-5 text-sm font-medium bg-slate-800 text-white rounded-lg hover:bg-slate-700">{t("ปิดคู่มือ", "Close guide")}</button>
        </div>
      }>
      {loading ? <p className="text-[13px] text-slate-400 py-8 text-center">{t("กำลังโหลด…", "Loading…")}</p>
        : !guide ? <p className="text-[13px] text-slate-400 py-8 text-center">{t("ยังไม่มีคู่มือเรื่องนี้", "No guide on this topic yet")}</p>
        : editing ? <GuideEditor guide={guide} onSaved={() => { setEditing(false); void load(); }} onCancel={() => setEditing(false)} />
        : <GuideReader guide={guide} />}
    </ERPModal>
  );
}

// ── คู่มือแบบ "ฝังในที่อื่น" (เช่นเป็นแท็บใน HelpTabsButton) — อ่าน + แอดมินแก้/สร้างได้ในตัว ──
// ใช้: <HelpGuideInline guideKey="asset-flow" newTitle="Flow รูปและงาน" newIcon="🔀" />
export function HelpGuideInline({ guideKey, newTitle, newIcon, newDescription }: {
  guideKey: string;
  newTitle?: string;        // ชื่อที่จะใช้ตอนกด "สร้างคู่มือ" (ถ้ายังไม่มี)
  newIcon?: string;
  newDescription?: string;
}) {
  const t = useT();
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can("assets.manage" as Parameters<typeof can>[0]);
  const [guide, setGuide] = useState<HelpGuide | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const j = await (await apiFetch(`/api/help-guides?key=${encodeURIComponent(guideKey)}`)).json();
      setGuide(((j.data ?? []) as HelpGuide[])[0] ?? null);
    } catch { setGuide(null); } finally { setLoading(false); }
  }, [guideKey]);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setCreating(true);
    try {
      const j = await (await apiFetch("/api/help-guides", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guide_key: guideKey, title: newTitle || guideKey, icon: newIcon ?? "", description: newDescription ?? "" }) })).json();
      if (j.error) throw new Error(j.error);
      await load(); setEditing(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("สร้างคู่มือไม่สำเร็จ", "Couldn't create the guide")); } finally { setCreating(false); }
  };

  if (loading) return <p className="text-[13px] text-slate-400 py-6 text-center">{t("กำลังโหลด…", "Loading…")}</p>;
  if (!guide) return (
    <div className="py-6 text-center">
      <p className="text-[13px] text-slate-400">{t("ยังไม่มีเนื้อหาส่วนนี้", "No content here yet")}</p>
      {canEdit && <button type="button" disabled={creating} onClick={create} className="mt-2 h-8 px-3 text-[12px] font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50">＋ {t("สร้างคู่มือนี้", "Create this guide")}</button>}
    </div>
  );
  return (
    <div>
      {editing
        ? <GuideEditor guide={guide} onSaved={() => { setEditing(false); void load(); }} onCancel={() => setEditing(false)} />
        : (<>
            <GuideReader guide={guide} />
            {canEdit && <button type="button" onClick={() => setEditing(true)} className="mt-3 text-[12px] text-indigo-600 hover:underline">✏️ {t("แก้เนื้อหาส่วนนี้", "Edit this section")}</button>}
          </>)}
    </div>
  );
}

// ── ปุ่มเล็ก "❓ วิธีใช้งาน" (วางตรงจุดที่เกี่ยวข้อง) ──
export function HelpButton({ guideKey, label = tr("วิธีใช้งาน", "How to use"), className }: { guideKey: string; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={className ?? "inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline"}>❓ {label}</button>
      {open && <HelpGuideModal guideKey={guideKey} onClose={() => setOpen(false)} />}
    </>
  );
}

// ── หน้าเต็ม: จัดการทุกคู่มือ ──
export function HelpGuidesManager() {
  const t = useT();
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can("assets.manage" as Parameters<typeof can>[0]);
  const [guides, setGuides] = useState<HelpGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");

  // เปิดคู่มือตาม ?guide=<id> (มาจาก Global Search) — อ่านจาก URL ตอน mount (ไม่ใช้ useSearchParams กัน Suspense ในเชลล์)
  useEffect(() => {
    try {
      const g = new URLSearchParams(window.location.search).get("guide");
      if (g) setOpenId(g);
    } catch { /* ignore */ }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try { setGuides(((await (await apiFetch("/api/help-guides")).json()).data ?? []) as HelpGuide[]); } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    const t = newTitle.trim(); if (!t) return;
    try {
      const res = await apiFetch("/api/help-guides", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: t }) });
      const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error || tr("สร้างไม่สำเร็จ", "Couldn't create"));
      setNewTitle(""); toast.success(tr("สร้างคู่มือแล้ว", "Guide created")); await load(); setEditId(j.data.id as string);
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("สร้างไม่สำเร็จ", "Couldn't create")); }
  };
  const doDelete = async () => {
    const id = delId; if (!id) return; setDelId(null);
    try { await apiFetch(`/api/help-guides/${id}`, { method: "DELETE" }); toast.success(t("ลบคู่มือแล้ว", "Guide deleted")); await load(); }
    catch { toast.error(t("ลบไม่สำเร็จ", "Couldn't delete")); }
  };

  const editGuide = guides.find((g) => g.id === editId) ?? null;

  return (
    <div className="max-w-3xl mx-auto px-5 py-5">
      <h1 className="text-lg font-bold text-slate-800 mb-1">📖 {t("วิธีใช้งาน", "How to use")}</h1>
      <p className="text-[13px] text-slate-500 mb-4">{t("คู่มือการใช้ระบบ — เพิ่ม/แก้ขั้นตอน + รูปประกอบเองได้", "System guides — add/edit steps and images yourself")}</p>

      {canEdit && (
        <div className="flex gap-2 mb-4">
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void create(); }}
            placeholder={t("+ ชื่อคู่มือใหม่ เช่น วิธีเพิ่มงานพิมพ์", "+ New guide name, e.g. How to add a print job")} className="flex-1 h-9 px-3 text-[13px] border border-slate-200 rounded-lg" />
          <button onClick={create} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{t("สร้างคู่มือ", "Create guide")}</button>
        </div>
      )}

      {loading ? <p className="text-[13px] text-slate-400 py-8 text-center">{t("กำลังโหลด…", "Loading…")}</p>
        : guides.length === 0 ? <p className="text-[13px] text-slate-400 py-8 text-center">{t("ยังไม่มีคู่มือ", "No guides yet")}</p>
        : (
          <div className="space-y-2">
            {guides.map((g) => (
              <div key={g.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <span className="text-xl shrink-0 inline-flex"><Icon value={g.icon || "i:book"} /></span>
                <button onClick={() => setOpenId(g.id)} className="flex-1 min-w-0 text-left">
                  <p className="text-[14px] font-medium text-slate-800 truncate">{g.title}</p>
                  <p className="text-[11px] text-slate-400 truncate">{g.description || t(`${g.steps.length} ขั้นตอน`, `${g.steps.length} steps`)}</p>
                </button>
                {canEdit && <>
                  <button onClick={() => setEditId(g.id)} className="text-[12px] text-indigo-600 hover:underline shrink-0">✏️ {t("แก้", "Edit")}</button>
                  <button onClick={() => setDelId(g.id)} className="text-slate-400 hover:text-red-500 shrink-0 text-sm">🗑</button>
                </>}
              </div>
            ))}
          </div>
        )}

      {openId && <HelpGuideModal guideId={openId} onClose={() => setOpenId(null)} />}
      {editGuide && (
        <ERPModal open onClose={() => setEditId(null)} size="lg" title={`✏️ ${t("แก้คู่มือ", "Edit guide")}: ${editGuide.title}`}>
          <GuideEditor guide={editGuide} onSaved={() => { setEditId(null); void load(); }} onCancel={() => setEditId(null)} />
        </ERPModal>
      )}
      {delId && <ConfirmDialog open title={t("ลบคู่มือนี้?", "Delete this guide?")} variant="danger" confirmText={t("ลบ", "Delete")} message={t("คู่มือจะถูกปิดใช้งาน", "The guide will be deactivated")} onConfirm={doDelete} onClose={() => setDelId(null)} />}
    </div>
  );
}
