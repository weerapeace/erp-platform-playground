"use client";

/**
 * 🎨 Creative Studio รอบ 11 — ชุดทดสอบ "AI อ่านเอฟเฟกต์" 50 แบบ /tasks/studio/effects
 *   การ์ดละข้อ: คัดลอก prompt ไปสร้างรูปใน ChatGPT → วางรูปกลับ (ลาก/อัปโหลด/เลือกจากคลัง) → AI อ่าน → คะแนนอัตโนมัติ → คนกดแก้ ผ่าน/พลาด
 *   อ่านที่ยังไม่อ่านทีเดียว (โชว์จำนวน + ราคารวมก่อนกด) · ตารางคะแนนแยกรุ่น (ผู้ดูแล) · ข้อ 24–50 มีลิงก์บทเรียน "ทำใน Photoshop"
 *   ทุกอย่างย้อนได้: เปลี่ยน/เอารูปออก = ย้อนกลับ · ลบผลอ่าน = ถังขยะ กู้คืนได้ · ผ่าน/พลาด กดซ้ำ = กลับไปใช้คะแนนอัตโนมัติ
 *   กติกา lib/creative-studio-effects.ts · API /api/studio/effects/* · สิทธิ์ studio.view / studio.edit / studio.manage
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { AssetPicker } from "@/components/asset-picker";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { prepareResizedImage } from "@/components/image-attach";
import { apiFetch } from "@/lib/api";
import { zoneInfo } from "@/lib/creative-studio-refs";
import {
  EFFECT_CASES, EFFECT_GROUPS, effectLessonHref, effectPrompt, finalPass, scoreboard,
  type EffectCase, type EffectCaseRow, type EffectGroup, type EffectRead, type EffectVerdict,
} from "@/lib/creative-studio-effects";
import { studioWrite } from "../use-studio";
import { tr } from "@/lib/lang";

type Can = { edit: boolean; manage: boolean; cost: boolean };
type Payload = { cases: EffectCaseRow[]; reads: EffectRead[]; can: Can; configured: boolean; read_model: string | null; est_thb?: number; compare_models: { id: string; est_thb?: number }[] };
const img = (key: string | null, w = 600) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : "");
const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50";
const SM = "inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[12px] text-slate-600 hover:bg-slate-50 disabled:opacity-50";

function useEffects() {
  const [d, setD] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch("/api/studio/effects");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Could not load"));
      setD(j.data);
    } catch (e) { setError((e as Error).message || tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Could not load the data. Please try again")); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  const setCase = (c: EffectCaseRow) => setD((p) => (p ? { ...p, cases: [...p.cases.filter((x) => x.n !== c.n), c] } : p));
  const upRead = (r: EffectRead) => setD((p) => (p ? { ...p, reads: [r, ...p.reads.filter((x) => x.id !== r.id)] } : p));
  const dropRead = (id: string) => setD((p) => (p ? { ...p, reads: p.reads.filter((x) => x.id !== id) } : p));
  return { d, error, reload, setCase, upRead, dropRead };
}

/** ผลล่าสุดของรูปปัจจุบัน (รุ่นที่ระบุ · ไม่ระบุ = รุ่นไหนก็ได้ ล่าสุด) */
function latestRead(reads: EffectRead[], n: number, assetId: string | null, model?: string | null): EffectRead | null {
  if (!assetId) return null;
  return reads.filter((r) => r.n === n && r.asset_id === assetId && (!model || r.model === model)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

function EffectsPage() {
  const t = useT();
  const toast = useToast();
  const api = useEffects();
  const [group, setGroup] = useState<EffectGroup | "all" | "todo" | "fail">("all");
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [batch, setBatch] = useState<{ model: string | null; list: number[] } | null>(null);
  const [running, setRunning] = useState<{ done: number; total: number; fail: number } | null>(null);
  const stopRef = useRef(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [busy, setBusy] = useState<Record<number, string>>({});

  const d = api.d;
  const caseOf = useMemo(() => new Map((d?.cases ?? []).map((c) => [c.n, c])), [d]);
  const model = d?.read_model ?? null;
  const cur = (n: number) => latestRead(d?.reads ?? [], n, caseOf.get(n)?.asset_id ?? null, model);
  const withImg = EFFECT_CASES.filter((c) => caseOf.get(c.n)?.asset_id).length;
  const readCount = EFFECT_CASES.filter((c) => cur(c.n)).length;
  const passCount = EFFECT_CASES.filter((c) => { const r = cur(c.n); return r && finalPass(r); }).length;
  const pending = (m: string | null) => EFFECT_CASES.filter((c) => caseOf.get(c.n)?.asset_id && !latestRead(d?.reads ?? [], c.n, caseOf.get(c.n)?.asset_id ?? null, m)).map((c) => c.n);

  const shown = EFFECT_CASES.filter((c) => {
    if (group === "all") return true;
    if (group === "todo") return !caseOf.get(c.n)?.asset_id || !cur(c.n);
    if (group === "fail") { const r = cur(c.n); return !!r && !finalPass(r); }
    return c.g === group;
  });

  // ── รูปประจำข้อ ──
  async function setImage(n: number, assetId: string | null, opts: { silent?: boolean } = {}) {
    const j = await studioWrite<{ data: EffectCaseRow; before: { asset_id: string | null } }>(`/api/studio/effects/${n}`, "PUT", { asset_id: assetId });
    api.setCase(j.data);
    if (!opts.silent) {
      const prev = j.before.asset_id;
      toast.undo(assetId ? t(`ใส่รูปข้อ ${n} แล้ว`, `Image set for #${n}`) : t(`เอารูปข้อ ${n} ออกแล้ว`, `Image removed from #${n}`), async () => {
        try { await setImage(n, prev, { silent: true }); toast.info(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); }
      });
    }
  }
  async function uploadTo(n: number, file: File) {
    if (!file.type.startsWith("image/")) { toast.error(t("รับเฉพาะไฟล์รูป", "Only image files are accepted")); return; }
    setBusy((b) => ({ ...b, [n]: t("กำลังอัปโหลด…", "Uploading…") }));
    try {
      const small = /^image\/(jpeg|png|webp)$/.test(file.type) ? await prepareResizedImage(file, 2000).catch(() => file) : file;
      const fd = new FormData();
      fd.append("file", small); fd.append("title", `Effect test ${n} — ${file.name || "image"}`); fd.append("tags", "Studio effect test");
      const res = await apiFetch("/api/assets", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error || !j.data?.id) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
      await setImage(n, j.data.id as string);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy((b) => { const x = { ...b }; delete x[n]; return x; }); }
  }

  // ── AI อ่าน ──
  async function read(n: number, opts: { model?: string | null; force?: boolean; quiet?: boolean } = {}): Promise<boolean> {
    setBusy((b) => ({ ...b, [n]: t("AI กำลังอ่าน…", "AI is reading…") }));
    try {
      const j = await studioWrite<{ data: EffectRead; reused?: boolean }>(`/api/studio/effects/${n}/read`, "POST", { model: opts.model ?? undefined, force: opts.force === true });
      api.upRead(j.data);
      if (!opts.quiet) toast.success(j.reused ? t(`ข้อ ${n}: ใช้ผลเดิม (ไม่เสียเงินซ้ำ)`, `#${n}: reused the earlier read (no charge)`) : t(`ข้อ ${n}: อ่านแล้ว`, `#${n}: read`));
      return true;
    } catch (e) { if (!opts.quiet) toast.error((e as Error).message); return false; }
    finally { setBusy((b) => { const x = { ...b }; delete x[n]; return x; }); }
  }
  async function runBatch() {
    if (!batch) return;
    const { list, model: m } = batch;
    setBatch(null); stopRef.current = false;
    let fail = 0;
    setRunning({ done: 0, total: list.length, fail: 0 });
    for (let i = 0; i < list.length; i++) {
      if (stopRef.current) break;
      const ok = await read(list[i], { model: m, quiet: true });
      if (!ok) fail++;
      setRunning({ done: i + 1, total: list.length, fail });
      if (!ok && fail >= 3 && fail === i + 1) { toast.error(t("อ่านไม่ผ่าน 3 ข้อติด — หยุดไว้ก่อน (อาจปิดฟีเจอร์ไว้หรืองบหมด)", "3 reads failed in a row — stopped (the feature may be off or out of budget)")); break; }
    }
    setRunning(null);
    toast.success(t(`อ่านเสร็จ ${list.length - fail} ข้อ${fail ? ` · ไม่สำเร็จ ${fail}` : ""}`, `Read ${list.length - fail}${fail ? ` · ${fail} failed` : ""}`));
  }

  // ── ผ่าน/พลาด · ลบผล ──
  async function verdict(r: EffectRead, v: EffectVerdict) {
    const next = r.verdict === v ? null : v;
    try {
      const j = await studioWrite<{ data: EffectRead }>(`/api/studio/effects/reads/${r.id}`, "PATCH", { verdict: next });
      api.upRead(j.data);
    } catch (e) { toast.error((e as Error).message); }
  }
  async function removeRead(r: EffectRead) {
    try {
      await studioWrite(`/api/studio/effects/reads/${r.id}`, "DELETE");
      api.dropRead(r.id);
      toast.undo(t(`ลบผลอ่านข้อ ${r.n} แล้ว (อยู่ในถังขยะ)`, `Read for #${r.n} moved to trash`), async () => {
        try { const j = await studioWrite<{ data: EffectRead }>(`/api/studio/effects/reads/${r.id}`, "PATCH", { restore: true }); api.upRead(j.data); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  }

  if (api.error && !d) return <div className="p-4"><ErrorState hint={api.error} onRetry={() => void api.reload()} /></div>;
  if (!d) return <div className="p-4"><LoadingState /></div>;
  const can = d.can;
  const todo = pending(model);
  const tabCount = (g: EffectGroup) => EFFECT_CASES.filter((c) => c.g === g && cur(c.n) && finalPass(cur(c.n)!)).length + "/" + EFFECT_CASES.filter((c) => c.g === g).length;

  return (
    <div className="mx-auto max-w-7xl space-y-3 p-3 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/tasks/studio" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><Icon name="arrow-left" /> Creative Studio</Link>
        <h1 className="w-full text-lg font-semibold text-slate-800">{t("ชุดทดสอบเอฟเฟกต์ 50 แบบ", "50-effect test set")}</h1>
        <p className="w-full text-sm text-slate-500">{t("ทดสอบว่า AI อ่านเอฟเฟกต์งานดีไซน์ออกไหม · คัดลอก prompt ไปสร้างรูปใน ChatGPT แล้ววางรูปกลับ → กด AI อ่าน → ระบบให้คะแนนเอง แก้ ผ่าน/พลาด ได้",
          "Check whether the AI can read each design effect · copy the prompt into ChatGPT, paste the image back → AI read → auto score, override pass/fail")}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 md:max-w-xl">
        <Stat label={t("มีรูปแล้ว", "Have image")} value={`${withImg}/50`} />
        <Stat label={t("อ่านแล้ว", "Read")} value={`${readCount}`} />
        <Stat label={t("ผ่าน", "Passed")} value={readCount ? `${passCount} (${Math.round((passCount / readCount) * 100)}%)` : "—"} tone="ok" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {can.edit && (
          <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
            disabled={!todo.length || !!running || !d.configured} onClick={() => setBatch({ model: null, list: todo })}>
            <Icon name="sparkles" /> {t(`อ่านที่ยังไม่อ่าน (${todo.length})`, `Read unread (${todo.length})`)}
          </button>
        )}
        {(can.manage || can.cost) && <button type="button" className={BTN} onClick={() => setBoardOpen(true)}><Icon name="chart-bar" /> {t("ตารางคะแนนแยกรุ่น", "Scores by model")}</button>}
        <a href={effectLessonHref(24) ?? "#"} target="_blank" rel="noreferrer" className={BTN}><Icon name="document" /> {t("วิธีทำใน Photoshop (ข้อ 24–50)", "How to in Photoshop (#24–50)")}</a>
        {can.edit && <button type="button" className={BTN} onClick={() => setTrashOpen(true)}><Icon name="trash" /> {t("ผลที่ลบ", "Deleted reads")}</button>}
        {running && (
          <span className="inline-flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-1.5 text-sm text-violet-700">
            {t(`กำลังอ่าน ${running.done}/${running.total}`, `Reading ${running.done}/${running.total}`)}{running.fail ? t(` · ไม่สำเร็จ ${running.fail}`, ` · ${running.fail} failed`) : ""}
            <button type="button" className="text-violet-900 underline" onClick={() => { stopRef.current = true; }}>{t("หยุด", "Stop")}</button>
          </span>
        )}
        {!d.configured && <span className="text-sm text-amber-700">{t("ยังไม่ได้ตั้งค่า AI — ใส่รูป/ตัดสินเองได้", "AI isn't set up — you can still add images and judge manually")}</span>}
      </div>

      <ScrollTabs activeKey={group} onChange={(k) => setGroup(k as typeof group)} ariaLabel={t("กลุ่มเอฟเฟกต์", "Effect groups")}
        items={[
          { key: "all", label: t("ทั้งหมด", "All"), count: 50 },
          ...EFFECT_GROUPS.map((g) => ({ key: g.key, label: t(g.th, g.en), count: tabCount(g.key) })),
          { key: "todo", label: t("ยังไม่เสร็จ", "To do"), count: EFFECT_CASES.filter((c) => !caseOf.get(c.n)?.asset_id || !cur(c.n)).length },
          { key: "fail", label: t("พลาด", "Failed"), count: EFFECT_CASES.filter((c) => { const r = cur(c.n); return !!r && !finalPass(r); }).length },
        ]} />

      {shown.length === 0 ? <EmptyState title={t("ไม่มีข้อในกลุ่มนี้", "Nothing in this group")} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((c) => (
            <EffectCard key={c.n} c={c} row={caseOf.get(c.n) ?? null} read={cur(c.n)} can={can} busy={busy[c.n] ?? null}
              onFile={(f) => void uploadTo(c.n, f)} onPick={() => setPickFor(c.n)} onRemoveImage={() => void setImage(c.n, null).catch((e) => toast.error((e as Error).message))}
              onRead={(force) => void read(c.n, { force })} onVerdict={(r, v) => void verdict(r, v)} onDeleteRead={(r) => void removeRead(r)} />
          ))}
        </div>
      )}

      {pickFor != null && (
        <AssetPicker open typeFilter="image" title={t(`เลือกรูปให้ข้อ ${pickFor}`, `Pick an image for #${pickFor}`)} favoriteKey="studio-effect-test"
          onClose={() => setPickFor(null)} onSelect={(a) => { const n = pickFor; setPickFor(null); if (a[0]) void setImage(n, a[0].id).catch((e) => toast.error((e as Error).message)); }} />
      )}
      <ConfirmDialog open={!!batch} onClose={() => setBatch(null)} onConfirm={() => void runBatch()}
        title={t("ให้ AI อ่านทีเดียวหลายข้อ", "Read several images at once")}
        message={batch ? batchMessage(t, batch, d) : ""} confirmText={t("เริ่มอ่าน", "Start")} />
      {boardOpen && <ScoreBoard d={d} onClose={() => setBoardOpen(false)} pending={pending} running={!!running}
        onRunModel={(m) => { setBoardOpen(false); setBatch({ model: m, list: pending(m) }); }} />}
      {trashOpen && <TrashModal onClose={() => setTrashOpen(false)} onRestored={(r) => api.upRead(r)} />}
    </div>
  );
}

function batchMessage(t: (th: string, en: string) => string, b: { model: string | null; list: number[] }, d: Payload): string {
  const m = b.model ?? d.read_model;
  const per = b.model ? d.compare_models.find((x) => x.id === b.model)?.est_thb : d.est_thb;
  const cost = per != null ? t(` · ประมาณ ${(per * b.list.length).toFixed(2)} บาท (${per.toFixed(2)} บาท/รูป)`, ` · about ฿${(per * b.list.length).toFixed(2)} (฿${per.toFixed(2)}/image)`) : "";
  return t(`จะอ่าน ${b.list.length} รูป${m ? ` ด้วยรุ่น ${m}` : ""}${cost} · อ่านทีละรูป กดหยุดได้ตลอด · รูปที่เคยอ่านด้วยรุ่นเดียวกันจะใช้ผลเดิม (ฟรี)`,
    `Will read ${b.list.length} images${m ? ` with ${m}` : ""}${cost} · one at a time, you can stop anytime · images already read by the same model reuse the result (free)`);
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
      <div className="text-[12px] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold ${tone === "ok" ? "text-emerald-700" : "text-slate-800"}`}>{value}</div>
    </div>
  );
}

function EffectCard({ c, row, read, can, busy, onFile, onPick, onRemoveImage, onRead, onVerdict, onDeleteRead }: {
  c: EffectCase; row: EffectCaseRow | null; read: EffectRead | null; can: Can; busy: string | null;
  onFile: (f: File) => void; onPick: () => void; onRemoveImage: () => void; onRead: (force: boolean) => void;
  onVerdict: (r: EffectRead, v: EffectVerdict) => void; onDeleteRead: (r: EffectRead) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const drop = useFileDrop((files) => { if (files[0]) onFile(files[0]); }, { accept: "image/", disabled: !can.edit || !!busy });
  const pass = read ? finalPass(read) : null;
  const lesson = effectLessonHref(c.n);
  const copy = () => { void navigator.clipboard?.writeText(effectPrompt(c)).then(() => toast.success(t(`คัดลอก prompt ข้อ ${c.n} แล้ว — วางใน ChatGPT`, `Copied prompt #${c.n} — paste it into ChatGPT`))).catch(() => toast.error(t("คัดลอกไม่ได้", "Couldn't copy"))); };
  const border = pass === true ? "border-emerald-300" : pass === false ? "border-rose-300" : "border-slate-200";

  return (
    <div className={`flex flex-col rounded-xl border ${border} bg-white p-2.5`}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-slate-100 px-1.5 text-[12px] font-semibold text-slate-700">{c.n}</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium leading-snug text-slate-800">{t(c.th, c.en)}</div>
          <div className="text-[12px] text-slate-500">{t("AI ต้องจับได้:", "AI must catch:")} {t(c.expect, c.expect_en)}</div>
        </div>
      </div>

      <div {...drop.zone(`c${c.n}`)} className="relative mt-2 aspect-square overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
        <FileDropHint show={drop.over === `c${c.n}`} label={t("วางรูปที่นี่", "Drop image here")} />
        {row?.r2_key ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img(row.r2_key)} alt={t(c.th, c.en)} className="h-full w-full object-contain" loading="lazy" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-[12px] text-slate-500">
            <Icon name="photo" />
            {can.edit ? t("คัดลอก prompt → สร้างรูปใน ChatGPT → ลากรูปมาวาง / อัปโหลด / เลือกจากคลัง", "Copy prompt → make it in ChatGPT → drop / upload / pick from library") : t("ยังไม่มีรูป", "No image yet")}
          </div>
        )}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm text-violet-700">{busy}</div>}
      </div>

      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" className={SM} onClick={copy}><Icon name="copy" /> Prompt</button>
        {can.edit && (
          <>
            <button type="button" className={SM} onClick={() => fileRef.current?.click()} disabled={!!busy}><Icon name="upload" /> {t("อัปโหลด", "Upload")}</button>
            <button type="button" className={SM} onClick={onPick} disabled={!!busy}><Icon name="library" /> {t("คลัง", "Library")}</button>
            {row?.asset_id && <button type="button" className={SM} onClick={onRemoveImage} disabled={!!busy} title={t("เอารูปออก (ย้อนกลับได้)", "Remove image (undoable)")}><Icon name="x" /></button>}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
          </>
        )}
        {lesson && <a href={lesson} target="_blank" rel="noreferrer" className={SM} title={t("วิธีทำใน Photoshop", "How to in Photoshop")}><Icon name="document" /> PS</a>}
      </div>

      {row?.asset_id && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          {!read ? (
            can.edit && <button type="button" className="w-full rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50" disabled={!!busy} onClick={() => onRead(false)}>
              <Icon name="sparkles" /> {t("AI อ่านรูปนี้", "AI read")}
            </button>
          ) : (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${pass ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                  {pass ? t("ผ่าน", "Pass") : t("พลาด", "Fail")} · {read.verdict ? t("คนตัดสิน", "by person") : t("อัตโนมัติ", "auto")}
                </span>
                {read.model && <span className="text-[11px] text-slate-400">{read.model}</span>}
              </div>
              <div className="text-[12px] text-slate-500">
                {read.hits.length ? t(`เจอ: ${read.hits.join(" · ")}`, `Found: ${read.hits.join(" · ")}`) : t("ไม่เจอสิ่งที่ต้องจับ", "Didn't catch the effect")}
              </div>
              {can.edit && (
                <div className="flex flex-wrap gap-1">
                  <button type="button" className={`${SM} ${read.verdict === "pass" ? "border-emerald-500 bg-emerald-50 text-emerald-800" : ""}`} onClick={() => onVerdict(read, "pass")} title={t("กดซ้ำ = กลับไปใช้คะแนนอัตโนมัติ", "Click again = back to auto score")}><Icon name="check" /> {t("ผ่าน", "Pass")}</button>
                  <button type="button" className={`${SM} ${read.verdict === "fail" ? "border-rose-500 bg-rose-50 text-rose-800" : ""}`} onClick={() => onVerdict(read, "fail")} title={t("กดซ้ำ = กลับไปใช้คะแนนอัตโนมัติ", "Click again = back to auto score")}><Icon name="x" /> {t("พลาด", "Fail")}</button>
                  <button type="button" className={SM} onClick={() => setOpen(true)}>{t("ดูผล", "Details")}</button>
                  <button type="button" className={SM} disabled={!!busy} onClick={() => onRead(true)} title={t("อ่านใหม่ (เสียเงินอีกครั้ง)", "Read again (charged again)")}><Icon name="refresh" /></button>
                  <button type="button" className={SM} onClick={() => onDeleteRead(read)} title={t("ลบผลนี้ (กู้คืนได้)", "Delete this read (restorable)")}><Icon name="trash" /></button>
                </div>
              )}
              {!can.edit && <button type="button" className={SM} onClick={() => setOpen(true)}>{t("ดูผล", "Details")}</button>}
            </div>
          )}
        </div>
      )}
      {open && read && <ReadDetail c={c} read={read} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ReadDetail({ c, read, onClose }: { c: EffectCase; read: EffectRead; onClose: () => void }) {
  const t = useT();
  const r = read.result;
  return (
    <ERPModal open onClose={onClose} title={t(`ผล AI อ่าน — ข้อ ${c.n} ${c.th}`, `AI read — #${c.n} ${c.en}`)} size="md">
      <div className="space-y-3 text-sm">
        <div className="rounded-lg bg-slate-50 p-2 text-[13px]"><b>{t("ต้องจับได้:", "Must catch:")}</b> {t(c.expect, c.expect_en)}</div>
        {r.palette.length > 0 && <div className="flex flex-wrap gap-1">{r.palette.map((p) => <span key={p.hex} className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[12px]"><i className="inline-block h-3 w-3 rounded" style={{ background: p.hex }} />{p.name || p.hex}</span>)}</div>}
        <div>
          <div className="mb-1 font-medium text-slate-700">{t(`กล่องที่เจอ (${r.zones.length})`, `Zones found (${r.zones.length})`)}</div>
          <ul className="space-y-1">
            {r.zones.map((z, i) => (
              <li key={i} className="rounded border border-slate-100 px-2 py-1 text-[12px]">
                <b style={{ color: zoneInfo(z.t).color }}>{t(zoneInfo(z.t).th, zoneInfo(z.t).en)}</b>
                {z.c ? ` — ${z.c}` : ""}
                {z.fx?.length ? <span className="ml-1 text-violet-700">fx: {z.fx.join(", ")}</span> : null}
                {z.layer ? <span className="ml-1 text-slate-500">· {z.layer}</span> : null}
                {z.mask ? <span className="ml-1 text-slate-500">· mask {z.mask}</span> : null}
                {z.font ? <span className="ml-1 text-slate-500">· {z.font}</span> : null}
                {z.spans?.length ? <span className="ml-1 text-slate-500">· {z.spans.map((s) => `${s.s}(${s.font})`).join(" + ")}</span> : null}
              </li>
            ))}
          </ul>
        </div>
        {r.mood && <div><b>{t("อารมณ์ภาพ:", "Mood:")}</b> {r.mood}</div>}
        {r.notes && <div className="whitespace-pre-wrap"><b>{t("หมายเหตุ:", "Notes:")}</b> {r.notes}</div>}
        {read.cost_thb != null && <div className="text-[12px] text-slate-400">{t(`ค่าใช้จ่ายประมาณ ${read.cost_thb} บาท`, `Approx. ฿${read.cost_thb}`)}</div>}
      </div>
    </ERPModal>
  );
}

function ScoreBoard({ d, onClose, pending, running, onRunModel }: { d: Payload; onClose: () => void; pending: (m: string | null) => number[]; running: boolean; onRunModel: (m: string) => void }) {
  const t = useT();
  const rows = scoreboard(d.reads, d.cases);
  const pct = (a: number, b: number) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : "—");
  return (
    <ERPModal open onClose={onClose} title={t("ตารางคะแนนแยกรุ่น AI", "Scores by AI model")} size="lg"
      description={t("นับผลล่าสุดของแต่ละข้อต่อรุ่น · รูปที่เปลี่ยนแล้วไม่นับ · คนกดแก้ ผ่าน/พลาด ชนะคะแนนอัตโนมัติ", "Latest read per item per model · replaced images don't count · manual pass/fail overrides the auto score")}>
      {rows.length === 0 ? <EmptyState title={t("ยังไม่มีผลอ่าน", "No reads yet")} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[12px] text-slate-500">
              <th className="py-1.5 pr-2">{t("รุ่น", "Model")}</th><th className="pr-2">{t("รวม", "Total")}</th>
              {EFFECT_GROUPS.map((g) => <th key={g.key} className="pr-2">{t(g.th, g.en)}</th>)}
              {d.can.cost && <th className="pr-2">{t("บาท/รูป", "฿/image")}</th>}
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.model} className="border-b border-slate-100">
                <td className="py-1.5 pr-2 font-medium">{r.model}{r.model === d.read_model ? <span className="ml-1 text-[11px] text-violet-600">{t("(ที่ใช้อยู่)", "(current)")}</span> : null}</td>
                <td className="pr-2">{pct(r.passed, r.tested)}</td>
                {EFFECT_GROUPS.map((g) => <td key={g.key} className="pr-2">{pct(r.byGroup[g.key].passed, r.byGroup[g.key].tested)}</td>)}
                {d.can.cost && <td className="pr-2">{r.avg_thb ?? "—"}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {d.compare_models.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <div className="mb-2 text-sm font-medium text-slate-700">{t("ทดสอบรุ่นอื่นกับรูปทั้งชุด (GPT เท่านั้น)", "Test another model on the whole set (GPT only)")}</div>
          <div className="flex flex-wrap gap-2">
            {d.compare_models.map((m) => {
              const n = pending(m.id).length;
              return (
                <button key={m.id} type="button" className={BTN} disabled={!n || running} onClick={() => onRunModel(m.id)}>
                  {m.id} · {t(`ยังไม่อ่าน ${n}`, `${n} unread`)}{m.est_thb != null && n ? ` · ≈${(m.est_thb * n).toFixed(2)}฿` : ""}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </ERPModal>
  );
}

function TrashModal({ onClose, onRestored }: { onClose: () => void; onRestored: (r: EffectRead) => void }) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<EffectRead[] | null>(null);
  useEffect(() => {
    void apiFetch("/api/studio/effects?trash=1").then((r) => r.json()).then((j) => setList(j.data?.reads ?? [])).catch(() => setList([]));
  }, []);
  async function restore(r: EffectRead) {
    try {
      const j = await studioWrite<{ data: EffectRead }>(`/api/studio/effects/reads/${r.id}`, "PATCH", { restore: true });
      setList((l) => (l ?? []).filter((x) => x.id !== r.id)); onRestored(j.data); toast.success(t("กู้คืนแล้ว", "Restored"));
    } catch (e) { toast.error((e as Error).message); }
  }
  return (
    <ERPModal open onClose={onClose} title={t("ผลอ่านที่ลบ", "Deleted reads")} size="md">
      {!list ? <LoadingState /> : list.length === 0 ? <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} /> : (
        <ul className="divide-y divide-slate-100">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="font-medium">#{r.n}</span>
              <span className="min-w-0 flex-1 truncate text-slate-500">{t(EFFECT_CASES[r.n - 1]?.th ?? "", EFFECT_CASES[r.n - 1]?.en ?? "")} · {r.model} · {finalPass(r) ? t("ผ่าน", "Pass") : t("พลาด", "Fail")}</span>
              <button type="button" className={SM} onClick={() => void restore(r)}><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button>
            </li>
          ))}
        </ul>
      )}
    </ERPModal>
  );
}

export default function StudioEffectsPage() {
  return (
    <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet">
      <EffectsPage />
    </StandaloneShell>
  );
}
