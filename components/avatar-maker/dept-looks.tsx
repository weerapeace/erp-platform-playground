"use client";
/**
 * ชุดตั้งต้นตัวละครตามแผนก (ตาราง avatar_dept_looks ผ่าน /api/avatar-parts/dept)
 *   useMyDeptLook()  — แผนก/เพศ/ชุดแผนกของฉัน (ใช้ในการ์ดตัวละคร: ตัวละครแรก + ปุ่ม "ใส่ชุดแผนก")
 *   AvatarDeptLooks  — แท็บตั้งชุดแต่ละแผนก (สิทธิ์ avatar.parts.manage) · บันทึก/ล้างค่า/ย้อนกลับ · ลง audit
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { avatarPickable,
  AVATAR_DEFAULT, AVATAR_DEFAULT_M, AVATAR_HAT_COLOR, AVATAR_SWATCHES, applyDeptLook, avatarOptions, normalizeAvatar, normalizeDeptLook,
  type AvatarDeptLook, type AvatarExtraPart, type AvatarGender, type AvatarLookPart,
} from "@/lib/avatar-parts";
import { AvatarPartThumb, AvatarView, avatarStageStyle } from "./index";

type DeptRes = { mine: { department_id: string | null; gender: AvatarGender | null }; looks: Record<string, unknown>; can_manage: boolean;
  departments?: { id: string; name: string; people: number; updated_by_name?: string | null; updated_at?: string }[] };

async function loadDept(manage = false): Promise<DeptRes> {
  const r = await apiFetch(`/api/avatar-parts/dept${manage ? "?scope=manage" : ""}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "load failed");
  return j.data as DeptRes;
}

/** ชุดของทุกแผนก (department_id → look) — ใช้โชว์ตัวละครของคนอื่น เช่น ผังพนักงาน */
export function useDeptLooks(extra: AvatarExtraPart[]) {
  const [raw, setRaw] = useState<Record<string, unknown>>({});
  useEffect(() => { let live = true; loadDept().then((d) => { if (live) setRaw(d.looks ?? {}); }).catch(() => {}); return () => { live = false; }; }, []);
  return useMemo(() => Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, normalizeDeptLook(v, extra)])) as Record<string, AvatarDeptLook>, [raw, extra]);
}

/** ชุดแผนกของฉัน (null = ไม่มีแผนก/แผนกยังไม่ตั้งชุด) */
export function useMyDeptLook(extra: AvatarExtraPart[], enabled = true) {
  const [res, setRes] = useState<DeptRes | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!enabled) return; let live = true;
    loadDept().then((d) => { if (live) setRes(d); }).catch(() => { if (live) setRes(null); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [enabled]);
  const raw = res?.mine.department_id ? res.looks[res.mine.department_id] : null;
  const look = useMemo(() => (raw ? normalizeDeptLook(raw, extra) : null), [raw, extra]);
  return { look, gender: res?.mine.gender ?? null, loading };
}

const OC: readonly string[] = AVATAR_SWATCHES.oc;
const sample = (g: AvatarGender) => normalizeAvatar(g === "m" ? { ...AVATAR_DEFAULT, ...AVATAR_DEFAULT_M } : AVATAR_DEFAULT);

function LookPartEditor({ g, part, onChange, extra }: { g: AvatarGender; part: AvatarLookPart; onChange: (p: AvatarLookPart) => void; extra: AvatarExtraPart[] }) {
  const t = useT();
  const cfg = normalizeAvatar({ ...sample(g), outfit: part.outfit, oc: part.oc, hat: part.hat, tc: part.tc }, extra);
  const dot = (on: boolean) => `h-7 w-7 rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${on ? "ring-2 ring-blue-500" : ""}`;
  const opt = (on: boolean) => `flex w-[66px] flex-col items-center gap-1 text-[11px] leading-tight ${on ? "font-semibold text-slate-900" : "text-slate-500"}`;
  const ring = (on: boolean) => (on ? "ring-4 ring-blue-500" : "ring-1 ring-slate-200");
  return (
    <div className="space-y-2">
      <div className="text-xs font-medium text-slate-600">{t("ชุด", "Outfit")}</div>
      <div className="flex flex-wrap gap-2">
        {avatarOptions("outfit", g, extra).filter((o) => avatarPickable(o, part.outfit)).map((o) => (
          <button key={o.id} type="button" className={opt(part.outfit === o.id)} onClick={() => onChange({ ...part, outfit: o.id })}>
            <AvatarPartThumb config={{ ...cfg, outfit: o.id }} cat="outfit" extra={extra} size={56} className={ring(part.outfit === o.id)} />
            <span className="line-clamp-2 text-center">{t(o.th, o.en)}</span>
          </button>
        ))}
      </div>
      <div className="text-xs font-medium text-slate-600">{t("สีชุด", "Outfit color")}</div>
      <div className="flex flex-wrap gap-1.5">
        {AVATAR_SWATCHES.oc.map((h) => <button key={h} type="button" aria-label={h} className={dot(part.oc === h)} style={{ background: h }} onClick={() => onChange({ ...part, oc: h })} />)}
        <label className={`relative cursor-pointer overflow-hidden ${dot(!OC.includes(part.oc))}`} title={t("เลือกสีเอง", "Custom color")}
          style={{ background: OC.includes(part.oc) ? "conic-gradient(#f66,#fc6,#6c6,#6cf,#96f,#f6c,#f66)" : part.oc }}>
          <input type="color" value={part.oc} onChange={(e) => onChange({ ...part, oc: e.target.value })} className="absolute -inset-2 h-11 w-11 cursor-pointer opacity-0" />
        </label>
      </div>
      <div className="text-xs font-medium text-slate-600">{t("ของบนหัว (ไม่บังคับ)", "Headwear (optional)")}</div>
      <div className="flex flex-wrap gap-2">
        {avatarOptions("hat", g, extra).filter((o) => avatarPickable(o, part.hat)).map((o) => (
          <button key={o.id || "none"} type="button" className={opt(part.hat === o.id)} onClick={() => onChange({ ...part, hat: o.id, tc: o.id ? part.tc : "" })}>
            <AvatarPartThumb config={{ ...cfg, hat: o.id, tc: o.id === part.hat ? part.tc : "" }} cat="hat" extra={extra} size={56} className={ring(part.hat === o.id)} />
            <span className="line-clamp-2 text-center">{t(o.th, o.en)}</span>
          </button>
        ))}
      </div>
      {part.hat && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={`h-7 rounded-full px-2.5 text-[11px] text-white ${!part.tc ? "ring-2 ring-blue-500" : ""}`} style={{ background: AVATAR_HAT_COLOR[part.hat] ?? "#9aa1ab" }}
            onClick={() => onChange({ ...part, tc: "" })}>{t("สีเดิม", "Original")}</button>
          {AVATAR_SWATCHES.tc.map((h) => <button key={h} type="button" aria-label={h} className={dot(part.tc === h)} style={{ background: h }} onClick={() => onChange({ ...part, tc: h })} />)}
        </div>
      )}
    </div>
  );
}

export function AvatarDeptLooks({ extra }: { extra: AvatarExtraPart[] }) {
  const t = useT(); const toast = useToast();
  const [res, setRes] = useState<DeptRes | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<AvatarDeptLook | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<AvatarGender>("f");
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const reload = useCallback(() => loadDept(true).then((d) => { setRes(d); setErr(null); return d; }).catch((e) => { setErr(e instanceof Error ? e.message : String(e)); return null; }), []);
  useEffect(() => { void reload().then((d) => { if (d?.departments?.length) setSel((s) => s ?? d.departments![0].id); }); }, [reload]);
  const savedRaw = sel ? res?.looks[sel] : null;
  useEffect(() => { setDraft(savedRaw ? normalizeDeptLook(savedRaw, extra) : null); setTab("f"); }, [sel, savedRaw, extra]);

  const look: AvatarDeptLook = draft ?? normalizeDeptLook({}, extra);
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedRaw ? normalizeDeptLook(savedRaw, extra) : null);
  const put = async (deptId: string, next: AvatarDeptLook | null) => {
    const r = await apiFetch("/api/avatar-parts/dept", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department_id: deptId, look: next }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
    return (j.data?.before ?? null) as AvatarDeptLook | null;
  };
  const save = async (next: AvatarDeptLook | null) => {
    if (!sel) return; const id = sel;
    setBusy(true);
    try {
      const before = await put(id, next); await reload();
      toast.undo(next ? t("บันทึกชุดแผนกแล้ว", "Department outfit saved") : t("ล้างชุดแผนกแล้ว", "Department outfit cleared"),
        async () => { await put(id, before); await reload(); });
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  if (err) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-red-600">{err} <button type="button" className="underline" onClick={() => void reload()}>{t("ลองใหม่", "Retry")}</button></div>;
  if (!res) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  const depts = res.departments ?? [];
  const cur = depts.find((d) => d.id === sel);
  const desc = (id: string) => {
    const raw = res.looks[id]; if (!raw) return t("ยังไม่ตั้ง", "Not set");
    const l = normalizeDeptLook(raw, extra); const o = avatarOptions("outfit", "f", extra).find((x) => x.id === l.f.outfit);
    return o ? t(o.th, o.en) : t("ตั้งแล้ว", "Set");
  };
  const gs: AvatarGender[] = look.same ? ["f", "m"] : [tab];

  return (
    <div className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
      <div className="rounded-xl border border-slate-200 bg-white p-2">
        {depts.map((d) => {
          const raw = res.looks[d.id]; const l = raw ? normalizeDeptLook(raw, extra) : null;
          return (
            <button key={d.id} type="button" onClick={() => { if (d.id === sel) return; if (dirty) setLeaveTo(d.id); else setSel(d.id); }}
              className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-left ${sel === d.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
              {l ? <AvatarPartThumb config={applyDeptLook(sample("f"), l, extra)} cat="outfit" extra={extra} size={40} />
                : <span className="h-10 w-10 shrink-0 rounded-full bg-slate-100" />}
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-800">{d.name}</span>
                <span className="block truncate text-[11px] text-slate-500">{desc(d.id)} · {t(`${d.people} คน`, `${d.people} people`)}</span>
              </span>
            </button>
          );
        })}
        <p className="px-2 py-2 text-[11px] text-slate-400">{t("แผนกของแต่ละคนมาจากประวัติพนักงาน · คนที่ไม่มีแผนกใช้ชุดเริ่มต้น", "Each person's department comes from their employee record. People without one get the default outfit.")}</p>
      </div>
      {cur && (
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex-1 text-sm font-semibold text-slate-800">{cur.name}</div>
            {cur.updated_by_name && <span className="text-[11px] text-slate-400">{t("แก้ล่าสุดโดย", "Last edited by")} {cur.updated_by_name}</span>}
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="flex gap-2">
              {gs.map((g) => (
                <div key={g} className="rounded-2xl p-1.5 text-center text-[11px] text-slate-500" style={avatarStageStyle("#f9dde3")}>
                  <AvatarView config={applyDeptLook(sample(g), look, extra)} extra={extra} className="w-[92px]" />
                  {look.same && (g === "f" ? t("หญิง", "Female") : t("ชาย", "Male"))}
                </div>
              ))}
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={!look.same} onChange={(e) => setDraft({ ...look, same: !e.target.checked, m: e.target.checked ? normalizeDeptLook({ same: true, f: look.f }, extra).m : look.m })} />
                {t("แยกชุดผู้หญิง / ผู้ชาย", "Separate outfits for women and men")}
              </label>
              {!look.same && (
                <div className="flex gap-1.5">
                  {(["f", "m"] as const).map((g) => <button key={g} type="button" onClick={() => setTab(g)} className={`h-8 rounded-full px-3 text-xs ${tab === g ? "bg-blue-600 text-white" : "border border-slate-300"}`}>{g === "f" ? t("ชุดผู้หญิง", "Women") : t("ชุดผู้ชาย", "Men")}</button>)}
                </div>
              )}
              {look.same && <p className="text-[11px] text-slate-400">{t("ชุดเดียวกันทั้งชาย/หญิง · ถ้าชุดนี้ไม่มีแบบผู้ชาย ระบบเลือกชุดใกล้เคียงให้", "Same outfit for everyone. If there's no men's version, the closest one is used.")}</p>}
              <LookPartEditor g={look.same ? "f" : tab} part={look.same || tab === "f" ? look.f : look.m} extra={extra}
                onChange={(p) => { const n: AvatarDeptLook = look.same ? normalizeDeptLook({ same: true, f: p }, extra) : tab === "f" ? { ...look, f: p } : { ...look, m: p }; setDraft(n); }} />
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <button type="button" disabled={busy || !dirty} onClick={() => void save(look)} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกชุดแผนก", "Save department outfit")}</button>
                {dirty && <button type="button" disabled={busy} onClick={() => setDraft(savedRaw ? normalizeDeptLook(savedRaw, extra) : null)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิกที่แก้", "Discard changes")}</button>}
                {savedRaw != null && <button type="button" disabled={busy} onClick={() => void save(null)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm text-red-600">{t("ล้างค่า", "Clear")}</button>}
              </div>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={!!leaveTo} onClose={() => setLeaveTo(null)} onConfirm={() => { setSel(leaveTo); setLeaveTo(null); }}
        title={t("ยังไม่ได้บันทึก", "Unsaved changes")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")}
        confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} />
    </div>
  );
}
