"use client";

/**
 * เส้นทางเอกสารของใบสั่งขาย — ของกลาง (เจ้าของเลือก 2026-12-11 · ข้อเสนอ 1, 2, 5)
 *   SoDocPathStrip  — แถบ 6 ช่องสี (เสนอราคา → สั่งขาย → สั่งผลิต → ซื้อวัตถุดิบ → ส่งของ → วางบิล/ใบขาย) · ชี้ค้างดูชื่อขั้น+สถานะ
 *                     PC = ในคอลัมน์ตาราง · มือถือ = เต็มกว้าง (full)
 *   useSoDocPaths   — โหลดเส้นทางทีละชุด (GET /api/so-orders/path?ids=…) หลังตารางขึ้นแล้ว
 *   SoDocPathPanel  — แผงในใบ: ขั้นละบรรทัด (สี · สถานะ · เลขเอกสารกดเปิดได้ · ปุ่มทำขั้นต่อไป)
 *                     ปุ่มใช้ฟังก์ชันเดิมของแต่ละโมดูล ผู้เรียกส่งมาทาง actions (เช่น เปิดใบสั่งผลิต = PATCH open_mo · เปิดใบขาย = ป๊อปเดิม)
 *                     ไม่ส่ง = ใช้ลิงก์ไปหน้าโมดูล (ขอซื้อ /purchasing · วางบิล /billing-notes)
 *   ใช้ที่: /sales/orders (ตาราง + ป๊อปใบ) · components/so-order-drawer (แดชบอร์ดผลิต)
 *   ตัวคิด = lib/so-doc-path (ห้ามคิดสีเองในหน้า) · ไม่มียอดเงิน
 * ของกลาง: apiFetch · useT · Icon
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { DOC_STAGES, DOC_STATE_LABEL, type DocPath, type DocStageKey, type DocStageState } from "@/lib/so-doc-path";

export type { DocPath, DocStageKey } from "@/lib/so-doc-path";

const TONE: Record<DocStageState, { bar: string; dot: string; text: string }> = {
  done: { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-700" },
  now: { bar: "bg-amber-400", dot: "bg-amber-400", text: "text-amber-700" },
  problem: { bar: "bg-rose-500", dot: "bg-rose-500", text: "text-rose-700" },
  todo: { bar: "bg-slate-200", dot: "bg-slate-300", text: "text-slate-400" },
  skip: { bar: "bg-slate-100 border border-dashed border-slate-300", dot: "bg-white border border-dashed border-slate-400", text: "text-slate-400" },
};

/** แถบ 6 ช่อง · path ยังไม่มา = แถบเทาจาง (กำลังโหลด) */
export function SoDocPathStrip({ path, full = false }: { path: DocPath | null | undefined; full?: boolean }) {
  const t = useT();
  return (
    <div className={`flex items-center gap-0.5 ${full ? "w-full" : "w-[7.5rem]"}`} aria-label={t("เส้นทางเอกสาร", "Document path")}>
      {DOC_STAGES.map((s, i) => {
        const st = path?.stages[i];
        const tone = st ? TONE[st.state] : null;
        const title = st ? `${t(s.label, s.label_en)}: ${t(DOC_STATE_LABEL[st.state].th, DOC_STATE_LABEL[st.state].en)}${st.note ? ` · ${t(st.note, st.note_en)}` : ""}` : t(s.label, s.label_en);
        return <span key={s.key} title={title} className={`h-2 flex-1 rounded-sm ${tone ? tone.bar : "bg-slate-100 animate-pulse"}`} />;
      })}
    </div>
  );
}

/** โหลดเส้นทางของหลายใบทีละชุด (ละ 300) — ใช้คู่ SoDocPathStrip */
export function useSoDocPaths(ids: string[], reloadKey: unknown = 0) {
  const [paths, setPaths] = useState<Record<string, DocPath>>({});
  const [error, setError] = useState<string | null>(null);
  const key = useMemo(() => [...new Set(ids)].sort().join(","), [ids]);
  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) { setPaths({}); return; }
    let alive = true;
    setError(null);
    (async () => {
      const acc: Record<string, DocPath> = {};
      for (let i = 0; i < list.length; i += 300) {
        const res = await apiFetch(`/api/so-orders/path?ids=${list.slice(i, i + 300).join(",")}`);
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || "load failed");
        Object.assign(acc, j.data ?? {});
      }
      if (alive) setPaths(acc);
    })().catch((e) => { if (alive) setError(e instanceof Error ? e.message : "error"); });
    return () => { alive = false; };
  }, [key, reloadKey]);
  return { paths, error };
}

export type DocPathAction = { label: string; label_en: string; onClick?: () => void; href?: string };

const DEFAULT_ACTIONS: Partial<Record<DocStageKey, DocPathAction>> = {
  material: { label: "ไปหน้าขอซื้อ", label_en: "Go to purchasing", href: "/purchasing" },
  bill: { label: "ไปวางบิล", label_en: "Go to billing", href: "/billing-notes" },
};

/** แผงเส้นทางของใบเดียว (โหลดเอง) · actions = ปุ่มทำขั้นต่อไป (ฟังก์ชันเดิมของโมดูล) โชว์เฉพาะขั้นที่ยังไม่เสร็จ */
export function SoDocPathPanel({ orderId, actions, reloadKey = 0, className = "" }: {
  orderId: string; actions?: Partial<Record<DocStageKey, DocPathAction | null>>; reloadKey?: unknown; className?: string;
}) {
  const t = useT();
  const [path, setPath] = useState<DocPath | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const load = useCallback(async () => {
    setErr(null);
    try {
      const res = await apiFetch(`/api/so-orders/path?ids=${orderId}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "");
      setPath((j.data ?? {})[orderId] ?? null);
    } catch (e) { setErr(e instanceof Error && e.message ? e.message : t("โหลดเส้นทางเอกสารไม่สำเร็จ", "Couldn't load the document path")); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);
  useEffect(() => { setPath(null); void load(); }, [load, reloadKey, tick]);

  return (
    <section className={`rounded-xl border border-slate-200 bg-white ${className}`}>
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <Icon name="route" />
        <span className="text-sm font-medium text-slate-700">{t("เส้นทางเอกสาร", "Document path")}</span>
        <div className="ml-auto hidden w-40 sm:block"><SoDocPathStrip path={path} full /></div>
      </div>
      {err ? (
        <div className="flex items-center gap-2 px-3 py-3 text-sm text-rose-700">{err}
          <button onClick={() => setTick((n) => n + 1)} className="ml-auto h-7 rounded-md border border-rose-200 px-2 text-xs hover:bg-rose-50">{t("ลองใหม่", "Retry")}</button></div>
      ) : !path ? (
        <div className="space-y-2 px-3 py-3">{DOC_STAGES.map((s) => <div key={s.key} className="h-5 animate-pulse rounded bg-slate-100" />)}</div>
      ) : (
        <ol className="divide-y divide-slate-50">
          {path.stages.map((st, i) => {
            const def = DOC_STAGES[i];
            const tone = TONE[st.state];
            const act = st.state === "done" || st.state === "skip" ? null : (actions?.[st.key] === null ? null : actions?.[st.key] ?? DEFAULT_ACTIONS[st.key] ?? null);
            return (
              <li key={st.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} />
                <span className="w-24 shrink-0 text-sm text-slate-700">{t(def.label, def.label_en)}</span>
                <span className={`shrink-0 text-[11px] font-medium ${tone.text}`}>{t(DOC_STATE_LABEL[st.state].th, DOC_STATE_LABEL[st.state].en)}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-slate-500" title={t(st.note, st.note_en)}>{t(st.note, st.note_en)}</span>
                {st.refs.length > 0 && (
                  <span className="flex max-w-full flex-wrap gap-1">
                    {st.refs.slice(0, 4).map((r) => r.href
                      ? <a key={r.id} href={r.href} target="_blank" rel="noopener noreferrer" className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-blue-700 hover:underline">{r.no}</a>
                      : <span key={r.id} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{r.no}</span>)}
                    {st.refs.length > 4 && <span className="text-[11px] text-slate-400">+{st.refs.length - 4}</span>}
                  </span>
                )}
                {act && (act.onClick
                  ? <button onClick={act.onClick} className="h-7 shrink-0 rounded-md border border-blue-200 px-2 text-xs text-blue-700 hover:bg-blue-50">{t(act.label, act.label_en)}</button>
                  : <a href={act.href} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 shrink-0 items-center rounded-md border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">{t(act.label, act.label_en)} ↗</a>)}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
