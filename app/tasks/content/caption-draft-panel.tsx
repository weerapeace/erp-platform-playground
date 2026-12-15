"use client";

/**
 * ✨ "ให้ AI ร่าง" ในลิ้นชักโพสต์ (เจ้าของเลือก 2026-12-14 · A B 1 2 3 5 6 7 8 9)
 *   useCaptionDraft() คืน:
 *     actions   — ปุ่มบนแถบเครื่องมือแคปชั่น (ให้ AI ร่าง + ⚙️ ตั้งค่า) · แอดมินเห็นค่าใช้จ่ายประมาณ
 *     banner    — ป้ายเตือนลิงก์ร้านหาย (แดง: เพิ่มลิงก์ / ตัดร้านนั้นออก) + ข้อมูลสินค้าไม่ครบ (เหลือง: ไปหน้าสินค้า)
 *     modals    — ป๊อปตั้งค่า + ป๊อป "เดิม → ใหม่" (ตอนทับ/เสนอทางเลือก)
 *     cardTools — แถบท้ายการ์ด: ลิมิตตัวอักษร + ให้ AI ย่อ · สร้างแฮชแท็ก · ⭐ แคปชั่นดี
 *   ผลร่างลงช่องในฟอร์ม (ยังไม่บันทึก) + แจ้ง "ย้อนกลับ" · สิทธิ์ = ai.caption (เหมือนปุ่ม AI เดิม) · บันทึก = ปุ่มบันทึกโพสต์ตามปกติ
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { captionLimitCheck } from "@/lib/caption-template";
import { captionIssues, FACT_LABEL, normalizeDraftSettings, type BestCaption, type DraftResult, type DraftSettings, type ExistingMode, type ProductFacts } from "@/lib/caption-draft";
import { draftOne, generateHashtagsFor, shortenFor } from "@/lib/caption-draft-client";
import { CaptionDraftSettingsModal } from "./caption-draft-settings-modal";

const SHOP_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE SHOPPING", website: "Website" };
export type CapLite = { platform: string; caption: string | null; hashtags: string | null };
export type ApplyItem = { platform: string; caption?: string; hashtags?: string; caption_type?: string };
type IssueData = { expectedShops: string[]; shopLinks: { platform: string; url: string | null }[]; facts: ProductFacts | null };
type ToolbarAction = { key: string; label: string; icon?: string; primary?: boolean; onClick: () => void };

export function useCaptionDraft({ contentId, brandId, brandLabel, caps, draftPlatforms, allPlatforms, links, setLinks, liveShopLinks, templates, platformLabel, canAi, onApply, onOpenLinks, onMulti }: {
  /** ทุกแพลตฟอร์มในระบบ — ป๊อปตั้งค่า AI ตั้งได้ครบ (ไม่ส่ง = เฉพาะที่ลงโพสต์นี้) */
  allPlatforms?: string[];
  /** ตั้ง "เขียนหลายแบบ" → ปุ่มใหญ่เปิดตัวเขียนหลายแบบ (AiCaptionStudio) แทน */
  onMulti?: (platforms: string[]) => void;
  contentId: string | null; brandId: string | null; brandLabel: string;
  caps: CapLite[];
  /** แพลตฟอร์มที่จะร่าง (ติ๊ก "ลงที่:" + เปิดใช้แคปชั่น + ไม่ข้าม) */
  draftPlatforms: string[];
  links: { platform: string; url: string; off?: boolean; on?: boolean }[];
  setLinks: (fn: (ls: { platform: string; url: string; off?: boolean; on?: boolean }[]) => { platform: string; url: string; off?: boolean; on?: boolean }[]) => void;
  liveShopLinks: { platform: string; url: string | null }[] | null;
  templates: { key: string; label: string }[];
  platformLabel: (p: string) => string;
  canAi: boolean;
  /** ใส่ค่าลงช่องในฟอร์ม → คืนตัวย้อนกลับ */
  onApply: (items: ApplyItem[]) => () => void;
  onOpenLinks: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [info, setInfo] = useState<{ brand: DraftSettings; post: DraftSettings | null; issue: IssueData | null; est?: number; allowed: boolean; quota?: { remaining: number | null } } | null>(null);
  const [best, setBest] = useState<BestCaption[]>([]);
  const [busy, setBusy] = useState(false);
  const [cfgOpen, setCfgOpen] = useState(false);
  const [compare, setCompare] = useState<{ items: (DraftResult & { old: string; pick: boolean })[]; template: string | null } | null>(null);

  const load = useCallback(() => {
    if (!contentId) return;
    apiFetch(`/api/ai/caption-draft?content_id=${contentId}`).then((r) => r.json()).then((j) => {
      if (!j?.data) return;
      setInfo({ brand: normalizeDraftSettings(j.data.settings?.brand), post: j.data.settings?.post ? normalizeDraftSettings(j.data.settings.post) : null, issue: j.data.issue ?? null, est: j.data.est_thb, allowed: !!j.data.allowed, quota: j.data.quota });
    }).catch(() => {});
    if (brandId) apiFetch(`/api/ai/caption-draft-settings?brand_id=${brandId}`).then((r) => r.json()).then((j) => setBest(j?.data?.best ?? [])).catch(() => {});
  }, [contentId, brandId]);
  useEffect(() => { load(); }, [load]);

  const settings = info?.post ?? info?.brand ?? normalizeDraftSettings(null);
  const platformsKey = caps.map((c) => c.platform).join(",");

  // ── ป้ายเตือน (คิดสดจากลิงก์ในฟอร์ม) ──
  const issues = useMemo(() => info?.issue ? captionIssues({
    platforms: caps.map((c) => c.platform), styles: settings.styles, expectedShops: info.issue.expectedShops,
    links, shopLinks: [...(info.issue.shopLinks ?? []), ...(liveShopLinks ?? [])], facts: info.issue.facts,
  }) : null, [info, platformsKey, settings, links, liveShopLinks]);   // eslint-disable-line react-hooks/exhaustive-deps

  const applyNow = (rs: DraftResult[], template: string | null) => {
    if (!rs.length) return;
    const undo = onApply(rs.map((r) => ({ platform: r.platform, caption: r.caption, hashtags: r.hashtags.join(" "), ...(template ? { caption_type: template } : {}) })));
    const short = rs.filter((r) => r.shortened).length;
    toast.undo(t(`AI ร่างให้ ${rs.length} แพลตฟอร์มแล้ว${short ? ` (ย่อให้ ${short})` : ""} — ยังไม่บันทึก`, `AI drafted ${rs.length} platform(s)${short ? ` (${short} shortened)` : ""} — not saved yet`), undo, { ms: 12000 });
  };

  const [bigMode, setBigMode] = useState<"skip" | "overwrite">("skip");   // ปุ่มใหญ่: มีแคปชั่นแล้ว ข้าม (ค่าเริ่ม ประหยัด) / เขียนทับ
  const runDraft = async (existing?: ExistingMode) => {
    if (!contentId) return;
    if (!draftPlatforms.length) { toast.info(t("ติ๊ก “ลงที่:” อย่างน้อย 1 แพลตฟอร์มก่อน", "Tick at least one platform in “Post to:” first")); return; }
    setBusy(true);
    try {
      const r = await draftOne(contentId, { platforms: draftPlatforms, settings: existing ? { ...settings, existing } : settings });
      const oldOf = (p: string) => (caps.find((c) => c.platform === p)?.caption ?? "").trim();
      const skipped = r.results.filter((x) => x.skipped).length;
      const fresh = r.results.filter((x) => !x.skipped && !x.alternative && !oldOf(x.platform));
      const review = r.results.filter((x) => !x.skipped && (x.alternative || oldOf(x.platform)));
      applyNow(fresh, r.template);
      if (review.length) setCompare({ items: review.map((x) => ({ ...x, old: oldOf(x.platform), pick: !x.alternative })), template: r.template });
      else if (!fresh.length) toast.info(skipped ? t(`ทุกแพลตฟอร์มมีแคปชั่นแล้ว — ข้าม ${skipped} (เปลี่ยนเป็น “เขียนทับ” ได้ที่ ⚙️)`, `All platforms already have captions — skipped ${skipped} (switch to “Overwrite” in ⚙️)`) : t("AI ไม่ได้ส่งแคปชั่นกลับมา ลองใหม่", "AI returned nothing — try again"));
      if (r.est_thb != null) setInfo((x) => (x ? { ...x, est: r.est_thb } : x));
    } catch (e) { toast.error(t(`AI ร่างไม่สำเร็จ: ${(e as Error).message}`, `AI draft failed: ${(e as Error).message}`)); }
    finally { setBusy(false); }
  };

  // ปุ่มเล็กบนแถบเครื่องมือ — ย้ายไปรวมที่ปุ่มใหญ่ + ⚙ (bigButton) แล้ว (เจ้าของสั่ง 2026-12-15) · เหลือไว้ให้ที่อื่นที่ยังเรียก
  const legacyActions: ToolbarAction[] = canAi && contentId ? [
    { key: "ai_draft", primary: true, icon: "i:sparkles",
      label: busy ? t("AI กำลังร่าง...", "AI drafting...") : `${t("ให้ AI ร่าง", "AI draft")}${info?.est != null ? ` ≈${info.est.toFixed(2)}฿` : info?.quota?.remaining != null ? ` · ${t(`เหลือ ${info.quota.remaining} ครั้ง`, `${info.quota.remaining} left`)}` : ""}`,
      onClick: () => { if (!busy) void runDraft(); } },
    { key: "ai_draft_cfg", icon: "i:settings", label: t("ตั้งค่า AI ร่าง", "AI draft settings"), onClick: () => setCfgOpen(true) },
  ] : [];
  void legacyActions;
  const actions: ToolbarAction[] = [];

  const banner: ReactNode = issues && (issues.missingLinks.length > 0 || issues.missingFacts.length > 0) ? (
    <div className="space-y-1.5">
      {issues.missingLinks.length > 0 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700">
          <Icon value="i:alert-circle" className="mr-1" />
          {t(`${issues.linkPlatforms.map(platformLabel).join(", ")} ใช้แบบ Product Link แต่ยังไม่มีลิงก์ร้าน`, `${issues.linkPlatforms.map(platformLabel).join(", ")} uses Product link but these shops have no link:`)} <b className="font-medium">{issues.missingLinks.map((s) => SHOP_LABEL[s] ?? s).join(", ")}</b>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button type="button" onClick={onOpenLinks} className="h-7 px-2.5 rounded-md border border-rose-300 bg-white text-xs font-medium hover:bg-rose-100"><Icon value="i:link" className="mr-1" />{t("เพิ่มลิงก์", "Add link")}</button>
            {issues.missingLinks.map((shop) => (
              <button key={shop} type="button" onClick={() => {
                const prev = links;
                setLinks((ls) => { const i = ls.findIndex((x) => x.platform === shop); return i >= 0 ? ls.map((x, j) => (j === i ? { ...x, off: true } : x)) : [...ls, { platform: shop, url: "", off: true }]; });
                toast.undo(t(`ตัด ${SHOP_LABEL[shop] ?? shop} ออกจากโพสต์นี้แล้ว (ยังไม่บันทึก)`, `Removed ${SHOP_LABEL[shop] ?? shop} from this post (not saved yet)`), () => setLinks(() => prev));
              }} className="h-7 px-2.5 rounded-md border border-rose-200 bg-white text-xs hover:bg-rose-100">{t(`ตัด ${SHOP_LABEL[shop] ?? shop} ออก`, `Drop ${SHOP_LABEL[shop] ?? shop}`)}</button>
            ))}
          </div>
        </div>
      )}
      {issues.missingFacts.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
          <Icon value="i:alert-triangle" className="mr-1" />
          {t(`ข้อมูลสินค้ายังไม่ครบ: ${issues.missingFacts.map((f) => FACT_LABEL[f].th).join(" · ")} — AI จะไม่เดาให้`, `Product data missing: ${issues.missingFacts.map((f) => FACT_LABEL[f].en).join(", ")} — AI won't guess`)}
          {info?.issue?.facts?.parent_id && <a href={`/master/parent-skus?open=${encodeURIComponent(info.issue.facts.parent_id)}`} target="_blank" rel="noreferrer" className="ml-1.5 font-medium underline">{t("เปิดหน้าสินค้า ↗", "Open product ↗")}</a>}
        </div>
      )}
    </div>
  ) : null;

  const modals: ReactNode = (
    <>
      {cfgOpen && contentId && (
        <CaptionDraftSettingsModal brandId={brandId} brandLabel={brandLabel} contentId={contentId} platforms={[...new Set([...draftPlatforms, ...caps.map((c) => c.platform), ...(allPlatforms ?? [])])]} ticked={draftPlatforms} platformLabel={platformLabel}
          onSaveAndDraft={() => { setCfgOpen(false); go(); }}
          templates={templates} initial={settings} postOverride={!!info?.post} canSave={canAi} onClose={() => setCfgOpen(false)}
          onSaved={(s, scope) => { setInfo((x) => (x ? (scope === "post" ? { ...x, post: s } : { ...x, brand: s, post: null }) : x)); setCfgOpen(false); }} />
      )}
      {compare && (
        <ERPModal open onClose={() => setCompare(null)} size="lg" title={t("เทียบแคปชั่น เดิม → ที่ AI ร่าง", "Compare captions: old → AI draft")}
          footer={<div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] text-slate-400">{t("ติ๊กแพลตฟอร์มที่จะใช้ของใหม่ · ที่ไม่ติ๊กคงของเดิม", "Tick the platforms to use the new draft · unticked keep the old one")}</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setCompare(null)} className="h-9 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg">{t("ไม่ใช้ทั้งหมด", "Keep all old")}</button>
              <button type="button" onClick={() => { applyNow(compare.items.filter((x) => x.pick), compare.template); setCompare(null); }}
                className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700">{t(`ใช้ของใหม่ ${compare.items.filter((x) => x.pick).length} แพลตฟอร์ม`, `Use new for ${compare.items.filter((x) => x.pick).length}`)}</button>
            </div>
          </div>}>
          <div className="space-y-3">
            {compare.items.map((it, i) => (
              <div key={it.platform} className={`rounded-xl border p-2.5 ${it.pick ? "border-violet-300 bg-violet-50/40" : "border-slate-200"}`}>
                <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                  <input type="checkbox" className="accent-violet-600" checked={it.pick} onChange={(e) => setCompare((c) => c && { ...c, items: c.items.map((x, j) => (j === i ? { ...x, pick: e.target.checked } : x)) })} />
                  {platformLabel(it.platform)}{it.alternative && <span className="text-[10px] rounded-full bg-slate-100 px-1.5 text-slate-500">{t("ทางเลือก", "Option")}</span>}
                </label>
                <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  <div><p className="text-[10px] text-slate-400 mb-0.5">{t("เดิม", "Old")}</p><p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-slate-500">{it.old || "—"}</p></div>
                  <div><p className="text-[10px] text-violet-500 mb-0.5">{t("AI ร่าง", "AI draft")}</p><p className="whitespace-pre-wrap rounded-lg bg-white border border-violet-100 p-2 text-slate-700">{it.caption}{it.hashtags.length ? `\n\n${it.hashtags.join(" ")}` : ""}</p></div>
                </div>
              </div>
            ))}
          </div>
        </ERPModal>
      )}
    </>
  );

  const cardTools = (cap: CapLite, opts: { useCaption: boolean; useHashtags: boolean; posted: boolean; onChange: (p: { caption?: string; hashtags?: string }) => void }) => (
    <CaptionCardAiTools key={cap.platform} contentId={contentId} cap={cap} {...opts} canAi={canAi && !!info?.allowed} settings={settings} platformLabel={platformLabel}
      starred={best.some((b) => b.content_id === contentId && b.platform === cap.platform)} onBest={setBest} brandId={brandId} />
  );

  // ปุ่มใหญ่บนสุดของแท็บแคปชั่น (เจ้าของสั่ง 2026-12-15): ร่างทุกแพลตฟอร์มที่ติ๊ก · มีแคปชั่นแล้ว = เลือก ข้าม/เขียนทับ
  const filled = draftPlatforms.filter((p) => (caps.find((c) => c.platform === p)?.caption ?? "").trim()).length;
  const go = () => {
    if (busy) return;
    if (settings.variants === 3 && onMulti) { onMulti(draftPlatforms); return; }
    void runDraft(filled ? bigMode : undefined);
  };
  const bigButton: ReactNode = canAi && contentId && draftPlatforms.length > 0 ? (
    <div className="space-y-1.5">
      <div className="flex gap-2">
      <button type="button" onClick={go} disabled={busy}
        className="flex-1 h-11 rounded-xl bg-violet-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-violet-700 disabled:opacity-60">
        <Icon value={busy ? "i:hourglass" : "i:sparkles"} />
        {busy ? t("AI กำลังเขียนแคปชั่น…", "AI is writing captions…") : t(`ให้ AI เขียนแคปชั่นทุกแพลตฟอร์ม (${draftPlatforms.length})`, `AI write captions for all platforms (${draftPlatforms.length})`)}
        {!busy && settings.variants === 3 && <span className="text-xs font-normal opacity-80">· {t("หลายแบบ", "several")}</span>}
        {!busy && info?.est != null && <span className="text-xs font-normal opacity-80">≈ ฿{info.est.toFixed(2)}</span>}
      </button>
      <button type="button" onClick={() => setCfgOpen(true)} title={t("ตั้งค่า AI: สไตล์ · ความยาว · ภาษา · อีโมจิ · แฮชแท็ก · ความจำ — แยกทุกแพลตฟอร์ม", "AI settings: style, length, language, emoji, hashtags, memory — per platform")}
        className="h-11 px-3.5 rounded-xl border border-violet-300 bg-white text-sm font-medium text-violet-700 hover:bg-violet-50 inline-flex items-center gap-1.5"><Icon value="i:settings" />{t("ตั้งค่า AI", "AI settings")}</button>
      </div>
      {filled > 0 && (
        <div className="flex items-center gap-3 flex-wrap text-xs text-slate-600">
          <span className="text-slate-400">{t(`มีแคปชั่นแล้ว ${filled} อัน:`, `${filled} already have captions:`)}</span>
          <label className="inline-flex items-center gap-1 cursor-pointer"><input type="radio" className="accent-violet-600" checked={bigMode === "skip"} onChange={() => setBigMode("skip")} />{t("ข้ามอันที่มีแล้ว (ประหยัด)", "Skip filled (saves cost)")}</label>
          <label className="inline-flex items-center gap-1 cursor-pointer"><input type="radio" className="accent-violet-600" checked={bigMode === "overwrite"} onChange={() => setBigMode("overwrite")} />{t("เขียนทับทั้งหมด", "Overwrite all")}</label>
        </div>
      )}
    </div>
  ) : null;
  return { actions, banner, modals, cardTools, issues, reload: load, bigButton };
}

/** แถบท้ายการ์ดแคปชั่น: ลิมิต + ให้ AI ย่อ · สร้างแฮชแท็ก · ⭐ แคปชั่นดี */
function CaptionCardAiTools({ contentId, cap, useCaption, useHashtags, posted, onChange, canAi, settings, platformLabel, starred, onBest, brandId }: {
  contentId: string | null; cap: CapLite; useCaption: boolean; useHashtags: boolean; posted: boolean; onChange: (p: { caption?: string; hashtags?: string }) => void;
  canAi: boolean; settings: DraftSettings; platformLabel: (p: string) => string; starred: boolean; onBest: (b: BestCaption[]) => void; brandId: string | null;
}) {
  const t = useT();
  const toast = useToast();
  // 👍/👎 → ความจำ AI ของแบรนด์ (เจ้าของสั่ง 2026-12-15)
  const [fb, setFb] = useState<{ kind: "like" | "dislike"; text: string; onlyHere: boolean } | null>(null);
  const QUICK_BAD = [t("อีโมจิเยอะไป", "Too many emoji"), t("ยาวไป", "Too long"), t("ขายตรงเกินไป", "Too salesy"), t("ภาษาแข็ง", "Stiff wording"), t("ไม่ตรงกับรูป", "Doesn't match the photos")];
  const QUICK_GOOD = [t("เปิดเรื่องดี", "Good opening"), t("ความยาวพอดี", "Right length"), t("น้ำเสียงใช่แบรนด์", "On-brand tone")];
  const remember = async () => {
    if (!fb || !fb.text.trim() || !brandId) return;
    try {
      const r = await apiFetch("/api/ai/caption-draft-settings", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "memory_add", brand_id: brandId, memory: { kind: fb.kind, text: fb.text.trim(), platform: fb.onlyHere ? cap.platform : null } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      const added = (j.data?.memory ?? [])[0] as { id: string } | undefined;
      setFb(null);
      toast.undo(t("AI จำไว้แล้ว — ร่างครั้งหน้าจะทำตาม", "AI will remember this next time"), async () => {
        if (added) await apiFetch("/api/ai/caption-draft-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "memory_delete", brand_id: brandId, id: added.id }) });
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const [busy, setBusy] = useState<"" | "tags" | "short" | "star">("");
  const caption = cap.caption ?? ""; const tags = cap.hashtags ?? "";
  const lim = captionLimitCheck(cap.platform, [caption, useHashtags ? tags : ""].filter((x) => x.trim()).join("\n\n"));
  const pct = lim.max ? Math.min(100, Math.round((lim.chars / lim.max) * 100)) : 0;
  const over = lim.over > 0 || lim.hashtagsOver > 0;
  if (!contentId || (!useCaption && !useHashtags)) return null;

  const genTags = async () => {
    setBusy("tags");
    try {
      const r = await generateHashtagsFor(contentId, cap.platform, caption, settings);
      const prev = tags;
      onChange({ hashtags: r.hashtags.join(" ") });
      toast.undo(t(`สร้างแฮชแท็ก ${r.hashtags.length} อันแล้ว (ยังไม่บันทึก)`, `${r.hashtags.length} hashtags created (not saved yet)`), () => onChange({ hashtags: prev }));
    } catch (e) { toast.error(t(`สร้างแฮชแท็กไม่สำเร็จ: ${(e as Error).message}`, `Couldn't create hashtags: ${(e as Error).message}`)); }
    finally { setBusy(""); }
  };
  const shorten = async () => {
    if (!lim.max) return;
    setBusy("short");
    try {
      const room = Math.max(40, lim.max - (useHashtags ? Array.from(tags).length + 2 : 0));
      const r = await shortenFor(contentId, cap.platform, caption, room);
      const prev = caption;
      onChange({ caption: r.caption });
      toast.undo(t("AI ย่อแคปชั่นแล้ว (ยังไม่บันทึก)", "AI shortened the caption (not saved yet)"), () => onChange({ caption: prev }));
    } catch (e) { toast.error(t(`ย่อไม่สำเร็จ: ${(e as Error).message}`, `Couldn't shorten: ${(e as Error).message}`)); }
    finally { setBusy(""); }
  };
  const star = async () => {
    setBusy("star");
    try {
      const r = await apiFetch("/api/ai/caption-draft-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: starred ? "unstar" : "star", content_id: contentId, platform: cap.platform, text: caption }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      onBest(j.data?.best ?? []);
      toast.success(starred ? t("เอาดาวออกแล้ว", "Star removed") : t("ติดดาว “แคปชั่นดี” แล้ว — AI จะใช้เป็นตัวอย่างของแบรนด์", "Starred — AI will use it as a brand example"));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(""); }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {useCaption && lim.max != null && (
        <div className="flex min-w-[160px] flex-1 items-center gap-2" title={t(`ลิมิต ${platformLabel(cap.platform)}`, `${platformLabel(cap.platform)} limit`)}>
          <div className="h-1.5 flex-1 rounded-full bg-slate-200"><div className={`h-1.5 rounded-full ${over ? "bg-rose-500" : pct > 85 ? "bg-amber-400" : "bg-emerald-500"}`} style={{ width: `${Math.max(2, pct)}%` }} /></div>
          <span className={`text-[11px] tabular-nums ${over ? "text-rose-600 font-medium" : "text-slate-400"}`}>
            {lim.chars.toLocaleString("th-TH")}/{lim.max.toLocaleString("th-TH")}{lim.maxHashtags != null ? ` · #${lim.hashtagCount}/${lim.maxHashtags}` : ""}
          </span>
        </div>
      )}
      {canAi && useCaption && lim.over > 0 && (
        <button type="button" onClick={() => void shorten()} disabled={!!busy} className="h-7 px-2 text-[11px] font-medium text-rose-700 border border-rose-300 bg-rose-50 rounded-md hover:bg-rose-100 disabled:opacity-50">
          <Icon value="i:scissors" className="mr-1" />{busy === "short" ? t("กำลังย่อ...", "Shortening...") : t(`ให้ AI ย่อ (เกิน ${lim.over})`, `AI shorten (+${lim.over})`)}</button>
      )}
      {canAi && useHashtags && (
        <button type="button" onClick={() => void genTags()} disabled={!!busy} title={t("ตามที่ตั้งใน ⚙️ ตั้งค่า AI ร่าง → แฮชแท็ก", "Follows ⚙️ AI draft settings → Hashtags")}
          className="h-7 px-2 text-[11px] font-medium text-violet-700 border border-violet-200 rounded-md hover:bg-violet-50 disabled:opacity-50">
          <Icon value="i:hash" className="mr-1" />{busy === "tags" ? t("กำลังสร้าง...", "Creating...") : t("สร้างแฮชแท็ก", "Create hashtags")}</button>
      )}
      {canAi && brandId && useCaption && caption.trim().length >= 10 && (<>
        <button type="button" onClick={() => setFb(fb?.kind === "like" ? null : { kind: "like", text: "", onlyHere: true })} title={t("บอก AI ว่าชอบแบบนี้", "Tell AI you like this")}
          className={`h-7 px-2 text-[11px] rounded-md border ${fb?.kind === "like" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-500 hover:bg-emerald-50"}`}><Icon value="i:thumb-up" className="mr-1" />{t("ชอบ", "Like")}</button>
        <button type="button" onClick={() => setFb(fb?.kind === "dislike" ? null : { kind: "dislike", text: "", onlyHere: true })} title={t("บอก AI ว่าไม่ชอบแบบนี้", "Tell AI you don't like this")}
          className={`h-7 px-2 text-[11px] rounded-md border ${fb?.kind === "dislike" ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-500 hover:bg-rose-50"}`}><Icon value="i:thumb-down" className="mr-1" />{t("ไม่ชอบ", "Dislike")}</button>
      </>)}
      {fb && (
        <div className="basis-full rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5">
          <p className="text-[11px] text-slate-500">{fb.kind === "like" ? t("ชอบตรงไหน (เลือกหรือพิมพ์)", "What do you like? (pick or type)") : t("ไม่ชอบเพราะ… (เลือกหรือพิมพ์)", "Why not? (pick or type)")}</p>
          <div className="flex flex-wrap gap-1">
            {(fb.kind === "like" ? QUICK_GOOD : QUICK_BAD).map((q) => (
              <button key={q} type="button" onClick={() => setFb({ ...fb, text: fb.text ? `${fb.text} · ${q}` : q })} className="h-6 px-2 rounded-full border border-slate-200 bg-white text-[11px] text-slate-600 hover:border-violet-300">{q}</button>
            ))}
          </div>
          <input value={fb.text} maxLength={300} onChange={(e) => setFb({ ...fb, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") void remember(); }}
            placeholder={fb.kind === "like" ? t("เช่น เปิดด้วยคำถามสั้น ๆ", "e.g. opens with a short question") : t("เช่น ไม่ต้องขึ้นต้นด้วย 'ใบเดียวจบ'", "e.g. don't open with 'one bag for everything'")}
            className="h-8 w-full rounded-md border border-slate-200 px-2 text-sm" />
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1 text-[11px] text-slate-500"><input type="checkbox" className="accent-violet-600" checked={fb.onlyHere} onChange={(e) => setFb({ ...fb, onlyHere: e.target.checked })} />{t(`เฉพาะ ${platformLabel(cap.platform)}`, `Only ${platformLabel(cap.platform)}`)}</label>
            <button type="button" onClick={() => setFb(null)} className="ml-auto h-7 px-2.5 text-[11px] text-slate-600 border border-slate-200 rounded-md bg-white">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void remember()} disabled={!fb.text.trim()} className="h-7 px-2.5 text-[11px] font-medium text-white bg-violet-600 rounded-md disabled:opacity-50">{t("จำไว้", "Remember")}</button>
          </div>
        </div>
      )}
      {posted && useCaption && caption.trim().length >= 10 && (
        <button type="button" onClick={() => void star()} disabled={!!busy} title={t("ติดดาว = AI ใช้เป็นตัวอย่างแคปชั่นดีของแบรนด์", "Star = AI uses it as a good brand example")}
          className={`h-7 px-2 text-[11px] font-medium rounded-md border disabled:opacity-50 ${starred ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 hover:bg-amber-50"}`}>
          <Icon value="i:star" className="mr-1" />{starred ? t("แคปชั่นดี", "Good caption") : t("ติดดาวแคปชั่นดี", "Star as good")}</button>
      )}
    </div>
  );
}
