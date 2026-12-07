"use client";

/**
 * ฟอร์ม "ข้อมูลสินค้า" ของสินค้าใหม่ในหน้านับสต๊อก (session 2 · spec ข้อ 2-3 + ภาคผนวก C · เจ้าของเลือก ข้อ 1,7,8,9,10,13,15,18,19,20 + ก + ข)
 *   ประเภท (กรอกก่อน · แยกสินค้า/วัตถุดิบ) → รหัส SKU (= บาร์โค้ด ล็อก · ตรวจซ้ำทันที · แนะนำรหัสถัดไป) → ขนาด/วงใน/สี/หน่วย/น้ำหนัก/สถานะ
 *   → ชื่ออัตโนมัติ (ตั้งรูปแบบได้ · แก้เองได้) → ร้าน + ราคาซื้อ CNY/THB + เลขรุ่นร้าน + ลิงก์ → แท็ก → ข้อมูลขาย (ไม่บังคับ)
 *   ตัวช่วย: ไมค์แยกคำลงช่อง (ตรวจก่อนใช้) · คัดลอกจากสินค้าเดิม · จำค่าล่าสุด · ตรวจของซ้ำ (ประเภท+ขนาด+สี) · อนุมัติสร้าง SKU + พิมพ์ฉลาก
 * ค่าในฟอร์มทั้งหมดเก็บใน data ของ erp_stock_count_new_items (สถานี count-station เป็นคนบันทึก) — ไฟล์นี้ไม่บันทึกเอง ยกเว้นปุ่มอนุมัติ
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { OptionPicker, useOptions } from "@/components/option-manager";
import { SupplierPicker, usePartnerSuppliers } from "@/components/supplier-picker";
import { SupplierWizard } from "@/components/supplier-wizard";
import { SkuPicker } from "@/components/pickers";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useVoiceInput } from "@/components/voice-assistant/use-voice-input";
import { openBarcodePrint } from "@/components/barcode-print/open";
import { apiFetch } from "@/lib/api";
import {
  DEFAULT_NAME_PATTERN, EMPTY_DRAFT, ITEM_CONDITIONS, NAME_PARTS, STICKY_KEYS, composeName, invalidNumbers, normCode, normName,
  parseVoiceLocal, stickyFrom, unitLabel, type NamePart, type NpDraft,
} from "@/lib/count-new-product";
import type { OptionItem } from "@/lib/option-kinds";

const API = "/api/inventory/count/new-product";
async function npPost<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const res = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ error: `เซิร์ฟเวอร์ตอบผิดรูปแบบ (${res.status})` }));
  if (!res.ok || j.error) throw new Error(j.error || `ทำไม่สำเร็จ (${res.status})`);
  return j as T;
}

// ── จำค่าล่าสุด (ภาคผนวก C) ──
const STICKY_STORE = "stock_count_np_sticky";
export function loadSticky(): Partial<NpDraft> {
  try { const v = JSON.parse(localStorage.getItem(STICKY_STORE) ?? "null"); return v && typeof v === "object" ? (v as Partial<NpDraft>) : {}; } catch { return {}; }
}
export function saveSticky(d: NpDraft) { try { localStorage.setItem(STICKY_STORE, JSON.stringify(stickyFrom(d))); } catch { /* */ } }
function clearSticky() { try { localStorage.removeItem(STICKY_STORE); } catch { /* */ } }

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

type DupHit = { skus: { id: string; code: string; name_th: string | null }[]; new_items: { id: string; temp_code: string; name: string | null }[] };
type CodeCheck = { code: string; sku: { id: string; code: string; name_th: string | null; is_active: boolean } | null; reserved: { id: string; temp_code: string; name: string | null } | null };

export function NewProductForm({
  draft, onDraft, name, onName, itemId, tempCode, disabled, dirty, qty, onOpenSku, onOpenNewItem, onApproved,
}: {
  draft: NpDraft;
  onDraft: (d: NpDraft) => void;
  name: string;
  onName: (n: string) => void;
  /** id ของสินค้าใหม่ (มีแล้ว = บันทึกครั้งแรกแล้ว → อนุมัติได้) */
  itemId: string | null;
  tempCode: string | null;
  disabled?: boolean;
  /** มีช่องที่ยังไม่บันทึก → อนุมัติไม่ได้ */
  dirty: boolean;
  /** จำนวนที่นับ (ใช้เป็นจำนวนฉลากตอนพิมพ์) */
  qty: number | null;
  onOpenSku: (skuId: string) => void;
  onOpenNewItem: (newItemId: string) => void;
  onApproved: (sku: { id: string; code: string }) => void;
}) {
  const toast = useToast();
  const canApprove = usePermission("stock.count.approve_new");
  const canCost = usePermission("products.cost.view");
  const { items: types } = useOptions("type");
  const { items: colors } = useOptions("color");
  const { items: uoms } = useOptions("uom");
  const { items: tags } = useOptions("tag");
  const [suppliers, setSuppliers] = usePartnerSuppliers(true);
  const [{ pattern, canEdit: canEditPattern }, setPattern] = useNamePattern();
  const [wizard, setWizard] = useState(false);
  const [patternOpen, setPatternOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approving, setApproving] = useState(false);
  const [salesOpen, setSalesOpen] = useState(!!draft.price);
  const [codeCheck, setCodeCheck] = useState<CodeCheck | null>(null);
  const [dup, setDup] = useState<DupHit | null>(null);
  const [voiceText, setVoiceText] = useState("");
  const [voicePreview, setVoicePreview] = useState<Partial<NpDraft> | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [listen, setListen] = useState(false);

  const set = <K extends keyof NpDraft>(k: K, v: NpDraft[K]) => onDraft({ ...draft, [k]: v });
  const patch = (p: Partial<NpDraft>) => onDraft({ ...draft, ...p });
  const inputCls = "h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-500";
  const lbl = "text-xs text-slate-500";
  const typeItem = types.find((t) => t.id === draft.type_id) ?? null;
  const colorItem = useMemo(() => colors.find((c) => normName(c.name) === normName(draft.color)) ?? null, [colors, draft.color]);
  const bad = invalidNumbers(draft);

  // ── ชื่ออัตโนมัติ: ตามรูปแบบจนกว่าผู้ใช้แก้เอง ──
  const autoName = composeName(draft, pattern);
  useEffect(() => {
    if (draft.name_auto && autoName && autoName !== name) onName(autoName);
  }, [autoName, draft.name_auto]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── ตรวจรหัสซ้ำทันที (หน่วง 400ms) ──
  const code = normCode(draft.sku_code);
  useEffect(() => {
    if (!code) { setCodeCheck(null); return; }
    const t = setTimeout(() => { void npPost<CodeCheck>({ op: "check_code", code, exclude_new_item_id: itemId }).then(setCodeCheck).catch(() => {}); }, 400);
    return () => clearTimeout(t);
  }, [code, itemId]);

  // ── ข้อ 9: ตรวจของซ้ำ ประเภท + ขนาด + สี ──
  const dupSig = JSON.stringify([draft.type_id, draft.color, draft.size_l, draft.size_h, draft.size_t, draft.inner_w, draft.inner_h]);
  useEffect(() => {
    if (!draft.type_id || !(draft.color || draft.size_l || draft.inner_w)) { setDup(null); return; }
    const t = setTimeout(() => {
      void npPost<DupHit>({ op: "dup", type_id: draft.type_id, color: draft.color, size_l: draft.size_l, size_h: draft.size_h, size_t: draft.size_t, inner_w: draft.inner_w, inner_h: draft.inner_h, exclude_new_item_id: itemId })
        .then((j) => setDup(j.skus.length || j.new_items.length ? j : null)).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [dupSig, itemId]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── แนะนำรหัสถัดไปตามประเภท ──
  const suggest = async (typeId: string, fillIfEmpty: boolean) => {
    try {
      const j = await npPost<{ prefix: string | null; code: string | null }>({ op: "suggest_code", type_id: typeId, exclude_new_item_id: itemId });
      if (j.code && (!fillIfEmpty || !normCode(draft.sku_code))) return j.code;
      if (!j.prefix && !fillIfEmpty) toast.info("ประเภทนี้ยังไม่ได้ตั้งรหัสนำหน้า — ตั้งได้ที่ \"จัดการประเภท\" (ไอคอนดินสอ)");
    } catch { /* */ }
    return null;
  };
  const pickType = async (id: string | null, it: OptionItem | null) => {
    const next: NpDraft = { ...draft, type_id: id ?? "", type_name: it?.name ?? "", kind: it?.kind ?? draft.kind };
    if (it?.default_uom_id && !draft.uom_id) next.uom_id = it.default_uom_id;
    onDraft(next);
    if (id && !normCode(draft.sku_code)) { const c = await suggest(id, true); if (c) onDraft({ ...next, sku_code: c }); }
  };

  // ── ข้อ 10: คัดลอกจากสินค้าเดิม ──
  const copyFrom = async (skuId: string) => {
    try {
      const j = await npPost<{ draft: Partial<NpDraft>; family_ids: string[]; source: { code: string } }>({ op: "copy", sku_id: skuId });
      const typeIds = new Set(types.map((t) => t.id));
      const tid = j.family_ids.find((f) => typeIds.has(f)) ?? "";
      const t = types.find((x) => x.id === tid);
      const tagIds = j.family_ids.filter((f) => !typeIds.has(f) && tags.some((x) => x.id === f));
      onDraft({ ...draft, ...j.draft, sku_code: "", type_id: tid || draft.type_id, type_name: t?.name ?? draft.type_name, kind: (t?.kind ?? j.draft.kind ?? draft.kind) as NpDraft["kind"], tag_ids: tagIds, name_auto: true });
      setCopyOpen(false);
      toast.success(`คัดลอกจาก ${j.source.code} แล้ว — ใส่รหัส SKU ใหม่ และแก้ช่องที่ต่าง`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "คัดลอกไม่สำเร็จ"); }
  };

  // ── ไมค์: พูด → แยกคำลงช่อง → ให้ตรวจก่อนใช้ ──
  useEffect(() => { apiFetch("/api/voice-assistant/command").then((r) => (r.ok ? r.json() : null)).then((j) => setListen(!!j?.listen)).catch(() => {}); }, []);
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
        if (sv("detail")) ai.detail = sv("detail");
        if (sv("supplier_sku")) ai.supplier_sku = sv("supplier_sku");
        if (sv("sku_code")) ai.sku_code = normCode(sv("sku_code"));
        setVoicePreview({ ...local, ...ai });
      }
    } catch { /* AI ปิด = ใช้ตัวแยกฟรี */ }
    finally { setVoiceBusy(false); }
  };
  const voice = useVoiceInput({ listenAvailable: listen, disabled: disabled || voiceBusy, onText: (t) => void runVoice(t), onInterim: setVoiceText });
  const VOICE_LABEL: Partial<Record<keyof NpDraft, string>> = {
    type_name: "ประเภท", sku_code: "รหัส", size_l: "กว้าง/ยาว", size_h: "สูง", size_t: "หนา", size_unit: "หน่วยขนาด", inner_w: "วงในแนวนอน", inner_h: "วงในแนวตั้ง",
    color: "สี", uom_id: "หน่วย", weight_g: "น้ำหนัก (ก.)", buy_price: "ราคาซื้อ", buy_currency: "สกุลเงิน", price: "ราคาขาย", supplier_sku: "เลขรุ่นร้าน", supplier_name: "ร้าน", detail: "รายละเอียด",
  };
  const shownVoice = voicePreview ? (Object.entries(voicePreview) as [keyof NpDraft, string][]).filter(([k, v]) => VOICE_LABEL[k] && v) : [];

  // ── อนุมัติ → สร้าง SKU จริง (ข้อ 1) + พิมพ์ฉลาก (ข้อ 8) ──
  const approve = async () => {
    if (!itemId || approving) return;
    setApproving(true);
    try {
      const j = await npPost<{ sku: { id: string; code: string; name: string }; moved: unknown }>({ op: "approve", new_item_id: itemId });
      setApproveOpen(false);
      toast.action(`สร้าง SKU ${j.sku.code} แล้ว · ผลนับย้ายไปที่ SKU นี้`, "พิมพ์ฉลาก", () => openBarcodePrint([{ skuId: j.sku.id, qty: Math.max(1, qty ?? 1) }]));
      onApproved(j.sku);
    } catch (e) { toast.error(e instanceof Error ? e.message : "อนุมัติไม่สำเร็จ"); }
    finally { setApproving(false); }
  };
  const approveBlock = !code ? "ยังไม่มีรหัส SKU" : codeCheck?.sku ? "รหัสซ้ำกับ SKU ที่มีอยู่" : codeCheck?.reserved ? "รหัสซ้ำกับสินค้าใหม่ตัวอื่น" : !draft.type_id ? "ยังไม่เลือกประเภท" : !name.trim() ? "ยังไม่มีชื่อ" : dirty ? "มีช่องที่ยังไม่บันทึก — กดบันทึกก่อน" : !itemId ? "ต้องบันทึกครั้งแรกก่อน" : null;
  const sticky = useMemo(() => loadSticky(), [itemId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const stickyN = STICKY_KEYS.filter((k) => { const v = sticky[k]; return Array.isArray(v) ? v.length : !!v; }).length;

  return (
    <div className="space-y-3">
      {/* แถบตัวช่วย */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">รอตรวจสอบ · ยังไม่เป็น SKU จริง</span>
        <span className="flex-1" />
        <button type="button" disabled={disabled || voice.listenMode === "none"} {...voice.holdProps}
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs ${voice.phase === "recording" ? "border-red-300 bg-red-50 text-red-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
          <Icon name="microphone" /> {voice.phase === "recording" ? "กำลังฟัง… (แตะอีกครั้งเพื่อจบ)" : voice.phase === "transcribing" || voiceBusy ? "กำลังแยกคำ…" : "พูดกรอก"}
        </button>
        <button type="button" disabled={disabled} onClick={() => setCopyOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon name="copy" /> คัดลอกจากสินค้าเดิม</button>
      </div>
      {stickyN > 0 && !itemId && (
        <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[12px] text-slate-600">
          <Icon name="history" /> ใช้ค่าที่จำไว้จากชิ้นก่อน ({stickyN} ช่อง: ประเภท/หน่วย/ร้าน/แท็ก…)
          <button type="button" onClick={() => { clearSticky(); onDraft({ ...EMPTY_DRAFT, sku_code: draft.sku_code }); }} className="ml-auto text-blue-600 hover:underline">ล้างค่าที่จำ</button>
        </div>
      )}
      {(voiceText || voicePreview) && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-2 text-[13px]">
          <div className="text-slate-600">ได้ยินว่า: &ldquo;{voiceText}&rdquo;</div>
          {shownVoice.length > 0 ? (
            <>
              <div className="mt-1 flex flex-wrap gap-1">
                {shownVoice.map(([k, v]) => <span key={k} className="rounded bg-white px-1.5 py-0.5 text-[12px] text-slate-700 ring-1 ring-blue-100">{VOICE_LABEL[k]}: <b>{k === "uom_id" ? uoms.find((u) => u.id === v)?.name ?? v : v}</b></span>)}
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => { const p = voicePreview ?? {}; patch(p); setVoicePreview(null); setVoiceText(""); toast.success("ใส่ลงช่องแล้ว — ตรวจอีกครั้งก่อนบันทึก"); }} className="h-8 rounded-lg bg-blue-600 px-3 text-xs text-white">ใส่ลงช่อง</button>
                <button type="button" onClick={() => { setVoicePreview(null); setVoiceText(""); }} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs">ไม่ใช้</button>
              </div>
            </>
          ) : !voiceBusy && <div className="mt-1 text-[12px] text-slate-500">ยังจับช่องไม่ได้ — ลองพูดแบบ &ldquo;ห่วงตัวดี วงใน 30 คูณ 20 สีทอง ราคา 5 หยวน&rdquo;</div>}
        </div>
      )}

      {/* 1) ประเภท — กรอกก่อน (ข้อ 7 แยกสินค้า/วัตถุดิบ) */}
      <div>
        <div className="flex items-center gap-2">
          <span className={lbl}>ประเภท *</span>
          <div className="ml-auto flex rounded-lg border border-slate-200 p-0.5 text-[12px]">
            {([["product", "สินค้า"], ["material", "วัตถุดิบ"]] as const).map(([k, l]) => (
              <button key={k} type="button" disabled={disabled} onClick={() => set("kind", draft.kind === k ? "" : k)} className={`rounded-md px-2 py-0.5 ${draft.kind === k ? "bg-slate-800 text-white" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        </div>
        <OptionPicker kind="type" className="mt-1" value={draft.type_id || null} disabled={disabled} createKind={draft.kind || null}
          filter={draft.kind ? (t) => !t.kind || t.kind === draft.kind : undefined}
          placeholder={draft.kind === "material" ? "เลือกประเภทวัตถุดิบ เช่น ห่วง ซิป" : "เลือกประเภท เช่น กระเป๋า ห่วง ซิป"}
          onChange={(id, it) => void pickType(id, it)} />
      </div>

      {/* 2) รหัส SKU = บาร์โค้ด */}
      <div>
        <span className={lbl}>รหัส SKU (บาร์โค้ดใช้รหัสเดียวกัน · ใช้สแกนตอนแพ็ก/QC)</span>
        <div className="mt-1 flex gap-2">
          <input value={draft.sku_code} disabled={disabled} onChange={(e) => set("sku_code", e.target.value.toUpperCase())} onBlur={() => set("sku_code", normCode(draft.sku_code))}
            placeholder={typeItem?.code_prefix ? `เช่น ${typeItem.code_prefix}0001` : "พิมพ์รหัส หรือกด แนะนำ"}
            className={`${inputCls} font-mono ${codeCheck?.sku || codeCheck?.reserved ? "border-red-400" : ""}`} />
          <button type="button" disabled={disabled || !draft.type_id} onClick={async () => { const c = await suggest(draft.type_id, false); if (c) set("sku_code", c); }}
            title={draft.type_id ? "รหัสถัดไปตามรหัสนำหน้าของประเภท" : "เลือกประเภทก่อน"} className="h-10 shrink-0 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">แนะนำ</button>
        </div>
        <div className="mt-1 flex items-center gap-2 text-[12px]">
          <span className="text-slate-400">บาร์โค้ด</span>
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600"><Icon name="lock" /> {code || "—"}</span>
          {code && codeCheck?.code === code && !codeCheck.sku && !codeCheck.reserved && <span className="text-emerald-700"><Icon name="check" /> ยังไม่มีใครใช้</span>}
        </div>
        {codeCheck?.sku && (
          <div className="mt-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[13px] text-red-700">
            รหัสนี้มีแล้ว: <b className="font-mono">{codeCheck.sku.code}</b> {codeCheck.sku.name_th}{!codeCheck.sku.is_active && " (ปิดใช้งาน)"}
            <button type="button" onClick={() => onOpenSku(codeCheck.sku!.id)} className="ml-2 rounded border border-red-300 bg-white px-2 py-0.5 text-[12px]">เปิดสินค้านี้นับแทน</button>
          </div>
        )}
        {codeCheck?.reserved && !codeCheck.sku && (
          <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[13px] text-amber-800">
            สินค้าใหม่ <b className="font-mono">{codeCheck.reserved.temp_code}</b> ({codeCheck.reserved.name ?? "ไม่มีชื่อ"}) จองรหัสนี้ไว้แล้ว
            <button type="button" onClick={() => onOpenNewItem(codeCheck.reserved!.id)} className="ml-2 rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px]">เปิดตัวนั้น</button>
          </div>
        )}
      </div>

      {/* ข้อ 9: เจอของที่หน้าตาเหมือนกัน */}
      {dup && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[13px] text-amber-800">
          <Icon name="alert-triangle" /> อาจซ้ำกับของเดิม (ประเภท + ขนาด + สี ตรงกัน):
          <div className="mt-1 flex flex-wrap gap-1">
            {dup.skus.map((s) => <button key={s.id} type="button" onClick={() => onOpenSku(s.id)} className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px]"><span className="font-mono">{s.code}</span> {s.name_th}</button>)}
            {dup.new_items.map((n) => <button key={n.id} type="button" onClick={() => onOpenNewItem(n.id)} className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[12px]"><span className="font-mono">{n.temp_code}</span> {n.name} (สินค้าใหม่)</button>)}
          </div>
          <div className="mt-1 text-[11px]">ถ้าเป็นตัวเดียวกัน กดเปิดตัวนั้นแล้วนับแทน · ถ้าคนละตัวจริง กรอกต่อได้เลย</div>
        </div>
      )}

      {/* 3) รายละเอียด */}
      <div>
        <div className="flex items-center gap-2">
          <span className={lbl}>ขนาด กว้าง × สูง × หนา</span>
          <div className="ml-auto flex rounded-lg border border-slate-200 p-0.5 text-[12px]">
            {(["mm", "cm"] as const).map((u) => <button key={u} type="button" disabled={disabled} onClick={() => set("size_unit", u)} className={`rounded-md px-2 py-0.5 ${draft.size_unit === u ? "bg-slate-800 text-white" : "text-slate-500"}`}>{unitLabel(u)}</button>)}
          </div>
        </div>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {(["size_l", "size_h", "size_t"] as const).map((k, i) => (
            <input key={k} inputMode="decimal" value={draft[k]} disabled={disabled} onChange={(e) => set(k, e.target.value)} placeholder={["กว้าง", "สูง", "หนา"][i]} className={`${inputCls} ${bad.includes(k) ? "border-red-400" : ""}`} />
          ))}
        </div>
      </div>
      <div>
        <span className={lbl}>วงใน แนวนอน × แนวตั้ง ({unitLabel(draft.size_unit)})</span>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <input inputMode="decimal" value={draft.inner_w} disabled={disabled} onChange={(e) => set("inner_w", e.target.value)} placeholder="แนวนอน" className={`${inputCls} ${bad.includes("inner_w") ? "border-red-400" : ""}`} />
          <input inputMode="decimal" value={draft.inner_h} disabled={disabled} onChange={(e) => set("inner_h", e.target.value)} placeholder="แนวตั้ง" className={`${inputCls} ${bad.includes("inner_h") ? "border-red-400" : ""}`} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className={lbl}>สี</span>
          <OptionPicker kind="color" className="mt-1" value={colorItem?.id ?? null} disabled={disabled} placeholder={draft.color && !colorItem ? draft.color : "เลือกสี"}
            onChange={(_id, it) => set("color", it?.name ?? "")} /></label>
        <label className="block"><span className={lbl}>หน่วยนับ</span>
          <OptionPicker kind="uom" className="mt-1" value={draft.uom_id || null} disabled={disabled} placeholder="ชิ้น / คู่ / เมตร"
            onChange={(id) => set("uom_id", id ?? "")} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className={lbl}>น้ำหนัก (กรัม)</span>
          <input inputMode="decimal" value={draft.weight_g} disabled={disabled} onChange={(e) => set("weight_g", e.target.value)} className={`${inputCls} mt-1 ${bad.includes("weight_g") ? "border-red-400" : ""}`} /></label>
        <label className="block"><span className={lbl}>สถานะสินค้า</span>
          <select value={draft.item_condition} disabled={disabled} onChange={(e) => set("item_condition", e.target.value as NpDraft["item_condition"])} className={`${inputCls} mt-1`}>
            <option value="">— ใช้งานปกติ —</option>
            {ITEM_CONDITIONS.filter((c) => c.key !== "active").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select></label>
      </div>
      <label className="block"><span className={lbl}>รายละเอียดพิเศษ</span>
        <textarea value={draft.detail} disabled={disabled} onChange={(e) => set("detail", e.target.value)} rows={2} placeholder="เช่น มีรอยตำหนิเล็กน้อย · ตัวล็อกแบบกด" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400 disabled:bg-slate-50" /></label>

      {/* 4) ชื่อ */}
      <div>
        <div className="flex items-center gap-2">
          <span className={lbl}>ชื่อสินค้า *</span>
          <span className="text-[11px] text-slate-400">{draft.name_auto ? `อัตโนมัติ: ${pattern.map((p) => NAME_PARTS.find((x) => x.key === p)?.label).join(" + ")}` : "แก้เองแล้ว"}</span>
          <span className="flex-1" />
          {!draft.name_auto && <button type="button" onClick={() => { set("name_auto", true); onName(autoName); }} className="text-[12px] text-blue-600 hover:underline">กลับไปใช้ชื่ออัตโนมัติ</button>}
          <button type="button" onClick={() => setPatternOpen(true)} className="text-[12px] text-slate-500 hover:text-slate-700"><Icon name="settings" /> รูปแบบชื่อ</button>
        </div>
        <input value={name} disabled={disabled} onChange={(e) => { onName(e.target.value); if (draft.name_auto) set("name_auto", false); }} placeholder={autoName || "เลือกประเภท/สี แล้วชื่อจะขึ้นเอง"} className={`${inputCls} mt-1`} />
      </div>

      {/* 5) ร้าน + ราคาซื้อ (ข้อ 18 · เชื่อมใบสั่งซื้อผ่านทะเบียนร้านต่อสินค้า) */}
      <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-2">
        <div className="text-xs font-medium text-slate-600">ร้าน + ราคาซื้อ</div>
        <div className="mt-1"><SupplierPicker value={draft.supplier_id} suppliers={suppliers} disabled={disabled} onChange={(id, nm) => patch({ supplier_id: id, supplier_name: nm })} onAddNew={() => setWizard(true)} placeholder="— เลือกร้าน (เพิ่มร้านใหม่ได้) —" /></div>
        {canCost ? (
          <div className="mt-2 flex gap-2">
            <input inputMode="decimal" value={draft.buy_price} disabled={disabled} onChange={(e) => set("buy_price", e.target.value)} placeholder="ราคาซื้อ" className={`${inputCls} text-right tabular-nums ${bad.includes("buy_price") ? "border-red-400" : ""}`} />
            <div className="flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
              {([["CNY", "หยวน"], ["THB", "บาท"]] as const).map(([c, l]) => <button key={c} type="button" disabled={disabled} onClick={() => set("buy_currency", c)} className={`rounded-md px-2.5 ${draft.buy_currency === c ? "bg-slate-800 text-white" : "text-slate-500"}`}>{l}</button>)}
            </div>
            <button type="button" disabled={!draft.supplier_id && !draft.copied_from} onClick={() => setHistoryOpen(true)} title="ประวัติราคาซื้อ" className="h-10 shrink-0 rounded-lg border border-slate-200 bg-white px-2 text-slate-500 disabled:opacity-40"><Icon name="history" /></button>
          </div>
        ) : <div className="mt-2 text-[12px] text-slate-400">ราคาซื้อ: คุณไม่มีสิทธิ์ดูต้นทุน</div>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input value={draft.supplier_sku} disabled={disabled} onChange={(e) => set("supplier_sku", e.target.value)} placeholder="เลขรุ่นของร้าน" className={inputCls} />
          <input value={draft.supplier_link} disabled={disabled} onChange={(e) => set("supplier_link", e.target.value)} placeholder="ลิงก์สินค้าในร้าน" className={inputCls} />
        </div>
      </div>

      {/* 6) แท็ก */}
      <div>
        <span className={lbl}>แท็ก (หลายอัน · พิมพ์ชื่อใหม่แล้ว Enter = สร้าง)</span>
        <OptionPicker kind="tag" multi className="mt-1" value={draft.tag_ids} disabled={disabled} onChange={(ids) => set("tag_ids", ids)} placeholder="เพิ่มแท็ก" />
      </div>

      {/* 7) ข้อมูลขาย — แยกออกมา ไม่บังคับ (spec ข้อ 2) */}
      <div className="rounded-lg border border-slate-100">
        <button type="button" onClick={() => setSalesOpen((v) => !v)} className="flex w-full items-center justify-between px-2 py-1.5 text-left text-xs text-slate-600">
          <span>ข้อมูลขาย <span className="text-slate-400">(ไม่บังคับ · กรอกทีหลังที่หน้าสินค้าได้)</span></span>
          <Icon name={salesOpen ? "chevron-down" : "chevron-right"} />
        </button>
        {salesOpen && (
          <div className="px-2 pb-2">
            <label className="block"><span className={lbl}>ราคาขาย (บาท)</span>
              <input inputMode="decimal" value={draft.price} disabled={disabled} onChange={(e) => set("price", e.target.value)} className={`${inputCls} mt-1 text-right tabular-nums ${bad.includes("price") ? "border-red-400" : ""}`} /></label>
            <p className="mt-1 text-[11px] text-slate-400">ช่องทางขาย/ลงร้านออนไลน์ ทำต่อที่หน้าสินค้าหลังอนุมัติ</p>
          </div>
        )}
      </div>

      {/* อนุมัติ (ข้อ 1) */}
      {itemId && (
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

      {/* ป๊อป: คัดลอกจากสินค้าเดิม */}
      <ERPModal open={copyOpen} onClose={() => setCopyOpen(false)} title="คัดลอกจากสินค้าเดิม" size="sm">
        <p className="mb-2 text-sm text-slate-600">เลือกสินค้าที่คล้ายกัน — ระบบคัดลอกประเภท/ขนาด/สี/ร้าน/แท็กมาให้ แล้วแก้เฉพาะที่ต่าง (รหัส SKU ต้องใส่ใหม่)</p>
        <SkuPicker value={null} placeholder="ค้นจากชื่อ / รหัส…" onChange={(v) => { if (v) void copyFrom(v.id); }} />
      </ERPModal>

      {/* ป๊อป: รูปแบบชื่อ */}
      <NamePatternModal open={patternOpen} onClose={() => setPatternOpen(false)} pattern={pattern} canEdit={canEditPattern} draft={draft}
        onSaved={(p) => { setPattern(p); if (draft.name_auto) onName(composeName(draft, p)); }} />

      {historyOpen && <PriceHistoryModal onClose={() => setHistoryOpen(false)} supplierId={draft.supplier_id} supplierName={draft.supplier_name} />}

      {wizard && <SupplierWizard onClose={() => setWizard(false)} onCreated={(p) => { setSuppliers((arr) => [...arr, { id: p.id, name: p.name }].sort((a, b) => a.name.localeCompare(b.name, "th"))); patch({ supplier_id: p.id, supplier_name: p.name }); setWizard(false); }} />}

      <ConfirmDialog open={approveOpen} onClose={() => setApproveOpen(false)} onConfirm={() => void approve()} loading={approving}
        title={`อนุมัติสร้าง SKU ${code}?`} confirmText="อนุมัติ สร้าง SKU"
        message={<>
          ระบบจะสร้าง SKU <b className="font-mono">{code}</b> &ldquo;{name}&rdquo; (บาร์โค้ด = รหัสเดียวกัน) พร้อมแท็ก ร้าน ราคาซื้อ และรูป แล้วย้ายผลนับของ {tempCode} ไปที่ SKU นี้
          <div className="mt-2 text-[12px] text-amber-700">ย้อนกลับอัตโนมัติไม่ได้ — ถ้าสร้างผิด ปิดใช้งาน SKU ได้ที่หน้าสินค้า</div>
        </>} />
    </div>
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
  return (
    <ERPModal open={open} onClose={onClose} title="รูปแบบชื่ออัตโนมัติ" size="sm" hasUnsavedChanges={JSON.stringify(p) !== JSON.stringify(pattern)}
      footer={canEdit ? <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button><button type="button" disabled={busy || !p.length} onClick={() => void save()} className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white disabled:opacity-50">บันทึก</button></div> : undefined}>
      <div className="space-y-2 text-sm">
        <p className="text-slate-600">ชื่อจะต่อจากส่วนที่ติ๊ก ตามลำดับ · ช่องที่ว่างจะข้ามไปไม่เว้นช่อง{!canEdit && " — ดูได้อย่างเดียว (ต้องมีสิทธิ์จัดการตัวเลือก)"}</p>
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
    <ERPModal open onClose={onClose} title={`ประวัติราคาซื้อ · ${supplierName || "ร้านนี้"}`} size="md">
      {err ? <div className="text-sm text-red-600">{err}</div> : !rows ? <div className="py-6 text-center text-sm text-slate-400">กำลังโหลด…</div> : !rows.length ? <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีประวัติราคาของร้านนี้</div> : (
        <ul className="divide-y divide-slate-100 text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="font-mono text-xs text-slate-500">{r.sku?.code}</span>
              <span className="min-w-0 flex-1 truncate text-slate-700">{r.sku?.name_th}</span>
              <span className="tabular-nums">{r.old_price != null ? `${r.old_price} → ` : ""}<b>{r.new_price}</b> {r.currency === "THB" ? "บาท" : "หยวน"}</span>
              <span className="text-[11px] text-slate-400">{new Date(r.changed_at).toLocaleDateString("th-TH")} {r.changed_by_name ?? ""}</span>
            </li>
          ))}
        </ul>
      )}
    </ERPModal>
  );
}

