"use client";

/**
 * คลังชิ้นส่วนตัวละครจิบิ — ทุกคนส่งชิ้นใหม่ได้ · แอดมิน (avatar.parts.manage) อนุมัติ/แก้/ลบ/เรียงลำดับ + ตั้งชุดตามแผนก
 * แท็บ: ส่งชิ้นส่วน · คลังชิ้นส่วน (ทุกคนดูได้) · ชุดตามแผนก · ชุดเทศกาล (แอดมิน)
 * ใช้ของกลาง components/avatar-maker (AvatarPartsLibrary · AvatarDeptLooks · AvatarSeasons ชุดเทศกาล)
 */
import { useState } from "react";
import { LoadingState } from "@/components/state-views";
import { PlaygroundShell } from "@/components/playground-shell";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { AvatarPartsLibrary } from "@/components/avatar-maker/parts-library";
import { AvatarDeptLooks } from "@/components/avatar-maker/dept-looks";
import { AvatarSeasons } from "@/components/avatar-maker/seasons";
import { useAvatarParts } from "@/components/avatar-maker/use-parts";

function Body() {
  const t = useT();
  const { canManage, extra } = useAvatarParts();
  const [tab, setTab] = useState<"parts" | "library" | "dept" | "season">("parts");
  return (
    <>
      <div className="mb-4">
        <ScrollTabs ariaLabel={t("เมนูคลังชิ้นส่วน", "Parts library sections")} activeKey={tab} onChange={(k) => setTab(k as "parts" | "library" | "dept" | "season")}
          items={[{ key: "parts", label: t("ส่งชิ้นส่วน", "Submit parts") }, { key: "library", label: canManage ? t("คลังชิ้นส่วน / อนุมัติ", "Parts library / approve") : t("คลังชิ้นส่วน", "Parts library") }, ...(canManage ? [{ key: "dept", label: t("ชุดตามแผนก", "Department outfits") }, { key: "season", label: t("ชุดเทศกาล", "Festive outfits") }] : [])]} />
      </div>
      {tab === "dept" && canManage ? <AvatarDeptLooks extra={extra} /> : tab === "season" && canManage ? <AvatarSeasons extra={extra} /> : null}
      <div hidden={tab !== "parts" && tab !== "library"}><AvatarPartsLibrary view={tab === "library" ? "library" : "create"} /></div>
    </>
  );
}

export default function AvatarPartsPage() {
  const { ready } = useAuth();
  const t = useT();
  if (!ready) return <PlaygroundShell><LoadingState /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold text-slate-800">{t("คลังชิ้นส่วนตัวละคร", "Character parts library")}</h1>
        <p className="mb-5 mt-0.5 text-sm text-slate-500">{t("ส่งทรงผม ชุด ตา หมวก ฯลฯ ที่ให้ ChatGPT วาด · แอดมินอนุมัติแล้วทุกคนเลือกใช้ได้", "Send hairstyles, outfits, eyes, hats and more drawn by ChatGPT. Once an admin approves, everyone can use them.")}</p>
        <Body />
      </div>
    </PlaygroundShell>
  );
}
