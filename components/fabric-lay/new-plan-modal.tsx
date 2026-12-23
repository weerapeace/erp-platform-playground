"use client";
/**
 * ➕ สร้างแผนวางใหม่ — ใช้ร่วมหน้าลูกค้า + พนักงาน (เจ้าของเลือก 2026-12-22 แบบ A + ข้อ 4)
 *   เลือกผ้า → แตะกระเป๋า = สร้างแผน 1 ใบแล้วเข้ากระดานเลย (ไม่ถามจำนวน/ชื่อ/สีอะไหล่ — ตั้งบนกระดาน)
 *   ชื่อ = "แผน 1, 2, 3 …" ระบบนับให้ (ลูกค้านับแยกต่อลิงก์ · พนักงานนับรวม) แก้ชื่อบนกระดานได้
 *   BagCards = การ์ดรูปกระเป๋า 1 ไซส์ 1 ใบ ใช้ร่วมกับป๊อป "เพิ่มกระเป๋า" (มี qty/onStep = โชว์ −/+)
 */
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { useLang, useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { BAG_COLORS, newId, sizeTabs, type LayBag, type LaySize } from "@/lib/fabric-lay";
import { api, bagImgUrl, imgUrl, sizeText, type FabricRow } from "./shared";

export type PatternLite = { id: string; code: string; name: string; bag_image: string | null; piece_count: number; sizes?: LaySize[] | null; parent_code?: string | null; design_sheet_code?: string | null };
/** 1 แบบตัด หลายไซส์ = 1 การ์ดต่อไซส์ */
export const bagLines = <P extends Pick<PatternLite, "id" | "sizes">>(rows: P[]) => rows.flatMap((row) => sizeTabs(row.sizes).map((s) => ({ row, size: s.key, k: `${row.id}|${s.key}`, label: (row.sizes?.length ?? 0) > 1 ? s.label : null })));

export function BagCards<P extends PatternLite>({ lines, customer, onPick, qty, onStep, hint }: {
  lines: { row: P; size: string; k: string; label: string | null }[]; customer: boolean; onPick: (l: { row: P; size: string; k: string; label: string | null }) => void;
  qty?: Record<string, number>; onStep?: (k: string, d: number) => void; hint: string;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
      {lines.map((l) => {
        const { row: r, k, label } = l, n = qty?.[k] ?? 0, can = !!r.piece_count;
        return (
          <div key={k} className={`flex flex-col overflow-hidden rounded-xl border bg-white ${can ? "" : "opacity-60"} ${n ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200"}`}>
            <button type="button" disabled={!can} onClick={() => onPick(l)} title={can ? hint : t("แบบตัดนี้ยังไม่มีชิ้น", "This pattern has no pieces")} className="flex flex-col text-left enabled:hover:bg-indigo-50/50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.bag_image ? <img src={bagImgUrl(r.bag_image, 400) ?? ""} alt="" loading="lazy" className="aspect-square w-full bg-slate-50 object-contain" /> : <span className="flex aspect-square w-full items-center justify-center bg-slate-100 text-xs text-slate-400">{t("ไม่มีรูป", "No photo")}</span>}
              <span className="block w-full p-2 pb-1">
                <span className="line-clamp-2 text-sm font-medium text-slate-800">{r.name}</span>
                {label && <span className="mt-0.5 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700">{t(`ไซส์ ${label}`, `Size ${label}`)}</span>}
                <span className="block truncate text-xs text-slate-500">{customer ? "" : `${r.parent_code ?? (r.design_sheet_code ? t(`ใบงาน ${r.design_sheet_code}`, `Sheet ${r.design_sheet_code}`) : r.code)} · `}{can ? t(`${r.piece_count} ชิ้น`, `${r.piece_count} pieces`) : t("ยังไม่มีชิ้น", "No pieces yet")}</span>
              </span>
            </button>
            {onStep && (
              <div className="mt-auto flex items-center justify-center gap-2 p-2 pt-1 text-sm">
                <button type="button" disabled={!n} onClick={() => onStep(k, -1)} aria-label={t("ลด", "Fewer")} className="h-8 w-8 rounded-md border border-slate-200 disabled:opacity-40">−</button>
                <span className="w-6 text-center tabular-nums">{n}</span>
                <button type="button" disabled={!can} onClick={() => onStep(k, 1)} aria-label={t("เพิ่มจำนวน", "More")} className="h-8 w-8 rounded-md border border-slate-200 disabled:opacity-40">+</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function NewPlanModal({ base, customer, open, fabric, onClose, onCreated, onAddFabric }: {
  /** /api/fabric-lay หรือ /api/lay/<slug> */ base: string; customer: boolean; open: boolean;
  /** เลือกผ้ามาแล้ว (กดจากการ์ดผ้า) = ไปหน้าเลือกกระเป๋าเลย */ fabric?: FabricRow | null;
  onClose: () => void; onCreated: (id: string) => void; onAddFabric: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [pick, setPick] = useState<FabricRow | null>(null);
  const [fabrics, setFabrics] = useState<FabricRow[] | null>(null);
  const [pats, setPats] = useState<PatternLite[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const fid = fabric?.id ?? null;
  useEffect(() => {
    if (!open) return;
    setPick(fabric ?? null); setQ(""); setErr(null); setBusy(false); setFabrics(null); setPats(null);
    const bad = (e: unknown) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load"));
    if (!fid) api<FabricRow[]>(`${base}/fabrics`).then(setFabrics, bad);
    api<PatternLite[]>(`${base}/patterns`).then(setPats, bad);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, base, fid, tick]);
  const ready = (f: FabricRow) => !!f.image_key && !!f.width_cm;
  const has = (s: string) => !q.trim() || s.toLowerCase().includes(q.trim().toLowerCase());
  const fabShown = (fabrics ?? []).filter((f) => has(`${f.name} ${f.code ?? ""}`));
  const lines = bagLines((pats ?? []).filter((r) => has(`${r.name} ${r.code} ${r.parent_code ?? ""} ${r.design_sheet_code ?? ""}`)));

  const create = async (l: (typeof lines)[number]) => {
    if (!pick || busy) return;
    if (!ready(pick)) { toast.warning(t("ผ้านี้ยังไม่ตั้งสเกล — แก้ผ้าในอัลบั้มก่อน", "This fabric has no size yet — edit it in the album first")); return; }
    setBusy(true);
    try {
      const bag: LayBag = { key: newId("b"), pattern_id: l.row.id, label: `${t("ใบที่", "Bag")} 1${l.label ? ` · ${l.label}` : ""}`, color: BAG_COLORS[0], ...(l.size ? { size: l.size } : {}) };
      const plan = await api<{ id: string }>(`${base}/plans`, { json: { auto_name: lang, fabric_id: pick.id, bags: [bag] } });
      onCreated(plan.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("สร้างแผนไม่สำเร็จ", "Failed to create the plan")); setBusy(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} size="lg" defaultExpanded={customer ? false : undefined} loading={busy} title={t("สร้างแผนใหม่", "New plan")}
      description={pick ? t("แตะกระเป๋าที่ต้องการ แล้วเข้าหน้าวางเลย — เพิ่มใบ เปลี่ยนวัสดุ สี และอะไหล่ได้ในหน้านั้น", "Tap a bag to start — add more bags, materials, colours and hardware on the board") : t("เลือกผ้าที่จะใช้", "Choose the fabric")}>
      <div className="space-y-3">
        {pick && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pick.image_key && <img src={imgUrl(pick.image_key, 200) ?? ""} alt="" className="h-10 w-14 rounded object-cover" />}
            <div className="min-w-0 flex-1"><div className="truncate font-medium">{pick.name}</div><div className="text-xs text-slate-500">{sizeText(pick.width_cm, pick.height_cm)}</div></div>
            {!fabric && <button type="button" onClick={() => { setPick(null); setQ(""); }} className="h-8 rounded-lg px-2 text-xs text-indigo-700 hover:bg-indigo-50">{t("เปลี่ยนผ้า", "Change fabric")}</button>}
          </div>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={pick ? t("ค้นชื่อกระเป๋า", "Search bags") : t("ค้นชื่อผ้า", "Search fabrics")} aria-label={t("ค้นหา", "Search")} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
        {err ? <ErrorState title={err} onRetry={() => setTick((n) => n + 1)} />
          : !pick ? (fabrics === null ? <LoadingState />
            : !fabrics.length ? <EmptyState title={t("ยังไม่มีผ้าในอัลบั้ม", "No fabrics yet")} hint={t("เพิ่มผ้าก่อน แล้วค่อยกลับมาสร้างแผน", "Add a fabric first, then come back")} action={{ label: t("ไปเพิ่มผ้า", "Add fabric"), onClick: onAddFabric }} />
            : !fabShown.length ? <p className="p-4 text-center text-sm text-slate-500">{t("ไม่พบผ้าที่ค้นหา", "No matching fabrics")}</p>
            : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {fabShown.map((f) => (
                  <button key={f.id} type="button" disabled={!ready(f)} onClick={() => { setPick(f); setQ(""); }} className="overflow-hidden rounded-xl border border-slate-200 text-left enabled:hover:border-indigo-400 disabled:opacity-50">
                    <div className="aspect-square bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {f.image_key && <img src={imgUrl(f.image_key, 400) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />}
                    </div>
                    <div className="p-1.5"><div className="truncate text-xs font-medium">{f.name}</div><div className="text-[11px] text-slate-500">{ready(f) ? sizeText(f.width_cm, f.height_cm) : t("ยังไม่ใส่ขนาด", "No size yet")}</div></div>
                  </button>
                ))}
              </div>)
          : pats === null ? <LoadingState />
          : !pats.length ? <EmptyState title={t("ยังไม่มีแบบกระเป๋าให้เลือก", "No bag styles available yet")} hint={customer ? t("ทักพนักงานทาง LINE ให้เปิดแบบกระเป๋าให้", "Ask our staff on LINE to add bag styles") : t("สร้างที่แท็บ “แบบตัด” ก่อน", "Create one in the “Patterns” tab first")} />
          : !lines.length ? <p className="p-4 text-center text-sm text-slate-500">{t("ไม่พบกระเป๋าที่ค้นหา", "No matching bags")}</p>
          : <BagCards lines={lines} customer={customer} onPick={(l) => void create(l)} hint={t("แตะเพื่อเริ่มวางใบนี้", "Tap to start with this bag")} />}
      </div>
    </ERPModal>
  );
}
