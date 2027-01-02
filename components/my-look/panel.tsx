"use client";
/**
 * 🎨 แผง "หน้าตาของฉัน" (ธีมกลาง เฟส 5 · เจ้าของเลือกแบบ A 2026-12-16) — docs/my-look.md
 *   PC = ลิ้นชักขวา (Drawer กลาง) · มือถือ = แผ่นล่าง (BottomSheet กลาง) · เปลี่ยนแล้วมีผลทันที บันทึกเอง (ตามไปทุกเครื่อง)
 *   แท็บ: ทุกแอป (ธีม · ขนาดตัวอักษร/ปุ่ม · แอนิเมชัน) · แอปนี้ (ส่วนที่แอปลงทะเบียน — แพ็คสินค้า) · อื่น ๆ (ตัวแต่งเดิมที่กระจายอยู่ · ข้อ 6)
 *   ค่าที่หัวหน้าล็อก = เห็นค่าแต่แก้ไม่ได้ · ทุกการเปลี่ยนมีปุ่มย้อนกลับในแจ้งผล · "คืนค่า" = กลับไปค่าทีม/ค่าเริ่ม
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Drawer, BottomSheet } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { useMediaQuery } from "@/lib/use-media-query";
import { getTheme, setTheme } from "@/lib/theme";
import { useActiveThemes } from "@/components/erp-theme/active-themes";
import {
  SIZE_MAX, SIZE_MIN, SIZE_STEP, isLocked, presetChoices, resetGlobal, sectionForPath, setAppTheme, setGlobal,
  themePickFor, type ThemeChoice,
} from "@/lib/my-look";
import { useMyLook, type MyLookTab } from "./store";
import { PackingLookSection } from "./sections/packing";
import { PandoraLookSection } from "./sections/pandora";
import { GraphiteLookSection } from "./sections/graphite";
import { LookChips, LookRow, useLookSave } from "./parts";

export function MyLookPanel({ open, onClose, tab, onTab, appKey }: { open: boolean; onClose: () => void; tab: MyLookTab; onTab: (t: MyLookTab) => void; appKey: string | null }) {
  const t = useT();
  const pathname = usePathname();
  const section = sectionForPath(pathname);
  const phone = useMediaQuery("(max-width: 767px)");
  const cur: MyLookTab = tab === "app" && !section ? "all" : tab;
  const tabs = [
    { key: "all", label: t("ทุกแอป", "All apps"), icon: "i:apps" },
    { key: "app", label: section ? t(`แอปนี้: ${section.label}`, `This app: ${section.label_en}`) : t("แอปนี้", "This app"), icon: "i:layout-dashboard", hidden: !section },
    { key: "more", label: t("อื่น ๆ", "More"), icon: "i:dots-vertical" },
  ];
  const body = (
    <div className="grid gap-4 text-sm">
      {phone && (
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {tabs.filter((x) => !x.hidden).map((x) => (
            <button key={x.key} type="button" onClick={() => onTab(x.key as MyLookTab)} className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium ${cur === x.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>{x.label}</button>
          ))}
        </div>
      )}
      {cur === "all" && <AllAppsTab appKey={appKey} />}
      {cur === "app" && section?.id === "packing" && <PackingLookSection />}
      {cur === "app" && section?.id === "pandora" && <PandoraLookSection />}
      {cur === "app" && section?.id === "graphite" && <GraphiteLookSection />}
      {cur === "more" && <MoreTab onClose={onClose} />}
      <p className="text-xs text-slate-400">{t("เปลี่ยนแล้วมีผลทันที · บันทึกในบัญชี ตามไปทุกเครื่อง", "Changes apply right away · saved to your account on every device")}</p>
    </div>
  );
  if (phone) return <BottomSheet open={open} onClose={onClose} title={t("หน้าตาของฉัน", "My look")} backKey="my-look">{body}</BottomSheet>;
  return (
    <Drawer open={open} onClose={onClose} title={t("หน้าตาของฉัน", "My look")} description={t("แต่งหน้าตาให้ใช้งานสะดวกของตัวเอง", "Make the screens comfortable for you")} size="sm"
      tabs={tabs} activeTab={cur} onTabChange={(k) => onTab(k as MyLookTab)} expandable={false}>
      {body}
    </Drawer>
  );
}

function AllAppsTab({ appKey }: { appKey: string | null }) {
  const t = useT();
  const { lang } = useLang();
  const { me, team, global } = useMyLook();
  const save = useLookSave();
  const active = useActiveThemes();
  const choices: ThemeChoice[] = useMemo(() => [
    ...(active?.catalog ?? []).map((c) => ({ pick: `t:${c.id}`, name: c.name, name_en: c.name, swatch: active?.library?.[c.id]?.colors.primary ?? "#94a3b8", source: "library" as const })),
    ...presetChoices(),
  ], [active]);
  const perApp = !!appKey && !!me.apps[appKey]?.theme;
  const [scope, setScope] = useState<"all" | "app">(perApp ? "app" : "all");
  useEffect(() => { setScope(perApp ? "app" : "all"); }, [perApp]);
  const pick = themePickFor(me, team, appKey);
  const themeLocked = isLocked(team, "global.theme");
  const chooseTheme = (p: string) => {
    const next = scope === "app" && appKey ? setAppTheme(me, appKey, p || null) : setGlobal(me, "theme", p);
    save(next, t("เปลี่ยนธีมแล้ว", "Theme changed"));
  };
  const nameOf = (c: ThemeChoice) => (lang === "en" ? c.name_en : c.name);

  return (
    <div className="grid gap-4">
      <LookRow label={t("ธีม", "Theme")} locked={themeLocked}
        hint={t("เลือกจากคลังธีมกลาง หรือธีมสำเร็จรูป · \"ตามที่ตั้งไว้\" = ใช้ธีมของแอป/บริษัท", "From the central theme library or presets · \"Default\" = the app/company theme")}>
        {appKey && (
          <div className="mb-2 inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {([["all", t("ใช้ทุกแอป", "All apps")], ["app", t("เฉพาะแอปนี้", "This app only")]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setScope(k)} className={`rounded-md px-2.5 py-1 ${scope === k ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{l}</button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          <ThemeCard active={pick === ""} name={t("ตามที่ตั้งไว้", "Default")} swatch={null} onClick={() => chooseTheme("")} />
          {choices.map((c) => <ThemeCard key={c.pick} active={pick === c.pick} name={nameOf(c)} swatch={c.swatch} badge={c.source === "library" ? t("คลัง", "Library") : null} onClick={() => chooseTheme(c.pick)} />)}
        </div>
      </LookRow>
      <LookRow label={`${t("ขนาดตัวอักษร/ปุ่ม", "Text & button size")} · ${global.size}%`} locked={isLocked(team, "global.size")}
        hint={t("ขยายทั้งหน้า — เหมาะคนยืนไกลจอ", "Scales the whole screen — handy when standing away from it")}>
        <RangeInput value={global.size} min={SIZE_MIN} max={SIZE_MAX} step={SIZE_STEP} unit="%" defaultValue={100}
          onChange={(v) => save(setGlobal(me, "size", v), t(`ขนาด ${v}%`, `Size ${v}%`))} ariaLabel={t("ขนาดตัวอักษร", "Text size")} />
      </LookRow>
      <LookRow label={t("แอนิเมชันของธีม", "Theme animations")} locked={isLocked(team, "global.motion")}
        hint={t("ปิด = ไม่มีแสงวิ่ง/ภาพเคลื่อนไหว (ตามคน ทุกเครื่อง)", "Off = no moving effects (follows you on every device)")}>
        <LookChips value={global.motion} onChange={(v) => save(setGlobal(me, "motion", v), v === "off" ? t("ปิดแอนิเมชันแล้ว", "Animations off") : t("เปิดแอนิเมชันแล้ว", "Animations on"))}
          options={[{ value: "on", label: t("เปิด", "On") }, { value: "off", label: t("ปิด", "Off") }]} />
      </LookRow>
      <div className="flex justify-end">
        <button type="button" onClick={() => save(resetGlobal(me), t("คืนค่าเริ่มต้นแล้ว", "Reset to default"))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-400">
          <Icon name="refresh" /> {team.locks.length || Object.keys(team.global).length ? t("กลับไปค่าของทีม", "Back to team default") : t("คืนค่าเริ่มต้น", "Reset to default")}
        </button>
      </div>
    </div>
  );
}

function ThemeCard({ active, name, swatch, badge, onClick }: { active: boolean; name: string; swatch: string | null; badge?: string | null; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs ${active ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-400"}`}>
      <span className="h-5 w-5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: swatch ?? "repeating-linear-gradient(45deg,#e2e8f0 0 4px,#fff 4px 8px)" }} />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {badge && <span className="shrink-0 rounded bg-sky-50 px-1 text-[10px] text-sky-700">{badge}</span>}
    </button>
  );
}

/** ข้อ 6: ตัวแต่งเดิมที่กระจายอยู่ (ข้อมูลเดิมไม่ย้าย ไม่หาย) */
function MoreTab({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [accent, setAccent] = useState<string | null>(null);
  useEffect(() => setAccent(getTheme()), []);
  const SW = ["#2563eb", "#0d9488", "#16a34a", "#ea580c", "#db2777", "#7c3aed", "#0f172a"];
  const links: { href: string; icon: string; title: string; hint: string }[] = [
    { href: "/apps", icon: "i:layout-grid", title: t("หน้าแรก (รวมแอป)", "Home (apps)"), hint: t("กด \"แต่งหน้าแรก\" — พื้นหลัง สี ฟอนต์ แอปโปรด", "Press \"Customize home\" — background, colours, fonts, favourites") },
    { href: "/tasks", icon: "i:layout-dashboard", title: t("ภาพรวมงาน", "Tasks overview"), hint: t("กด \"แต่งหน้า\" — ธีมของฉัน การ์ด กระดาน", "Press \"Customize\" — my themes, cards, board") },
    { href: "/master/partners", icon: "i:chart-bar", title: t("การ์ดตัวเลขสรุป", "Summary cards"), hint: t("กด \"แต่งการ์ด\" บนหน้าที่มีการ์ด — สี พื้นหลัง การ์ดที่โชว์", "Press \"Customize cards\" on pages with cards — colours, background, which cards") },
  ];
  return (
    <div className="grid gap-4">
      <LookRow label={t("สีเน้นส่วนตัว (แบบเดิม)", "Personal accent colour (legacy)")} hint={t("ย้ายมาจากเมนูบัญชี — ใช้กับบางจุดที่ยังไม่ใช้ธีมกลาง", "Moved from the account menu — used by a few spots not on the central theme yet")}>
        <div className="flex flex-wrap items-center gap-1.5">
          {SW.map((c) => <button key={c} type="button" onClick={() => { setTheme(c); setAccent(c); }} aria-label={c} style={{ background: c }} className={`h-6 w-6 rounded-full border-2 ${accent === c ? "border-slate-700" : "border-white shadow-sm"}`} />)}
          <button type="button" onClick={() => { setTheme(null); setAccent(null); }} className="ml-1 text-[11px] text-slate-500 underline">{t("รีเซ็ต", "Reset")}</button>
        </div>
      </LookRow>
      <section>
        <p className="mb-1.5 text-sm font-medium text-slate-800">{t("หน้าอื่นที่แต่งเองได้", "Other screens you can customize")}</p>
        <ul className="grid gap-1.5">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} onClick={onClose} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 hover:border-slate-400">
                <Icon value={l.icon} className="mt-0.5 text-slate-500" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-800">{l.title}</span><span className="block text-xs text-slate-500">{l.hint}</span></span>
                <Icon value="i:external-link" className="text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

