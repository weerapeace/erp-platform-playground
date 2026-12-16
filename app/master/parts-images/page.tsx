"use client";

/**
 * รูปอะไหล่สำหรับค้นด้วยรูป (/master/parts-images) — เจ้าของสั่ง 2026-12-03 (ข้อเสนอ 3)
 *   ① ภาพรวมรายหมวด: มีรูปกี่ % · ตัวที่ใช้ในสูตร BOM มีรูปกี่ % · เก็บเข้าระบบค้นแล้วกี่รูป
 *   ② ปุ่ม "เก็บรูปเข้าระบบค้น" (เฉพาะผู้ดูแลศูนย์ AI · เสียเงิน ~0.005 บาท/รูป) ทำทีละชุดจนครบ
 *   ③ รายการ "ยังไม่มีรูป" เรียงตามใช้ในสูตร BOM บ่อยสุด → กด "ถ่าย/ใส่รูป" ได้ทันที (มือถือเปิดกล้อง) + ย้อนกลับได้
 *   ④ แท็บ "สินค้าสำเร็จรูป" (2026-12-16) — เก็บรูปปกสินค้าสำเร็จรูปเข้าระบบค้น แยกตามแบรนด์ (กดทีละแบรนด์/ทั้งหมด) · รูปใหม่ระบบเก็บให้เองทุกคืน
 *      ใช้กับปุ่ม "มีสินค้านี้แล้วไหม? (ค้นจากรูป)" ในหน้านับสต๊อก
 * ของกลาง: ScrollTabs · MiniTable · Pager · ConfirmDialog · useToast · Icon · useT · API /api/admin/image-embeddings + /api/bom/components/image-photo
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { ConfirmDialog } from "@/components/modal";
import { LoadingState, ErrorState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";

type GroupStat = { id: string; code: string; name: string; total: number; with_image: number; indexed: number; to_index: number; used_in_bom: number; used_with_image: number };
type BrandStat = { id: string; name: string | null; total: number; indexed: number; to_index: number };
type RunBody = { brands?: string[]; kind?: "fg" };
type Missing = { id: string; code: string; name: string; group: string; bom_uses: number };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

async function shrink(file: Blob, max = 1280): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.88));
  } catch { return file; }
}

export default function PartsImagesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
  const [tab, setTab] = useState<"material" | "fg">("material");
  const [fg, setFg] = useState<{ ready: boolean; brands: BrandStat[] } | null>(null);
  const [fgErr, setFgErr] = useState("");
  const [runFor, setRunFor] = useState<{ body: RunBody; total: number; label: string } | null>(null);
  const isAiAdmin = can("admin.paid_services");
  const [stats, setStats] = useState<{ ready: boolean; groups: GroupStat[] } | null>(null);
  const [err, setErr] = useState("");
  const [group, setGroup] = useState("");
  const [page, setPage] = useState(0);
  const [missing, setMissing] = useState<{ rows: Missing[]; total: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [run, setRun] = useState<{ done: number; failed: number; remaining: number; running: boolean; wait?: number } | null>(null);
  const stopRef = useRef(false);   // ออกจากหน้า = หยุดวน (ไม่ยิง API ต่อเบื้องหลัง)
  useEffect(() => () => { stopRef.current = true; }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<Missing | null>(null);

  const loadStats = useCallback(async () => {
    setErr("");
    try {
      const r = await apiFetch("/api/admin/image-embeddings", { cache: "no-store" }); const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      setStats(j);
      setGroup((g) => g || (j.groups as GroupStat[]).find((x) => x.name === "อะไหล่")?.id || "");
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, [t]);
  const loadFg = useCallback(async () => {
    setFgErr("");
    try {
      const r = await apiFetch("/api/admin/image-embeddings?kind=fg", { cache: "no-store" }); const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      setFg(j);
    } catch (e) { setFgErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, [t]);
  useEffect(() => { if (tab === "fg" && !fg) void loadFg(); }, [tab, fg, loadFg]);
  const loadMissing = useCallback(async () => {
    setMissing(null);
    const r = await apiFetch(`/api/admin/image-embeddings?view=missing&group=${encodeURIComponent(group)}&page=${page}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setMissing({ rows: (j.rows ?? []) as Missing[], total: Number(j.total) || 0 });
  }, [group, page]);
  useEffect(() => { void loadStats(); }, [loadStats]);
  useEffect(() => { if (stats) void loadMissing(); }, [stats, loadMissing]);

  const toIndex = stats?.groups.reduce((s, g) => s + g.to_index, 0) ?? 0;
  const fgToIndex = fg?.brands.reduce((s, b) => s + b.to_index, 0) ?? 0;
  const brandName = (b: BrandStat) => b.name ?? t("ไม่มีแบรนด์", "No brand");
  const ask = (body: RunBody, total: number, label: string) => { setRunFor({ body, total, label }); setConfirm(true); };
  const stopRun = () => { stopRef.current = true; };

  const runIndex = async () => {
    setConfirm(false);
    const job = runFor ?? { body: {}, total: toIndex, label: "" };
    stopRef.current = false;
    let done = 0, failed = 0, remaining = job.total, stuck = 0, stopped = false;
    const skip: string[] = [];   // รหัสที่รูปเสียจริง — ส่งให้ API ข้าม ไม่ค้างหัวคิว
    setRun({ done, failed, remaining, running: true });
    try {
      for (let guard = 0; guard < 400 && remaining > 0 && !stopRef.current; guard++) {
        const r = await apiFetch("/api/admin/image-embeddings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limit: 24, skip, ...job.body }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { toast.error(j.error || t("เก็บรูปไม่สำเร็จ", "Couldn't index photos")); stopped = true; break; }
        const bad = ((j.failed ?? []) as { code: string }[]).map((f) => f.code);
        skip.push(...bad);
        done += Number(j.done) || 0; failed += bad.length; remaining = Number(j.remaining) || 0;
        setRun({ done, failed, remaining, running: true });
        if (Number(j.rateLimited) > 0) {
          // Google จำกัดต่อนาที (บัญชีฟรี ~100 รูป/นาที) → รอ 60 วิแล้วทำต่อเอง · ไม่คืบ 5 รอบติด = หยุด
          stuck = j.done ? 0 : stuck + 1;
          if (stuck >= 5) { toast.error(t("Google ยังไม่ให้ส่งรูปเพิ่ม (เกินโควตา) — ลองกดใหม่ภายหลัง", "Google quota is full — try again later")); stopped = true; break; }
          for (let s = 60; s > 0 && !stopRef.current; s--) {
            setRun({ done, failed, remaining, running: true, wait: s });
            await new Promise((res) => setTimeout(res, 1000));
          }
          continue;
        }
        if (!j.done && !bad.length) break;   // ไม่คืบเลย → หยุด ไม่วนเสียเงินซ้ำ
      }
      if (!stopped) toast.success(stopRef.current
        ? t(`หยุดแล้ว · เก็บไป ${done} รูป (กดต่อได้ ข้ามตัวที่ทำแล้ว)`, `Stopped · ${done} photos indexed (resume skips done ones)`)
        : t(`เก็บรูปเข้าระบบค้นแล้ว ${done} รูป${failed ? ` · อ่านไม่ได้ ${failed} รูป` : ""}`, `Indexed ${done} photos${failed ? ` · ${failed} unreadable` : ""}`));
    } finally {
      setRun((x) => (x ? { ...x, running: false } : x));
      if (job.body.kind === "fg") void loadFg(); else void loadStats();
    }
  };

  const onFile = async (f: File | undefined) => {
    const tg = target;
    if (!f || !tg) return;
    const fd = new FormData();
    fd.append("sku_id", tg.id); fd.append("image", await shrink(f), "photo.jpg");
    const r = await apiFetch("/api/bom/components/image-photo", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || t("ใส่รูปไม่สำเร็จ", "Couldn't add photo")); return; }
    setMissing((m) => (m ? { rows: m.rows.filter((x) => x.id !== tg.id), total: m.total - 1 } : m));
    toast.undo(t(`ใส่รูปให้ ${tg.code} แล้ว`, `Photo added to ${tg.code}`), async () => {
      const u = await apiFetch(`/api/bom/components/image-photo?id=${j.id}`, { method: "DELETE" });
      if (u.ok) { toast.success(t("ย้อนกลับแล้ว", "Undone")); void loadMissing(); } else toast.error(t("ย้อนกลับไม่สำเร็จ", "Couldn't undo"));
    }, { ms: 10000 });
  };

  const cols: MiniColumn<Missing>[] = [
    { key: "code", header: t("รหัส", "Code"), width: "9rem", cell: (r) => <code className="text-xs">{r.code}</code> },
    { key: "name", header: t("ชื่อ", "Name"), width: "1fr", cell: (r) => <span className="text-sm">{r.name}</span> },
    { key: "uses", header: t("ใช้ในสูตร BOM", "Used in BOM"), width: "7rem", align: "right", cell: (r) => (r.bom_uses ? t(`${r.bom_uses} สูตร`, `${r.bom_uses} BOMs`) : <span className="text-slate-300">—</span>) },
    { key: "act", header: "", width: "8rem", align: "right", cell: (r) => (
      <button type="button" onClick={() => { setTarget(r); fileRef.current?.click(); }}
        className="h-8 px-2.5 text-xs border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-50 inline-flex items-center gap-1"><Icon name="camera" size={14} /> {t("ถ่าย/ใส่รูป", "Add photo")}</button>
    ) },
  ];

  if (err) return <div className="p-4"><ErrorState title={t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load data")} hint={err} onRetry={() => void loadStats()} /></div>;
  if (!stats) return <div className="p-4"><LoadingState label={t("กำลังนับรูป…", "Counting photos…")} /></div>;
  const ready = tab === "fg" ? fg?.ready ?? stats.ready : stats.ready;
  const progress = run?.running ? (run.wait ? t(`รอโควตา Google ${run.wait} วิ… (${run.done} / ${run.done + run.remaining})`, `Waiting for Google quota ${run.wait}s… (${run.done} / ${run.done + run.remaining})`) : t(`กำลังเก็บ… ${run.done} / ${run.done + run.remaining}`, `Indexing… ${run.done} / ${run.done + run.remaining}`)) : "";

  return (
    <div className="p-3 sm:p-5 space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-semibold text-slate-800">{t("คลังรูปสำหรับค้นด้วยรูป", "Photo search index")}</h1>
          <p className="text-sm text-slate-500">{tab === "fg"
            ? t("เก็บรูปปกสินค้าสำเร็จรูป → หน้านับสต๊อกถ่ายรูปของที่ไม่มีบาร์โค้ดแล้วหาตัวเดิมเจอ · รูปใหม่ระบบเก็บให้เองทุกคืน", "Index finished-goods cover photos so the stock count can find items by photo · new photos are indexed nightly")
            : t("ระบบค้นด้วยรูปหาเจอเฉพาะวัตถุดิบที่มีรูป · ไล่ถ่ายตัวที่ใช้ในสูตร BOM บ่อยก่อน", "Photo search only finds materials that have a photo · start with the ones used most in BOMs")}</p>
        </div>
        {isAiAdmin && run?.running && (
          <button type="button" onClick={stopRun} className="h-9 px-3 text-sm rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
            <Icon name="x" size={16} /> {t("หยุด", "Stop")} · {progress}
          </button>
        )}
        {isAiAdmin && !run?.running && tab === "material" && (
          <button type="button" disabled={!stats.ready || !toIndex} onClick={() => ask({}, toIndex, t("วัตถุดิบ", "Materials"))}
            className="h-9 px-3 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5">
            <Icon name="upload" size={16} /> {t(`เก็บรูปเข้าระบบค้น (${toIndex.toLocaleString()} รูป)`, `Index photos (${toIndex.toLocaleString()})`)}
          </button>
        )}
        {isAiAdmin && !run?.running && tab === "fg" && fg && (
          <button type="button" disabled={!fg.ready || !fgToIndex} onClick={() => ask({ kind: "fg" }, fgToIndex, t("สินค้าสำเร็จรูปทุกแบรนด์", "All finished-goods brands"))}
            className="h-9 px-3 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5">
            <Icon name="upload" size={16} /> {t(`เก็บทุกแบรนด์ (${fgToIndex.toLocaleString()} รูป)`, `Index all brands (${fgToIndex.toLocaleString()})`)}
          </button>
        )}
      </div>
      {!ready && (
        <div className="px-3 py-2 text-[13px] rounded-lg bg-amber-50 border border-amber-200 text-amber-800">{t("ยังไม่ได้ตั้งรหัส Gemini (GEMINI_API_KEY ใน Vercel) หรือปิดฟีเจอร์ \"สแกนหาอะไหล่ด้วยรูป\" ในศูนย์ AI ที่เสียเงิน — ใส่รูปได้แต่ยังค้นไม่ได้", "Gemini key (GEMINI_API_KEY) isn't set or photo search is off in the paid AI center — photos can be added but not searched yet")}</div>
      )}

      <ScrollTabs ariaLabel={t("ประเภท", "Type")} activeKey={tab} onChange={(k) => setTab(k as "material" | "fg")}
        items={[
          { key: "material", label: t("วัตถุดิบ", "Materials"), count: `${stats.groups.reduce((s, g) => s + g.indexed, 0).toLocaleString()}/${stats.groups.reduce((s, g) => s + g.with_image, 0).toLocaleString()}` },
          { key: "fg", label: t("สินค้าสำเร็จรูป", "Finished goods"), count: fg ? `${fg.brands.reduce((s, b) => s + b.indexed, 0).toLocaleString()}/${fg.brands.reduce((s, b) => s + b.total, 0).toLocaleString()}` : null },
        ]} />

      {tab === "fg" && (
        <div className="space-y-3">
          {fgErr && <ErrorState title={t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load data")} hint={fgErr} onRetry={() => void loadFg()} />}
          {!fg && !fgErr && <LoadingState label={t("กำลังนับรูปสินค้าสำเร็จรูป…", "Counting finished-goods photos…")} />}
          {fg && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">{t("มีรูปปก", "With cover photo")}</div><div className="text-xl font-semibold text-slate-800">{fg.brands.reduce((s, b) => s + b.total, 0).toLocaleString()}</div></div>
                <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">{t("เก็บเข้าระบบแล้ว", "Indexed")}</div><div className="text-xl font-semibold text-slate-800">{fg.brands.reduce((s, b) => s + b.indexed, 0).toLocaleString()}</div></div>
                <div className="p-3 rounded-xl bg-slate-50"><div className="text-xs text-slate-500">{t("ค่าใช้จ่ายที่เหลือ (ประมาณ)", "Remaining cost (approx.)")}</div><div className="text-xl font-semibold text-slate-800">~{Math.ceil(fgToIndex * 0.005).toLocaleString()} {t("บาท", "THB")}</div></div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {fg.brands.map((b) => (
                  <div key={b.id} className="flex items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-700 truncate">{brandName(b)}</div>
                      <div className="h-1.5 mt-1 rounded bg-slate-100 overflow-hidden"><div className="h-full bg-blue-500" style={{ width: `${pct(b.total - b.to_index, b.total)}%` }} /></div>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">{(b.total - b.to_index).toLocaleString()} / {b.total.toLocaleString()}</span>
                    {isAiAdmin && (
                      <button type="button" disabled={!fg.ready || !b.to_index || run?.running} onClick={() => ask({ kind: "fg", brands: [b.id] }, b.to_index, brandName(b))}
                        className="h-8 px-2.5 text-xs rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-40 shrink-0">
                        {b.to_index ? t(`เก็บ ${b.to_index.toLocaleString()} รูป`, `Index ${b.to_index.toLocaleString()}`) : t("ครบแล้ว", "Done")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-400">{t("~0.005 บาท/รูป · กดหยุดได้ กดต่อทีหลังข้ามตัวที่ทำแล้ว · SKU ใหม่/เปลี่ยนรูปปก ระบบเก็บให้เองทุกคืน (รูปปกเก่าถูกปิด ไม่โผล่ในผลค้น)", "~0.005 THB/photo · stop anytime, resuming skips done ones · new SKUs or changed covers are indexed nightly (old covers are retired)")}</p>
            </>
          )}
        </div>
      )}

      {tab === "material" && (<>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {stats.groups.map((g) => (
          <button key={g.id} type="button" onClick={() => { setGroup(g.id); setPage(0); }}
            className={`text-left p-3 rounded-xl border ${group === g.id ? "border-blue-400 bg-blue-50/50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
            <div className="text-sm font-medium text-slate-700">{g.name}</div>
            <div className="text-2xl font-semibold text-slate-800">{pct(g.with_image, g.total)}%<span className="text-xs font-normal text-slate-400"> {t("มีรูป", "with photo")}</span></div>
            <div className="text-[11px] text-slate-500">{g.with_image.toLocaleString()} / {g.total.toLocaleString()} {t("ตัว", "items")}</div>
            <div className="text-[11px] text-slate-500">{t("ใช้ใน BOM มีรูป", "Used in BOM with photo")} {g.used_with_image} / {g.used_in_bom}</div>
            <div className="text-[11px] text-slate-400">{t("ค้นได้แล้ว", "Searchable")} {g.indexed.toLocaleString()}{g.to_index ? t(` · รอเก็บ ${g.to_index}`, ` · ${g.to_index} to index`) : ""}</div>
          </button>
        ))}
      </div>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />

      <div className="space-y-2">
        {!missing && <LoadingState label={t("กำลังโหลดรายการที่ยังไม่มีรูป…", "Loading items without photos…")} />}
        {missing && (
          <>
            <MiniTable rows={missing.rows} columns={cols} rowKey={(r) => r.id} hideSearch
              title={t(`ยังไม่มีรูป · ${stats.groups.find((g) => g.id === group)?.name ?? "ทุกหมวด"} (${missing.total.toLocaleString()} ตัว)`, `No photo · ${stats.groups.find((g) => g.id === group)?.name ?? "All groups"} (${missing.total.toLocaleString()})`)}
              emptyText={t("หมวดนี้มีรูปครบแล้ว", "Every item in this group has a photo")}
              layout="table" renderCard={(r) => (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1"><code className="text-[11px] text-slate-500">{r.code}</code><div className="text-sm leading-tight">{r.name}</div><div className="text-[11px] text-slate-400">{r.bom_uses ? t(`ใช้ใน ${r.bom_uses} สูตร`, `Used in ${r.bom_uses} BOMs`) : t("ยังไม่ใช้ในสูตร", "Not in any BOM")}</div></div>
                  <button type="button" onClick={() => { setTarget(r); fileRef.current?.click(); }} className="h-9 px-3 text-xs border border-blue-200 text-blue-700 rounded-lg inline-flex items-center gap-1 shrink-0"><Icon name="camera" size={14} /> {t("ถ่ายรูป", "Take photo")}</button>
                </div>
              )} />
            <Pager page={page} pageSize={50} count={missing.rows.length} total={missing.total} onPage={setPage} hideWhenSingle />
          </>
        )}
      </div>
      </>)}

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void runIndex()}
        title={t(`เก็บรูปเข้าระบบค้น · ${runFor?.label ?? ""}`, `Index photos · ${runFor?.label ?? ""}`)}
        message={t(`ทำลายนิ้วมือรูปปกที่ยังไม่ได้ทำ ${(runFor?.total ?? 0).toLocaleString()} รูป · ค่าใช้จ่ายประมาณ ${Math.max(1, Math.ceil((runFor?.total ?? 0) * 0.005)).toLocaleString()} บาท (ลงยอดในศูนย์ AI ที่เสียเงิน) · กดหยุดได้ระหว่างทำ`, `Fingerprint ${(runFor?.total ?? 0).toLocaleString()} cover photos not yet indexed · about ${Math.max(1, Math.ceil((runFor?.total ?? 0) * 0.005)).toLocaleString()} THB (billed in the paid AI center) · you can stop anytime`)}
        confirmText={t("เริ่มเก็บ", "Start")} />
    </div>
  );
}
