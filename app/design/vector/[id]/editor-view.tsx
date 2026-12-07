"use client";
/**
 * ตัวแก้ไข Vector — เซสชัน 1: เปิดไฟล์จริงในเบราว์เซอร์ (SVG · PDF หลายหน้า · AI · EPS · DXF · PNG/JPG เป็นรูปอ้างอิง)
 *   โหลดจาก Drive ทีละชิ้น → แปลงใน Web Worker (แถบความคืบหน้า) → ภาพตัวอย่าง + ต้นไม้โครงสร้าง + แจ้งเตือนภาษาคน
 *   PC: ซ้าย = โครงสร้าง (หน้า > เลเยอร์ > กลุ่ม > ชิ้น) · กลาง = ภาพ · ขวา = แจ้งเตือน/ข้อมูล/รูปฝัง/เวอร์ชัน
 *   มือถือ: ภาพด้านบน + แท็บ โครงสร้าง / แจ้งเตือน / ข้อมูล
 *   ฟอนต์หาย → เลือกฟอนต์แทน/อัปฟอนต์/เก็บเป็นเส้น (จำใน font_map) · DXF → เลือกหน่วย + ไฮไลต์เส้นไม่เชื่อม · รูปฝัง → ดาวน์โหลด/บันทึกลง Drive "ส่งออก"
 *   แปลงไม่สำเร็จ → โชว์ภาพตัวอย่างจาก Drive แทน + บอกเหตุผล · เปิดหน้า = ลง audit "vector.open"
 *   ผ้าใบแก้ไขได้ (ซูม/เลือก/วาด) = เซสชัน 2
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { BgJobsDock } from "@/components/bg-jobs-dock";
import { ScrollTabs } from "@/components/scroll-tabs";
import { UploadProgress } from "@/components/upload-progress";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useMediaQuery } from "@/lib/use-media-query";
import { formatDateTime } from "@/lib/date";
import { fmtBytes, VECTOR_KIND_LABEL, vectorKindOf, type VectorFileDetail, type VectorFontMap, type VectorVersionRow } from "@/lib/vector-editor/shared";
import { deleteVectorFile, getVectorFile, restoreVectorFile, updateVectorFile, vectorThumbUrl } from "@/lib/vector-editor/client";
import { missingFonts } from "@/lib/vector-editor/import";
import type { VTreeNode } from "@/lib/vector-editor/import-svg";
import { VectorUploadBox } from "@/components/vector-editor/upload-box";
import { VectorEditModal } from "@/components/vector-editor/edit-modal";
import { VectorImage } from "@/components/vector-editor/vector-image";
import { useVectorOpen } from "@/components/vector-editor/use-vector-open";
import { StructureTree } from "@/components/vector-editor/structure-tree";
import { VectorPreview } from "@/components/vector-editor/vector-preview";
import { EmbeddedImages, FileSummary, ImportIssues } from "@/components/vector-editor/import-panels";
import { MissingFontModal } from "@/components/vector-editor/missing-font-modal";
import { DxfUnitModal } from "@/components/vector-editor/dxf-unit-modal";
import { useBrandFonts } from "@/app/tasks/studio/use-type";

const KIND_TH: Record<VectorVersionRow["kind"], string> = { original: "ต้นฉบับ", version: "เวอร์ชัน", export: "ส่งออก" };
type MobileTab = "tree" | "issues" | "info";
const H3 = "text-xs font-semibold uppercase tracking-wide text-slate-500";

function findByImage(n: VTreeNode, imageId: string): string | null {
  if (n.imageId === imageId) return n.vid;
  for (const c of n.children ?? []) { const v = findByImage(c, imageId); if (v) return v; }
  return null;
}
function findNode(n: VTreeNode, vid: string): VTreeNode | null {
  if (n.vid === vid) return n;
  for (const c of n.children ?? []) { const v = findNode(c, vid); if (v) return v; }
  return null;
}

export function VectorEditorView({ id }: { id: string }) {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  const canEdit = can("vector.edit");
  const canExport = can("vector.export");
  const [file, setFile] = useState<VectorFileDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pageIdx, setPageIdx] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [mTab, setMTab] = useState<MobileTab>("tree");
  const [fontModal, setFontModal] = useState<{ focus: string | null } | null>(null);
  const [dxfModal, setDxfModal] = useState(false);
  const [showGaps, setShowGaps] = useState(true);
  const fontsApi = useBrandFonts();

  const load = useCallback(async (open = false) => {
    try { const d = await getVectorFile(id, open); setFile(d); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { if (permsReady && can("vector.view")) void load(true); }, [load, permsReady, can]);

  // เวอร์ชันที่กำลังดู: ค่าเริ่ม = ล่าสุด (เวอร์ชันใหม่สุด ถ้าไม่มี = ต้นฉบับ) · ไฟล์ส่งออกเปิดดูได้ถ้าเลือกเอง
  const versions = useMemo(() => [...(file?.versions ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)), [file]);
  const current = versions.find((v) => v.id === selId) ?? versions.find((v) => v.kind !== "export") ?? versions[0] ?? null;
  const kind = current ? vectorKindOf(current.file_name) : null;
  const fileId = file?.id ?? null, curId = current?.id ?? null;
  const target = useMemo(() => (fileId && current ? { fileId, versionId: current.id, kind, size: current.size_bytes, name: current.file_name } : null), [fileId, curId]); // eslint-disable-line react-hooks/exhaustive-deps
  const { state, reopen, cancel } = useVectorOpen(target);
  useEffect(() => { setPageIdx(0); setSelected(null); }, [curId]);

  const doc = state.phase === "ready" ? state.doc : null;
  const page = doc?.pages[Math.min(pageIdx, doc.pages.length - 1)] ?? null;
  const fontMap: VectorFontMap = useMemo(() => file?.font_map ?? {}, [file?.font_map]);
  const notInLibrary = useMemo(() => (doc ? missingFonts(doc.fonts, fontsApi.fonts.filter((f) => !f.deleted_at)) : []), [doc, fontsApi.fonts]);
  const unresolved = useMemo(() => new Set(notInLibrary.filter((f) => !fontMap[f.name]).map((f) => f.name)), [notInLibrary, fontMap]);
  const selNode = page && selected ? findNode(page.tree, selected) : null;

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์เปิด Vector Editor" />;
  if (err) return <div className="p-6"><ErrorState title="เปิดไฟล์ไม่สำเร็จ" hint={err} onRetry={() => void load()} /></div>;
  if (!file) return <LoadingState label="กำลังเปิดไฟล์…" />;

  const trash = async () => {
    try {
      await deleteVectorFile(file.id);
      toast.undo(`ย้าย "${file.name}" ไปถังขยะแล้ว`, async () => { await restoreVectorFile(file.id); void load(); });
      void load();
    } catch (e) { toast.error((e as Error).message); }
  };
  const saveFontMap = async (next: VectorFontMap) => { const d = await updateVectorFile(file.id, { font_map: next }); setFile(d); };
  const applyDxf = (unitMm: number, gapTolMm: number) => { void reopen({ dxfUnitMm: unitMm, gapTolMm }); };

  // ── ส่วนประกอบ ──
  const canvas = (
    <div className="relative min-h-[260px] flex-1 overflow-auto bg-slate-100">
      <div className="flex min-h-full min-w-full items-start justify-center p-4 md:items-center md:p-6">
        {!current ? <div className="text-sm text-slate-500">ยังไม่มีไฟล์ในงานนี้</div>
          : state.phase === "download" || state.phase === "convert" || state.phase === "idle" ? (
            <div className="w-full max-w-md space-y-2 pt-6">
              <UploadProgress label={state.phase === "download" ? "กำลังโหลดไฟล์จาก Drive" : state.phase === "convert" ? state.step : "เตรียมเปิดไฟล์"}
                name={current.file_name} size={current.size_bytes ?? undefined} pct={state.phase === "idle" ? 0 : state.pct} onCancel={cancel} />
              <p className="text-center text-[12px] text-slate-500">แปลงในเครื่องนี้ ไม่ส่งไฟล์ไปที่อื่น · ไฟล์ใหญ่/EPS ครั้งแรกอาจนานหน่อย</p>
            </div>
          ) : state.phase === "error" ? (
            <div className="w-full max-w-lg space-y-3">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
                <div className="font-medium"><Icon name="alert-triangle" /> เปิดไฟล์แบบอ่านโครงสร้างไม่ได้</div>
                <div className="mt-0.5">{state.message}</div>
                <button type="button" className="mt-1 text-[12px] underline" onClick={() => void reopen()}>ลองใหม่</button>
              </div>
              <div className="bg-white shadow-md">
                <VectorImage key={current.id} eager alt={current.file_name} className="block w-full" srcs={[vectorThumbUrl(file.id, 1600, current.id)]}
                  fallback={<div className="p-8 text-sm text-slate-500">ยังไม่มีภาพตัวอย่างจาก Drive — ลองรีเฟรชอีกครู่ หรือเปิดใน Drive</div>} />
              </div>
              <p className="text-center text-[12px] text-slate-500">ด้านบนคือภาพตัวอย่างจาก Google Drive (ดูอย่างเดียว)</p>
            </div>
          ) : page ? (
            <VectorPreview page={page} urls={state.urls} selected={selected} zoom={zoom} gapPoints={doc?.dxf?.gapPoints} showGaps={showGaps} />
          ) : null}
      </div>
      {selNode && (
        <div className="absolute bottom-2 left-2 right-2 flex items-center gap-2 rounded-md bg-white/95 px-3 py-1.5 text-[12px] text-slate-700 shadow md:right-auto">
          <span className="truncate font-medium">{selNode.name}</span>
          {selNode.spot && <span className="text-slate-500">สี {selNode.spot}</span>}
          {selNode.font && <span className="text-slate-500">ฟอนต์ {selNode.font}</span>}
          {selNode.nodes ? <span className="text-slate-500">{selNode.nodes} จุด</span> : null}
          <button type="button" className="ml-1 text-slate-400 hover:text-slate-700" onClick={() => setSelected(null)} aria-label="เลิกเลือก"><Icon name="x" /></button>
        </div>
      )}
    </div>
  );

  const treePanel = page ? (
    <StructureTree root={page.tree} selected={selected} onSelect={setSelected} missingFonts={unresolved} onFixFont={(f) => setFontModal({ focus: f })} />
  ) : <p className="px-3 py-4 text-[12px] text-slate-500">{state.phase === "error" ? "ไม่มีโครงสร้าง (เปิดได้แค่ภาพตัวอย่าง)" : "กำลังอ่านโครงสร้าง…"}</p>;

  const issuesPanel = doc ? (
    <ImportIssues doc={doc} missingFontCount={unresolved.size} resolvedFontCount={notInLibrary.length - unresolved.size}
      actions={{ onFixFonts: notInLibrary.length ? () => setFontModal({ focus: null }) : undefined, onDxfSettings: doc.dxf ? () => setDxfModal(true) : undefined, showGaps, onToggleGaps: () => setShowGaps((v) => !v) }} />
  ) : null;

  const infoPanel = (
    <div className="space-y-4">
      {doc && (
        <section>
          <h3 className={`mb-1 ${H3}`}>ในไฟล์</h3>
          <FileSummary doc={doc} pageIndex={pageIdx} />
          {doc.dxf && <button type="button" className="mt-1 text-[12px] text-blue-600 hover:underline" onClick={() => setDxfModal(true)}><Icon name="ruler" /> หน่วย/ระยะเชื่อมเส้น DXF</button>}
        </section>
      )}
      {doc && doc.images.length > 0 && state.phase === "ready" && (
        <section>
          <h3 className={`mb-1 ${H3}`}>รูปที่ฝังในไฟล์ ({doc.images.length})</h3>
          <EmbeddedImages images={doc.images} urls={state.urls} fileId={file.id} fileName={file.name} canSave={canEdit && !file.deleted_at}
            selectedImageId={selNode?.imageId ?? null}
            onSelect={(imgId) => {
              const pi = doc.pages.findIndex((p) => findByImage(p.tree, imgId));
              if (pi >= 0) { setPageIdx(pi); setSelected(findByImage(doc.pages[pi].tree, imgId)); }
            }} />
        </section>
      )}
      <section>
        <h3 className={`mb-1 ${H3}`}>ข้อมูลงาน</h3>
        <dl className="grid grid-cols-[88px_1fr] gap-x-2 gap-y-1 text-sm">
          <dt className="text-slate-500">ชนิด</dt><dd>{VECTOR_KIND_LABEL[file.file_kind]}</dd>
          <dt className="text-slate-500">ใบสั่งขาย</dt><dd>{file.order_no ?? "—"}</dd>
          <dt className="text-slate-500">ลูกค้า</dt><dd>{file.customer_name ?? "—"}</dd>
          <dt className="text-slate-500">แบรนด์</dt><dd>{file.brand_name ?? "—"}</dd>
          <dt className="text-slate-500">Design sheet</dt><dd>{file.design_sheet_code ? `${file.design_sheet_code} · ${file.design_sheet_name ?? ""}` : "—"}</dd>
          <dt className="text-slate-500">SKU</dt><dd>{file.sku_code ?? "—"}</dd>
          <dt className="text-slate-500">แท็ก</dt>
          <dd className="flex flex-wrap gap-1">{file.tags?.length ? file.tags.map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 text-xs">{t}</span>) : "—"}</dd>
          {file.note && <><dt className="text-slate-500">โน้ต</dt><dd className="whitespace-pre-wrap">{file.note}</dd></>}
        </dl>
      </section>
      <section>
        <div className="mb-1 flex items-center gap-2">
          <h3 className={H3}>เวอร์ชัน ({versions.length})</h3>
          {canExport && file.drive_folder_url && (
            <a href={file.drive_folder_url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline">
              <Icon value="i:folder" /> โฟลเดอร์ Drive
            </a>
          )}
        </div>
        <ul className="space-y-1">
          {versions.map((v) => (
            <li key={v.id}>
              <button type="button" onClick={() => setSelId(v.id)}
                className={`w-full rounded-md border px-2 py-1.5 text-left text-sm ${current?.id === v.id ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <div className="flex items-center gap-1.5">
                  <span className="font-medium">{KIND_TH[v.kind]}{v.kind !== "original" ? ` ${v.version_no}` : ""}</span>
                  {v.locked && <span className="rounded bg-slate-800 px-1 text-[10px] text-white" title="ล็อกใน Drive — แก้ทับไม่ได้">ล็อก</span>}
                  <span className="ml-auto text-xs text-slate-500">{fmtBytes(v.size_bytes)}</span>
                </div>
                <div className="truncate text-xs text-slate-500">{v.kind === "export" ? `${v.file_name} · ` : ""}{formatDateTime(v.created_at)}{v.created_by_name ? ` · ${v.created_by_name}` : ""}</div>
              </button>
              {canExport && v.drive_url && current?.id === v.id && (
                <a href={v.drive_url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 px-2 text-xs text-indigo-600 hover:underline">
                  <Icon value="i:external-link" /> เปิดไฟล์นี้ใน Drive
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>
      {canEdit && !file.deleted_at && (
        <section>
          <button type="button" onClick={() => setShowUpload((s) => !s)} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-50">
            <Icon value="i:upload" /> อัปเวอร์ชันใหม่
          </button>
          {showUpload && (
            <div className="mt-2">
              <VectorUploadBox target={{ kind: "version", fileId: file.id }} multiple={false} hint="ไฟล์เดียว · ต้นฉบับเดิมยังอยู่ครบ"
                onUploaded={() => { setShowUpload(false); setSelId(null); void load(); toast.success("เพิ่มเวอร์ชันใหม่แล้ว"); }} />
            </div>
          )}
        </section>
      )}
      <section className="border-t border-slate-100 pt-3 text-[12px]">
        <a href="/design/vector/fonts" className="inline-flex items-center gap-1 text-indigo-600 hover:underline"><Icon name="typography" /> คลังฟอนต์ (สลัก/ปัก/พิมพ์)</a>
      </section>
      {canEdit && !file.deleted_at && (
        <section className="border-t border-slate-100 pt-3">
          <button type="button" onClick={() => void trash()} className="inline-flex items-center gap-1 text-sm text-red-600 hover:underline"><Icon value="i:trash" /> ย้ายไปถังขยะ</button>
        </section>
      )}
      {file.deleted_at && canEdit && (
        <button type="button" onClick={() => void restoreVectorFile(file.id).then(() => load()).catch((e) => toast.error((e as Error).message))}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm"><Icon value="i:arrow-back-up" /> กู้คืนจากถังขยะ</button>
      )}
    </div>
  );

  const issueCount = (doc?.issues.filter((i) => i.level !== "info").length ?? 0) + (unresolved.size ? 1 : 0);

  return (
    <div className="flex h-[calc(100dvh-56px)] min-h-[520px] flex-col bg-slate-100">
      {/* แถบบน */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <a href={file.so_order_id ? `/design/vector?so=${file.so_order_id}` : "/design/vector"} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
          <Icon value="i:arrow-back-up" /> คลังไฟล์
        </a>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-slate-900">{file.name}</div>
          <div className="truncate text-xs text-slate-500">{[file.order_no, file.customer_name, file.brand_name].filter(Boolean).join(" · ") || "ไม่ผูกออเดอร์"}</div>
        </div>
        {file.deleted_at && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">อยู่ในถังขยะ</span>}
        {doc && doc.pages.length > 1 && (
          <div className="flex items-center gap-1 rounded-md border border-slate-200 px-1 text-sm">
            <button type="button" className="px-1.5 py-0.5 disabled:opacity-30" disabled={pageIdx === 0} onClick={() => { setPageIdx((p) => p - 1); setSelected(null); }} aria-label="หน้าก่อน"><Icon name="chevron-up" /></button>
            <span className="tabular-nums">หน้า {pageIdx + 1}/{doc.pages.length}</span>
            <button type="button" className="px-1.5 py-0.5 disabled:opacity-30" disabled={pageIdx >= doc.pages.length - 1} onClick={() => { setPageIdx((p) => p + 1); setSelected(null); }} aria-label="หน้าถัดไป"><Icon name="chevron-down" /></button>
          </div>
        )}
        <div className="flex items-center gap-1 rounded-md border border-slate-200 px-1 text-sm">
          <button type="button" className="px-1.5 py-0.5" onClick={() => setZoom((z) => Math.max(0.25, +(z / 1.25).toFixed(2)))} title="ซูมออก">−</button>
          <button type="button" className="w-12 tabular-nums" onClick={() => setZoom(1)} title="พอดี">{Math.round(zoom * 100)}%</button>
          <button type="button" className="px-1.5 py-0.5" onClick={() => setZoom((z) => Math.min(8, +(z * 1.25).toFixed(2)))} title="ซูมเข้า">＋</button>
        </div>
        {canEdit && !file.deleted_at && (
          <button type="button" onClick={() => setEditOpen(true)} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-sm hover:bg-slate-50">
            <Icon value="i:pencil" /> แก้ข้อมูล
          </button>
        )}
      </div>

      {phone ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-[46%] min-h-[240px] flex-col">{canvas}</div>
          <div className="border-y border-slate-200 bg-white px-2 py-1">
            <ScrollTabs items={[
              { key: "tree", label: "โครงสร้าง", icon: "stack-2", count: page?.objects ?? null },
              { key: "issues", label: "แจ้งเตือน", icon: "alert-triangle", count: issueCount || null },
              { key: "info", label: "ข้อมูล", icon: "info-circle" },
            ]} activeKey={mTab} onChange={(k) => setMTab(k as MobileTab)} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto bg-white p-2">
            {mTab === "tree" ? treePanel : mTab === "issues" ? (issuesPanel ?? <p className="p-3 text-[12px] text-slate-500">รอเปิดไฟล์…</p>) : infoPanel}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-white pt-2">
            <div className="flex items-center gap-2 px-3 pb-2">
              <h3 className={H3}>โครงสร้าง</h3>
              {page && <span className="ml-auto text-[11px] text-slate-400">{page.objects.toLocaleString()} ชิ้น · {page.nodes.toLocaleString()} จุด</span>}
            </div>
            {treePanel}
          </aside>
          {canvas}
          <aside className="w-80 shrink-0 space-y-4 overflow-y-auto border-l border-slate-200 bg-white p-3">
            {issuesPanel && <section><h3 className={`mb-1 ${H3}`}>แจ้งเตือน</h3>{issuesPanel}</section>}
            {infoPanel}
          </aside>
        </div>
      )}

      {doc && notInLibrary.length > 0 && (
        <MissingFontModal open={!!fontModal} onClose={() => setFontModal(null)} phone={phone} missing={notInLibrary} fontMap={fontMap}
          library={fontsApi.fonts} canUpload={fontsApi.can.edit} onFontAdded={fontsApi.upsert} onSave={saveFontMap} focusFont={fontModal?.focus ?? null} />
      )}
      {doc?.dxf && <DxfUnitModal open={dxfModal} onClose={() => setDxfModal(false)} phone={phone} info={doc.dxf} onApply={applyDxf} />}
      <VectorEditModal row={file} open={editOpen} onClose={() => setEditOpen(false)} onSaved={() => void load()} />
      <BgJobsDock />
    </div>
  );
}
