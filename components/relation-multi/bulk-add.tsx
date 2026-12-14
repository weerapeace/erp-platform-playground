"use client";

/**
 * ป๊อป "เพิ่มหลายรหัส" ของตาราง SKU ลูก (เจ้าของเลือก 2026-12-14 ข้อ 1 — ทำทั้ง 2 แบบเป็นแท็บ)
 *   ① ช่วงเลข: KCPB018-09 ถึง -15 · ② วางรายชื่อสี: 1 บรรทัด = 1 สี (เข้าช่อง Color Th) รหัสไล่เลขต่อจากตัวล่าสุด
 *   เช็กรหัสซ้ำก่อนสร้าง (ในรุ่นนี้ + ทั้งระบบผ่าน check-code กลาง) → ตัวซ้ำข้าม ไม่สร้าง
 *   ชื่อสีซ้ำกับที่มีอยู่ = แค่เตือนสีส้ม (สร้างได้)
 *   สร้างผ่านเส้นทางเดิม POST /api/master-v2/<module> ทีละแถว (สิทธิ์ + audit ของกลาง) · ราคาคัดลอกจากตัวล่าสุดเหมือนปุ่มไล่เลข
 *   เสร็จแล้วมีปุ่ม "ย้อนกลับ" = ย้ายตัวที่เพิ่งสร้างลงถังขยะ (ลบแบบเก็บไว้ก่อน)
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";

type Row = Record<string, unknown>;
type Tab = "range" | "lines";
const MAX = 60;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function ChildBulkAddModal({ moduleKey, fk, matchValue, titleField, parentCode, existing, onDone, onClose }: {
  moduleKey: string;
  fk: string;
  matchValue: string | number;
  titleField: string;
  parentCode: string;
  /** ลูกทั้งหมดของรุ่นนี้ (โหลดทุกแถวก่อนเปิด) */
  existing: Row[];
  /** สร้างเสร็จ — ส่ง id ที่สร้างได้ (ไว้ย้อนกลับ) + จำนวนที่ข้าม */
  onDone: (createdIds: string[], skipped: number) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("range");
  const re = useMemo(() => new RegExp(`^${esc(parentCode)}-(\\d+)$`, "i"), [parentCode]);
  // เลขล่าสุด + จำนวนหลัก (เหมือนปุ่มไล่เลข 🔢)
  const { max, width, latest } = useMemo(() => {
    let mx = 0, w = 2; let lt: Row | undefined;
    for (const r of existing) {
      const m = re.exec(String(r[titleField] ?? "").trim());
      if (!m) continue;
      const n = parseInt(m[1], 10);
      w = Math.max(w, m[1].length);
      if (n >= mx) { mx = n; lt = r; }
    }
    return { max: mx, width: w, latest: lt };
  }, [existing, re, titleField]);
  const pad = (n: number) => String(n).padStart(width, "0");

  const [from, setFrom] = useState(pad(max + 1));
  const [to, setTo] = useState(pad(max + 5));
  const [lines, setLines] = useState("");

  const existingCodes = useMemo(() => new Set(existing.map((r) => String(r[titleField] ?? "").trim().toUpperCase())), [existing, titleField]);
  const existingColors = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of existing) { const v = String(r.color_th ?? "").trim(); if (v) m.set(v.toLowerCase(), String(r[titleField] ?? "")); }
    return m;
  }, [existing, titleField]);

  // รายการที่จะสร้าง
  const plan = useMemo(() => {
    const out: { code: string; color_th: string }[] = [];
    if (tab === "range") {
      const a = parseInt(from, 10), b = parseInt(to, 10);
      if (!isFinite(a) || !isFinite(b) || a < 0 || b < a) return out;
      for (let n = a; n <= b && out.length < MAX; n++) out.push({ code: `${parentCode}-${pad(n)}`, color_th: "" });
    } else {
      const names = lines.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, MAX);
      names.forEach((nm, i) => out.push({ code: `${parentCode}-${pad(max + 1 + i)}`, color_th: nm }));
    }
    return out;
  }, [tab, from, to, lines, parentCode, max, width]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tooMany = tab === "range" && (parseInt(to, 10) - parseInt(from, 10) + 1) > MAX;

  // เช็กรหัสซ้ำทั้งระบบ (check-code กลาง) — หน่วงนิดกันยิงถี่ตอนพิมพ์
  const [taken, setTaken] = useState<Record<string, string>>({});   // code → รหัสที่ชน
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const need = plan.map((p) => p.code).filter((c) => !existingCodes.has(c.toUpperCase()) && !(c in taken));
    if (!need.length) return;
    let alive = true;
    const h = window.setTimeout(async () => {
      setChecking(true);
      const got: Record<string, string> = {};
      await Promise.all(need.map(async (c) => {
        try {
          const j = await apiFetch(`/api/master-v2/${moduleKey}/check-code?code=${encodeURIComponent(c)}`).then((r) => r.json());
          got[c] = j?.duplicate?.code ? String(j.duplicate.code) : "";
        } catch { got[c] = ""; }
      }));
      if (alive) { setTaken((p) => ({ ...p, ...got })); setChecking(false); }
    }, 350);
    return () => { alive = false; window.clearTimeout(h); };
  }, [plan, existingCodes, moduleKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  const seen = new Map<string, number>();
  const rows = plan.map((p) => {
    const dupCode = existingCodes.has(p.code.toUpperCase()) || !!taken[p.code];
    const key = p.color_th.toLowerCase();
    const dupInList = key ? (seen.get(key) ?? 0) > 0 : false;
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
    const dupColorOf = key ? existingColors.get(key) : undefined;
    return { ...p, dupCode, dupColor: dupInList || !!dupColorOf, dupColorOf };
  });
  const toCreate = rows.filter((r) => !r.dupCode);
  const skipCount = rows.length - toCreate.length;

  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const create = async () => {
    if (!toCreate.length) return;
    setSaving(true); setErr("");
    const price: Record<string, unknown> = {};
    for (const f of ["list_price", "fake_price"]) { const v = latest?.[f]; if (v != null && v !== "" && Number(v) > 0) price[f] = v; }
    const ids: string[] = []; let skip = skipCount;
    for (let i = 0; i < toCreate.length; i++) {
      const r = toCreate[i];
      setProgress(`${i + 1}/${toCreate.length}`);
      const body: Record<string, unknown> = { [fk]: matchValue, [titleField]: r.code, is_active: true, ...price };
      if (r.color_th) body.color_th = r.color_th;
      try {
        const res = await apiFetch(`/api/master-v2/${moduleKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) { skip++; if (!err) setErr(String(j.error ?? `HTTP ${res.status}`)); continue; }
        const id = j?.data?.id ?? j?.id;
        if (id) ids.push(String(id));
      } catch { skip++; }
    }
    setSaving(false); setProgress("");
    onDone(ids, skip);
  };

  const tabBtn = (k: Tab, label: string) => (
    <button type="button" onClick={() => setTab(k)}
      className={`h-7 px-3 text-[12px] font-medium ${k === "lines" ? "border-l border-slate-200" : ""} ${tab === k ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50"}`}>{label}</button>
  );

  return (
    <ERPModal open onClose={onClose} size="md" title={t("เพิ่มรหัส SKU ลูกหลายตัว", "Add several child SKUs")}
      description={t(`ต่อจากตัวล่าสุด ${parentCode}-${pad(max)} · สูงสุด ${MAX} ตัวต่อครั้ง`, `Continues after ${parentCode}-${pad(max)} · up to ${MAX} at a time`)}
      hasUnsavedChanges={!!lines.trim()} closeOnBackdrop={!saving}
      footer={
        <div className="flex items-center gap-2 w-full">
          {err && <span className="text-[12px] text-rose-600 truncate">{err}</span>}
          <div className="flex-1" />
          <button type="button" onClick={onClose} disabled={saving} className="h-8 px-3 text-sm text-slate-600 hover:bg-slate-100 rounded-md">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void create()} disabled={saving || !toCreate.length || checking}
            className="h-8 px-4 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-40">
            {saving ? t(`กำลังสร้าง ${progress}…`, `Creating ${progress}…`)
              : skipCount ? t(`สร้าง ${toCreate.length} ตัว (ข้าม ${skipCount})`, `Create ${toCreate.length} (skip ${skipCount})`)
              : t(`สร้าง ${toCreate.length} ตัว`, `Create ${toCreate.length}`)}
          </button>
        </div>
      }>
      <div className="space-y-3">
        <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
          {tabBtn("range", t("ช่วงเลข", "Number range"))}
          {tabBtn("lines", t("วางรายชื่อสี", "Paste color names"))}
        </div>

        {tab === "range" ? (
          <div className="flex items-center gap-2 flex-wrap text-[13px]">
            <span className="text-slate-500 font-mono">{parentCode}-</span>
            <input value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-label={t("เริ่มที่", "From")}
              className="w-16 h-8 px-2 border border-slate-200 rounded-md text-center" />
            <span className="text-slate-500">{t("ถึง", "to")}</span>
            <input value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-label={t("ถึง", "To")}
              className="w-16 h-8 px-2 border border-slate-200 rounded-md text-center" />
            {tooMany && <span className="text-[12px] text-amber-700">{t(`สร้างได้ครั้งละ ${MAX} ตัว`, `${MAX} at a time`)}</span>}
          </div>
        ) : (
          <div>
            <textarea value={lines} onChange={(e) => setLines(e.target.value)} rows={5} autoFocus
              placeholder={t("ดำ\nน้ำตาลเข้ม\nครีม", "ดำ\nน้ำตาลเข้ม\nครีม")}
              className="w-full px-2.5 py-2 text-[13px] border border-slate-200 rounded-md" />
            <p className="text-[11px] text-slate-500 mt-0.5">{t("1 บรรทัด = 1 สี (เข้าช่อง Color Th) · รหัสไล่เลขต่อจากตัวล่าสุด", "1 line = 1 color (goes into Color Th) · codes continue from the latest")}</p>
          </div>
        )}

        {rows.length > 0 ? (
          <div className="border border-slate-100 rounded-lg divide-y divide-slate-100 max-h-[40vh] overflow-y-auto">
            {rows.map((r) => (
              <div key={r.code} className="flex items-center gap-2 px-2.5 py-1.5 text-[12.5px]">
                <span className={`font-mono ${r.dupCode ? "text-slate-400 line-through" : "text-slate-700"}`}>{r.code}</span>
                {r.color_th && <span className={r.dupColor ? "text-amber-600 font-medium" : "text-slate-600"}>{r.color_th}</span>}
                <span className="flex-1" />
                {r.dupCode
                  ? <span className="text-[11px] text-rose-600">{t("รหัสมีอยู่แล้ว — ข้าม", "Code already exists — skipped")}</span>
                  : r.dupColor
                    ? <span className="text-[11px] text-amber-600 inline-flex items-center gap-1"><Icon name="warning" size={11} />{r.dupColorOf ? t(`ชื่อสีเหมือน ${r.dupColorOf}`, `Same color name as ${r.dupColorOf}`) : t("ชื่อสีซ้ำในรายการ", "Repeated in this list")}</span>
                    : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-slate-400 text-center py-4">{tab === "range" ? t("ใส่ช่วงเลขให้ถูก (เลขแรก ≤ เลขท้าย)", "Enter a valid range (first ≤ last)") : t("วางรายชื่อสี 1 บรรทัดต่อ 1 สี", "Paste one color name per line")}</p>
        )}
        {checking && <p className="text-[11px] text-slate-400">{t("กำลังเช็กรหัสซ้ำ…", "Checking for duplicate codes…")}</p>}
      </div>
    </ERPModal>
  );
}
