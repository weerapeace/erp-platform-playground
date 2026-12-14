"use client";
/**
 * ขนาดรูปตอนอัปโหลด (ของกลาง ฝั่งหน้าจอ) — อ่านกฎของจุดนั้นจาก /api/image-upload-rules + สวิตช์ "ย่อรอบนี้ / เก็บต้นฉบับ"
 *
 *   const rz = useUploadResize("parent_gallery", { fallbackPx: 1500 });
 *   {rz.toggle}                                   // สวิตช์เล็ก ๆ วางใกล้ปุ่มอัป (ค่าเริ่มตามที่แอดมินตั้ง)
 *   const d = await rz.resolve(); if (!d) return; // โหมด "ถามทุกครั้ง" = เด้งถาม · ปิดป๊อป = null (ยกเลิก)
 *   const file = await applyResize(orig, d, "width");
 *
 * กฎ/ค่าเริ่มต้น: lib/image-upload-rules.ts · ตั้งค่า: /master/storage-rules?tab=image · คู่มือ docs/image-upload-rules.md
 * "เก็บต้นฉบับ" ยังติดเพดานทางส่งไฟล์ของแต่ละช่อง (ส่วนใหญ่ ~4 MB) — ช่องที่ส่งตรงเข้า R2 ไม่ได้ ใช้ fitOriginal() ย่อให้พอดีเพดาน
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { askConfirm } from "@/components/modal/ask-dialog";
import { tr } from "@/lib/lang";
import {
  decideResize, decisionLabel, defaultRule, mergeRules,
  type ImageUploadRule, type ResizeDecision, type ResizeOverride, type UploadSpotKey,
} from "@/lib/image-upload-rules";

// ── แคชกฎทั้งระบบ (โหลดครั้งเดียว · 5 นาที) ──
const TTL = 5 * 60 * 1000;
let cache: { at: number; rules: ImageUploadRule[] } | null = null;
let inflight: Promise<ImageUploadRule[]> | null = null;
const listeners = new Set<(r: ImageUploadRule[]) => void>();

export function loadImageUploadRules(force = false): Promise<ImageUploadRule[]> {
  if (!force && cache && Date.now() - cache.at < TTL) return Promise.resolve(cache.rules);
  if (!force && inflight) return inflight;
  inflight = apiFetch("/api/image-upload-rules").then((r) => r.json())
    .then((j) => (Array.isArray(j?.data) && j.data.length ? (j.data as ImageUploadRule[]) : mergeRules([])))
    .catch(() => cache?.rules ?? mergeRules([]))
    .then((rules) => { cache = { at: Date.now(), rules }; inflight = null; listeners.forEach((fn) => fn(rules)); return rules; });
  return inflight;
}

/** หน้าตั้งค่าบันทึกแล้ว → อัปเดตทุกช่องที่เปิดอยู่ทันที */
export function setCachedImageUploadRules(rules: ImageUploadRule[]) {
  cache = { at: Date.now(), rules };
  listeners.forEach((fn) => fn(rules));
}

/** กฎของจุดนี้ (ก่อนโหลดเสร็จ = ค่าเริ่มต้นในโค้ด → ช่องอัปทำงานได้ทันที ไม่ต้องรอ) */
export function useImageUploadRule(spot: UploadSpotKey): ImageUploadRule {
  const [rule, setRule] = useState<ImageUploadRule>(() => cache?.rules.find((r) => r.spot === spot) ?? defaultRule(spot));
  useEffect(() => {
    let alive = true;
    const on = (rules: ImageUploadRule[]) => { const r = rules.find((x) => x.spot === spot); if (alive && r) setRule(r); };
    listeners.add(on);
    void loadImageUploadRules().then(on);
    return () => { alive = false; listeners.delete(on); };
  }, [spot]);
  return rule;
}

export { applyResize, fitOriginal, capFileSize, resizeAndCap, canvasToUpload, ORIGINAL_PROXY_MAX_BYTES } from "@/lib/upload-resize-apply";

export type UploadResize = {
  rule: ImageUploadRule;
  override: ResizeOverride;
  setOverride: (o: ResizeOverride) => void;
  /** สิ่งที่รอบนี้จะทำ (ก่อนถาม) */
  decision: ResizeDecision;
  /** ตัดสินจริงตอนกดอัป — โหมดถามทุกครั้ง = เด้งถาม · ปิดป๊อป = null */
  resolve: () => Promise<ResizeDecision | null>;
  /** สวิตช์ "ย่อ ≤…px | ต้นฉบับ" */
  toggle: React.ReactNode;
};

/** fallbackPx = ขนาดเดิมของช่องนี้ (ใช้ตอนแอดมินยังไม่แก้ค่า → ทุกช่องทำงานเหมือนเดิม) */
export function useUploadResize(spot: UploadSpotKey, opts: { fallbackPx?: number | null; className?: string } = {}): UploadResize {
  const rule = useImageUploadRule(spot);
  const [override, setOverride] = useState<ResizeOverride>("rule");
  const decision = useMemo(() => decideResize(rule, override, opts.fallbackPx), [rule, override, opts.fallbackPx]);
  const resolve = useCallback(async (): Promise<ResizeDecision | null> => {
    if (decision.kind !== "ask") return decision;
    const label = decision.px == null ? tr("ย่อตามช่อง", "Per-slot size") : tr(`ย่อ ≤${decision.px.toLocaleString()}px`, `Resize ≤${decision.px.toLocaleString()}px`);
    const ok = await askConfirm({
      title: tr("ย่อรูปก่อนอัปไหม?", "Resize before uploading?"),
      message: tr("ย่อ = ไฟล์เล็ก อัปเร็ว หน้าเว็บโหลดไว · เก็บต้นฉบับ = คมเต็มที่ แต่ไฟล์ใหญ่", "Resize = smaller, faster · Original = full sharpness, larger files"),
      confirmText: label, cancelText: tr("เก็บต้นฉบับ", "Keep original"),
    });
    return ok ? { ...decision, kind: "resize" } : { kind: "original" };
  }, [decision]);
  const toggle = <ResizeToggle decision={decision} rule={rule} override={override} onChange={setOverride} fallbackPx={opts.fallbackPx} className={opts.className} />;
  return { rule, override, setOverride, decision, resolve, toggle };
}

/** สวิตช์เล็ก 2 ช่อง — ช่องที่ติดสี = รอบนี้ทำแบบนั้น · กดช่องเดิมซ้ำ = กลับไปตามที่ตั้ง */
export function ResizeToggle({ decision, rule, override, onChange, fallbackPx, className = "" }: {
  decision: ResizeDecision; rule: ImageUploadRule; override: ResizeOverride; onChange: (o: ResizeOverride) => void; fallbackPx?: number | null; className?: string;
}) {
  const t = useT();
  const resizeD = decideResize(rule, "resize", fallbackPx);
  const onResize = decision.kind === "resize";
  const onOriginal = decision.kind === "original";
  const seg = (on: boolean) => `px-2 py-0.5 ${on ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-500 hover:bg-slate-50"}`;
  return (
    <span data-no-save-shortcut className={`inline-flex items-center overflow-hidden rounded-md border border-slate-200 bg-white text-[11px] align-middle ${className}`}
      title={t(`ตามที่ตั้งไว้: ${decisionLabel(decideResize(rule, "rule", fallbackPx), "th")} · กดเลือกเฉพาะรอบนี้`, `Default: ${decisionLabel(decideResize(rule, "rule", fallbackPx), "en")} · click to change for this upload`)}
      onClick={(e) => e.stopPropagation()}>
      <button type="button" className={seg(onResize)} onClick={() => onChange(override === "resize" ? "rule" : "resize")}>{decisionLabel(resizeD, t("th", "en") as "th" | "en")}</button>
      <button type="button" className={`${seg(onOriginal)} border-l border-slate-200`} onClick={() => onChange(override === "original" ? "rule" : "original")}>{t("ต้นฉบับ", "Original")}</button>
      {decision.kind === "ask" && <span className="px-1.5 text-slate-400 border-l border-slate-200">{t("ถามตอนอัป", "Ask")}</span>}
    </span>
  );
}
