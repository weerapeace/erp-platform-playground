"use client";

/**
 * StatFilterCardsCustom — การ์ดตัวเลขกดกรองที่ "ผู้ใช้แต่งเองได้" (ส่วนหนึ่งของของกลาง stat-filter-cards)
 *
 * เจ้าของขอ 2026-12-10 (ออกแบบหน้า Partners ข้อเสนอ 1 + 4): การ์ดตั้งค่าแต่งได้ ใส่พื้นหลังได้
 *   • ปุ่ม "แต่งการ์ด" → เลือกการ์ดที่โชว์ + เรียงลำดับ · สีเดียวทุกใบหรือสีตามการ์ด · พื้นหลัง (ไม่มี/สีอ่อน/ลายคลื่น/ลายจุด/รูปของฉัน)
 *   • เก็บต่อคน (useUserPref → ตามไปทุกเครื่อง) · แอดมิน (admin.users) กด "ใช้เป็นค่าทีม" ให้ทุกคนเห็นแบบเดียวกัน
 *   • คืนค่าเริ่มต้น / ย้อนกลับ (แจ้งผลมุมจอ) ได้ทุกครั้ง · ค่าทีมบันทึกผ่าน /api/ui-config (audit setting_change)
 * กดกรอง: กติกาเดียวกับ StatFilterCards (ใบแรก = ทั้งหมด · กดใบที่เลือกซ้ำ = กลับใบแรก · ใบที่เป็น 0 ซ่อน ยกเว้นใบแรก/ที่เลือก/keep)
 * ใช้เมื่อ: หัวรายการที่อยากให้คนแต่งหน้าตาการ์ดได้ · หน้าอื่นที่ใช้ StatFilterCards เดิมหน้าตาไม่เปลี่ยน
 * การ์ดต้องมี color ("#rrggbb") + icon เป็นไอคอนเส้นที่ตามสีรอบ ๆ (เช่น <Icon name="truck" />)
 * การ์ดที่ต้องมีสิทธิ์ (เช่น ยอดเงิน) → หน้าตัดออกก่อนส่งเข้ามา
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { r2ImageUrl } from "@/lib/r2-image";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import {
  DEFAULT_STAT_CARDS_BG, STAT_CARD_SWATCHES, STAT_CARDS_TEAM_KEY, moveStatCard, parseStatCardsLook, pickStatCardsLook,
  statCardBackground, statCardsPrefKey, teamStatCardsLook, toggleStatCard, visibleStatCardKeys, withTeamStatCardsLook,
  type StatCardsBg, type StatCardsLook,
} from "@/lib/stat-cards-look";
import type { StatFilterCard } from "./index";

const parseMine = (raw: unknown): StatCardsLook | null => parseStatCardsLook(raw);
const FALLBACK_COLOR = "#475569";

/**
 * อ่านหน้าตาการ์ดของชุดนี้ (ค่าของฉัน > ค่าทีม > ค่าตั้งต้น) — ใช้ซ้ำได้ เช่น แถบปกของ drawer ให้พื้นหลังเดียวกับการ์ด
 * photoUrl = ลิงก์รูปพื้นหลังที่ย่อแล้ว (เฉพาะ bg = photo)
 */
export function useStatCardsLook(scope: string) {
  const [mine, setMine] = useUserPref<StatCardsLook | null>(statCardsPrefKey(scope), null, parseMine);
  const [teamAll, setTeamAll] = useState<unknown>(null);
  const loadTeam = useCallback(async (): Promise<unknown> => {
    try {
      const r = await apiFetch(`/api/ui-config?key=${STAT_CARDS_TEAM_KEY}`);
      if (!r.ok) return null;
      const j = await r.json();
      setTeamAll(j?.value ?? {});
      return (j?.value ?? {}) as unknown;
    } catch { return null; }
  }, []);
  useEffect(() => { void loadTeam(); }, [loadTeam]);
  const team = useMemo(() => teamStatCardsLook(teamAll, scope), [teamAll, scope]);
  const look = pickStatCardsLook(mine, team);
  const bg: StatCardsBg = look.bg ?? DEFAULT_STAT_CARDS_BG;
  const photoUrl = bg === "photo" ? r2ImageUrl(look.photo ?? null, 800) : null;
  return { mine, setMine, team, teamAll, setTeamAll, loadTeam, look, bg, photoUrl };
}

export function StatFilterCardsCustom({ scope, cards, value, onChange, defaultHidden = [], className = "" }: {
  /** ชื่อชุดการ์ดของหน้า (ใช้แยกค่าที่จำ) เช่น "partners" */
  scope: string;
  /** การ์ดทั้งหมดที่หน้านี้มี (ตามสิทธิ์แล้ว) — ใบแรก = ทั้งหมด */
  cards: StatFilterCard[];
  value: string;
  onChange: (key: string) => void;
  /** การ์ดที่ซ่อนไว้ก่อน (ผู้ใช้ติ๊กเปิดได้ในแต่งการ์ด) */
  defaultHidden?: string[];
  className?: string;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canTeam = can("admin.users");
  const { mine, setMine, team, teamAll, setTeamAll, loadTeam, look, bg, photoUrl } = useStatCardsLook(scope);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const snapshot = useRef<StatCardsLook | null>(null);

  const allKeys = useMemo(() => cards.map((c) => c.key), [cards]);
  const first = allKeys[0] ?? "";
  const shownKeys = visibleStatCardKeys(allKeys, look, defaultHidden);
  const byKey = useMemo(() => new Map(cards.map((c) => [c.key, c])), [cards]);
  const shown = shownKeys.map((k) => byKey.get(k)).filter((c): c is StatFilterCard => !!c)
    .filter((c) => c.key === first || c.key === value || c.value == null || c.value !== 0 || c.keep || c.display != null);
  const colorOf = (c: StatFilterCard) => look.color || c.color || FALLBACK_COLOR;

  // เปลี่ยนค่าของฉัน (เริ่มจากค่าที่เห็นอยู่ = ค่าทีม ถ้ายังไม่เคยตั้งเอง)
  const edit = (fn: (l: StatCardsLook) => StatCardsLook) => setMine(fn({ ...look }));

  const openPanel = () => { snapshot.current = mine; setOpen(true); };
  const closePanel = () => {
    setOpen(false);
    const before = snapshot.current;
    if (JSON.stringify(before) !== JSON.stringify(mine)) toast.undo(t("บันทึกหน้าตาการ์ดแล้ว", "Card look saved"), () => setMine(before));
  };
  const resetMine = () => {
    const before = mine;
    setMine(null);
    toast.undo(t("คืนค่าเริ่มต้นแล้ว", "Reset to default"), () => setMine(before));
  };

  const saveTeam = async (next: StatCardsLook | null) => {
    setBusy(true);
    try {
      const fresh = (await loadTeam()) ?? teamAll;   // อ่านล่าสุดก่อนเขียน ไม่ทับหน้าอื่น
      const before = teamStatCardsLook(fresh, scope);
      const value = withTeamStatCardsLook(fresh, scope, next);
      const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: STAT_CARDS_TEAM_KEY, value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      setTeamAll(value);
      toast.undo(next ? t("ตั้งเป็นค่าทีมแล้ว — ทุกคนที่ยังไม่แต่งเองจะเห็นแบบนี้", "Set as team default") : t("ล้างค่าทีมแล้ว", "Team default cleared"),
        () => void saveTeam(before));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  const uploadPhoto = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast.error(t("รับเฉพาะไฟล์รูป", "Images only")); return; }
    setBusy(true);
    try {
      const r = await uploadImagesWithDupCheck([file], {
        folder: "stat-card-bg", max: 1200, target: t("พื้นหลังการ์ด", "Card background"),
        onError: (_, e) => toast.error(t("อัปโหลดรูปไม่สำเร็จ: ", "Upload failed: ") + e.message),
      });
      const key = r?.keys[0];
      if (key) edit((l) => ({ ...l, bg: "photo", photo: key }));
    } finally { setBusy(false); }
  };

  const BG_LABEL: Record<StatCardsBg, string> = {
    none: t("ไม่มี", "None"), tint: t("สีอ่อน", "Tint"), wave: t("ลายคลื่น", "Wave"), dots: t("ลายจุด", "Dots"), photo: t("รูปของฉัน", "My photo"),
  };

  return (
    <div className={className}>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(112px, 1fr))" }}>
        {shown.map((c) => {
          const on = c.key === value;
          const col = colorOf(c);
          const style: CSSProperties = { background: statCardBackground(bg, col, photoUrl), ...(on ? { outline: `2px solid ${col}`, outlineOffset: -1 } : null) };
          return (
            <button key={c.key} type="button" aria-pressed={on} title={typeof c.hint === "string" ? c.hint : undefined}
              onClick={() => onChange(on && c.key !== first ? first : c.key)}
              className={`min-w-0 rounded-xl border px-3 py-2 text-left transition ${on ? "border-transparent" : "border-slate-200 hover:border-slate-300"}`} style={style}>
              <div className="flex items-center gap-1.5 text-[12px] text-slate-600">
                <span className="flex-none" style={{ color: col }} aria-hidden>{c.icon}</span><span className="truncate">{c.label}</span>
              </div>
              <div className="mt-0.5 truncate text-[20px] font-semibold leading-tight tabular-nums" style={{ color: c.key === first ? "#1e293b" : col }}>
                {c.display != null ? c.display
                  : c.value == null ? <span className="inline-block h-5 w-10 animate-pulse rounded bg-slate-100 align-middle" /> : c.value.toLocaleString()}
              </div>
            </button>
          );
        })}
        <button type="button" onClick={openPanel} title={t("แต่งการ์ด — เลือกการ์ด สี พื้นหลัง", "Customize cards — pick cards, color, background")}
          className="flex min-h-[58px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 text-[12px] text-slate-500 hover:border-slate-400 hover:text-slate-700">
          <Icon name="adjustments-horizontal" /> {t("แต่งการ์ด", "Customize")}
        </button>
      </div>

      <ERPModal open={open} onClose={closePanel} title={t("แต่งการ์ด", "Customize cards")} size="md"
        description={mine ? t("ค่าของฉัน (ตามไปทุกเครื่อง)", "My settings (synced across devices)") : team ? t("ตอนนี้ใช้ค่าทีม — แก้แล้วจะเป็นค่าของฉัน", "Using team default — edits become yours") : t("ค่าตั้งต้น — แก้แล้วจะเป็นค่าของฉัน", "Default — edits become yours")}
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            <button type="button" onClick={resetMine} disabled={!mine}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] text-slate-600 hover:bg-slate-50 disabled:opacity-40">
              <Icon name="arrow-back-up" /> {t("คืนค่าเริ่มต้น", "Reset")}
            </button>
            {canTeam && (
              <>
                <button type="button" disabled={busy} onClick={() => void saveTeam({ ...look })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                  <Icon name="users" /> {t("ใช้เป็นค่าทีม", "Set as team default")}
                </button>
                {team && (
                  <button type="button" disabled={busy} onClick={() => void saveTeam(null)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-rose-600 hover:bg-rose-50 disabled:opacity-40">
                    <Icon name="trash" /> {t("ล้างค่าทีม", "Clear team default")}
                  </button>
                )}
              </>
            )}
            <button type="button" onClick={closePanel} className="ml-auto h-9 rounded-lg bg-slate-900 px-4 text-[13px] font-semibold text-white hover:bg-slate-800">{t("เสร็จ", "Done")}</button>
          </div>
        }>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-slate-500">{t("การ์ดที่โชว์", "Cards shown")}</div>
            <div className="flex flex-col gap-1">
              {[...shownKeys, ...allKeys.filter((k) => !shownKeys.includes(k))].map((k) => {
                const c = byKey.get(k); if (!c) return null;
                const isOn = shownKeys.includes(k);
                const idx = shownKeys.indexOf(k);
                return (
                  <div key={k} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[13px] ${isOn ? "border-slate-200 bg-white" : "border-dashed border-slate-200 bg-slate-50 text-slate-400"}`}>
                    <input type="checkbox" checked={isOn} disabled={k === first} aria-label={c.label}
                      onChange={() => edit((l) => toggleStatCard(allKeys, l, k, defaultHidden))} />
                    <span style={{ color: colorOf(c) }} aria-hidden>{c.icon}</span>
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    <span className="tabular-nums text-[12px] text-slate-400">{c.value ?? ""}</span>
                    {isOn && k !== first && (
                      <span className="flex">
                        <button type="button" disabled={idx <= 1} onClick={() => edit((l) => moveStatCard(allKeys, l, k, -1, defaultHidden))}
                          aria-label={t("เลื่อนขึ้น", "Move up")} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><Icon name="chevron-up" /></button>
                        <button type="button" disabled={idx >= shownKeys.length - 1} onClick={() => edit((l) => moveStatCard(allKeys, l, k, 1, defaultHidden))}
                          aria-label={t("เลื่อนลง", "Move down")} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><Icon name="chevron-down" /></button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-slate-500">{t("สี", "Color")}</div>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => edit((l) => ({ ...l, color: null }))}
                className={`h-7 rounded-full border px-2.5 text-[12px] ${!look.color ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>{t("ตามการ์ด", "Per card")}</button>
              {STAT_CARD_SWATCHES.map((s) => (
                <button key={s} type="button" aria-label={s} onClick={() => edit((l) => ({ ...l, color: s }))}
                  className={`h-6 w-6 rounded-full ${look.color === s ? "ring-2 ring-slate-900 ring-offset-2" : ""}`} style={{ background: s }} />
              ))}
              <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-slate-300" title={t("เลือกสีเอง", "Custom color")}
                style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}>
                <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={look.color || "#4f46e5"}
                  onChange={(e) => edit((l) => ({ ...l, color: e.target.value }))} />
              </label>
            </div>
            <div className="mb-1.5 text-[12px] font-semibold text-slate-500">{t("พื้นหลังการ์ด", "Card background")}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(["none", "tint", "wave", "dots", "photo"] as StatCardsBg[]).map((b) => (
                <button key={b} type="button"
                  onClick={() => b === "photo" && !look.photo ? undefined : edit((l) => ({ ...l, bg: b }))}
                  className={`overflow-hidden rounded-lg border text-[11.5px] ${bg === b ? "border-indigo-400 ring-1 ring-indigo-200" : "border-slate-200 hover:border-slate-300"}`}>
                  <div className="h-8" style={{ background: statCardBackground(b, look.color || "#4f46e5", b === "photo" ? r2ImageUrl(look.photo ?? null, 200) : null) }} />
                  <div className="px-1 py-0.5 text-slate-600">{BG_LABEL[b]}</div>
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <label className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[12px] text-slate-600 hover:bg-slate-50 ${busy ? "pointer-events-none opacity-50" : ""}`}>
                <Icon name="upload" /> {look.photo ? t("เปลี่ยนรูป", "Change photo") : t("อัปโหลดรูป", "Upload photo")}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { void uploadPhoto(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {look.photo && (
                <button type="button" onClick={() => edit((l) => ({ ...l, photo: null, bg: l.bg === "photo" ? DEFAULT_STAT_CARDS_BG : l.bg }))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-rose-600 hover:bg-rose-50">
                  <Icon name="trash" /> {t("เอารูปออก", "Remove photo")}
                </button>
              )}
            </div>
            <p className="mt-2 text-[11.5px] text-slate-400">{t("เปลี่ยนแล้วเห็นผลทันที · ปิดหน้าต่างแล้วกด “ย้อนกลับ” ที่แจ้งผลมุมจอได้", "Changes apply instantly · press Undo on the toast after closing")}</p>
          </div>
        </div>
      </ERPModal>
    </div>
  );
}
