"use client";

/**
 * คลัง 3D โหมดดูของ × "รอบนับชั้น" (เจ้าของเลือก 2026-12-16 · แบบ B + ข้อเสนอ 1-5)
 *   useFloorCount     โหลดรอบนับชั้น (/api/inventory/count/floor · ทุก 1 นาที + ตอนกลับมาที่แท็บ)
 *   FloorCountButton  ปุ่มในแถบ "นับสต๊อกชั้นนี้": เปิดรอบนับชั้นนี้ / รอบ FC-xx · 39% / นับชั้นครบแล้ว
 *   FloorCountModal   ป๊อป: ก่อนเปิด (แยกโซน · แบ่งคนนับ · เตือนชั้นวางที่ยังไม่ตั้งโซน/มีคนนับอยู่)
 *                     กำลังนับ (ความคืบหน้า · คนนับ · ของที่ขยับหลังนับ · นับต่อ · พิมพ์ทั้งชั้น · ยกเลิก+ย้อน)
 *                     นับครบ (ผลต่าง · ปรับยอดของชั้นนี้ = แบบ B · โซนมีช่องชั้นอื่นค้าง = พิมพ์ยืนยัน) · ประวัติรอบของชั้น
 *   ของกลางที่ใช้: ERPModal · ConfirmDialog · toast.undo · UserPicker · codeRange · countBinHref · /api/inventory/count/round (apply + floor_id)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { UserPicker } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import { countBinHref } from "@/lib/warehouse-layout";
import { codeRange } from "@/lib/stock-count-parts";
import { splitAssignments, type FloorAssignment } from "@/lib/floor-count";
import { TYPED_CONFIRM_WORD } from "@/lib/stock-count-round";
import type { RackCountApi } from "./rack-count-pop";

type SetupHolder = { id: string; code: string; warehouse_id: string | null; bins: string[] };
type Person = { by: string | null; by_name: string | null; codes: string[]; total: number; done: number; next: string | null; last_at: string | null; last_by: string | null };
type Link = { count_id: string; count_no: string | null; warehouse_id: string; status: string; applied_at: string | null; zone_code: string; zone_name: string | null; bins_here: number; bins_elsewhere: number };
type Active = {
  id: string; round_no: string | null; status: string; started_at: string; started_by: string | null; started_by_name: string | null; done_at: string | null;
  assignments: FloorAssignment[]; links: Link[]; skus_counted: number; skus_diff: number;
  progress: { bins_total: number; bins_counted: number; bins_skipped: number; remaining: string[]; complete: boolean; holders_total: number; holders_done: number; pct: number; people: Person[] };
  moved: { product_id: string; sku: string; moves: number; qty: number; last_at: string; codes: string[] }[];
};
type Hist = { id: string; round_no: string | null; status: string; started_at: string; started_by_name: string | null; done_at: string | null; applied_at: string | null; applied_by: string | null; cancelled_at: string | null; cancel_reason: string | null };
type Data = {
  active: Active | null; history: Hist[]; can: { adjust: boolean; approve: boolean };
  setup: { holders: number; bins: number; zones: { warehouse_id: string; code: string; name: string | null; holders: number; bins: number }[]; no_zone: string[]; list: SetupHolder[]; layout_href: string };
};

export function useFloorCount(floorId: string | null, enabled: boolean) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!floorId) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/inventory/count/floor?floor=${encodeURIComponent(floorId)}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "load failed");
      setData(j as Data); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : "load failed"); }
    finally { setLoading(false); }
  }, [floorId]);
  useEffect(() => { setData(null); if (enabled && floorId) void reload(); }, [enabled, floorId, reload]);
  useEffect(() => {
    if (!enabled || !floorId) return;
    const tm = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 60_000);
    const onVis = () => { if (document.visibilityState === "visible") void reload(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(tm); document.removeEventListener("visibilitychange", onVis); };
  }, [enabled, floorId, reload]);
  return { data, loading, error, reload, active: data?.active ?? null };
}
export type FloorCountApi = ReturnType<typeof useFloorCount>;

const fmtAt = (at: string | null | undefined, lang: string) =>
  at ? new Date(at).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "";
const agoMin = (at: string) => Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
const short = (s: string | null | undefined) => (s ?? "").split("@")[0];

/** ปุ่มในแถบ "นับสต๊อกชั้นนี้" */
export function FloorCountButton({ api, onOpen }: { api: FloorCountApi; onOpen: () => void }) {
  const t = useT(); const { lang } = useLang();
  const a = api.active;
  if (!api.data && !api.error) return null;
  const base = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium";
  if (!a) return (
    <button type="button" onClick={onOpen} className={`${base} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}>
      <Icon name="clipboard-check" />{t("เปิดรอบนับชั้นนี้", "Start floor count")}
    </button>
  );
  if (a.progress.complete) return (
    <button type="button" onClick={onOpen} className={`${base} border-green-300 bg-green-50 text-green-800 hover:bg-green-100`}>
      <Icon name="check" />{t(`นับชั้นครบ ${fmtAt(a.done_at, lang)} · รอปรับยอด`, `Floor counted ${fmtAt(a.done_at, lang)} · to adjust`)}
    </button>
  );
  return (
    <button type="button" onClick={onOpen} className={`${base} border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100`}>
      <Icon name="clipboard-check" />{t(`รอบนับชั้น ${a.round_no ?? ""} · ${a.progress.pct}%`, `Floor count ${a.round_no ?? ""} · ${a.progress.pct}%`)}
    </button>
  );
}

export function FloorCountModal({ open, onClose, api, racks, floorId, where, myEmail }: {
  open: boolean; onClose: () => void; api: FloorCountApi; racks: RackCountApi; floorId: string;
  /** "ตึก NCM ชั้น 2F" */ where: string; myEmail: string | null;
}) {
  const t = useT(); const { lang } = useLang(); const toast = useToast(); const router = useRouter();
  const [counters, setCounters] = useState<{ by: string | null; by_name: string | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [overlapAsk, setOverlapAsk] = useState<string | null>(null);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [applyOpen, setApplyOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [showHist, setShowHist] = useState(false);
  useEffect(() => { if (open) { setErr(null); setApplyOpen(false); setTyped(""); setShowHist(false); } }, [open]);

  const d = api.data;
  const a = api.active;
  const list = useMemo(() => d?.setup.list ?? [], [d]);
  const codeOf = useMemo(() => new Map(list.map((h) => [h.id, h.code])), [list]);
  const zoned = list.filter((h) => h.warehouse_id);
  const preview = useMemo(() => splitAssignments(zoned.map((h) => h.id), counters), [zoned.map((h) => h.id).join(","), counters]); // eslint-disable-line react-hooks/exhaustive-deps
  const busyRacks = racks.list.filter((r) => r.busy);
  const printHref = `/inventory/layout/rack-labels?mode=count&ids=${zoned.map((h) => h.id).join(",")}`;

  const post = async (url: string, body: Record<string, unknown>) => {
    const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    return { res, j };
  };
  const goBin = (code: string) => {
    const h = list.find((x) => x.bins.some((b) => b.toUpperCase() === code.toUpperCase()));
    const link = a?.links.find((l) => l.warehouse_id === h?.warehouse_id);
    onClose(); router.push(countBinHref(code, link?.count_id ?? null, h?.warehouse_id ?? null));
  };

  const openRound = async (allowOverlap: boolean) => {
    setBusy(true); setErr(null);
    try {
      const { res, j } = await post("/api/inventory/count/floor", { action: "open", floor_id: floorId, counters, allow_overlap: allowOverlap });
      if (res.status === 409 && Array.isArray(j.overlaps)) {
        const names = [...new Set((j.overlaps as { code: string; by: string | null }[]).map((o) => `${o.code}${o.by ? ` (${short(o.by)})` : ""}`))].slice(0, 6).join(", ");
        setOverlapAsk(t(`มีชั้นวางที่อยู่ในส่วนนับของคนอื่นอยู่แล้ว: ${names} — เปิดรอบชั้นแล้วนับร่วมกันไหม?`, `Some racks are already booked: ${names}. Open the floor round and count together?`));
        return;
      }
      if (!res.ok || j.error) throw new Error(j.error || t("เปิดรอบไม่สำเร็จ", "Couldn't open the round"));
      toast.success(t(`เปิดรอบนับชั้น ${j.round?.round_no ?? ""} แล้ว`, `Floor count ${j.round?.round_no ?? ""} opened`));
      void api.reload(); void racks.reload();
      if (j.go?.code) { onClose(); router.push(countBinHref(j.go.code, j.go.count_id, j.go.warehouse_id)); }
    } catch (e) { setErr(e instanceof Error ? e.message : t("เปิดรอบไม่สำเร็จ", "Couldn't open the round")); }
    finally { setBusy(false); }
  };

  const setCancelled = async (id: string, cancel: boolean) => {
    const { res, j } = await post("/api/inventory/count/floor", { action: cancel ? "cancel" : "restore", id });
    if (!res.ok || j.error) { toast.error(j.error || t("ทำไม่สำเร็จ", "Failed")); return false; }
    void api.reload(); void racks.reload();
    return true;
  };
  const cancelRound = async () => {
    if (!a) return;
    setBusy(true);
    try {
      if (await setCancelled(a.id, true)) toast.undo(t(`ยกเลิกรอบนับชั้น ${a.round_no ?? ""} แล้ว (ผลที่นับไว้ไม่หาย)`, `Floor count ${a.round_no ?? ""} cancelled (counts kept)`), async () => {
        if (await setCancelled(a.id, false)) toast.success(t("ย้อนแล้ว — รอบนับชั้นกลับมา", "Undone, floor round restored"));
      });
    } finally { setBusy(false); }
  };

  const risky = !!a && a.links.some((l) => l.status === "counting" && l.bins_elsewhere > 0);
  const applyFloor = async () => {
    if (!a) return;
    setBusy(true); setErr(null);
    try {
      for (const l of a.links.filter((x) => x.status === "counting")) {
        const { res, j } = await post("/api/inventory/count/round", { action: "apply", count_id: l.count_id, floor_id: floorId, confirm: typed.trim() || undefined });
        if (!res.ok || j.error) {
          const why = Array.isArray(j.blockers) && j.blockers.length ? `: ${(j.blockers as string[]).join(" · ")}` : "";
          throw new Error(t(`โซน ${l.zone_code}: ${j.error || "ปรับยอดไม่สำเร็จ"}${why}`, `Zone ${l.zone_code}: ${j.error || "adjust failed"}${why}`));
        }
      }
      const { res, j } = await post("/api/inventory/count/floor", { action: "applied", id: a.id });
      if (!res.ok || j.error) throw new Error(j.error || t("ปิดรอบชั้นไม่สำเร็จ", "Couldn't close the floor round"));
      toast.success(t(`ปรับยอดตามนับชั้น ${a.round_no ?? ""} แล้ว`, `Stock adjusted from floor count ${a.round_no ?? ""}`));
      setApplyOpen(false); setTyped("");
      void api.reload(); void racks.reload();
    } catch (e) { setErr(e instanceof Error ? e.message : t("ปรับยอดไม่สำเร็จ", "Adjust failed")); void api.reload(); }
    finally { setBusy(false); }
  };

  const btn = "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50";
  const primary = "inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
  const row = "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-slate-100 px-2 py-1.5 text-xs last:border-b-0";
  const title = !a ? t("เปิดรอบนับชั้น", "Start a floor count") : a.progress.complete ? t(`รอบนับชั้น ${a.round_no ?? ""} · นับครบ`, `Floor count ${a.round_no ?? ""} · complete`) : t(`รอบนับชั้น ${a.round_no ?? ""}`, `Floor count ${a.round_no ?? ""}`);
  const me = (myEmail ?? "").toLowerCase();
  const mine = a?.progress.people.find((p) => (p.by ?? "").toLowerCase() === me && p.next);
  const nextCode = (() => {
    if (!a) return null;
    const want = mine?.next ? list.find((h) => h.code === mine.next) : null;
    const left = new Set(a.progress.remaining.map((x) => x.toUpperCase()));
    if (want) return want.bins.find((b) => left.has(b.toUpperCase())) ?? null;
    return a.progress.remaining[0] ?? null;
  })();

  return (
    <>
      <ERPModal open={open} onClose={onClose} size="md" defaultExpanded={false} storageKey="wh3d-floor-count" title={title}
        description={[where, d ? t(`${d.setup.holders} ชั้นวาง/ที่เก็บ · ${d.setup.bins} ช่อง`, `${d.setup.holders} racks/storage · ${d.setup.bins} bins`) : ""].filter(Boolean).join(" · ")}>
        {!d ? <p className="text-sm text-slate-500">{api.error ? t("โหลดรอบนับชั้นไม่ได้", "Couldn't load the floor count") : t("กำลังโหลด…", "Loading…")}</p> : (
          <div className="space-y-3">
            {!a ? (
              <>
                <p className="text-xs text-slate-500">{t("ระบบแยกชั้นวางตามโซนสต๊อก แล้วเพิ่มเข้ารอบนับของแต่ละโซนให้เอง (โซนไหนยังไม่มีรอบ = เปิดใหม่)", "Racks are split by stock zone and added to each zone's count round (a new round opens if needed).")}</p>
                <div className="rounded-lg border border-slate-100">
                  {d.setup.zones.map((z) => (
                    <div key={z.warehouse_id} className={row}>
                      <span className="w-28 shrink-0 font-medium text-slate-700">{t("โซน", "Zone")} {z.code}</span>
                      <span className="text-slate-600">{t(`${z.holders} ชั้นวาง · ${z.bins} ช่อง`, `${z.holders} racks · ${z.bins} bins`)}</span>
                      {z.name && <span className="ml-auto text-slate-400">{z.name}</span>}
                    </div>
                  ))}
                  {!d.setup.zones.length && <p className="px-2 py-2 text-xs text-slate-500">{t("ยังไม่มีชั้นวางที่ตั้งโซนสต๊อก", "No rack has a stock zone yet")}</p>}
                </div>
                {d.setup.no_zone.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <Icon name="alert-triangle" /> {t(`ยังไม่ได้ตั้งโซนสต๊อก ${d.setup.no_zone.length} ตัว (${codeRange(d.setup.no_zone)}) — ไม่เข้ารอบนับ · กด "จัดผัง" แล้วเลือกโซนให้ชั้นวางก่อน`,
                      `${d.setup.no_zone.length} without a stock zone (${codeRange(d.setup.no_zone)}) won't be counted. Use "Arrange" to set their zone first.`)}
                  </div>
                )}
                {zoned.length > 0 && (
                  <div className="rounded-lg border border-slate-100 p-2">
                    <div className="mb-1.5 text-xs font-medium text-slate-700">{t("คนนับ (ไม่เลือก = ใครก็ได้ หยิบชั้นวางเอง)", "Counters (none = anyone picks racks)")}</div>
                    {preview.map((p, k) => (
                      <div key={k} className="flex items-center gap-2 py-0.5 text-xs">
                        <span className="w-28 shrink-0 truncate text-slate-700">{p.by_name || short(p.by) || t("ใครก็ได้", "Anyone")}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-500">{codeRange(p.holders.map((id) => codeOf.get(id) ?? ""))} · {p.holders.length} {t("ตัว", "racks")}</span>
                        {(p.by || p.by_name) && <button type="button" onClick={() => setCounters((c) => c.filter((x) => !(x.by === p.by && x.by_name === p.by_name)))} aria-label={t("เอาออก", "Remove")} className="text-slate-400 hover:text-red-600"><Icon name="x" /></button>}
                      </div>
                    ))}
                    {counters.length < Math.min(20, zoned.length) && (
                      <div className="mt-1.5"><UserPicker value={null} placeholder={t("+ เพิ่มคนนับ (แบ่งชั้นวางให้เท่า ๆ กัน)", "+ Add counter (racks split evenly)")}
                        onChange={(u) => { if (u && !counters.some((c) => c.by === (u.email ?? null))) setCounters((c) => [...c, { by: u.email ?? null, by_name: u.name }]); }} /></div>
                    )}
                  </div>
                )}
                {busyRacks.length > 0 && (
                  <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    {t(`มีคนกำลังนับอยู่ ${busyRacks.length} ชั้นวาง (${busyRacks.slice(0, 3).map((r) => `${codeOf.get(r.holder_id) ?? ""} · ${short(r.busy!.by)} ${agoMin(r.busy!.at)} นาทีก่อน`).join(", ")}) — เปิดรอบแล้วนับร่วมกันได้`,
                      `${busyRacks.length} racks are being counted right now. You can open the round and count together.`)}
                  </p>
                )}
                {err && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
                <button type="button" onClick={() => void openRound(false)} disabled={busy || !zoned.length} className={primary}>
                  <Icon name="clipboard-check" />{busy ? t("กำลังเปิด…", "Opening…") : t("เปิดรอบนับชั้นนี้ แล้วเริ่มนับ", "Open the floor round and start")}
                </button>
                {zoned.length > 0 && <a className={btn} href={printHref} target="_blank" rel="noopener"><Icon name="printer" />{t(`พิมพ์ใบนับทั้งชั้น (${zoned.length} ใบ)`, `Print count sheets for the floor (${zoned.length})`)}</a>}
              </>
            ) : (
              <>
                <div className={`rounded-lg border px-3 py-2 text-sm ${a.progress.complete ? "border-green-200 bg-green-50 text-green-800" : "border-blue-200 bg-blue-50 text-blue-800"}`}>
                  <div className="flex items-center justify-between gap-2 font-medium">
                    <span>{a.progress.complete ? t(`นับครบ ${fmtAt(a.done_at, lang)}`, `Complete ${fmtAt(a.done_at, lang)}`) : t(`นับแล้ว ${a.progress.holders_done}/${a.progress.holders_total} ชั้นวาง`, `${a.progress.holders_done}/${a.progress.holders_total} racks counted`)}</span>
                    <span>{a.progress.pct}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/70"><div className="h-full rounded-full bg-green-600" style={{ width: `${a.progress.pct}%` }} /></div>
                  <div className="mt-1 text-xs opacity-90">
                    {t(`${a.progress.bins_counted + a.progress.bins_skipped}/${a.progress.bins_total} ช่อง${a.progress.bins_skipped ? ` (ข้าม ${a.progress.bins_skipped})` : ""} · เปิดโดย ${a.started_by_name || short(a.started_by)} ${fmtAt(a.started_at, lang)}`,
                      `${a.progress.bins_counted + a.progress.bins_skipped}/${a.progress.bins_total} bins${a.progress.bins_skipped ? ` (${a.progress.bins_skipped} skipped)` : ""} · opened by ${a.started_by_name || short(a.started_by)} ${fmtAt(a.started_at, lang)}`)}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-100">
                  {a.progress.people.map((p, k) => (
                    <div key={k} className={row}>
                      <span className="w-24 shrink-0 truncate font-medium text-slate-700">{p.by_name || short(p.by) || t("ใครก็ได้", "Anyone")}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-500">{codeRange(p.codes)}</span>
                      <span className={p.done === p.total ? "text-green-700" : "text-blue-700"}>
                        {p.done === p.total ? t(`ครบ ${p.done}/${p.total}`, `Done ${p.done}/${p.total}`) : t(`${p.done}/${p.total}${p.last_at ? ` · ${agoMin(p.last_at)} นาทีก่อน` : ""}`, `${p.done}/${p.total}${p.last_at ? ` · ${agoMin(p.last_at)} min ago` : ""}`)}
                      </span>
                    </div>
                  ))}
                </div>

                {a.moved.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <div className="mb-0.5 font-medium"><Icon name="alert-triangle" /> {t(`มีของขยับหลังนับไปแล้ว ${a.moved.length} รายการ — ควรนับช่องนั้นซ้ำ`, `${a.moved.length} item(s) moved after being counted — recount those bins`)}</div>
                    {a.moved.slice(0, 5).map((m) => (
                      <div key={m.product_id} className="truncate">{m.sku} · {t(`${m.moves} ครั้ง`, `${m.moves}×`)} · {fmtAt(m.last_at, lang)} · {m.codes.slice(0, 3).join(", ")}</div>
                    ))}
                  </div>
                )}

                {a.progress.complete && (
                  <div className="rounded-lg border border-slate-100 p-2 text-xs">
                    <div className="text-slate-700">{t(`นับแล้ว ${a.skus_counted} SKU · ต่างจากยอดระบบ ${a.skus_diff} SKU`, `${a.skus_counted} SKUs counted · ${a.skus_diff} differ from system`)}</div>
                    {a.links.map((l) => (
                      <div key={l.count_id} className="mt-1 flex flex-wrap items-center gap-x-2 text-slate-500">
                        <span className="font-medium text-slate-700">{t("โซน", "Zone")} {l.zone_code}</span>
                        <span>{l.status === "applied" ? t("ปรับยอดแล้ว", "Adjusted") : l.status === "counting" ? t("รอปรับยอด", "To adjust") : l.status}</span>
                        {l.bins_elsewhere > 0 && <span className="text-amber-700">{t(`โซนนี้มีช่องชั้นอื่นอีก ${l.bins_elsewhere} ช่อง`, `zone has ${l.bins_elsewhere} bins on other floors`)}</span>}
                        <a href={`/inventory/count?count=${l.count_id}`} className="ml-auto text-blue-700 underline">{t("ดูผลต่าง / รอบ", "Diff / round")} {l.count_no ?? ""}</a>
                      </div>
                    ))}
                  </div>
                )}

                {err && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}

                {!a.progress.complete ? (
                  <button type="button" onClick={() => nextCode && goBin(nextCode)} disabled={!nextCode} className={primary}>
                    <Icon name="clipboard-check" />{t(`นับต่อ${mine?.next ? ` (ส่วนของฉัน ${mine.next})` : nextCode ? ` (${nextCode})` : ""}`, `Continue${mine?.next ? ` (my part ${mine.next})` : nextCode ? ` (${nextCode})` : ""}`)}
                  </button>
                ) : d.can.adjust ? (
                  applyOpen ? (
                    <div className="rounded-lg border border-slate-200 p-2">
                      <p className="mb-1 text-xs text-slate-600">{t("ปรับยอดสต๊อกของโซนตามที่นับในชั้นนี้ · ของเสียเข้า WH-SCRAP · ตัวอย่างตัดจ่าย · ปรับกลับได้ที่หน้ารอบนับ (หัวหน้า)",
                        "Adjust each zone's stock to what was counted on this floor (damaged → WH-SCRAP, samples issued out). A supervisor can revert from the round page.")}</p>
                      {risky && <p className="mb-1 text-xs text-amber-700">{t("⚠ บางโซนมีช่องที่ชั้นอื่นยังไม่นับ — ของที่วางชั้นอื่นจะไม่ถูกรวม ยอดอาจลดลงผิด", "⚠ Some zones have uncounted bins on other floors — stock there won't be included and may drop wrongly.")}</p>}
                      {(risky || a.skus_counted > 50) && (
                        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t(`พิมพ์ "${TYPED_CONFIRM_WORD}"`, `Type "${TYPED_CONFIRM_WORD}"`)} className="mb-2 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
                      )}
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setApplyOpen(false)} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
                        <button type="button" onClick={() => void applyFloor()} disabled={busy || ((risky || a.skus_counted > 50) && typed.trim() !== TYPED_CONFIRM_WORD)}
                          className="h-8 rounded-lg bg-green-700 px-3 text-sm text-white hover:bg-green-800 disabled:opacity-50">{busy ? t("กำลังปรับ…", "Adjusting…") : t("ปรับยอดของชั้นนี้", "Adjust this floor")}</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setApplyOpen(true)} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-green-700 px-3 text-sm font-medium text-white hover:bg-green-800">
                      <Icon name="check" />{t("ปรับยอดสต๊อกตามนับชั้นนี้", "Adjust stock from this floor count")}
                    </button>
                  )
                ) : <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t("นับครบแล้ว — แจ้งหัวหน้าแล้ว รอคนที่มีสิทธิ์ปรับสต๊อกกดปรับยอด", "Complete — supervisors were notified; waiting for someone with stock-adjust rights.")}</p>}

                <div className="flex flex-wrap gap-2">
                  <a className={btn} href={printHref} target="_blank" rel="noopener"><Icon name="printer" />{t("พิมพ์ใบนับทั้งชั้น", "Print floor sheets")}</a>
                  <button type="button" className={btn} onClick={() => setCancelAsk(true)} disabled={busy}><Icon name="x" />{t("ยกเลิกรอบ", "Cancel round")}</button>
                </div>
              </>
            )}

            {d.history.length > 0 && (
              <div>
                <button type="button" onClick={() => setShowHist((v) => !v)} aria-expanded={showHist} className="inline-flex items-center gap-1 text-xs text-slate-500 underline hover:text-slate-700">
                  <Icon name="history" />{t(`ประวัติรอบนับชั้นนี้ (${d.history.length})`, `Floor count history (${d.history.length})`)}
                </button>
                {showHist && (
                  <div className="mt-1 rounded-lg border border-slate-100">
                    {d.history.map((h) => (
                      <div key={h.id} className={row}>
                        <span className="font-mono text-slate-700">{h.round_no ?? h.id.slice(0, 8)}</span>
                        <span className="text-slate-500">{fmtAt(h.started_at, lang)}</span>
                        <span className={h.status === "applied" ? "text-green-700" : h.status === "cancelled" ? "text-slate-400" : "text-blue-700"}>
                          {h.status === "applied" ? t(`ปรับยอดแล้ว ${fmtAt(h.applied_at, lang)}`, `Adjusted ${fmtAt(h.applied_at, lang)}`)
                            : h.status === "cancelled" ? t(`ยกเลิก${h.cancel_reason ? ` · ${h.cancel_reason}` : ""}`, `Cancelled${h.cancel_reason ? ` · ${h.cancel_reason}` : ""}`) : h.status}
                        </span>
                        {h.started_by_name && <span className="text-slate-400">{h.started_by_name}</span>}
                        {h.status === "cancelled" && !a && (
                          <button type="button" onClick={() => void setCancelled(h.id, false).then((ok) => ok && toast.success(t("เปิดรอบกลับแล้ว", "Round restored")))} className="ml-auto rounded-md border border-slate-200 bg-white px-2 py-0.5 hover:bg-slate-50">{t("เปิดกลับ", "Restore")}</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ERPModal>
      <ConfirmDialog open={!!overlapAsk} onClose={() => setOverlapAsk(null)} title={t("มีคนนับอยู่แล้ว", "Already being counted")} message={overlapAsk ?? ""}
        confirmText={t("นับร่วมกัน", "Count together")} onConfirm={() => { setOverlapAsk(null); void openRound(true); }} />
      <ConfirmDialog open={cancelAsk} onClose={() => setCancelAsk(false)} title={t("ยกเลิกรอบนับชั้น?", "Cancel the floor round?")}
        message={t("ผลที่นับไว้แล้วไม่หาย (ยังอยู่ในรอบของโซน) · ส่วนนับของชั้นนี้จะถูกยกเลิก · ย้อนได้", "Counts already saved stay in the zone rounds. This floor's count parts are cancelled. You can undo.")}
        confirmText={t("ยกเลิกรอบ", "Cancel round")} onConfirm={() => { setCancelAsk(false); void cancelRound(); }} />
    </>
  );
}
