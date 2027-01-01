"use client";

/**
 * BOM Workspace — สูตรการผลิต (หัวสูตร + รายการวัตถุดิบในจอเดียว)
 *
 * ของกลางตาม CLAUDE.md:
 *   DataTable / ERPModal / ConfirmDialog / SkuPicker(/api/admin/picker) / useToast / useAuth
 *   ไม่ query Supabase ตรง — ผ่าน /api/bom (อ่าน auth, เขียน admin, audit)
 */
import { LoadingState } from "@/components/state-views";
import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import type { SizeTemplate } from "@/app/api/admin/size-templates/route";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type ServerFetchParams } from "@/components/data-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { EditorLine } from "./line-editor";
import { emptyLine } from "./empty-line";
import type { SkuAck, SkuLive } from "@/lib/bom-sku-drift";
import { cleanLineShape } from "@/lib/pattern-shape";
import { useT } from "@/components/i18n";
import { PieceworkLines, type PieceLine } from "./piecework-lines";
import { LaborRates, type LaborLine } from "./labor-rates";
import type { BomComponent } from "@/app/api/bom/components/route";
import { SectionJumpNav, useSectionSpy, type JumpSection } from "@/components/section-jump-nav";
import { Icon } from "@/components/icon";
import { skuDrift } from "@/lib/bom-sku-drift";
import { BomCostSummary } from "./bom-cost-summary";
import nextDynamic from "next/dynamic";
import { useIdlePreload } from "@/lib/idle-preload";

// ตัวแก้สูตร + ป๊อปดึง/คัดลอก โหลดแยกจากหน้ารายการ (perf-check 2027-01-01) — โหลดรอไว้ตอนหน้าว่าง กดแล้วขึ้นเลย
const loadLineEditor = () => import("./line-editor");
const loadWorkPanel = () => import("@/components/work-instruction");
const BomLineEditor = nextDynamic(() => loadLineEditor().then((m) => m.BomLineEditor), { ssr: false, loading: () => <LoadingState /> });
const ComponentPicker = nextDynamic(() => loadLineEditor().then((m) => m.ComponentPicker), { ssr: false });
const WorkInstructionPanel = nextDynamic(() => loadWorkPanel().then((m) => m.WorkInstructionPanel), { ssr: false, loading: () => <LoadingState /> });
const CopyBomModal = nextDynamic(() => import("./copy-bom-modal").then((m) => m.CopyBomModal), { ssr: false });
const PullSheetCostModal = nextDynamic(() => import("./pull-sheet-cost-modal").then((m) => m.PullSheetCostModal), { ssr: false });
const PullFabricCalcModal = nextDynamic(() => import("./pull-fabric-calc-modal").then((m) => m.PullFabricCalcModal), { ssr: false });
const PRELOAD = [loadLineEditor, loadWorkPanel];

// ---- types (ตรงกับ /api/bom) ----
type BomListItem = {
  id: string; bom_code: string; product_sku: string | null; product_name: string | null;
  version: string | null; bom_type: string | null; status: string | null;
  source: string | null; is_active: boolean; line_count: number; product_image?: string | null;
};
type BomLineRow = {
  no_rotate?: boolean | null;   // ห้ามหมุนชิ้นตอนวางผ้า
  supply_form?: "roll" | "sheet" | null;   // มาเป็น ม้วน/ผืน (null = อัตโนมัติ)
  id: string; slot_code: string | null; component_sku: string | null; component_name: string | null;
  qty: number; uom: string | null; waste_percent: number | null; is_optional: boolean;
  sequence: number | null; source: string | null; odoo_bom_line_id: number | null;
  calc_mode: string | null; cut_block_id: number | null; cut_block_code: string | null; piece_name?: string | null;
  pieces: number | null; cut_width: number | null; cut_length: number | null;
  face_width_cm: number | null; sheet_width?: number | null; sheet_length?: number | null; material_type: string | null;
  sku_id: string | null; image_key: string | null; uom_id: string | null;
  size_variant?: boolean; size_dim?: string | null; size_values?: Record<string, number> | null;
  shape?: unknown;   // รูปทรงที่วาด (โหมดวาดชิ้น)
  sku_live?: SkuLive | null; sku_missing?: boolean; sku_ack?: SkuAck | null;   // 🔗 สูตรตาม SKU (lib/bom-sku-drift)
};
type BomSizeRow = { label: string; sort?: number };

const STATUS: Record<string, { label: string; cls: string }> = {
  draft:    { label: "ร่าง",       cls: "bg-slate-100 text-slate-600" },
  active:   { label: "ใช้งาน",     cls: "bg-emerald-50 text-emerald-700" },
  obsolete: { label: "เลิกใช้",    cls: "bg-amber-50 text-amber-700" },
};
const STATUS_OPTIONS = [["draft", "ร่าง"], ["active", "ใช้งาน"], ["obsolete", "เลิกใช้"]] as const;

// ---- editing form state ----
type FormState = {
  id: string | null;          // null = สร้างใหม่
  bom_code: string;
  product_sku: string;
  product_name: string;
  product_image: string | null;
  version: string;
  bom_type: string;
  status: string;
  note: string;
  lines: EditorLine[];
  sizes: BomSizeRow[];
  piecework: PieceLine[];
  labor: LaborLine[];
};

function emptyForm(): FormState {
  return { id: null, bom_code: "", product_sku: "", product_name: "", product_image: null, version: "v1", bom_type: "normal", status: "active", note: "", lines: [], sizes: [], piecework: [], labor: [] };
}

// ---- versioning helpers ----
const verNum  = (v: string | null) => { const m = (v ?? "").match(/(\d+)/); return m ? parseInt(m[1], 10) : 1; };
const verCode = (sku: string, n: number) => (n <= 1 ? `BOM-${sku}` : `BOM-${sku}_v.${n}`);
type BomVersionRow = { id: string; bom_code: string; version: string | null; status: string | null; is_default: boolean };

export default function BomWorkspacePage() {
  useIdlePreload(PRELOAD);
  const canView   = usePermission("products.view");
  const canCreate = usePermission("products.create");
  const canEdit   = usePermission("products.edit");
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();   // ป๊อปแก้สูตร: ไทย/EN ตามปุ่มกลาง (เจ้าของขอ 2026-12-03)
  const STATUS_EN: Record<string, string> = { draft: "Draft", active: "Active", obsolete: "Obsolete" };

  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);

  const [form, setForm]       = useState<FormState | null>(null);
  const [dirty, setDirty]     = useState(false);
  const dirtyRef = useRef(false); dirtyRef.current = dirty;   // อ่านค่า dirty ล่าสุดใน async (กัน merge ทับสิ่งที่ผู้ใช้พิมพ์)
  const [saving, setSaving]   = useState(false);
  const [pieceEdit, setPieceEdit] = useState(false);   // งานเหมารายชิ้น: ล็อกดูอย่างเดียว จนกดแก้ไข (กันแก้พลาด)
  const [formErr, setFormErr] = useState<string | null>(null);
  const [loadingForm, setLoadingForm] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);   // optimistic: โชว์หัวฟอร์มก่อน แล้วโหลดวัตถุดิบ/ค่าแรงเบื้องหลัง

  const [archiveTarget, setArchiveTarget] = useState<BomListItem | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [pullSheetOpen, setPullSheetOpen] = useState(false);   // ดึงตีราคาจาก Design Sheet
  const [versions, setVersions]   = useState<BomVersionRow[]>([]);
  const [newVerOpen, setNewVerOpen] = useState(false);
  const [copyFromId, setCopyFromId] = useState<string>("");
  const [sizeTemplates, setSizeTemplates] = useState<SizeTemplate[]>([]);
  const [headOpen, setHeadOpen] = useState(false);              // หัวสูตร: แถวเดียว จนกด "แก้หัวสูตร"
  const [pullFabricOpen, setPullFabricOpen] = useState(false);  // ดึงผ้าจากหน้าคิดผ้า
  const canCost = usePermission("products.cost.view");          // สรุปต้นทุน — เฉพาะคนเห็นต้นทุน
  const driftN = form ? form.lines.filter((l) => l.sku_missing || skuDrift(l, l.sku_live).length > 0).length : 0;
  // หัวข้อในหน้าแก้สูตร (แบบ C · 2026-12-04) — ทุกหัวข้อต่อกัน · แถบชิปติดบน กดแล้วเลื่อนไป · จำหัวข้อล่าสุด (ของกลาง SectionJumpNav)
  const navSections: JumpSection[] = form ? [
    { id: "bom-sec-mat", label: t("วัตถุดิบ", "Materials"), tone: "blue", count: form.lines.length, dot: driftN > 0, title: driftN > 0 ? t(`${driftN} บรรทัดไม่ตรง SKU`, `${driftN} lines differ from SKU`) : undefined },
    { id: "bom-sec-size", label: t("ไซส์", "Sizes"), tone: "indigo", count: form.sizes.length },
    { id: "bom-sec-piece", label: t("งานเหมา", "Piecework"), tone: "amber", count: form.piecework.length },
    { id: "bom-sec-labor", label: t("ค่าแรง", "Labor"), tone: "emerald", count: form.labor.length },
    ...(canCost ? [{ id: "bom-sec-cost", label: t("สรุปต้นทุน", "Cost"), tone: "violet" as const }] : []),
    ...(form.product_sku ? [{ id: "bom-sec-work", label: t("รายละเอียดสั่งงาน", "Work instructions"), tone: "slate" as const }] : []),
  ] : [];
  const spy = useSectionSpy(navSections.map((s) => s.id), 90, { rememberKey: "bom-editor", ready: !!form && !loadingForm && !loadingDetails });
  useEffect(() => { apiFetch("/api/admin/size-templates").then((r) => r.json()).then((j) => setSizeTemplates((j.data ?? []) as SizeTemplate[])).catch(() => {}); }, []);

  // เปิดในกรอบแอปอื่น (iframe เช่นปุ่ม ✎ BOM ใน WorkInstruction) → ฟอร์มเต็มกรอบ ไม่ซ้อน modal + ซ่อน list
  // ถูกฝังในป๊อปของหน้าอื่น (ของกลาง components/bom-editor-modal) → แจ้งสถานะ "ยังไม่บันทึก/บันทึกแล้ว" ให้กรอบนอก
  const tellHost = (msg: { dirty?: boolean; saved?: boolean }) => {
    try { if (window.parent !== window) window.parent.postMessage({ type: "erp-bom-editor", ...msg }, window.location.origin); } catch { /* ignore */ }
  };
  useEffect(() => { tellHost({ dirty }); }, [dirty]);

  const [embed, setEmbed] = useState(false);
  useEffect(() => { try { setEmbed(new URLSearchParams(window.location.search).get("embed") === "1"); } catch { /* ignore */ } }, []);

  // server mode — โหลดทีละหน้า + ค้นที่ server (กันค้างตอนพิมพ์ search)
  const serverFetch = useCallback(async (p: ServerFetchParams) => {
    const params = new URLSearchParams({ limit: String(p.pageSize), offset: String((p.page - 1) * p.pageSize) });
    if (p.search)  params.set("search", p.search);
    if (p.sortBy)  { params.set("sort_by", p.sortBy); params.set("sort_dir", p.sortDir ?? "asc"); }
    const res = await apiFetch(`/api/bom?${params}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    return { rows: json.data as BomListItem[], total: json.total as number };
  }, []);

  // map lines จาก API → EditorLine
  const mapLines = (lines: BomLineRow[]): EditorLine[] => (lines ?? []).map((l) => ({
    key: l.id, component_id: l.sku_id ?? null, slot_code: l.slot_code, image_key: l.image_key ?? null,
    component_sku: l.component_sku ?? "", component_name: l.component_name ?? "",
    material_group_id: null, material_type: l.material_type ?? "",
    qty: Number(l.qty) || 0, uom: l.uom ?? "", uom_id: l.uom_id ?? null, waste_percent: Number(l.waste_percent) || 0, is_optional: !!l.is_optional,
    cut_block_id: l.cut_block_id ?? null, cut_block_code: l.cut_block_code ?? "", piece_name: l.piece_name ?? "",
    pieces: Number(l.pieces) || 1, cut_width: Number(l.cut_width) || 0, cut_length: Number(l.cut_length) || 0,
    face_width_cm: Number(l.face_width_cm) || 0,
    sheet_width: Number(l.sheet_width) || 0, sheet_length: Number(l.sheet_length) || 0,
    source: l.source, odoo_bom_line_id: l.odoo_bom_line_id,
    size_variant: !!l.size_variant, size_dim: l.size_dim ?? "cut_length", size_values: (l.size_values ?? {}) as Record<string, number>,
    no_rotate: !!l.no_rotate,
    supply_form: l.supply_form === "roll" || l.supply_form === "sheet" ? l.supply_form : null,
    shape: cleanLineShape(l.shape),
    sku_live: l.sku_live ?? null, sku_missing: !!l.sku_missing, sku_ack: l.sku_ack ?? null,
  }));

  const loadFormById = async (id: string, bomCode?: string): Promise<FormState> => {
    // ยิง 3 ตัวขนานกัน (เดิมเรียงต่อกัน = ช้า) — piecework/labor ใช้ bom_code จากแถวได้เลยถ้ามี
    const enc = encodeURIComponent;
    const detailP = apiFetch(`/api/bom/${id}`).then((r) => r.json());
    const pieceP = bomCode ? apiFetch(`/api/bom/piecework?bom_code=${enc(bomCode)}`).then((r) => r.json()).catch(() => ({})) : null;
    const laborP = bomCode ? apiFetch(`/api/bom/labor-rates?bom_code=${enc(bomCode)}`).then((r) => r.json()).catch(() => ({})) : null;

    const json = await detailP;
    if (json.error) throw new Error(json.error);
    const d = json.data as BomListItem & { lines: BomLineRow[]; note?: string; sizes?: BomSizeRow[] };
    const code = d.bom_code || bomCode || "";
    const mapPiece = (pj: { data?: Array<Record<string, unknown>> }): PieceLine[] =>
      ((pj.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id), job_id: (r.job_id as string) ?? null, job_name: String(r.job_name ?? ""),
        rate: Number(r.rate) || 0, note: (r.note as string) ?? "", is_detail: !!r.is_detail, qty_per: Number(r.qty_per) || 1,
      }));
    const mapLabor = (lj: { data?: Array<Record<string, unknown>> }): LaborLine[] =>
      ((lj.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id), craftsman_id: (r.craftsman_id as string) ?? null, craftsman_name: (r.craftsman_name as string) ?? "",
        rate: Number(r.rate) || 0, note: (r.note as string) ?? "",
      }));
    // ถ้ายังไม่ได้ยิง (ไม่รู้ code ตั้งแต่ต้น) ค่อยยิงตอนนี้ ; ถ้ายิงไปแล้วก็แค่รอผล (ขนานกับ detail ไปแล้ว)
    let piecework: PieceLine[] = [];
    let labor: LaborLine[] = [];
    try { piecework = mapPiece(pieceP ? await pieceP : (code ? await apiFetch(`/api/bom/piecework?bom_code=${enc(code)}`).then((r) => r.json()) : {})); } catch { /* ignore */ }
    try { labor = mapLabor(laborP ? await laborP : (code ? await apiFetch(`/api/bom/labor-rates?bom_code=${enc(code)}`).then((r) => r.json()) : {})); } catch { /* ignore */ }
    return {
      id: d.id, bom_code: d.bom_code ?? "", product_sku: d.product_sku ?? "", product_name: d.product_name ?? "", product_image: null,
      version: d.version ?? "v1", bom_type: d.bom_type ?? "normal", status: d.status ?? "draft", note: d.note ?? "",
      lines: mapLines(d.lines), sizes: d.sizes ?? [], piecework, labor,
    };
  };

  const fetchVersions = useCallback(async (sku: string): Promise<BomVersionRow[]> => {
    if (!sku) { setVersions([]); return []; }
    try {
      const res = await apiFetch(`/api/bom/versions?product_sku=${encodeURIComponent(sku)}`);
      const j = await res.json();
      const v = (j.data ?? []) as BomVersionRow[];
      setVersions(v); return v;
    } catch { setVersions([]); return []; }
  }, []);

  // ---- open create ----
  const openCreate = () => { setForm(emptyForm()); setVersions([]); setDirty(false); setFormErr(null); };

  // ---- open edit (โหลด header + lines) ----
  const openEdit = async (row: BomListItem) => {
    setFormErr(null);
    // optimistic: โชว์หัวฟอร์มทันทีจากข้อมูลในแถว (ไม่ต้องรอโหลด) → modal เปิดเร็วทันที
    setForm({
      ...emptyForm(),
      id: row.id, bom_code: row.bom_code ?? "", product_sku: row.product_sku ?? "", product_name: row.product_name ?? "",
      product_image: row.product_image ?? null, version: row.version ?? "v1", bom_type: row.bom_type ?? "normal",
      status: row.status ?? "draft",
    });
    setVersions([]); setDirty(false); setLoadingDetails(true);
    void fetchVersions(row.product_sku ?? "");
    try {
      const f = await loadFormById(row.id, row.bom_code ?? undefined);
      // เติมรายละเอียดที่โหลดมา — ถ้าผู้ใช้พิมพ์แก้หัวระหว่างโหลด (dirty) คงค่าหัวไว้ เติมเฉพาะวัตถุดิบ/ค่าแรง
      setForm((cur) => {
        if (!cur || cur.id !== row.id) return cur;   // ปิด/เปลี่ยนสูตรไปแล้ว
        if (dirtyRef.current) return { ...cur, lines: f.lines, sizes: f.sizes, piecework: f.piecework, labor: f.labor, note: cur.note || f.note };
        return f;
      });
    } catch (e) { setFormErr(e instanceof Error ? e.message : "โหลดสูตรไม่ได้"); }
    finally { setLoadingDetails(false); }
  };

  // เปิดสูตรของ SKU อัตโนมัติ (ใช้ตอนเปิดหน้านี้ใน popup จากแผงรายละเอียดสั่งงาน: ?open=<sku>)
  const openBySku = async (sku: string, thenNewVersion = false, skuName = "") => {
    setLoadingForm(true); setFormErr(null); setForm(emptyForm()); setVersions([]);
    try {
      const vers = await fetchVersions(sku);
      const target = vers.find((v) => v.is_default) ?? vers[0];
      if (!target) {
        // ยังไม่มีสูตร → เปิดฟอร์มสร้างใหม่ที่เติม "สินค้าที่ผลิต" + รหัสสูตรมาให้แล้ว (ไม่ปล่อยช่องว่าง)
        setForm({ ...emptyForm(), product_sku: sku, product_name: skuName, bom_code: verCode(sku, 1) });
        setFormErr(`ยังไม่มีสูตร (BOM) ของ ${sku} — กรอกวัตถุดิบแล้วกดบันทึกเพื่อสร้างสูตรใหม่ได้เลย`);
        return;
      }
      const f = await loadFormById(target.id);
      setForm(f); setDirty(false);
      // มาจากปุ่ม "+ เพิ่ม version" (?newver=1) และสินค้ามีสูตรอยู่แล้ว → ถามเลยว่าจะคัดลอกจากเวอร์ชั่นไหน/เริ่มว่าง
      if (thenNewVersion) setNewVerOpen(true);
    } catch (e) { setFormErr(e instanceof Error ? e.message : "โหลดสูตรไม่ได้"); }
    finally { setLoadingForm(false); }
  };
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const sku = sp.get("open");
    const bomId = sp.get("bom");   // เปิดสูตรตรงตัว (จากหน้ารวม /master/bom/sku-sync)
    if (bomId) {
      setLoadingForm(true); setFormErr(null); setForm(emptyForm());
      loadFormById(bomId).then((f) => { setForm(f); setDirty(false); }).catch((e) => setFormErr(e instanceof Error ? e.message : "โหลดสูตรไม่ได้")).finally(() => setLoadingForm(false));
    } else if (sku) void openBySku(sku, sp.get("newver") === "1", sp.get("name") ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // สลับไปดู/แก้เวอร์ชั่นอื่นของสินค้าเดียวกัน
  const switchVersion = async (id: string) => {
    if (id === form?.id) return;
    if (dirty && !confirm("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการสลับเวอร์ชั่นโดยไม่บันทึกหรือไม่?")) return;
    setLoadingForm(true); setFormErr(null);
    try { const f = await loadFormById(id); setForm(f); setDirty(false); }
    catch (e) { setFormErr(e instanceof Error ? e.message : "โหลดเวอร์ชั่นไม่ได้"); }
    finally { setLoadingForm(false); }
  };

  // เลือกสินค้า → auto-fill รหัส/เวอร์ชั่น (เฉพาะตอนสร้างใหม่)
  const onPickProduct = async (sku: string, name: string, image?: string | null) => {
    patchForm({ product_sku: sku, product_name: name, product_image: image ?? null });
    const vers = await fetchVersions(sku);
    if (form && form.id == null) {
      const n = vers.length ? Math.max(...vers.map((v) => verNum(v.version))) + 1 : 1;
      patchForm({ version: `v${n}`, bom_code: verCode(sku, n) });
    }
  };

  // สร้างเวอร์ชั่นใหม่ (คัดลอกจากเวอร์ชั่นเดิม หรือ เริ่มว่าง)
  const makeNewVersion = async (copyId: string | null) => {
    if (!form) return;
    const sku = form.product_sku;
    if (!sku) { setFormErr("ต้องเลือกสินค้าก่อนจึงสร้างเวอร์ชั่นได้"); setNewVerOpen(false); return; }
    const n = versions.length ? Math.max(...versions.map((v) => verNum(v.version))) + 1 : verNum(form.version) + 1;
    let lines: EditorLine[] = []; let sizes: BomSizeRow[] = []; let piecework: PieceLine[] = []; let labor: LaborLine[] = [];
    if (copyId) { try { const f = await loadFormById(copyId); lines = f.lines; sizes = f.sizes; piecework = f.piecework.map((p) => ({ ...p, id: undefined })); labor = f.labor.map((x) => ({ ...x, id: undefined })); } catch { /* ignore */ } }
    setForm({
      id: null, product_sku: sku, product_name: form.product_name, product_image: form.product_image, version: `v${n}`, bom_code: verCode(sku, n),
      bom_type: form.bom_type, status: "active", note: "", lines, sizes, piecework, labor,
    });
    setDirty(true); setNewVerOpen(false); setCopyFromId("");
  };

  // ลบเวอร์ชั่นปัจจุบัน (เก็บเข้าคลัง)
  const deleteVersion = async () => {
    if (!form?.id) return;
    if (!confirm(`ลบเวอร์ชั่น "${form.version}" (${form.bom_code})? — ย้ายเข้าคลังเก็บ กู้คืนได้ภายหลัง`)) return;
    try {
      const res = await apiFetch(`/api/bom/${form.id}`, { method: "DELETE" });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      toast.success("ลบเวอร์ชั่นแล้ว"); tellHost({ saved: true });
      const remain = await fetchVersions(form.product_sku);
      const other = remain.find((v) => v.id !== form.id);
      if (other) { await switchVersion(other.id); } else { setForm(null); }
      refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
  };

  // ตั้งเวอร์ชั่นนี้เป็น default (MO ดึงไปใช้)
  const setDefault = async () => {
    if (!form?.id) return;
    try {
      const res = await apiFetch(`/api/bom/${form.id}/set-default`, { method: "POST" });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      toast.success("ตั้งเป็นเวอร์ชั่นหลัก (default) แล้ว"); tellHost({ saved: true });
      await fetchVersions(form.product_sku);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ตั้ง default ไม่สำเร็จ"); }
  };
  const curIsDefault = !!versions.find((v) => v.id === form?.id)?.is_default;

  const patchForm = (p: Partial<FormState>) => { setForm((f) => (f ? { ...f, ...p } : f)); setDirty(true); };

  const closeForm = () => {
    if (dirty && !confirm("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?")) return;
    setForm(null); setDirty(false); setFormErr(null);
  };

  // ---- save ----
  const save = async () => {
    if (!form) return;
    if (!form.bom_code.trim()) { setFormErr("กรุณาระบุรหัสสูตร"); return; }
    setSaving(true); setFormErr(null);
    const payload = {
      bom_code: form.bom_code.trim(), product_sku: form.product_sku || null, product_name: form.product_name || null,
      version: form.version, bom_type: form.bom_type, status: form.status, note: form.note || null,
      lines: form.lines.map((l, i) => ({
        slot_code: l.slot_code, component_sku: l.component_sku || null, component_name: l.component_name || null,
        qty: l.qty, uom: l.uom || null, waste_percent: l.waste_percent, is_optional: l.is_optional,
        sequence: i + 1, source: l.source ?? "manual", odoo_bom_line_id: l.odoo_bom_line_id ?? null,
        calc_mode: l.cut_block_id ? "block" : "manual", cut_block_id: l.cut_block_id, cut_block_code: l.cut_block_code || null, piece_name: l.piece_name?.trim() || null,
        pieces: l.pieces, cut_width: l.cut_width, cut_length: l.cut_length,
        face_width_cm: l.face_width_cm, sheet_width: l.sheet_width || null, sheet_length: l.sheet_length || null,
        material_type: l.material_type || null,
        size_variant: l.size_variant, size_dim: l.size_dim, size_values: l.size_values,
        no_rotate: !!l.no_rotate,
        supply_form: l.supply_form ?? null,
        shape: l.shape ?? null,
        sku_ack: l.sku_ack ?? null,
      })),
      sizes: form.sizes,
    };
    try {
      const res = form.id
        ? await apiFetch(`/api/bom/${form.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        : await apiFetch("/api/bom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      // บันทึกงานเหมารายชิ้น (ตารางที่ 2) + ค่าแรงผลิต — ไม่ให้พังทั้งการบันทึก BOM แต่ต้องเตือนถ้าล้มเหลว
      try {
        const pw = await apiFetch("/api/bom/piecework", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bom_code: form.bom_code.trim(), lines: form.piecework }) });
        const pwj = await pw.json().catch(() => ({}));
        if (pwj?.error) throw new Error("งานเหมา: " + pwj.error);
        const lb = await apiFetch("/api/bom/labor-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bom_code: form.bom_code.trim(), rates: form.labor }) });
        const lbj = await lb.json().catch(() => ({}));
        if (lbj?.error) throw new Error("ค่าแรงผลิต: " + lbj.error);
      } catch (e) { toast.error("บันทึก BOM แล้ว แต่บันทึกค่าแรง/งานเหมาไม่สำเร็จ — " + (e instanceof Error ? e.message : "")); }
      toast.success(form.id ? "บันทึกสูตรแล้ว" : "สร้างสูตรใหม่แล้ว");
      setDirty(false); tellHost({ saved: true, dirty: false });
      refresh();
      // ไม่ปิดหน้าต่าง — โหลดข้อมูลล่าสุดมาแสดงต่อ (รองรับสร้างใหม่ → เข้าสู่โหมดแก้)
      const savedId = form.id ?? (json.id as string | undefined);
      if (savedId) { try { const f = await loadFormById(savedId); setForm(f); } catch { /* คงฟอร์มเดิมไว้ */ } }
    } catch (e) { setFormErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  // ---- archive ----
  const doArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const res = await apiFetch(`/api/bom/${archiveTarget.id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      toast.success("ย้ายสูตรเข้าคลังเก็บแล้ว");
      setArchiveTarget(null);
      refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
    finally { setArchiving(false); }
  };

  const columns: ColumnDef<BomListItem>[] = useMemo(() => [
    { id: "bom_code", accessorKey: "bom_code", header: "รหัสสูตร", size: 150,
      cell: ({ getValue }) => <code className="font-mono text-xs text-slate-700">{getValue() as string}</code> },
    { id: "product_sku", accessorKey: "product_sku", header: "สินค้า", size: 300,
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <span className="relative group/bimg shrink-0">
            {row.original.product_image
              ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={row.original.product_image} alt="" className="w-9 h-9 rounded-md object-cover border border-slate-100 bg-slate-50 cursor-zoom-in" />
              : <span className="w-9 h-9 rounded-md border border-slate-100 bg-slate-50 flex items-center justify-center text-slate-300 text-sm">📦</span>}
            {row.original.product_image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={row.original.product_image} alt="" className="hidden group-hover/bimg:block absolute z-50 left-0 top-10 w-48 h-48 object-contain rounded-lg border border-slate-200 bg-white shadow-xl p-1.5" />}
          </span>
          <div className="min-w-0">
            <code className="text-[10px] text-slate-400 font-mono">{row.original.product_sku}</code>
            <div className="text-sm text-slate-700 truncate">{row.original.product_name}</div>
          </div>
        </div>
      ) },
    { id: "version", accessorKey: "version", header: "เวอร์ชัน", size: 80 },
    { id: "line_count", accessorKey: "line_count", header: "วัตถุดิบ", size: 90,
      cell: ({ getValue }) => <span className="tabular-nums text-sm">{getValue() as number} รายการ</span> },
    { id: "status", accessorKey: "status", header: "สถานะ", size: 110,
      cell: ({ getValue }) => {
        const s = STATUS[(getValue() as string) ?? "draft"] ?? STATUS.draft;
        return <span className={`text-xs px-2 py-0.5 rounded ${s.cls}`}>{s.label}</span>;
      } },
    { id: "source", accessorKey: "source", header: "ที่มา", size: 90,
      cell: ({ getValue }) => {
        const v = getValue() as string;
        return v === "odoo"
          ? <span className="text-xs px-2 py-0.5 rounded bg-violet-50 text-violet-700">Odoo</span>
          : <span className="text-xs px-2 py-0.5 rounded bg-slate-50 text-slate-500">มือ</span>;
      } },
  ], []);

  if (!canView) return <AccessDenied />;

  const isCreate = form?.id == null;

  return (
    <>
      {!embed && (
      <div className="max-w-7xl mx-auto px-6 py-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-800">📐 BOM — สูตรการผลิต</h1>
            <p className="text-sm text-slate-500 mt-0.5">หัวสูตร + รายการวัตถุดิบในชุดเดียว — คลิกแถวเพื่อแก้</p>
          </div>
          {canCreate && (
            <button onClick={openCreate}
              className="h-9 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700">＋ สร้างสูตรใหม่</button>
          )}
        </div>

        <DataTable
          tableId="bom-headers"
          data={[]}
          columns={columns}
          serverFetch={serverFetch}
          serverRefreshKey={refreshKey}
          searchableKeys={["bom_code", "product_sku", "product_name"]}
          searchPlaceholder="ค้นหา รหัสสูตร / SKU / ชื่อสินค้า..."
          exportFilename="bom-list"
          exportEntityType="bom"
          canCheck={(p) => can(p as Parameters<typeof can>[0])}
          onRowClick={canEdit ? openEdit : undefined}
          rowActions={canEdit ? [
            { label: "แก้สูตร", icon: "✏", onClick: openEdit },
            { label: "ย้ายเข้าคลังเก็บ", icon: "🗑", variant: "danger", onClick: (r) => setArchiveTarget(r) },
          ] : []}
          pageSize={20}
        />
      </div>
      )}

      {/* ---- BOM editor modal (header + lines) — embed=1 (ใน iframe) → เต็มกรอบ ไม่ซ้อน modal ---- */}
      <ERPModal
        open={form !== null}
        onClose={() => !saving && closeForm()}
        size="xl"
        embedded={embed}
        hasUnsavedChanges={dirty}
        title={isCreate ? t("สร้างสูตรการผลิตใหม่", "New BOM") : t(`แก้สูตร: ${form?.bom_code ?? ""}`, `Edit BOM: ${form?.bom_code ?? ""}`)}
        footer={
          <>
            {!embed && <button onClick={closeForm} disabled={saving}
              className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-50">{t("ยกเลิก", "Cancel")}</button>}
            <button onClick={save} disabled={saving || !canEdit}
              className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}
            </button>
          </>
        }
      >
        {loadingForm ? (
          <LoadingState label={t("กำลังโหลดสูตร...", "Loading BOM...")} boxClassName="py-12 text-center text-slate-400" />
        ) : form && (
          <div className="space-y-2">
            {formErr && <div className="px-3 py-1.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">⚠ {formErr}</div>}
            {loadingDetails && <div className="px-3 py-1.5 bg-blue-50 border border-blue-100 rounded-lg text-xs text-blue-600">⏳ {t("กำลังโหลดวัตถุดิบ/ค่าแรง…", "Loading materials/labor…")}</div>}

            {/* หัวสูตรแถวเดียว (แบบ C · 2026-12-04) — กด "แก้หัวสูตร" เปิดช่องทั้งหมด · สูตรใหม่/ยังไม่เลือกสินค้า = เปิดให้เลย */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
              {form.product_image && /^(https?:)?\//.test(form.product_image)
                ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={form.product_image} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-slate-100 object-cover" />
                : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><Icon name="list" /></div>}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-sm font-semibold text-slate-800">{form.bom_code || t("(ยังไม่มีรหัส)", "(no code yet)")}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS[form.status]?.cls ?? "bg-slate-100 text-slate-600"}`}>{t(STATUS[form.status]?.label ?? form.status, STATUS_EN[form.status] ?? form.status)}</span>
                  {curIsDefault && <span className="text-[11px] text-amber-500">★ {t("หลัก", "main")}</span>}
                </div>
                <div className="truncate text-xs text-slate-500">{form.product_sku ? `${form.product_sku} · ${form.product_name}` : t("ยังไม่ได้เลือกสินค้า", "No product picked yet")}</div>
              </div>
              <div className="flex w-full items-center gap-1 sm:w-56">
                    <select
                      value={form.id ?? "__cur__"}
                      onChange={(e) => { const v = e.target.value; if (v === "__add__") setNewVerOpen(true); else if (v !== "__cur__" && v !== form.id) switchVersion(v); }}
                      className="h-8 flex-1 min-w-0 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                      {form.id && !versions.some((v) => v.id === form.id) && <option value={form.id}>{form.version} {t("(กำลังแก้)", "(editing)")}</option>}
                      {versions.map((v) => <option key={v.id} value={v.id}>{v.version}{v.is_default ? " ★" : ""}{v.id === form.id ? t(" (กำลังแก้)", " (editing)") : ""}</option>)}
                      {!form.id && <option value="__cur__">{form.version} {t("(ใหม่)", "(new)")}</option>}
                      {form.product_sku && <option value="__add__">{t("＋ เวอร์ชั่นใหม่...", "＋ New version...")}</option>}
                    </select>
                    {form.id && canEdit && (
                      <button type="button" onClick={setDefault} title={t("ตั้งเป็นเวอร์ชั่นหลัก (default) — MO จะดึงไปใช้", "Set as the main version — MOs will use it")}
                        className={`h-8 w-8 shrink-0 flex items-center justify-center border border-slate-200 rounded-lg ${curIsDefault ? "text-amber-500" : "text-slate-300 hover:text-amber-500 hover:bg-amber-50"}`}>{curIsDefault ? "★" : "☆"}</button>
                    )}
                    {form.id && canEdit && (
                      <button type="button" onClick={deleteVersion} title={t("ลบเวอร์ชั่นนี้ (เก็บเข้าคลัง)", "Delete this version (archived)")}
                        className="h-8 w-8 shrink-0 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 border border-slate-200 rounded-lg"><Icon name="delete" /></button>
                    )}
                </div>
              {form.product_sku && (
                <button type="button" onClick={() => setHeadOpen((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium ${headOpen ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <Icon name="edit" /> {headOpen ? t("ซ่อนหัวสูตร", "Hide header") : t("แก้หัวสูตร", "Edit header")}
                </button>
              )}
            </div>
            {(headOpen || !form.product_sku) && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div>
                  <span className="text-[11px] text-slate-500">{t("สินค้าที่ผลิต", "Product made")}</span>
                  <div className="mt-0.5">
                    <ComponentPicker sku={form.product_sku} name={form.product_name} imageKey={form.product_image} placeholder={t("— เลือกสินค้าที่ผลิต —", "— Pick the product —")}
                      onPick={(c) => onPickProduct(c.code, c.name, c.image_key)} />
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">{t("รหัสสูตร — ตั้งอัตโนมัติ", "BOM code — automatic")}</span>
                    <input value={form.bom_code} onChange={(e) => patchForm({ bom_code: e.target.value })}
                      placeholder={t("เลือกสินค้าก่อน ระบบตั้งให้", "Pick the product first")}
                      className="w-full h-8 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">{t("สถานะ", "Status")}</span>
                    <select value={form.status} onChange={(e) => patchForm({ status: e.target.value })}
                      className="w-full h-8 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                      {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{t(l, STATUS_EN[v] ?? l)}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">{t("หมายเหตุ", "Note")}</span>
                    <input value={form.note} onChange={(e) => patchForm({ note: e.target.value })}
                      className="w-full h-8 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </label>
                </div>
              </div>
            )}

            {/* แถบหัวข้อติดบน — กดแล้วเลื่อนไปหัวข้อ · เลื่อนเองแถบตาม · จำหัวข้อล่าสุด */}
            <div className="sticky top-0 z-20 -mx-1 bg-white/95 px-1 py-1.5 backdrop-blur border-b border-slate-100">
              <SectionJumpNav variant="chips" sections={navSections} activeId={spy.activeId} onJump={spy.jump} />
            </div>

            <section id="bom-sec-mat" className="scroll-mt-14 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Icon name="list" /> {t("รายการวัตถุดิบ", "Materials")}</h3>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => setPullFabricOpen(true)} title={t("เลือกการคำนวณที่บันทึกไว้ในหน้าคิดผ้า แล้วเพิ่มชิ้นตัดเป็นบรรทัดผ้า", "Pick a saved fabric calculation and add its pieces as fabric lines")}
                      className="inline-flex h-8 items-center gap-1 px-3 text-xs font-medium border border-emerald-200 text-emerald-700 rounded-lg hover:bg-emerald-50"><Icon name="cut" /> {t("ดึงผ้าจากหน้าคิดผ้า", "From fabric calculator")}</button>
                    <button type="button" onClick={() => setPullSheetOpen(true)} title={t("ดึงกว้าง/ยาว/จำนวนจากตีราคาในใบงานออกแบบ (วัตถุดิบใส่ทีหลัง)", "Pull W/L/qty from a design sheet's costing (materials picked later)")}
                      className="h-8 px-3 text-xs font-medium border border-indigo-200 text-indigo-700 rounded-lg hover:bg-indigo-50">🧬 {t("ดึงจาก Design Sheet", "From Design Sheet")}</button>
                    <button type="button" onClick={() => setCopyOpen(true)}
                      className="h-8 px-3 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600">📋 {t("คัดลอก BOM", "Copy BOM")}</button>
                  </div>
                )}
              </div>
              <BomLineEditor lines={form.lines} onChange={(lines) => patchForm({ lines })} readonly={!canEdit} sizes={form.sizes.map((s) => s.label)} skuCode={form.product_sku || null} />
            </section>

            <section id="bom-sec-size" className="scroll-mt-14 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-slate-700">📐 {t("ไซส์", "Sizes")}</span>
                {form.sizes.length === 0 && <span className="text-[11px] text-slate-400">{t("ไม่มีไซส์ (สูตรนี้ใช้ขนาดเดียว)", "No sizes (single size)")}</span>}
                {form.sizes.map((s, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {s.label}
                    {canEdit && <button type="button" onClick={() => patchForm({ sizes: form.sizes.filter((_, j) => j !== i) })} className="text-indigo-400 hover:text-rose-500">✕</button>}
                  </span>
                ))}
                {canEdit && (
                  <input placeholder={t("+ พิมพ์ไซส์เอง (เช่น 40\" / M) แล้ว Enter", "+ Type a size (e.g. 40\" / M), Enter")} className="h-7 px-2 text-xs border border-slate-200 rounded-lg w-44 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const v = (e.target as HTMLInputElement).value.trim(); if (v && !form.sizes.some((s) => s.label === v)) { patchForm({ sizes: [...form.sizes, { label: v, sort: form.sizes.length }] }); (e.target as HTMLInputElement).value = ""; } } }} />
                )}
                {canEdit && (
                  <select value="" title={t("เลือกชุดไซส์มาตรฐาน — ระบบจะเพิ่มให้ทั้งชุด", "Pick a standard size set — adds the whole set")}
                    onChange={(e) => {
                      const t = sizeTemplates.find((x) => x.id === e.target.value); if (!t) return;
                      const add = t.labels.filter((l) => !form.sizes.some((s) => s.label === l)).map((l, i) => ({ label: l, sort: form.sizes.length + i }));
                      if (add.length) patchForm({ sizes: [...form.sizes, ...add] });
                    }}
                    className="h-7 px-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-600 bg-white">
                    <option value="">{t("＋ ใช้ชุดไซส์มาตรฐาน…", "＋ Use a standard size set…")}</option>
                    {sizeTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                )}
                {canEdit && <a href="/admin/size-templates" target="_blank" rel="noopener" className="text-[11px] text-blue-600 hover:underline whitespace-nowrap">⚙️ {t("จัดการชุดไซส์", "Manage size sets")}</a>}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                {form.sizes.length > 0
                  ? t("ขั้นต่อไป: ที่บรรทัดวัตถุดิบ ติ๊กช่อง “ผันไซส์” เฉพาะตัวที่ค่าต่างกันตามไซส์ (เช่น ความยาว) แล้วกรอกค่าต่อไซส์ในตารางด้านล่าง", "Next: on material lines, set “By size” for values that change by size (e.g. length), then fill the per-size table below")
                  : t("ไซส์ = ใช้เมื่อสินค้านี้มีหลายขนาด · เพิ่มไซส์ที่นี่ก่อน แล้วค่อยตั้งค่าต่อไซส์ที่บรรทัดวัตถุดิบ (ถ้าใช้ขนาดเดียว ข้ามได้)", "Sizes = when this product comes in several sizes · add sizes here, then set per-size values on lines (skip if single size)")}
              </p>
            </section>

            {/* งานเหมารายชิ้น — ล็อกดูอย่างเดียว จนกด "แก้ไข" (กันแก้พลาด) */}
            <section id="bom-sec-piece" className="scroll-mt-14 pt-3 border-t border-slate-100">
              {canEdit && (
                <div className="flex justify-end mb-1">
                  <button type="button" onClick={() => setPieceEdit((v) => !v)}
                    className={`h-7 px-2.5 text-xs font-medium rounded-lg border ${pieceEdit ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
                    {pieceEdit ? t("🔒 ล็อก (ดูอย่างเดียว)", "🔒 Lock (view only)") : t("✏️ แก้ไขงานเหมา", "✏️ Edit piecework")}
                  </button>
                </div>
              )}
              <PieceworkLines value={form.piecework} onChange={(piecework) => patchForm({ piecework })} readonly={!canEdit || !pieceEdit} />
            </section>

            <section id="bom-sec-labor" className="scroll-mt-14 pt-3 border-t border-slate-100">
              <LaborRates value={form.labor} onChange={(labor) => patchForm({ labor })} readonly={!canEdit} bomCode={form.bom_code} />
            </section>

            {canCost && (
              <section id="bom-sec-cost" className="scroll-mt-14 pt-3 border-t border-slate-100">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Icon name="calc" /> {t("สรุปต้นทุนต่อชิ้น", "Cost per unit")}</h3>
                <BomCostSummary lines={form.lines} piecework={form.piecework} labor={form.labor} />
              </section>
            )}

            {form.product_sku && (
              <section id="bom-sec-work" className="scroll-mt-14 pt-3 border-t border-slate-100">
  {form.product_sku && <WorkInstructionPanel sku={form.product_sku} editable={canEdit} refreshKey={refreshKey} onAfterBomEdit={() => refresh()} bomSkus={form.lines.map((l) => l.component_sku).filter(Boolean) as string[]}
              onAddMaterials={canEdit ? (mats) => {
                const newLines = mats.map((m) => ({ ...emptyLine(), component_sku: m.code, component_name: m.name, qty: 1 }));
                patchForm({ lines: [...form.lines, ...newLines] });
                toast.success(`เพิ่มวัตถุดิบจากสเปก ${newLines.length} รายการลง BOM แล้ว — กรอกจำนวน/บล็อกตัดต่อ`);
              } : undefined} />}
              </section>
            )}

            {pullFabricOpen && <PullFabricCalcModal open={pullFabricOpen} onClose={() => setPullFabricOpen(false)} productSku={form.product_sku || null}
              onImport={(added, name) => {
                const prev = form.lines;
                patchForm({ lines: [...prev, ...added] });
                toast.undo(t(`เพิ่มผ้าจาก “${name}” ${added.length} บรรทัดแล้ว`, `Added ${added.length} fabric lines from “${name}”`), () => patchForm({ lines: prev }));
              }} />}

            {copyOpen && <CopyBomModal open={copyOpen} onClose={() => setCopyOpen(false)}
              onCopy={(copied) => patchForm({ lines: [...form.lines, ...copied] })} />}

            {pullSheetOpen && <PullSheetCostModal open={pullSheetOpen} onClose={() => setPullSheetOpen(false)}
              defaultSearch={form.product_name || undefined}
              onImport={(imported) => {
                patchForm({ lines: [...form.lines, ...imported] });
                toast.success(t(`ดึงจาก Design Sheet ${imported.length} บรรทัดเข้าสูตรแล้ว — เลือกวัตถุดิบจริงต่อได้เลย`, `Pulled ${imported.length} lines from the design sheet — now pick the real materials`));
              }} />}
          </div>
        )}
      </ERPModal>

      {/* ---- archive confirm ---- */}
      <ConfirmDialog
        open={archiveTarget !== null}
        onClose={() => !archiving && setArchiveTarget(null)}
        onConfirm={doArchive}
        loading={archiving}
        variant="danger"
        title="ย้ายสูตรเข้าคลังเก็บ?"
        message={`สูตร "${archiveTarget?.bom_code ?? ""}" และรายการวัตถุดิบทั้งหมดจะถูกซ่อน (กู้คืนได้ภายหลัง)`}
        confirmText="ย้ายเข้าคลังเก็บ"
      />

      {/* ---- new version popup ---- */}
      <ERPModal open={newVerOpen} onClose={() => { setNewVerOpen(false); setCopyFromId(""); }} size="sm"
        title="สร้างเวอร์ชั่นใหม่"
        footer={
          <>
            <button onClick={() => { setNewVerOpen(false); setCopyFromId(""); }}
              className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ยกเลิก</button>
            <button onClick={() => makeNewVersion(copyFromId || null)}
              className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700">สร้าง</button>
          </>
        }>
        <div className="space-y-3 text-sm">
          <p className="text-slate-600">เวอร์ชั่นใหม่ของสินค้า <code className="text-xs">{form?.product_sku}</code></p>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">เริ่มจาก</span>
            <select value={copyFromId} onChange={(e) => setCopyFromId(e.target.value)}
              className="w-full h-9 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">เริ่มใหม่ (ว่าง)</option>
              {versions.map((v) => <option key={v.id} value={v.id}>คัดลอกจาก {v.version}</option>)}
            </select>
          </label>
          <p className="text-[11px] text-slate-400">ระบบจะตั้งรหัส/เวอร์ชั่นถัดไปให้อัตโนมัติ แล้วกด &ldquo;บันทึก&rdquo; เพื่อสร้างจริง</p>
        </div>
      </ERPModal>
    </>
  );
}
