"use client";
/**
 * ป้ายราคาปุ่ม AI (ของกลาง · เจ้าของสั่ง 2026-12-14) — วางข้างทุกปุ่มที่กดให้ AI ทำผ่าน API
 *
 *   <AiPriceTag k="ai.avatar_part_name" />
 *       แอดมิน (admin.paid_services): ~฿0.06/ครั้ง · Sonnet 5.5 · เครดิต Claude  (ม่วง = เครดิต Claude · ส้ม = เงินบาท)
 *                                     ชี้ (PC) / แตะ (มือถือ) = ยอดฟีเจอร์นี้เดือนนี้ + จำนวนครั้ง
 *       พนักงาน: ไม่เห็นเงิน — "ใช้ได้อีก N ครั้ง" เมื่อมีโควตา/งบแบบหยุด · ไม่มีขีดจำกัด = ไม่โชว์อะไร
 *       ผู้ดูแลปิดฟีเจอร์ = ป้าย "AI ปิดอยู่"
 *     times={n}  กดครั้งเดียวทำหลายรอบ (เช่น ทั้งคิว 5 รูป) → ราคา × n
 *
 *   const aiCost = useAiCostNotice("ai.x")
 *     หลัง AI ตอบสำเร็จ: await aiCost.notify(จำนวนครั้งที่สำเร็จ, "ข้อความแจ้งเดิม")
 *       แอดมิน = แจ้งมุมจอ "… · ครั้งนี้ ฿0.058 (เครดิต Claude)" (ราคาจริงจากบันทึกการใช้) แล้วคืน true
 *       คนอื่น = ไม่แจ้ง คืน false (หน้าแจ้ง success เดิมของตัวเองต่อ) · ทุกคน: ป้ายรีเฟรช "ใช้ได้อีก N ครั้ง"
 *
 *   useAiPrice("ai.x") → AiPriceInfo | null  (เช่น ใส่ราคารวมในข้อความยืนยันก่อนกดทำหลายรายการ)
 *
 * ข้อมูลจาก /api/ai/price (รวมหลาย key ในคำขอเดียว · จำไว้ 60 วิ) · ราคาคิดจากศูนย์ AI ที่เดียว ห้ามคิดเองในหน้า
 * ฟีเจอร์ AI ใหม่ต้องวางป้ายนี้ (เทสต์ lib/__tests__/ai-price-tag.test.ts) · คู่มือ docs/ai-price-tag.md
 */
import { useEffect, useMemo, useReducer, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { toneClass } from "@/lib/tone";
import { formatAiThb, shortModelLabel, type AiLastCost, type AiPriceInfo } from "@/lib/ai-price";

// ── แคชกลาง + รวมคำขอ (หลายป้ายในหน้าเดียว = ยิงครั้งเดียว)
const TTL_MS = 60_000;
type Entry = { at: number; info: AiPriceInfo | null };
const cache = new Map<string, Entry>();
const subs = new Map<string, Set<() => void>>();
const inflight = new Set<string>();
const queue = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

const idOf = (k: string, place?: string | null) => (place ? `${k}@@${place}` : k);
const splitId = (id: string) => { const i = id.indexOf("@@"); return i < 0 ? { k: id, place: "" } : { k: id.slice(0, i), place: id.slice(i + 2) }; };
const ping = (id: string) => subs.get(id)?.forEach((f) => f());

async function flush() {
  timer = null;
  const ids = [...queue]; queue.clear();
  const byPlace = new Map<string, string[]>();
  for (const id of ids) { const { k, place } = splitId(id); byPlace.set(place, [...(byPlace.get(place) ?? []), k]); }
  await Promise.all([...byPlace.entries()].map(async ([place, keys]) => {
    let data: Record<string, AiPriceInfo> = {};
    try {
      const qs = new URLSearchParams({ keys: keys.join(",") }); if (place) qs.set("place", place);
      const res = await apiFetch(`/api/ai/price?${qs}`);
      if (res.ok) data = ((await res.json()) as { data?: Record<string, AiPriceInfo> }).data ?? {};
    } catch { /* โหลดไม่ได้ = ไม่โชว์ป้าย (ปุ่มยังใช้ได้ตามปกติ) */ }
    for (const k of keys) { const id = idOf(k, place); inflight.delete(id); cache.set(id, { at: Date.now(), info: data[k] ?? null }); ping(id); }
  }));
}
function want(id: string) {
  const hit = cache.get(id);
  if ((hit && Date.now() - hit.at < TTL_MS) || inflight.has(id)) return;
  inflight.add(id); queue.add(id);
  if (!timer) timer = setTimeout(() => void flush(), 30);
}
/** ล้างแคชป้าย (ไม่ใส่ k = ทุกป้าย) → ป้ายที่เปิดอยู่โหลดใหม่ */
export function invalidateAiPrice(k?: string) {
  for (const id of [...cache.keys()]) if (!k || splitId(id).k === k) { cache.delete(id); ping(id); }
}

/** ข้อมูลป้ายของฟีเจอร์ (null = กำลังโหลด / โหลดไม่ได้) */
export function useAiPrice(k: string, place?: string | null): AiPriceInfo | null {
  const id = idOf(k, place);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const f = () => { bump(); want(id); };
    const set = subs.get(id) ?? new Set(); set.add(f); subs.set(id, set);
    want(id);
    return () => { set.delete(f); };
  }, [id]);
  return cache.get(id)?.info ?? null;
}

export function AiPriceTag({ k, place, times = 1, className = "" }: { k: string; place?: string | null; times?: number; className?: string }) {
  const t = useT();
  const info = useAiPrice(k, place);
  const [open, setOpen] = useState(false);
  if (!info) return null;
  const chip = "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-4";
  if (!info.on) return <span className={`${chip} ${toneClass("neutral")} ${className}`} data-ai-price="off">{t("AI ปิดอยู่", "AI is off")}</span>;
  const c = info.cost;
  if (c) {
    const n = Math.max(1, Math.round(times));
    const price = formatAiThb(c.per_call_thb * n);
    const each = n > 1 ? t(` (${n} ครั้ง)`, ` (${n} runs)`) : t("/ครั้ง", "/run");
    const model = shortModelLabel(c.model);
    const credit = c.credit ? t("เครดิต Claude", "Claude credit") : "";
    const month = t(`เดือนนี้ ${c.month_calls.toLocaleString()} ครั้ง · ${formatAiThb(c.month_thb)}`, `This month: ${c.month_calls.toLocaleString()} runs · ${formatAiThb(c.month_thb)}`);
    const tip = [
      t(`ราคาประมาณ${c.source === "history" ? " (เฉลี่ยจากที่ใช้จริง)" : " (ยังไม่เคยใช้ ประมาณจากทะเบียน)"}`, `Estimated price${c.source === "history" ? " (average of real runs)" : " (not used yet, estimated)"}`),
      month + (credit ? ` · ${credit}` : ""),
      t("ตั้งรุ่น/งบได้ที่ ศูนย์ AI ที่เสียเงิน", "Change model/budget in the paid AI center"),
    ].join("\n");
    const tone = c.credit ? "border-violet-200 bg-violet-50 text-violet-700" : toneClass("warning");
    return (
      <button type="button" onClick={() => setOpen((v) => !v)} title={tip} aria-expanded={open} data-ai-price="cost"
        className={`${chip} ${tone} hover:brightness-95 ${className}`}>
        <Icon name="coin" />
        <span className="truncate">~{price}{each}{model && ` · ${model}`}{credit && ` · ${credit}`}{open && ` · ${month}`}</span>
      </button>
    );
  }
  if (info.remaining !== null) {
    const r = info.remaining.toLocaleString();
    return (
      <span className={`${chip} ${toneClass(info.remaining > 0 ? "neutral" : "warning")} ${className}`} data-ai-price="quota">
        {info.shared ? t(`ใช้ได้อีกประมาณ ${r} ครั้ง (งบรวมของทีม)`, `About ${r} runs left (team budget)`) : t(`ใช้ได้อีก ${r} ครั้ง`, `${r} runs left`)}
      </span>
    );
  }
  return null;
}

/** แจ้งราคาจริงหลัง AI ทำเสร็จ (ข้อ 2 ที่เจ้าของเลือก) — ดูคำอธิบายบนสุดของไฟล์ */
export function useAiCostNotice(k: string, place?: string | null) {
  const t = useT();
  const toast = useToast();
  return useMemo(() => ({
    notify: async (calls = 1, doneMsg?: string): Promise<boolean> => {
      const known = cache.get(idOf(k, place))?.info;
      invalidateAiPrice(k);
      if (known && !known.cost) return false;   // ไม่ใช่แอดมิน = ไม่ต้องถามราคา
      try {
        const qs = new URLSearchParams({ last: k, n: String(Math.max(1, calls)) }); if (place) qs.set("place", place);
        const res = await apiFetch(`/api/ai/price?${qs}`);
        if (!res.ok) return false;
        const d = ((await res.json()) as { data?: AiLastCost | null }).data;
        if (!d) return false;
        const money = formatAiThb(d.thb) + (d.credit ? t(" (เครดิต Claude)", " (Claude credit)") : "");
        const head = doneMsg ?? t("AI ทำเสร็จแล้ว", "AI finished");
        toast.info(`${head} · ${d.calls > 1 ? t(`${d.calls} ครั้ง รวม ${money}`, `${d.calls} runs, total ${money}`) : t(`ครั้งนี้ ${money}`, `This run: ${money}`)}`);
        return true;
      } catch { return false; }
    },
  }), [k, place, t, toast]);
}
