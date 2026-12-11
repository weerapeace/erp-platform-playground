"use client";
/**
 * 🔀 ป๊อปรวมใบงานออกแบบซ้ำ (เจ้าของเลือกจาก widget 2026-12-11)
 * เปิดจาก Design Dashboard: ติ๊ก 2 การ์ด → เมนูทั้งชุด "รวม 2 ใบนี้" · หรือเมนูการ์ด "รวมกับใบอื่น…" (เลือกอีกใบจากตัวเลือกใบงานกลาง)
 * เทียบซ้าย-ขวา · เลือกใบหลัก (เก็บรหัส) · เลือกทีละช่อง ซ้าย/ขวา/ทั้งคู่ (ข้อความยาว) · รายการค่าเริ่มต้น "ใช้ทั้งหมด"
 * รวมแล้ว: ใบรองเข้าถังขยะ ติดป้าย "รวมเข้า …" · ย้อนได้ 30 วัน (แจ้งผลมุมจอ + ป้ายในใบงาน)
 * ตรรกะ: lib/design-sheet-merge.ts · API /api/design-sheets/merge · คู่มือ docs/design-sheet-merge.md
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DesignSheetPickerModal } from "@/components/design-sheet-picker";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { undoSheetMerge } from "./undo";
export { undoSheetMerge };
import type { StatusMeta } from "@/lib/design-sheets-meta";
import {
  MERGE_FIELDS, MERGE_LISTS, defaultFieldPicks, defaultListPicks, isEmptyValue, joinText,
  type FieldPick, type ListPick,
} from "@/lib/design-sheet-merge";

type Row = Record<string, unknown>;
type Preview = { a: Row; b: Row; counts: { a: Record<string, number>; b: Record<string, number> }; brands: { id: string; name: string }[]; canCost: boolean };

export function DesignSheetMergeModal({ ids, statusMeta, onClose, onDone }: {
  /** 2 ใบ = เปิดเทียบเลย · 1 ใบ = ให้เลือกอีกใบก่อน */
  ids: string[];
  statusMeta?: StatusMeta;
  onClose: () => void;
  /** รวมเสร็จ/ย้อนเสร็จ → ให้หน้ารีเฟรช */
  onDone?: (winnerId: string | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [pair, setPair] = useState<string[] | null>(ids.length >= 2 ? ids.slice(0, 2) : null);
  const [data, setData] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mainIdx, setMainIdx] = useState(0);
  const [fields, setFields] = useState<Record<string, FieldPick>>({});
  const [lists, setLists] = useState<Record<string, ListPick>>(defaultListPicks());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!pair) return;
    let alive = true;
    setData(null); setErr(null);
    apiFetch(`/api/design-sheets/merge?a=${encodeURIComponent(pair[0])}&b=${encodeURIComponent(pair[1])}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j.error) { setErr(j.error); return; }
        const p = j.data as Preview;
        // ใบหลักเริ่มต้น = ใบที่เปิดก่อน (รหัสเก่ากว่า) — ผู้ใช้สลับได้
        const idx = String(p.a.created_at ?? p.a.code ?? "") <= String(p.b.created_at ?? p.b.code ?? "") ? 0 : 1;
        setData(p); setMainIdx(idx);
      })
      .catch(() => alive && setErr(t("โหลดข้อมูลไม่สำเร็จ", "Could not load")));
    return () => { alive = false; };
  }, [pair, t]);

  const winner = data ? (mainIdx === 0 ? data.a : data.b) : null;
  const loser = data ? (mainIdx === 0 ? data.b : data.a) : null;
  // สลับใบหลัก → ค่าเริ่มต้นของช่องคิดใหม่ (ใบหลักว่าง = ใช้ใบรอง)
  useEffect(() => { if (winner && loser) setFields(defaultFieldPicks(winner, loser)); }, [winner, loser]);

  const brandName = (id: unknown) => data?.brands.find((b) => b.id === id)?.name ?? (id ? "—" : "");
  const show = (key: string, r: Row): string => {
    const def = MERGE_FIELDS.find((f) => f.key === key)!;
    if (def.cost) {
      if (def.cols.every((c) => isEmptyValue(r[c]))) return "";
      return data?.canCost ? t("มีข้อมูลต้นทุน", "Has costing") : t("มีข้อมูลต้นทุน (ไม่มีสิทธิ์ดู)", "Has costing (hidden)");
    }
    if (key === "presentation") return isEmptyValue(r.presentation) ? "" : t("มีหน้าพรีเซนต์", "Has presentation");
    const v = r[def.cols[0]];
    if (key === "brand_id") return brandName(v);
    if (key === "status") return statusMeta?.map[String(v)]?.label ?? String(v ?? "");
    return isEmptyValue(v) ? "" : String(v);
  };

  const pickOf = (key: string) => fields[key] ?? "winner";
  const sides = (i: number) => (i === mainIdx ? "winner" : "loser") as FieldPick;
  const lCode = String(loser?.code ?? "");
  const resultText = (key: string): string => {
    if (!winner || !loser) return "";
    const p = pickOf(key);
    if (p === "both") return joinText(winner[key], loser[key], lCode) ?? "";
    return show(key, p === "winner" ? winner : loser);
  };

  const codesOf = (r: Row | null) => {
    if (!r) return [] as string[];
    const arr = Array.isArray(r.parent_sku_codes) ? (r.parent_sku_codes as unknown[]).map(String) : [];
    if (r.parent_sku_code && !arr.includes(String(r.parent_sku_code))) arr.unshift(String(r.parent_sku_code));
    return arr;
  };
  const countOf = (key: string, i: number) => (data ? (i === 0 ? data.counts.a : data.counts.b)[key] ?? 0 : 0);
  const winIdx = mainIdx, loseIdx = 1 - mainIdx;
  const total = (key: string) => (lists[key] === "main" ? countOf(key, winIdx) : countOf(key, winIdx) + countOf(key, loseIdx));
  const summary = useMemo(() => MERGE_LISTS.map((l) => `${l.label()} ${total(l.key)}`).join(" · "),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lists, data, mainIdx]);

  const doMerge = async () => {
    if (!winner || !loser) return;
    setBusy(true);
    try {
      const r = await apiFetch("/api/design-sheets/merge", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "merge", winner_id: winner.id, loser_id: loser.id, fields, lists }),
      });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("รวมใบงานไม่สำเร็จ", "Merge failed"));
      const { mergeId, winnerCode, loserCode } = j.data as { mergeId: string; winnerCode: string; loserCode: string };
      setConfirm(false);
      onDone?.(String(winner.id));
      onClose();
      toast.action(t(`รวม ${loserCode} เข้า ${winnerCode} แล้ว`, `Merged ${loserCode} into ${winnerCode}`), t("ย้อนการรวม", "Undo merge"), async () => {
        const u = await undoSheetMerge(mergeId);
        if (u.ok) { toast.success(t(`แยก ${loserCode} กลับมาแล้ว`, `${loserCode} restored`)); onDone?.(null); }
        else toast.error(u.msg || t("ย้อนไม่สำเร็จ", "Undo failed"));
      }, { ms: 15000 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("รวมใบงานไม่สำเร็จ", "Merge failed"));
    } finally { setBusy(false); }
  };

  // ── 1 ใบ: เลือกอีกใบก่อน ──
  if (!pair) {
    return (
      <DesignSheetPickerModal open onClose={onClose}
        title={t("รวมกับใบงานไหน?", "Merge with which sheet?")} confirmText={t("เลือกใบนี้", "Choose")}
        onConfirm={(s) => {
          if (s.id === ids[0]) { toast.error(t("เลือกใบอื่นที่ไม่ใช่ใบเดิม", "Pick a different sheet")); return; }
          setPair([ids[0], s.id]);
        }} />
    );
  }

  const seg = (opts: [string, string][], cur: string, onPick: (v: string) => void, disabled = false) => (
    <div className={`inline-flex overflow-hidden rounded-md border border-slate-300 ${disabled ? "opacity-50" : ""}`}>
      {opts.map(([v, label]) => (
        <button key={v} type="button" disabled={disabled} onClick={() => onPick(v)}
          className={`px-2 py-1 text-xs ${cur === v ? "bg-sky-100 font-medium text-sky-800" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
      ))}
    </div>
  );
  const cellCls = (on: boolean) => `min-w-0 truncate rounded px-2 py-1 text-sm ${on ? "border border-sky-300 bg-sky-50 text-slate-800" : "border border-transparent text-slate-400"}`;

  return (
    <>
      <ERPModal open onClose={onClose} size="xl" storageKey="design-sheet-merge"
        title={t("รวมใบงานซ้ำ", "Merge duplicate sheets")}
        description={t("เลือกใบหลัก (เก็บรหัสนี้) แล้วเลือกว่าแต่ละช่องจะใช้ค่าจากใบไหน", "Pick the main sheet (its code is kept), then choose each field")}
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={!data} onClick={() => setConfirm(true)} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50">
              <Icon value="i:stack" /> {t("รวมใบงาน", "Merge sheets")}
            </button>
          </div>
        }>
        {err && <div className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
        {!data && !err && <div className="py-10 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>}
        {data && winner && loser && (
          <div className="space-y-4">
            {/* หัว 2 ใบ + สลับใบหลัก */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              {[data.a, data.b].map((r, i) => (
                <div key={String(r.id)} className={`${i === 1 ? "sm:order-3" : ""} rounded-xl px-3 py-2 ${i === mainIdx ? "border-2 border-sky-500" : "border border-slate-200"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{String(r.code)}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] ${i === mainIdx ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-500"}`}>
                      {i === mainIdx ? t("ใบหลัก (เก็บรหัสนี้)", "Main (code kept)") : t("จะถูกรวมเข้า", "Will be merged in")}
                    </span>
                  </div>
                  <div className="truncate text-xs text-slate-500">{String(r.name ?? "")}</div>
                </div>
              ))}
              <button type="button" onClick={() => setMainIdx(1 - mainIdx)} className="justify-self-center rounded-md border border-slate-300 px-2 py-1 text-xs sm:order-2">
                <Icon value="i:arrows-exchange" /> {t("สลับใบหลัก", "Swap main")}
              </button>
            </div>

            {/* ช่องข้อมูล */}
            <div>
              <div className="hidden grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_170px] gap-2 border-b border-slate-200 pb-1 text-xs text-slate-400 sm:grid">
                <span>{t("ช่อง", "Field")}</span><span>{String(data.a.code)}</span><span>{String(data.b.code)}</span><span>{t("ใช้ค่าจาก", "Use value from")}</span>
              </div>
              {MERGE_FIELDS.map((f) => {
                const p = pickOf(f.key);
                const locked = !!f.cost && !data.canCost;
                const opts: [string, string][] = [["0", t("ซ้าย", "Left")], ["1", t("ขวา", "Right")]];
                if (f.long) opts.push(["both", t("ทั้งคู่", "Both")]);
                const cur = p === "both" ? "both" : String(p === "winner" ? mainIdx : 1 - mainIdx);
                const va = show(f.key, data.a), vb = show(f.key, data.b);
                if (!va && !vb) return null;
                return (
                  <div key={f.key} className="grid grid-cols-1 gap-1 border-b border-slate-100 py-2 sm:grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_170px] sm:items-center sm:gap-2">
                    <span className="text-xs font-medium text-slate-700">{f.label()}</span>
                    {[va, vb].map((v, i) => (
                      <div key={i} className={cellCls(p === "both" || p === sides(i))} title={v}>
                        <span className="text-[11px] text-slate-400 sm:hidden">{String((i === 0 ? data.a : data.b).code)}: </span>{v || "—"}
                      </div>
                    ))}
                    <span>{seg(opts, cur, (v) => setFields((s) => ({ ...s, [f.key]: v === "both" ? "both" : (Number(v) === mainIdx ? "winner" : "loser") })), locked)}</span>
                  </div>
                );
              })}
              {/* Parent SKU */}
              <div className="grid grid-cols-1 gap-1 border-b border-slate-100 py-2 sm:grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_170px] sm:items-center sm:gap-2">
                <span className="text-xs font-medium text-slate-700">Parent SKU</span>
                {[data.a, data.b].map((r, i) => <div key={i} className={cellCls(true)}>{codesOf(r).join(", ") || "—"}</div>)}
                <span className="text-xs text-slate-400">{t("ตามรายการด้านล่าง", "See lists below")}</span>
              </div>
            </div>

            {/* รายการ */}
            <div>
              <div className="mb-1 text-sm font-medium">{t("รายการ (ค่าเริ่มต้น = ใช้ทั้งหมด ย้ายมารวมในใบหลัก)", "Lists (default: use all, moved into the main sheet)")}</div>
              {MERGE_LISTS.map((l) => (
                <div key={l.key} className="grid grid-cols-1 gap-1 border-b border-slate-100 py-2 sm:grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_170px] sm:items-center sm:gap-2">
                  <span className="text-xs font-medium text-slate-700" title={l.hint()}>{l.label()}</span>
                  {[0, 1].map((i) => <div key={i} className="px-2 text-sm text-slate-600"><span className="text-[11px] text-slate-400 sm:hidden">{String((i === 0 ? data.a : data.b).code)}: </span>{countOf(l.key, i)} {t("รายการ", "items")}</div>)}
                  <span>{seg([["all", t("ใช้ทั้งหมด", "Use all")], ["main", t("เฉพาะใบหลัก", "Main only")]], lists[l.key] ?? "all", (v) => setLists((s) => ({ ...s, [l.key]: v as ListPick })))}</span>
                </div>
              ))}
              <div className="mt-1 text-[11px] text-slate-400">{t("ลิงก์อื่น (ตั๋วงานช่าง · แพทเทิร์น · ไฟล์เวกเตอร์ · กล่อง LINE · บันทึกงาน) ย้ายตามใบหลักอัตโนมัติ", "Other links (pattern tickets, patterns, vector files, LINE inbox, work logs) follow the main sheet")}</div>
            </div>

            {/* ผลลัพธ์ */}
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <div><Icon value="i:check" /> {t(`ผลลัพธ์: เหลือ ${winner.code} ใบเดียว`, `Result: only ${winner.code} remains`)} — {summary}</div>
              <div className="mt-1 text-xs text-emerald-700">
                {t(`ชื่อ: ${resultText("name")} · ${loser.code} ย้ายไปถังขยะ ติดป้าย "รวมเข้า ${winner.code}" · บันทึกประวัติทั้งสองใบ · ย้อนได้ภายใน 30 วัน`,
                  `Name: ${resultText("name")} · ${loser.code} moves to trash marked "merged into ${winner.code}" · logged on both · undo within 30 days`)}
              </div>
            </div>
          </div>
        )}
      </ERPModal>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void doMerge()} loading={busy}
        title={t("ยืนยันรวมใบงาน", "Confirm merge")}
        message={t(`รวม ${loser?.code ?? ""} เข้า ${winner?.code ?? ""}? ใบ ${loser?.code ?? ""} จะไปอยู่ในถังขยะ (ย้อนการรวมได้ภายใน 30 วัน)`,
          `Merge ${loser?.code ?? ""} into ${winner?.code ?? ""}? ${loser?.code ?? ""} goes to trash (undo within 30 days)`)}
        confirmText={t("รวมใบงาน", "Merge")} />
    </>
  );
}
