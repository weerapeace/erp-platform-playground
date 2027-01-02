"use client";
/**
 * 🎨 หน้าตาของฉัน — ค่าของทีม (ข้อ 2 · หน้า /admin/themes แท็บ "แต่งเองของพนักงาน")
 *   ตั้งค่าเริ่มต้นของทีม (คนที่ยังไม่แต่งเองได้ค่านี้ · ปุ่มคืนค่าของพนักงาน = กลับมาที่ค่านี้) + ล็อกช่องที่ห้ามแต่ง
 *   บันทึกที่ ui_config admin_my_look (ต้องมีสิทธิ์ admin.users · ลงประวัติที่ /api/ui-config) · บันทึกแล้วมีปุ่มย้อนกลับ
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { SaveBar } from "@/components/save-bar";
import { useActiveThemes } from "@/components/erp-theme/active-themes";
import {
  FLASH_SETS, GLOBAL_DEFAULTS, MY_LOOK_SECTIONS, SIZE_MAX, SIZE_MIN, SIZE_STEP, parseTeam, presetChoices, type FieldDef, type MyLookTeam,
} from "@/lib/my-look";
import { saveMyLookTeam, useMyLookTeam } from "./store";

const FIELD_LABEL: Record<string, [string, string]> = {
  flash: ["สีตอนยิงถูก/ผิด", "Scan colours"], flashOk: ["สียิงถูก (เลือกเอง)", "Right colour (custom)"], flashBad: ["สียิงผิด (เลือกเอง)", "Wrong colour (custom)"],
  volume: ["ความดังเสียง (%)", "Sound volume (%)"], imgSize: ["ขนาดรูปสินค้า", "Product image size"], dark: ["พื้นมืด", "Dark background"],
  showCam: ["โชว์ภาพกล้อง", "Show camera view"], showPack: ["โชว์บรรจุภัณฑ์", "Show packaging"],
  on: ["เปิดโหมดมืด", "Dark mode on"], gray: ["พื้นรอบภาพเป็นเทากลาง", "Neutral gray around the picture"], dim: ["ความมืดพื้นหลัง (%)", "Background darkness (%)"],
  glow: ["แสงเรืองตามเมาส์", "Glow under the mouse"], scene: ["ฉากพื้นหลัง", "Background scene"], fireflies: ["หิ่งห้อย", "Fireflies"], hover: ["กรอบเรืองตอนชี้", "Glowing border on hover"],
};
const CHOICE_LABEL: Record<string, [string, string]> = { s: ["เล็ก", "Small"], m: ["กลาง", "Medium"], l: ["ใหญ่", "Large"] };

export function MyLookTeamPanel() {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const saved = useMyLookTeam();
  const [draft, setDraft] = useState<MyLookTeam>(saved);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(saved); }, [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const active = useActiveThemes();
  const themes = useMemo(() => [
    ...(active?.catalog ?? []).map((c) => ({ pick: `t:${c.id}`, name: c.name })),
    ...presetChoices().map((p) => ({ pick: p.pick, name: lang === "en" ? p.name_en : p.name })),
  ], [active, lang]);
  const L = (pair: [string, string]) => (lang === "en" ? pair[1] : pair[0]);

  const lock = (key: string) => draft.locks.includes(key);
  const toggleLock = (key: string, on: boolean) => setDraft((d) => ({ ...d, locks: on ? [...new Set([...d.locks, key])] : d.locks.filter((k) => k !== key) }));
  const setG = (k: string, v: unknown) => setDraft((d) => parseTeam({ ...d, global: { ...d.global, [k]: v } }));
  const setS = (sid: string, k: string, v: unknown) => setDraft((d) => parseTeam({ ...d, sections: { ...d.sections, [sid]: { ...(d.sections[sid] ?? {}), [k]: v } } }));

  const save = async () => {
    const before = saved;
    setSaving(true);
    const err = await saveMyLookTeam(draft);
    setSaving(false);
    if (err) { toast.error(t("บันทึกไม่สำเร็จ — ต้องมีสิทธิ์จัดการผู้ใช้ (admin)", "Save failed — needs user-admin permission") + ` (${err})`); return; }
    toast.action(t("บันทึกค่าของทีมแล้ว", "Team defaults saved"), t("ย้อนกลับ", "Undo"), () => { void saveMyLookTeam(before); }, { ms: 10_000 });
  };

  return (
    <div className="grid max-w-3xl gap-4">
      <p className="text-sm text-slate-500">{t("พนักงานแต่งหน้าตาเองได้ที่เมนูบัญชี → \"หน้าตาของฉัน\" · ตั้งค่าเริ่มต้นของทีมที่นี่ และล็อกช่องที่ไม่อยากให้เปลี่ยน", "Staff customise from the account menu → \"My look\". Set team defaults here and lock what they can't change.")}</p>
      <Card title={t("ทุกแอป", "All apps")}>
        <Row label={t("ธีม", "Theme")} locked={lock("global.theme")} onLock={(v) => toggleLock("global.theme", v)}>
          <select value={draft.global.theme ?? ""} onChange={(e) => setG("theme", e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
            <option value="">{t("ตามที่ตั้งไว้ (ธีมของแอป/บริษัท)", "Default (app/company theme)")}</option>
            {themes.map((x) => <option key={x.pick} value={x.pick}>{x.name}</option>)}
          </select>
        </Row>
        <Row label={`${t("ขนาดตัวอักษร/ปุ่ม", "Text & button size")} · ${draft.global.size ?? GLOBAL_DEFAULTS.size}%`} locked={lock("global.size")} onLock={(v) => toggleLock("global.size", v)}>
          <RangeInput value={draft.global.size ?? GLOBAL_DEFAULTS.size} min={SIZE_MIN} max={SIZE_MAX} step={SIZE_STEP} unit="%" defaultValue={100} onChange={(v) => setG("size", v)} />
        </Row>
        <Row label={t("แอนิเมชัน", "Animations")} locked={lock("global.motion")} onLock={(v) => toggleLock("global.motion", v)}>
          <select value={draft.global.motion ?? "on"} onChange={(e) => setG("motion", e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
            <option value="on">{t("เปิด", "On")}</option><option value="off">{t("ปิด", "Off")}</option>
          </select>
        </Row>
      </Card>
      {MY_LOOK_SECTIONS.map((sec) => (
        <Card key={sec.id} title={t(`แอป: ${sec.label}`, `App: ${sec.label_en}`)}>
          {sec.fields.map((f) => {
            const key = `section.${sec.id}.${f.key}`;
            const v = draft.sections[sec.id]?.[f.key] ?? f.default;
            return (
              <Row key={f.key} label={L(FIELD_LABEL[f.key] ?? [f.key, f.key])} locked={lock(key)} onLock={(on) => toggleLock(key, on)}>
                <FieldInput def={f} value={v} onChange={(x) => setS(sec.id, f.key, x)} labelOf={(o) => (f.key === "flash" ? (lang === "en" ? FLASH_SETS[o]?.label_en : FLASH_SETS[o]?.label) ?? o : L(CHOICE_LABEL[o] ?? [o, o]))} />
              </Row>
            );
          })}
        </Card>
      ))}
      <SaveBar dirty={dirty} saving={saving} onSave={save} onDiscard={() => setDraft(saved)} />
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="mb-2 font-semibold text-slate-800">{title}</p><div className="divide-y divide-slate-100">{children}</div></div>;
}
function Row({ label, locked, onLock, children }: { label: string; locked: boolean; onLock: (v: boolean) => void; children: ReactNode }) {
  const t = useT();
  return (
    <div className="grid items-center gap-2 py-2.5 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
      <span className="text-sm text-slate-700">{label}</span>
      <div className="min-w-0">{children}</div>
      <label className={`inline-flex cursor-pointer items-center gap-1 text-xs ${locked ? "font-medium text-amber-800" : "text-slate-500"}`}>
        <input type="checkbox" checked={locked} onChange={(e) => onLock(e.target.checked)} /> <Icon name="lock" /> {t("ล็อก", "Lock")}
      </label>
    </div>
  );
}
function FieldInput({ def, value, onChange, labelOf }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void; labelOf: (o: string) => string }) {
  if (def.kind === "choice") return (
    <select value={String(value)} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
      {def.options.map((o) => <option key={o} value={o}>{labelOf(o)}</option>)}
    </select>
  );
  if (def.kind === "bool") return <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4" />;
  if (def.kind === "color") return <input type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} className="h-8 w-14 rounded border border-slate-300" />;
  return <RangeInput value={Number(value)} min={def.min} max={def.max} step={def.step} onChange={(v) => onChange(v)} defaultValue={def.default} />;
}
