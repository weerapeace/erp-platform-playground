"use client";
/**
 * แท็บ "ชุดเทศกาล" ในหน้าคลังชิ้นส่วน (/profile/avatar-parts · แอดมิน avatar.parts.manage) — เจ้าของเลือก 2026-12-13
 *   ซ้าย = รายการเทศกาล (กำลังใช้ / รอเริ่ม / จบแล้ว · วนทุกปี) · ขวา = ตั้งชื่อ แท็ก วันเริ่ม–จบ หมวดที่เปลี่ยน + ตัวอย่างพนักงานจริง
 *   ช่วงเทศกาล ทุกคนใส่ชิ้นในแท็กนั้นแทน ชุด/ของบนหัว/ของในมือ/ของบนหน้า (สุ่มคงที่ต่อคน) · หมดเวลา = กลับชุดเดิมเอง
 *   ห้ามตั้งซ้อนกัน (เตือนก่อนบันทึก + API ตอบ 409) · เริ่มตอนนี้ / จบก่อนเวลา / ลบ / สุ่มใหม่ทั้งหมด = ย้อนกลับได้จากแจ้งผลมุมจอ
 *   ตรรกะ lib/avatar-seasons · API /api/avatar-parts/seasons · มือถือ = รายการเต็มจอ เลือกแล้วเปิดรายละเอียด (ListDetailLayout)
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { ListDetailBody, ListDetailFooter, ListDetailLayout, ldItem } from "@/components/list-detail-layout";
import { formatDate } from "@/lib/date";
import { avatarForPerson, genderFromEmployee, type AvatarExtraPart } from "@/lib/avatar-parts";
import {
  SEASON_CATS, applySeason, bkkInputValue, isoFromBkkInput, overlapWith, seasonPartCounts, seasonRangeError, seasonStatus, seasonWindow,
  type AvatarSeason, type AvatarTag, type SeasonCat, type SeasonStatus,
} from "@/lib/avatar-seasons";
import { AvatarView, avatarStageStyle } from "./index";
import { useDeptLooks } from "./dept-looks";
import { useCatLabel } from "./parts-common";
import { callSeasons, useAvatarSeason } from "./use-season";

type Draft = { id: string | null; name_th: string; name_en: string; tag_id: string; starts: string; ends: string; repeat_yearly: boolean; cats: SeasonCat[]; seed: number };
const NEW = "__new__";
const DAY = 86400_000;
const bkkMidnight = (addDays: number) => { const d = new Date(Date.now() + 7 * 3600_000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + addDays) - 7 * 3600_000).toISOString(); };
const toDraft = (s: AvatarSeason): Draft => ({ id: s.id, name_th: s.name_th, name_en: s.name_en ?? "", tag_id: s.tag_id, starts: bkkInputValue(s.starts_at), ends: bkkInputValue(s.ends_at), repeat_yearly: s.repeat_yearly, cats: [...s.cats], seed: s.seed });
const blank = (tagId: string): Draft => ({ id: null, name_th: "", name_en: "", tag_id: tagId, starts: bkkInputValue(bkkMidnight(1)), ends: bkkInputValue(bkkMidnight(8)), repeat_yearly: false, cats: [...SEASON_CATS], seed: 0 });
/** ร่าง → เทศกาล (ใช้เช็กซ้อน/ตัวอย่าง) */
const asSeason = (d: Draft, base?: AvatarSeason | null): AvatarSeason => ({
  id: d.id ?? "", name_th: d.name_th, name_en: d.name_en || null, tag_id: d.tag_id, starts_at: isoFromBkkInput(d.starts) ?? "", ends_at: isoFromBkkInput(d.ends) ?? "",
  repeat_yearly: d.repeat_yearly, cats: d.cats, seed: d.seed, early_start_at: base?.early_start_at ?? null, early_end_at: base?.early_end_at ?? null, status: "active",
});
const dayOf = (ms: number) => formatDate(new Date(ms + 7 * 3600_000).toISOString().slice(0, 10));
const lastDayOf = (ms: number) => dayOf(ms - 1);

export function AvatarSeasons({ extra }: { extra: AvatarExtraPart[] }) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  const data = useAvatarSeason("manage");
  const deptLooks = useDeptLooks(extra);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null | undefined>(undefined);
  const [trashing, setTrashing] = useState<AvatarSeason | null>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [previewN, setPreviewN] = useState(8);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const h = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(h); }, []);

  const tags = data.tags.filter((x) => x.status === "active");
  const tagName = (id: string) => { const g = data.tags.find((x) => x.id === id); return g ? t(g.name_th, g.name_en || g.name_th) : t("(แท็กถูกลบ)", "(deleted tag)"); };
  const live = data.seasons.filter((s) => s.status === "active");
  const trash = data.seasons.filter((s) => s.status === "trash");
  const order: Record<SeasonStatus, number> = { active: 0, upcoming: 1, ended: 2 };
  const list = useMemo(() => [...(showTrash ? trash : live)].sort((a, b) => order[seasonStatus(a, now)] - order[seasonStatus(b, now)] || (seasonWindow(a, now)?.start ?? 0) - (seasonWindow(b, now)?.start ?? 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.seasons, showTrash, now]);
  const saved = sel && sel !== NEW ? data.seasons.find((s) => s.id === sel) ?? null : null;

  // เปิดครั้งแรก = เลือกอันที่กำลังใช้ (PC)
  useEffect(() => { if (!sel && list.length && typeof window !== "undefined" && window.innerWidth >= 1024) setSel(list[0].id); }, [sel, list]);
  useEffect(() => { setDraft(sel === NEW ? blank(tags[0]?.id ?? "") : saved ? toDraft(saved) : null); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sel, saved?.updated_at, saved?.status]);

  const dirty = !!draft && (sel === NEW ? !!(draft.name_th || draft.name_en) : !!saved && JSON.stringify(draft) !== JSON.stringify(toDraft(saved)));
  const go = (id: string | null) => { if (id === sel) return; if (dirty) setLeaveTo(id); else setSel(id); };
  const probe = draft ? asSeason(draft, saved) : null;
  const rangeErr = probe ? seasonRangeError(probe) : null;
  const clash = probe && !rangeErr && saved?.status !== "trash" ? overlapWith(probe, data.seasons, now) : null;
  const counts = draft?.tag_id ? seasonPartCounts(extra, draft.tag_id) : { outfit: 0, hat: 0, held: 0, facc: 0 };
  const statusOf = saved ? seasonStatus(saved, now) : null;
  const win = saved ? seasonWindow(saved, now) : null;

  const act = async (body: Record<string, unknown>, done: string, undo?: (before: AvatarSeason) => Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await callSeasons<{ season?: AvatarSeason; before?: AvatarSeason | null }>(body);
      data.reload();
      if (undo && r.before) { const b = r.before; toast.undo(done, async () => { try { await callSeasons(undo(b)); data.reload(); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } }); }
      else toast.success(done);
      return r;
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); return null; }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!draft || !probe) return;
    if (!draft.name_th.trim()) { toast.error(t("กรุณาตั้งชื่อเทศกาล", "Enter a season name")); return; }
    if (!draft.tag_id) { toast.error(t("กรุณาเลือกแท็ก", "Pick a tag")); return; }
    if (rangeErr) { toast.error(t(rangeErr.th, rangeErr.en)); return; }
    if (clash) { toast.error(t(`ช่วงเวลาทับกับ "${clash.name_th}"`, `Overlaps with "${clash.name_en || clash.name_th}"`)); return; }
    const r = await act({ action: "season_save", id: draft.id ?? undefined, name_th: draft.name_th, name_en: draft.name_en, tag_id: draft.tag_id, starts_at: probe.starts_at, ends_at: probe.ends_at, repeat_yearly: draft.repeat_yearly, cats: draft.cats, seed: draft.seed },
      t("บันทึกเทศกาลแล้ว", "Season saved"),
      draft.id ? (b) => ({ action: "season_save", id: b.id, name_th: b.name_th, name_en: b.name_en ?? "", tag_id: b.tag_id, starts_at: b.starts_at, ends_at: b.ends_at, repeat_yearly: b.repeat_yearly, cats: b.cats, seed: b.seed, early_start_at: b.early_start_at ?? "", early_end_at: b.early_end_at ?? "" }) : undefined);
    if (r?.season) setSel(r.season.id);
  };
  const earlyUndo = (b: AvatarSeason) => ({ action: "season_early", id: b.id, early_start_at: b.early_start_at ?? "", early_end_at: b.early_end_at ?? "" });

  // ตัวอย่าง: พนักงานจริง ใส่ชุดตามร่าง (เหมือนเทศกาลเริ่มแล้ว)
  const people = data.people ?? [];
  const sample = useMemo(() => {
    if (!probe || !draft?.tag_id) return [];
    const a = { season: probe, window: { start: 0, end: Number.MAX_SAFE_INTEGER, occ: win?.occ ?? draft.starts.slice(0, 10) } };
    return people.slice(0, previewN).map((p) => {
      const own = avatarForPerson({ saved: p.avatar_config, look: p.department_id ? deptLooks[p.department_id] ?? null : null, gender: genderFromEmployee(p.gender), seed: p.id, extra });
      return { id: p.id, name: p.name, cfg: applySeason(own, a, { personKey: p.id, extra, pick: statusOf === "active" ? data.picks[p.id] ?? null : null }) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probe?.tag_id, probe?.seed, probe?.cats.join(), people, previewN, deptLooks, extra, win?.occ, data.picks, statusOf]);

  if (data.error && !data.seasons.length) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-red-600">{t("โหลดเทศกาลไม่สำเร็จ", "Couldn't load seasons")} <button type="button" className="underline" onClick={data.reload}>{t("ลองใหม่", "Retry")}</button></div>;
  if (data.loading && !data.seasons.length && !data.tags.length) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;

  const a = data.active;
  const badge = (st: SeasonStatus) => st === "active" ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{t("กำลังใช้", "Running")}</span>
    : st === "upcoming" ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">{t("รอเริ่ม", "Upcoming")}</span>
    : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">{t("จบแล้ว", "Ended")}</span>;
  const input = "mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm";

  const toolbar = (
    <div className="space-y-2 pb-2">
      {a && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <Icon name="confetti" className="text-rose-500" />
          <span className="min-w-0 flex-1">
            <b>{t("ตอนนี้", "Now")}: {t(a.season.name_th, a.season.name_en || a.season.name_th)}</b>
            {" · "}{t(`ทุกคนใส่ชุดเทศกาลถึง ${lastDayOf(a.window.end)} · เหลือ ${Math.max(1, Math.ceil((a.window.end - now) / DAY))} วัน`, `Everyone wears the festive outfit until ${lastDayOf(a.window.end)}. ${Math.max(1, Math.ceil((a.window.end - now) / DAY))} days left.`)}
          </span>
          <button type="button" disabled={busy} onClick={() => act({ action: "season_end_now", id: a.season.id }, t("จบเทศกาลแล้ว · ทุกคนกลับชุดเดิม", "Season ended. Everyone is back in their usual outfit."), earlyUndo)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"><Icon name="hand-stop" /> {t("จบก่อนเวลา", "End now")}</button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => { setShowTrash(false); go(NEW); }} className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white"><Icon name="plus" /> {t("เพิ่มเทศกาล", "Add season")}</button>
        <button type="button" onClick={() => setTagsOpen(true)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm"><Icon name="tags" /> {t("จัดการแท็ก", "Manage tags")}</button>
        <button type="button" onClick={() => { setShowTrash((v) => !v); setSel(null); }} className={`ml-auto inline-flex h-9 items-center gap-1 rounded-lg px-3 text-xs ${showTrash ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-600"}`}>
          <Icon name="trash" /> {showTrash ? t("กลับรายการเทศกาล", "Back to seasons") : t(`ถังขยะ (${trash.length})`, `Trash (${trash.length})`)}
        </button>
      </div>
    </div>
  );

  const rows = list.map((s) => {
    const st = seasonStatus(s, now); const w = seasonWindow(s, now);
    return (
      <button key={s.id} type="button" {...ldItem(s.id)} onClick={() => go(s.id)}
        className={`flex w-full items-start gap-2 rounded-lg border-b border-slate-100 p-2.5 text-left ${sel === s.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5"><span className="truncate text-sm font-medium text-slate-800">{t(s.name_th, s.name_en || s.name_th)}</span>{s.repeat_yearly && <Icon name="repeat" className="shrink-0 text-xs text-slate-400" title={t("ทุกปี", "Every year")} />}</span>
          <span className="block truncate text-[11px] text-slate-500">{w ? `${dayOf(w.start)} – ${lastDayOf(w.end)}` : `${dayOf(new Date(s.starts_at).getTime())} – ${lastDayOf(new Date(s.ends_at).getTime())}`} · {tagName(s.tag_id)}</span>
        </span>
        {s.status === "trash" ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">{t("ถังขยะ", "Trash")}</span> : badge(st)}
      </button>
    );
  });
  const listNode = (
    <div>
      {rows.length ? rows : <div className="p-6 text-center text-sm text-slate-400">{showTrash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีเทศกาล · กด เพิ่มเทศกาล", "No seasons yet. Press Add season.")}</div>}
      {!showTrash && <p className="px-2 py-2 text-[11px] text-slate-400">{t("ช่วงเทศกาล ทุกคนใส่ชิ้นในแท็กแทนชุดเดิม (สุ่มต่อคน) · หมดเวลา กลับชุดเดิมเอง ไม่ต้องกดอะไร", "During a season everyone wears parts from its tag (random per person). When it ends, their usual outfit comes back on its own.")}</p>}
    </div>
  );

  const detail = draft && (
    <>
      <ListDetailBody className="space-y-4 p-4">
        {saved?.status === "trash" && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{t("อยู่ในถังขยะ — ไม่มีผลกับตัวละคร กด กู้คืน เพื่อใช้อีกครั้ง", "In trash. It doesn't affect anyone. Restore it to use it again.")}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 text-sm font-semibold text-slate-800">{sel === NEW ? t("เทศกาลใหม่", "New season") : t(draft.name_th || saved?.name_th || "", draft.name_en || draft.name_th)}</div>
          {statusOf && saved?.status !== "trash" && badge(statusOf)}
          {saved?.updated_by_name && <span className="text-[11px] text-slate-400">{t("แก้ล่าสุดโดย", "Last edited by")} {saved.updated_by_name}</span>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">{t("ชื่อเทศกาล (ไทย)", "Season name (Thai)")}<input value={draft.name_th} onChange={(e) => setDraft({ ...draft, name_th: e.target.value })} placeholder={t("เช่น คริสต์มาส", "Like: คริสต์มาส")} className={input} /></label>
          <label className="text-xs text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input value={draft.name_en} onChange={(e) => setDraft({ ...draft, name_en: e.target.value })} placeholder="Christmas" className={input} /></label>
        </div>
        <div>
          {tags.length ? (
            <Choice use="one" label={t("แท็กของชุด", "Outfit tag")} note={t("ชิ้นส่วนที่ติดแท็กนี้ = ชุดของเทศกาล", "Parts with this tag become the festive outfit")}
              options={tags.map((g) => ({ key: g.id, label: g.name_th, label_en: g.name_en, color: g.color }))} value={draft.tag_id || null} onChange={(k) => setDraft({ ...draft, tag_id: k })} />
          ) : <div className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">{t("ยังไม่มีแท็ก — กด จัดการแท็ก เพื่อสร้าง (เช่น คริสต์มาส)", "No tags yet. Press Manage tags to create one (like Christmas).")}</div>}
          <button type="button" onClick={() => setTagsOpen(true)} className="mt-1 text-xs text-blue-600 hover:underline">{t("+ แท็กใหม่ / แก้แท็ก", "+ New tag / edit tags")}</button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">{t("เริ่ม", "Starts")}<input type="datetime-local" value={draft.starts} onChange={(e) => setDraft({ ...draft, starts: e.target.value })} className={input} /></label>
          <label className="text-xs text-slate-600">{t("จบ (กลับชุดเดิมเอง)", "Ends (usual outfit comes back)")}<input type="datetime-local" value={draft.ends} onChange={(e) => setDraft({ ...draft, ends: e.target.value })} className={input} /></label>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={draft.repeat_yearly} onChange={(e) => setDraft({ ...draft, repeat_yearly: e.target.checked })} /> <Icon name="repeat" /> {t("วนซ้ำทุกปี (วันเดิม)", "Repeat every year (same dates)")}</label>
        {(saved?.early_start_at || saved?.early_end_at) && <p className="text-[11px] text-slate-500">{saved.early_end_at ? t("รอบนี้กดจบก่อนเวลาแล้ว", "This round was ended early.") : t("รอบนี้กดเริ่มก่อนเวลาแล้ว", "This round was started early.")} {t("แก้วันแล้วบันทึก = ใช้วันใหม่", "Change the dates and save to use new dates.")}</p>}
        {rangeErr && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{t(rangeErr.th, rangeErr.en)}</div>}
        {clash && <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"><Icon name="alert-triangle" className="mt-0.5 shrink-0" /> {t(`ช่วงเวลาทับกับ "${clash.name_th}" — เลื่อนวัน หรือลบ/จบอีกอันก่อน (ตั้งซ้อนกันไม่ได้)`, `Overlaps with "${clash.name_en || clash.name_th}". Move the dates, or delete/end the other one first. Seasons can't overlap.`)}</div>}
        <Choice use="switches" label={t("หมวดที่เปลี่ยน", "What changes")} collapseAt={false}
          options={SEASON_CATS.map((c) => ({ key: c, label: catLabel(c), hint: counts[c] ? `${counts[c]} ชิ้นในแท็ก` : "ยังไม่มีชิ้น → ใส่ของเดิม", hint_en: counts[c] ? `${counts[c]} in this tag` : "No parts yet, keeps their own" }))}
          values={draft.cats} onChange={(v) => setDraft({ ...draft, cats: v as SeasonCat[] })} />
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <div className="flex-1 text-xs font-medium text-slate-600">{t("ตัวอย่างพนักงานจริง", "Preview on real staff")}</div>
            <button type="button" disabled={busy || !draft.tag_id} onClick={() => saved && statusOf !== "ended" && sel !== NEW && !dirty
              ? act({ action: "season_reroll_all", id: saved.id }, t("สุ่มใหม่ทั้งหมดแล้ว", "Everyone got a new random outfit"), (b) => ({ action: "season_save", id: b.id, name_th: b.name_th, name_en: b.name_en ?? "", tag_id: b.tag_id, starts_at: b.starts_at, ends_at: b.ends_at, repeat_yearly: b.repeat_yearly, cats: b.cats, seed: b.seed, early_start_at: b.early_start_at ?? "", early_end_at: b.early_end_at ?? "" }))
              : setDraft({ ...draft, seed: draft.seed + 1 })}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs disabled:opacity-50"><Icon name="arrows-shuffle" /> {t("สุ่มใหม่ทั้งหมด", "Shuffle everyone")}</button>
          </div>
          {!draft.tag_id ? <p className="text-xs text-slate-400">{t("เลือกแท็กก่อน", "Pick a tag first")}</p>
            : !SEASON_CATS.some((c) => draft.cats.includes(c) && counts[c]) ? <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">{t("แท็กนี้ยังไม่มีชิ้นส่วน — ไปแท็บ ส่งชิ้นส่วน / อนุมัติ แล้วติดแท็กให้ชุด/หมวก/ของในมือ/ของบนหน้า", "This tag has no parts yet. Go to Submit / approve and tag some outfits, headwear, held items or face items.")}</p>
            : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                {sample.map((p) => (
                  <div key={p.id} className="rounded-xl p-1 text-center" style={avatarStageStyle(p.cfg.bg)}>
                    <AvatarView config={p.cfg} extra={extra} className="mx-auto h-[110px] w-auto" />
                    <div className="truncate text-[10px] text-slate-600">{p.name}</div>
                  </div>
                ))}
              </div>
            )}
          {people.length > previewN && draft.tag_id && <button type="button" onClick={() => setPreviewN((n) => n + 12)} className="mt-1 text-xs text-blue-600 hover:underline">{t(`ดูเพิ่ม (ทั้งหมด ${people.length} คน)`, `Show more (${people.length} people)`)}</button>}
          <p className="mt-1 text-[11px] text-slate-400">{t("แต่ละคนกด สุ่มใหม่ / เลือกเองในแท็ก ได้ที่การ์ดตัวละครในหน้าโปรไฟล์ · ชุดปกติที่บันทึกไว้ไม่ถูกแก้", "Each person can shuffle or pick from the set on their profile character card. Saved outfits are never changed.")}</p>
        </div>
      </ListDetailBody>
      <ListDetailFooter className="flex flex-wrap gap-2 p-3">
        {saved && saved.status !== "trash" && <button type="button" disabled={busy} onClick={() => setTrashing(saved)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm text-red-600"><Icon name="trash" /> {t("ลบ", "Delete")}</button>}
        {saved?.status === "trash" && <button type="button" disabled={busy} onClick={() => act({ action: "season_restore", id: saved.id }, t("กู้คืนแล้ว", "Restored"))} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-sm"><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button>}
        <div className="flex-1" />
        {dirty && <button type="button" disabled={busy} onClick={() => setDraft(saved ? toDraft(saved) : blank(tags[0]?.id ?? ""))} className="h-9 rounded-lg border border-slate-300 px-3 text-sm">{t("ยกเลิกที่แก้", "Discard")}</button>}
        {saved && saved.status !== "trash" && statusOf === "upcoming" && !dirty && <button type="button" disabled={busy || !!clash} onClick={() => act({ action: "season_start_now", id: saved.id }, t("เริ่มเทศกาลแล้ว · ทุกคนใส่ชุดเทศกาล", "Season started. Everyone is in the festive outfit."), earlyUndo)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-300 px-3 text-sm text-emerald-700"><Icon name="player-play" /> {t("เริ่มตอนนี้", "Start now")}</button>}
        {saved && saved.status !== "trash" && statusOf === "active" && !dirty && <button type="button" disabled={busy} onClick={() => act({ action: "season_end_now", id: saved.id }, t("จบเทศกาลแล้ว · ทุกคนกลับชุดเดิม", "Season ended. Everyone is back in their usual outfit."), earlyUndo)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-300 px-3 text-sm text-rose-700"><Icon name="hand-stop" /> {t("จบก่อนเวลา", "End now")}</button>}
        {saved?.status !== "trash" && <button type="button" disabled={busy || (!dirty && sel !== NEW) || !!clash || !!rangeErr} onClick={save} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>}
      </ListDetailFooter>
    </>
  );

  const ids = [...(sel === NEW ? [NEW] : []), ...list.map((s) => s.id)];
  return (
    <>
      <ListDetailLayout ids={ids} activeId={sel} onActivate={go} storageKey="avatar-seasons" toolbar={toolbar} list={listNode} detail={detail || null}
        mobileTitle={draft ? (draft.name_th || t("เทศกาลใหม่", "New season")) : undefined}
        emptyDetail={<div className="p-8 text-center text-sm text-slate-400">{t("เลือกเทศกาลทางซ้าย หรือกด เพิ่มเทศกาล", "Pick a season on the left, or press Add season")}</div>} />
      <ConfirmDialog open={leaveTo !== undefined} onClose={() => setLeaveTo(undefined)} onConfirm={() => { setSel(leaveTo ?? null); setLeaveTo(undefined); }}
        title={t("ยังไม่ได้บันทึก", "Unsaved changes")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")}
        confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} />
      <ConfirmDialog open={!!trashing} onClose={() => setTrashing(null)} variant="danger" title={t("ลบเทศกาลนี้?", "Delete this season?")}
        message={trashing && seasonStatus(trashing, now) === "active" ? t("เทศกาลนี้กำลังใช้อยู่ — ลบแล้วทุกคนกลับชุดเดิมทันที · ย้ายไปถังขยะ กู้คืนได้", "It's running now. Everyone goes back to their usual outfit right away. It moves to trash and can be restored.") : t("ย้ายไปถังขยะ กู้คืนได้", "It moves to trash and can be restored.")}
        confirmText={t("ลบ", "Delete")} onConfirm={() => { const s = trashing!; setTrashing(null); void act({ action: "season_trash", id: s.id }, t("ย้ายไปถังขยะแล้ว", "Moved to trash"), (b) => ({ action: "season_restore", id: b.id })).then(() => setSel(null)); }} />
      {tagsOpen && <TagManager tags={data.tags} extra={extra} onClose={() => setTagsOpen(false)} onChanged={data.reload} onCreated={(id) => { if (draft && !draft.tag_id) setDraft({ ...draft, tag_id: id }); }} />}
    </>
  );
}

/** ป๊อปจัดการแท็ก (สร้าง · แก้ชื่อ 2 ภาษา · ลบไปถังขยะ · กู้คืน) */
function TagManager({ tags, extra, onClose, onChanged, onCreated }: { tags: AvatarTag[]; extra: AvatarExtraPart[]; onClose: () => void; onChanged: () => void; onCreated: (id: string) => void }) {
  const t = useT(); const toast = useToast();
  const [th, setTh] = useState(""); const [en, setEn] = useState("");
  const [edit, setEdit] = useState<Record<string, { th: string; en: string }>>({});
  const [busy, setBusy] = useState(false);
  const run = async (body: Record<string, unknown>, done: string, undo?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await callSeasons<{ tag?: AvatarTag }>(body); onChanged();
      if (undo) toast.undo(done, async () => { try { await callSeasons(undo); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } });
      else toast.success(done);
      return r;
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); return null; }
    finally { setBusy(false); }
  };
  const used = (id: string) => extra.filter((e) => e.tags?.includes(id)).length;
  const input = "h-8 w-full rounded-lg border border-slate-300 px-2 text-sm";
  return (
    <ERPModal open onClose={onClose} title={t("แท็กชุดเทศกาล", "Festive outfit tags")} size="md" hasUnsavedChanges={!!(th || en) || Object.keys(edit).length > 0}
      footer={<div className="flex justify-end"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ปิด", "Close")}</button></div>}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 p-2">
          <label className="min-w-[8rem] flex-1 text-xs text-slate-600">{t("ชื่อแท็ก (ไทย)", "Tag name (Thai)")}<input value={th} onChange={(e) => setTh(e.target.value)} placeholder={t("เช่น คริสต์มาส", "Like: คริสต์มาส")} className={input} /></label>
          <label className="min-w-[8rem] flex-1 text-xs text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input value={en} onChange={(e) => setEn(e.target.value)} placeholder="Christmas" className={input} /></label>
          <button type="button" disabled={busy || !th.trim()} onClick={async () => { const r = await run({ action: "tag_save", name_th: th, name_en: en }, t("เพิ่มแท็กแล้ว", "Tag added")); if (r?.tag) { onCreated(r.tag.id); setTh(""); setEn(""); } }}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50"><Icon name="plus" /> {t("เพิ่ม", "Add")}</button>
        </div>
        {!tags.length && <p className="text-center text-xs text-slate-400">{t("ยังไม่มีแท็ก", "No tags yet")}</p>}
        {tags.map((g) => {
          const e = edit[g.id];
          return (
            <div key={g.id} className={`flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5 ${g.status === "trash" ? "border-dashed border-slate-200 opacity-60" : "border-slate-200"}`}>
              {e ? (
                <>
                  <input value={e.th} onChange={(x) => setEdit({ ...edit, [g.id]: { ...e, th: x.target.value } })} className={`${input} max-w-[10rem]`} aria-label={t("ชื่อไทย", "Thai name")} />
                  <input value={e.en} onChange={(x) => setEdit({ ...edit, [g.id]: { ...e, en: x.target.value } })} className={`${input} max-w-[10rem]`} aria-label={t("ชื่ออังกฤษ", "English name")} />
                  <button type="button" disabled={busy || !e.th.trim()} onClick={async () => { const r = await run({ action: "tag_save", id: g.id, name_th: e.th, name_en: e.en }, t("บันทึกแล้ว", "Saved"), { action: "tag_save", id: g.id, name_th: g.name_th, name_en: g.name_en ?? "" }); if (r) { const n = { ...edit }; delete n[g.id]; setEdit(n); } }}
                    className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50">{t("บันทึก", "Save")}</button>
                  <button type="button" onClick={() => { const n = { ...edit }; delete n[g.id]; setEdit(n); }} className="h-8 rounded-lg border border-slate-300 px-2 text-xs">{t("ยกเลิก", "Cancel")}</button>
                </>
              ) : (
                <>
                  <Icon name="tag" className="text-slate-400" />
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{g.name_th}{g.name_en ? <span className="text-slate-400"> · {g.name_en}</span> : null}</span>
                  <span className="text-[11px] text-slate-500">{t(`${used(g.id)} ชิ้น`, `${used(g.id)} parts`)}</span>
                  {g.status === "trash"
                    ? <button type="button" disabled={busy} onClick={() => run({ action: "tag_restore", id: g.id }, t("กู้คืนแล้ว", "Restored"))} className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-300 px-2.5 text-xs"><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button>
                    : <>
                      <button type="button" onClick={() => setEdit({ ...edit, [g.id]: { th: g.name_th, en: g.name_en ?? "" } })} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500" title={t("แก้", "Edit")} aria-label={t("แก้", "Edit")}><Icon name="edit" /></button>
                      <button type="button" disabled={busy} onClick={() => run({ action: "tag_trash", id: g.id }, t("ย้ายแท็กไปถังขยะแล้ว", "Tag moved to trash"), { action: "tag_restore", id: g.id })} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:text-red-600" title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")}><Icon name="trash" /></button>
                    </>}
                </>
              )}
            </div>
          );
        })}
        <p className="text-[11px] text-slate-400">{t("ติดแท็กให้ชิ้นส่วนได้ที่ป๊อปแก้ชิ้นส่วน (กดการ์ดในคลัง) · ลบแท็ก = ย้ายไปถังขยะ กู้คืนได้ (แท็กที่เทศกาลยังใช้อยู่ลบไม่ได้)", "Tag parts from the part edit popup (click a card in the library). Deleted tags go to trash and can be restored. Tags used by a season can't be deleted.")}</p>
      </div>
    </ERPModal>
  );
}
