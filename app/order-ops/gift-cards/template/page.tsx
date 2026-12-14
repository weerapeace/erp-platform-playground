"use client";

// ============================================================
// 💌 ออกแบบแม่แบบการ์ด — /order-ops/gift-cards/template?id=<แม่แบบ> (ไม่ส่ง id = แม่แบบใหม่ · ?new=fold-side|fold-top = การ์ดพับ A6)
// ?id=builtin:xxx = แก้แม่แบบในตัว → บันทึกเป็นฉบับแก้ (replaces_builtin) · กลุ่มแม่แบบ (ข้อ 2) · การ์ดพับ = CardDesignerAny (ด้านนอก/ด้านใน)
// ตัวออกแบบลากวาง (ของกลาง CardDesigner) · ตั้งชื่อ · ผูกแบรนด์ · ตั้งเป็นแม่แบบหลัก (ต่อแบรนด์ / ทั่วไป)
// ชิ้นข้อความที่ตั้ง "ใช้เป็นช่อง ข้อความหลัก/ถึง/จาก" = ช่องที่พนักงานแก้ได้ตอนเขียนการ์ด (แบบ A)
// สิทธิ์ order_ops.manage · API /api/order-gift-cards (template_save) · ลบ = ถังขยะในแท็บแม่แบบ
// ============================================================

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { AccessDenied, useAuth, usePermission } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { SaveBar } from "@/components/save-bar";
import { BrandSelect, type BrandSelectOption } from "@/components/brand-select";
import { SearchableSelect } from "@/components/searchable-select";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { Icon } from "@/components/icon";
import { CardDesignerAny, type UploadedFont } from "@/components/card-designer";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { builtinTemplates, hasRole, isBuiltinId, isFolded, isSpecialTemplate, newFoldedDoc, type CardDoc } from "@/lib/gift-card-design";

/** ป๊อป prompt สร้างการ์ดด้วย AI (ขนาด/ทิศพับจากแม่แบบนี้) — โหลดตอนกดเท่านั้น */
const CardAiPromptDialog = dynamic(() => import("@/components/card-designer/ai-prompt-dialog").then((m) => m.CardAiPromptDialog), { ssr: false });

async function gcJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong. Please try again."));
  return j;
}

export default function GiftCardTemplatePage() {
  const t = useT();
  const { permsReady } = useAuth();
  const canManage = usePermission("order_ops.manage");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 pb-24 pt-3 sm:px-4">
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking permissions…")} />
          : !canManage ? <AccessDenied message={t("ออกแบบแม่แบบการ์ดต้องมีสิทธิ์ order_ops.manage", "Designing card templates requires the order_ops.manage permission")} />
          : <Suspense fallback={<LoadingState />}><Body /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}

function Body() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const rawId = sp.get("id");
  const builtinId = isBuiltinId(rawId) ? rawId : null;   // แก้แม่แบบในตัว → บันทึกครั้งแรก = สร้างฉบับแก้
  const id = builtinId ? null : rawId;
  const newKind = sp.get("new");
  const [doc, setDoc] = useState<CardDoc | null>(null);
  const [name, setName] = useState("");
  const [brandId, setBrandId] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [special, setSpecial] = useState(false);
  const [savedSpecial, setSavedSpecial] = useState<boolean | null>(null);   // ชนิดตอนเปิด — เปลี่ยนระหว่างถูกใช้ = เตือน (สเปก 1.9)
  const [group, setGroup] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const [saved, setSaved] = useState("");
  const [brands, setBrands] = useState<BrandSelectOption[]>([]);
  const [fonts, setFonts] = useState<UploadedFont[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const snap = (d: CardDoc | null, n: string, b: string, def: boolean, g = "", sp2 = false) => JSON.stringify([d, n, b, def, g, sp2]);
  const load = useCallback(async () => {
    setErr(null);
    try {
      const [tplRes, f, b, all] = await Promise.all([
        rawId ? gcJson<{ template: { name: string; brand_id: string | null; doc: CardDoc; is_default: boolean; is_special?: boolean | null; group?: string | null } }>(`/api/order-gift-cards?template=${encodeURIComponent(rawId)}`) : Promise.resolve(null),
        gcJson<{ fonts: UploadedFont[] }>("/api/order-gift-cards?view=fonts"),
        apiFetch("/api/brands").then((r) => r.json()).catch(() => ({ data: [] })),
        gcJson<{ templates: { group?: string | null }[] }>("/api/order-gift-cards?view=templates").catch(() => ({ templates: [] })),
      ]);
      setGroups([...new Set(all.templates.map((x) => (x.group ?? "").trim()).filter(Boolean))]);
      setFonts(f.fonts);
      setBrands(((b.data ?? []) as { id: string; name: string; is_customer_job?: boolean }[]).filter((x) => !x.is_customer_job).map((x) => ({ id: x.id, name: x.name })));
      const d = tplRes?.template.doc ?? (newKind === "fold-side" ? newFoldedDoc("side") : newKind === "fold-top" ? newFoldedDoc("top") : builtinTemplates()[0].doc);
      const n = tplRes?.template.name ?? "", br = tplRes?.template.brand_id ?? "", def = tplRes?.template.is_default ?? false, g = tplRes?.template.group ?? sp.get("group") ?? "";
      const spc = isSpecialTemplate({ is_special: tplRes?.template.is_special ?? null, doc: d });
      setDoc(d); setName(n); setBrandId(br); setIsDefault(def); setGroup(g); setSpecial(spc); setSavedSpecial(rawId ? spc : null);
      setSaved(rawId ? snap(d, n, br, def, g, spc) : "");
    } catch (e) { setErr((e as Error).message); }
  }, [rawId, newKind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const dirty = !!doc && snap(doc, name, brandId, isDefault, group, special) !== saved;
  const save = async () => {
    if (!doc) return;
    if (!name.trim()) { toast.error(t("ตั้งชื่อแม่แบบก่อน", "Please name the template first")); return; }
    // เปลี่ยนชนิด (ธรรมดา ↔ พิเศษ) ทั้งที่มีการ์ดใช้แม่แบบนี้อยู่ → เตือนก่อน (ประวัติบันทึกการเปลี่ยนให้เอง)
    if (rawId && savedSpecial !== null && special !== savedSpecial) {
      let cards = 0;
      try { cards = (await gcJson<{ cards: number }>(`/api/order-gift-cards?view=template_usage&ids=${encodeURIComponent(rawId)}`)).cards; } catch { /* นับไม่ได้ = ไม่เตือน */ }
      if (cards > 0 && !(await askConfirm({
        title: t(`เปลี่ยนเป็น${special ? "การ์ดพิเศษ" : "การ์ดธรรมดา"}?`, `Change to ${special ? "special card" : "standard card"}?`),
        message: t(
          `แม่แบบนี้ใช้กับการ์ดไปแล้ว ${cards.toLocaleString("th-TH")} ใบ — การ์ดเก่าไม่เปลี่ยน แต่ต่อไปคำสั่ง "${special ? "การ์ดธรรมดา" : "การ์ดพิเศษ"}" จะเลือกแม่แบบนี้ไม่ได้`,
          `This template is already used on ${cards.toLocaleString("en-GB")} cards — existing cards won't change, but the "${special ? "Standard card" : "Special card"}" instruction will no longer be able to pick this template`,
        ),
        confirmText: t("เปลี่ยนชนิด", "Change type"),
      }))) return;
    }
    setSaving(true);
    try {
      const j = await gcJson<{ id: string }>("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "template_save", id, name, brand_id: brandId || null, doc, is_default: isDefault, is_special: special, group_name: group || null, replaces_builtin: builtinId }) });
      toast.success(builtinId ? t("บันทึกฉบับแก้แล้ว — แม่แบบในตัวเดิมกด \"คืนค่าเดิม\" ในหน้าตั้งค่าได้", "Edited copy saved — to get the original built-in template back, press \"Restore original\" on the settings page") : t("บันทึกแม่แบบแล้ว", "Template saved"));
      setSaved(snap(doc, name, brandId, isDefault, group, special)); setSavedSpecial(special);
      if (!id) router.replace(`/order-ops/gift-cards/template?id=${j.id}`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!doc) return <LoadingState />;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href="/order-ops/instructions?s=settings" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" aria-label={t("กลับ", "Back")}><Icon value="i:arrow-left" /></Link>
        <h1 className="text-lg font-bold text-slate-900">{builtinId ? t("แก้แม่แบบในตัว", "Edit built-in template") : id ? t("แก้แม่แบบการ์ด", "Edit card template") : isFolded(doc) ? t("ออกแบบการ์ดพับ A6 ใหม่", "Design new A6 folded card") : t("ออกแบบแม่แบบใหม่", "Design new template")}</h1>
        {builtinId && <span className="rounded bg-sky-50 px-2 py-0.5 text-[12px] text-sky-700">{t("บันทึกแล้วใช้ฉบับนี้แทนของเดิม · คืนค่าเดิมได้", "Once saved, this copy replaces the original · you can restore the original")}</span>}
        <button type="button" onClick={() => setAiOpen(true)} title={t("คัดลอก prompt ไปสร้างรูปการ์ดใน ChatGPT / Gemini จากรูป reference (ขนาดตามแม่แบบนี้)", "Copy a prompt to make card artwork in ChatGPT / Gemini from a reference image (sized for this template)")}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 text-[13px] text-violet-700 hover:bg-violet-50"><Icon value="i:sparkles" /> {t("Prompt การ์ด AI", "AI card prompt")}</button>
      </div>
      {aiOpen && <CardAiPromptDialog doc={doc} onClose={() => setAiOpen(false)} />}
      <div className="mb-3 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <label className="min-w-[200px] flex-1 text-[12px] text-slate-500">{t("ชื่อแม่แบบ", "Template name")}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("เช่น วันเกิด Louis Montini", "e.g. Birthday Louis Montini")} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-800" />
        </label>
        <div className="min-w-[180px] text-[12px] text-slate-500">{t("กลุ่ม", "Group")}
          {/* ดรอปดาวน์กลาง (เจ้าของสั่ง 2026-12-14): เห็นกลุ่มที่มีทั้งหมด · พิมพ์ชื่อใหม่ → "ใช้กลุ่มนี้" = สร้างกลุ่มใหม่ · ช่องเดิมเป็น datalist ที่โชว์แค่กลุ่มที่ตรงกับคำที่พิมพ์อยู่ */}
          <SearchableSelect value={group} onChange={setGroup} onCreate={(q) => setGroup(q.trim().slice(0, 60))} createLabel={t("ใช้กลุ่มใหม่นี้", "Use this new group")}
            options={[{ value: "", label: t("— ไม่มีกลุ่ม —", "— No group —") }, ...Array.from(new Set([...groups, group].filter(Boolean))).map((g) => ({ value: g, label: g }))]}
            placeholder={t("เลือก หรือพิมพ์กลุ่มใหม่", "Pick or type a new group")} className="mt-0.5 w-full" />
        </div>
        <label className="min-w-[180px] text-[12px] text-slate-500">{t("แบรนด์", "Brand")}
          <BrandSelect brands={brands} value={brandId} onChange={setBrandId} emptyLabel={t("ทุกแบรนด์", "All brands")} className="mt-0.5 h-9 w-full" />
        </label>
        <label className="flex h-9 items-center gap-2 text-sm text-violet-800" title={t("คำสั่ง การ์ดพิเศษ ในป๊อปคำสั่งพิเศษ เห็นเฉพาะแม่แบบที่ติ๊ก · การ์ดธรรมดา เห็นเฉพาะที่ไม่ติ๊ก", "In the special instructions popup, the \"Special card\" instruction only shows ticked templates · \"Standard card\" only shows unticked ones")}><input type="checkbox" checked={special} onChange={(e) => setSpecial(e.target.checked)} /> {t("การ์ดพิเศษ", "Special card")}</label>
        <label className="flex h-9 items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /> {brandId ? t("ใช้เป็นแม่แบบหลักของแบรนด์นี้", "Use as default template for this brand") : t("ใช้เป็นแม่แบบหลัก (ทั่วไป)", "Use as default template (general)")}</label>
      </div>
      {!hasRole(doc, "message") && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
          <Icon value="i:alert-triangle" className="mr-1" /> {t("ยังไม่มีชิ้น \"ข้อความจากลูกค้า\" = แม่แบบนี้เป็น \"ข้อความตายตัว\" · อยากให้ใส่ข้อความลูกค้าได้: กดชิ้นข้อความ › แก้ชิ้น › ปุ่ม \"ข้อความจากลูกค้า\"", "No \"Customer message\" element yet, so this template has fixed text · To allow a customer message: click a text element › Edit element › \"Customer message\" button")}
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <CardDesignerAny value={doc} onChange={setDoc} uploadedFonts={fonts} height={520} />
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} saveLabel={t("บันทึกแม่แบบ", "Save template")} />
    </>
  );
}
