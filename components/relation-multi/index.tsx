"use client";

/**
 * C2b: widget สำหรับ many2many + one2many
 * - RelationMany2Many: เลือกหลายค่า (จัดการ link ใน junction table ทันที)
 * - RelationOne2Many: แสดงรายการลูกที่ชี้กลับมา (read-only)
 */
import { useEffect, useState, useCallback, useRef, useMemo, type ReactNode } from "react";
import { createPortal } from "react-dom";
import nextDynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { isGeneratedColumn, generatedHint } from "@/lib/generated-columns";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { ImageInput } from "@/components/image-input";
import { HoverPreview } from "@/components/hover-image";
import { ColorTranslateModal } from "./color-translate";
import { ChildBulkAddModal } from "./bulk-add";
import { ChildReorderModal } from "./reorder";
import { Icon } from "@/components/icon";
import { CopyButton } from "@/components/copy-button";
import { TagOrganizerModal } from "@/components/tag-organizer";
import { ancestorTagsOf } from "@/lib/tag-hierarchy";
import { askAndNestTag } from "@/lib/tag-nest";
import { TagColumns } from "@/components/tag-columns";
import type { NewItemTagSuggestion } from "@/lib/tag-suggest-rules";
import { useToast } from "@/components/toast";
import { BomEditorModal } from "@/components/bom-editor-modal";
import { useAuth } from "@/components/auth";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { colorCodeOf } from "@/lib/product-listing-checks";
import { useTextRules } from "@/components/platform-text-check";
const ShortenNamesModal = nextDynamic(() => import("@/components/platform-text-check").then((m) => m.ShortenNamesModal), { ssr: false });
import { checkShopText, splitAtLimit, tightestOver } from "@/lib/platform-text-rules";
import type { SkuUsage } from "@/lib/sku-usage";
import { ChildImageBoard, uploadImagesToRecord } from "./image-board";
import { useViewPref } from "@/lib/use-view-pref";
import { CodeCheckMessages, useCodeCheck, type CodeDup } from "@/components/code-check-hint";
import { CODE_RULE_TABLES } from "@/lib/code-rules";
import { resolveRelationLabels, readRelationLabel, type RelationConfig } from "@/lib/relation";
// 🏷 ป๊อปใส่ Fake Price ตามสูตร (ของกลาง) — โหลดเมื่อกดปุ่ม
const FakePriceDialog = nextDynamic(() => import("@/components/fake-price-dialog").then((m) => m.FakePriceDialog), { ssr: false });
// drawer เก่าตัวจริงของ MasterCRUD — dynamic กัน import วน (master-crud import ไฟล์นี้อยู่)
const MasterRecordDrawer = nextDynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });
// 📂 จัดรูปหลายโฟลเดอร์ (SKU ลูกของ Parent SKU) — โหลดเมื่อกดปุ่ม/โยนรูป
const ProductImageRouter = nextDynamic(() => import("@/components/product-image-router").then((m) => m.ProductImageRouter), { ssr: false });

type RelConfig = {
  kind?: string;
  junction_table?: string;
  target_table?: string;
  target_module_key?: string;
  target_label_field?: string;
  target_fk_column?: string;
  allow_create?: boolean;             // m2m: อนุญาตสร้างแท็กใหม่จากกล่องเลือก
  // one2many: แสดงผลแบบครบ (รูป + ชื่อ + ข้อมูลย่อย) — ถ้าไม่ระบุ จะโชว์แค่ label
  list_image_field?: string;          // column ที่เป็น R2 key รูป
  list_title_field?: string;          // column ชื่อหลัก (default = target_label_field)
  list_sub_fields?: string[];         // columns ข้อมูลย่อย แสดงต่อท้าย คั่นด้วย ·
  list_group_field?: string;          // one2many (table): จัดกลุ่มแถวตาม field นี้ (เช่น color_th) — มีหัวกลุ่มคั่น
  list_display_mode?: string;         // 'table' | 'tags' | 'cards' | 'master_detail'
  parent_match_field?: string;        // ฟิลด์ของพ่อที่ใช้จับคู่ (default 'id'; เช่น 'code' = เชื่อมด้วยรหัส)
  detail_field?: string;              // master_detail: field_key ของ o2m ชั้น 2 บน target module (เช่น bom_lines บน bom-headers)
};

type Opt = { id: string; label: string; group_id?: string | null; sort_order?: number };
type Grp = { id: string; name: string; parent_group_id: string | null; single_select: boolean; sort_order: number };

async function fetchOptions(moduleKey: string, labelField: string, targetTable?: string, useGroups?: boolean): Promise<Opt[]> {
  // product_families (มีระบบกลุ่ม) → master-v2 (ได้ group_id) · ตารางอื่น → picker กลาง (ตารางใดก็ได้)
  if (!useGroups && targetTable) {
    const r = await apiFetch(`/api/admin/picker?table=${encodeURIComponent(targetTable)}&label=${encodeURIComponent(labelField)}&limit=500`);
    const j = await r.json();
    return ((j.data ?? []) as { id: string; label: string }[]).map((o) => ({ id: String(o.id), label: String(o.label ?? o.id), group_id: null }));
  }
  const r = await apiFetch(`/api/master-v2/${moduleKey}?limit=500`);
  const j = await r.json();
  return (j.data ?? j.rows ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    label: String(row[labelField] ?? row.name ?? row.id),
    group_id: row.group_id ? String(row.group_id) : null,
    sort_order: row.sort_order != null ? Number(row.sort_order) : undefined,
  }));
}

// โหลดรายชื่อกลุ่มแท็ก (ใช้กับ product_families เท่านั้น)
async function fetchGroups(): Promise<Grp[]> {
  const r = await apiFetch(`/api/master-v2/product_family_groups?limit=500`);
  const j = await r.json();
  return ((j.data ?? []) as Record<string, unknown>[]).map((g) => ({
    id: String(g.id), name: String(g.name ?? ""),
    parent_group_id: g.parent_group_id ? String(g.parent_group_id) : null,
    single_select: g.single_select === true, sort_order: Number(g.sort_order ?? 100),
  }));
}

// ---- Popup จัดการแท็ก (เพิ่ม/แก้ชื่อ/ลบ แท็กในตารางต้นทาง) ----
function TagsManagerModal({ moduleKey, labelField, onClose, onChanged }: {
  moduleKey: string; labelField: string; onClose: () => void; onChanged: () => void;
}) {
  const t = useT();
  const [rows, setRows] = useState<Opt[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    // ไม่เอา include_inactive → แท็กที่ลบแล้ว (is_active=false) จะหายไปจากรายการ (ลบแล้วเห็นว่าหายจริง)
    apiFetch(`/api/master-v2/${moduleKey}?limit=500`).then((r) => r.json())
      .then((j) => setRows(((j.data ?? j.rows ?? []) as Record<string, unknown>[]).map((r) => ({ id: String(r.id), label: String(r[labelField] ?? r.name ?? r.id) }))))
      .catch(() => {});
  }, [moduleKey, labelField]);
  useEffect(() => { load(); }, [load]);

  const rename = async (id: string, name: string) => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [labelField]: name.trim() }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(tr("แก้ชื่อไม่สำเร็จ: ", "Rename failed: ") + (j.error ?? res.status)); return; }
      onChanged(); load();
    } finally { setBusy(false); }
  };
  const del = async (id: string, label: string) => {
    if (!confirm(tr(`ลบแท็ก “${label}” ?\n(สินค้าที่เคยติดแท็กนี้จะไม่เห็นแท็กนี้แล้ว)`, `Delete tag “${label}”?\n(Products that had this tag will no longer show it)`))) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/${id}`, { method: "DELETE" });
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(tr("ลบไม่สำเร็จ: ", "Delete failed: ") + (j.error ?? res.status)); return; }
      onChanged(); load();
    } finally { setBusy(false); }
  };
  const add = async () => {
    const n = newName.trim(); if (!n) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [labelField]: n }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); alert(tr("เพิ่มไม่สำเร็จ: ", "Add failed: ") + (j.error ?? res.status)); return; }
      setNewName(""); onChanged(); load();
    } finally { setBusy(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30" onClick={onClose}>
      <div data-tm-pop="modal" className="bg-white rounded-xl shadow-2xl w-[440px] max-w-[92vw] max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800">{t("🗂️ จัดการแท็ก (Product Family)", "🗂️ Manage tags (Product Family)")}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {rows.length === 0 && <div className="text-sm text-slate-400 py-4 text-center">{t("ยังไม่มีแท็ก", "No tags yet")}</div>}
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2">
              <input
                value={draft[r.id] ?? r.label}
                onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))}
                className="flex-1 h-8 px-2 text-sm border border-slate-200 rounded-md" />
              <button type="button" disabled={busy || (draft[r.id] ?? r.label) === r.label} onClick={() => rename(r.id, draft[r.id] ?? r.label)}
                className="h-8 px-2 text-xs rounded-md bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-40">{t("บันทึก", "Save")}</button>
              <button type="button" disabled={busy} onClick={() => del(r.id, r.label)}
                className="h-8 px-2 text-xs rounded-md text-red-500 hover:bg-red-50">🗑️</button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 px-3 py-3 border-t border-slate-100">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("ชื่อแท็กใหม่…", "New tag name…")}
            onKeyDown={(e) => { if (e.key === "Enter") add(); }}
            className="flex-1 h-9 px-2 text-sm border border-slate-200 rounded-md" />
          <button type="button" onClick={add} disabled={busy || !newName.trim()}
            className="h-9 px-4 text-sm rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">{t("+ เพิ่ม", "+ Add")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---- many2many ---- (ค้นหา + เช็คบ็อกซ์ + สร้างใหม่ + เลือกได้ตั้งแต่ตอนสร้าง)
//
// 2 โหมด แยกชัดเพื่อกัน race/desync:
//  • โหมดสร้าง (ไม่มี recordId): เก็บใน form ผ่าน value/onChange → master-crud ผูกลิงก์หลังสร้าง
//  • โหมดแก้ไข (มี recordId): widget ถือ state เอง (serverLinked) โหลดจาก DB แล้วผูก/ถอดทันทีต่อคลิก
//    (แหล่งความจริงเดียว = state ของ widget ↔ DB, ไม่ผ่าน form → ไม่มี lag/ค่าเพี้ยน)
export function RelationMany2Many({ config, recordId, editable, value, onChange, siblingValues }: {
  config: RelConfig; recordId?: string | null; editable: boolean;
  value?: string[];
  onChange?: (ids: string[]) => void;        // โหมดสร้างเท่านั้น (parent: updateForm)
  /** ค่าช่องอื่นในฟอร์ม (ชื่อ/รหัส/แบรนด์/หมวด/Parent) — ใช้เดาแท็กตอนสร้างสินค้า (แท็ก product_families เท่านั้น) */
  siblingValues?: Record<string, unknown>;
}) {
  const moduleKey = config.target_module_key ?? config.target_table ?? "";
  const labelField = config.target_label_field ?? "name";
  const isCreate = !recordId;
  const usesGroups = moduleKey === "product_families";   // แท็กที่มีระบบกลุ่ม
  const allowCreate = usesGroups && config.allow_create !== false;   // สร้าง/จัดการ เฉพาะแท็ก product_families
  const t = useT();
  const pickTitle = usesGroups ? t("เลือกแท็ก (Product Family)", "Select tags (Product Family)") : t("เลือกข้อมูล", "Select items");

  const [opts, setOpts] = useState<Opt[]>([]);
  const [groups, setGroups] = useState<Grp[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [mgrOpen, setMgrOpen] = useState(false);       // popup จัดการแท็ก
  const [pickerOpen, setPickerOpen] = useState(false); // popup เลือกแท็ก (แบ่งกลุ่ม)
  const toast = useToast();
  const dragTagRef = useRef<string | null>(null);         // ป๊อปเลือกแท็ก: ลากแท็กทับแท็ก = สร้างกลุ่มย่อย (lib/tag-nest)
  const [tagOver, setTagOver] = useState<string | null>(null);

  // แหล่งความจริงเดียว = ค่าในฟอร์ม (value) — ไม่มี state ภายใน widget (กัน diverge/remount ทำค่าหาย)
  const loading = !isCreate && value === undefined;
  const linked = value ?? [];
  const linkedRef = useRef<string[]>(linked);
  linkedRef.current = linked;

  const reloadOpts = useCallback(() => { fetchOptions(moduleKey, labelField, config.target_table, usesGroups).then(setOpts).catch(() => {}); }, [moduleKey, labelField, config.target_table, usesGroups]);
  useEffect(() => { reloadOpts(); }, [reloadOpts]);
  useEffect(() => { if (usesGroups) fetchGroups().then(setGroups).catch(() => {}); }, [usesGroups]);

  const labelOf = (id: string) => opts.find((o) => o.id === id)?.label ?? id.slice(0, 8);

  // ── ระบบกลุ่ม + "เลือกได้แค่ 1" ──
  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  // scope การบังคับเลือกเดียว = ancestor ที่ single_select สูงสุดในสายโซ่กลุ่มของแท็ก
  const scopeOfGroup = useCallback((gid: string | null): string | null => {
    let cur = gid, found: string | null = null; const seen = new Set<string>();
    while (cur && !seen.has(cur)) { seen.add(cur); const n = groupById.get(cur); if (!n) break; if (n.single_select) found = cur; cur = n.parent_group_id; }
    return found;
  }, [groupById]);
  const scopeOfTag = useCallback((id: string): string | null => {
    const o = opts.find((x) => x.id === id); return o ? scopeOfGroup(o.group_id ?? null) : null;
  }, [opts, scopeOfGroup]);

  // toggle: ถ้าแท็กอยู่ในกลุ่ม "เลือกได้แค่ 1" → เอาแท็กอื่นใน scope เดียวกันออกก่อน
  //   เลือกแท็กย่อย → เลือกแท็กแม่ให้ด้วย (lib/tag-hierarchy) · เอาแท็กแม่ออกทีหลังได้ ไม่กระทบแท็กย่อย
  const toggle = (id: string) => {
    if (loading) return;
    const cur = linkedRef.current;
    let next: string[];
    if (cur.includes(id)) next = cur.filter((x) => x !== id);
    else {
      const chain = usesGroups ? ancestorTagsOf(id, opts, groups, (o) => o.label).map((o) => o.id) : [];
      // ใส่จากแม่ลงมาลูก · ตัวที่ใส่ทีหลังไม่ไล่แท็กในสายเดียวกันออก (แม่-ลูกอยู่ scope เลือก 1 เดียวกันได้)
      const addOne = (list: string[], a: string, keep: Set<string>) => {
        if (list.includes(a)) return list;
        const sc = scopeOfTag(a);
        return [...(sc ? list.filter((x) => keep.has(x) || scopeOfTag(x) !== sc) : list), a];
      };
      next = cur;
      const order = [...chain].reverse().concat(id);
      order.forEach((a, i) => { next = addOne(next, a, new Set(order.slice(0, i))); });
    }
    linkedRef.current = next;
    onChange?.(next);
  };
  // ── 💡 เดาแท็กตอนสร้าง SKU / Parent (เจ้าของสั่ง 2026-11-20) — กฎกลาง lib/tag-suggest-rules ผ่าน /api/product-tags/suggest/new ──
  //   แน่นอน (แบรนด์/หมวดที่เลือก · แท็กของ Parent) = ใส่ให้ก่อน 1 ครั้ง (เอาออกแล้วไม่ใส่ซ้ำ) · ที่เหลือ = ปุ่มให้กดเอง
  const sv = siblingValues ?? {};
  const svStr = (k: string) => (typeof sv[k] === "string" || typeof sv[k] === "number" ? String(sv[k]) : "");
  const sugName = svStr("name_th") || svStr("name") || svStr("sku_name");
  const sugCode = svStr("code");
  const sugBrand = svStr("brand_id"), sugCat = svStr("category_id"), sugParent = svStr("parent_sku_id");
  const canSuggest = usesGroups && isCreate && editable && !!siblingValues;
  const [suggestions, setSuggestions] = useState<NewItemTagSuggestion[]>([]);
  const autoAddedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!canSuggest || (!sugName.trim() && !sugCode.trim() && !sugBrand && !sugCat && !sugParent)) { setSuggestions([]); return; }
    let alive = true;
    const tm = setTimeout(() => {
      const qs = new URLSearchParams({ name: sugName, code: sugCode, brand_id: sugBrand, category_id: sugCat, parent_sku_id: sugParent });
      apiFetch(`/api/product-tags/suggest/new?${qs}`).then((r) => r.json()).then((j) => {
        if (!alive) return;
        const list = (j.data ?? []) as NewItemTagSuggestion[];
        setSuggestions(list);
        const add = list.filter((x) => x.conf === "sure" && !autoAddedRef.current.has(x.tagId) && !linkedRef.current.includes(x.tagId));
        if (add.length) {
          for (const x of add) autoAddedRef.current.add(x.tagId);
          const next = [...linkedRef.current, ...add.map((x) => x.tagId)];
          linkedRef.current = next; onChange?.(next);
        }
      }).catch(() => {});
    }, 600);
    return () => { alive = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSuggest, sugName, sugCode, sugBrand, sugCat, sugParent]);
  const pendingSuggestions = suggestions.filter((x) => !linked.includes(x.tagId));

  // ลากแท็กทับแท็กในป๊อปเลือกแท็ก → ป๊อปสร้างกลุ่มย่อย (ของกลาง lib/tag-nest)
  const nestOnto = (parentId: string) => {
    const dragId = dragTagRef.current; dragTagRef.current = null; setTagOver(null);
    if (!dragId || dragId === parentId) return;
    const asNest = (o: Opt) => ({ id: o.id, label: o.label, group_id: o.group_id ?? null, sort_order: o.sort_order ?? null });
    const moving = opts.find((o) => o.id === dragId); const parent = opts.find((o) => o.id === parentId);
    if (!moving || !parent) return;
    void askAndNestTag({ moving: asNest(moving), parent: asNest(parent), tags: opts.map(asNest), groups, toast,
      onChanged: () => { reloadOpts(); fetchGroups().then(setGroups).catch(() => {}); } });
  };

  const createNew = async () => {
    const name = q.trim();
    if (!name || !allowCreate) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [labelField]: name }),
      });
      const j = await res.json().catch(() => ({}));
      const id = (j.data as { id?: string } | undefined)?.id;
      if (!res.ok || j.error || !id) { alert(tr("สร้างแท็กไม่สำเร็จ: ", "Create tag failed: ") + (j.error ?? `HTTP ${res.status}`)); return; }
      setOpts((o) => [...o, { id, label: name, group_id: null }]);
      setQ("");
      toggle(id);
    } catch (e) { alert(tr("สร้างแท็กไม่สำเร็จ: ", "Create tag failed: ") + (e instanceof Error ? e.message : "network")); }
    finally { setBusy(false); }
  };

  const ql = q.trim().toLowerCase();
  const filteredOpts = opts.filter((o) => !ql || o.label.toLowerCase().includes(ql));
  const exact = opts.some((o) => o.label.trim().toLowerCase() === ql);

  // จัดโครงสร้างกลุ่มสำหรับ popup (กลุ่ม → กลุ่มย่อย → แท็ก)
  const byTagOrder = (a: Opt, b: Opt) => (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.label.localeCompare(b.label, "th");
  const ungrouped = filteredOpts.filter((o) => !o.group_id || !groupById.has(o.group_id)).sort(byTagOrder);

  // แถวแท็ก 1 อันใน popup (single = อยู่ในกลุ่มเลือกเดียว → วงกลม, ปกติ → ติ๊กถูก)
  const tagRow = (o: Opt) => {
    const on = linked.includes(o.id);
    const single = scopeOfTag(o.id) != null;
    const over = tagOver === o.id;
    const dnd = allowCreate ? {
      draggable: true,
      onDragStart: (e: React.DragEvent) => { dragTagRef.current = o.id; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", o.id); } catch { /* ไม่รองรับ */ } },
      onDragEnd: () => { dragTagRef.current = null; setTagOver(null); },
      onDragOver: (e: React.DragEvent) => { if (!dragTagRef.current || dragTagRef.current === o.id) return; e.preventDefault(); if (tagOver !== o.id) setTagOver(o.id); },
      onDragLeave: () => { if (tagOver === o.id) setTagOver(null); },
      onDrop: (e: React.DragEvent) => { if (!dragTagRef.current) return; e.preventDefault(); nestOnto(o.id); },
    } : {};
    return (
      <button key={o.id} type="button" onClick={() => toggle(o.id)} {...dnd}
        className={`flex items-center gap-2 w-full px-2 py-1.5 text-sm text-left rounded hover:bg-slate-50 ${on ? "bg-blue-50/60" : ""} ${over ? "ring-2 ring-blue-400 bg-blue-50" : ""}`}>
        <span className={`inline-flex items-center justify-center w-4 h-4 ${single ? "rounded-full" : "rounded"} border text-[10px] leading-none ${on ? "bg-blue-600 border-blue-600 text-white" : "border-slate-300 text-transparent"}`}>
          {single ? "●" : "✓"}
        </span>
        <span className="flex-1 truncate">{o.label}</span>
      </button>
    );
  };

  return (
    <div className="mt-0.5">
      {loading && <div className="text-xs text-slate-400 italic py-1">{t("กำลังโหลด…", "Loading…")}</div>}
      {/* แท็กที่เลือก */}
      <div className="flex flex-wrap gap-1.5 mb-1.5">
        {!loading && linked.length === 0 && <span className="text-xs text-slate-300">{t("— ยังไม่เลือก —", "— None selected —")}</span>}
        {linked.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700 border border-blue-100">
            {labelOf(id)}
            {editable && <button type="button" onClick={() => toggle(id)} className="text-blue-400 hover:text-red-500">✕</button>}
          </span>
        ))}
      </div>
      {canSuggest && pendingSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
          <span className="text-[11px] text-slate-400">{t("แนะนำแท็ก (กดเพื่อใส่):", "Suggested tags (tap to add):")}</span>
          {pendingSuggestions.map((x) => (
            <button key={x.tagId} type="button" onClick={() => toggle(x.tagId)} title={x.reason}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border border-dashed border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100">
              ＋ {x.name}
            </button>
          ))}
        </div>
      )}
      {editable && !loading && (
        <div className="flex gap-1.5">
          <button type="button" onClick={() => { setPickerOpen(true); setQ(""); }}
            className="h-8 px-3 text-sm rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50">＋ {usesGroups ? t("เลือก/แก้ไขแท็ก", "Select/edit tags") : t("เลือก", "Select")}</button>
          {usesGroups && (
            <button type="button" onClick={() => setMgrOpen(true)} title={t("จัดการแท็ก (เพิ่ม/แก้ชื่อ/ลบ)", "Manage tags (add/rename/delete)")}
              className="h-8 px-2.5 text-sm border border-slate-200 rounded-md text-slate-600 hover:bg-slate-50">🗂️</button>
          )}
        </div>
      )}

      {/* POPUP เลือกแท็ก แบ่งกลุ่ม → กลุ่มย่อย */}
      {pickerOpen && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30 p-4" onClick={() => setPickerOpen(false)}>
          <div className={`bg-white rounded-xl shadow-2xl ${usesGroups ? "w-[680px]" : "w-[480px]"} max-w-[94vw] max-h-[86vh] flex flex-col`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <div>
                <h3 className="font-semibold text-slate-800">{pickTitle}</h3>
                {usesGroups && <p className="text-[11px] text-slate-400 mt-0.5">{t("เลือกแท็กย่อย (↳) = เลือกแท็กแม่ให้ด้วย · ลากแท็กไปวางทับแท็กอื่น = สร้างกลุ่มย่อย", "Picking a sub-tag (↳) also picks its parent · drag a tag onto another to make a sub-group")}</p>}
              </div>
              <button type="button" onClick={() => setPickerOpen(false)} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
            </div>
            <div className="px-3 pt-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={t("ค้นหา / พิมพ์เพื่อเพิ่ม…", "Search / type to add…")}
                className="w-full h-9 px-3 text-sm border border-slate-200 rounded-md" />
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {/* แท็กมีกลุ่ม → หมวดซ้าย · แท็กขวา (ของกลาง TagColumns — หน้าตาเดียวกับเมนูหน้าเว็บ) */}
              {usesGroups && (
                <TagColumns groups={groups} tags={opts} query={q} renderTag={(o) => tagRow(o as Opt)} selectedIds={linked} storageKey="relation-multi" />
              )}
              {!usesGroups && ungrouped.length > 0 && (
                <div className="border border-slate-100 rounded-lg">
                  <div className="px-2 py-1.5 bg-slate-50 border-b border-slate-100 text-sm font-medium text-slate-500">{t("แท็กทั้งหมด", "All tags")}</div>
                  <div className="p-1">{ungrouped.map((o) => tagRow(o))}</div>
                </div>
              )}
              {!usesGroups && filteredOpts.length === 0 && !ql && <div className="text-xs text-slate-300 py-4 text-center">{t("— ไม่มีข้อมูลให้เลือก —", "— Nothing to select —")}</div>}
              {allowCreate && ql && !exact && (
                <button type="button" onClick={createNew} disabled={busy}
                  className="flex items-center gap-2 w-full px-2 py-2 text-sm text-left rounded text-blue-600 hover:bg-blue-50 border border-dashed border-blue-200">
                  {t(`➕ สร้างแท็กใหม่ “${q.trim()}”`, `➕ Create new tag “${q.trim()}”`)}
                </button>
              )}
            </div>
            <div className="flex items-center justify-between px-3 py-3 border-t border-slate-100">
              {usesGroups
                ? <button type="button" onClick={() => setMgrOpen(true)} className="h-9 px-3 text-sm border border-slate-200 rounded-md text-slate-600 hover:bg-slate-50">{t("🗂️ จัดการแท็ก", "🗂️ Manage tags")}</button>
                : <span />}
              <button type="button" onClick={() => setPickerOpen(false)} className="h-9 px-4 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">{t(`เสร็จ (${linked.length})`, `Done (${linked.length})`)}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {mgrOpen && (usesGroups ? (
        // แท็กที่มีระบบกลุ่ม → ตัวจัดการแบบลากวาง (ย้ายกลุ่ม/หมวดย่อย + เรียงลำดับ)
        <TagOrganizerModal moduleKey={moduleKey} labelField={labelField}
          onClose={() => setMgrOpen(false)}
          onChanged={() => { reloadOpts(); fetchGroups().then(setGroups).catch(() => {}); }} />
      ) : (
        <TagsManagerModal moduleKey={moduleKey} labelField={labelField}
          onClose={() => setMgrOpen(false)}
          onChanged={() => { reloadOpts(); }} />
      ))}
    </div>
  );
}

// ---- one2many (read-only) ----
const r2img = (k: unknown) => (k ? `/api/r2-image?key=${encodeURIComponent(String(k))}` : null);
const fmtVal = (v: unknown) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v.toLocaleString();
  return String(v);
};

// ---- ตัวเลือกคอลัมน์ตารางลูก (บันทึกกลาง) ----
function O2MColumnPicker({ allFields, titleField, imageField, current, onSave, onClose }: {
  allFields: { key: string; label: string }[];
  titleField: string;
  imageField?: string;
  current: string[];
  onSave: (next: string[]) => void;
  onClose: () => void;
}) {
  const t = useT();
  const hidden = new Set(["id", titleField, imageField].filter(Boolean) as string[]);
  const valid = (k: string) => allFields.some((f) => f.key === k);
  const [selected, setSelected] = useState<string[]>(current.filter(valid));
  const labelOf = (k: string) => allFields.find((f) => f.key === k)?.label ?? k;
  const available = allFields.filter((f) => !hidden.has(f.key) && !selected.includes(f.key));

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= selected.length) return;
    const next = [...selected]; [next[i], next[j]] = [next[j], next[i]]; setSelected(next);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[80vh]" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">{t("⚙ เลือกคอลัมน์ตารางลูก", "⚙ Choose child table columns")}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg leading-none">✕</button>
        </div>
        <div className="px-4 py-2 text-[11px] text-slate-400 border-b border-slate-100">
          {t("คอลัมน์หลัก:", "Main column:")} <b className="text-slate-600">{labelOf(titleField)}</b> {t("(แสดงเสมอ) — เลือกคอลัมน์เพิ่มด้านล่าง", "(always shown) — pick more columns below")}
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1.5">{t(`แสดงอยู่ (${selected.length}) — เรียงลำดับได้`, `Showing (${selected.length}) — can reorder`)}</div>
            {selected.length === 0 && <div className="text-xs text-slate-300 italic">{t("— ยังไม่เลือกคอลัมน์เพิ่ม —", "— No extra columns yet —")}</div>}
            <ul className="space-y-1">
              {selected.map((k, i) => (
                <li key={k} className="flex items-center gap-1 px-2 py-1.5 bg-blue-50/60 border border-blue-100 rounded-md text-sm">
                  <span className="flex-1 truncate text-slate-700">{labelOf(k)}</span>
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} title={t("ขึ้น", "Move up")} className="w-6 h-6 rounded text-slate-400 hover:text-blue-600 disabled:opacity-30">▲</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === selected.length - 1} title={t("ลง", "Move down")} className="w-6 h-6 rounded text-slate-400 hover:text-blue-600 disabled:opacity-30">▼</button>
                  <button type="button" onClick={() => setSelected(selected.filter((x) => x !== k))} title={t("เอาออก", "Remove")} className="w-6 h-6 rounded text-slate-400 hover:text-red-500">✕</button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 mb-1.5">{t("เพิ่มคอลัมน์", "Add column")}</div>
            {available.length === 0 ? (
              <span className="text-xs text-slate-300 italic">{t("— เลือกครบทุกคอลัมน์แล้ว —", "— All columns selected —")}</span>
            ) : (
              <select value="" onChange={(e) => { if (e.target.value) setSelected([...selected, e.target.value]); }}
                className="w-full h-9 px-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="">{t(`+ เลือกคอลัมน์เพิ่ม… (${available.length})`, `+ Add a column… (${available.length})`)}</option>
                {available.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            )}
          </div>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 px-3 text-sm text-slate-600 hover:bg-slate-100 rounded-md">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => onSave(selected)} className="h-8 px-4 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700">{t("บันทึก (ทุกคนเห็น)", "Save (for everyone)")}</button>
        </div>
      </div>
    </div>
  );
}

// ---- พจนานุกรมคำแปลสี/วัสดุ: "เจอคำนี้ให้แปลเป็นคำนี้" (ใช้ก่อน AI) ----
//      ของกลาง: ปุ่ม ⚙ ข้างปุ่มแปลสีในตาราง SKU ลูก · แก้แล้วมีผลกับทุกใบทันที
function ColorDictModal({ rows, onReload, onClose }: {
  rows: { id: string; th: string; en: string }[];
  onReload: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<{ id?: string; th: string; en: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  // คำที่ซ่อนไว้ (ลบ = ซ่อนก่อน · กู้คืนได้ · เจ้าของเลือก 2026-12-14 ข้อ 2)
  const [showHidden, setShowHidden] = useState(false);
  const [hidden, setHidden] = useState<{ id: string; th: string; en: string }[] | null>(null);
  const loadHidden = async () => {
    try { const j = await apiFetch("/api/color-dictionary?hidden=1").then((r) => r.json()); setHidden((j.data ?? []) as { id: string; th: string; en: string }[]); }
    catch { setHidden([]); }
  };

  const save = async (payload: { id?: string; th: string; en: string }) => {
    if (!payload.th.trim() || !payload.en.trim()) { setMsg(tr("กรอกทั้งคำไทยและคำอังกฤษ", "Enter both the Thai and English word")); return false; }
    setBusy(true); setMsg("");
    try {
      const j = await apiFetch("/api/color-dictionary", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      onReload(); setEdit(null); return true;
    } catch (e) { setMsg(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); return false; }
    finally { setBusy(false); }
  };
  const restore = async (id: string) => {
    const j = await apiFetch("/api/color-dictionary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, restore: true }) }).then((r) => r.json()).catch(() => ({ error: "network" }));
    if (j.error) { toast.error(tr("กู้คืนไม่สำเร็จ: ", "Restore failed: ") + j.error); return; }
    onReload(); if (showHidden) void loadHidden();
  };
  const del = async (id: string, th: string) => {
    setBusy(true);
    try {
      const j = await apiFetch(`/api/color-dictionary?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      onReload(); if (showHidden) void loadHidden();
      toast.undo(tr(`ซ่อนคำ "${th}" แล้ว (กู้คืนได้ที่ "คำที่ซ่อนไว้")`, `Hid "${th}" (restore it under "Hidden words")`), () => restore(id), { label: tr("ย้อนกลับ", "Undo") });
    } catch (e) { setMsg(e instanceof Error ? e.message : tr("ลบไม่สำเร็จ", "Delete failed")); }
    finally { setBusy(false); }
  };

  const match = (r: { th: string; en: string }) => !q.trim() || r.th.toLowerCase().includes(q.trim().toLowerCase()) || r.en.toLowerCase().includes(q.trim().toLowerCase());
  const shown = rows.filter(match);
  const shownHidden = (hidden ?? []).filter(match);

  const node = (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div data-tm-pop="modal" className="w-full max-w-lg bg-white rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 inline-flex items-center gap-1.5"><Icon name="settings" size={14} />{t("พจนานุกรมคำแปลสี / วัสดุ", "Color / material dictionary")}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{t("เจอคำนี้ → แปลเป็นคำนี้ · ใช้ก่อน AI เสมอ · คำประกอบเช่น “ดำ/หนังเรียบ” แยกแปลทีละคำ", "This word → translates to this · always used before AI · compound words like “ดำ/หนังเรียบ” are translated word by word")}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="text-slate-400 hover:text-slate-600 text-lg leading-none">✕</button>
        </div>

        <div className="px-4 pt-3 flex items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาคำ (ไทย/อังกฤษ)", "Search words (Thai/English)")}
            className="flex-1 h-8 px-2.5 text-[13px] border border-slate-200 rounded-md" />
          <button type="button" onClick={() => setEdit({ th: "", en: "" })}
            className="h-8 px-2.5 text-[12px] font-medium rounded-md border border-violet-200 text-violet-700 hover:bg-violet-50 inline-flex items-center gap-1"><Icon name="add" size={12} />{t("เพิ่มคำ", "Add word")}</button>
        </div>

        {edit && (
          <div className="mx-4 mt-2 p-2.5 rounded-lg border border-violet-200 bg-violet-50/60 flex items-center gap-2 flex-wrap">
            <input value={edit.th} onChange={(e) => setEdit({ ...edit, th: e.target.value })} placeholder={t("คำไทย เช่น น้ำตาล", "Thai word, e.g. น้ำตาล")} autoFocus
              className="w-[150px] h-8 px-2 text-[13px] border border-slate-200 rounded-md" />
            <span className="text-slate-400">→</span>
            <input value={edit.en} onChange={(e) => setEdit({ ...edit, en: e.target.value })} placeholder={t("คำอังกฤษ เช่น Brown", "English word, e.g. Brown")}
              onKeyDown={(e) => { if (e.key === "Enter") void save(edit); }}
              className="w-[150px] h-8 px-2 text-[13px] border border-slate-200 rounded-md" />
            <button type="button" onClick={() => void save(edit)} disabled={busy}
              className="h-8 px-3 text-[12px] font-medium rounded-md bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
            <button type="button" onClick={() => { setEdit(null); setMsg(""); }} className="h-8 px-2 text-[12px] text-slate-500 hover:bg-white rounded-md">{t("ยกเลิก", "Cancel")}</button>
          </div>
        )}
        {msg && <p className="px-4 pt-2 text-[12px] text-slate-500">{msg}</p>}

        <div className="flex-1 overflow-y-auto p-4">
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
            {shown.length === 0 && <p className="px-3 py-4 text-[12.5px] text-slate-400 text-center">{t("ไม่พบคำที่ค้นหา", "No matching words")}</p>}
            {shown.map((r) => (
              <div key={r.id} className="group flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-slate-50">
                <span className="w-[45%] truncate text-slate-700">{r.th}</span>
                <span className="text-slate-300">→</span>
                <span className="flex-1 truncate text-slate-600">{r.en}</span>
                <button type="button" onClick={() => setEdit({ id: r.id, th: r.th, en: r.en })} title={t("แก้ไข", "Edit")}
                  className="w-6 h-6 rounded text-slate-400 hover:text-blue-600 hover:bg-white opacity-60 group-hover:opacity-100 inline-flex items-center justify-center"><Icon name="edit" size={12} /></button>
                <button type="button" onClick={() => void del(r.id, r.th)} disabled={busy} title={t("ลบ (ซ่อนไว้ก่อน กู้คืนได้)", "Delete (hidden first, can be restored)")}
                  className="w-6 h-6 rounded text-slate-400 hover:text-rose-600 hover:bg-white opacity-60 group-hover:opacity-100 inline-flex items-center justify-center"><Icon name="delete" size={12} /></button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">{t(`มีทั้งหมด ${rows.length} คำ · แก้ที่นี่มีผลกับทุกสินค้าที่กดปุ่มแปลสี`, `${rows.length} words total · changes here apply to every product when you translate colors`)}</p>

          <button type="button" onClick={() => { const n = !showHidden; setShowHidden(n); if (n) void loadHidden(); }}
            className="mt-3 text-[12px] text-slate-500 hover:text-slate-700 inline-flex items-center gap-1">
            {showHidden ? "▾" : "▸"} {t("คำที่ซ่อนไว้", "Hidden words")}{hidden ? ` (${hidden.length})` : ""}
          </button>
          {showHidden && (
            <div className="mt-1.5 rounded-lg border border-dashed border-slate-200 divide-y divide-slate-100">
              {hidden == null && <p className="px-3 py-3 text-[12px] text-slate-400 text-center">{t("กำลังโหลด…", "Loading…")}</p>}
              {hidden != null && shownHidden.length === 0 && <p className="px-3 py-3 text-[12px] text-slate-400 text-center">{t("ไม่มีคำที่ซ่อนไว้", "No hidden words")}</p>}
              {shownHidden.map((r) => (
                <div key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-slate-400">
                  <span className="w-[45%] truncate line-through">{r.th}</span>
                  <span>→</span>
                  <span className="flex-1 truncate line-through">{r.en}</span>
                  <button type="button" onClick={() => void restore(r.id)}
                    className="h-6 px-2 rounded-md border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
}

// ---- เพิ่ม "แบบ/ไซส์" ให้สีที่มีอยู่ (สร้างหลาย SKU ลูกทีเดียว) — ใช้กับตารางที่จัดกลุ่ม (SKU ลูก) ----
//      ส่ง bases มาได้หลายตัว = สร้างแบบตาราง "ทุกสีที่ติ๊ก × ทุกไซส์ที่กรอก" ในครั้งเดียว
function O2MVariantAdder({ moduleKey, fkField, parentValue, titleField, groupField, bases, existingCodes, onDone, onClose }: {
  moduleKey: string; fkField: string; parentValue: string | number;
  titleField: string; groupField: string;
  bases: Record<string, unknown>[]; existingCodes: Set<string>;
  onDone: (created: number, skipped: number) => void; onClose: () => void;
}) {
  const t = useT();
  const nameOf = (b: Record<string, unknown>) => String(b.color_th ?? b[groupField] ?? b.color ?? String(b[titleField] ?? ""));
  const multi = bases.length > 1;
  // สีที่ติ๊กไว้ (โหมดหลายสี) — ค่าเริ่มต้นติ๊กทุกสี
  const [picked, setPicked] = useState<Set<string>>(new Set(bases.map((b) => String(b.id))));
  const chosen = multi ? bases.filter((b) => picked.has(String(b.id))) : bases;
  const base = bases[0] ?? {};
  const baseCode = String(base[titleField] ?? "");
  // ชื่อสีสำหรับตั้งชื่อ = color_th ของตัวฐาน (ไทย) · จัดกลุ่มด้วยฟิลด์อื่น (เช่น color) ได้
  const colorLabel = nameOf(base);
  const [optName, setOptName] = useState("แบบพิมพ์");
  const [opts, setOpts] = useState<{ code: string; value: string }[]>([{ code: "", value: "" }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // ชุดสำเร็จ — เก็บใน DB (erp_variant_presets) ให้เจ้าของเพิ่ม/แก้/ลบเองได้ (เดิม hardcode)
  type Preset = { id: string; label: string; option_name: string; items: { code: string; value: string }[] };
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [presetEdit, setPresetEdit] = useState<{ id?: string; label: string; option_name: string } | null>(null);
  const [presetBusy, setPresetBusy] = useState(false);
  const loadPresets = useCallback(async () => {
    try {
      const j = await apiFetch("/api/variant-presets").then((r) => r.json());
      setPresets((j.data ?? []) as Preset[]);
    } catch { setPresets([]); }
  }, []);
  useEffect(() => { void loadPresets(); }, [loadPresets]);

  /** บันทึกชุดสำเร็จ — ใช้ค่าที่กรอกอยู่ในฟอร์มตอนนี้เป็นรายการของชุด */
  const savePreset = async () => {
    if (!presetEdit) return;
    const items = opts.map((o) => ({ code: o.code.trim(), value: o.value.trim() })).filter((o) => o.code && o.value);
    if (!presetEdit.label.trim()) { setMsg(tr("ตั้งชื่อชุดก่อน", "Name the preset first")); return; }
    if (items.length === 0) { setMsg(tr("กรอกตัวย่อ + ชื่อ อย่างน้อย 1 บรรทัด ก่อนบันทึกเป็นชุด", "Enter a code + name on at least 1 line before saving as a preset")); return; }
    setPresetBusy(true); setMsg(null);
    try {
      const j = await apiFetch("/api/variant-presets", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: presetEdit.id, label: presetEdit.label.trim(), option_name: presetEdit.option_name.trim() || optName, items }),
      }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setPresetEdit(null); void loadPresets(); setMsg(tr("บันทึกชุดสำเร็จแล้ว", "Preset saved"));
    } catch (e) { setMsg(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setPresetBusy(false); }
  };
  const deletePreset = async (p: Preset) => {
    if (!window.confirm(tr(`ลบชุด "${p.label}" ?`, `Delete preset "${p.label}"?`))) return;
    setPresetBusy(true);
    try {
      const j = await apiFetch(`/api/variant-presets?id=${encodeURIComponent(p.id)}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      void loadPresets();
    } catch (e) { setMsg(e instanceof Error ? e.message : tr("ลบไม่สำเร็จ", "Delete failed")); }
    finally { setPresetBusy(false); }
  };
  const setOpt = (i: number, k: "code" | "value", v: string) => setOpts((p) => p.map((o, j) => (j === i ? { ...o, [k]: v } : o)));

  const create = async () => {
    const rows = opts.map((o) => ({ code: o.code.trim(), value: o.value.trim() })).filter((o) => o.code && o.value);
    if (!rows.length) { setMsg(tr("กรอกตัวย่อ (รหัส) + ชื่ออย่างน้อย 1 แบบ", "Enter a code + name for at least 1 option")); return; }
    if (chosen.length === 0) { setMsg(tr("ติ๊กเลือกสีอย่างน้อย 1 สี", "Tick at least 1 color")); return; }
    setSaving(true); setMsg(null);
    let ok = 0, skip = 0;
    // ทุกสีที่เลือก × ทุกแบบ/ไซส์ที่กรอก
    for (const b of chosen) {
      const bCode = String(b[titleField] ?? "");
      const bLabel = nameOf(b);
      for (const o of rows) {
        const code = bCode + o.code;
        if (existingCodes.has(code)) { skip++; continue; }
        const body: Record<string, unknown> = {
          [fkField]: parentValue,
          [titleField]: code,
          name_th: `${bLabel} / ${o.value}`,
          color: b.color ?? bLabel,                        // สีฐาน (ใช้จัดกลุ่ม)
          color_th: `${bLabel} / ${o.value}`,              // ชื่อเต็ม (= name_th) — platform ดึงจากนี่
          list_price: b.list_price ?? null,
          fake_price: b.fake_price ?? null,
          attribute_values: { variant_option: { code: o.code, name: optName, value: o.value } },
          is_active: true,
        };
        try {
          const res = await apiFetch(`/api/master-v2/${moduleKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || j.error) throw new Error(j.error || tr("ผิดพลาด", "Error"));
          ok++;
        } catch { skip++; }
      }
    }
    setSaving(false);
    onDone(ok, skip);
  };

  return (
    <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">
            {multi ? t(`＋ เพิ่มแบบ/ไซส์ ให้หลายสี (${bases.length} สี)`, `＋ Add options/sizes to several colors (${bases.length} colors)`) : t(`＋ เพิ่มแบบ/ไซส์ ให้สี “${colorLabel}”`, `＋ Add options/sizes to color “${colorLabel}”`)}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg leading-none">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="text-[11px] text-slate-400">
            {multi
              ? <>{t("รหัสใหม่ =", "New code =")} <b className="text-slate-600">{t("รหัสของแต่ละสี", "each color's code")}</b><span className="text-emerald-600">{t("+ตัวย่อ", "+suffix")}</span> {t("· ชื่อ = สี / ชื่อแบบ · ราคาก๊อปจากสีนั้น ๆ", "· name = color / option name · price copied from that color")}</>
              : <>{t("รหัสฐาน", "Base code")} <b className="text-slate-600">{baseCode}</b> {t("· รหัสใหม่ =", "· new code =")} {baseCode}<span className="text-emerald-600">{t("+ตัวย่อ", "+suffix")}</span> {t("· ชื่อ = สี / ชื่อแบบ · ราคาก๊อปจากตัวฐาน", "· name = color / option name · price copied from the base")}</>}
          </div>

          {/* โหมดหลายสี: ติ๊กว่าจะใส่แบบ/ไซส์ให้สีไหน (เริ่มต้นติ๊กทุกสี) */}
          {multi && (
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs text-slate-500">{t("ใส่ให้สี", "Apply to colors")}</span>
                <button type="button" onClick={() => setPicked(new Set(bases.map((b) => String(b.id))))} className="text-[11px] text-blue-600 hover:underline">{t("เลือกทั้งหมด", "Select all")}</button>
                <button type="button" onClick={() => setPicked(new Set())} className="text-[11px] text-slate-400 hover:underline">{t("ล้าง", "Clear")}</button>
                <span className="text-[11px] text-slate-400 ml-auto">{t(`เลือกแล้ว ${picked.size}/${bases.length}`, `Selected ${picked.size}/${bases.length}`)}</span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto border border-slate-100 rounded-lg p-2">
                {bases.map((b) => {
                  const id = String(b.id); const on = picked.has(id);
                  return (
                    <button key={id} type="button"
                      onClick={() => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; })}
                      className={`h-7 px-2 text-[11px] rounded-full border ${on ? "bg-emerald-50 border-emerald-300 text-emerald-700" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                      {nameOf(b)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 w-20 flex-shrink-0">{t("ชุดตัวเลือก", "Option set")}</label>
            <input value={optName} onChange={(e) => setOptName(e.target.value)} placeholder={t("เช่น แบบพิมพ์ / ไซส์", "e.g. Print style / Size")}
              className="flex-1 h-8 px-2 text-sm border border-slate-200 rounded-md" />
          </div>
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-[11px] text-slate-400">{t("ชุดสำเร็จ:", "Presets:")}</span>
            {(presets ?? []).map((p) => (
              <span key={p.id} className="group inline-flex items-center rounded-md border border-slate-200 overflow-hidden">
                <button type="button" title={p.items.map((i) => `${i.code}=${i.value}`).join(" · ")}
                  onClick={() => { if (p.option_name) setOptName(p.option_name); setOpts(p.items.length ? p.items : [{ code: "", value: "" }]); }}
                  className="h-7 px-2 text-[11px] hover:bg-slate-50">{p.label}</button>
                <button type="button" title={t("แก้ชุดนี้ (ใช้ค่าที่กรอกอยู่ตอนนี้เป็นรายการใหม่)", "Edit this preset (uses the values entered now as its new items)")}
                  onClick={() => setPresetEdit({ id: p.id, label: p.label, option_name: p.option_name })}
                  className="h-7 px-1 text-[10px] text-slate-400 border-l border-slate-200 hover:text-blue-600 hover:bg-slate-50">✎</button>
                <button type="button" title={t("ลบชุดนี้", "Delete this preset")} onClick={() => void deletePreset(p)} disabled={presetBusy}
                  className="h-7 px-1 text-[10px] text-slate-400 border-l border-slate-200 hover:text-rose-600 hover:bg-slate-50 disabled:opacity-40">🗑</button>
              </span>
            ))}
            {presets === null && <span className="text-[11px] text-slate-300">{t("กำลังโหลด…", "Loading…")}</span>}
            <button type="button" title={t("บันทึกรายการที่กรอกอยู่ตอนนี้เป็นชุดสำเร็จใหม่", "Save the items entered now as a new preset")}
              onClick={() => setPresetEdit({ label: "", option_name: optName })}
              className="h-7 px-2 text-[11px] rounded-md border border-dashed border-slate-300 text-slate-500 hover:bg-slate-50">{t("＋ บันทึกเป็นชุด", "＋ Save as preset")}</button>
          </div>

          {presetEdit && (
            <div className="p-2.5 rounded-lg border border-blue-200 bg-blue-50/60 space-y-2">
              <p className="text-[11px] text-blue-800">
                {presetEdit.id ? t("แก้ชุดสำเร็จ", "Edit preset") : t("บันทึกเป็นชุดสำเร็จใหม่", "Save as new preset")} {t("— รายการของชุดจะใช้ “ตัวย่อ/ชื่อ” ที่กรอกอยู่ด้านล่างนี้", "— the preset items will use the “code/name” lines entered below")}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <input value={presetEdit.label} onChange={(e) => setPresetEdit({ ...presetEdit, label: e.target.value })}
                  placeholder={t("ชื่อปุ่ม เช่น ไซส์ S–XXL", "Button name, e.g. Size S–XXL")} autoFocus
                  className="w-[170px] h-8 px-2 text-[13px] border border-slate-200 rounded-md" />
                <input value={presetEdit.option_name} onChange={(e) => setPresetEdit({ ...presetEdit, option_name: e.target.value })}
                  placeholder={t("ชุดตัวเลือก เช่น ไซส์", "Option set, e.g. Size")}
                  className="w-[130px] h-8 px-2 text-[13px] border border-slate-200 rounded-md" />
                <button type="button" onClick={() => void savePreset()} disabled={presetBusy}
                  className="h-8 px-3 text-[12px] font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                  {presetBusy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกชุด", "Save preset")}
                </button>
                <button type="button" onClick={() => { setPresetEdit(null); setMsg(null); }} className="h-8 px-2 text-[12px] text-slate-500 hover:bg-white rounded-md">{t("ยกเลิก", "Cancel")}</button>
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex gap-2 text-[11px] text-slate-400"><span className="w-16">{t("ตัวย่อ", "Code")}</span><span className="flex-1">{t("ชื่อที่โชว์", "Display name")}</span></div>
            {opts.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={o.code} onChange={(e) => setOpt(i, "code", e.target.value)} placeholder="S"
                  className="w-16 h-8 px-2 text-sm border border-slate-200 rounded-md font-mono" />
                <input value={o.value} onChange={(e) => setOpt(i, "value", e.target.value)} placeholder={t("เช่น พิมพ์จม / S", "e.g. Debossed / S")}
                  className="flex-1 h-8 px-2 text-sm border border-slate-200 rounded-md" />
                <button type="button" onClick={() => setOpts((p) => p.filter((_, j) => j !== i))} disabled={opts.length === 1}
                  className="w-7 h-7 rounded text-slate-400 hover:text-red-500 disabled:opacity-30">✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setOpts((p) => [...p, { code: "", value: "" }])}
              className="text-xs text-blue-600 hover:underline">{t("＋ เพิ่มบรรทัด", "＋ Add line")}</button>
          </div>
          {msg && <div className="text-xs text-red-600">{msg}</div>}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="h-8 px-3 text-sm text-slate-600 hover:bg-slate-100 rounded-md">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={create} disabled={saving} className="h-8 px-4 text-sm font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-50">
            {saving ? t("กำลังสร้าง…", "Creating…") : (() => { const n = chosen.length * opts.filter((o) => o.code.trim() && o.value.trim()).length; return n > 0 ? t(`สร้าง ${n} รายการ`, `Create ${n} items`) : t("สร้าง", "Create"); })()}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- เลือกรายการที่ "มีอยู่แล้ว" มาผูกเป็นลูก (ตั้งค่า FK) — ของกลาง ใช้ได้ทุก one2many ----
function O2MAttachPicker({ moduleKey, fk, matchValue, titleField, imageField, labels, alreadyIds, title, onAttached, onClose }: {
  moduleKey: string; fk: string; matchValue: string | number; titleField: string;
  imageField?: string;
  labels: Record<string, string>; alreadyIds: Set<string>; title?: string;
  onAttached: () => void; onClose: () => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  // ฟิลด์ชื่อรอง (โชว์ใต้รหัส) — เลือกตัวแรกที่มีจริง
  const secField = ["name_th", "name", "color_th", "color"].find((k) => k !== titleField && rows.some((r) => r[k] != null && r[k] !== ""));
  // คอลัมน์รูป: ใช้ที่ config ตั้งไว้ ไม่งั้นเดาจากคอลัมน์รูปยอดนิยมที่มีค่าจริง (ให้โชว์รูปได้ทุกที่)
  const imgField = imageField || ["cover_image_r2_key", "image_key", "cover_url", "image_url", "cover_image", "image", "thumbnail_url", "photo_url"].find((k) => rows.some((r) => r[k] != null && r[k] !== ""));
  // รับได้ทั้ง R2 key และ URL เต็ม · ย่อรูป (&w) เพื่อความเร็ว
  const thumbSrc = (v: unknown): string | null => {
    if (v == null || v === "") return null;
    const s = String(v);
    const base = /^(https?:|\/)/.test(s) ? s : `/api/r2-image?key=${encodeURIComponent(s)}`;
    return base.includes("/api/r2-image") ? `${base}&w=72` : base;
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      const sp = q.trim() ? `&search=${encodeURIComponent(q.trim())}` : "";
      apiFetch(`/api/master-v2/${moduleKey}?limit=30&offset=0${sp}`).then((r) => r.json())
        .then((j) => { if (alive) setRows((j.data ?? j.rows ?? []) as Record<string, unknown>[]); })
        .catch(() => { if (alive) setRows([]); })
        .finally(() => { if (alive) setLoading(false); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, moduleKey]);

  const candidates = rows.filter((r) => !alreadyIds.has(String(r.id)));   // ตัดตัวที่เป็นลูกใบนี้อยู่แล้วออก
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const attach = async () => {
    if (picked.size === 0) return;
    setSaving(true);
    try {
      const edits = [...picked].map((id) => ({ id, changes: { [fk]: matchValue } }));
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { alert(tr("แนบไม่สำเร็จ: ", "Attach failed: ") + (j.error ?? `HTTP ${res.status}`)); return; }
      onAttached(); onClose();
    } catch (e) { alert(tr("แนบไม่สำเร็จ: ", "Attach failed: ") + (e instanceof Error ? e.message : "network")); }
    finally { setSaving(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800">{title ? t(`เลือก ${title}ที่มีอยู่แล้ว`, `Select existing ${title}`) : t("เลือกรายการที่มีอยู่แล้ว", "Select existing items")}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 text-lg">✕</button>
        </div>
        <div className="p-3 border-b border-slate-100">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหารหัส/ชื่อ…", "Search code/name…")} autoFocus
            className="w-full h-8 px-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-400" />
        </div>
        <div className="flex-1 overflow-y-auto py-1">
          {loading && <div className="px-3 py-4 text-xs text-slate-400 text-center">{t("กำลังโหลด…", "Loading…")}</div>}
          {!loading && candidates.length === 0 && <div className="px-3 py-6 text-xs text-slate-400 text-center">{t("— ไม่พบรายการให้เลือก —", "— No items to select —")}</div>}
          {!loading && candidates.map((r) => {
            const id = String(r.id);
            const checked = picked.has(id);
            const fkVal = r[fk];
            const linkedElsewhere = fkVal != null && fkVal !== "" && String(fkVal) !== String(matchValue);
            return (
              <button key={id} type="button" onClick={() => toggle(id)}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50">
                <span className={`flex items-center justify-center w-4 h-4 rounded border flex-shrink-0 ${checked ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-300 bg-white"}`}>{checked && <span className="text-[10px] leading-none">✓</span>}</span>
                {imgField && (() => {
                  const src = thumbSrc(r[imgField]);
                  return src
                    /* eslint-disable-next-line @next/next/no-img-element */
                    ? <img src={src} alt="" loading="lazy" className="w-9 h-9 rounded-md object-contain bg-slate-50 border border-slate-200 flex-shrink-0" />
                    : <span className="w-9 h-9 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-300 text-sm flex-shrink-0">📦</span>;
                })()}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-slate-800 truncate">{String(r[titleField] ?? r.name ?? id)}</span>
                  {secField && r[secField] != null && r[secField] !== "" && <span className="block text-[11px] text-slate-400 truncate">{String(r[secField])}</span>}
                </span>
                {linkedElsewhere && <span className="flex-shrink-0 text-[10px] text-amber-600 bg-amber-50 border border-amber-100 rounded px-1">{t("อยู่ใบอื่น", "On another record")}</span>}
              </button>
            );
          })}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">{picked.size > 0 ? t(`เลือก ${picked.size} รายการ`, `${picked.size} selected`) : t("เลือกรายการที่จะผูก", "Select items to link")}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-8 px-3 text-sm text-slate-600 hover:bg-slate-100 rounded-md">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={attach} disabled={saving || picked.size === 0}
              className="h-8 px-4 text-sm font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-40">
              {saving ? t("กำลังผูก…", "Linking…") : t(`ผูกเป็นลูก (${picked.size})`, `Link as child (${picked.size})`)}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function RelationOne2Many({ config, recordId, title, fieldId, configurable, parentCode, parentValues }: { config: RelConfig; recordId?: string | null; title?: string; fieldId?: string; configurable?: boolean; parentCode?: string; parentValues?: Record<string, unknown> }) {
  const moduleKey = config.target_module_key ?? config.target_table ?? "";
  const fk = config.target_fk_column ?? "";
  const titleField = config.list_title_field ?? config.target_label_field ?? "name";
  const imageField = config.list_image_field;
  const t = useT();
  const toast = useToast();
  const { user, can } = useAuth();
  // 🖼 มุมมองตารางลูก: ตาราง / รูปภาพ (การ์ดรูปทั้งหมดต่อแถว + ลากรูปลงได้) — จำต่อผู้ใช้ (ของกลาง useViewPref)
  const viewPref = useViewPref(`relmulti_view:${moduleKey}`, ["table", "images"] as const, "table");
  const [dropRowId, setDropRowId]         = useState<string | null>(null);   // แถวที่กำลังลากรูปมาวาง (ไฮไลต์)
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null); // แถวที่กำลังอัปรูป (สปินเนอร์)
  // เปิดโมดัล "เพิ่มแบบ/ไซส์" — 1 ตัว = ให้สีนั้น · หลายตัว = ตารางสี × ไซส์ (ปุ่มระดับตาราง)
  const [variantBases, setVariantBases] = useState<Record<string, unknown>[] | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());   // id ตัวหลักที่ "พับ" ตัวย่อยอยู่ (ว่าง = ขยายหมด)
  // จับคู่ด้วยฟิลด์ไหนของพ่อ: 'id' = ลิงก์ id ปกติ (ใช้ recordId) · อื่นๆ เช่น 'code' = เชื่อมด้วยรหัส (ใช้ค่าจาก parentValues)
  const matchField = config.parent_match_field || "id";
  const matchValue = matchField === "id" ? recordId : ((parentValues?.[matchField] as string | number | null | undefined) ?? null);
  // เงื่อนไข filter สำหรับจับลูก: id → eq (uuid) · รหัส/ข้อความ → in (ตรงเป๊ะ)
  const matchCond = matchField === "id"
    ? { type: "text", value: String(matchValue ?? "") }
    : { type: "select", selected: [String(matchValue ?? "")] };
  // คอลัมน์ที่โชว์ (list_sub_fields) — เก็บเป็น state เพื่อให้ปุ่ม "เลือกคอลัมน์" อัปเดตทันทีไม่ต้อง refresh
  const [subFields, setSubFields] = useState<string[]>(config.list_sub_fields ?? []);
  useEffect(() => { setSubFields(config.list_sub_fields ?? []); }, [config.list_sub_fields]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const canConfig = !!configurable && !!fieldId;
  // โชว์ทุกแถวในครั้งเดียว (ไม่มี "ดูเพิ่ม") — เจ้าของสั่ง: ต้องเห็น SKU ลูกครบ ไม่งั้นทำงานยาก
  // และปุ่มที่ทำงานกับทั้งชุด (แปลสี/เพิ่มไซส์) จะไม่พลาดแถวที่ยังไม่โหลด
  const PAGE = 500;
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [peek, setPeek] = useState<{ id: string; edit: boolean } | null>(null);  // กดรายการลูก → ดู/แก้ record นั้น
  // เปิดรายการเฉพาะ "กดแล้วปล่อยที่เดิม" — ลากคลุมข้อความ (เช่นเลือกตัวเลขราคาไปคัดลอก) ต้องไม่เด้งเปิด
  const clickStart = useRef<{ x: number; y: number } | null>(null);
  const openOnRealClick = (id: string) => ({
    onMouseDown: (e: React.MouseEvent) => { clickStart.current = { x: e.clientX, y: e.clientY }; },
    onClick: (e: React.MouseEvent) => {
      const s = clickStart.current; clickStart.current = null;
      if (s && Math.abs(e.clientX - s.x) + Math.abs(e.clientY - s.y) > 5) return;   // ลาก = ไม่ใช่คลิกเปิด
      if (typeof window !== "undefined" && (window.getSelection?.()?.toString() ?? "")) return;   // มีข้อความถูกคลุมอยู่
      setPeek({ id, edit: false });
    },
  });
  // เรียงลำดับตารางลูก (server-side) — กดหัวคอลัมน์ · ค่าเริ่มต้น = เรียงตาม "รหัส" (code) A→Z
  const [sort, setSort] = useState<{ col: string; dir: "asc" | "desc" } | null>({ col: moduleKey === "skus-v2" ? "sort_order" : titleField, dir: "asc" });   // SKU ลูก = ตามลำดับที่จัดไว้ (ยังไม่จัด = ตามรหัส)
  const toggleSort = (col: string) =>
    setSort((p) => (p && p.col === col ? { col, dir: p.dir === "asc" ? "desc" : "asc" } : { col, dir: "asc" }));
  const sortArrow = (col: string) => (sort?.col === col ? (sort.dir === "asc" ? " ▲" : " ▼") : "");

  // ดึงทีละหน้า (filter fk ที่ server) — จับคู่ด้วย id (ilike/eq) หรือรหัส/ข้อความ (select = ตรงเป๊ะ)
  const fetchPage = useCallback(async (offset: number) => {
    const flt = encodeURIComponent(JSON.stringify({ [fk]: matchCond }));
    const sortQ = sort ? `&sort_by=${encodeURIComponent(sort.col)}&sort_dir=${sort.dir}` : "";
    const j = await apiFetch(`/api/master-v2/${moduleKey}?limit=${PAGE}&offset=${offset}&filters=${flt}${sortQ}`).then((r) => r.json());
    return { data: (j.data ?? j.rows ?? []) as Record<string, unknown>[], total: Number(j.total ?? 0) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleKey, fk, matchField, matchValue, sort]);

  const load = useCallback(() => {
    if (matchValue == null || matchValue === "" || !fk) return;
    setLoaded(false);
    fetchPage(0).then(({ data, total }) => { setRows(data); setTotal(total); setLoaded(true); }).catch(() => setLoaded(true));
  }, [matchValue, fk, fetchPage]);

  /**
   * ดึง "ทุกแถว" ของใบนี้ (ไม่ใช่แค่หน้าแรก 20 แถว)
   * ⚠️ งานที่ทำกับทั้งชุด (แปลสี / เพิ่มไซส์หลายสี) ต้องใช้ตัวนี้ ไม่ใช่ rows ที่โชว์อยู่
   *    เคสจริง: MGN193 มี 44 แถว (11 สี + 33 ไซส์) แต่ตารางโหลด 20 → แปลสีได้แค่ถึง 05
   */
  const fetchAllRows = useCallback(async (sortBy?: string): Promise<Record<string, unknown>[]> => {
    if (matchValue == null || matchValue === "" || !fk) return [];
    const flt = encodeURIComponent(JSON.stringify({ [fk]: matchCond }));
    const sortQ = sortBy ? `&sort_by=${encodeURIComponent(sortBy)}&sort_dir=asc` : "";   // จัดเรียง SKU ลูก = ตามลำดับที่จัดไว้ (sort_order · ยังไม่จัด = ตามรหัส)
    const out: Record<string, unknown>[] = [];
    for (let off = 0; off < 2000; off += 200) {                 // ไล่ทีละ 200 กัน worker หนัก
      const j = await apiFetch(`/api/master-v2/${moduleKey}?limit=200&offset=${off}&filters=${flt}${sortQ}`).then((r) => r.json());
      const page = (j.data ?? j.rows ?? []) as Record<string, unknown>[];
      out.push(...page);
      if (page.length < 200 || out.length >= Number(j.total ?? out.length)) break;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleKey, fk, matchField, matchValue]);

  useEffect(() => { load(); }, [load]);

  // ดึง label หัวคอลัมน์ + รายการ field + config ของฟิลด์เชื่อม (FK) จากทะเบียน field ของโมดูลลูก (ของกลาง)
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [allFields, setAllFields] = useState<{ key: string; label: string }[]>([]);
  const [relCfgByField, setRelCfgByField] = useState<Record<string, RelationConfig>>({});
  const [typeByField, setTypeByField] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!moduleKey) return;
    apiFetch(`/api/admin/field-registry-v2?module=${encodeURIComponent(moduleKey)}`).then((r) => r.json())
      .then((j) => {
        const m: Record<string, string> = {};
        const list: { key: string; label: string }[] = [];
        const rels: Record<string, RelationConfig> = {};
        const types: Record<string, string> = {};
        (j.fields ?? []).forEach((f: Record<string, unknown>) => {
          const k = String(f.column_name ?? f.field_key);
          const lblTh = String(f.field_label ?? k);
          const lbl = tr(lblTh, String(f.field_label_en ?? "") || lblTh);   // ไม่มีชื่ออังกฤษ = ใช้ไทย
          m[k] = lbl; list.push({ key: k, label: lbl });
          types[k] = String(f.ui_field_type ?? "text");
          // ฟิลด์เชื่อม = มี relation_config ที่ชี้ตารางปลายทาง → ใช้แปลง id→ชื่อ
          const rc = f.relation_config as RelationConfig | undefined;
          if (rc && (rc.target_table || rc.lookup_type)) rels[k] = rc;
        });
        setLabels(m); setAllFields(list); setRelCfgByField(rels); setTypeByField(types);
      }).catch(() => {});
  }, [moduleKey]);

  // ---- inline edit + flash fill (ตารางลูก) ----
  const canEditRows = !!configurable;

  // ── ลบรายการลูกจากตาราง (เจ้าของขอ "ปุ่มลบ SKU ที่ไม่ใช้") — ของกลาง ใช้กับ one2many ทุกโมดูล ──
  // skus-v2: เช็กก่อนว่า SKU ถูกใช้ที่ไหนไหม (lib/sku-usage) · ใช้แล้ว = ห้ามลบถาวร ให้ "ปิดใช้" (soft) แทน · ไม่ใช้ = ลบถาวร
  // โมดูลอื่น: ลบถาวรผ่าน API กลาง (DB กันถ้ามี FK) · ไม่มีสิทธิ์ลบถาวร → ปิดใช้แทน
  const [delTarget, setDelTarget] = useState<{ row: Record<string, unknown>; usage: SkuUsage | null; checking: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const requestDelete = async (r: Record<string, unknown>) => {
    const isSku = moduleKey === "skus-v2";
    setDelTarget({ row: r, usage: null, checking: isSku });
    if (!isSku) return;
    try {
      const j = await apiFetch(`/api/skus/usage?id=${encodeURIComponent(String(r.id))}`).then((x) => x.json());
      setDelTarget((d) => (d && String(d.row.id) === String(r.id) ? { ...d, usage: (j.data as SkuUsage | null) ?? null, checking: false } : d));
    } catch {
      setDelTarget((d) => (d && String(d.row.id) === String(r.id) ? { ...d, checking: false } : d));
    }
  };
  const confirmDelete = async () => {
    if (!delTarget) return;
    const id = String(delTarget.row.id);
    const label = String(delTarget.row[titleField] ?? delTarget.row.id);
    const mustSoft = !!delTarget.usage?.used || (moduleKey === "skus-v2" && !delTarget.usage);   // เช็กไม่ได้ = ไม่เสี่ยง ลบถาวรไม่ให้
    setDeleting(true);
    try {
      let res = await apiFetch(`/api/master-v2/${moduleKey}/${encodeURIComponent(id)}${mustSoft ? "" : "?hard=1"}`, { method: "DELETE" });
      let j = await res.json().catch(() => ({}));
      if (!mustSoft && (res.status === 401 || res.status === 403)) {
        // ไม่มีสิทธิ์ลบถาวร → ปิดใช้แทน (กู้คืนได้ที่หน้า SKU)
        res = await apiFetch(`/api/master-v2/${moduleKey}/${encodeURIComponent(id)}`, { method: "DELETE" });
        j = await res.json().catch(() => ({}));
        if (res.ok && !j.error) toast.info(tr(`ไม่มีสิทธิ์ลบถาวร — ปิดใช้ ${label} แทนแล้ว`, `No permission to delete permanently — ${label} was deactivated instead`));
      }
      if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
      toast.success(mustSoft ? tr(`ปิดใช้ ${label} แล้ว (กู้คืนได้ที่หน้า SKU)`, `${label} deactivated (restore it on the SKU page)`) : tr(`ลบ ${label} ถาวรแล้ว`, `${label} deleted permanently`));
      setDelTarget(null);
      load();
    } catch (e) { toast.error(tr(`ลบไม่สำเร็จ: ${e instanceof Error ? e.message : "network"}`, `Delete failed: ${e instanceof Error ? e.message : "network"}`)); }
    finally { setDeleting(false); }
  };
  const deleteDialog = delTarget ? (() => {
    const label = String(delTarget.row[titleField] ?? delTarget.row.id);
    const u = delTarget.usage;
    const isSku = moduleKey === "skus-v2";
    const soft = !!u?.used || (isSku && !u);
    return (
      <ConfirmDialog open onClose={() => !deleting && setDelTarget(null)} onConfirm={() => void confirmDelete()}
        title={delTarget.checking ? t(`กำลังตรวจว่า ${label} ถูกใช้ที่ไหนบ้าง…`, `Checking where ${label} is used…`) : soft ? t(`ปิดใช้ ${label}`, `Deactivate ${label}`) : t(`ลบ ${label} ถาวร`, `Delete ${label} permanently`)}
        variant={soft ? "default" : "danger"}
        confirmText={delTarget.checking ? t("กำลังตรวจ…", "Checking…") : deleting ? t("กำลังลบ…", "Deleting…") : soft ? t("ปิดใช้", "Deactivate") : t("ลบถาวร", "Delete permanently")}
        message={delTarget.checking ? <span className="text-sm text-slate-500">{t("เช็กสต๊อก / ใบสั่งซื้อ / ใบขาย / ใบสั่งผลิต ฯลฯ", "Checking stock / purchase orders / sales docs / manufacturing orders, etc.")}</span> : (
          <div className="space-y-2 text-sm">
            {u?.used ? (
              <>
                <div className="text-slate-700">{t("SKU นี้", "This SKU is")} <b>{t("ถูกใช้อยู่", "in use")}</b> {t("ลบถาวรไม่ได้ (เอกสารจะอ้างอิงไม่เจอ) — ระบบจะ", "and can't be deleted permanently (documents would lose their reference) — it will be")} <b>{t("ปิดใช้", "deactivated")}</b> {t("แทน: หายจากรายการ แต่เอกสารเดิมยังเปิดดูได้ และกู้คืนได้ที่หน้า SKU", "instead: hidden from lists, old documents still open, and it can be restored on the SKU page")}</div>
                <ul className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {u.stock_qty !== 0 && <li>{t("สต๊อกคงเหลือ", "Stock on hand")} {u.stock_qty.toLocaleString("th-TH")}</li>}
                  {u.refs.map((r) => <li key={r.label}>{r.label} {r.count.toLocaleString("th-TH")} {t("รายการ", "items")}</li>)}
                </ul>
              </>
            ) : isSku && !u ? (
              <div className="text-slate-700">{t("ตรวจการใช้งานไม่ได้ในตอนนี้ — เพื่อความปลอดภัยจะ", "Can't check usage right now — to be safe it will be")} <b>{t("ปิดใช้", "deactivated")}</b> {t("แทนการลบถาวร (กู้คืนได้)", "instead of deleted permanently (can be restored)")}</div>
            ) : (
              <div className="text-slate-700">{isSku ? t("SKU นี้ยังไม่ถูกใช้ในเอกสารใด", "This SKU isn't used in any document and") : t("รายการนี้", "This item")} {t("จะถูก", "will be")} <b className="text-rose-600">{t("ลบออกถาวร", "deleted permanently")}</b> {t("กู้คืนไม่ได้ (รูป/ไฟล์แนบของรายการนี้ถูกลบตามไปด้วย)", "and can't be restored (its images/attachments are deleted too)")}</div>
            )}
          </div>
        )} />
    );
  })() : null;
  // ช่องที่ DB คำนวณให้เอง (เช่น Color Platform [TH]/[EN]) แก้ตรงไม่ได้ — ปล่อยเป็นอ่านอย่างเดียว + tooltip บอกให้แก้ที่ต้นทาง
  const isEditableCol = (f: string) => canEditRows && !relCfgByField[f] && !isGeneratedColumn(f) && ["text", "number", "currency"].includes(typeByField[f] ?? "text");

  // ลากรูปวางที่แถวลูก → อัปเข้าคลังรูปของลูกตัวนั้น (entity_type = ตารางจริง เช่น skus_v2) + ตั้งรูปปกถ้ายังว่าง
  // เปิดเฉพาะโหมดแก้ไข + ลูกมีฟิลด์รูป (imageField) เท่านั้น
  const entityType = config.target_table || moduleKey;
  const canDropImages = canEditRows && !!imageField && !!entityType;
  const dropImagesOnRow = async (r: Record<string, unknown>, files: FileList | File[]) => {
    const imgs = Array.from(files).filter((f) => (f.type || "").startsWith("image/"));
    if (!imgs.length || !imageField) return;
    const rowId = String(r.id);
    setUploadingRowId(rowId); setDropRowId(null);
    const { ok, errors } = await uploadImagesToRecord({ entityType, moduleKey, imageField, row: r, files: imgs, actor: user?.name ?? null });
    errors.forEach((m) => toast.error(m));
    setUploadingRowId(null);
    if (ok) { toast.success(tr(`เพิ่มรูปให้ ${String(r[titleField] ?? rowId)} ${ok} รูป`, `Added ${ok} image(s) to ${String(r[titleField] ?? rowId)}`)); load(); }
  };
  // 🖼 โหมดรูปภาพ — ตารางที่มีฟิลด์รูป · ลากรูปลงได้ทันทีถ้าแก้ได้ (โหมดแก้ไข หรือสินค้าที่ผู้ใช้มีสิทธิ์แก้สินค้า — ไม่ต้องกด "แก้ไข")
  const canImageMode = !!imageField && !!entityType && !!moduleKey;
  const imageMode = canImageMode && viewPref.view === "images";
  const canDropBoard = canImageMode && (canEditRows || (["skus_v2", "parent_skus_v2"].includes(entityType) && can("products.edit" as Parameters<typeof can>[0])));
  // 📂 จัดรูปหลายโฟลเดอร์ — เฉพาะ SKU ลูกของ Parent SKU (ลิงก์ parent_sku_id ด้วย id — Partners ก็มีตาราง SKU แต่ลิงก์ seller_partner_id = ไม่โชว์)
  const routerParentId = entityType === "skus_v2" && config.target_fk_column === "parent_sku_id" && matchField === "id" && recordId && canDropBoard ? recordId : null;
  const [router, setRouter] = useState<{ open: boolean; files: File[] | null } | null>(null);
  const [editCell, setEditCell] = useState<{ rowId: string; field: string } | null>(null);
  const [editVal, setEditVal] = useState("");
  const fkCol = config.target_fk_column ?? "";
  // ช่องตัวเลข/ราคา → บีบคอลัมน์ให้แคบ (หัวตารางตัดเป็น 2 บรรทัดได้) เพราะเลขสั้นแต่ชื่อหัวยาว
  const isNumCol = (f: string) => { const ft = typeByField[f] ?? "text"; return ft === "number" || ft === "currency"; };
  const parseByType = (f: string, raw: string): unknown => {
    const ft = typeByField[f] ?? "text";
    if (ft === "number" || ft === "currency") { const n = Number(raw); return raw === "" ? null : (isFinite(n) ? n : null); }
    return raw === "" ? null : raw;
  };
  const saveCell = async (rowId: string, field: string, raw: string) => {
    const val = parseByType(field, raw);
    setEditCell(null);
    setRows((p) => p.map((r) => String(r.id) === rowId ? { ...r, [field]: val } : r));   // อัปเดตจอทันที
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edits: [{ id: rowId, changes: { [field]: val } }] }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { alert(tr("บันทึกไม่สำเร็จ: ", "Save failed: ") + (j.error ?? `HTTP ${res.status}`)); load(); }
    } catch (e) { alert(tr("บันทึกไม่สำเร็จ: ", "Save failed: ") + (e instanceof Error ? e.message : "network")); load(); }
  };
  // 🌐 แปลชื่อสีระหว่างช่องไทย/อังกฤษ (Color Th ↔ Color) — ป๊อปเลือก พจนานุกรม / AI รุ่นถูก (2026-12-14)
  const [translateOpen, setTranslateOpen] = useState<Record<string, unknown>[] | null>(null);   // ป๊อปแปลสี (rows ทั้งหมด) — components/relation-multi/color-translate
  const [translateLoading, setTranslateLoading] = useState(false);
  const [colorDict, setColorDict] = useState<{ id: string; th: string; en: string }[] | null>(null);
  const [dictOpen, setDictOpen] = useState(false);

  const loadDict = useCallback(async () => {
    try {
      const j = await apiFetch("/api/color-dictionary").then((r) => r.json());
      setColorDict((j.data ?? []) as { id: string; th: string; en: string }[]);
      return (j.data ?? []) as { id: string; th: string; en: string }[];
    } catch { setColorDict([]); return []; }
  }, []);
  // ⤓ เติมทั้งคอลัมน์ = ใช้ค่าของแถวบนสุดที่เห็นบนจอ แค่กดยืนยัน (เจ้าของสั่ง 2027-01-01 · เดิมเป็นกล่องเบราว์เซอร์ให้พิมพ์เอง)
  const [fillDlg, setFillDlg] = useState<{ field: string; from: string; shown: string; value: unknown; changes: { id: string; old: unknown }[]; overwrite: number } | null>(null);
  const [filling, setFilling] = useState(false);
  const isBlank = (v: unknown) => v == null || v === "";
  const saveEdits = async (edits: { id: string; changes: Record<string, unknown> }[]) => {
    const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
  };
  const openFill = async (field: string, table: HTMLTableElement | null) => {
    if (filling) return;
    setFilling(true);
    try {
      const all = await fetchAllRows();   // ทุกแถวของใบนี้ ไม่ใช่แค่หน้าที่โหลดอยู่
      const byId = new Map(all.map((r) => [String(r.id), r]));
      // ลำดับตามที่เห็นบนจอจริง (กลุ่มสี/การเรียง) · แถวบนสุดว่าง = ใช้แถวถัดไปที่มีค่า
      const seen = [...(table?.querySelectorAll<HTMLElement>("[data-o2m-row]") ?? [])].map((el) => byId.get(el.dataset.o2mRow ?? "")).filter((r): r is Record<string, unknown> => !!r);
      const src = seen.find((r) => !isBlank(r[field]));
      if (!src) { toast.info(tr(`ยังไม่มีค่า "${labelOf(field)}" ให้เติม ใส่ในแถวบนสุดก่อน`, `No "${labelOf(field)}" value to fill yet. Enter one in the top row first`)); return; }
      const value = src[field];
      const changes = all.filter((r) => String(r[field] ?? "") !== String(value)).map((r) => ({ id: String(r.id), old: r[field] ?? null }));
      if (!changes.length) { toast.info(tr("ทุกแถวเป็นค่านี้อยู่แล้ว", "Every row already has this value")); return; }
      setFillDlg({ field, from: String(src[titleField] ?? src.id), shown: cellValue(src, field) ?? String(value), value, changes, overwrite: changes.filter((c) => !isBlank(c.old)).length });
    } catch (e) { toast.error(tr("โหลดรายการไม่สำเร็จ: ", "Couldn't load the list: ") + (e instanceof Error ? e.message : "network")); }
    finally { setFilling(false); }
  };
  const applyFill = async () => {
    if (!fillDlg) return;
    const { field, value, changes } = fillDlg;
    setFilling(true);
    try {
      await saveEdits(changes.map((c) => ({ id: c.id, changes: { [field]: value } })));
      setFillDlg(null); load();
      toast.undo(tr(`เติมค่าให้ ${changes.length} รายการแล้ว`, `Filled ${changes.length} items`), async () => {
        try { await saveEdits(changes.map((c) => ({ id: c.id, changes: { [field]: c.old } }))); load(); }
        catch (e) { toast.error(tr("ย้อนกลับไม่สำเร็จ: ", "Undo failed: ") + (e instanceof Error ? e.message : "network")); }
      }, { ms: 10_000 });
    } catch (e) { toast.error(tr("เติมไม่สำเร็จ: ", "Fill failed: ") + (e instanceof Error ? e.message : "network")); }
    finally { setFilling(false); }
  };
  const labelOf = (k: string) => labels[k] ?? k;
  const fillDialog = fillDlg ? (
    <ConfirmDialog open onClose={() => { if (!filling) setFillDlg(null); }} onConfirm={() => void applyFill()} loading={filling}
      title={t(`เติม ${labelOf(fillDlg.field)} เป็น ${fillDlg.shown} ทุกแถว?`, `Fill ${labelOf(fillDlg.field)} with ${fillDlg.shown} on every row?`)}
      message={<div className="space-y-1 text-sm text-slate-600">
        <p>{t(`ใช้ค่าจากแถวบนสุด ${fillDlg.from} เติมให้ ${fillDlg.changes.length} รายการ`, `Uses the top row's value (${fillDlg.from}) for ${fillDlg.changes.length} items`)}</p>
        {fillDlg.overwrite > 0 && <p className="text-amber-700">{t(`ในนี้ ${fillDlg.overwrite} รายการมีค่าอื่นอยู่แล้ว จะถูกแทนที่`, `${fillDlg.overwrite} of them already have another value, which will be replaced`)}</p>}
      </div>}
      confirmText={t("ยืนยันเติม", "Fill")} cancelText={t("ยกเลิก", "Cancel")} />
  ) : null;

  // แปลง id→ชื่อ ของคอลัมน์ที่เป็นฟิลด์เชื่อม (batch ทีเดียวต่อคอลัมน์) — ของกลาง lib/relation
  const [relLabels, setRelLabels] = useState<Record<string, Map<string, string>>>({});
  useEffect(() => {
    const relCols = subFields.filter((f) => relCfgByField[f]);
    if (relCols.length === 0 || rows.length === 0) return;
    let alive = true;
    (async () => {
      const out: Record<string, Map<string, string>> = {};
      for (const f of relCols) {
        // เก็บเฉพาะ id ที่ยังไม่มี label denormalized ติดมา ({base}_label)
        const ids = rows
          .filter((r) => readRelationLabel(r, f) == null && r[f] != null && r[f] !== "")
          .map((r) => String(r[f]));
        if (ids.length === 0) continue;
        try {
          const map = await resolveRelationLabels(apiFetch, relCfgByField[f], ids);
          const labelMap = new Map<string, string>();
          map.forEach((opt, id) => labelMap.set(id, opt.label));
          out[f] = labelMap;
        } catch { /* ignore — fallback แสดง id */ }
      }
      if (alive) setRelLabels(out);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, subFields, relCfgByField]);

  // ค่าที่จะแสดงในเซลล์ — ถ้าเป็นฟิลด์เชื่อม แปลงเป็นชื่อ ไม่งั้นแสดงค่าปกติ
  const cellValue = (r: Record<string, unknown>, f: string): string | null => {
    if (relCfgByField[f]) {
      const denorm = readRelationLabel(r, f);
      if (denorm) return denorm;
      const id = r[f] != null ? String(r[f]) : "";
      const name = id ? relLabels[f]?.get(id) : undefined;
      return name ?? (id ? fmtVal(id) : null);
    }
    return fmtVal(r[f]);
  };

  // บันทึกคอลัมน์ที่เลือก → ทะเบียน field กลาง (ทุกคนเห็นเหมือนกัน)
  const saveColumns = async (next: string[]) => {
    if (!fieldId) { alert(tr("บันทึกไม่ได้ — ไม่พบรหัส field", "Can't save — field ID not found")); return; }
    try {
      const res = await apiFetch(`/api/admin/field-registry-v2/${fieldId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ relation_config: { ...config, list_sub_fields: next } }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { alert(tr("บันทึกคอลัมน์ไม่สำเร็จ: ", "Saving columns failed: ") + (j.error ?? `HTTP ${res.status}`)); return; }
      setSubFields(next);   // อัปเดตคอลัมน์ใน inline ทันที (ไม่ reload → ไม่ปิด drawer)
      setPickerOpen(false);
    } catch (e) {
      alert(tr("บันทึกคอลัมน์ไม่สำเร็จ: ", "Saving columns failed: ") + (e instanceof Error ? e.message : "network error"));
    }
  };

  const loadMore = async () => {
    setLoadingMore(true);
    try { const { data } = await fetchPage(rows.length); setRows((p) => [...p, ...data]); }
    catch { /* ignore */ } finally { setLoadingMore(false); }
  };

  // ปุ่มตั้งค่าคอลัมน์ (เฉพาะคนมีสิทธิ์ + เป็น field จริง)
  const gearBtn = canConfig ? (
    <button type="button" onClick={() => setPickerOpen(true)} title={t("เลือกคอลัมน์ที่จะแสดง", "Choose columns to show")}
      className="flex-shrink-0 w-6 h-6 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 inline-flex items-center justify-center text-xs">⚙</button>
  ) : null;
  const pickerModal = pickerOpen ? (
    <O2MColumnPicker allFields={allFields} titleField={titleField} imageField={imageField}
      current={subFields} onSave={saveColumns} onClose={() => setPickerOpen(false)} />
  ) : null;

  // ปุ่มเพิ่มรายการลูก (สร้าง record ใหม่ในตารางลูก โดยผูก FK กลับมาหา record นี้ให้อัตโนมัติ)
  const [creating, setCreating] = useState(false);
  const canAdd = canEditRows && !!recordId && !!fk && !!moduleKey;
  // inline add-row: พิมพ์ในแถวว่างท้ายตารางแล้วสร้างลูกได้เลย (ไม่ต้องเปิด popup)
  const [newRow, setNewRow] = useState<Record<string, string>>({});
  const [newImg, setNewImg] = useState<string | null>(null);   // รูปปกของแถวที่กำลังเพิ่ม (r2 key)
  const [adding, setAdding] = useState(false);
  // 🔤 รหัส SKU ใหม่: เช็กซ้ำสด (ไม่สนตัวพิมพ์) + เตือนพิมพ์เล็ก (ของกลาง lib/code-rules)
  const codeRuleOn = titleField === "code" && (CODE_RULE_TABLES as readonly string[]).includes(entityType);
  const newCodeCheck = useCodeCheck(
    codeRuleOn ? `/api/master-v2/${moduleKey}/check-code${parentCode ? `?family=${encodeURIComponent(parentCode)}` : ""}` : null,
    newRow[titleField] ?? "", null, codeRuleOn);

  // ↪ รหัสที่พิมพ์ซ้ำกับ SKU ที่ผูกอยู่ใต้แม่ตัวอื่น → ปุ่ม "ย้ายมาไว้ใบนี้" (ย้ายตัวเดิม ไม่สร้างใหม่ · ราคา/สต็อก/เอกสารตามมา)
  //   หน้ายืนยัน + ชวนย้ายรหัสตระกูลเดียวกันใต้แม่ตัวเดิม + เปิดตัวที่ปิดใช้งานกลับ + ปุ่มย้อนกลับ 10 วิ (เจ้าของเลือก 2026-12-18)
  const [moveDlg, setMoveDlg] = useState<{ dup: CodeDup; picked: Set<string> } | null>(null);
  const [moving, setMoving] = useState(false);
  const canMoveHere = (d: CodeDup | null): d is CodeDup =>
    !!d && canAdd && fk === "parent_sku_id" && matchValue != null && matchValue !== "" && !!d.parent_id && String(d.parent_id) !== String(matchValue);
  const openMoveDlg = (d: CodeDup) => setMoveDlg({
    dup: d, picked: new Set((d.siblings ?? []).filter((s) => s.is_active).map((s) => s.id)),   // ตัวที่ใช้งานอยู่ติ๊กไว้ก่อน · ตัวที่ปิดไว้ให้ติ๊กเอง
  });
  const doMoveHere = async () => {
    if (!moveDlg || matchValue == null || !fk) return;
    const { dup, picked } = moveDlg;
    const oldParent = dup.parent_id ?? null;
    const sibs = (dup.siblings ?? []).filter((s) => picked.has(s.id) && !s.taken);
    const edits = [
      { id: dup.id, changes: { [fk]: matchValue } as Record<string, unknown> },
      ...sibs.map((s) => ({ id: s.id, changes: { [fk]: matchValue, ...(s.is_active ? {} : { is_active: true }) } as Record<string, unknown> })),
    ];
    const undoEdits = [
      { id: dup.id, changes: { [fk]: oldParent } as Record<string, unknown> },
      ...sibs.map((s) => ({ id: s.id, changes: { [fk]: oldParent, ...(s.is_active ? {} : { is_active: false }) } as Record<string, unknown> })),
    ];
    const codes = [dup.code, ...sibs.map((s) => s.code)];
    setMoving(true);
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { toast.error(tr("ย้ายไม่สำเร็จ: ", "Move failed: ") + (j.error ?? `HTTP ${res.status}`)); return; }
      setMoveDlg(null); setNewRow({}); setNewImg(null); load();
      const here = parentCode || tr("ใบนี้", "this record");
      toast.undo(tr(`ย้าย ${codes.join(", ")} มาไว้ใต้ ${here} แล้ว`, `Moved ${codes.join(", ")} under ${here}`), async () => {
        const r = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: undoEdits }),
        }).catch(() => null);
        const jj = r ? await r.json().catch(() => ({})) : {};
        if (!r?.ok || jj.error) { toast.error(tr("ย้อนกลับไม่สำเร็จ: ", "Undo failed: ") + (jj.error ?? "network")); return; }
        toast.success(tr(`ย้ายกลับไปใต้ ${dup.parent_code ?? "แม่เดิม"} แล้ว`, `Moved back under ${dup.parent_code ?? "the old parent"}`)); load();
      }, { label: tr("ย้อนกลับ", "Undo"), ms: 10000 });
    } catch (e) { toast.error(tr("ย้ายไม่สำเร็จ: ", "Move failed: ") + (e instanceof Error ? e.message : "network")); }
    finally { setMoving(false); }
  };
  const moveDialog = moveDlg ? (
    <ConfirmDialog open onClose={() => { if (!moving) setMoveDlg(null); }} onConfirm={doMoveHere} loading={moving}
      title={t(`ย้าย SKU มาไว้ใต้ ${parentCode || "ใบนี้"}?`, `Move SKU under ${parentCode || "this record"}?`)}
      confirmText={t("ย้ายมา", "Move here")}
      message={
        <div className="space-y-2">
          <p>{t("ราคา สต็อก รูป และเอกสารเดิมตามมาด้วยทั้งหมด (เป็นตัวเดิม แค่เปลี่ยนแม่)", "Price, stock, images and past documents come along (same SKU, only the parent changes)")}</p>
          <label className="flex items-center gap-2 text-slate-800">
            <input type="checkbox" checked disabled />
            <span className="font-mono">{moveDlg.dup.code}</span>
            {moveDlg.dup.parent_code && <span className="text-xs text-slate-400">{t(`จาก ${moveDlg.dup.parent_code}`, `from ${moveDlg.dup.parent_code}`)}</span>}
          </label>
          {(moveDlg.dup.siblings ?? []).length > 0 && (
            <div>
              <p className="text-xs text-slate-500">{t(`รหัสตระกูล ${parentCode} ที่อยู่ใต้ ${moveDlg.dup.parent_code ?? "แม่เดิม"} เหมือนกัน — ย้ายมาด้วยไหม?`, `Other ${parentCode} codes under ${moveDlg.dup.parent_code ?? "the old parent"} — move them too?`)}</p>
              {(moveDlg.dup.siblings ?? []).map((s) => (
                <label key={s.id} className={`flex items-center gap-2 py-0.5 ${s.taken ? "text-slate-400" : "text-slate-800"}`}>
                  <input type="checkbox" disabled={s.taken || moving} checked={!s.taken && moveDlg.picked.has(s.id)}
                    onChange={() => setMoveDlg((p) => { if (!p) return p; const n = new Set(p.picked); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return { ...p, picked: n }; })} />
                  <span className="font-mono">{s.code}</span>
                  {!s.is_active && (
                    <span className="text-xs text-amber-600">
                      {s.taken ? t("(ปิดใช้งาน · มีตัวที่ใช้รหัสนี้อยู่แล้ว ย้ายไม่ได้)", "(inactive · code already in use, can't move)") : t("(ปิดใช้งาน · ย้ายแล้วเปิดใช้งานให้)", "(inactive · will be re-activated)")}
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
        </div>
      } />
  ) : null;

  // ไล่เลข code อัตโนมัติ = {parentCode}-{NN} (หาเลขถัดไปจากลูกที่มีอยู่ของ parent นี้)
  const genNextCode = async () => {
    if (!parentCode || matchValue == null || !fk) return;
    try {
      const flt = encodeURIComponent(JSON.stringify({ [fk]: matchCond }));
      const j = await apiFetch(`/api/master-v2/${moduleKey}?limit=500&offset=0&filters=${flt}`).then((r) => r.json());
      const childRows = (j.data ?? j.rows ?? []) as Record<string, unknown>[];
      const esc = parentCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`^${esc}-(\\d+)$`, "i");   // ไม่สนตัวพิมพ์ — ลูกที่พิมพ์เล็กไว้ก็นับเลขต่อ (DB ถือว่ารหัสซ้ำแบบไม่สนตัวพิมพ์)
      let max = 0, width = 2;
      childRows.forEach((r) => {
        const m = re.exec(String(r[titleField] ?? ""));
        if (m) { const n = parseInt(m[1], 10); if (n > max) max = n; width = Math.max(width, m[1].length); }
      });
      // คัดลอกราคาจาก "ตัวล่าสุด" มาให้ด้วย (พิมพ์ทับได้) — ตัวใหม่ในตระกูลเดียวกันมักราคาเท่ากัน
      const priceCopy: Record<string, string> = {};
      const latest = childRows
        .filter((r) => re.test(String(r[titleField] ?? "")))
        .sort((a, b) => String(b[titleField] ?? "").localeCompare(String(a[titleField] ?? "")))[0];
      if (latest) {
        for (const f of ["list_price", "fake_price"]) {
          if (!subFields.includes(f) || !isEditableCol(f)) continue;
          const v = latest[f];
          if (v != null && v !== "" && Number(v) > 0) priceCopy[f] = String(v);
        }
      }
      setNewRow((p) => ({ ...p, ...priceCopy, [titleField]: `${parentCode}-${String(max + 1).padStart(width, "0")}` }));
    } catch { setNewRow((p) => ({ ...p, [titleField]: `${parentCode}-01` })); }
  };

  const submitNewRow = async () => {
    const code = (newRow[titleField] ?? "").trim();
    if (!code || matchValue == null || !fk) return;
    if (newCodeCheck.duplicate) { toast.error(tr(`รหัส ${code} ซ้ำกับ ${newCodeCheck.duplicate.code} ที่มีอยู่แล้ว — เปลี่ยนรหัสก่อน`, `Code ${code} duplicates existing ${newCodeCheck.duplicate.code} — change the code first`)); return; }
    setAdding(true);
    try {
      const body: Record<string, unknown> = { [fk]: matchValue, [titleField]: code, is_active: true };
      if (imageField && newImg) body[imageField] = newImg;
      subFields.forEach((f) => {
        if (!isEditableCol(f)) return;
        const raw = newRow[f];
        if (raw != null && raw !== "") body[f] = parseByType(f, raw);
      });
      const res = await apiFetch(`/api/master-v2/${moduleKey}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { alert(tr("เพิ่มไม่สำเร็จ: ", "Add failed: ") + (j.error ?? `HTTP ${res.status}`)); return; }
      setNewRow({});
      setNewImg(null);
      load();
    } catch (e) { alert(tr("เพิ่มไม่สำเร็จ: ", "Add failed: ") + (e instanceof Error ? e.message : "network")); }
    finally { setAdding(false); }
  };
  const addBtn = canAdd ? (
    <button type="button" onClick={() => setCreating(true)} title={t("เพิ่มแบบกรอกครบทุกช่อง (popup)", "Add with all fields (popup)")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-blue-200 text-blue-600 hover:bg-blue-50 inline-flex items-center gap-1">{t("+ เพิ่มแบบเต็ม", "+ Add (full form)")}</button>
  ) : null;
  const createModal = creating ? (
    <MasterRecordDrawer moduleKey={moduleKey} recordId={null}
      createDefaults={{ [fk]: matchValue, is_active: true }}
      createTitle={title ? t(`เพิ่ม ${title}`, `Add ${title}`) : t("เพิ่มรายการใหม่", "Add new item")}
      onChanged={load} onClose={() => setCreating(false)} />
  ) : null;

  // ➕ เพิ่มหลายรหัสในครั้งเดียว (ช่วงเลข / วางรายชื่อสี · เจ้าของเลือก 2026-12-14) — เฉพาะตารางที่มีกฎรหัส + รู้รหัสแม่
  const [bulkAdd, setBulkAdd] = useState<Record<string, unknown>[] | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const bulkAddBtn = (canAdd && codeRuleOn && !!parentCode && matchValue != null && matchValue !== "") ? (
    <button type="button" disabled={bulkLoading}
      onClick={async () => { setBulkLoading(true); try { const all = await fetchAllRows(); setBulkAdd(all.length ? all : rows); } finally { setBulkLoading(false); } }}
      title={t("เพิ่มหลายรหัสในครั้งเดียว — ใส่ช่วงเลข หรือวางรายชื่อสีหลายบรรทัด", "Add several codes at once — a number range or a pasted list of color names")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-blue-200 text-blue-600 hover:bg-blue-50 inline-flex items-center gap-1 disabled:opacity-50">
      <Icon name="number" size={12} />{bulkLoading ? t("กำลังโหลด…", "Loading…") : t("เพิ่มหลายรหัส", "Add many")}
    </button>
  ) : null;
  const bulkAddModal = bulkAdd && parentCode ? (
    <ChildBulkAddModal moduleKey={moduleKey} fk={fk} matchValue={matchValue as string | number} titleField={titleField}
      parentCode={parentCode} existing={bulkAdd} onClose={() => setBulkAdd(null)}
      onDone={(ids, skip) => {
        setBulkAdd(null); load();
        if (!ids.length) { toast.error(tr("ไม่ได้สร้าง (รหัสซ้ำ/ผิดพลาด)", "Nothing created (duplicate code/error)")); return; }
        toast.undo(tr(`สร้าง ${ids.length} รหัสแล้ว${skip ? ` · ข้าม ${skip}` : ""}`, `Created ${ids.length} codes${skip ? ` · skipped ${skip}` : ""}`), async () => {
          let ok = 0;   // ย้อนกลับ = ย้ายลงถังขยะ (ลบแบบเก็บไว้ก่อน · กู้ได้)
          for (const id of ids) { const r = await apiFetch(`/api/master-v2/${moduleKey}/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null); if (r?.ok) ok++; }
          toast.success(tr(`ย้ายลงถังขยะแล้ว ${ok} รหัส`, `Moved ${ok} codes to trash`)); load();
        }, { label: tr("ย้อนกลับ", "Undo"), ms: 10000 });
      }} />
  ) : null;

  // เลือก "ที่มีอยู่แล้ว" มาผูกเป็นลูก (ตั้งค่า FK ให้ชี้มาหาใบนี้) — ของกลาง ใช้ได้ทุก one2many
  const [attaching, setAttaching] = useState(false);
  const attachBtn = (canAdd && matchValue != null && matchValue !== "") ? (
    <button type="button" onClick={() => setAttaching(true)} title={t("เลือกรายการที่มีอยู่แล้วมาผูกเป็นลูก", "Pick existing items and link them as children")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-emerald-200 text-emerald-600 hover:bg-emerald-50 inline-flex items-center gap-1">{t("+ เลือกที่มีอยู่", "+ Pick existing")}</button>
  ) : null;
  const attachModal = attaching ? (
    <O2MAttachPicker moduleKey={moduleKey} fk={fk} matchValue={matchValue as string | number}
      titleField={titleField} imageField={imageField} labels={labels} alreadyIds={new Set(rows.map((r) => String(r.id)))}
      title={title} onAttached={load} onClose={() => setAttaching(false)} />
  ) : null;

  // ปุ่มแปลชื่อสี — โผล่เฉพาะตารางลูกที่มีทั้งช่องไทยและอังกฤษ (SKU ลูก) และแก้ได้
  const colorPair = canAdd && rows.some((r) => "color" in r) && rows.some((r) => "color_th" in r);
  const colorBtn = colorPair ? (
    <div className="flex-shrink-0 inline-flex rounded-md border border-violet-200 overflow-hidden">
      <button type="button" disabled={translateLoading}
        onClick={async () => {
          setTranslateLoading(true);   // ต้องแปล "ทุกแถว" ไม่ใช่แค่ 20 แถวที่โชว์อยู่
          try { const all = await fetchAllRows(); if (!colorDict) await loadDict(); setTranslateOpen(all.length ? all : rows); }
          finally { setTranslateLoading(false); }
        }}
        title={t("แปลชื่อสีไทย ↔ อังกฤษ — เลือกใช้พจนานุกรม (ฟรี) หรือ AI รุ่นถูก ดูผลก่อนกดใช้", "Translate color names Thai ↔ English — use the dictionary (free) or low-cost AI, check before applying")}
        className="h-6 px-1.5 text-[11px] font-medium text-violet-700 bg-violet-50 hover:bg-violet-100 inline-flex items-center gap-1 disabled:opacity-50">
        <Icon name="web" size={12} />{translateLoading ? t("กำลังโหลด…", "Loading…") : t("แปลสี", "Translate colors")}
      </button>
      <button type="button" onClick={() => { setDictOpen(true); if (!colorDict) void loadDict(); }}
        title={t("ตั้งค่าคำแปลสี — กำหนดเองว่าคำไหนแปลเป็นอะไร (ใช้ก่อน AI)", "Color translation settings — set which word translates to what (used before AI)")}
        className="h-6 px-1.5 text-[11px] text-violet-500 border-l border-violet-200 hover:bg-violet-50">⚙</button>
    </div>
  ) : null;

  // ⚠ ชื่อสีซ้ำในรุ่นเดียวกัน (เจ้าของเลือกแบบ A 2026-12-14) — แค่เตือน ไม่บล็อกการบันทึก
  //    ตัวหนังสือช่องที่ซ้ำเป็นสีส้ม + แถบสรุปบรรทัดเดียวบนหัวตาราง (ไม่มีคำว่า "ซ้ำ" ในช่อง)
  //    Color Platform [TH]/[EN] ระบบประกอบจาก ชื่อสี + เลขท้ายรหัส → ไม่ซ้ำเอง จึงส้มตามช่องต้นทาง
  //    ไซซ์ของสีเดียวกัน (01, 01L, 01M, 01S) ชื่อต้องเหมือนกันอยู่แล้ว = ไม่นับซ้ำ (เจ้าของสั่ง 2027-01-01) · ซ้ำ = คนละรหัสสีแต่ชื่อเดียวกัน
  const DUP_SRC: Record<string, string> = { color_th: "color_th", color: "color", color_platform_th: "color_th", color_platform_en: "color" };
  const dupInfo = useMemo(() => {
    const byField: Record<string, Map<string, Record<string, unknown>[]>> = {};
    const hasColorCols = rows.some((r) => "color" in r) && rows.some((r) => "color_th" in r);   // ทุกคนเห็นเตือน (ไม่ต้องมีสิทธิ์แก้)
    if (!hasColorCols) return { on: false, isDup: () => false, groups: [] as { key: string; field: string; label: string; rows: Record<string, unknown>[] }[] };
    for (const f of ["color_th", "color"]) {
      const m = new Map<string, Record<string, unknown>[]>();
      for (const r of rows) {
        const v = String(r[f] ?? "").trim().toLowerCase();
        if (!v) continue;
        const arr = m.get(v); if (arr) arr.push(r); else m.set(v, [r]);
      }
      byField[f] = m;
    }
    const colorsOf = (rs: Record<string, unknown>[]) => new Set(rs.map((r) => colorCodeOf(String(r[titleField] ?? r.id)))).size;
    const dupKeys = new Set<string>();
    const groups: { key: string; field: string; label: string; rows: Record<string, unknown>[] }[] = [];
    for (const f of ["color_th", "color"]) {
      byField[f].forEach((rs, k) => {
        if (colorsOf(rs) < 2) return;
        dupKeys.add(`${f}:${k}`);
        const label = String(rs[0][f] ?? "").trim();
        // ชื่อไทยกับอังกฤษซ้ำชุดเดียวกัน = รวมเป็นป้ายเดียว
        const same = groups.find((g) => g.field !== f && g.rows.length === rs.length && g.rows.every((r, i) => r === rs[i]));
        if (same) { if (label.toLowerCase() !== same.label.toLowerCase()) same.label += ` / ${label}`; return; }
        groups.push({ key: `${f}:${k}`, field: f, label, rows: rs });
      });
    }
    const isDup = (r: Record<string, unknown>, field: string) => {
      const src = DUP_SRC[field]; if (!src) return false;
      const v = String(r[src] ?? "").trim().toLowerCase();
      return !!v && dupKeys.has(`${src}:${v}`);
    };
    return { on: true, isDup, groups };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());
  const jumpToDup = (rs: Record<string, unknown>[]) => {
    const ids = new Set(rs.map((r) => String(r.id)));
    setFlashIds(ids);
    const first = typeof document !== "undefined" ? document.querySelector(`[data-o2m-row="${CSS.escape(String(rs[0].id))}"]`) : null;
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => setFlashIds(new Set()), 2000);
  };
  const shortCode = (r: Record<string, unknown>) => {
    const c = String(r[titleField] ?? "");
    return parentCode && c.toUpperCase().startsWith(parentCode.toUpperCase()) ? c.slice(parentCode.length) : c;
  };
  // ⚠ ป้ายเตือนเหนือตาราง SKU ลูก (เจ้าของเลือก 2026-12-14) — ชื่อสีซ้ำ · รูปแบบพิมพ์ไม่เหมือนกัน · ชื่อสียาวเกินร้าน · สัญลักษณ์ที่ร้านไม่รับ
  //    เตือนอย่างเดียว ไม่บล็อก · "เช็กแล้ว ปิดเตือน" จำไว้กับรุ่นนี้ (ui_config) · ชื่อเปลี่ยน = ลายเซ็นเปลี่ยน = เตือนเด้งกลับเอง
  const { rules: textRules } = useTextRules();
  const colorWarnOn = dupInfo.on;
  const dismissKey = colorWarnOn && matchValue != null && matchValue !== "" ? `o2m_warn_dismiss:${moduleKey}:${matchValue}` : "";
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [showDismissed, setShowDismissed] = useState(false);
  useEffect(() => {
    if (!dismissKey) return;
    let off = false;
    apiFetch(`/api/ui-config?key=${encodeURIComponent(dismissKey)}`).then((r) => r.json())
      .then((j) => { if (!off) setDismissed(Array.isArray(j?.value?.sigs) ? (j.value.sigs as unknown[]).map(String).slice(0, 300) : []); }).catch(() => {});
    return () => { off = true; };
  }, [dismissKey]);
  const saveDismissed = async (next: string[]) => {
    const before = dismissed;
    setDismissed(next);
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: dismissKey, value: { sigs: next } }) }).catch(() => null);
    if (!r?.ok) { setDismissed(before); toast.error(tr("บันทึกการปิดเตือนไม่สำเร็จ", "Couldn't save")); return false; }
    return true;
  };
  type Warn = { sig: string; tone: "red" | "amber"; icon: string; title: string; chips: { label: string; rows: Record<string, unknown>[] }[]; fix?: { id: string; changes: Record<string, string> }[];
    /** ชื่อสีลงร้านยาวเกิน → ปุ่ม "ย่อชื่อ" (แก้ช่องต้นทาง color_th / color · ส่วนท้ายรหัสต่อเอง) */
    shorten?: { field: "color_th" | "color"; lang: "th" | "en"; rows: { id: string; label: string; name: string; suffix: string }[] } };
  const sigOf = (kind: string, rs: Record<string, unknown>[], extra = "") => `${kind}:${extra}:${rs.map((r) => `${r.id}=${String(r.color_th ?? "")}|${String(r.color ?? "")}`).sort().join(",")}`;
  const warns = useMemo<Warn[]>(() => {
    if (!colorWarnOn) return [];
    const out: Warn[] = [];
    // 1) ชื่อสีซ้ำ
    for (const g of dupInfo.groups) out.push({ sig: sigOf("dup", g.rows, g.key), tone: "amber", icon: "warning",
      title: tr("ชื่อสีซ้ำ", "Duplicate colour name"), chips: [{ label: `${g.label} · ${[...new Set(g.rows.map((r) => shortCode({ [titleField]: colorCodeOf(String(r[titleField] ?? "")) })))].join(", ")}`, rows: g.rows }] });
    // 2) รูปแบบพิมพ์: เว้นวรรครอบ + / , & ไม่เหมือนกัน · เว้นวรรคซ้อน/หน้า-ท้าย · ตัวพิมพ์เล็กใหญ่ต่างกันในคำเดียวกัน
    for (const f of ["color_th", "color"]) {
      const vals = rows.map((r) => ({ r, v: String(r[f] ?? "") })).filter((x) => x.v.trim());
      const fixes = new Map<string, string>();
      const styleRows: Record<string, unknown>[] = [];
      for (const sep of ["+", "/", ",", "&"]) {
        const has = vals.filter((x) => x.v.includes(sep));
        if (has.length < 2) continue;
        const spaced = (v: string) => (sep === "," ? new RegExp(`,\\s`).test(v) : new RegExp(`\\s\\${sep}\\s`).test(v));
        const nSpaced = has.filter((x) => spaced(x.v)).length;
        if (nSpaced === 0 || nSpaced === has.length) continue;
        const wantSpaced = nSpaced * 2 > has.length;   // แบบที่เจอบ่อยสุด (เสมอ = ไม่เว้น)
        for (const x of has) {
          if (spaced(x.v) === wantSpaced) continue;
          const cur = fixes.get(String(x.r.id)) ?? x.v;
          const parts = cur.split(sep).map((p) => p.trim());
          fixes.set(String(x.r.id), parts.join(wantSpaced ? (sep === "," ? ", " : ` ${sep} `) : sep));
          if (!styleRows.includes(x.r)) styleRows.push(x.r);
        }
      }
      for (const x of vals) {
        const cur = fixes.get(String(x.r.id)) ?? x.v;
        const clean = cur.replace(/\s{2,}/g, " ").trim();
        if (clean !== cur) { fixes.set(String(x.r.id), clean); if (!styleRows.includes(x.r)) styleRows.push(x.r); }
      }
      if (f === "color") {
        const byLower = new Map<string, { r: Record<string, unknown>; v: string }[]>();
        for (const x of vals) { const k = x.v.trim().toLowerCase(); const a = byLower.get(k); if (a) a.push(x); else byLower.set(k, [x]); }
        byLower.forEach((list) => {
          const forms = new Map<string, number>(); list.forEach((x) => forms.set(x.v.trim(), (forms.get(x.v.trim()) ?? 0) + 1));
          if (forms.size < 2) return;
          const main = [...forms.entries()].sort((a, b) => b[1] - a[1])[0][0];
          for (const x of list) if (x.v.trim() !== main) { fixes.set(String(x.r.id), main); if (!styleRows.includes(x.r)) styleRows.push(x.r); }
        });
      }
      if (styleRows.length) out.push({ sig: sigOf(`fmt-${f}`, styleRows), tone: "amber", icon: "edit",
        title: f === "color_th" ? tr("Color Th พิมพ์คนละแบบ (เว้นวรรค/ตัวพิมพ์)", "Color Th typed in different styles (spacing/case)") : tr("Color พิมพ์คนละแบบ (เว้นวรรค/ตัวพิมพ์)", "Color typed in different styles (spacing/case)"),
        chips: [{ label: styleRows.map(shortCode).join(", "), rows: styleRows }],
        fix: [...fixes.entries()].map(([id, v]) => ({ id, changes: { [f]: v } })) });
    }
    // 3) ชื่อสีลงร้าน (Color Platform TH/EN) ยาวเกิน/มีสัญลักษณ์ที่ร้านไม่รับ — แยกตามร้าน
    const overBy = new Map<string, Record<string, unknown>[]>();
    const overField = new Map<string, "color_platform_th" | "color_platform_en">();
    const symBy = new Map<string, Record<string, unknown>[]>();
    for (const r of rows) {
      for (const [f, lang] of [["color_platform_th", "th"], ["color_platform_en", "en"]] as const) {
        const v = String(r[f] ?? "").trim(); if (!v) continue;
        for (const i of checkShopText(v, textRules, "option", lang)) {
          if (i.over > 0) { const k = `${i.label} (${i.limit})${lang === "en" ? " EN" : ""}`; const a = overBy.get(k) ?? []; if (!a.includes(r)) a.push(r); overBy.set(k, a); overField.set(k, f); }
          if (i.bad.length) { const k = `${i.label}: ${i.bad.join(" ")}`; const a = symBy.get(k) ?? []; if (!a.includes(r)) a.push(r); symBy.set(k, a); }
        }
      }
    }
    overBy.forEach((rs, k) => {
      // ชื่อลงร้าน = ช่องต้นทาง + ส่วนท้ายที่ระบบต่อเอง (คอลัมน์คำนวณในฐานข้อมูล) → ย่อที่ช่องต้นทาง
      const pf = overField.get(k) ?? "color_platform_th";
      const src = pf === "color_platform_en" ? "color" : "color_th";
      const sh = rs.map((r) => { const name = String(r[src] ?? "").trim(); const full = String(r[pf] ?? "").trim(); return { id: String(r.id), label: shortCode(r), name, suffix: full.startsWith(name) ? full.slice(name.length) : "" }; }).filter((x) => x.name);
      out.push({ sig: sigOf("len", rs, k), tone: "red", icon: "warning",
        title: tr(`ชื่อสียาวเกิน ${k} ${rs.length} แถว`, `Colour name too long for ${k}: ${rs.length} row${rs.length > 1 ? "s" : ""}`), chips: [{ label: rs.map(shortCode).join(", "), rows: rs }],
        ...(sh.length ? { shorten: { field: src, lang: pf === "color_platform_en" ? "en" : "th", rows: sh } } : {}) });
    });
    symBy.forEach((rs, k) => out.push({ sig: sigOf("sym", rs, k), tone: "amber", icon: "warning",
      title: tr(`สัญลักษณ์ที่ร้านไม่รับ — ${k}`, `Symbols a shop doesn't accept — ${k}`), chips: [{ label: rs.map(shortCode).join(", "), rows: rs }] }));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorWarnOn, dupInfo, rows, textRules]);
  const liveWarns = warns.filter((w) => !dismissed.includes(w.sig));
  const hiddenWarns = warns.filter((w) => dismissed.includes(w.sig));
  const dismissedDupRows = new Set(hiddenWarns.filter((w) => w.sig.startsWith("dup:")).flatMap((w) => w.chips.flatMap((c) => c.rows.map((r) => String(r.id)))));
  // ตัวนับใต้ชื่อสีลงร้าน: ตามร้านที่เพดานต่ำสุดที่ล้น (ไม่ล้น = ร้านเพดานต่ำสุด) · ส่วนที่ล้นระบายแดง
  const platformColorCell = (r: Record<string, unknown>, f: string, shown: ReactNode): ReactNode => {
    if (f !== "color_platform_th" && f !== "color_platform_en") return shown;
    const v = String(r[f] ?? "").trim(); if (!v) return shown;
    const iss = checkShopText(v, textRules, "option", f === "color_platform_en" ? "en" : "th").filter((i) => i.limit > 0);
    if (!iss.length) return shown;
    const tight = tightestOver(iss) ?? [...iss].sort((a, b) => a.limit - b.limit)[0];
    const [fit, rest] = splitAtLimit(tight.code, v, tight.over > 0 ? tight.limit : 0);
    return (
      <span className="inline-flex flex-col items-end leading-tight" title={iss.map((i) => `${i.label} ${i.len}/${i.limit}`).join(" · ")}>
        <span>{fit}{rest && <span className="bg-rose-100 text-rose-700 rounded">{rest}</span>}</span>
        {/* ตัวนับแยกต่อร้าน (เจ้าของเลือก 2026-12-14 ข้อ 1) — แต่ละร้านนับแบบของตัวเอง (Shopee ไม่นับสระบน/ล่าง·วรรณยุกต์ · Lazada นับทุกตัว) */}
        {/* ปกติซ่อน (ชี้ที่ชื่อดูตัวเลขทุกร้าน) · โชว์เฉพาะร้านที่เกินเพดาน สีแดง (เจ้าของเลือก 2026-12-14 รอบ 2) */}
        {iss.some((i) => i.over > 0) && (
          <span className="flex flex-wrap justify-end gap-x-1.5 text-[10px]">
            {iss.filter((i) => i.over > 0).map((i) => <span key={i.code} className="text-rose-600 font-medium">{tr(`${i.label} เกิน ${i.over}`, `${i.label} ${i.over} over`)} ({i.len}/{i.limit})</span>)}
          </span>
        )}
      </span>
    );
  };
  const [fixWarn, setFixWarn] = useState<Warn | null>(null);
  const [fixing, setFixing] = useState(false);
  const applyFix = async (w: Warn) => {
    if (!w.fix?.length) return;
    const before = w.fix.map((e) => ({ id: e.id, changes: Object.fromEntries(Object.keys(e.changes).map((k) => [k, String(rows.find((r) => String(r.id) === e.id)?.[k] ?? "")])) }));
    setFixing(true);
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: w.fix }) });
      if (!res.ok) throw new Error(String(res.status));
      setFixWarn(null); load();
      toast.undo(tr(`จัดรูปแบบแล้ว ${w.fix.length} แถว`, `Tidied ${w.fix.length} row${w.fix.length > 1 ? "s" : ""}`), async () => {
        await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: before }) });
        load();
      });
    } catch { toast.error(tr("จัดรูปแบบไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't tidy the names. Try again.")); }
    finally { setFixing(false); }
  };
  const [shortenWarn, setShortenWarn] = useState<Warn | null>(null);
  const applyShorten = async (w: Warn, edits: { id: string; name: string }[]): Promise<boolean> => {
    const sh = w.shorten; if (!sh || !edits.length) return false;
    const fix = edits.map((e) => ({ id: e.id, changes: { [sh.field]: e.name } }));
    const before = edits.map((e) => ({ id: e.id, changes: { [sh.field]: String(rows.find((r) => String(r.id) === e.id)?.[sh.field] ?? "") } }));
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: fix }) });
      if (!res.ok) throw new Error(String(res.status));
      load();
      toast.undo(tr(`ย่อชื่อสีแล้ว ${fix.length} แถว`, `Shortened ${fix.length} colour name${fix.length > 1 ? "s" : ""}`), async () => {
        await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edits: before }) });
        load();
      });
      return true;
    } catch { toast.error(tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save. Try again.")); return false; }
  };
  const dismissOne = async (w: Warn) => {
    if (await saveDismissed([...dismissed, w.sig])) toast.undo(tr("ปิดเตือนแล้ว", "Warning dismissed"), () => { void saveDismissed(dismissed.filter((s) => s !== w.sig)); });
  };
  const dupBar = warns.length > 0 ? (
    <div className="mb-1.5 space-y-1">
      {liveWarns.map((w) => (
        <div key={w.sig} className={`rounded-lg border px-2.5 py-1.5 text-[12px] flex flex-wrap items-center gap-1.5 ${w.tone === "red" ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
          <Icon name={w.icon} size={13} />
          <span className="font-medium">{w.title}</span>
          {w.chips.map((c, i) => (
            <button key={i} type="button" onClick={() => jumpToDup(c.rows)} title={t("กดเพื่อเลื่อนไปแถวนั้น", "Click to jump to those rows")}
              className={`h-6 px-2 rounded-md border bg-white text-[11px] ${w.tone === "red" ? "border-rose-300 hover:bg-rose-100" : "border-amber-300 hover:bg-amber-100"}`}>{c.label}</button>
          ))}
          <span className="flex-1" />
          {w.shorten && canAdd && (
            <button type="button" onClick={() => setShortenWarn(w)} className="h-6 px-2 rounded-md border border-rose-300 bg-white text-[11px] hover:bg-rose-100 inline-flex items-center gap-1">
              <Icon name="edit" size={11} />{t("ย่อชื่อ", "Shorten")}
            </button>
          )}
          {w.fix && w.fix.length > 0 && canAdd && (
            <button type="button" onClick={() => setFixWarn(w)} className="h-6 px-2 rounded-md border border-amber-300 bg-white text-[11px] hover:bg-amber-100 inline-flex items-center gap-1">
              <Icon name="edit" size={11} />{t("จัดให้เหมือนกัน", "Make them match")}
            </button>
          )}
          {canAdd && (
            <button type="button" onClick={() => void dismissOne(w)} className="h-6 px-2 rounded-md text-[11px] hover:bg-white/70 inline-flex items-center gap-1">
              <Icon name="check" size={11} />{t("เช็กแล้ว ปิดเตือน", "Checked, dismiss")}
            </button>
          )}
        </div>
      ))}
      {hiddenWarns.length > 0 && (
        <div className="text-[11px] text-slate-400">
          <button type="button" onClick={() => setShowDismissed((v) => !v)} className="hover:text-slate-600 underline-offset-2 hover:underline">
            {t(`ปิดเตือนไว้ ${hiddenWarns.length} เรื่อง`, `${hiddenWarns.length} dismissed warning${hiddenWarns.length > 1 ? "s" : ""}`)}
          </button>
          {showDismissed && (
            <div className="mt-1 flex flex-wrap gap-1">
              {hiddenWarns.map((w) => (
                <span key={w.sig} className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-slate-200 bg-white text-slate-500">
                  {w.title}
                  {canAdd && <button type="button" onClick={() => void saveDismissed(dismissed.filter((s) => s !== w.sig))} className="text-indigo-600 hover:underline">{t("เปิดเตือนกลับ", "Show again")}</button>}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  ) : null;
  const shortenModal = shortenWarn?.shorten && (
    <ShortenNamesModal rows={shortenWarn.shorten.rows} lang={shortenWarn.shorten.lang}
      onApply={(edits) => applyShorten(shortenWarn, edits)} onClose={() => setShortenWarn(null)} />
  );
  const fixModal = fixWarn && (
    <ERPModal open onClose={() => setFixWarn(null)} size="md" title={t("จัดรูปแบบชื่อสีให้เหมือนกัน", "Make colour names match")}
      description={t("ใช้แบบที่เจอบ่อยสุดในรุ่นนี้ · ดูก่อนกดใช้ · ย้อนกลับได้", "Uses the most common style in this model · review first · undoable")}
      footer={<div className="flex justify-end gap-2 w-full">
        <button type="button" onClick={() => setFixWarn(null)} className="h-9 px-3 text-[13px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={fixing} onClick={() => void applyFix(fixWarn)} className="h-9 px-4 text-[13px] rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50">
          {fixing ? t("กำลังบันทึก…", "Saving…") : t(`ใช้กับ ${fixWarn.fix?.length ?? 0} แถว`, `Apply to ${fixWarn.fix?.length ?? 0} rows`)}</button>
      </div>}>
      <table className="w-full text-[12.5px]">
        <tbody className="divide-y divide-slate-100">
          {(fixWarn.fix ?? []).map((e) => {
            const r = rows.find((x) => String(x.id) === e.id);
            const [k, v] = Object.entries(e.changes)[0];
            return <tr key={e.id}><td className="py-1.5 pr-2 text-slate-500 whitespace-nowrap">{r ? shortCode(r) : e.id}</td>
              <td className="py-1.5 pr-2 text-slate-400 line-through whitespace-pre">{String(r?.[k] ?? "")}</td>
              <td className="py-1.5 text-indigo-700 font-medium whitespace-pre">{v}</td></tr>;
          })}
        </tbody>
      </table>
    </ERPModal>
  );

  // 🏷 ใส่ Fake Price ตามสูตร (เจ้าของขอ 2026-10-19) — ตารางลูกที่มีทั้งราคาขาย (list_price) และ fake_price + แก้ได้
  //    ทำกับ "ทุกแถว" ของใบนี้ · บันทึกผ่าน bulk-update กลาง (products.edit + audit)
  const [fakeRows, setFakeRows] = useState<{ id: string; code: string; sale: unknown; fake: unknown }[] | null>(null);
  const fakePair = canAdd && rows.some((r) => "fake_price" in r) && rows.some((r) => "list_price" in r);
  const openFakePrice = async () => {
    const all = await fetchAllRows();
    setFakeRows((all.length ? all : rows).map((r) => ({ id: String(r.id), code: String(r[titleField] ?? r.id), sale: r.list_price, fake: r.fake_price })));
  };
  const applyFakePrices = async (edits: { id: string; fake_price: number }[]) => {
    try {
      const res = await apiFetch(`/api/master-v2/${moduleKey}/bulk-update`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edits: edits.map((e) => ({ id: e.id, changes: { fake_price: e.fake_price } })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { toast.error(tr("บันทึกไม่สำเร็จ: ", "Save failed: ") + (j.error ?? `HTTP ${res.status}`)); return false; }
      toast.success(tr(`ใส่ Fake Price แล้ว ${edits.length} ตัว`, `Fake Price set on ${edits.length} items`));
      load();
      return true;
    } catch (e) { toast.error(tr("บันทึกไม่สำเร็จ: ", "Save failed: ") + (e instanceof Error ? e.message : "network")); return false; }
  };
  const fakeBtn = fakePair ? (
    <button type="button" onClick={() => void openFakePrice()} title={t("ใส่ Fake Price (ราคาเต็มขีดฆ่า) ทุกตัวตามสูตร — เลือก/เพิ่มสูตรได้ ดูตัวอย่างก่อนบันทึก", "Set Fake Price (struck-through full price) on all items by formula — pick/add formulas, preview before saving")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-orange-200 text-orange-600 hover:bg-orange-50 inline-flex items-center gap-1" data-fake-price-btn>{t("🏷 ใส่ Fake Price", "🏷 Set Fake Price")}</button>
  ) : null;
  // ↕ จัดเรียง SKU ลูก + รันรหัสใหม่ (เจ้าของเลือก 2026-12-14) — ต้องมีสิทธิ์แก้ + รู้รหัสรุ่น
  const [reorderRows, setReorderRows] = useState<Record<string, unknown>[] | null>(null);
  const canReorder = canAdd && moduleKey === "skus-v2" && !!parentCode && !!recordId && rows.length > 1;
  const reorderBtn = canReorder ? (
    <button type="button" onClick={() => { void fetchAllRows("sort_order").then((all) => setReorderRows(all)).catch(() => toast.error(tr("โหลดรายการไม่สำเร็จ", "Couldn't load the list"))); }}
      title={t("ลากสลับลำดับ SKU ลูก แล้วรันรหัสใหม่ตามลำดับ (ตัวที่ใช้แล้วคงรหัสเดิม)", "Drag to reorder child SKUs and renumber codes in order (used SKUs keep their code)")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1">
      <Icon name="grip-vertical" size={12} />{t("จัดเรียง + รันรหัส", "Reorder + renumber")}</button>
  ) : null;
  const reorderModal = reorderRows && recordId ? (
    <ChildReorderModal rows={reorderRows} parentId={String(recordId)} parentCode={String(parentCode ?? "")} titleField={titleField} imageField={imageField}
      onDone={() => { setSort({ col: "sort_order", dir: "asc" }); load(); }} onClose={() => setReorderRows(null)} />
  ) : null;
  const fakeModal = fakeRows ? <FakePriceDialog rows={fakeRows} onApply={applyFakePrices} onClose={() => setFakeRows(null)} /> : null;

  // ปุ่มพับ/ขยายทุกกลุ่มพร้อมกัน — ตารางที่มีไซส์เยอะ (11 สี × 3 ไซส์ = 44 แถว) ต้องพับดูภาพรวมได้
  const groupBaseIds = config.list_group_field
    ? rows.filter((r) => { const av = r.attribute_values as { variant_option?: unknown } | null; return !(av && av.variant_option); }).map((r) => String(r.id))
    : [];
  const hasAnyVariant = rows.some((r) => { const av = r.attribute_values as { variant_option?: unknown } | null; return !!(av && av.variant_option); });
  const allCollapsed = groupBaseIds.length > 0 && groupBaseIds.every((id) => collapsed.has(id));
  const collapseBtn = hasAnyVariant ? (
    <button type="button" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(groupBaseIds))}
      title={allCollapsed ? t("ขยายทุกกลุ่ม (โชว์ไซส์ทั้งหมด)", "Expand all groups (show all sizes)") : t("พับทุกกลุ่ม (เห็นแต่ตัวหลักของแต่ละสี)", "Collapse all groups (show only the main item of each color)")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50">
      {allCollapsed ? t("▼ โชว์ทั้งหมด", "▼ Show all") : t("▶ พับทั้งหมด", "▶ Collapse all")}
    </button>
  ) : null;

  // ปุ่มระดับตาราง: เพิ่มแบบ/ไซส์ให้หลายสีพร้อมกัน (ตารางสี × ไซส์) — โผล่เมื่อตารางจัดกลุ่มตามสีและมีแถวฐาน
  const variantBaseRows = config.list_group_field
    ? rows.filter((r) => { const av = r.attribute_values as { variant_option?: unknown } | null; return !(av && av.variant_option); })
    : [];
  const bulkVariantBtn = (canAdd && variantBaseRows.length > 1) ? (
    // ดึงทุกแถวก่อน — ตารางโชว์แค่ 20 แถว ถ้าใช้ค่าที่โชว์จะได้สีไม่ครบ
    <button type="button" onClick={() => void (async () => {
      const all = await fetchAllRows();
      const bases = (all.length ? all : rows).filter((r) => { const av = r.attribute_values as { variant_option?: unknown } | null; return !(av && av.variant_option); });
      setVariantBases(bases.length ? bases : variantBaseRows);
    })()}
      title={t(`เพิ่มแบบ/ไซส์ให้หลายสีพร้อมกัน (${variantBaseRows.length} สี) — เลือกสีและไซส์ แล้วสร้างทีเดียว`, `Add options/sizes to several colors at once (${variantBaseRows.length} colors) — pick colors and sizes, then create in one go`)}
      className="flex-shrink-0 h-6 px-2 rounded-md text-xs font-medium border border-emerald-200 text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1">{t("＋ ไซส์/แบบ (หลายสี)", "＋ Sizes/options (multi-color)")}</button>
  ) : null;

  // 🖼 สลับ ตาราง / รูปภาพ — กดแล้วจำเป็นค่าเริ่มต้นของผู้ใช้คนนั้น (เปิดครั้งหน้าเจอแบบเดิม)
  const viewToggle = canImageMode && (!config.list_display_mode || config.list_display_mode === "table") ? (
    <div className="flex-shrink-0 inline-flex rounded-md border border-slate-200 overflow-hidden">
      {(["table", "images"] as const).map((v) => (
        <button key={v} type="button" onClick={() => { viewPref.setView(v); void viewPref.saveDefault(v); }}
          title={v === "images" ? t("โชว์รูปทั้งหมดของแต่ละรายการ + ลากรูปลงได้เลย", "Show all images of each item + drag images straight in") : t("มุมมองตาราง", "Table view")}
          className={`h-6 px-2 text-[11px] font-medium ${v === "images" ? "border-l border-slate-200" : ""} ${viewPref.view === v ? "bg-violet-50 text-violet-700" : "text-slate-500 hover:bg-slate-50"}`}>
          {v === "images" ? t("🖼 รูปภาพ", "🖼 Images") : t("📋 ตาราง", "📋 Table")}
        </button>
      ))}
    </div>
  ) : null;

  // 📂 จัดรูปหลายโฟลเดอร์ (เปิดหน้าต่างเปล่า แล้วลาก/เลือกโฟลเดอร์ในนั้น)
  const routerBtn = routerParentId ? (
    <button type="button" onClick={() => setRouter({ open: true, files: null })}
      title={t("ลากหลายโฟลเดอร์ (ชื่อโฟลเดอร์ = รหัส SKU ลูก) แล้วเลือกว่ารูปไหนลงช่องไหน — ปก · SKU ลูก · แกลเลอรี Parent · Hero · Description", "Drag several folders (folder name = child SKU code), then choose where each image goes — cover · child SKU · Parent gallery · Hero · Description")}
      className="flex-shrink-0 h-6 px-2 rounded-md text-[11px] font-medium border border-blue-200 text-blue-700 hover:bg-blue-50">{t("📂 จัดรูปหลายโฟลเดอร์", "📂 Sort images from folders")}</button>
  ) : null;

  // หัวข้อ + จำนวน (สำหรับ 360 view)
  const header = (title || gearBtn || addBtn || viewToggle || routerBtn) ? (
    <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">{/* flex-wrap: จอมือถือปุ่มเยอะ → ขึ้นบรรทัดใหม่ ไม่ดันลิ้นชักล้นจอ */}
      {title && <span className="text-sm font-medium text-slate-700">{title}</span>}
      {title && loaded && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700">{total}</span>}
      <div className="flex-1" />
      {routerBtn}
      {viewToggle}
      {!imageMode && collapseBtn}
      {bulkVariantBtn}
      {colorBtn}
      {fakeBtn}
      {reorderBtn}
      {attachBtn}
      {bulkAddBtn}
      {addBtn}
      {gearBtn}
    </div>
  ) : null;

  const displayMode = config.list_display_mode;     // 'table' | 'tags' | 'cards'
  const rich = displayMode === "tags" ? false : !!(imageField || subFields.length > 0);
  const showInlineAdd = canAdd && rich;   // แถวเพิ่มแบบ inline (เฉพาะโหมดตาราง)

  if (matchValue == null || matchValue === "") return <>{header}<div className="text-xs text-slate-400 italic">{t("บันทึกระเบียนก่อน จึงเห็นรายการที่เกี่ยวข้อง", "Save the record first to see related items")}</div>{pickerModal}</>;
  if (!loaded) return <>{header}<div className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>{pickerModal}</>;

  // โหมด tag-ชิป — แสดงแต่ละลูกเป็นชิป (เพิ่มผ่านปุ่ม "+ เพิ่มแบบเต็ม")
  if (displayMode === "tags") {
    return (
      <>
        {header}
        {rows.length === 0 ? (
          <div className="text-xs text-slate-300">{t("— ไม่มีรายการ —", "— No items —")}</div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {rows.map((r) => (
              <button key={String(r.id)} type="button" onClick={() => setPeek({ id: String(r.id), edit: false })}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-full bg-slate-100 text-slate-700 border border-slate-200 hover:border-blue-300 hover:bg-blue-50">
                {String(r[titleField] ?? r.name ?? r.id)}
              </button>
            ))}
            {rows.length < total && (
              <button type="button" onClick={loadMore} disabled={loadingMore}
                className="px-2 py-1 text-xs rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50">
                {loadingMore ? "…" : `+${total - rows.length}`}
              </button>
            )}
          </div>
        )}
        {peek && moduleKey && (
          <MasterRecordDrawer moduleKey={moduleKey} recordId={peek.id} startInEdit={peek.edit} onChanged={load} onClose={() => setPeek(null)} />
        )}
        {pickerModal}{createModal}{deleteDialog}{attachModal}{fakeModal}{reorderModal}
      </>
    );
  }

  // โหมดการ์ด — รูป + ชื่อ + ข้อมูลย่อย (กริด)
  if (displayMode === "cards") {
    return (
      <>
        {header}
        {rows.length === 0 ? (
          <div className="text-xs text-slate-300">{t("— ไม่มีรายการ —", "— No items —")}</div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {rows.map((r) => (
              <button key={String(r.id)} type="button" onClick={() => setPeek({ id: String(r.id), edit: false })}
                className="text-left border border-slate-200 rounded-lg overflow-hidden hover:border-blue-300 hover:shadow-sm">
                <div className="aspect-square bg-slate-50 flex items-center justify-center">
                  {imageField && r2img(r[imageField])
                    ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={r2img(r[imageField])!} alt="" className="w-full h-full object-cover" />
                    : <span className="text-slate-300 text-2xl">📦</span>}
                </div>
                <div className="p-1.5">
                  <div className="text-xs font-medium text-slate-700 truncate">{String(r[titleField] ?? r.name ?? r.id)}</div>
                  {subFields.map((f) => <div key={f} className="text-[10px] text-slate-400 truncate">{cellValue(r, f) ?? "—"}</div>)}
                </div>
              </button>
            ))}
          </div>
        )}
        {rows.length < total && (
          <button type="button" onClick={loadMore} disabled={loadingMore}
            className="mt-1.5 w-full h-8 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            {loadingMore ? t("กำลังโหลด…", "Loading…") : t(`ดูเพิ่ม (เหลืออีก ${total - rows.length})`, `Show more (${total - rows.length} left)`)}
          </button>
        )}
        {peek && moduleKey && (
          <MasterRecordDrawer moduleKey={moduleKey} recordId={peek.id} startInEdit={peek.edit} onChanged={load} onClose={() => setPeek(null)} />
        )}
        {pickerModal}{createModal}{deleteDialog}{attachModal}{fakeModal}{reorderModal}
      </>
    );
  }

  // ว่าง + เพิ่ม inline ไม่ได้ → โชว์ข้อความ; ถ้าเพิ่ม inline ได้ → ตกลงไปเรนเดอร์ตาราง (มีแถวว่างให้พิมพ์)
  if (rows.length === 0 && !showInlineAdd) return <>{header}<div className="text-xs text-slate-300">{t("— ไม่มีรายการ —", "— No items —")}</div>{pickerModal}{createModal}{deleteDialog}</>;

  const list = !rich ? (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={String(r.id)} className="group flex items-center gap-1 px-2 py-1 bg-slate-50 rounded border border-slate-100 hover:border-blue-300 hover:bg-blue-50/40">
          <button type="button" onClick={() => setPeek({ id: String(r.id), edit: false })} className="flex-1 min-w-0 text-left text-sm text-slate-700 inline-flex items-center gap-1">
            <span className="flex-1 truncate">{String(r[titleField] ?? r.name ?? r.id)}</span>
          </button>
          <button type="button" onClick={() => setPeek({ id: String(r.id), edit: true })} title={t("แก้ไข", "Edit")}
            className="flex-shrink-0 w-6 h-6 rounded text-xs text-slate-400 hover:text-blue-600 hover:bg-white opacity-0 group-hover:opacity-100 transition-opacity">✎</button>
        </li>
      ))}
    </ul>
  ) : (() => {
    // แบบตาราง (ของกลาง) — คอลัมน์ = title + sub fields, มียอดรวมท้ายตาราง
    const sums: Record<string, number> = {};
    let anySum = false;
    for (const f of subFields) {
      let s = 0, has = false;
      for (const r of rows) { const n = Number(r[f]); if (r[f] !== null && r[f] !== "" && typeof r[f] !== "boolean" && isFinite(n)) { s += n; has = true; } }
      if (has) { sums[f] = s; anySum = true; }
    }

    // จัดกลุ่มแถวตาม field (เช่น สี) — มีหัวกลุ่มคั่น · ไม่มี list_group_field = ตารางแบนเหมือนเดิม
    const groupField = config.list_group_field;
    const colCount = (imageField ? 1 : 0) + 1 + subFields.length + 1;
    const renderDataRow = (r: Record<string, unknown>, opts?: { indent?: number; lead?: ReactNode; trail?: ReactNode; groupImg?: string }) => {
      const rowImg = imageField ? (r2img(r[imageField]) || opts?.groupImg) : undefined;   // ไม่มีรูปของตัวเอง → ใช้รูปตัวแทนของกลุ่มสี
      return (
      <tr key={String(r.id)} data-o2m-row={String(r.id)}
        className={`group cursor-pointer transition-colors ${flashIds.has(String(r.id)) ? "bg-amber-100" : dropRowId === String(r.id) ? "bg-indigo-50 ring-1 ring-indigo-300" : opts?.indent ? "hover:bg-blue-50/40 bg-slate-50/40" : "hover:bg-blue-50/40"}`}
        title={canDropImages ? t("ลากรูปมาวางเพื่อเพิ่มรูปให้รายการนี้", "Drop images here to add them to this item") : undefined}
        {...openOnRealClick(String(r.id))}
        onDragOver={canDropImages ? (e) => { e.preventDefault(); if (dropRowId !== String(r.id)) setDropRowId(String(r.id)); } : undefined}
        onDragLeave={canDropImages ? () => setDropRowId((p) => (p === String(r.id) ? null : p)) : undefined}
        onDrop={canDropImages ? (e) => { e.preventDefault(); setDropRowId(null); if (e.dataTransfer.files?.length) void dropImagesOnRow(r, e.dataTransfer.files); } : undefined}>
        {imageField && (
          <td className="px-2 py-1.5">
            <div className={`relative w-8 h-8 rounded bg-slate-50 border overflow-hidden flex items-center justify-center ${dropRowId === String(r.id) ? "border-indigo-400" : "border-slate-100"}`}>
              {uploadingRowId === String(r.id)
                ? <span className="w-3.5 h-3.5 border-2 border-slate-300 border-t-indigo-600 rounded-full animate-spin" />
                : rowImg
                  ? <HoverPreview url={rowImg} previewW={280}>{/* ชี้รูปเล็ก = รูปใหญ่ลอย (ของกลาง · ไม่กินคลิกแถว) */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={rowImg} alt="" className="w-8 h-8 object-cover" />
                    </HoverPreview>
                  : <span className="text-slate-300 text-xs">📦</span>}
            </div>
          </td>
        )}
        <td className="px-2 py-1.5 text-slate-700 whitespace-nowrap" style={opts?.indent ? { paddingLeft: 8 + opts.indent * 22 } : undefined}>
          <span className="inline-flex items-center gap-1.5">
            {opts?.lead}
            {opts?.indent ? <span className="text-slate-300 text-xs">└</span> : null}
            <span className={opts?.lead ? "font-semibold text-slate-800" : opts?.indent ? "text-slate-500" : ""}>{String(r[titleField] ?? r.name ?? r.id)}</span>
            <CopyButton value={String(r[titleField] ?? r.name ?? "")} className="opacity-0 group-hover:opacity-100" />
            {opts?.trail}
          </span>
        </td>
        {subFields.map((f) => {
          const isRel = !!relCfgByField[f];
          const editable = isEditableCol(f);
          const editing = !!editCell && editCell.rowId === String(r.id) && editCell.field === f;
          if (editing) {
            return (
              <td key={f} className="px-2 py-1" onClick={(e) => e.stopPropagation()}>
                <input autoFocus
                  type={["number", "currency"].includes(typeByField[f] ?? "") ? "number" : "text"}
                  value={editVal} onChange={(e) => setEditVal(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") saveCell(String(r.id), f, editVal); if (e.key === "Escape") setEditCell(null); }}
                  onBlur={() => saveCell(String(r.id), f, editVal)}
                  className="w-full h-7 px-1 text-sm border border-blue-300 rounded text-right focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </td>
            );
          }
          return (
            <td key={f}
              onClick={editable ? (e) => { e.stopPropagation(); setEditCell({ rowId: String(r.id), field: f }); setEditVal(r[f] == null ? "" : String(r[f])); } : undefined}
              title={isGeneratedColumn(f) ? `🔒 ${generatedHint(f)}` : undefined}
              className={`py-1.5 text-slate-600 ${isNumCol(f) ? "px-1.5" : "px-2"} whitespace-nowrap ${isRel ? "text-left" : "text-right tabular-nums"} ${editable ? "cursor-text hover:bg-blue-50/60" : isGeneratedColumn(f) && canEditRows ? "cursor-help text-slate-400" : ""}`}>
              {/* ปุ่มคัดลอกในทุกช่องข้อความที่มีค่า (เดิม hardcode เฉพาะ color_th → ช่องคำนวณอย่าง
                   Color Platform [TH]/[EN] ที่ตั้งเพิ่มทีหลังจึงไม่มีปุ่มให้ก๊อป) · ช่องตัวเลข/relation ไม่ต้อง */}
              {!isNumCol(f) && !isRel && cellValue(r, f) != null && String(cellValue(r, f) ?? "") !== ""
                ? <span className={`inline-flex items-center gap-1 justify-end ${dupInfo.isDup(r, f) && !dismissedDupRows.has(String(r.id)) ? "text-amber-600 font-medium" : ""}`}>{platformColorCell(r, f, cellValue(r, f))}<CopyButton value={String(cellValue(r, f) ?? "")} className="opacity-0 group-hover:opacity-100" /></span>
                : (cellValue(r, f) ?? "—")}
            </td>
          );
        })}
        <td className="px-2 py-1.5 text-right whitespace-nowrap">
          <button type="button" title={t("แก้ไข", "Edit")} onClick={(e) => { e.stopPropagation(); setPeek({ id: String(r.id), edit: true }); }}
            className="w-6 h-6 rounded text-xs text-slate-400 hover:text-blue-600 hover:bg-white opacity-0 group-hover:opacity-100 transition-opacity">✎</button>
          {canEditRows && (
            <button type="button" title={moduleKey === "skus-v2" ? t("ลบ SKU นี้ (ยังไม่ถูกใช้ = ลบถาวร · ถูกใช้แล้ว = ปิดใช้)", "Delete this SKU (unused = delete permanently · in use = deactivate)") : t("ลบรายการนี้", "Delete this item")}
              onClick={(e) => { e.stopPropagation(); void requestDelete(r); }}
              className="w-6 h-6 rounded text-xs text-slate-400 hover:text-rose-600 hover:bg-white opacity-0 group-hover:opacity-100 transition-opacity">🗑</button>
          )}
        </td>
      </tr>
      );
    };
    const hasVariant = (r: Record<string, unknown>) => { const av = r.attribute_values as { variant_option?: unknown } | null; return !!(av && av.variant_option); };
    const addVariantBtn = (base: Record<string, unknown>) => canAdd ? (
      <button type="button" title={t("เพิ่มแบบ/ไซส์ให้สีนี้", "Add options/sizes to this color")} onClick={(e) => { e.stopPropagation(); setVariantBases([base]); }}
        className="h-5 px-1.5 rounded text-[10px] font-medium border border-emerald-200 text-emerald-700 hover:bg-emerald-50 opacity-0 group-hover:opacity-100 transition-opacity">{t("＋ เพิ่มแบบ/ไซส์", "＋ Add options/sizes")}</button>
    ) : null;
    // ทรี 2 ชั้น: ตัวหลักของสี (ไม่มี variant_option) = แถวแม่ + ปุ่มพับ/ขยาย · ตัวย่อย = ย่อหน้าใต้แม่
    const renderBody = () => {
      if (!groupField) return rows.map((r) => renderDataRow(r));
      // จัดกลุ่มตาม "รหัสตัวฐาน" เป็นหลัก: MGN193-01S/M/L → อยู่ใต้ MGN193-01
      //   เดิมจัดกลุ่มด้วยค่าสี (list_group_field) → พอแปลสีหรือแก้สีของลูก ลูกก็หลุดออกจากกลุ่มแม่
      //   (เคสจริง: แปล TH→EN แล้ว color ของลูกกลายเป็น "Black/Smooth Leather/L" ไม่เท่าของแม่)
      //   ตัวไหนหารหัสแม่ไม่ได้ → ตกไปจัดกลุ่มตามสีเหมือนเดิม
      const baseCodes = rows.filter((r) => !hasVariant(r)).map((r) => String(r[titleField] ?? "").trim()).filter(Boolean);
      const groupKeyOf = (r: Record<string, unknown>) => {
        const code = String(r[titleField] ?? "").trim();
        if (!hasVariant(r)) return code || (String(r[groupField] ?? "").trim() || "— ไม่ระบุ —");
        const parent = baseCodes.filter((bc) => code.startsWith(bc) && code !== bc).sort((a, b) => b.length - a.length)[0];
        return parent || (String(r[groupField] ?? "").trim() || "— ไม่ระบุ —");
      };
      const groups = new Map<string, Record<string, unknown>[]>();
      for (const r of rows) { const k = groupKeyOf(r); const arr = groups.get(k); if (arr) arr.push(r); else groups.set(k, [r]); }
      const out: ReactNode[] = [];
      for (const [label, grs] of groups.entries()) {
        const variants = grs.filter((r) => hasVariant(r));       // ตัวที่เป็น "แบบ/ไซส์" จริง (มี variant_option)
        const bases = grs.filter((r) => !hasVariant(r));          // ตัวฐาน (ไม่มี option)
        // รูปตัวแทนของกลุ่มสี = รูปตัวแรกในกลุ่มที่มีรูป → ตัวที่ไม่มีรูปดึงไปใช้
        const groupImg = imageField ? (grs.map((x) => r2img(x[imageField])).find(Boolean) || undefined) : undefined;
        // ⚠️ ถ้าในกลุ่มไม่มี option จริงเลย → แสดงแบนทุกตัว (ไม่เอาตัวแรกมาเป็น "แม่" ให้ตัวอื่นซ้อน)
        //    กันกรณี SKU ยังไม่ตั้งสี → ตกไปกองรวมกลุ่ม "ไม่ระบุ" แล้วดูเหมือนเป็นลูกของตัวแรก
        if (variants.length === 0) {
          // ยังไม่มีแบบ/ไซส์ในกลุ่มนี้ → แสดงแบน แต่ต้องมีปุ่ม "＋ เพิ่มแบบ/ไซส์" ให้ด้วย
          // (เดิมปุ่มโผล่เฉพาะกลุ่มที่มีไซส์อยู่แล้ว = ไก่กับไข่ ตัวที่ยังไม่มีไซส์เลยไม่มีทางเริ่ม)
          for (const r of grs) out.push(renderDataRow(r, { trail: addVariantBtn(r) }));
          continue;
        }
        const base = bases[0];
        if (base) {
          const id = String(base.id);
          const isColl = collapsed.has(id);
          const toggle = (
            <button type="button" title={isColl ? t("ขยาย", "Expand") : t("พับ", "Collapse")}
              onClick={(e) => { e.stopPropagation(); setCollapsed((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }}
              className="w-5 h-5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 flex items-center justify-center text-[10px]">{isColl ? "▶" : "▼"}</button>
          );
          out.push(renderDataRow(base, { lead: toggle, trail: <><span className="text-[10px] text-slate-400">({variants.length})</span> {addVariantBtn(base)}</>, groupImg }));
          if (!isColl) for (const s of variants) out.push(renderDataRow(s, { indent: 1, groupImg }));
          for (const b of bases.slice(1)) out.push(renderDataRow(b));   // ตัวฐานอื่นในกลุ่ม (ถ้ามี) แสดงแบน
        } else {
          out.push(
            <tr key={`grp-${label}`} className="bg-slate-100/70 border-t border-slate-200">
              <td colSpan={colCount} className="px-2 py-1.5">
                <div className="flex items-center gap-2"><span className="text-xs font-semibold text-slate-600">🎨 {label === "— ไม่ระบุ —" ? t("— ไม่ระบุ —", "— Not set —") : label} <span className="text-slate-400 font-normal">({grs.length})</span></span>{canAdd && addVariantBtn(grs[0])}</div>
              </td>
            </tr>,
          );
          for (const r of grs) out.push(renderDataRow(r, { indent: 1, groupImg }));
        }
      }
      return out;
    };

    return (
      <>
      {dupBar}
      {fixModal}
      {shortenModal}
      <div className="overflow-x-auto border border-slate-100 rounded-lg">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              {imageField && <th className="px-2 py-1.5 w-10" />}
              {/* คอลัมน์รหัส: กว้างพอดีข้อความที่ยาวสุด (w-0 + nowrap = shrink-to-fit) ไม่กินที่เหลือ */}
              <th className="px-2 py-1.5 text-left font-medium w-0 whitespace-nowrap">
                <button type="button" onClick={() => toggleSort(titleField)} title={t("กดเพื่อเรียง", "Click to sort")}
                  className="inline-flex items-center gap-0.5 hover:text-slate-700">
                  {labelOf(titleField)}<span className="text-blue-500">{sortArrow(titleField)}</span>
                </button>
              </th>
              {subFields.map((f) => (
                // ช่องตัวเลข/ราคา: บีบให้แคบ ตัดคำได้ 2 บรรทัด (ชื่อหัวยาวไม่ต้องดันความกว้าง)
                <th key={f} className={`px-1.5 py-1.5 font-medium ${isNumCol(f) ? "text-right w-[62px] leading-tight whitespace-normal break-words" : `whitespace-nowrap ${relCfgByField[f] ? "text-left" : "text-right"}`}`}>
                  <span className={`inline-flex items-center gap-1 ${relCfgByField[f] ? "" : "flex-row-reverse"}`}>
                    <button type="button" onClick={() => toggleSort(f)} title={t("กดเพื่อเรียง", "Click to sort")}
                      className="inline-flex items-center gap-0.5 hover:text-slate-700">
                      {labelOf(f)}<span className="text-blue-500">{sortArrow(f)}</span>
                    </button>
                    {isEditableCol(f) && (
                      <button type="button" disabled={filling} title={t("เติมทุกแถวด้วยค่าจากแถวบนสุด", "Fill every row with the top row's value")} onClick={(e) => { e.stopPropagation(); void openFill(f, e.currentTarget.closest("table")); }}
                        className="text-slate-300 hover:text-blue-600">⤓</button>
                    )}
                  </span>
                </th>
              ))}
              <th className="px-2 py-1.5 w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {renderBody()}
            {showInlineAdd && (
              <tr className="bg-amber-50/50">
                {imageField && (
                  <td className="px-2 py-1.5">
                    <ImageInput compact value={newImg} onChange={setNewImg} folder={moduleKey} disabled={adding} />
                  </td>
                )}
                <td className="px-2 py-1">
                  <div className="flex items-center gap-1">
                    <input value={newRow[titleField] ?? ""} disabled={adding}
                      onChange={(e) => setNewRow((p) => ({ ...p, [titleField]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") void submitNewRow(); }}
                      placeholder={t(`+ ${labelOf(titleField)} ใหม่…`, `+ New ${labelOf(titleField)}…`)}
                      className="flex-1 min-w-0 h-7 px-1.5 text-sm border border-amber-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-amber-400" />
                    {parentCode && (
                      <button type="button" onClick={() => void genNextCode()} disabled={adding}
                        title={t(`ไล่เลขอัตโนมัติ (${parentCode}-xx)`, `Auto-number (${parentCode}-xx)`)}
                        className="flex-shrink-0 h-7 px-1.5 rounded border border-amber-300 bg-white text-amber-600 hover:bg-amber-100 text-xs font-medium disabled:opacity-40">🔢</button>
                    )}
                  </div>
                </td>
                {subFields.map((f) => {
                  const editable = isEditableCol(f);
                  if (!editable) return <td key={f} className="px-2 py-1.5 text-center text-slate-300 text-xs">—</td>;
                  const isNum = ["number", "currency"].includes(typeByField[f] ?? "");
                  return (
                    <td key={f} className="px-2 py-1">
                      <input value={newRow[f] ?? ""} disabled={adding} type={isNum ? "number" : "text"}
                        onChange={(e) => setNewRow((p) => ({ ...p, [f]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === "Enter") void submitNewRow(); }}
                        placeholder={labelOf(f)}
                        className={`w-full h-7 px-1.5 text-sm border border-amber-300 rounded bg-white focus:outline-none focus:ring-1 focus:ring-amber-400 ${isNum ? "text-right" : ""}`} />
                    </td>
                  );
                })}
                <td className="px-2 py-1.5 text-right">
                  <button type="button" onClick={() => void submitNewRow()} title={t("เพิ่ม (หรือกด Enter)", "Add (or press Enter)")}
                    disabled={adding || !(newRow[titleField] ?? "").trim() || !!newCodeCheck.duplicate}
                    className="h-7 px-2 rounded-md text-xs font-medium bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-40">
                    {adding ? "…" : t("เพิ่ม", "Add")}
                  </button>
                </td>
              </tr>
            )}
            {showInlineAdd && codeRuleOn && (newCodeCheck.duplicate || newCodeCheck.warnings.length > 0) && (
              <tr className="bg-amber-50/50">
                <td colSpan={colCount} className="px-2 pb-1.5">
                  <CodeCheckMessages compact check={newCodeCheck} onFix={(nv) => setNewRow((p) => ({ ...p, [titleField]: nv }))}
                    onViewDup={(id) => setPeek({ id, edit: false })}
                    onMoveHere={canMoveHere(newCodeCheck.duplicate) ? openMoveDlg : undefined}
                    moveHereLabel={parentCode || undefined} />
                </td>
              </tr>
            )}
          </tbody>
          {anySum && (
            <tfoot className="bg-slate-50 font-semibold text-slate-700">
              <tr>
                {imageField && <td />}
                <td className="px-2 py-1.5 text-xs text-slate-500">{t(`รวม (${rows.length})`, `Total (${rows.length})`)}</td>
                {subFields.map((f) => <td key={f} className="px-2 py-1.5 text-right tabular-nums">{sums[f] != null ? sums[f].toLocaleString() : ""}</td>)}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      </>
    );
  })();

  const dropHint = canDropImages ? (
    <p className="text-[10px] text-slate-400 mt-1">{t("💡 ลากรูปมาวางที่แถวเพื่อเพิ่มรูปให้รายการนั้น (เข้าคลังรูป + ตั้งรูปปกถ้ายังว่าง · ย่อ 1500px อัตโนมัติ)", "💡 Drop images on a row to add them to that item (saved to the image library + set as cover if empty · auto-resized to 1500px)")}</p>
  ) : null;

  return (
    <>
      {header}
      {imageMode ? (
        <ChildImageBoard rows={rows} titleField={titleField} entityType={entityType} moduleKey={moduleKey} imageField={imageField}
          subtitle={(r) => { const v = r.color_th ?? r.color; return v ? String(v) : null; }}
          canDrop={canDropBoard} actor={user?.name ?? null}
          onOpen={(id) => setPeek({ id, edit: false })} onChanged={load}
          onRouteFiles={routerParentId ? (files) => setRouter({ open: true, files }) : undefined} />
      ) : list}
      {router && routerParentId && (
        <ProductImageRouter open={router.open} onClose={() => setRouter((r) => (r ? { ...r, open: false } : r))}
          parentIds={[routerParentId]} initialFiles={router.files} onDone={load} />
      )}
      {!imageMode && dropHint}
      {rows.length < total && (
        <button type="button" onClick={loadMore} disabled={loadingMore}
          className="mt-1.5 w-full h-8 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50">
          {loadingMore ? t("กำลังโหลด…", "Loading…") : t(`ดูเพิ่ม (เหลืออีก ${total - rows.length})`, `Show more (${total - rows.length} left)`)}
        </button>
      )}
      {peek && moduleKey && (
        <MasterRecordDrawer moduleKey={moduleKey} recordId={peek.id} startInEdit={peek.edit}
          onChanged={load} onClose={() => setPeek(null)} />
      )}
      {pickerModal}
      {dictOpen && (
        <ColorDictModal rows={colorDict ?? []}
          onReload={() => { void loadDict(); }}
          onClose={() => setDictOpen(false)} />
      )}
      {translateOpen && (
        <ColorTranslateModal rows={translateOpen} titleField={titleField} moduleKey={moduleKey} dict={colorDict ?? []}
          onApplied={load} onDictChanged={() => { void loadDict(); }}
          onOpenDict={() => setDictOpen(true)} onClose={() => setTranslateOpen(null)} />
      )}
      {variantBases && variantBases.length > 0 && (
        <O2MVariantAdder moduleKey={moduleKey} fkField={fk} parentValue={matchValue as string | number}
          titleField={titleField} groupField={config.list_group_field ?? "color_th"} bases={variantBases}
          existingCodes={new Set(rows.map((r) => String(r[titleField] ?? "")))}
          onClose={() => setVariantBases(null)}
          onDone={(ok, skip) => { setVariantBases(null); if (ok) { toast.success(tr(`สร้าง ${ok} รายการ${skip ? ` · ข้าม ${skip} (ซ้ำ/พลาด)` : ""}`, `Created ${ok} items${skip ? ` · skipped ${skip} (duplicate/failed)` : ""}`)); load(); } else toast.error(tr("ไม่ได้สร้าง (ซ้ำ/พลาด/ว่าง)", "Nothing created (duplicate/failed/empty)")); }} />
      )}
      {createModal}{deleteDialog}
      {attachModal}{fakeModal}{reorderModal}{bulkAddModal}{moveDialog}{fillDialog}
    </>
  );
}

// ============================================================
// MasterDetailRelation — o2m 2 ชั้น (เช่น BOM Builder)
//   ชั้น 1: เลือก "ใบ" (เช่น BOM version) เป็นแท็บด้านบน
//   ชั้น 2: รายการลูกของใบที่เลือก โชว์/แก้ inline ข้างล่าง (reuse RelationOne2Many)
// config: o2m ชั้น 1 ปกติ + detail_field = field_key ของ o2m ชั้น 2 บน target module
// ============================================================
export function MasterDetailRelation({ config, recordId, configurable, parentValues }: {
  config: RelConfig; recordId?: string | null; configurable?: boolean; parentValues?: Record<string, unknown>;
}) {
  const t = useT();
  const l1ModuleKey = config.target_module_key ?? config.target_table ?? "";  // เช่น bom-headers
  const l1Fk = config.target_fk_column ?? "";                                  // เช่น product_sku
  const l1MatchField = config.parent_match_field || "id";                      // เช่น code
  const l1MatchValue = l1MatchField === "id" ? recordId : ((parentValues?.[l1MatchField] as string | number | null | undefined) ?? null);
  const l1TitleField = config.list_title_field ?? config.target_label_field ?? "code";
  const detailFieldKey = config.detail_field ?? "";

  const [headers, setHeaders] = useState<Record<string, unknown>[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [detailCfg, setDetailCfg] = useState<RelConfig | null>(null);
  const [creating, setCreating] = useState(false);
  // ใบชั้น 1 เป็น "สูตรผลิต (BOM)" → ปุ่มเพิ่ม เปิดตัวทำ BOM ตัวจริง (หัวสูตร+วัตถุดิบ+ค่าแรงในจอเดียว) แทนฟอร์มหัวสูตรเปล่า
  const isBom = l1ModuleKey === "bom-headers" && l1Fk === "product_sku";
  const [bomEditor, setBomEditor] = useState(false);

  const matchCond = l1MatchField === "id"
    ? { type: "text", value: String(l1MatchValue ?? "") }
    : { type: "select", selected: [String(l1MatchValue ?? "")] };

  // โหลด "ใบ" ชั้น 1 (เช่น BOM versions)
  const loadHeaders = useCallback(() => {
    if (l1MatchValue == null || l1MatchValue === "" || !l1Fk || !l1ModuleKey) return;
    const flt = encodeURIComponent(JSON.stringify({ [l1Fk]: matchCond }));
    apiFetch(`/api/master-v2/${l1ModuleKey}?limit=100&filters=${flt}`).then((r) => r.json()).then((j) => {
      const rows = (j.data ?? j.rows ?? []) as Record<string, unknown>[];
      setHeaders(rows);
      setSelId((prev) => (prev && rows.some((r) => String(r.id) === prev)) ? prev : (rows[0] ? String(rows[0].id) : null));
      setLoaded(true);
    }).catch(() => setLoaded(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l1ModuleKey, l1Fk, l1MatchValue]);
  useEffect(() => { loadHeaders(); }, [loadHeaders]);

  // โหลด config ของ o2m ชั้น 2 จากทะเบียน field ของ target module (เช่น bom_lines บน bom-headers)
  useEffect(() => {
    if (!l1ModuleKey || !detailFieldKey) return;
    apiFetch(`/api/admin/field-registry-v2?module=${encodeURIComponent(l1ModuleKey)}`).then((r) => r.json()).then((j) => {
      const f = ((j.fields ?? []) as Record<string, unknown>[]).find((x) => String(x.field_key) === detailFieldKey);
      if (f?.relation_config) setDetailCfg(f.relation_config as RelConfig);
    }).catch(() => {});
  }, [l1ModuleKey, detailFieldKey]);

  const selected = headers.find((h) => String(h.id) === selId) ?? null;
  const canAdd = !!configurable && l1MatchValue != null && l1MatchValue !== "" && !!l1Fk;

  if (l1MatchValue == null || l1MatchValue === "") return <div className="text-xs text-slate-400 italic">{t("บันทึกระเบียนก่อน จึงเห็นรายการที่เกี่ยวข้อง", "Save the record first to see related items")}</div>;
  if (!loaded) return <div className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;

  return (
    <div className="space-y-2">
      {/* ชั้น 1: เลือกใบ (version) เป็นแท็บ */}
      <div className="flex flex-wrap items-center gap-1.5">
        {headers.length === 0 && <span className="text-xs text-slate-300">{t("— ยังไม่มี —", "— None yet —")}</span>}
        {headers.map((h) => {
          const isSel = String(h.id) === selId;
          const isDefault = h.is_default === true;
          return (
            <button key={String(h.id)} type="button" onClick={() => setSelId(String(h.id))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                isSel ? "border-orange-400 bg-orange-50 text-orange-700 font-medium" : "border-slate-200 bg-white text-slate-600 hover:border-orange-300"
              }`}>
              <span>{String(h[l1TitleField] ?? h.id)}</span>
              {h.version != null && h.version !== "" && <span className="text-[10px] text-slate-400">{String(h.version)}</span>}
              {isDefault && <span className="text-[10px] text-emerald-500" title={t("ค่าเริ่มต้น", "Default")}>★</span>}
            </button>
          );
        })}
        {canAdd && (
          <button type="button" onClick={() => (isBom ? setBomEditor(true) : setCreating(true))}
            title={isBom ? (headers.length > 0 ? t("เปิดตัวทำ BOM เพื่อเพิ่มเวอร์ชั่นใหม่ (คัดลอกจากเวอร์ชั่นเดิมได้)", "Open the BOM editor to add a new version (can copy from an existing one)") : t("เปิดตัวทำ BOM เพื่อสร้างสูตรแรกของสินค้านี้", "Open the BOM editor to create this product's first BOM")) : undefined}
            className="px-2.5 py-1 text-xs rounded-lg border border-dashed border-blue-300 text-blue-600 hover:bg-blue-50">{t("+ เพิ่ม version", "+ Add version")}</button>
        )}
      </div>

      {/* ชั้น 2: รายการลูกของใบที่เลือก (reuse RelationOne2Many — มี inline add/edit ครบ) */}
      {selected && detailCfg ? (
        <div className="border border-slate-150 rounded-lg p-2 bg-slate-50/40">
          <RelationOne2Many config={detailCfg} recordId={String(selected.id)} parentValues={selected}
            configurable={configurable} parentCode={String(selected[l1TitleField] ?? "")} />
        </div>
      ) : selected && !detailCfg ? (
        <div className="text-xs text-amber-600">{t("— ยังไม่ได้ตั้งค่ารายการลูกชั้นใน (detail_field) —", "— Inner child list not configured (detail_field) —")}</div>
      ) : null}

      {/* เพิ่มใบใหม่ (version) */}
      {bomEditor && isBom && (
        <BomEditorModal sku={String(l1MatchValue)} newVersion={headers.length > 0}
          productName={typeof parentValues?.name_th === "string" ? parentValues.name_th : null}
          onClose={(changed) => { setBomEditor(false); if (changed) loadHeaders(); }} />
      )}
      {creating && (
        <MasterRecordDrawer moduleKey={l1ModuleKey} recordId={null}
          createDefaults={{ [l1Fk]: l1MatchValue, is_active: true }}
          createTitle={t("เพิ่ม BOM version ใหม่", "Add new BOM version")}
          onChanged={loadHeaders} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}
