"use client";
/**
 * ✂️ ป๊อปถามค่าเล็ก ๆ (แทน window.prompt ของเบราว์เซอร์ — เจ้าของสั่ง 2026-11-30 "ใช้ pop ของกลาง")
 *   ใช้ ERPModal (ของกลาง) · หลายช่องในป๊อปเดียว (เช่น กว้าง × ยาว × จำนวน) · ตรวจค่าก่อนกดตกลง · Enter = ตกลง
 *   const [ask, askNode] = useAsk();  const v = await ask({ title, fields: [...] });  if (v) ...   แล้ววาง {askNode} ในหน้า
 * ใช้ที่: components/fabric-lay (pattern-editor · fabric-modal)
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";

export type AskField = {
  key: string; label: string; type: "number" | "text" | "textarea"; value: string | number;
  min?: number; max?: number; step?: number; suffix?: string; placeholder?: string;
  /** ตัวเลือกให้กดเลือก (ช่องข้อความ) */ list?: string[];
  /** ความกว้างช่องในแถว (ช่องสั้น ๆ วางเรียงกัน) */ narrow?: boolean;
};
export type AskSpec = { title: string; description?: string; fields: AskField[]; okLabel?: string; validate?: (v: Record<string, string>) => string | null };

export function useAsk(): [(spec: AskSpec) => Promise<Record<string, string> | null>, ReactNode] {
  const [spec, setSpec] = useState<AskSpec | null>(null);
  const done = useRef<((v: Record<string, string> | null) => void) | null>(null);
  const ask = useCallback((s: AskSpec) => new Promise<Record<string, string> | null>((res) => { done.current?.(null); done.current = res; setSpec(s); }), []);
  const finish = (v: Record<string, string> | null) => { done.current?.(v); done.current = null; setSpec(null); };
  return [ask, <AskModal key={spec?.title ?? "none"} spec={spec} onDone={finish} />];
}

function AskModal({ spec, onDone }: { spec: AskSpec | null; onDone: (v: Record<string, string> | null) => void }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!spec) return;
    setVals(Object.fromEntries(spec.fields.map((f) => [f.key, String(f.value ?? "")]))); setErr(null);
    const t = setTimeout(() => { first.current?.focus(); first.current?.select(); }, 60);
    return () => clearTimeout(t);
  }, [spec]);
  if (!spec) return null;
  const ok = () => {
    for (const f of spec.fields) {
      const v = (vals[f.key] ?? "").trim();
      if (f.type === "number") {
        const n = Number(v);
        if (!v || !Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) { setErr(`${f.label} ต้องเป็นตัวเลข${f.min != null && f.max != null ? ` ${f.min}–${f.max}` : ""}`); return; }
      } else if (!v) { setErr(`ใส่${f.label}`); return; }
    }
    const trimmed = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, v.trim()]));
    const e = spec.validate?.(trimmed);
    if (e) { setErr(e); return; }
    onDone(trimmed);
  };
  return (
    <ERPModal open onClose={() => onDone(null)} title={spec.title} description={spec.description} size="sm" zIndex={80}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={() => onDone(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ยกเลิก</button>
        <button type="button" onClick={ok} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">{spec.okLabel ?? "ตกลง"}</button>
      </div>}>
      <form className="flex flex-wrap items-end gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); ok(); }}>
        {spec.fields.map((f, i) => (
          <label key={f.key} className={f.narrow ? "w-28" : "w-full"}>
            <span className="text-xs text-slate-500">{f.label}</span>
            <span className="mt-1 flex items-center gap-1">
              {f.type === "textarea" ? (
                <textarea value={vals[f.key] ?? ""} rows={4} placeholder={f.placeholder} onChange={(e) => { setVals((v) => ({ ...v, [f.key]: e.target.value })); setErr(null); }}
                  className="w-full rounded-lg border border-slate-200 px-2 py-1.5" />
              ) : (
              <input ref={i === 0 ? first : undefined} type={f.type === "number" ? "number" : "text"} inputMode={f.type === "number" ? "decimal" : undefined}
                min={f.min} max={f.max} step={f.step ?? (f.type === "number" ? "any" : undefined)} placeholder={f.placeholder}
                value={vals[f.key] ?? ""}
                onChange={(e) => { setVals((v) => ({ ...v, [f.key]: e.target.value })); setErr(null); }}
                className={`h-9 w-full rounded-lg border border-slate-200 px-2 ${f.type === "number" ? "text-right tabular-nums" : ""}`} />
              )}
              {f.suffix && <span className="whitespace-nowrap text-xs text-slate-500">{f.suffix}</span>}
            </span>
            {f.list && (
              <span className="mt-1 flex flex-wrap gap-1">
                {f.list.slice(0, 8).map((x) => (
                  <button key={x} type="button" onClick={() => { setVals((v) => ({ ...v, [f.key]: x })); setErr(null); }}
                    className={`h-7 rounded-md border px-2 text-xs ${vals[f.key] === x ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 hover:bg-slate-50"}`}>{x}</button>
                ))}
              </span>
            )}
          </label>
        ))}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        {err && <p className="w-full text-xs text-rose-600">{err}</p>}
      </form>
    </ERPModal>
  );
}
