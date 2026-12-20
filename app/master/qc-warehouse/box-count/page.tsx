"use client";

/**
 * โกดัง QC — โหมด "จัดการสถานะปัจจุบัน" (นับสต๊อก + เคลียร์งานค้างไปพร้อมกัน · เจ้าของเลือก 2026-12-20 · เฟส 1)
 *   จอหลัก = ผัง 3D เฉพาะโซน QC (ของกลาง DeptZone3D) + กองกล่อง · จุดสี: เทา ยังไม่นับ · ส้ม ยังมีของรอตรวจ/ยังเป็นร่าง · เขียว เคลียร์แล้ว
 *   แตะกล่อง = แผงกล่อง (./box-panel) · PC แผงอยู่ขวา · มือถือเปิดเป็นแผ่นล่าง (BottomSheet กลาง)
 *   ข้อเสนอ 1 นับไปทีละกล่อง (ไม่ต้องนับทั้งโซนก่อน) · 2 ป้าย QR (สแกน /s/BX-xxxx เปิดกล่องนี้) · 3 ย้าย/รวม/ลบ (ถังขยะ ย้อนได้) · 4 ร่างก่อน ยืนยันแล้วค่อยเขียนลงกล่องจริง
 *   กล่อง = กล่องของคลัง 3D (erp_wh_boxes) · ร่าง/สถานะ = /api/qc-warehouse/boxes (qc_box_counts)
 *   เฟส 1: ยังไม่แตะชั้น QC เดิมและสต็อก (ผูกทีหลังตอนคุยเรื่องของเข้า/ออก QC)
 *   ย้อนกลับ: ปุ่ม "ย้อนกลับ" บนหัวจอ (ย้อนได้หลายขั้น) + ปุ่มย้อนในแจ้งผลมุมจอ
 *   URL: ?box=BX-0001 = เปิดกล่องนั้นเลย (มาจากสแกน QR)
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useT, useLang } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission, AccessDenied } from "@/components/auth";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { Choice } from "@/components/choice";
import { ERPModal } from "@/components/modal";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { askConfirm } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { loadWarehouseLayout } from "@/components/warehouse-bin-picker/shared";
import { findDepartment, deptZonePieces, deptFloors, zoneBounds } from "@/components/dept-zone-3d/crop";
import type { WhLayoutResponse } from "@/lib/warehouse-layout";
import { boxContentsToLines, qcBoxDot, qcBoxName, qcBoxProgress, QC_DOT_COLOR, qcBoxStatusMeta, type QcBoxCount, type QcBoxDot, type QcBoxLine } from "@/lib/qc-box-count";
import { BoxPanel } from "./box-panel";
import { printBoxLabels } from "./print-labels";
import type { QcBoxView, QcStackView } from "./types";

const DeptZone3D = dynamic(() => import("@/components/dept-zone-3d").then((m) => m.DeptZone3D), { ssr: false });

type Undo = { label: string; run: () => Promise<void> };
type Filter = "all" | QcBoxDot;

export default function QcBoxCountPage() {
  return <Suspense fallback={<LoadingState />}><QcBoxCount /></Suspense>;
}

function QcBoxCount() {
  const t = useT();
  const { lang } = useLang();
  const en = lang === "en";
  const toast = useToast();
  const canView = usePermission("qc.view");
  const canEdit = usePermission("qc.move");
  const wide = useMediaQuery("(min-width: 1024px)");
  const params = useSearchParams();

  const [layout, setLayout] = useState<WhLayoutResponse | null>(null);
  const [counts, setCounts] = useState<QcBoxCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [soldOpen, setSoldOpen] = useState(false);
  const undoRef = useRef<Undo[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const pickedFromUrl = useRef(false);

  const loadCounts = useCallback(async () => {
    const r = await apiFetch("/api/qc-warehouse/boxes"); const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || t("โหลดข้อมูลกล่องไม่ได้", "Couldn't load boxes"));
    setCounts(j.counts ?? []);
  }, [t]);
  const load = useCallback(async (force = false) => {
    setErr(null);
    try {
      const [lay] = await Promise.all([loadWarehouseLayout(force), loadCounts()]);
      setLayout(lay);
      if (force) setReloadKey((k) => k + 1);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [loadCounts]);
  useEffect(() => { if (canView) void load(); }, [canView]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── กองกล่อง + กล่องในโซน QC ──
  const { stacks, zoneOk } = useMemo(() => {
    if (!layout) return { stacks: [] as QcStackView[], zoneOk: false };
    const dep = findDepartment(layout.departments ?? [], "QC");
    if (!dep) return { stacks: [], zoneOk: false };
    const pieces = deptZonePieces(layout.zones, dep.id, layout.stockZones, layout.zoneColors ?? {});
    const floors = deptFloors(pieces);
    if (!floors.length) return { stacks: [], zoneOk: false };
    const rects = floors.map((f) => ({ f, r: zoneBounds(pieces, f) })).filter((x) => x.r);
    const byBox = new Map(counts.map((c) => [c.box_id, c]));
    const list: QcStackView[] = (layout.items ?? [])
      .filter((it) => it.kind === "box_stack" && rects.some(({ f, r }) => it.floor_id === f && r && it.pos_x + it.width / 2 >= r.x && it.pos_x + it.width / 2 <= r.x + r.w && it.pos_y + it.depth / 2 >= r.y && it.pos_y + it.depth / 2 <= r.y + r.d))
      .sort((a, b) => (a.label || "").localeCompare(b.label || "", "th"))
      .map((st, si) => {
        const stackLabel = st.label || t(`กอง ${si + 1}`, `Stack ${si + 1}`);
        const boxes = (layout.boxes ?? []).filter((b) => b.stack_id === st.id).sort((a, b) => b.layer - a.layer).map((b): QcBoxView => {
          const c = byBox.get(b.id) ?? null;
          return { id: b.id, code: b.code, name: qcBoxName(b.code, c, en), stack_id: st.id, stackLabel, layer: b.layer, contents: b.contents, count: c, lines: c ? c.lines : boxContentsToLines(b.contents) };
        });
        return { id: st.id, label: stackLabel, boxes };
      });
    return { stacks: list, zoneOk: true };
  }, [layout, counts, en, t]);
  const allBoxes = useMemo(() => stacks.flatMap((s) => s.boxes), [stacks]);
  const box = allBoxes.find((b) => b.id === sel) ?? null;
  const countMap = useMemo(() => new Map(allBoxes.filter((b) => b.count).map((b) => [b.id, b.count!])), [allBoxes]);
  const prog = qcBoxProgress(allBoxes.map((b) => b.id), countMap);
  const boxColors = useMemo(() => Object.fromEntries(allBoxes.map((b) => [b.id, QC_DOT_COLOR[qcBoxDot(b.count)]])), [allBoxes]);
  const soldLines = useMemo(() => allBoxes.flatMap((b) => (b.count?.lines ?? []).filter((l) => l.status === "sold").map((l) => ({ box: b, line: l }))), [allBoxes]);

  // เปิดกล่องจาก ?box=BX-0001 (สแกน QR)
  useEffect(() => {
    if (pickedFromUrl.current || !layout) return;
    const code = (params.get("box") ?? "").trim().toUpperCase();
    if (!code) { pickedFromUrl.current = true; return; }
    const b = allBoxes.find((x) => x.code.toUpperCase() === code);
    pickedFromUrl.current = true;
    if (b) setSel(b.id);
    else toast.warning(t(`ไม่พบกล่อง ${code} ในโซน QC`, `Box ${code} isn't in the QC zone`));
  }, [layout, allBoxes, params, toast, t]);

  // ── เรียก API + ย้อนกลับ ──
  const post = useCallback(async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/qc-warehouse/boxes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || t("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "That didn't work, please try again"));
    return j;
  }, [t]);
  const mergeCounts = (list: QcBoxCount[]) => setCounts((cur) => { const m = new Map(cur.map((c) => [c.box_id, c])); for (const c of list) m.set(c.box_id, c); return [...m.values()]; });
  const pushUndo = (u: Undo) => { undoRef.current = [...undoRef.current.slice(-29), u]; setUndoCount(undoRef.current.length); };
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }, [toast]);
  const undoLast = () => {
    const u = undoRef.current.pop(); setUndoCount(undoRef.current.length);
    if (!u) return;
    void run(async () => { await u.run(); toast.success(t(`ย้อนกลับแล้ว: ${u.label}`, `Undone: ${u.label}`)); });
  };
  const withUndo = (label: string, undo: () => Promise<void>) => {
    const u: Undo = { label, run: undo };
    pushUndo(u);
    toast.undo(label, async () => {
      const i = undoRef.current.lastIndexOf(u); if (i < 0) return;
      undoRef.current.splice(i, 1); setUndoCount(undoRef.current.length);
      await run(undo);
    });
  };

  /** บันทึกร่างหลายกล่อง + จำของเดิมไว้ย้อน */
  const saveRows = async (rows: { box: QcBoxView; lines?: QcBoxLine[]; label?: string; label_en?: string }[], msg: string) => {
    const prev = rows.map((r) => ({ box_id: r.box.id, lines: r.box.lines, label: r.box.count?.label ?? "", label_en: r.box.count?.label_en ?? "" }));
    const j = await post({ action: "save", rows: rows.map((r) => ({ box_id: r.box.id, ...(r.lines ? { lines: r.lines } : {}), ...(r.label != null ? { label: r.label, label_en: r.label_en ?? "" } : {}) })) });
    mergeCounts(j.counts ?? []);
    withUndo(msg, async () => { const k = await post({ action: "save", rows: prev }); mergeCounts(k.counts ?? []); });
  };

  const saveLines = (b: QcBoxView, lines: QcBoxLine[], msg: string) => void run(() => saveRows([{ box: b, lines }], msg));
  const rename = (b: QcBoxView, label: string, label_en: string) => void run(() => saveRows([{ box: b, label, label_en }], t(`เปลี่ยนชื่อกล่อง ${b.code}`, `Renamed box ${b.code}`)));
  const moveLine = (b: QcBoxView, i: number, toId: string) => {
    const to = allBoxes.find((x) => x.id === toId); if (!to) return;
    const line = b.lines[i];
    void run(() => saveRows([{ box: b, lines: b.lines.filter((_, k) => k !== i) }, { box: to, lines: [...to.lines, line] }], t(`ย้าย ${line.code} ไป ${to.code}`, `Moved ${line.code} to ${to.code}`)));
  };
  const confirmBox = (b: QcBoxView) => void run(async () => {
    const waiting = b.lines.filter((l) => l.status === "waiting").length;
    const ok = await askConfirm({ title: t(`ยืนยันกล่อง ${b.code}?`, `Confirm box ${b.code}?`), message: t(
      `ของในกล่องจริง (คลัง 3D) จะเปลี่ยนตามรายการนี้${waiting ? ` · ยังมี ${waiting} รายการรอตรวจ (จุดจะเป็นสีส้มจนตรวจครบ)` : ""} · "ขายก่อน QC" ไม่ใส่ในกล่อง · ยกเลิกยืนยันทีหลังได้`,
      `The real box (3D warehouse) will match this list${waiting ? ` · ${waiting} line(s) still waiting QC (dot stays amber)` : ""} · "Sold before QC" is not put in the box · you can undo the confirm later`), confirmText: t("ยืนยันกล่องนี้", "Confirm this box") });
    if (!ok) return;
    const j = await post({ action: "confirm", box_id: b.id });
    mergeCounts([j.count]);
    await reloadLayout();
    withUndo(t(`ยืนยันกล่อง ${b.code}`, `Confirmed box ${b.code}`), async () => { const k = await post({ action: "unconfirm", box_id: b.id }); mergeCounts([k.count]); await reloadLayout(); });
  });
  const unconfirmBox = (b: QcBoxView) => void run(async () => {
    const j = await post({ action: "unconfirm", box_id: b.id });
    mergeCounts([j.count]);
    await reloadLayout();
    withUndo(t(`ยกเลิกยืนยันกล่อง ${b.code}`, `Unconfirmed box ${b.code}`), async () => { const k = await post({ action: "confirm", box_id: b.id }); mergeCounts([k.count]); await reloadLayout(); });
  });
  const reloadLayout = async () => { setLayout(await loadWarehouseLayout(true)); setReloadKey((k) => k + 1); };
  const createBox = (stackId?: string) => void run(async () => {
    const j = await post({ action: "create_box", ...(stackId ? { stack_id: stackId } : {}) });
    if (j.count) mergeCounts([j.count]);
    await reloadLayout();
    setSel(String(j.box_id));
    withUndo(t(`สร้างกล่อง ${j.code}`, `Created box ${j.code}`), async () => { await post({ action: "delete_box", box_id: j.box_id }); await reloadLayout(); setCounts((cur) => cur.filter((c) => c.box_id !== j.box_id)); });
  });
  const addStack = () => void run(async () => {
    await post({ action: "add_stack" });
    await reloadLayout();
    toast.success(t("เพิ่มกองกล่องในโซน QC แล้ว · ย้ายตำแหน่งได้ที่คลัง 3D", "Added a box stack in the QC zone · move it in the 3D warehouse"));
  });
  const deleteBox = (b: QcBoxView) => void run(async () => {
    if (b.lines.length || b.contents.length) {
      const ok = await askConfirm({ title: t(`ลบกล่อง ${b.code}?`, `Delete box ${b.code}?`), variant: "danger", confirmText: t("ลบลงถังขยะ", "Move to trash"),
        message: t(`กล่องนี้ยังมีของ ${b.lines.length} รายการ · ลบแล้วของในกล่องจะหายจากคลัง 3D ด้วย · กด "ย้อนกลับ" หรือกู้จากถังขยะได้`, `This box still has ${b.lines.length} line(s) · deleting removes them from the 3D warehouse too · you can undo or restore from trash`) });
      if (!ok) return;
    }
    await post({ action: "delete_box", box_id: b.id });
    setSel(null);
    await reloadLayout(); await loadCounts();
    withUndo(t(`ลบกล่อง ${b.code}`, `Deleted box ${b.code}`), async () => { await post({ action: "restore_box", box_id: b.id }); await reloadLayout(); await loadCounts(); });
  });
  const mergeBox = (b: QcBoxView, toId: string) => void run(async () => {
    const to = allBoxes.find((x) => x.id === toId); if (!to) return;
    const ok = await askConfirm({ title: t(`รวม ${b.code} เข้า ${to.code}?`, `Merge ${b.code} into ${to.code}?`), confirmText: t("รวมกล่อง", "Merge"),
      message: t(`ของทั้งหมดใน ${b.code} ย้ายเข้า ${to.code} (เป็นร่าง) แล้วกล่อง ${b.code} ลงถังขยะ · ย้อนกลับได้`, `All items in ${b.code} move into ${to.code} (as a draft), then ${b.code} goes to the trash · undoable`) });
    if (!ok) return;
    const prev = [{ box_id: b.id, lines: b.lines }, { box_id: to.id, lines: to.lines }];
    const j = await post({ action: "save", rows: [{ box_id: to.id, lines: [...to.lines, ...b.lines] }, { box_id: b.id, lines: [] }] });
    mergeCounts(j.counts ?? []);
    await post({ action: "delete_box", box_id: b.id });
    setSel(to.id);
    await reloadLayout(); await loadCounts();
    withUndo(t(`รวม ${b.code} เข้า ${to.code}`, `Merged ${b.code} into ${to.code}`), async () => {
      await post({ action: "restore_box", box_id: b.id });
      const k = await post({ action: "save", rows: prev }); mergeCounts(k.counts ?? []);
      await reloadLayout(); await loadCounts();
    });
  });
  const printLabels = (list: QcBoxView[]) => void printBoxLabels(list.map((b) => ({ code: b.code, name: b.name, sub: `${t("โซน QC", "QC zone")} · ${b.stackLabel}` }))).then((ok) => { if (!ok) toast.warning(t("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาตป๊อปอัปแล้วลองใหม่", "The browser blocked the print window — allow pop-ups and try again")); });

  if (!canView) return <AccessDenied permission="qc.view" />;

  const visible = (b: QcBoxView) => filter === "all" || qcBoxDot(b.count) === filter;
  const panel = box && (
    <BoxPanel box={box} others={allBoxes.filter((b) => b.id !== box.id)} canEdit={canEdit} busy={busy}
      onSaveLines={(lines, msg) => saveLines(box, lines, msg)} onRename={(l, le) => rename(box, l, le)} onMoveLine={(i, to) => moveLine(box, i, to)}
      onConfirm={() => confirmBox(box)} onUnconfirm={() => unconfirmBox(box)} onPrint={() => printLabels([box])} onMerge={(to) => mergeBox(box, to)} onDelete={() => deleteBox(box)}
      onClose={() => setSel(null)} />
  );
  const pct = prog.total ? Math.round((prog.clear / prog.total) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1600px] px-3 py-3 md:px-5 md:py-4">
      {/* หัวจอ */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href="/master/qc-warehouse" className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2 text-sm text-slate-600 hover:bg-slate-50" title={t("กลับหน้าแผนก QC", "Back to QC department")}><Icon value="i:arrow-left" size={16} /><span className="hidden sm:inline">{t("แผนก QC", "QC")}</span></Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold text-slate-800 md:text-xl">{t("จัดการสถานะปัจจุบัน", "Manage current status")}</h1>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">{t(`เคลียร์แล้ว ${prog.clear}/${prog.total} กล่อง`, `Cleared ${prog.clear}/${prog.total} boxes`)}</span>
            <span className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-slate-100 sm:block"><span className="block h-full bg-emerald-500" style={{ width: `${pct}%` }} /></span>
            {prog.pending > 0 && <span className="text-amber-600">· {t(`ค้าง ${prog.pending}`, `${prog.pending} pending`)}</span>}
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto">
          <button type="button" onClick={undoLast} disabled={!undoCount || busy} title={t("ย้อนการกระทำล่าสุด", "Undo the last action")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:arrow-back-up" size={16} />{t("ย้อนกลับ", "Undo")}{undoCount > 0 && <span className="text-xs text-slate-400">({undoCount})</span>}</button>
          {soldLines.length > 0 && <button type="button" onClick={() => setSoldOpen(true)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-blue-200 px-2.5 text-sm text-blue-700 hover:bg-blue-50"><Icon value="i:shopping-cart" size={16} />{t("ขายก่อน QC", "Sold before QC")} {soldLines.length}</button>}
          {allBoxes.length > 0 && <button type="button" onClick={() => printLabels(allBoxes)} className="hidden h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-600 hover:bg-slate-50 md:inline-flex"><Icon value="i:qrcode" size={16} />{t("พิมพ์ QR ทุกกล่อง", "Print all QR")}</button>}
          {canEdit && zoneOk && <button type="button" onClick={() => createBox()} disabled={busy} className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"><Icon value="i:plus" size={16} />{t("สร้างกล่องใหม่", "New box")}</button>}
        </div>
      </div>

      {loading ? <LoadingState label={t("กำลังโหลดโซน QC…", "Loading the QC zone…")} />
        : err ? <ErrorState title={err} onRetry={() => void load(true)} />
        : !zoneOk ? <EmptyState icon={<Icon value="i:box" />} title={t("ยังไม่ได้ตั้งโซน QC ในคลัง 3D", "No QC zone in the 3D warehouse yet")} hint={t("คลัง 3D → จัดผัง → ถังสีปูพื้น ลากกรอบ → แผงโซนสี \"เป็นโซนของแผนก\" เลือก QC", "3D warehouse → Edit layout → Paint floor, drag the area → in the paint-zone panel choose \"Department zone\" = QC")} action={{ label: t("ไปคลัง 3D", "Open 3D warehouse"), onClick: () => { window.location.href = "/inventory/layout"; } }} />
        : (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="min-w-0 space-y-3">
              <DeptZone3D dept="QC" title={t("โซน QC · แตะกล่องเพื่อเปิด", "QC zone · tap a box to open")} boxColors={boxColors} activeBox={sel} onPickBox={(id) => setSel(id)} reloadKey={reloadKey} prefKey="qc_box_count_3d_open" />

              {/* กองกล่อง (ภาพแบน — แตะง่ายบนมือถือ) */}
              <section className="rounded-2xl border border-slate-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800">{t("กองกล่อง", "Box stacks")}</span>
                  <Legend />
                  <div className="ml-auto">
                    <Choice use="one" collapseAt={false} collapseAtMobile={false} value={filter} onChange={setFilter} options={[
                      { key: "all", label: t("ทั้งหมด", "All"), count: prog.total },
                      { key: "none", label: t("ยังไม่นับ", "Not counted"), count: prog.none },
                      { key: "pending", label: t("ค้าง", "Pending"), count: prog.pending },
                      { key: "clear", label: t("เคลียร์", "Cleared"), count: prog.clear },
                    ]} />
                  </div>
                </div>
                {!stacks.length ? (
                  <EmptyState icon={<Icon value="i:packages" />} title={t("โซน QC ยังไม่มีกองกล่อง", "No box stacks in the QC zone yet")} hint={t("กด \"สร้างกล่องใหม่\" ระบบจะวางกองให้ในโซน QC เอง", "Press \"New box\" and a stack will be placed in the QC zone for you")} />
                ) : (
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {stacks.map((st) => (
                      <div key={st.id} className="w-[150px] shrink-0 rounded-xl bg-slate-50 p-2 md:w-[170px]">
                        <div className="mb-1.5 flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold text-slate-600" title={st.label}>{st.label}</span>
                          <span className="text-[11px] text-slate-400">{st.boxes.length}</span>
                        </div>
                        <div className="space-y-1.5">
                          {canEdit && <button type="button" disabled={busy} onClick={() => createBox(st.id)} className="flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 text-xs text-slate-500 hover:bg-white disabled:opacity-50"><Icon value="i:plus" size={14} />{t("กล่องบนสุด", "Box on top")}</button>}
                          {st.boxes.map((b) => {
                            const d = qcBoxDot(b.count); const on = b.id === sel;
                            return (
                              <button key={b.id} type="button" onClick={() => setSel(b.id)} aria-pressed={on}
                                className={`block w-full rounded-lg border bg-white px-2 py-1.5 text-left transition ${on ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-300"} ${visible(b) ? "" : "opacity-30"}`}>
                                <div className="flex items-center gap-1.5">
                                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: QC_DOT_COLOR[d] }} aria-hidden />
                                  <span className="truncate text-xs font-semibold text-slate-800">{b.name}</span>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="font-mono">{b.code}</span>
                                  <span>{t(`${b.lines.length} รายการ`, `${b.lines.length} items`)}</span>
                                </div>
                              </button>
                            );
                          })}
                          {!st.boxes.length && <div className="py-2 text-center text-[11px] text-slate-400">{t("กองว่าง", "Empty stack")}</div>}
                        </div>
                      </div>
                    ))}
                    {canEdit && <button type="button" disabled={busy} onClick={addStack} className="flex w-[110px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 text-xs text-slate-500 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:plus" size={18} />{t("กองใหม่", "New stack")}</button>}
                  </div>
                )}
              </section>
            </div>

            {/* แผงกล่อง: PC อยู่ขวา (ติดจอ) · มือถือ = แผ่นล่าง */}
            {wide ? (
              <aside className="sticky top-3 h-[calc(100dvh-120px)] min-h-[420px] rounded-2xl border border-slate-200 bg-white p-3">
                {panel ?? <EmptyState icon={<Icon value="i:hand-click" />} title={t("แตะกล่องเพื่อเริ่มนับ", "Tap a box to start counting")} hint={t("นับไปทีละกล่องได้เลย ไม่ต้องนับทั้งโซนก่อน · ทุกอย่างเป็นร่างจนกด \"ยืนยันกล่องนี้\"", "Count one box at a time · everything stays a draft until you press \"Confirm this box\"")} />}
              </aside>
            ) : (
              <BottomSheet open={!!box} onClose={() => setSel(null)} backKey="qc-box">
                <div className="h-[70dvh]">{panel}</div>
              </BottomSheet>
            )}
          </div>
        )}

      {/* รายการ "ขายก่อน QC" — ไม่ได้หาย รวมไว้เช็กทีหลัง */}
      <ERPModal open={soldOpen} onClose={() => setSoldOpen(false)} title={t("ขายก่อน QC — รอเช็กทีหลัง", "Sold before QC — to check later")} size="lg">
        <p className="mb-2 text-xs text-slate-500">{qcBoxStatusMeta("sold").hint}</p>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {soldLines.map(({ box: b, line: l }, i) => (
            <button key={`${b.id}-${i}`} type="button" onClick={() => { setSoldOpen(false); setSel(b.id); }} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-800">{l.name || l.code}</span><span className="block font-mono text-[11px] text-slate-500">{l.code}</span></span>
              <span className="text-sm tabular-nums text-slate-700">{l.qty.toLocaleString()}</span>
              <span className="w-24 truncate text-right text-xs text-slate-500">{b.code}</span>
            </button>
          ))}
        </div>
      </ERPModal>
    </div>
  );
}

function Legend() {
  const t = useT();
  const item = (d: QcBoxDot, label: string) => <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: QC_DOT_COLOR[d] }} />{label}</span>;
  return <span className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">{item("none", t("ยังไม่นับ", "Not counted"))}{item("pending", t("ค้างรอตรวจ", "Waiting QC"))}{item("clear", t("เคลียร์แล้ว", "Cleared"))}</span>;
}
