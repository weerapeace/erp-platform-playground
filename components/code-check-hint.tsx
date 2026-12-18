"use client";

/**
 * 🔤 เช็กรหัสสด ๆ ใต้ช่อง Code (ของกลาง · กฎใน lib/code-rules)
 *   ซ้ำ (ไม่สนตัวเล็ก/ใหญ่) = แดง "ห้ามบันทึก" + ปุ่มดูตัวที่ซ้ำ  ·  พิมพ์เล็ก/ช่องว่าง = เหลือง "บันทึกได้" + ปุ่มแก้ 1 คลิก
 * ใช้: ตัวแก้สินค้ากลาง (MasterCRUD ช่อง code ของ Parent/SKU) + แถวเพิ่ม SKU ในตารางลูก (relation-multi)
 * DB กันซ้ำจริงอยู่แล้ว — ตัวนี้แค่บอกล่วงหน้าตอนพิมพ์ (หน่วง 400ms กันยิงทุกตัวอักษร)
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { codeWarnings, type CodeWarning } from "@/lib/code-rules";
import { useT } from "@/components/i18n";

/** SKU ลูก: parent_* = แม่ที่ตัวซ้ำผูกอยู่ตอนนี้ · siblings = รหัสตระกูลเดียวกันใต้แม่ตัวนั้น (ส่ง ?family= มา) */
export type CodeDupSibling = { id: string; code: string; is_active: boolean; taken: boolean };
export type CodeDup = { id: string; code: string; parent_id?: string | null; parent_code?: string | null; siblings?: CodeDupSibling[] };
export type CodeCheck = { duplicate: CodeDup | null; warnings: CodeWarning[]; checking: boolean };

/** checkUrl = /api/master-v2/<entity>/check-code (ต่อ ?family=… ได้) · enabled=false → ไม่เช็ก (คืนค่าว่าง) */
export function useCodeCheck(checkUrl: string | null, value: string, excludeId?: string | null, enabled = true): CodeCheck {
  const warnings = useMemo(() => (enabled ? codeWarnings(value) : []), [value, enabled]);
  const [duplicate, setDuplicate] = useState<CodeCheck["duplicate"]>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!enabled || !checkUrl || !value.trim()) { setDuplicate(null); setChecking(false); return; }
    let live = true;
    setChecking(true);
    const tm = setTimeout(() => {
      apiFetch(`${checkUrl}${checkUrl.includes("?") ? "&" : "?"}code=${encodeURIComponent(value)}${excludeId ? `&exclude_id=${excludeId}` : ""}`)
        .then((r) => r.json())
        .then((j) => { if (live) setDuplicate((j?.duplicate as CodeCheck["duplicate"]) ?? null); })
        .catch(() => { if (live) setDuplicate(null); })
        .finally(() => { if (live) setChecking(false); });
    }, 400);
    return () => { live = false; clearTimeout(tm); };
  }, [checkUrl, value, excludeId, enabled]);
  return { duplicate, warnings, checking };
}

/** onMoveHere = ตัวที่ซ้ำอยู่ใต้แม่ตัวอื่น → ปุ่ม "ย้ายมาไว้ใต้ <moveHereLabel>" (ผู้เรียกเช็กเองว่าแม่ต่างกันจริง) */
export function CodeCheckMessages({ check, onFix, onViewDup, onMoveHere, moveHereLabel, compact = false }: {
  check: CodeCheck; onFix?: (v: string) => void; onViewDup?: (id: string) => void;
  onMoveHere?: (dup: CodeDup) => void; moveHereLabel?: string; compact?: boolean;
}) {
  const t = useT();
  const { duplicate, warnings } = check;
  if (!duplicate && warnings.length === 0) return null;
  const txt = compact ? "text-[10px]" : "text-[11px]";
  const fix = warnings.length ? warnings[warnings.length - 1].fix : null;   // ตัวสุดท้าย = แก้ครบทุกข้อ (ตัดช่องว่าง + พิมพ์ใหญ่)
  return (
    <div className={`mt-1 space-y-0.5 ${txt}`}>
      {duplicate && (
        <div className="flex items-center gap-1.5 flex-wrap text-red-600">
          <span>{t("⛔ ซ้ำกับ", "⛔ Duplicates")} <b className="font-mono">{duplicate.code}</b> {t("ที่มีอยู่แล้ว (ตัวเล็ก/ใหญ่ถือว่าซ้ำ) — บันทึกไม่ได้", "which already exists (case-insensitive) — can't save")}
            {duplicate.parent_code && <> · {t("ตอนนี้อยู่ใต้แม่", "currently under parent")} <b className="font-mono">{duplicate.parent_code}</b></>}</span>
          {onMoveHere && (
            <button type="button" onClick={(e) => { e.preventDefault(); onMoveHere(duplicate); }}
              className="rounded border border-blue-300 bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700 hover:bg-blue-100">
              {moveHereLabel ? t(`ย้ายมาไว้ใต้ ${moveHereLabel}`, `Move under ${moveHereLabel}`) : t("ย้ายมาไว้ใบนี้", "Move here")}
            </button>
          )}
          {onViewDup && <button type="button" onClick={(e) => { e.preventDefault(); onViewDup(duplicate.id); }} className="underline hover:text-red-700">{t("ดูตัวที่ซ้ำ", "View duplicate")}</button>}
        </div>
      )}
      {warnings.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap text-amber-700">
          <span>⚠ {warnings.map((w) => w.message).join(" · ")} {t("(บันทึกได้)", "(can still save)")}</span>
          {onFix && fix && (
            <button type="button" onClick={(e) => { e.preventDefault(); onFix(fix); }}
              className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-medium hover:bg-amber-100">{t("เปลี่ยนเป็น", "Change to")} <span className="font-mono">{fix}</span></button>
          )}
        </div>
      )}
    </div>
  );
}
