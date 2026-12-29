"use client";
/**
 * 🏪 รายการเวอร์ชันหน้าร้าน (ของกลาง · แท็บ "แต่งหน้าร้าน" ในกล่องแคมเปญหน้า /tasks)
 *
 * <StorefrontVersionList wide={กล่องกว้างพอโชว์รูปย่อ} />
 *   - ใหม่สุดบน · ต่อใบ: วันที่ · สถานะ (ร่าง / ใช้อยู่ตอนนี้ / เวอร์ชันเก่า) · ชื่อ · แคมเปญ · แบรนด์ · คนแต่ง · โลโก้ 3 ร้าน
 *   - โลโก้ร้าน: แต่งร้านจริงแล้ว = สี · ยัง = จาง + ขีดฆ่า (กดสลับได้ถ้ามีสิทธิ์แก้)
 *   - ปุ่ม: เวอร์ชันใหม่ (ก๊อปจากล่าสุด) · เปิดแต่ง (หน้าเต็ม /tasks/storefront/[id]) · ก๊อปเป็นเวอร์ชันใหม่ · ตั้งเป็นใช้อยู่ · ลบ (ถังขยะ + ย้อนกลับ) · ถังขยะ (กู้คืน)
 *   - ดูเทียบ: กดปุ่ม "เทียบ" → ติ๊ก 2 ใบ → เปิดป๊อปดูข้างกัน (StorefrontCompare) · ประวัติ = เปิดตัวแต่งพร้อมหน้าประวัติ (?history=1)
 *   - onOpen = เปิดตัวแต่งในหน้าที่ฝังอยู่ (แท็บหน้าร้านในปฏิทินคอนเทนต์) แทนไปหน้าเต็ม
 *   - "ใช้อยู่ตอนนี้" ได้ทีละอันต่อแบรนด์ (API ปรับตัวเดิมเป็นเวอร์ชันเก่าให้เอง)
 * ห้ามใช้: แต่งบล็อก (ใช้ StorefrontEditor) · ระบบไม่โพสต์ขึ้นร้านจริง
 * ของกลาง: useAuth().can · useToast (undo) · ConfirmDialog · PlatformIcon · Icon · r2ImageUrl
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import { STOREFRONT_PLATFORMS, PLATFORM_LABEL, storefrontStatusLabel } from "@/lib/storefront-blocks";
import { listStorefronts, createStorefront, updateStorefront, deleteStorefront, storefrontName, type StorefrontListItem } from "./api";
const StorefrontCompare = dynamic(() => import("./compare").then((m) => m.StorefrontCompare), { ssr: false });

const STATUS_CLS: Record<string, string> = {
  live: "bg-emerald-50 text-emerald-700 border-emerald-200",
  draft: "bg-blue-50 text-blue-700 border-blue-200",
  old: "bg-slate-50 text-slate-500 border-slate-200",
};

/** โลโก้ร้าน: แต่งแล้ว = สี · ยัง = จาง + ขีดฆ่า (แบบ B) */
export function PlatformDoneLogo({ code, done, size = 18, onClick, title }: { code: string; done: boolean; size?: number; onClick?: () => void; title?: string }) {
  const body = (
    <span className={`relative inline-flex ${done ? "" : "opacity-35 grayscale"}`}>
      <PlatformIcon code={code} size={size} title={false} />
      {!done && <span aria-hidden className="pointer-events-none absolute left-[-2px] right-[-2px] top-1/2 h-[2px] -rotate-45 rounded bg-slate-500" />}
    </span>
  );
  if (!onClick) return <span title={title}>{body}</span>;
  return <button type="button" onClick={onClick} title={title} className="rounded p-0.5 hover:bg-slate-100">{body}</button>;
}

export function StorefrontVersionList({ wide = false, onCount, onOpen }: { wide?: boolean; /** เปิดตัวแต่งเองในหน้านี้ (ไม่ใส่ = ไปหน้าเต็ม /tasks/storefront/[id]) */ onOpen?: (id: string, history?: boolean) => void; /** แจ้งจำนวนเวอร์ชัน (ไม่นับถังขยะ) ทุกครั้งที่โหลดใหม่ — ใช้ทำตัวเลขบนแท็บ */ onCount?: (n: number) => void }) {
  const t = useT();
  const toast = useToast();
  const { can, permsReady } = useAuth();
  const canCreate = permsReady && can("tasks.create" as Parameters<typeof can>[0]);
  const canEdit = permsReady && can("tasks.edit" as Parameters<typeof can>[0]);
  const canDelete = permsReady && can("tasks.delete" as Parameters<typeof can>[0]);
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<StorefrontListItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<StorefrontListItem | null>(null);
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [compareIds, setCompareIds] = useState<[string, string] | null>(null);
  const togglePick = (rid: string) => setPicked((cur) => (cur.includes(rid) ? cur.filter((x) => x !== rid) : [...cur, rid].slice(-2)));

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await listStorefronts(trash);
      setRows(r);
      if (!trash) onCount?.(r.length);
    }
    catch (e) { setErr((e as Error).message); setRows([]); }
  }, [trash, onCount]);
  useEffect(() => { setRows(null); void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  const createNew = (copyFrom?: string) => run("new", async () => {
    const id = await createStorefront(copyFrom ? { copy_from: copyFrom } : {});
    toast.success(t("สร้างเวอร์ชันใหม่แล้ว", "New version created"));
    if (onOpen) onOpen(id); else window.location.href = `/tasks/storefront/${id}`;
  });
  /** ฝังในหน้าอื่น (onOpen) = ปุ่ม ห้ามเป็นลิงก์ — NavProgress เห็นคลิกลิงก์ที่ไม่เปลี่ยนหน้าเป็น "ค้าง" แล้วพาไปหน้าเต็มเอง */
  const opener = (id: string, history: boolean, className: string, children: React.ReactNode, title?: string) => onOpen
    ? <button type="button" onClick={() => onOpen(id, history)} className={className} title={title}>{children}</button>
    : <Link href={`/tasks/storefront/${id}${history ? "?history=1" : ""}`} className={className} title={title}>{children}</Link>;
  const setLive = (r: StorefrontListItem) => run(r.id, async () => {
    const prev = rows?.find((x) => x.status === "live" && (x.brand_id ?? null) === (r.brand_id ?? null) && x.id !== r.id) ?? null;
    await updateStorefront(r.id, { status: "live" });
    await load();
    toast.undo(t("ตั้งเป็นใช้อยู่ตอนนี้แล้ว", "Set as live"), async () => {
      if (prev) await updateStorefront(prev.id, { status: "live" });
      else await updateStorefront(r.id, { status: r.status });
      await load();
    });
  });
  const toggleDone = (r: StorefrontListItem, code: string) => run(r.id, async () => {
    const next = { ...r.platforms_done, [code]: !r.platforms_done[code] };
    setRows((cur) => cur?.map((x) => (x.id === r.id ? { ...x, platforms_done: next } : x)) ?? cur);
    await updateStorefront(r.id, { platforms_done: next });
  });
  const doDelete = (r: StorefrontListItem) => run(r.id, async () => {
    await deleteStorefront(r.id);
    setConfirmDel(null);
    await load();
    toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await updateStorefront(r.id, { restore: true }); await load(); });
  });
  const restore = (r: StorefrontListItem) => run(r.id, async () => {
    await updateStorefront(r.id, { restore: true });
    toast.success(t("กู้คืนแล้ว", "Restored"));
    await load();
  });

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="flex items-center gap-1.5">
        {!trash && canCreate && (
          <button type="button" disabled={busy === "new"} onClick={() => createNew()}
            title={t("สร้างเวอร์ชันใหม่ โดยก๊อปบล็อกจากเวอร์ชันล่าสุด", "New version, copying blocks from the latest one")}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-60">
            <Icon value="i:plus" />{busy === "new" ? t("กำลังสร้าง…", "Creating…") : t("เวอร์ชันใหม่", "New version")}
          </button>
        )}
        {!trash && (rows?.length ?? 0) > 1 && (
          <button type="button" onClick={() => { setComparing((v) => !v); setPicked([]); }}
            title={t("เลือก 2 เวอร์ชันแล้วดูข้างกัน", "Pick 2 versions to view side by side")}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${comparing ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            <Icon value="i:columns" />{comparing ? t("เลิกเทียบ", "Cancel") : t("เทียบ", "Compare")}
          </button>
        )}
        {trash && <span className="text-xs font-semibold text-slate-600"><Icon value="i:trash" className="mr-1" />{t("ถังขยะ", "Trash")}</span>}
        {/* ถังขยะ = ไอคอนอย่างเดียว ให้ "เวอร์ชันใหม่" เด่นปุ่มเดียว (2026-12-15) · ในถังขยะ = ปุ่ม "กลับ" มีชื่อ */}
        {trash ? (
          <button type="button" onClick={() => setTrash(false)}
            className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50">
            <Icon value="i:arrow-left" />{t("กลับ", "Back")}
          </button>
        ) : (
          <button type="button" onClick={() => setTrash(true)} aria-label={t("ถังขยะ", "Trash")} title={t("ถังขยะ", "Trash")}
            className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700">
            <Icon value="i:trash" />
          </button>
        )}
      </div>

      {comparing && (
        <div className="flex items-center gap-2 rounded-lg bg-violet-50 px-2.5 py-1.5 text-xs text-violet-800">
          {t(`ติ๊กเลือก 2 เวอร์ชัน (${picked.length}/2)`, `Tick 2 versions (${picked.length}/2)`)}
          <button type="button" disabled={picked.length !== 2} onClick={() => setCompareIds([picked[0], picked[1]])}
            className="ml-auto inline-flex h-7 items-center rounded-md bg-violet-600 px-2.5 font-medium text-white disabled:opacity-40">{t("ดูเทียบ", "Compare")}</button>
        </div>
      )}
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err} <button type="button" onClick={() => void load()} className="ml-1 underline">{t("ลองใหม่", "Retry")}</button></p>}
      {!rows ? <LoadingState className="py-8 text-sm" />
        : !rows.length ? (
          <div className="py-8 text-center">
            <div className="mb-1 text-3xl text-slate-300"><Icon value="i:building-store" /></div>
            <p className="text-sm text-slate-500">{trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีเวอร์ชันหน้าร้าน กด \"เวอร์ชันใหม่\" เพื่อเริ่มแต่ง", "No storefront versions yet — press \"New version\" to start")}</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {rows.map((r) => {
              const thumb = r2ImageUrl(r.cover_r2_key ?? r.preview_keys[0] ?? null, 240);
              return (
                <div key={r.id} className={`rounded-lg border p-2.5 transition-colors ${r.status === "live" ? "border-emerald-200 bg-emerald-50/30" : "border-slate-100 hover:border-violet-300 hover:bg-violet-50/40"}`}>
                  <div className="flex gap-2.5">
                    {comparing && (
                      <button type="button" onClick={() => togglePick(r.id)} aria-pressed={picked.includes(r.id)} title={t("เลือกมาเทียบ", "Pick to compare")}
                        className="self-start pt-0.5 text-lg text-violet-600"><Icon value={picked.includes(r.id) ? "i:square-check" : "i:square"} /></button>
                    )}
                    {wide && (
                      <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md border border-slate-100 bg-slate-50">
                        {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-slate-300"><Icon value="i:building-store" /></div>}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-medium tabular-nums text-slate-500"><Icon value="i:calendar" className="mr-0.5" />{r.design_date}</span>
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_CLS[r.status] ?? STATUS_CLS.draft}`}>{storefrontStatusLabel(r.status)}</span>
                        {r.brand_label && <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><span className="h-2 w-2 rounded-full" style={{ background: r.brand_color || "#cbd5e1" }} />{r.brand_label}</span>}
                      </div>
                      {opener(r.id, false, "mt-1 block text-left text-sm font-semibold text-slate-800 line-clamp-2 hover:text-violet-700", storefrontName(t, r))}
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                        {r.campaign_label && <span className="truncate"><Icon value="i:ad" className="mr-0.5" />{r.campaign_label}</span>}
                        {r.created_by_name && <span>{t("โดย", "by")} {r.created_by_name}</span>}
                        <span>{r.block_count} {t("บล็อก", "blocks")}</span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {STOREFRONT_PLATFORMS.map((p) => {
                      const done = r.platforms_done[p] === true;
                      const tip = `${PLATFORM_LABEL[p]} · ${done ? t("แต่งร้านจริงแล้ว", "Done on the real shop") : t("ยังไม่ได้แต่งร้านจริง", "Not done on the real shop yet")}${canEdit && !trash ? t(" · กดเพื่อสลับ", " · click to toggle") : ""}`;
                      return <PlatformDoneLogo key={p} code={p} done={done} title={tip} onClick={canEdit && !trash ? () => toggleDone(r, p) : undefined} />;
                    })}
                    <div className="ml-auto flex flex-wrap items-center gap-1">
                      {trash ? (
                        canEdit && <button type="button" disabled={busy === r.id} onClick={() => restore(r)} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700 hover:bg-slate-50"><Icon value="i:arrow-back-up" />{t("กู้คืน", "Restore")}</button>
                      ) : (<>
                        {opener(r.id, false, "inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 bg-white px-2 text-[11px] font-medium text-violet-700 hover:bg-violet-50", <><Icon value={onOpen ? "i:pencil" : "i:external-link"} />{t("เปิดแต่ง", "Open")}</>)}
                        {opener(r.id, true, "inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50", <Icon value="i:history" />, t("ประวัติการบันทึก", "Save history"))}
                        {canCreate && <button type="button" disabled={!!busy} onClick={() => createNew(r.id)} title={t("ก๊อปเป็นเวอร์ชันใหม่", "Copy as a new version")} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"><Icon value="i:copy" /></button>}
                        {canEdit && r.status !== "live" && <button type="button" disabled={!!busy} onClick={() => setLive(r)} title={t("ตั้งเป็นใช้อยู่ตอนนี้ (ทีละอันต่อแบรนด์)", "Set as live (one per brand)")} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-emerald-600 hover:bg-emerald-50"><Icon value="i:check" /></button>}
                        {canDelete && <button type="button" disabled={!!busy} onClick={() => setConfirmDel(r)} title={t("ลบ (ย้ายลงถังขยะ กู้คืนได้)", "Delete (to trash, restorable)")} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-red-500 hover:bg-red-50"><Icon value="i:trash" /></button>}
                      </>)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      {compareIds && <StorefrontCompare ids={compareIds} onClose={() => setCompareIds(null)} />}
      <ConfirmDialog open={!!confirmDel} onClose={() => setConfirmDel(null)} onConfirm={() => confirmDel && doDelete(confirmDel)}
        title={t("ลบเวอร์ชันหน้าร้านนี้?", "Delete this storefront version?")}
        message={t(`"${confirmDel?.name ?? ""}" จะย้ายลงถังขยะ กู้คืนได้ภายหลัง`, `"${confirmDel?.name_en || confirmDel?.name || ""}" will move to the trash — you can restore it later`)}
        confirmText={t("ลบ", "Delete")} variant="danger" loading={busy === confirmDel?.id} />
    </div>
  );
}
