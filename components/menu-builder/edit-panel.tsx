"use client";
/**
 * แผงแก้ของหน้าจัดเมนูแบบลากวาง — แก้ทุกอย่างของเมนู/แอปในที่เดียว (ทุกการแก้ลงร่าง กดบันทึกทีเดียว)
 *   เมนู: ชื่อไทย/อังกฤษ · ไอคอน (IconField) · อยู่ในแอปไหน (หลายแอปได้) · หมวด/ที่อยู่/อยู่ใต้เมนู (ในแอปที่เลือก) · ใครเห็น (WhoEditor ตัวเดิม) · เอาออก/ทิ้ง
 *   แอป (เจ้าของเลือก 2026-12-10 · รวมตั้งค่าแอปมาไว้ที่นี่ที่เดียว · รอบ 2 แบบกระชับ: หัวแผงแก้ชื่อได้เลย + แท็บ ทั่วไป/เมนู/สิทธิ์ + แถวเตี้ย):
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
import { ScrollTabs } from "@/components/scroll-tabs";
import { useRememberedTab } from "@/lib/use-remembered-tab";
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
const iconBtn = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100";
const rowInput = "h-8 w-full rounded-md border border-slate-200 px-2 text-sm";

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

export function AppEditPanel({ state, app, count, first, last, onPatch, onNudge, onTrash, onAddPages, onNewLink, onPermission, onOpenMenu, onMoveMenu }: {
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
  /** กดแถวเมนูในแท็บ "เมนู" → เปิดแผงแก้เมนูนั้น */
  onOpenMenu: (id: string) => void;
  /** ลากเรียงเมนูในแท็บ "เมนู" (วางก่อน beforeId · null = ท้ายหมวด) */
  onMoveMenu: (id: string, section: string, beforeId: string | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const isNew = app.id.startsWith(NEW_APP);
  const isStaff = app.kind === "staff";
  const [tab, setTab] = useRememberedTab<"general" | "menus" | "perms">("menu-builder-app-tab", ["general", "menus", "perms"], "general", { url: false });
  const [picker, setPicker] = useState(false);
  const [link, setLink] = useState<{ label: string; href: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [access, setAccess] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const tree = appTree(state, app.key);
  const homeOptions = tree.flatMap((s) => s.items.flatMap((i) => [i.menu, ...i.kids]));
  const existing = homeOptions.map((m) => m.href);
  const shareUrl = absoluteUrl(`/app/${app.key}`) ?? `/app/${app.key}`;
  const nm = (m: MBMenu) => t(m.label, m.label_en || m.label);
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
  const drop = (section: string, beforeId: string | null) => {
    if (drag && drag !== beforeId) onMoveMenu(drag, section, beforeId);
    setDrag(null); setOver(null);
  };
  const status = isNew ? t("ใหม่ · ยังไม่บันทึก", "New · not saved") : isStaff ? t("แอปพนักงาน", "Staff app") : app.is_active === false ? t("ซ่อนอยู่", "Hidden") : t("ใช้งาน", "Active");

  return (
    <div>
      {/* หัวแผง: ไอคอน · ชื่อ (กดแก้ได้ตรงนี้) · เปิดแอป · ลบ */}
      <div className="flex items-center gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-xl"><Icon value={app.icon || "i:apps"} /></span>
        <div className="min-w-0 flex-1">
          <label className="group flex items-center gap-1">
            <input value={app.label} maxLength={40} aria-label={t("ชื่อแอป (ไทย)", "App name (Thai)")} placeholder={t("ชื่อแอป", "App name")}
              onChange={(e) => onPatch({ label: e.target.value }, t("แก้ชื่อแอป", "Rename app"), true)}
              className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-[15px] font-medium text-slate-800 hover:border-slate-200 focus:border-violet-300 focus:outline-none" />
            <Icon value="i:pencil" className="shrink-0 text-xs text-slate-300 group-hover:text-slate-500" />
          </label>
          <div className="truncate px-1 text-[11px] text-slate-400">{count} {t("เมนู", "menus")} · {status}</div>
          {!app.label.trim() && <p className="px-1 text-xs text-red-600">{t("ใส่ชื่อแอปก่อน", "Enter an app name")}</p>}
        </div>
        {!isNew && <a href={`/app/${encodeURIComponent(app.key)}`} target="_blank" rel="noreferrer" aria-label={t("เปิดแอป", "Open app")} title={t("เปิดแอป", "Open app")} className={iconBtn}><Icon value="i:external-link" /></a>}
        {!isStaff && <button type="button" onClick={onTrash} aria-label={isNew ? t("ยกเลิกแอปนี้", "Discard this app") : t("ลบลงถังขยะ", "Move to trash")} title={isNew ? t("ยกเลิกแอปนี้", "Discard this app") : t("ลบลงถังขยะ (กู้คืนได้ · เมนูไม่ถูกลบ)", "Move to trash (restorable · menus kept)")} className={`${iconBtn} text-red-500 hover:bg-red-50`}><Icon value="i:trash" /></button>}
      </div>
      {isNew && <p className="mt-2 rounded-md bg-violet-50 px-2.5 py-1.5 text-[11px] text-violet-800">{t("แอปใหม่ในร่าง — กดบันทึกด้านบนแล้วถึงใช้งานได้ (รูปโฮม/สิทธิ์ ตั้งได้หลังบันทึก)", "New app in draft — save at the top to make it live (home image and access after saving)")}</p>}
      {isStaff && <p className="mt-2 rounded-md bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-800">{t("แอปพนักงาน — ร่าง/เผยแพร่ ใครเห็น และถังขยะ ตั้งที่ตัวช่วยสร้างแอปพนักงาน", "Staff app — draft/publish, audience and trash live in the staff app builder")}{" "}
        <a href={`/admin/app-manager?staff=${encodeURIComponent(app.id)}`} className="underline">{t("เปิด ↗", "Open ↗")}</a></p>}

      <ScrollTabs className="mt-3" ariaLabel={t("ตั้งค่าแอป", "App settings")} activeKey={tab} onChange={(k) => setTab(k as typeof tab)}
        items={[
          { key: "general", label: t("ทั่วไป", "General"), icon: "i:settings" },
          { key: "menus", label: t("เมนู", "Menus"), icon: "i:list", count },
          { key: "perms", label: t("สิทธิ์", "Access"), icon: "i:shield-lock", hidden: isStaff },
        ]} />

      <div className="mt-2">
        {tab === "general" && (
          <div>
            <Row label={t("ชื่ออังกฤษ", "English name")} htmlFor="mb-app-label-en">
              <input id="mb-app-label-en" value={app.label_en ?? ""} maxLength={40} placeholder={t("ว่าง = ใช้ชื่อไทย", "Empty = use Thai name")}
                onChange={(e) => onPatch({ label_en: e.target.value || null }, t("แก้ชื่ออังกฤษของแอป", "Rename app (English)"), true)} className={rowInput} />
            </Row>
            <Row label={t("ไอคอนบนแถบ", "Bar icon")}>
              <IconField value={app.icon} size="sm" onChange={(v) => onPatch({ icon: v || null }, t(`เปลี่ยนไอคอนแอป “${app.label}”`, `Change icon of “${app.label}”`))} suggestFrom={app.label} undo={false} />
            </Row>
            {!isNew && (
              <Row label={t("รูปโฮม", "Home image")} hint={t("ตอนติดตั้งแอปบนมือถือ · มีผลทันที", "Installed-app icon · applies now")}>
                <HomeIcon appKey={app.key} label="" note="" />
              </Row>
            )}
            <Row label={t("หน้าแรก", "Start page")} htmlFor="mb-app-home">
              <select id="mb-app-home" value={app.default_href ?? ""} onChange={(e) => onPatch({ default_href: e.target.value || null }, t(`ตั้งหน้าแรกของ “${app.label}”`, `Set start page of “${app.label}”`))} className={rowInput}>
                <option value="">{t("— เมนูแรกของแอป —", "— First menu of the app —")}</option>
                {homeOptions.map((m) => <option key={m.id} value={m.href}>{nm(m)}</option>)}
                {app.default_href && !homeOptions.some((m) => m.href === app.default_href) && <option value={app.default_href}>{app.default_href} ({t("ไม่อยู่ในแอปนี้แล้ว", "no longer in this app")})</option>}
              </select>
            </Row>
            {!isStaff && (
              <Row label={t("แสดงบนแถบ", "Show on bar")}>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input type="checkbox" role="switch" className="peer sr-only" checked={app.is_active !== false}
                    onChange={(e) => onPatch({ is_active: e.target.checked }, e.target.checked ? t(`เปิดใช้แอป “${app.label}”`, `Show app “${app.label}”`) : t(`ซ่อนแอป “${app.label}”`, `Hide app “${app.label}”`))} />
                  <span className="relative h-5 w-9 rounded-full bg-slate-300 transition after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition peer-checked:bg-violet-600 peer-checked:after:translate-x-4" />
                  <span className="text-xs text-slate-500">{app.is_active !== false ? t("ใช้งาน", "Active") : t("ซ่อน — ไม่ขึ้นบนแถบ", "Hidden — not on the bar")}</span>
                </label>
              </Row>
            )}
            <Row label={t("ลำดับ", "Order")}>
              <div className="flex items-center gap-1">
                <button type="button" disabled={first} onClick={() => onNudge(-1)} aria-label={t("เลื่อนขึ้น", "Move up")} className={`${iconBtn} disabled:opacity-40`}><Icon value="i:chevron-up" /></button>
                <button type="button" disabled={last} onClick={() => onNudge(1)} aria-label={t("เลื่อนลง", "Move down")} className={`${iconBtn} disabled:opacity-40`}><Icon value="i:chevron-down" /></button>
                <span className="text-[11px] text-slate-400">{t("หรือลากในต้นไม้", "or drag in the tree")}</span>
              </div>
            </Row>
            {!isNew && (
              <Row label={t("ลิงก์แอป", "App link")} last>
                <div className="flex min-w-0 items-center gap-1">
                  <input readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} aria-label={t("ลิงก์แอป", "App link")} className="h-8 min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-1 font-mono text-xs text-slate-500 hover:border-slate-200" />
                  <button type="button" onClick={() => void copy()} aria-label={t("คัดลอกลิงก์", "Copy link")} title={t("คัดลอกลิงก์", "Copy link")} className={iconBtn}><Icon value="i:copy" /></button>
                </div>
              </Row>
            )}
          </div>
        )}

        {tab === "menus" && (
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <span className="mr-auto text-[11px] text-slate-400">{t("ลากหูจับเพื่อเรียง · กดแถวเพื่อแก้เมนู", "Drag the handle to reorder · click a row to edit")}</span>
              <button type="button" onClick={() => setPicker(true)} className={btn}><Icon value="i:plus" /> {t("เพิ่มหน้า", "Add page")}</button>
              <button type="button" onClick={() => setLink(link ? null : { label: "", href: "" })} aria-pressed={!!link} className={btn}><Icon value="i:link" /> {t("ลิงก์ใหม่", "New link")}</button>
            </div>
            {link && (
              <div className="mb-2 grid gap-1.5 rounded-lg border border-slate-200 bg-slate-50/60 p-2 sm:grid-cols-[1fr_1fr_auto]">
                <input autoFocus value={link.label} maxLength={60} onChange={(e) => setLink({ ...link, label: e.target.value })} placeholder={t("ชื่อเมนู", "Menu name")} className={rowInput} aria-label={t("ชื่อเมนู", "Menu name")} />
                <input value={link.href} onChange={(e) => setLink({ ...link, href: e.target.value })} placeholder="/tasks/new-page" className={rowInput} aria-label={t("ลิงก์", "Link")}
                  onKeyDown={(e) => { if (e.key === "Enter") void addLink(); }} />
                <button type="button" disabled={linkBusy} onClick={() => void addLink()} className="h-8 rounded-md bg-violet-600 px-3 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{linkBusy ? t("กำลังเพิ่ม…", "Adding…") : t("เพิ่ม", "Add")}</button>
              </div>
            )}
            {!tree.some((s) => s.items.length) && <div className="py-8 text-center text-xs text-slate-400">{t("ยังไม่มีเมนูในแอปนี้ — กด “เพิ่มหน้า”", "No menus in this app yet — click “Add page”")}</div>}
            {tree.map((s) => (
              <div key={s.name} className="mb-1">
                <div className={`mt-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-400 ${over === `end:${s.name}` ? "bg-violet-50 text-violet-700" : ""}`}
                  onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(`end:${s.name}`); } }} onDrop={(e) => { e.preventDefault(); drop(s.name, s.items[0]?.menu.id ?? null); }}>{s.name}</div>
                {s.items.map((it) => (
                  <div key={it.menu.id}>
                    <div draggable onDragStart={(e) => { setDrag(it.menu.id); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { setDrag(null); setOver(null); }}
                      onDragOver={(e) => { if (drag && drag !== it.menu.id) { e.preventDefault(); setOver(it.menu.id); } }}
                      onDrop={(e) => { e.preventDefault(); drop(s.name, it.menu.id); }}
                      className={`group flex h-8 items-center gap-1.5 rounded-md px-1 text-sm ${drag === it.menu.id ? "opacity-40" : ""} ${over === it.menu.id ? "shadow-[inset_0_2px_0_0_#7c3aed]" : ""} hover:bg-slate-50`}>
                      <Icon value="i:grip-vertical" className="shrink-0 cursor-grab text-slate-300 group-hover:text-slate-500" />
                      <button type="button" onClick={() => onOpenMenu(it.menu.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                        <Icon value={it.menu.icon || "i:file"} className="shrink-0 text-slate-500" />
                        <span className={`truncate ${menuPlace(it.menu, app.key) === "hidden" ? "text-slate-400 line-through" : "text-slate-700"}`}>{nm(it.menu)}</span>
                        <MenuPills menu={it.menu} app={app.key} />
                        <Icon value="i:chevron-right" className="ml-auto shrink-0 text-slate-300 group-hover:text-slate-500" />
                      </button>
                    </div>
                    {it.kids.map((k) => (
                      <button key={k.id} type="button" onClick={() => onOpenMenu(k.id)} className="group flex h-7 w-full items-center gap-1.5 rounded-md pl-7 pr-1 text-left text-[13px] hover:bg-slate-50">
                        <Icon value="i:chevron-right" className="shrink-0 text-slate-300" />
                        <span className="truncate text-slate-600">{nm(k)}</span>
                        <MenuPills menu={k} app={app.key} />
                        <Icon value="i:chevron-right" className="ml-auto shrink-0 text-slate-300 group-hover:text-slate-500" />
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {tab === "perms" && !isStaff && (
          <div>
            <Row label={t("ใครเข้าแอปได้", "Who can open")} hint={t("มีผลทันที ไม่รอปุ่มบันทึก", "Applies right away, not part of the draft")}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-xs ${app.permission_key ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
                  <Icon value={app.permission_key ? "i:lock" : "i:world"} /> {app.permission_key ? t("เฉพาะคนที่มีสิทธิ์", "Permitted people only") : t("ทุกคน", "Everyone")}
                </span>
                <button type="button" disabled={isNew} onClick={() => setAccess(true)} className={`${btn} disabled:opacity-40`} title={isNew ? t("บันทึกแอปก่อน", "Save the app first") : undefined}>{t("ตั้งสิทธิ์", "Set access")}</button>
              </div>
            </Row>
            {isNew
              ? <p className="py-6 text-center text-xs text-slate-400">{t("บันทึกแอปก่อน แล้วค่อยตั้งสิทธิ์ตามเมนู", "Save the app first, then set per-menu access")}</p>
              : (
                <div className="mt-2">
                  <div className="mb-1 text-[11px] font-medium text-slate-500">{t("สิทธิ์ตามเมนู — ตำแหน่งไหนเข้าหน้าไหนได้ (บันทึกเองทันที)", "Access by menu — which role opens which page (saves by itself)")}</div>
                  <div className="max-h-[60vh] overflow-auto rounded-lg border border-slate-200 p-2"><PermMatrix appKey={app.key} /></div>
                </div>
              )}
          </div>
        )}
      </div>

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

/** แถวตั้งค่าแบบกระชับ: ชื่อซ้าย · ช่องขวา */
function Row({ label, hint, htmlFor, last, children }: { label: string; hint?: string; htmlFor?: string; last?: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid min-h-[42px] grid-cols-[96px_minmax(0,1fr)] items-center gap-3 py-1 sm:grid-cols-[120px_minmax(0,1fr)] ${last ? "" : "border-b border-slate-100"}`}>
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block text-xs text-slate-500">{label}</label>
        {hint && <div className="text-[10px] leading-tight text-slate-400">{hint}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** ป้ายเล็กท้ายแถวเมนู: อยู่หลายแอป · ในปุ่มเพิ่มเติม · จำกัดคนเห็น */
function MenuPills({ menu, app }: { menu: MBMenu; app: string }) {
  const t = useT();
  const place = menuPlace(menu, app);
  return (
    <>
      {menu.app_keys.length > 1 && <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">{t(`${menu.app_keys.length} แอป`, `${menu.app_keys.length} apps`)}</span>}
      {place === "more" && <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">{t("เพิ่มเติม", "More")}</span>}
      {menu.audience ? <span className="shrink-0 rounded-full bg-amber-50 px-1.5 text-[10px] text-amber-700">{t("จำกัดคนเห็น", "Limited")}</span> : null}
    </>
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
