"use client";
/**
 * แท็บ "ขนาดรูปตอนอัปโหลด" ในหน้า /master/storage-rules — ตั้งต่อจุด: ย่อ / ไม่ย่อ / ถามทุกครั้ง · ขนาด px · คุณภาพ %
 *   แก้แล้วบันทึกทันที + ปุ่มย้อนกลับในแจ้งผลมุมจอ · "กลับค่าเริ่มต้น" ต่อแถว · ประวัติการแก้ (audit) ด้านล่าง
 *   ดูได้ทุกคนที่เข้าหน้าได้ · แก้ได้ = assets.manage
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { ActivityFeed, type ActivityEntry } from "@/components/activity-feed";
import { UPLOAD_SPOT_BY_KEY, type ImageUploadRule, type ResizeRuleMode, type UploadSpotKey } from "@/lib/image-upload-rules";
import { loadImageUploadRules, setCachedImageUploadRules } from "@/components/upload-resize";

const MODES: { key: ResizeRuleMode; th: string; en: string }[] = [
  { key: "resize", th: "ย่อ", en: "Resize" },
  { key: "none", th: "ไม่ย่อ", en: "Original" },
  { key: "ask", th: "ถามทุกครั้ง", en: "Ask" },
];

type Patch = { mode?: ResizeRuleMode; max_px?: number | null; quality?: number };

export function ImageUploadRulesPanel() {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canEdit = can("assets.manage" as Parameters<typeof can>[0]);
  const [rules, setRules] = useState<ImageUploadRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<ActivityEntry[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setRules(await loadImageUploadRules(true)); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const loadHistory = useCallback(async () => {
    setHistLoading(true);
    try {
      const j = await apiFetch(`/api/audit-logs?${new URLSearchParams({ entity_type: "erp_image_upload_rules", limit: "100" })}`).then((r) => r.json());
      setHistory((j.data ?? []) as ActivityEntry[]);
    } catch { setHistory([]); }
    finally { setHistLoading(false); }
  }, []);
  useEffect(() => { if (showHistory) void loadHistory(); }, [showHistory, loadHistory]);

  const apply = (r: ImageUploadRule) => {
    setRules((rs) => { const next = rs.map((x) => (x.spot === r.spot ? r : x)); setCachedImageUploadRules(next); return next; });
    if (showHistory) void loadHistory();
  };

  const send = async (spot: UploadSpotKey, patch: Patch | "reset"): Promise<ImageUploadRule | null> => {
    setBusy(spot);
    try {
      const res = await apiFetch(`/api/image-upload-rules/${spot}`, patch === "reset"
        ? { method: "DELETE" }
        : { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      apply(j.data as ImageUploadRule);
      return j.data as ImageUploadRule;
    } catch (e) { toast.error((e as Error).message); return null; }
    finally { setBusy(null); }
  };

  // บันทึก + ปุ่มย้อนกลับ (กลับเป็นค่าก่อนแก้ · ถ้าเดิมเป็นค่าเริ่มต้น = ลบแถว)
  const save = async (before: ImageUploadRule, patch: Patch | "reset") => {
    const label = t(UPLOAD_SPOT_BY_KEY[before.spot].label, UPLOAD_SPOT_BY_KEY[before.spot].label_en);
    const ok = await send(before.spot, patch);
    if (!ok) return;
    toast.undo(patch === "reset" ? t(`${label}: กลับค่าเริ่มต้นแล้ว`, `${label}: reset to default`) : t(`${label}: บันทึกแล้ว`, `${label}: saved`), async () => {
      await send(before.spot, before.is_default ? "reset" : { mode: before.mode, max_px: before.max_px, quality: before.quality });
    });
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorState title={t("โหลดค่าตั้งไม่สำเร็จ", "Could not load settings")} hint={error} onRetry={load} />;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="hidden md:grid grid-cols-[1.7fr_1.6fr_7rem_6rem_7.5rem] gap-3 px-4 py-2 text-[11px] text-slate-400 border-b border-slate-100">
          <span>{t("จุดที่อัปรูป", "Upload spot")}</span><span>{t("ตอนอัป", "On upload")}</span><span>{t("ขนาดสูงสุด", "Max size")}</span><span>{t("คุณภาพ", "Quality")}</span><span />
        </div>
        {rules.map((r) => <RuleRow key={r.spot} rule={r} canEdit={canEdit} busy={busy === r.spot} onSave={(p) => void save(r, p)} />)}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[12px] text-slate-600 space-y-1">
        <p className="flex items-start gap-1.5"><Icon name="info" className="mt-0.5 shrink-0" />{t("ตอนอัปแต่ละครั้ง ผู้ใช้กดสลับ “ย่อ / ต้นฉบับ” ได้เฉพาะรอบนั้น — ค่าที่นี่คือค่าเริ่มต้น", "Each upload has a “Resize / Original” switch for that upload only — these are the defaults")}</p>
        <p className="pl-5">{t("“ไม่ย่อ” = เก็บไฟล์ตัวเต็ม แต่ช่องส่วนใหญ่ส่งได้ไม่เกิน ~4 MB ต่อรูป — ไฟล์ใหญ่กว่านั้นระบบลดให้พอดีและบอกบนจอ (ตัวจัดรูปสินค้าส่งตัวเต็มได้ถึง 20 MB) · หน้าเว็บยังเปิดเร็ว เพราะระบบย่อตอนแสดงผลอยู่แล้ว", "“Original” keeps the full file, but most slots accept ~4 MB per image — larger files are reduced to fit with a notice (the product router sends up to 20 MB) · pages stay fast since images are resized when shown")}</p>
        <p className="pl-5">{t("คุณภาพ 85% = ค่าที่ใช้อยู่ · สูงขึ้นคมขึ้นแต่ไฟล์ใหญ่ขึ้น · ใช้กับ JPG/WebP (PNG ไม่มีผล) · รูปที่อัปไปแล้วไม่เปลี่ยน", "85% quality = current · higher is sharper but larger · applies to JPG/WebP (not PNG) · existing images don't change")}</p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <button type="button" onClick={() => setShowHistory((v) => !v)} className="w-full flex items-center justify-between px-4 py-2.5 text-[13px] font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5"><Icon value="i:history" />{t("ประวัติการแก้", "Change history")}</span>
          <Icon value={showHistory ? "i:chevron-up" : "i:chevron-down"} />
        </button>
        {showHistory && <div className="px-4 pb-3"><ActivityFeed entries={history} loading={histLoading} compact emptyMessage={t("ยังไม่มีใครแก้ค่า — ทุกจุดใช้ค่าเริ่มต้น", "No changes yet — every spot uses its default")} /></div>}
      </div>
    </div>
  );
}

function RuleRow({ rule, canEdit, busy, onSave }: { rule: ImageUploadRule; canEdit: boolean; busy: boolean; onSave: (p: Patch | "reset") => void }) {
  const t = useT();
  const def = UPLOAD_SPOT_BY_KEY[rule.spot];
  const [px, setPx] = useState(rule.max_px == null ? "" : String(rule.max_px));
  const [q, setQ] = useState(String(rule.quality));
  useEffect(() => { setPx(rule.max_px == null ? "" : String(rule.max_px)); setQ(String(rule.quality)); }, [rule.max_px, rule.quality]);
  const disabled = !canEdit || busy;
  const commitPx = () => {
    const v = px.trim() === "" ? null : Number(px);
    if (v === rule.max_px) return;
    if (v == null && !def.allowAuto) { setPx(String(rule.max_px ?? "")); return; }
    onSave({ max_px: v });
  };
  const commitQ = () => { const v = Number(q); if (v !== rule.quality) onSave({ quality: v }); };
  const seg = (on: boolean) => `h-8 px-2.5 text-[12px] ${on ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-500 hover:bg-slate-50"} disabled:opacity-60`;

  return (
    <div className="grid grid-cols-1 md:grid-cols-[1.7fr_1.6fr_7rem_6rem_7.5rem] gap-2 md:gap-3 px-4 py-3 border-b border-slate-100 last:border-b-0 md:items-center">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-slate-800">{t(def.label, def.label_en)}</p>
        <p className="text-[11px] text-slate-400 leading-snug">{t(def.hint, def.hint_en)}</p>
      </div>
      <div className="inline-flex w-fit overflow-hidden rounded-lg border border-slate-200">
        {MODES.map((m, i) => (
          <button key={m.key} type="button" disabled={disabled} onClick={() => rule.mode !== m.key && onSave({ mode: m.key })}
            className={`${seg(rule.mode === m.key)} ${i > 0 ? "border-l border-slate-200" : ""}`}>{t(m.th, m.en)}</button>
        ))}
      </div>
      <div className="flex items-center gap-2 md:block">
        <span className="md:hidden w-20 text-[11px] text-slate-400">{t("ขนาดสูงสุด", "Max size")}</span>
        {rule.mode === "none" ? <span className="text-[12px] text-slate-400">{t("ต้นฉบับ", "Original")}</span> : (
          <span className="inline-flex items-center gap-1">
            <input type="number" inputMode="numeric" min={400} max={8000} step={100} value={px} disabled={disabled}
              placeholder={def.allowAuto ? t("ตามช่อง", "Per slot") : ""}
              onChange={(e) => setPx(e.target.value)} onBlur={commitPx} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              className="w-20 h-8 px-2 text-[12px] border border-slate-200 rounded-md disabled:bg-slate-50" />
            <span className="text-[11px] text-slate-400">px</span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 md:block">
        <span className="md:hidden w-20 text-[11px] text-slate-400">{t("คุณภาพ", "Quality")}</span>
        {rule.mode === "none" ? <span className="text-[12px] text-slate-400">—</span> : (
          <span className="inline-flex items-center gap-1">
            <input type="number" inputMode="numeric" min={50} max={100} step={5} value={q} disabled={disabled}
              onChange={(e) => setQ(e.target.value)} onBlur={commitQ} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              className="w-16 h-8 px-2 text-[12px] border border-slate-200 rounded-md disabled:bg-slate-50" />
            <span className="text-[11px] text-slate-400">%</span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 md:justify-end">
        {rule.is_default
          ? <span className="text-[11px] text-slate-400">{t("ค่าเริ่มต้น", "Default")}</span>
          : <>
              <span className="text-[11px] text-slate-400 truncate" title={rule.updated_at ? new Date(rule.updated_at).toLocaleString("th-TH") : ""}>{rule.updated_by ?? t("แก้แล้ว", "Changed")}</span>
              {canEdit && <button type="button" disabled={busy} onClick={() => onSave("reset")} title={t("กลับค่าเริ่มต้น", "Reset to default")}
                className="h-7 px-2 text-[11px] border border-slate-200 rounded-md text-slate-600 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap">{t("ค่าเริ่ม", "Reset")}</button>}
            </>}
      </div>
    </div>
  );
}
