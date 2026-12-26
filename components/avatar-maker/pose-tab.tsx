"use client";
/**
 * แท็บ "ท่าทาง" ในตัวแต่งตัวละคร — ปุ่มท่ามีตัวละครขยับให้ดูจริง + บันทึกเป็น GIF ส่ง LINE
 *   ท่าเก็บใน AvatarConfig.pose (บันทึก/ย้อนกลับพร้อมตัวละคร) · GIF ไม่เก็บในระบบ โหลดลงเครื่องอย่างเดียว
 */
import { useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { AVATAR_POSES, type AvatarPose } from "@/lib/avatar-motion";
import { type AvatarConfig, type AvatarExtraPart } from "@/lib/avatar-parts";
import { AvatarMotion, useReducedMotion } from "./motion";
import { AvatarView, avatarStageStyle } from "./index";

export function PoseTab({ config, extra, onPick }: { config: AvatarConfig; extra: AvatarExtraPart[]; onPick: (p: AvatarPose) => void }) {
  const t = useT(), toast = useToast(), reduced = useReducedMotion();
  const [pct, setPct] = useState<number | null>(null);
  const busy = useRef(false);
  const saveGif = async () => {
    if (busy.current) return;
    busy.current = true; setPct(0);
    try {
      const [{ avatarGif }, { downloadBlob }] = await Promise.all([import("./motion-gl"), import("@/lib/image-clipboard")]);
      const act = config.pose === "still" ? "idle" : config.pose;
      downloadBlob(await avatarGif(config, extra, act, (p) => setPct(Math.round(p * 100))), `my-character-${act}.gif`);
      toast.success(t("บันทึก GIF ลงเครื่องแล้ว แนบส่งใน LINE ได้เลย", "GIF saved. You can attach it in LINE."));
    } catch { toast.error(t("ทำ GIF ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't make the GIF. Please try again.")); }
    finally { busy.current = false; setPct(null); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-2 gap-y-3">
        {AVATAR_POSES.map((p) => {
          const on = config.pose === p.key;
          return (
            <button key={p.key} type="button" onClick={() => !on && onPick(p.key)} aria-pressed={on}
              className={`flex w-[88px] flex-col items-center gap-1 text-[11px] leading-tight ${on ? "font-semibold text-slate-900" : "text-slate-500"}`}>
              <span className={`flex h-20 w-20 items-end justify-center overflow-hidden rounded-full pb-1.5 ${on ? "ring-4 ring-blue-500" : "ring-1 ring-slate-200"}`} style={avatarStageStyle(config.bg)}>
                {p.key === "still" ? <AvatarView config={config} extra={extra} renderWidth={92} style={{ width: 44 }} />
                  : <AvatarMotion config={config} extra={extra} act={p.key} loop renderWidth={92} style={{ width: 44 }} />}
              </span>
              <span className="text-center">{t(p.th, p.en)}</span>
            </button>
          );
        })}
      </div>
      {reduced && <p className="text-xs text-amber-700">{t("เครื่องนี้ตั้ง \"ลดการเคลื่อนไหว\" ไว้ จึงเห็นเป็นภาพนิ่ง", "This device has Reduce motion turned on, so you see a still picture.")}</p>}
      <p className="text-xs text-slate-500">{t("ทุกคนเห็นท่านี้ในผังพนักงานและผังที่นั่ง · วันที่ตั้งอารมณ์ไว้ ตัวละครจะขยับตามอารมณ์แทน", "Everyone sees this pose on the employee board and seat map. On days you set a mood, the character moves to match the mood instead.")}</p>
      <button type="button" onClick={() => void saveGif()} disabled={pct !== null} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        <Icon name="download" /> {pct === null ? t("บันทึกเป็น GIF ส่ง LINE", "Save as GIF for LINE") : t(`กำลังทำ GIF ${pct}%`, `Making GIF ${pct}%`)}
      </button>
    </div>
  );
}
