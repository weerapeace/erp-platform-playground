"use client";

/**
 * 🎨 Creative Studio รอบ 9 — ส่วนเสริมแผงผลอ่าน (เจ้าของเลือกข้อเสนอ 1–6 · 2026-12-05)
 *   ZoneDetails   = ตั้งค่ากล่องละเอียด: หน้า/หลังตัวแบบ · เอฟเฟกต์ตัวหนังสือ · ฟอนต์ของกล่อง · คำเดียวหลายฟอนต์ · ทรงตัดรูป · จำนวนชิ้นตกแต่ง
 *   ReadEdits     = "แก้อะไรจากผล AI" ของรูปนี้ (เทียบผล AI ที่ใช้อยู่กับผลปัจจุบัน)
 *   CompareModal  = เทียบโมเดล (ผู้ดูแล): อ่านรูปเดิมด้วยรุ่นอื่น ดูกล่องคู่กัน แล้วเลือกผลที่ชอบ (ย้อนได้)
 *   ReadStatsModal = สรุปทั้งระบบ: คนแก้ผล AI ตรงไหนบ่อยสุด + แต่ละรุ่นใช้กี่ครั้ง
 *   ฟอนต์ให้เลือกเฉพาะคลังเรา (Google ไทย + ฟอนต์แบรนด์ที่อัปโหลด)
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ERPSelect } from "@/components/form";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import {
  IMAGE_ZONES, MASK_SHAPES, READ_CHANGE_LABEL, TEXT_FX, TEXT_ZONES, zoneInfo,
  type MaskShape, type ReadChange, type ReadChangeKind, type RefAiResult, type RefZone, type StudioRead, type StudioRef, type TextFx,
} from "@/lib/creative-studio-refs";
import { studioWrite } from "./use-studio";
import { tr } from "@/lib/lang";
import { readModelLabel } from "@/lib/creative-studio-read-paste";

const img = (key: string | null, w = 800) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : "");
const CHIP = "rounded-full border px-2 py-0.5 text-[11px]";
const chipCls = (on: boolean) => `${CHIP} ${on ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;

type ReadsData = { reads: StudioRead[]; changes: ReadChange[]; fonts: string[] };

/** ผลอ่านทุกครั้งของรูป + ที่คนแก้ + คลังฟอนต์ · โหลดใหม่เมื่อรูป/ผลอ่านเปลี่ยน */
export function useRefReads(refId: string, version: string) {
  const [data, setData] = useState<ReadsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/studio/references/${refId}/reads`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Could not load"));
      setData(j.data as ReadsData); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, [refId]);
  useEffect(() => { void load(); }, [load, version]);
  return { data, error, reload: load };
}

export function ZoneDetails({ z, setZ, ro, fonts }: { z: RefZone; setZ: (p: Partial<RefZone>) => void; ro: boolean; fonts: string[] }) {
  const t = useT();
  const isText = TEXT_ZONES.includes(z.t);
  const isImg = IMAGE_ZONES.includes(z.t);
  const fontOpts = [{ value: "", label: t("— ตามฟอนต์รวม —", "— use main fonts —") }, ...[...new Set([...fonts, ...(z.font ? [z.font] : [])])].map((n) => ({ value: n, label: n }))];
  const toggleFx = (k: TextFx) => { const cur = z.fx ?? []; const next = cur.includes(k) ? cur.filter((f) => f !== k) : [...cur, k]; setZ({ fx: next.length ? next : undefined }); };
  const spans = z.spans ?? [];
  const setSpan = (i: number, p: Partial<{ s: string; font: string }>) => setZ({ spans: spans.map((s, k) => (k === i ? { ...s, ...p } : s)) });

  return (
    <div className="mt-1.5 space-y-1.5 border-t border-slate-100 pt-1.5" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-slate-400">{t("อยู่", "Sits")}</span>
        {([["", t("ไม่ระบุ", "Not set")], ["front", t("หน้าตัวแบบ", "In front")], ["back", t("หลังตัวแบบ", "Behind subject")]] as const).map(([k, label]) => (
          <button key={k} type="button" disabled={ro} onClick={() => setZ({ layer: k || undefined })} className={chipCls((z.layer ?? "") === k)}>{label}</button>
        ))}
      </div>
      {isText && (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-slate-400">{t("เอฟเฟกต์", "Effects")}</span>
            {TEXT_FX.map((f) => (
              <button key={f.key} type="button" disabled={ro} onClick={() => toggleFx(f.key)} className={chipCls(!!z.fx?.includes(f.key))}
                title={f.ps ? t("ส่งเข้า Photoshop เป็น Layer Style ได้", "Goes to Photoshop as a Layer Style") : t("ทำใน Photoshop เอง (ยังส่งอัตโนมัติไม่ได้)", "Do this in Photoshop yourself (not sent automatically)")}>
                {t(f.th, f.en)}{!f.ps && " ✎"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-[10px] text-slate-400">{t("ฟอนต์กล่องนี้", "Box font")}</span>
            <div className="min-w-0 flex-1"><ERPSelect value={z.font ?? ""} disabled={ro} onChange={(e) => setZ({ font: e.target.value || undefined })} options={fontOpts} /></div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400">{t("คำเดียวหลายฟอนต์ (แยกทีละช่วง)", "One phrase, several fonts (per span)")}</span>
              {!ro && spans.length < 6 && (
                <button type="button" onClick={() => setZ({ spans: spans.length ? [...spans, { s: "", font: z.font ?? fonts[0] ?? "" }] : [{ s: z.c, font: z.font ?? fonts[0] ?? "" }, { s: "", font: fonts[1] ?? fonts[0] ?? "" }] })} className="text-[11px] text-violet-600 hover:underline">
                  <Icon name="plus" /> {t("เพิ่มช่วง", "Add span")}
                </button>
              )}
            </div>
            {spans.map((sp, i) => (
              <div key={i} className="mt-1 flex items-center gap-1">
                <input value={sp.s} readOnly={ro} onChange={(e) => setSpan(i, { s: e.target.value })} placeholder={t("ข้อความช่วงนี้", "This span's text")} className="w-24 min-w-0 rounded border border-slate-200 px-1.5 py-1 text-xs" />
                <div className="min-w-0 flex-1"><ERPSelect value={sp.font} disabled={ro} onChange={(e) => setSpan(i, { font: e.target.value })} options={fontOpts.slice(1)} /></div>
                {!ro && <button type="button" onClick={() => { const next = spans.filter((_, k) => k !== i); setZ({ spans: next.length ? next : undefined }); }} className="text-slate-400 hover:text-rose-600" aria-label={t("เอาช่วงนี้ออก", "Remove span")}><Icon name="x" /></button>}
              </div>
            ))}
            {spans.length === 1 && <p className="mt-0.5 text-[10px] text-amber-600">{t("ต้องมีอย่างน้อย 2 ช่วงถึงจะแยกฟอนต์", "Needs at least 2 spans to split fonts")}</p>}
          </div>
        </>
      )}
      {isImg && (
        <div className="flex items-center gap-1.5">
          <span className="shrink-0 text-[10px] text-slate-400">{t("ทรงตัดรูป", "Cut shape")}</span>
          <div className="min-w-0 flex-1">
            <ERPSelect value={z.mask ?? "rect"} disabled={ro} onChange={(e) => setZ({ mask: e.target.value === "rect" ? undefined : e.target.value as MaskShape })}
              options={MASK_SHAPES.map((m) => ({ value: m.key, label: t(m.th, m.en) }))} />
          </div>
        </div>
      )}
      {z.t === "deco" && (
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-400">{t("จำนวนชิ้น", "Pieces")}</span>
          <input type="number" min={1} max={50} value={z.n ?? 1} readOnly={ro} onChange={(e) => { const n = Math.round(Number(e.target.value)); setZ({ n: n >= 2 && n <= 50 ? n : undefined }); }} className="w-16 rounded border border-slate-200 px-1.5 py-1 text-xs" />
        </div>
      )}
    </div>
  );
}

/** รายการที่คนแก้จากผล AI ของรูปนี้ */
export function ReadEdits({ changes }: { changes: ReadChange[] }) {
  const t = useT();
  if (!changes.length) return <p className="text-[11px] text-slate-400">{t("ยังไม่ได้แก้จากผล AI", "No edits from the AI result yet")}</p>;
  return (
    <ul className="space-y-0.5 text-[11px] text-slate-600">
      {changes.slice(0, 20).map((c, i) => {
        const L = READ_CHANGE_LABEL[c.kind];
        return (
          <li key={i} className="flex gap-1">
            <span className="text-violet-500">•</span>
            <span>{t(L.th, L.en)}{c.zone != null ? ` #${c.zone + 1}` : ""}{c.from || c.to ? <span className="text-slate-400"> {c.from ?? "—"} → {c.to ?? "—"}</span> : null}</span>
          </li>
        );
      })}
      {changes.length > 20 && <li className="text-slate-400">+{changes.length - 20}</li>}
    </ul>
  );
}

/** รูป + กล่อง (ไว้ดูคู่กันในหน้าเทียบ) */
function BoxPreview({ r2, result, title }: { r2: string | null; result: RefAiResult | null; title: string }) {
  const t = useT();
  return (
    <div className="min-w-0">
      <div className="mb-1 truncate text-xs font-medium text-slate-700">{title}</div>
      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
        {r2 && <img src={img(r2)} alt="" className="block w-full" />}
        {result?.zones.map((z, i) => (
          <div key={i} className="absolute border-2" style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%`, borderColor: zoneInfo(z.t).color }}>
            <span className="absolute left-0 top-0 max-w-full truncate px-0.5 text-[9px] text-white" style={{ background: zoneInfo(z.t).color }}>{t(zoneInfo(z.t).th, zoneInfo(z.t).en)}</span>
          </div>
        ))}
      </div>
      {result && (
        <div className="mt-1 space-y-0.5 text-[11px] text-slate-500">
          <div className="flex gap-0.5">{result.palette.map((c, i) => <span key={i} className="h-3 w-3 rounded-sm border border-slate-200" style={{ background: c.hex }} />)}</div>
          <div>{t("กล่อง", "Boxes")} {result.zones.length} · {t("ฟอนต์", "Fonts")} {result.fonts.map((f) => f.name).join(", ") || "—"}</div>
        </div>
      )}
    </div>
  );
}

type CompareModel = { id: string; est_thb?: number };

export function CompareModal({ open, onClose, ref_, reads, dirty, onApplied, initialPick = null }: {
  open: boolean; onClose: () => void; ref_: StudioRef; reads: StudioRead[]; dirty: boolean;
  onApplied: (r: StudioRef, reload: boolean) => void;
  /** รอบ 14: เปิดมาพร้อมผลนี้ (ผลที่วางจาก ChatGPT) — คนที่ไม่ใช่ผู้ดูแลก็เทียบ/เลือกผลได้ แต่อ่านด้วยรุ่นอื่นไม่ได้ */
  initialPick?: StudioRead | null;
}) {
  const t = useT();
  const toast = useToast();
  const [models, setModels] = useState<CompareModel[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<StudioRead | null>(initialPick);

  useEffect(() => {
    if (!open) return;
    setPick(initialPick);
    void (async () => {
      try {
        const res = await apiFetch(`/api/studio/references/${ref_.id}/read`);
        const j = await res.json();
        if (!res.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Could not load"));
        const list = (j.data.compare_models ?? []) as CompareModel[];
        setModels(list); setCurrent(j.data.current_model ?? null);
        setModel((m) => m || list.find((x) => x.id !== j.data.current_model)?.id || list[0]?.id || "");
      } catch (e) { toast.error((e as Error).message); setModels([]); }
    })();
  }, [open, ref_.id, toast, initialPick]);

  const others = [...(initialPick && !reads.some((r) => r.id === initialPick.id) ? [initialPick] : []), ...reads.filter((r) => !r.chosen)];
  const chosen = reads.find((r) => r.chosen) ?? null;
  const shown = pick ?? others[0] ?? null;

  async function runCompare() {
    if (!model) return;
    setBusy(true);
    try {
      const j = await studioWrite<{ data: StudioRead }>(`/api/studio/references/${ref_.id}/read`, "POST", { compare: model });
      setPick(j.data);
      onApplied(ref_, true);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  async function use(r: StudioRead) {
    const prev = { readId: chosen?.id ?? null, result: ref_.ai_result, edited: !!ref_.ai_edited_at };
    setBusy(true);
    try {
      const j = await studioWrite<{ data: StudioRef }>(`/api/studio/references/${ref_.id}/reads`, "PATCH", { read_id: r.id });
      onApplied(j.data, true);
      onClose();
      toast.undo(t(`ใช้ผลของ ${r.model ?? "AI"} แล้ว`, `Now using ${r.model ? readModelLabel(r.model) : "AI"}'s result`), async () => {
        const back = prev.readId
          ? await studioWrite<{ data: StudioRef }>(`/api/studio/references/${ref_.id}/reads`, "PATCH", { read_id: prev.readId, ai_result: prev.result, edited: prev.edited })
          : await studioWrite<{ data: StudioRef }>(`/api/studio/references/${ref_.id}`, "PATCH", { ai_result: prev.result });
        onApplied(back.data, true);
      }, { label: t("ย้อนผลเดิม", "Restore previous") });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <ERPModal open={open} onClose={onClose} size="xl" title={initialPick ? t("เทียบผลอ่านก่อนใช้", "Compare readings before using") : t("เทียบโมเดล AI อ่านรูป", "Compare AI reading models")}
      description={t("อ่านรูปเดิมด้วยรุ่นอื่น แล้วดูกล่องคู่กัน — ผลใหม่ไม่ทับผลที่ใช้อยู่จนกว่าจะกด \"ใช้ผลนี้\"", "Read the same image with another model and compare boxes side by side — the new result won't replace the current one until you press \"Use this\"")}>
      {models === null ? <LoadingState rows={2} /> : !models.length && !others.length ? (
        <EmptyState icon={<Icon name="lock" />} title={t("เฉพาะผู้ดูแลสตูดิโอ / ศูนย์ AI", "Studio managers / AI center only")} />
      ) : (
        <div className="space-y-3">
          {models.length > 0 && <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[220px] flex-1">
              <div className="mb-1 text-xs text-slate-500">{t("อ่านด้วยรุ่น", "Read with model")}</div>
              <ERPSelect value={model} onChange={(e) => setModel(e.target.value)}
                options={models.map((m) => ({ value: m.id, label: `${m.id}${m.id === current ? t(" (ใช้อยู่)", " (current)") : ""}${m.est_thb != null ? ` · ~฿${m.est_thb.toFixed(2)}` : ""}` }))} />
            </div>
            <button type="button" onClick={() => void runCompare()} disabled={busy || !model}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-60">
              <Icon name="sparkles" /> {busy ? t("กำลังอ่าน…", "Reading…") : t("อ่านเทียบ", "Read to compare")}
            </button>
          </div>}
          {others.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {others.map((r) => <button key={r.id} type="button" onClick={() => setPick(r)} className={chipCls(shown?.id === r.id)}>{r.model ? readModelLabel(r.model) : "—"} · {new Date(r.created_at).toLocaleDateString(tr("th-TH", "en-GB"), { day: "numeric", month: "short" })}</button>)}
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <BoxPreview r2={ref_.r2_key} result={ref_.ai_result} title={t(`ที่ใช้อยู่ · ${ref_.ai_model ?? "—"}${ref_.ai_edited_at ? " (คนแก้แล้ว)" : ""}`, `Current · ${ref_.ai_model ?? "—"}${ref_.ai_edited_at ? " (edited)" : ""}`)} />
            {shown ? (
              <div>
                <BoxPreview r2={ref_.r2_key} result={shown.result} title={t(`ผลเทียบ · ${shown.model ?? "—"}`, `Compared · ${shown.model ? readModelLabel(shown.model) : "—"}`)} />
                {dirty && <p className="mt-1 text-[11px] text-amber-600">{t("บันทึกที่แก้ในแผงก่อน ถึงจะเลือกผลนี้ได้", "Save your panel edits first before using this result")}</p>}
                <button type="button" onClick={() => void use(shown)} disabled={busy || dirty}
                  className="mt-2 w-full rounded-lg border border-violet-300 bg-violet-50 py-2 text-sm font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50">
                  {t("ใช้ผลนี้", "Use this")}
                </button>
              </div>
            ) : (
              <div className="grid place-items-center rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-400">{t("เลือกรุ่นแล้วกด \"อ่านเทียบ\"", "Pick a model and press \"Read to compare\"")}</div>
            )}
          </div>
        </div>
      )}
    </ERPModal>
  );
}

type Stats = { refs: number; edited: number; summary: { kind: ReadChangeKind; refs: number; times: number }[]; models: { model: string; reads: number; chosen: number; avg_thb?: number }[] };

export function ReadStatsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch("/api/studio/read-stats");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Could not load"));
      setData(j.data as Stats);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { if (open) void load(); }, [open, load]);
  const max = Math.max(1, ...(data?.summary.map((s) => s.refs) ?? [1]));

  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={t("สรุป: คนแก้ผล AI อ่านรูปตรงไหนบ่อยสุด", "Summary: what people fix most in AI readings")}
      description={t("ไว้ตัดสินว่าควรเปลี่ยนรุ่น AI หรือปรับคำสั่ง · นับเฉพาะการแก้หลังเริ่มจด (5 ธ.ค. 2026)", "Helps decide whether to switch models or tweak the prompt · counts edits since tracking began (5 Dec 2026)")}>
      {error ? <ErrorState title={t("โหลดสรุปไม่ได้", "Could not load summary")} hint={error} onRetry={() => void load()} />
        : !data ? <LoadingState rows={3} /> : (
          <div className="space-y-4 text-sm">
            <p className="text-slate-600">{t(`รูปที่ AI อ่านแล้ว ${data.refs} รูป · คนแก้ ${data.edited} รูป`, `${data.refs} images read by AI · ${data.edited} edited by people`)}</p>
            {!data.summary.length ? <EmptyState icon={<Icon name="chart" />} title={t("ยังไม่มีการแก้ให้สรุป", "No edits to summarize yet")} /> : (
              <div className="space-y-1.5">
                {data.summary.map((s) => (
                  <div key={s.kind} className="grid grid-cols-[120px_minmax(0,1fr)_70px] items-center gap-2 text-xs">
                    <span className="truncate text-slate-700">{t(READ_CHANGE_LABEL[s.kind].th, READ_CHANGE_LABEL[s.kind].en)}</span>
                    <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-violet-500" style={{ width: `${(s.refs / max) * 100}%` }} /></div>
                    <span className="text-right text-slate-500">{t(`${s.refs} รูป`, `${s.refs} imgs`)} · {s.times}×</span>
                  </div>
                ))}
              </div>
            )}
            {data.models.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-slate-700">{t("แต่ละรุ่น", "By model")}</div>
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-slate-400"><th className="py-1">{t("รุ่น", "Model")}</th><th>{t("อ่าน", "Reads")}</th><th>{t("ถูกเลือกใช้", "Chosen")}</th>{data.models.some((m) => m.avg_thb != null) && <th>{t("เฉลี่ย/ครั้ง", "Avg/read")}</th>}</tr></thead>
                  <tbody>
                    {data.models.map((m) => (
                      <tr key={m.model} className="border-t border-slate-100"><td className="py-1 font-mono">{readModelLabel(m.model)}</td><td>{m.reads}</td><td>{m.chosen}</td>{m.avg_thb != null && <td>฿{m.avg_thb.toFixed(2)}</td>}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
    </ERPModal>
  );
}
