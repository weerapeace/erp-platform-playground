"use client";

/**
 * ⚙️ ตั้งค่าบอทตอบในกลุ่มไลน์ "แจ้งปัญหาออเดอร์" — แท็บ "ตั้งค่าบอท" ในลิ้นชัก "จากไลน์" (แอดมิน)
 * เจ้าของเลือก 2026-11-30 รอบ 3: ข้อความแบบ B (เขียนเองทั้งก้อน + ปุ่มแทรกค่า) + ข้อเสนอ
 *   1 คืนค่าเดิม + ประวัติการแก้ (10 รุ่น · ย้อนกลับในแจ้งผล) · 2 ตัวอย่างข้อความสด 3 กรณี · 3 ตอบแค่ครั้งแรก · 6 แก้ข้อความได้
 *   7 การ์ด + ปุ่ม "เปิดเรื่องเลย" · 8 ถามรหัสสินค้า (เฉพาะสินค้าชำรุด)
 * กติกา/ตัวอย่าง = lib/order-problems (problemBotReplyText — ตัวเดียวกับที่บอทใช้จริง) · API /api/order-ops/problems/line-inbox (?bot=1 · POST action bot)
 * ของกลาง: ToggleSwitch · SaveButton (Ctrl+S) · toast ย้อนกลับ · state-views
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ToggleSwitch } from "@/components/toggle-switch";
import { SaveButton } from "@/components/save-button";
import { LoadingState, ErrorState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import {
  DEFAULT_PROBLEM_BOT, PROBLEM_BOT_VARS, PROBLEM_BOT_WINDOWS, PROBLEM_SKU_ASK_TEXT, problemBotReplyText,
  type ProblemBotCase, type ProblemBotSettings,
} from "@/lib/order-problems";

const API = "/api/order-ops/problems/line-inbox";
type History = { at: string; by: string | null; settings: ProblemBotSettings };
type Case = "found" | "none" | "update";
const CASES: [Case, string][] = [["found", "เจอออเดอร์"], ["none", "ไม่เจอเลข"], ["update", "ส่งเพิ่ม"]];
const SAMPLE: Record<Case, ProblemBotCase> = {
  found: { first: true, added: 0, images: 2, order_no: "2611214HB0T2MC", platform: "Shopee", type: "defect", codes: 1, sku: null, sender: "แอดมินเอ", minutes: 5 },
  none: { first: true, added: 0, images: 1, order_no: null, platform: null, type: null, codes: 0, sku: null, sender: "แอดมินเอ", minutes: 5 },
  update: { first: false, added: 2, images: 3, order_no: "2611214HB0T2MC", platform: "Shopee", type: "defect", codes: 1, sku: "JN-101-BK-M", sender: "แอดมินเอ", minutes: 5 },
};
const when = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const same = (a: ProblemBotSettings, b: ProblemBotSettings) => JSON.stringify(a) === JSON.stringify(b);

export function ProblemBotSettingsPanel() {
  const toast = useToast();
  const [saved, setSaved] = useState<ProblemBotSettings | null>(null);
  const [form, setForm] = useState<ProblemBotSettings>(DEFAULT_PROBLEM_BOT);
  const [history, setHistory] = useState<History[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sample, setSample] = useState<Case>("found");
  const [showHist, setShowHist] = useState(false);
  const firstRef = useRef<HTMLTextAreaElement>(null);
  const updRef = useRef<HTMLTextAreaElement>(null);
  const [focus, setFocus] = useState<"tpl_first" | "tpl_update">("tpl_first");

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch(`${API}?bot=1`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setSaved(j.current); setForm(j.current); setHistory(j.history ?? []);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dirty = !!saved && !same(saved, form);
  const set = <K extends keyof ProblemBotSettings>(k: K, v: ProblemBotSettings[K]) => setForm((f) => ({ ...f, [k]: v }));

  const post = async (settings: ProblemBotSettings) => {
    const r = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "bot", settings }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
    return j as { before: ProblemBotSettings; current: ProblemBotSettings };
  };
  const save = async () => {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      const j = await post(form);
      await load();
      toast.action("บันทึกค่าตั้งบอทแล้ว — ใช้กับข้อความถัดไปในกลุ่ม", "ย้อนกลับ", async () => {
        try { await post(j.before); toast.success("ย้อนเป็นค่าเดิมแล้ว"); void load(); } catch { toast.error("ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 10_000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  // ปุ่มแทรกค่า → ใส่ {ตัวแปร} ตรงเคอร์เซอร์ของช่องที่กำลังแก้
  const insert = (key: string) => {
    const el = focus === "tpl_first" ? firstRef.current : updRef.current;
    const cur = form[focus];
    const at = el ? el.selectionStart ?? cur.length : cur.length;
    const end = el ? el.selectionEnd ?? at : at;
    const next = `${cur.slice(0, at)}{${key}}${cur.slice(end)}`;
    set(focus, next);
    requestAnimationFrame(() => { if (el) { el.focus(); const p = at + key.length + 2; el.setSelectionRange(p, p); } });
  };

  const preview = useMemo(() => problemBotReplyText(form, { ...SAMPLE[sample], minutes: form.window_min }), [form, sample]);
  const askSku = preview?.includes(PROBLEM_SKU_ASK_TEXT) ?? false;

  if (error) return <ErrorState title="โหลดค่าตั้งบอทไม่สำเร็จ" hint={error} onRetry={() => void load()} />;
  if (!saved) return <LoadingState />;

  const area = "w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed";
  const [title, ...rest] = (preview ?? "").split("\n");
  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* ── ซ้าย: ค่าตั้ง ── */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
          <ToggleSwitch on={form.enabled} onChange={(v) => set("enabled", v)} label="บอทตอบในกลุ่ม" />
          <ToggleSwitch on={!form.first_only} onChange={(v) => set("first_only", !v)} disabled={!form.enabled} label="ตอบตอนส่งรูป/ข้อความเพิ่มด้วย (ปิด = ตอบแค่ครั้งแรก)" />
          <ToggleSwitch on={form.ask_sku} onChange={(v) => set("ask_sku", v)} disabled={!form.enabled} label="ถามรหัสสินค้า เมื่อเป็นสินค้าชำรุด" />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            ส่งเพิ่มภายใน
            <select value={form.window_min} onChange={(e) => set("window_min", Number(e.target.value))} className="h-8 rounded-md border border-slate-300 px-2 text-sm">
              {PROBLEM_BOT_WINDOWS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            นาที = เรื่องเดียวกัน
          </label>

          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">ข้อความครั้งแรก</div>
            <textarea ref={firstRef} value={form.tpl_first} onFocus={() => setFocus("tpl_first")} onChange={(e) => set("tpl_first", e.target.value)} rows={6} className={area} />
          </div>
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500">ข้อความตอนส่งเพิ่ม</div>
            <textarea ref={updRef} value={form.tpl_update} onFocus={() => setFocus("tpl_update")} onChange={(e) => set("tpl_update", e.target.value)} rows={4} className={area} disabled={form.first_only} />
          </div>
          <div>
            <div className="mb-1 text-[11px] text-slate-500">แทรกค่าลงช่อง{focus === "tpl_first" ? "ครั้งแรก" : "ส่งเพิ่ม"} (บรรทัดที่ค่าว่าง เช่น ยังไม่รู้ประเภท = ไม่ส่งบรรทัดนั้น)</div>
            <div className="flex flex-wrap gap-1">
              {PROBLEM_BOT_VARS.map((v) => (
                <button key={v.key} type="button" onClick={() => insert(v.key)} className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50">{v.label}</button>
              ))}
            </div>
          </div>
        </div>

        {/* ── ขวา: ตัวอย่างสด 3 กรณี (ข้อเสนอ 2) ── */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1">
            {CASES.map(([k, l]) => (
              <button key={k} type="button" onClick={() => setSample(k)}
                className={`h-7 rounded-full border px-3 text-xs ${sample === k ? "border-sky-400 bg-sky-50 text-sky-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</button>
            ))}
          </div>
          <div className="rounded-xl bg-slate-100 p-3">
            <div className="mb-1 text-[11px] text-slate-500">ตัวอย่างในไลน์</div>
            {!preview ? (
              <p className="text-xs text-slate-500">{!form.enabled ? "(ปิดอยู่ — บอทไม่ตอบ)" : "(ส่งเพิ่ม — บอทไม่ตอบ)"}</p>
            ) : (
              <div className="max-w-xs overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="space-y-0.5 px-3 py-2.5">
                  <div className="text-sm font-medium text-slate-900">{title}</div>
                  {rest.filter((l) => l.trim()).map((l, i) => <div key={i} className="text-xs text-slate-600">{l}</div>)}
                </div>
                <div className="flex gap-1.5 border-t border-slate-100 p-2">
                  <span className="flex-1 rounded-md bg-emerald-600 py-1.5 text-center text-xs font-medium text-white">เปิดเรื่องเลย</span>
                  <span className="flex-1 py-1.5 text-center text-xs text-sky-700">ดูทั้งหมด</span>
                </div>
              </div>
            )}
            {preview && askSku && (
              <div className="mt-2 flex flex-wrap gap-1">
                {["JN-101-BK-M", "JN-102-NV-M"].map((c) => <span key={c} className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] text-slate-700">{c}</span>)}
                <span className="w-full text-[10px] text-slate-400">ปุ่มลัดสินค้าในออเดอร์ (เห็นในไลน์มือถือ · ไลน์ PC พิมพ์ &quot;สินค้า: รหัส&quot;)</span>
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-400">&quot;เปิดเรื่องเลย&quot; = เปิดฟอร์มของเรื่องนั้นในระบบทันที (ต้องล็อกอิน) · การตอบกลับไม่เสียโควตาไลน์</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setForm({ ...DEFAULT_PROBLEM_BOT })} disabled={same(form, DEFAULT_PROBLEM_BOT)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="arrow-back-up" /> คืนค่าเริ่มต้น</button>
        <button type="button" onClick={() => setShowHist((v) => !v)} disabled={!history.length}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="history" /> ประวัติการแก้ ({history.length})</button>
        {dirty && <button type="button" onClick={() => setForm(saved)} className="h-8 px-2 text-xs text-slate-500 underline">ยกเลิกที่แก้</button>}
        <span className="ml-auto" />
        <SaveButton onSave={save} saving={saving} disabled={!dirty} size="sm" label="บันทึกค่าตั้งบอท" />
      </div>
      {showHist && history.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-slate-200 bg-white p-2">
          {history.map((h) => (
            <li key={h.at} className="flex items-center gap-2 text-xs">
              <span className="text-slate-600">{when(h.at)}{h.by ? ` · ${h.by}` : ""}</span>
              <span className="min-w-0 flex-1 truncate text-slate-400">{h.settings.enabled ? h.settings.tpl_first.split("\n")[0] : "(ปิดบอท)"}</span>
              <button type="button" onClick={() => { setForm(h.settings); toast.info("ใส่ค่ารุ่นนี้ในฟอร์มแล้ว — กดบันทึกเพื่อใช้"); }} className="shrink-0 rounded-md border border-slate-200 px-2 py-0.5 text-slate-700 hover:bg-slate-50">ใช้รุ่นนี้</button>
            </li>
          ))}
        </ul>
      )}
      {dirty && <p className="text-[11px] text-amber-700">ยังไม่ได้บันทึก — บอทยังใช้ค่าเดิมอยู่</p>}
    </div>
  );
}
