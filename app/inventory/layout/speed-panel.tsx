"use client";
/**
 * แผง "ความเร็วขาย" บนผังคลัง 3D (ตัวแนะนำการเก็บ · เจ้าของเลือก 2026-12-16 ข้อ 3.1-3.4)
 *   ระบายสีช่องตามความเร็ว · สรุปทั้งตึก · ควรย้าย (สร้างงานย้ายลงเช็กลิสต์กลางต่อชั้น) · เกณฑ์ปรับได้ (หัวหน้า)
 *   กติกา = lib/warehouse-slotting · ยอดหยิบ = /api/inventory/stock-speed (ไม่มีเงิน)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { RecordChecklist } from "@/components/record-tasks";
import { apiFetch } from "@/lib/api";
import { absoluteUrl } from "@/lib/app-url";
import { layoutBinHref, type WhBinItem, type WhBox, type WhBuilding, type WhLayoutTree } from "@/lib/warehouse-layout";
import {
  binContents, cleanSpeedSettings, DEFAULT_SPEED_SETTINGS, moveTaskTitle, picksOf, placeReasonLabel, slotBins, speedLabel, speedSummary, speedTier, suggestMoves,
  SPEED_COLOR, SPEED_DAYS, SPEED_TIERS, WH_MOVE_CHECK, type MoveSuggestion, type SkuPicks, type SpeedSettings, type SpeedTier,
} from "@/lib/warehouse-slotting";

const TINT_KEY = "wh3d_speed_tint";

export type Slotting = ReturnType<typeof useSlotting>;
/** ยอดหยิบ + ช่องทั้งตึก + คำแนะนำ — โหลดยอดเมื่อ active (แผงเปิด / ระบายสีอยู่) */
export function useSlotting(o: { tree: WhLayoutTree | null; building: WhBuilding | null; floorId: string | null; binItems: WhBinItem[]; boxes: WhBox[]; open: boolean }) {
  const [tintOn, setTintOnState] = useState(false);
  useEffect(() => { try { setTintOnState(window.localStorage.getItem(TINT_KEY) === "1"); } catch { /* ไม่เป็นไร */ } }, []);
  const setTintOn = (v: boolean) => { setTintOnState(v); try { window.localStorage.setItem(TINT_KEY, v ? "1" : "0"); } catch { /* ไม่เป็นไร */ } };
  const contents = useMemo(() => binContents(o.binItems, o.boxes), [o.binItems, o.boxes]);
  const ids = useMemo(() => [...new Set([...contents.values()].flat().map((s) => s.sku_id).filter((x): x is string => !!x))].sort(), [contents]);
  const idKey = ids.join(",");
  const [picks, setPicks] = useState<Record<string, SkuPicks> | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [settings, setSettings] = useState<SpeedSettings>(DEFAULT_SPEED_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = o.open || tintOn;
  const reload = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/stock-speed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "picks", ids: idKey ? idKey.split(",") : [] }) });
      const j = (await res.json()) as { picks?: Record<string, SkuPicks>; settings?: SpeedSettings; error?: string | null };
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      setPicks(j.picks ?? {}); setSettings(cleanSpeedSettings(j.settings)); setLoadedKey(idKey);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [idKey]);
  useEffect(() => { if (active && loadedKey !== idKey && !loading) void reload(); }, [active, idKey, loadedKey, loading, reload]);
  const tierOf = useCallback((id: string): SpeedTier | null => (picks ? speedTier(picks[id], settings) : null), [picks, settings]);
  const bins = useMemo(() => (o.tree && o.building ? slotBins(o.tree, o.building, contents, tierOf) : []), [o.tree, o.building, contents, tierOf]);
  const summary = useMemo(() => speedSummary(bins), [bins]);
  const moves = useMemo(() => (picks ? suggestMoves(bins) : []), [bins, picks]);
  const tint = useMemo(() => {
    if (!tintOn || !picks || !o.floorId) return null;
    const out: Record<string, string> = {};
    for (const b of bins) if (b.floorId === o.floorId && b.tier) out[b.key] = SPEED_COLOR[b.tier];
    return { bins: out };
  }, [tintOn, picks, bins, o.floorId]);
  return { tintOn, setTintOn, picks, settings, setSettings, loading, error, reload, ids, contents, bins, summary, moves, tint, tierOf };
}

export function SpeedCard({ s, floorId, canEditLayout, onGoto }: { s: Slotting; floorId: string; canEditLayout: boolean; onGoto: (code: string) => void }) {
  const t = useT();
  const toast = useToast();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [listKey, setListKey] = useState(0);
  const [draft, setDraft] = useState<SpeedSettings | null>(null);
  const { summary, moves } = s;

  const createTasks = async (list: MoveSuggestion[]) => {
    if (!list.length) return;
    setBusy(true);
    const made: string[] = [];
    try {
      for (const m of list) {
        const links = [m.from, m.to].filter(Boolean).map((b) => ({ url: absoluteUrl(layoutBinHref(b!.code)) ?? "", label: b!.code })).filter((l) => l.url);
        const res = await apiFetch("/api/record-tasks", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ module_key: WH_MOVE_CHECK.moduleKey, record_type: WH_MOVE_CHECK.recordType, record_id: m.from.floorId, title: moveTaskTitle(t, m), links }) });
        const j = (await res.json().catch(() => ({}))) as { data?: { id?: string }; id?: string; error?: string | null };
        if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
        const id = j.data?.id ?? j.id; if (id) made.push(id);
      }
      setPicked(new Set()); setListKey((k) => k + 1);
      toast.undo(t(`สร้างงานย้าย ${made.length} งานแล้ว (อยู่ในเช็กลิสต์ของชั้นนั้น)`, `Created ${made.length} move job(s) in that floor's checklist`), async () => {
        await Promise.all(made.map((id) => apiFetch(`/api/record-tasks/${id}`, { method: "DELETE" })));
        setListKey((k) => k + 1);
      });
    } catch (e) {
      toast.error(t(`สร้างงานย้ายไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`, `Could not create move jobs: ${e instanceof Error ? e.message : String(e)}`));
      if (made.length) setListKey((k) => k + 1);
    } finally { setBusy(false); }
  };

  const saveSettings = async () => {
    if (!draft) return;
    const before = s.settings;
    const next = cleanSpeedSettings(draft);
    const send = async (v: SpeedSettings) => {
      const res = await apiFetch("/api/inventory/stock-speed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save_settings", settings: v }) });
      const j = (await res.json().catch(() => ({}))) as { settings?: SpeedSettings; error?: string | null };
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      s.setSettings(cleanSpeedSettings(j.settings));
    };
    try {
      await send(next); setDraft(null);
      toast.undo(t("บันทึกเกณฑ์ความเร็วแล้ว", "Speed thresholds saved"), () => send(before));
    } catch (e) { toast.error(t(`บันทึกไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`, `Save failed: ${e instanceof Error ? e.message : String(e)}`)); }
  };

  const skuRows = useMemo(() => {
    const seen = new Map<string, { code: string; name: string; tier: SpeedTier; picks: SkuPicks | null }>();
    for (const b of s.bins) for (const k of b.skus) if (k.sku_id && !seen.has(k.sku_id) && s.picks) {
      const p = s.picks[k.sku_id] ?? null;
      seen.set(k.sku_id, { code: k.code, name: k.name, tier: speedTier(p, s.settings), picks: p });
    }
    return [...seen.values()].sort((a, b) => picksOf(b.picks) - picksOf(a.picks));
  }, [s.bins, s.picks, s.settings]);

  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
        <input type="checkbox" checked={s.tintOn} onChange={(e) => s.setTintOn(e.target.checked)} />
        <span className="flex-1 font-medium text-slate-800">{t("ระบายสีช่องตามความเร็วขาย", "Colour bins by sales speed")}</span>
        <button type="button" onClick={() => void s.reload()} disabled={s.loading} title={t("โหลดยอดล่าสุด", "Reload")} aria-label={t("โหลดยอดล่าสุด", "Reload")}
          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40"><Icon name="refresh" className={s.loading ? "animate-spin" : ""} /></button>
      </label>
      <div className="grid grid-cols-4 gap-1">
        {SPEED_TIERS.map((k) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-center">
            <div className="flex items-center justify-center gap-1 text-[11px] text-slate-500"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SPEED_COLOR[k] }} />{speedLabel(t, k)}</div>
            <div className="text-base font-semibold text-slate-800">{s.picks ? summary.by[k] : "–"}</div>
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-slate-500">
        {t(`ช่องในตึกนี้ ${summary.bins} ช่อง · มีของ ${summary.filled} ช่อง · รู้ความเร็ว ${summary.known} ช่อง (นับตามช่อง)`, `${summary.bins} bins in this building · ${summary.filled} with goods · ${summary.known} with known speed (count by bin)`)}
        <br />{t(`ความเร็ว = หยิบกี่ครั้งใน ${SPEED_DAYS} วัน (บรรทัดขายบนร้าน + ครั้งที่เบิก) · ขายดี ≥ ${s.settings.fast} · ปานกลาง ≥ ${s.settings.mid} · ช้า ≥ 1 · ไม่ขยับ = 0`,
          `Speed = picks in ${SPEED_DAYS} days (shop sales lines + withdrawals) · fast ≥ ${s.settings.fast} · medium ≥ ${s.settings.mid} · slow ≥ 1 · not moving = 0`)}
      </p>
      {s.error && <p className="rounded-lg bg-red-50 px-2 py-1.5 text-xs text-red-700">{s.error} <button type="button" className="underline" onClick={() => void s.reload()}>{t("ลองใหม่", "Retry")}</button></p>}
      {!s.loading && summary.filled === 0 && (
        <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800">{t("ยังไม่มีของในช่องของตึกนี้ — วางของหรือกล่องลงช่องชั้นวาง/ตู้ก่อน แล้วสีและคำแนะนำจะขึ้นเอง", "No goods placed in this building's bins yet — put items or boxes into bins and the colours and suggestions will appear")}</p>
      )}

      {/* 3.3 ควรย้าย */}
      {s.picks && summary.filled > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-1.5">
            <span className="flex-1 font-medium text-slate-800">{t("ควรย้าย", "Suggested moves")} <span className="font-normal text-slate-400">{moves.length}</span></span>
            <button type="button" disabled={busy || !picked.size} onClick={() => void createTasks(moves.filter((m) => picked.has(m.id)))}
              className="h-7 rounded-md bg-blue-600 px-2 text-xs font-medium text-white disabled:opacity-40">{t(`สร้างงานย้าย (${picked.size})`, `Create move jobs (${picked.size})`)}</button>
          </div>
          {moves.length === 0 ? <p className="px-2.5 py-2 text-xs text-slate-500">{t("ตอนนี้ของอยู่ในที่เหมาะแล้ว ไม่มีอะไรต้องย้าย", "Everything is in a sensible spot — nothing to move")}</p> : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {moves.map((m) => (
                <li key={m.id} className="flex gap-2 px-2.5 py-1.5">
                  <input type="checkbox" className="mt-1" checked={picked.has(m.id)} aria-label={t("เลือก", "Select")}
                    onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-xs">
                      <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: SPEED_COLOR[m.tier] }} />
                      <span className="truncate font-medium text-slate-800">{m.from.skus.map((k) => k.code).join(", ")}</span>
                      <span className="shrink-0 text-slate-400">· {speedLabel(t, m.tier)}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
                      <button type="button" className="rounded bg-slate-100 px-1 hover:bg-slate-200" onClick={() => onGoto(m.from.code)}>{m.from.code}</button>
                      <Icon name="arrow-right" />
                      {m.to ? <button type="button" className="rounded bg-emerald-50 px-1 text-emerald-800 hover:bg-emerald-100" onClick={() => onGoto(m.to!.code)}>{m.to.code}</button>
                        : <span className="text-slate-400">{m.kind === "closer" ? t("ยังไม่มีช่องว่างที่ดีกว่า", "No better empty bin yet") : t("ยังไม่มีช่องว่างที่ไกลกว่า", "No farther empty bin yet")}</span>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {m.kind === "closer"
                        ? t("ขายดีแต่ ", "Fast but ") + (m.from.place.reasons.filter((r) => r !== "fast_zone").map((r) => placeReasonLabel(t, r)).join(" · ") || t("ที่ยังไม่ดีพอ", "spot could be better"))
                        : t("ไม่ขยับแต่อยู่ที่ดี (ใกล้ทางเข้า/ระดับมือ) — เก็บที่นี้ไว้ให้ของขายดี", "Not moving but in a prime spot (near the entrance, hand height) — keep it for fast items")}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* งานย้ายของชั้นนี้ (เช็กลิสต์กลาง) */}
      <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
        <RecordChecklist key={`${floorId}:${listKey}`} moduleKey={WH_MOVE_CHECK.moduleKey} recordType={WH_MOVE_CHECK.recordType} recordId={floorId} canEdit
          label={t("งานย้ายของชั้นนี้", "Move jobs on this floor")} emptyText={t("ยังไม่มีงานย้าย", "No move jobs yet")} placeholder={t("＋ เพิ่มงานย้ายเอง… (Enter)", "＋ Add a move job… (Enter)")} />
      </div>

      {/* 3.1 ป้ายความเร็วต่อสินค้า */}
      {s.picks && skuRows.length > 0 && (
        <details className="rounded-lg border border-slate-200 bg-white">
          <summary className="cursor-pointer px-2.5 py-1.5 font-medium text-slate-800">{t(`สินค้าในช่องของตึกนี้ (${skuRows.length})`, `Products in this building's bins (${skuRows.length})`)}</summary>
          <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
            {skuRows.map((r) => (
              <li key={r.code} className="flex items-center gap-2 px-2.5 py-1 text-xs">
                <span className="rounded px-1.5 py-0.5 text-[10px] font-medium text-white" style={{ background: SPEED_COLOR[r.tier] }}>{speedLabel(t, r.tier)}</span>
                <span className="min-w-0 flex-1 truncate"><span className="font-medium text-slate-800">{r.code}</span> <span className="text-slate-500">{r.name}</span></span>
                <span className="shrink-0 text-slate-400">{t(`ขาย ${r.picks?.sale_lines ?? 0} · เบิก ${r.picks?.use_moves ?? 0}`, `sold ${r.picks?.sale_lines ?? 0} · used ${r.picks?.use_moves ?? 0}`)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* เกณฑ์ (หัวหน้า) */}
      <details className="rounded-lg border border-slate-200 bg-white" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !draft) setDraft(s.settings); }}>
        <summary className="cursor-pointer px-2.5 py-1.5 font-medium text-slate-800">{t("เกณฑ์ความเร็ว", "Speed thresholds")}</summary>
        <div className="space-y-1.5 px-2.5 pb-2">
          {(["fast", "mid"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 text-xs text-slate-600">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SPEED_COLOR[k] }} />
              <span className="flex-1">{k === "fast" ? t(`ขายดี = หยิบอย่างน้อย (ครั้ง/${SPEED_DAYS} วัน)`, `Fast = at least (picks/${SPEED_DAYS} days)`) : t(`ปานกลาง = หยิบอย่างน้อย (ครั้ง/${SPEED_DAYS} วัน)`, `Medium = at least (picks/${SPEED_DAYS} days)`)}</span>
              <input type="number" min={1} disabled={!canEditLayout} value={(draft ?? s.settings)[k]} onChange={(e) => setDraft({ ...(draft ?? s.settings), [k]: Number(e.target.value) })}
                className="h-8 w-20 rounded-lg border border-slate-200 px-2 text-right disabled:bg-slate-50" />
            </label>
          ))}
          {canEditLayout ? (
            <button type="button" disabled={!draft || (draft.fast === s.settings.fast && draft.mid === s.settings.mid)} onClick={() => void saveSettings()}
              className="h-8 w-full rounded-lg bg-slate-800 text-xs font-medium text-white disabled:opacity-40">{t("บันทึกเกณฑ์ (ใช้ทั้งบริษัท)", "Save thresholds (company-wide)")}</button>
          ) : <p className="text-[11px] text-slate-400">{t("เฉพาะคนที่จัดผังได้เป็นคนปรับเกณฑ์", "Only people who can edit the layout can change these")}</p>}
        </div>
      </details>
    </div>
  );
}
