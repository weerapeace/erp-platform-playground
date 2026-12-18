"use client";

/**
 * การ์ดช่องเก็บ (หน้านับสต๊อก · สเปก B/E1-E2 · เจ้าของเลือก 2026-12-09)
 *   ช่องเก็บอ่านอย่างเดียว — เลือกจากคลัง 3D (WarehouseBinPickerModal ของกลาง · โหลดตอนกด)
 *   ปุ่มกลมทึบ ก่อนหน้า/ถัดไป ลอยทับซ้าย/ขวา · เดินตามลำดับเดินนับของผัง · สุดท้าย → กลับช่องแรก (วนรอบ)
 *   รูปชั้นวางเล็กซ้าย = ไฮไลต์ชั้นของช่องที่เลือก · เมนูเล็ก (⋮) = ช่องถัดไปที่ยังไม่นับ · "ยังไม่มีบนผัง" (ของกองพื้น/คลังที่ยังไม่วาดผัง)
 */
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { HolderSizeModal } from "./count-holder-size";
import { findNextUncountedBin, layoutTreeOf, loadWarehouseLayout, useCountDiffRule, zoneSpots } from "@/components/warehouse-bin-picker/shared";
import type { BinSpot } from "@/lib/warehouse-bin-picker";
import { binCodeLabel, binCodeParts, groupsOfBin, holderLevelLabel, isGroupCode, type WhLayoutResponse } from "@/lib/warehouse-layout";
import type { CountLine } from "@/app/api/inventory/count/route";

// ภาพ 3D ชั้นของช่องที่เลือก + ไฮไลต์ช่อง (เจ้าของเลือก 2026-12-18 แบบ A) — โหลดตัววาด 3D ทีหลัง หน้าแรกไม่หนักขึ้น
const HolderMini3D = dynamic(() => import("@/components/warehouse-bin-picker/holder-mini-3d").then((m) => m.HolderMini3D), { ssr: false, loading: () => <span className="h-20 w-24 shrink-0 animate-pulse rounded-md bg-slate-100" /> });
const WarehouseBinPickerModal = dynamic(() => import("@/components/warehouse-bin-picker").then((m) => m.WarehouseBinPickerModal), { ssr: false });

export function CountBinCard({ countId, warehouseId, lines, loc, offMap, onPick, onOffMap, myHolders, locked, suggestEmpty, imageOf, backHref }: {
  /** รอบนับ — ใช้กับเมนู "ข้ามช่องนี้" (ไม่ส่ง = ไม่มีเมนูนี้) */
  countId?: string;
  warehouseId: string | null | undefined;
  lines: CountLine[];
  /** ช่องที่เลือก (null = ยังไม่เลือก / ยังไม่มีบนผัง) */
  loc: string | null;
  offMap: boolean;
  onPick: (code: string) => void;
  onOffMap: (v: boolean) => void;
  myHolders?: string[];
  locked: boolean;
  suggestEmpty?: boolean;
  imageOf?: (code: string) => string | null;
  /** มาจากแผงของในชั้นของผังคลัง 3D → ปุ่มใหญ่ "ช่องนี้เสร็จ → ช่องถัดไป" เดินเฉพาะชั้นวาง/ตู้นั้น + ครบแล้วกลับผัง (2026-12-18) */
  backHref?: string | null;
}) {
  const toast = useToast();
  const t = useT();
  const [holderDone, setHolderDone] = useState<string | null>(null);
  const { can } = useAuth();
  const [sizeOpen, setSizeOpen] = useState(false);
  const [layoutTick, setLayoutTick] = useState(0);   // แก้ขนาดชั้นแล้ว → โหลดผังใหม่
  const [diffRule] = useCountDiffRule();
  const [spots, setSpots] = useState<BinSpot[] | null>(null);
  const [layout, setLayout] = useState<WhLayoutResponse | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [nextBusy, setNextBusy] = useState(false);
  // ข้ามช่องนี้ — ย้ายมาจากกล่อง "ตรวจครบทุกช่อง" ที่เอาออกแล้ว (เจ้าของสั่ง 2026-12-18) · ต้องใส่เหตุผล · ย้อนกลับได้
  const [skipping, setSkipping] = useState(false);
  const [skipReason, setSkipReason] = useState("");
  const roundPost = async (body: Record<string, unknown>) => {
    const res = await apiFetch("/api/inventory/count/round", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error || t("ข้ามช่องไม่สำเร็จ", "Could not skip the bin"));
  };
  const skipBin = async (close: () => void) => {
    if (!countId || !loc || !skipReason.trim()) return;
    const code = loc;
    setNextBusy(true);
    try {
      await roundPost({ action: "skip_bin", count_id: countId, code, reason: skipReason.trim() });
      close(); setSkipping(false); setSkipReason("");
      toast.undo(t(`ข้ามช่อง ${code} แล้ว`, `Skipped bin ${code}`), () => {
        void roundPost({ action: "unskip_bin", count_id: countId, code }).catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ข้ามช่องไม่สำเร็จ", "Could not skip the bin")); }
    finally { setNextBusy(false); }
  };
  const holdersKey = (myHolders ?? []).join(",");

  useEffect(() => {
    let alive = true;
    loadWarehouseLayout(layoutTick > 0).then((d) => {
      if (!alive) return;
      setLayout(d);
      const only = holdersKey ? new Set(holdersKey.split(",")) : null;
      setSpots(zoneSpots(layoutTreeOf(d), warehouseId).filter((s) => !only || only.has(s.holder.id)));
    }).catch(() => { if (alive) setSpots([]); });
    return () => { alive = false; };
  }, [warehouseId, holdersKey, layoutTick]);

  const at = useMemo(() => (loc && spots ? spots.findIndex((s) => s.code.toUpperCase() === loc.toUpperCase()) : -1), [loc, spots]);
  // นับทั้งชั้น/ทั้งตู้ (รหัสกลุ่ม …-ชั้น-0) → ช่องแรกในกลุ่มใช้แทนในการโชว์ที่เก็บ/ภาพ 3D
  const isGroup = isGroupCode(loc);
  const gFirst = useMemo(() => (isGroup && loc && spots ? spots.find((s) => groupsOfBin(s.code).includes(loc.toUpperCase())) ?? null : null), [isGroup, loc, spots]);
  const spot = at >= 0 && spots ? spots[at] : gFirst;
  const gLevel = isGroup ? binCodeParts(loc)?.level ?? 0 : null;

  const step = (dir: 1 | -1) => {
    if (!spots?.length) { toast.warning("คลังนี้ยังไม่มีช่องบนผังคลัง 3D"); return; }
    const i = at < 0 ? (dir === 1 ? 0 : spots.length - 1) : (at + dir + spots.length) % spots.length;
    onPick(spots[i].code);
  };
  const goNextUncounted = async () => {
    setNextBusy(true);
    try {
      const r = await findNextUncountedBin({ warehouseId, lines, current: loc, rule: diffRule, holders: myHolders });
      if (!r.total) toast.warning("คลังนี้ยังไม่มีชั้นวางบนผังคลัง 3D");
      else if (!r.code) toast.success(myHolders?.length ? "นับครบทุกช่องในส่วนของคุณแล้ว" : "นับครบทุกช่องของคลังนี้แล้ว");
      else { onPick(r.code); toast.info(`ไปช่อง ${r.code} · เหลือยังไม่นับ ${r.left.toLocaleString("th-TH")} ช่อง`); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "หาช่องถัดไปไม่ได้"); }
    finally { setNextBusy(false); }
  };

  // มาจากผังคลัง: ช่องนี้เสร็จ → ช่องถัดไปที่ยังไม่นับ "ของชั้นวาง/ตู้นี้" · ครบแล้ว = ปุ่มกลับผัง
  const nextInHolder = async () => {
    if (!spot) return;
    setNextBusy(true);
    try {
      const r = await findNextUncountedBin({ warehouseId, lines, current: loc, rule: diffRule, holders: [spot.holder.id] });
      if (!r.code) { setHolderDone(spot.holder.code); toast.success(t(`นับครบทุกช่องของ ${spot.holder.code} แล้ว`, `All slots of ${spot.holder.code} counted`)); }
      else { setHolderDone(null); onPick(r.code); toast.info(t(`ไปช่อง ${r.code} · ชั้นนี้เหลือ ${r.left} ช่อง`, `Next: ${r.code} · ${r.left} left on this shelf`)); }
    } catch (e) { toast.error(e instanceof Error ? e.message : t("หาช่องถัดไปไม่ได้", "Couldn't find the next slot")); }
    finally { setNextBusy(false); }
  };

  const levels = Math.max(1, Math.min(8, spot?.holder.levels ?? 4));
  const roundBtn = "absolute top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-slate-800 text-white shadow-md hover:bg-slate-700 disabled:opacity-40";

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-600">ช่องเก็บ</span>
        <Popover align="right" panelClassName="w-60 p-1"
          trigger={(toggle) => (
            <button type="button" onClick={toggle} disabled={locked} title="ตัวเลือกช่องเก็บ" aria-label="ตัวเลือกช่องเก็บ"
              className="grid h-7 w-7 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40"><Icon name="dots-vertical" /></button>
          )}>
          {(close) => (
            <div className="text-sm">
              <button type="button" disabled={nextBusy} onClick={() => { close(); void goNextUncounted(); }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50"><Icon name="arrow-right" /> ช่องถัดไปที่ยังไม่นับ</button>
              {countId && loc && !offMap && !isGroup && (skipping ? (
                <div className="space-y-1.5 rounded-md bg-amber-50 p-2">
                  <div className="text-xs text-amber-900">{t(`ข้ามช่อง ${loc} เพราะ`, `Skip ${loc} because`)}</div>
                  <input autoFocus value={skipReason} onChange={(e) => setSkipReason(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void skipBin(close); }}
                    placeholder={t("ช่องว่าง · เข้าไม่ถึง · ของยังไม่เข้า", "Empty · can't reach · stock not in yet")}
                    className="h-8 w-full rounded-md border border-amber-200 bg-white px-2 text-xs outline-none focus:border-amber-400" />
                  <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => setSkipping(false)} className="h-7 rounded-md px-2 text-xs text-slate-500">{t("ยกเลิก", "Cancel")}</button>
                    <button type="button" disabled={nextBusy || !skipReason.trim()} onClick={() => void skipBin(close)} className="h-7 rounded-md bg-amber-600 px-2.5 text-xs font-medium text-white disabled:opacity-40">{t("ข้ามช่อง", "Skip")}</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setSkipping(true)} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-50">
                  <Icon name="player-track-next" /> <span>{t("ข้ามช่องนี้", "Skip this bin")} <span className="block text-[11px] text-slate-400">{t("ใส่เหตุผล เช่น ช่องว่าง / เข้าไม่ถึง", "Give a reason, e.g. empty / can't reach")}</span></span>
                </button>
              ))}
              <button type="button" onClick={() => { close(); onOffMap(!offMap); }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-50">
                <Icon name={offMap ? "check" : "map-pin"} className={offMap ? "text-amber-600" : ""} />
                <span>ยังไม่มีบนผัง <span className="block text-[11px] text-slate-400">ของกองพื้น / คลังที่ยังไม่วาดผัง</span></span>
              </button>
            </div>
          )}
        </Popover>
      </div>

      <div className="relative px-5">
        <button type="button" disabled={locked || offMap} onClick={() => step(-1)} className={`${roundBtn} -left-1`} title="ช่องก่อนหน้า" aria-label="ช่องก่อนหน้า">
          <Icon name="chevron-right" className="rotate-180" />
        </button>
        {spot && layout && !offMap && (
          <div className="mb-1.5 flex justify-center sm:hidden">
            <HolderMini3D data={layout} holderId={spot.holder.id} level={gLevel ?? spot.level} bin={isGroup ? 0 : spot.bin} countLines={lines} rule={diffRule} warehouseId={warehouseId}
              onOpen={() => { if (!locked) setMapOpen(true); }} className="h-28 w-full max-w-[16rem]" />
          </div>
        )}
        <button type="button" disabled={locked} onClick={() => setMapOpen(true)} title={t("เลือกช่องจากคลัง 3D", "Pick slot from 3D map")}
          className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left ${offMap ? "border-amber-300 bg-amber-50" : loc ? "border-slate-200 bg-slate-50 hover:bg-slate-100" : "border-dashed border-slate-300 hover:bg-slate-50"}`}>
          {/* รูปชั้นวางเล็ก: ชั้นบนอยู่บน · ชั้นของช่องที่เลือก = สีส้ม */}
          {spot && layout && !offMap && (
            // ภาพ 3D เล็ก (จอใหญ่ · มือถืออยู่เหนือการ์ด) — แตะ = เปิดคลัง 3D เต็ม (ข้อ 2)
            <span className="hidden sm:block" onClick={(e) => e.stopPropagation()}>
              <HolderMini3D data={layout} holderId={spot.holder.id} level={spot.level} bin={spot.bin} countLines={lines} rule={diffRule} warehouseId={warehouseId}
                onOpen={() => { if (!locked) setMapOpen(true); }} className="h-20 w-24" />
            </span>
          )}
          <span className={`w-7 shrink-0 flex-col gap-[2px] ${spot && layout && !offMap ? "flex sm:hidden" : "flex"}`} aria-hidden>
            {Array.from({ length: levels }, (_, i) => levels - i).map((lv) => (
              <span key={lv} className={`h-[5px] rounded-sm ${spot && (gLevel === 0 || (gLevel ?? spot.level) === lv) ? "bg-orange-500" : "bg-slate-300"}`} />
            ))}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[11px] text-slate-500">{offMap ? "ไม่อยู่บนผัง" : spot ? (gLevel === 0 ? `${spot.holder.title} · ${t("ทั้งตู้", "whole unit")}` : `${spot.holder.title} · ${gLevel ? t("ทั้ง", "whole ") : ""}${holderLevelLabel(spot.holder, gLevel || spot.level)}`) : loc ? "ช่องนอกผังคลังนี้" : "ยังไม่เลือกช่อง"}</span>
            <span className={`block truncate font-mono text-base font-semibold ${loc || offMap ? "text-slate-800" : "text-slate-400"}`}>{offMap ? "ยังไม่มีบนผัง" : loc ? binCodeLabel(loc, spot?.holder) : "แตะเพื่อเลือก"}</span>
          </span>
        </button>
        <button type="button" disabled={locked || offMap} onClick={() => step(1)} className={`${roundBtn} -right-1`} title="ช่องถัดไป" aria-label="ช่องถัดไป">
          <Icon name="chevron-right" />
        </button>
      </div>

      <button type="button" disabled={locked} onClick={() => setMapOpen(true)}
        className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 text-sm font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50">
        <Icon name="map-pin" /> เลือกจากคลัง 3D
      </button>
      {spots && spots.length > 0 && at >= 0 && <div className="mt-1 text-center text-[11px] text-slate-400">ช่อง {at + 1} / {spots.length}</div>}
      {/* ชั้นจริงมีระดับ/ช่องไม่ตรงผัง → แก้ขนาดตรงนี้ (เฉพาะคนแก้ผังได้ · ราวตะขอ/ชั้นเลื่อนหลายตู้ แก้ที่หน้าจัดผัง) */}
      {spot && !offMap && !spot.holder.perLevel && spot.holder.units.length === 1 && (
        can("stock.layout_edit")
          ? <button type="button" disabled={locked} onClick={() => setSizeOpen(true)}
              className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <Icon name="pencil" />{t(`ระดับ/ช่องไม่ตรงชั้นจริง? แก้ขนาด ${spot.holder.code}`, `Levels/slots don't match? Resize ${spot.holder.code}`)}
            </button>
          : <p className="mt-2 text-center text-[11px] text-slate-400">{t("ระดับ/ช่องไม่ตรงชั้นจริง → แจ้งหัวหน้าแก้ขนาดในผังคลัง", "Levels/slots wrong? Ask a supervisor to resize it in the layout")}</p>
      )}
      {sizeOpen && spot && <HolderSizeModal holder={spot.holder} onClose={() => setSizeOpen(false)} onSaved={() => setLayoutTick((n) => n + 1)} />}
      {backHref && spot && !locked && !offMap && (
        <button type="button" disabled={nextBusy} onClick={() => void nextInHolder()}
          className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          <Icon name="arrow-right" />{t(`ช่องนี้เสร็จ → ช่องถัดไปของ ${spot.holder.code}`, `Slot done → next slot of ${spot.holder.code}`)}
        </button>
      )}
      {backHref && holderDone && (
        <a href={backHref} className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-sm font-medium text-emerald-800 hover:bg-emerald-100">
          <Icon name="check" />{t(`นับครบ ${holderDone} แล้ว · กลับผัง 3D`, `${holderDone} fully counted · back to 3D`)}
        </a>
      )}

      {mapOpen && (
        <WarehouseBinPickerModal open onClose={() => setMapOpen(false)} onPick={(c) => { onOffMap(false); onPick(c); }} warehouseId={warehouseId}
          countLines={lines} currentCode={loc} suggestEmpty={suggestEmpty} imageOf={imageOf} />
      )}
    </div>
  );
}
