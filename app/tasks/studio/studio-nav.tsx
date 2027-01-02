"use client";

/**
 * 🎨 หัวหน้า + แถบเมนูของ Creative Studio — ใช้ร่วมทุกหน้าใน /tasks/studio (เจ้าของเลือกแบบ A + ข้อ 1–3 · 2027-01-02)
 *   แถบ: เทมเพลต · ภาพขยับ · ตัวหนังสือ · Element · ธีม · งานที่ส่งไป — เทมเพลตเป็นหน้าแรก
 *   เมนู ⋯ : โปรเจกต์แบนเนอร์เดิม · ขนาดแพลตฟอร์ม · คลังฟอนต์ · ชุดทดสอบเอฟเฟกต์ · ถังขยะของหน้านั้น
 *   หน้าที่สลับแท็บในตัวเอง (เทมเพลต/ภาพขยับ/งานที่ส่ง) ส่ง onPick คืน true = จัดการเองแล้ว งานที่ทำค้างไม่หาย
 */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { DarkToggle } from "@/components/erp-theme/dark-toggle";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Popover } from "@/components/popover";
import { ScrollTabs } from "@/components/scroll-tabs";
import { STUDIO_MANAGE } from "@/lib/creative-studio";

export type StudioTab = "templates" | "motion" | "lettering" | "elements" | "themes" | "jobs";
export const STUDIO_TAB_HREF: Record<StudioTab, string> = {
  templates: "/tasks/studio", motion: "/tasks/studio?tab=motion", lettering: "/tasks/studio/lettering", elements: "/tasks/studio/elements", themes: "/tasks/studio/themes", jobs: "/tasks/studio?tab=jobs",
};
const ITEM = "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50";

export function StudioNav({ active, hint, onPick, trash = false, onTrash }: {
  active: StudioTab | "projects" | null; hint?: string; onPick?: (tab: StudioTab) => boolean; trash?: boolean; onTrash?: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const { can } = useAuth();
  // เตรียมหน้าของแท็บอื่นไว้ตอนเครื่องว่าง → กดสลับแท็บแล้วขึ้นทันที
  useEffect(() => {
    const id = setTimeout(() => { for (const h of new Set(Object.values(STUDIO_TAB_HREF).map((x) => x.split("?")[0]))) if (h !== window.location.pathname) router.prefetch(h); }, 2500);
    return () => clearTimeout(id);
  }, [router]);
  const links = [
    { href: "/tasks/studio?view=projects", icon: "folder", label: t("โปรเจกต์แบนเนอร์เดิม", "Older banner projects") },
    ...(can(STUDIO_MANAGE) ? [{ href: "/tasks/studio?view=projects&sizes=1", icon: "settings", label: t("ขนาดแพลตฟอร์ม", "Platform sizes") }] : []),
    { href: "/tasks/studio/fonts", icon: "typography", label: t("คลังฟอนต์", "Font library") },
    { href: "/tasks/studio/effects", icon: "sparkles", label: t("ชุดทดสอบเอฟเฟกต์", "Effect tests") },
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-slate-800">Creative Studio{trash && <span className="font-normal text-slate-500"> · {t("ถังขยะ", "Trash")}</span>}</h1>
          {hint && <p className="hidden text-[13px] text-slate-500 sm:block">{hint}</p>}
        </div>
        {trash && onTrash && <button type="button" onClick={onTrash} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"><Icon name="arrow-left" /> {t("ออกจากถังขยะ", "Leave trash")}</button>}
        <DarkToggle className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50" />
        <Popover align="right" panelClassName="w-60 p-1"
          trigger={(toggle, open) => (
            <button type="button" onClick={toggle} aria-expanded={open} title={t("เมนูเพิ่มเติม", "More")} aria-label={t("เมนูเพิ่มเติม", "More")}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"><Icon value="i:dots-vertical" /></button>
          )}>
          {(close) => (
            <div>
              {links.map((l) => <button key={l.href} type="button" className={ITEM} onClick={() => { close(); router.push(l.href); }}><Icon name={l.icon} /> {l.label}</button>)}
              {onTrash && !trash && <button type="button" className={`${ITEM} border-t border-slate-100`} onClick={() => { close(); onTrash(); }}><Icon name="trash" /> {t("ถังขยะ", "Trash")}</button>}
            </div>
          )}
        </Popover>
      </div>
      <ScrollTabs activeKey={active} ariaLabel="Creative Studio" onChange={(k) => { if (k === "projects") return; const x = k as StudioTab; if (!onPick?.(x)) router.push(STUDIO_TAB_HREF[x]); }}
        items={[
          { key: "templates", label: t("เทมเพลต", "Templates"), icon: "image" }, { key: "motion", label: t("ภาพขยับ", "Motion"), icon: "i:player-play" },
          { key: "lettering", label: t("ตัวหนังสือ", "Lettering"), icon: "typography" }, { key: "elements", label: t("ชิ้นส่วน (Element)", "Elements"), icon: "i:puzzle" }, { key: "themes", label: t("ธีม", "Themes"), icon: "palette" },
          { key: "jobs", label: t("งานที่ส่งไป", "Sent jobs"), icon: "i:send" },
          // โผล่เฉพาะตอนเปิดโปรเจกต์เดิมจากเมนู ⋯ (ไม่งั้นแถบจะไฮไลต์แท็บแรกให้เอง)
          { key: "projects", label: t("โปรเจกต์เดิม", "Older projects"), icon: "folder", hidden: active !== "projects" },
        ]} />
    </div>
  );
}
