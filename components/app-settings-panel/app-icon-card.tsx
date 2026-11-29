"use client";
/**
 * การ์ด "ไอคอนแอป" บนสุดของ ⚙️ ตั้งค่าแอป (เจ้าของเลือกข้อ 1 · 2026-11-29)
 *   ไอคอนบนแถบแอป  = erp_app_groups.icon (IconField · บันทึกทันที PATCH /api/menu/apps → audit menu_app.update · ย้อนกลับจากแจ้งผลมุมจอ)
 *   รูปบนหน้าจอโฮม = erp_app_groups.icon_url ผ่านป๊อปกลาง AppIconEditButton (components/app-icon-editor · audit app_branding.update)
 */
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { IconField } from "@/components/icon/icon-field";
import { AppIconEditButton, useAppBranding } from "@/components/app-icon-editor";
import { brandIconUrl } from "@/lib/app-branding";
import { apiFetch } from "@/lib/api";

export function AppIconCard({ appKey, appId, appIcon, appLabel, onSaved }: {
  appKey: string; appId?: string | null; appIcon?: string | null; appLabel: string; onSaved?: () => void;
}) {
  const toast = useToast();
  const branding = useAppBranding(appKey);
  const [icon, setIcon] = useState(appIcon ?? "");
  useEffect(() => { setIcon(appIcon ?? ""); }, [appIcon]);
  const saveIcon = async (v: string) => {
    if (!appId) return;
    const prev = icon;
    setIcon(v);
    try {
      const r = await apiFetch("/api/menu/apps", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: appId, patch: { icon: v || null } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      onSaved?.();
    } catch (e) { setIcon(prev); toast.error(e instanceof Error ? e.message : "บันทึกไอคอนไม่สำเร็จ"); }
  };
  if (!appId && !branding.canEdit) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
      {appId && (
        <div className="flex items-center gap-2">
          <span>ไอคอนบนแถบแอป</span>
          <IconField value={icon} onChange={(v) => void saveIcon(v)} suggestFrom={appLabel} size="sm" />
        </div>
      )}
      <div className="flex items-center gap-2">
        <span>รูปบนหน้าจอโฮม</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandIconUrl(appKey, 96, branding.version)} alt="" className="h-8 w-8 rounded-lg border border-slate-200 bg-white object-cover" />
        <AppIconEditButton appKey={appKey} branding={branding} label="เปลี่ยนรูป" />
      </div>
    </div>
  );
}

/** รูปบนหน้าจอโฮมอย่างเดียว (หน้าสร้างแอปพนักงาน / หน้าจัดเมนู) — ป๊อปกลาง · บันทึกทันที */
export function HomeIconRow({ appKey, label = "รูปบนหน้าจอโฮม (ตอนติดตั้งแอป)", note = "มีผลทันที" }: { appKey: string; label?: string; note?: string }) {
  const branding = useAppBranding(appKey);
  return (
    <div className="text-sm">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandIconUrl(appKey, 96, branding.version)} alt="" className="h-10 w-10 rounded-xl border border-slate-200 bg-white object-cover" />
        <AppIconEditButton appKey={appKey} branding={branding} label="เปลี่ยนรูป" />
        <span className="text-[11px] text-slate-400">{note}</span>
      </div>
    </div>
  );
}
