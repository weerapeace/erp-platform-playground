"use client";

/**
 * ⚙️ ตั้งค่า "ความพร้อมสินค้า" (รายการ ✓/✕ ใต้ความคืบหน้าในลิ้นชักงาน) — /tasks/settings แท็บ "ความพร้อมสินค้า"
 * ตาราง: แถว = เรื่องที่เช็ก · คอลัมน์ = ค่ากลาง + แต่ละประเภทงาน (ไม่ตั้ง = ใช้ค่ากลาง)
 * บันทึกทันทีที่ติ๊ก (ui_config task_readiness_rules · ประวัติการแก้ลง audit ที่ /api/ui-config) · ติ๊กกลับ = ย้อนได้
 * เจ้าของขอ 2026-11-21
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useCreativeOptions } from "./use-options";
import { DEFAULT_READINESS, MODE_DEFAULT_KEYS, READINESS_DEFS, READINESS_MODES, READINESS_RULES_KEY, readinessHint, readinessModeFor, type ReadinessKey, type ReadinessMode, type ReadinessRules } from "@/lib/task-readiness";
import { InfoHint } from "@/components/info-hint";
import { ListingRuleList } from "./listing-rules-modal";
import { clearReadinessRulesCache, loadReadinessRules } from "./task-readiness-bar";
import { AUTO_REVIEW_KEY, cleanAutoReviewSettings, type AutoReviewSettings } from "@/lib/task-auto-review";

/** สวิตช์กฎ "ความพร้อม 8/8 → ย้ายไปรอตรวจ อัตโนมัติ" (ui_config task_auto_review · เปลี่ยนแล้วลง audit ที่ /api/ui-config) */
function AutoReviewSwitch({ showToast }: { showToast: (m: string) => void }) {
  const t = useT();
  const [s, setS] = useState<AutoReviewSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    apiFetch(`/api/ui-config?key=${AUTO_REVIEW_KEY}`).then((r) => r.json()).then((j) => setS(cleanAutoReviewSettings(j?.value ?? j?.data?.value ?? null))).catch(() => setS(cleanAutoReviewSettings(null)));
  }, []);
  const toggle = async () => {
    if (!s) return;
    const next = { ...s, enabled: !s.enabled };
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: AUTO_REVIEW_KEY, value: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      setS(next); showToast(next.enabled ? t("เปิดกฎย้ายอัตโนมัติแล้ว", "Auto-move on") : t("ปิดกฎย้ายอัตโนมัติแล้ว", "Auto-move off"));
    } catch (e) { setErr(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 flex items-start gap-3">
      <button type="button" role="switch" aria-checked={!!s?.enabled} disabled={!s || busy} onClick={toggle}
        className={`mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors ${s?.enabled ? "bg-emerald-500" : "bg-slate-300"} disabled:opacity-50`}>
        <span className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${s?.enabled ? "translate-x-4" : "translate-x-0.5"}`} />
      </button>
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-800">{t("ความพร้อมครบ → ย้ายไป \"รอตรวจ\" อัตโนมัติ", "Fully ready → move to \"Need review\" automatically")}</div>
        <div className="text-xs text-slate-500">{t("งานที่ผูกสินค้าและผ่านทุกข้อด้านล่าง (ไม่นับข้อลงร้าน) ย้ายจากรอคิว/กำลังทำ ไปรอตรวจเอง + แจ้งผู้ตรวจ + ลงประวัติงาน · เช็กตอนบันทึกสินค้า และทุกวัน 09:00 · ไปข้างหน้าอย่างเดียว (ความพร้อมตกทีหลัง = ป้ายเตือนบนการ์ด ไม่ย้ายกลับ) · ย้ายกลับเองได้ตามปกติ", "Tasks linked to a product that pass every check below (platform listing excluded) move to review, notify the reviewer and log history · checked on product save and daily 09:00 · forward only")}</div>
        {err && <div className="text-xs text-red-600 mt-1">{err}</div>}
      </div>
    </div>
  );
}

export function ReadinessRulesManager({ showToast }: { showToast: (m: string) => void }) {
  const t = useT();
  const { taskTypes } = useCreativeOptions();
  const [rules, setRules] = useState<ReadinessRules | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { loadReadinessRules(true).then(setRules); }, []);

  const save = async (next: ReadinessRules, msg: string) => {
    setSaving(true); setErr(null);
    try {
      const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: READINESS_RULES_KEY, value: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      setRules(next); clearReadinessRulesCache(); showToast(msg);
    } catch (e) { setErr(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSaving(false); }
  };

  if (!rules) return <p className="text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>;
  const def = rules.default ?? DEFAULT_READINESS;
  const toggleIn = (list: ReadinessKey[], k: ReadinessKey) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const setDefault = (k: ReadinessKey) => save({ ...rules, default: toggleIn(def, k) }, t("บันทึกค่ากลางแล้ว", "Default saved"));
  // ประเภทที่ยังไม่ติ๊กเอง = ชุดเริ่มต้นของวิธีเช็ก (เพิ่มสี/แก้ไขสี) หรือค่ากลาง
  const baseFor = (type: string): ReadinessKey[] => MODE_DEFAULT_KEYS[readinessModeFor(rules, type)] ?? def;
  const setType = (type: string, k: ReadinessKey) => save({ ...rules, byType: { ...rules.byType, [type]: toggleIn(rules.byType[type] ?? baseFor(type), k) } }, t("บันทึกแล้ว", "Saved"));
  // เปลี่ยนวิธีเช็ก → ล้างข้อที่ติ๊กเองของประเภทนั้น (ใช้ชุดเริ่มต้นของวิธีใหม่) · เปลี่ยนกลับได้ทุกเมื่อ (ลงประวัติที่ /api/ui-config)
  const setMode = (type: string, mode: ReadinessMode) => {
    const bt = { ...rules.byType }; delete bt[type];
    void save({ ...rules, byType: bt, modeByType: { ...(rules.modeByType ?? {}), [type]: mode } }, t("เปลี่ยนวิธีเช็กแล้ว", "Check mode changed"));
  };
  const resetType = (type: string) => { const bt = { ...rules.byType }; delete bt[type]; void save({ ...rules, byType: bt }, t("กลับไปใช้ค่ากลางแล้ว", "Back to default")); };

  return (
    <div className="space-y-3">
      <AutoReviewSwitch showToast={showToast} />
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{t("ความพร้อมสินค้า (ยังขาดอะไร)", "Product readiness (what's missing)")}</h3>
        <p className="text-xs text-slate-500">{t("เลือกเรื่องที่ลิ้นชักงานจะเช็กใต้ความคืบหน้า · โชว์เฉพาะงานที่ผูก Parent SKU · ประเภทงานที่ไม่ได้ตั้ง = ใช้ค่ากลาง · ไม่ติ๊กเลย = ไม่โชว์แถบ · ช่องเลือกใต้ชื่อประเภท = วิธีเช็ก (สินค้าใหม่ = ทั้ง Parent · เพิ่มสี = เฉพาะ SKU สีใหม่ · แก้ไขสี = เช็กว่าแก้แล้ว · ไม่เช็กความพร้อม = งานทั่วไป ไม่มีคะแนน/ป้าย/ย้ายอัตโนมัติ) · กด ⓘ ดูว่าแต่ละข้อเช็กยังไง", "Pick what the task drawer checks under progress · only for tasks linked to a Parent SKU · unset task types use the default · none ticked = bar hidden · the dropdown under each type = check mode · tap ⓘ to see how each check works")}</p>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="text-left font-medium px-3 py-2 min-w-[200px]">{t("เรื่องที่เช็ก", "Check")}</th>
              <th className="font-medium px-2 py-2">{t("ค่ากลาง", "Default")}</th>
              {taskTypes.map((tt) => (
                <th key={tt.value} className="font-medium px-2 py-2 whitespace-nowrap">
                  <div>{tt.label}</div>
                  <select value={readinessModeFor(rules, tt.value)} disabled={saving} onChange={(e) => setMode(tt.value, e.target.value as ReadinessMode)}
                    title={t("วิธีเช็ก", "Check mode")} className="mt-0.5 rounded border border-slate-200 bg-white px-1 py-0.5 text-[10.5px] font-normal text-slate-600">
                    {READINESS_MODES.map((m) => <option key={m.key} value={m.key}>{t(m.label, m.label_en)}</option>)}
                  </select>
                  {rules.byType[tt.value]
                    ? <button type="button" disabled={saving} onClick={() => resetType(tt.value)} className="text-[10px] text-violet-600 hover:underline">{t("ใช้ค่ากลาง", "Use default")}</button>
                    : <span className="text-[10px] text-slate-400">{readinessModeFor(rules, tt.value) === "none" ? t("(ไม่เช็ก)", "(off)") : MODE_DEFAULT_KEYS[readinessModeFor(rules, tt.value)] ? t("(ชุดเริ่มต้น)", "(preset)") : t("(ตามค่ากลาง)", "(default)")}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {READINESS_DEFS.map((d) => (
              <tr key={d.key} className="border-t border-slate-100">
                <td className="px-3 py-1.5"><div className="text-slate-700 flex items-center gap-1">{t(d.label, d.label_en)}<InfoHint label={t("เช็กยังไง", "How it's checked")}>{d.hint}{readinessHint(d.key, "add_color") !== d.hint && <><br /><b className="font-medium">{t("งานเพิ่มสี", "Add color")}:</b> {readinessHint(d.key, "add_color")}</>}</InfoHint></div><div className="text-[10px] text-slate-400">{d.hint}</div></td>
                <td className="text-center"><input type="checkbox" disabled={saving} checked={def.includes(d.key)} onChange={() => setDefault(d.key)} /></td>
                {taskTypes.map((tt) => {
                  const own = rules.byType[tt.value];
                  // วิธี "ไม่เช็กความพร้อม" (งานอื่น ๆ) = ไม่มีข้อเช็ก → ล็อกช่องติ๊ก
                  if (readinessModeFor(rules, tt.value) === "none") return <td key={tt.value} className="text-center text-slate-300" title={t("ประเภทนี้ไม่เช็กความพร้อม", "This type has no readiness check")}>–</td>;
                  return <td key={tt.value} className="text-center"><input type="checkbox" disabled={saving} className={own ? "" : "opacity-40"} checked={(own ?? baseFor(tt.value)).includes(d.key)} onChange={() => setType(tt.value, d.key)} /></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* กฎข้อลงแพลตฟอร์ม แยกตามวิธีเช็ก (เจ้าของเลือก 2027-01-01 ข้อ 5) — ข้อความชุดเดียวกับป๊อป "ดูกฎ" ในงาน */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
        <h3 className="text-sm font-semibold text-slate-800">{t("ชุด ② ลงแพลตฟอร์ม เช็กอะไรบ้าง", "Set ② Listing: what's checked")}</h3>
        <p className="text-xs text-slate-500">{t("ใช้กฎตามวิธีเช็กที่เลือกไว้ให้แต่ละประเภทงานในตารางด้านบน", "Each task type uses the rules of its check mode in the table above")}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {READINESS_MODES.filter((m) => m.key !== "none").map((m) => (
            <div key={m.key}>
              <p className="text-xs font-medium text-slate-700">{t(m.label, m.label_en)}</p>
              <p className="text-[11px] text-slate-400">{taskTypes.filter((tt) => readinessModeFor(rules, tt.value) === m.key).map((tt) => tt.label).join(", ") || t("ยังไม่มีประเภทงานที่ใช้", "No task type uses this")}</p>
              <ListingRuleList mode={m.key} />
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs font-medium text-slate-700">{t("ใช้กับทุกแบบ", "Applies to all")}</p>
        <ListingRuleList mode="common" />
      </div>
    </div>
  );
}
