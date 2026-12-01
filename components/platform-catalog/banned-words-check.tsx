"use client";

// 🚫 เช็กคำต้องห้ามก่อนส่งขึ้นร้าน (ของกลาง · เจ้าของเลือก 2026-12-01 ข้อ 8, 10)
//   useBannedWords()  = คำที่ใช้งานอยู่ (โหลดครั้งเดียวต่อหน้า · เก็บในหน่วยความจำ 5 นาที)
//   WordHitsBanner    = แถบแจ้งคำที่เจอ: ร้านแบน = แดง (ก่อนส่งต้องยืนยัน) · ไม่อยากใช้ = เหลือง · ปุ่ม "แทนด้วยคำแนะนำ" (ถ้าส่ง onReplace มา)
// ใช้ใน: หน้าอัปเดตให้ตรง (match-system-dialog) · ตัวลงสินค้า (add-to-platform-wizard) · คำกลาง lib/banned-words

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { hitsText, type BannedWord, type WordHit } from "@/lib/banned-words";

let cache: { at: number; words: BannedWord[] } | null = null;
let inflight: Promise<BannedWord[]> | null = null;

async function fetchWords(): Promise<BannedWord[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.words;
  inflight ??= apiFetch("/api/platform-catalog/banned-words").then((r) => r.json()).then((j) => {
    const rows = (Array.isArray(j.words) ? j.words : []) as (BannedWord & { is_active?: boolean; deleted_at?: string | null })[];
    const words = rows.filter((w) => w.is_active !== false && !w.deleted_at);
    cache = { at: Date.now(), words };
    return words;
  }).catch(() => [] as BannedWord[]).finally(() => { inflight = null; });
  return inflight;
}

/** คำต้องห้ามที่ใช้งานอยู่ (enabled=false = ยังไม่โหลด) */
export function useBannedWords(enabled = true): BannedWord[] {
  const [words, setWords] = useState<BannedWord[]>(cache?.words ?? []);
  useEffect(() => { if (enabled) void fetchWords().then(setWords); }, [enabled]);
  return words;
}

export function WordHitsBanner({ hits, onReplace, busy, compact }: {
  hits: WordHit[];
  /** แทนด้วยคำแนะนำ (เฉพาะเมื่อมีคำที่มีคำแนะนำ) */
  onReplace?: () => void;
  busy?: boolean;
  compact?: boolean;
}) {
  if (!hits.length) return null;
  const ban = hits.filter((h) => h.kind === "ban");
  const avoid = hits.filter((h) => h.kind === "avoid");
  const canReplace = !!onReplace && hits.some((h) => h.suggestion);
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs ${ban.length ? "border-rose-200 bg-rose-50 text-rose-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
      <div className="flex items-start gap-1.5">
        <Icon value="i:ban" className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-0.5">
          {ban.length > 0 && <div><b className="font-medium">คำที่ร้านแบน:</b> {hitsText(ban)}{compact ? "" : " — ก่อนส่งต้องกดยืนยัน"}</div>}
          {avoid.length > 0 && <div><b className="font-medium">คำที่ไม่อยากใช้:</b> {hitsText(avoid)}</div>}
          {!compact && hits.some((h) => h.suggestion) && (
            <div className="text-[11px] opacity-80">คำแนะนำแทน: {hits.filter((h) => h.suggestion).map((h) => `"${h.word}" → "${h.suggestion}"`).join(" · ")}</div>
          )}
        </div>
        {canReplace && (
          <button type="button" disabled={busy} onClick={onReplace}
            className="h-7 shrink-0 rounded-md border border-current/30 bg-white/70 px-2 text-xs hover:bg-white disabled:opacity-50">{busy ? "กำลังแทน…" : "แทนด้วยคำแนะนำ"}</button>
        )}
      </div>
    </div>
  );
}
