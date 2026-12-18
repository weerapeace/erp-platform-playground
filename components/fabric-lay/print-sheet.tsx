"use client";
/**
 * ✂️ ใบตัดผ้าลาย — /print/fabric-lay/<planId>
 *   1 หน้า = กระเป๋า 1 ใบ: ภาพสรุปตัวเดียวกับปุ่ม JPEG (summary-image) + ช่องเซ็นผู้ตัด/ผู้ตรวจ
 *   บันทึกประวัติพิมพ์ (usePrintLog "fabric_lay" · doc_id = แผน)
 *   แถบบน: เลือกรูปที่ AI สร้างมาโชว์ใต้รูปทรงกระเป๋า ต่อใบ (ค่าเริ่ม = รูปดาว · "ไม่ใส่" ได้) → จำไว้ในแผน (bag.print_ai · เจ้าของขอ 2026-12-10)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { PrintFrame, PrintDocLinkButton, printReportHtmlInNewWindow } from "@/components/report";
import { usePrintLog } from "@/components/report/use-print-log";
import { Icon } from "@/components/icon";
import { docFileName } from "@/lib/print-filename";
import { bagPieces, joinNotes, layPieces, layerNotes, withAutoNames, materialSummary, placeAll, printAiResult, resolvePins, viewsOf, type LayBag } from "@/lib/fabric-lay";
import { renderBagSummary } from "./summary-image";
import { API, api, bagImgUrl, imgUrl, uploadImage, type PlanFull } from "./shared";
import { useT } from "@/components/i18n";
import { buildRealBag3d, loadFabric3d } from "./bag3d-real";
import { Print3dModal } from "./print-3d-modal";
import type { Print3d } from "@/lib/fabric-lay";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export function FabricLayPrintSheet({ id, onBack }: { id: string; onBack: () => void }) {
  const [plan, setPlan] = useState<PlanFull | null>(null);
  const [pages, setPages] = useState<{ label: string; url: string }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const t = useT();
  /** ใบที่กำลังเลือกมุม 3D (ป๊อป) */
  const [pick3d, setPick3d] = useState<string | null>(null);
  const fabRef = useRef<Promise<HTMLImageElement | null> | null>(null);
  const ctxRef = useRef<{ p: PlanFull; pats: Record<string, PlanFull["patterns"][number]>; placed: ReturnType<typeof placeAll> } | null>(null);

  /** วาดใบตัดของกระเป๋า 1 ใบ (รูป AI = ตามที่เลือกไว้ / รูปดาว) */
  const renderPage = useCallback(async (b: LayBag) => {
    const c = ctxRef.current; if (!c) throw new Error("ยังไม่โหลดแผน");
    const { p, pats, placed } = c, f = p.fabric!;
    const pt = pats[b.pattern_id], ai = printAiResult(b);
    const cv = await renderBagSummary({
      fabricUrl: imgUrl(f.image_key) ?? "", W: Number(f.width_cm), H: Number(f.height_cm), fabricName: f.name, planName: p.name, placed,
      bag: { key: b.key, label: b.label, color: b.color, name: pt?.name ?? "", image: bagImgUrl(pt?.bag_image, 900), note: pt?.note ?? null, pieces: layPieces(b, pats), materials: [...materialSummary(b, bagPieces(b, pats), pt?.defaults?.groups), ...layerNotes(b, bagPieces(b, pats), pt?.defaults?.groups), ...joinNotes(b, bagPieces(b, pats)), ...(b.edge ? [`สีเพ้นท์ขอบ: ${b.edge.th} (${b.edge.color})`] : [])],
        aiImage: ai ? imgUrl(ai.image, 1200) : null,
        shots3d: (b.print3d?.shots ?? []).map((k) => bagImgUrl(k, 1000) ?? "").filter(Boolean), shotSize: b.print3d?.size ?? "s", noShape: !!b.print3d?.noShape,
        views: viewsOf(pt).slice(0, 1).map((v) => ({ label: v.label, image: bagImgUrl(v.image, 900), pins: resolvePins(v.pins, bagPieces(b, pats)) })) },
      mode: "full",
    });
    return { label: b.label, url: cv.toDataURL("image/jpeg", 0.85) };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await api<PlanFull>(`${API}/plans/${id}`);
        if (!alive) return;
        setPlan(p);
        const f = p.fabric;
        if (!f?.image_key || !f.width_cm || !f.height_cm) throw new Error("ผ้าของแผนนี้ยังไม่ตั้งสเกล");
        const pats = Object.fromEntries((p.patterns ?? []).map((x) => [x.id, { ...x, pieces: withAutoNames(x.pieces ?? []) }]));
        ctxRef.current = { p, pats, placed: placeAll(p.items ?? [], p.bags ?? [], pats, true) };
        const out: { label: string; url: string }[] = [];
        for (const b of p.bags ?? []) out.push(await renderPage(b));
        if (alive) setPages(out);
      } catch (e) { if (alive) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); setPages([]); } }
    })();
    return () => { alive = false; };
  }, [id, renderPage]);

  /** เลือกรูป AI ของใบนี้ → วาดหน้าใหม่ + จำไว้ในแผน (บันทึกไม่ได้ = ใช้เฉพาะพิมพ์ครั้งนี้) */
  const pickAi = async (b: LayBag, v: string | undefined) => {
    const c = ctxRef.current; if (!c || !plan) return;
    const bags = (plan.bags ?? []).map((x) => { if (x.key !== b.key) return x; const n: LayBag = { ...x }; if (v) n.print_ai = v; else delete n.print_ai; return n; });
    const nb = bags.find((x) => x.key === b.key)!;
    const np = { ...plan, bags }; c.p = np; setPlan(np);
    try {
      const pg = await renderPage(nb);
      setPages((cur) => (cur ?? []).map((x, i) => (bags[i]?.key === b.key ? pg : x)));
    } catch (e) { toast.error(e instanceof Error ? e.message : "วาดใบตัดใหม่ไม่สำเร็จ"); }
    try { await api(`${API}/plans/${plan.id}`, { method: "PATCH", json: { bags } }); }
    catch (e) { toast.warning(`ใช้รูปนี้เฉพาะพิมพ์ครั้งนี้ — จำไว้ในแผนไม่ได้: ${e instanceof Error ? e.message : ""}`); }
  };
  const aiBags = (plan?.bags ?? []).filter((b) => b.results?.length);
  /** กระเป๋า 3D ผ้าจริงของใบนี้ (ของกลาง bag3d-real ตัวเดียวกับกระดานวางผ้า) */
  const build3d = useCallback(async (b: LayBag) => {
    const c = ctxRef.current; if (!c) throw new Error("no plan");
    const f = c.p.fabric!;
    fabRef.current ??= loadFabric3d(imgUrl(f.image_key, 2400) ?? null, imgUrl(f.image_key) ?? null);
    return buildRealBag3d({ bag: b, patterns: c.pats, placed: c.placed, fab: await fabRef.current, W: Number(f.width_cm), H: Number(f.height_cm), th: t });
  }, [t]);
  /** มุม 3D ของใบนี้ → วาดหน้าใหม่ + จำไว้ในแผน (บันทึกไม่ได้ = ใช้เฉพาะพิมพ์ครั้งนี้) */
  const save3d = async (b: LayBag, v: Print3d | null) => {
    const c = ctxRef.current; if (!c || !plan) return;
    const bags = (plan.bags ?? []).map((x) => { if (x.key !== b.key) return x; const n: LayBag = { ...x }; if (v) n.print3d = v; else delete n.print3d; return n; });
    const nb = bags.find((x) => x.key === b.key)!;
    const np = { ...plan, bags }; c.p = np; setPlan(np);
    setPick3d(null);
    try {
      const pg = await renderPage(nb);
      setPages((cur) => (cur ?? []).map((x, i) => (bags[i]?.key === b.key ? pg : x)));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("วาดใบตัดใหม่ไม่สำเร็จ", "Couldn't redraw the sheet")); }
    try { await api(`${API}/plans/${plan.id}`, { method: "PATCH", json: { bags } }); toast.success(v ? t(`ใส่มุม 3D ${v.shots.length} มุมแล้ว`, `Added ${v.shots.length} 3D angles`) : t("เอามุม 3D ออกแล้ว", "Removed the 3D angles")); }
    catch (e) { toast.warning(t(`ใช้มุมนี้เฉพาะพิมพ์ครั้งนี้ — จำไว้ในแผนไม่ได้: ${e instanceof Error ? e.message : ""}`, `Used for this print only — couldn't save to the plan: ${e instanceof Error ? e.message : ""}`)); }
  };
  const pickBag3d = (plan?.bags ?? []).find((b) => b.key === pick3d) ?? null;

  const fileName = docFileName("ใบตัดผ้าลาย", plan ? `${plan.code} ${plan.name}` : id);
  const html = useMemo(() => {
    if (!plan || !pages?.length) return "";
    const date = new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
    const body = pages.map((pg) => `<section class="pg"><header><div class="t">ใบตัดผ้าลาย · ${esc(pg.label)}</div><div class="m">${esc(plan.code)} · พิมพ์ ${esc(date)}</div></header>
      <img src="${pg.url}" alt="">
      <div class="sign"><div>ผู้ตัด ........................................<br><span>วันที่ ......../......../........</span></div><div>ผู้ตรวจ ........................................</div></div></section>`).join("");
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(fileName)}</title><style>
      @page{size:A4;margin:8mm}body{font-family:"Sarabun","Noto Sans Thai",system-ui,sans-serif;margin:0;color:#0f172a}
      .pg{page-break-after:always}.pg:last-child{page-break-after:auto}
      header{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1.5px solid #0f172a;margin-bottom:4px}.t{font-size:16px;font-weight:700}.m{font-size:10px;color:#64748b}
      img{width:100%;max-height:255mm;object-fit:contain;display:block}
      .sign{display:flex;justify-content:space-between;margin-top:6px;font-size:11px}.sign span{font-size:9.5px;color:#64748b}
    </style></head><body>${body}</body></html>`;
  }, [plan, pages, fileName]);
  usePrintLog("fabric_lay", plan ? [{ doc_id: plan.id, doc_no: plan.code, qty: plan.bags?.length ?? null }] : []);

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-100 px-6 py-3">
        <button type="button" onClick={onBack} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50">← กลับ</button>
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-600"><Icon name="printer" /> ใบตัดผ้าลาย {plan && <><b>{plan.code}</b> · {plan.bags?.length ?? 0} ใบ</>}</span>
        <div className="flex-1" />
        {!!aiBags.length && pages?.length ? (
          <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 sm:order-last">
            <span className="font-medium">รูป AI ในใบตัด:</span>
            {aiBags.map((b) => {
              const curKey = b.print_ai === "none" ? "none" : printAiResult(b)?.key ?? "none";
              const opt = "h-10 w-12 shrink-0 overflow-hidden rounded-md border-2";
              return (
                <span key={b.key} className="inline-flex items-center gap-1.5">
                  <span className="text-slate-500">{b.label}</span>
                  {(b.results ?? []).map((r) => (
                    <button key={r.key} type="button" onClick={() => void pickAi(b, r.key)} aria-pressed={curKey === r.key} title={r.star ? "รูปดาว (ค่าเริ่ม)" : "ใช้รูปนี้"}
                      className={`${opt} ${curKey === r.key ? "border-blue-600" : "border-transparent hover:border-slate-300"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imgUrl(r.image, 200) ?? ""} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                  <button type="button" onClick={() => void pickAi(b, "none")} aria-pressed={curKey === "none"}
                    className={`h-10 rounded-md border-2 px-2 ${curKey === "none" ? "border-blue-600 bg-white" : "border-transparent bg-white/60 hover:border-slate-300"}`}>ไม่ใส่</button>
                </span>
              );
            })}
          </div>
        ) : null}
        {!!plan?.bags?.length && pages?.length ? (
          <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-600 sm:order-last">
            <span className="font-medium">{t("มุม 3D ในใบตัด:", "3D angles on the sheet:")}</span>
            {plan.bags.map((b) => (
              <button key={b.key} type="button" onClick={() => setPick3d(b.key)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 hover:bg-slate-50">
                <Icon value="i:cube" size={14} /> {b.label}{b.print3d?.shots.length ? <span className="rounded-full bg-indigo-50 px-1.5 text-indigo-700">{b.print3d.shots.length}</span> : <span className="text-slate-400">{t("เลือกมุม", "pick")}</span>}
              </button>
            ))}
          </div>
        ) : null}
        {html && <PrintDocLinkButton html={html} fileName={fileName} className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">พิมพ์ / บันทึก PDF</PrintDocLinkButton>}
      </div>
      <Print3dModal open={!!pickBag3d} bag={pickBag3d} build={build3d} onClose={() => setPick3d(null)}
        upload={(blob) => uploadImage(blob, "fabric-lay-print3d.jpg")} onSave={(v) => (pickBag3d ? save3d(pickBag3d, v) : Promise.resolve())} />
      <div className="px-4 py-6">
        {err ? <div className="py-20 text-center text-red-500">{err}</div>
          : pages === null ? <div className="py-20 text-center text-slate-400">กำลังสร้างใบตัดผ้า…</div>
          : !pages.length ? <div className="py-20 text-center text-slate-400">แผนนี้ยังไม่มีกระเป๋า</div>
          : <PrintFrame html={html} fileName={fileName} onPrint={() => html && printReportHtmlInNewWindow(html)} />}
      </div>
    </div>
  );
}
