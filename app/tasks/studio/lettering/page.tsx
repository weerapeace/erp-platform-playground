"use client";

/**
 * 🔤 ตัวหนังสือแต่งแบนเนอร์ — /tasks/studio/lettering (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-01)
 *   พิมพ์คำเอง = เปลี่ยนคำ/สไตล์/สีได้เสมอ เก็บชุดไว้แก้/ลบ/กู้คืน · คลังคำเด่น = สร้างพร้อมป์ไปวาดใน ChatGPT / Gemini แล้ววางรูปกลับ → คนตรวจคำสะกดก่อนทีมเห็น
 *   ตัวหนังสือขยับ = ท่าขยับ 4 แบบ + รูปแบนเนอร์ + เพลง → คลิป 4 วินาที (move-tab.tsx)
 *   ใช้ต่อ: โหลด PNG พื้นใส หรือใส่แทนหัวเรื่องในเทมเพลต Photoshop (/tasks/studio/ps-templates?lettering=<id>)
 *   กติกา lib/studio-lettering.ts · ตัววาด lettering-render.ts · API /api/studio/letterings · คู่มือ docs/studio-lettering.md
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";
import { LoadingState } from "@/components/state-views";
import { HeroTab } from "./hero-tab";
import type { MoveArt } from "./move-tab";
import { TypeTab } from "./type-tab";
import { useLetterings } from "./use-letterings";

const MoveTab = dynamic(() => import("./move-tab").then((m) => m.MoveTab), { ssr: false, loading: () => <LoadingState rows={5} /> });
const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50";

function LetteringPage() {
  const t = useT();
  const [tab, setTab] = useState<"type" | "hero" | "move">("type");
  const [moving, setMoving] = useState<MoveArt | null>(null), [seen, setSeen] = useState(false);
  const go = (k: "type" | "hero" | "move") => { setTab(k); if (k === "move") setSeen(true); };
  const [trash, setTrash] = useState(false);
  const api = useLetterings(trash);
  const wait = trash ? 0 : api.rows.filter((x) => x.kind === "ai" && !x.checked_at).length;
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/tasks/studio" className={BTN}><Icon name="arrow-left" /> Creative Studio</Link>
        <div className="min-w-0 flex-1"><h1 className="text-lg font-semibold text-slate-800">{t("ตัวหนังสือแต่งแบนเนอร์", "Banner lettering")}</h1>
          <p className="text-[13px] text-slate-500">{t("พิมพ์คำ เลือกสไตล์ แล้วใส่ลงเทมเพลต Photoshop หรือโหลดเป็น PNG พื้นใส", "Type the words, pick a style, then place it in a Photoshop template or download a transparent PNG")}</p></div>
        {api.can.edit && <button type="button" className={BTN} aria-pressed={trash} onClick={() => setTrash((v) => !v)}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>}
      </div>
      <ScrollTabs activeKey={tab} onChange={(k) => go(k as "type" | "hero" | "move")} items={[{ key: "type", label: t("พิมพ์คำเอง", "Type your own") }, { key: "hero", label: `${t("คลังคำเด่น", "Hero words")}${wait ? ` (${wait})` : ""}` }, { key: "move", label: t("ตัวหนังสือขยับ", "Animated") }]} />
      {/* ซ่อนแทนถอด — คำที่พิมพ์ค้างไม่หายตอนสลับแท็บ */}
      <div className={tab === "type" ? "" : "hidden"}><TypeTab api={api} trash={trash} onMove={(art, name, back) => { setMoving({ art, name, back }); go("move"); }} /></div>
      <div className={tab === "hero" ? "" : "hidden"}><HeroTab api={api} trash={trash} /></div>
      {seen && <div className={tab === "move" ? "" : "hidden"}><MoveTab value={moving} onValue={setMoving} active={tab === "move"} canEdit={api.can.edit} onType={() => { setTrash(false); go("type"); }} /></div>}
    </div>
  );
}

export default function Page() {
  return <StandaloneShell title="Creative Studio" icon="i:palette" accent="violet"><LetteringPage /></StandaloneShell>;
}
