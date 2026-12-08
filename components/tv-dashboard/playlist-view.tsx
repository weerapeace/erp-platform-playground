"use client";
/**
 * เนื้อหาหน้า /admin/tv/playlist — รายการวน (ดีไซน์ทีวีโรงงาน 2026-12-08 · artifact 61452100 หน้า "รายการวน")
 *   ตั้งค่าให้ ค่ากลาง / รายเครื่อง → จอที่วนบนทีวี (▲▼ เรียงลำดับ · เปิด/ปิด · แอนิเมชัน · วินาที · จัดจอ) → ตัวเลือก (ข้ามจอที่ยังไม่มีข้อมูล) → บันทึก
 *   ใช้ค่ากลาง/override เดิม (กลุ่ม "playlist" = playlist + skipEmpty) · บันทึกแล้วย้อนกลับได้จากแจ้งผล · ลงประวัติที่ /api/tv/admin
 *   เปิดมาที่เครื่องเดียว: /admin/tv/playlist?device=<id>
 *   ธีมต่อแผนก (playlist[].theme) ไม่อยู่ในดีไซน์หน้านี้ — เก็บค่าเดิมไว้ ไม่ลบ (ดู docs/tv-rotation-open-questions.md)
 */
import Link from "next/link";
import { ErrorState, LoadingState } from "@/components/state-views";
import { ToggleSwitch } from "@/components/toggle-switch";
import { TvGroupGate, TvSaveBar, TvScopeBar, TvSettingsCard, TvSubPageHeader, useTvSettingsScope } from "@/components/tv-dashboard/settings-scope";
import { deptByKey } from "@/lib/dept-status";
import { TV_ANIM_LABEL, type TvAnimMode, type TvPlaylistItem } from "@/lib/tv-dashboard";

const SECS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 300];
const secLabel = (s: number) => (s < 60 ? `${s} วินาที` : `${s / 60} นาที`);
const sel = "h-9 rounded-[9px] border border-slate-300 bg-white px-2 text-[13px] disabled:opacity-60";

/** เนื้อหาหน้า รายการวน (ไม่รวมด่านสิทธิ์/เปลือกหน้า) — page.tsx ครอบด้วยสิทธิ์ tv.manage */
export function TvPlaylistView({ enabled = true }: { enabled?: boolean }) {
  const scope = useTvSettingsScope(enabled);
  const { data, err, draft, set } = scope;

  const pl = draft?.playlist ?? [];
  const upd = (i: number, patch: Partial<TvPlaylistItem>) => set({ playlist: pl.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= pl.length) return;
    const a = pl.slice(); [a[i], a[j]] = [a[j], a[i]];
    set({ playlist: a });
  };

  return (
      <div className="mx-auto flex max-w-[1080px] flex-col gap-5 px-5 pb-[70px] pt-7">
        <TvSubPageHeader title="รายการวน" hint="เลือกว่าจะวนจอแผนกไหน เรียงลำดับ ตั้งเวลาและแอนิเมชันแต่ละจอ" />
        {err ? <ErrorState title={err} onRetry={() => void scope.load()} /> : !data || !draft ? <LoadingState variant="cards" rows={3} /> : <>
          {scope.active.length > 0 && <TvScopeBar scope={scope} />}
          <TvGroupGate scope={scope} group="playlist">
            <TvSettingsCard title="จอที่วนบนทีวี" hint="ปิดจอที่ไม่อยากให้ขึ้น · ลำดับบนลงล่างคือลำดับที่ทีวีวน">
              <div className="flex flex-col">
                {pl.map((p, i) => {
                  const dd = deptByKey(p.dept);
                  const ls = data.layouts[p.dept];
                  const multi = (ls?.pages ?? 1) > 1;
                  const meta = ls?.version
                    ? `เวอร์ชัน ${ls.version} · ${multi ? `${ls.pages} หน้า รวม ${ls.cycleSec} วิ · ` : ""}${ls.widgets} กล่อง${ls.draftChanged ? " · มีร่างยังไม่เผยแพร่" : ""}`
                    : "ใช้แม่แบบเริ่มต้น (ยังไม่เคยจัดจอ)";
                  const label = dd?.label ?? p.dept;
                  return (
                    <div key={p.dept} className={`flex flex-wrap items-center gap-3 border-b border-slate-100 px-[18px] py-3 ${p.on ? "" : "opacity-60"}`}>
                      <span className="flex flex-col">
                        <button type="button" onClick={() => swap(i, i - 1)} disabled={i === 0} aria-label={`เลื่อน ${label} ขึ้น`} className="px-1.5 py-0.5 text-[11px] leading-none text-slate-400 hover:text-slate-700 disabled:cursor-default disabled:hover:text-slate-400">▲</button>
                        <button type="button" onClick={() => swap(i, i + 1)} disabled={i === pl.length - 1} aria-label={`เลื่อน ${label} ลง`} className="px-1.5 py-0.5 text-[11px] leading-none text-slate-400 hover:text-slate-700 disabled:cursor-default disabled:hover:text-slate-400">▼</button>
                      </span>
                      <ToggleSwitch on={p.on} onChange={(on) => upd(i, { on })} size="lg" tone="blue" title={`เปิดจอ ${label}`} />
                      <span className="flex min-w-[180px] flex-1 flex-col gap-0.5">
                        <span className="text-[15px] font-semibold text-slate-900">{label}</span>
                        <span className="text-xs text-slate-500">{meta}</span>
                      </span>
                      {/* มือถือ: ตัวเลือก 3 ชิ้นเรียงแถวเดียวเต็มกว้าง · PC: ต่อท้ายแถวเหมือนดีไซน์ */}
                      <div className="flex w-full items-center gap-3 sm:w-auto">
                      <select value={p.anim ?? ""} onChange={(e) => upd(i, { anim: (e.target.value || undefined) as TvAnimMode | undefined })} aria-label="แอนิเมชันของจอนี้" className={`${sel} min-w-0 flex-1 sm:flex-none`}>
                        <option value="">แอนิเมชัน: ตามค่าหลัก</option>
                        {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => <option key={m} value={m}>แอนิเมชัน: {TV_ANIM_LABEL[m]}</option>)}
                      </select>
                      {/* จอหลายหน้า: ทีวีใช้วินาทีของแต่ละหน้า (ตั้งที่ จัดจอ) */}
                      <select value={p.seconds} onChange={(e) => upd(i, { seconds: Number(e.target.value) })} disabled={multi} aria-label="อยู่นานต่อจอ"
                        title={multi ? "จอนี้มีหลายหน้า — ทีวีใช้วินาทีของแต่ละหน้า (ตั้งที่ จัดจอ)" : undefined} className={sel}>
                        {SECS.map((s) => <option key={s} value={s}>{secLabel(s)}</option>)}
                        {!SECS.includes(p.seconds) && <option value={p.seconds}>{p.seconds} วินาที</option>}
                      </select>
                      <Link href={`/admin/tv/editor?dept=${p.dept}`} className="inline-flex h-9 items-center rounded-[9px] border border-slate-300 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50">จัดจอ</Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </TvSettingsCard>
            <TvSettingsCard title="ตัวเลือก">
              <div className="flex flex-wrap items-center gap-3.5 border-b border-slate-100 px-[18px] py-3.5">
                <span className="flex min-w-[200px] flex-1 flex-col gap-0.5">
                  <span className="text-[15px] text-slate-900">ข้ามจอที่ยังไม่มีข้อมูล</span>
                  <span className="text-xs text-slate-500">เช่น แผนกที่ยังไม่มีงานเลย ทีวีจะไม่แสดงจอว่าง</span>
                </span>
                <ToggleSwitch on={draft.skipEmpty} onChange={(v) => set({ skipEmpty: v })} size="lg" tone="blue" title="ข้ามจอที่ยังไม่มีข้อมูล" />
              </div>
            </TvSettingsCard>
          </TvGroupGate>
          <TvSaveBar scope={scope} />
        </>}
      </div>
  );
}
