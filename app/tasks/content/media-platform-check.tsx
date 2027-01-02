"use client";

/**
 * 🖼 เลือกรูปต่อแพลตฟอร์ม + ตรวจรูปต่อแพลตฟอร์ม (ลิ้นชักคอนเทนต์ แท็บ รูป/วิดีโอ · เจ้าของเลือก 2026-12-15)
 *   ต่อแพลตฟอร์ม: ใช้กี่รูป / ได้สูงสุดกี่รูป · รูปที่สัดส่วนเกินช่วงของ IG ฟีด (4:5 – 1.91:1)
 *   ตัวยิงโพสต์เติมขอบให้อัตโนมัติอยู่แล้ว (lib/social-publish/fit DEFAULT_IG_FIT) → ที่นี่แค่บอกให้รู้ล่วงหน้า
 *   อ่านขนาดรูปจากรูปย่อ (w=240) ในเบราว์เซอร์ — ไม่ยิง API เพิ่ม
 */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { PLATFORM_MAX_MEDIA as MAX_MEDIA, igRatioOff } from "@/lib/content-real-media";
import { useImageRatios } from "./use-image-ratios";
import { PlatformChip } from "../platform-chip";

export function MediaPlatformCheck({ platforms, allKeys, selectedFor, onToggle, mediaType, platformLabel }: {
  platforms: string[];
  /** ทุกไฟล์ของโพสต์ (เรียงตามลำดับ) — แถวของแต่ละแพลตฟอร์มโชว์ทุกไฟล์ จางคือไม่ใช้ */
  allKeys: string[];
  onToggle: (platform: string, key: string) => void;
  selectedFor: (p: string) => string[];
  mediaType: (key: string) => "image" | "video";
  platformLabel: (p: string) => string;
}) {
  const t = useT();
  const keys = [...new Set(platforms.flatMap((p) => selectedFor(p)))].filter((k) => mediaType(k) === "image" && !k.startsWith("drive:"));
  const ratios = useImageRatios(keys);
  if (platforms.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <p className="px-3 pt-2.5 pb-1 text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:checklist" />{t("รูปที่ลงแต่ละแพลตฟอร์ม", "Media per platform")}<span className="text-[11px] font-normal text-slate-400">{t("กดรูปเพื่อเลือก/ไม่เลือก · จาง = ไม่ลงที่นี่", "Click to include/exclude · faded = not used here")}</span></p>
      <div className="divide-y divide-slate-100">
        {platforms.map((p) => {
          const sel = selectedFor(p); const max = MAX_MEDIA[p];
          const over = max != null && sel.length > max;
          const badRatio = p === "instagram" ? sel.filter((k) => igRatioOff(ratios[k])).length : 0;
          const ok = sel.length > 0 && !over && badRatio === 0;
          return (
            <div key={p} className="px-3 py-2 text-[13px] space-y-1.5">
              <div className="flex items-center gap-2.5">
              <PlatformChip code={p} iconOnly />
              <span className="w-28 font-medium text-slate-700 truncate">{platformLabel(p)}</span>
              <span className={sel.length === 0 || over ? "text-amber-700" : "text-slate-600"}>
                {t(`${sel.length} รูป`, `${sel.length} files`)}{max != null && <span className="text-slate-400"> / {t(`สูงสุด ${max}`, `max ${max}`)}</span>}
              </span>
              {badRatio > 0 && <span className="text-amber-700">{t(`${badRatio} รูปสัดส่วนเกิน 4:5–1.91:1 — ระบบเติมขอบให้ตอนโพสต์`, `${badRatio} outside 4:5–1.91:1 — padded automatically when posting`)}</span>}
              <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                {sel.length === 0 ? t("ยังไม่มีรูป", "No media") : over ? t("รูปเกิน", "Too many") : badRatio ? t("ต้องเติมขอบ", "Will pad") : t("ผ่าน", "OK")}
              </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {allKeys.map((k) => { const on = sel.includes(k); const vid = mediaType(k) === "video"; return (
                  <button key={k} type="button" onClick={() => onToggle(p, k)} aria-pressed={on}
                    title={on ? t("ลงที่นี่ — กดเพื่อไม่ใช้", "Used here — click to exclude") : t("ไม่ลงที่นี่ — กดเพื่อใช้", "Not used — click to include")}
                    className={`relative h-11 w-11 rounded-md overflow-hidden border-2 transition ${on ? "border-violet-500" : "border-transparent opacity-35 grayscale hover:opacity-70"}`}>
                    {vid ? <span className="flex h-full w-full items-center justify-center bg-slate-800 text-white"><Icon value="i:movie" /></span>
                      // eslint-disable-next-line @next/next/no-img-element
                      : <img src={r2ImageUrl(k, 120) ?? ""} alt="" className="h-full w-full object-cover" />}
                    {on && <span className="absolute bottom-0 right-0 rounded-tl bg-violet-600 px-0.5 text-[9px] leading-tight text-white">{sel.indexOf(k) + 1}</span>}
                  </button>
                ); })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
