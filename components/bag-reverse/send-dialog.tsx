"use client";
/**
 * 📤 หน้าต่าง "ส่งเข้ากระดานแพทเทิร์น": ชิ้น + ตะเข็บ + วัสดุสำหรับตีราคา · สูตร lib/bag-reverse-send
 *   แต่ละแถว = 1 วัสดุ: เลือกจากรายการวัสดุตีราคา (เติมให้เองเมื่อวัตถุดิบผูกไว้แล้ว) · เลือกบนกระดานแล้ว = ไม่ทับ · เงินเห็นเฉพาะคนที่ดูต้นทุนได้
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SearchableSelect } from "@/components/searchable-select";
import { useT } from "@/components/i18n";
import { ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import type { CostItemLike } from "@/lib/design-sheet-cost-row";
import type { ReverseState } from "@/lib/bag-reverse";
import { costSlots, fitsSlot, slotCosts, type Board, type CostMat, type Picks } from "@/lib/bag-reverse-send";

type Loaded = { board: Board; mats: CostMat[]; links: Record<string, string>; items: Map<string, CostItemLike> | null; noMats?: boolean };
export function SendDialog({ S, canCost, loadBoard, sending, onClose, onSend }: { S: ReverseState; canCost: boolean; loadBoard: () => Promise<Board>; sending: boolean; onClose: () => void; onSend: (picks: Picks) => void }) {
  const t = useT(), [d, setD] = useState<Loaded | null>(null), [err, setErr] = useState<string | null>(null), [mine, setMine] = useState<Record<string, string>>({}), [round, setRound] = useState(0);
  useEffect(() => {
    let off = false; setErr(null); setD(null);
    const skus = [...new Set([...Object.values(S.mat).map((x) => x?.id), ...S.ad.map((a) => a.mat?.id)].filter(Boolean))].join(",");
    const get = (u: string) => apiFetch(u).then((r) => r.json()).catch(() => null);   // รายการวัสดุโหลดไม่ได้ = ยังส่งชิ้นได้
    Promise.all([loadBoard(), get(`/api/pattern-projects/materials?skus=${skus}`), canCost ? get("/api/design-sheets/price-items") : null]).then(([board, m, p]) => {
      if (off) return; const items = Array.isArray(p?.data) && p.data.length ? new Map((p.data as CostItemLike[]).map((x) => [x.id, x])) : null;
      setD({ board, mats: Array.isArray(m?.data) ? m.data : [], links: m?.links ?? {}, items, noMats: !m || !!m.error });
    }).catch((e) => { if (!off) setErr((e as Error).message || "error"); });
    return () => { off = true; };
  }, [round]);   // eslint-disable-line react-hooks/exhaustive-deps -- อ่านครั้งเดียวตอนเปิด (หรือกดลองใหม่)
  const slots = useMemo(() => (d ? costSlots(S, d.board) : []), [S, d]);
  const picks = useMemo(() => { const o: Picks = {}; if (d) for (const s of slots) { if (s.has) continue; const id = mine[s.key] ?? (s.sku ? d.links[s.sku.id] : ""), q = d.mats.find((x) => x.id === id); if (q && fitsSlot(s, q)) o[s.key] = q; } return o; }, [slots, mine, d]);
  const cost = useMemo(() => (d?.items ? slotCosts(S, d.board, picks, d.items) : null), [S, d, picks]), known = cost ? Object.values(cost).filter((v): v is number => v != null) : [], bare = slots.filter((s) => !s.has && !picks[s.key]).length;
  const baht = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 }), btn = "inline-flex min-h-9 items-center justify-center rounded-lg border px-3 text-sm disabled:opacity-50";
  return <ERPModal open onClose={onClose} size="lg" storageKey="bag-reverse-send" title={t("ส่งเข้ากระดานแพทเทิร์น", "Send to the pattern board")} hasUnsavedChanges={Object.keys(mine).length > 0} closeOnBackdrop={!sending}
    footer={<div className="flex w-full flex-wrap items-center gap-2">{cost && known.length > 0 && <p className="mr-auto text-sm text-slate-800">{t("วัสดุโดยประมาณ", "Estimated materials")} <b className="tabular-nums">{baht(known.reduce((a, b) => a + b, 0))}</b> {t("บาทต่อใบ", "THB per bag")}</p>}<span className="ml-auto flex gap-2"><button type="button" onClick={onClose} disabled={sending} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>{t("ยกเลิก", "Cancel")}</button><button type="button" data-send-go disabled={!d || sending} onClick={() => onSend(picks)} className={`${btn} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}>{sending ? t("กำลังส่ง…", "Sending…") : t("ส่งเข้ากระดาน", "Send to board")}</button></span></div>}>
    {err ? <ErrorState hint={err} onRetry={() => setRound((n) => n + 1)} /> : !d ? <LoadingState /> : <div className="space-y-3">
      <p className="text-sm text-slate-600">{t("ชิ้นและตะเข็บชุดที่เคยส่งจากหน้านี้จะถูกแทนที่ด้วยชุดล่าสุด รวมถึงรูปที่ไปแก้บนกระดาน ส่วนชิ้นที่วาดเองอยู่ครบ กดย้อนกลับได้หลังส่ง", "Pieces and seams sent from here before are replaced with the latest set, including shape edits made on the board. Pieces you drew yourself stay. You can undo right after sending")}</p>
      {d.noMats ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("โหลดรายชื่อวัสดุตีราคาไม่ได้ ยังส่งชิ้นได้ แล้วไปเลือกวัสดุบนกระดาน", "The costing materials could not be loaded. You can still send the pieces and pick materials on the board")}</p> : <>
        <div><h3 className="text-sm font-semibold text-slate-800">{t("วัสดุสำหรับตีราคา", "Materials for costing")}</h3><p className="text-xs text-slate-600">{bare ? t(`ยังไม่ได้เลือก ${bare} รายการ เว้นไว้ก่อนได้ แล้วค่อยเลือกบนกระดาน`, `${bare} not chosen yet. You can leave them and choose later on the board`) : t("เลือกครบแล้ว", "All chosen")}</p></div>
        <ul className="divide-y divide-slate-100 border-y border-slate-100">{slots.map((s) => { const c = cost?.[s.key], opts = d.mats.filter((x) => fitsSlot(s, x)).map((x) => ({ value: x.id, label: x.name, sub: x.group ?? undefined })), auto = !mine[s.key] && !!picks[s.key]; return <li key={s.key} data-slot={s.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_5.5rem]">
          <div className="min-w-0"><p className="truncate text-sm text-slate-800">{t(...s.name)}</p><p className="text-xs text-slate-600">{t(...s.amount)}{s.sku ? ` · ${s.sku.code}` : ""}</p></div>
          <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">{s.has ? <p className="text-xs text-slate-700"><span className="block truncate font-medium">{s.has}</span>{t("เลือกบนกระดานแล้ว ไม่ทับ", "Already chosen on the board, kept")}</p> : <><SearchableSelect value={picks[s.key]?.id ?? ""} options={opts} onChange={(v) => setMine((q) => ({ ...q, [s.key]: v }))} placeholder={t("เลือกวัสดุตีราคา", "Pick a costing material")} />{auto && <p className="mt-0.5 text-xs text-slate-600">{t("เติมให้จากวัตถุดิบที่เลือกไว้", "Filled in from the material you chose")}</p>}{picks[s.key] && <button type="button" onClick={() => setMine((q) => ({ ...q, [s.key]: "-" }))} className="mt-0.5 text-xs text-blue-700 hover:underline">{t("ไม่ส่งวัสดุนี้", "Leave this out")}</button>}</>}</div>
          <p className="col-start-2 row-start-1 text-right text-sm tabular-nums text-slate-800 sm:col-start-auto sm:row-start-auto">{c != null ? `${baht(c)} ${t("บาท", "THB")}` : ""}</p></li>; })}</ul></>}
    </div>}
  </ERPModal>;
}
