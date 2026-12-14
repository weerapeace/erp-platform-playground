"use client";

/**
 * 🕘 ปุ่มประวัติรายช่อง (ของกลาง) — ไอคอนเล็กข้างชื่อช่อง กดแล้วเห็น ใครแก้ · เมื่อไหร่ · ก่อน → หลัง (ไทย + อังกฤษ) + "ใช้ค่านี้" ย้อนกลับ
 *
 * ข้อมูล = ระบบเก็บเวอร์ชันกลาง (lib/record-versions → entity_field_history · GET/POST /api/record-versions) — ไม่ใช่ประวัติชุดใหม่
 * ช่องไหนมีปุ่ม = ทะเบียน lib/history-fields (hasFieldHistory) · ตัวแก้สินค้ากลาง (MasterCRUD) เสียบให้เองทุกช่องในทะเบียน · ปิดรายช่อง ui_style.history = false
 *   <FieldHistoryButton entityType="parent_skus_v2" entityId={id} fieldKeys={["introduction","introduction_en"]} title="Introduction" canRestore />
 *   <FieldHistoryButton entityType="skus_v2" parentId={parentId} fieldKeys={["list_price"]} title="ราคากลาง" />   ← ราคาทุก SKU ของรุ่น (กรองตาม SKU ได้)
 * สิทธิ์: ดู = products.view + เห็นช่องนั้น (ราคาซ่อนตามสิทธิ์ระดับช่องที่ API) · ใช้ค่านี้ = products.edit + แก้ช่องนั้นได้ (API เช็กซ้ำ · audit version_restore)
 * ห้ามใช้: ประวัติทั้งรายการ/รูป → RecordVersionsPanel (components/record-versions) · ประวัติว่าใครทำอะไรทั้งระบบ → ActivityFeed
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { getLang } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import { compactDiff, diffText, fieldLangOf, PRICE_HISTORY_FIELDS, type DiffPart } from "@/lib/history-fields";

type Version = {
  id: string; entity_id?: string; kind: "field" | "image"; field_key: string;
  old_value: unknown; new_value: unknown; source: string | null; actor_name: string | null; changed_at: string; is_current: boolean;
  via?: string | null; old_label?: string | null; new_label?: string | null;
};

const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const EN_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${(getLang() === "en" ? EN_MONTH : TH_MONTH)[d.getMonth()]} ${d.getFullYear() % 100} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const who = (s: string | null) => (s ? s.split("@")[0] : "");
const textOf = (x: unknown): string | null => (x == null ? null : typeof x === "string" ? x : String(x));
const money = (x: unknown) => { const s = textOf(x); if (s == null) return null; const n = Number(s); return Number.isFinite(n) ? `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}` : s; };

/** ข้อความก่อน → หลัง แบบระบายคำที่หาย/เพิ่ม (ข้อความยาวย่อส่วนที่ไม่เปลี่ยน กด "ดูทั้งหมด" ได้) */
function DiffView({ before, after }: { before: string | null; after: string | null }) {
  const t = useT();
  const [full, setFull] = useState(false);
  const parts = useMemo(() => diffText(before, after), [before, after]);
  const long = (before?.length ?? 0) + (after?.length ?? 0) > 240;
  const shown: DiffPart[] = long && !full ? compactDiff(parts) : parts;
  return (
    <div className="text-[12.5px] leading-relaxed whitespace-pre-wrap break-words text-slate-700">
      {shown.map((p, i) => p.t === "same" ? <span key={i}>{p.s}</span>
        : p.t === "del" ? <del key={i} className="bg-rose-100 text-rose-700 rounded-sm px-px decoration-rose-400">{p.s}</del>
        : <ins key={i} className="bg-emerald-100 text-emerald-800 rounded-sm px-px no-underline">{p.s}</ins>)}
      {long && (
        <button type="button" onClick={() => setFull((x) => !x)} className="ml-1 text-[11px] text-indigo-600 hover:underline">
          {full ? t("ย่อ", "Show less") : t("ดูทั้งหมด", "Show all")}
        </button>
      )}
    </div>
  );
}

export function FieldHistoryButton({ entityType, entityId, parentId, fieldKeys, title, fieldLabel, canRestore = false, onRestored, className = "" }: {
  /** parent_skus_v2 | skus_v2 */
  entityType: string;
  /** รายการเดียว (ช่องในลิ้นชัก) */
  entityId?: string | null;
  /** ทั้งรุ่น — entityType = skus_v2 (ประวัติราคาทุก SKU ลูก) */
  parentId?: string | null;
  /** ช่องที่ดู (ไทย + ภาษาอื่นของช่องเดียวกัน) */
  fieldKeys: string[];
  /** ชื่อช่อง (หัวป๊อป) */
  title: string;
  /** ชื่อช่องรายคีย์ (ไม่ส่ง = ใช้ป้าย TH/EN) */
  fieldLabel?: (key: string) => string;
  /** มีสิทธิ์แก้ → มีปุ่ม "ใช้ค่านี้" */
  canRestore?: boolean;
  /** ย้อนสำเร็จ → ให้หน้าที่เรียกโหลดค่าใหม่ */
  onRestored?: (fieldKey: string, entityId: string | null) => void | Promise<void>;
  className?: string;
}) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [sku, setSku] = useState("");
  const [confirm, setConfirm] = useState<Version | null>(null);
  const [busy, setBusy] = useState(false);
  const keysStr = fieldKeys.join(",");
  const isPrice = fieldKeys.some((k) => PRICE_HISTORY_FIELDS.has(k));

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const q = parentId
        ? `entity_type=${entityType}&parent_id=${parentId}&field_keys=${encodeURIComponent(keysStr)}`
        : `entity_type=${entityType}&entity_id=${entityId}&field_keys=${encodeURIComponent(keysStr)}`;
      const r = await apiFetch(`/api/record-versions?${q}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "load");
      setVersions(((j.versions ?? []) as Version[]).filter((v) => v.kind === "field"));
      setLabels(j.labels ?? {});
    } catch {
      setError(t("โหลดประวัติไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the history. Try again."));
    } finally { setLoading(false); }
  };
  // เปลี่ยนรายการ (ก่อนหน้า/ถัดไป) → ล้างของเดิม
  useEffect(() => { setVersions(null); setSku(""); }, [entityId, parentId, keysStr]);
  if (!entityId && !parentId) return null;

  const show = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setOpen(true); if (versions === null) void load(); };
  const valueText = (v: unknown, label?: string | null) => (label ? label : isPrice ? money(v) : textOf(v));
  const keyTag = (k: string) => {
    if (fieldLabel) return fieldLabel(k);
    const l = fieldLangOf(k);
    return l === "en" ? "EN" : l === "th" ? "TH" : "";
  };
  const sourceOf = (v: Version) =>
    v.source === "restore" ? t("ย้อนกลับ", "Restored")
      : v.source === "ai_connect" ? (v.via || "AI")
      : v.source === "ai_draft" ? t("ใช้ร่างจาก AI", "AI draft")
      : v.source === "computed_sync" ? t("ระบบคำนวณ", "Auto")
      : v.source === "bulk_edit" ? t("แก้หลายรายการ", "Bulk edit")
      : v.source === "price_edit" ? (v.via === "ตั้งราคาทั้งรุ่น" ? t("ตั้งราคาทั้งรุ่น", "Set for all SKUs") : t("แท็บราคา", "Price tab"))
      : v.source === "quotation" ? (v.via || t("ใบเสนอราคา", "Quotation"))
      : "";
  const shown = (versions ?? []).filter((v) => !sku || v.entity_id === sku);
  const skuOptions = parentId ? [...new Set((versions ?? []).map((v) => v.entity_id ?? ""))].filter(Boolean) : [];

  const doRestore = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await apiFetch("/api/record-versions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version_id: confirm.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "restore");
      toast.success(j.already ? t("ค่านี้ตรงกับปัจจุบันอยู่แล้ว", "Already the current value")
        : t("ใช้ค่าเดิมแล้ว — ค่าก่อนหน้าเก็บไว้ในประวัติ ย้อนกลับได้อีก", "Restored — the previous value is kept in the history, so you can switch back"));
      const v = confirm;
      setConfirm(null);
      await onRestored?.(v.field_key, v.entity_id ?? entityId ?? null);
      void load();
    } catch (e) {
      toast.error(e instanceof Error && e.message !== "restore" ? e.message : t("ย้อนกลับไม่สำเร็จ", "Couldn't restore"));
    } finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" onClick={show} title={t("ประวัติการแก้ช่องนี้", "Edit history of this field")} aria-label={t(`ประวัติ ${title}`, `History: ${title}`)}
        className={`ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full align-middle text-slate-400 hover:bg-slate-100 hover:text-indigo-600 ${className}`}>
        <Icon name="history" size={12} />
      </button>
      {open && (
        <ERPModal open onClose={() => setOpen(false)} size="md"
          title={t(`ประวัติ · ${title}`, `History · ${title}`)}
          description={t("ใหม่ → เก่า · การแก้ก่อนเริ่มจดประวัติจะไม่มีในนี้", "Newest first · edits made before history was recorded aren't listed")}>
          {skuOptions.length > 1 && (
            <div className="mb-2 flex items-center gap-2 text-[12.5px]">
              <span className="text-slate-500">{t("SKU", "SKU")}</span>
              <select value={sku} onChange={(e) => setSku(e.target.value)} className="h-8 rounded-md border border-slate-200 px-2 text-[12.5px]">
                <option value="">{t(`ทุก SKU (${skuOptions.length})`, `All SKUs (${skuOptions.length})`)}</option>
                {skuOptions.map((id) => <option key={id} value={id}>{labels[id] ?? id.slice(0, 8)}</option>)}
              </select>
            </div>
          )}
          {loading && <div className="py-8 text-center text-[13px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>}
          {error && !loading && (
            <div className="py-6 text-center text-[13px] text-rose-600">{error}
              <button type="button" onClick={() => void load()} className="ml-2 text-indigo-600 hover:underline">{t("ลองใหม่", "Retry")}</button>
            </div>
          )}
          {!loading && !error && versions && !shown.length && (
            <div className="py-8 text-center text-[13px] text-slate-400">
              {t("ยังไม่มีประวัติการแก้ช่องนี้ — จะเริ่มเห็นตั้งแต่การแก้ครั้งถัดไป", "No edits recorded for this field yet — they'll show from the next edit")}
            </div>
          )}
          {!loading && !error && shown.length > 0 && (
            <div className="divide-y divide-slate-100">
              {shown.map((v) => {
                const before = valueText(v.old_value, v.old_label), after = valueText(v.new_value, v.new_label);
                const tag = keyTag(v.field_key), src = sourceOf(v);
                const short = isPrice || ((before?.length ?? 0) < 60 && (after?.length ?? 0) < 60);
                return (
                  <div key={v.id} className="py-2.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
                      <span className="font-medium text-slate-700">{who(v.actor_name) || t("ไม่ทราบชื่อ", "Unknown")}</span>
                      <span className="text-slate-400">{when(v.changed_at)}</span>
                      {parentId && v.entity_id && <span className="rounded border border-slate-200 px-1.5 text-[11px] text-slate-600">{labels[v.entity_id] ?? ""}</span>}
                      {tag && <span className="rounded border border-slate-200 px-1.5 text-[11px] text-slate-500">{tag}</span>}
                      {src && <span className="text-[11px] text-slate-400">{src}</span>}
                      <span className="flex-1" />
                      {canRestore && !v.is_current && (
                        <button type="button" onClick={() => setConfirm(v)} title={t("เปลี่ยนช่องนี้กลับเป็นค่าก่อนแก้", "Set this field back to the value before this edit")}
                          className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50">
                          <Icon name="history" size={11} />{t("ใช้ค่านี้", "Use this value")}
                        </button>
                      )}
                      {v.is_current && <span className="text-[11px] text-emerald-600">{t("= ค่าปัจจุบัน", "= current value")}</span>}
                    </div>
                    {short ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px]">
                        <span className="rounded bg-rose-50 px-1.5 text-rose-700 line-through decoration-rose-300">{before ?? t("(ว่าง)", "(empty)")}</span>
                        <Icon name="chevron-right" size={12} className="text-slate-400" />
                        <span className="rounded bg-emerald-50 px-1.5 text-emerald-800">{after ?? t("(ว่าง)", "(empty)")}</span>
                      </div>
                    ) : (
                      <div className="mt-1 rounded-md border border-slate-100 bg-white px-2 py-1.5">
                        <DiffView before={before} after={after} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </ERPModal>
      )}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => void doRestore()} loading={busy}
        title={t("ใช้ค่าก่อนแก้?", "Use the earlier value?")}
        message={t(`ช่อง "${title}" จะกลับเป็นค่าก่อนการแก้ครั้งนี้ · ค่าปัจจุบันเก็บไว้ในประวัติ ย้อนกลับได้อีก`, `"${title}" will go back to the value before this edit. The current value is kept in the history, so you can switch back.`)}
        confirmText={t("ใช้ค่านี้", "Use this value")} />
    </>
  );
}
