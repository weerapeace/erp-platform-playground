"use client";

// คลังไฟล์กลาง › ที่มา "Supabase" (เฉพาะแอดมิน) — ดูว่าเก็บอะไรไว้ใน Supabase Storage แยกตามพื้นที่ (bucket)
//   ภาพรวม: ตัวเลขรวม · ไฟล์ไม่มีใครใช้ · กราฟเติบโตรายเดือน · รายการพื้นที่ · ไฟล์ชนิดอื่นอยู่ที่ไหน (R2/Drive/NAS)
//   เปิดพื้นที่: โน้ต (แก้ได้) · โฟลเดอร์ย่อย · ค้นหา · ชนิดไฟล์ · ไม่มีใครใช้ · ใหญ่สุดก่อน · ถังขยะ → กดไฟล์ = รายละเอียด + ใช้ที่ไหน
//   อ่านสดทุกครั้ง (ไม่ทำดัชนี) · ดูอย่างเดียวเป็นหลัก · ย้ายลงถังได้เฉพาะไฟล์ที่ไม่มีเอกสารชี้ → กู้คืน/ลบถาวรในถัง
// API: /api/assets/supabase (+ /files) · logic: lib/supabase-storage.ts · doc: docs/supabase-storage-source.md

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { formatBytes, extOf, ASSET_TYPE_LABEL, type AssetType } from "@/lib/assets";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Pager } from "@/components/pager";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { FileTypeIcon } from "@/components/file-type-icon";
import {
  sbAreaInfo, SB_SUB_LABEL, SB_NOTE_MAX, TRASH_KEEP_DAYS,
  type SbArea, type SbFile, type SbNote,
} from "@/lib/supabase-storage";

type Overview = {
  areas: SbArea[];
  growth: { month: string; files: number; bytes: number }[];
  total_bytes: number; total_files: number;
  r2: { total_bytes: number; total_objects: number; computed_at: string | null } | null;
  drive: { asset_links: number; task_folders: number; task_files: number } | null;
};

const PAGE = 60;
const KINDS: AssetType[] = ["image", "video", "document", "design", "other"];
type Filter = "all" | "unused" | "trash";
type Sort = "new" | "big" | "name";

const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—");
const thMonth = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("th-TH", { month: "short", timeZone: "UTC" });

async function postFiles(body: Record<string, unknown>) {
  const r = await apiFetch("/api/assets/supabase/files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "ทำรายการไม่สำเร็จ");
  return j;
}

export function SupabaseSource() {
  const [bucket, setBucket] = useState<string | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr(false);
    try {
      const r = await apiFetch("/api/assets/supabase");
      if (!r.ok) throw new Error();
      setOv(await r.json());
    } catch { setErr(true); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loading && !ov) return <LoadingState label="กำลังอ่านรายชื่อไฟล์จาก Supabase…" />;
  if (err || !ov) return <ErrorState title="โหลดข้อมูล Supabase ไม่สำเร็จ" hint="กรุณาลองใหม่" onRetry={load} />;

  const area = bucket ? ov.areas.find((a) => a.bucket === bucket) : null;
  if (area) return <AreaView area={area} onBack={() => { setBucket(null); void load(); }} onNoteSaved={(note) => setOv({ ...ov, areas: ov.areas.map((a) => (a.bucket === area.bucket ? { ...a, note } : a)) })} />;
  return <OverviewView ov={ov} onOpen={setBucket} />;
}

// ── ภาพรวม ──────────────────────────────────────────────────────────────
function OverviewView({ ov, onOpen }: { ov: Overview; onOpen: (b: string) => void }) {
  const t = useT();
  const unused = ov.areas.reduce((s, a) => s + a.unused, 0);
  const unusedBytes = ov.areas.reduce((s, a) => s + a.unused_bytes, 0);
  const max = Math.max(1, ...ov.areas.map((a) => a.bytes));
  const gmax = Math.max(1, ...ov.growth.map((g) => g.bytes));
  const growth = ov.growth.slice(-12);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">{t("Supabase รวม", "Supabase total")}</p>
          <p className="text-xl font-semibold text-slate-800">{formatBytes(ov.total_bytes)}</p>
          <p className="text-[11px] text-slate-400">{ov.total_files.toLocaleString()} {t("ไฟล์", "files")} · {ov.areas.length} {t("พื้นที่", "areas")}</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">{t("ไม่มีใครใช้", "Unused")}</p>
          <p className={`text-xl font-semibold ${unused ? "text-amber-600" : "text-slate-800"}`}>{unused.toLocaleString()} {t("ไฟล์", "files")}</p>
          <p className="text-[11px] text-slate-400">{formatBytes(unusedBytes)} · {t("ไม่มีเอกสารไหนชี้ถึง", "no document links to them")}</p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 col-span-2 lg:col-span-1">
          <div className="flex items-end gap-1 h-14">
            {growth.map((g) => (
              <div key={g.month} className="flex-1 flex flex-col items-center justify-end h-full" title={`${g.month}: ${formatBytes(g.bytes)} · ${g.files} ${t("ไฟล์", "files")}`}>
                <div className="w-full rounded-t bg-indigo-400/80" style={{ height: `${Math.max(3, Math.round((g.bytes / gmax) * 44))}px` }} />
                <span className="text-[10px] text-slate-400 mt-0.5">{thMonth(g.month)}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">{t("ขนาดที่อัปเพิ่มต่อเดือน (ไม่นับถังขยะ)", "Added per month (excluding trash)")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {ov.areas.map((a) => {
          const info = sbAreaInfo(a.bucket);
          return (
            <button key={a.bucket} onClick={() => onOpen(a.bucket)}
              className={`text-left rounded-xl border border-slate-200 bg-white px-3 py-2.5 hover:border-indigo-300 hover:bg-indigo-50/30 transition ${a.files ? "" : "opacity-70"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex gap-2 min-w-0">
                  <Icon name={info.icon} size={18} className="text-slate-500 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-slate-800 flex items-center gap-1.5 flex-wrap">
                      {t(info.th, info.en)}
                      {a.unused > 0 && <span className="text-[11px] px-1.5 rounded bg-amber-50 text-amber-700">{t("ไม่มีใครใช้", "Unused")} {a.unused}</span>}
                      {a.trash > 0 && <span className="text-[11px] px-1.5 rounded bg-slate-100 text-slate-500">{t("ถังขยะ", "Trash")} {a.trash}</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{a.note?.text || t(info.useTh, info.useEn)}</p>
                    <p className="text-[11px] text-slate-400 font-mono">{a.bucket}</p>
                  </div>
                </div>
                <div className="text-right text-[12px] shrink-0">
                  <p className="font-medium text-slate-700">{a.files ? formatBytes(a.bytes) : t("ว่าง", "Empty")}</p>
                  <p className="text-slate-400">{a.files.toLocaleString()} {t("ไฟล์", "files")}</p>
                  <p className="text-slate-400 hidden sm:block">{t("อัปล่าสุด", "Last upload")} {fmtDate(a.last_upload)}</p>
                </div>
              </div>
              {a.files > 0 && <div className="h-1 rounded bg-slate-100 mt-2"><div className="h-1 rounded bg-indigo-400" style={{ width: `${Math.max(2, Math.round((a.bytes / max) * 100))}%` }} /></div>}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-[12px]">
        <p className="font-medium text-slate-700 mb-1.5 flex items-center gap-1.5"><Icon name="map-pin" />{t("ไฟล์ชนิดอื่นอยู่ที่ไหน (ไม่ได้หาย)", "Where other files live (nothing is missing)")}</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-500">
          <div><b className="font-medium text-slate-700">Cloudflare R2</b>{ov.r2 ? ` · ${formatBytes(ov.r2.total_bytes)} · ${ov.r2.total_objects.toLocaleString()} ${t("ไฟล์", "files")}` : ""}<br />{t("รูปสินค้า · รูปที่อัปเอง · Contents · รูปตัวอย่าง Artwork", "Product images · uploads · Contents · Artwork previews")}</div>
          <div><b className="font-medium text-slate-700">Google Drive</b>{ov.drive ? ` · ${t("ผูกไว้", "linked")} ${(ov.drive.asset_links + ov.drive.task_files).toLocaleString()} ${t("ไฟล์", "files")}` : ""}<br />{t("ไฟล์แนบสินค้าใหม่ · ไฟล์งานพิมพ์ · โฟลเดอร์งาน", "New product attachments · print files · task folders")}</div>
          <div><b className="font-medium text-slate-700">NAS</b><br />{t("ต้นฉบับ .ai / .psd (คลังเก็บแค่ path)", "Source .ai / .psd (the library keeps only the path)")}</div>
        </div>
        <Link href="/master/storage-rules" className="inline-block mt-1.5 text-indigo-600 hover:underline">{t("ตั้งกฎว่าไฟล์แบบไหนเก็บที่ไหน →", "Set where each kind of file is stored →")}</Link>
      </div>
    </div>
  );
}

// ── ในพื้นที่ ────────────────────────────────────────────────────────────
function AreaView({ area, onBack, onNoteSaved }: { area: SbArea; onBack: () => void; onNoteSaved: (n: SbNote | null) => void }) {
  const t = useT();
  const toast = useToast();
  const info = sbAreaInfo(area.bucket);
  const [files, setFiles] = useState<SbFile[] | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState("");
  const [sub, setSub] = useState<string | null>(null);
  const [kind, setKind] = useState<AssetType | "">("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("new");
  const [page, setPage] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<SbFile | null>(null);

  const load = useCallback(async () => {
    setErr(false);
    try {
      const r = await apiFetch(`/api/assets/supabase?bucket=${encodeURIComponent(area.bucket)}`);
      if (!r.ok) throw new Error();
      const j = await r.json();
      setFiles(j.files as SbFile[]);
    } catch { setErr(true); }
  }, [area.bucket]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(0); }, [q, sub, kind, filter, sort]);

  const shown = useMemo(() => {
    if (!files) return [];
    const needle = q.trim().toLowerCase();
    let list = files.filter((f) => (filter === "trash" ? !!f.trashed_at : !f.trashed_at));
    if (filter === "unused") list = list.filter((f) => f.usages && f.usages.length === 0);
    if (sub !== null) list = list.filter((f) => f.sub === sub);
    if (kind) list = list.filter((f) => f.kind === kind);
    if (needle) list = list.filter((f) => (f.original_path ?? f.path).toLowerCase().includes(needle) || (f.usages ?? []).some((u) => u.label.toLowerCase().includes(needle)));
    const by: Record<Sort, (a: SbFile, b: SbFile) => number> = {
      new: (a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""),
      big: (a, b) => b.size - a.size,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[sort]);
  }, [files, q, sub, kind, filter, sort]);
  const pageRows = shown.slice(page * PAGE, page * PAGE + PAGE);

  // รูปตัวอย่างเฉพาะหน้าที่เห็น (ลิงก์ชั่วคราว 10 นาที)
  useEffect(() => {
    const need = pageRows.filter((f) => f.kind === "image" && !thumbs[f.path]).map((f) => f.path);
    if (!need.length) return;
    let alive = true;
    postFiles({ action: "sign", bucket: area.bucket, paths: need }).then((j) => { if (alive) setThumbs((p) => ({ ...p, ...(j.urls as Record<string, string>) })); }).catch(() => { /* ไม่มีรูปก็โชว์ไอคอน */ });
    return () => { alive = false; };
  }, [pageRows, thumbs, area.bucket]);

  const kindCount = (k: AssetType) => (files ?? []).filter((f) => !f.trashed_at && f.kind === k).length;
  const trashCount = (files ?? []).filter((f) => f.trashed_at).length;
  const unusedCount = (files ?? []).filter((f) => !f.trashed_at && f.usages && f.usages.length === 0).length;

  const chip = (on: boolean) => `shrink-0 h-7 px-2.5 rounded-full border text-[12px] whitespace-nowrap ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"}`;

  const afterChange = async (msg: string, undo?: () => Promise<void>) => {
    setOpen(null);
    await load();
    if (undo) toast.undo(msg, async () => { try { await undo(); await load(); toast.success(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); } });
    else toast.success(msg);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={onBack} className="h-8 px-2.5 rounded-lg border border-slate-200 text-[13px] text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Icon name="arrow-left" />{t("ภาพรวม", "Overview")}</button>
        <Icon name={info.icon} size={18} className="text-slate-500" />
        <h3 className="text-[15px] font-semibold text-slate-800">{t(info.th, info.en)}</h3>
        <span className="text-[12px] text-slate-400">{area.files.toLocaleString()} {t("ไฟล์", "files")} · {formatBytes(area.bytes)} · <span className="font-mono">{area.bucket}</span></span>
      </div>

      <NoteBox bucket={area.bucket} note={area.note} fallback={t(info.useTh, info.useEn)} onSaved={onNoteSaved} />

      {area.subs.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap pb-0.5">
          <button className={chip(sub === null)} onClick={() => setSub(null)}>{t("ทุกโฟลเดอร์", "All folders")}</button>
          {area.subs.map((s) => {
            const lab = SB_SUB_LABEL[s.sub];
            return <button key={s.sub || "-"} className={chip(sub === s.sub)} onClick={() => setSub(s.sub)}>{lab ? t(lab[0], lab[1]) : (s.sub || t("ไม่มีโฟลเดอร์", "No folder"))} · {s.files} · {formatBytes(s.bytes)}</button>;
          })}
        </div>
      )}

      <div className="flex gap-2 flex-wrap items-center">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาชื่อไฟล์ / โฟลเดอร์ / เอกสารที่ใช้", "Search file name / folder / document")}
          className="h-9 flex-1 min-w-[180px] rounded-lg border border-slate-200 px-3 text-[13px]" />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 rounded-lg border border-slate-200 px-2 text-[13px]">
          <option value="new">{t("ใหม่สุดก่อน", "Newest first")}</option>
          <option value="big">{t("ใหญ่สุดก่อน", "Largest first")}</option>
          <option value="name">{t("ชื่อ ก-ฮ", "Name A-Z")}</option>
        </select>
      </div>

      <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap pb-0.5">
        <button className={chip(kind === "" && filter === "all")} onClick={() => { setKind(""); setFilter("all"); }}>{t("ทั้งหมด", "All")}</button>
        {KINDS.map((k) => {
          const n = kindCount(k);
          return n ? <button key={k} className={chip(kind === k && filter !== "trash")} onClick={() => { setKind(k); if (filter === "trash") setFilter("all"); }}>{ASSET_TYPE_LABEL[k]} · {n}</button> : null;
        })}
        {unusedCount > 0 && <button className={chip(filter === "unused")} onClick={() => setFilter(filter === "unused" ? "all" : "unused")}>{t("ไม่มีใครใช้", "Unused")} · {unusedCount}</button>}
        {trashCount > 0 && <button className={chip(filter === "trash")} onClick={() => { setFilter(filter === "trash" ? "all" : "trash"); setKind(""); }}><Icon name="trash" /> {t("ถังขยะ", "Trash")} · {trashCount}</button>}
      </div>

      {filter === "trash" && <p className="text-[12px] text-slate-500">{t(`ไฟล์ในถังขยะกู้คืนได้ · ลบถาวรได้เมื่อแน่ใจ (แนะนำเก็บไว้อย่างน้อย ${TRASH_KEEP_DAYS} วัน)`, `Trashed files can be restored · delete permanently when sure (keep at least ${TRASH_KEEP_DAYS} days)`)}</p>}

      {err ? <ErrorState title={t("โหลดรายชื่อไฟล์ไม่สำเร็จ", "Couldn't load files")} onRetry={load} />
        : !files ? <LoadingState variant="cards" />
        : !shown.length ? <EmptyState title={filter === "trash" ? t("ถังขยะว่าง", "Trash is empty") : t("ไม่พบไฟล์", "No files")} hint={q || kind || sub !== null || filter !== "all" ? t("ลองเปลี่ยนคำค้นหรือตัวกรอง", "Try another search or filter") : t("พื้นที่นี้ยังไม่มีไฟล์", "This area has no files yet")} />
        : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-2">
              {pageRows.map((f) => (
                <button key={f.path} onClick={() => setOpen(f)} className="text-left group">
                  <div className="relative aspect-square rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center group-hover:border-indigo-300">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {f.kind === "image" && thumbs[f.path] ? <img src={thumbs[f.path]} alt="" loading="lazy" className="w-full h-full object-cover" /> : <FileTypeIcon ext={extOf(f.name) || "file"} size={40} />}
                    {f.usages && f.usages.length === 0 && !f.trashed_at && <span className="absolute top-1 left-1 text-[10px] px-1.5 rounded bg-amber-100 text-amber-800">{t("ไม่มีใครใช้", "Unused")}</span>}
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-slate-700 truncate" title={f.original_path ?? f.path}>{f.name}</p>
                  <p className="text-[11px] text-slate-400">{formatBytes(f.size)} · {fmtDate(f.trashed_at ?? f.created_at)}</p>
                  <p className={`text-[11px] truncate ${f.usages?.length ? "text-indigo-600" : "text-slate-400"}`}>
                    {f.usages === null ? t("ไม่ทราบว่าใช้ที่ไหน", "Usage unknown") : f.usages.length ? f.usages[0].label + (f.usages.length > 1 ? ` +${f.usages.length - 1}` : "") : t("ไม่มีเอกสารชี้", "No document")}
                  </p>
                </button>
              ))}
            </div>
            <Pager page={page} pageSize={PAGE} total={shown.length} onPage={setPage} unitLabel={t("ไฟล์", "files")} hideWhenSingle />
          </>
        )}

      {open && <FileDetail bucket={area.bucket} file={open} onClose={() => setOpen(null)} onChanged={afterChange} />}
    </div>
  );
}

// ── โน้ตของพื้นที่ (แก้ได้ · ลง audit) ──────────────────────────────────────
function NoteBox({ bucket, note, fallback, onSaved }: { bucket: string; note: SbNote | null; fallback: string; onSaved: (n: SbNote | null) => void }) {
  const t = useT();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(note?.text ?? "");
  const [saving, setSaving] = useState(false);
  useEffect(() => { setText(note?.text ?? ""); }, [note?.text]);

  const save = async () => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/assets/supabase", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bucket, note: text }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      const prev = note?.text ?? "";
      onSaved(j.note ?? null); setEdit(false);
      toast.undo(t("บันทึกโน้ตแล้ว", "Note saved"), async () => {
        const r2 = await apiFetch("/api/assets/supabase", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bucket, note: prev }) });
        const j2 = await r2.json().catch(() => ({}));
        if (r2.ok) { onSaved(j2.note ?? null); setText(prev); }
      });
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] flex items-start gap-2">
      <Icon name="note" className="text-slate-400 mt-0.5" />
      {edit ? (
        <div className="flex-1 space-y-1.5">
          <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, SB_NOTE_MAX))} rows={2} autoFocus
            placeholder={t("พื้นที่นี้ใช้ทำอะไร ใครใช้ ห้ามลบอะไร", "What this area is for, who uses it, what not to delete")}
            className="w-full rounded border border-slate-200 px-2 py-1 text-[12px] bg-white" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => { setEdit(false); setText(note?.text ?? ""); }} className="h-7 px-2.5 rounded border border-slate-200 bg-white">{t("ยกเลิก", "Cancel")}</button>
            <button onClick={save} disabled={saving} className="h-7 px-3 rounded bg-indigo-600 text-white disabled:opacity-60">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 min-w-0">
            <p className="text-slate-700 whitespace-pre-wrap">{note?.text || <span className="text-slate-400">{fallback}</span>}</p>
            {note && <p className="text-[11px] text-slate-400 mt-0.5">{t("แก้ล่าสุด", "Edited")} {fmtDate(note.at)}{note.by ? ` · ${note.by}` : ""}</p>}
          </div>
          <button onClick={() => setEdit(true)} className="shrink-0 h-7 px-2 rounded border border-slate-200 bg-white text-slate-600 inline-flex items-center gap-1"><Icon name="pencil" />{note ? t("แก้โน้ต", "Edit note") : t("เขียนโน้ต", "Add note")}</button>
        </>
      )}
    </div>
  );
}

// ── รายละเอียดไฟล์ ───────────────────────────────────────────────────────
function FileDetail({ bucket, file, onClose, onChanged }: { bucket: string; file: SbFile; onClose: () => void; onChanged: (msg: string, undo?: () => Promise<void>) => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"trash" | "purge" | null>(null);

  useEffect(() => {
    let alive = true;
    postFiles({ action: "sign", bucket, paths: [file.path] }).then((j) => { if (alive) setUrl((j.urls as Record<string, string>)[file.path] ?? null); }).catch(() => {});
    return () => { alive = false; };
  }, [bucket, file.path]);

  const copy = async () => {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); toast.success(t("คัดลอกลิงก์แล้ว (ใช้ได้ 10 นาที)", "Link copied (valid 10 minutes)")); }
    catch { toast.error(t("คัดลอกไม่สำเร็จ", "Couldn't copy")); }
  };

  const run = async (kind: "trash" | "restore" | "purge") => {
    setBusy(true);
    try {
      const j = await postFiles({ action: kind, bucket, path: file.path });
      if (kind === "trash") await onChanged(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await postFiles({ action: "restore", bucket, path: j.trash_path }); });
      else if (kind === "restore") await onChanged(t("กู้คืนแล้ว", "Restored"), async () => { await postFiles({ action: "trash", bucket, path: j.path }); });
      else await onChanged(t("ลบถาวรแล้ว", "Deleted permanently"));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); setConfirm(null); }
  };

  const canTrash = !file.trashed_at && !!file.usages && file.usages.length === 0;
  const isPdf = file.mime === "application/pdf" || /\.pdf$/i.test(file.name);

  return (
    <ERPModal open onClose={onClose} title={file.name} size="lg" defaultExpanded={false} storageKey="supabase-file-detail"
      footer={
        <div className="flex flex-wrap gap-2 justify-between w-full">
          <div className="flex gap-2">
            {canTrash && <button disabled={busy} onClick={() => setConfirm("trash")} className="h-9 px-3 rounded-lg border border-rose-200 text-rose-600 text-[13px] inline-flex items-center gap-1 hover:bg-rose-50"><Icon name="trash" />{t("ย้ายลงถังขยะ", "Move to trash")}</button>}
            {file.trashed_at && <button disabled={busy} onClick={() => run("restore")} className="h-9 px-3 rounded-lg border border-slate-200 text-[13px] inline-flex items-center gap-1 hover:bg-slate-50"><Icon name="arrow-back-up" />{t("กู้คืน", "Restore")}</button>}
            {file.trashed_at && <button disabled={busy} onClick={() => setConfirm("purge")} className="h-9 px-3 rounded-lg border border-rose-200 text-rose-600 text-[13px] hover:bg-rose-50">{t("ลบถาวร", "Delete permanently")}</button>}
          </div>
          <div className="flex gap-2">
            <button disabled={!url} onClick={copy} className="h-9 px-3 rounded-lg border border-slate-200 text-[13px] inline-flex items-center gap-1 hover:bg-slate-50 disabled:opacity-50"><Icon name="copy" />{t("คัดลอกลิงก์", "Copy link")}</button>
            <a href={url ?? undefined} target="_blank" rel="noreferrer" aria-disabled={!url} className={`h-9 px-3 rounded-lg bg-indigo-600 text-white text-[13px] inline-flex items-center gap-1 ${url ? "" : "opacity-50 pointer-events-none"}`}><Icon name="external-link" />{t("เปิดไฟล์", "Open file")}</a>
          </div>
        </div>
      }>
      <div className="grid sm:grid-cols-[minmax(0,1fr)_260px] gap-4">
        <div className="rounded-lg bg-slate-50 border border-slate-200 min-h-[220px] flex items-center justify-center overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {file.kind === "image" && url ? <img src={url} alt="" className="max-h-[60vh] object-contain" />
            : isPdf && url ? <iframe src={url} title={file.name} className="w-full h-[60vh]" />
            : <FileTypeIcon ext={extOf(file.name) || "file"} size={72} />}
        </div>
        <div className="text-[13px] space-y-2">
          <Row label={t("ขนาด", "Size")} value={formatBytes(file.size)} />
          <Row label={t("ชนิด", "Type")} value={`${ASSET_TYPE_LABEL[file.kind]}${file.mime ? ` · ${file.mime}` : ""}`} />
          <Row label={t("อัปเมื่อ", "Uploaded")} value={file.created_at ? new Date(file.created_at).toLocaleString("th-TH") : "—"} />
          {file.trashed_at && <Row label={t("ลงถังเมื่อ", "Trashed")} value={new Date(file.trashed_at).toLocaleString("th-TH")} />}
          <Row label={t("ที่เก็บ", "Location")} value={<span className="font-mono text-[11px] break-all">{bucket}/{file.original_path ?? file.path}</span>} />
          <div>
            <p className="text-[11px] text-slate-400 mb-1">{t("ใช้ที่ไหน", "Used in")}</p>
            {file.usages === null ? <p className="text-slate-500">{t("ระบบยังไม่รู้ว่าไฟล์ในโฟลเดอร์นี้ใช้ที่ไหน — ย้ายลงถังไม่ได้", "Usage isn't tracked for this folder — can't be trashed")}</p>
              : !file.usages.length ? <p className="text-amber-700">{t("ไม่มีเอกสารไหนชี้ถึง (มักเป็นไฟล์ที่อัปแล้วไม่ได้กดบันทึก)", "No document links to it (often uploaded but never saved)")}</p>
              : <ul className="space-y-1">{file.usages.map((u) => <li key={u.label}>{u.href ? <Link href={u.href} target="_blank" className="text-indigo-600 hover:underline inline-flex items-center gap-1"><Icon name="link" />{u.label}</Link> : <span className="text-slate-700">{u.label}</span>}</li>)}</ul>}
          </div>
        </div>
      </div>
      <ConfirmDialog open={confirm === "trash"} onClose={() => setConfirm(null)} onConfirm={() => run("trash")} loading={busy}
        title={t("ย้ายไฟล์ลงถังขยะ?", "Move file to trash?")}
        message={t(`“${file.name}” จะย้ายไปถังขยะของพื้นที่นี้ — กู้คืนได้ภายหลัง`, `“${file.name}” moves to this area's trash — you can restore it later`)} confirmText={t("ย้ายลงถัง", "Move to trash")} />
      <ConfirmDialog open={confirm === "purge"} onClose={() => setConfirm(null)} onConfirm={() => run("purge")} loading={busy} variant="danger"
        title={t("ลบถาวร?", "Delete permanently?")}
        message={t(`“${file.name}” จะถูกลบจาก Supabase ถาวร กู้คืนไม่ได้อีก`, `“${file.name}” will be deleted from Supabase for good. This can't be undone.`)} confirmText={t("ลบถาวร", "Delete permanently")} />
    </ERPModal>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><p className="text-[11px] text-slate-400">{label}</p><div className="text-slate-700">{value}</div></div>;
}
