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
  decideResize, decisionLabel, defaultRule, mergeRules, RESIZE_SIZE_CHOICES, UPLOAD_SPOT_BY_KEY,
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

export { applyResize, fitOriginal, capFileSize, resizeAndCap, canvasToUpload, ORIGINAL_PROXY_MAX_BYTES, resizeResult, resizeResultText, type ResizeResult } from "@/lib/upload-resize-apply";
export { ImageDropBox } from "./drop-box";

export type UploadResize = {
  rule: ImageUploadRule;
  override: ResizeOverride;
  setOverride: (o: ResizeOverride) => void;
  /** สิ่งที่รอบนี้จะทำ (ก่อนถาม) */
  decision: ResizeDecision;
  /** ตัดสินจริงตอนกดอัป — โหมดถามทุกครั้ง = เด้งถาม · ปิดป๊อป = null */
  resolve: () => Promise<ResizeDecision | null>;
  /** ปุ่มขนาด "ตามที่ตั้ง | 800 | 1200 | 1600 | 2400 | ต้นฉบับ" */
  toggle: React.ReactNode;
};

/** fallbackPx = ขนาดเดิมของช่องนี้ (ใช้ตอนแอดมินยังไม่แก้ค่า → ทุกช่องทำงานเหมือนเดิม) */
/** initial = ปุ่มที่เลือกไว้ตอนเปิด (เช่น คลังไฟล์ Artwork เริ่มที่ "ต้นฉบับ") */
export function useUploadResize(spot: UploadSpotKey, opts: { fallbackPx?: number | null; className?: string; initial?: ResizeOverride } = {}): UploadResize {
  const rule = useImageUploadRule(spot);
  const [override, setOverride] = useState<ResizeOverride>(opts.initial ?? "rule");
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

/** ปุ่มขนาดรูปรอบนี้ (ของกลาง) — "ตามที่ตั้ง" = กฎที่แอดมินตั้ง · 800–2400 = ย่อด้านที่ช่องนั้นใช้ไม่เกินเท่านี้ · ต้นฉบับ = ไม่ย่อ
 *  กดปุ่มที่เลือกอยู่ซ้ำ = กลับไปตามที่ตั้ง · ใช้ในทุกช่องอัปรูปผ่าน rz.toggle (เจ้าของสั่ง 2026-12-14) */
export function ResizeToggle({ decision, rule, override, onChange, fallbackPx, className = "" }: {
  decision: ResizeDecision; rule: ImageUploadRule; override: ResizeOverride; onChange: (o: ResizeOverride) => void; fallbackPx?: number | null; className?: string;
}) {
  const t = useT();
  const lang = t("th", "en") as "th" | "en";
  const ruleD = decideResize(rule, "rule", fallbackPx);
  const ruleShort = ruleD.kind === "original" ? t("ต้นฉบับ", "original") : ruleD.kind === "ask" ? t("ถาม", "ask") : ruleD.px == null ? t("ตามช่อง", "per slot") : `${ruleD.px.toLocaleString()}px`;
  const onRule = override === "rule" || override === "resize";
  const seg = (on: boolean, first = false) => `px-2 py-0.5 whitespace-nowrap ${first ? "" : "border-l border-slate-200"} ${on ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-500 hover:bg-slate-50"}`;
  const pick = (o: ResizeOverride) => onChange(override === o ? "rule" : o);
  return (
    <span data-no-save-shortcut className={`inline-flex max-w-full flex-wrap items-center overflow-hidden rounded-md border border-slate-200 bg-white text-[11px] align-middle ${className}`}
      title={t(`ตามที่ตั้งไว้: ${decisionLabel(ruleD, "th")} · กดเลือกขนาดเฉพาะรอบนี้ (ด้าน${UPLOAD_SPOT_BY_KEY[rule.spot]?.side === "long" ? "ยาว" : "กว้าง"})`, `Default: ${decisionLabel(ruleD, "en")} · pick a size for this upload only (${UPLOAD_SPOT_BY_KEY[rule.spot]?.side === "long" ? "long side" : "width"})`)}
      onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-pressed={onRule} className={seg(onRule, true)} onClick={() => onChange("rule")}>{t(`ตามที่ตั้ง ${ruleShort}`, `Default ${ruleShort}`)}</button>
      {RESIZE_SIZE_CHOICES.map((px) => (
        <button key={px} type="button" aria-pressed={override === px} className={seg(override === px)} onClick={() => pick(px)}>{px.toLocaleString()}</button>
      ))}
      <button type="button" aria-pressed={override === "original"} className={seg(override === "original")} onClick={() => pick("original")}>{t("ไม่ย่อขนาด (ต้นฉบับ)", "Don't resize (original)")}</button>
      {decision.kind === "ask" && <span className="border-l border-slate-200 px-1.5 text-slate-400">{decisionLabel(decision, lang)}</span>}
    </span>
  );
}
