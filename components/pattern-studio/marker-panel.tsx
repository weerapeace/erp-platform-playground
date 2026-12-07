"use client";
/**
 * 🎯 กล่อง "ตรวจ marker อัตโนมัติ" ในป๊อปลอกเส้นแพทเทิร์นจากรูป (สเปก BOM §5 · เจ้าของเลือก 2026-12-07 ข้อเสนอ 1 2 5)
 *   รูปเต็มความละเอียด → หา marker (แผ่น A4/A3 · การ์ด 10×10) → แก้มุมเอียง + เลนส์โค้งด้วยเรขาคณิต → ตรวจคุณภาพ (ไม่ผ่าน = ถ่ายใหม่)
 *   → กด "แก้รูปด้วย marker" = ได้รูปมองตรง + มาตราส่วนจริง ส่งกลับให้ป๊อปแม่ลอกเส้นต่อ
 *   + โหมดทดสอบความแม่น: วัดชิ้นที่รู้ขนาดจริง → เก็บผล (ui_config pattern_photo_accuracy) → ตั้งเกณฑ์จากของจริง
 *   ไม่มี AI เดาขนาด · รูปไม่ถูกอัปโหลด (คิดในเครื่อง) · ผลทดสอบเท่านั้นที่บันทึก
 *
 * ใช้ที่: components/pattern-studio/photo-modal · สูตร lib/pattern-markers + lib/pattern-plane-fit + lib/pattern-photo-accuracy
 */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuthOptional } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { detectMarkers, markerHome, type MPt, type RefKind } from "@/lib/pattern-markers";
import { PHOTO_TOL_DEFAULT_MM, fitPlane, photoQuality, planeToRect, rectifyPlane, type PlaneFit } from "@/lib/pattern-plane-fit";
import { ACC_KEY, ACC_KIND_LABEL, accSummary, cleanAcc, pieceSides, sideErrMm, type AccStore, type AccTest } from "@/lib/pattern-photo-accuracy";
import type { Shape } from "@/lib/pattern-shape";

export type MarkerApply = { gray: Uint8Array; w: number; h: number; cmPerPx: number; markerPx: MPt[]; box: { x: number; y: number; w: number; h: number } };
export type MarkerPiece = { n: number; box: { x: number; y: number; w: number; h: number }; shape: Shape | null };

export function MarkerPanel({ hi, applied, pieces, onApply, onUndo }: {
  /** รูปเต็มความละเอียด (เทา) — null = ยังไม่มีรูป */
  hi: { gray: Uint8Array; w: number; h: number } | null;
  /** รูปตอนนี้แก้ด้วย marker แล้ว */
  applied: boolean;
  /** ชิ้นที่เลือกอยู่ (หลังแก้ด้วย marker) — กรอบบนพื้น (ซม.) + รูปทรง ใช้ตรวจครอบคลุม + ทดสอบความแม่น */
  pieces: MarkerPiece[];
  onApply: (r: MarkerApply) => void;
  onUndo: () => void;
}) {
  const t = useT(), toast = useToast(), auth = useAuthOptional();
  const [busy, setBusy] = useState(false);
  const [fit, setFit] = useState<PlaneFit | null | undefined>(undefined);   // undefined = ยังไม่ได้หา
  const [kind, setKind] = useState<RefKind | null>(null);
  const [acc, setAcc] = useState<AccStore | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [tp, setTp] = useState<{ n: number; L: number; S: number }>({ n: 0, L: 0, S: 0 });

  // หา marker อัตโนมัติทุกครั้งที่เปลี่ยนรูป (ให้จอวาดก่อน แล้วค่อยคิด — รูปใหญ่ใช้เวลา 1–2 วินาที)
  useEffect(() => {
    setFit(undefined); setKind(null);
    if (!hi) return;
    setBusy(true);
    const id = window.setTimeout(() => {
      try {
        const dets = detectMarkers(hi.gray, hi.w, hi.h);
        const f = fitPlane(dets, hi.w, hi.h);
        const kinds = dets.map((d) => markerHome(d.id)?.kind).filter(Boolean) as RefKind[];
        const top = (["card", "a4", "a3"] as RefKind[]).map((k) => [k, kinds.filter((x) => x === k).length] as const).sort((a, b) => b[1] - a[1])[0];
        setKind(top && top[1] > 0 ? top[0] : null); setFit(f);
      } catch { setFit(null); }
      finally { setBusy(false); }
    }, 60);
    return () => window.clearTimeout(id);
  }, [hi]);
  useEffect(() => { apiFetch(`/api/ui-config?key=${ACC_KEY}`).then((r) => r.json()).then((j) => setAcc(cleanAcc(j?.value))).catch(() => setAcc(cleanAcc(null))); }, []);

  const tolMm = (kind && acc?.tol[kind]) || PHOTO_TOL_DEFAULT_MM;
  const q = useMemo(() => (fit === undefined ? null : photoQuality(fit, { tolMm, pieceBoxes: applied && pieces.length ? pieces.map((p) => p.box) : undefined })), [fit, tolMm, applied, pieces]);

  const apply = () => {
    if (!hi || !fit) return;
    const r = rectifyPlane(hi.gray, hi.w, hi.h, fit, { maxSide: 1600 });
    const markerPx = fit.markerQuads.map((m) => planeToRect([m.quad.reduce((a, p) => a + p[0], 0) / 4, m.quad.reduce((a, p) => a + p[1], 0) / 4], r.box, r.cmPerPx));
    onApply({ gray: r.gray, w: r.w, h: r.h, cmPerPx: r.cmPerPx, markerPx, box: r.box });
  };

  const save = async (next: AccStore, msg: string, undo?: AccStore) => {
    const prev = acc; setAcc(next);
    const res = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: ACC_KEY, value: next }) }).then((r) => r.json()).catch(() => ({ error: "network" }));
    if (res?.error) { setAcc(prev); toast.error(t("บันทึกไม่สำเร็จ — ต้องมีสิทธิ์แก้สินค้า", "Couldn't save — needs product edit permission")); return; }
    if (undo) toast.undo(msg, () => void save(undo, t("ย้อนกลับแล้ว", "Undone"))); else toast.success(msg);
  };
  const piece = pieces.find((p) => p.n === tp.n) ?? null;
  const got = piece ? pieceSides(piece.shape) : null;
  const errMm = got && tp.L > 0 && tp.S > 0 ? sideErrMm(tp.L, tp.S, got[0], got[1]) : null;
  const addTest = () => {
    if (!acc || !got || errMm == null || !fit || !kind) return;
    const row: AccTest = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString(), by: auth?.user?.email ?? null, kind, realL: Math.max(tp.L, tp.S), realS: Math.min(tp.L, tp.S), gotL: Math.round(got[0] * 100) / 100, gotS: Math.round(got[1] * 100) / 100, errMm, pxPerMm: Math.round(fit.pxPerMm * 10) / 10, lens: fit.lensFitted };
    void save({ ...acc, tests: [...acc.tests, row] }, t(`บันทึกผลทดสอบแล้ว (คลาด ${errMm} มม.)`, `Test saved (off ${errMm} mm)`), acc);
    setTp({ n: 0, L: 0, S: 0 });
  };
  const sum = acc ? accSummary(acc.tests) : [];

  if (!hi) return null;
  return (
    <details open className="group space-y-1.5 rounded-md border border-violet-200 bg-violet-50/60 p-2" data-photo-markers>
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-slate-700 [&::-webkit-details-marker]:hidden">
        <Icon value="i:scan" className="text-sm" />{t("ตรวจ marker อัตโนมัติ", "Auto marker detection")}
        {applied ? <span className="font-normal text-emerald-700">· {t("แก้แล้ว", "applied")}</span> : busy ? <span className="font-normal text-slate-500">· {t("กำลังหา…", "searching…")}</span> : fit ? <span className="font-normal text-violet-700">· {t(`เจอ ${fit.markers} ตัว`, `${fit.markers} found`)}</span> : null}
        <Icon value="i:chevron-down" className="ml-auto text-sm text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      {fit === undefined && !busy && null}
      {q && (
        <ul className="space-y-0.5" data-marker-checks>
          {q.checks.map((c) => (
            <li key={c.key} className={`flex items-start gap-1 ${c.ok ? "text-emerald-700" : c.warn ? "text-amber-700" : "text-rose-700"}`}>
              <Icon value={c.ok ? "i:circle-check" : c.warn ? "i:alert-triangle" : "i:circle-x"} className="mt-px shrink-0 text-sm" /><span>{c.text}</span>
            </li>
          ))}
        </ul>
      )}
      {fit === null && !busy && <p className="text-[11px] text-slate-500">{t("ไม่มีแผ่น marker? พิมพ์ได้ที่ปุ่มข้างล่าง หรือใช้ \"แก้มุมเอียงของรูป\" (คลิก 4 มุมเอง) แทน", "No marker sheet? Print one below, or use \"Fix photo perspective\" (click 4 corners)")}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {applied
          ? <button type="button" onClick={onUndo} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-slate-600 hover:bg-slate-50">{t("กลับรูปเดิม", "Undo")}</button>
          : <button type="button" data-marker-apply disabled={!fit || busy} onClick={apply} className={`h-7 rounded-md px-2 text-white disabled:opacity-40 ${q?.ok ? "bg-violet-600 hover:bg-violet-700" : "bg-amber-500 hover:bg-amber-600"}`} title={q && !q.ok ? t("ยังไม่ผ่านเกณฑ์ — แนะนำให้ถ่ายใหม่ แต่ลองแก้ดูได้", "Not passing yet — reshoot recommended, but you can try") : undefined}>{q && !q.ok ? t("แก้รูปด้วย marker (ยังไม่ผ่าน)", "Straighten with markers (not passing)") : t("แก้รูปด้วย marker", "Straighten with markers")}</button>}
        <a href="/print/pattern-markers" target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-slate-600 hover:bg-slate-50"><Icon value="i:printer" className="text-sm" />{t("พิมพ์แผ่น marker", "Print markers")}</a>
        <button type="button" onClick={() => setTestOpen((v) => !v)} aria-expanded={testOpen} className="ml-auto h-7 rounded-md px-1.5 text-violet-700 hover:bg-violet-100">{t("ทดสอบความแม่น", "Accuracy test")}</button>
      </div>
      {testOpen && (
        <div className="space-y-1.5 rounded-md border border-violet-200 bg-white p-2" data-marker-acc>
          <p className="text-[11px] text-slate-500">{t("วางชิ้นที่วัดขนาดจริงด้วยไม้บรรทัดแล้ว → แก้รูปด้วย marker → เลือกเลขชิ้น + ใส่ขนาดจริง → บันทึก · ทำหลายครั้งหลายขนาด ระบบแนะนำเกณฑ์ให้", "Use a piece measured with a ruler → straighten with markers → pick its number + real size → save · repeat with several sizes for a suggested tolerance")}</p>
          {applied && kind ? (
            <div className="flex flex-wrap items-center gap-1">
              <select value={tp.n} onChange={(e) => setTp((o) => ({ ...o, n: Number(e.target.value) }))} className="h-7 rounded-md border border-slate-200 bg-white px-1" aria-label={t("ชิ้นที่ทดสอบ", "Piece to test")}>
                <option value={0}>{t("เลือกชิ้น", "Pick piece")}</option>{pieces.map((p) => <option key={p.n} value={p.n}>#{p.n}</option>)}
              </select>
              <input type="number" min={0.5} step={0.05} value={tp.L || ""} placeholder={t("ยาวจริง", "Real L")} onChange={(e) => setTp((o) => ({ ...o, L: Number(e.target.value) || 0 }))} className="h-7 w-16 rounded-md border border-slate-200 px-1 text-right" aria-label={t("ด้านยาวจริง (ซม.)", "Real long side (cm)")} />×
              <input type="number" min={0.5} step={0.05} value={tp.S || ""} placeholder={t("กว้างจริง", "Real W")} onChange={(e) => setTp((o) => ({ ...o, S: Number(e.target.value) || 0 }))} className="h-7 w-16 rounded-md border border-slate-200 px-1 text-right" aria-label={t("ด้านกว้างจริง (ซม.)", "Real short side (cm)")} />{t("ซม.", "cm")}
              {got && <span className="text-slate-500">{t(`วัดได้ ${got[0].toFixed(2)} × ${got[1].toFixed(2)}`, `measured ${got[0].toFixed(2)} × ${got[1].toFixed(2)}`)}</span>}
              {errMm != null && <span className={errMm <= tolMm ? "text-emerald-700" : "text-rose-700"}>{t(`คลาด ${errMm} มม.`, `off ${errMm} mm`)}</span>}
              <button type="button" disabled={errMm == null || !acc} onClick={addTest} className="h-7 rounded-md bg-violet-600 px-2 text-white disabled:opacity-40">{t("บันทึกผล", "Save result")}</button>
            </div>
          ) : <p className="text-[11px] text-amber-700">{t("กด \"แก้รูปด้วย marker\" ก่อน", "Straighten with markers first")}</p>}
          {sum.length > 0 && (
            <table className="w-full text-[11px]" data-marker-acc-sum>
              <thead><tr className="text-slate-500"><th className="text-left font-normal">{t("reference", "reference")}</th><th className="font-normal">{t("ครั้ง", "n")}</th><th className="font-normal">{t("เฉลี่ย", "mean")}</th><th className="font-normal">{t("มากสุด", "max")}</th><th className="font-normal">{t("เกณฑ์", "tol")}</th></tr></thead>
              <tbody>{sum.map((r) => (
                <tr key={r.kind} className="text-center">
                  <td className="text-left">{ACC_KIND_LABEL[r.kind]}</td><td>{r.n}</td><td>{r.mean}</td><td>{r.max}</td>
                  <td>
                    <span>{acc?.tol[r.kind] ?? PHOTO_TOL_DEFAULT_MM}</span>
                    {r.suggest != null && r.suggest !== (acc?.tol[r.kind] ?? PHOTO_TOL_DEFAULT_MM) && acc && (
                      <button type="button" onClick={() => void save({ ...acc, tol: { ...acc.tol, [r.kind]: r.suggest! } }, t(`ตั้งเกณฑ์ ${ACC_KIND_LABEL[r.kind]} = ${r.suggest} มม.`, `Tolerance set to ${r.suggest} mm`), acc)} className="ml-1 text-violet-700 underline" title={t("ตั้งตามที่ทดสอบจริง (90% ของผล × 1.5)", "Set from real tests (90th pct × 1.5)")}>{t(`ใช้ ${r.suggest}`, `use ${r.suggest}`)}</button>
                    )}
                  </td>
                </tr>))}</tbody>
            </table>
          )}
          {acc && acc.tests.length > 0 && (
            <details className="text-[11px]"><summary className="cursor-pointer text-slate-500">{t(`ผลทดสอบทั้งหมด ${acc.tests.length} ครั้ง`, `All ${acc.tests.length} tests`)}</summary>
              <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">{[...acc.tests].reverse().map((x) => (
                <li key={x.id} className="flex items-center gap-1">
                  <span className="text-slate-500">{x.at.slice(0, 10)}</span><span>{ACC_KIND_LABEL[x.kind]}</span><span>{x.realL}×{x.realS}</span><span className="text-slate-500">→ {x.gotL}×{x.gotS}</span><span>{x.errMm} {t("มม.", "mm")}</span>
                  <button type="button" onClick={() => void save({ ...acc, tests: acc.tests.filter((y) => y.id !== x.id) }, t("ลบผลทดสอบแล้ว", "Test removed"), acc)} className="ml-auto text-slate-300 hover:text-rose-600" aria-label={t("ลบผลทดสอบ", "Remove test")}>✕</button>
                </li>))}</ul>
            </details>
          )}
        </div>
      )}
    </details>
  );
}
