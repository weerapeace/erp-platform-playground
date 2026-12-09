"use client";
/**
 * /design/vector/trash — ถังขยะ Vector Editor (แบบใหม่ RedesignTrash · 2026-12-09)
 *   รวม ไฟล์งาน + ฟอนต์แบรนด์ (+ โปรเจกต์สร้างฟอนต์ เมื่อมีข้อมูล) · ค้นชื่อ/ลูกค้า/คนลบ · ชิปกรองชนิด
 *   แบ่งกลุ่ม "ลบในสัปดาห์นี้ / เก่ากว่านั้น" · แถบวันที่เหลือ (ส้ม ≤14 วัน · แดง ≤3 วัน)
 *   เลือกหลายรายการด้วยโหมดเลือกกลาง (useSelectMode) → กู้คืนทีเดียว (ย้อนกลับได้จากแจ้งผล)
 *   ลบถาวร = vector.manage เท่านั้น + พิมพ์ "ลบถาวร" ยืนยัน (ConfirmDialog requireTyped) · ฟอนต์ลบถาวรไม่ได้ (งานเก่ายังใช้ไฟล์)
 *   ไฟล์งานอยู่ที่นี่ 30 วัน แล้วระบบล้างให้เอง (ไฟล์ใน Drive ย้ายไปถังขยะ Drive) · ทุกการกู้/ลบลงประวัติที่ API
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { formatDateTime } from "@/lib/date";
import { trashDaysLeft, VECTOR_TRASH_DAYS, type VectorFileRow } from "@/lib/vector-editor/shared";
import { deleteVectorFile, listVectorFiles, purgeVectorFile, restoreVectorFile } from "@/lib/vector-editor/client";
import { listTrashFonts, restoreBrandFont, trashBrandFont } from "@/lib/vector-editor/trash-client";
import { VectorImage, thumbSrcs } from "@/components/vector-editor/vector-image";
import { VectorPageLayout } from "@/components/vector-editor/vector-nav";

type Kind = "file" | "font" | "project";
type Item = {
  key: string; kind: Kind; id: string; name: string; meta: string; search: string;
  deletedAt: string; daysLeft: number | null; canPurge: boolean; file?: VectorFileRow;
};

const KIND_LABEL: Record<Kind | "all", string> = { all: "ทั้งหมด", file: "ไฟล์", font: "ฟอนต์", project: "โปรเจกต์ฟอนต์" };
const WEEK_MS = 7 * 24 * 3600 * 1000;

function fileItem(r: VectorFileRow): Item {
  const by = r.deleted_by_name ? ` โดย ${r.deleted_by_name}` : "";
  const parts = [`ลบ ${formatDateTime(r.deleted_at)}${by}`, r.order_no, r.customer_name, r.version_count > 1 ? `${r.version_count} เวอร์ชัน` : null].filter(Boolean);
  return {
    key: `file:${r.id}`, kind: "file", id: r.id, name: r.name, meta: parts.join(" · "),
    search: [r.name, r.order_no, r.customer_name, r.deleted_by_name, r.brand_name].filter(Boolean).join(" ").toLowerCase(),
    deletedAt: r.deleted_at ?? r.updated_at, daysLeft: trashDaysLeft(r.deleted_at), canPurge: true, file: r,
  };
}

function DaysBar({ days }: { days: number | null }) {
  if (days == null) return <div className="text-xs text-slate-500">เก็บไว้จนกว่าจะกู้คืน</div>;
  const ink = days <= 3 ? "#A32626" : days <= 14 ? "#B07400" : "#6B6B66";
  const pct = Math.max(3, Math.min(100, Math.round((days / VECTOR_TRASH_DAYS) * 100)));
  return (
    <div>
      <div className="mb-1 text-xs" style={{ color: ink }}>{days <= 0 ? "รอล้างรอบถัดไป" : days <= 3 ? `ล้างใน ${days} วัน` : `เหลือ ${days} วัน`}</div>
      <div className="h-1 rounded-full bg-[#ECEBE7]"><div className="h-1 rounded-full" style={{ width: `${pct}%`, background: ink }} /></div>
    </div>
  );
}

function Thumb({ it }: { it: Item }) {
  const box = "flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-semibold";
  if (it.kind === "font") return <div className={`${box} bg-[#EEF2FD] text-[#1D3E9A]`}>Aa</div>;
  if (it.kind === "project") return <div className={`${box} bg-[#F4ECF7] text-[#6A2A7A]`}>ก</div>;
  return (
    <div className={`${box} bg-[#F1EFEA] text-slate-500`}>
      <VectorImage srcs={it.file ? thumbSrcs(it.file, 120) : []} className="max-h-full max-w-full object-contain"
        fallback={<span>{(it.file?.file_kind ?? "").toUpperCase()}</span>} />
    </div>
  );
}

function VectorTrashView() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canRestore = can("vector.edit");
  const canPurge = can("vector.manage");
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fontErr, setFontErr] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind | "all">("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null); setFontErr(null);
    const [files, fonts] = await Promise.allSettled([listVectorFiles({ trash: true }), listTrashFonts()]);
    if (files.status === "rejected") { setErr((files.reason as Error).message); return; }
    const out = files.value.map(fileItem);
    if (fonts.status === "fulfilled") {
      for (const f of fonts.value ?? []) {
        out.push({
          key: `font:${f.id}`, kind: "font", id: f.id, name: f.name,
          meta: [`ฟอนต์ ${String(f.format ?? "").toUpperCase()}`, f.deleted_at ? `ลบ ${formatDateTime(f.deleted_at)}` : null, f.created_by_name ? `เพิ่มโดย ${f.created_by_name}` : null].filter(Boolean).join(" · "),
          search: [f.name, f.ps_name, f.created_by_name].filter(Boolean).join(" ").toLowerCase(),
          deletedAt: f.deleted_at ?? f.updated_at, daysLeft: null, canPurge: false,
        });
      }
    } else setFontErr((fonts.reason as Error).message);
    out.sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt));
    setItems(out);
  }, []);
  useEffect(() => { if (permsReady && can("vector.view")) void load(); }, [load, permsReady, can]);

  const counts = useMemo(() => {
    const c: Record<Kind, number> = { file: 0, font: 0, project: 0 };
    for (const it of items ?? []) c[it.kind]++;
    return c;
  }, [items]);

  const visible = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (items ?? []).filter((it) => (kind === "all" || it.kind === kind) && words.every((w) => it.search.includes(w)));
  }, [items, kind, q]);
  const groups = useMemo(() => {
    const now = Date.now();
    const week = visible.filter((it) => now - Date.parse(it.deletedAt) < WEEK_MS);
    const old = visible.filter((it) => now - Date.parse(it.deletedAt) >= WEEK_MS);
    return [{ label: "ลบในสัปดาห์นี้", rows: week }, { label: "เก่ากว่านั้น", rows: old }].filter((g) => g.rows.length);
  }, [visible]);
  const order = useMemo(() => groups.flatMap((g) => g.rows.map((r) => r.key)), [groups]);

  // ชุดที่ติ๊กไว้ที่ยังเห็นบนจอ (ตัวที่กรองออก/กู้แล้วไม่นับ)
  const selVisible = useMemo(() => visible.filter((it) => sel.has(it.key)), [visible, sel]);
  const sm = useSelectMode({ order, selected: sel, onChange: setSel, enabled: canRestore || canPurge });

  const restoreOne = async (it: Item) => {
    if (it.kind === "file") await restoreVectorFile(it.id);
    else if (it.kind === "font") await restoreBrandFont(it.id);
  };
  const trashAgain = async (it: Item) => {
    if (it.kind === "file") await deleteVectorFile(it.id);
    else if (it.kind === "font") await trashBrandFont(it.id);
  };

  const dropKeys = (gone: Set<string>) => {
    setItems((xs) => (xs ?? []).filter((x) => !gone.has(x.key)));
    setSel((s) => new Set([...s].filter((k) => !gone.has(k))));
  };

  const restore = async (list: Item[]) => {
    if (!list.length || busy) return;
    setBusy(true);
    const done: Item[] = [];
    const failed: string[] = [];
    for (const it of list) {
      try { await restoreOne(it); done.push(it); } catch (e) { failed.push(`${it.name}: ${(e as Error).message}`); }
    }
    setBusy(false);
    dropKeys(new Set(done.map((x) => x.key)));
    if (failed.length) toast.error(`กู้คืนไม่สำเร็จ ${failed.length} รายการ — ${failed[0]}`);
    if (done.length) {
      toast.undo(done.length === 1 ? `กู้คืน "${done[0].name}" แล้ว` : `กู้คืน ${done.length} รายการแล้ว`, async () => {
        for (const it of done) { try { await trashAgain(it); } catch (e) { toast.error((e as Error).message); } }
        void load();
      });
    }
  };

  const purge = async () => {
    if (!ask || busy) return;
    const list = ask.filter((x) => x.canPurge);
    setBusy(true);
    let ok = 0; let driveFailed = 0;
    const failed: string[] = [];
    const gone = new Set<string>();
    for (const it of list) {
      try {
        const r = await purgeVectorFile(it.id, it.name);
        ok++; driveFailed += r.drive_failed ?? 0; gone.add(it.key);
      } catch (e) { failed.push(`${it.name}: ${(e as Error).message}`); }
    }
    setBusy(false);
    setAsk(null);
    dropKeys(gone);
    if (ok) toast.success(`ลบถาวรแล้ว ${ok} รายการ${driveFailed ? ` · ย้ายไฟล์ใน Drive ไม่สำเร็จ ${driveFailed} ไฟล์` : ""}`);
    if (failed.length) toast.error(`ลบไม่สำเร็จ ${failed.length} รายการ — ${failed[0]}`);
  };

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูถังขยะ Vector" hint="ขอสิทธิ์ vector.view จากผู้ดูแลระบบ" />;

  const purgeable = visible.filter((x) => x.canPurge);
  const selPurgeable = selVisible.filter((x) => x.canPurge);
  const askFiles = ask?.filter((x) => x.canPurge) ?? [];
  const askSkipped = (ask?.length ?? 0) - askFiles.length;

  const chip = (k: Kind | "all"): ReactNode => {
    const n = k === "all" ? (items?.length ?? 0) : counts[k];
    const on = kind === k;
    return (
      <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={on}
        className={`h-[30px] shrink-0 whitespace-nowrap rounded-full px-3 text-[13px] ${on ? "bg-slate-900 text-white" : "bg-[#F0EFEB] text-slate-700 hover:bg-slate-200"}`}>
        {KIND_LABEL[k]}{items && n > 0 ? <span className={`ml-1 tabular-nums ${on ? "text-white/70" : "text-slate-500"}`}>{n}</span> : null}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3 p-3 md:px-7 md:py-6">
      {/* หัวหน้า */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-slate-900 md:text-2xl">ถังขยะ</h1>
          <p className="text-[13px] text-slate-500">ไฟล์ที่ลบจะอยู่ที่นี่ {VECTOR_TRASH_DAYS} วัน แล้วล้างอัตโนมัติ · กู้คืนได้ครบทุกเวอร์ชัน · ฟอนต์เก็บไว้จนกว่าจะกู้คืน</p>
        </div>
        {canPurge && purgeable.length > 0 && (
          <button type="button" onClick={() => setAsk(purgeable)} disabled={busy}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-lg border border-[#E8C4C4] bg-white px-3.5 text-[13px] text-[#A32626] hover:bg-red-50 disabled:opacity-50">
            <Icon value="i:trash" /> ล้างถังขยะ ({purgeable.length})
          </button>
        )}
      </div>

      {/* ค้นหา + ชิป */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
        <label className="flex min-w-0 flex-[1_1_220px] items-center gap-2 text-slate-500">
          <Icon value="i:search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาในถังขยะ" placeholder="ค้นชื่อไฟล์ ลูกค้า หรือคนลบ"
            className="h-[34px] min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" />
          {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น" className="text-slate-400 hover:text-slate-700"><Icon value="i:x" size={14} /></button>}
        </label>
        <div className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1">
          {(["all", "file", "font", "project"] as const).map(chip)}
        </div>
      </div>

      {/* แถบเลือกหลายรายการ (โหมดเลือกกลาง) */}
      {sm.mode && (
        <div className="sticky top-0 z-10 flex flex-col gap-2">
          <SelectModeBar count={selVisible.length} total={order.length} onAll={sm.selectAll} onClear={sm.exit} unit="รายการ" />
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-[13px] text-white">
            <span className="flex-1">เลือก {selVisible.length} รายการ</span>
            {canRestore && (
              <button type="button" onClick={() => void restore(selVisible)} disabled={busy || !selVisible.length}
                className="h-8 rounded-md bg-white px-3 font-medium text-slate-900 disabled:opacity-50">กู้คืนที่เลือก</button>
            )}
            {canPurge && (
              <button type="button" onClick={() => setAsk(selVisible)} disabled={busy || !selPurgeable.length}
                title={selPurgeable.length ? undefined : "ฟอนต์ลบถาวรไม่ได้"}
                className="h-8 rounded-md border border-slate-500 px-3 text-[#FFB4B4] disabled:opacity-50">ลบถาวร</button>
            )}
          </div>
        </div>
      )}

      {fontErr && <p className="text-xs text-amber-700">โหลดฟอนต์ในถังขยะไม่สำเร็จ ({fontErr}) — แสดงเฉพาะไฟล์</p>}
      {err && <ErrorState title="โหลดถังขยะไม่สำเร็จ" hint={err} onRetry={() => void load()} />}
      {!err && !items && <LoadingState />}
      {items && visible.length === 0 && (
        kind === "project" && !q
          ? <EmptyState title="ยังไม่มีโปรเจกต์ฟอนต์ในถังขยะ" hint="โปรเจกต์สร้างฟอนต์ที่ลบจะมาอยู่ที่นี่" />
          : items.length === 0
            ? <EmptyState title="ถังขยะว่าง" hint="ไม่มีไฟล์หรือฟอนต์ที่ถูกลบ" />
            : <EmptyState title="ไม่พบรายการ" hint="ลองเปลี่ยนคำค้นหรือกด ทั้งหมด" />
      )}

      {groups.map((g) => (
        <section key={g.label}>
          <div className="mb-1.5 text-xs text-slate-500">{g.label} · {g.rows.length}</div>
          <ul className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {g.rows.map((it) => {
              const on = sel.has(it.key);
              return (
                <li key={it.key} {...sm.pressProps(it.key)}
                  onClick={(e) => { if (sm.mode) sm.pick(it.key, e); }}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#F0EFEB] px-3 py-2.5 last:border-b-0 md:flex-nowrap md:px-3.5 ${on ? "bg-[#F5F8FF]" : "bg-white"} ${sm.mode ? "cursor-pointer" : ""}`}>
                  {(canRestore || canPurge) && (
                    <button type="button" role="checkbox" aria-checked={on} aria-label={`เลือก ${it.name}`}
                      onClick={(e) => { e.stopPropagation(); sm.pick(it.key, e); }}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] ${on ? "bg-[#2B55C8] text-white" : "border-[1.5px] border-[#BEBDB7] bg-white"}`}>
                      {on && <Icon value="i:check" size={12} strokeWidth={3} />}
                    </button>
                  )}
                  <Thumb it={it} />
                  <div className="min-w-0 flex-1 basis-[calc(100%-6rem)] md:basis-auto">
                    <div className="truncate text-sm font-medium text-slate-900" title={it.name}>{it.name}</div>
                    <div className="truncate text-xs text-slate-500" title={it.meta}>{it.meta}</div>
                  </div>
                  <div className="ml-8 w-[130px] shrink-0 md:ml-0"><DaysBar days={it.daysLeft} /></div>
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    {canRestore && (
                      <button type="button" onClick={(e) => { e.stopPropagation(); void restore([it]); }} disabled={busy}
                        className="h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-[13px] hover:bg-slate-50 disabled:opacity-50">กู้คืน</button>
                    )}
                    {canPurge && it.canPurge && (
                      <button type="button" onClick={(e) => { e.stopPropagation(); setAsk([it]); }} disabled={busy}
                        aria-label={`ลบถาวร ${it.name}`} title="ลบถาวร"
                        className="flex h-[34px] w-[34px] items-center justify-center rounded-lg text-[#A32626] hover:bg-red-50 disabled:opacity-50">
                        <Icon value="i:trash" size={16} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <ConfirmDialog
        open={!!ask}
        onClose={() => !busy && setAsk(null)}
        onConfirm={() => void purge()}
        title="ลบถาวร — ย้อนกลับไม่ได้"
        message={ask ? (
          <>
            {askFiles.length === 1 ? <>ไฟล์ <b>{askFiles[0].name}</b></> : <>ไฟล์ <b>{askFiles.length} รายการ</b></>} และทุกเวอร์ชันจะถูกลบจากระบบ
            ไฟล์ใน Google Drive ย้ายไปถังขยะ Drive
            {askSkipped > 0 && <><br /><span className="text-slate-500">ข้ามฟอนต์ {askSkipped} รายการ (ฟอนต์ลบถาวรไม่ได้ เพราะงานเก่ายังใช้ไฟล์อยู่)</span></>}
            <br />พิมพ์ <b>ลบถาวร</b> เพื่อยืนยัน · เฉพาะแอดมิน · ทุกการลบบันทึกประวัติ
          </>
        ) : ""}
        confirmText="ลบถาวร"
        variant="danger"
        loading={busy}
        requireTyped="ลบถาวร"
      />
    </div>
  );
}

export default function VectorTrashPage() {
  return (
    <PlaygroundShell>
      <VectorPageLayout active="trash">
        <VectorTrashView />
      </VectorPageLayout>
    </PlaygroundShell>
  );
}
