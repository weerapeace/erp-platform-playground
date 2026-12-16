"use client";
/**
 * ตรวจคลิปก่อนส่งออก (ระยะ 5 · ตามบอร์ด "AI ตรวจคลิปก่อนส่งออก")
 *   ข้อที่ระบบตรวจเอง (ราคา/สต๊อก/พื้นที่ปลอดภัย/รูปพื้นใส/ความยาว/สินค้าโผล่ช้า) — ข้อที่แก้ได้มีปุ่ม "แก้ให้" + "แก้ให้ทั้งหมด"
 *   + ให้ AI ดูภาพ 3-4 เฟรม (ตัวสะกด · สีจม · ตัวเล็ก · ทับกัน) — ข้อของ AI เป็นคำแนะนำ ไม่มีปุ่มแก้อัตโนมัติ
 *   ใช้ทั้งปุ่ม "ตรวจด้วย AI" แถบบน (หน้าต่างของตัวเอง) และในหน้าต่างส่งออก
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ASPECT_SIZE, drawVideoFrame, videoSpans, type PromoScene } from "@/lib/promo-video/render";
import { snapshotFrame } from "@/lib/promo-video/media";
import { aiPromoCheck, type AiCheck } from "@/lib/promo-video/client";
import type { PromoAspect, PromoTexts } from "@/lib/promo-video/types";

export type PromoCheck = { key: string; ok: boolean; text: string; detail?: string; fix?: () => void | Promise<void>; fixLabel?: string };
const btnSm = "h-7 shrink-0 rounded-md border border-[#DCDBD6] bg-white px-2 text-[12px] text-[#1C1C1B] hover:bg-[#F6F5F2] disabled:opacity-40";

export function CheckPanel({ checks, scenes, aspect, texts, aiItems, brandId, compact }: {
  checks: PromoCheck[]; scenes: PromoScene[]; aspect: PromoAspect; texts: PromoTexts;
  aiItems: { code: string; name: string; price?: number | null }[]; brandId: string | null; compact?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [ai, setAi] = useState<{ busy: boolean; res: AiCheck | null }>({ busy: false, res: null });
  const [fixing, setFixing] = useState<string | null>(null);
  const bad = checks.filter((c) => !c.ok);
  const good = checks.filter((c) => c.ok);
  const aiIssues = (ai.res?.issues ?? []).filter((x) => x.text);
  const runAi = async () => {
    setAi({ busy: true, res: null });
    try {
      const times = videoSpans(scenes).map((s) => Math.max(s.start, s.end - 0.15)).slice(0, 4);
      const [W, H] = ASPECT_SIZE[aspect];
      const frames = times.map((tt) => snapshotFrame((ctx) => { drawVideoFrame(ctx, W, H, tt, scenes); }, W, H)).filter(Boolean);
      const res = await aiPromoCheck({ brand_id: brandId, texts, items: aiItems, frames, local: bad.map((c) => c.text) });
      setAi({ busy: false, res });
    } catch (e) { setAi({ busy: false, res: null }); toast.error(t("AI ตรวจไม่สำเร็จ", "AI check failed"), { details: (e as Error).message }); }
  };
  const fix = async (c: PromoCheck) => { if (!c.fix) return; setFixing(c.key); try { await c.fix(); } finally { setFixing(null); } };
  const fixAll = async () => { for (const c of bad) if (c.fix) await fix(c); };
  const canFixAll = bad.filter((c) => c.fix).length > 1;
  return (
    <div className="space-y-2 text-[13px]">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[12.5px] text-[#55534E]">{t(`ผ่าน ${good.length} · ควรแก้ ${bad.length + aiIssues.length}`, `${good.length} passed · ${bad.length + aiIssues.length} to fix`)}</span>
        {canFixAll && <button className={btnSm} disabled={!!fixing} onClick={fixAll}>{t("แก้ให้ทั้งหมด", "Fix all")}</button>}
        <button className="h-7 rounded-md border border-[#CFC4F5] bg-[#F5F2FF] px-2 text-[12px] font-medium text-[#3F2A9E] disabled:opacity-50" disabled={ai.busy || !scenes.some((s) => s.items.length)} onClick={runAi}>
          <Icon name="sparkles" /> {ai.busy ? t("AI กำลังดูคลิป…", "AI is watching…") : ai.res ? t("ให้ AI ดูอีกครั้ง", "Ask AI again") : t("ให้ AI ดูภาพในคลิป", "Let AI look at the clip")}
        </button>
      </div>
      {bad.map((c) => (
        <div key={c.key} className="flex items-start gap-2 rounded-lg border border-[#F3D48A] bg-[#FFF8E6] p-2 text-[#7A5A00]">
          <Icon name="alert-triangle" />
          <div className="min-w-0 flex-1"><div className="font-medium">{c.text}</div>{c.detail && !compact && <div className="text-[12px] opacity-90">{c.detail}</div>}</div>
          {c.fix && <button className={btnSm} disabled={!!fixing} onClick={() => void fix(c)}>{fixing === c.key ? "…" : c.fixLabel ?? t("แก้ให้", "Fix")}</button>}
        </div>
      ))}
      {aiIssues.map((x, i) => (
        <div key={`ai${i}`} className={`flex items-start gap-2 rounded-lg border p-2 ${x.level === "block" ? "border-[#F5B5B5] bg-[#FEF2F2] text-[#991B1B]" : "border-[#E3D7FB] bg-[#F8F5FF] text-[#3F2A9E]"}`}>
          <Icon name="sparkles" /><div className="min-w-0 flex-1">{x.frame ? t(`ฉาก ${x.frame}: `, `Scene ${x.frame}: `) : ""}{x.text}</div>
        </div>
      ))}
      {ai.res && !aiIssues.length && <div className="flex items-center gap-2 rounded-lg bg-[#F8F5FF] p-2 text-[#3F2A9E]"><Icon name="sparkles" />{ai.res.summary || t("AI ไม่เจอปัญหาในภาพ", "AI found no issues")}</div>}
      {good.map((c) => (
        <div key={c.key} className="flex items-start gap-2 px-2 text-[#1E6B41]"><Icon name="check" /><div><span>{c.text}</span>{c.detail && !compact && <span className="text-[12px] text-[#4F7A60]"> · {c.detail}</span>}</div></div>
      ))}
    </div>
  );
}

export function CheckModal({ open, onClose, ...rest }: { open: boolean; onClose: () => void } & Parameters<typeof CheckPanel>[0]) {
  const t = useT();
  return (
    <ERPModal open={open} onClose={onClose} title={t("AI ตรวจคลิปก่อนส่งออก", "AI check before export")} size="md"
      footer={<button className="h-9 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px]" onClick={onClose}>{t("ปิด", "Close")}</button>}>
      <CheckPanel {...rest} />
    </ERPModal>
  );
}
