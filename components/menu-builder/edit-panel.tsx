"use client";
/**
 * แผงแก้ของหน้าจัดเมนูแบบลากวาง — แก้ทุกอย่างของเมนู/แอปในที่เดียว (ทุกการแก้ลงร่าง กดบันทึกทีเดียว)
 *   เมนู: ชื่อ · ไอคอน (IconField) · อยู่ในแอปไหน (หลายแอปได้) · หมวด/ที่อยู่/อยู่ใต้เมนู (ในแอปที่เลือก) · ใครเห็น (WhoEditor ตัวเดิม) · เอาออก/ทิ้ง
 *   แอป: ชื่อ · ไอคอน · ทางไปตั้งค่าแอปเต็ม (หน้าแรก/ล็อกแอป/PWA ยังอยู่ที่ จัดการแอป)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { AppIconEditButton, useAppBranding } from "@/components/app-icon-editor";
import { brandIconUrl } from "@/lib/app-branding";
import { WhoEditor, type Role } from "@/components/app-settings-panel/menus-tab";
import { describeAudience, type MenuAudience } from "@/lib/menu-audience";
import { menuPlace, type AppMenuPlace } from "@/lib/app-menu-layout";
import { appTree, hasKids, parentIn, sectionOf, type MBApp, type MBMenu, type MBState } from "@/lib/menu-builder";

const lbl = "mb-1 block text-xs font-medium text-slate-500";
const input = "h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm";

export function MenuEditPanel({ state, menu, app, roles, rolePerms, permName, nameOf, onLabel, onIcon, onApps, onSection, onPlace, onParent, onAudience, onRemoveFromApp, onTrash, onRestore }: {
  state: MBState;
  menu: MBMenu;
  /** แอปที่กำลังดูเมนูนี้ (null = จากรายการ "ยังไม่อยู่ในแอปไหน") */
  app: string | null;
  roles: Role[] | null;
  rolePerms: Set<string>;
  permName: (k: string) => string;
  nameOf: (id: string) => string;
  onLabel: (v: string) => void;
  onIcon: (v: string) => void;
  onApps: (keys: string[]) => void;
  onSection: (v: string) => void;
  onPlace: (p: AppMenuPlace) => void;
  onParent: (pid: string | null) => void;
  onAudience: (a: MenuAudience | null) => void;
  onRemoveFromApp: () => void;
  onTrash: () => void;
  onRestore: () => void;
}) {
  const [who, setWho] = useState(false);
  const [newSec, setNewSec] = useState("");
  const appName = (k: string) => state.apps.find((a) => a.key === k)?.label ?? k;
  const inThis = !!app && menu.app_keys.includes(app);
  const secs = inThis ? appTree(state, app!).map((s) => s.name) : [];
  const parent = inThis ? parentIn(state, menu, app!) : null;
  const parentOptions = inThis && !hasKids(state, menu.id)
    ? appTree(state, app!).flatMap((s) => s.items.map((i) => i.menu)).filter((m) => m.id !== menu.id)
    : [];
  const roleLabel = (k: string) => roles?.find((r) => r.key === k)?.label ?? k;

  if (!menu.is_active) return (
    <div className="space-y-3">
      <Head icon={menu.icon} title={menu.label} sub={menu.href} />
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">เมนูนี้อยู่ในถังขยะ (ปิดทั้งระบบ) — ไม่มีใครเห็น</div>
      <button type="button" onClick={onRestore} className="h-9 rounded-lg bg-violet-600 px-4 text-sm text-white hover:bg-violet-700"><Icon value="i:arrow-back-up" /> กู้คืน</button>
      <p className="text-[11px] text-slate-500">ลบถาวรได้ที่ จัดการแอป → ถังขยะ เท่านั้น</p>
    </div>
  );

  return (
    <div className="space-y-4">
      <Head icon={menu.icon} title={menu.label} sub={menu.href} />
      <div>
        <label className={lbl} htmlFor="mb-label">ชื่อเมนู</label>
        <input id="mb-label" value={menu.label} maxLength={60} onChange={(e) => onLabel(e.target.value)} className={input} />
        {!menu.label.trim() && <p className="mt-1 text-xs text-red-600">ใส่ชื่อเมนูก่อน</p>}
      </div>
      <div>
        <span className={lbl}>ไอคอน</span>
        <IconField value={menu.icon} onChange={onIcon} suggestFrom={menu.label} undo={false} />
      </div>
      <div>
        <span className={lbl}>อยู่ในแอป (เลือกได้หลายแอป)</span>
        <div className="flex flex-wrap gap-1.5">
          {state.apps.map((a) => {
            const on = menu.app_keys.includes(a.key);
            return (
              <button key={a.key} type="button" aria-pressed={on}
                onClick={() => onApps(on ? menu.app_keys.filter((k) => k !== a.key) : [...menu.app_keys, a.key])}
                className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs ${on ? "border-violet-300 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-500 hover:border-slate-400"}`}>
                {on && <Icon value="i:check" />}{a.label}
              </button>
            );
          })}
        </div>
        {!menu.app_keys.length && <p className="mt-1 text-[11px] text-amber-700">ไม่อยู่แอปไหน = ไม่มีใครเห็นในแถบเมนู (ยังเปิดด้วยลิงก์ได้)</p>}
      </div>

      {inThis && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div className="text-xs font-medium text-slate-600">ในแอป “{appName(app!)}”</div>
          {!parent && (
            <div>
              <label className={lbl} htmlFor="mb-sec">หมวด</label>
              <div className="flex gap-1.5">
                <select id="mb-sec" value={sectionOf(menu, app!)} onChange={(e) => onSection(e.target.value)} className={`${input} flex-1`}>
                  {secs.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <input value={newSec} onChange={(e) => setNewSec(e.target.value)} placeholder="หมวดใหม่" maxLength={60} className={`${input} w-28`}
                  onKeyDown={(e) => { if (e.key === "Enter" && newSec.trim()) { onSection(newSec.trim()); setNewSec(""); } }} />
              </div>
            </div>
          )}
          <div>
            <span className={lbl}>ที่อยู่บนแถบ</span>
            <div className="flex flex-wrap gap-1.5">
              {([["bar", "บนแถบ"], ["more", "ในปุ่มเพิ่มเติม"], ["hidden", "ซ่อนในแอปนี้"]] as [AppMenuPlace, string][]).map(([p, t]) => (
                <button key={p} type="button" aria-pressed={menuPlace(menu, app!) === p} onClick={() => onPlace(p)}
                  className={`h-7 rounded-full border px-2.5 text-xs ${menuPlace(menu, app!) === p ? "border-violet-300 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>{t}</button>
              ))}
            </div>
          </div>
          <div>
            <label className={lbl} htmlFor="mb-parent">อยู่ใต้เมนู</label>
            {hasKids(state, menu.id)
              ? <p className="text-xs text-slate-500">เมนูนี้มีเมนูย่อยอยู่ — เป็นเมนูหลักเท่านั้น (ซ้อนได้ 2 ชั้น)</p>
              : (
                <select id="mb-parent" value={parent?.id ?? ""} onChange={(e) => onParent(e.target.value || null)} className={input}>
                  <option value="">— เมนูหลัก —</option>
                  {parentOptions.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              )}
          </div>
        </div>
      )}

      <div>
        <span className={lbl}>ใครเห็น</span>
        <button type="button" onClick={() => setWho((v) => !v)} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:bg-slate-50">
          <Icon value="i:users" /> <span className="flex-1">{describeAudience(menu.audience, roleLabel)}</span>
          <Icon value="i:chevron-down" className={who ? "rotate-180" : ""} />
        </button>
        {who && (
          <div className="-mx-3 mt-2">
            <WhoEditor item={menu} a={(menu.audience as MenuAudience | null) ?? null} setAud={(_id, a) => onAudience(a)}
              roles={roles} editRoles={(roles ?? []).filter((r) => r.key !== "admin")} rolePerms={rolePerms}
              permName={permName} nameOf={nameOf} canRoles={false} onGrant={() => {}} onClose={() => setWho(false)} />
          </div>
        )}
        {menu.permission_key && <p className="mt-1 text-[11px] text-slate-500">ต้องมีสิทธิ์ “{permName(menu.permission_key)}” ด้วย · ซ่อนเมนู ≠ ห้ามเข้า</p>}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        <a href={menu.href} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:external-link" /> เปิดหน้านี้</a>
        {inThis && <button type="button" onClick={onRemoveFromApp} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">เอาออกจากแอปนี้</button>}
        <button type="button" onClick={onTrash} className="h-8 rounded-lg border border-red-200 px-3 text-xs text-red-600 hover:bg-red-50"><Icon value="i:trash" /> ทิ้งลงถังขยะ</button>
      </div>
    </div>
  );
}

export function AppEditPanel({ app, count, onLabel, onIcon }: { app: MBApp; count: number; onLabel: (v: string) => void; onIcon: (v: string) => void }) {
  return (
    <div className="space-y-4">
      <Head icon={app.icon} title={app.label} sub={`แอป · ${count} เมนู`} />
      <div>
        <label className={lbl} htmlFor="mb-app-label">ชื่อแอป</label>
        <input id="mb-app-label" value={app.label} maxLength={40} onChange={(e) => onLabel(e.target.value)} className={input} />
        {!app.label.trim() && <p className="mt-1 text-xs text-red-600">ใส่ชื่อแอปก่อน</p>}
      </div>
      <div>
        <span className={lbl}>ไอคอน</span>
        <IconField value={app.icon} onChange={onIcon} suggestFrom={app.label} undo={false} />
      </div>
      <HomeIcon appKey={app.key} />
      <p className="text-xs text-slate-500">ลากหูจับ ⠿ หน้าชื่อแอปในต้นไม้เพื่อเรียงลำดับบนแถบ</p>
      <a href={`/admin/app-manager?app=${encodeURIComponent(app.key)}`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">
        <Icon value="i:settings" /> ตั้งค่าแอปเพิ่ม (หน้าแรก · ล็อกแอป · สิทธิ์ · ติดตั้งเป็นแอป)
      </a>
    </div>
  );
}

function Head({ icon, title, sub }: { icon: string | null; title: string; sub: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-lg text-violet-700"><Icon value={icon || "i:category"} /></span>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-slate-800">{title || "(ไม่มีชื่อ)"}</div>
        <div className="truncate text-[11px] text-slate-400">{sub}</div>
      </div>
    </div>
  );
}

/** รูปบนหน้าจอโฮมตอนติดตั้ง — ป๊อปกลาง (บันทึกทันที ไม่ผ่านร่างของหน้านี้) */
function HomeIcon({ appKey }: { appKey: string }) {
  const branding = useAppBranding(appKey);
  return (
    <div>
      <span className={lbl}>รูปบนหน้าจอโฮม (ตอนติดตั้งแอป)</span>
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brandIconUrl(appKey, 96, branding.version)} alt="" className="h-10 w-10 rounded-xl border border-slate-200 bg-white object-cover" />
        <AppIconEditButton appKey={appKey} branding={branding} label="เปลี่ยนรูป" />
        <span className="text-[11px] text-slate-400">มีผลทันที</span>
      </div>
    </div>
  );
}
