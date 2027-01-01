"use client";

// ============================================================
// AiProductDetailModal — ป๊อป "✨ ให้ AI คิดรายละเอียดสินค้า" (ของกลาง · 2 ภาษา)
//   AI ดูรูปสินค้า + ข้อมูลที่มีอยู่ → เขียน ชื่อสินค้า / Introduction / Description
//   ทั้งไทยและอังกฤษ แล้วให้ผู้ใช้ t("ติ๊กเลือกทีละช่อง", "Tick each field you want") ว่าจะเอาอันไหน (ไม่ทับทั้งดุ้น)
//   ค่าที่เลือกจะลงในฟอร์มเฉย ๆ — ต้องกดบันทึกเองอีกที
//   ขนาด/น้ำหนัก: เอามาเฉพาะที่ t("มีตัวเลขเขียนอยู่ในรูป", "numbers written in the image") (รูปสเปค/ตารางไซซ์) ห้าม AI กะจากสายตา
//   → แถวขนาดจะไม่ติ๊กให้อัตโนมัติเสมอ ต้องกดยืนยันเอง
// ============================================================

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ERPModal } from "@/components/modal";
import { useAuth, usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { useFormDraft } from "@/components/form/use-form-draft";
import { DRAFT_PREFIX, decodeDraft } from "@/lib/form-draft";
import { parseFits, type FitPick } from "@/lib/product-fits";
import { isPhrase, isSlot, slotText, type SnippetItem } from "@/lib/detail-snippets";
import {
  MANUAL_FIELDS, cleanMaterialRules, fitsFromSize, materialHighlights, highlightChoices, isNegativeAnswer, mergeExtras, normalizeExtras, visibleSlots, missingManual, missingTopics, pickParcelBox, templateFor,
  subActive, subDefaults, subPhrase,
  type FitCatalogRow, type MaterialRule, type ParcelBox, type TopicSub,
} from "@/lib/ai-draft-setup";
import { CreateTagModal, EditTagModal, ImageStrip, MaterialRuleEditor, RuleQuickEditor, TemplatePicker, TopicSubInline, useDraftSetup, type ImageGroupKey, type MatchedRule } from "@/components/ai-product-detail/wizard-parts";
import { apiFetch } from "@/lib/api";
import { AiPriceTag } from "@/components/ai-price-tag";
import { AiModePicker, useAiMode } from "@/components/ai-field-draft/model-mode";
import { AI_MODEL_CHOICES, productDetailCostThb, type ReasoningEffort } from "@/lib/ai-caption-models";
import { ancestorTagsOf, type TagGroupLike } from "@/lib/tag-hierarchy";
import { Spinner } from "@/components/spinner";
import { useTickCatalog } from "@/components/tick-list-field";
import { MaterialQuickPick } from "@/components/material-quick-pick";
import type { MaterialRow } from "@/lib/product-materials";
import { ProductInfoStep, CentralCategoryChoice, initialInfo, type CatSuggest, type ProductInfo } from "@/components/ai-product-detail/product-info-step";
import { DraftEditor, newLine, usableLines, type ColorFix, type DraftDoc } from "@/components/ai-product-detail/draft-editor";
import {
  ANSWER_NO, ANSWER_UNSURE, ANSWER_YES, DESC_MIN_LINES, FALLBACK_POPUP_DEFAULTS, MY_DEFAULTS_KEY, WRITE_STYLES, answerForAi, cleanPopupDefaults, fillFromPhoto, joinLines, normalizeQuestionTypes, readMyPopupDefaults,
  type DraftFieldKey, type PhotoRead, type PopupDefaults, type QuestionType, type SkuColorFix, type WriteStyle,
} from "@/lib/product-detail-draft";
import { Choice } from "@/components/choice";
import { isSimilar } from "@/lib/desc-ai-memory";

/** ช่องข้อความสูงตามเนื้อหา — ผลจาก AI อ่านได้ทั้งก้อน ไม่ต้องเลื่อนในช่อง (เจ้าของขอ 2026-11-25) */
function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea ref={ref} {...props} style={{ ...props.style, overflow: "hidden", resize: "none" }} />;
}

/** ช่องข้อความที่ AI เขียนให้ — เรียงตามที่เห็นในฟอร์ม */
const FIELDS: { key: string; label: string; lang: "th" | "en"; long?: boolean }[] = [
  { key: "name_th",             get label() { return tr("ชื่อสินค้า", "Product name"); }, lang: "th" },
  { key: "introduction",        label: "Introduction",        lang: "th", long: true },
  { key: "description",         label: "Description",         lang: "th", long: true },
  { key: "name_en",             label: "Name En",             lang: "en" },
  { key: "introduction_en",     label: "Introduction En",     lang: "en", long: true },
  { key: "english_description", label: "English Description", lang: "en", long: true },
];

type Result = {
  image_count?: number; questions?: string[]; questions_en?: string[]; question_types?: QuestionType[]; suggestions?: string[]; rules_used?: string[]; examples_used?: string[];
  name_th?: string; name_en?: string; introduction?: string; introduction_en?: string;
  lines?: { th: string; en: string }[]; photo?: PhotoRead | null; sku_colors?: SkuColorFix[]; desc_short_reason?: string;
  platform_category?: CatSuggest | null;
};

const isBlank = (v: unknown) => {
  const s = String(v ?? "").trim();
  return !s || s === "-" || s === "—" || s === "–";
};

/** คำสั่ง AI 1 ระดับ (ค่ากลาง หรือ เฉพาะแบรนด์นี้) */
type PromptRow = { brand_id: string | null; platform: string | null; prompt: string };

/**
 * ช่องที่ตั้งคำสั่ง AI แยกได้ (ตรงกับ PRODUCT_FIELD_KEYS ใน lib/ai-caption.ts)
 * เขียนซ้ำที่นี่เพราะไฟล์นั้นเป็นโค้ดฝั่งเซิร์ฟเวอร์ (ต่อ Supabase/R2) ดึงเข้าหน้าเว็บตรง ๆ ไม่ได้
 */
const CFG_FIELDS: { field: string; label: string; en: string; hint: string }[] = [
  { field: "name_th",      get label() { return tr("ชื่อสินค้า", "Product name"); }, en: "Name En",             get hint() { return tr("เช่น ขึ้นต้นด้วยแบรนด์ (Collection) ตามด้วยประเภทสินค้า + คำ SEO 3 คำ + รหัสสินค้า", "e.g. start with the brand (Collection), then product type + 3 SEO words + product code"); } },
  { field: "introduction", label: "Introduction", en: "Introduction En",     get hint() { return tr("เช่น 2-3 บรรทัด เปิดด้วยปัญหาที่สินค้าช่วยแก้ ปิดด้วยจุดขายเด่น", "e.g. 2-3 lines: open with the problem it solves, close with the key selling point"); } },
  { field: "description",  label: "Description",  en: "English Description", get hint() { return tr("เช่น แบ่งเป็นหัวข้อ: จุดเด่น / วัสดุ / ขนาด / การดูแล ใช้ • นำหน้าแต่ละข้อ", "e.g. split into sections: highlights / material / size / care, each line starting with •"); } },
];

/** แท็กสินค้า 2 ภาษา (product_families) */
type TagRow = { id: string; name: string; name_en?: string | null; group_id?: string | null };

/**
 * เลือกโมเดล AI ที่ใช้เขียนรายละเอียดสินค้า — เก็บที่ศูนย์ AI (paid_service_settings key ai.product_detail) ที่เดียว
 * (เจ้าของเลือก 2026-11-27: เลิกเก็บแยกที่ ui_config ai_product_model) · "ตามรุ่นหลัก" = ไม่ตั้งเฉพาะ ใช้รุ่นหลักของทั้งระบบ
 * เห็นเฉพาะผู้มีสิทธิ์ admin.paid_services (มีราคา — พนักงานเห็นแค่จำนวนครั้ง) · เปลี่ยนแล้วย้อนกลับได้จากแจ้งเตือน
 * รายการรุ่น + ราคา = ของกลาง lib/ai-caption-models · ราคาต่อสินค้า 1 ตัว = productDetailCostThb (ตามระดับการคิดที่ตั้ง)
 */
const fmtBaht = (n: number) => (n < 1 ? n.toFixed(2) : n.toFixed(1));
const PRODUCT_DETAIL_SERVICE = "ai.product_detail";

function ModelPicker() {
  const t = useT();
  const toast = useToast();
  const canManage = usePermission("admin.paid_services");
  const [own, setOwn] = useState<string | null | undefined>(undefined);   // undefined = กำลังโหลด · null = ตามรุ่นหลัก
  const [main, setMain] = useState<{ model: string; effort: ReasoningEffort } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!canManage) return;
    apiFetch(`/api/admin/paid-services?view=model&key=${PRODUCT_DETAIL_SERVICE}`).then((r) => r.json())
      .then((j) => { if (j.error) throw new Error(j.error); setOwn(j.model ?? null); setMain(j.main ?? null); })
      .catch(() => { setOwn(null); setMsg(tr("โหลดรุ่นที่ตั้งไว้ไม่สำเร็จ", "Couldn't load the model setting")); });
  }, [canManage]);

  const choices = useMemo(() => AI_MODEL_CHOICES.map((m) => ({ ...m, perItem: productDetailCostThb(m, main?.effort) })), [main?.effort]);

  const save = async (id: string, isUndo = false) => {
    const prev = own ?? "";
    setBusy(true); setMsg("");
    try {
      const j = await apiFetch("/api/admin/paid-services", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: PRODUCT_DETAIL_SERVICE, model: id }),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setOwn(j.data?.model ?? null);
      setMsg(t("บันทึกแล้ว — กด “ให้คิดใหม่” เพื่อใช้โมเดลนี้", "Saved — press “Redraft” to use this model"));
      if (isUndo) toast.success(t("ย้อนรุ่นกลับแล้ว", "Model reverted"));
      else toast.undo(t(`ใช้ ${id || "รุ่นหลัก"} เขียนรายละเอียดสินค้าแล้ว`, `Now writing with ${id || "the main model"}`), () => save(prev, true));
    } catch (e) { setMsg(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  if (!canManage) return null;
  const model = own === undefined ? null : own ?? "";
  const mainPer = main ? choices.find((m) => m.id === main.model)?.perItem : undefined;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2.5 mb-2">
      <p className="text-[12px] font-medium text-slate-600 mb-1.5">
        <Icon name="sparkles" /> {t("โมเดล AI ที่ใช้เขียน", "AI model for writing")} <span className="font-normal text-slate-400">{t("· ยิ่งแพงยิ่งเขียนดี — ราคาต่อสินค้า 1 ตัว (รูป ~5 ใบ)", "· pricier writes better — cost per product (~5 images)")}</span>
      </p>
      <div className="space-y-1">
        <button type="button" disabled={busy || own === undefined} onClick={() => void save("")}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left transition ${model === ""
            ? "border-fuchsia-300 bg-fuchsia-50" : "border-slate-200 hover:bg-slate-50"} disabled:opacity-50`}>
          <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${model === "" ? "border-fuchsia-500 bg-fuchsia-500" : "border-slate-300"}`} />
          <span className="text-[12.5px] font-medium text-slate-700 w-[110px] shrink-0">{t("ตามรุ่นหลัก", "Main model")}</span>
          <span className="text-[11.5px] text-slate-500 flex-1 min-w-0">{main ? `${main.model} · ${t("ตั้งที่ศูนย์ AI ใช้ร่วมงานเขียนทั้งระบบ", "set in AI center, shared by all writing tasks")}` : "…"}</span>
          {mainPer !== undefined && <span className="text-[11.5px] font-semibold text-slate-600 tabular-nums shrink-0">~{fmtBaht(mainPer)} {t("บาท", "THB")}</span>}
        </button>
        {choices.map((m) => {
          const on = model === m.id;
          return (
            <button key={m.id} type="button" disabled={busy || own === undefined} onClick={() => void save(m.id)}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left transition ${on
                ? "border-fuchsia-300 bg-fuchsia-50" : "border-slate-200 hover:bg-slate-50"} disabled:opacity-50`}>
              <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${on ? "border-fuchsia-500 bg-fuchsia-500" : "border-slate-300"}`} />
              <span className="text-[12.5px] font-medium text-slate-700 w-[110px] shrink-0">{m.id}</span>
              <span className="text-[11.5px] text-slate-500 flex-1 min-w-0">{m.note}</span>
              <span className="text-[11.5px] font-semibold text-slate-600 tabular-nums shrink-0">~{fmtBaht(m.perItem)} {t("บาท", "THB")}</span>
            </button>
          );
        })}
      </div>
      {msg && <p className="mt-1.5 text-[11.5px] text-slate-500">{msg}</p>}
      <a href="/admin/paid-services" className="mt-1 inline-block text-[11px] text-blue-600 hover:underline">{t("ตั้งรุ่นหลัก / ระดับการคิด ที่ศูนย์ AI →", "Set main model / thinking level in AI center →")}</a>
      <p className="mt-1 text-[11px] text-slate-400">
        {t("ทั้งระบบ 1,482 สินค้า:", "All 1,482 products:")} {choices.filter((m) => ["gpt-4.1-mini", "gpt-5.4-mini", "gpt-5.4"].includes(m.id))
          .map((m) => `${m.id} ≈ ${Math.round(m.perItem * 1482).toLocaleString()} ${t("บาท", "THB")}`).join(" · ")}
      </p>
    </div>
  );
}

/**
 * เลือกแท็กให้สินค้าได้จากในป๊อป AI เลย (ไม่ต้องออกไปหน้าอื่น)
 * แท็กมีผลกับ AI 2 ทาง: ① ใช้จับ "กฎตามประเภทสินค้า"  ② ส่งเข้า prompt ให้ AI รู้ว่าสินค้าเป็นของประเภทไหน
 * แสดง 2 ภาษา (ไทย · EN) — แท็กไหนยังไม่มีชื่ออังกฤษ เติมได้ในที่เดียวกัน
 */
function TagPicker({ parentId, onChanged, onCount, onPicked, canRule = false, onEditRule }: {
  parentId: string; onChanged?: () => void; onCount?: (n: number) => void;
  /** แท็กที่ติดอยู่ (ไว้สร้างกฎประเภทจากแท็ก) */
  onPicked?: (tags: { id: string; name: string }[]) => void;
  /** สร้างกฎประเภทไปพร้อมแท็กใหม่ได้ (tasks.approve) */
  canRule?: boolean;
  /** ป๊อปแก้แท็ก → "แก้กฎ" = ไปตั้งค่าประเภทในขั้น 2 */
  onEditRule?: () => void;
}) {
  const tt = useT();
  const [createName, setCreateName] = useState<string | null>(null);
  const [editTag, setEditTag] = useState<TagRow | null>(null);
  const [all, setAll] = useState<TagRow[] | null>(null);
  const [groups, setGroups] = useState<TagGroupLike[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string>("");
  const [open, setOpen] = useState(false);        // ดรอปดาวน์เลือกแท็ก
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [info, setInfo] = useState("");

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/product-tags?parent_id=${encodeURIComponent(parentId)}`).then((r) => r.json());
      setAll(((j.tags ?? []) as TagRow[]).filter((t) => t.id && t.name));
      setGroups(((j.groups ?? []) as TagGroupLike[]).map((g) => ({ id: String(g.id), name: String(g.name ?? ""), parent_group_id: g.parent_group_id ? String(g.parent_group_id) : null })));
      setMine(new Set(((j.mine ?? []) as string[]).map(String)));
    } catch { setAll([]); }
  }, [parentId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (all === null) return;
    onCount?.(mine.size);
    onPicked?.(all.filter((t) => mine.has(t.id)).map((t) => ({ id: t.id, name: t.name })));
  }, [all, mine, onCount, onPicked]);

  const setTag = async (tagId: string, on: boolean) => {
    const j = await apiFetch("/api/product-tags", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parent_id: parentId, tag_id: tagId, on }),
    }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
    setMine((p) => { const n = new Set(p); if (on) n.add(tagId); else n.delete(tagId); return n; });
  };
  // ติดแท็กย่อย → ติดแท็กแม่ให้ด้วย (กฎกลาง lib/tag-hierarchy) · เอาแท็กแม่ออกเองได้
  const toggle = async (t: TagRow) => {
    const on = mine.has(t.id);
    setBusy(t.id); setMsg(""); setInfo("");
    try {
      const parents = on ? [] : ancestorTagsOf(t.id, all ?? [], groups, (x) => x.name).filter((p) => !mine.has(p.id)).reverse();
      for (const p of parents) await setTag(p.id, true);
      await setTag(t.id, !on);
      if (parents.length) setInfo(tt(`ติดแท็กแม่ “${parents.map((p) => p.name).join(", ")}” ให้ด้วย (เอาออกได้)`, `Also tagged parent “${parents.map((p) => p.name).join(", ")}” (removable)`));
      onChanged?.();
    } catch (e) { setMsg(e instanceof Error ? e.message : tt("เปลี่ยนแท็กไม่สำเร็จ", "Couldn't change tag")); }
    finally { setBusy(""); }
  };

  // หมายเหตุ: การตั้งชื่ออังกฤษของแท็กย้ายไปหน้า Tags Manager (ที่นี่โชว์เฉย ๆ ไม่ให้รก)

  if (all === null) return <p className="text-[12px] text-slate-400"><Spinner /> {tt("กำลังโหลดแท็ก…", "Loading tags…")}</p>;

  const picked = all.filter((t) => mine.has(t.id));
  const q = search.trim().toLowerCase();
  const options = all
    .filter((t) => !mine.has(t.id))
    .filter((t) => !q || t.name.toLowerCase().includes(q) || (t.name_en ?? "").toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));

  return (
    <div>
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <span className="text-[12.5px] font-medium text-slate-600">{tt("แท็กประเภทสินค้า", "Product type tags")}</span>
        <span className="text-[11.5px] text-slate-400">{tt("แท็กช่วยให้ AI รู้ว่าเป็นสินค้าประเภทไหน และไปเข้ากฎที่ตั้งไว้", "Tags tell the AI the product type and match it to your rules")}</span>
      </div>

      {/* แท็กที่ติดอยู่ = ชิปพร้อมปุ่มเอาออก · เพิ่มแท็กใหม่ผ่านดรอปดาวน์ค้นหาได้ (ไม่กางรายการทั้งหมดให้รก) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {picked.map((t) => (
          <span key={t.id} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full border border-emerald-300 bg-emerald-50 text-[12px] text-emerald-700">
            {/* กดชื่อ = แก้แท็ก (ชื่อ/EN/กลุ่ม) · กด ✕ = เอาออกจากสินค้านี้ */}
            <button type="button" onClick={() => setEditTag(t)} title={tt("กดเพื่อแก้แท็ก", "Click to edit tag")} className="inline-flex items-center gap-1 hover:underline">
              {t.name}{t.name_en ? <span className="text-emerald-500/70 text-[10.5px]">· {t.name_en}</span> : null}
              <span className="text-emerald-500/70 text-[10px]">✎</span>
            </button>
            <button type="button" disabled={busy === t.id} onClick={() => void toggle(t)} title={tt("เอาแท็กนี้ออก", "Remove this tag")}
              className="w-5 h-5 rounded-full text-emerald-600 hover:bg-emerald-100 disabled:opacity-40">✕</button>
          </span>
        ))}
        {picked.length === 0 && <span className="text-[12px] text-slate-400">{tt("ยังไม่ได้ติดแท็ก", "No tags yet")}</span>}

        <div className="relative">
          <button type="button" onClick={() => setOpen((o) => !o)}
            className="h-7 px-2.5 text-[12px] font-medium rounded-full border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50">
            {tt("＋ เพิ่มแท็ก", "＋ Add tag")}
          </button>
          {open && (
            <div className="absolute z-20 mt-1 w-[260px] bg-white border border-slate-200 rounded-lg shadow-lg p-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} autoFocus placeholder={tt("ค้นหาแท็ก (ไทย/EN)…", "Search tags (TH/EN)…")}
                className="w-full h-8 px-2 mb-1.5 text-[13px] border border-slate-200 rounded-md" />
              <div className="max-h-44 overflow-y-auto">
                {options.map((t) => (
                  <button key={t.id} type="button" disabled={busy === t.id}
                    onClick={() => { void toggle(t); setSearch(""); }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                    {t.name}
                    <span className={`ml-1.5 text-[11px] ${t.name_en ? "text-slate-400" : "text-amber-500"}`}>
                      {t.name_en ? `· ${t.name_en}` : tt("· ยังไม่มี EN", "· no EN yet")}
                    </span>
                  </button>
                ))}
                {options.length === 0 && <p className="px-2 py-3 text-[12px] text-slate-400 text-center">{tt("ไม่พบแท็กที่ค้นหา", "No matching tags")}</p>}
              </div>
              {/* ค้นไม่เจอ/ไม่ตรงเป๊ะ → สร้างแท็กใหม่ได้เลย (ป๊อปใส่ชื่ออังกฤษ/กลุ่ม + สร้างกฎประเภทไปด้วย) */}
              {q && !all.some((t) => t.name.trim().toLowerCase() === q) && (
                <button type="button" onClick={() => { setCreateName(search.trim()); setOpen(false); }}
                  className="mt-1 w-full h-8 px-2 text-[12.5px] font-medium rounded-md border border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-left">
                  {tt(`＋ สร้างแท็ก “${search.trim()}”`, `＋ Create tag “${search.trim()}”`)}
                </button>
              )}
              <p className="mt-1 pt-1 border-t border-slate-100 text-[11px] text-slate-400">
                {tt("ตั้งชื่ออังกฤษของแท็กได้ที่หน้า SKU → แท็บ Tags Manager", "Set English tag names on the SKU page → Tags Manager tab")}
              </p>
            </div>
          )}
        </div>
      </div>
      {msg && <p className="mt-1 text-[12px] text-rose-600">{msg}</p>}
      {info && !msg && <p className="mt-1 text-[12px] text-emerald-600">✓ {info}</p>}
      {createName !== null && (
        <CreateTagModal parentId={parentId} initialName={createName} groups={groups} canRule={canRule}
          onDone={() => { setSearch(""); void load(); onChanged?.(); }} onClose={() => setCreateName(null)} />
      )}
      {editTag && (
        <EditTagModal tag={editTag} groups={groups} canRule={canRule}
          onDone={() => { void load(); onChanged?.(); }} onEditRule={onEditRule} onClose={() => setEditTag(null)} />
      )}
    </div>
  );
}

/** กฎคำสั่งตามประเภทสินค้า — จับจากแท็กที่ติดไว้ หรือคำที่อยู่ในชื่อสินค้า */
type Rule = {
  id?: string; name: string; tag_ids: string[]; name_keywords: string[]; brand_id: string | null;
  instruction: string; required_topics: string[]; required_topics_en?: string[];
  /** คำตอบแนะนำต่อหัวข้อ { หัวข้อไทย: [ตัวเลือก...] } */
  topic_options?: Record<string, string[]>;
  hint: string | null; is_active?: boolean;
};
type TagOpt = { id: string; name: string };

const EMPTY_RULE: Rule = { name: "", tag_ids: [], name_keywords: [], brand_id: null, instruction: "", required_topics: [], hint: "" };

/**
 * แผงจัดการ t("กฎตามประเภทสินค้า", "Rules by product type")
 * เช่น กฎ "กระเป๋าสตางค์" → บังคับให้ Description บอกจำนวนช่องใส่บัตร/ธนบัตร/อเนกประสงค์เสมอ
 * จับสินค้าได้ 2 ทาง (แท็ก หรือ คำในชื่อ) เพราะของจริงยังติดแท็กประเภทสินค้ากันน้อย
 */
function RulesEditor({ brandId, suggestKeyword }: { brandId?: string | null; suggestKeyword?: string }) {
  const t = useT();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [tags, setTags] = useState<TagOpt[]>([]);
  const [edit, setEdit] = useState<Rule | null>(null);
  // ⚠️ ต้องเก็บ "ข้อความดิบ" ระหว่างพิมพ์ แล้วค่อยแปลงเป็นรายการตอนบันทึก
  //    เดิมแปลงทุกครั้งที่พิมพ์ (split + filter(Boolean)) → กด Enter/พิมพ์ลูกน้ำแล้วตัวคั่นถูกตัดทันที
  //    = ขึ้นบรรทัดใหม่ไม่ได้เลย (เจ้าของเจอเอง)
  const [topicsText, setTopicsText] = useState("");
  const [topicsEnText, setTopicsEnText] = useState("");
  const [optionsText, setOptionsText] = useState<Record<string, string>>({});   // หัวข้อ → คำตอบแนะนำ (คั่นลูกน้ำ)
  const [keywordsText, setKeywordsText] = useState("");
  const openEdit = (r: Rule) => {
    setEdit(r);
    setTopicsText((r.required_topics ?? []).join("\n"));
    setTopicsEnText((r.required_topics_en ?? []).join("\n"));
    setKeywordsText((r.name_keywords ?? []).join(", "));
    // ⚠️ ต้องเติมคำตอบแนะนำที่บันทึกไว้ด้วย — ถ้าไม่เติม ช่องจะว่างทุกครั้งที่เปิด
    //    และตอนกดบันทึกจะเขียนทับของเดิมด้วยค่าว่าง (ของที่ตั้งไว้หายหมด)
    // เก็บตาม "ลำดับบรรทัด" ไม่ใช่ตามข้อความหัวข้อ — เดิมผูกกับข้อความ พอไปแก้ข้อความหัวข้อ
    // (เช่นเติม ": ตาม Tags เลย") คำตอบแนะนำที่พิมพ์ไว้จะหลุดคีย์แล้วหายตอนบันทึกแบบเงียบ ๆ
    setOptionsText(Object.fromEntries(
      (r.required_topics ?? []).map((tp, i) => [String(i), ((r.topic_options ?? {})[tp] ?? []).join(", ")]),
    ));
  };
  const splitLines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  const splitCommas = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const j = await apiFetch("/api/ai/product-rules").then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setRules((j.data ?? []) as Rule[]);
      setTags((j.tags ?? []) as TagOpt[]);
    } catch (e) { setRules([]); setMsg(e instanceof Error ? e.message : t("โหลดกฎไม่สำเร็จ", "Could not load rules")); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!edit) return;
    setBusy(true); setMsg("");
    try {
      // แปลงข้อความดิบ → รายการ ตอนบันทึกเท่านั้น
      const topicsNow = splitLines(topicsText);
      // เก็บคำตอบแนะนำเฉพาะหัวข้อที่ยังอยู่ (ลบหัวข้อออก = ตัวเลือกของมันหายไปด้วย)
      const optsNow: Record<string, string[]> = {};
      topicsNow.forEach((tp, i) => { const v = splitCommas(optionsText[String(i)] ?? ""); if (v.length) optsNow[tp] = v; });
      const payload: Rule = { ...edit, required_topics: topicsNow, required_topics_en: splitLines(topicsEnText), topic_options: optsNow, name_keywords: splitCommas(keywordsText) };
      const j = await apiFetch("/api/ai/product-rules", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setMsg(t("บันทึกกฎแล้ว — กด “ให้คิดใหม่” เพื่อใช้กฎใหม่", "Rule saved — press “Redraft” to use it"));
      setEdit(null); void load();
    } catch (e) { setMsg(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  const del = async (id?: string) => {
    if (!id || !window.confirm(t("ลบกฎนี้?", "Delete this rule?"))) return;
    setBusy(true);
    try {
      const j = await apiFetch(`/api/ai/product-rules?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setEdit(null); void load();
    } catch (e) { setMsg(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
    finally { setBusy(false); }
  };

  if (rules === null) return <p className="text-[12.5px] text-slate-400 py-2"><Spinner />{t("กำลังโหลดกฎ…", "Loading rules…")}</p>;

  if (edit) {
    const lines = (v: string[]) => v.join("\n");
    return (
      <div className="space-y-2">
        <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })}
          placeholder={t("ชื่อกฎ เช่น กระเป๋าสตางค์", "Rule name, e.g. wallet")}
          className="w-full h-9 px-3 text-[13px] font-medium border border-slate-200 rounded-lg bg-white" />

        <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
          <p className="text-[12px] font-semibold text-slate-600">{t("ใช้กฎนี้กับสินค้าที่… (เข้าข้อใดข้อหนึ่งก็พอ)", "Apply this rule when… (any one match is enough)")}</p>
          <div>
            <p className="text-[11.5px] text-slate-500 mb-1">{t("① ติดแท็กเหล่านี้", "① Has these tags")}</p>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {tags.map((t) => {
                const on = edit.tag_ids.includes(t.id);
                return (
                  <button key={t.id} type="button"
                    onClick={() => setEdit({ ...edit, tag_ids: on ? edit.tag_ids.filter((x) => x !== t.id) : [...edit.tag_ids, t.id] })}
                    className={`h-7 px-2.5 text-[12px] rounded-full border ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                    {t.name}
                  </button>
                );
              })}
              {tags.length === 0 && <span className="text-[12px] text-slate-400">{t("ยังไม่มีแท็กในระบบ", "No tags in the system yet")}</span>}
            </div>
          </div>
          <div>
            <p className="text-[11.5px] text-slate-500 mb-1">{t("② หรือ ชื่อสินค้ามีคำว่า (คั่นด้วยลูกน้ำ)", "② Or the name contains (comma-separated)")}</p>
            <input value={keywordsText} onChange={(e) => setKeywordsText(e.target.value)}
              placeholder={suggestKeyword ? t(`เช่น ${suggestKeyword}`, `e.g. ${suggestKeyword}`) : t("เช่น กระเป๋าสตางค์, wallet", "e.g. wallet, purse")}
              className="w-full h-8 px-2.5 text-[12.5px] border border-slate-200 rounded-lg" />
          </div>
        </div>

        <div>
          <p className="text-[11.5px] text-slate-500 mb-1">{t("หัวข้อที่ Description ต้องมีเสมอ (บรรทัดละหัวข้อ)", "Headings the description must always include (one per line)")}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <textarea value={topicsText} onChange={(e) => setTopicsText(e.target.value)} rows={4}
              placeholder={"จำนวนช่องใส่บัตร\nจำนวนช่องใส่ธนบัตร\nช่องอเนกประสงค์"}
              className="w-full px-2.5 py-2 text-[12.5px] border border-slate-200 rounded-lg bg-white" />
            {/* หัวข้อฉบับอังกฤษ (บรรทัดต่อบรรทัดกับฝั่งไทย) — เว้นได้ ระบบจะใช้ไทยแทน */}
            <textarea value={topicsEnText} onChange={(e) => setTopicsEnText(e.target.value)} rows={4}
              placeholder={"Number of card slots\nNumber of bill compartments\nMulti-purpose compartment"}
              className="w-full px-2.5 py-2 text-[12.5px] border border-slate-200 rounded-lg bg-white" />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {t("ช่องซ้าย = ไทย · ช่องขวา = อังกฤษ (บรรทัดต่อบรรทัด · เว้นได้ ระบบใช้ไทยแทน) · ช่องเหล่านี้จะไปโผล่เป็นช่องให้กรอกในป๊อป AI", "Left = Thai · Right = English (line by line, optional) · these become answer fields in the AI popup")}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">{t("ถ้าดูจากรูปไม่ออก AI จะถามกลับให้เองแทนที่จะเดา", "If the images aren't clear, AI asks instead of guessing")}</p>

          {/* คำตอบแนะนำต่อหัวข้อ — ผู้ใช้จะกดเลือกได้เลยในป๊อป (ไม่ต้องพิมพ์) */}
          {splitLines(topicsText).length > 0 && (
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
              <p className="text-[11.5px] font-medium text-slate-600">
                {t("คำตอบแนะนำของแต่ละหัวข้อ (คั่นด้วยลูกน้ำ — ไม่บังคับ)", "Suggested answers per heading (comma-separated — optional)")}
              </p>
              {splitLines(topicsText).map((tp, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-[12px] text-slate-600 w-[38%] shrink-0 truncate" title={tp}>{tp}</span>
                  <input value={optionsText[String(i)] ?? ""} onChange={(e) => setOptionsText((p) => ({ ...p, [String(i)]: e.target.value }))}
                    placeholder={t("เช่น หัวเข็ม, หัวออโต้, หัวกลัด", "e.g. pin-buckle, auto-lock, plate")}
                    className="flex-1 h-8 px-2 text-[12.5px] border border-slate-200 rounded-md bg-white" />
                </div>
              ))}
              <p className="text-[11px] text-slate-400">
                {t("ผู้ใช้จะเห็นเป็นปุ่มกดเลือกในป๊อป AI · ยังพิมพ์คำตอบอื่นเองได้", "Users get these as one-tap chips in the AI popup, and can still type their own")}
              </p>
            </div>
          )}
        </div>

        <div>
          <p className="text-[11.5px] text-slate-500 mb-1">{t("คำสั่งเพิ่มให้ AI (ไม่บังคับ)", "Extra instruction for AI (optional)")}</p>
          <textarea value={edit.instruction} rows={3} onChange={(e) => setEdit({ ...edit, instruction: e.target.value })}
            placeholder={t("เช่น เน้นความจุและการพกพา · บอกด้วยว่าใส่ธนบัตรไทยได้พอดีไหม", "e.g. focus on capacity and portability · say whether Thai banknotes fit")}
            className="w-full px-2.5 py-2 text-[12.5px] border border-slate-200 rounded-lg bg-white" />
        </div>

        <div>
          <p className="text-[11.5px] text-slate-500 mb-1">{t("ใบ้ถาวรของสินค้าประเภทนี้ (ไม่บังคับ — ไม่ต้องพิมพ์ซ้ำทุกครั้ง)", "Saved hints for this product type (optional — no need to retype)")}</p>
          <input value={edit.hint ?? ""} onChange={(e) => setEdit({ ...edit, hint: e.target.value })}
            placeholder={t("เช่น หนัง PU เกรดพรีเมียม ซับในผ้าโพลีเอสเตอร์", "e.g. premium PU leather, polyester lining")}
            className="w-full h-8 px-2.5 text-[12.5px] border border-slate-200 rounded-lg" />
        </div>

        <label className="flex items-center gap-2 text-[12.5px] text-slate-600">
          <input type="checkbox" checked={edit.brand_id !== null} className="h-4 w-4 accent-indigo-600" disabled={!brandId}
            onChange={(e) => setEdit({ ...edit, brand_id: e.target.checked ? brandId ?? null : null })} />
          {t("ใช้เฉพาะแบรนด์ของสินค้าตัวนี้", "Only for this product's brand")} {brandId ? "" : t("(สินค้ายังไม่ระบุแบรนด์)", "(no brand set)")}
        </label>

        {/* ปุ่มบันทึกลอยติดขอบล่าง — เดิมอยู่สุดหน้าจอที่ต้องเลื่อนลงไปหา พิมพ์เสร็จแล้วกดปิดเลย ของหาย */}
        <div className="flex items-center gap-2 flex-wrap sticky bottom-0 -mx-1 px-1 py-2 bg-white/95 backdrop-blur border-t border-slate-200">
          <button type="button" onClick={() => void save()} disabled={busy}
            className="h-8 px-3 text-[12.5px] font-medium bg-slate-700 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50">
            {busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกกฎ", "Save rule")}
          </button>
          <button type="button" onClick={() => { setEdit(null); setMsg(""); }} className="h-8 px-3 text-[12.5px] border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          {edit.id && <button type="button" onClick={() => void del(edit.id)} disabled={busy} className="h-8 px-3 text-[12.5px] text-rose-600 hover:bg-rose-50 rounded-lg">{t("ลบกฎนี้", "Delete this rule")}</button>}
          {msg
            ? <span className="text-[12px] text-slate-500">{msg}</span>
            : <span className="text-[11.5px] text-amber-600">{t("พิมพ์เสร็จต้องกด “บันทึกกฎ” ก่อนปิด ไม่งั้นของที่พิมพ์หาย", "Press “Save rule” before closing or your edits are lost")}</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {rules.length === 0 && <p className="text-[12.5px] text-slate-400">{t("ยังไม่มีกฎ — กดปุ่มด้านล่างเพื่อสร้างกฎแรก", "No rules yet — use the button below to add the first one")}</p>}
      {rules.map((r) => (
        <button key={r.id} type="button" onClick={() => openEdit({ ...r, hint: r.hint ?? "" })}
          className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
          <div className="flex items-center gap-2 flex-wrap">
            <b className="text-[12.5px] text-slate-700">{r.name}</b>
            {(r.required_topics ?? []).length > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700">{t(`บังคับ ${r.required_topics.length} หัวข้อ`, `${r.required_topics.length} required headings`)}</span>
            )}
            {r.hint && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{t("มีใบ้ถาวร", "has saved hints")}</span>}
          </div>
          <p className="text-[11.5px] text-slate-400 mt-0.5">
            {(r.tag_ids ?? []).length > 0 && t(`แท็ก ${r.tag_ids.length} รายการ`, `${r.tag_ids.length} tags`)}
            {(r.tag_ids ?? []).length > 0 && (r.name_keywords ?? []).length > 0 && " · "}
            {(r.name_keywords ?? []).length > 0 && t(`ชื่อมีคำว่า: ${r.name_keywords.join(", ")}`, `Name contains: ${r.name_keywords.join(", ")}`)}
          </p>
        </button>
      ))}
      <button type="button" onClick={() => openEdit({ ...EMPTY_RULE, name_keywords: suggestKeyword ? [suggestKeyword] : [] })}
        className="h-8 px-3 text-[12.5px] font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">
        {t("+ สร้างกฎใหม่", "+ New rule")}
      </button>
      {msg && <span className="ml-2 text-[12px] text-slate-500">{msg}</span>}
    </div>
  );
}

/**
 * ✨ ป๊อปให้ AI ร่างรายละเอียดสินค้า — 3 ขั้น (เจ้าของเลือก 2026-12-13 รอบ 6): ① ตั้งต้น ② ข้อมูลสินค้า ③ AI ร่าง
 *   ③ = components/ai-product-detail/draft-editor · ② = product-info-step · ร่าง 1 ครั้ง ≈ ฿2 (ย่อรูป + จำรูป 5 นาที)
 *   ประวัติแบบ 5 ขั้นเดิม (2026-11-25 · Theme แบบ B · รูปแบบ A):
 *   ① ตั้งต้น: คัดลอกจากรุ่นเก่า (ติ๊กเลือกกลุ่ม) · แท็กประเภทสินค้า (บังคับ) · ชุดแม่แบบ · ช่องที่ให้ AI เขียน
 *   ② ประเภท & จุดเด่น: หัวข้อที่ต้องตอบตามกฎ (บังคับ) + ⚙ ตั้งค่าหัวข้อในตัว · จุดเด่นแบบติ๊ก (+ AI แนะนำ) · จำนวนช่อง · ใบ้
 *   ③ ขนาด & กล่อง: AI อ่านตัวเลขจากรูป (แก้ได้) → ใส่อะไรได้ (คิดจากขนาด) → กล่องไปรษณีย์เล็กสุดที่ใส่ได้
 *   ④ AI ร่าง: ชื่อ/Introduction/Description ไทย+EN ตามแม่แบบ · แก้ได้ · แปลอีกภาษาตาม
 *   ⑤ กรอกมือ: ประกัน · Custom size · Size/Special description (บังคับตามกฎ)
 *   ข้ามขั้นได้ แต่มีจุดแดงบอกขั้นที่ขาด · กด AI ร่างไม่ได้จนกว่าขั้น ①② ครบ · จำร่างค้างต่อสินค้า (useFormDraft)
 *   ค่าที่ได้ลงฟอร์มเฉย ๆ — ต้องกดบันทึกเอง (โหมดดู = บันทึกทันที)
 */
export function AiProductDetailModal({
  parentId, brandId, suggestKeyword, current, onApply, onClose,
}: {
  parentId: string;
  /** แบรนด์ของสินค้าตัวนี้ — ไว้ตั้งคำสั่ง AI / แม่แบบเริ่มต้นเฉพาะแบรนด์ */
  brandId?: string | null;
  /** คำที่เดาจากชื่อสินค้าตัวนี้ — เติมให้ตอนสร้างกฎใหม่ (เช่น "กระเป๋าสตางค์") */
  suggestKeyword?: string;
  /** ค่าปัจจุบันในฟอร์ม (ไว้เทียบว่าจะทับของเดิมไหม) */
  current: Record<string, unknown>;
  /** ค่าที่จะลงฟอร์ม — ข้อความ = string · ใส่อะไรได้ = array · ล้างค่า = null */
  onApply: (values: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canRule = can("tasks.approve" as Parameters<typeof can>[0]);   // แก้กฎ/แม่แบบ = สิทธิ์เดียวกับหลังบ้าน (product-rules)
  const canTpl = canRule && can("products.edit");
  const { lang, setLang } = useLang();   // ปุ่ม TH/EN บนป๊อป = สลับภาษาทั้งระบบ (ไม่โหลดหน้าใหม่ · ร่างไม่หาย)
  const canPrice = can("products.cost.view" as Parameters<typeof can>[0]);   // ช่องราคาเป็นข้อมูลอ่อนไหว
  const STEPS = [t("ตั้งต้น", "Start"), t("ข้อมูลสินค้า", "Product info"), t("AI ร่าง", "AI draft")];
  const [step, setStep] = useState(0);
  const [extra, setExtra] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  // ── ร่างของ AI: ฉบับที่ 1..N (ย้อนฉบับได้) · สี SKU ที่แปล · ผลอ่านรูป ──
  const [docs, setDocs] = useState<DraftDoc[]>([]);
  const [ver, setVer] = useState(0);
  const [colorFixes, setColorFixes] = useState<ColorFix[]>([]);
  const [photo, setPhoto] = useState<PhotoRead | null>(null);
  const [differs, setDiffers] = useState<Record<string, number>>({});
  const [aiFilled, setAiFilled] = useState<string[]>([]);
  const [shortReason, setShortReason] = useState("");

  // ── แผงตั้งคำสั่ง AI (เปิด/ปิดในป๊อปเดียวกัน ไม่ต้องออกไปหน้าตั้งค่า) ──
  const [cfgOpen, setCfgOpen] = useState(false);
  const [cfgTab, setCfgTab] = useState<"main" | "rules">("main");
  const [cfgField, setCfgField] = useState<string>("");   // "" = คำสั่งรวมทุกช่อง · ไม่ว่าง = คำสั่งเฉพาะช่องนั้น
  const [cfgScope, setCfgScope] = useState<"global" | "brand">("global");
  const [cfgRows, setCfgRows] = useState<PromptRow[] | null>(null);
  const [cfgBusy, setCfgBusy] = useState(false);
  const [cfgMsg, setCfgMsg] = useState("");

  /**
   * ข้อความที่พิมพ์ค้างไว้ แยกตาม "ช่อง + ระดับ" — สลับช่องแล้วกลับมา ข้อความเดิมยังอยู่
   * (เดิมเก็บเป็นค่าเดียว สลับช่องทีไรของที่พิมพ์ยังไม่บันทึกหายทุกที)
   */
  const cfgKey = `${cfgScope}|${cfgField}`;
  const [cfgEdits, setCfgEdits] = useState<Record<string, string>>({});
  const platOf = (field: string) => (field ? `product_detail:${field}` : "product_detail");
  /** ข้อความที่บันทึกไว้จริงของช่อง+ระดับที่กำลังดู */
  const cfgSaved = (cfgRows ?? []).find(
    (r) => r.platform === platOf(cfgField) && r.brand_id === (cfgScope === "brand" ? brandId ?? null : null),
  )?.prompt ?? "";
  const cfgDraft = cfgEdits[cfgKey] ?? cfgSaved;
  const setCfgDraft = (v: string) => setCfgEdits((d) => ({ ...d, [cfgKey]: v }));
  const cfgDirty = cfgDraft.trim() !== cfgSaved.trim();

  const loadCfg = useCallback(async () => {
    try {
      const j = await apiFetch("/api/ai/caption-prompts").then((r) => r.json());
      setCfgRows(((j.data ?? []) as PromptRow[]).filter((r) => String(r.platform ?? "").startsWith("product_detail")));
    } catch { setCfgRows([]); }
  }, []);
  useEffect(() => { if (cfgOpen && cfgRows === null) void loadCfg(); }, [cfgOpen, cfgRows, loadCfg]);
  // สลับช่อง/ระดับ → ล้างข้อความสถานะเท่านั้น (ข้อความที่พิมพ์ค้างเก็บไว้ใน cfgEdits ไม่หาย)
  useEffect(() => { setCfgMsg(""); }, [cfgScope, cfgField]);

  const saveCfg = async () => {
    if (!cfgDraft.trim()) { setCfgMsg(t("กรุณาใส่คำสั่งก่อนบันทึก", "Please enter a prompt before saving")); return; }
    setCfgBusy(true); setCfgMsg("");
    try {
      const j = await apiFetch("/api/ai/caption-prompts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand_id: cfgScope === "brand" ? brandId : null, platform: cfgField ? `product_detail:${cfgField}` : "product_detail", prompt: cfgDraft.trim() }),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setCfgMsg(t("บันทึกคำสั่งแล้ว — กด “ให้คิดใหม่” เพื่อใช้คำสั่งใหม่", "Prompt saved — press “Redraft” to use it"));
      setCfgEdits((d) => { const n = { ...d }; delete n[cfgKey]; return n; });   // บันทึกแล้ว → กลับไปอ่านค่าจากฐานข้อมูล
      setCfgRows(null); void loadCfg();
    } catch (e) { setCfgMsg(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setCfgBusy(false); }
  };

  /** ลบคำสั่งของช่อง/ระดับที่กำลังดู → กลับไปใช้คำสั่งรวม (หรือค่าในโค้ด) */
  const delCfg = async () => {
    setCfgBusy(true); setCfgMsg("");
    try {
      const plat = cfgField ? `product_detail:${cfgField}` : "product_detail";
      const qs = new URLSearchParams({ platform: plat });
      if (cfgScope === "brand" && brandId) qs.set("brand_id", brandId);
      const j = await apiFetch(`/api/ai/caption-prompts?${qs.toString()}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setCfgEdits((d) => { const n = { ...d }; delete n[cfgKey]; return n; });
      setCfgMsg(t("ลบคำสั่งนี้แล้ว", "Prompt removed"));
      setCfgRows(null); void loadCfg();
    } catch (e) { setCfgMsg(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Delete failed")); }
    finally { setCfgBusy(false); }
  };

  // คำตอบหัวข้อบังคับ + คำถามที่ AI ถามกลับ (คีย์ = คำถามฉบับไทย)
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // คำตอบที่ส่งให้ AI ไปแล้ว (raw = ที่กด/พิมพ์ · ai = ข้อความที่ส่ง เช่น "20 ซม.") — ส่งซ้ำทุกรอบ AI จะได้ไม่ถามซ้ำ
  const [sentQa, setSentQa] = useState<Record<string, { raw: string; ai: string }>>({});
  const [qBusy, setQBusy] = useState(false);
  // ค่าเริ่มของป๊อป: ของฉัน (เครื่องนี้) → ของทุกคน (แอดมินตั้ง) → ค่าในโค้ด
  const [pickFields, setPickFields] = useState<DraftFieldKey[]>(FALLBACK_POPUP_DEFAULTS.fields);
  const [style, setStyle] = useState<WriteStyle>("standard");
  const [examples, setExamples] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const defaultsApplied = useRef(false);

  // ── แท็ก + กฎตามประเภทสินค้าที่สินค้านี้เข้า ──
  const [tagCount, setTagCount] = useState<number | null>(null);
  const [tagTick, setTagTick] = useState(0);          // คัดลอกแท็กจากรุ่นเก่าแล้ว → โหลดแท็ก/กฎใหม่
  const [rulesTick, setRulesTick] = useState(0);      // แก้กฎในขั้น 2 แล้ว → โหลดใหม่
  const [rulesMatched, setRulesMatched] = useState<MatchedRule[]>([]);
  const [ruleEditOpen, setRuleEditOpen] = useState(false);
  const [pickedTags, setPickedTags] = useState<{ id: string; name: string }[]>([]);
  const [newRuleOpen, setNewRuleOpen] = useState(false);
  useEffect(() => {
    let off = false;
    apiFetch(`/api/ai/product-rules?parent_id=${encodeURIComponent(parentId)}`).then((r) => r.json())
      .then((j) => { if (!off) setRulesMatched((j.matched ?? []) as MatchedRule[]); })
      .catch(() => { if (!off) setRulesMatched([]); });
    return () => { off = true; };
  }, [parentId, rulesTick, tagTick]);
  const topics = useMemo(() => {
    const out: { th: string; en: string; rule: string; options: string[]; optionsEn: string[] }[] = [];
    for (const r of rulesMatched) {
      const exEn = normalizeExtras(r.extras).topic_options_en;
      const en = r.required_topics_en ?? [];
      (r.required_topics ?? []).forEach((topic, i) => {
        if (topic && !out.some((x) => x.th === topic)) out.push({ th: topic, en: en[i] ?? "", rule: r.name, options: (r.topic_options ?? {})[topic] ?? [], optionsEn: exEn[topic] ?? [] });
      });
    }
    return out;
  }, [rulesMatched]);
  const extras = useMemo(() => mergeExtras(rulesMatched.map((r) => r.extras)), [rulesMatched]);
  const topicLabel = (x: { th: string; en: string }) => (t("th", "en") === "en" && x.en ? x.en : x.th);

  // ── ชุดแม่แบบ ──
  const { setup, save: saveSetup } = useDraftSetup();
  const [tplId, setTplId] = useState<string | null>(null);
  useEffect(() => { if (setup && !tplId) setTplId(templateFor(setup, brandId)?.id ?? null); }, [setup, tplId, brandId]);
  const tpl = setup?.templates.find((x) => x.id === tplId && !x.archived) ?? null;
  useEffect(() => {
    if (defaultsApplied.current || !setup) return;
    defaultsApplied.current = true;
    const d = readMyPopupDefaults() ?? setup.popup_defaults ?? FALLBACK_POPUP_DEFAULTS;
    setPickFields(d.fields); setStyle(d.style); setExamples(d.examples);
  }, [setup]);
  const nowDefaults = (): PopupDefaults => ({ fields: pickFields, style, examples });
  /** บันทึกเป็นค่าเริ่มของฉัน (เครื่องนี้) · ย้อนกลับได้ */
  const saveMyDefaults = () => {
    const prev = localStorage.getItem(MY_DEFAULTS_KEY);
    localStorage.setItem(MY_DEFAULTS_KEY, JSON.stringify(nowDefaults()));
    toast.undo(t("บันทึกเป็นค่าเริ่มของฉันแล้ว", "Saved as my default"), () => { if (prev === null) localStorage.removeItem(MY_DEFAULTS_KEY); else localStorage.setItem(MY_DEFAULTS_KEY, prev); });
  };
  /** ตั้งเป็นค่าเริ่มของทุกคน (ui_config ai_desc_templates · audit ที่ API) · ย้อนกลับได้ */
  const saveAllDefaults = async () => {
    if (!setup) return;
    const prev = setup;
    try {
      await saveSetup({ ...setup, popup_defaults: nowDefaults() });
      toast.undo(t("ตั้งเป็นค่าเริ่มของทุกคนแล้ว", "Set as everyone's default"), async () => { try { await saveSetup(prev); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); } });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
  };

  // ── จุดเด่น ──
  const [hl, setHl] = useState<string[]>([]);
  const [hlInput, setHlInput] = useState("");
  const [aiHl, setAiHl] = useState<string[]>([]);
  const [aiHlEn, setAiHlEn] = useState<Record<string, string>>({});
  const [aiHlBusy, setAiHlBusy] = useState(false);
  const [aiHlAllowed, setAiHlAllowed] = useState(true);
  useEffect(() => {
    apiFetch("/api/ai/desc-highlights?check=1").then((r) => r.json()).then((j) => setAiHlAllowed(j?.data?.allowed !== false)).catch(() => { /* ให้หลังบ้านตัดสินตอนกด */ });
  }, []);
  const toggleHl = (h: string) => {
    // เอาติ๊กจุดเด่นที่ระบบติ๊กให้ (จากวัสดุ / รายการย่อย) ออก = จำไว้ ไม่ติ๊กให้ซ้ำ (ติ๊กกลับได้)
    if (hl.includes(h) && (matAutoHl.some((x) => x.highlight === h) || subAutoHl.some((x) => x.th === h))) setHlOff((p) => [...new Set([...p, h])]);
    if (!hl.includes(h)) setHlOff((p) => p.filter((x) => x !== h));
    setHl((p) => (p.includes(h) ? p.filter((x) => x !== h) : [...p, h]));
  };
  const askAiHl = async () => {
    setAiHlBusy(true);
    try {
      const j = await apiFetch("/api/ai/desc-highlights", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent_id: parentId, shown: [...extras.highlights, ...aiHl], chosen: hl, extra: extra.trim() || undefined }),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      const raw = ((j.data?.items ?? []) as { th?: string; en?: string }[]).map((x) => ({ th: String(x.th ?? "").trim(), en: String(x.en ?? "").trim() })).filter((x) => x.th);
      setAiHl((p) => [...new Set([...p, ...raw.map((x) => x.th)])]);
      setAiHlEn((p) => ({ ...p, ...Object.fromEntries(raw.filter((x) => x.en).map((x) => [x.th, x.en])) }));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("AI แนะนำไม่สำเร็จ", "AI suggestions failed")); }
    finally { setAiHlBusy(false); }
  };

  // ── จำนวนช่อง (คลังกลางเดียวกับป๊อปแทรกรายละเอียด: product_highlight_items ชนิด slot) ──
  const [slotItems, setSlotItems] = useState<SnippetItem[] | null>(null);
  const [phraseItems, setPhraseItems] = useState<SnippetItem[]>([]);   // คลังประโยคกลาง = จุดเด่นให้เลือกเมื่อประเภทยังไม่ได้ตั้ง
  const [slots, setSlots] = useState<Record<string, number>>({});
  const [showAllSlots, setShowAllSlots] = useState(false);
  useEffect(() => {
    apiFetch("/api/master-v2/product_highlight_items?limit=1000").then((r) => r.json())
      .then((j) => {
        const all = ((j.data ?? []) as SnippetItem[]).filter((x) => x.is_active !== false).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        setSlotItems(all.filter((x) => isSlot(x)));
        setPhraseItems(all.filter((x) => isPhrase(x)));
      })
      .catch(() => setSlotItems([]));
  }, []);

  // จุดเด่นให้เลือก: ชุดของประเภท · ไม่ได้ตั้ง = คลังประโยคกลาง
  const hlChoices = highlightChoices(extras, phraseItems.map((x) => x.name));

  // ── วัสดุ (ของกลาง MaterialQuickPick · ตาราง product_materials เดียวกับป๊อปแทรกรายละเอียด) — เจ้าของขอ 2026-11-25 ──
  const { data: matRows } = useTickCatalog("product_materials");
  const matList = useMemo(() => ((matRows ?? []) as unknown as MaterialRow[]).filter((m) => m.is_active !== false), [matRows]);
  const [mats, setMats] = useState<string[]>([]);
  const [hlOff, setHlOff] = useState<string[]>([]);   // จุดเด่นจากวัสดุที่คนเอาติ๊กออกเอง — ไม่ติ๊กให้ซ้ำ
  const [matRuleOpen, setMatRuleOpen] = useState(false);
  const [typeTopic, setTypeTopic] = useState<string | null>(null);   // หัวข้อ Yes/No ที่กำลังพิมพ์คำตอบเอง
  /** บันทึกกติกาวัสดุ → จุดเด่น (ui_config ai_desc_templates · audit ที่ API) + ย้อนกลับได้ */
  const saveMatRules = async (rules: MaterialRule[]) => {
    if (!setup) return;
    const prev = setup;
    try {
      await saveSetup({ ...setup, material_rules: cleanMaterialRules(rules) });
      toast.undo(t("บันทึกกติกาวัสดุแล้ว", "Material rules saved"), async () => { try { await saveSetup(prev); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); } });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
  };
  const pickedMats = useMemo(() => mats.flatMap((id) => matList.filter((m) => m.id === id)), [mats, matList]);
  const matAutoHl = useMemo(() => materialHighlights(setup?.material_rules ?? [], pickedMats), [setup?.material_rules, pickedMats]);
  // เลือกวัสดุที่เข้ากติกา → ติ๊กจุดเด่นให้ (เช่น หนังวัว → ผลิตจากหนังวัวแท้ 100%)
  useEffect(() => {
    const add = matAutoHl.map((x) => x.highlight).filter((h) => !hlOff.includes(h));
    if (add.some((h) => !hl.includes(h))) setHl((p) => [...new Set([...p, ...add])]);
  }, [matAutoHl, hlOff]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ── รายการย่อยของหัวข้อ (เช่น มีสาย → ปรับระดับ, ถอดสายได้) → ต่อเป็นประโยค + ติ๊กจุดเด่นให้ (เจ้าของขอ 2026-11-25) ──
  const [subPick, setSubPick] = useState<Record<string, string[]>>({});
  const [subEdit, setSubEdit] = useState<string | null>(null);   // หัวข้อที่กำลังแก้รายการย่อย (ปุ่ม ⚙ ท้ายแถว)
  const subOf = (topic: string): TopicSub | undefined => extras.topic_subs[topic];
  // กางรายการย่อยครั้งแรก = ติ๊กรายการที่ตั้ง "ติ๊กไว้ก่อน" ให้
  useEffect(() => {
    const add: Record<string, string[]> = {};
    for (const x of topics) { const sub = subOf(x.th); if (sub && subPick[x.th] === undefined && subActive(sub, x.options, answers[x.th])) add[x.th] = subDefaults(sub); }
    if (Object.keys(add).length) setSubPick((p) => ({ ...p, ...add }));
  }, [topics, answers, extras.topic_subs]);   // eslint-disable-line react-hooks/exhaustive-deps
  const subAutoHl = useMemo(() => topics.flatMap((x) => {
    const sub = extras.topic_subs[x.th];
    if (!sub || !subActive(sub, x.options, answers[x.th])) return [];
    const th = subPhrase(sub, subPick[x.th] ?? [], "th");
    return th ? [{ topic: x.th, th, en: subPhrase(sub, subPick[x.th] ?? [], "en") }] : [];
  }), [topics, answers, subPick, extras.topic_subs]);
  // ประโยคเปลี่ยน (ติ๊กรายการย่อยเพิ่ม/ออก · เปลี่ยนคำตอบ) → เอาประโยคเก่าออก ใส่ประโยคใหม่ในจุดเด่น
  const subAutoPrev = useRef<string[]>([]);
  useEffect(() => {
    const now = subAutoHl.map((x) => x.th);
    const gone = subAutoPrev.current.filter((h) => !now.includes(h));
    subAutoPrev.current = now;
    const add = now.filter((h) => !hlOff.includes(h));
    setHl((p) => { const n = [...new Set([...p.filter((h) => !gone.includes(h)), ...add])]; return n.length === p.length && n.every((h, i) => h === p[i]) ? p : n; });
  }, [subAutoHl, hlOff]);
  /** บันทึกรายการย่อยของหัวข้อลงกฎประเภท (ปุ่ม ⚙ ท้ายแถว) + ย้อนกลับได้ */
  const saveTopicSub = async (topic: string, ruleName: string, sub: TopicSub | undefined) => {
    const r = rulesMatched.find((x) => x.name === ruleName);
    if (!r) return;
    const body = (ex: unknown) => ({
      id: r.id, name: r.name, tag_ids: r.tag_ids ?? [], name_keywords: r.name_keywords ?? [], brand_id: r.brand_id ?? null,
      instruction: r.instruction ?? "", hint: r.hint ?? "", is_active: r.is_active !== false, sort_order: r.sort_order ?? 0,
      required_topics: r.required_topics ?? [], required_topics_en: r.required_topics_en ?? [], topic_options: r.topic_options ?? {}, extras: ex,
    });
    const prev = normalizeExtras(r.extras);
    const subs = { ...prev.topic_subs };
    if (sub) subs[topic] = sub; else delete subs[topic];
    const post = async (ex: unknown) => {
      const j = await apiFetch("/api/ai/product-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body(ex)) }).then((x) => x.json());
      if (j.error) throw new Error(j.error);
    };
    try {
      await post({ ...prev, topic_subs: subs });
      setSubPick((p) => { const n = { ...p }; delete n[topic]; return n; });   // ติ๊กตามค่าเริ่มต้นใหม่
      setRulesTick((x) => x + 1);
      toast.undo(t(`บันทึกรายการย่อย "${topic}" แล้ว`, `Sub-items for "${topic}" saved`), async () => {
        try { await post(prev); setRulesTick((x) => x + 1); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); throw e; }
  };
  /** ชื่อจุดเด่นภาษาอังกฤษ (กฎประเภท → คลังกลาง → AI → กติกาวัสดุ → รายการย่อย) */
  const hlEn = (h: string) => extras.highlights_en[h] || phraseItems.find((x) => x.name === h)?.name_en || aiHlEn[h] || (setup?.material_rules ?? []).find((x) => x.highlight === h)?.highlight_en || subAutoHl.find((x) => x.th === h)?.en || "";
  const matName = (m: MaterialRow) => t(m.name, m.name_en?.trim() || m.name);

  // ── รูปที่ AI จะดู ──
  const [imgKeys, setImgKeys] = useState<string[] | null>(null);
  const [imgGroups, setImgGroups] = useState<Record<string, ImageGroupKey> | undefined>(undefined);
  const [imgMax, setImgMax] = useState(10);
  const [skip, setSkip] = useState<string[]>([]);
  useEffect(() => {
    apiFetch(`/api/ai/product-detail?parent_id=${encodeURIComponent(parentId)}`).then((r) => r.json())
      .then((j) => { setImgKeys((j.data?.keys ?? []) as string[]); if (j.data?.groups) setImgGroups(j.data.groups as Record<string, ImageGroupKey>); if (j.data?.max) setImgMax(Number(j.data.max)); })
      .catch(() => setImgKeys([]));
  }, [parentId]);

  // ── ขนาด ──
  const SIZE_INPUTS = [
    { key: "size_length_cm", label: t("กว้าง/ยาว (ซม.)", "Length (cm)") },
    { key: "size_height_cm", label: t("สูง (ซม.)", "Height (cm)") },
    { key: "size_thickness_cm", label: t("หนา (ซม.)", "Depth (cm)") },
    { key: "weight_g", label: t("น้ำหนัก (กรัม)", "Weight (g)") },
  ];
  const curStr = (k: string) => (current[k] === null || current[k] === undefined ? "" : String(current[k]));
  const [sizes, setSizes] = useState<Record<string, string>>(() => Object.fromEntries(SIZE_INPUTS.map((f) => [f.key, curStr(f.key)])));
  const [sizeBusy, setSizeBusy] = useState(false);
  const [sizeMsg, setSizeMsg] = useState("");
  const readSizes = async () => {
    setSizeBusy(true); setSizeMsg("");
    try {
      const j = await apiFetch("/api/ai/product-detail", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent_id: parentId, sizes_only: true, skip_keys: skip }),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      const sz = (j.data?.sizes ?? null) as Record<string, number | null> | null;
      const st = (j.data?.strap ?? null) as { has_strap?: boolean | null; has_handle?: boolean | null; strap_drop_cm?: number | null; strap_drop_max_cm?: number | null; handle_drop_cm?: number | null } | null;
      if (st) setStrap((p) => ({
        ...p, byAi: true,
        has: typeof st.has_strap === "boolean" ? st.has_strap : p.has,
        handle: typeof st.has_handle === "boolean" ? st.has_handle : p.handle,
        drop: st.strap_drop_cm ? String(st.strap_drop_cm) : p.drop,
        max: st.strap_drop_max_cm ? String(st.strap_drop_max_cm) : p.max,
        handleDrop: st.handle_drop_cm ? String(st.handle_drop_cm) : p.handleDrop,
      }));
      if (!sz) { setSizeMsg(t("ไม่พบตัวเลขขนาดเขียนอยู่ในรูป — กรอกเองได้เลย", "No size numbers in the images — type them in")); return; }
      setSizes((p) => { const n = { ...p }; for (const f of SIZE_INPUTS) if (sz[f.key] !== null && sz[f.key] !== undefined) n[f.key] = String(sz[f.key]); return n; });
      setSizeMsg(t(`อ่านจาก: ${j.data?.size_source || "รูปสินค้า"} — ตรวจกับของจริงก่อนใช้`, `Read from: ${j.data?.size_source || "images"} — check against the real product`));
    } catch (e) { setSizeMsg(e instanceof Error ? e.message : t("อ่านขนาดไม่สำเร็จ", "Could not read sizes")); }
    finally { setSizeBusy(false); }
  };
  const dims = { w: sizes.size_length_cm, h: sizes.size_height_cm, d: sizes.size_thickness_cm };

  // ── สาย / หูกระเป๋า (ช่องของสินค้าเดิม: strap_drop_cm · strap_drop_max_cm · handle_drop_cm) — เจ้าของขอ 2026-11-25 ──
  //    มีสาย/มีหู = ติ๊ก (AI ดูรูปติ๊กให้ก่อนได้) · ความยาว = ตัวเลขที่เขียนในรูป หรือพิมพ์เอง · ไม่ติ๊ก = ไม่เขียนเรื่องนี้
  const [strap, setStrap] = useState(() => ({
    has: Number(current.strap_drop_cm) > 0, drop: curStr("strap_drop_cm"), max: curStr("strap_drop_max_cm"),
    handle: Number(current.handle_drop_cm) > 0, handleDrop: curStr("handle_drop_cm"), byAi: false,
  }));
  /** บรรทัดข้อมูลสาย/หูหิ้วที่ส่งให้ AI */
  const strapFacts = (): string => {
    const parts: string[] = [];
    if (strap.has) parts.push(`มีสายสะพาย/สายคล้อง${Number(strap.drop) > 0 ? ` ยาว ${strap.drop} ซม.` : ""}${Number(strap.max) > 0 ? ` ปรับได้ถึง ${strap.max} ซม.` : ""}`);
    if (strap.handle) parts.push(`มีหูหิ้ว${Number(strap.handleDrop) > 0 ? ` สูง ${strap.handleDrop} ซม.` : ""}`);
    if (!parts.length && !strap.byAi && !(Number(current.strap_drop_cm) > 0 || Number(current.handle_drop_cm) > 0)) return "";   // ยังไม่มีใครยืนยัน → ให้ AI ดูรูปเอง
    return parts.length ? `สาย/หูกระเป๋า: ${parts.join(" · ")}` : "สินค้านี้ไม่มีสายสะพายและไม่มีหูหิ้ว — ห้ามเขียนเรื่องสาย";
  };
  // ── ใส่อะไรได้ (คิดจากขนาด) ──
  const [fitRows, setFitRows] = useState<FitCatalogRow[] | null>(null);
  const [fitPicks, setFitPicks] = useState<FitPick[]>(() => parseFits(current.fits));
  const [fitTouched, setFitTouched] = useState(false);
  useEffect(() => {
    apiFetch("/api/master-v2/product_fit_items?limit=1000").then((r) => r.json())
      .then((j) => setFitRows((j.data ?? []) as FitCatalogRow[])).catch(() => setFitRows([]));
  }, []);
  const fitSug = useMemo(() => (fitRows ? fitsFromSize(dims, fitRows) : []), [fitRows, dims.w, dims.h, dims.d]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ยังไม่เคยตั้ง "ใส่อะไรได้" + ยังไม่ได้แตะ → ติ๊กของที่ใส่ได้ตามขนาดให้ก่อน (เจ้าของขอ: ใส่ตามที่วัดจากขนาดก่อน)
  useEffect(() => {
    if (fitTouched || parseFits(current.fits).length > 0) return;
    setFitPicks(fitSug.filter((x) => x.fits).map((x) => ({ id: x.id, size: x.size })));
  }, [fitSug, fitTouched, current.fits]);
  const toggleFit = (id: string, size: string | null) => {
    setFitTouched(true);
    setFitPicks((p) => (p.some((x) => x.id === id) ? p.filter((x) => x.id !== id) : [...p, { id, size }]));
  };
  const fitName = (id: string) => fitRows?.find((x) => x.id === id)?.name ?? id;

  // ── กล่องไปรษณีย์ ──
  const [boxes, setBoxes] = useState<ParcelBox[] | null>(null);
  const [parcelId, setParcelId] = useState<string>(curStr("parcel_size_id"));
  const [parcelManual, setParcelManual] = useState<boolean>(!!curStr("parcel_size_id"));
  useEffect(() => {
    apiFetch("/api/master-v2/parcel_sizes?limit=200").then((r) => r.json())
      .then((j) => setBoxes((j.data ?? []) as ParcelBox[])).catch(() => setBoxes([]));
  }, []);
  const autoBox = useMemo(() => (boxes ? pickParcelBox(dims, boxes) : null), [boxes, dims.w, dims.h, dims.d]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!parcelManual && autoBox) setParcelId(autoBox.id); }, [autoBox, parcelManual]);
  const boxLabel = (b: ParcelBox) => `${b.name}${b.size_text ? ` (${b.size_text})` : ` (${b.width_cm}×${b.length_cm}×${b.height_cm} ${t("ซม.", "cm")})`}`;

  // ── ช่องกรอกมือ ──
  // ── ขั้น 2 ข้อมูลสินค้า (แบรนด์ / Collection / ชื่อรุ่น / ราคา / ประกัน / Size·Special description) ──
  type SkuRow = { id: string; code: string; color_th: string | null; color: string | null; list_price: number | null; fake_price: number | null };
  const [skuRows, setSkuRows] = useState<SkuRow[]>([]);
  const [info, setInfoState] = useState<ProductInfo>(() => initialInfo(current, []));
  const [catSuggest, setCatSuggest] = useState<CatSuggest | null>(null);   // หมวดกลางที่ AI เสนอรอบล่าสุด
  const priceInit = useRef({ sale: info.sale_price, fake: info.fake_price });
  const infoTouched = useRef(false);
  const setInfo = (fn: (p: ProductInfo) => ProductInfo) => { infoTouched.current = true; setInfoState(fn); };
  useEffect(() => {
    let off = false;
    apiFetch(`/api/pickers/skus?parent_sku_id=${encodeURIComponent(parentId)}&limit=200&sort=code`).then((r) => r.json())
      .then((j) => {
        if (off) return;
        const rows = ((j.data ?? []) as SkuRow[]).filter((x) => x.id && x.code);
        setSkuRows(rows);
        // ราคา: ช่องของรุ่นว่าง → ใช้ราคาต่ำสุดของ SKU ลูกเป็นค่าตั้งต้น (ยังไม่แตะ = ไม่เขียนกลับ)
        if (!infoTouched.current) setInfoState((p) => { const n = initialInfo(current, rows); priceInit.current = { sale: n.sale_price, fake: n.fake_price }; return { ...p, sale_price: n.sale_price, fake_price: n.fake_price }; });
      }).catch(() => { /* ไม่มีราคา/สี SKU ก็ร่างได้ */ });
    return () => { off = true; };
  }, [parentId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [ownHighlights, setOwnHighlights] = useState(false);
  const [customSize, setCustomSize] = useState(curStr("custom_size"));
  const [oddAns, setOddAns] = useState<"" | "yes" | "no">(curStr("custom_size") ? "yes" : "");
  const [matText, setMatText] = useState<{ th: string; en: string }[]>([]);   // วัสดุที่ AI เห็นในรูป (แก้/ลบ/เพิ่มได้)
  const [matAdd, setMatAdd] = useState("");
  /** ช่องกรอกมือเดิม (ประกัน / Custom size / Size·Special description) = มุมมองของ info + customSize */
  const manual: Record<string, string> = { warranty: info.warranty, custom_size: oddAns === "no" ? "" : customSize, size_description_id: info.size_description_id, special_description_id: info.special_description_id };
  const setManual = (v: Record<string, string> | ((p: Record<string, string>) => Record<string, string>)) => {
    const n = typeof v === "function" ? v(manual) : v;
    setInfo((p) => ({ ...p, warranty: n.warranty ?? p.warranty, size_description_id: n.size_description_id ?? p.size_description_id, special_description_id: n.special_description_id ?? p.special_description_id }));
    if (n.custom_size !== undefined) { setCustomSize(n.custom_size); if (n.custom_size) setOddAns("yes"); }
  };

  // ── คัดลอกจากรุ่นเก่า ──
  const COPY_GROUPS = [
    { key: "tags", label: t("แท็ก", "Tags") },
    { key: "answers", label: t("คำตอบ/จุดเด่น/ช่อง", "Answers/highlights/slots") },
    { key: "size", label: t("ขนาด/ใส่อะไรได้/กล่อง", "Size/fits/box") },
    { key: "manual", label: t("ช่องกรอกมือ", "Manual fields") },
    { key: "text", label: t("ตัวอย่าง Description", "Description example") },
  ];
  const [copySrc, setCopySrc] = useState<ParentSkuPickerValue | null>(null);
  const [copyGroups, setCopyGroups] = useState<string[]>(["tags", "answers", "manual", "text"]);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [refText, setRefText] = useState("");
  const [refFrom, setRefFrom] = useState("");

  // ── จำร่างค้างไว้ต่อสินค้า (ของกลาง useFormDraft · เก็บในเครื่องนี้ 7 วัน) ──
  const snapshot = { step, tplId, pickFields, style, examples, answers, subPick, hl, aiHl, mats, hlOff, strap, slots, extra, sizes, fitPicks, fitTouched, parcelId, parcelManual, manual, skip, res, refText, refFrom, info, ownHighlights, customSize, oddAns, matText, docs, ver, colorFixes, photo, aiFilled };
  const dirty = step > 0 || Object.values(answers).some((v) => v.trim()) || hl.length > 0 || mats.length > 0 || !!extra.trim() || res !== null || Object.keys(slots).length > 0 || docs.length > 0;
  const draft = useFormDraft({ key: `ai-draft:${parentId}`, values: snapshot as unknown as Record<string, unknown>, dirty, active: true });
  const restore = (v: Record<string, unknown> | null) => {
    if (!v) return;
    const s = v as Partial<typeof snapshot>;
    if (typeof s.step === "number") setStep(Math.min(2, Math.max(0, s.step)));
    if (s.tplId) setTplId(s.tplId);
    if (Array.isArray(s.pickFields) && s.pickFields.length) setPickFields(cleanPopupDefaults({ fields: s.pickFields })?.fields ?? FALLBACK_POPUP_DEFAULTS.fields);
    if (typeof s.style === "string") setStyle(s.style);
    if (typeof s.examples === "boolean") setExamples(s.examples);
    if (s.info && typeof s.info === "object") setInfoState((p) => ({ ...p, ...s.info }));
    if (typeof s.ownHighlights === "boolean") setOwnHighlights(s.ownHighlights);
    if (typeof s.customSize === "string") setCustomSize(s.customSize);
    if (s.oddAns === "yes" || s.oddAns === "no" || s.oddAns === "") setOddAns(s.oddAns);
    if (Array.isArray(s.matText)) setMatText(s.matText);
    if (Array.isArray(s.docs)) { setDocs(s.docs); setVer(Math.max(0, Math.min(s.docs.length - 1, Number(s.ver) || 0))); }
    if (Array.isArray(s.colorFixes)) setColorFixes(s.colorFixes);
    if (s.photo !== undefined) setPhoto(s.photo ?? null);
    if (Array.isArray(s.aiFilled)) setAiFilled(s.aiFilled);
    if (s.answers) setAnswers(s.answers);
    if (Array.isArray(s.hl)) setHl(s.hl);
    if (Array.isArray(s.aiHl)) setAiHl(s.aiHl);
    if (Array.isArray(s.mats)) setMats(s.mats);
    if (Array.isArray(s.hlOff)) setHlOff(s.hlOff);
    if (s.subPick && typeof s.subPick === "object") setSubPick(s.subPick);
    if (s.strap && typeof s.strap === "object") setStrap((p) => ({ ...p, ...s.strap }));
    if (s.slots) setSlots(s.slots);
    if (typeof s.extra === "string") setExtra(s.extra);
    if (s.sizes) setSizes((p) => ({ ...p, ...s.sizes }));
    if (Array.isArray(s.fitPicks)) setFitPicks(s.fitPicks);
    if (s.fitTouched) setFitTouched(true);
    if (typeof s.parcelId === "string") setParcelId(s.parcelId);
    if (s.parcelManual) setParcelManual(true);
    if (Array.isArray(s.skip)) setSkip(s.skip);
    if (s.res) setRes(s.res);
    if (typeof s.refText === "string") setRefText(s.refText);
    if (typeof s.refFrom === "string") setRefFrom(s.refFrom);
  };

  const doCopy = async (): Promise<boolean> => {
    if (!copySrc) return false;
    if (copySrc.id === parentId) { toast.warning(t("นี่คือรุ่นที่เปิดอยู่ — เลือกรุ่นอื่น", "This is the open product — pick another")); return false; }
    setCopyBusy(true);
    const before = { mats, strap, sizes, fitPicks, fitTouched, parcelId, parcelManual, manual, refText, refFrom, answers, hl, slots, tplId };
    const addedTags: string[] = [];
    const done: string[] = [];
    try {
      const rec = ((await apiFetch(`/api/master-v2/parent-skus/${encodeURIComponent(copySrc.id)}`).then((r) => r.json())).data ?? {}) as Record<string, unknown>;
      if (copyGroups.includes("tags")) {
        const [src, mine] = await Promise.all([
          apiFetch(`/api/product-tags?parent_id=${encodeURIComponent(copySrc.id)}`).then((r) => r.json()),
          apiFetch(`/api/product-tags?parent_id=${encodeURIComponent(parentId)}`).then((r) => r.json()),
        ]);
        const have = new Set(((mine.mine ?? []) as string[]).map(String));
        for (const id of ((src.mine ?? []) as string[]).map(String)) {
          if (have.has(id)) continue;
          const j = await apiFetch("/api/product-tags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: parentId, tag_id: id, on: true }) }).then((r) => r.json());
          if (!j.error) addedTags.push(id);
        }
        setTagTick((x) => x + 1);
        done.push(t(`แท็ก ${addedTags.length}`, `${addedTags.length} tags`));
      }
      if (copyGroups.includes("answers")) {
        // คำตอบ/จุดเด่น/ช่อง ไม่ได้เก็บในสินค้า — ดึงจากร่างของรุ่นนั้นที่จำไว้ในเครื่องนี้ (ถ้ามี)
        let d: Record<string, unknown> | null = null;
        try { d = decodeDraft(localStorage.getItem(`${DRAFT_PREFIX}ai-draft:${copySrc.id}`))?.values ?? null; } catch { d = null; }
        if (d) {
          const s = d as Partial<typeof snapshot>;
          if (s.answers) setAnswers((p) => ({ ...s.answers, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v.trim())) }));
          if (Array.isArray(s.hl)) setHl((p) => [...new Set([...p, ...(s.hl ?? [])])]);
          if (Array.isArray(s.mats)) setMats((p) => [...new Set([...p, ...(s.mats ?? [])])]);
          if (s.slots) setSlots((p) => ({ ...s.slots, ...p }));
          if (s.tplId) setTplId(s.tplId);
          done.push(t("คำตอบ/จุดเด่น", "answers/highlights"));
        } else done.push(t("คำตอบ (รุ่นนั้นไม่มีร่างในเครื่องนี้)", "answers (no saved draft for that model here)"));
      }
      if (copyGroups.includes("size")) {
        setSizes((p) => { const n = { ...p }; for (const f of SIZE_INPUTS) if (rec[f.key] !== null && rec[f.key] !== undefined && rec[f.key] !== "") n[f.key] = String(rec[f.key]); return n; });
        const f = parseFits(rec.fits);
        if (f.length) { setFitPicks(f); setFitTouched(true); }
        if (rec.parcel_size_id) { setParcelId(String(rec.parcel_size_id)); setParcelManual(true); }
        if (Number(rec.strap_drop_cm) > 0 || Number(rec.handle_drop_cm) > 0) setStrap((p) => ({ ...p, has: Number(rec.strap_drop_cm) > 0, drop: Number(rec.strap_drop_cm) > 0 ? String(rec.strap_drop_cm) : p.drop, max: Number(rec.strap_drop_max_cm) > 0 ? String(rec.strap_drop_max_cm) : p.max, handle: Number(rec.handle_drop_cm) > 0, handleDrop: Number(rec.handle_drop_cm) > 0 ? String(rec.handle_drop_cm) : p.handleDrop }));
        done.push(t("ขนาด", "size"));
      }
      if (copyGroups.includes("manual")) {
        setManual((p) => { const n = { ...p }; for (const m of MANUAL_FIELDS) if (!isBlank(rec[m.key])) n[m.key] = String(rec[m.key]); return n; });
        done.push(t("ช่องกรอกมือ", "manual fields"));
      }
      if (copyGroups.includes("text")) {
        const txt = String(rec.description ?? "").trim();
        setRefText(txt); setRefFrom(copySrc.code);
        done.push(txt ? t("ตัวอย่าง Description", "description example") : t("ตัวอย่าง (รุ่นนั้นยังไม่มี Description)", "example (that model has no description)"));
      }
      toast.undo(t(`คัดลอกจาก ${copySrc.code} แล้ว: ${done.join(" · ")}`, `Copied from ${copySrc.code}: ${done.join(" · ")}`), async () => {
        for (const id of addedTags) await apiFetch("/api/product-tags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: parentId, tag_id: id, on: false }) }).catch(() => null);
        setSizes(before.sizes); setFitPicks(before.fitPicks); setFitTouched(before.fitTouched); setParcelId(before.parcelId); setParcelManual(before.parcelManual);
        setMats(before.mats); setStrap(before.strap);
        setManual(before.manual); setRefText(before.refText); setRefFrom(before.refFrom); setAnswers(before.answers); setHl(before.hl); setSlots(before.slots); setTplId(before.tplId);
        setTagTick((x) => x + 1);
      }, { ms: 8000 });
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("คัดลอกไม่สำเร็จ", "Copy failed")); return false; }
    finally { setCopyBusy(false); }
  };

  // ── ขั้นไหนยังขาดข้อบังคับ (จุดแดง) ──
  //   หัวข้อตามประเภทไม่บังคับแล้ว (รอบ 6) — บังคับแค่แท็ก + ประกัน (+ ช่องที่กฎประเภทบังคับ)
  const missTopics = ownHighlights ? missingTopics(topics, answers, extras.optional_topics) : [];
  const missManual = missingManual(extras.manual_required, manual);
  //   Custom size อยู่ในการ์ด "AI ดูจากรูป" ขั้น 3 → ถ้ากฎบังคับ ให้จุดแดงขึ้นที่ขั้น 3 (ไม่กันการร่าง)
  const stepMissing = [tagCount === 0, !info.warranty.trim() || missManual.some((k) => k !== "custom_size"), missManual.includes("custom_size")];
  const canDraft = !stepMissing[0] && !stepMissing[1];

  /** ข้อมูลจากทุกขั้นที่ส่งให้ AI (บรรทัดละเรื่อง) */
  const facts = (): string[] => {
    const out: string[] = [];
    if (ownHighlights && pickedMats.length) out.push(`วัสดุ (ผู้ใช้เลือก ใช้ตามนี้): ${pickedMats.map((m) => (m.name_en ? `${m.name} (${m.name_en})` : m.name)).join(", ")}`);
    if (ownHighlights && hl.length) out.push(`จุดเด่นที่ผู้ใช้เลือก (ต้องใส่ทุกข้อ): ${hl.join(", ")}`);
    if (matText.length) out.push(`วัสดุ (ผู้ใช้ตรวจแล้ว ใช้ตามนี้): ${matText.map((m) => (m.en ? `${m.th} (${m.en})` : m.th)).join(", ")}`);
    const sf = strapFacts();
    if (sf) out.push(sf);
    const slotPicks = (slotItems ?? []).filter((x) => (slots[x.id] ?? 0) > 0);
    if (ownHighlights && slotPicks.length) out.push(`ช่องใส่ของ: ${slotPicks.map((x) => slotText(x, slots[x.id], "th") ?? `${x.name} ${slots[x.id]} ช่อง`).join(", ")}`);
    const sz = SIZE_INPUTS.filter((f) => Number(sizes[f.key]) > 0).map((f) => `${f.label} ${sizes[f.key]}`);
    if (sz.length) out.push(`ขนาดที่ยืนยันแล้ว (ใช้ตัวเลขนี้): ${sz.join(" · ")}`);
    if (fitPicks.length) out.push(`ใส่ได้: ${fitPicks.map((x) => `${fitName(x.id)}${x.size ? ` (${x.size})` : ""}`).join(", ")}`);
    if (!isBlank(manual.warranty)) out.push(/^ไม่มี/.test(manual.warranty.trim()) ? "ประกัน: ไม่มีรับประกัน — ห้ามเขียนเรื่องประกัน" : `ประกัน: ${manual.warranty} (ใช้ตามนี้เท่านั้น)`);
    if (!isBlank(manual.custom_size)) out.push(`สั่งขนาดพิเศษ: ${manual.custom_size}`);
    if (refText) out.push(`ตัวอย่าง Description จากรุ่น ${refFrom} (เขียนแนวเดียวกัน ห้ามลอกข้อมูลที่ไม่ตรงกับสินค้านี้): ${refText.slice(0, 300)}`);
    return out;
  };

  /** รุ่นที่เลือกเฉพาะครั้งนี้ (จำต่อคน · ค่าเดียวกับปุ่ม "AI คิด" รายช่อง) — อ่านขนาดจากรูป (sizes_only) ใช้รุ่นของทีมเสมอ */
  const ai = useAiMode();

  /** คำขอพื้นฐาน (ใช้ทั้งร่างเต็มและคิดใหม่เฉพาะส่วน) */
  const baseBody = (): Record<string, unknown> => ({
    parent_id: parentId, model: ai.model, extra: extra.trim() || undefined, fields: pickFields.filter((f) => f !== "colors"), template: tpl ?? undefined,
    facts: facts(), skip_keys: skip, style,
    answers: sentList().length ? sentList() : undefined,
    override: { brand_id: info.brand_id || null, collection_name: info.collection_id ? (info.collection_name || undefined) : null, model_name: info.model_name.trim() },
  });

  /** คำตอบหัวข้อจุดเด่น (โหมดเลือกหัวข้อเอง) → คู่ถาม-ตอบให้ AI */
  const topicAnswers = () => (ownHighlights ? topics : []).map((x) => {
    const a = (answers[x.th] ?? "").trim();
    const sub = subOf(x.th);
    const ph = sub && subActive(sub, x.options, a) ? subPhrase(sub, subPick[x.th] ?? [], "th") : "";
    return { q: topicLabel(x), a: ph ? `${a} — ${ph}` : a };
  }).filter((x) => x.a)
    .map((x) => (isNegativeAnswer(x.a) ? { ...x, a: `${x.a} (คำตอบปฏิเสธ — ห้ามเขียนลงรายละเอียด)` } : x));

  /** คำตอบที่ส่ง AI ไปแล้ว (ไม่รวมหัวข้อจุดเด่น — หัวข้อคิดสดทุกรอบ) */
  const sentList = () => Object.entries(sentQa).filter(([q, v]) => v.ai && !topics.some((x) => x.th === q)).map(([q, v]) => ({ q, a: v.ai }));

  const run = async (opts?: { withAnswers?: boolean; hint?: string }) => {
    setLoading(true); setErr(null);
    const topicQa = topicAnswers();
    const qa = [
      ...topicQa,
      ...sentList(),
      ...(opts?.withAnswers
        ? Object.entries(answers).filter(([q, a]) => a.trim() && !topics.some((x) => x.th === q) && !sentQa[q]).map(([q, a]) => ({ q, a: a.trim() }))
        : []),
    ];
    try {
      const r = await apiFetch("/api/ai/product-detail", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...baseBody(), answers: qa.length ? qa : undefined, photo: true, colors: pickFields.includes("colors"), examples, hint: opts?.hint || undefined }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.error) throw new Error(j?.error || tr(`เรียก AI ไม่สำเร็จ (${r.status})`, `AI call failed (${r.status})`));
      const data = (j.data ?? {}) as Result;
      setRes(data);
      // ฉบับใหม่ — บรรทัดที่กด "ชอบ" ในฉบับปัจจุบันเก็บไว้ด้านบน · ช่องที่ไม่ได้สั่งเขียน = ค่าเดิม
      const prev = docs[ver];
      const liked = (prev?.lines ?? []).filter((l) => l.liked && l.th.trim()).map((l) => ({ ...l }));
      const fresh = (data.lines ?? []).filter((l) => l.th && !liked.some((x) => isSimilar(x.th, l.th))).map((l) => newLine(l.th, l.en));
      const keep = (k: "name_th" | "name_en" | "introduction" | "introduction_en") => prev?.[k] || String(current[k] ?? "");
      const next: DraftDoc = {
        name_th: data.name_th || keep("name_th"), name_en: data.name_en || keep("name_en"),
        introduction: data.introduction || keep("introduction"), introduction_en: data.introduction_en || keep("introduction_en"),
        lines: [...liked, ...fresh],
      };
      setDocs((p) => [...p, next]); setVer(docs.length);
      setShortReason(String(data.desc_short_reason ?? ""));
      setColorFixes((data.sku_colors ?? []).map((c) => ({ ...c, on: true })));
      // หมวดกลาง: ช่องยังว่าง + AI มั่นใจ = เติมให้เลย · ไม่มั่นใจ = โชว์ 3 ตัวเลือกให้กด (เจ้าของสั่ง 2026-12-14)
      const pc = data.platform_category ?? null;
      setCatSuggest(pc && !info.platform_category_id ? pc : null);
      if (pc && pc.confident && !info.platform_category_id) setInfo((p) => ({ ...p, platform_category_id: pc.id }));
      // AI ดูจากรูป → เติมเฉพาะช่องว่าง · ช่องที่มีค่าแล้วแต่ AI เห็นต่าง = เตือนเหลือง
      const ph = data.photo ?? null;
      setPhoto(ph);
      if (ph) {
        const f = fillFromPhoto(sizes, ph, SIZE_INPUTS.map((x) => x.key));
        setSizes(f.next); setAiFilled((p) => [...new Set([...p, ...f.filled])]); setDiffers(f.differs);
        if (!strap.byAi && !(Number(current.strap_drop_cm) > 0 || Number(current.handle_drop_cm) > 0)) setStrap((p) => ({
          ...p, byAi: true,
          has: typeof ph.has_strap === "boolean" ? ph.has_strap : p.has, handle: typeof ph.has_handle === "boolean" ? ph.has_handle : p.handle,
          drop: ph.strap_drop_cm ? String(ph.strap_drop_cm) : p.drop, max: ph.strap_drop_max_cm ? String(ph.strap_drop_max_cm) : p.max,
          handleDrop: ph.handle_drop_cm ? String(ph.handle_drop_cm) : p.handleDrop,
        }));
        if (!matText.length && ph.materials.length) setMatText(ph.materials.map((m, i) => ({ th: m, en: ph.materials_en[i] ?? "" })));
      }
    } catch (e) { setErr(e instanceof Error ? e.message : t("เรียก AI ไม่สำเร็จ", "Could not reach AI")); }
    finally { setLoading(false); }
  };

  /** ชนิดคำตอบของคำถามข้อ i (AI บอกมา · ร่างเก่าที่ไม่มี = เดาจากถ้อยคำ) */
  const qTypeAt = (q: string, i: number): QuestionType => res?.question_types?.[i] ?? normalizeQuestionTypes([], [q])[0];
  /** คำถามที่คำตอบยังไม่ได้ส่ง AI (เปลี่ยน/เพิ่ม/ลบหลังส่ง) */
  const qChanged = (res?.questions ?? []).some((q) => (answers[q] ?? "").trim() !== (sentQa[q]?.raw ?? ""));

  /** ✓ ตอบแล้ว ให้คิดใหม่ — เขียนใหม่จากคำตอบ ไม่ส่งรูปซ้ำ (~฿0.5) · บรรทัดที่กดชอบเก็บไว้ · ฉบับเดิมย้อนได้ */
  const redraftFromAnswers = async () => {
    const d = docs[ver];
    if (!d || qBusy) return;
    const nextSent = { ...sentQa };
    (res?.questions ?? []).forEach((q, i) => {
      const raw = (answers[q] ?? "").trim();
      if (raw) nextSent[q] = { raw, ai: answerForAi(raw, qTypeAt(q, i)) };
      else delete nextSent[q];
    });
    const sent = Object.entries(nextSent).filter(([q, v]) => v.ai && !topics.some((x) => x.th === q)).map(([q, v]) => ({ q, a: v.ai }));
    const idx = d.lines.map((l, i) => (l.liked ? -1 : i)).filter((i) => i >= 0);
    const likedN = d.lines.length - idx.length;
    const count = Math.max(idx.length, DESC_MIN_LINES - likedN);
    setQBusy(true); setErr(null);
    try {
      const r = await apiFetch("/api/ai/product-detail", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...baseBody(), answers: [...topicAnswers(), ...sent],
          part: { target: "all", how: "redo", idx, count, doc: { ...d, lines: d.lines.map((l) => ({ th: l.th, en: l.en, keep: !!l.liked })) } },
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.error) throw new Error(j?.error || tr(`เรียก AI ไม่สำเร็จ (${r.status})`, `AI call failed (${r.status})`));
      const data = (j.data ?? {}) as Result;
      const liked = d.lines.filter((l) => l.liked && l.th.trim()).map((l) => ({ ...l }));
      const got = (data.lines ?? []).filter((l) => l.th && !liked.some((x) => isSimilar(x.th, l.th))).map((l) => newLine(l.th, l.en));
      const next: DraftDoc = {
        name_th: data.name_th || d.name_th, name_en: data.name_en || d.name_en,
        introduction: data.introduction || d.introduction, introduction_en: data.introduction_en || d.introduction_en,
        lines: got.length ? [...liked, ...got] : d.lines.map((l) => ({ ...l })),
      };
      const prevVer = ver;
      setDocs((p) => [...p, next]); setVer(docs.length);
      if (got.length) setShortReason(String(data.desc_short_reason ?? ""));
      setSentQa(nextSent);
      toast.undo(t("เขียนใหม่จากคำตอบแล้ว", "Rewritten from your answers"), () => setVer(prevVer));
    } catch (e) { setErr(e instanceof Error ? e.message : t("เรียก AI ไม่สำเร็จ", "Could not reach AI")); }
    finally { setQBusy(false); }
  };

  /** ค่าที่จะลงฟอร์ม — เฉพาะที่ติ๊ก/เปลี่ยนจริง */
  const output = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    const d = docs[ver];
    if (d) {
      const lines = usableLines(d);
      const textOut: [string, string, DraftFieldKey][] = [
        ["name_th", d.name_th.trim(), "name"], ["name_en", d.name_en.trim(), "name"],
        ["introduction", d.introduction.trim(), "intro"], ["introduction_en", d.introduction_en.trim(), "intro"],
        ["description", joinLines(lines.map((l) => l.th)), "desc"], ["english_description", joinLines(lines.map((l) => l.en)), "desc"],
      ];
      for (const [k, v, f] of textOut) if (pickFields.includes(f) && v && v !== String(current[k] ?? "").trim()) out[k] = v;
    }
    // ขั้นข้อมูลสินค้า (ราคาเขียนกลับเฉพาะที่แก้เอง)
    for (const [k, v] of [["brand_id", info.brand_id], ["collection_id", info.collection_id], ["model_name", info.model_name.trim()], ["platform_category_id", info.platform_category_id]] as const) if (v !== curStr(k)) out[k] = v || null;
    if (info.model_name.trim() && info.model_name.trim() !== curStr("model_name_en")) out.model_name_en = info.model_name.trim();
    if (canPrice && info.sale_price.trim() !== priceInit.current.sale) out.sale_price = info.sale_price.trim() || null;
    if (canPrice && info.fake_price.trim() !== priceInit.current.fake) out.fake_price = info.fake_price.trim() || null;
    // วัสดุที่ AI เห็น → เติมเฉพาะเมื่อช่องวัสดุยังว่าง
    if (matText.length && isBlank(current.materials)) out.materials = matText.map((m) => m.th).join(", ");
    for (const f of SIZE_INPUTS) if (sizes[f.key].trim() !== curStr(f.key)) out[f.key] = sizes[f.key].trim();
    if (JSON.stringify(fitPicks) !== JSON.stringify(parseFits(current.fits))) out.fits = fitPicks.length ? fitPicks : null;
    if (parcelId !== curStr("parcel_size_id")) out.parcel_size_id = parcelId || null;
    // สาย/หู: ไม่ติ๊ก = ล้างค่า (ถ้าเดิมมี) · ติ๊ก = ค่าที่กรอก
    const sv = { strap_drop_cm: strap.has ? strap.drop.trim() : "", strap_drop_max_cm: strap.has ? strap.max.trim() : "", handle_drop_cm: strap.handle ? strap.handleDrop.trim() : "" };
    for (const [k, v] of Object.entries(sv)) if (v !== curStr(k)) out[k] = v || null;
    for (const m of MANUAL_FIELDS) if ((manual[m.key] ?? "").trim() !== curStr(m.key)) out[m.key] = (manual[m.key] ?? "").trim() || null;
    return out;
  };
  const outCount = Object.keys(output()).length;
  /** ชื่อสี SKU ที่ AI แปล → บันทึกลง SKU ทันที (PATCH มี audit) · ย้อนกลับได้ในแจ้งผล */
  const saveColors = async (fixes: ColorFix[]) => {
    const patch = (id: string, body: Record<string, unknown>) => apiFetch(`/api/master-v2/skus/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json()).then((j) => { if (j?.error) throw new Error(j.error); });
    const done: ColorFix[] = []; let fail = 0;
    for (const c of fixes) { try { await patch(c.id, c.filled === "en" ? { color: c.en.trim() } : { color_th: c.th.trim() }); done.push(c); } catch { fail++; } }
    if (done.length) toast.undo(t(`บันทึกชื่อสี ${done.length} SKU แล้ว${fail ? ` (ไม่สำเร็จ ${fail})` : ""}`, `Saved colour names on ${done.length} SKUs${fail ? ` (${fail} failed)` : ""}`), async () => {
      for (const c of done) await patch(c.id, c.filled === "en" ? { color: null } : { color_th: null }).catch(() => null);
      toast.success(t("ย้อนชื่อสีกลับแล้ว", "Colour names reverted"));
    }, { ms: 10000 });
    else if (fail) toast.error(t("บันทึกชื่อสี SKU ไม่สำเร็จ", "Couldn't save SKU colour names"));
  };
  const apply = () => {
    if (!canDraft) { setStep(stepMissing[0] ? 0 : 1); toast.warning(t("ยังขาดข้อมูลที่จำเป็น (จุดแดง) — เช่น ประกัน", "Required info missing (red dot) — e.g. warranty")); return; }
    if (stepMissing[2]) { toast.warning(t("กฎของประเภทนี้บังคับกรอก Custom size — เปิดการ์ด “AI ดูจากรูป” แล้วกรอก", "This type requires Custom size — open the “AI read from photos” card and fill it")); return; }
    const out = output();
    const fixes = colorFixes.filter((c) => c.on && (c.filled === "en" ? c.en.trim() : c.th.trim()));
    if (!Object.keys(out).length && !fixes.length) { toast.info(t("ยังไม่มีอะไรเปลี่ยน", "Nothing changed yet")); return; }
    if (Object.keys(out).length) onApply(out);
    draft.discard();
    onClose();
    if (fixes.length) void saveColors(fixes);
  };

  const goNext = () => {
    if (step === 1) {
      if (!canDraft) { setStep(stepMissing[0] ? 0 : 1); toast.warning(t("ยังขาดข้อมูลที่จำเป็น (จุดแดง) — กรอกให้ครบก่อนให้ AI ร่าง", "Required info missing (red dot) — complete it before drafting")); return; }
      setStep(2); if (!docs.length) void run(); return;
    }
    setStep((s) => Math.min(2, s + 1));
  };
  const nextLabel = step === 1 ? (docs.length ? t("ไปที่ร่าง", "Go to draft") : t("✨ ให้ AI ร่าง", "✨ Let AI draft")) : step === 2 ? t(`ใส่ลงฟอร์ม 2 ภาษา (${outCount + colorFixes.filter((c) => c.on).length})`, `Put into form, TH + EN (${outCount + colorFixes.filter((c) => c.on).length})`) : t("ถัดไป", "Next");

  // ตัวอย่าง Description แบบบรรทัด (คร่าว ๆ จากที่เลือกในขั้นนี้ — AI จะเรียบเรียงตาม Theme อีกที)
  const uiEn = t("th", "en") === "en";
  const previewLines: string[] = [
    ...(pickedMats.length ? [`${t("วัสดุ", "Material")}: ${pickedMats.map(matName).join(", ")}`] : []),
    ...hl.map((h) => t(h, hlEn(h) || h)),
    ...(slotItems ?? []).filter((x) => (slots[x.id] ?? 0) > 0).map((x) => slotText(x, slots[x.id], uiEn ? "en" : "th") ?? `${t(x.name, x.name_en || x.name)} × ${slots[x.id]}`),
    ...(strap.has ? [t(`สายสะพาย${Number(strap.drop) > 0 ? ` ยาว ${strap.drop} ซม.` : ""}${Number(strap.max) > 0 ? ` (ปรับได้ถึง ${strap.max} ซม.)` : ""}`, `Strap${Number(strap.drop) > 0 ? ` ${strap.drop} cm` : ""}${Number(strap.max) > 0 ? ` (adjustable to ${strap.max} cm)` : ""}`)] : []),
    ...(strap.handle ? [t(`หูหิ้ว${Number(strap.handleDrop) > 0 ? ` สูง ${strap.handleDrop} ซม.` : ""}`, `Handle${Number(strap.handleDrop) > 0 ? ` ${strap.handleDrop} cm drop` : ""}`)] : []),
  ];
  const descPreview = (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
      <p className="text-[11.5px] font-medium text-slate-500 mb-1">{t("ตัวอย่าง Description", "Description preview")}</p>
      {previewLines.length
        ? previewLines.map((l, i) => <p key={i} className="text-[12.5px] text-slate-700 leading-relaxed">- {l}</p>)
        : <p className="text-[12px] text-slate-400">{t("เลือกวัสดุ / จุดเด่น / ช่อง แล้วจะเห็นตัวอย่างตรงนี้", "Pick material / highlights / compartments to see a preview")}</p>}
      <p className="mt-1.5 text-[10.5px] text-slate-400">{t("ตัวอย่างคร่าว ๆ — AI จะเรียบเรียงตาม Theme ที่เลือก", "Rough preview — AI will arrange it by the chosen theme")}</p>
    </div>
  );
  const chip = (on: boolean) => `h-7 px-2.5 text-[12px] rounded-full border ${on ? "bg-fuchsia-50 border-fuchsia-300 text-fuchsia-700 font-medium" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`;
  const label = "block text-[12.5px] font-medium text-slate-600 mb-1";

  // ── การ์ด "AI ดูจากรูป" (วัสดุ · ขนาด/น้ำหนัก · สาย/หูหิ้ว · ใส่อะไรได้ · กล่อง · สั่งทำตามขนาด) ──
  const numOk = (v: string) => Number(v) > 0;
  const curBox = (boxes ?? []).find((b) => b.id === parcelId) ?? null;
  const photoSummary = [
    matText.map((m) => t(m.th, m.en || m.th)).join(", "),
    [sizes.size_length_cm, sizes.size_height_cm, sizes.size_thickness_cm].some(numOk) ? `${[sizes.size_length_cm, sizes.size_height_cm, sizes.size_thickness_cm].map((v) => (numOk(v) ? v : "?")).join("×")} ${t("ซม.", "cm")}` : "",
    numOk(sizes.weight_g) ? `${sizes.weight_g} ${t("ก.", "g")}` : "",
    strap.has ? t("มีสาย", "strap") : "", strap.handle ? t("มีหูหิ้ว", "handle") : "",
    curBox ? t(`กล่อง ${curBox.name}`, `box ${curBox.name}`) : "",
    photo?.pieces ?? "", photo?.pattern ?? "",
  ].filter(Boolean).join(" · ");
  const sizeName = (k: string) => SIZE_INPUTS.find((f) => f.key === k)?.label ?? k;
  const photoCard = (
    <details className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/30">
      <summary className="flex items-center gap-2 px-3 py-2 cursor-pointer list-none text-[12.5px]">
        <span className="shrink-0 font-semibold text-fuchsia-800">✨ {t("AI ดูจากรูป", "AI read from photos")}</span>
        <span className="flex-1 min-w-0 truncate text-slate-600">{photoSummary || t("ยังไม่มีข้อมูล", "nothing yet")}</span>
        {(Object.keys(differs).length > 0 || (photo?.odd_size && !oddAns)) && <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-amber-500" />}
        <span className="shrink-0 h-6 px-2 inline-flex items-center text-[11px] rounded-full border border-fuchsia-200 text-fuchsia-700 bg-white">{t("ตรวจ/แก้", "Check/edit")}</span>
      </summary>
      <div className="px-3 pb-3 pt-2.5 space-y-3 border-t border-fuchsia-100 bg-white rounded-b-lg">
        {photo?.size_from === "estimate" && aiFilled.length > 0 && (
          <p className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11.5px] text-amber-800">⚠️ {t("รูปไม่มีตัวเลขขนาดเขียนไว้ — AI ประมาณจากรูป (ป้าย “AI เดา”) ตรวจกับของจริงก่อนใช้ · ตัวเลขที่เดาจะไม่ถูกเขียนลงข้อความ", "No size numbers in the photos — AI estimated them (“AI guess”); check against the real product · guessed numbers are never written into the text")}</p>
        )}
        {Object.keys(differs).length > 0 && (
          <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11.5px] text-amber-800 space-y-1">
            <p>⚠️ {t("AI เห็นต่างจากค่าที่มีในระบบ (ไม่ได้ทับให้):", "AI sees something different from the saved value (not overwritten):")}</p>
            {Object.entries(differs).map(([k, v]) => (
              <p key={k} className="flex items-center gap-2 flex-wrap">
                <span>{sizeName(k)}: {t("ในระบบ", "saved")} <b>{sizes[k]}</b> · AI ~<b>{v}</b></span>
                <button type="button" onClick={() => { const prev = sizes[k]; setSizes((p) => ({ ...p, [k]: String(v) })); setDiffers((p) => { const n = { ...p }; delete n[k]; return n; }); toast.undo(t("ใช้ค่าของ AI แล้ว", "Using AI's value"), () => setSizes((p) => ({ ...p, [k]: prev }))); }}
                  className="h-6 px-2 text-[11px] rounded-full border border-amber-300 bg-white">{t("ใช้ค่าของ AI", "Use AI's value")}</button>
              </p>
            ))}
          </div>
        )}
        <div>
          <span className={label}>{t("วัสดุ (AI เดาจากรูป · แก้ได้)", "Material (AI guess · editable)")}</span>
          <div className="flex flex-wrap gap-1.5 items-center">
            {matText.map((m, i) => (
              <span key={`${m.th}-${i}`} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full border border-fuchsia-200 bg-fuchsia-50 text-[12px] text-fuchsia-800">
                {t(m.th, m.en || m.th)}
                <button type="button" onClick={() => { const before = matText; setMatText((p) => p.filter((_, j) => j !== i)); toast.undo(t("เอาวัสดุออกแล้ว", "Material removed"), () => setMatText(before)); }} className="w-5 h-5 rounded-full hover:bg-fuchsia-100" aria-label={t("เอาออก", "Remove")}>✕</button>
              </span>
            ))}
            <input value={matAdd} onChange={(e) => setMatAdd(e.target.value)} placeholder={t("＋ เพิ่มวัสดุ แล้วกด Enter", "＋ add material, press Enter")}
              onKeyDown={(e) => { if (e.key === "Enter" && matAdd.trim()) { e.preventDefault(); setMatText((p) => [...p, { th: matAdd.trim(), en: "" }]); setMatAdd(""); } }}
              className="h-7 w-44 px-2 text-[12px] border border-dashed border-slate-300 rounded-full" />
          </div>
          {!isBlank(current.materials) && matText.length > 0 && <p className="mt-0.5 text-[11px] text-slate-400">{t("ช่องวัสดุในระบบมีค่าอยู่แล้ว — ไม่ทับ (ใช้เป็นข้อมูลให้ AI เท่านั้น)", "Material is already set — not overwritten (only used as AI input)")}</p>}
        </div>
        {(photo?.odd_size || oddAns || stepMissing[2]) && (
          <div className="rounded-lg border border-slate-200 px-2.5 py-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[12.5px] text-slate-700 flex-1 min-w-0">{t("สั่งทำตามขนาดได้ไหม?", "Can this be made to custom size?")}{photo?.odd_size && <span className="block text-[11px] text-slate-400">{t("AI เห็นว่ารูปไม่มีขนาดชัด / มีหลายขนาด", "AI found no clear size / several sizes in the photos")}</span>}</span>
              <span className="inline-flex overflow-hidden rounded-md border border-violet-200">
                {(["yes", "no"] as const).map((v, i) => (
                  <button key={v} type="button" onClick={() => setOddAns(oddAns === v ? "" : v)} className={`h-7 px-3 text-[12px] ${i ? "border-l border-violet-200" : ""} ${oddAns === v ? "bg-violet-600 text-white" : "bg-white text-violet-700 hover:bg-violet-50"}`}>{v === "yes" ? t("ได้", "Yes") : t("ไม่ได้", "No")}</button>
                ))}
              </span>
            </div>
            {oddAns === "yes" && (
              <input value={customSize} onChange={(e) => setCustomSize(e.target.value)} placeholder={t("Custom size เช่น สั่งขนาดพิเศษได้ แจ้งทางแชต", "Custom size, e.g. made to order — message us")}
                className="mt-1.5 w-full h-9 px-2.5 text-[13px] border border-slate-200 rounded-lg" />
            )}
          </div>
        )}
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-[12.5px] font-medium text-slate-600 flex-1">{t("ขนาดสินค้า", "Product size")}</span>
                    <button type="button" onClick={() => void readSizes()} disabled={sizeBusy || !imgKeys?.length}
                      className="h-7 px-2.5 text-[12px] rounded-lg border border-fuchsia-200 text-fuchsia-700 bg-fuchsia-50 hover:bg-fuchsia-100 disabled:opacity-40 inline-flex items-center gap-1">
                      {sizeBusy && <Spinner />}{t("อ่านตัวเลขที่เขียนในรูปอีกครั้ง", "Re-read numbers written in photos")}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {SIZE_INPUTS.map((f) => (
                      <label key={f.key} className="block">
                        <span className="text-[11.5px] text-slate-500">{f.label}{aiFilled.includes(f.key) && <span className="ml-1 text-[10px] px-1 rounded bg-amber-50 text-amber-700">{photo?.size_from === "estimate" ? t("AI เดา", "AI guess") : t("จากรูป", "from photo")}</span>}</span>
                        <input value={sizes[f.key]} inputMode="decimal" onChange={(e) => setSizes((p) => ({ ...p, [f.key]: e.target.value.replace(/[^\d.]/g, "") }))}
                          className={`w-full h-9 px-2.5 text-[13px] border rounded-lg tabular-nums ${sizes[f.key] !== curStr(f.key) ? "border-sky-300 bg-sky-50/40" : "border-slate-200"}`} />
                      </label>
                    ))}
                  </div>
                  {sizeMsg && <p className="mt-1 text-[11.5px] text-slate-500">{sizeMsg}</p>}
                  <p className="mt-0.5 text-[11px] text-slate-400">{t("ช่องสีฟ้า = เปลี่ยนจากเดิม · ป้าย “AI เดา” = ประมาณจากรูป ตรวจกับของจริงก่อนใช้ · ช่องที่มีค่าอยู่แล้ว AI ไม่ทับ", "Blue = changed · “AI guess” = estimated from photos, check first · AI never overwrites filled fields")}</p>
                </div>

                {/* สาย / หูกระเป๋า — AI ดูรูปแล้วติ๊กให้ก่อน (ปุ่ม ✨ ด้านบน) · ความยาวเอาเฉพาะตัวเลขที่เขียนในรูป · แก้ได้ */}
                <div>
                  <span className={label}>
                    {t("สาย / หูกระเป๋า", "Strap / handle")}
                    {strap.byAi && <span className="ml-1.5 text-[10.5px] font-normal px-1.5 rounded bg-emerald-50 text-emerald-700">{t("AI ดูจากรูปแล้ว — ตรวจอีกที", "AI checked the images — please verify")}</span>}
                  </span>
                  <label className="flex items-center gap-2 text-[12.5px] text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={strap.has} onChange={(e) => setStrap((p) => ({ ...p, has: e.target.checked }))} className="h-4 w-4 accent-fuchsia-600" />
                    {t("มีสายสะพาย / สายคล้อง", "Has a shoulder / neck strap")}
                  </label>
                  {strap.has && (
                    <div className="grid grid-cols-2 gap-2 mt-1 ml-6 max-w-sm">
                      <label className="block"><span className="text-[11.5px] text-slate-500">{t("ความยาวสาย (ซม.)", "Strap drop (cm)")}</span>
                        <input value={strap.drop} inputMode="decimal" onChange={(e) => setStrap((p) => ({ ...p, drop: e.target.value.replace(/[^\d.]/g, "") }))} className="w-full h-9 px-2.5 text-[13px] border border-slate-200 rounded-lg tabular-nums" /></label>
                      <label className="block"><span className="text-[11.5px] text-slate-500">{t("ปรับยาวได้ถึง (ซม.)", "Adjustable to (cm)")}</span>
                        <input value={strap.max} inputMode="decimal" placeholder="—" onChange={(e) => setStrap((p) => ({ ...p, max: e.target.value.replace(/[^\d.]/g, "") }))} className="w-full h-9 px-2.5 text-[13px] border border-slate-200 rounded-lg tabular-nums" /></label>
                    </div>
                  )}
                  <label className="mt-1.5 flex items-center gap-2 text-[12.5px] text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={strap.handle} onChange={(e) => setStrap((p) => ({ ...p, handle: e.target.checked }))} className="h-4 w-4 accent-fuchsia-600" />
                    {t("มีหูหิ้ว", "Has a handle")}
                  </label>
                  {strap.handle && (
                    <label className="block mt-1 ml-6 max-w-[11rem]"><span className="text-[11.5px] text-slate-500">{t("ความสูงหูหิ้ว (ซม.)", "Handle drop (cm)")}</span>
                      <input value={strap.handleDrop} inputMode="decimal" placeholder="—" onChange={(e) => setStrap((p) => ({ ...p, handleDrop: e.target.value.replace(/[^\d.]/g, "") }))} className="w-full h-9 px-2.5 text-[13px] border border-slate-200 rounded-lg tabular-nums" /></label>
                  )}
                </div>

                <div>
                  <span className={label}>{t("ใส่อะไรได้บ้าง (คิดจากขนาดด้านบน · ติ๊กแก้ได้)", "What fits (from the size above · editable)")}</span>
                  {fitRows === null ? <p className="text-[12px] text-slate-400"><Spinner /></p> : (
                    <div className="flex flex-wrap gap-1.5">
                      {fitSug.length === 0 && fitPicks.length === 0 && <span className="text-[12px] text-slate-400">{t("กรอกขนาดให้ครบ 3 ด้านก่อน ระบบจะคิดให้ว่าใส่อะไรได้", "Enter all 3 dimensions first")}</span>}
                      {fitSug.map((x) => {
                        const on = fitPicks.some((p) => p.id === x.id);
                        return (
                          <button key={x.id} type="button" onClick={() => toggleFit(x.id, x.size)} title={x.fits ? "" : t("ตามขนาดน่าจะใส่ไม่ได้", "Probably too big")}
                            className={`${chip(on)} ${!x.fits && !on ? "line-through text-slate-400" : ""}`}>
                            {on ? "✓ " : ""}{x.name}{x.size ? ` ${x.size}` : ""}
                          </button>
                        );
                      })}
                      {fitPicks.filter((p) => !fitSug.some((x) => x.id === p.id)).map((p) => (
                        <button key={p.id} type="button" onClick={() => toggleFit(p.id, p.size ?? null)} className={chip(true)}>✓ {fitName(p.id)}{p.size ? ` ${p.size}` : ""}</button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <span className={label}>{t("กล่องไปรษณีย์", "Parcel box")}</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select value={parcelId} onChange={(e) => { setParcelId(e.target.value); setParcelManual(true); }} disabled={boxes === null}
                      className="flex-1 min-w-[200px] h-9 px-2 text-[13px] border border-slate-200 rounded-lg bg-white">
                      <option value="">{t("— ไม่ระบุ —", "— none —")}</option>
                      {(boxes ?? []).filter((b) => b.is_active !== false).map((b) => <option key={b.id} value={b.id}>{boxLabel(b)}</option>)}
                    </select>
                    {parcelManual && autoBox && autoBox.id !== parcelId && (
                      <button type="button" onClick={() => { setParcelManual(false); setParcelId(autoBox.id); }} className="h-8 px-2.5 text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">
                        {t(`ใช้กล่องที่แนะนำ: ${autoBox.name}`, `Use suggested: ${autoBox.name}`)}
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {autoBox ? t(`กล่องเล็กสุดที่ใส่ได้ตามขนาด: ${boxLabel(autoBox)}`, `Smallest box that fits: ${boxLabel(autoBox)}`)
                      : Number(dims.w) > 0 && Number(dims.h) > 0 && Number(dims.d) > 0 ? t("ไม่มีกล่องที่ใหญ่พอ — เลือกเองได้", "No box is big enough — pick one")
                      : t("กรอกขนาดครบ 3 ด้าน ระบบจะเลือกกล่องให้", "Enter 3 dimensions to auto-pick a box")}
                  </p>
                </div>
      </div>
    </details>
  );
  const previewColors = skuRows.map((r) => {
    const fix = colorFixes.find((c) => c.id === r.id && c.on);
    return { code: r.code, th: fix ? fix.th : r.color_th ?? "", en: fix ? fix.en : r.color ?? "", oldTh: r.color_th ?? "", oldEn: r.color ?? "" };
  });
  const previewSize = [
    [sizes.size_length_cm, sizes.size_height_cm, sizes.size_thickness_cm].filter(numOk).length ? `${[sizes.size_length_cm, sizes.size_height_cm, sizes.size_thickness_cm].filter(numOk).join(" × ")} cm` : "",
    numOk(sizes.weight_g) ? `${sizes.weight_g} g` : "",
  ].filter(Boolean).join(" · ");
  const outLabel = (k: string) => FIELDS.find((f) => f.key === k)?.label ?? SIZE_INPUTS.find((f) => f.key === k)?.label ?? MANUAL_FIELDS.find((f) => f.key === k)?.label
    ?? ({ fits: t("ใส่อะไรได้", "What fits"), parcel_size_id: t("กล่องไปรษณีย์", "Parcel box"), brand_id: t("แบรนด์", "Brand"), collection_id: "Collection", model_name: t("ชื่อรุ่น", "Model name"), model_name_en: t("ชื่อรุ่น EN", "Model name EN"), sale_price: t("ราคาขาย", "Selling price"), fake_price: t("ราคาก่อนลด", "Price before discount"), materials: t("วัสดุ", "Material"), strap_drop_cm: t("สาย", "Strap"), strap_drop_max_cm: t("สาย (ปรับได้ถึง)", "Strap max"), handle_drop_cm: t("หูหิ้ว", "Handle") } as Record<string, string>)[k] ?? k;
  const fieldChips: [DraftFieldKey, string][] = [["name", t("ชื่อสินค้า", "Product name")], ["intro", "Introduction"], ["desc", "Description"], ["colors", t("ชื่อสี SKU", "SKU colour names")]];

  return (
    <ERPModal open onClose={onClose} size="xl" title={t("✨ ให้ AI ร่างรายละเอียดสินค้า", "✨ Let AI draft the product details")}
      description={t("3 ขั้น: ตั้งต้น → ข้อมูลสินค้า → AI ร่าง · จุดแดง = ยังขาดข้อมูลที่จำเป็น · ร่างค้างไว้จะจำให้อัตโนมัติ", "3 steps: start → product info → AI draft · red dot = required info missing · drafts are remembered")}
      footer={
        <div className="flex items-center justify-between w-full gap-2 flex-wrap">
          <span className="text-[11.5px] text-slate-400 w-full sm:w-auto">
            {res ? t(`AI ดูรูป ${res.image_count ?? 0} รูป${(res.rules_used?.length ?? 0) > 0 ? ` · ใช้กฎ: ${res.rules_used?.join(", ")}` : ""}${tpl ? ` · แม่แบบ: ${tpl.name}` : ""}`, `AI viewed ${res.image_count ?? 0} images${(res.rules_used?.length ?? 0) > 0 ? ` · rules: ${res.rules_used?.join(", ")}` : ""}${tpl ? ` · template: ${tpl.name}` : ""}`)
              : t("ค่าที่ได้จะลงในฟอร์ม ต้องกดบันทึกเองอีกที", "Results go into the form — you still press Save")}
          </span>
          {step > 0 && (
            <span className="inline-flex items-center gap-1" data-ai-mode={ai.mode}>
              {ai.canPick && <AiModePicker mode={ai.mode} setMode={ai.setMode} disabled={loading || qBusy} label={<>{t("รุ่น AI", "AI model")}{ai.name && `: ${ai.name}`}</>}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-fuchsia-200 bg-white px-2.5 text-[12.5px] text-fuchsia-700 hover:bg-fuchsia-50 disabled:opacity-50" />}
              <AiPriceTag k="ai.product_detail" model={ai.model} />
            </span>
          )}
          <div className="flex gap-2 ml-auto">
            <button onClick={onClose} className="h-9 px-3 sm:px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button>
            {step > 0 && <button onClick={() => setStep((s) => s - 1)} className="h-9 px-3 sm:px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ย้อน", "Back")}</button>}
            {step === 2 && !docs.length && !loading && (
              <button onClick={() => (canDraft ? void run() : setStep(stepMissing[0] ? 0 : 1))} className="h-9 px-3 sm:px-4 text-sm font-medium border border-fuchsia-200 text-fuchsia-700 bg-fuchsia-50 rounded-lg hover:bg-fuchsia-100">
                {t("✨ ให้ AI ร่าง", "✨ Let AI draft")}
              </button>
            )}
            <button onClick={step === 2 ? apply : goNext} disabled={loading || (step === 2 && !docs.length)}
              className={`h-9 px-3 sm:px-4 text-sm font-medium rounded-lg disabled:opacity-50 inline-flex items-center gap-2 ${step === 1 && !docs.length ? "border border-fuchsia-300 text-fuchsia-700 bg-fuchsia-50 hover:bg-fuchsia-100" : "bg-indigo-600 text-white hover:bg-indigo-700"}`}>
              {loading && step === 2 && <Spinner />}{nextLabel}
            </button>
          </div>
        </div>
      }>
      <div className="space-y-3">
        {/* ร่างค้างจากครั้งก่อน */}
        {draft.pending && (
          <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[12.5px] text-amber-800">
            <span className="flex-1 min-w-0">{t(`มีร่างค้างไว้เมื่อ ${new Date(draft.pending.at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })} — ทำต่อจากเดิมไหม?`, `You have a saved draft from ${new Date(draft.pending.at).toLocaleString()} — continue?`)}</span>
            <button type="button" onClick={() => restore(draft.take())} className="h-7 px-2.5 text-[12px] font-medium rounded-lg bg-amber-600 text-white">{t("ทำต่อ", "Continue")}</button>
            <button type="button" onClick={() => draft.discard()} className="h-7 px-2.5 text-[12px] rounded-lg border border-amber-300 bg-white">{t("เริ่มใหม่", "Start over")}</button>
          </div>
        )}

        {/* แท็บขั้นตอน — กดข้ามได้ · จุดแดง = ขาดข้อบังคับ · มือถือโชว์ชื่อเฉพาะขั้นที่อยู่ */}
        <div className="flex gap-1 overflow-x-auto -mx-1 px-1 pb-0.5">
          {STEPS.map((name, i) => {
            const on = step === i;
            const ok = i < step && !stepMissing[i];
            return (
              <button key={i} type="button" onClick={() => setStep(i)}
                className={`shrink-0 h-8 px-2.5 text-[12px] rounded-lg border inline-flex items-center gap-1 ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : ok ? "border-slate-200 text-emerald-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                <span>{ok ? "✓" : `${i + 1}.`}</span>
                <span className={on ? "" : "hidden sm:inline"}>{name}</span>
                {stepMissing[i] && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" title={t("ยังขาดข้อมูลที่จำเป็น", "Required info missing")} />}
              </button>
            );
          })}
          <button type="button" onClick={() => setLang(lang === "th" ? "en" : "th")} title={t("สลับภาษาทั้งระบบ", "Switch the whole system language")}
            className="shrink-0 ml-auto h-8 px-2.5 text-[12px] font-semibold rounded-lg border border-slate-200 hover:bg-slate-50">
            <span className={lang === "th" ? "text-violet-700" : "text-slate-400"}>TH</span><span className="text-slate-300"> / </span><span className={lang === "en" ? "text-violet-700" : "text-slate-400"}>EN</span>
          </button>
          <button type="button" onClick={() => setCfgOpen(true)} className="shrink-0 h-8 px-2.5 text-[12px] rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">
            {t("⚙ คำสั่ง AI", "⚙ AI prompt")}
          </button>
        </div>

        {/* ตั้งค่าคำสั่ง AI = ป๊อปแยก (ซ้อนบนป๊อปนี้) — ไม่กางในหน้าให้ยาว เลื่อนหาของยาก */}
        {cfgOpen && (
          <ERPModal open onClose={() => setCfgOpen(false)} size="lg"
            title={t("⚙ ตั้งค่าคำสั่ง AI", "⚙ AI prompt settings")}
            description={t("คำสั่งหลัก = ตั้งรวมทุกช่อง หรือแยกรายช่องก็ได้ (รายช่องสำคัญกว่า) · กฎตามประเภทสินค้า = ใช้เมื่อเข้าเงื่อนไขแท็ก/ชื่อ", "Main prompt: set once for all fields or per field (per-field wins) · Rules apply when tag/name matches")}
            footer={
              <div className="flex justify-end w-full">
                <button onClick={() => setCfgOpen(false)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button>
              </div>
            }>
          <div className="space-y-2">
            {/* 2 แท็บ: คำสั่งหลัก (ทุกสินค้า/ต่อแบรนด์) · กฎตามประเภทสินค้า (แท็ก/คำในชื่อ) */}
            <div className="flex gap-1 border-b border-slate-200 -mx-3 px-3 pb-1.5">
              {([["main", t("คำสั่งหลัก", "Main prompt")], ["rules", t("กฎตามประเภทสินค้า", "Rules by product type")]] as const).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setCfgTab(k)}
                  className={`h-7 px-3 text-[12.5px] font-medium rounded-lg ${cfgTab === k ? "bg-white border border-slate-200 text-slate-700" : "text-slate-500 hover:bg-white/70"}`}>
                  {label}
                </button>
              ))}
            </div>

            {cfgTab === "rules" ? (
              <RulesEditor brandId={brandId} suggestKeyword={suggestKeyword} />
            ) : (
            <>
            <ModelPicker />
            {/* เลือกว่าจะตั้งคำสั่ง "รวมทุกช่อง" หรือ "เฉพาะช่องนี้" — ช่องที่ตั้งไว้แล้วมีจุดเขียว */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
              <p className="text-[11.5px] font-medium text-slate-500">
                {t("ตั้งคำสั่งของช่องไหน", "Which field is this prompt for?")}
              </p>
              <div className="flex gap-1.5 flex-wrap">
                {([["", t("รวมทุกช่อง", "All fields")], ...CFG_FIELDS.map((f) => [f.field, f.label] as const)] as const).map(([k, label]) => {
                  const has = (cfgRows ?? []).some((r) => r.platform === platOf(k) && (r.prompt ?? "").trim());
                  // ● เขียว = บันทึกแล้ว · ● เหลือง = พิมพ์ค้างไว้ยังไม่บันทึก (สลับช่องได้ ไม่หาย)
                  const savedOf = (cfgRows ?? []).find((r) => r.platform === platOf(k) && r.brand_id === (cfgScope === "brand" ? brandId ?? null : null))?.prompt ?? "";
                  const editOf = cfgEdits[`${cfgScope}|${k}`];
                  const dirty = editOf !== undefined && editOf.trim() !== savedOf.trim();
                  const on = cfgField === k;
                  return (
                    <button key={k || "_all"} type="button" onClick={() => setCfgField(k)}
                      title={dirty ? t("พิมพ์ค้างไว้ยังไม่บันทึก", "Unsaved changes here")
                        : has ? t("ช่องนี้ตั้งคำสั่งไว้แล้ว", "This field already has a prompt")
                        : t("ยังไม่ได้ตั้งคำสั่งของช่องนี้", "No prompt set for this field yet")}
                      className={`h-7 px-2.5 text-[12px] rounded-full border inline-flex items-center gap-1 ${on
                        ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-100"}`}>
                      {dirty ? <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        : has ? <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> : null}
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                {cfgField
                  ? t(`คำสั่งนี้คุมช่องนี้ + ${CFG_FIELDS.find((f) => f.field === cfgField)?.en ?? ""} (ฝั่งอังกฤษ = แปลจากฝั่งไทยให้ตรงกัน ไม่ต้องเขียนคำสั่งซ้ำ) · มีน้ำหนักมากกว่าคำสั่งรวม`,
                      `Covers this field and its English pair (${CFG_FIELDS.find((f) => f.field === cfgField)?.en ?? ""}) — the English text is translated from the Thai · outweighs the all-fields prompt`)
                  : t("คำสั่งรวม = ใช้กับทุกช่องที่ไม่ได้ตั้งคำสั่งเฉพาะไว้", "All-fields prompt = used by every field without its own prompt")}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-white">
                <button type="button" onClick={() => setCfgScope("global")}
                  className={`h-8 px-3 text-[12px] font-medium ${cfgScope === "global" ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50"}`}>
                  {t("ค่ากลาง (ทุกแบรนด์)", "Default (all brands)")}
                </button>
                <button type="button" onClick={() => setCfgScope("brand")} disabled={!brandId}
                  title={brandId ? t("ตั้งคำสั่งเฉพาะแบรนด์ของสินค้าตัวนี้", "Set a prompt just for this product's brand") : t("สินค้าตัวนี้ยังไม่ได้ระบุแบรนด์", "This product has no brand set")}
                  className={`h-8 px-3 text-[12px] font-medium border-l border-slate-200 disabled:opacity-40 ${cfgScope === "brand" ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50"}`}>
                  {t("เฉพาะแบรนด์นี้", "This brand only")}
                </button>
              </div>
              <span className="text-[11.5px] text-slate-400">
                {cfgScope === "brand" ? t("ถ้าเว้นว่าง = ใช้ค่ากลาง", "Leave empty = use the global prompt") : t("ใช้กับสินค้าทุกแบรนด์ที่ไม่ได้ตั้งเฉพาะ", "Applies to every brand without its own prompt")}
              </span>
            </div>
            {cfgRows === null ? (
              <p className="text-[12.5px] text-slate-400 py-2"><Spinner />{t("กำลังโหลดคำสั่ง…", "Loading prompt…")}</p>
            ) : (
              <>
                <textarea value={cfgDraft} onChange={(e) => setCfgDraft(e.target.value)} rows={7}
                  placeholder={cfgField
                    ? (CFG_FIELDS.find((f) => f.field === cfgField)?.hint ?? "")
                    : t("เช่น เขียนโทนพรีเมียม เน้นงานคราฟต์ · ห้ามใช้คำว่า ถูกที่สุด · ปิดท้ายด้วยการรับประกัน", "e.g. premium, craft-focused tone · never say “cheapest” · end with the warranty")}
                  className="w-full px-3 py-2 text-[13px] leading-relaxed border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 font-mono" />
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" onClick={() => void saveCfg()} disabled={cfgBusy}
                    className="h-8 px-3 text-[12.5px] font-medium bg-slate-700 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50">
                    {cfgBusy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกคำสั่ง", "Save prompt")}
                  </button>
                  {cfgDirty && !cfgBusy && (
                    <span className="text-[11.5px] text-amber-600 font-medium">
                      {t("● ยังไม่บันทึก", "● Unsaved")}
                    </span>
                  )}
                  {!!cfgSaved.trim() && (
                    <button type="button" onClick={() => void delCfg()} disabled={cfgBusy}
                      title={t("กลับไปใช้คำสั่งรวม/ค่าในโค้ด", "Fall back to the all-fields prompt")}
                      className="h-8 px-3 text-[12.5px] border border-rose-200 text-rose-600 rounded-lg hover:bg-rose-50 disabled:opacity-50">
                      {t("ลบคำสั่งนี้", "Remove")}
                    </button>
                  )}
                  {cfgMsg && <span className="text-[12px] text-slate-500">{cfgMsg}</span>}
                </div>
                <p className="text-[11.5px] text-slate-400">
                  {t("กติกาความปลอดภัย (ห้ามแต่งข้อมูลที่ไม่เห็น · ห้ามเดาขนาด · ต้องตอบเป็น JSON) ระบบใส่ให้อัตโนมัติเสมอ ไม่ต้องเขียนเอง · แก้จากหน้ารวมได้ที่ งาน → ตั้งค่า → Prompt แคปชั่น AI", "Safety rules (no made-up details · no guessed sizes · JSON answers) are always added automatically — no need to write them · edit the global prompt at Tasks → Settings → AI caption prompt")}
                </p>
              </>
            )}
            </>
            )}
          </div>
          </ERPModal>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          {/* รูปที่ AI จะดู — ข้างซ้ายทุกขั้น (มือถือ = แถบเลื่อนด้านบน) */}
          <div className="sm:w-[168px] shrink-0">
            <ImageStrip keys={imgKeys} groups={imgGroups} max={imgMax} skip={skip} onToggleSkip={(k) => setSkip((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))} />
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            {/* ① ตั้งต้น */}
            {step === 0 && (
              <>
                <div>
                  {/* คัดลอกจากรุ่นเก่า = ปุ่มเล็ก กดแล้วเด้งป๊อปเลือกรุ่น + เลือกว่าจะดึงอะไร (เจ้าของขอ 2026-11-25) */}
                  <button type="button" onClick={() => setCopyOpen(true)}
                    className="h-8 px-3 text-[12.5px] font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
                    ⧉ {t("คัดลอกจากรุ่นเก่า", "Copy from an older model")}
                  </button>
                  <ERPModal open={copyOpen} onClose={() => { if (!copyBusy) setCopyOpen(false); }} size="sm" title={t("คัดลอกจากรุ่นเก่า", "Copy from an older model")}
                    footer={
                      <div className="flex justify-end gap-2 w-full">
                        <button type="button" onClick={() => setCopyOpen(false)} disabled={copyBusy} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
                        <button type="button" onClick={() => void doCopy().then((ok) => { if (ok) setCopyOpen(false); })} disabled={!copySrc || copyBusy || copyGroups.length === 0}
                          className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-40 inline-flex items-center gap-1.5">
                          {copyBusy && <Spinner />}{t("คัดลอก", "Copy")}
                        </button>
                      </div>
                    }>
                    <p className="text-[12px] text-slate-500 mb-1">{t("รุ่นต้นแบบ", "Source model")}</p>
                    <ParentSkuPicker value={copySrc} onChange={setCopySrc} disableCreate placeholder={t("ค้นรหัส/ชื่อรุ่น…", "Search code/name…")} />
                    <p className="text-[12px] text-slate-500 mt-3 mb-1">{t("เลือกว่าจะดึงอะไรมา", "What to bring over")}</p>
                    <div className="space-y-1">
                      {COPY_GROUPS.map((g) => {
                        const on = copyGroups.includes(g.key);
                        return (
                          <label key={g.key} className="flex items-center gap-2 text-[13px] text-slate-700 cursor-pointer">
                            <input type="checkbox" checked={on} onChange={() => setCopyGroups((p) => (on ? p.filter((x) => x !== g.key) : [...p, g.key]))} className="h-4 w-4 accent-indigo-600" />
                            {g.label}
                          </label>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[11px] text-slate-400">{t("แค่เติมลงป๊อปนี้ ยังไม่บันทึก · กด \"ย้อนกลับ\" ในแจ้งผลได้", "Only fills this popup — nothing is saved · Undo from the notice")}</p>
                  </ERPModal>
                  {refText && (
                    <p className="mt-1 text-[11.5px] text-slate-500">
                      {t(`ใช้ Description ของ ${refFrom} เป็นตัวอย่างการเขียน`, `Using ${refFrom}'s description as a writing example`)} ·{" "}
                      <button type="button" onClick={() => { setRefText(""); setRefFrom(""); }} className="text-rose-500 underline">{t("เอาออก", "Remove")}</button>
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 p-2.5">
                  <TagPicker key={tagTick} parentId={parentId} onChanged={() => setRulesTick((x) => x + 1)} onCount={setTagCount} onPicked={setPickedTags} canRule={canRule}
                    onEditRule={() => { setStep(1); if (rulesMatched.length) setRuleEditOpen(true); else setNewRuleOpen(true); }} />
                  {tagCount === 0 && <p className="mt-1 text-[11.5px] text-rose-600">{t("● จำเป็น: ติดแท็กประเภทสินค้าอย่างน้อย 1 แท็ก — AI จะรู้ว่าเป็นสินค้าอะไรและเข้ากฎที่ตั้งไว้", "● Required: add at least one product-type tag")}</p>}
                  {rulesMatched.length > 0 && (
                    <p className="mt-1.5 text-[12px] text-emerald-700">
                      ✓ {t(`เข้ากฎ "${rulesMatched.map((r) => r.name).join(", ")}" → มีหัวข้อที่ต้องตอบ ${topics.length} ข้อในขั้นถัดไป`, `Matches rule "${rulesMatched.map((r) => r.name).join(", ")}" → ${topics.length} questions next`)}
                    </p>
                  )}
                </div>

                <div>
                  <span className={label}>{t("Theme = ชุดแม่แบบ (ลำดับหัวข้อ + รูปแบบ Description)", "Theme = template (heading order + description format)")}</span>
                  {setup
                    ? <TemplatePicker setup={setup} save={saveSetup} value={tplId} onChange={setTplId} brandId={brandId} canEdit={canTpl} />
                    : <p className="text-[12px] text-slate-400"><Spinner /> {t("กำลังโหลดแม่แบบ…", "Loading templates…")}</p>}
                </div>

                <div>
                  <span className={label}>{t("สไตล์การเขียน", "Writing style")}</span>
                  <div className="flex gap-1.5 flex-wrap">
                    {WRITE_STYLES.map((w) => <button key={w.id} type="button" onClick={() => setStyle(w.id)} className={chip(style === w.id)}>{style === w.id ? "✓ " : ""}{t(w.th, w.en)}</button>)}
                  </div>
                </div>
                <label className="flex items-start gap-2 text-[12.5px] text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={examples} onChange={(e) => setExamples(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
                  <span>{t("อ่าน 10 รุ่นก่อนหน้าเป็นตัวอย่าง", "Read the 10 previous models as examples")}
                    <span className="block text-[11px] text-slate-400">{t("รหัสขึ้นต้นเหมือนกัน เลขน้อยกว่า · อ่านแค่ข้อความ", "Same code prefix, lower numbers · text only")}</span></span>
                </label>
                <div className="rounded-lg border border-slate-200">
                  <button type="button" onClick={() => setSettingsOpen((v) => !v)} className="w-full flex items-center gap-2 px-3 py-2 text-left text-[12.5px] text-slate-600 hover:bg-slate-50">
                    <span className="shrink-0">⚙ {t("ตั้งค่า: ให้ AI เขียนอะไร", "Settings: what AI writes")}</span>
                    <span className="min-w-0 truncate text-[11.5px] text-slate-400">{fieldChips.filter(([k]) => pickFields.includes(k)).map(([, lb]) => lb).join(" · ")}</span>
                    <span className="ml-auto text-slate-400">{settingsOpen ? "▴" : "▾"}</span>
                  </button>
                  {settingsOpen && (
                    <div className="border-t border-slate-100 px-3 py-2.5 space-y-2">
                      <div className="flex gap-1.5 flex-wrap">
                        {fieldChips.map(([k, lb]) => {
                          const on = pickFields.includes(k);
                          const lastText = on && k !== "colors" && pickFields.filter((f) => f !== "colors").length === 1;
                          return <button key={k} type="button" disabled={lastText} onClick={() => setPickFields((p) => (on ? p.filter((x) => x !== k) : [...p, k]))} className={`${chip(on)} disabled:opacity-60`}>{on ? "✓ " : ""}{lb}</button>;
                        })}
                      </div>
                      <p className="text-[11px] text-slate-400">{t("ข้อความได้ทั้งไทยและอังกฤษ · ชื่อสี SKU = เติมเฉพาะฝั่งที่ว่าง · Name Platform ระบบต่อให้เองจาก Collection/ชื่อรุ่น", "Text comes in Thai and English · SKU colours fill only the empty side · Name Platform is built from Collection/model name")}</p>
                      <div className="flex gap-1.5 flex-wrap">
                        <button type="button" onClick={saveMyDefaults} className="h-7 px-2.5 text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">{t("บันทึกเป็นค่าเริ่มของฉัน", "Save as my default")}</button>
                        {canTpl && <button type="button" onClick={() => void saveAllDefaults()} className="h-7 px-2.5 text-[12px] rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-50">{t("ตั้งเป็นค่าเริ่มของทุกคน", "Default for everyone")}</button>}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ② ข้อมูลสินค้า — ส่วนจุดเด่นเดิมกางเมื่อติ๊ก "ใส่จุดเด่นเอง" */}
            {step === 1 && (
              <ProductInfoStep catSuggest={catSuggest} info={info} setInfo={setInfo} current={current} setup={setup} saveSetup={saveSetup} canTpl={canTpl} canPrice={canPrice}
                ownHighlights={ownHighlights} setOwnHighlights={setOwnHighlights} highlights={<>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[12.5px] font-semibold text-slate-700 flex-1 min-w-0">
                    {t("หัวข้อที่ต้องตอบ", "Questions to answer")}
                    {rulesMatched.length > 0 && <span className="ml-1.5 text-[11.5px] font-normal text-slate-400">({t("จากกฎ", "from rule")}: {rulesMatched.map((r) => r.name).join(", ")})</span>}
                  </span>
                  {canRule && rulesMatched.length > 0 && !ruleEditOpen && (
                    <button type="button" onClick={() => setRuleEditOpen(true)} className="h-7 px-2.5 text-[12px] rounded-lg border border-violet-200 text-violet-700 bg-white hover:bg-violet-50">
                      {t("⚙ ตั้งค่าประเภทนี้", "⚙ Set up this type")}
                    </button>
                  )}
                  {/* ยังไม่เข้ากฎใด → สร้างกฎประเภทจากแท็กที่ติดอยู่ได้เลย */}
                  {canRule && rulesMatched.length === 0 && pickedTags.length > 0 && !newRuleOpen && (
                    <button type="button" onClick={() => setNewRuleOpen(true)} className="h-7 px-2.5 text-[12px] rounded-lg border border-violet-300 text-violet-700 bg-violet-50 hover:bg-violet-100">
                      {t(`＋ สร้างกฎประเภท “${pickedTags[pickedTags.length - 1].name}”`, `＋ Create a rule for “${pickedTags[pickedTags.length - 1].name}”`)}
                    </button>
                  )}
                </div>
                {ruleEditOpen || newRuleOpen ? (
                  <RuleQuickEditor rules={rulesMatched}
                    newRule={newRuleOpen ? { name: pickedTags[pickedTags.length - 1]?.name ?? "", tag_ids: pickedTags.map((x) => x.id) } : null}
                    slotItems={(slotItems ?? []).map((x) => ({ id: x.id, name: x.name }))} centralHighlights={phraseItems.map((x) => x.name)}
                    onSaved={() => setRulesTick((x) => x + 1)} onClose={() => { setRuleEditOpen(false); setNewRuleOpen(false); }} />
                ) : topics.length === 0 ? (
                  <p className="text-[12px] text-slate-400">
                    {rulesMatched.length === 0
                      ? pickedTags.length
                        ? t("สินค้านี้ยังไม่เข้ากฎประเภทใด — กด “สร้างกฎประเภท” ด้านบนเพื่อตั้งหัวข้อ/จุดเด่น/ชนิดช่อง", "No type rule yet — press “Create a rule” above")
                        : t("ยังไม่ได้ติดแท็กประเภทสินค้า — ติดแท็กในขั้นแรกก่อน", "No product-type tag yet — add one in step 1")
                      : t("กฎนี้ยังไม่มีหัวข้อที่ต้องตอบ", "This rule has no questions yet")}
                  </p>
                ) : (
                  <div className="space-y-1.5" data-topic-rows>
                    {topics.map((x) => {
                      const cur = answers[x.th] ?? "";
                      const req = !extras.optional_topics.includes(x.th);
                      const miss = req && isBlank(cur);
                      // รายการย่อย (กางเมื่อตอบตรงเงื่อนไข) + ปุ่ม ⚙ แก้รายการย่อย — เจ้าของขอ 2026-11-25
                      const sub = subOf(x.th);
                      const subOn = sub && subActive(sub, x.options, cur);
                      const picks = subPick[x.th] ?? [];
                      const ph = subOn ? subPhrase(sub, picks, t("th", "en") === "en" ? "en" : "th") || subPhrase(sub, picks, "th") : "";
                      const gear = canRule ? (
                        <button type="button" onClick={() => setSubEdit((v) => (v === x.th ? null : x.th))} title={t("ตั้งรายการย่อย", "Set sub-items")} aria-label={t("ตั้งรายการย่อย", "Set sub-items")}
                          className={`shrink-0 h-7 w-7 rounded-md hover:bg-slate-100 ${subEdit === x.th ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}>⚙</button>
                      ) : null;
                      const below = (
                        <>
                          {subOn && (
                            <div className="border-t border-dashed border-slate-200 px-2.5 pt-1 pb-1.5 sm:pl-6" data-topic-subs>
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                                {sub.items.map((it) => (
                                  <label key={it.label} className="inline-flex items-center gap-1.5 py-0.5 text-[12.5px] text-slate-700 cursor-pointer">
                                    <input type="checkbox" checked={picks.includes(it.label)} className="h-4 w-4 accent-violet-600"
                                      onChange={() => setSubPick((p) => { const c = p[x.th] ?? []; return { ...p, [x.th]: c.includes(it.label) ? c.filter((y) => y !== it.label) : sub.items.map((y) => y.label).filter((y) => y === it.label || c.includes(y)) }; })} />
                                    {it.label}
                                  </label>
                                ))}
                              </div>
                              {ph && <p className="mt-0.5 text-[11.5px] text-emerald-700">→ “{ph}” <span className="ml-1 text-[10px] px-1.5 rounded bg-emerald-50">{t("ใส่จุดเด่นให้", "added to highlights")}</span></p>}
                            </div>
                          )}
                          {subEdit === x.th && (
                            <TopicSubInline value={sub} options={x.options} onSave={(s) => saveTopicSub(x.th, x.rule, s)} onClose={() => setSubEdit(null)} />
                          )}
                        </>
                      );
                      // มี 2 ตัวเลือก (Yes/No · กันน้ำ/ไม่กันน้ำ) = บรรทัดเดียวสั้น ๆ · พิมพ์เองได้ที่ ✎ (เจ้าของขอ 2026-11-25)
                      if (x.options.length === 2 && typeTopic !== x.th) {
                        const custom = cur.trim() && !x.options.includes(cur.trim());
                        return (
                          <div key={x.th} className={`rounded-lg border ${miss ? "border-rose-200 bg-rose-50/30" : "border-slate-200"}`}>
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-2 py-1.5">
                            <span className="flex-1 min-w-0 text-[12.5px] text-slate-700 leading-snug">{topicLabel(x)}{req && <span className="text-rose-500"> *</span>}
                              {custom && <span className="block text-[11px] text-violet-700 truncate">“{cur}”</span>}
                            </span>
                            <span className="inline-flex shrink-0 overflow-hidden rounded-md border border-violet-200">
                              {x.options.map((op, oi) => {
                                const on = cur.trim() === op;
                                const shown = t("th", "en") === "en" && x.optionsEn[oi] ? x.optionsEn[oi] : op;
                                return <button key={op} type="button" onClick={() => setAnswers((p) => ({ ...p, [x.th]: on ? "" : op }))}
                                  className={`h-7 px-2.5 text-[12px] ${oi > 0 ? "border-l border-violet-200" : ""} ${on ? "bg-violet-600 text-white" : "bg-white text-violet-700 hover:bg-violet-50"}`}>{shown}</button>;
                              })}
                            </span>
                            <button type="button" onClick={() => setTypeTopic(x.th)} title={t("พิมพ์คำตอบเอง", "Type an answer")} aria-label={t("พิมพ์คำตอบเอง", "Type an answer")}
                              className="shrink-0 h-7 w-7 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600">✎</button>
                            {gear}
                          </div>
                          {below}
                          </div>
                        );
                      }
                      return (
                        <div key={x.th} className={`rounded-lg border ${miss ? "border-rose-200 bg-rose-50/30" : "border-slate-200"}`}>
                        <div className="p-2">
                          <p className="text-[12px] text-slate-600 mb-1 flex items-center">{topicLabel(x)}{req && <span className="text-rose-500"> *</span>}<span className="flex-1" />{gear}</p>
                          {x.options.length > 0 && (
                            <div className="flex flex-wrap gap-1 mb-1">
                              {x.options.map((op, oi) => {
                                const on = cur.trim() === op;
                                const shown = t("th", "en") === "en" && x.optionsEn[oi] ? x.optionsEn[oi] : op;
                                return <button key={op} type="button" onClick={() => setAnswers((p) => ({ ...p, [x.th]: on ? "" : op }))} title={x.optionsEn[oi] && shown === op ? x.optionsEn[oi] : undefined}
                                  className={`h-6 px-2 text-[11.5px] rounded-full border ${on ? "bg-violet-600 border-violet-600 text-white" : "bg-white border-violet-200 text-violet-700 hover:bg-violet-50"}`}>{shown}</button>;
                              })}
                            </div>
                          )}
                          <input value={cur} onChange={(e) => setAnswers((p) => ({ ...p, [x.th]: e.target.value }))} placeholder={t("หรือพิมพ์คำตอบ…", "or type an answer…")}
                            autoFocus={typeTopic === x.th} onBlur={() => { if (typeTopic === x.th) setTimeout(() => setTypeTopic((v) => (v === x.th ? null : v)), 200); }}
                            className="w-full h-8 px-2 text-[12.5px] border border-slate-200 rounded-md bg-white" />
                        </div>
                        {below}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* วัสดุ (ของกลาง MaterialQuickPick — เหมือนป๊อปแทรกรายละเอียด) · เลือกวัสดุที่เข้ากติกา = ติ๊กจุดเด่นให้เอง */}
                <div>
                  <span className={label}>
                    {t("วัสดุ", "Material")}
                    {canTpl && <button type="button" onClick={() => setMatRuleOpen((v) => !v)} className="ml-2 text-[11px] font-normal text-indigo-600 underline">{t("⚙ กติกาวัสดุ → จุดเด่น", "⚙ Material → highlight rules")}</button>}
                  </span>
                  <MaterialQuickPick items={matList} value={mats} onChange={setMats} lang={t("th", "en") === "en" ? "en" : "th"}
                    hint={typeof current.materials === "string" && current.materials.trim() ? current.materials.replace(/\s+/g, " ").trim() : null} />
                  {matAutoHl.length > 0 && (
                    <p className="mt-1 text-[11.5px] text-emerald-700">✓ {t("ติ๊กจุดเด่นให้จากวัสดุ:", "Auto-ticked from material:")} {matAutoHl.map((x) => t(x.highlight, x.highlight_en || x.highlight)).join(", ")}</p>
                  )}
                  {matRuleOpen && setup && <MaterialRuleEditor rules={setup.material_rules} onSave={saveMatRules} />}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3 items-start">
                <div>
                  <span className={label}>
                    {t("จุดเด่น (ติ๊กเลือก)", "Highlights (tick)")}
                    <span className="ml-1.5 text-[11px] font-normal text-slate-400">{hlChoices.fromType ? t("· ชุดของประเภทนี้", "· this type's set") : t("· จากคลังกลาง (ตั้งชุดของประเภทได้ที่ ⚙)", "· from the shared library (set per type via ⚙)")}</span>
                  </span>
                  {/* checklist โชว์ภาษาที่ใช้อยู่ภาษาเดียว (เจ้าของขอ 2026-11-25) · EN จากกฎ / คลังกลาง / AI / กติกาวัสดุ — ไม่มี EN = โชว์ไทย */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5 rounded-lg border border-slate-200 px-2.5 py-1.5">
                    {[...new Set([...hlChoices.list, ...aiHl, ...hl])].map((h) => {
                      const shown = t(h, hlEn(h) || h);
                      const on = hl.includes(h);
                      const auto = on && matAutoHl.some((x) => x.highlight === h);
                      const autoSub = on && subAutoHl.some((x) => x.th === h);
                      return (
                        <label key={h} className="flex items-start gap-2 py-1 cursor-pointer">
                          <input type="checkbox" checked={on} onChange={() => toggleHl(h)} className="mt-0.5 h-4 w-4 accent-fuchsia-600 shrink-0" />
                          <span className="min-w-0">
                            <span className={`block text-[12.5px] ${on ? "text-slate-800 font-medium" : "text-slate-600"}`}>{aiHl.includes(h) && !hlChoices.list.includes(h) ? "✨ " : ""}{shown}</span>
                            {auto && <span className="inline-block mt-0.5 text-[10px] px-1.5 rounded bg-emerald-50 text-emerald-700">{t("อัตโนมัติจากวัสดุ", "auto from material")}</span>}
                            {autoSub && <span className="inline-block mt-0.5 text-[10px] px-1.5 rounded bg-emerald-50 text-emerald-700">{t("อัตโนมัติจากรายการย่อย", "auto from sub-items")}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {aiHlAllowed && (
                      <button type="button" onClick={() => void askAiHl()} disabled={aiHlBusy} className="h-7 px-2.5 text-[12px] rounded-full border border-dashed border-fuchsia-300 text-fuchsia-700 hover:bg-fuchsia-50 disabled:opacity-50 inline-flex items-center gap-1">
                        {aiHlBusy && <Spinner />}{t("✨ AI ดูรูปแล้วแนะนำ", "✨ AI suggests from images")}
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <input value={hlInput} onChange={(e) => setHlInput(e.target.value)} placeholder={t("พิมพ์จุดเด่นเอง แล้วกด Enter", "Type a highlight and press Enter")}
                      onKeyDown={(e) => { if (e.key === "Enter" && hlInput.trim()) { e.preventDefault(); setHl((p) => [...new Set([...p, hlInput.trim()])]); setHlInput(""); } }}
                      className="flex-1 h-8 px-2.5 text-[12.5px] border border-slate-200 rounded-lg" />
                  </div>
                </div>
                {/* ตัวอย่าง Description แบบบรรทัด — PC ข้างขวา · มือถือพับไว้ (เจ้าของเลือก 2026-11-25) */}
                <div className="hidden lg:block lg:sticky lg:top-0">{descPreview}</div>
                <details className="lg:hidden rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <summary className="text-[12px] text-slate-600 cursor-pointer">{t("ดูตัวอย่าง Description", "Show Description preview")}</summary>
                  <div className="mt-1.5">{descPreview}</div>
                </details>
                </div>

                <div>
                  <span className={label}>
                    {t("จำนวนช่อง", "Compartments")}
                    {extras.slot_ids.length > 0 && slotItems && (
                      <button type="button" onClick={() => setShowAllSlots((v) => !v)} className="ml-2 text-[11px] font-normal text-indigo-600 underline">
                        {showAllSlots ? t("โชว์เฉพาะของประเภทนี้", "Show this type only") : t(`ดูทั้งหมด (${slotItems.length} ชนิด)`, `Show all (${slotItems.length})`)}
                      </button>
                    )}
                  </span>
                  {slotItems === null ? <p className="text-[12px] text-slate-400"><Spinner /></p>
                    : slotItems.length === 0 ? <p className="text-[12px] text-slate-400">{t("ยังไม่มีชนิดช่องในคลังกลาง (ตั้งได้ที่ป๊อปแทรกรายละเอียด)", "No compartment types yet")}</p>
                    : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {visibleSlots(slotItems, extras.slot_ids, slots, showAllSlots).map((s) => {
                          const n = slots[s.id] ?? 0;
                          const set = (v: number) => setSlots((p) => { const c = { ...p }; if (v > 0) c[s.id] = v; else delete c[s.id]; return c; });
                          return (
                            <div key={s.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${n > 0 ? "border-fuchsia-200 bg-fuchsia-50/40" : "border-slate-200"}`}>
                              <span className="flex-1 min-w-0 truncate text-[12.5px] text-slate-700">{t(s.name, s.name_en || s.name)}</span>
                              <button type="button" onClick={() => set(Math.max(0, n - 1))} className="w-6 h-6 rounded border border-slate-200 text-slate-500" aria-label={t("ลด", "Less")}>−</button>
                              {/* พิมพ์ตัวเลขได้ (0-99) · มือถือขึ้นแป้นตัวเลข · ± ยังกดได้ */}
                              <input value={n ? String(n) : ""} placeholder="0" inputMode="numeric" aria-label={t(`จำนวน ${s.name}`, `Count of ${s.name}`)}
                                onChange={(e) => { const v = Number(e.target.value.replace(/[^0-9]/g, "").slice(0, 2)); set(Number.isFinite(v) ? Math.min(99, v) : 0); }}
                                onFocus={(e) => e.currentTarget.select()}
                                className="w-11 h-7 text-center text-[12.5px] tabular-nums border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-fuchsia-100 focus:border-fuchsia-300" />
                              <button type="button" onClick={() => set(Math.min(99, n + 1))} className="w-6 h-6 rounded border border-slate-200 text-slate-500" aria-label={t("เพิ่ม", "More")}>＋</button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>

                <div>
                  <span className={label}>{t("บอกใบ้เพิ่ม (ไม่บังคับ)", "Extra hints (optional)")}</span>
                  <input value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={500}
                    placeholder={t("เช่น เหมาะกับนักศึกษา ใส่ไปทำงานได้", "e.g. good for students and work")}
                    className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg" />
                </div>
              </>} />
            )}

            {/* ③ AI ร่าง (draft-editor) */}
            {step === 2 && (
              <>
                {err && <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-[13px] text-rose-700">{err}</div>}
                {loading && <p className="py-4 text-center text-sm text-slate-400"><Spinner />{t("AI กำลังดูรูปและเขียน ~15-30 วินาที…", "AI is reading the photos and writing ~15-30 s…")}</p>}
                {!docs.length && !loading && !err && (
                  <p className="py-8 text-center text-sm text-slate-400">
                    {canDraft
                      ? t(`กด “✨ ให้ AI ร่าง”${tpl ? ` · แม่แบบ "${tpl.name}"` : ""}`, `Press “✨ Let AI draft”${tpl ? ` · template "${tpl.name}"` : ""}`)
                      : t("ยังขาดข้อมูลที่จำเป็นในขั้นที่มีจุดแดง — กรอกให้ครบก่อน", "Fill the steps with a red dot first")}
                  </p>
                )}
                {docs.length > 0 && <CentralCategoryChoice suggest={catSuggest} value={info.platform_category_id} onPick={(id) => setInfo((p) => ({ ...p, platform_category_id: id }))} />}
                {docs.length > 0 && (
                  <DraftEditor brandId={info.brand_id || brandId || null} current={current} docs={docs} ver={Math.min(ver, docs.length - 1)} setDocs={setDocs} setVer={setVer}
                    colorFixes={colorFixes} setColorFixes={setColorFixes} partBody={baseBody} onRedoAll={(h) => void run({ hint: h })} busyAll={loading}
                    shortReason={shortReason} warranty={info.warranty} price={{ sale: info.sale_price, fake: info.fake_price }}
                    coverKey={(imgKeys ?? []).find((k) => !skip.includes(k)) ?? null} skuColors={previewColors} sizeText={previewSize} photoCard={photoCard} />
                )}
                {docs.length > 0 && !loading && (
                  <>
            {/* ❓ AI ถามกลับ — ตอบแล้วให้คิดใหม่ ข้อความจะแม่นขึ้น */}
            {(res?.questions?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-violet-200 overflow-hidden">
                <div className="px-3 py-2 bg-violet-50 border-b border-violet-200">
                  <p className="text-[12.5px] font-semibold text-violet-800">{t("❓ AI มีเรื่องที่ไม่แน่ใจ — ตอบแล้วจะเขียนได้แม่นขึ้น", "❓ AI is unsure about a few things — answering makes it more accurate")}</p>
                  <p className="text-[11.5px] text-violet-700 mt-0.5">{t("ตอบเท่าที่รู้ ข้อไหนไม่รู้ปล่อยว่างได้ · ข้อความด้านบนใช้ได้เลยถ้าไม่อยากตอบ", "Answer what you know, leave the rest blank · the text above is usable as-is")}</p>
                </div>
                <div className="p-3 space-y-2">
                  {/* คำถามแสดงตามภาษาหน้าจอ (AI ส่งมาทั้งไทย/อังกฤษ) · คำตอบผูกกับคำถามฉบับไทยเสมอ
                      เพื่อให้สลับภาษาแล้วคำตอบที่พิมพ์ไว้ไม่หาย */}
                  {/* ชนิดคำตอบ (เจ้าของเลือก 2026-12-13 รอบ 2): ใช่/ไม่ใช่ = ปุ่ม (+ ไม่แน่ใจ · กดซ้ำ = ยกเลิก) · ตัวเลข = ช่องตัวเลข + หน่วย · อื่น ๆ = ช่องพิมพ์ */}
                  {(res?.questions ?? []).map((q, i) => {
                    const label = t("th", "en") === "en" ? ((res?.questions_en ?? [])[i] || q) : q;
                    const qt = qTypeAt(q, i);
                    const val = answers[q] ?? "";
                    const set = (v: string) => setAnswers((p) => ({ ...p, [q]: v }));
                    const sentNow = !!sentQa[q] && sentQa[q].raw === val.trim();
                    const sentTag = sentNow && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-emerald-600 whitespace-nowrap"><Icon name="check" size={11} />{t("ส่งให้ AI แล้ว", "Sent to AI")}</span>
                    );
                    if (qt.kind === "yesno") {
                      const opts = [
                        { key: "yes", label: ANSWER_YES, label_en: "Yes" },
                        { key: "no", label: ANSWER_NO, label_en: "No" },
                        { key: "unsure", label: ANSWER_UNSURE, label_en: "Not sure" },
                      ] as const;
                      const cur = opts.find((o) => o.label === val.trim())?.key ?? null;
                      return (
                        <div key={q} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                          <p className="flex-1 text-[12.5px] text-slate-600">{label}{sentTag}</p>
                          <Choice use="one" collapseAt={false} collapseAtMobile={false} options={opts.map((o) => ({ ...o }))} value={cur}
                            onChange={(k) => { const th = opts.find((o) => o.key === k)?.label ?? ""; set(val.trim() === th ? "" : th); }} />
                        </div>
                      );
                    }
                    if (qt.kind === "number") {
                      const unit = t(qt.unit, qt.unit_en || qt.unit);
                      return (
                        <div key={q} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                          <label htmlFor={`aiq-${i}`} className="flex-1 text-[12.5px] text-slate-600">{label}{sentTag}</label>
                          <span className="flex items-center gap-1.5">
                            <input id={`aiq-${i}`} type="number" inputMode="decimal" min={0} step="any" value={val} onChange={(e) => set(e.target.value)}
                              placeholder={t("ตัวเลข", "Number")}
                              className="w-28 h-8 px-2.5 text-[13px] text-right border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-100 focus:border-violet-300" />
                            {unit && <span className="text-[12.5px] text-slate-500">{unit}</span>}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div key={q}>
                        <label htmlFor={`aiq-${i}`} className="block text-[12.5px] text-slate-600 mb-1">{label}{sentTag}</label>
                        <input id={`aiq-${i}`} value={val} onChange={(e) => set(e.target.value)}
                          placeholder={t("พิมพ์คำตอบ…", "Type your answer…")}
                          className="w-full h-8 px-2.5 text-[13px] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-100 focus:border-violet-300" />
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                    <button type="button" onClick={() => void redraftFromAnswers()}
                      disabled={loading || qBusy || !qChanged}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-[12.5px] font-medium rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-40">
                      {qBusy ? <Spinner size={12} /> : <Icon name="check" size={13} />}
                      {t("ตอบแล้ว ให้คิดใหม่", "Answered — redraft")}
                    </button>
                    <span className="text-[11.5px] text-slate-500">{t("ไม่ส่งรูปซ้ำ · บรรทัดที่กดชอบเก็บไว้ · ย้อนฉบับเดิมได้", "No photos re-sent · liked lines kept · previous version kept")}</span>
                  </div>
                </div>
              </div>
            )}

            {/* 💡 ควรเติมข้อมูลในระบบ */}
            {(res?.suggestions?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                <p className="text-[12.5px] font-semibold text-slate-600 mb-1">{t("💡 ควรเติมข้อมูลพวกนี้ในระบบ จะได้ไม่ต้องตอบซ้ำทุกครั้ง", "💡 Fill these into the system so you don't answer every time")}</p>
                <ul className="space-y-0.5">
                  {(res?.suggestions ?? []).map((s) => (
                    <li key={s} className="text-[12.5px] text-slate-500">• {s}</li>
                  ))}
                </ul>
              </div>
            )}

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[12px] text-slate-600">
                      <b className="font-semibold">{t("จะลงฟอร์ม", "Will go into the form")}:</b>{" "}
                      {outCount === 0 && !colorFixes.some((c) => c.on) ? t("ยังไม่มีอะไรเปลี่ยน", "nothing changed yet") : [...Object.keys(output()).map(outLabel), ...(colorFixes.some((c) => c.on) ? [t(`ชื่อสี ${colorFixes.filter((c) => c.on).length} SKU (บันทึกทันที)`, `${colorFixes.filter((c) => c.on).length} SKU colour names (saved right away)`)] : [])].join(" · ")}
                      <span className="block mt-0.5 text-slate-400">{t("ข้อความลงฟอร์มเฉย ๆ ต้องกดบันทึกในฟอร์มอีกที", "Text only fills the form — you still press Save")}</span>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </ERPModal>
  );
}
