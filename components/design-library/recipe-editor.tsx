"use client";

/**
 * 📚 Design Library — หน้าปรับสูตร (/master/design-library/recipe/[id])
 *
 * รูปแม่แบบ (สลับ รูปจริง / Vector) · กดตรงไหนก็ได้ = เพิ่มจุด → เลือกหมวด → เลือกของ (PickPanel) · ลากจุดย้ายได้
 * ขนาด · สีอะไหล่ทั้งใบ · คำเตือน (กฎห้ามคู่ + วัสดุหมด/เหลือน้อย) · วาดช่อง 4 ฝั่ง (PocketEditor)
 * Prompt 3 ชุด (คัดลอก) · ใบสรุป PDF (/print/design-library/[id]) · รูปที่ได้จาก GPT แยกตามชุดมุม เวอร์ชันซ้อน + ใครอัป
 * ชุดสี (รอบ 5): ColorwayBar สลับชุดสี → รูป/จุด/prompt/รูป GPT/ใบสรุป ทั้งหน้าแสดงตามชุดสีที่เลือก · แก้จุดตอนอยู่ชุดสีอื่น = เก็บเป็นของชุดสีนั้น
 * เปลี่ยนเป็นสินค้าจริง (รอบ 5 ช่วง 4): ToProductModal ตรวจความพร้อม → พาไปตัวสร้าง SKU / สร้างสูตร BOM เดิมของใบงาน (ไม่เขียนข้อมูลเอง)
 * ส่งเป็นใบงานออกแบบ (รอบ 5 ช่วง 3): SendToSheetModal (ใบใหม่ / ใบเดิม / ใบอื่น) · ป้ายลิงก์ใบงานใต้ชื่อสูตร
 * ทุนประมาณ (รอบ 5 ช่วง 2): CostPanel เฉพาะ products.cost.view · ใบสั่งทำตัวอย่างให้ช่าง /print/design-library/[id]/techpack (แม่แบบเอกสาร dl_techpack)
 * บันทึกด้วย SaveBar กลาง (ถามก่อนออกถ้ายังไม่บันทึก) → POST /api/design-library/actions save_recipe
 * สิทธิ์: ดู design_library.view · แก้ design_library.edit (ไม่มีสิทธิ์ = ดูอย่างเดียว)
 * รอบ 8 (เจ้าของเลือก 2026-11-15): เลือกหลายจุด (Shift+คลิก / ลากคลุม → แถบกลุ่ม คัดลอก/ทำซ้ำ/ลบ/ลากย้ายทั้งกลุ่ม)
 *   มุมเพิ่ม (ViewTabs — ปักจุดบนรูปหลัง/ข้าง/ด้านใน) · ส่วนเสริมปักบนรูป (ป้าย A1) · โลโก้ขนาดจริงบนรูป (ใช้กรอบขอบกระเป๋าจากแท็บขนาดและช่อง)
 *   ตรวจก่อนส่งเพิ่ม (recipeChecks: โลโก้ไม่มีวิธี/แบบ/ขนาด/ไฟล์ · ส่วนเสริมไม่มีรูป)
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { askLeaveUnsaved } from "@/components/modal/ask-dialog";
import { SaveBar } from "@/components/save-bar";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { useFileDrop } from "@/components/file-drop";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import {
  allSkuIds, applyColorway, bodyPickOf, categoryOf, chosenRenders, cleanSpec, colorwayLabel, logoWarnings, pickInfo, RENDER_VIEWS, ruleHits, setColorwayPick, sizeKnown, skuIdOf, stockHits, toStudioParams,
  MAX_PINS, nudgePos, offsetPos, PANELS, type Pin, type PinCopy, type Spec,
  applyFrameSize, bagTypeOf, depthFromFrame, frameMismatchPct, FRAME_MISMATCH_WARN, heightFromFrame,
  accessoryLabel, frameForImage, logoBoxPct, pinExtraText, pinsToClipboard, placeGroup, recipeChecks, type AccessoryPick, type ViewImage,
} from "@/lib/design-library";
import { PATTERN_SCHEMA } from "@/lib/pattern-project";
import { apiFetch } from "@/lib/api";
import { PickPanel, PickThumb } from "./pick-panel";
import { PocketEditor } from "./pocket-editor";
import { HandleCountPills, HandleSizeFields } from "./template-form";
import { SizeFrameStep } from "./size-frame";
import { ColorwayBar, ColorwayTable } from "./colorways";
import { CostPanel } from "./cost-panel";
import type { MaterialInfo } from "@/lib/design-library-cost";
import { fmtLen, LenInput, UnitToggle, useLenUnit } from "./units";
import { SendToSheetModal, sheetHref } from "./send-to-sheet";
import { ToProductModal } from "./to-product";
import { PromptsPanel } from "./prompts-panel";
import { useHistory, usePinShortcuts } from "./pin-shortcuts";
import { ScrollTabs } from "@/components/scroll-tabs";
import { AccessoriesCard } from "./accessories";
import { ViewTabs } from "./views";
import { autoSyncSheet } from "./sheet-autosync";

/** หัวข้อล่างของหน้าสูตร (รอบ 7: เป็นแท็บ · จำแท็บล่าสุดในเครื่อง) */
type LowerTab = "size" | "cost" | "prompt" | "renders";
const TAB_KEY = "dl-recipe-tab";
import { api, compareHref, img, newId, printHref, techpackHref, thaiDate, tplHref, type Recipe, type RecipeBundle, type Render } from "./shared";

export function RecipeEditor({ id }: { id: string }) {
  const toast = useToast();
  const canEdit = usePermission("design_library.edit");
  const [b, setB] = useState<RecipeBundle | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [spec, setSpec] = useState<Spec | null>(null);
  const [meta, setMeta] = useState({ name: "", note: "" });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [multi, setMulti] = useState<number[]>([]);   // รอบ 8: เลือกหลายจุด (≥ 2 = แถบกลุ่มแทนป๊อป)
  const [placing, setPlacing] = useState<string | null>(null);   // ส่วนเสริมที่รอปักบนรูป
  const [viewId, setViewId] = useState("");   // มุมที่ดูอยู่ ("" = รูปหลัก)
  const [showLogo, setShowLogo] = useState(true);   // โลโก้ขนาดจริงบนรูป
  const tabsRef = useRef<HTMLDivElement>(null);
  const [vector, setVector] = useState(false);
  const [stock, setStock] = useState<Record<string, number>>({});
  const [materials, setMaterials] = useState<Record<string, MaterialInfo>>({});
  const canCost = usePermission("products.cost.view");
  const [sending, setSending] = useState(false);
  const canSheet = usePermission("products.edit");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [cw, setCw] = useState<string | null>(null);   // ชุดสีที่กำลังดู/แก้ (null = สีหลัก)
  const canManage = usePermission("design_library.manage");
  const unit = useLenUnit();
  const readOnly = !canEdit;
  const hist = useHistory<Spec>();
  const specRef = useRef<Spec | null>(null);
  specRef.current = spec;
  const hoverPt = useRef<{ x: number; y: number } | null>(null);   // เมาส์อยู่ตรงไหนบนรูป → Ctrl+V วางจุดตรงนั้น
  const [tab, setTabState] = useState<LowerTab>("size");
  useEffect(() => { try { const v = localStorage.getItem(TAB_KEY); if (v === "size" || v === "cost" || v === "prompt" || v === "renders") setTabState(v); } catch { /* ไม่มีที่เก็บ = ไม่จำ */ } }, []);
  const setTab = (v: LowerTab) => { setTabState(v); try { localStorage.setItem(TAB_KEY, v); } catch { /* ไม่มีที่เก็บ = ไม่จำ */ } };

  const load = useCallback(async () => {
    setErr(null);
    try {
      const d = await api<RecipeBundle>(`/api/design-library/bundle?recipe_id=${id}`);
      setB(d); setSpec(cleanSpec(d.recipe.spec)); setMeta({ name: d.recipe.name ?? "", note: d.recipe.note ?? "" }); setStock(d.stock); setMaterials(d.materials ?? {}); setDirty(false); hist.reset();
    } catch (e) { setErr((e as Error).message); }
  }, [id, hist]);
  useEffect(() => { void load(); }, [load]);

  // SKU ที่เพิ่งเลือก → ดึงสต็อกสด
  useEffect(() => {
    if (!spec) return;
    const need = allSkuIds(spec).filter((x) => !(x in stock));
    if (!need.length) return;
    let alive = true;
    api<{ stock: Record<string, number>; materials?: Record<string, MaterialInfo> }>(`/api/design-library/bundle?stock_ids=${need.join(",")}`)
      .then((d) => { if (alive) { setStock((p) => ({ ...p, ...d.stock })); setMaterials((p) => ({ ...p, ...(d.materials ?? {}) })); } }).catch(() => undefined);
    return () => { alive = false; };
  }, [spec, stock]);

  /** แก้สูตร — เก็บค่าก่อนแก้ไว้ย้อนกลับ (Ctrl+Z) ทุกครั้ง */
  const update = (fn: (s: Spec) => Spec) => { setSpec((s) => { if (!s) return s; const n = fn(s); if (n !== s) hist.record(s); return n; }); setDirty(true); };
  const setPin = (i: number, p: Pin) => update((s) => ({ ...s, pins: s.pins.map((x, k) => (k === i ? p : x)) }));
  /** สูตรตามชุดสีที่เลือก — ทุกส่วนของหน้า (รูป/จุด/คำเตือน/prompt) ใช้ตัวนี้ */
  const view = useMemo(() => (spec ? applyColorway(spec, cw) : null), [spec, cw]);
  /** แก้จุดจากแผงเลือก: ตำแหน่ง/หมวด/โน้ต = ของจุดเอง (ทุกชุดสี) · ของที่เลือก = ของชุดสีที่กำลังแก้ */
  const editPin = (i: number, p: Pin) => {
    if (!cw) { setPin(i, p); return; }
    update((s) => {
      const base = s.pins[i]; if (!base) return s;
      const moved = { ...s, pins: s.pins.map((x, k) => (k === i ? { ...p, pick: base.pick } : x)) };
      const curPick = applyColorway(s, cw).pins[i]?.pick ?? null;
      return JSON.stringify(curPick) === JSON.stringify(p.pick) ? moved : setColorwayPick(moved, cw, base.id, p.pick);
    });
  };

  const vid = spec?.views.some((v) => v.id === viewId) ? viewId : "";
  const targets = multi.length ? multi : sel != null ? [sel] : [];
  const clearSel = () => { setSel(null); setMulti([]); };
  const selectOne = (i: number) => { setSel(i); setMulti([]); };
  const setSelection = (idx: number[]) => { if (idx.length <= 1) { setSel(idx[0] ?? null); setMulti([]); } else { setSel(null); setMulti([...idx].sort((a, c) => a - c)); } };
  const toggleSel = (i: number) => setSelection(targets.includes(i) ? targets.filter((k) => k !== i) : [...targets, i]);

  /** เพิ่มจุด (ใหม่ / Alt+ลาก) — ของที่เลือกเข้าไปเป็นของสีหลักของจุดใหม่ · อยู่มุมที่ดูอยู่ */
  const addPinCopy = (p: PinCopy, at?: { x: number; y: number }): number | null => {
    if (!spec) return null;
    if (spec.pins.length >= MAX_PINS) { toast.warning(`เพิ่มได้สูงสุด ${MAX_PINS} จุด`); return null; }
    const pos = at ?? offsetPos(p.x, p.y);
    const ni = spec.pins.length;
    update((s) => ({ ...s, pins: [...s.pins, { ...p, id: newId(), x: pos.x, y: pos.y, view: vid || undefined }] }));
    selectOne(ni);
    return ni;
  };
  /** วาง/ทำซ้ำหลายจุด — at = จุดแรกไปอยู่ตรงนี้ (ระยะห่างคงเดิม) · ไม่ส่ง = เยื้องจากที่เดิม */
  const addPins = (list: PinCopy[], at?: { x: number; y: number }) => {
    if (!spec || !list.length) return;
    const room = MAX_PINS - spec.pins.length;
    if (room <= 0) { toast.warning(`เพิ่มได้สูงสุด ${MAX_PINS} จุด`); return; }
    const take = list.slice(0, room);
    if (take.length < list.length) toast.warning(`วางได้อีก ${room} จุด (สูงสุด ${MAX_PINS})`);
    const placed = at ? placeGroup(take, at) : take.map((p) => ({ ...p, ...offsetPos(p.x, p.y) }));
    const start = spec.pins.length;
    update((s) => ({ ...s, pins: [...s.pins, ...placed.map((p) => ({ ...p, id: newId(), view: vid || undefined }))] }));
    setSelection(placed.map((_, k) => start + k));
  };
  const pinsAt = (idx: number[]) => idx.map((i) => view?.pins[i]).filter((p): p is Pin => !!p);
  const duplicatePin = (i: number, at?: { x: number; y: number }) => { const p = view?.pins[i]; return p ? addPinCopy(p, at) : null; };
  const deletePins = (idx: number[]) => { const set = new Set(idx); update((s) => ({ ...s, pins: s.pins.filter((_, k) => !set.has(k)) })); clearSel(); };
  const movePin = (i: number, x: number, y: number) => update((s) => ({ ...s, pins: s.pins.map((p, k) => (k === i ? { ...p, x, y } : p)) }));
  const nudgePins = (idx: number[], dx: number, dy: number) => update((s) => ({ ...s, pins: s.pins.map((p, k) => (idx.includes(k) ? { ...p, ...nudgePos(p.x, p.y, dx, dy) } : p)) }));
  const moveGroup = (starts: { i: number; x: number; y: number }[], dx: number, dy: number) => {
    const m = new Map(starts.map((t) => [t.i, t]));
    update((s) => ({ ...s, pins: s.pins.map((p, k) => { const t = m.get(k); return t ? { ...p, ...nudgePos(t.x, t.y, dx, dy) } : p; }) }));
  };
  const copyPins = async (idx: number[]) => {
    const list = pinsAt(idx);
    try { await navigator.clipboard.writeText(pinsToClipboard(list)); toast.success(`คัดลอก ${list.length} จุดแล้ว — กด Ctrl+V วางในสูตรนี้หรือสูตรอื่น`); }
    catch { toast.error("คัดลอกไม่สำเร็จ — ลองกด Ctrl+C แทน"); }
  };
  /** ส่วนเสริม: ปักตำแหน่ง (กดปุ่มปัก แล้วกดบนรูป) / ลากป้ายย้าย */
  const placeAcc = (x: number, y: number) => {
    if (!placing) return;
    update((s) => ({ ...s, accessories: s.accessories.map((a) => (a.id === placing ? { ...a, pos: { x, y, ...(vid ? { view: vid } : {}) } } : a)) }));
    setPlacing(null); toast.success("ปักส่วนเสริมบนรูปแล้ว — ลากป้ายเพื่อย้ายได้");
  };
  const moveAcc = (id: string, x: number, y: number) => update((s) => ({ ...s, accessories: s.accessories.map((a) => (a.id === id && a.pos ? { ...a, pos: { ...a.pos, x, y } } : a)) }));
  /** มุมเพิ่ม: เพิ่ม / ลบ (ลบมุม = ลบจุดในมุมนั้น + ส่วนเสริมหลุดจากรูป · Ctrl+Z ย้อนได้) */
  const addView = (v: Omit<ViewImage, "id">) => { const id = newId(); update((s) => ({ ...s, views: [...s.views, { ...v, id }] })); setViewId(id); clearSel(); };
  const removeView = (id: string) => {
    update((s) => ({ ...s, views: s.views.filter((v) => v.id !== id), pins: s.pins.filter((p) => p.view !== id), accessories: s.accessories.map((a) => (a.pos?.view === id ? { ...a, pos: null } : a)) }));
    setViewId(""); clearSel();
  };
  const undoRedo = (dir: "undo" | "redo") => {
    const cur = specRef.current; if (!cur) return;
    const next = dir === "undo" ? hist.undo(cur) : hist.redo(cur);
    if (!next) { toast.info(dir === "undo" ? "ไม่มีอะไรให้ย้อนแล้ว" : "ไม่มีอะไรให้ทำซ้ำ"); return; }
    setSpec(next); setDirty(true);
    setSel((s) => (s != null && s < next.pins.length ? s : null)); setMulti([]);
  };
  usePinShortcuts({
    enabled: !!spec, canEdit: !readOnly, targets, escActive: targets.length > 0 || !!placing, pins: view?.pins ?? [],
    onDelete: deletePins, onDuplicate: (idx) => addPins(pinsAt(idx)),
    onPaste: (list) => addPins(list, hoverPt.current ?? undefined),
    onNudge: nudgePins,
    onUndo: () => undoRedo("undo"), onRedo: () => undoRedo("redo"), onEscape: () => { clearSel(); setPlacing(null); },
    onCopied: (n) => toast.success(`คัดลอก ${n} จุดแล้ว — กด Ctrl+V วางในสูตรนี้หรือสูตรอื่น`),
  });

  const save = async () => {
    if (!spec) return;
    setSaving(true);
    try {
      const r = await api<Recipe>(`/api/design-library/actions`, { json: { action: "save_recipe", id, spec, name: meta.name, note: meta.note } });
      setB((p) => (p ? { ...p, recipe: { ...p.recipe, ...r, spec: cleanSpec(r.spec) } } : p));
      setDirty(false); toast.success("บันทึกสูตรแล้ว");
      // ผูกใบงานอยู่ → ส่งรูปติดดาว/หน้ารายละเอียดงาน/ตารางสี กลับเข้าใบงานเอง (ไม่รวมตีราคา) — ./sheet-autosync
      const sid = r.design_sheet_id ?? b?.sheet?.id ?? null;
      autoSyncSheet(id, sid, (res) => { if (res.ok && b?.sheet) toast.info(`ซิงค์เข้าใบงาน ${b.sheet.code} แล้ว`); });
      return true;
    } catch (e) { toast.error((e as Error).message); return false; }
    finally { setSaving(false); }
  };
  const discard = () => { if (!b) return; setSpec(cleanSpec(b.recipe.spec)); setMeta({ name: b.recipe.name ?? "", note: b.recipe.note ?? "" }); setDirty(false); clearSel(); setPlacing(null); hist.reset(); };
  const openPrint = async () => {
    if (dirty && !(await save())) return;
    window.open(printHref(id, cw), "_blank", "noopener");
  };
  const openSendSheet = async () => {
    if (dirty && !(await save())) return;
    setSheetOpen(true);
  };
  const openTechpack = async () => {
    if (dirty && !(await save())) return;
    window.open(techpackHref(id, cw), "_blank", "noopener");
  };
  /** สร้างแพทเทิร์นใหม่ในสตูดิโอ: เก็บขนาดไว้ใน template.dl_draft → สตูดิโอเปิดตัวสร้างจากแม่แบบพร้อมค่านี้ให้ตรวจก่อนวาง */
  const sendToStudio = async () => {
    if (!b || !spec) return;
    if (!sizeKnown(spec.size)) { toast.warning("ใส่ขนาด กว้าง สูง หนา ให้ครบก่อน — สตูดิโอแพทเทิร์นต้องใช้ขนาดจริงตัดชิ้น"); return; }
    if (dirty && !(await save())) return;
    setSending(true);
    try {
      const params = toStudioParams(spec);
      const notice = `ขนาดจาก Design Library ${b.template.code} สูตร #${b.recipe.seq} — ตรวจและเลือกทรงให้ตรงก่อนวาง (แม่แบบในสตูดิโอเริ่มจากทรงโท้ท${spec.pockets.front.length > 1 ? " · ส่งช่องด้านหน้าได้ช่องแรกช่องเดียว" : ""})`;
      const res = await apiFetch("/api/pattern-projects", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `${b.template.code} สูตร #${b.recipe.seq}${b.recipe.name ? ` ${b.recipe.name}` : ""}`.slice(0, 120), template: { schema: PATTERN_SCHEMA, dl_draft: { params, notice, recipe_id: id } } }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 403) throw new Error("คุณยังไม่มีสิทธิ์สร้างแพทเทิร์นในสตูดิโอแพทเทิร์น — ขอผู้ดูแลเพิ่มสิทธิ์ให้");
      if (!res.ok || j.error || !j.data?.id) throw new Error(j.error || "สร้างแพทเทิร์นไม่สำเร็จ กรุณาลองใหม่");
      toast.success("สร้างแพทเทิร์นแล้ว — กำลังเปิดสตูดิโอ");
      window.open(`/pattern-studio/${j.data.id}`, "_blank", "noopener");
    } catch (e) { toast.error((e as Error).message); }
    finally { setSending(false); }
  };

  if (err) return <div className="p-6"><ErrorState title="เปิดสูตรไม่สำเร็จ" hint={err} onRetry={() => void load()} /></div>;
  if (!b || !spec || !view) return <div className="p-6"><LoadingState label="กำลังโหลดสูตร…" /></div>;
  const t = b.template;
  const costOk = canCost && b.can_cost;
  const lowerTabs: { key: LowerTab; label: string; icon: string; count: number | null }[] = [
    { key: "size", label: "ขนาดและช่อง", icon: "i:ruler-measure", count: PANELS.reduce((n, p) => n + spec.pockets[p.key].length, 0) },
    ...(costOk ? [{ key: "cost" as const, label: "ทุนประมาณ", icon: "i:coin", count: null }] : []),
    { key: "prompt", label: "Prompt", icon: "i:sparkles", count: null },
    { key: "renders", label: "รูปจาก GPT", icon: "i:photo", count: b.renders.filter((r) => (r.colorway_id ?? null) === cw).length },
  ];
  const curTab: LowerTab = tab === "cost" && !costOk ? "size" : tab;
  // รอบ 8: มุมที่ดู · กล่องโลโก้ขนาดจริง · จำนวนจุดต่อมุม · รูปที่ใช้เป็นมุมใหม่ได้
  const curView = spec.views.find((v) => v.id === vid) ?? null;
  const stageKey = curView ? curView.image_key : vector && t.vector_image_key ? t.vector_image_key : t.image_key;
  const fr = frameForImage(view, stageKey);
  const logoPins = view.pins.map((p, i) => ({ p, i })).filter(({ p }) => (p.view ?? "") === vid && p.pick?.kind === "logo" && !!p.dim && p.dim.w > 0 && p.dim.h > 0);
  const logoBoxes = showLogo ? logoPins.flatMap(({ p, i }) => {
    if (p.pick?.kind !== "logo") return [];
    const box = logoBoxPct(p, fr);
    return box ? [{ i, box, key: p.pick.image_key || p.pick.material?.image_key || null }] : [];
  }) : [];
  const viewCounts = spec.pins.reduce<Record<string, number>>((m, p) => { const k = p.view ?? ""; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const viewSources = [
    ...spec.refs.map((r, i) => ({ key: r.image_key, label: `อ้างอิง ${i + 1}`, w: r.w, h: r.h })),
    ...b.renders.filter((r) => (r.colorway_id ?? null) === cw).slice(0, 12).map((r, i) => ({ key: r.image_key, label: `GPT ${i + 1}`, w: null, h: null })),
  ];

  return (
    <div className="p-4 sm:p-6 pb-24 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Link href={tplHref(t.id)} onClick={async (e) => { if (dirty) { e.preventDefault(); if (await askLeaveUnsaved()) window.location.href = tplHref(t.id); } }}
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label="กลับไปแม่แบบ"><Icon value="i:arrow-left" /></Link>
        <div className="min-w-0 mr-auto">
          <div className="text-[12px] text-slate-500 font-mono">{t.code} · {t.name}</div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-800">สูตร #{b.recipe.seq}</h1>
            <input value={meta.name} disabled={readOnly} onChange={(e) => { setMeta((m) => ({ ...m, name: e.target.value })); setDirty(true); }} placeholder="ตั้งชื่อสูตร (ไม่บังคับ)"
              className="h-8 px-2 border border-transparent hover:border-slate-200 focus:border-indigo-300 rounded-md text-[14px] min-w-0 w-56 bg-transparent" />
            {b.sheet && (
              <a href={sheetHref(b.sheet.id)} target="_blank" rel="noopener" title={`ใบงานออกแบบที่ส่งสูตรนี้ไป: ${b.sheet.name}`}
                className="h-7 px-2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[12px] inline-flex items-center gap-1 hover:bg-emerald-100 shrink-0">
                <Icon value="i:clipboard-list" />ใบงาน {b.sheet.code}<Icon value="i:external-link" />
              </a>
            )}
          </div>
        </div>
        <Link href={compareHref(id)} className="h-9 px-3 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5"><Icon value="i:arrows-exchange" />เทียบสูตร</Link>
        <button type="button" disabled={sending} onClick={() => void sendToStudio()}
          title="สร้างแพทเทิร์นใหม่ในสตูดิโอแพทเทิร์นจากขนาดของสูตรนี้ (ได้ชิ้นตัด + 3D) — ต้องมีสิทธิ์แก้สตูดิโอแพทเทิร์น"
          className="h-9 px-3 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Icon value="i:vector-bezier" />{sending ? "กำลังส่ง…" : "ส่งเข้าสตูดิโอแพทเทิร์น"}</button>
        {canEdit && canSheet && (
          <button type="button" onClick={() => void openSendSheet()} title="สร้างใบงานออกแบบใหม่ หรือแนบเข้าใบที่มีอยู่ พร้อมรูป GPT · หมุดวัสดุ · ตารางสี · ทุนประมาณ"
            className="h-9 px-3 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5"><Icon value="i:clipboard-list" />ส่งเป็นใบงาน</button>
        )}
        <button type="button" onClick={() => setProductOpen(true)} title="ตรวจความพร้อม แล้วพาไปสร้าง SKU + สูตร BOM ผ่านใบงานออกแบบ"
          className="h-9 px-3 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5"><Icon value="i:dna" />เปลี่ยนเป็นสินค้าจริง</button>
        <button type="button" onClick={() => void openTechpack()} title="ใบสำหรับช่างทำตัวอย่าง: ขนาด วัสดุ+จำนวน ช่อง ตารางสี ช่องเซ็น (ไม่มีราคา/prompt) — แก้หน้าตาได้ที่หน้าแม่แบบเอกสาร"
          className="h-9 px-3 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5"><Icon value="i:scissors" />ใบสั่งทำตัวอย่าง</button>
        <button type="button" onClick={() => void openPrint()} className="h-9 px-3 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1.5"><Icon value="i:printer" />ใบสรุป PDF{spec.colorways.length ? ` · ${colorwayLabel(spec, cw)}` : ""}</button>
      </div>

      {/* ── ชุดสี ── */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 mb-4">
        <ColorwayBar spec={spec} active={cw} readOnly={readOnly} renderCount={(c) => b.renders.filter((r) => (r.colorway_id ?? null) === c).length}
          onActive={(c) => setCw(c)} onChange={(colorways) => update((s) => ({ ...s, colorways }))} />
        {cw && <p className="text-[12px] text-indigo-700 mt-2">กำลังแก้ “{colorwayLabel(spec, cw)}” — เลือกของที่จุดไหน จะเปลี่ยนเฉพาะชุดสีนี้ · ย้ายจุด/เปลี่ยนหมวด/โน้ต มีผลทุกชุดสี</p>}
        {spec.colorways.length > 0 && <div className="mt-3"><ColorwayTable spec={spec} choices={b.choices} active={cw} readOnly={readOnly}
          onOpen={(c, i) => { setCw(c); setSel(i); }} onChange={(s) => update(() => s)} /></div>}
        {!spec.colorways.length && !readOnly && <p className="text-[12px] text-slate-400 mt-2">ทรงเดิมหลายสี? กด “เพิ่มชุดสี” แล้วเปลี่ยนเฉพาะจุดที่ต่าง (ผ้า ซิป ด้าย สีอะไหล่) — ใบสรุป prompt และรูป GPT แยกตามชุดสีได้</p>}
      </div>

      {/* ── รูป + จุด | แผงเลือก ── */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-3 self-start">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            {!vid && (t.vector_image_key ? (
              <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden shrink-0">
                <button type="button" onClick={() => setVector(false)} className={`h-8 px-3 text-[13px] ${!vector ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>รูปจริง</button>
                <button type="button" onClick={() => setVector(true)} className={`h-8 px-3 text-[13px] border-l border-slate-200 ${vector ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>Vector</button>
              </div>
            ) : spec.views.length === 0 && <span className="text-[12px] text-slate-400">แม่แบบนี้ยังไม่มีรูป Vector</span>)}
            <ViewTabs views={spec.views} active={vid} counts={viewCounts} readOnly={readOnly} sources={viewSources}
              onActive={(id) => { setViewId(id); clearSel(); }} onAdd={addView} onRemove={removeView} />
            <span className="ml-auto flex items-center gap-2 text-[12px] text-slate-500">
              {logoPins.length > 0 && fr && (
                <button type="button" onClick={() => setShowLogo((x) => !x)} aria-pressed={showLogo} title="โชว์โลโก้ตามขนาดจริงบนรูป (เห็นว่าใหญ่/เล็กไปไหม)"
                  className={`h-7 px-2 rounded-lg border inline-flex items-center gap-1 ${showLogo ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500"}`}><Icon value={showLogo ? "i:eye" : "i:eye-off"} />โลโก้ขนาดจริง</button>
              )}
              <span>{spec.colorways.length > 0 && <b className="text-indigo-700 font-medium mr-2">{colorwayLabel(spec, cw)}</b>}{spec.pins.length} จุด</span>
            </span>
          </div>
          <Stage imageKey={stageKey} pins={view.pins} viewId={vid} sel={sel} multi={multi} readOnly={readOnly}
            accessories={spec.accessories} placing={placing} logoBoxes={logoBoxes}
            onSelect={selectOne} onToggle={toggleSel} onMarquee={setSelection} onBlank={clearSel} onHover={(p) => { hoverPt.current = p; }}
            onAdd={(x, y) => { addPinCopy({ x, y, cat: "", pick: null, note: "" }, { x, y }); }}
            onMove={movePin} onMoveGroup={moveGroup} onDuplicate={(i, x, y) => duplicatePin(i, { x, y })}
            onPlaceAcc={placeAcc} onMoveAcc={moveAcc}
            bulk={multi.length > 1 ? (
              <div className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white/95 px-1.5 py-1 shadow-[0_8px_24px_rgba(15,23,42,0.16)] text-[12.5px] whitespace-nowrap">
                <span className="px-1.5 font-medium text-indigo-700">เลือก {multi.length} จุด</span>
                <button type="button" onClick={() => void copyPins(multi)} className="h-7 px-2 rounded-md text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"><Icon value="i:copy" />คัดลอก</button>
                {!readOnly && <>
                  <button type="button" onClick={() => addPins(pinsAt(multi))} className="h-7 px-2 rounded-md text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"><Icon value="i:stack-2" />ทำซ้ำ</button>
                  <button type="button" onClick={() => deletePins(multi)} className="h-7 px-2 rounded-md text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"><Icon value="i:trash" />ลบ</button>
                </>}
                <button type="button" onClick={clearSel} aria-label="ยกเลิกการเลือก" title="ยกเลิกการเลือก (Esc)" className="h-7 w-7 rounded-md text-slate-400 hover:bg-slate-100 inline-flex items-center justify-center"><Icon value="i:x" /></button>
              </div>
            ) : null}
            pop={sel != null && view.pins[sel] && (view.pins[sel].view ?? "") === vid ? (
              <PickPanel key={`${view.pins[sel].id}-${cw ?? "main"}`} pin={view.pins[sel]} index={sel} spec={view} choices={b.choices} stock={stock} readOnly={readOnly}
                onChange={(p) => editPin(sel, p)} onHwColor={(code) => update((s) => (cw ? { ...s, colorways: s.colorways.map((c) => (c.id === cw ? { ...c, hw_color: code } : c)) } : { ...s, hw_color: code }))}
                onDelete={() => deletePins([sel])} onClose={clearSel} />
            ) : null} />
          {logoPins.length > 0 && !fr && (
            <p className="mt-2 rounded-lg bg-violet-50 border border-violet-200 px-2.5 py-1.5 text-[12px] text-violet-800 flex flex-wrap items-center gap-2">
              <Icon value="i:ruler-measure" />อยากเห็นโลโก้ขนาดจริงบนรูปนี้: {spec.size.w > 0 && spec.size.h > 0 ? "" : "ใส่กว้าง × สูงของกระเป๋า แล้ว"}ที่แท็บ “ขนาดและช่อง” เลือกรูปนี้เป็นพื้นหลังฝั่งหน้า (หรือหลัง) แล้วดึงกรอบให้ตรงขอบกระเป๋า
              <button type="button" onClick={() => { setTab("size"); tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                className="ml-auto h-7 px-2.5 rounded-lg border border-violet-300 bg-white text-violet-700 hover:bg-violet-100">ไปตั้งกรอบ</button>
            </p>
          )}
          {!readOnly && (
            <p className="text-[12px] text-slate-400 mt-2 leading-relaxed">
              กดบนรูป = เพิ่มจุด · ลากจุด = ย้าย · <b className="font-medium text-slate-500">Shift+คลิก</b> / <b className="font-medium text-slate-500">ลากคลุม</b> = เลือกหลายจุด · <b className="font-medium text-slate-500">Alt+ลาก</b> = ทำซ้ำ · <b className="font-medium text-slate-500">Delete</b> ลบ ·{" "}
              <b className="font-medium text-slate-500">Ctrl+C / Ctrl+V</b> คัดลอก-วาง (ข้ามสูตรได้) · <b className="font-medium text-slate-500">Ctrl+D</b> ทำซ้ำ · ลูกศร ขยับ · <b className="font-medium text-slate-500">Ctrl+Z</b> ย้อน
            </p>
          )}
        </div>
        <div className="space-y-4 self-start">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <PinList spec={view} b={b} stock={stock} sel={sel} multi={multi} onSelect={(i) => { setViewId(spec.pins[i]?.view ?? ""); selectOne(i); }} readOnly={readOnly} />
          </div>
          <AccessoriesCard items={spec.accessories} choices={b.choices} stock={stock} readOnly={readOnly} onChange={(accessories) => update((s) => ({ ...s, accessories }))}
            onChoices={(choices) => setB((p) => (p ? { ...p, choices } : p))} placing={placing} onPlace={(id) => { setPlacing(id); if (id) clearSel(); }} />
          <Warnings spec={view} b={b} stock={stock} materials={materials} />
        </div>
      </div>

      {/* ── หัวข้อล่าง = แท็บ (รอบ 7 · จำแท็บล่าสุด) ── */}
      <div ref={tabsRef} className="mt-5 scroll-mt-4">
        <ScrollTabs activeKey={curTab} className="border-b border-slate-200">
          {lowerTabs.map((x) => (
            <button key={x.key} type="button" data-tab-key={x.key} onClick={() => setTab(x.key)}
              className={`shrink-0 h-10 px-4 -mb-px border-b-2 text-[14px] inline-flex items-center gap-1.5 whitespace-nowrap ${curTab === x.key ? "border-indigo-600 text-indigo-700 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
              <Icon value={x.icon} />{x.label}
              {x.count != null && x.count > 0 && <span className={`text-[11px] px-1.5 rounded-full ${curTab === x.key ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>{x.count}</span>}
            </button>
          ))}
        </ScrollTabs>
      </div>

      {curTab === "size" && (
      <div className="space-y-4 mt-4">
        {/* หมวด D (2026-12-09): หัว + ซม./นิ้ว เล็ก + หมายเหตุบรรทัดเดียว (ขยายเองเมื่อขึ้นบรรทัดใหม่) · ขนาด + หู แถวเดียว · ช่องขนาดหูโผล่เมื่อเลือก 1/2 หู */}
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-start gap-x-2 gap-y-1.5">
            <span className="text-[14px] font-medium text-slate-800 pt-1">ขนาดกระเป๋า</span>
            <span className="pt-1"><UnitToggle small unit={unit.unit} set={unit.set} /></span>
            <AutoGrowNote value={meta.note} disabled={readOnly} onChange={(v) => { setMeta((m) => ({ ...m, note: v })); setDirty(true); }} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-2 mt-2.5 items-end">
            {(["w", "h", "d", "strap"] as const).map((k) => (
              <label key={k} className="text-[12px] text-slate-500 block">{{ w: "กว้าง", h: "สูง", d: "หนา", strap: "สายยาว" }[k]}
                {k === "h" && spec.size_auto.h && spec.pocket_bg.front && <span className="text-slate-400"> (จากกรอบ)</span>}
                {k === "d" && spec.size_auto.d && spec.side_bg && <span className="text-slate-400"> (จากรูปข้าง)</span>}
                {k === "strap" && <span className="text-slate-400"> (ว่าง = ไม่มี)</span>}
                <LenInput optional cm={spec.size[k]} unit={unit.unit} disabled={readOnly} className="mt-1"
                  onChange={(v) => update((s) => applyFrameSize({ ...s, size: { ...s.size, [k]: v }, size_auto: k === "h" ? { ...s.size_auto, h: false } : k === "d" ? { ...s.size_auto, d: false } : s.size_auto }))} />
              </label>
            ))}
            <div className="col-span-2 md:col-span-4 lg:col-span-1"><HandleCountPills handle={spec.handle} disabled={readOnly} onChange={(h) => update((s) => ({ ...s, handle: h }))} /></div>
          </div>
          {spec.handle.count > 0 && <div className="mt-2"><HandleSizeFields handle={spec.handle} unit={unit.unit} disabled={readOnly} onChange={(h) => update((s) => ({ ...s, handle: h }))} /></div>}
          {(() => {
            const hC = heightFromFrame(spec.size.w, spec.pocket_bg.front), dC = depthFromFrame(spec.size.h, spec.side_bg);
            const rows = [
              !spec.size_auto.h && frameMismatchPct(spec.size.h, hC) > FRAME_MISMATCH_WARN ? { k: "h" as const, text: `สูงที่พิมพ์ (${fmtLen(spec.size.h, unit.unit)}) ต่างจากกรอบบนรูปหน้า (${fmtLen(hC, unit.unit)}) ${frameMismatchPct(spec.size.h, hC)}%` } : null,
              !spec.size_auto.d && frameMismatchPct(spec.size.d, dC) > FRAME_MISMATCH_WARN ? { k: "d" as const, text: `หนาที่พิมพ์ (${fmtLen(spec.size.d, unit.unit)}) ต่างจากกรอบบนรูปข้าง (${fmtLen(dC, unit.unit)}) ${frameMismatchPct(spec.size.d, dC)}%` } : null,
            ].filter(Boolean) as { k: "h" | "d"; text: string }[];
            return rows.map((r) => (
              <div key={r.k} className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[12px] text-amber-800">
                <Icon value="i:alert-triangle" />{r.text} — ใช้ค่าที่พิมพ์อยู่
                {!readOnly && <button type="button" onClick={() => update((s) => applyFrameSize({ ...s, size_auto: { ...s.size_auto, [r.k]: true } }))} className="ml-auto h-6 px-2 rounded-md border border-amber-300 bg-white hover:bg-amber-100">ใช้ค่าจากกรอบ</button>}
              </div>
            ));
          })()}
        </div>

        {/* ── ขั้น 1 วาดกรอบครอบตัวกระเป๋า (หน้า/หลัง/ข้าง) ── */}
        <SizeFrameStep spec={spec} unit={unit.unit} readOnly={readOnly} update={update} mainKey={t.image_key}
          recipeId={id} colorwayId={cw} bagName={[bagTypeOf(b.choices, t.category)?.name, t.name].filter(Boolean).join(" · ")}
          onRender={(r) => setB((p) => (p ? { ...p, renders: [r, ...p.renders] } : p))}
          sources={[
            ...(t.image_key ? [{ key: t.image_key, label: "รูปแม่แบบ", w: t.image_w, h: t.image_h }] : []),
            ...(t.vector_image_key ? [{ key: t.vector_image_key, label: "Vector", w: null, h: null }] : []),
            ...spec.views.map((v) => ({ key: v.image_key, label: v.label, w: v.w, h: v.h })),
            ...spec.refs.map((r) => ({ key: r.image_key, label: "รูปอ้างอิง", w: r.w, h: r.h })),
            ...b.renders.filter((r) => (r.colorway_id ?? null) === cw).slice(0, 8).map((r, i) => ({ key: r.image_key, label: `GPT ${i + 1}`, w: null, h: null })),
          ].filter((o, i, a) => a.findIndex((x) => x.key === o.key) === i)} />

      {/* ── ช่อง ── */}
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="text-[14px] font-medium text-slate-800 mb-2 flex items-center gap-2"><Icon value="i:ruler-measure" />วาดขนาดช่อง</div>
        <PocketEditor spec={spec} choices={b.choices} readOnly={readOnly} unit={unit.unit} onChange={(pockets) => update((s) => ({ ...s, pockets }))}
          bgOptions={[
            ...(t.image_key ? [{ key: t.image_key, label: "รูปแม่แบบ", w: t.image_w, h: t.image_h }] : []),
            ...(t.vector_image_key ? [{ key: t.vector_image_key, label: "Vector", w: null, h: null }] : []),
            ...b.renders.filter((r) => (r.colorway_id ?? null) === cw).slice(0, 8).map((r, i) => ({ key: r.image_key, label: `GPT ${i + 1}`, w: null, h: null })),
            ...spec.views.map((v) => ({ key: v.image_key, label: v.label, w: v.w, h: v.h })),
          ]}
          onRefs={(refs) => update((s) => ({ ...s, refs }))}
          onBg={(k, bg) => update((s) => { const next = { ...s.pocket_bg }; if (bg) next[k] = bg; else delete next[k]; return applyFrameSize({ ...s, pocket_bg: next }); })} />
      </section>
      </div>
      )}

      {/* ── ทุนประมาณ (เฉพาะสิทธิ์ดูต้นทุน) ── */}
      {curTab === "cost" && costOk && (
        <CostPanel spec={view} cost={spec.cost} choices={b.choices} materials={materials} calcRows={b.calc ?? []} skuIds={allSkuIds(spec)}
          colorway={spec.colorways.length ? colorwayLabel(spec, cw) : null} readOnly={readOnly} onChange={(cost) => update((s) => ({ ...s, cost }))} />
      )}

      {/* ── Prompt ── */}
      {curTab === "prompt" && <PromptsPanel template={b.template} spec={view} choices={b.choices} dirty={dirty} colorway={spec.colorways.length ? colorwayLabel(spec, cw) : null}
        readOnly={readOnly} onChange={(p) => update((s) => ({ ...s, prompts: p }))} />}

      {/* ── รูปจาก GPT ── */}
      {curTab === "renders" && <Renders recipeId={id} sheetId={b.recipe.design_sheet_id ?? b.sheet?.id ?? null} renders={b.renders.filter((r) => (r.colorway_id ?? null) === cw)} allRenders={b.renders} colorwayId={cw} colorway={spec.colorways.length ? colorwayLabel(spec, cw) : null} canEdit={canEdit} canManage={canManage} vectorKey={t.vector_image_key}
        onChanged={(renders) => setB((p) => (p ? { ...p, renders } : p))}
        onVector={(key) => setB((p) => (p ? { ...p, template: { ...p.template, vector_image_key: key } } : p))} />}

      <ToProductModal open={productOpen} onClose={() => setProductOpen(false)} spec={spec} choices={b.choices} sheet={b.sheet}
        canSend={canEdit && canSheet} onSend={() => { setProductOpen(false); void openSendSheet(); }} />
      <SendToSheetModal open={sheetOpen} onClose={() => setSheetOpen(false)} recipeId={id}
        defaultName={`${t.name} · ${meta.name.trim() || `สูตร #${b.recipe.seq}`}`} linked={b.sheet}
        colorwayId={cw} colorwayName={spec.colorways.length ? colorwayLabel(spec, cw) : null} colorwayCount={spec.colorways.length + 1}
        renderCount={b.renders.length} canCost={canCost && b.can_cost}
        onSent={(s) => setB((p) => (p ? { ...p, sheet: p.sheet?.id === s.id ? p.sheet : { id: s.id, code: s.code, name: s.name, is_active: true, status: "design", parent_sku_codes: [] }, recipe: { ...p.recipe, design_sheet_id: s.id } } : p))} />
      {canEdit && <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}
    </div>
  );
}

/**
 * รูป + จุด (พิกัด % ของรูป) — กดที่ว่างเพิ่มจุด · ลากจุดย้าย (ขยับ < 4px = กดเลือก) · Alt+ลากจุด = ทำซ้ำแล้วลากตัวใหม่
 * ป๊อปจุด (รอบ 7): ลอยข้างจุดที่เลือก พลิกซ้าย/ขวา บน/ล่างตามตำแหน่ง · จอแคบ = อยู่ใต้รูป
 *   ตอนป๊อปเปิด กดที่ว่างบนรูป = ปิดป๊อป (ไม่เพิ่มจุด กันเผลอ) · ป๊อปอยู่นอกกล่องรูป → คลิกในป๊อป/ป๊อปอัปที่เปิดจากป๊อป ไม่ถูกนับเป็นคลิกบนรูป
 * รอบ 8: Shift+คลิกจุด = เลือกเพิ่ม/เอาออก · ลากบนที่ว่าง = กรอบเลือกหลายจุด · ลากจุดที่อยู่ในกลุ่ม = ย้ายทั้งกลุ่ม (แถบกลุ่ม = bulk)
 *   โชว์เฉพาะจุดของมุมที่ดู (viewId) · ป้ายส่วนเสริม A1 (ลากย้าย · กำลังปัก = กดบนรูปวาง) · กล่องโลโก้ขนาดจริง (logoBoxes)
 */
type StageDrag =
  | { kind: "pin"; i: number; sx: number; sy: number; moved: boolean; dup: { x: number; y: number } | null }
  | { kind: "group"; i: number; starts: { i: number; x: number; y: number }[]; sx: number; sy: number; px: number; py: number; moved: boolean }
  | { kind: "acc"; id: string; sx: number; sy: number; moved: boolean }
  | { kind: "box"; sx: number; sy: number; px: number; py: number; moved: boolean };
type Box = { x: number; y: number; w: number; h: number };
function Stage({ imageKey, pins, viewId, sel, multi, readOnly, pop, bulk, accessories, placing, logoBoxes, onSelect, onToggle, onMarquee, onBlank, onHover, onAdd, onMove, onMoveGroup, onDuplicate, onPlaceAcc, onMoveAcc }: {
  imageKey: string | null; pins: Pin[]; viewId: string; sel: number | null; multi: number[]; readOnly: boolean; pop: ReactNode; bulk: ReactNode;
  accessories: AccessoryPick[]; placing: string | null; logoBoxes: { i: number; box: Box; key: string | null }[];
  onSelect: (i: number) => void; onToggle: (i: number) => void; onMarquee: (idx: number[]) => void; onBlank: () => void; onHover: (p: { x: number; y: number } | null) => void;
  onAdd: (x: number, y: number) => void; onMove: (i: number, x: number, y: number) => void; onMoveGroup: (starts: { i: number; x: number; y: number }[], dx: number, dy: number) => void;
  onDuplicate: (i: number, x: number, y: number) => number | null; onPlaceAcc: (x: number, y: number) => void; onMoveAcc: (id: string, x: number, y: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<StageDrag | null>(null);
  const marqRef = useRef<Box | null>(null);
  const [marq, setMarq] = useState<Box | null>(null);
  const suppress = useRef(false);   // ลากคลุมเสร็จ → click ที่ตามมาไม่ใช่การเพิ่มจุด
  const pct = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)) * 10) / 10, y: Math.round(Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) * 10) / 10 };
  };
  const inView = (p: { view?: string }) => (p.view ?? "") === viewId;
  const pinDown = (e: RPointerEvent, i: number) => {
    e.stopPropagation();
    if (readOnly) { onSelect(i); return; }
    if (e.shiftKey) { onToggle(i); return; }
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = pins[i];
    if (multi.length > 1 && multi.includes(i)) {
      const s = pct(e);
      drag.current = { kind: "group", i, starts: multi.filter((k) => pins[k]).map((k) => ({ i: k, x: pins[k].x, y: pins[k].y })), sx: e.clientX, sy: e.clientY, px: s.x, py: s.y, moved: false };
      return;
    }
    if (e.altKey && p) {
      const ni = onDuplicate(i, p.x, p.y);
      if (ni != null) { drag.current = { kind: "pin", i: ni, sx: e.clientX, sy: e.clientY, moved: false, dup: { x: p.x, y: p.y } }; return; }
    }
    drag.current = { kind: "pin", i, sx: e.clientX, sy: e.clientY, moved: false, dup: null };
  };
  const accDown = (e: RPointerEvent, id: string) => {
    e.stopPropagation();
    if (readOnly) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { kind: "acc", id, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const itemMove = (e: RPointerEvent) => {
    const d = drag.current; if (!d || d.kind === "box") return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    d.moved = true; const p = pct(e);
    if (d.kind === "pin") onMove(d.i, p.x, p.y);
    else if (d.kind === "group") onMoveGroup(d.starts, p.x - d.px, p.y - d.py);
    else onMoveAcc(d.id, p.x, p.y);
  };
  const itemUp = () => {
    const d = drag.current; drag.current = null;
    if (!d || d.kind === "box" || d.kind === "acc") return;
    if (d.kind === "pin" && d.dup && !d.moved) { const q = offsetPos(d.dup.x, d.dup.y); onMove(d.i, q.x, q.y); return; }   // Alt+คลิกไม่ลาก = วางเยื้องให้เห็น
    if (!d.moved) onSelect(d.i);
  };
  const boxDown = (e: RPointerEvent) => {
    suppress.current = false;
    if (readOnly || placing || e.button !== 0 || (e.target as Element).closest("[data-pin],[data-acc]")) return;
    const s = pct(e);
    drag.current = { kind: "box", sx: e.clientX, sy: e.clientY, px: s.x, py: s.y, moved: false };
  };
  const boxMove = (e: RPointerEvent) => {
    const p = pct(e); onHover(p);
    const d = drag.current; if (!d || d.kind !== "box") return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    if (!d.moved) { d.moved = true; box.current?.setPointerCapture(e.pointerId); }
    const m = { x: Math.min(d.px, p.x), y: Math.min(d.py, p.y), w: Math.abs(p.x - d.px), h: Math.abs(p.y - d.py) };
    marqRef.current = m; setMarq(m);
  };
  const boxUp = () => {
    const d = drag.current;
    if (!d || d.kind !== "box") return;
    drag.current = null;
    const m = marqRef.current; marqRef.current = null; setMarq(null);
    if (!d.moved || !m) return;
    suppress.current = true;
    onMarquee(pins.map((p, i) => (inView(p) && p.x >= m.x && p.x <= m.x + m.w && p.y >= m.y && p.y <= m.y + m.h ? i : -1)).filter((i) => i >= 0));
  };
  const sp = sel != null ? pins[sel] : null;
  // รอบ 8: ป๊อปสูงขึ้น (ขนาด/สีโลโก้) → วัดความสูงจริงแล้ววางให้อยู่ในกรอบรูปเสมอ (ไม่ล้นขึ้นบนจนกดไม่ถึง) · ป๊อปสูงกว่ารูป = ชิดบนรูป ยาวลงล่าง
  // แนวนอน: ข้างจุด (ซ้าย/ขวาตามตำแหน่ง) แต่ไม่ล้นขอบจอ (ล้นออกนอกกรอบรูปไปทับแผงขวาได้)
  const popRef = useRef<HTMLDivElement>(null);
  const [popXY, setPopXY] = useState<{ top: number; left: number } | null>(null);
  const spX = sp?.x ?? null, spY = sp?.y ?? null;
  useLayoutEffect(() => {
    const el = popRef.current, bx = box.current;
    if (!el || !bx || spX == null || spY == null) { setPopXY(null); return; }
    const place = () => {
      const H = bx.offsetHeight, W = bx.offsetWidth, P = el.offsetHeight, PW = el.offsetWidth, r = bx.getBoundingClientRect();
      const px = (spX / 100) * W, minL = 8 - r.left, maxL = window.innerWidth - 8 - PW - r.left;
      const right = px + 22, leftSide = px - 22 - PW;
      const fits = (l: number) => l >= minL && l <= maxL;
      const pref = spX < 55 ? right : leftSide, other = spX < 55 ? leftSide : right;
      const want = fits(pref) || !fits(other) ? pref : other;   // ฝั่งที่ชอบล้นจอ แต่อีกฝั่งพอ = สลับฝั่ง (ไม่บังจุด)
      const left = Math.max(minL, Math.min(want, maxL));
      setPopXY({ top: Math.max(0, Math.min((spY / 100) * H - 28, H - P)), left });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el); ro.observe(bx);
    return () => ro.disconnect();
  }, [spX, spY, sel, !!pop]);   // eslint-disable-line react-hooks/exhaustive-deps
  const popPos = sp ? ({
    "--pl": popXY ? `${popXY.left}px` : sp.x < 55 ? `calc(${sp.x}% + 22px)` : "auto",
    "--pr": popXY || sp.x < 55 ? "auto" : `calc(${100 - sp.x}% + 22px)`,
    "--pt": popXY ? `${popXY.top}px` : `max(0px, calc(${sp.y}% - 28px))`,
  } as CSSProperties) : undefined;
  return (
    <div className="relative">
      <div ref={box} className="relative select-none" style={{ cursor: readOnly ? "default" : placing ? "copy" : "crosshair", touchAction: "none" }}
        onPointerDown={boxDown} onPointerMove={boxMove} onPointerUp={boxUp} onPointerLeave={() => onHover(null)}
        onPointerCancel={() => { drag.current = null; marqRef.current = null; setMarq(null); }}
        onClick={(e) => {
          if (suppress.current) { suppress.current = false; return; }
          if (!box.current?.contains(e.target as Node) || (e.target as Element).closest("[data-pin],[data-acc]")) return;
          if (placing && !readOnly) { const p = pct(e); onPlaceAcc(p.x, p.y); return; }
          if (pop || bulk) { onBlank(); return; }
          if (readOnly) return;
          const p = pct(e); onAdd(p.x, p.y);
        }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {imageKey ? <img src={img(imageKey, 1400)} alt="แม่แบบ" draggable={false} className="w-full block" /> : <div className="h-72 bg-slate-50" />}
        {logoBoxes.map(({ i, box: lb, key }) => (
          <div key={`lg-${i}`} className="absolute pointer-events-none rounded-[2px] outline outline-1 outline-dashed outline-violet-500" style={{ left: `${lb.x}%`, top: `${lb.y}%`, width: `${lb.w}%`, height: `${lb.h}%` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {key ? <img src={img(key, 400)} alt="" draggable={false} className="w-full h-full object-contain" /> : <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-violet-700">LOGO</span>}
          </div>
        ))}
        {pins.map((p, i) => (!inView(p) ? null : (
          <button key={p.id} type="button" data-pin onPointerDown={(e) => pinDown(e, i)} onPointerMove={itemMove} onPointerUp={itemUp}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border text-[12px] font-semibold flex items-center justify-center ${i === sel || multi.includes(i) ? "w-8 h-8 ring-4 ring-indigo-400/60 z-[2]" : "w-7 h-7 z-[1]"} ${p.pick || p.cat ? "bg-amber-400 border-amber-900 text-amber-950" : "bg-white border-slate-400 text-slate-600"}`}
            style={{ left: `${p.x}%`, top: `${p.y}%`, cursor: readOnly ? "pointer" : "grab" }} aria-label={`จุดที่ ${i + 1}`} aria-pressed={i === sel || multi.includes(i)}
            title={readOnly ? undefined : "ลาก = ย้าย · Shift+คลิก = เลือกหลายจุด · Alt+ลาก = ทำซ้ำ · Delete = ลบ"}>
            {i + 1}
          </button>
        )))}
        {accessories.map((a, k) => (!a.pos || (a.pos.view ?? "") !== viewId ? null : (
          <button key={a.id} type="button" data-acc onPointerDown={(e) => accDown(e, a.id)} onPointerMove={itemMove} onPointerUp={itemUp}
            className="absolute -translate-x-1/2 -translate-y-1/2 h-6 min-w-[28px] px-1.5 rounded-md bg-violet-600 border border-violet-950 text-white text-[11px] font-semibold z-[1]"
            style={{ left: `${a.pos.x}%`, top: `${a.pos.y}%`, cursor: readOnly ? "default" : "grab" }} title={`${a.name}${readOnly ? "" : " — ลากเพื่อย้าย"}`} aria-label={`ส่วนเสริม ${accessoryLabel(k)} ${a.name}`}>
            {accessoryLabel(k)}
          </button>
        )))}
        {marq && <div className="absolute border border-dashed border-indigo-500 bg-indigo-400/10 pointer-events-none" style={{ left: `${marq.x}%`, top: `${marq.y}%`, width: `${marq.w}%`, height: `${marq.h}%` }} />}
      </div>
      {bulk && <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 max-w-full overflow-x-auto">{bulk}</div>}
      {pop && sp && (
        <div ref={popRef} data-pin-pop style={popPos}
          className="relative mt-2 sm:mt-0 sm:absolute z-30 w-full sm:w-[340px] max-w-full rounded-xl border border-slate-200 bg-white p-3 shadow-[0_12px_32px_rgba(15,23,42,0.18)] sm:[left:var(--pl)] sm:[right:var(--pr)] sm:[top:var(--pt)]">
          {pop}
        </div>
      )}
    </div>
  );
}

function PinList({ spec, b, stock, sel, multi, onSelect, readOnly }: { spec: Spec; b: RecipeBundle; stock: Record<string, number>; sel: number | null; multi: number[]; onSelect: (i: number) => void; readOnly: boolean }) {
  const body = bodyPickOf(spec);
  if (!spec.pins.length) return <div className="text-[13px] text-slate-500 py-6 text-center">{readOnly ? "สูตรนี้ยังไม่มีจุด" : "กดบนรูปตรงส่วนที่อยากเปลี่ยน เพื่อเพิ่มจุดแรก"}</div>;
  const viewName = (id?: string) => (id ? spec.views.find((v) => v.id === id)?.label ?? "" : "");
  return (
    <div>
      <div className="text-[14px] font-medium text-slate-800 mb-2">สิ่งที่เลือกทั้งหมด</div>
      <div className="space-y-1.5">
        {spec.pins.map((p, i) => {
          const info = pickInfo(p.pick, { bodyPick: body }); const sid = skuIdOf(p.pick); const on = sel === i || multi.includes(i);
          const extra = pinExtraText(p);
          return (
            <button key={p.id} type="button" onClick={() => onSelect(i)} aria-pressed={on}
              className={`w-full flex items-center gap-2 rounded-lg border p-1.5 text-left ${on ? "border-indigo-300 bg-indigo-50/50" : "border-slate-200 hover:border-indigo-300"}`}>
              <span className="w-6 h-6 rounded-full bg-amber-400 text-amber-950 text-[12px] font-semibold flex items-center justify-center shrink-0">{i + 1}</span>
              <PickThumb pick={p.pick} spec={spec} choices={b.choices} cat={p.cat} size={40} />
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="flex items-center gap-1.5 text-slate-500 text-[11.5px] min-w-0"><span className="truncate">{categoryOf(b.choices, p.cat)?.name ?? "ยังไม่เลือกหมวด"}</span>
                  {p.view && <span className="text-[10.5px] px-1.5 rounded bg-indigo-50 text-indigo-700 shrink-0">{viewName(p.view)}</span>}</span>
                <span className="block truncate text-slate-800">{info.code ? `${info.code} · ` : ""}{info.name || "—"}</span>
                {extra && <span className="block truncate text-[11.5px] text-slate-500">{extra}</span>}
                {p.note && <span className="block truncate text-[11.5px] text-slate-500">Note. {p.note}</span>}
              </span>
              {sid && stock[sid] !== undefined && stock[sid] < 10 && <span className={`text-[11px] px-1.5 rounded ${stock[sid] <= 0 ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{stock[sid] <= 0 ? "หมด" : `เหลือ ${stock[sid]}`}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Warnings({ spec, b, stock, materials }: { spec: Spec; b: RecipeBundle; stock: Record<string, number>; materials: Record<string, MaterialInfo> }) {
  const rules = ruleHits(spec, b.choices);
  const st = stockHits(spec, stock);
  const logo = logoWarnings(spec, b.choices, Object.fromEntries(Object.entries(materials).map(([k, v]) => [k, v.tags])));
  const checks = recipeChecks(spec, b.choices);   // รอบ 8: โลโก้ (วิธี/แบบ/ขนาด/ไฟล์/วัสดุ) · ส่วนเสริมไม่มีรูป · ขนาดกระเป๋า
  const accOut = spec.accessories.filter((a) => a.sku_id && stock[a.sku_id] !== undefined && stock[a.sku_id] <= 0);
  const items = [
    ...rules.map((r) => ({ tone: "warn", text: `กฎทีม: ${r.reason}` })),
    ...logo.map((w) => ({ tone: w.tone, text: w.text })),
    ...accOut.map((a) => ({ tone: "bad", text: `ส่วนเสริม ${a.sku_code || a.name} หมดสต็อก` })),
    ...st.out.map((h) => ({ tone: "bad", text: `จุด ${h.pinIndex + 1} ${h.code} หมดสต็อก` })),
    ...st.low.map((h) => ({ tone: "warn", text: `จุด ${h.pinIndex + 1} ${h.code} เหลือน้อย (${h.onHand})` })),
    ...spec.pins.map((p, i) => (!p.cat ? { tone: "info", text: `จุด ${i + 1} ยังไม่เลือกหมวด` } : !p.pick && !p.note ? { tone: "info", text: `จุด ${i + 1} ยังไม่ได้เลือกของ` } : null)).filter(Boolean) as { tone: string; text: string }[],
    ...checks.map((c) => ({ tone: c.tone, text: c.text })),
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-[14px] font-medium text-slate-800 mb-2 flex items-center gap-2"><Icon value="i:alert-triangle" />ตรวจก่อนส่ง{items.length > 0 && <span className="text-[11px] px-1.5 rounded-full bg-slate-100 text-slate-500 font-normal">{items.length}</span>}</div>
      {items.length === 0 ? <div className="text-[13px] text-emerald-700 flex items-center gap-1.5"><Icon value="i:circle-check" />ไม่มีอะไรต้องแก้</div> : (
        <ul className="space-y-1">{items.map((x, i) => (
          <li key={i} className={`text-[13px] px-2 py-1 rounded ${x.tone === "bad" ? "bg-rose-50 text-rose-700" : x.tone === "warn" ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-slate-600"}`}>{x.text}</li>
        ))}</ul>
      )}
    </div>
  );
}

/**
 * รูปจาก GPT (รอบ 6): แกลเลอรีเดียว ไม่แยกมุม — ลากวาง / Ctrl+V / เลือกหลายรูป · แยกตามชุดสีที่ดูอยู่
 * ⭐ ติดดาว = รูปที่ใช้ในใบสั่งทำตัวอย่าง / ส่งใบงาน / ปกการ์ด (ไม่มีดาว = รูปล่าสุด — chosenRenders) · รูปเก่าที่เคยแยกมุมยังอยู่ครบ (ป้ายมุมเดิม)
 */
function Renders({ recipeId, sheetId, renders, allRenders, colorwayId, colorway, canEdit, canManage, vectorKey, onChanged, onVector }: {
  recipeId: string; sheetId?: string | null; renders: Render[]; allRenders: Render[]; colorwayId: string | null; colorway: string | null; canEdit: boolean; canManage: boolean; vectorKey: string | null;
  onChanged: (r: Render[]) => void; onVector: (key: string) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);
  const [del, setDel] = useState<Render | null>(null);
  const list = useMemo(() => [...renders].sort((a, c) => c.created_at.localeCompare(a.created_at)), [renders]);
  const used = useMemo(() => new Set(chosenRenders(renders, colorwayId).map((r) => r.id)), [renders, colorwayId]);
  const starred = list.filter((r) => r.is_starred).length;

  const upload = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length || busy) return;
    setBusy(true);
    let added: Render[] = [];
    try {
      const up = await uploadImagesWithDupCheck(imgs, { folder: "design-library/renders", max: 2400, onError: (_, e) => toast.error(e.message), onProgress: setProgress });
      for (const key of up?.keys ?? []) {
        const r = await api<Render>(`/api/design-library/actions`, { json: { action: "add_render", recipe_id: recipeId, view_key: "other", image_key: key, colorway_id: colorwayId } });
        added = [r, ...added];
      }
      if (added.length) { onChanged([...added, ...allRenders]); toast.success(`เพิ่มรูปแล้ว ${added.length} รูป`); autoSyncSheet(recipeId, sheetId); }
    } catch (e) { toast.error((e as Error).message); if (added.length) onChanged([...added, ...allRenders]); }
    finally { setBusy(false); setProgress(null); }
  };
  const drop = useFileDrop((files) => void upload(files), { accept: "image/", disabled: !canEdit || busy, onReject: () => toast.error("วางได้เฉพาะไฟล์รูป") });
  const onPaste = (e: React.ClipboardEvent) => {
    if (!canEdit) return;
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault(); void upload(files);
  };
  const star = async (r: Render) => {
    const next = !r.is_starred;
    onChanged(allRenders.map((x) => (x.id === r.id ? { ...x, is_starred: next } : x)));
    try { await api(`/api/design-library/renders/${r.id}`, { method: "PATCH", json: { is_starred: next } }); autoSyncSheet(recipeId, sheetId); }
    catch (e) { toast.error((e as Error).message); onChanged(allRenders); }
  };
  const setVector = async (r: Render) => {
    try { await api(`/api/design-library/actions`, { json: { action: "set_template_vector", render_id: r.id } }); onVector(r.image_key); toast.success("ตั้งเป็นรูป Vector ของแม่แบบแล้ว — ปุ่มสลับ รูปจริง/Vector ใช้รูปนี้"); }
    catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (r: Render) => {
    try { await api(`/api/design-library/renders/${r.id}`, { method: "DELETE" }); onChanged(allRenders.filter((x) => x.id !== r.id)); toast.success("ลบรูปแล้ว"); }
    catch (e) { toast.error((e as Error).message); }
    setDel(null);
  };
  const viewLabel = (k: string) => (k === "other" ? null : RENDER_VIEWS.find((v) => v.key === k)?.label ?? null);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 mt-4" {...drop.guard}>
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <span className="text-[14px] font-medium text-slate-800 flex items-center gap-2"><Icon value="i:photo" />รูปจาก GPT{colorway && <span className="text-indigo-700 font-normal">· {colorway}</span>}</span>
        <span className="text-[12px] text-slate-500">{list.length} รูป{starred ? ` · ติดดาว ${starred}` : ""}</span>
        {canEdit && (
          <label className="ml-auto h-8 px-3 text-[12.5px] rounded-lg border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer">
            <Icon value="i:upload" />{busy ? "กำลังอัป…" : "เลือกรูป"}
            <input type="file" accept="image/*" multiple className="hidden" disabled={busy} onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          </label>
        )}
      </div>
      <p className="text-[12px] text-slate-500 mb-2">ติดดาวรูปที่จะใช้ในใบสั่งทำตัวอย่าง / ส่งใบงาน / ปกการ์ด — ไม่ติดดาวเลย = ใช้รูปล่าสุด</p>
      {progress && <UploadProgress {...progress} className="mb-2" />}
      <div {...drop.zone("gallery")} onPaste={onPaste} tabIndex={canEdit ? 0 : -1}
        className={`grid gap-2 grid-cols-2 sm:grid-cols-4 xl:grid-cols-6 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${drop.over === "gallery" ? "ring-2 ring-indigo-400 bg-indigo-50/40" : ""}`}>
        {list.map((r) => (
          <div key={r.id} className={`group relative rounded-lg border overflow-hidden bg-slate-50 ${used.has(r.id) ? "border-amber-300" : "border-slate-200"}`}>
            <a href={img(r.image_key, 0)} target="_blank" rel="noopener" className="block aspect-square">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img(r.image_key, 500)} alt="" className="w-full h-full object-contain" loading="lazy" />
            </a>
            <button type="button" disabled={!canEdit} onClick={() => void star(r)} title={r.is_starred ? "เอาดาวออก" : "ติดดาว (ใช้รูปนี้ในใบ)"} aria-pressed={!!r.is_starred}
              className={`absolute top-1 right-1 h-7 w-7 rounded-full inline-flex items-center justify-center bg-white/90 border ${r.is_starred ? "border-amber-300 text-amber-500" : "border-slate-200 text-slate-400 hover:text-amber-500"} disabled:cursor-default`}>
              <Icon value="i:star" />
            </button>
            <div className="px-1.5 py-1 text-[11px] text-slate-500 flex items-center gap-1 bg-white">
              <span className="truncate">{r.created_by_name ?? "—"} · {thaiDate(r.created_at)}</span>
              {viewLabel(r.view_key) && <span className="shrink-0 px-1 rounded bg-slate-100 text-slate-500" title="รูปเก่าที่เคยแยกมุม">{viewLabel(r.view_key)}</span>}
            </div>
            {r.image_key === vectorKey && <div className="px-1.5 pb-1 text-[11px] text-emerald-700 bg-white">รูป Vector ของแม่แบบ</div>}
            {canEdit && (
              <div className="absolute top-1 left-1 hidden group-hover:flex group-focus-within:flex gap-1">
                {canManage && r.image_key !== vectorKey && (
                  <button type="button" onClick={() => void setVector(r)} title="ตั้งเป็นรูป Vector ของแม่แบบ (รูปลายเส้น)" className="h-7 w-7 rounded-full bg-white/90 border border-slate-200 text-indigo-700 inline-flex items-center justify-center"><Icon value="i:vector-bezier" /></button>
                )}
                <button type="button" onClick={() => setDel(r)} title="ลบรูปนี้" className="h-7 w-7 rounded-full bg-white/90 border border-slate-200 text-rose-600 inline-flex items-center justify-center"><Icon value="i:trash" /></button>
              </div>
            )}
          </div>
        ))}
        {canEdit ? (
          <label className="aspect-square rounded-lg border-2 border-dashed border-slate-200 text-slate-400 hover:bg-slate-50 flex flex-col items-center justify-center gap-1 text-center text-[12px] cursor-pointer px-2">
            <Icon value="i:upload" />ลากรูปมาวาง<br />หรือคลิกตรงนี้แล้วกด Ctrl+V
            <input type="file" accept="image/*" multiple className="hidden" disabled={busy} onChange={(e) => { void upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          </label>
        ) : list.length === 0 && <div className="col-span-full text-center text-[12px] text-slate-400 py-6">ยังไม่มีรูปของชุดสีนี้</div>}
      </div>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && void remove(del)} variant="danger" confirmText="ลบ"
        title="ลบรูปนี้?" message="รูปนี้จะหายจากแกลเลอรีของสูตร (รูปอื่นยังอยู่)" />
    </section>
  );
}

/** หมายเหตุสูตร (หมวด D): บรรทัดเดียวข้างหัว "ขนาดกระเป๋า" · กด Enter ขึ้นบรรทัดใหม่แล้วสูงขึ้นเอง (ไม่มีแถบเลื่อน) */
function AutoGrowNote({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; }, [value]);
  return (
    <textarea ref={ref} rows={1} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} placeholder="หมายเหตุของสูตร…" aria-label="หมายเหตุของสูตร"
      className="flex-1 min-w-[180px] resize-none overflow-hidden px-2 py-1 leading-5 border border-slate-200 rounded-lg text-[13px] text-slate-800 placeholder:text-slate-400 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-200" />
  );
}
