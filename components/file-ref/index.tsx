"use client";
/**
 * เปิดดูไฟล์จาก "ที่อยู่ไฟล์กลาง" (ref) — ของกลาง · รูปแบบ ref: lib/file-ref.ts
 *   const urls = useFileRefUrls([d.bill_doc_r2_key, d.receipt_doc_r2_key]);   // { [ref]: url | null | undefined }
 *   undefined = กำลังขอลิงก์ · null = เปิดไม่ได้ (ไม่มีสิทธิ์/ไม่มีไฟล์) · string = ใช้ใน <img src> / <a href> ได้เลย
 *
 * R2 key → ลิงก์ /api/r2-image ทันที (ไม่ต้องรอ) · Supabase → ขอลิงก์ชั่วคราวจาก /api/files/sign (ตรวจสิทธิ์ตามหมวด)
 * จำลิงก์ไว้ในหน้า (ใช้ซ้ำจนใกล้หมดอายุ) และรวมคำขอหลายไฟล์เป็นครั้งเดียว
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { parseFileRef } from "@/lib/file-ref";

const SIGNED_REUSE_MS = 8 * 60 * 1000;   // ลิงก์อยู่ได้ 10 นาที — ใช้ซ้ำไม่เกิน 8 นาที
const cache = new Map<string, { url: string | null; at: number }>();
const inflight = new Map<string, Promise<void>>();

const r2Url = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}`;

const SIGNED_TTL_MS = 9.5 * 60 * 1000;   // ลิงก์เก่ายังเปิดได้ (ใช้ระหว่างรอลิงก์ใหม่ ไม่ให้รูป/โมเดลหายวูบ)

/** ลิงก์เดิมที่ยังไม่หมดอายุจริง (เกินช่วงใช้ซ้ำแล้วก็ได้) — ใช้ระหว่างขอลิงก์ใหม่ */
function staleUrl(ref: string): string | null | undefined {
  const k = knownUrl(ref);
  if (k !== undefined) return k;
  const hit = cache.get(ref);
  return hit && hit.url && Date.now() - hit.at < SIGNED_TTL_MS ? hit.url : undefined;
}

/** ลิงก์ที่รู้ได้ทันที (R2 / มีในความจำ) — ไม่รู้ = undefined */
function knownUrl(ref: string): string | null | undefined {
  const p = parseFileRef(ref);
  if (!p) return null;
  if (p.provider === "r2") return r2Url(p.key);
  const hit = cache.get(ref);
  return hit && Date.now() - hit.at < SIGNED_REUSE_MS ? hit.url : undefined;
}

async function signRefs(refs: string[]): Promise<void> {
  const todo = refs.filter((r) => !inflight.has(r));
  if (todo.length) {
    const job = (async () => {
      try {
        const j = await apiFetch("/api/files/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refs: todo }) }).then((r) => r.json());
        const data = (j?.data ?? {}) as Record<string, string | null>;
        for (const r of todo) cache.set(r, { url: data[r] ?? null, at: Date.now() });
      } catch {
        for (const r of todo) cache.set(r, { url: null, at: Date.now() - SIGNED_REUSE_MS + 15_000 });   // ลองใหม่ได้ใน 15 วิ
      } finally { for (const r of todo) inflight.delete(r); }
    })();
    for (const r of todo) inflight.set(r, job);
  }
  await Promise.all(refs.map((r) => inflight.get(r)).filter(Boolean));
}

export function useFileRefUrls(refs: (string | null | undefined)[]): Record<string, string | null | undefined> {
  const list = useMemo(() => [...new Set(refs.map((r) => String(r ?? "").trim()).filter(Boolean))], [refs.join("\n")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tick, bump] = useState(0);
  // ลิงก์ Supabase หมดอายุ ~10 นาที → ขอใหม่เองก่อนหมด (เดิมขอครั้งเดียว เปิดหน้าทิ้งไว้แล้วรูป/โมเดลหาย — เจอที่แอปจัดร้าน 2026-12-02)
  const need = list.filter((r) => knownUrl(r) === undefined);
  const needKey = need.join("\n");

  useEffect(() => {
    if (!need.length) return;
    let alive = true;
    void signRefs(need).then(() => { if (alive) bump((n) => n + 1); });
    return () => { alive = false; };
  }, [needKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ตั้งเวลาให้ render ใหม่ตอนลิงก์ถึงเวลาต่ออายุ (หน้าเปิดทิ้งไว้เฉย ๆ ก็ต่อเอง)
  useEffect(() => {
    let soonest = Infinity;
    for (const r of list) {
      const hit = cache.get(r);
      if (hit && parseFileRef(r)?.provider !== "r2") soonest = Math.min(soonest, hit.at + SIGNED_REUSE_MS - Date.now());
    }
    if (!Number.isFinite(soonest)) return;
    const t = setTimeout(() => bump((n) => n + 1), Math.max(1000, soonest + 50));
    return () => clearTimeout(t);
  }, [list, tick]);

  const out: Record<string, string | null | undefined> = {};
  for (const r of list) out[r] = staleUrl(r);
  return out;
}

/** ไฟล์เดียว */
export function useFileRefUrl(ref: string | null | undefined): string | null | undefined {
  const s = String(ref ?? "").trim();
  return useFileRefUrls([s])[s];
}

/**
 * ตัวแปลง ref → ลิงก์ แบบเรียกตอน render ได้เลย (ไม่ต้องรวบรวมรายการ ref ล่วงหน้า) — เหมาะกับหน้าที่ ref อยู่ลึกในข้อมูล
 *   const fileUrl = useFileRefResolver();
 *   <img src={fileUrl(k)} />   // R2 = ลิงก์ทันที · Supabase = undefined ระหว่างขอลิงก์ แล้ว render ใหม่เอง · เปิดไม่ได้ = undefined
 * ref ที่เรียกระหว่าง render ถูกรวมขอลิงก์ครั้งเดียวหลัง render (ใช้ความจำ/คำขอร่วมกับ useFileRefUrls)
 */
export function useFileRefResolver(): (ref: string | null | undefined) => string | undefined {
  const [, bump] = useState(0);
  const seen = useRef<Set<string>>(new Set());
  seen.current = new Set();   // เก็บใหม่ทุก render
  useEffect(() => {
    const need = [...seen.current].filter((r) => knownUrl(r) === undefined);
    if (!need.length) return;
    let alive = true;
    void signRefs(need).then(() => { if (alive) bump((n) => n + 1); });
    return () => { alive = false; };
  });
  return (ref) => {
    const s = String(ref ?? "").trim();
    if (!s) return undefined;
    const u = knownUrl(s);
    if (u === undefined) seen.current.add(s);
    return u ?? undefined;
  };
}

/** ขอลิงก์แบบ async (ใช้นอก render เช่น ดึงไฟล์ไปแปลงก่อนส่ง LINE) · เปิดไม่ได้ = null */
export async function getFileRefUrl(ref: string | null | undefined): Promise<string | null> {
  const s = String(ref ?? "").trim();
  if (!s) return null;
  const k = knownUrl(s);
  if (k !== undefined) return k;
  await signRefs([s]);
  return knownUrl(s) ?? null;
}

/** ดึงไฟล์จาก ref มาเป็น Blob (R2 ผ่าน /api/r2-image · Supabase ผ่านลิงก์ชั่วคราว) · ไม่ได้ = null */
export async function fetchFileRefBlob(ref: string | null | undefined): Promise<Blob | null> {
  const url = await getFileRefUrl(ref);
  if (!url) return null;
  try {
    const r = parseFileRef(String(ref))?.provider === "r2" ? await apiFetch(url) : await fetch(url);
    return r.ok ? await r.blob() : null;
  } catch { return null; }
}
