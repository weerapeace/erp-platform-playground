"use client";

/**
 * ป๊อปอัป "ข้อมูลสินค้า" กลางจอ — ฟอร์มเดียวใช้ทั้ง "เพิ่มสินค้าใหม่" และ "แก้ไข" (สเปกนับสต๊อก C + E5-E7 · 2026-12-09)
 *   ลำดับช่อง: รูป (ลากวาง/Ctrl+V) → ประเภท · สถานะ → รหัส SKU (+ดูรายการที่ใช้ประเภทนี้) → ชื่อ
 *             → ตัวเลือก | หน่วย | ราคาขาย → Parent SKU → กว้าง/ยาว/สูง → วงในแนวนอน/แนวตั้ง · น้ำหนัก
 *             → ร้านค้า + ราคาซื้อ (สกุลเงินตามร้าน แก้เองได้) → แท็ก → หมายเหตุ
 *   หัวป๊อป: ไอคอน Copy จากสินค้าอื่น (สินค้าในชั้นที่นับ / SKU ใน Parent เดียวกัน / ค้นเอง) → ป๊อปเทียบ "ค่าตอนนี้ → จะเปลี่ยนเป็น"
 *            ติ๊กเฉพาะค่าที่ต่าง → ใส่ลงฟอร์ม (ยังไม่บันทึก · ย้อนกลับได้)
 *   ประเภท = OptionPicker inlineManage (เพิ่ม/เปลี่ยนชื่อ/ลบในดรอปดาวน์เลย) · ไม่มีไอคอนตั้งค่าประเภทแล้ว
 *   พูดกรอก เฉพาะตอนเพิ่มสินค้าใหม่ (mode "new") · บันทึก = Ctrl+S / Ctrl+Enter (SaveButton กลาง) · ปิดที่ยังไม่บันทึก = ERPModal ถามก่อน
 * ไฟล์นี้ไม่บันทึกเอง (ยกเว้นปุ่มอนุมัติ) — คนเปิดส่ง onSave มาว่าจะเก็บที่ไหน (หน้านับ / ร่างในรอบ / สินค้าใหม่)
 * โหลดแบบ dynamic ตอนกดเปิดเท่านั้น (default export) — หน้านับไม่ต้องแบกฟอร์มนี้ตอนเปิดหน้า
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OptionGroupChips, OptionPicker, TypeTagSuggest, notInGroup, swapTypeTags, useOptions } from "@/components/option-manager";
import { SupplierPicker, usePartnerSuppliers } from "@/components/supplier-picker";
import { SupplierWizard } from "@/components/supplier-wizard";
import { SkuPicker, ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useT } from "@/components/i18n";
import { ProductPhotoReadButton } from "@/components/product-photo-read";
import { PHOTO_SLOTS, PHOTO_SLOT_LABEL, type PhotoReadResult, type PhotoSlot } from "@/lib/product-photo-read";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useVoiceInput } from "@/components/voice-assistant/use-voice-input";
import { apiFetch } from "@/lib/api";
import {
  DEFAULT_NAME_PATTERN, EMPTY_DRAFT, ITEM_CONDITIONS, NAME_PARTS, STICKY_KEYS, composeName, dataToDraft, invalidNumbers, normCode, normName,
  parseVoiceLocal, unitLabel, type NamePart, type NpDraft,
} from "@/lib/count-new-product";
import type { OptionItem } from "@/lib/option-kinds";
import { FILL_RULES_DEFAULT, cleanFillRules, fillTone, type FillField, type FillRules } from "@/lib/stock-count-fill-rules";
import { clearSticky, loadLastDraft, loadSticky, saveLastDraft } from "./np-sticky";
import { SIZE_GRID, SizeCell, SuggestChips, USAGE_GROUP } from "./count-form-bits";
import { useUploadResize } from "@/components/upload-resize";
import { ImageDropBox } from "@/components/upload-resize/drop-box";
import { applyResize } from "@/lib/upload-resize-apply";

const API = "/api/inventory/count/new-product";
async function npPost<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const res = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `เซิร์ฟเวอร์ตอบผิดรูปแบบ (${res.status})` }));
  if (!res.ok || j.error) throw new Error(j.error || `ทำไม่สำเร็จ (${res.status})`);
  return j as T;
}
const r2thumb = (key: string | null | undefined, w = 120) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : "");

// ── ช่อง ต้องมี/ควรมี (สเปก A5 · ตั้งค่าที่ /api/inventory/count/fill-rules · โหลดครั้งเดียวต่อหน้า) ──
let fillCache: FillRules | null = null;
function useFillRules(): FillRules {
  const [r, setR] = useState<FillRules>(fillCache ?? FILL_RULES_DEFAULT);
  useEffect(() => {
    if (fillCache) return;
    apiFetch("/api/inventory/count/fill-rules").then((x) => (x.ok ? x.json() : null)).then((j) => { if (j?.rules) { fillCache = cleanFillRules(j.rules); setR(fillCache); } }).catch(() => {});
  }, []);
  return r;
}

// ── รูปแบบชื่อ (โหลดครั้งเดียวต่อหน้า) ──
let patternCache: { pattern: NamePart[]; canEdit: boolean } | null = null;
function useNamePattern() {
  const [st, setSt] = useState(patternCache ?? { pattern: DEFAULT_NAME_PATTERN, canEdit: false });
  useEffect(() => {
    if (patternCache) return;
    void npPost<{ settings: { name_pattern: NamePart[] }; can_edit: boolean }>({ op: "get_settings" })
      .then((j) => { patternCache = { pattern: j.settings.name_pattern, canEdit: j.can_edit }; setSt(patternCache); }).catch(() => {});
  }, []);
  return [st, (p: NamePart[]) => { patternCache = { ...st, pattern: p }; setSt(patternCache); }] as const;
}

export type FormValues = { draft: NpDraft; name: string; parent: ParentSkuPickerValue | null };
export type FormImage = { id: string; url: string; primary?: boolean; badge?: string; tone?: "new" | "gone" | "fail"; removable?: boolean;
  /** กุญแจรูปใน R2 (ให้ AI อ่าน/ค้นจากรูปได้) · slot = แบบรูปจากฝ่ายถ่ายรูป */
  key?: string; slot?: PhotoSlot };
export type FormImagesApi = {
  list: FormImage[];
  onAdd?: (files: File[]) => void;
  onRemove?: (id: string) => void;
  onPrimary?: (id: string) => void;
  /** เปลี่ยนแบบรูป (รูปสินค้า / รายละเอียด / ขนาด) */
  onSlot?: (id: string, slot: PhotoSlot) => void;
  busy?: boolean;
  /** ข้อความใต้กล่อง (เช่น "รูปส่งตอนกดบันทึก") */
  note?: string;
};
/** แหล่ง Copy: สินค้าอื่นในชั้นที่นับ (SKU จริง หรือสินค้าใหม่ที่มีข้อมูลในรอบ) */
export type CopySource =
  | { kind: "sku"; id: string; code: string; name: string | null }
  | { kind: "new"; id: string; code: string; name: string | null; data: Record<string, unknown> | null };

export type ProductFormModalProps = {
  /** new = เพิ่มสินค้าใหม่ (มีพูดกรอก) · new-saved = สินค้าใหม่ที่บันทึกแล้ว (อนุมัติได้) · sku = SKU เดิม */
  mode: "new" | "new-saved" | "sku";
  title: string;
  description?: string;
  initial: FormValues;
  images?: FormImagesApi;
  itemId?: string | null;
  tempCode?: string | null;
  qty?: number | null;
  /** สินค้าอื่นในชั้นที่นับ (แหล่ง Copy) */
  shelf?: CopySource[];
  /** SKU ตัวนี้เอง (ไม่โชว์ในรายการ Copy) */
  selfSkuId?: string | null;
  lockCode?: boolean;
  lockParent?: boolean;
  /** ล็อกหน่วยขนาดเป็น ซม. (SKU เดิมเก็บขนาดเป็น ซม.) */
  lockUnit?: boolean;
  parentHint?: string;
  disabled?: boolean;
  saveLabel?: string;
  /** คืน false = ไม่ปิด/ไม่ล้างสถานะแก้ */
  onSave: (v: FormValues) => Promise<boolean | void> | boolean | void;
  onClose: () => void;
  onOpenSku?: (skuId: string) => void;
  onOpenNewItem?: (newItemId: string) => void;
  onApproved?: (sku: { id: string; code: string }) => void;
  /** ส่วนเสริมใต้ฟอร์ม (ป๊อปแก้รายการ: ผลนับ/ประวัติ) */
  children?: ReactNode;
  footerLeft?: ReactNode;
  /** มีของอื่นที่ยังไม่บันทึก (เช่น รูป/ผลนับ) */
  extraDirty?: boolean;
};

type DupHit = { skus: { id: string; code: string; name_th: string | null }[]; new_items: { id: string; temp_code: string; name: string | null }[] };
type CodeCheck = { code: string; sku: { id: string; code: string; name_th: string | null; is_active: boolean } | null; reserved: { id: string; temp_code: string; name: string | null } | null };

export default function ProductFormModal(props: ProductFormModalProps) {
  const { mode, title, initial, images, itemId = null, tempCode = null, qty = null, disabled, lockCode, lockParent, lockUnit } = props;
  const toast = useToast();
  const t = useT();
  const canApprove = usePermission("stock.count.approve_new");
  const canCost = usePermission("products.cost.view");
  const { items: types } = useOptions("type");
  const { items: colors } = useOptions("color");
  const { items: uoms } = useOptions("uom");
  const { items: tags } = useOptions("tag");
  const [suppliers, setSuppliers] = usePartnerSuppliers(true);
  const [{ pattern, canEdit: canEditPattern }, setPattern] = useNamePattern();
  const fillRules = useFillRules();

  const base = useRef<FormValues>(initial);
  const [v, setV] = useState<FormValues>(initial);
  const draft = v.draft;
  const dirty = JSON.stringify(v) !== JSON.stringify(base.current) || !!props.extraDirty;

  const [wizard, setWizard] = useState(false);
  const [patternOpen, setPatternOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [typeListOpen, setTypeListOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approving, setApproving] = useState(false);
  const [codeCheck, setCodeCheck] = useState<CodeCheck | null>(null);
  const [dup, setDup] = useState<DupHit | null>(null);
  const [voiceText, setVoiceText] = useState("");
  const [voicePreview, setVoicePreview] = useState<Partial<NpDraft> | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [listen, setListen] = useState(false);
  // ค่าที่ AI อ่านจากรูปใส่ให้ (โชว์สีฟ้า "AI เดา" จนคนแก้ช่องนั้น)
  const [aiVals, setAiVals] = useState<Record<string, string>>({});
  const [match, setMatch] = useState<{ busy: boolean; ready?: boolean; indexed?: number; rows?: PhotoMatchRow[]; error?: string } | null>(null);
  const [linkTo, setLinkTo] = useState<PhotoMatchRow | null>(null);
  const [linking, setLinking] = useState(false);

  const setDraft = (p: Partial<NpDraft>) => setV((x) => ({ ...x, draft: { ...x.draft, ...p } }));
  const set = <K extends keyof NpDraft>(k: K, val: NpDraft[K]) => setDraft({ [k]: val } as Partial<NpDraft>);
  const setName = (name: string) => setV((x) => ({ ...x, name }));
  const inputCls = "h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-500";
  const lbl = "mb-1 block text-xs text-slate-500";
  const typeItem = types.find((t) => t.id === draft.type_id) ?? null;
  const colorItem = useMemo(() => colors.find((c) => normName(c.name) === normName(draft.color)) ?? null, [colors, draft.color]);
  const bad = invalidNumbers(draft);
  const unit = lockUnit ? "cm" : draft.size_unit;
  const isAi = (k: string, cur: string) => aiVals[k] !== undefined && aiVals[k] !== "" && aiVals[k] === cur;
  const aiCls = (k: string, cur: string) => (isAi(k, cur) ? " !border-sky-400 bg-sky-50 text-sky-900" : "");
  const aiTag = (k: string, cur: string) => (isAi(k, cur) ? <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-medium text-sky-700">{t("AI เดา", "AI guess")}</span> : null);
  const photoKeys = (images?.list ?? []).filter((x) => x.key && x.tone !== "gone").map((x) => ({ key: x.key!, slot: x.slot ?? "product" }));
  const conv = (cm: number | undefined) => (cm == null ? undefined : String(unit === "mm" ? Math.round(cm * 100) / 10 : cm));
  const applyAi = (f: PhotoReadResult) => {
    const prev = v;
    const p: Partial<NpDraft> = {};
    const mark: Record<string, string> = {};
    const put = (k: keyof NpDraft, val: string | undefined) => { if (val != null && val !== "") { (p as Record<string, string>)[k] = val; mark[k] = val; } };
    put("color", f.color);
    put("size_l", conv(f.size_l)); put("size_h", conv(f.size_h)); put("size_t", conv(f.size_t));
    put("inner_w", conv(f.inner_w)); put("inner_h", conv(f.inner_h));
    put("weight_g", f.weight_g != null ? String(f.weight_g) : undefined);
    const extra = [f.material ? `${t("วัสดุ", "Material")}: ${f.material}` : "", f.highlights ? `${t("จุดเด่น", "Highlights")}: ${f.highlights}` : ""].filter(Boolean).join(" · ");
    if (extra) put("note", draft.note.trim() ? `${draft.note.trim()}\n${extra}` : extra);
    setV((x) => {
      const next = { ...x, draft: { ...x.draft, ...p } };
      if (f.name) { next.name = f.name; next.draft = { ...next.draft, name_auto: false }; mark.__name = f.name; }
      return next;
    });
    setAiVals((m) => ({ ...m, ...mark }));
    toast.undo(t(`AI ใส่ให้ ${Object.keys(mark).length} ช่อง (สีฟ้า) — ตรวจก่อนบันทึก`, `AI filled ${Object.keys(mark).length} field(s) (blue) — check before saving`), () => { setV(prev); setAiVals({}); });
  };
  const runMatch = async () => {
    const im = photoKeys.find((x) => x.slot === "product") ?? photoKeys[0];
    if (!im) return;
    setMatch({ busy: true });
    try {
      const j = await npPost<{ ready: boolean; indexed: number; rows: PhotoMatchRow[]; error?: string }>({ op: "photo_match", image_key: im.key });
      setMatch({ busy: false, ready: j.ready, indexed: j.indexed, rows: j.rows, error: j.error });
    } catch (e) { setMatch({ busy: false, error: e instanceof Error ? e.message : t("ค้นจากรูปไม่สำเร็จ", "Photo search failed") }); }
  };
  const linkExisting = async () => {
    if (!linkTo || !itemId || linking) return;
    setLinking(true);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "link_new_item", id: itemId, sku_id: linkTo.id }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || t("รวมเข้าสินค้าเดิมไม่สำเร็จ", "Could not merge into the existing product"));
      toast.success(t(`รวมจำนวนที่นับเข้า ${linkTo.code} แล้ว`, `Counted qty merged into ${linkTo.code}`));
      setLinkTo(null);
      props.onApproved?.({ id: linkTo.id, code: linkTo.code });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("รวมเข้าสินค้าเดิมไม่สำเร็จ", "Could not merge into the existing product")); }
    finally { setLinking(false); }
  };
  // ต้องมี = จุดแดงหน้าชื่อช่อง · ควรมี = ป้ายส้ม "ควรมี" · กรอกแล้วหาย (เลิกกรอบแดง/เหลือง · เจ้าของสั่ง 2026-12-18)
  const filled: Record<FillField, boolean> = {
    name: !!(v.name || "").trim(), sku_code: !!draft.sku_code.trim(), type: !!draft.type_id,
    tag: draft.tag_ids.some((id) => { const it = tags.find((x) => x.id === id); return !it || notInGroup(USAGE_GROUP)(it); }),
    photo: (images?.list ?? []).some((x) => x.tone !== "gone"), supplier: !!draft.supplier_id, buy_price: !!draft.buy_price.trim(),
    uom: !!draft.uom_id, parent: !!v.parent, note: !!draft.note.trim(),
  };
  const tone = (f: FillField) => (disabled ? null : fillTone(f, filled[f], fillRules));
  const ring = (_f: FillField) => "";
  const pill = (f: FillField) => {
    const tn = tone(f);
    if (tn === "red") return <span title={t("ต้องมี", "Required")} aria-label={t("ต้องมี", "Required")} className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-red-500 align-middle" />;
    if (tn === "amber") return <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-medium text-amber-700">{t("ควรมี", "Recommended")}</span>;
    return null;
  };

  // ── ชื่ออัตโนมัติ (เฉพาะสินค้าใหม่ · ตามรูปแบบจนกว่าผู้ใช้แก้เอง) ──
  const autoName = mode === "sku" ? "" : composeName(draft, pattern);
  useEffect(() => {
    if (mode !== "sku" && draft.name_auto && autoName && autoName !== v.name) setName(autoName);
  }, [autoName, draft.name_auto]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── ตรวจรหัสซ้ำทันที (หน่วง 400ms) ──
  const code = normCode(draft.sku_code);
  useEffect(() => {
    if (!code || lockCode) { setCodeCheck(null); return; }
    const t = setTimeout(() => { void npPost<CodeCheck>({ op: "check_code", code, exclude_new_item_id: itemId }).then(setCodeCheck).catch(() => {}); }, 400);
    return () => clearTimeout(t);
  }, [code, itemId, lockCode]);

  // ── ตรวจของซ้ำ ประเภท + ขนาด + สี (สินค้าใหม่) ──
  const dupSig = JSON.stringify([draft.type_id, draft.color, draft.size_l, draft.size_h, draft.size_t, draft.inner_w, draft.inner_h]);
  useEffect(() => {
    if (mode === "sku" || !draft.type_id || !(draft.color || draft.size_l || draft.inner_w)) { setDup(null); return; }
    const t = setTimeout(() => {
      void npPost<DupHit>({ op: "dup", type_id: draft.type_id, color: draft.color, size_l: draft.size_l, size_h: draft.size_h, size_t: draft.size_t, inner_w: draft.inner_w, inner_h: draft.inner_h, exclude_new_item_id: itemId })
        .then((j) => setDup(j.skus.length || j.new_items.length ? j : null)).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [dupSig, itemId, mode]);   // eslint-disable-line react-hooks/exhaustive-deps

  const suggest = async (typeId: string, quiet: boolean) => {
    try {
      const j = await npPost<{ prefix: string | null; code: string | null }>({ op: "suggest_code", type_id: typeId, exclude_new_item_id: itemId });
      if (j.code) return j.code;
      if (!j.prefix && !quiet) toast.info("ประเภทนี้ยังไม่ได้ตั้งรหัสนำหน้า — กด \"ดูรายการที่ใช้ประเภทนี้\" แล้วเลือกรหัสต่อจากตัวเดิมได้");
    } catch { /* */ }
    return null;
  };
  const autoTags = useRef<string[]>([]);   // แท็กที่ระบบเติมจากประเภท (เปลี่ยนประเภท = ถอดออกได้)
  const pickType = async (id: string | null, it: OptionItem | null) => {
    const p: Partial<NpDraft> = { type_id: id ?? "", type_name: it?.name ?? "", kind: it?.kind ?? draft.kind };
    const prev = { tag_ids: draft.tag_ids, uom_id: draft.uom_id, auto: autoTags.current };
    const sw = swapTypeTags(it, draft.tag_ids, autoTags.current);
    if (sw.added.length || sw.removed.length) { p.tag_ids = sw.tags; autoTags.current = sw.auto; }
    const uomFilled = !!(it?.default_uom_id && !draft.uom_id);
    if (uomFilled) p.uom_id = it!.default_uom_id!;
    setDraft(p);
    if (sw.added.length || uomFilled) toast.undo(t(`เติมจากประเภท "${it?.name}": แท็ก ${sw.added.length}${uomFilled ? " + หน่วย" : ""}`, `Filled from type "${it?.name_en || it?.name}": ${sw.added.length} tag(s)${uomFilled ? " + unit" : ""}`), () => {
      autoTags.current = prev.auto; setDraft({ tag_ids: prev.tag_ids, uom_id: prev.uom_id });
    }, { ms: 6000 });
    if (id && !lockCode && !normCode(draft.sku_code)) { const c = await suggest(id, true); if (c) setDraft({ sku_code: c }); }
  };
  const pickSupplier = (id: string, nm: string) => {
    const s = suppliers.find((x) => x.id === id);
    // หน่วยราคาซื้อดึงจากร้าน (ร้านจีน = หยวน) — แก้เองได้
    setDraft({ supplier_id: id, supplier_name: nm, ...(id && s ? { buy_currency: s.cn ? "CNY" : "THB" } : {}) });
  };

  // ── พูดกรอก (เฉพาะเพิ่มสินค้าใหม่ · สเปก A6) ──
  const voiceOn = mode === "new";
  useEffect(() => {
    if (!voiceOn) return;
    apiFetch("/api/voice-assistant/command").then((r) => (r.ok ? r.json() : null)).then((j) => setListen(!!j?.listen)).catch(() => {});
  }, [voiceOn]);
  const voiceOpts = useMemo(() => ({
    types: types.map((t) => ({ id: t.id, name: t.name, kind: t.kind ?? null })),
    colors: colors.map((c) => c.name),
    uoms: uoms.map((u) => ({ id: u.id, name: u.name, aliases: u.aliases ?? [] })),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name })),
  }), [types, colors, uoms, suppliers]);
  const runVoice = async (text: string) => {
    setVoiceText(text);
    if (!text.trim()) return;
    const local = parseVoiceLocal(text, voiceOpts);
    setVoicePreview(local);
    setVoiceBusy(true);
    try {
      const j = await npPost<{ fields: Record<string, unknown> | null }>({ op: "voice_parse", text, options: { types: voiceOpts.types.map((t) => t.name), colors: voiceOpts.colors, uoms: voiceOpts.uoms.map((u) => u.name) } });
      const f = j.fields;
      if (f && typeof f === "object") {
        const ai: Partial<NpDraft> = {};
        const sv = (k: string) => (f[k] == null ? "" : String(f[k]).trim());
        const ty = types.find((t) => normName(t.name) === normName(sv("type_name")));
        if (ty) { ai.type_id = ty.id; ai.type_name = ty.name; if (ty.kind) ai.kind = ty.kind; }
        const co = colors.find((c) => normName(c.name) === normName(sv("color"))); if (co) ai.color = co.name;
        const uo = uoms.find((u) => normName(u.name) === normName(sv("uom_name"))); if (uo) ai.uom_id = uo.id;
        for (const k of ["size_l", "size_h", "size_t", "inner_w", "inner_h", "weight_g", "buy_price", "price"] as const) { const n = Number(sv(k)); if (sv(k) && Number.isFinite(n)) ai[k] = String(n); }
        if (sv("size_unit") === "cm" || sv("size_unit") === "mm") ai.size_unit = sv("size_unit") as NpDraft["size_unit"];
        if (sv("buy_currency") === "THB" || sv("buy_currency") === "CNY") ai.buy_currency = sv("buy_currency") as NpDraft["buy_currency"];
        if (sv("detail")) ai.note = sv("detail");
        if (sv("supplier_sku")) ai.supplier_sku = sv("supplier_sku");
        if (sv("sku_code")) ai.sku_code = normCode(sv("sku_code"));
        setVoicePreview({ ...local, ...ai });
      }
    } catch { /* AI ปิด = ใช้ตัวแยกฟรี */ }
    finally { setVoiceBusy(false); }
  };
  const voice = useVoiceInput({ listenAvailable: listen, disabled: !voiceOn || disabled || voiceBusy, onText: (t) => void runVoice(t), onInterim: setVoiceText });
  const VOICE_LABEL: Partial<Record<keyof NpDraft, string>> = {
    type_name: "ประเภท", sku_code: "รหัส", size_l: "กว้าง", size_h: "ยาว", size_t: "สูง", size_unit: "หน่วยขนาด", inner_w: "วงในแนวนอน", inner_h: "วงในแนวตั้ง",
    color: "ตัวเลือก", uom_id: "หน่วย", weight_g: "น้ำหนัก (ก.)", buy_price: "ราคาซื้อ", buy_currency: "สกุลเงิน", price: "ราคาขาย", supplier_sku: "เลขรุ่นร้าน", supplier_name: "ร้าน", note: "หมายเหตุ",
  };
  const shownVoice = voicePreview ? (Object.entries(voicePreview) as [keyof NpDraft, string][]).filter(([k, val]) => VOICE_LABEL[k] && val) : [];

  // ── อนุมัติ → สร้าง SKU จริง + พิมพ์ฉลาก (โหลดตัวพิมพ์ตอนกด) ──
  const approve = async () => {
    if (!itemId || approving) return;
    setApproving(true);
    try {
      const j = await npPost<{ sku: { id: string; code: string; name: string } }>({ op: "approve", new_item_id: itemId });
      setApproveOpen(false);
      toast.action(`สร้าง SKU ${j.sku.code} แล้ว · ผลนับย้ายไปที่ SKU นี้`, "พิมพ์ฉลาก", () => {
        void import("@/components/barcode-print/open").then((m) => m.openBarcodePrint([{ skuId: j.sku.id, qty: Math.max(1, qty ?? 1) }]));
      });
      props.onApproved?.(j.sku);
    } catch (e) { toast.error(e instanceof Error ? e.message : "อนุมัติไม่สำเร็จ"); }
    finally { setApproving(false); }
  };
  const approveBlock = !code ? "ยังไม่มีรหัส SKU" : codeCheck?.sku ? "รหัสซ้ำกับ SKU ที่มีอยู่" : codeCheck?.reserved ? "รหัสซ้ำกับสินค้าใหม่ตัวอื่น" : !draft.type_id ? "ยังไม่เลือกประเภท" : !v.name.trim() ? "ยังไม่มีชื่อ" : dirty ? "มีช่องที่ยังไม่บันทึก — กดบันทึกก่อน" : !itemId ? "ต้องบันทึกครั้งแรกก่อน" : null;
  const sticky = useMemo(() => (mode === "new" ? loadSticky() : {}), [mode]);
  const stickyN = STICKY_KEYS.filter((k) => { const x = sticky[k]; return Array.isArray(x) ? x.length : !!x; }).length;

  const save = async () => {
    if (bad.length) { toast.warning("มีช่องตัวเลขที่ไม่ถูกต้อง (กรอบแดง) — แก้ก่อนบันทึก"); return; }
    if (!v.name.trim() && mode !== "sku") { toast.warning("ใส่ชื่อสินค้าก่อน"); return; }
    const ok = await props.onSave(v);
    if (ok !== false) { base.current = v; if (mode !== "sku") saveLastDraft(v.draft, v.name); }
  };

  // คัดลอกจาก SKU ก่อนหน้า (ตัวที่บันทึกล่าสุดในเครื่องนี้) — เติมทุกช่อง ยกเว้นรหัส/รูป · ย้อนกลับได้
  const lastNp = useMemo(() => (mode !== "sku" ? loadLastDraft() : null), [mode]);
  const copyPrev = () => {
    if (!lastNp) return;
    const before = v;
    setV((x) => ({ ...x, name: lastNp.draft.name_auto ? x.name : lastNp.name, draft: { ...EMPTY_DRAFT, ...lastNp.draft, sku_code: x.draft.sku_code, copied_from: lastNp.label } }));
    toast.undo(t(`คัดลอกจาก ${lastNp.label} แล้ว (ยังไม่บันทึก)`, `Copied from ${lastNp.label} (not saved yet)`), () => setV(before));
  };

  const copyIcon = (
    <button type="button" disabled={disabled} onClick={() => setCopyOpen(true)} title="Copy จากสินค้าอื่น (สินค้าในชั้นนี้ / SKU ใน Parent เดียวกัน)"
      aria-label="Copy จากสินค้าอื่น" className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-40">
      <Icon name="copy" />
    </button>
  );

  return (
    <>
      <ERPModal open onClose={props.onClose} title={title} description={props.description} size="lg" storageKey="count-product-form" defaultExpanded={false}
        hasUnsavedChanges={dirty} headerActions={copyIcon}
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            {mode !== "sku" && !disabled && lastNp && (
              <button type="button" onClick={copyPrev} title={t(`เติมทุกช่องจาก ${lastNp.label} (ยกเว้นรหัสและรูป)`, `Fill every field from ${lastNp.label} (except code and photos)`)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">
                <Icon name="copy" /> {t("คัดลอกจาก SKU ก่อนหน้า", "Copy from previous SKU")}
              </button>
            )}
            {props.footerLeft}
            <span className="flex-1" />
            <button type="button" onClick={props.onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ยกเลิก</button>
            {!disabled && <SaveButton onSave={save} disabled={!dirty} label={props.saveLabel ?? "บันทึก"} ctrlEnter showKeys />}
          </div>
        }>
        <div className="space-y-3">
          {/* ตัวช่วย: พูดกรอก (เฉพาะเพิ่มใหม่) · ค่าที่จำไว้ */}
          {mode !== "sku" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">รอตรวจสอบ · ยังไม่เป็น SKU จริง{tempCode ? ` · ${tempCode}` : ""}</span>
              <span className="flex-1" />
              {voiceOn && (
                <button type="button" disabled={disabled || voice.listenMode === "none"} {...voice.holdProps}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs ${voice.phase === "recording" ? "border-red-300 bg-red-50 text-red-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <Icon name="microphone" /> {voice.phase === "recording" ? "กำลังฟัง… (แตะอีกครั้งเพื่อจบ)" : voice.phase === "transcribing" || voiceBusy ? "กำลังแยกคำ…" : "พูดกรอก"}
                </button>
              )}
            </div>
          )}
          {stickyN > 0 && mode === "new" && (
            <div className="flex items-center gap-2 truncate whitespace-nowrap rounded-md bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500">
              <Icon name="history" /> ใช้ค่าที่จำไว้จากชิ้นก่อน ({stickyN} ช่อง: ประเภท/หน่วย/ร้าน/แท็ก…)
              <button type="button" onClick={() => { clearSticky(); setV((x) => ({ ...x, draft: { ...EMPTY_DRAFT, sku_code: x.draft.sku_code } })); }} className="ml-auto text-blue-600 hover:underline">ล้างค่าที่จำ</button>
            </div>
          )}
          {(voiceText || voicePreview) && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-2 text-[13px]">
              <div className="text-slate-600">ได้ยินว่า: &ldquo;{voiceText}&rdquo;</div>
              {shownVoice.length > 0 ? (
                <>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {shownVoice.map(([k, val]) => <span key={k} className="rounded bg-white px-1.5 py-0.5 text-[12px] text-slate-700 ring-1 ring-blue-100">{VOICE_LABEL[k]}: <b>{k === "uom_id" ? uoms.find((u) => u.id === val)?.name ?? val : val}</b></span>)}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => { setDraft(voicePreview ?? {}); setVoicePreview(null); setVoiceText(""); toast.success("ใส่ลงช่องแล้ว — ตรวจอีกครั้งก่อนบันทึก"); }} className="h-8 rounded-lg bg-blue-600 px-3 text-xs text-white">ใส่ลงช่อง</button>
                    <button type="button" onClick={() => { setVoicePreview(null); setVoiceText(""); }} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs">ไม่ใช้</button>
                  </div>
                </>
              ) : !voiceBusy && <div className="mt-1 text-[12px] text-slate-500">ไม่พบช่องที่ตรง — ลองพูดแบบ &ldquo;ห่วงตัวดี วงใน 30 คูณ 20 สีทอง ราคา 5 หยวน&rdquo;</div>}
            </div>
          )}

          {/* 1) รูป */}
          {images && <div><span className={lbl}>{t("รูปสินค้า", "Photos")}{pill("photo")}</span><ImagesBox api={images} disabled={disabled} /></div>}
          {images && !disabled && photoKeys.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <ProductPhotoReadButton images={photoKeys} colors={colors.map((c) => c.name)} type={typeItem?.name} name={v.name}
                current={{ name: v.name, color: draft.color, size_l: draft.size_l, size_h: draft.size_h, size_t: draft.size_t, inner_w: draft.inner_w, inner_h: draft.inner_h, weight_g: draft.weight_g }}
                onApply={applyAi} />
              {mode !== "sku" && (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <button type="button" disabled={match?.busy} onClick={() => void runMatch()} title={t("ค้นจากรูปว่ามีสินค้านี้ในระบบแล้วหรือยัง (กันสร้างซ้ำ · ~0.005 บาท/ครั้ง)", "Search by photo whether this product already exists (avoid duplicates · ~0.005 THB each)")}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <Icon name={match?.busy ? "refresh" : "search"} className={match?.busy ? "animate-spin" : ""} /> {t("มีสินค้านี้แล้วไหม? (ค้นจากรูป)", "Already exists? (photo search)")}
                  </button>
                </span>
              )}
            </div>
          )}
          {match && !match.busy && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 text-[13px]">
              <div className="mb-1 flex items-center gap-2 text-slate-600">
                <Icon name="search" />
                {match.ready === false ? t("ระบบค้นด้วยรูปยังไม่พร้อม — ผู้ดูแลต้องเปิดที่ศูนย์ AI", "Photo search is not ready — an admin must turn it on in the AI center")
                  : match.error ? match.error
                  : match.rows?.length ? t("อาจเป็นสินค้าเดิมตัวนี้ — ตรวจก่อนสร้างใหม่", "This may be an existing product — check before creating")
                  : t(`ไม่เจอสินค้าที่หน้าตาเหมือน (คลังรูปค้นได้ ${(match.indexed ?? 0).toLocaleString()} รูป · สินค้าสำเร็จรูปที่ยังไม่ได้เก็บรูป ค้นไม่เจอ — เก็บได้ที่หน้า "คลังรูปสำหรับค้นด้วยรูป")`, `No look-alike found (${(match.indexed ?? 0).toLocaleString()} photos searchable · finished goods not yet indexed can't be found — index them on the Photo search index page)`)}
                <button type="button" onClick={() => setMatch(null)} className="ml-auto text-slate-400 hover:text-slate-700" aria-label={t("ปิด", "Close")}><Icon name="x" /></button>
              </div>
              {!!match.rows?.length && (
                <div className="flex flex-wrap gap-2">
                  {match.rows.map((r) => (
                    <div key={r.id} className="flex w-[15rem] items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5">
                      {r.cover_image_r2_key || r.image_key ? <img src={`/api/r2-image?key=${encodeURIComponent(r.cover_image_r2_key || r.image_key)}&w=96`} alt="" className="h-12 w-12 shrink-0 rounded object-cover" /> : <div className="h-12 w-12 shrink-0 rounded bg-slate-100" />}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[12px]">{r.code}</div>
                        <div className="truncate text-[12px] text-slate-600">{r.name_th}</div>
                        <div className="text-[11px] text-slate-400">{t("เหมือน", "Match")} {Math.round(r.similarity * 100)}%</div>
                      </div>
                      {mode === "new-saved" && itemId
                        ? <button type="button" onClick={() => setLinkTo(r)} className="shrink-0 rounded border border-blue-200 px-1.5 py-0.5 text-[11px] text-blue-700 hover:bg-blue-50">{t("ใช่ตัวนี้", "It's this")}</button>
                        : props.onOpenSku && <button type="button" onClick={() => props.onOpenSku?.(r.id)} className="shrink-0 rounded border border-blue-200 px-1.5 py-0.5 text-[11px] text-blue-700 hover:bg-blue-50">{t("นับตัวนี้แทน", "Count this instead")}</button>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2) ประเภท · แท็ก (ย้ายแท็กมาข้างประเภท · เจ้าของขอ 2026-12-18) */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex h-7 items-center gap-2">
                <span className="text-xs text-slate-500">{t("ประเภท", "Type")}{pill("type")}</span>
                <div className="ml-auto flex rounded-lg border border-slate-200 p-0.5 text-[11px]">
                  {([["product", "สินค้า"], ["material", "วัตถุดิบ"]] as const).map(([k, l]) => (
                    <button key={k} type="button" disabled={disabled} onClick={() => set("kind", draft.kind === k ? "" : k)} className={`rounded-md px-2 py-0.5 ${draft.kind === k ? "bg-slate-800 text-white" : "text-slate-500"}`}>{l}</button>
                  ))}
                </div>
              </div>
              <OptionPicker kind="type" inlineManage value={draft.type_id || null} disabled={disabled} createKind={draft.kind || null}
                filter={draft.kind ? (t) => !t.kind || t.kind === draft.kind : undefined}
                placeholder={t("ค้นหา / เลือกประเภท", "Search / pick a type")} onChange={(id, it) => void pickType(id, it)} />
              <SuggestChips name={v.name} items={draft.kind ? types.filter((x) => !x.kind || x.kind === draft.kind) : types} currentId={draft.type_id} disabled={disabled} onPick={(it) => void pickType(it.id, it)} />
            </div>
            <div><div className="mb-1 flex h-7 items-center text-xs text-slate-500">{t("แท็ก (พิมพ์แล้ว Enter = เป็นป้าย)", "Tags (type, then Enter)")}{pill("tag")}</div>
              <OptionPicker kind="tag" multi filter={notInGroup(USAGE_GROUP)} value={draft.tag_ids} disabled={disabled} onChange={(ids) => { autoTags.current = autoTags.current.filter((x) => ids.includes(x)); set("tag_ids", ids); }} placeholder="พิมพ์ชื่อแท็ก หรือเลือกจากที่มี" /></div>
              <TypeTagSuggest typeId={draft.type_id || null} value={draft.tag_ids} disabled={disabled} exclude={(x) => !notInGroup(USAGE_GROUP)(x)} onAdd={(id) => set("tag_ids", [...draft.tag_ids, id])} />
          </div>

          {/* สถานะการใช้ (แท็กกลางกลุ่มเดียว · เลือกได้หลายอัน · เจ้าของเลือกแบบ B 2026-12-18) */}
          <div><span className={lbl}>{t("สถานะการใช้ (เลือกได้หลายอัน)", "Usage (pick any)")}</span>
            <OptionGroupChips groupName={USAGE_GROUP} value={draft.tag_ids} disabled={disabled} onChange={(ids) => set("tag_ids", ids)} /></div>

          {/* 3) รหัส SKU = บาร์โค้ด */}
          <div>
            <span className={lbl}>{t("รหัส SKU (บาร์โค้ดใช้รหัสเดียวกัน)", "SKU code (barcode uses the same code)")}{pill("sku_code")}</span>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              {lockCode ? (
                <div className={`${inputCls} flex items-center gap-1 bg-slate-50 font-mono text-slate-600`}><Icon name="lock" /> {code || "—"}</div>
              ) : (
                <input value={draft.sku_code} disabled={disabled} onChange={(e) => set("sku_code", e.target.value.toUpperCase())} onBlur={() => set("sku_code", normCode(draft.sku_code))}
                  placeholder={typeItem?.code_prefix ? `เช่น ${typeItem.code_prefix}0001` : "พิมพ์รหัส"}
                  className={`${inputCls} min-w-0 flex-1 font-mono ${codeCheck?.sku || codeCheck?.reserved ? "border-red-400" : ""}`} />
              )}
              <button type="button" disabled={!draft.type_id} onClick={() => setTypeListOpen(true)} title={draft.type_id ? "ดูสินค้าประเภทเดียวกัน แล้วเลือกรหัสต่อ" : "เลือกประเภทก่อน"}
                className="h-10 shrink-0 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">ดูรายการที่ใช้ประเภทนี้</button>
            </div>
            {!lockCode && code && codeCheck?.code === code && !codeCheck.sku && !codeCheck.reserved && <div className="mt-1 text-[12px] text-emerald-700"><Icon name="check" /> รหัสนี้ยังไม่มีใครใช้</div>}
            {codeCheck?.sku && (
              <div className="mt-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[13px] text-red-700">
                รหัสนี้มีแล้ว: <b className="font-mono">{codeCheck.sku.code}</b> {codeCheck.sku.name_th}{!codeCheck.sku.is_active && " (ปิดใช้งาน)"}
                {props.onOpenSku && <button type="button" onClick={() => props.onOpenSku?.(codeCheck.sku!.id)} className="ml-2 rounded border border-red-300 bg-white px-2 py-0.5 text-[12px]">เปิดสินค้านี้นับแทน</button>}
              </div>
            )}
            {codeCheck?.reserved && !codeCheck.sku && (
              <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[13px] text-amber-800">
                สินค้าใหม่ <b className="font-mono">{codeCheck.reserved.temp_code}</b> ({codeCheck.reserved.name ?? "ไม่มีชื่อ"}) จองรหัสนี้ไว้แล้ว
                {props.onOpenNewItem && <button type="button" onClick={() => props.onOpenNewItem?.(codeCheck.reserved!.id)} className="ml-2 rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px]">เปิดตัวนั้น</button>}
              </div>
            )}
          </div>

          {dup && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[13px] text-amber-800">
              <Icon name="alert-triangle" /> อาจซ้ำกับของเดิม (ประเภท + ขนาด + สี ตรงกัน):
              <div className="mt-1 flex flex-wrap gap-1">
                {dup.skus.map((s) => <button key={s.id} type="button" onClick={() => props.onOpenSku?.(s.id)} className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px]"><span className="font-mono">{s.code}</span> {s.name_th}</button>)}
                {dup.new_items.map((n) => <button key={n.id} type="button" onClick={() => props.onOpenNewItem?.(n.id)} className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px]"><span className="font-mono">{n.temp_code}</span> {n.name} (สินค้าใหม่)</button>)}
              </div>
            </div>
          )}

          {/* 4) ชื่อ */}
          <div>
            <div className="mb-1 flex items-center gap-2">
              <span className="text-xs text-slate-500">{t("ชื่อสินค้า", "Product name")}{pill("name")}</span>
              {mode !== "sku" && <span className="text-[11px] text-slate-400">{draft.name_auto ? `อัตโนมัติ: ${pattern.map((p) => NAME_PARTS.find((x) => x.key === p)?.label).join(" + ")}` : "แก้เองแล้ว"}</span>}
              <span className="flex-1" />
              {mode !== "sku" && !draft.name_auto && <button type="button" onClick={() => setV((x) => ({ ...x, name: autoName, draft: { ...x.draft, name_auto: true } }))} className="text-[12px] text-blue-600 hover:underline">กลับไปใช้ชื่ออัตโนมัติ</button>}
              {mode !== "sku" && <button type="button" onClick={() => setPatternOpen(true)} className="text-[12px] text-slate-400 hover:text-slate-700">รูปแบบชื่อ</button>}
            </div>
            <input value={v.name} disabled={disabled} onChange={(e) => setV((x) => ({ ...x, name: e.target.value, draft: x.draft.name_auto && mode !== "sku" ? { ...x.draft, name_auto: false } : x.draft }))}
              placeholder={autoName || "ชื่อสินค้า"} className={`${inputCls}${aiCls("__name", v.name)}`} />
            {aiTag("__name", v.name)}
          </div>

          {/* ช่อง "สถานะสินค้า" เอาออกจากหน้าจอ (เจ้าของสั่ง 2026-12-18) — ค่าเดิมใน item_condition ไม่แตะ */}
          {/* 5) ตัวเลือก | หน่วย | ราคาขาย */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className={isAi("color", draft.color) ? "rounded-lg ring-2 ring-sky-300" : ""}><span className={lbl}>ตัวเลือก (สี/ขนาด){aiTag("color", draft.color)}</span>
              <OptionPicker kind="color" value={colorItem?.id ?? null} disabled={disabled} placeholder={draft.color && !colorItem ? draft.color : "เลือก"}
                onChange={(_id, it) => set("color", it?.name ?? "")} />
              <SuggestChips name={v.name} items={colors} currentId={colorItem?.id} disabled={disabled} onPick={(it) => set("color", it.name)} /></div>
            <div className={ring("uom")}><span className={lbl}>หน่วย{pill("uom")}</span>
              <OptionPicker kind="uom" value={draft.uom_id || null} disabled={disabled} placeholder="ชิ้น / คู่ / เมตร" onChange={(id) => set("uom_id", id ?? "")} /></div>
            <label className="col-span-2 block sm:col-span-1"><span className={lbl}>ราคาขาย (บาท)</span>
              <input inputMode="decimal" value={draft.price} disabled={disabled} onChange={(e) => set("price", e.target.value)} className={`${inputCls} text-right tabular-nums ${bad.includes("price") ? "border-red-400" : ""}`} /></label>
          </div>

          {/* 6) Parent SKU */}
          <div className={ring("parent")}><span className={lbl}>Parent SKU{pill("parent")}</span>
            {lockParent
              ? <div className={`${inputCls} flex items-center bg-slate-50 text-slate-600`}>{v.parent ? <><span className="font-mono text-xs">{v.parent.code}</span>&nbsp;{v.parent.name}</> : "ยังไม่มี"}</div>
              : <ParentSkuPicker value={v.parent} onChange={(p) => setV((x) => ({ ...x, parent: p }))} disabled={disabled} disableCreate />}
            {props.parentHint && <div className="mt-0.5 text-[11px] text-slate-400">{props.parentHint}</div>}
          </div>

          {/* 7) ขนาด กว้าง/ยาว/สูง · วงใน · น้ำหนัก */}
          <div>
            <div className="mb-1 flex items-center gap-2">
              <span className="text-xs text-slate-500">{t("ขนาด", "Size")} ({unitLabel(unit)})</span>
              {!lockUnit && (
                <div className="ml-auto flex rounded-lg border border-slate-200 p-0.5 text-[11px]">
                  {(["mm", "cm"] as const).map((u) => <button key={u} type="button" disabled={disabled} onClick={() => set("size_unit", u)} className={`rounded-md px-2 py-0.5 ${draft.size_unit === u ? "bg-slate-800 text-white" : "text-slate-500"}`}>{unitLabel(u)}</button>)}
                </div>
              )}
            </div>
            <div className={SIZE_GRID}>
              {([["size_l", t("กว้าง", "W")], ["size_h", t("ยาว", "L")], ["size_t", t("สูง", "H")], ["inner_w", t("วงในนอน", "Inner W")], ["inner_h", t("วงในตั้ง", "Inner H")], ["weight_g", t("หนัก g", "Weight g")]] as const).map(([k, l]) => (
                <SizeCell key={k} label={l} value={draft[k]} onChange={(x) => set(k, x)} disabled={disabled} bad={bad.includes(k)} className={aiCls(k, draft[k])} />
              ))}
            </div>
          </div>

          {/* 8) ร้านค้า + ราคาซื้อ */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={ring("supplier")}><span className={lbl}>ร้านค้า{pill("supplier")}</span>
              <SupplierPicker value={draft.supplier_id} suppliers={suppliers} disabled={disabled} onChange={pickSupplier} onAddNew={() => setWizard(true)} placeholder="เลือกร้าน (เพิ่มร้านใหม่ได้)" /></div>
            <div className={canCost ? ring("buy_price") : ""}><span className={lbl}>ราคาซื้อ{canCost && pill("buy_price")}</span>
              {canCost ? (
                <div className="flex gap-2">
                  <input inputMode="decimal" value={draft.buy_price} disabled={disabled} onChange={(e) => set("buy_price", e.target.value)} className={`${inputCls} text-right tabular-nums ${bad.includes("buy_price") ? "border-red-400" : ""}`} />
                  <div className="flex shrink-0 rounded-lg border border-slate-200 p-0.5 text-sm">
                    {([["CNY", "¥"], ["THB", "฿"]] as const).map(([c, l]) => <button key={c} type="button" title={c === "CNY" ? t("หยวน", "Yuan (CNY)") : t("บาท", "Baht (THB)")} disabled={disabled} onClick={() => set("buy_currency", c)} className={`rounded-md px-2 ${draft.buy_currency === c ? "bg-slate-800 text-white" : "text-slate-500"}`}>{l}</button>)}
                  </div>
                  <button type="button" disabled={!draft.supplier_id} onClick={() => setHistoryOpen(true)} title="ประวัติราคาซื้อของร้านนี้" className="h-10 shrink-0 rounded-lg border border-slate-200 px-2 text-slate-500 disabled:opacity-40"><Icon name="history" /></button>
                </div>
              ) : <div className={`${inputCls} flex items-center bg-slate-50 text-[12px] text-slate-400`}>คุณไม่มีสิทธิ์ดูต้นทุน</div>}
            </div>
          </div>
          {mode !== "sku" && (
            <div className="grid grid-cols-2 gap-3">
              <input value={draft.supplier_sku} disabled={disabled} onChange={(e) => set("supplier_sku", e.target.value)} placeholder="เลขรุ่นของร้าน" className={inputCls} />
              <input value={draft.supplier_link} disabled={disabled} onChange={(e) => set("supplier_link", e.target.value)} placeholder="ลิงก์สินค้าในร้าน" className={inputCls} />
            </div>
          )}


          {/* 10) หมายเหตุ */}
          <label className={`block${ring("note")}`}><span className={lbl}>หมายเหตุ{pill("note")}{aiTag("note", draft.note)}</span>
            <textarea value={draft.note} disabled={disabled} onChange={(e) => set("note", e.target.value)} rows={4} placeholder="เช่น มีรอยตำหนิเล็กน้อย · ตัวล็อกแบบกด · เก็บคู่กับรุ่น…"
              className={`w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-slate-50${aiCls("note", draft.note)}`} /></label>

          {/* อนุมัติสร้าง SKU จริง (สินค้าใหม่ที่บันทึกแล้ว) */}
          {mode === "new-saved" && itemId && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1 text-[13px] text-slate-700">
                  <b>อนุมัติสร้าง SKU จริง</b>
                  <div className="text-[11px] text-slate-500">{canApprove ? (approveBlock ?? `สร้าง ${code} + ย้ายผลนับ ${tempCode ?? ""} ไปที่ SKU นี้ แล้วพิมพ์ฉลากได้ทันที`) : "หัวหน้า/แอดมินเป็นคนอนุมัติ — กรอกให้ครบแล้วบันทึกไว้ได้เลย"}</div>
                </div>
                {canApprove && <button type="button" disabled={!!approveBlock || disabled} onClick={() => setApproveOpen(true)} className="h-9 rounded-lg bg-emerald-600 px-3 text-sm text-white disabled:opacity-50"><Icon name="check" /> อนุมัติ</button>}
              </div>
            </div>
          )}

          {props.children}
        </div>
      </ERPModal>

      {copyOpen && (
        <CopyFromModal onClose={() => setCopyOpen(false)} shelf={props.shelf ?? []} selfSkuId={props.selfSkuId ?? null} parentId={v.parent?.id ?? null}
          current={v} types={types} tags={tags} uoms={uoms} suppliers={suppliers} canCost={canCost} lockCode={!!lockCode} lockParent={!!lockParent}
          onApply={(next, label, n) => {
            const before = v;
            setV(next); setCopyOpen(false);
            toast.undo(`คัดลอกจาก ${label} แล้ว ${n} ช่อง (ยังไม่บันทึก)`, () => { setV(before); toast.success("ย้อนแล้ว"); });
          }} />
      )}
      {typeListOpen && draft.type_id && (
        <TypeSkusModal typeId={draft.type_id} typeName={typeItem?.name ?? draft.type_name} canPick={!lockCode && !disabled} onClose={() => setTypeListOpen(false)}
          onPick={(c) => { set("sku_code", c); setTypeListOpen(false); }} />
      )}
      <NamePatternModal open={patternOpen} onClose={() => setPatternOpen(false)} pattern={pattern} canEdit={canEditPattern} draft={draft}
        onSaved={(p) => { setPattern(p); if (draft.name_auto) setName(composeName(draft, p)); }} />
      {historyOpen && <PriceHistoryModal onClose={() => setHistoryOpen(false)} supplierId={draft.supplier_id} supplierName={draft.supplier_name} />}
      {wizard && <SupplierWizard onClose={() => setWizard(false)} onCreated={(p) => { setSuppliers((arr) => [...arr, { id: p.id, name: p.name }].sort((a, b) => a.name.localeCompare(b.name, "th"))); setDraft({ supplier_id: p.id, supplier_name: p.name }); setWizard(false); }} />}
      <ConfirmDialog open={!!linkTo} onClose={() => setLinkTo(null)} onConfirm={() => void linkExisting()} loading={linking}
        title={t("รวมเข้าสินค้าเดิม?", "Merge into the existing product?")}
        message={t(`จำนวนที่นับของ ${tempCode ?? "สินค้าใหม่"} ทุกช่องจะย้ายไปที่ ${linkTo?.code ?? ""} ${linkTo?.name_th ?? ""} (ช่องที่นับไว้แล้ว = รวมยอด) แล้วสินค้าใหม่ตัวนี้จะปิดไป — ย้อนกลับเองไม่ได้ ต้องแก้ผลนับที่ตาราง`,
          `All counted qty of ${tempCode ?? "this new item"} moves to ${linkTo?.code ?? ""} ${linkTo?.name_th ?? ""} (bins already counted are added up) and this new item closes — this cannot be undone automatically; fix counts in the table if needed`)}
        confirmText={t("รวมเข้าตัวนี้", "Merge")} />
      <ConfirmDialog open={approveOpen} onClose={() => setApproveOpen(false)} onConfirm={() => void approve()} loading={approving}
        title={`อนุมัติสร้าง SKU ${code}?`} confirmText="อนุมัติ สร้าง SKU"
        message={<>
          ระบบจะสร้าง SKU <b className="font-mono">{code}</b> &ldquo;{v.name}&rdquo; (บาร์โค้ด = รหัสเดียวกัน) พร้อมแท็ก ร้าน ราคาซื้อ และรูป แล้วย้ายผลนับของ {tempCode} ไปที่ SKU นี้
          <div className="mt-2 text-[12px] text-amber-700">ย้อนกลับอัตโนมัติไม่ได้ — ถ้าสร้างผิด ปิดใช้งาน SKU ได้ที่หน้าสินค้า</div>
        </>} />
    </>
  );
}

// ─────────── กล่องรูป (ลากวาง · Ctrl+V · เลือกไฟล์ · ถ่ายจากมือถือ) ───────────
function ImagesBox({ api, disabled }: { api: FormImagesApi; disabled?: boolean }) {
  const toast = useToast();
  const t = useT();
  const canAdd = !!api.onAdd && !disabled;
  // กล่องโยนรูปกลาง ImageDropBox (ลากวาง · Ctrl+V · เลือกไฟล์ · ถ่ายรูป · ปุ่มขนาดย่อ) — จุดตั้งค่า "รูปจากหน้านับสต๊อก" (เจ้าของสั่ง 2026-12-18)
  const rz = useUploadResize("stock_count", { fallbackPx: 1600 });
  const addFiles = async (files: File[]) => {
    const d = await rz.resolve();
    if (!d) return;
    const out: File[] = [];
    for (const f of files) { try { out.push(await applyResize(f, d, "long")); } catch { out.push(f); } }
    api.onAdd?.(out);
  };
  return (
    <div className="space-y-2">
      {api.list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {api.list.map((p) => (
            <div key={p.id} className={`relative h-20 w-20 overflow-hidden rounded-lg border-2 ${p.tone === "gone" ? "border-red-300 opacity-40" : p.tone === "fail" ? "border-dashed border-red-400" : p.primary ? "border-blue-500" : "border-transparent"}`}>
              <img src={p.url} alt="" className="h-full w-full object-cover" />
              {api.onPrimary && p.tone !== "gone" && !disabled && (
                <button type="button" onClick={() => api.onPrimary?.(p.id)} title="ตั้งเป็นรูปหลัก" className="absolute left-1 top-1 rounded bg-white/90 px-1 text-xs"><Icon name="star" className={p.primary ? "text-amber-500" : "text-slate-400"} /></button>
              )}
              {api.onRemove && p.removable !== false && !disabled && (
                <button type="button" onClick={() => api.onRemove?.(p.id)} title={p.tone === "gone" ? "เอากลับ" : "เอารูปนี้ออก"} className="absolute right-1 top-1 rounded bg-white/90 px-1 text-xs text-slate-600"><Icon name={p.tone === "gone" ? "arrow-back-up" : "x"} /></button>
              )}
              {api.onSlot && p.slot && p.tone !== "gone" && !disabled && (
                <select value={p.slot} onChange={(e) => api.onSlot?.(p.id, e.target.value as PhotoSlot)} title={t("แบบรูป", "Photo type")}
                  className="absolute inset-x-0 bottom-0 h-5 w-full appearance-none bg-slate-800/75 text-center text-[10px] text-white outline-none">
                  {PHOTO_SLOTS.map((sl) => <option key={sl} value={sl}>{t(PHOTO_SLOT_LABEL[sl].th, PHOTO_SLOT_LABEL[sl].en)}</option>)}
                </select>
              )}
              {!api.onSlot && p.slot && <div className="absolute inset-x-0 bottom-0 bg-slate-800/70 py-0.5 text-center text-[10px] text-white">{t(PHOTO_SLOT_LABEL[p.slot].th, PHOTO_SLOT_LABEL[p.slot].en)}</div>}
              {p.badge && !p.slot && <div className={`absolute inset-x-0 bottom-0 py-0.5 text-center text-[10px] text-white ${p.tone === "gone" || p.tone === "fail" ? "bg-red-600/85" : p.tone === "new" ? "bg-blue-600/80" : "bg-slate-700/70"}`}>{p.badge}</div>}
            </div>
          ))}
        </div>
      )}
      {canAdd && <ImageDropBox rz={rz} onFiles={(fs) => void addFiles(fs)} busy={api.busy} onReject={() => toast.error(t("วางได้เฉพาะรูป", "Images only"))}
        title={t("รูปสินค้า (หลายรูปได้)", "Product photos (several OK)")} />}
      {!canAdd && !api.list.length && <div className="py-4 text-xs text-slate-400">{t("ยังไม่มีรูป", "No photos yet")}</div>}
      {api.note && <div className="text-[11px] text-slate-400">{api.note}</div>}
    </div>
  );
}

type PhotoMatchRow = { id: string; code: string; name_th: string | null; color: string | null; cover_image_r2_key: string | null; image_key: string; similarity: number };

// ─────────── Copy จากสินค้าอื่น (สเปก A4) ───────────
type CopyData = { draft: Partial<NpDraft>; familyIds: string[]; name: string; parent: ParentSkuPickerValue | null; label: string };
type CmpRow = { key: string; label: string; cur: string; next: string; apply: (x: FormValues) => FormValues };

/** ป๊อป Copy จากสินค้าอื่น — export ให้แถบข้อมูลสินค้าในหน้านับใช้ตัวเดียวกัน (count-info-fields) */
export function CopyFromModal({ onClose, shelf, selfSkuId, parentId, current, types, tags, uoms, suppliers, canCost, lockCode, lockParent, onApply }: {
  onClose: () => void; shelf: CopySource[]; selfSkuId: string | null; parentId: string | null; current: FormValues;
  types: OptionItem[]; tags: OptionItem[]; uoms: OptionItem[]; suppliers: { id: string; name: string }[]; canCost: boolean; lockCode: boolean; lockParent: boolean;
  onApply: (next: FormValues, label: string, n: number) => void;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<"shelf" | "parent" | "search">(shelf.length ? "shelf" : parentId ? "parent" : "search");
  const [sibs, setSibs] = useState<{ id: string; code: string; name_th: string | null; color: string | null; cover_image_r2_key: string | null }[] | null>(null);
  const [src, setSrc] = useState<CopyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (tab !== "parent" || !parentId || sibs) return;
    void npPost<{ rows: NonNullable<typeof sibs> }>({ op: "siblings", parent_id: parentId }).then((j) => setSibs(j.rows)).catch(() => setSibs([]));
  }, [tab, parentId, sibs]);

  const loadSku = async (id: string) => {
    setLoading(true);
    try {
      const j = await npPost<{ draft: Partial<NpDraft>; family_ids: string[]; source: { code: string }; name: string; parent: { id: string; code: string; name: string } | null }>({ op: "copy", sku_id: id });
      setSrc({ draft: j.draft, familyIds: j.family_ids, name: j.name, parent: j.parent ? { ...j.parent, image_key: null } : null, label: j.source.code }); setOff(new Set());
    } catch (e) { toast.error(e instanceof Error ? e.message : "โหลดสินค้าต้นแบบไม่สำเร็จ"); }
    finally { setLoading(false); }
  };
  const loadNew = (s: Extract<CopySource, { kind: "new" }>) => {
    const d = dataToDraft(s.data);
    setSrc({ draft: d, familyIds: [d.type_id, ...d.tag_ids].filter(Boolean), name: s.name ?? "", parent: null, label: s.code }); setOff(new Set());
  };

  const rows = useMemo<CmpRow[]>(() => {
    if (!src) return [];
    const out: CmpRow[] = [];
    const cd = current.draft, sd = src.draft;
    const typeIds = new Set(types.map((t) => t.id));
    const srcType = src.familyIds.find((f) => typeIds.has(f)) ?? "";
    const srcTags = src.familyIds.filter((f) => !typeIds.has(f) && tags.some((t) => t.id === f));
    const nm = (list: OptionItem[], id: string) => list.find((x) => x.id === id)?.name ?? "";
    const add = (key: string, label: string, cur: string, next: string, apply: CmpRow["apply"]) => {
      if (!next.trim() || normName(cur) === normName(next)) return;
      out.push({ key, label, cur: cur || "—", next, apply });
    };
    const d = (p: Partial<NpDraft>) => (x: FormValues): FormValues => ({ ...x, draft: { ...x.draft, ...p } });
    add("name", "ชื่อ", current.name, src.name, (x) => ({ ...x, name: src.name, draft: { ...x.draft, name_auto: false } }));
    if (!lockParent && src.parent) add("parent", "Parent SKU", current.parent?.code ?? "", src.parent.code, (x) => ({ ...x, parent: src.parent }));
    if (srcType) add("type", "ประเภท", nm(types, cd.type_id) || cd.type_name, nm(types, srcType), d({ type_id: srcType, type_name: nm(types, srcType), kind: types.find((t) => t.id === srcType)?.kind ?? cd.kind }));
    if (srcTags.length) {
      const curNames = cd.tag_ids.map((t) => nm(tags, t)).filter(Boolean).sort().join(", ");
      const nextNames = srcTags.map((t) => nm(tags, t)).filter(Boolean).sort().join(", ");
      add("tags", "แท็ก", curNames, nextNames, d({ tag_ids: srcTags }));
    }
    if (sd.supplier_id) add("supplier", "ร้านค้า", cd.supplier_name || suppliers.find((s) => s.id === cd.supplier_id)?.name || "", sd.supplier_name || suppliers.find((s) => s.id === sd.supplier_id)?.name || "ร้าน", d({ supplier_id: sd.supplier_id, supplier_name: sd.supplier_name ?? "" }));
    if (canCost && sd.buy_price) {
      const cur = cd.buy_price ? `${cd.buy_currency === "THB" ? "฿" : "¥"}${cd.buy_price}` : "";
      add("buy", "ราคาซื้อ", cur, `${sd.buy_currency === "THB" ? "฿" : "¥"}${sd.buy_price}`, d({ buy_price: sd.buy_price, buy_currency: sd.buy_currency ?? cd.buy_currency }));
    }
    if (sd.uom_id) add("uom", "หน่วย", nm(uoms, cd.uom_id), nm(uoms, sd.uom_id) || "หน่วย", d({ uom_id: sd.uom_id }));
    if (sd.color) add("color", "ตัวเลือก", cd.color, sd.color, d({ color: sd.color }));
    if (sd.price) add("price", "ราคาขาย", cd.price, sd.price, d({ price: sd.price }));
    const size = (x: Partial<NpDraft>) => [x.size_l, x.size_h, x.size_t].some(Boolean) ? `${[x.size_l, x.size_h, x.size_t].map((n) => n || "-").join(" × ")} ${unitLabel(x.size_unit ?? "mm")}` : "";
    add("size", "ขนาด กว้าง×ยาว×สูง", size(cd), size(sd), d({ size_l: sd.size_l ?? "", size_h: sd.size_h ?? "", size_t: sd.size_t ?? "", size_unit: sd.size_unit ?? cd.size_unit }));
    const inner = (x: Partial<NpDraft>) => (x.inner_w || x.inner_h ? `${x.inner_w || "-"} × ${x.inner_h || "-"}` : "");
    add("inner", "วงใน", inner(cd), inner(sd), d({ inner_w: sd.inner_w ?? "", inner_h: sd.inner_h ?? "" }));
    if (sd.weight_g) add("weight", "น้ำหนัก (กรัม)", cd.weight_g, sd.weight_g, d({ weight_g: sd.weight_g }));
    if (!lockCode && sd.supplier_sku) add("supplier_sku", "เลขรุ่นร้าน", cd.supplier_sku, sd.supplier_sku, d({ supplier_sku: sd.supplier_sku, supplier_link: sd.supplier_link ?? cd.supplier_link }));
    return out;
  }, [src, current, types, tags, uoms, suppliers, canCost, lockCode, lockParent]);

  const picked = rows.filter((r) => !off.has(r.key));
  const apply = () => {
    if (!src || !picked.length) return;
    let next = current;
    for (const r of picked) next = r.apply(next);
    next = { ...next, draft: { ...next.draft, copied_from: src.label } };
    onApply(next, src.label, picked.length);
  };

  const tabBtn = (k: typeof tab, l: string, n?: number) => (
    <button type="button" onClick={() => { setTab(k); setSrc(null); }} className={`rounded-lg px-3 py-1 text-sm ${tab === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{l}{n != null ? ` (${n})` : ""}</button>
  );
  const shelfList = shelf.filter((s) => !(s.kind === "sku" && s.id === selfSkuId));

  return (
    <ERPModal open onClose={onClose} title="Copy จากสินค้าอื่น" size="md" zIndex={60} defaultExpanded={false}
      footer={src ? (
        <div className="flex w-full items-center gap-2">
          <button type="button" onClick={() => setSrc(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">เลือกตัวอื่น</button>
          <span className="flex-1" />
          <button type="button" disabled={!picked.length} onClick={apply} className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white disabled:opacity-50">ยืนยันคัดลอก {picked.length} ช่อง</button>
        </div>
      ) : undefined}>
      {!src ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1">{tabBtn("shelf", "สินค้าในชั้นนี้", shelfList.length)}{tabBtn("parent", "Parent เดียวกัน")}{tabBtn("search", "ค้นสินค้าอื่น")}</div>
          {loading && <div className="py-6 text-center text-sm text-slate-400">กำลังโหลด…</div>}
          {!loading && tab === "shelf" && (shelfList.length ? (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {shelfList.map((s) => (
                <li key={`${s.kind}-${s.id}`}><button type="button" onClick={() => (s.kind === "sku" ? void loadSku(s.id) : loadNew(s))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <span className="font-mono text-xs text-slate-500">{s.code}</span><span className="min-w-0 flex-1 truncate">{s.name ?? "—"}</span>
                  {s.kind === "new" && <span className="rounded bg-amber-50 px-1.5 text-[11px] text-amber-700">สินค้าใหม่</span>}
                </button></li>
              ))}
            </ul>
          ) : <div className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">ยังไม่มีสินค้าอื่นที่นับในชั้นนี้</div>)}
          {!loading && tab === "parent" && (!parentId ? <div className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">ยังไม่ได้เลือก Parent SKU — เลือกในฟอร์มก่อน หรือใช้ &ldquo;ค้นสินค้าอื่น&rdquo;</div>
            : sibs == null ? <div className="py-6 text-center text-sm text-slate-400">กำลังโหลด…</div>
            : !sibs.filter((s) => s.id !== selfSkuId).length ? <div className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">ยังไม่มี SKU อื่นใน Parent นี้</div>
            : (
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {sibs.filter((s) => s.id !== selfSkuId).map((s) => (
                  <li key={s.id}><button type="button" onClick={() => void loadSku(s.id)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
                    {s.cover_image_r2_key ? <img src={r2thumb(s.cover_image_r2_key, 64)} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="h-8 w-8 rounded bg-slate-100" />}
                    <span className="font-mono text-xs text-slate-500">{s.code}</span><span className="min-w-0 flex-1 truncate">{s.name_th}</span><span className="text-[11px] text-slate-400">{s.color}</span>
                  </button></li>
                ))}
              </ul>
            ))}
          {!loading && tab === "search" && <SkuPicker value={null} placeholder="ค้นจากชื่อ / รหัส…" onChange={(x) => { if (x) void loadSku(x.id); }} />}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-sm text-slate-600">เทียบกับ <b className="font-mono">{src.label}</b> — ติ๊กเฉพาะค่าที่ต้องการคัดลอก (ยังไม่บันทึกจนกดบันทึกในฟอร์ม)</div>
          {!rows.length ? <div className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">ค่าเหมือนกันทุกช่อง — ไม่มีอะไรให้คัดลอก</div> : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] text-slate-400"><th className="w-8" /><th className="py-1">ช่อง</th><th>ค่าตอนนี้</th><th /><th>จะเปลี่ยนเป็น</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const on = !off.has(r.key);
                  return (
                    <tr key={r.key} className={on ? "" : "opacity-50"} onClick={() => setOff((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })}>
                      <td className="py-1.5"><Icon name={on ? "square-check" : "square"} className={on ? "text-blue-600" : "text-slate-300"} /></td>
                      <td className="cursor-pointer py-1.5 text-slate-500">{r.label}</td>
                      <td className="max-w-[9rem] truncate py-1.5 text-slate-400 line-through">{r.cur}</td>
                      <td className="px-1 text-slate-300"><Icon name="arrow-right" /></td>
                      <td className="max-w-[10rem] truncate py-1.5 font-medium text-blue-700">{r.next}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </ERPModal>
  );
}

// ─────────── ดูรายการที่ใช้ประเภทนี้ (สเปก A9) ───────────
/** รหัสถัดไปจากรหัสต้นแบบ: เพิ่มเลขท้าย 1 คงจำนวนหลักเดิม (ไม่มีเลข = ต่อ 01) */
export function nextCodeAfter(code: string): string {
  const c = normCode(code);
  const m = /^(.*?)(\d+)([^\d]*)$/.exec(c);
  if (!m) return `${c}01`;
  const n = String(Number(m[2]) + 1).padStart(m[2].length, "0");
  return `${m[1]}${n}${m[3]}`;
}

function TypeSkusModal({ typeId, typeName, canPick, onClose, onPick }: { typeId: string; typeName: string; canPick: boolean; onClose: () => void; onPick: (code: string) => void }) {
  type Row = { id: string; code: string; name_th: string | null; color: string | null; cover_image_r2_key: string | null };
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  useEffect(() => { void npPost<{ rows: Row[]; total: number }>({ op: "type_skus", type_id: typeId }).then((j) => { setRows(j.rows); setTotal(j.total); }).catch(() => setRows([])); }, [typeId]);
  const nq = normName(q);
  const shown = (rows ?? []).filter((r) => !nq || normName(`${r.code} ${r.name_th ?? ""}`).includes(nq));
  return (
    <ERPModal open onClose={onClose} title={`สินค้าประเภท ${typeName || ""}`} description={rows ? `${total.toLocaleString("th-TH")} รายการ${canPick ? " · กดเพื่อใช้รหัสถัดจากตัวนั้น" : ""}` : undefined} size="md" zIndex={60} defaultExpanded={false}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นรหัส / ชื่อ…" className="mb-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400" />
      {rows == null ? <div className="py-6 text-center text-sm text-slate-400">กำลังโหลด…</div> : !shown.length ? <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีสินค้าประเภทนี้</div> : (
        <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {shown.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              {r.cover_image_r2_key ? <img src={r2thumb(r.cover_image_r2_key, 64)} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="h-8 w-8 rounded bg-slate-100" />}
              <span className="font-mono text-xs text-slate-600">{r.code}</span>
              <span className="min-w-0 flex-1 truncate text-slate-700">{r.name_th}</span>
              {canPick && <button type="button" onClick={() => onPick(nextCodeAfter(r.code))} title={`ใช้ ${nextCodeAfter(r.code)}`} className="shrink-0 rounded border border-slate-200 px-2 py-0.5 text-[12px] text-blue-700 hover:bg-blue-50">ใช้ต่อ → <span className="font-mono">{nextCodeAfter(r.code)}</span></button>}
            </li>
          ))}
        </ul>
      )}
    </ERPModal>
  );
}

function NamePatternModal({ open, onClose, pattern, canEdit, draft, onSaved }: { open: boolean; onClose: () => void; pattern: NamePart[]; canEdit: boolean; draft: NpDraft; onSaved: (p: NamePart[]) => void }) {
  const toast = useToast();
  const [p, setP] = useState<NamePart[]>(pattern);
  const [busy, setBusy] = useState(false);
  const prev = useRef(pattern);
  useEffect(() => { if (open) { setP(pattern); prev.current = pattern; } }, [open, pattern]);
  const move = (i: number, d: -1 | 1) => setP((arr) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const save = async () => {
    setBusy(true);
    try {
      await npPost({ op: "set_settings", name_pattern: p });
      onSaved(p); onClose();
      const before = prev.current;
      toast.undo("ตั้งรูปแบบชื่อแล้ว (ใช้ทุกคน)", async () => { await npPost({ op: "set_settings", name_pattern: before }); onSaved(before); toast.success("ย้อนแล้ว"); });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  if (!open) return null;
  return (
    <ERPModal open onClose={onClose} title="รูปแบบชื่ออัตโนมัติ" size="sm" zIndex={60} hasUnsavedChanges={JSON.stringify(p) !== JSON.stringify(pattern)}
      footer={canEdit ? <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button><button type="button" disabled={busy || !p.length} onClick={() => void save()} className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white disabled:opacity-50">บันทึก</button></div> : undefined}>
      <div className="space-y-2 text-sm">
        <p className="text-slate-600">ชื่อจะต่อจากส่วนที่ติ๊ก ตามลำดับ · ช่องที่ว่างจะข้ามไป{!canEdit && " — ดูได้อย่างเดียว (ต้องมีสิทธิ์จัดการตัวเลือก)"}</p>
        {[...p, ...NAME_PARTS.map((x) => x.key).filter((k) => !p.includes(k))].map((k) => {
          const on = p.includes(k), i = p.indexOf(k);
          return (
            <div key={k} className="flex items-center gap-2 rounded border border-slate-100 px-2 py-1">
              <input type="checkbox" checked={on} disabled={!canEdit} onChange={() => setP((a) => (on ? a.filter((x) => x !== k) : [...a, k]))} />
              <span className="flex-1">{NAME_PARTS.find((x) => x.key === k)?.label}</span>
              {on && canEdit && <><button type="button" onClick={() => move(i, -1)} className="px-1 text-slate-400">▲</button><button type="button" onClick={() => move(i, 1)} className="px-1 text-slate-400">▼</button></>}
            </div>
          );
        })}
        <div className="rounded bg-slate-50 px-2 py-1 text-[12px] text-slate-600">ตัวอย่าง: <b>{composeName(draft, p) || "ห่วงตัวดี วงใน 30×20 ทอง"}</b></div>
      </div>
    </ERPModal>
  );
}

function PriceHistoryModal({ onClose, supplierId, supplierName }: { onClose: () => void; supplierId: string; supplierName: string }) {
  type Row = { id: string; old_price: number | null; new_price: number | null; currency: string; changed_by_name: string | null; changed_at: string; sku?: { code?: string; name_th?: string } | null };
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void npPost<{ rows: Row[] }>({ op: "price_history", supplier_id: supplierId }).then((j) => setRows(j.rows)).catch((e) => setErr(e instanceof Error ? e.message : "โหลดไม่ได้"));
  }, [supplierId]);
  return (
    <ERPModal open onClose={onClose} title={`ประวัติราคาซื้อ · ${supplierName || "ร้านนี้"}`} size="md" zIndex={60} defaultExpanded={false}>
      {err ? <div className="text-sm text-red-600">{err}</div> : !rows ? <div className="py-6 text-center text-sm text-slate-400">กำลังโหลด…</div> : !rows.length ? <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีประวัติราคาของร้านนี้</div> : (
        <ul className="divide-y divide-slate-100 text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="font-mono text-xs text-slate-500">{r.sku?.code}</span>
              <span className="min-w-0 flex-1 truncate text-slate-700">{r.sku?.name_th}</span>
              <span className="tabular-nums">{r.old_price != null ? `${r.old_price} → ` : ""}{r.currency === "THB" ? "฿" : "¥"}<b>{r.new_price}</b></span>
              <span className="text-[11px] text-slate-400">{new Date(r.changed_at).toLocaleDateString("th-TH")} {r.changed_by_name ?? ""}</span>
            </li>
          ))}
        </ul>
      )}
    </ERPModal>
  );
}
