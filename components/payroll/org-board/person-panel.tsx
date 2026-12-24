"use client";

/**
 * รายละเอียดพนักงานบนผังพนักงาน — PC = แผงข้างขวา (Drawer กลาง) · มือถือ = แผ่นเลื่อนขึ้นจากล่าง (BottomSheet กลาง)
 *   แท็บ สรุป: ย้ายแผนก (พักไว้ก่อน กดบันทึกที่ผัง) · ตั้ง/ปลดหัวหน้าแผนก (พักไว้ก่อน) · หัวหน้าของคนนี้ (บันทึกทันที + ย้อนได้) · ประวัติย้ายแผนก
 *   แท็บ รายการประจำ/ใบเตือน/สัญญา: ของกลาง EmployeeRecordsPanel
 *   แท็บ ตัวละคร: แต่งตัวละครจิบิ (บันทึกทันที + ย้อนได้)
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import type { DeptHistory } from "@/app/api/payroll/board/history/route";
import { EmployeeRecordsPanel } from "@/components/payroll/employee-records-panel";
import { BottomSheet, Drawer, DrawerTabs, type DrawerTabDef } from "@/components/modal";
import { RealEmployeePicker, type EmployeePickerValue } from "@/components/real-employee-picker";
import { AvatarMaker, AvatarView, avatarStageStyle } from "@/components/avatar-maker";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { normalizeAvatar, type AvatarConfig, type AvatarDeptLook, type AvatarExtraPart } from "@/lib/avatar-parts";
import { NO_DEPT, type BoardCard } from "@/lib/payroll-board";
import { PhotoFace, type OrgFace } from "./figure";
import { baht } from "./dept-node";

type Tab = "summary" | "records" | "chibi";
export type PanelZone = { key: string; name: string };

export function PersonPanel({
  c, phone, onClose, face, autoFace, deptLook, extra, color, categoryLabel, showPhoto,
  zones, zone, serverZone, isHead, headChanged, canEdit, salaryVisible, onMove, onToggleHead, onChanged,
}: {
  c: BoardCard; phone: boolean; onClose: () => void;
  face: OrgFace; autoFace: AvatarConfig; deptLook: AvatarDeptLook | null; extra: AvatarExtraPart[];
  color: string; categoryLabel: string; showPhoto: boolean;
  /** แผนกเรียงตามผัง (รวม "ยังไม่ระบุแผนก") */
  zones: PanelZone[];
  /** แผนกตามร่าง (ยังไม่บันทึก) / ตามของจริง */
  zone: string; serverZone: string;
  isHead: boolean; headChanged: boolean;
  canEdit: boolean; salaryVisible: boolean;
  onMove: (zoneKey: string) => void;
  onToggleHead: () => void;
  /** ข้อมูลที่บันทึกทันทีเปลี่ยน (หัวหน้าของคนนี้ / ตัวละคร / รายการประจำ) → โหลดผังใหม่ (ร่างที่พักไว้ไม่หาย) */
  onChanged: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("summary");
  const tabs: DrawerTabDef[] = [
    { key: "summary", label: t("สรุป", "Summary"), icon: "i:user" },
    { key: "records", label: t("รายการประจำ / ใบเตือน", "Pay items / warnings"), icon: "i:repeat", count: c.recurring_count + c.warning_count || null },
    { key: "chibi", label: t("ตัวละคร", "Character"), icon: "i:shirt" },
  ];
  const name = c.nickname || c.full_name || c.employee_code;
  const subtitle = `${c.full_name || "—"} · ${c.employee_code}`;
  const body = tab === "summary" ? (
    <SummaryTab c={c} face={face} color={color} categoryLabel={categoryLabel} showPhoto={showPhoto} zones={zones} zone={zone} serverZone={serverZone}
      isHead={isHead} headChanged={headChanged} canEdit={canEdit} salaryVisible={salaryVisible} onMove={onMove} onToggleHead={onToggleHead} onChanged={onChanged} />
  ) : tab === "records" ? (
    <EmployeeRecordsPanel employeeId={c.id} employeeName={c.nickname} onChanged={onChanged} compact />
  ) : (
    <CharacterTab c={c} autoFace={autoFace} deptLook={deptLook} extra={extra} canEdit={canEdit} onChanged={onChanged} />
  );

  if (phone) {
    return (
      <BottomSheet open onClose={onClose} title={name} subtitle={subtitle} backKey="org-person">
        <div className="-mx-1 mb-3"><DrawerTabs tabs={tabs} active={tab} onChange={(k) => setTab(k as Tab)} fill /></div>
        {body}
      </BottomSheet>
    );
  }
  return (
    <Drawer open onClose={onClose} title={name} subtitle={subtitle} size="md" storageKey="payroll-board-person"
      tabs={tabs} activeTab={tab} onTabChange={(k) => setTab(k as Tab)} tabsFill>
      {body}
    </Drawer>
  );
}

function SummaryTab({ c, face, color, categoryLabel, showPhoto, zones, zone, serverZone, isHead, headChanged, canEdit, salaryVisible, onMove, onToggleHead, onChanged }: {
  c: BoardCard; face: OrgFace; color: string; categoryLabel: string; showPhoto: boolean;
  zones: PanelZone[]; zone: string; serverZone: string; isHead: boolean; headChanged: boolean;
  canEdit: boolean; salaryVisible: boolean;
  onMove: (zoneKey: string) => void; onToggleHead: () => void; onChanged: () => void;
}) {
  const t = useT(); const toast = useToast(); const { lang } = useLang();
  const [hist, setHist] = useState<DeptHistory[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancel = false;
    apiFetch(`/api/payroll/board/history?employee_id=${c.id}`).then((r) => r.json()).then((j) => { if (!cancel) setHist(j.data ?? []); }).catch(() => {});
    return () => { cancel = true; };
  }, [c.id]);
  const dts = (s: string) => { try { return new Date(s).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit" }); } catch { return s; } };
  const zoneName = (k: string) => zones.find((z) => z.key === k)?.name ?? t("ยังไม่ระบุแผนก", "No department");
  const moved = zone !== serverZone;

  /** หัวหน้าของคนนี้ — บันทึกทันที · ย้อนกลับได้จากแจ้งเตือน */
  const putSupervisor = async (id: string) => {
    const j = await apiFetch(`/api/payroll/core/employees/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ supervisor_id: id }) }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
  };
  const setSupervisor = async (v: EmployeePickerValue | null) => {
    const before = c.supervisor_id ?? "";
    const next = v?.id ?? "";
    if (before === next) return;
    setBusy(true);
    try {
      await putSupervisor(next);
      onChanged();
      toast.undo(next ? t(`ตั้งหัวหน้าของ ${c.nickname} เป็น ${v?.name ?? ""} แล้ว`, `${c.nickname} now reports to ${v?.name ?? ""}`) : t("ล้างหัวหน้าของคนนี้แล้ว", "Supervisor cleared"),
        async () => { await putSupervisor(before); onChanged(); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: `linear-gradient(135deg, ${color}1f, transparent)` }}>
        <div className="shrink-0">{face ? <AvatarView config={face.cfg} extra={face.extra} renderWidth={140} style={{ width: 70 }} /> : <PhotoFace c={c} color={color} showPhoto={showPhoto} px={64} />}</div>
        <div className="min-w-0 space-y-1">
          <span className="inline-block rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ background: color }}>{categoryLabel}</span>
          <div className="text-slate-700">{c.position_name || t("ไม่ระบุตำแหน่ง", "No position")}</div>
          {isHead && <div className="flex items-center gap-1 text-xs font-medium text-amber-600"><Icon value="i:crown" />{t(`หัวหน้าแผนก${zoneName(zone)}`, `Head of ${zoneName(zone)}`)}</div>}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2">
        <Stat label={t("ฐานเงินเดือน", "Base salary")} value={salaryVisible && c.base_salary !== null ? baht(c.base_salary) : <span className="flex items-center gap-1 text-slate-400"><Icon value="i:lock" />{t("ซ่อน", "Hidden")}</span>} />
        <Stat label={t("ใบเตือน (มีผล)", "Active warnings")} value={c.warning_count > 0 ? <span className="text-red-600">{c.warning_count}</span> : "—"} />
        <Stat label={t("รายการประจำ", "Recurring pay items")} value={c.recurring_count || "—"} />
        <Stat label={t("แผนก", "Department")} value={<span className="truncate">{zoneName(zone)}</span>} />
      </dl>

      {/* ย้ายแผนก — พักไว้ก่อน */}
      <section className="space-y-1.5 border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-slate-500">{t("ย้ายไปแผนก", "Move to department")}</h3>
          {moved && <span className="text-[11px] text-amber-700">{t(`จาก ${zoneName(serverZone)} · ยังไม่บันทึก`, `from ${zoneName(serverZone)} · not saved`)}</span>}
        </div>
        {canEdit ? (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {zones.map((z) => (
              <button key={z.key} type="button" onClick={() => onMove(z.key)} disabled={z.key === zone}
                className={`min-h-9 truncate rounded-lg border px-2 py-1.5 text-xs transition ${z.key === zone ? "border-slate-800 bg-slate-800 text-white" : z.key === NO_DEPT ? "border-dashed border-slate-300 text-slate-500 hover:bg-slate-50" : "border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"}`}>
                {z.name}
              </button>
            ))}
          </div>
        ) : <p className="text-xs text-slate-400">{t("ย้ายแผนกต้องมีสิทธิ์แก้ข้อมูลพนักงาน", "Moving departments needs permission to edit employees")}</p>}
        {canEdit && <p className="text-[11px] text-slate-400">{t("กดแล้วยังไม่บันทึก — กด “บันทึก” ที่ผังเพื่อยืนยัน", "Not saved yet. Press “Save” on the board to confirm.")}</p>}
      </section>

      {/* หัวหน้า */}
      <section className="space-y-2 border-t border-slate-100 pt-3">
        <h3 className="text-xs font-medium text-slate-500">{t("หัวหน้า", "Heads")}</h3>
        {canEdit && zone !== NO_DEPT && (
          <button type="button" onClick={onToggleHead}
            className={`flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-sm ${isHead ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
            <Icon value={isHead ? "i:crown" : "i:star"} />
            {isHead ? t(`เป็นหัวหน้าแผนก${zoneName(zone)} (กดเพื่อปลด)`, `Head of ${zoneName(zone)} (tap to remove)`) : t(`ตั้งเป็นหัวหน้าแผนก${zoneName(zone)}`, `Make head of ${zoneName(zone)}`)}
          </button>
        )}
        {headChanged && <p className="text-[11px] text-amber-700">{t("เปลี่ยนหัวหน้าแผนกแล้ว · ยังไม่บันทึก", "Department head changed · not saved")}</p>}
        <div>
          <span className="mb-1 block text-[11px] text-slate-500">{t("หัวหน้าของคนนี้ (บันทึกทันที)", "Reports to (saves right away)")}</span>
          <RealEmployeePicker value={c.supervisor_id ? { id: c.supervisor_id, code: null, name: c.supervisor_name || "—" } : null}
            onChange={(v) => void setSupervisor(v)} exclude={[c.id]} disabled={!canEdit || busy} disableCreate
            placeholder={t("— ไม่ระบุ —", "— None —")} />
        </div>
      </section>

      {hist.length > 0 && (
        <section className="border-t border-slate-100 pt-3">
          <h3 className="mb-1.5 text-xs font-medium text-slate-500">{t("ประวัติย้ายแผนก", "Department history")}</h3>
          <ul className="space-y-1">
            {hist.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="min-w-0 truncate text-slate-600">{h.from_department_name ?? t("ไม่ระบุ", "None")} → <b className="text-slate-800">{h.to_department_name ?? t("ไม่ระบุ", "None")}</b></span>
                <span className="whitespace-nowrap text-slate-400">{dts(h.moved_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link href={`/payroll/employees/${c.id}`}
        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700">
        <Icon value="i:user" />{t("เปิดหน้าประวัติพนักงาน", "Open employee profile")}
      </Link>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="flex min-w-0 font-semibold tabular-nums text-slate-800">{value}</dd>
    </div>
  );
}

// ── แท็บตัวละคร: แต่งตัวละครจิบิให้พนักงาน (สิทธิ์ employees.edit · คนมีบัญชี = ตัวเดียวกับหน้าโปรไฟล์) ──
function CharacterTab({ c, autoFace, deptLook, extra, canEdit, onChanged }: {
  c: BoardCard; autoFace: AvatarConfig; deptLook: AvatarDeptLook | null; extra: AvatarExtraPart[]; canEdit: boolean; onChanged: () => void;
}) {
  const t = useT(); const toast = useToast();
  const savedCfg = c.avatar_config ? normalizeAvatar(c.avatar_config, extra) : null;
  const start = savedCfg ?? autoFace;
  const [cfg, setCfg] = useState<AvatarConfig>(start);
  const [view3D, setView3D] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setCfg(start); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [c.id, JSON.stringify(c.avatar_config)]);
  const dirty = JSON.stringify(cfg) !== JSON.stringify(start);
  const put = async (v: unknown) => {
    const j = await apiFetch("/api/payroll/board/avatar", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employee_id: c.id, avatar_config: v }) }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
    return j.data as { before: unknown; linked_users: number };
  };
  const save = async (v: AvatarConfig | null) => {
    setBusy(true);
    try {
      const r = await put(v); onChanged();
      toast.undo(v ? (r.linked_users ? t("บันทึกแล้ว · หน้าโปรไฟล์ของเขาเปลี่ยนตามด้วย", "Saved. Their profile character changed too.") : t("บันทึกตัวละครแล้ว", "Character saved"))
        : t("กลับเป็นตัวละครอัตโนมัติแล้ว", "Back to the automatic character"), async () => { await put(r.before ?? null); onChanged(); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };
  if (!canEdit) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="rounded-3xl p-2" style={avatarStageStyle(cfg.bg)}><AvatarView config={start} extra={extra} className="w-36" /></div>
        <p className="text-xs text-slate-500">{t("แต่งตัวละครให้คนอื่นต้องมีสิทธิ์แก้ข้อมูลพนักงาน · แต่งของตัวเองได้ที่หน้าโปรไฟล์", "Dressing up someone else needs permission to edit employees. You can dress up your own at your profile.")}</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500">{savedCfg ? t("แต่งไว้แล้ว", "Customized") : t("ตอนนี้เป็นตัวละครอัตโนมัติ (หน้าสุ่ม + ชุดแผนก) — แต่งแล้วกดบันทึก", "This is the automatic character (random face + department outfit). Edit it and save.")}</p>
      <AvatarMaker value={cfg} onChange={setCfg} extra={extra} deptLook={deptLook} initial={start} onView3D={setView3D} />
      {view3D ? <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">{t("ตัว 3D ที่แต่งตรงนี้อยู่ในเบราว์เซอร์ของคุณ ยังไม่ผูกกับพนักงานคนนี้ · กด 2D ด้านบนเพื่อแต่งและบันทึกตัวละครของเขา", "A 3D character made here stays in your browser and isn't linked to this employee yet. Press 2D above to dress up and save their character.")}</p>
      : <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        <button type="button" disabled={busy || (!dirty && !!savedCfg)} onClick={() => void save(cfg)}
          className="h-9 flex-1 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึกตัวละคร", "Save character")}</button>
        {savedCfg && <button type="button" disabled={busy} onClick={() => void save(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-600">{t("กลับเป็นอัตโนมัติ", "Use automatic")}</button>}
      </div>}
    </div>
  );
}
