"use client";
/**
 * 🧩 ป๊อป "ตั้งค่าโหมดง่าย" (แอดมิน · เจ้าของสั่ง 2026-12-13)
 *   ติ๊กตำแหน่ง = ให้สิทธิ์ design.basic_only → คนตำแหน่งนั้นเปิดดีไซน์แดชบอร์ดแล้วเห็นแค่โหมดง่าย สลับไปโหมดเต็มไม่ได้
 *   เก็บในระบบสิทธิ์กลาง (erp_role_permissions ผ่าน /api/admin/roles kind=toggle → RPC erp_role_permission_toggle บันทึกประวัติ)
 *   → แก้ที่หน้าจัดการสิทธิ์ได้ด้วย · บังคับ/ยกเว้นรายคนได้ที่สิทธิ์รายคน · แอดมินไม่ถูกบังคับเสมอ (lib/design-basic-mode-rules)
 *   ติ๊กแล้วมีผลทันที + ปุ่มย้อนกลับในแจ้งผล · ของกลาง: ERPModal · useToast · useT · Icon
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useAuth, usePermission } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { RolesPermissionsResponse, RoleDef } from "@/app/api/admin/roles/route";

const PERM = "design.basic_only";

/** ปุ่ม "ตั้งค่าโหมดง่าย" — เห็นเฉพาะคนที่จัดการสิทธิ์ได้ (admin.roles) */
export function BasicModeAdminButton({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const canManage = usePermission("admin.roles");
  const [open, setOpen] = useState(false);
  if (!canManage) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={t("ตั้งค่าว่าตำแหน่งไหนใช้เฉพาะโหมดง่าย", "Choose which roles use Basic mode only")}
        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 shadow-sm hover:bg-slate-50">
        <Icon name="settings" /> {!compact && t("ตั้งค่าโหมดง่าย", "Basic mode settings")}
      </button>
      {open && <BasicModeSettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

function BasicModeSettingsModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { user } = useAuth();
  const [roles, setRoles] = useState<RoleDef[] | null>(null);
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/admin/roles?_=${Date.now()}`, { cache: "no-store" });   // API ตั้ง cache 10 นาที → ข้ามเพื่อเห็นค่าล่าสุดหลังติ๊ก
      const j = (await r.json()) as RolesPermissionsResponse;
      if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
      setRoles(j.roles.filter((x) => x.active));
      setGranted(new Set(j.matrix.filter((m) => m.permission_key === PERM).map((m) => m.role_key)));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = async (roleKey: string, on: boolean, label: string, isUndo = false) => {
    setBusy(roleKey);
    try {
      const r = await apiFetch("/api/admin/roles", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "toggle", role_key: roleKey, permission_key: PERM, granted: on, actor: user?.name ?? user?.email ?? null }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
      setGranted((prev) => { const n = new Set(prev); if (on) n.add(roleKey); else n.delete(roleKey); return n; });
      if (!isUndo) toast.undo(on ? t(`${label}: ใช้เฉพาะโหมดง่ายแล้ว`, `${label}: Basic mode only`) : t(`${label}: กลับมาสลับโหมดเองได้`, `${label}: can switch modes again`),
        () => toggle(roleKey, !on, label, true));
    } catch (e) {
      toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: e });
    } finally { setBusy(null); }
  };

  return (
    <ERPModal open onClose={onClose} title={t("ตั้งค่าโหมดง่าย", "Basic mode settings")} size="sm"
      description={t("ตำแหน่งที่ติ๊ก = เปิดหน้านี้แล้วเห็นแค่โหมดง่าย ไม่มีปุ่มสลับไปโหมดเต็ม", "Ticked roles see only Basic mode on this page, with no switch to Full mode")}>
      {err ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {t("โหลดตำแหน่งไม่สำเร็จ", "Couldn't load roles")}: {err}
          <button type="button" onClick={() => void load()} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button>
        </div>
      ) : !roles ? (
        <div className="py-6 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
      ) : (
        <div className="divide-y divide-slate-100">
          {roles.map((r) => {
            const isAdmin = r.key === "admin";
            return (
              <label key={r.key} className={`flex items-center justify-between gap-2 py-2.5 text-sm ${isAdmin ? "text-slate-400" : "cursor-pointer text-slate-700"}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <input type="checkbox" disabled={isAdmin || busy === r.key} checked={!isAdmin && granted.has(r.key)}
                    onChange={(e) => void toggle(r.key, e.target.checked, r.label)} className="h-4 w-4" />
                  <span className="truncate">{r.label}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">{r.user_count} {t("คน", "people")}</span>
                </span>
                {isAdmin && <span className="shrink-0 text-[11px]">{t("ไม่บังคับเสมอ", "Never forced")}</span>}
              </label>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
        {t("บังคับหรือยกเว้นรายคนได้ที่หน้าจัดการสิทธิ์ผู้ใช้ (สิทธิ์ \"ใช้เฉพาะโหมดง่าย\") · ติ๊กแล้วมีผลทันที คนที่เปิดหน้าอยู่จะเห็นหลังรีเฟรช",
          "Force or exempt single people on the user permissions page (\"Basic mode only\") · Changes apply at once; people with the page open see it after a refresh")}
      </p>
    </ERPModal>
  );
}
