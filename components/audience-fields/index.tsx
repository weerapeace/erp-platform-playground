"use client";

/**
 * 👁 AudienceFields — ช่องเลือก "ใครเห็น" (ของกลาง · 2026-12-17)
 *   ทุกคน / เฉพาะบางตำแหน่ง + ให้เห็นเพิ่มรายคน / ซ่อนจากบางคน → ค่า MenuAudience (lib/menu-audience) · ว่าง (null) = ทุกคน
 * ใช้ที่: ตัวช่วยสร้างแอปพนักงาน ขั้น "ใครเห็นแอป" · ฟอร์มลงประกาศในแอปพนักงาน
 * ห้ามใช้: แท็บเมนูใน ⚙️ ตั้งค่าแอป (WhoEditor มีเรื่องสิทธิ์ของเมนูพ่วง — ยังเป็นของตัวเอง)
 * โหลดรายชื่อตำแหน่ง (/api/admin/roles) + ชื่อคน (/api/admin/users) เอง · กฎ "ใครเห็น" = menuVisibleTo ที่เดียว
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { MultiUserPicker } from "@/app/tasks/multi-user-picker";
import type { UserPickerValue } from "@/components/pickers";
import { cleanAudience, describeAudience, type MenuAudience } from "@/lib/menu-audience";

type Role = { key: string; label: string; active?: boolean };

export function AudienceFields({ value, onChange, adminNote, footer }: {
  value: MenuAudience | null;
  onChange: (a: MenuAudience | null) => void;
  /** ข้อความต่อท้าย "ตอนนี้: …" เช่น "แอดมินเห็นทุกแอปเสมอ" */
  adminNote?: string;
  footer?: React.ReactNode;
}) {
  const t = useT();
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const restricted = !!(value?.roles?.length || value?.users?.length);
  const [mode, setMode] = useState<"all" | "some">(restricted ? "some" : "all");
  useEffect(() => {
    apiFetch("/api/admin/roles").then((r) => r.json()).then((j) => setRoles(((j.roles ?? []) as Role[]).filter((r) => r.active !== false && r.key !== "admin"))).catch(() => setRoles([]));
    apiFetch("/api/admin/users").then((r) => r.json()).then((u) => {
      setNames(Object.fromEntries(((u.data ?? []) as { id: string; display_name?: string | null; username?: string | null; email?: string | null }[]).map((x) => [x.id, (x.display_name || x.username || x.email || "").trim()])));
    }).catch(() => {});
  }, []);
  const roleLabel = (k: string) => roles?.find((r) => r.key === k)?.label ?? k;
  const set = (p: Partial<MenuAudience>) => onChange(cleanAudience({ ...(value ?? {}), ...p }));
  const toVals = (list?: string[]) => (list ?? []).map((id) => ({ id, code: null, name: names[id] ?? id } as UserPickerValue));
  const toggleRole = (k: string) => { const rs = value?.roles ?? []; set({ roles: rs.includes(k) ? rs.filter((x) => x !== k) : [...rs, k] }); };
  const chip = (on: boolean) => `h-8 rounded-full border px-3 text-sm ${on ? "border-violet-300 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">{t("ตอนนี้", "Now")}: <b>{describeAudience(value, roleLabel)}</b>{adminNote ? ` · ${adminNote}` : ""}</p>
      <div className="flex flex-wrap gap-4">
        <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="radio" checked={mode === "all"} onChange={() => { setMode("all"); onChange(value?.hide_users?.length ? { hide_users: value.hide_users } : null); }} className="accent-violet-600" /> {t("ทุกคน", "Everyone")}</label>
        <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="radio" checked={mode === "some"} onChange={() => setMode("some")} className="accent-violet-600" /> {t("เฉพาะบางตำแหน่ง / บางคน", "Only some roles / people")}</label>
      </div>
      {mode === "some" && (
        <>
          <div>
            <div className="mb-1 text-xs text-slate-500">{t("ตำแหน่งที่เห็น", "Roles who see it")}</div>
            <div className="flex flex-wrap gap-1.5">
              {(roles ?? []).map((r) => <button key={r.key} type="button" onClick={() => toggleRole(r.key)} className={chip(!!value?.roles?.includes(r.key))}>{r.label}</button>)}
              {!roles && <span className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</span>}
            </div>
          </div>
          <div>
            <div className="mb-1 text-xs text-slate-500">{t("ให้เห็นเพิ่มรายคน", "Also these people")}</div>
            <MultiUserPicker value={toVals(value?.users)} onChange={(v) => set({ users: v.map((u) => u.id) })} disableCreate />
          </div>
          {!restricted && <p className="text-xs text-amber-700">{t("ยังไม่ได้เลือกใคร = ทุกคนยังเห็นอยู่", "Nobody picked yet = everyone still sees it")}</p>}
        </>
      )}
      <div>
        <div className="mb-1 text-xs text-slate-500">{t("ซ่อนจากบางคน", "Hide from")}</div>
        <MultiUserPicker value={toVals(value?.hide_users)} onChange={(v) => set({ hide_users: v.map((u) => u.id) })} disableCreate />
      </div>
      {footer}
    </div>
  );
}
