"use client";

// ============================================================
// 🔥 เปิดเทรนด์ 1 ตัว — แดชบอร์ดรูป (2026-12-27 เจ้าของเลือกแบบ A): ผนังรูปซ้าย (TrendWall) · ข้อมูลขวา (TrendInfo) · มือถือ = เรียงลงมา
//   ปุ่ม "แก้ไข" สลับคอลัมน์ขวาเป็นฟอร์ม (TrendFields side) · บันทึกเองหลังหยุดพิมพ์ · รูปเพิ่ม/แก้ได้เลยไม่ต้องกดแก้ไข
// 2026-12-06 (เจ้าของขอ): เลิกเปิดเป็นกระดานวาด — กระดานเดิมยังเก็บในฐานข้อมูล (ไม่ลบ) แต่ไม่โชว์ปุ่มเข้า
// เก็บเข้ากรุ = ซ่อน (กู้คืนได้ + ปุ่มย้อนกลับในแจ้งผล) · ทุกการแก้ลง audit (auditDiff ที่ API)
// ของกลาง: StandaloneShell · TrendFields · askConfirm · useToast · LoadingState/ErrorState
// ============================================================

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useT } from "@/components/i18n";
import { StandaloneShell } from "@/components/standalone-shell";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { askConfirm } from "@/components/modal/ask-dialog";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { invalidateSWR } from "@/lib/swr-lite";
import { getTrend, updateTrend, deleteTrend, listBrands, type TrendItem } from "../../data";
import { TrendWall } from "../trend-wall";
import { TrendInfo } from "../trend-info";
import { TrendFields, draftToPatch, trendToDraft, type TrendDraft } from "../trend-form";

export default function TrendPage() {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can("tasks.edit" as never);
  const id = String(useParams().id ?? "");

  const [trend, setTrend] = useState<TrendItem | null>(null);
  const [draft, setDraft] = useState<TrendDraft | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [editing, setEditing] = useState(false);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const pending = useRef<Partial<TrendDraft>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    setLoadErr(null);
    getTrend(id).then((x) => { setTrend(x); setDraft(trendToDraft(x)); }).catch((e) => setLoadErr((e as Error).message));
  }, [id]);
  useEffect(() => {
    if (!id) return;
    load();
    listBrands().then((bs) => setBrands(bs.map((b) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, [id, load]);

  /** ส่งที่ค้างไว้ทั้งหมดไปบันทึก (ชื่อว่าง = ยังไม่ส่งชื่อ) */
  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const p = { ...pending.current };
    if (p.title !== undefined && !p.title.trim()) delete p.title;
    pending.current = {};
    if (!Object.keys(p).length) return;
    setState("saving");
    try {
      const saved = await updateTrend(id, draftToPatch(p));
      setTrend(saved); setState("saved"); invalidateSWR("creative:trends");
    } catch (e) { setState("error"); toast.error((e as Error).message); pending.current = { ...p, ...pending.current }; }
  }, [id, toast]);

  // ออกจากหน้า/ปิดแท็บ = บันทึกที่ค้าง
  useEffect(() => () => { void flush(); }, [flush]);

  const onChange = (p: Partial<TrendDraft>) => {
    setDraft((d) => (d ? { ...d, ...p } : d));
    pending.current = { ...pending.current, ...p };
    // รูป/สี/ตัวเลือก = บันทึกเร็ว · พิมพ์ข้อความ = รอหยุดพิมพ์ 0.8 วินาที
    const typing = Object.keys(p).some((k) => ["title", "summary", "how_to_use", "source_url", "ref_meta"].includes(k));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), typing ? 800 : 150);
  };

  const archive = async () => {
    if (!trend) return;
    if (!(await askConfirm({ title: t(`เก็บเทรนด์ "${trend.title}" เข้ากรุ?`, `Archive "${trend.title}"?`), message: t("ซ่อนจากรายการและแดชบอร์ด กู้คืนได้ทีหลัง", "Hidden from lists, can be restored") }))) return;
    try {
      await flush();
      await deleteTrend(id);
      invalidateSWR("creative:trends");
      setTrend((x) => (x ? { ...x, is_active: false, is_valid: false } : x));
      toast.undo(t("เก็บเข้ากรุแล้ว", "Archived"), async () => { await restore(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async () => {
    try { const x = await updateTrend(id, { is_active: true }); setTrend(x); invalidateSWR("creative:trends"); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error((e as Error).message); }
  };

  if (loadErr && !trend) return (
    <StandaloneShell title={t("เทรนด์", "Trend")} icon="i:flame" accent="violet">
      <div className="p-8"><ErrorState title={t("เปิดเทรนด์นี้ไม่ได้", "Couldn't open this trend")} hint={loadErr} onRetry={load} /></div>
    </StandaloneShell>
  );

  const ro = !canEdit || trend?.is_active === false;
  return (
    <StandaloneShell title={trend?.title ?? t("เทรนด์", "Trend")} icon="i:flame" accent="violet">
      <div className="border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/tasks/trends" className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">← {t("เทรนด์ทั้งหมด", "All trends")}</Link>
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold text-slate-900">{draft?.title || t("เทรนด์", "Trend")}</h1>
          <span className="text-xs text-slate-400">
            {state === "saving" ? t("กำลังบันทึก…", "Saving…") : state === "saved" ? t("บันทึกแล้ว", "Saved") : state === "error" ? t("บันทึกไม่สำเร็จ", "Not saved") : ""}
          </span>
          {!ro && draft && (
            <button onClick={() => { if (editing) void flush(); setEditing((x) => !x); }} aria-pressed={editing}
              className={`inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm font-medium ${editing ? "bg-violet-600 text-white hover:bg-violet-700" : "border border-violet-200 text-violet-700 hover:bg-violet-50"}`}>
              <Icon name={editing ? "done" : "edit"} />{editing ? t("เสร็จแล้ว", "Done") : t("แก้ไข", "Edit")}</button>
          )}
          {canEdit && trend && (trend.is_active
            ? <button onClick={() => void archive()} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("เก็บเข้ากรุ", "Archive")}</button>
            : <button onClick={() => void restore()} className="h-9 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700">{t("กู้คืน", "Restore")}</button>)}
        </div>
        {trend?.is_active === false && <p className="mt-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-500">{t("เทรนด์นี้อยู่ในกรุ — กด กู้คืน เพื่อแก้ไขต่อ", "This trend is archived — restore it to edit")}</p>}
      </div>
      <div className="px-4 py-5 sm:px-8">
        {!draft ? <LoadingState /> : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
              <TrendWall trendId={id} title={draft.title} images={draft.ref_images} meta={draft.ref_meta} disabled={ro} onChange={onChange} />
            </section>
            <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
              {editing && !ro
                ? <TrendFields side value={draft} onChange={onChange} brands={brands} onMessage={(type, m) => toast.show(m, type)} />
                : <TrendInfo value={draft} brandName={brands.find((b) => b.id === draft.brand_id)?.name ?? trend?.brand_name ?? null}
                    isValid={trend?.is_valid !== false} onEdit={ro ? undefined : () => setEditing(true)} />}
            </section>
          </div>
        )}
      </div>
    </StandaloneShell>
  );
}
