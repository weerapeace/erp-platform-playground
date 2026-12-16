"use client";

/**
 * /misc/learn/studio — 🎬 สตูดิโอจำลอง (ศูนย์เรียนรู้)
 *   จัดไฟหลายดวง ตัวปรับแสง ตัวคุมแสง เลือกวัตถุ (กระเป๋า/คน 3 ระยะ) แล้วดูผลบนจอกล้อง + สูตรไฟ Master Class
 *   2 โหมด: จัดไฟ & ช็อต (StudioLab) · วางแผนถ่ายหนัง (FilmLab · 2026-12-16 · โหลดเมื่อเปิดโหมดนี้) — จำโหมดล่าสุดในเครื่อง · ลิงก์ ?film=<id> เปิดโหมดหนัง
 *   สิทธิ์ตามเมนู /misc/learn (learn.view) · ตัวสตูดิโอ = components/lesson-anim/studio-lab · กติกา lib/studio-light · คู่มือ docs/studio-sim.md
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import nextDynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { PlaygroundShell } from "@/components/playground-shell";
import { StudioLab } from "@/components/lesson-anim/studio-lab";
import { useT } from "@/components/i18n";

// โหมดวางแผนถ่ายหนัง — โหลดเฉพาะตอนเปิด (หน้าจัดไฟเดิมไม่หนักขึ้น)
const FilmLab = nextDynamic(() => import("@/components/lesson-anim/film-lab").then((m) => m.FilmLab), { ssr: false, loading: () => <div className="h-[60vh] animate-pulse rounded-xl bg-slate-100" /> });
const MODE_KEY = "erp.studio.mode.v1";
type Mode = "light" | "film";

export default function StudioPage() {
  const t = useT();
  const [mode, setMode] = useState<Mode>("light");
  const [filmId, setFilmId] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const fid = q.get("film");
    if (fid) { setFilmId(fid); setMode("film"); return; }
    if (q.get("setup")) return;
    try { if (localStorage.getItem(MODE_KEY) === "film" || q.get("mode") === "film") setMode("film"); } catch { /* ไม่จำก็ได้ */ }
  }, []);
  const pick = (m: Mode) => { setMode(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* ไม่จำก็ได้ */ } };
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1500px] p-3 sm:p-5">
        <div className="mb-3 flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <Link href="/misc/learn" className="mb-1 inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-800"><Icon name="arrow-left" /> {t("ศูนย์เรียนรู้", "Learning center")}</Link>
            <h1 className="flex items-center gap-2 text-lg font-bold text-slate-800"><Icon name="bulb" /> {t("สตูดิโอจำลอง", "Studio simulator")}</h1>
            <p className="text-[13px] text-slate-500">{mode === "film" ? t("วางแผนถ่ายวิดีโอ/หนังก่อนไปกองจริง — วาดห้อง วางนักแสดง กล้องหลายตัว ไฟ แล้วดูภาพจากกล้องแต่ละตัว · ตั้งการเคลื่อนไหวบนไทม์ไลน์ · ระบบตรวจเส้น 180° และช็อตที่ขาดให้ · พิมพ์สตอรี่บอร์ดได้", "Plan a video shoot before the set — draw the room, place actors, cameras and lights, and see every camera's view · animate on the timeline · the 180° line and missing coverage are checked · print a storyboard") : t("ลองจัดไฟก่อนถ่ายจริง — ลากไฟในผัง เปลี่ยนตัวปรับแสง แล้วดูภาพในจอกล้องเปลี่ยนทันที · เลือกสูตรไฟสำเร็จรูปเพื่อดูว่าช่างภาพมืออาชีพจัดยังไงและทำไม", "Try lighting before the real shoot — drag lights in the plan, change modifiers, and watch the camera view update instantly · pick a ready-made recipe to see how pros set up and why")}</p>
          </div>
        </div>
        <div className="mb-3 inline-flex rounded-xl border border-slate-200 bg-white p-1" role="tablist" aria-label={t("โหมด", "Mode")}>
          {([["light", t("จัดไฟ & ช็อต", "Lighting & shots")], ["film", t("วางแผนถ่ายหนัง", "Film planner")]] as [Mode, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => pick(k)}
              className={`h-9 rounded-lg px-3 text-[13px] ${mode === k ? "bg-slate-800 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{l}{k === "film" && <span className="ml-1.5 rounded bg-amber-400 px-1 text-[10px] font-semibold text-amber-950">{t("ใหม่", "New")}</span>}</button>
          ))}
        </div>
        {mode === "film" ? <FilmLab openId={filmId} /> : <StudioLab />}
      </div>
    </PlaygroundShell>
  );
}
