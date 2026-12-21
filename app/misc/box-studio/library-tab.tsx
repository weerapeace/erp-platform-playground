"use client";

/**
 * 📦 Box Studio — แท็บ "คลังแบบ" (รอบ 1 · เจ้าของเลือกแบบ A = แท็บในหน้าเดิม)
 *   การ์ดทุกแบบในคลัง lib/box-templates (ภาพย่อวาดจากสูตรของแบบนั้นจริง) · ค้นหา · แถบหมวด · ยอดฮิต · แบบของบริษัท
 *   "สร้างจากแบบนี้" → ERPModal: ชื่องาน · วัสดุ (ตารางวัสดุ) · ขนาดด้านใน/ด้านนอก/แนวรอยพับ · ภาพย่อสด
 *   แบบของบริษัท (box_company_templates): แก้ชื่อ · ลบเข้าถังขยะ + ย้อนกลับ · กู้คืน · ลบถาวร (พิมพ์ชื่อ) · บันทึกจากตัวแก้แบบ (SaveCompanyTemplateModal)
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { cleanDoc, creaseFromSize, generateParts, round, sizeFromCrease, templateMeta, validateParameters, type BoxDoc, type BoxOptions, type Part } from "@/lib/box-studio";
import { categories, libraryEntries, type LibraryEntry } from "@/lib/box-templates";
import { applyMaterial, materialOf, type BoxMaterial, type CompanyTemplate } from "@/lib/box-library";
import { bsCall, useBoxMaterials, useCompanyTemplates } from "./use-box-studio";

type Card = { key: string; th: string; en: string; hintTh: string; hintEn: string; code: string | null; category: string; popular?: number; icon: string; doc: () => BoxDoc; company?: CompanyTemplate };
const inp = "h-9 w-full rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none";

/** ภาพย่อแบบคลี่ตัวกล่อง (วาดจาก generateParts ของแบบนั้นจริง ไม่ใช่รูปคงที่) */
export function PatternThumb({ doc, h = 96 }: { doc: BoxDoc; h?: number }) {
  const body = useMemo<Part | null>(() => { try { return generateParts(doc).body; } catch { return null; } }, [doc]);
  if (!body) return <div className="rounded-lg bg-slate-50" style={{ height: h }} />;
  const pad = Math.max(body.w, body.h) * 0.04;
  const pts = (ps: [number, number][]) => ps.map((p) => `${round(p[0], 2)},${round(p[1], 2)}`).join(" ");
  return (
    <div className="flex items-center justify-center rounded-lg bg-slate-50 p-1.5" style={{ height: h }}>
      <svg viewBox={`${-pad} ${-pad} ${body.w + 2 * pad} ${body.h + 2 * pad}`} className="h-full w-full" aria-hidden>
        <polygon points={pts(body.outline)} fill="#f6ecdc" stroke="#cf392c" strokeWidth={Math.max(body.w, body.h) / 220} strokeLinejoin="round" />
        {(body.holes ?? []).map((hh, i) => <polygon key={i} points={pts(hh)} fill="#f8fafc" stroke="#cf392c" strokeWidth={Math.max(body.w, body.h) / 260} />)}
        {body.creases.map((c) => <line key={c.id} x1={c.a[0]} y1={c.a[1]} x2={c.b[0]} y2={c.b[1]} stroke="#1164bb" strokeWidth={Math.max(body.w, body.h) / 320} strokeDasharray={`${Math.max(body.w, body.h) / 90} ${Math.max(body.w, body.h) / 180}`} />)}
      </svg>
    </div>
  );
}

export function LibraryTab({ canEdit, onCreated, stamp }: { canEdit: boolean; onCreated: (id: string) => void; stamp: number }) {
  const t = useT();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("popular");
  const [lstamp, setLstamp] = useState(0);
  const company = useCompanyTemplates(stamp + lstamp);
  const [create, setCreate] = useState<Card | null>(null);
  const [edit, setEdit] = useState<CompanyTemplate | null>(null);
  const [hardDel, setHardDel] = useState<CompanyTemplate | null>(null);
  const refresh = () => setLstamp((s) => s + 1);

  const builtIn = useMemo<Card[]>(() => libraryEntries().map((e: LibraryEntry) => ({ ...e })), []);
  const companyCards = useMemo<Card[]>(() => company.active.map((c) => {
    const m = templateMeta(c.template_id);
    return { key: `co:${c.id}`, th: c.name, en: c.name_en || c.name, hintTh: c.note || m.th, hintEn: c.note || m.en, code: m.fefco, category: "company", icon: m.icon, company: c,
      doc: () => { const r = cleanDoc(c.doc); return r.ok ? r.doc : c.doc; } };
  }), [company.active]);
  const cats = categories().sort((a, b) => a.order - b.order);
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const shown = useMemo(() => {
    const all = cat === "company" || cat === "trash" ? companyCards : [...builtIn, ...(cat === "all" ? companyCards : [])];
    let list = all;
    if (q.trim()) {
      const n = norm(q);
      list = [...builtIn, ...companyCards].filter((c) => [c.th, c.en, c.hintTh, c.hintEn, c.code ?? ""].some((s) => norm(s).includes(n)));
    } else if (cat === "popular") list = builtIn.filter((c) => c.popular != null).sort((a, b) => (a.popular ?? 99) - (b.popular ?? 99));
    else if (cat !== "all" && cat !== "company") list = all.filter((c) => c.category === cat);
    return list;
  }, [builtIn, companyCards, cat, q]);

  const archive = async (c: CompanyTemplate) => {
    const r = await bsCall(`/api/box-studio/company-templates/${c.id}`, "DELETE");
    if (r.error) { toast.error(r.error); return; }
    refresh();
    toast.undo(t(`ย้ายแบบ "${c.name}" เข้าถังขยะแล้ว`, `Moved "${c.name}" to trash`), async () => {
      const u = await bsCall(`/api/box-studio/company-templates/${c.id}`, "PATCH", { is_active: true });
      if (u.error) toast.error(u.error); else refresh();
    });
  };
  const restore = async (c: CompanyTemplate) => {
    const r = await bsCall(`/api/box-studio/company-templates/${c.id}`, "PATCH", { is_active: true });
    if (r.error) { toast.error(r.error); return; }
    toast.success(t(`กู้คืนแบบ "${c.name}" แล้ว`, `Restored "${c.name}"`)); refresh();
  };
  const destroy = async () => {
    if (!hardDel) return;
    const r = await bsCall(`/api/box-studio/company-templates/${hardDel.id}?hard=1`, "DELETE");
    setHardDel(null);
    if (r.error) { toast.error(r.error); return; }
    toast.success(t("ลบแบบถาวรแล้ว", "Template deleted permanently")); refresh();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <span className="pointer-events-none absolute left-2 top-2 text-slate-400"><Icon value="i:search" /></span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาแบบกล่อง เช่น ไปรษณีย์ · 0201 · ฝาครอบ", "Search box styles, e.g. mailer · 0201 · lid")} className={`${inp} pl-8`} />
        </div>
        <a href="/misc/box-studio/materials" className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:stack-2" />{t("ตารางวัสดุ", "Materials")}</a>
      </div>
      {!q.trim() && <ScrollTabs activeKey={cat} onChange={setCat} items={[
        { key: "popular", label: t("ยอดฮิต", "Popular"), icon: "star" },
        { key: "all", label: t("ทั้งหมด", "All"), icon: "layout-grid" },
        ...cats.map((c) => ({ key: c.id, label: t(c.th, c.en), count: builtIn.filter((b) => b.category === c.id).length || null, hidden: !builtIn.some((b) => b.category === c.id) })),
        { key: "company", label: t("แบบของบริษัท", "Company templates"), icon: "building", count: company.active.length || null },
        { key: "trash", label: t("ถังขยะแบบ", "Template trash"), icon: "trash", count: company.trash.length || null, hidden: !canEdit || !company.trash.length },
      ]} />}

      {cat === "trash" && !q.trim() ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {company.trash.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="truncate font-medium text-slate-700">{t(c.name, c.name_en || c.name)}</div>
              <div className="mb-2 text-xs text-slate-500">{t(templateMeta(c.template_id).th, templateMeta(c.template_id).en)}</div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => void restore(c)} className="flex-1 rounded-md border border-emerald-200 px-2 py-1.5 text-xs text-emerald-700 hover:bg-emerald-50">{t("กู้คืน", "Restore")}</button>
                <button type="button" onClick={() => setHardDel(c)} className="rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50">{t("ลบถาวร", "Delete forever")}</button>
              </div>
            </div>
          ))}
        </div>
      ) : (cat === "company" && company.loading) ? <LoadingState variant="cards" />
        : (cat === "company" && company.error) ? <ErrorState title={company.error} onRetry={() => void company.reload()} />
        : !shown.length ? (
          cat === "company" && !q.trim()
            ? <EmptyState icon="i:building" title={t("ยังไม่มีแบบของบริษัท", "No company templates yet")} hint={t("เปิดงานที่ใช้ประจำ แล้วกด “บันทึกเป็นแบบบริษัท” — ทุกคนจะเริ่มจากขนาด/วัสดุนั้นได้", "Open a project you reuse and press “Save as company template” — everyone can start from its size and material")} />
            : <EmptyState icon="i:search" title={t("ไม่พบแบบที่ค้นหา", "No matching box styles")} hint={t("ลองคำอื่น หรือดูหมวด “ทั้งหมด”", "Try another word or browse “All”")} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((c) => <LibraryCard key={c.key} c={c} canEdit={canEdit} onCreate={() => setCreate(c)} onEdit={c.company ? () => setEdit(c.company!) : undefined} onDelete={c.company ? () => void archive(c.company!) : undefined} />)}
          </div>
        )}

      {create && <CreateFromTemplateModal card={create} onClose={() => setCreate(null)} onCreated={(id) => { setCreate(null); onCreated(id); }} />}
      {edit && <CompanyTemplateModal mode="edit" initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={() => void destroy()} variant="danger"
        title={t("ลบแบบของบริษัทถาวร", "Delete company template forever")}
        message={t(`ลบแบบ "${hardDel?.name}" ถาวร กู้คืนไม่ได้ (งานที่สร้างจากแบบนี้ไปแล้วไม่หาย) — พิมพ์ชื่อแบบเพื่อยืนยัน`, `Delete "${hardDel?.name}" forever. Projects already made from it stay. Type the name to confirm`)}
        confirmText={t("ลบถาวร", "Delete forever")} requireTyped={hardDel?.name} />
    </div>
  );
}

function LibraryCard({ c, canEdit, onCreate, onEdit, onDelete }: { c: Card; canEdit: boolean; onCreate: () => void; onEdit?: () => void; onDelete?: () => void }) {
  const t = useT();
  const doc = useMemo(() => c.doc(), [c]);
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
      <PatternThumb doc={doc} />
      <div className="mt-2 flex items-center gap-1.5 font-medium text-slate-800"><Icon value={c.icon} /><span className="min-w-0 flex-1 truncate">{t(c.th, c.en)}</span></div>
      <div className="line-clamp-2 min-h-[2.2em] text-[11px] text-slate-500">{t(c.hintTh, c.hintEn)}</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {c.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600" title={t("รหัสแบบกล่องมาตรฐานที่ใกล้เคียง (ไว้คุยกับโรงงาน)", "Closest standard box style code (for talking to the factory)")}>{c.code}</span>}
        {c.company && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">{t("ของบริษัท", "Company")}</span>}
        <span className="rounded bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">{doc.parameters.W}×{doc.parameters.D}×{doc.parameters.H} {t("มม.", "mm")}</span>
      </div>
      <div className="mt-auto flex gap-1.5 pt-2">
        {canEdit && <button type="button" onClick={onCreate} className="flex-1 rounded-md bg-indigo-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">{t("สร้างจากแบบนี้", "Create from this")}</button>}
        {canEdit && onEdit && <button type="button" onClick={onEdit} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50" title={t("แก้ชื่อแบบ", "Edit template")} aria-label={t("แก้ชื่อแบบ", "Edit template")}><Icon value="i:pencil" /></button>}
        {canEdit && onDelete && <button type="button" onClick={onDelete} className="rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50" title={t("ลบ (กู้คืนได้)", "Delete (restorable)")} aria-label={t("ลบ", "Delete")}><Icon value="i:trash" /></button>}
      </div>
    </div>
  );
}

const MODES: [BoxOptions["sizeMode"], string, string][] = [["inner", "ด้านใน", "Inside"], ["outer", "ด้านนอก", "Outside"], ["crease", "แนวรอยพับ", "Crease"]];

/** เลือกวัสดุจากตาราง (ใช้ในป๊อปสร้างงาน + แผงซ้าย) · ว่าง = ไม่เปลี่ยน · พิมพ์ชื่อเองได้ในแผงซ้าย */
export function MaterialSelect({ doc, onChange, disabled, materials }: { doc: BoxDoc; onChange: (d: BoxDoc) => void; disabled?: boolean; materials: BoxMaterial[] }) {
  const t = useT();
  const cur = materialOf(materials, doc.material);
  return (
    <select disabled={disabled} value={cur?.id ?? ""} onChange={(e) => { const m = materials.find((x) => x.id === e.target.value); if (m) onChange(applyMaterial(doc, m)); }} className={inp}>
      <option value="">{cur ? "" : `${doc.material || t("ไม่ระบุ", "Not set")} (${t("ไม่อยู่ในตาราง", "not in the table")})`}</option>
      {materials.map((m) => <option key={m.id} value={m.id}>{t(m.name, m.name_en || m.name)} · {m.thickness} {t("มม.", "mm")}</option>)}
    </select>
  );
}

function CreateFromTemplateModal({ card, onClose, onCreated }: { card: Card; onClose: () => void; onCreated: (id: string) => void }) {
  const t = useT();
  const toast = useToast();
  const mats = useBoxMaterials();
  const [doc, setDoc] = useState<BoxDoc>(() => { const d = card.doc(); return { ...d, options: { ...d.options, sizeMode: "inner" } }; });
  const [name, setName] = useState(""), [owner, setOwner] = useState(""), [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const mode = doc.options.sizeMode;
  const errs = useMemo(() => validateParameters(doc).filter((i) => i.level === "error"), [doc]);
  const blank = useMemo(() => { try { const b = generateParts(doc).body; return [round(b.w, 0), round(b.h, 0)]; } catch { return null; } }, [doc]);
  const setSize = (k: "W" | "D" | "H", v: number) => setDoc((d) => ({ ...d, parameters: { ...d.parameters, [k]: creaseFromSize(d, k, v) } }));
  const submit = async () => {
    if (!name.trim()) { toast.error(t("ตั้งชื่องานก่อน", "Name the project first")); return; }
    if (errs.length) { toast.error(t(errs[0].th, errs[0].en)); return; }
    setSaving(true);
    const r = await bsCall<{ id: string }>("/api/box-studio", "POST", { name, owner_name: owner, note, doc });
    setSaving(false);
    if (r.error || !r.data) { toast.error(r.error ?? t("สร้างงานไม่ได้", "Couldn't create")); return; }
    onCreated(r.data.id);
  };
  return (
    <ERPModal open onClose={onClose} size="md" storageKey="box-studio-create" title={t(`สร้างจากแบบ: ${card.th}`, `Create from: ${card.en}`)} hasUnsavedChanges={!!name.trim()}
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={submit} saving={saving} label={t("สร้างแบบ", "Create")} /></div>}>
      <div className="grid gap-4 md:grid-cols-[1fr_220px]">
        <div className="space-y-3">
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่องาน *", "Project name *")}</span><input autoFocus className={inp} value={name} placeholder={t("เช่น กล่องส่งสินค้า ไซซ์ M", "e.g. Shipping box size M")} onChange={(e) => setName(e.target.value)} /></label>
          <div>
            <div className="mb-1 text-xs text-slate-500">{t("วัสดุ", "Material")}</div>
            {mats.loading ? <div className="h-9 animate-pulse rounded-md bg-slate-100" /> : <MaterialSelect doc={doc} onChange={setDoc} materials={mats.rows} />}
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1 text-xs text-slate-500">
              <span className="mr-1">{t("ขนาดที่กรอก", "Sizes are")}</span>
              {MODES.map(([m, th, en]) => <button key={m} type="button" onClick={() => setDoc((d) => ({ ...d, options: { ...d.options, sizeMode: m } }))}
                className={`rounded-md border px-2 py-0.5 ${mode === m ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>{t(th, en)}</button>)}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(["W", "D", "H"] as const).map((k) => {
                const e = errs.find((i) => i.field === k);
                return <label key={k} className="block text-sm"><span className="text-[11px] text-slate-500">{k === "W" ? t("ยาว (W)", "Length (W)") : k === "D" ? t("กว้าง (D)", "Width (D)") : t("สูง (H)", "Height (H)")}</span>
                  <input type="number" inputMode="decimal" className={`${inp} ${e ? "border-rose-400" : ""}`} value={sizeFromCrease(doc, k)} onChange={(ev) => { const v = Number(ev.target.value); if (Number.isFinite(v)) setSize(k, v); }} />
                  {e && <span className="text-[11px] text-rose-600">{t(e.th, e.en)}</span>}</label>;
              })}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{t(`หน่วย มม. · หนา ${doc.parameters.t} มม.${mode !== "crease" ? " · ระบบแปลงเป็นแนวรอยพับให้เอง" : ""}`, `Millimetres · ${doc.parameters.t} mm board${mode !== "crease" ? " · converted to crease lines for you" : ""}`)}</div>
          </div>
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("เจ้าของงาน", "Owner")}</span><input className={inp} value={owner} onChange={(e) => setOwner(e.target.value)} /></label>
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("โน้ต", "Note")}</span><textarea className={`${inp} h-14 py-1`} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <div className="space-y-1">
          <PatternThumb doc={doc} h={180} />
          <div className="text-center text-[11px] text-slate-500">{blank ? t(`แผ่นคลี่ ${blank[0]} × ${blank[1]} มม.`, `Blank ${blank[0]} × ${blank[1]} mm`) : t("ขนาดนี้สร้างแบบไม่ได้", "Can't build this size")}</div>
        </div>
      </div>
    </ERPModal>
  );
}

/** บันทึก/แก้แบบของบริษัท — mode "new" ส่ง doc ของงานมาด้วย · "edit" แก้ชื่อ/โน้ต */
export function CompanyTemplateModal({ mode, initial, doc, onClose, onSaved }: { mode: "new" | "edit"; initial?: Partial<CompanyTemplate>; doc?: BoxDoc; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? ""), [nameEn, setNameEn] = useState(initial?.name_en ?? ""), [note, setNote] = useState(initial?.note ?? "");
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (!name.trim()) { toast.error(t("ใส่ชื่อแบบก่อน", "Name the template first")); return; }
    setSaving(true);
    const body = { name, name_en: nameEn, note };
    const r = mode === "edit" && initial?.id
      ? await bsCall(`/api/box-studio/company-templates/${initial.id}`, "PATCH", body)
      : await bsCall("/api/box-studio/company-templates", "POST", { ...body, template_id: doc?.templateId, doc: doc ? { ...doc, artwork: undefined } : undefined });
    setSaving(false);
    if (r.error) { toast.error(r.error); return; }
    toast.success(mode === "edit" ? t("แก้แบบของบริษัทแล้ว", "Company template updated") : t("บันทึกเป็นแบบของบริษัทแล้ว — ดูในแท็บคลังแบบ", "Saved as a company template — see the Library tab"));
    onSaved();
  };
  return (
    <ERPModal open onClose={onClose} size="sm" storageKey="box-studio-company-tpl" title={mode === "edit" ? t("แก้แบบของบริษัท", "Edit company template") : t("บันทึกเป็นแบบของบริษัท", "Save as company template")}
      hasUnsavedChanges={name !== (initial?.name ?? "") || nameEn !== (initial?.name_en ?? "") || note !== (initial?.note ?? "")}
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={submit} saving={saving} label={t("บันทึก", "Save")} /></div>}>
      <div className="space-y-3">
        {doc && <><PatternThumb doc={doc} h={120} /><div className="text-[11px] text-slate-500">{t(`เก็บแบบ ขนาด ${doc.parameters.W}×${doc.parameters.D}×${doc.parameters.H} มม. และวัสดุ “${doc.material}” (ไม่รวมลาย) — ทุกคนที่แก้แบบได้ใช้ร่วมกัน`, `Keeps the style, ${doc.parameters.W}×${doc.parameters.D}×${doc.parameters.H} mm and “${doc.material}” (no artwork) — shared with everyone who can edit`)}</div></>}
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่อแบบ *", "Template name *")}</span><input autoFocus className={inp} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("เช่น กล่องส่งของ ไซซ์ M", "e.g. Shipping box M")} /></label>
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่ออังกฤษ", "English name")}</span><input className={inp} value={nameEn ?? ""} onChange={(e) => setNameEn(e.target.value)} /></label>
        <label className="block text-sm"><span className="text-xs text-slate-500">{t("โน้ต (ใช้กับสินค้าอะไร)", "Note (what it's for)")}</span><textarea className={`${inp} h-14 py-1`} value={note ?? ""} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
    </ERPModal>
  );
}
