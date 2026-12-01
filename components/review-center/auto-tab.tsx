"use client";

/**
 * แท็บ "ตอบอัตโนมัติ" (ข้อเสนอ 2) — โหมด ปิด / ทดลอง / ตอบจริง + กฎเรียงลำดับ (ดาว · มี/ไม่มีข้อความ · ร้าน · แบรนด์ · แม่แบบ)
 * ค่าเริ่ม = ปิด · ทดลอง = ระบบร่างไว้ให้กดส่งเอง · ตอบจริง = ต้องพิมพ์ยืนยัน (ส่งแล้วแก้/ลบไม่ได้)
 * แก้/ลบ/เรียงกฎได้ · บันทึกแล้วย้อนได้จากแจ้งผลมุมจอ · audit ทุกครั้ง
 * + ลองดึงรีวิว Lazada (อ่านอย่างเดียว · เฉพาะผู้ตั้งค่า)
 */
import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  AUTO_MODE_TEXT, autoReplyPlan, REVIEW_PLATFORMS, TEXT_COND_LABEL, type ReviewAutoMode, type ReviewPlatform, type ReviewRule, type ReviewSettings, type ReviewTextCond,
} from "@/lib/review-center";
import { ago, type ReviewData } from "./types";

const newId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function AutoTab({ data, reload }: { data: ReviewData; reload: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<ReviewSettings>(data.settings);
  const [busy, setBusy] = useState(false);
  const [askLive, setAskLive] = useState(false);
  useEffect(() => { setDraft(data.settings); }, [data.settings]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const canEdit = data.can.settings;
  const preview = useMemo(() => autoReplyPlan({ ...draft, mode: draft.mode === "off" ? "trial" : draft.mode }, data.rows, Date.now()).length, [draft, data.rows]);

  const setRule = (i: number, p: Partial<ReviewRule>) => setDraft((d) => ({ ...d, rules: d.rules.map((r, j) => (j === i ? { ...r, ...p } : r)) }));
  const move = (i: number, dir: -1 | 1) => setDraft((d) => {
    const rules = [...d.rules]; const j = i + dir;
    if (j < 0 || j >= rules.length) return d;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    return { ...d, rules };
  });
  const save = async (next: ReviewSettings) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "settings", settings: next }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const prev = j.previous as ReviewSettings;
      reload();
      toast.undo("บันทึกกฎตอบอัตโนมัติแล้ว", async () => {
        await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "settings", settings: prev }) });
        reload();
      });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); setAskLive(false); }
  };
  const trySave = () => (draft.mode === "live" && data.settings.mode !== "live" ? setAskLive(true) : void save(draft));

  if (!canEdit) {
    return <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">ตอบอัตโนมัติตอนนี้: <b>{data.mode_label}</b> · ตั้งกฎได้เฉพาะผู้มีสิทธิ์ตั้งค่า (reviews.settings)</div>;
  }
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="mb-2 text-sm font-medium text-slate-800">โหมด</div>
        <div className="grid gap-2 sm:grid-cols-3">
          {(["off", "trial", "live"] as ReviewAutoMode[]).map((m) => (
            <button key={m} type="button" onClick={() => setDraft((d) => ({ ...d, mode: m }))}
              className={`rounded-lg border p-2.5 text-left ${draft.mode === m ? (m === "live" ? "border-rose-300 bg-rose-50" : "border-blue-300 bg-blue-50") : "border-slate-200 hover:bg-slate-50"}`}>
              <div className="text-sm font-medium text-slate-800">{AUTO_MODE_TEXT[m].label}</div>
              <div className="text-xs text-slate-500">{AUTO_MODE_TEXT[m].hint}</div>
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          ทำกับรีวิวที่ไม่เก่ากว่า
          <input type="number" min={1} max={60} value={draft.max_age_days} onChange={(e) => setDraft((d) => ({ ...d, max_age_days: Math.max(1, Math.min(60, Number(e.target.value) || 7)) }))} className="h-8 w-16 rounded-md border border-slate-200 px-2" /> วัน
          <span className="text-slate-400">· ทำงานหลังดึงรีวิวทุกรอบ (09:00 / 21:00 + กดดึงเอง)</span>
        </div>
        <p className="mt-2 rounded-md bg-slate-50 px-2 py-1.5 text-xs text-slate-600">ถ้าใช้กฎชุดนี้ตอนนี้ จะ{draft.mode === "live" ? "ส่ง" : "ร่าง"}ให้ <b>{preview}</b> รีวิว (ที่ยังไม่ตอบและไม่มีร่าง)</p>
        <p className="mt-1 text-xs text-amber-700"><Icon name="warning" /> ถ้าเปิดตอบอัตโนมัติใน BigSeller / แอป Shopee อยู่ ให้ปิดที่นั่นก่อนเปิด “ตอบจริง” — ร้านให้ตอบได้ครั้งเดียว ใครตอบก่อนได้</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-800">กฎ (ใช้ข้อแรกที่ตรง)</span>
          <button type="button" onClick={() => setDraft((d) => ({ ...d, rules: [...d.rules, { id: newId(), enabled: true, label: "", min: 5, max: 5, text: "any", template_id: null, body: "", platforms: [], brand_ids: [] }] }))}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-3 text-xs hover:bg-slate-50"><Icon name="add" /> เพิ่มกฎ</button>
        </div>
        {draft.rules.length === 0 && <p className="text-xs text-slate-400">ยังไม่มีกฎ</p>}
        {draft.rules.map((r, i) => (
          <div key={r.id} className={`space-y-2 rounded-lg border p-3 ${r.enabled ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50"}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={r.enabled} onChange={(e) => setRule(i, { enabled: e.target.checked })} /> ใช้กฎนี้</label>
              <input value={r.label} onChange={(e) => setRule(i, { label: e.target.value })} placeholder="ชื่อกฎ เช่น 5 ดาว → ขอบคุณ" className="h-8 min-w-[10rem] flex-1 rounded-md border border-slate-200 px-2" />
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="h-8 rounded-md border border-slate-200 px-2 disabled:opacity-30" aria-label="เลื่อนขึ้น">↑</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === draft.rules.length - 1} className="h-8 rounded-md border border-slate-200 px-2 disabled:opacity-30" aria-label="เลื่อนลง">↓</button>
              <button type="button" onClick={() => setDraft((d) => ({ ...d, rules: d.rules.filter((_, j) => j !== i) }))} className="h-8 rounded-md border border-slate-200 px-2 text-rose-600" aria-label="ลบกฎ"><Icon name="delete" /></button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              ดาว
              <select value={r.min} onChange={(e) => setRule(i, { min: Number(e.target.value) })} className="h-8 rounded-md border border-slate-200 px-1">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              ถึง
              <select value={r.max} onChange={(e) => setRule(i, { max: Number(e.target.value) })} className="h-8 rounded-md border border-slate-200 px-1">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              <select value={r.text} onChange={(e) => setRule(i, { text: e.target.value as ReviewTextCond })} className="h-8 rounded-md border border-slate-200 px-2">
                {(Object.keys(TEXT_COND_LABEL) as ReviewTextCond[]).map((k) => <option key={k} value={k}>{TEXT_COND_LABEL[k]}</option>)}
              </select>
              {r.max <= 3 && <span className="text-amber-700">รีวิวแย่ — แนะนำให้คนตอบเอง</span>}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span>ร้าน:</span>
              {REVIEW_PLATFORMS.filter((p) => p.reply).map((p) => (
                <label key={p.key} className="inline-flex items-center gap-1"><input type="checkbox" checked={!r.platforms.length || r.platforms.includes(p.key)}
                  onChange={(e) => { const all = REVIEW_PLATFORMS.filter((x) => x.reply).map((x) => x.key); const cur = r.platforms.length ? r.platforms : all; const next = e.target.checked ? [...new Set([...cur, p.key])] : cur.filter((x) => x !== p.key); setRule(i, { platforms: next.length === all.length ? [] : next as ReviewPlatform[] }); }} /> {p.label}</label>
              ))}
              <span className="text-slate-400">(ร้านอื่นยังตอบจากระบบไม่ได้)</span>
              {Object.keys(data.brands).length > 1 && (
                <select value={r.brand_ids[0] ?? ""} onChange={(e) => setRule(i, { brand_ids: e.target.value ? [e.target.value] : [] })} className="h-8 rounded-md border border-slate-200 px-2">
                  <option value="">ทุกแบรนด์</option>{Object.entries(data.brands).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                </select>
              )}
            </div>
            <div className="space-y-1 text-xs">
              <select value={r.template_id ?? ""} onChange={(e) => setRule(i, { template_id: e.target.value || null })} className="h-8 w-full rounded-md border border-slate-200 px-2">
                <option value="">พิมพ์ข้อความเอง (ด้านล่าง)</option>
                {data.templates.map((q) => <option key={q.id} value={q.id}>แม่แบบ: {q.label || q.body.slice(0, 40)}</option>)}
              </select>
              {r.template_id
                ? <p className="rounded-md bg-slate-50 p-2 text-slate-600 whitespace-pre-wrap">{data.templates.find((q) => q.id === r.template_id)?.body ?? "(แม่แบบนี้ถูกลบแล้ว — จะใช้ข้อความด้านล่างแทน)"}</p>
                : null}
              {!r.template_id || !data.templates.some((q) => q.id === r.template_id) ? (
                <textarea value={r.body} onChange={(e) => setRule(i, { body: e.target.value })} rows={2} maxLength={500} placeholder="ขอบคุณ{customer}มากค่ะ … {brand}" className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm" />
              ) : null}
              <p className="text-slate-400">ตัวแปร: {"{customer}"} = “คุณลูกค้า” · {"{brand}"} = ชื่อแบรนด์ · {"{product}"} = ชื่อสินค้าบนร้าน</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setDraft(data.settings)} disabled={!dirty || busy} className="h-9 rounded-md border border-slate-200 px-3 text-sm disabled:opacity-40">ยกเลิกที่แก้</button>
        <button type="button" onClick={trySave} disabled={!dirty || busy} className="h-9 rounded-md bg-slate-900 px-4 text-sm text-white disabled:opacity-40">{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
      </div>

      <LazadaProbeBox data={data} reload={reload} />

      <ConfirmDialog open={askLive} onClose={() => setAskLive(false)} onConfirm={() => void save(draft)} loading={busy} variant="danger" requireTyped="ตอบจริง"
        title="เปิดตอบอัตโนมัติแบบตอบจริง?" confirmText="เปิดตอบจริง"
        message={`หลังดึงรีวิวรอบถัดไป ระบบจะส่งคำตอบขึ้นร้านทันที (ตอนนี้เข้าเงื่อนไข ${preview} รีวิว) · ลูกค้าเห็นทันที · Shopee ตอบได้ครั้งเดียว แก้/ลบไม่ได้ · แนะนำใช้ “ทดลอง” จนมั่นใจก่อน`} />
    </div>
  );
}

function LazadaProbeBox({ data, reload }: { data: ReviewData; reload: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const shops = data.shops.filter((s) => s.platform === "lazada" && s.connected);
  if (!shops.length) return null;
  const probe = async (brandId: string) => {
    setBusy(brandId);
    try {
      const r = await apiFetch("/api/reviews", { method: "POST", body: JSON.stringify({ action: "lazada_probe", brand_id: brandId }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "ลองไม่สำเร็จ");
      if (j.probe?.ok) toast.success("Lazada ตอบกลับมาแล้ว — แอปมีสิทธิ์อ่านรีวิว"); else toast.error(`Lazada ไม่ให้อ่าน: ${j.probe?.error ?? "-"}`);
      reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
      <div className="mb-1 text-sm font-medium text-slate-800">Lazada (ยังไม่ได้ต่อ)</div>
      <p className="mb-2">กดลองถาม Lazada ว่าแอปเรามีสิทธิ์อ่านรีวิวไหม — อ่านอย่างเดียว ไม่ส่งอะไรขึ้นร้าน · ได้ผลแล้วผู้พัฒนาจะต่อให้ดึงเข้าหน้านี้</p>
      <div className="space-y-1.5">
        {shops.map((s) => {
          const p = data.lazada_probes[s.brand_id];
          return (
            <div key={s.brand_id} className="flex flex-wrap items-center gap-2">
              <span className="w-32 text-slate-800">{data.brands[s.brand_id] ?? "ร้าน"}</span>
              <button type="button" onClick={() => void probe(s.brand_id)} disabled={busy !== null} className="h-8 rounded-md border border-slate-200 px-3 hover:bg-slate-50 disabled:opacity-40">{busy === s.brand_id ? "กำลังลอง…" : "ลองดึงรีวิว Lazada"}</button>
              {p && <span className={p.ok ? "text-emerald-700" : "text-rose-600"}>{p.ok ? "ได้ผล" : `ไม่ได้: ${p.error}`} · {ago(p.at)}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
