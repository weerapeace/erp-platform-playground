"use client";

/**
 * กรอบโหมด "3D สมจริง" (public/real3d) — ใช้ผ่าน AvatarMaker เท่านั้น โหลดตอนกดปุ่มครั้งแรก
 *   ไฟล์โมเดล ~14 MB ขอทีละก้อนจาก /api/avatar-3d/real แล้วเก็บในเครื่อง (Cache API) ครั้งต่อไปไม่ต้องโหลดซ้ำ
 *   เก็บกับบัญชี = real3d-sync · สิทธิ์/รุ่นไฟล์ = lib/avatar3d-real · คู่มือ docs/avatar-3d.md
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { REAL3D_KIT, REAL3D_PART, real3dParts } from "@/lib/avatar3d-real";
import { realNs, startRealSync, type RealWindow } from "./real3d-sync";

type Shell = RealWindow & { REAL_SHELL?: number; REAL_PROGRESS?: (text: string, part: number) => void; REAL_BOOT?: (buf: ArrayBuffer, cfg: { lang: string; ns: string }) => Promise<void> };
const STORE = "real3d-kit";

async function loadKit(step: (part: number) => void, live: () => boolean): Promise<ArrayBuffer> {
  const key = `/real3d-kit/${REAL3D_KIT.version}`;
  let store: Cache | null = null;
  try { store = await caches.open(STORE); const hit = await store.match(key); if (hit) { const b = await hit.arrayBuffer(); if (b.byteLength === REAL3D_KIT.bytes) return b; } } catch { store = null; }
  const n = real3dParts(), out = new Uint8Array(REAL3D_KIT.bytes); let done = 0, next = 0;
  const one = async (i: number, tries = 2): Promise<void> => {
    if (!live()) throw new Error("closed");
    try {
      const r = await apiFetch(`/api/avatar-3d/real?v=${REAL3D_KIT.version}&part=${i}`); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "");
      const b = new Uint8Array(await r.arrayBuffer()); if (b.byteLength !== Math.min(REAL3D_PART, REAL3D_KIT.bytes - i * REAL3D_PART)) throw new Error("");
      out.set(b, i * REAL3D_PART); step(++done / n);
    } catch (e) { if (tries > 0 && live()) return one(i, tries - 1); throw e; }
  };
  await Promise.all([0, 1].map(async () => { while (next < n) await one(next++); }));
  if (store) try { for (const k of await store.keys()) await store.delete(k); await store.put(key, new Response(out)); } catch { /* ที่เก็บในเครื่องเต็ม: รอบหน้าโหลดใหม่ */ }
  return out.buffer;
}

export function Real3dFrame({ userId }: { userId: string }) {
  const t = useT(), { lang } = useLang();
  const frame = useRef<HTMLIFrameElement>(null), life = useRef(0), stop = useRef<(() => void) | null>(null), langNow = useRef(lang);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  langNow.current = lang;

  const onLoad = useCallback(() => {
    const id = ++life.current, win = frame.current?.contentWindow as Shell | null | undefined, live = () => life.current === id;
    stop.current?.(); stop.current = null; setError(null);
    if (!win?.REAL_BOOT) return;
    const say = (p: number) => win.REAL_PROGRESS?.(p >= 1 ? t("กำลังเปิดตัวละคร…", "Opening the character…") : t("กำลังโหลดตัวละคร ครั้งแรกอาจใช้เวลาสักครู่", "Loading the character. The first time can take a moment."), p);
    say(0);
    void (async () => {
      try {
        const buf = await loadKit(say, live); if (!live()) return;
        say(1); await win.REAL_BOOT!(buf, { lang: langNow.current === "en" ? "en" : "th", ns: realNs(userId) });
        if (live()) stop.current = startRealSync(win, userId).stop;
      } catch (e) { if (live()) { console.error("[real3d]", e); setError(e instanceof Error && /[ก-๙]| /.test(e.message) ? e.message : ""); } }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  useEffect(() => { try { (frame.current?.contentWindow as Shell | null)?.REALD?.lang(lang === "en" ? "en" : "th"); } catch { /* ยังไม่เปิด */ } }, [lang]);
  useEffect(() => () => { life.current = -1; stop.current?.(); stop.current = null; }, []);

  return (
    <div className="space-y-2">
      <iframe key={`${userId}-${round}`} ref={frame} onLoad={onLoad} src="/real3d/index.html" title={t("ตัวแต่งตัวละคร 3D สมจริง", "Realistic 3D character creator")}
        className="block h-[min(82dvh,820px)] min-h-[560px] w-full rounded-2xl border-0 bg-slate-200" />
      {error !== null && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <Icon name="warning" />{error || t("เปิดตัวละครไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't open the character. Try again.")}
          <button type="button" className="underline" onClick={() => setRound((n) => n + 1)}>{t("ลองใหม่", "Try again")}</button>
        </div>
      )}
    </div>
  );
}
