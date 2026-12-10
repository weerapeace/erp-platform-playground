"use client";
/**
 * ส่วน "ไฟล์ Vector" ในหน้าใบสั่งขาย (แบบใหม่ RedesignSoPanel · 2026-12-09)
 *   ซ้าย: ชิปกรอง (ทั้งหมด / พร้อมผลิต / กำลังแก้ / ต้นฉบับลูกค้า) · การ์ดไฟล์ (รูปย่อ · ป้ายสถานะ · เวอร์ชัน + ใครแก้ · ฟอนต์ที่ยังไม่แปลงเป็นเส้น)
 *         ปุ่ม เปิดใน Vector Editor / ส่งออก / ⋯ · กล่องลากวางอัปไฟล์ลูกค้า (ต้นฉบับล็อกใน Drive)
 *   ขวา (มือถือ = ต่อด้านล่าง): "ความพร้อมไฟล์ส่งผลิต" + "ไฟล์แนบอื่นในใบนี้" (ไฟล์ .ai .pdf .eps .svg .dxf .psd จากอัลบั้มไฟล์ลูกค้าที่ผูกใบนี้ → ปุ่มเปิดด้วย lib/open-with)
 *   สถานะคิดจากเวอร์ชันจริง (lib/vector-editor/so-status) · ไม่มีสิทธิ์ vector.view = ไม่แสดง
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { RowMenu, type RowMenuItem } from "@/components/seller-bill-panel/row-menu";
import { OpenWithButtons } from "@/components/open-with";
import { apiFetch } from "@/lib/api";
import { canOpenWithAny, sourceKeyOf, type OpenWithSource } from "@/lib/open-with";
import { r2ImageUrl } from "@/lib/r2-image";
import type { CustomerFileAlbumView } from "@/lib/customer-files-api";
import { fmtBytes, VECTOR_KIND_LABEL, type VectorFileRow } from "@/lib/vector-editor/shared";
import { deleteVectorFile, listVectorFiles, restoreVectorFile, setVectorJobStatus } from "@/lib/vector-editor/client";
import { VECTOR_JOB_STATUS_INFO, readVectorJobStatus, type VectorJobStatus } from "@/lib/vector-editor/job-status";
import { SO_VECTOR_STATUS, countSoVectorStatus, filterSoVectorFiles, soVectorReadiness, soVectorStatus, soVectorWhen, type SoVectorFilter } from "@/lib/vector-editor/so-status";
import { VectorImage, thumbSrcs } from "@/components/vector-editor/vector-image";
import { VectorUploadBox } from "./upload-box";
import { withVectorFrom } from "@/lib/vector-editor/back-target";

const FILTERS: { key: SoVectorFilter; label: string }[] = [
  { key: "all", label: "ทั้งหมด" },
  { key: "ready", label: SO_VECTOR_STATUS.ready.short },
  { key: "editing", label: SO_VECTOR_STATUS.editing.short },
  { key: "original", label: SO_VECTOR_STATUS.original.short },
];
const DOT: Record<string, string> = { ready: "bg-emerald-500", editing: "bg-indigo-500", original: "bg-slate-400" };

type OtherFile = { id: string; name: string; size: number | null; from: string; albumTitle: string; source: OpenWithSource; key: string | null };

export function VectorFilesSoPanel({ soOrderId, customerId }: { soOrderId: string; customerId?: string | null }) {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const allowed = can("vector.view");
  const canEdit = can("vector.edit");
  const canCustomerFiles = can("customer_files.view");
  const [rows, setRows] = useState<VectorFileRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<SoVectorFilter>("all");
  const [others, setOthers] = useState<OtherFile[] | null>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!allowed) return;
    try { setRows(await listVectorFiles({ soOrderId })); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [allowed, soOrderId]);
  useEffect(() => { void load(); }, [load]);

  // ไฟล์แนบอื่นในใบนี้ = ไฟล์ในอัลบั้ม "ไฟล์จากลูกค้า" ที่ผูกใบนี้ และเปิดเข้า Vector ได้ (ใบสั่งขายไม่มีช่องไฟล์แนบของตัวเอง)
  useEffect(() => {
    if (!allowed || !canCustomerFiles) { setOthers([]); return; }
    let off = false;
    apiFetch(`/api/customer-files?so=${soOrderId}&limit=30`).then((r) => r.json()).then((j: { albums?: CustomerFileAlbumView[] }) => {
      if (off) return;
      const out: OtherFile[] = [];
      for (const al of j.albums ?? []) {
        for (const it of al.items ?? []) {
          if (it.trashed || !it.r2_key) continue;
          const name = it.ext && !/\.[a-z0-9]{2,5}$/i.test(it.name) ? `${it.name}.${it.ext}` : it.name;
          if (!canOpenWithAny(name)) continue;
          const source: OpenWithSource = it.r2_key.startsWith("drive:")
            ? { type: "drive", driveFileId: it.r2_key.slice(6) }
            : { type: "url", url: r2ImageUrl(it.r2_key) ?? "", key: `r2:${it.r2_key}` };
          out.push({ id: it.id, name, size: it.size, from: it.sender_name ? `LINE · ${it.sender_name}` : "ไฟล์จากลูกค้า", albumTitle: al.custom_title || al.title, source, key: sourceKeyOf(source) });
        }
      }
      setOthers(out);
    }).catch(() => { if (!off) setOthers([]); });
    return () => { off = true; };
  }, [allowed, canCustomerFiles, soOrderId]);

  const list = useMemo(() => rows ?? [], [rows]);
  const counts = useMemo(() => countSoVectorStatus(list), [list]);
  const shown = useMemo(() => filterSoVectorFiles(list, filter), [list, filter]);
  const readiness = useMemo(() => soVectorReadiness(list), [list]);
  const openedBySource = useMemo(() => new Map(list.filter((r) => r.source_key).map((r) => [r.source_key as string, r.id])), [list]);
  const notOpened = (others ?? []).filter((o) => !o.key || !openedBySource.has(o.key)).length;

  if (!permsReady || !allowed) return null;

  // ทำเครื่องหมาย/ยกเลิก "พร้อมผลิต" (สถานะงานต่อไฟล์ · lib/vector-editor/job-status) — ย้อนกลับได้ในแจ้งผล
  const setJob = async (r: VectorFileRow, next: VectorJobStatus | null) => {
    const prev = readVectorJobStatus(r);
    try {
      await setVectorJobStatus(r.id, next); void load();
      toast.undo(next === "production" ? `ทำเครื่องหมาย "${r.name}" พร้อมผลิตแล้ว` : `ยกเลิกพร้อมผลิต "${r.name}" แล้ว`, async () => { await setVectorJobStatus(r.id, prev); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (r: VectorFileRow) => {
    try {
      await deleteVectorFile(r.id);
      void load();
      toast.undo(`ย้าย "${r.name}" ไปถังขยะแล้ว`, async () => { await restoreVectorFile(r.id); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const here = typeof window !== "undefined" ? window.location.pathname + window.location.search : null;

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-800">
          <Icon value="i:vector-bezier" /> ไฟล์ Vector
        </h3>
        <span className="text-[12px] text-slate-500">{rows ? `${list.length} ไฟล์` : "กำลังโหลด…"}</span>
        {list.length > 1 && (
          <a href={`/design/vector?so=${soOrderId}`} className="ml-auto text-[12px] text-indigo-600 hover:underline">ดูทั้งหมดในคลัง Vector →</a>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
        {/* ── ซ้าย: ชิปกรอง + การ์ดไฟล์ + กล่องลากวาง ── */}
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-2">
            <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-0.5">
              {FILTERS.map((f) => (
                <button key={f.key} type="button" onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[12px] ${filter === f.key ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                  {f.label} <span className={filter === f.key ? "text-white/70" : "text-slate-400"}>{counts[f.key]}</span>
                </button>
              ))}
            </div>
            {canEdit && (
              <button type="button" onClick={() => dropRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800">
                <Icon value="i:upload" /> อัปไฟล์
              </button>
            )}
          </div>

          {err && <p className="mb-2 text-[12px] text-red-600">โหลดรายการไฟล์ไม่สำเร็จ: {err} <button type="button" className="underline" onClick={() => void load()}>ลองใหม่</button></p>}
          {!rows && !err && <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-lg bg-slate-100" />)}</div>}
          {rows && list.length === 0 && (
            <p className="mb-2 text-[12px] text-slate-500">ยังไม่มีไฟล์งานของใบนี้{canEdit ? " — ลากไฟล์มาวางในกล่องด้านล่าง (ต้นฉบับจะถูกล็อกไว้ ไม่ถูกแก้ทับ)" : ""}</p>
          )}
          {rows && list.length > 0 && shown.length === 0 && (
            <p className="mb-2 text-[12px] text-slate-500">ไม่มีไฟล์สถานะ &quot;{FILTERS.find((f) => f.key === filter)?.label}&quot; <button type="button" className="text-indigo-600 underline" onClick={() => setFilter("all")}>ดูทั้งหมด</button></p>
          )}

          {shown.length > 0 && (
            <ul className="space-y-2">
              {shown.map((r) => <FileCard key={r.id} r={r} canEdit={canEdit} onRemove={() => void remove(r)} onJob={(s) => void setJob(r, s)} />)}
            </ul>
          )}

          {canEdit && (
            <div ref={dropRef} className="mt-3">
              <VectorUploadBox target={{ kind: "original", soOrderId, customerId: customerId ?? null }} existing={list}
                onUploaded={() => void load()}
                hint="ลากไฟล์ .ai .pdf .eps .svg .dxf .psd มาวาง · ผูกกับใบสั่งขายนี้และเข้าคลังไฟล์ Vector อัตโนมัติ" />
            </div>
          )}
        </div>

        {/* ── ขวา: ความพร้อม + ไฟล์แนบอื่น ── */}
        <aside className="space-y-3">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 text-[13px] font-semibold text-slate-800">ความพร้อมไฟล์ส่งผลิต</div>
            {list.length === 0 ? (
              <p className="text-[12px] text-slate-500">ยังไม่มีไฟล์ในใบนี้</p>
            ) : (
              <>
                <ul className="space-y-1.5 text-[12px]">
                  {(["ready", "editing", "original"] as const).map((k) => (
                    <li key={k} className="flex items-center gap-2">
                      <span aria-hidden className={`h-2 w-2 rounded-full ${DOT[k]}`} />
                      <span className="text-slate-600">{SO_VECTOR_STATUS[k].label}</span>
                      <span className="ml-auto font-medium tabular-nums text-slate-800">{counts[k]}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={readiness.pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${readiness.pct}%` }} />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">พร้อมผลิต {readiness.ready} จาก {readiness.total} ไฟล์ ({readiness.pct}%) · นับว่าพร้อมเมื่อมีไฟล์ส่งออกแล้ว</p>
              </>
            )}
            {notOpened > 0 && <p className="mt-2 text-[11px] text-amber-700">มีไฟล์แนบอีก {notOpened} ไฟล์ที่ยังไม่ได้เปิดเข้า Vector</p>}
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 text-[13px] font-semibold text-slate-800">ไฟล์แนบอื่นในใบนี้</div>
            {others === null ? (
              <div className="h-10 animate-pulse rounded bg-slate-100" />
            ) : !canCustomerFiles ? (
              <p className="text-[12px] text-slate-500">ไม่มีสิทธิ์ดูไฟล์จากลูกค้า</p>
            ) : others.length === 0 ? (
              <p className="text-[12px] text-slate-500">ไม่มีไฟล์ .ai .pdf .eps .svg .dxf .psd ในไฟล์จากลูกค้าที่ผูกใบนี้</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {others.map((o) => {
                    const openedId = o.key ? openedBySource.get(o.key) : undefined;
                    return (
                      <li key={o.id} className="flex items-start gap-2 text-[12px]">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-slate-800" title={o.name}>{o.name}</div>
                          <div className="truncate text-[11px] text-slate-500" title={o.albumTitle}>{o.from} · {o.albumTitle}</div>
                        </div>
                        {openedId
                          ? <a href={`/design/vector/${openedId}`} className="shrink-0 text-[11px] text-emerald-700 hover:underline">เปิดแล้ว →</a>
                          : <OpenWithButtons file={{ name: o.name, size: o.size }} source={o.source} origin={{ label: `ไฟล์จากลูกค้า: ${o.albumTitle}`, href: here, soOrderId, customerId: customerId ?? null }} className="shrink-0" />}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-[11px] text-slate-400">เปิดแล้วระบบก๊อปเข้าคลังเป็นต้นฉบับล็อก ไฟล์เดิมไม่ถูกแตะ</p>
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function FileCard({ r, canEdit, onRemove, onJob }: { r: VectorFileRow; canEdit: boolean; onRemove: () => void; onJob: (s: VectorJobStatus | null) => void }) {
  const st = soVectorStatus(r);
  const job = readVectorJobStatus(r);
  // ตั้งสถานะงานแล้ว = ป้ายตามสถานะนั้น (เช่น "รอลูกค้ายืนยัน") · ยังไม่ตั้ง = เดาจากเวอร์ชัน
  const info = job ? VECTOR_JOB_STATUS_INFO[job] : SO_VECTOR_STATUS[st];
  const who = r.updated_by_name || r.created_by_name;
  const when = soVectorWhen(r.updated_at);
  // ข้อความที่ยังเป็นตัวอักษร (ไม่ใช่เส้น) → เตือนก่อนส่งผลิต · อ่านจากตัวนำเข้า (live_text_count ตอนเปิดล่าสุด) · ยังไม่เคยเปิดตรวจ = ใช้ฟอนต์ที่เลือกแทนใน font_map แบบเดิม
  const liveFonts = Object.entries(r.font_map ?? {}).filter(([, c]) => c.action === "substitute").map(([name]) => name);
  const liveText = r.live_text_count;
  const missing = r.missing_fonts ?? [];
  const hasExport = (r.kind_counts?.export ?? 0) > 0;
  const downloadUrl = `/api/vector-files/${r.id}/file?as=download`;
  const menu: RowMenuItem[] = [
    // มือถือ: ปุ่มส่งออกซ่อน → อยู่ในเมนูนี้แทน (PC ก็มีไว้ด้วย ไม่เสียหาย)
    ...(hasExport ? [{ label: "ดาวน์โหลดไฟล์ส่งออกล่าสุด", onClick: () => { window.location.href = downloadUrl; } }] : []),
    { label: "เปิดในคลังไฟล์ Vector", onClick: () => { window.location.href = `/design/vector?so=${r.so_order_id ?? ""}`; } },
    ...(r.drive_folder_url ? [{ label: "เปิดโฟลเดอร์ใน Google Drive", onClick: () => { window.open(r.drive_folder_url as string, "_blank", "noopener"); } }] : []),
    ...(r.source_href ? [{ label: `ไปหน้าต้นทาง${r.source_label ? ` (${r.source_label})` : ""}`, onClick: () => { window.location.href = r.source_href as string; } }] : []),
    ...(canEdit ? [job === "production"
      ? { label: "ยกเลิกพร้อมผลิต", onClick: () => onJob(null) }
      : { label: "ทำเครื่องหมายพร้อมผลิต", onClick: () => onJob("production") }] : []),
    ...(canEdit ? [{ label: "ย้ายไปถังขยะ", danger: true, onClick: onRemove }] : []),
  ];
  return (
    <li className="flex gap-3 rounded-lg border border-slate-200 p-2 md:p-2.5">
      <a href={withVectorFrom(`/design/vector/${r.id}`)} className="flex h-[54px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-100 bg-slate-50 md:h-[72px] md:w-24">
        <VectorImage srcs={thumbSrcs(r, 240)} className="max-h-full max-w-full object-contain" fallback={<span className="text-[10px] text-slate-400">{VECTOR_KIND_LABEL[r.file_kind]}</span>} />
      </a>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a href={withVectorFrom(`/design/vector/${r.id}`)} className="min-w-0 max-w-full truncate text-[13px] font-medium text-slate-800 hover:underline" title={r.name}>{r.name}</a>
          <ToneChip tone={info.tone} size="xs">{info.label}</ToneChip>
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500">
          v{Math.max(1, r.version_count)}{who ? ` · ${who}` : ""}{when ? ` แก้ล่าสุด${when}` : ""} · {VECTOR_KIND_LABEL[r.file_kind]}{r.size_bytes ? ` · ${fmtBytes(r.size_bytes)}` : ""}
        </div>
        {r.source_label && <div className="truncate text-[11px] text-slate-400" title={r.source_label}>มาจาก: {r.source_label}</div>}
        {liveText != null ? (liveText > 0 && (
          <div className="mt-0.5 text-[11px] text-amber-700" title="เครื่องตัด/โรงพิมพ์อาจไม่มีฟอนต์นี้ — แปลงข้อความเป็นเส้นก่อนส่งผลิต">
            ข้อความ {liveText.toLocaleString()} จุดยังไม่ได้แปลงเป็นเส้น{missing.length ? ` · ฟอนต์ขาด ${missing.slice(0, 2).join(", ")}${missing.length > 2 ? ` และอีก ${missing.length - 2}` : ""}` : ""}
          </div>
        )) : liveFonts.length > 0 && (
          <div className="mt-0.5 text-[11px] text-amber-700">ฟอนต์ {liveFonts.slice(0, 2).join(", ")}{liveFonts.length > 2 ? ` และอีก ${liveFonts.length - 2}` : ""} ยังไม่ได้แปลงเป็นเส้น</div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <a href={withVectorFrom(`/design/vector/${r.id}`)} className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1 text-[12px] font-medium text-indigo-800 hover:bg-indigo-100">
            <Icon value="i:vector-bezier" /> <span className="md:hidden">เปิด</span><span className="hidden md:inline">เปิดใน Vector Editor</span>
          </a>
          {/* มือถือซ่อน (อยู่ในเมนู ⋯) · ไฟล์ใหญ่เกิน 4MB ระบบพาไปหน้าไฟล์ใน Drive แทน */}
          {hasExport ? (
            <a href={downloadUrl} title="ดาวน์โหลดไฟล์ส่งออกล่าสุด"
              className="hidden items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50 md:inline-flex">
              <Icon value="i:download" /> ส่งออก
            </a>
          ) : (
            <button type="button" disabled title="ยังไม่มีไฟล์ส่งออก — ส่งออกได้จากหน้าตัวแก้ไข"
              className="hidden cursor-not-allowed rounded-md border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 opacity-50 md:inline-block">
              ส่งออก
            </button>
          )}
          <RowMenu items={menu} buttonClassName="rounded-md border border-slate-200 px-2 py-1 text-[12px] text-slate-600 hover:bg-slate-50" />
        </div>
      </div>
    </li>
  );
}
