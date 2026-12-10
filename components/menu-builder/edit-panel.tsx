"use client";
/**
 * แผงแก้ของหน้าจัดเมนูแบบลากวาง — แก้ทุกอย่างของเมนู/แอปในที่เดียว (ทุกการแก้ลงร่าง กดบันทึกทีเดียว)
 *   เมนู: ชื่อไทย/อังกฤษ · ไอคอน (IconField) · อยู่ในแอปไหน (หลายแอปได้) · หมวด/ที่อยู่/อยู่ใต้เมนู (ในแอปที่เลือก) · ใครเห็น (WhoEditor ตัวเดิม) · เอาออก/ทิ้ง
 *   แอป (เจ้าของเลือก 2026-12-10 · รวมตั้งค่าแอปมาไว้ที่นี่ที่เดียว):
 *     ชื่อไทย/อังกฤษ · ไอคอน + รูปบนหน้าจอโฮม · หน้าแรกของแอป · ใครเข้าแอปได้ (AppAccessModal — บันทึกทันทีเหมือนเดิม)
 *     ใช้งาน/ซ่อน · ลำดับ · เพิ่มเมนูเข้าแอป (MenuPagePickerModal / ลิงก์ใหม่) · คัดลอกลิงก์ · สิทธิ์ตามเมนู (ฝัง MenuPermissionMatrix) · ทิ้งลงถังขยะ
 *   CreateAppPanel: + เพิ่มแอป (ลงร่าง · ก๊อปเมนูจากแอปอื่นได้)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import dynamic from "next/dynamic";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { WhoEditor, type Role } from "@/components/app-settings-panel/menus-tab";
import { MenuPagePickerModal, type MenuPage } from "@/components/menu-page-picker";
import { AppAccessModal } from "@/app/admin/menu/app-access-modal";
import { describeAudience, type MenuAudience } from "@/lib/menu-audience";
import { menuPlace, type AppMenuPlace } from "@/lib/app-menu-layout";
import { absoluteUrl } from "@/lib/app-url";
import {
  appTree, hasKids, parentIn, sectionOf, suggestAppKey, validAppKey, NEW_APP,
  type AppFieldPatch, type MBApp, type MBMenu, type MBState,
} from "@/lib/menu-builder";
// รูปบนหน้าจอโฮม / ตารางสิทธิ์ตามเมนู: หนัก → โหลดแยกเฉพาะตอนเปิดส่วนนั้น
const HomeIcon = dynamic(() => import("@/components/app-settings-panel/app-icon-card").then((m) => m.HomeIconRow), { ssr: false });
const PermMatrix = dynamic(() => import("@/components/menu-permissions").then((m) => m.MenuPermissionMatrix), { ssr: false });

const lbl = "mb-1 block text-xs font-medium text-slate-500";
const input = "h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm";
const sec = "border-t border-slate-100 pt-3";
const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-xs ${on ? "border-violet-300 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50";

export function MenuEditPanel({ state, menu, app, roles, rolePerms, permName, nameOf, onLabel, onLabelEn, onIcon, onApps, onSection, onPlace, onParent, onAudience, onRemoveFromApp, onTrash, onRestore }: {
  state: MBState;
  menu: MBMenu;
  /** แอปที่กำลังดูเมนูนี้ (null = จากรายการ "ยังไม่อยู่ในแอปไหน") */
  app: string | null;
  roles: Role[] | null;
  rolePerms: Set<string>;
  permName: (k: string) => string;
  nameOf: (id: string) => string;
  onLabel: (v: string) => void;
  onLabelEn: (v: string) => void;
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
  const t = useT();
  const [who, setWho] = useState(false);
  const [newSec, setNewSec] = useState("");
  const appName = (k: string) => { const a = state.apps.find((x) => x.key === k); return a ? t(a.label, a.label_en || a.label) : k; };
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
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{t("เมนูนี้อยู่ในถังขยะ (ปิดทั้งระบบ) — ไม่มีใครเห็น", "This menu is in the trash (off everywhere) — nobody sees it")}</div>
      <button type="button" onClick={onRestore} className="h-9 rounded-lg bg-violet-600 px-4 text-sm text-white hover:bg-violet-700"><Icon value="i:arrow-back-up" /> {t("กู้คืน", "Restore")}</button>
      <p className="text-[11px] text-slate-500">{t("ลบถาวรได้ที่ จัดการแอป → ถังขยะ เท่านั้น", "Permanent delete is only in App manager → Trash")}</p>
    </div>
  );

  return (
    <div className="space-y-4">
      <Head icon={menu.icon} title={menu.label} sub={menu.href} />
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={lbl} htmlFor="mb-label">{t("ชื่อเมนู (ไทย)", "Menu name (Thai)")}</label>
          <input id="mb-label" value={menu.label} maxLength={60} onChange={(e) => onLabel(e.target.value)} className={input} />
          {!menu.label.trim() && <p className="mt-1 text-xs text-red-600">{t("ใส่ชื่อเมนูก่อน", "Enter a menu name")}</p>}
        </div>
        <div>
          <label className={lbl} htmlFor="mb-label-en">{t("ชื่อเมนู (อังกฤษ)", "Menu name (English)")}</label>
          <input id="mb-label-en" value={menu.label_en ?? ""} maxLength={60} onChange={(e) => onLabelEn(e.target.value)} placeholder={t("ว่าง = ใช้ชื่อไทย", "Empty = use Thai name")} className={input} />
        </div>
      </div>
      <div>
        <span className={lbl}>{t("ไอคอน", "Icon")}</span>
        <IconField value={menu.icon} onChange={onIcon} suggestFrom={menu.label} undo={false} />
      </div>
      <div>
        <span className={lbl}>{t("อยู่ในแอป (เลือกได้หลายแอป)", "In apps (pick any)")}</span>
        <div className="flex flex-wrap gap-1.5">
          {state.apps.map((a) => {
            const on = menu.app_keys.includes(a.key);
            return (
              <button key={a.key} type="button" aria-pressed={on}
                onClick={() => onApps(on ? menu.app_keys.filter((k) => k !== a.key) : [...menu.app_keys, a.key])}
                className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs ${on ? "border-violet-300 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-500 hover:border-slate-400"}`}>
                {on && <Icon value="i:check" />}{t(a.label, a.label_en || a.label)}
              </button>
            );
          })}
        </div>
        {!menu.app_keys.length && <p className="mt-1 text-[11px] text-amber-700">{t("ไม่อยู่แอปไหน = ไม่มีใครเห็นในแถบเมนู (ยังเปิดด้วยลิงก์ได้)", "In no app = nobody sees it on the menu bar (the link still opens)")}</p>}
      </div>

      {inThis && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div className="text-xs font-medium text-slate-600">{t(`ในแอป “${appName(app!)}”`, `In app “${appName(app!)}”`)}</div>
          {!parent && (
            <div>
              <label className={lbl} htmlFor="mb-sec">{t("หมวด", "Section")}</label>
              <div className="flex gap-1.5">
                <select id="mb-sec" value={sectionOf(menu, app!)} onChange={(e) => onSection(e.target.value)} className={`${input} flex-1`}>
                  {secs.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <input value={newSec} onChange={(e) => setNewSec(e.target.value)} placeholder={t("หมวดใหม่", "New section")} maxLength={60} className={`${input} w-28`}
                  onKeyDown={(e) => { if (e.key === "Enter" && newSec.trim()) { onSection(newSec.trim()); setNewSec(""); } }} />
              </div>
            </div>
          )}
          <div>
            <span className={lbl}>{t("ที่อยู่บนแถบ", "Place on bar")}</span>
            <div className="flex flex-wrap gap-1.5">
              {([["bar", t("บนแถบ", "On bar")], ["more", t("ในปุ่มเพิ่มเติม", "In “More”")], ["hidden", t("ซ่อนในแอปนี้", "Hidden in this app")]] as [AppMenuPlace, string][]).map(([p, label]) => (
                <button key={p} type="button" aria-pressed={menuPlace(menu, app!) === p} onClick={() => onPlace(p)} className={chip(menuPlace(menu, app!) === p)}>{label}</button>
              ))}
            </div>
          </div>
          <div>
            <label className={lbl} htmlFor="mb-parent">{t("อยู่ใต้เมนู", "Under menu")}</label>
            {hasKids(state, menu.id)
              ? <p className="text-xs text-slate-500">{t("เมนูนี้มีเมนูย่อยอยู่ — เป็นเมนูหลักเท่านั้น (ซ้อนได้ 2 ชั้น)", "This menu has sub-menus — it stays a main menu (2 levels max)")}</p>
              : (
                <select id="mb-parent" value={parent?.id ?? ""} onChange={(e) => onParent(e.target.value || null)} className={input}>
                  <option value="">{t("— เมนูหลัก —", "— Main menu —")}</option>
                  {parentOptions.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              )}
          </div>
        </div>
      )}

      <div>
        <span className={lbl}>{t("ใครเห็น", "Who sees it")}</span>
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
        {menu.permission_key && <p className="mt-1 text-[11px] text-slate-500">{t(`ต้องมีสิทธิ์ “${permName(menu.permission_key)}” ด้วย · ซ่อนเมนู ≠ ห้ามเข้า`, `Also needs “${permName(menu.permission_key)}” · hiding ≠ blocking`)}</p>}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        <a href={menu.href} target="_blank" rel="noreferrer" className={btn}><Icon value="i:external-link" /> {t("เปิดหน้านี้", "Open page")}</a>
        {inThis && <button type="button" onClick={onRemoveFromApp} className={btn}>{t("เอาออกจากแอปนี้", "Remove from this app")}</button>}
        <button type="button" onClick={onTrash} className="h-8 rounded-lg border border-red-200 px-3 text-xs text-red-600 hover:bg-red-50"><Icon value="i:trash" /> {t("ทิ้งลงถังขยะ", "Move to trash")}</button>
      </div>
    </div>
  );
}

export function AppEditPanel({ state, app, count, first, last, onPatch, onNudge, onTrash, onAddPages, onNewLink, onPermission }: {
  state: MBState;
  app: MBApp;
  count: number;
  first: boolean;
  last: boolean;
  /** แก้ช่องของแอปในร่าง (label = ข้อความในประวัติ · quiet = ไม่เด้งแจ้งผล เช่นตอนพิมพ์) */
  onPatch: (patch: AppFieldPatch, label: string, quiet?: boolean) => void;
  onNudge: (dir: -1 | 1) => void;
  onTrash: () => void;
  /** เลือกหน้าที่มีอยู่ → เพิ่มเข้าแอปนี้ในร่าง */
  onAddPages: (pages: MenuPage[]) => void;
  /** ลิงก์ใหม่ → สร้างเมนู (ยังไม่อยู่แอปไหน) แล้วเพิ่มเข้าแอปนี้ในร่าง */
  onNewLink: (label: string, href: string) => Promise<void>;
  /** ล็อกแอปเปลี่ยน (บันทึกทันทีในป๊อปสิทธิ์) */
  onPermission: (key: string | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const isNew = app.id.startsWith(NEW_APP);
  const isStaff = app.kind === "staff";
  const [picker, setPicker] = useState(false);
  const [link, setLink] = useState<{ label: string; href: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [access, setAccess] = useState(false);
  const [perm, setPerm] = useState(false);
  const homeOptions = appTree(state, app.key).flatMap((s) => s.items.flatMap((i) => [i.menu, ...i.kids]));
  const existing = homeOptions.map((m) => m.href);
  const shareUrl = absoluteUrl(`/app/${app.key}`) ?? `/app/${app.key}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareUrl); toast.success(t("คัดลอกลิงก์แอปแล้ว", "App link copied")); }
    catch { toast.error(t("คัดลอกไม่ได้ — เลือกข้อความแล้วคัดลอกเอง", "Couldn't copy — select and copy it yourself")); }
  };
  const addLink = async () => {
    if (!link) return;
    const href = link.href.trim();
    if (!link.label.trim() || !href) { toast.warning(t("ใส่ชื่อเมนูและลิงก์ก่อน", "Enter a menu name and link")); return; }
    if (!href.startsWith("/") && !/^https?:\/\//.test(href)) { toast.warning(t("ลิงก์ต้องขึ้นต้นด้วย / หรือ https://", "Link must start with / or https://")); return; }
    setLinkBusy(true);
    try { await onNewLink(link.label.trim(), href); setLink(null); }
    finally { setLinkBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-50 text-xl"><Icon value={app.icon || "i:apps"} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-slate-800">{t(app.label, app.label_en || app.label) || t("(ไม่มีชื่อ)", "(no name)")}</div>
          <div className="truncate text-[11px] text-slate-400">{t("แอป", "App")} · {count} {t("เมนู", "menus")} · /app/{app.key}</div>
        </div>
        {!isNew && <a href={`/app/${encodeURIComponent(app.key)}`} target="_blank" rel="noreferrer" className={btn}><Icon value="i:external-link" /> {t("เปิดแอป", "Open app")}</a>}
      </div>
      {isNew && <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800">{t("แอปใหม่ในร่าง — กดบันทึกด้านล่างแล้วแอปถึงจะใช้งานได้ (รูปบนหน้าจอโฮม/สิทธิ์ ตั้งได้หลังบันทึก)", "New app in draft — save below to make it live (home icon and access can be set after saving)")}</div>}
      {isStaff && <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">{t("แอปพนักงาน — สถานะ ร่าง/เผยแพร่ ใครเห็น และถังขยะ ตั้งที่ตัวช่วยสร้างแอปพนักงาน", "Staff app — draft/publish, audience and trash live in the staff app builder")}{" "}
        <a href={`/admin/app-manager?staff=${encodeURIComponent(app.id)}`} className="underline">{t("เปิด ↗", "Open ↗")}</a></div>}

      <div className={`grid gap-2 sm:grid-cols-2 ${sec}`}>
        <div>
          <label className={lbl} htmlFor="mb-app-label">{t("ชื่อแอป (ไทย)", "App name (Thai)")}</label>
          <input id="mb-app-label" value={app.label} maxLength={40} onChange={(e) => onPatch({ label: e.target.value }, t("แก้ชื่อแอป", "Rename app"), true)} className={input} />
          {!app.label.trim() && <p className="mt-1 text-xs text-red-600">{t("ใส่ชื่อแอปก่อน", "Enter an app name")}</p>}
        </div>
        <div>
          <label className={lbl} htmlFor="mb-app-label-en">{t("ชื่อแอป (อังกฤษ)", "App name (English)")}</label>
          <input id="mb-app-label-en" value={app.label_en ?? ""} maxLength={40} placeholder={t("ว่าง = ใช้ชื่อไทย", "Empty = use Thai name")}
            onChange={(e) => onPatch({ label_en: e.target.value || null }, t("แก้ชื่ออังกฤษของแอป", "Rename app (English)"), true)} className={input} />
        </div>
      </div>

      <div className={`space-y-3 ${sec}`}>
        <div>
          <span className={lbl}>{t("ไอคอนบนแถบ + สี", "Bar icon + colour")}</span>
          <IconField value={app.icon} onChange={(v) => onPatch({ icon: v || null }, t(`เปลี่ยนไอคอนแอป “${app.label}”`, `Change icon of “${app.label}”`))} suggestFrom={app.label} undo={false} />
        </div>
        {!isNew && <HomeIcon appKey={app.key} label={t("รูปบนหน้าจอโฮม (ตอนติดตั้งแอป)", "Home-screen image (installed app)")} note={t("มีผลทันที", "Applies now")} />}
      </div>

      <div className={sec}>
        <label className={lbl} htmlFor="mb-app-home">{t("หน้าแรกของแอป (เปิดแอปแล้วไปหน้าไหน)", "App start page")}</label>
        <select id="mb-app-home" value={app.default_href ?? ""} onChange={(e) => onPatch({ default_href: e.target.value || null }, t(`ตั้งหน้าแรกของ “${app.label}”`, `Set start page of “${app.label}”`))} className={input}>
          <option value="">{t("— เมนูแรกของแอป —", "— First menu of the app —")}</option>
          {homeOptions.map((m) => <option key={m.id} value={m.href}>{t(m.label, m.label_en || m.label)}</option>)}
          {app.default_href && !homeOptions.some((m) => m.href === app.default_href) && <option value={app.default_href}>{app.default_href} ({t("ไม่อยู่ในแอปนี้แล้ว", "no longer in this app")})</option>}
        </select>
      </div>

      {!isStaff && (
        <div className={sec}>
          <span className={lbl}>{t("ใครเข้าแอปได้", "Who can open the app")}</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2.5 py-0.5 text-xs ${app.permission_key ? "border-amber-200 bg-amber-50 text-amber-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
              <Icon value={app.permission_key ? "i:lock" : "i:world"} /> {app.permission_key ? t("ล็อก — เฉพาะคนที่มีสิทธิ์", "Locked — permitted people only") : t("ทุกคน", "Everyone")}
            </span>
            <button type="button" disabled={isNew} onClick={() => setAccess(true)} className={`${btn} disabled:opacity-40`} title={isNew ? t("บันทึกแอปก่อน", "Save the app first") : undefined}>{t("ตั้งสิทธิ์ (ตำแหน่ง / รายคน)", "Set access (roles / people)")}</button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{t("ตั้งสิทธิ์มีผลทันที (ไม่รอปุ่มบันทึก) · ใครเห็นเมนูไหนในแอป: กดเมนูในต้นไม้", "Access applies right away (not part of the draft) · per-menu visibility: click a menu in the tree")}</p>
        </div>
      )}

      {!isStaff && (
        <div className={sec}>
          <span className={lbl}>{t("สถานะ", "Status")}</span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={app.is_active !== false} onClick={() => onPatch({ is_active: true }, t(`เปิดใช้แอป “${app.label}”`, `Show app “${app.label}”`))} className={chip(app.is_active !== false)}>{t("ใช้งาน", "Active")}</button>
            <button type="button" aria-pressed={app.is_active === false} onClick={() => onPatch({ is_active: false }, t(`ซ่อนแอป “${app.label}”`, `Hide app “${app.label}”`))} className={chip(app.is_active === false)}>{t("ซ่อน (ไม่ขึ้นบนแถบ)", "Hidden (not on the bar)")}</button>
          </div>
        </div>
      )}

      <div className={sec}>
        <span className={lbl}>{t("ลำดับบนแถบ", "Order on bar")}</span>
        <div className="flex items-center gap-1.5">
          <button type="button" disabled={first} onClick={() => onNudge(-1)} aria-label={t("เลื่อนขึ้น", "Move up")} className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40"><Icon value="i:arrow-up" /></button>
          <button type="button" disabled={last} onClick={() => onNudge(1)} aria-label={t("เลื่อนลง", "Move down")} className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40"><Icon value="i:arrow-down" /></button>
          <span className="text-[11px] text-slate-500">{t("หรือลากหูจับในต้นไม้", "or drag the handle in the tree")}</span>
        </div>
      </div>

      <div className={sec}>
        <span className={lbl}>{t("เมนูในแอปนี้", "Menus in this app")}</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setPicker(true)} className={btn}><Icon value="i:plus" /> {t("เพิ่มหน้าที่มีอยู่", "Add existing page")}</button>
          <button type="button" onClick={() => setLink(link ? null : { label: "", href: "" })} className={btn}><Icon value="i:link" /> {t("ลิงก์ใหม่", "New link")}</button>
        </div>
        {link && (
          <div className="mt-2 grid gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2 sm:grid-cols-[1fr_1fr_auto]">
            <input value={link.label} maxLength={60} onChange={(e) => setLink({ ...link, label: e.target.value })} placeholder={t("ชื่อเมนู", "Menu name")} className={input} aria-label={t("ชื่อเมนู", "Menu name")} />
            <input value={link.href} onChange={(e) => setLink({ ...link, href: e.target.value })} placeholder="/tasks/new-page" className={input} aria-label={t("ลิงก์", "Link")}
              onKeyDown={(e) => { if (e.key === "Enter") void addLink(); }} />
            <button type="button" disabled={linkBusy} onClick={() => void addLink()} className="h-9 rounded-lg bg-violet-600 px-3 text-sm text-white hover:bg-violet-700 disabled:opacity-50">{linkBusy ? t("กำลังเพิ่ม…", "Adding…") : t("เพิ่ม", "Add")}</button>
          </div>
        )}
      </div>

      {!isNew && !isStaff && (
        <div className={sec}>
          <button type="button" onClick={() => setPerm((v) => !v)} className="flex w-full items-center gap-2 text-left text-xs font-medium text-slate-600">
            <Icon value="i:shield-lock" /> <span className="flex-1">{t("สิทธิ์ตามเมนู (ตำแหน่งไหนเข้าหน้าไหนได้)", "Permissions by menu (which role opens which page)")}</span>
            <Icon value="i:chevron-down" className={perm ? "rotate-180" : ""} />
          </button>
          {perm && <div className="mt-2 max-h-[60vh] overflow-auto rounded-lg border border-slate-200 p-2"><PermMatrix appKey={app.key} /></div>}
          {perm && <p className="mt-1 text-[11px] text-slate-500">{t("ตารางนี้บันทึกเองทันที ไม่รวมในร่าง", "This table saves by itself, not part of the draft")}</p>}
        </div>
      )}

      <div className={`flex flex-wrap items-center gap-2 ${sec}`}>
        {!isNew && (
          <>
            <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs text-slate-600" aria-label={t("ลิงก์แอป", "App link")} />
            <button type="button" onClick={() => void copy()} className={btn}><Icon value="i:copy" /> {t("คัดลอกลิงก์", "Copy link")}</button>
          </>
        )}
        {!isStaff && (
          <button type="button" onClick={onTrash} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-3 text-xs text-red-600 hover:bg-red-50">
            <Icon value="i:trash" /> {isNew ? t("ยกเลิกแอปนี้", "Discard this app") : t("ลบลงถังขยะ", "Move to trash")}
          </button>
        )}
      </div>
      {!isNew && !isStaff && <p className="text-[11px] text-slate-500">{t("ลบแล้วกู้คืนได้จากถังขยะ · เมนูไม่ถูกลบ", "Restore it from the trash any time · menus are kept")}</p>}

      <MenuPagePickerModal open={picker} onClose={() => setPicker(false)} existing={existing}
        title={t(`เพิ่มหน้าเข้าแอป “${app.label}”`, `Add pages to “${app.label}”`)}
        onPick={(p) => { onAddPages([p]); setPicker(false); }}
        onPickMany={(ps) => { onAddPages(ps); setPicker(false); }} />
      {access && !isNew && (
        <AppAccessModal app={{ id: app.id, key: app.key, label: app.label, icon: app.icon, icon_url: app.icon_url ?? null, permission_key: app.permission_key ?? null }}
          onClose={() => setAccess(false)} onChanged={(p) => onPermission(p.permission_key)} onFlash={(m) => toast.success(m)} />
      )}
    </div>
  );
}

/** + เพิ่มแอป — ลงร่าง (กดบันทึกถึงสร้างจริง) · รหัสแอปตั้งให้จากชื่อ แก้ได้ · ก๊อปเมนูจากแอปอื่นได้ */
export function CreateAppPanel({ state, onCreate, onCancel }: {
  state: MBState;
  /** คืนข้อความผิดพลาด (ถ้ามี) */
  onCreate: (v: { key: string; label: string; label_en: string | null; icon: string | null }, copyFrom: string | null) => string | undefined;
  onCancel: () => void;
}) {
  const t = useT();
  const [label, setLabel] = useState("");
  const [labelEn, setLabelEn] = useState("");
  const [icon, setIcon] = useState<string | null>("i:apps");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const autoKey = label.trim() || labelEn.trim() ? suggestAppKey(state, label, labelEn) : "";
  const finalKey = keyTouched ? key.trim().toLowerCase() : autoKey;
  const submit = () => {
    setErr(null);
    if (!label.trim()) { setErr(t("ใส่ชื่อแอปก่อน", "Enter an app name")); return; }
    if (!validAppKey(finalKey)) { setErr(t("รหัสแอปใช้ได้แค่ a-z 0-9 _ - และขึ้นต้นด้วยตัวอักษร", "App code: a-z 0-9 _ - only, starting with a letter")); return; }
    const e = onCreate({ key: finalKey, label: label.trim(), label_en: labelEn.trim() || null, icon }, copyFrom || null);
    if (e) setErr(e);
  };
  return (
    <div className="space-y-4">
      <div className="text-sm font-medium text-slate-800">{t("เพิ่มแอปใหม่", "New app")}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className={lbl} htmlFor="mb-new-label">{t("ชื่อแอป (ไทย)", "App name (Thai)")}</label>
          <input id="mb-new-label" autoFocus value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="ฝ่ายบัญชี" className={input} />
        </div>
        <div>
          <label className={lbl} htmlFor="mb-new-label-en">{t("ชื่อแอป (อังกฤษ)", "App name (English)")}</label>
          <input id="mb-new-label-en" value={labelEn} maxLength={40} onChange={(e) => setLabelEn(e.target.value)} placeholder="Accounting" className={input} />
        </div>
      </div>
      <div>
        <span className={lbl}>{t("ไอคอน + สี", "Icon + colour")}</span>
        <IconField value={icon} onChange={(v) => setIcon(v || null)} suggestFrom={labelEn || label} undo={false} />
      </div>
      <div>
        <label className={lbl} htmlFor="mb-new-copy">{t("เริ่มจาก", "Start from")}</label>
        <select id="mb-new-copy" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className={input}>
          <option value="">{t("แอปว่าง", "Empty app")}</option>
          {state.apps.map((a) => <option key={a.key} value={a.key}>{t(`ก๊อปเมนูจากแอป “${a.label}”`, `Copy menus from “${a.label_en || a.label}”`)}</option>)}
        </select>
        {copyFrom && <p className="mt-1 text-[11px] text-slate-500">{t("เมนูเดิมจะอยู่ทั้งสองแอป (หมวดและลำดับเหมือนกัน) · เอาออกทีหลังได้", "Menus will be in both apps (same sections and order) · remove any later")}</p>}
      </div>
      <div>
        <label className={lbl} htmlFor="mb-new-key">{t("รหัสแอป (ใช้ในลิงก์ /app/…)", "App code (used in /app/… links)")}</label>
        <input id="mb-new-key" value={keyTouched ? key : autoKey} maxLength={31} onChange={(e) => { setKeyTouched(true); setKey(e.target.value); }} placeholder="accounting" className={`${input} font-mono`} />
        <p className="mt-1 text-[11px] text-slate-500">{t("ตั้งให้อัตโนมัติจากชื่อ แก้ได้ · บันทึกแล้วเปลี่ยนไม่ได้", "Filled from the name, editable · can't change after saving")}</p>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={submit} className="h-9 rounded-lg bg-violet-600 px-4 text-sm text-white hover:bg-violet-700">{t("เพิ่มลงร่าง", "Add to draft")}</button>
      </div>
    </div>
  );
}

function Head({ icon, title, sub }: { icon: string | null; title: string; sub: string }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-lg text-violet-700"><Icon value={icon || "i:category"} /></span>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-slate-800">{title || t("(ไม่มีชื่อ)", "(no name)")}</div>
        <div className="truncate text-[11px] text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
