"use client";
/**
 * ✅ กล่องเช็คความพร้อมก่อนโพสต์ (ของกลาง · สเปกโพสต์ทุกแพลตฟอร์ม รอบ 1 · 2026-12-07)
 *   ใช้ที่: ลิ้นชักคอนเทนต์ (ใต้เวลาโพสต์) · การ์ดลอยในปฏิทินคอนเทนต์ (ปุ่ม "เช็คความพร้อม")
 *   ข้อมูล = GET /api/creative-content/[id]/readiness — ตัวเช็คเดียวกับผู้ช่วย AI (MCP check_post_readiness)
 *   อ่านอย่างเดียว · ปุ่ม "เช็คใหม่" โหลดซ้ำหลังแก้ · แต่ละข้อมีลิงก์ไปแก้
 *   ห้ามใช้: เช็คความพร้อมงาน WIP (คนละกติกา → get_task_readiness) · วงสีบนการ์ด (lib/content-readiness ยังเป็นตัวเร็วแบบไม่โหลดเพิ่ม)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";

type Item = { key: string; level: "ok" | "warn" | "block"; th: string; en: string; platform?: string; fix_link?: string };
type Data = { ok: boolean; blocks: number; warns: number; items: Item[]; platforms: string[] };

export function PostReadinessBox({ contentId, platforms, compact = false, reloadKey }: {
  contentId: string;
  /** เฉพาะแพลตฟอร์มเหล่านี้ (ไม่ใส่ = ทุกแพลตฟอร์มโซเชียลของคอนเทนต์) */
  platforms?: string[];
  /** การ์ดลอย = ย่อ (โชว์เฉพาะข้อที่ขาด) */
  compact?: boolean;
  /** เปลี่ยนค่า = โหลดใหม่ (เช่น หลังบันทึกลิ้นชัก) */
  reloadKey?: unknown;
}) {
  const t = useT();
  const { lang } = useLang();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pkey = (platforms ?? []).join(",");

  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const r = await apiFetch(`/api/creative-content/${contentId}/readiness${pkey ? `?platforms=${encodeURIComponent(pkey)}` : ""}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("เช็คไม่สำเร็จ", "Check failed"));
      setData(j.data as Data);
    } catch (e) { setError((e as Error).message || t("เช็คไม่สำเร็จ ลองใหม่", "Check failed, try again")); }
    finally { setBusy(false); }
  }, [contentId, pkey, t]);

  useEffect(() => { void load(); }, [load, reloadKey]);

  const shown = (data?.items ?? []).filter((i) => !compact || i.level !== "ok");
  const head = !data ? null : data.blocks ? t(`ยังโพสต์ไม่ได้ — ต้องแก้ ${data.blocks} ข้อ`, `Not ready — ${data.blocks} to fix`)
    : data.warns ? t(`โพสต์ได้ · ควรดูอีก ${data.warns} ข้อ`, `Ready · ${data.warns} to review`) : t("พร้อมโพสต์ครบ", "All ready to post");
  const tone = !data ? "border-slate-200 bg-white" : data.blocks ? "border-rose-200 bg-rose-50/60" : data.warns ? "border-amber-200 bg-amber-50/60" : "border-emerald-200 bg-emerald-50/60";

  return (
    <div className={`rounded-lg border ${tone} ${compact ? "p-2 text-[11px]" : "p-2.5 text-xs"}`}>
      <div className="flex items-center gap-1.5">
        <Icon value="i:list-check" className="text-slate-500" />
        <span className="font-medium text-slate-700">{busy && !data ? t("กำลังเช็คความพร้อม…", "Checking…") : error ? t("เช็คความพร้อมไม่สำเร็จ", "Couldn't check") : head}</span>
        <button type="button" onClick={() => void load()} disabled={busy}
          className="ml-auto h-6 inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 text-[10px] text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          title={t("เช็คใหม่หลังแก้ข้อมูล", "Check again after fixing")}>
          <Icon value="i:refresh" className={busy ? "animate-spin" : ""} />{t("เช็คใหม่", "Recheck")}
        </button>
      </div>
      {error && <div className="mt-1 text-rose-600">{error}</div>}
      {shown.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {shown.map((i) => (
            <li key={`${i.key}:${i.platform ?? ""}`} className="flex items-start gap-1.5">
              <span className={`mt-[3px] h-2 w-2 shrink-0 rounded-full ${i.level === "block" ? "bg-rose-500" : i.level === "warn" ? "bg-amber-400" : "bg-emerald-500"}`} />
              <span className="min-w-0 flex-1 text-slate-700">{lang === "en" ? i.en : i.th}</span>
              {i.fix_link && i.level !== "ok" && (
                <a href={i.fix_link} target={i.fix_link.includes("/tasks/content-calendar") ? undefined : "_blank"} rel="noreferrer"
                  className="shrink-0 text-[10px] text-violet-700 hover:underline">{t("ไปแก้ ↗", "Fix ↗")}</a>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && compact && !shown.length && <div className="mt-1 text-emerald-700">{t("ข้อมูลครบทุกข้อ", "Everything is filled in")}</div>}
    </div>
  );
}
