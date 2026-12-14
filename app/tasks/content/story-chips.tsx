"use client";
// ============================================================
// 📖 ชิป "Story FB / Story IG" ในแถว ลงที่: + การ์ด Story (ไม่มีแคปชั่น) — เจ้าของเลือก 2026-12-14 แบบ A + ข้อเสนอ 3, 4, 5
//   แบบ A = Story อยู่ในโพสต์เดิม: เก็บที่ erp_creative_content.story_settings (platforms + at) — ที่เดียวกับป๊อป "ลง Story"
//   ข้อ 3 การ์ดตั้งต้นให้เอง (รูปแรกของโพสต์ + ลิงก์ร้านของแบรนด์ย่อเป็นลิงก์สั้น — เซิร์ฟเวอร์เติมให้ตอน GET/PUT)
//   ข้อ 4 เวลา Story ใช้กฎเวลาว่างเดียวกัน (นับเฉพาะ Story) · ข้อ 5 ติ๊ก FB + IG = การ์ดเดียวใช้รูป/เวลาร่วมกัน
//   บันทึกทันทีที่กด (ลง audit ผ่าน saveStorySettings) · เอาชิปออก = ปุ่ม "ย้อนกลับ" ในแจ้งเตือนมุมจอ
//   ลงจริง = ป๊อป StoryPostModal (คิวกลาง fb_story / ig_story) · ของกลาง: PostSlotRow · ERPDateTime24 · useToast · apiFetch
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ERPDateTime24 } from "@/components/form";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { DEFAULT_STORY_SETTINGS, STORY_TEXT_MAX, displayLink, type StoryPlatform, type StorySettings } from "@/lib/social-publish/story-overlay";
import { suggestPostSlot, type RecommendedTimes } from "../data";
import { PostSlotRow } from "./post-slot-row";
import type { PostImage } from "./post-confirm-modal";

type LinkOpt = { platform: string; url: string };
const PLAT_SHORT: Record<StoryPlatform, string> = { facebook: "FB", instagram: "IG" };
const LINK_LABEL: Record<string, [string, string]> = { shopee: ["Shopee", "Shopee"], website: ["เว็บไซต์", "Website"], lazada: ["Lazada", "Lazada"], tiktok: ["TikTok Shop", "TikTok Shop"], line_shopping: ["LINE Shopping", "LINE Shopping"] };

async function storyApi(method: "GET" | "PUT", contentId: string, settings?: StorySettings) {
  const res = await apiFetch(method === "GET" ? `/api/social-publish/story?content_id=${encodeURIComponent(contentId)}` : "/api/social-publish/story",
    method === "GET" ? undefined : { method, body: JSON.stringify({ content_id: contentId, settings }) });
  const j = (await res.json().catch(() => ({}))) as { data?: Record<string, unknown>; error?: string | null };
  if (!res.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง");
  return j.data ?? {};
}

export type StoryChipsCtl = ReturnType<typeof useStoryChips>;

/** สถานะชิป Story ของโพสต์ (โหลด/บันทึก/ย้อนกลับ) — ใช้คู่กับ StoryChipButtons + StoryChipCard */
export function useStoryChips({ contentId, scheduledAt, recTimes, canEdit }: { contentId: string; scheduledAt: string; recTimes: RecommendedTimes; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [s, setS] = useState<StorySettings>(DEFAULT_STORY_SETTINGS);
  const [linkOpts, setLinkOpts] = useState<LinkOpt[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const sRef = useRef(s); sRef.current = s;

  const load = useCallback(async () => {
    try { const d = await storyApi("GET", contentId); setS(d.settings as StorySettings); setLinkOpts((d.link_options as LinkOpt[]) ?? []); setPreviews((d.preview_urls as string[]) ?? []); }
    catch { /* โหลดไม่ได้ = ชิปว่าง (ไม่ขวางลิ้นชัก) */ }
    finally { setLoaded(true); }
  }, [contentId]);
  useEffect(() => { void load(); }, [load]);

  const save = useCallback(async (next: StorySettings, opts: { quiet?: boolean } = {}) => {
    const prev = sRef.current;
    setS(next); setBusy(true);
    try {
      const d = await storyApi("PUT", contentId, next);
      setS(d.settings as StorySettings); setPreviews((d.preview_urls as string[]) ?? []);
      return prev;
    } catch (e) {
      setS(prev);
      if (!opts.quiet) toast.error((e as Error).message);
      return null;
    } finally { setBusy(false); }
  }, [contentId, toast]);

  /** ติ๊ก/เอาออกชิป · ติ๊กตัวแรก + ยังไม่ตั้งเวลา → เลือกเวลา Story ว่างของวันโพสต์ (ข้อ 4) */
  const toggle = useCallback(async (p: StoryPlatform) => {
    if (!canEdit || busy) return;
    const cur = sRef.current;
    const on = cur.platforms.includes(p);
    const platforms = on ? cur.platforms.filter((x) => x !== p) : [...cur.platforms, p];
    let at = cur.at;
    let note: string | null = null;
    if (!on && !at) {
      const day = scheduledAt.slice(0, 10) || new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
      const pick = await suggestPostSlot(day, recTimes, { kind: "story", excludeId: contentId, fallback: scheduledAt.slice(11, 16) || "10:00" });
      if (pick.time) { at = `${day}T${pick.time}`; note = pick.clash ? null : t(`ระบบเลือก ${pick.time} ให้ (เวลาว่างของ Story วันนั้น) · แก้ได้`, `Picked ${pick.time} (free story slot) · editable`); }
    }
    const prev = await save({ ...cur, platforms, at });
    if (!prev) return;
    setAutoNote(note);
    if (on) toast.undo(t(`เอา Story ${PLAT_SHORT[p]} ออกแล้ว`, `Removed Story ${PLAT_SHORT[p]}`), async () => { await save({ ...sRef.current, platforms: prev.platforms, at: prev.at }); });
  }, [canEdit, busy, scheduledAt, recTimes, contentId, save, t, toast]);

  return { s, linkOpts, previews, loaded, busy, autoNote, setAutoNote, save, toggle, reload: load, canEdit, contentId, recTimes };
}

/** ชิป 2 ตัวในแถว ลงที่: */
export function StoryChipButtons({ ctl }: { ctl: StoryChipsCtl }) {
  const t = useT();
  if (!ctl.loaded) return null;
  return (
    <>
      <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden />
      {(["facebook", "instagram"] as const).map((p) => {
        const on = ctl.s.platforms.includes(p);
        return (
          <button key={p} type="button" disabled={ctl.busy || !ctl.canEdit} onClick={() => void ctl.toggle(p)}
            title={on ? t("กดเพื่อเอา Story ออก", "Click to remove the story") : t(`กดเพื่อลง Story ที่ ${p === "facebook" ? "Facebook" : "Instagram"} (มีการ์ด Story — ไม่ต้องมีแคปชั่น)`, `Click to add a ${p === "facebook" ? "Facebook" : "Instagram"} story (no caption needed)`)}
            className={`h-8 px-2.5 rounded-full border inline-flex items-center gap-1 text-xs font-medium transition-colors disabled:opacity-60 ${on ? "bg-pink-600 text-white border-pink-600 shadow-sm" : "bg-white text-pink-700 border-pink-200 hover:border-pink-400"}`}>
            <Icon value="i:book-2" />Story {PLAT_SHORT[p]}
            {!on && <span className="text-[10px] text-pink-300">＋</span>}
          </button>
        );
      })}
    </>
  );
}

/** การ์ด Story (ข้อ 5: FB + IG = การ์ดเดียว) — รูป · ข้อความ + ลิงก์บนภาพ · เวลาลง Story */
export function StoryChipCard({ ctl, media, postStatus, onOpenFull }: {
  ctl: StoryChipsCtl; media: PostImage[]; postStatus: Record<string, string>;
  /** เปิดป๊อปลง Story ตัวเต็ม (เลือกหลายรูป/ลากตำแหน่ง/ลงจริง) · runAt = เวลา Story ของการ์ด */
  onOpenFull: (o: { runAt: string | null; platforms: StoryPlatform[] }) => void;
}) {
  const t = useT();
  const { s } = ctl;
  const [text, setText] = useState(s.text);
  useEffect(() => { setText(s.text); }, [s.text]);
  if (!ctl.loaded || !s.platforms.length) return null;
  const first = media.find((m) => m.key === s.keys[0]) ?? media[0] ?? null;
  const thumb = ctl.previews[0] || (first ? (first.src ?? (first.key.startsWith("drive:") ? null : r2ImageUrl(first.key, 360))) : null);
  const plats = s.platforms.map((p) => PLAT_SHORT[p]).join(" + ");
  const posted = s.platforms.filter((p) => postStatus[`${p}_story`] === "posted");
  const commitText = () => { if (text.trim() !== s.text) void ctl.save({ ...s, text: text.trim().slice(0, STORY_TEXT_MAX) }); };
  const setAt = (v: string) => { ctl.setAutoNote(null); void ctl.save({ ...s, at: v || null }); };
  return (
    <div className="border border-pink-200 rounded-xl bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-pink-800 inline-flex items-center gap-1.5"><Icon value="i:book-2" />Story · {plats}</div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          {posted.map((p) => <span key={p} className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">✓ {PLAT_SHORT[p]}</span>)}
          {t("ไม่ต้องมีแคปชั่น", "No caption needed")}
        </div>
      </div>
      <div className="mt-2.5 flex flex-col sm:flex-row gap-3">
        <button type="button" onClick={() => onOpenFull({ runAt: s.at, platforms: s.platforms })} title={t("เปลี่ยนรูป / ลากตำแหน่งข้อความ", "Change image / move the text")}
          className="relative shrink-0 self-center sm:self-start w-[88px] h-[156px] rounded-lg overflow-hidden bg-pink-50 border border-pink-100 flex items-center justify-center">
          {thumb ? <img src={thumb} alt="" className="w-full h-full object-cover" /> : <span className="text-[11px] text-pink-300 px-2 text-center">{t("ยังไม่มีรูป — ใส่ที่การ์ดรูป/วิดีโอ", "No image yet")}</span>}
          <span className="absolute bottom-1 right-1 rounded bg-white/90 px-1 text-[10px] text-pink-700"><Icon value="i:pencil" /></span>
        </button>
        <div className="flex-1 min-w-0 space-y-2.5">
          <div>
            <div className="text-[11px] text-slate-500 mb-0.5">{t("ข้อความบนภาพ", "Text on image")}</div>
            <input value={text} maxLength={STORY_TEXT_MAX} disabled={!ctl.canEdit} onChange={(e) => setText(e.target.value)} onBlur={commitText} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              placeholder={t("เช่น ลด 20% วันนี้วันเดียว", "e.g. 20% off today only")} className="w-full h-9 rounded-lg border border-slate-200 px-2.5 text-sm" />
          </div>
          <div>
            <div className="text-[11px] text-slate-500 mb-0.5">{t("ลิงก์ (สติกเกอร์ลิงก์บนภาพ)", "Link (shown on the image)")}</div>
            <div className="flex flex-wrap items-center gap-2">
              <select value={s.link_platform ?? ""} disabled={!ctl.canEdit || ctl.busy} onChange={(e) => void ctl.save({ ...s, link_platform: e.target.value || null, link_url: null })}
                className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
                {ctl.linkOpts.map((o) => <option key={o.platform} value={o.platform}>{LINK_LABEL[o.platform] ? t(LINK_LABEL[o.platform][0], LINK_LABEL[o.platform][1]) : o.platform}</option>)}
                <option value="none">{t("ไม่ใส่ลิงก์", "No link")}</option>
              </select>
              {s.link_url && <span className="text-[11px] text-pink-700 truncate">{displayLink(s.link_url)}</span>}
              {!ctl.linkOpts.length && s.link_platform !== "none" && <span className="text-[11px] text-slate-400">{t("สินค้า/แบรนด์นี้ยังไม่มีลิงก์ร้าน", "No shop link for this product/brand")}</span>}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 mb-0.5">{t("เวลาลง Story", "Story time")}</div>
            <div className="max-w-xs"><ERPDateTime24 value={s.at ?? ""} onChange={setAt} disabled={!ctl.canEdit} /></div>
            <PostSlotRow value={s.at ?? ""} rec={ctl.recTimes} kind="story" excludeId={ctl.contentId} tone="pink" autoNote={ctl.autoNote}
              onPick={(tm) => setAt(`${(s.at ?? "").slice(0, 10)}T${tm}`)} />
          </div>
          {ctl.canEdit && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              <button type="button" onClick={() => onOpenFull({ runAt: s.at, platforms: s.platforms })}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-pink-200 bg-pink-50 px-3 text-xs font-medium text-pink-700 hover:bg-pink-100">
                <Icon value="i:device-mobile" />{s.at ? t("ตั้งคิวลง Story ตามเวลานี้", "Queue story at this time") : t("ลง Story", "Post story")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
