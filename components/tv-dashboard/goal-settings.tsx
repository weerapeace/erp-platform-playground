"use client";
/**
 * ⚙️ แผงตั้งค่ากล่องเป้า (หน้าจัดจอ /admin/tv/editor › คลิกกล่องเป้า) — เจ้าของเลือก 2026-12-15
 *   นับอะไร (ยอดผลิต / โพสต์วันนี้ / งานวันนี้) · เป้า (ตามแผน / เท่ากันทุกวัน / แยกวัน อา–ส) · ช่วงเวลาทำงาน
 *   หน้าตา 12 แบบ (เดิม 3 + ใหม่ 9 — goal-styles.tsx) · กรองแบรนด์/แพลตฟอร์ม + แท่งย่อย · คำให้กำลังใจ 4 ขั้น 2 ภาษา
 *   ครบเป้า N วันติด · ฉลองเมื่อครบ · เส้นควรถึงตอนนี้ · แดงเมื่อช้า · สีตามธีม/เลือกเอง (ColorInput)
 *   ทุกการแก้ = onPatch ของหน้าจัดจอ (ย้อนกลับ Ctrl+Z ได้ · บันทึกร่าง/เผยแพร่ลงประวัติเหมือนกล่องอื่น)
 *   ข้อมูลจริงวันนี้ (แบรนด์ให้เลือก · มีโพสต์กี่รายการ) = TvGoalEditorProvider จากหน้าจัดจอ (TvFeed.goal ของร่าง)
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ColorInput } from "@/components/color-picker";
import { ERPTime24 } from "@/components/form";
import { SearchableMultiSelect } from "@/components/searchable-select";
import { useT } from "@/components/i18n";
import { DEFAULT_GOAL_FROM, DEFAULT_GOAL_TO, goalSourcesOf, TV_GOAL_SOURCES, TV_GOAL_STYLE_LABEL, type TvGoalSource, type TvGoalStyle, type TvWidget } from "@/lib/tv-dashboard";
import {
  cleanGoalX, DEFAULT_GOAL_CHEER, goalLookOf, isGoalLook, TV_GOAL_CHEER_STEPS, TV_GOAL_KINDS, TV_GOAL_LOOKS, TV_GOAL_PLATFORMS, TV_GOAL_TILE_CAP,
  type TvGoalCheer, type TvGoalFeed, type TvGoalKind, type TvGoalX,
} from "@/lib/tv-goal";
import { GoalLookThumb } from "./goal-styles";

const EditorGoalCtx = createContext<TvGoalFeed | null>(null);
/** หน้าจัดจอส่งข้อมูลกล่องเป้าของร่าง (แบรนด์ · รายการวันนี้) ให้แผงตั้งค่า */
export const TvGoalEditorProvider = EditorGoalCtx.Provider;

const inputCls = "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm";
const DOW = [["อา", "Su"], ["จ", "Mo"], ["อ", "Tu"], ["พ", "We"], ["พฤ", "Th"], ["ศ", "Fr"], ["ส", "Sa"]];
const OLD_LOOKS: ["bar" | "ring" | "big", string, string][] = [["bar", TV_GOAL_STYLE_LABEL.bar, "Long bar"], ["ring", TV_GOAL_STYLE_LABEL.ring, "Ring %"], ["big", TV_GOAL_STYLE_LABEL.big, "Big number"]];

function Seg({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <ScrollTabs items={options.map(([k, label]) => ({ key: k, label }))} activeKey={value} onChange={onChange} />;
}
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
    </div>
  );
}
function Box({ title, icon, children }: { title: string; icon: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5 border-t border-slate-100 pt-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Icon value={icon} size={14} />{title}</div>
      {children}
    </div>
  );
}
const Check = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />{children}</label>
);
function ColorRow({ label, value, fallback, onChange }: { label: string; value?: string; fallback: string; onChange: (v: string | undefined) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-28 shrink-0 text-xs text-slate-600">{label}</span>
      <ColorInput value={value ?? fallback} onChange={(v) => onChange(v)} />
      {value ? <button type="button" onClick={() => onChange(undefined)} className="text-xs text-slate-500 underline">{t("ตามธีม", "Follow theme")}</button> : <span className="text-[11px] text-slate-400">{t("ตามธีม", "Theme")}</span>}
    </div>
  );
}
/** ข้อความไทย + อังกฤษ 1 ขั้น (บันทึกตอนออกจากช่อง) */
function CheerPair({ th, en, defTh, defEn, onSave }: { th?: string; en?: string; defTh: string; defEn: string; onSave: (th: string, en: string) => void }) {
  const [a, setA] = useState(th ?? "");
  const [b, setB] = useState(en ?? "");
  const commit = () => { if (a !== (th ?? "") || b !== (en ?? "")) onSave(a, b); };
  return (
    <div className="grid grid-cols-2 gap-1">
      <input className={inputCls} value={a} maxLength={80} placeholder={defTh} onChange={(e) => setA(e.target.value)} onBlur={commit} />
      <input className={inputCls} value={b} maxLength={80} placeholder={defEn} onChange={(e) => setB(e.target.value)} onBlur={commit} />
    </div>
  );
}

export function TvGoalSettings({ w, onPatch }: { w: TvWidget; onPatch: (p: Partial<TvWidget>) => void }) {
  const t = useT();
  const feed = useContext(EditorGoalCtx);
  const gx: TvGoalX = w.gx ?? {};
  const kind = gx.kind;
  const setGx = (p: Partial<TvGoalX>) => onPatch({ gx: cleanGoalX({ ...gx, ...p }) });
  const { sources, unit } = goalSourcesOf(w);
  const byDow = w.goalByDow;
  const base = w.goalTarget ?? (kind ? 3 : 100);
  const look = goalLookOf(w);

  const setKind = (k: string) => {
    const nk = (k === "posts" || k === "tasks" ? k : undefined) as TvGoalKind | undefined;
    if (nk === kind) return;
    onPatch({
      gx: cleanGoalX({ ...gx, kind: nk, tgt: nk ? (nk === "posts" ? "plan" : "items") : undefined, streak: nk ? true : gx.streak, brands: nk ? gx.brands : undefined, plats: nk === "posts" ? gx.plats : undefined, split: nk ? gx.split : undefined }),
      // หน้าตาใหม่ที่เลือกไว้ใช้ต่อได้ · แบบเดิม (แถบ/วง/ตัวเลข) → โพสต์/งานเริ่มที่วงแหวน + รายการ · กลับเป็นยอดผลิต = แถบยาว
      goalStyle: isGoalLook(w.goalStyle) ? w.goalStyle : undefined,
      goalTarget: nk && w.goalTarget == null ? undefined : w.goalTarget,
    });
  };
  const tgtMode = gx.tgt ?? (byDow ? "dow" : "same");
  const setTgtMode = (m: string) => {
    if (m === "plan" || m === "items") onPatch({ gx: cleanGoalX({ ...gx, tgt: m }) });
    else onPatch({ gx: cleanGoalX({ ...gx, tgt: undefined }), goalByDow: m === "dow" ? byDow ?? [0, base, base, base, base, base, 0] : undefined });
  };
  const autoMode = tgtMode === "plan" || tgtMode === "items";
  const brandOpts = (feed?.brands ?? []).map((b) => ({ value: b.id, label: b.name }));
  const items = kind === "posts" ? feed?.posts : kind === "tasks" ? feed?.tasks : undefined;
  const planSlots = feed?.plan?.slots.length ?? 0, planTargets = feed?.plan?.targets.length ?? 0;
  const cheer = gx.cheer ?? {};
  const saveCheer = (k: "z" | "s" | "h" | "f", th: string, en: string) => setGx({ cheer: { ...cheer, [k]: th || undefined, [`${k}En`]: en || undefined } as TvGoalCheer });

  return (
    <div className="space-y-3">
      <Box title={t("เป้า", "Goal")} icon="i:target">
        <Row label={t("นับอะไร", "What to count")}>
          <Seg options={[["", t("ยอดผลิต / QC", "Production / QC")], ["posts", t(TV_GOAL_KINDS.posts.th, TV_GOAL_KINDS.posts.en)], ["tasks", t(TV_GOAL_KINDS.tasks.th, TV_GOAL_KINDS.tasks.en)]]} value={kind ?? ""} onChange={setKind} />
        </Row>
        {kind && items && (
          <p className="rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] text-slate-500">
            {kind === "posts"
              ? t(`ข้อมูลจริงวันนี้: โพสต์ในแผน/ลงแล้ว ${items.length} รายการ · ลงแล้ว ${items.filter((i) => i.done).length}`, `Today: ${items.length} planned/posted · ${items.filter((i) => i.done).length} posted`)
              : t(`ข้อมูลจริงวันนี้: งานครบกำหนด/ปิดวันนี้ ${items.length} งาน · ปิดแล้ว ${items.filter((i) => i.done).length}`, `Today: ${items.length} due/closed · ${items.filter((i) => i.done).length} closed`)}
            {kind === "posts" && !planSlots && !planTargets && t(" · ยังไม่มีแผนคอนเทนต์ (ช่องโพสต์ประจำ/เป้ารายเดือน)", " · no content plan yet (slots / monthly targets)")}
          </p>
        )}
        {!kind && (
          <>
            <Row label={t("ยอดที่นับ (เลือกได้หลายยอด รวมกัน · ตั้งแต่เที่ยงคืนวันนี้)", "Counts (pick several to add up · since midnight)")} hint={t("นับจากที่พนักงานบันทึกในระบบ — ยังไม่มีใครบันทึก = 0", "Counted from what staff record — nothing recorded = 0")}>
              <SearchableMultiSelect values={sources} options={(Object.keys(TV_GOAL_SOURCES) as TvGoalSource[]).map((k) => ({ value: k, label: TV_GOAL_SOURCES[k].label }))} maxChips={3}
                onChange={(v) => { const s = (v.length ? v : ["mo_finished"]) as TvGoalSource[]; onPatch({ goalSources: s.length > 1 ? s : undefined, goalSource: s[0] }); }} />
            </Row>
            <Row label={t("นับเป็น", "Count as")}>
              <Seg options={[["qty", t("จำนวนชิ้น", "Pieces")], ["docs", t("จำนวนใบ", "Documents")]]} value={unit} onChange={(u) => onPatch({ goalUnit: u as "qty" | "docs" })} />
            </Row>
          </>
        )}
        <Row label={t("เป้าวันนี้มาจาก", "Today's goal from")}
          hint={tgtMode === "plan" ? t("ช่องโพสต์ประจำของวันนั้น → ไม่มี ใช้เป้ารายเดือน ÷ วันในเดือน → ไม่มี ใช้จำนวนที่นัดลงวันนี้ → ไม่มี ใช้เป้าสำรองด้านล่าง", "Plan slots for that weekday → monthly target ÷ days → posts scheduled today → backup goal below")
            : tgtMode === "items" ? t("เท่าจำนวนงานที่ครบกำหนด/ปิดวันนี้ → ไม่มีงาน ใช้เป้าสำรองด้านล่าง", "Equal to tasks due/closed today → none = backup goal below") : undefined}>
          <Seg options={[
            ...(kind === "posts" ? [["plan", t("ตามแผนคอนเทนต์", "Content plan")]] as [string, string][] : []),
            ...(kind === "tasks" ? [["items", t("ตามงานวันนี้", "Today's tasks")]] as [string, string][] : []),
            ["same", t("เท่ากันทุกวัน", "Same every day")], ["dow", t("แยกวัน อา–ส", "Per weekday")],
          ]} value={tgtMode} onChange={setTgtMode} />
        </Row>
        {autoMode && (
          <Row label={t("เป้าสำรอง (ใช้เมื่อไม่มีแผน)", "Backup goal (when there is no plan)")}>
            <Seg options={[["same", t("เท่ากันทุกวัน", "Same every day")], ["dow", t("แยกวัน", "Per weekday")]]} value={byDow ? "dow" : "same"}
              onChange={(m) => onPatch({ goalByDow: m === "dow" ? [0, base, base, base, base, base, 0] : undefined })} />
          </Row>
        )}
        {byDow ? (
          <div className="grid grid-cols-7 gap-1">
            {DOW.map(([th, en], i) => (
              <label key={th} className="space-y-0.5 text-center text-[11px] text-slate-500">
                <span className={i === 0 || i === 6 ? "text-red-500" : ""}>{t(th, en)}</span>
                <input type="text" inputMode="numeric" value={byDow[i] || ""} placeholder={t("หยุด", "Off")}
                  onChange={(e) => { const n = [...byDow]; n[i] = Math.max(0, Math.round(Number(e.target.value.replace(/[^\d]/g, "")) || 0)); onPatch({ goalByDow: n }); }}
                  className="w-full rounded border border-slate-300 px-0.5 py-1 text-center text-xs tabular-nums" />
              </label>
            ))}
            <span className="col-span-7 text-[11px] text-slate-400">{t("ว่าง / 0 = วันหยุด (กล่องขึ้น \"วันนี้ไม่มีเป้า\" แม้มีแผน)", "Blank / 0 = day off (box shows \"no goal today\" even with a plan)")}</span>
          </div>
        ) : (
          <input type="number" min={1} className={inputCls} value={w.goalTarget ?? ""} placeholder={kind ? t("เช่น 3 (ว่าง = ไม่มีเป้าสำรอง)", "e.g. 3 (blank = no backup)") : t("เช่น 300", "e.g. 300")}
            onChange={(e) => onPatch({ goalTarget: e.target.value === "" ? undefined : Math.max(1, Number(e.target.value) || 1) })} />
        )}
        <Row label={t("ช่วงเวลาทำงาน", "Working hours")} hint={t("ใช้วาดเส้น \"ควรถึงตอนนี้\" · ยอดยังนับทั้งวัน", "Used for the \"should be here by now\" mark · still counts all day")}>
          <div className="flex items-center gap-2 text-sm">
            <ERPTime24 value={w.goalFrom ?? DEFAULT_GOAL_FROM} onChange={(v) => onPatch({ goalFrom: v })} />
            <span className="text-slate-400">{t("ถึง", "to")}</span>
            <ERPTime24 value={w.goalTo ?? DEFAULT_GOAL_TO} onChange={(v) => onPatch({ goalTo: v })} />
          </div>
        </Row>
      </Box>

      <Box title={t("หน้าตา", "Look")} icon="i:palette">
        <div className="grid grid-cols-3 gap-1.5">
          {[...(kind ? [] : OLD_LOOKS), ...TV_GOAL_LOOKS].map(([k, th, en]) => {
            const active = (look ?? w.goalStyle ?? "bar") === k;
            return (
              <button key={k} type="button" onClick={() => onPatch({ goalStyle: k === "bar" ? undefined : (k as TvGoalStyle) })}
                className={`flex flex-col items-center rounded-lg border px-1 py-1.5 text-[11px] leading-tight ${active ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <GoalLookThumb look={k} active={active} />
                <span className="mt-0.5 text-center">{t(th, en)}</span>
              </button>
            );
          })}
        </div>
        {(look === "tiles" || look === "stars") && <p className="text-[11px] text-slate-400">{t(`เป้าเกิน ${TV_GOAL_TILE_CAP} = เปลี่ยนเป็นแถบ/ดาวใหญ่ดวงเดียวเอง (ช่องเยอะไปอ่านไม่ออก)`, `Goal over ${TV_GOAL_TILE_CAP} = switches to a bar / one big star automatically`)}</p>}
        {look && <p className="text-[11px] text-slate-400">{t("แบบวงแหวน+รายการ / รายการ+แถบ ใช้กล่องสูง 4 ช่องขึ้นไปจะเห็นรายการครบ", "Ring + list / list + bar show the full list at 4+ rows tall")}</p>}
        {look && (
          <>
            <ColorRow label={t("สีความคืบหน้า", "Progress colour")} value={gx.fill} fallback="#3b82f6" onChange={(v) => setGx({ fill: v })} />
            <ColorRow label={t("สีราง", "Track colour")} value={gx.track} fallback="#e2e8f0" onChange={(v) => setGx({ track: v })} />
          </>
        )}
      </Box>

      {kind && (
        <Box title={t("กรอง / แยก", "Filter / split")} icon="i:filter">
          <Row label={t("แบรนด์", "Brands")} hint={t("ไม่เลือก = ทุกแบรนด์", "None = all brands")}>
            <SearchableMultiSelect values={gx.brands ?? []} options={brandOpts} maxChips={3} placeholder={t("ทุกแบรนด์", "All brands")} onChange={(v) => setGx({ brands: v.length ? v : undefined })} />
          </Row>
          {kind === "posts" && (
            <Row label={t("แพลตฟอร์ม", "Platforms")}>
              <SearchableMultiSelect values={gx.plats ?? []} options={Object.entries(TV_GOAL_PLATFORMS).map(([k, v]) => ({ value: k, label: v.label }))} maxChips={3} placeholder={t("ทุกแพลตฟอร์ม", "All platforms")} onChange={(v) => setGx({ plats: v.length ? v : undefined })} />
            </Row>
          )}
          <Row label={t("แท่งย่อยแยกตาม", "Sub-bars by")} hint={t("โชว์ใต้หน้าตาหลักเมื่อกล่องสูงพอ · แบบ \"ตัวเลขใหญ่ + แพลตฟอร์ม\" โชว์เสมอ", "Shown under the main look when the box is tall enough · always in \"Big number + platforms\"")}>
            <Seg options={[["", t("ไม่แยก", "None")], ["brand", t("แบรนด์", "Brand")], ...(kind === "posts" ? [["platform", t("แพลตฟอร์ม", "Platform")]] as [string, string][] : [])]} value={gx.split ?? ""}
              onChange={(v) => setGx({ split: (v || undefined) as TvGoalX["split"] })} />
          </Row>
        </Box>
      )}

      <Box title={t("กำลังใจ / ฉลอง", "Encouragement / celebrate")} icon="i:confetti">
        {look && (
          <>
            <Check on={!gx.noCheer} onChange={(v) => setGx({ noCheer: v ? undefined : true })}>{t("โชว์คำให้กำลังใจ (เปลี่ยนตามความคืบหน้า)", "Show encouragement (changes with progress)")}</Check>
            {!gx.noCheer && TV_GOAL_CHEER_STEPS.map(([k, th, en]) => (
              <Row key={k} label={t(th, en)}>
                <CheerPair th={cheer[k]} en={cheer[`${k}En` as keyof TvGoalCheer]} defTh={DEFAULT_GOAL_CHEER[k]} defEn={DEFAULT_GOAL_CHEER[`${k}En` as keyof TvGoalCheer]} onSave={(a, b) => saveCheer(k, a, b)} />
              </Row>
            ))}
            <Check on={!!gx.streak} onChange={(v) => setGx({ streak: v || undefined })}>{t("โชว์ \"ครบเป้า N วันติด\"", "Show \"N-day streak\"")}</Check>
          </>
        )}
        <Check on={w.goalCelebrate !== false} onChange={(v) => onPatch({ goalCelebrate: v ? undefined : false })}>{t("ถึงเป้าแล้วเด้งฉลองบนจอ", "Celebrate on screen when reached")}</Check>
        <Check on={w.goalPace !== false} onChange={(v) => onPatch({ goalPace: v ? undefined : false })}>{t("โชว์เส้น \"ควรถึงตอนนี้\"", "Show the \"should be here by now\" mark")}</Check>
        <Row label={t("กล่องเป็นสีแดงเมื่อ…", "Box turns red when…")}>
          <select className={inputCls} value={w.goalBehindPct == null ? "" : String(w.goalBehindPct)} onChange={(e) => onPatch({ goalBehindPct: e.target.value === "" ? null : Number(e.target.value) })}>
            <option value="">{t("ไม่เตือน", "Never")}</option>
            {[10, 20, 30, 50].map((n) => <option key={n} value={n}>{t(`ช้ากว่าแผนเกิน ${n}% ของเป้า`, `More than ${n}% of goal behind plan`)}</option>)}
          </select>
        </Row>
      </Box>
    </div>
  );
}
