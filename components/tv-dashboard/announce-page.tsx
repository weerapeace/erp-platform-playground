"use client";
/**
 * 📺 หน้า "ประกาศ" ของทีวีโรงงาน — ตามดีไซน์ artifact 61452100… (2026-12-08 · ทำตามดีไซน์ทุกจุด)
 *   ‹ กลับหน้าแรก · หัวเรื่อง "ประกาศ" · 2 แท็บแยกกัน (ห้ามรวมฟอร์ม):
 *   1) ประกาศขึ้นทีวี (แถบข้อความ) — ประกาศปัจจุบัน (แก้/เอาลง) · ข้อความ 0/300 · แสดงนาน · ขึ้นที่ · ขึ้นแทนประกาศเดิม
 *      + การ์ด "หน้าตาและแอนิเมชัน" (ตัวอย่าง+เล่นซ้ำ · ธีม · ตอนขึ้นจอ 1 แบบ · ระหว่างค้างจอ 1 แบบ · ความเร็วตัววิ่ง · ความแรง)
 *   2) ประกาศด่วน (ป๊อปกลางจอ) — รายการ + ฟอร์ม (urgent-panel.tsx)
 *      + การ์ด "หน้าตาและแอนิเมชัน" = ค่าเริ่มต้นของทุกประกาศด่วน (ตอนขึ้น/ระหว่างค้าง เลือกได้หลายแบบ)
 *   หน้าตา/แอนิเมชันบันทึกเองหลังหยุดกด ~1 วิ (ดีไซน์ไม่มีปุ่มบันทึก) · ย้อนกลับได้จากแจ้งผลมุมจอ · ทุกครั้งลงประวัติ (API)
 *   ใช้ทั้งในหน้า /admin/tv/announce (เต็มหน้า) และในแท็บของ /admin/tv (embedded)
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  DEFAULT_ANNOUNCE_STYLE, DEFAULT_URGENT_ANIM, TV_ANIM_CALM, TV_ANN_ENTER, TV_ANN_LOOP, TV_ANN_SPEED, TV_URGENT_ENTER, TV_URGENT_LOOP,
  activeAnnounce, type TvAnnounce, type TvAnnounceStyle, type TvAnnTheme, type TvLive, type TvLookFlags, type TvUrgent, type TvUrgentAnim,
} from "@/lib/tv-dashboard";
import type { TvDevice } from "@/lib/tv-dashboard-server";
import { ANN_THEME_CHIPS, TvAnnouncePreview, annThemeName, announceStyleLabel } from "./announce-style";
import { TvUrgentPanel, UrgentPreview } from "./urgent-panel";

export type TvAnnounceKind = "tv" | "urgent";
const FOR: [number | null, string][] = [[30, "30 นาที"], [60, "1 ชั่วโมง"], [120, "2 ชั่วโมง"], [240, "4 ชั่วโมง"], [480, "ทั้งกะ (8 ชม.)"], [null, "จนกว่าจะกดเอาลง"]];
const SAMPLE_BAR = "บ่ายนี้ 14:00 ประชุมหัวหน้าไลน์ที่ห้องประชุมใหญ่";
const SAMPLE_URGENT: TvUrgent = { id: "sample", title: "ด่วน! ส่งของลูกค้า A บ่ายนี้", detail: "แพ็กให้เสร็จก่อน 15:00 รถมารับ 15:30", items: [], images: [], startAt: new Date().toISOString(), until: null, by: null, at: new Date().toISOString() };

const btnSm = "inline-flex h-[34px] items-center rounded-[9px] border border-gray-300 bg-white px-3 text-[13px] hover:bg-gray-50 disabled:opacity-40";
const sel = "h-[38px] rounded-[9px] border border-gray-300 bg-white px-2.5 text-sm";
/** ชิปน้ำเงิน (ดีไซน์ chipS) */
const chip = (on: boolean) => `inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] ${on ? "border-blue-600 bg-blue-50 text-blue-800" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** กล่องหัวข้อ (ดีไซน์ SEC: หัว 16 · คำอธิบาย 13 · เส้นใต้หัว) */
function Section({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-gray-200 bg-white">
      {title && (
        <div className="flex flex-col gap-0.5 border-b border-gray-100 px-[18px] py-3.5">
          <span className="text-base font-semibold text-gray-900">{title}</span>
          {hint && <span className="text-[13px] text-gray-500">{hint}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** บันทึกเองหลังหยุดแก้ ~1 วิ + แจ้งผลพร้อมปุ่มย้อนกลับ (ดีไซน์ไม่มีปุ่มบันทึก) */
function useAutoSave<T>(saved: T, send: (v: T) => Promise<T | null>, label: (v: T) => string) {
  const toast = useToast();
  const [draft, setDraft] = useState<T>(saved);
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(saved);
  // ค่าจากเซิร์ฟเวอร์เปลี่ยน (โหลดใหม่/ย้อนกลับ) และไม่มีที่แก้ค้าง → ตามค่าใหม่
  useEffect(() => {
    const wasClean = same(draft, savedRef.current);
    savedRef.current = saved;
    if (wasClean) setDraft(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(saved)]);
  useEffect(() => {
    if (same(draft, saved)) return;
    const t = setTimeout(async () => {
      const prev = saved;
      setSaving(true);
      const got = await send(draft);
      setSaving(false);
      if (!got) return;
      toast.undo(`บันทึกหน้าตาแล้ว (${label(got)}) · ทีวีเปลี่ยนภายในไม่กี่วินาที`, async () => {
        const back = await send(prev);
        if (back) setDraft(back);
      });
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(draft), JSON.stringify(saved)]);
  return { draft, setDraft, saving, dirty: !same(draft, saved) };
}

export function TvAnnouncePage({ live, devices, look, at, onLive, kind: kindProp, onKind, onBack, title }: {
  live: TvLive | undefined; devices: TvDevice[];
  /** หน้าตาจอค่ากลาง (ใช้ทำตัวอย่าง + ธีม "ตามธีมจอ") */
  look: TvLookFlags;
  /** แถบประกาศขึ้นที่ไหน (ตั้งที่หน้าตาจอ → หัวจอกลาง) */
  at: "top" | "bottom";
  /** อัปเดตข้อมูลสดในหน้าแม่หลังบันทึก */
  onLive: (patch: Partial<TvLive>) => void;
  kind?: TvAnnounceKind; onKind?: (k: TvAnnounceKind) => void;
  /** มี = โชว์ "‹ กลับหน้าแรก" + หัวเรื่อง (หน้าเต็ม) */
  onBack?: () => void;
  /** โชว์หัวเรื่อง "ประกาศ" + คำอธิบาย โดยไม่มีปุ่มกลับ (หน้าแม่วางปุ่มกลับเอง เช่น /admin/tv) */
  title?: boolean;
}) {
  const [kindOwn, setKindOwn] = useState<TvAnnounceKind>(kindProp ?? "tv");
  const kind = kindProp ?? kindOwn;
  const setKind = (k: TvAnnounceKind) => { setKindOwn(k); onKind?.(k); };
  return (
    <div className="flex flex-col gap-4">
      {(onBack || title) && (
        <div className="flex flex-col gap-1.5">
          {onBack && <button type="button" onClick={onBack} className="self-start py-1 text-sm text-blue-700 hover:underline">‹ กลับหน้าแรก</button>}
          <h1 className="m-0 text-[26px] font-bold text-gray-900">ประกาศ</h1>
          <p className="m-0 text-sm text-gray-500">ข้อความถึงคนในโรงงานผ่านทีวี · ไม่ผูกกับค่ากลาง/แต่ละเครื่อง</p>
        </div>
      )}
      <Section>
        <div className="p-3">
          <ScrollTabs activeKey={kind} onChange={(k) => setKind(k as TvAnnounceKind)} ariaLabel="ชนิดประกาศ" kit={{ style: "pill", color: "#2563eb", radius: 10, size: "lg" }}
            items={[{ key: "tv", label: "ประกาศขึ้นทีวี (แถบข้อความ)" }, { key: "urgent", label: "ประกาศด่วน (ป๊อปกลางจอ)" }]} />
        </div>
      </Section>
      {kind === "tv"
        ? <BarTab live={live} devices={devices} look={look} at={at} onLive={onLive} />
        : <UrgentTab live={live} devices={devices} look={look} onLive={onLive} />}
    </div>
  );
}

// ─────────────────────────── แท็บ 1: ประกาศขึ้นทีวี (แถบข้อความ) ───────────────────────────
function BarTab({ live, devices, look, at, onLive }: { live: TvLive | undefined; devices: TvDevice[]; look: TvLookFlags; at: "top" | "bottom"; onLive: (p: Partial<TvLive>) => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [forMin, setForMin] = useState<number | null>(60);
  const [dev, setDev] = useState("");
  const [busy, setBusy] = useState(false);
  const [rp, setRp] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const cur = activeAnnounce(live, new Date());
  const tvs = devices.filter((d) => !d.deleted_at && !d.revoked_at);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "ทำรายการไม่สำเร็จ"); return null; }
      return j as { announce?: TvAnnounce | null; previous?: TvAnnounce | null; announceStyle?: TvAnnounceStyle; urgentAnim?: TvUrgentAnim };
    } finally { setBusy(false); }
  };
  /** ใส่ประกาศเดิมกลับ (ย้อนกลับ) — เวลาที่เหลือคิดจากของเดิม · หมดเวลาไปแล้ว = เอาลงเฉย ๆ */
  const restore = async (prev: TvAnnounce | null | undefined) => {
    const left = prev?.until ? Math.round((new Date(prev.until).getTime() - Date.now()) / 60_000) : null;
    const j = prev && (left === null || left > 0)
      ? await post({ action: "announce", text: prev.text, minutes: left === null ? null : Math.max(5, left), devices: prev.devices ?? null })
      : await post({ action: "announce_clear" });
    if (j) onLive({ announce: j.announce ?? null });
  };
  const send = async () => {
    if (!text.trim()) { toast.error("พิมพ์ข้อความก่อน"); return; }
    const j = await post({ action: "announce", text, minutes: forMin, devices: dev ? [dev] : null });
    if (!j) return;
    onLive({ announce: j.announce ?? null }); setText("");
    toast.undo("ขึ้นประกาศบนทีวีแล้ว (ช่องสดไม่ติด = ขึ้นภายใน 1 นาที)", () => { void restore(j.previous); });
  };
  const clear = async () => {
    const j = await post({ action: "announce_clear" });
    if (!j) return;
    onLive({ announce: null });
    toast.undo("เอาประกาศลงจากทีวีแล้ว", () => { void restore(j.previous); });
  };

  const saved = live?.announceStyle ?? DEFAULT_ANNOUNCE_STYLE;
  const st = useAutoSave<TvAnnounceStyle>(saved, async (v) => {
    const j = await post({ action: "announce_style", item: v });
    if (!j?.announceStyle) return null;
    onLive({ announceStyle: j.announceStyle });
    return j.announceStyle;
  }, announceStyleLabel);
  const set = (p: Partial<TvAnnounceStyle>) => { st.setDraft({ ...st.draft, ...p }); setRp((n) => n + 1); };
  const untilText = cur?.until ? `ถึง ${new Date(cur.until).toLocaleString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok", ...(new Date(cur.until).toDateString() !== new Date().toDateString() ? { day: "numeric", month: "short" } : {}) })} น.` : "จนกว่าจะเอาลง";

  return (
    <>
      <Section title="ประกาศขึ้นทีวี" hint="ข้อความจากหัวหน้า ขึ้นทุกจอทันที (บนหัวจอกลาง หรือแถบล่างจอ — เลือกที่หน้าตาจอ)">
        <div className="flex flex-col gap-3 px-[18px] py-4">
          {cur ? (
            <div className="flex flex-wrap items-center gap-2.5 rounded-[10px] border border-amber-300 bg-amber-50 p-3">
              <span className="min-w-[200px] flex-1 break-words font-semibold text-amber-900">{cur.text}</span>
              <span className="text-xs text-amber-700">{untilText}</span>
              <button type="button" className={btnSm} disabled={busy} onClick={() => { setText(cur.text); setDev(cur.devices?.[0] ?? ""); taRef.current?.focus(); }}>แก้</button>
              <button type="button" className={btnSm} disabled={busy} onClick={() => void clear()}>เอาลง</button>
            </div>
          ) : <div className="text-sm text-gray-400">ตอนนี้ไม่มีประกาศ</div>}
          <textarea ref={taRef} aria-label="ข้อความประกาศ" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="เช่น บ่ายนี้ 14:00 ประชุมหัวหน้าไลน์ที่ห้องประชุม"
            className="w-full resize-y rounded-[10px] border border-gray-300 px-3.5 py-2.5 text-[15px]" />
          <div className="flex flex-wrap items-center gap-2.5 text-sm text-gray-700">
            แสดงนาน
            <select aria-label="แสดงนาน" value={forMin ?? ""} onChange={(e) => setForMin(e.target.value ? Number(e.target.value) : null)} className={sel}>
              {FOR.map(([v, l]) => <option key={l} value={v ?? ""}>{l}</option>)}
            </select>
            ขึ้นที่
            <select aria-label="ขึ้นประกาศที่ทีวีเครื่องไหน" value={dev} onChange={(e) => setDev(e.target.value)} className={sel}>
              <option value="">ทีวีทุกเครื่อง</option>
              {tvs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <span className="text-xs text-gray-400">{text.length}/300</span>
            <button type="button" className="ml-auto h-[42px] rounded-[10px] bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" disabled={busy || !text.trim()} onClick={() => void send()}>
              {cur ? "ขึ้นแทนประกาศเดิม" : "ขึ้นประกาศ"}
            </button>
          </div>
        </div>
      </Section>

      <Section title="หน้าตาและแอนิเมชัน ของประกาศขึ้นทีวี" hint="เลือกธีมและแอนิเมชันได้หลายแบบพร้อมกัน แล้วดูตัวอย่างข้างบนได้เลย">
        <div className="flex flex-col gap-4 px-[18px] py-4">
          <PreviewBox name={annThemeName(st.draft.theme, look)} saving={st.saving} onReplay={() => setRp((n) => n + 1)}>
            <TvAnnouncePreview text={text.trim() || cur?.text || SAMPLE_BAR} style={st.draft} look={look} at={at} replayKey={rp} showReplay={false} />
          </PreviewBox>
          <ThemeRow value={st.draft.theme === "original" ? undefined : st.draft.theme} onPick={(theme) => set({ theme })} legacy="แถบส้มแบบเดิม" onLegacy={st.draft.theme !== "original" ? () => set({ theme: "original" }) : undefined} />
          <ChipRow n={2} title="ตอนขึ้นจอ" hint="เลือกได้อย่างเดียว · แตะซ้ำเพื่อไม่เลือก">
            {TV_ANN_ENTER.filter(([k]) => k !== "none").map(([k, l]) => {
              const on = st.draft.enter === k;
              return <button key={k} type="button" className={chip(on)} onClick={() => set({ enter: on ? "none" : k })}>{on ? "✓ " : ""}{l}</button>;
            })}
          </ChipRow>
          <div className="flex flex-col gap-2">
            <ChipRow n={3} title="ระหว่างค้างจอ" hint="เลือกได้อย่างเดียว · แตะซ้ำเพื่อไม่เลือก">
              {TV_ANN_LOOP.filter(([k]) => k !== "none").map(([k, l]) => {
                const on = st.draft.loop === k;
                return <button key={k} type="button" className={chip(on)} onClick={() => set({ loop: on ? "none" : k })}>{on ? "✓ " : ""}{l}</button>;
              })}
            </ChipRow>
            <label className="flex flex-wrap items-center gap-2.5 text-sm text-gray-700">ความเร็วตัววิ่ง
              <select aria-label="ความเร็วตัววิ่ง" value={st.draft.speed} onChange={(e) => set({ speed: e.target.value as TvAnnounceStyle["speed"] })} className={sel}>
                {TV_ANN_SPEED.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <CalmRow value={st.draft.calmAfter} onChange={(calmAfter) => set({ calmAfter })} />
          </div>
        </div>
      </Section>
    </>
  );
}

// ─────────────────────────── แท็บ 2: ประกาศด่วน (ป๊อปกลางจอ) ───────────────────────────
function UrgentTab({ live, devices, look, onLive }: { live: TvLive | undefined; devices: TvDevice[]; look: TvLookFlags; onLive: (p: Partial<TvLive>) => void }) {
  const toast = useToast();
  const [rp, setRp] = useState(0);
  const saved = live?.urgentAnim ?? DEFAULT_URGENT_ANIM;
  const st = useAutoSave<TvUrgentAnim>(saved, async (v) => {
    const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "urgent_anim_default", item: v }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return null; }
    onLive({ urgentAnim: j.urgentAnim as TvUrgentAnim });
    return j.urgentAnim as TvUrgentAnim;
  }, (a) => [annThemeName(a.theme, look, "การ์ดขาวแบบเดิม"), a.enter.map((k) => TV_URGENT_ENTER.find(([x]) => x === k)?.[1]).join("+") || "ไม่ขยับ"].join(" · "));
  const set = (p: Partial<TvUrgentAnim>) => { st.setDraft({ ...st.draft, ...p }); setRp((n) => n + 1); };
  const order = <T extends string>(all: readonly (readonly [T, string])[], picked: T[]) => all.map(([k]) => k).filter((k) => picked.includes(k));

  return (
    <>
      <Section title="ประกาศด่วน" hint="ป๊อปค้างกลางจอ ทับทุกแผนก ดังเสียงเตือน">
        <div className="flex flex-col gap-3 px-[18px] py-4">
          <TvUrgentPanel list={live?.urgent ?? []} devices={devices} look={look} defAnim={saved} onChange={(urgent) => onLive({ urgent })} />
        </div>
      </Section>

      <Section title="หน้าตาและแอนิเมชัน ของประกาศด่วน" hint="เลือกธีมและแอนิเมชันได้หลายแบบพร้อมกัน แล้วดูตัวอย่างข้างบนได้เลย">
        <div className="flex flex-col gap-4 px-[18px] py-4">
          <PreviewBox name={annThemeName(st.draft.theme, look, "การ์ดขาวแบบเดิม")} saving={st.saving} onReplay={() => setRp((n) => n + 1)}>
            <div className="max-w-[560px]"><UrgentPreview item={SAMPLE_URGENT} anim={st.draft} look={look} replayKey={rp} showReplay={false} /></div>
          </PreviewBox>
          <ThemeRow value={st.draft.theme === "original" ? undefined : st.draft.theme} onPick={(theme) => set({ theme })} legacy="การ์ดขาวขอบแดงแบบเดิม" onLegacy={st.draft.theme ? () => { const { theme: _drop, ...rest } = st.draft; void _drop; st.setDraft(rest); setRp((n) => n + 1); } : undefined} />
          <ChipRow n={2} title="ตอนขึ้นจอ" hint="แตะเลือกได้หลายแบบ">
            {TV_URGENT_ENTER.filter(([k]) => k !== "none").map(([k, l]) => {
              const on = st.draft.enter.includes(k);
              return <button key={k} type="button" className={chip(on)} onClick={() => set({ enter: on ? st.draft.enter.filter((x) => x !== k) : order(TV_URGENT_ENTER, [...st.draft.enter, k]) })}>{on ? "✓ " : ""}{l}</button>;
            })}
          </ChipRow>
          <div className="flex flex-col gap-2">
            <ChipRow n={3} title="ระหว่างค้างจอ" hint="แตะเลือกได้หลายแบบ">
              {TV_URGENT_LOOP.map(([k, l]) => {
                const on = st.draft.loop.includes(k);
                return <button key={k} type="button" className={chip(on)} onClick={() => set({ loop: on ? st.draft.loop.filter((x) => x !== k) : order(TV_URGENT_LOOP, [...st.draft.loop, k]) })}>{on ? "✓ " : ""}{l}</button>;
              })}
            </ChipRow>
            <CalmRow value={st.draft.calmAfter} onChange={(calmAfter) => set({ calmAfter })} />
          </div>
        </div>
      </Section>
    </>
  );
}

// ─────────────────────────── ชิ้นย่อยของการ์ดหน้าตา ───────────────────────────
function PreviewBox({ name, saving, onReplay, children }: { name: string; saving: boolean; onReplay: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] bg-slate-100 p-4">
      <div className="flex w-full items-center justify-between gap-2.5">
        <span className="text-[13px] text-gray-500">ตัวอย่างบนทีวี · ธีม {name}{saving ? " · กำลังบันทึก…" : ""}</span>
        <button type="button" onClick={onReplay} className="inline-flex h-[34px] items-center gap-1 rounded-[9px] border border-gray-300 bg-white px-3.5 text-[13px] hover:bg-gray-50"><Icon value="i:player-play" size={13} />เล่นซ้ำ</button>
      </div>
      {children}
    </div>
  );
}
function ChipRow({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-gray-900">{n}. {title} {hint && <span className="text-xs font-normal text-gray-500">{hint}</span>}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
/** 1. ธีม — 10 ปุ่มตามดีไซน์ · ค่าเดิม (ไม่มีปุ่มในดีไซน์) = ไม่มีปุ่มไหนติด + บอกว่าใช้แบบเดิมอยู่ · กลับไปแบบเดิมได้ */
function ThemeRow({ value, onPick, legacy, onLegacy }: { value: Exclude<TvAnnTheme, "original"> | undefined; onPick: (t: Exclude<TvAnnTheme, "original">) => void; legacy: string; onLegacy?: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-gray-900">1. ธีม</span>
      <div className="flex flex-wrap gap-2">
        {ANN_THEME_CHIPS.map(([k, l]) => <button key={k} type="button" className={chip(value === k)} onClick={() => onPick(k)}>{l}</button>)}
      </div>
      <span className="text-xs text-gray-500">
        ตามธีมจอ = เปลี่ยนตามธีมที่ตั้งไว้ที่หน้า “หน้าตาจอและขอบจอ”
        {!value && <> · ตอนนี้ใช้{legacy}อยู่ — แตะธีมเพื่อเปลี่ยน</>}
        {value && onLegacy && <> · <button type="button" className="text-blue-700 underline-offset-2 hover:underline" onClick={onLegacy}>กลับไปใช้{legacy}</button></>}
      </span>
    </div>
  );
}
function CalmRow({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2.5 text-sm text-gray-700">ความแรง
      <select aria-label="ความแรง" value={value} onChange={(e) => onChange(Number(e.target.value))} className={sel}>
        {TV_ANIM_CALM.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
