"use client";

/**
 * /fabric-calc — คำนวณผ้า (App "งานอื่นๆ") · ไม่บันทึก
 *   แท็บ 1 "คิดผ้าก่อนซื้อ" (เพิ่ม 2026-11-13) — วางชิ้นบนผ้าจริง + หักริม/เผื่อ/ปัดม้วน/ราคา/สต็อก/เทียบหน้ากว้าง → ตะกร้าขอซื้อ (buy-calc.tsx)
 *   แท็บ 3 "แพตเทิร์น → สูตร BOM" (2026-12-07) — ไฟล์ CLO3D/AI/PDF/DXF หรือรูปถ่ายแบบกระดาษ → ตรวจชิ้น → จัดวางผ้า → ส่งเข้าคิวขอแก้สูตร (pattern-bom.tsx)
 *   แท็บ 2 "สูตร BOM (แบบเดิม)" — เครื่องคิดเลขเดิม ใช้สูตรเดียวกับ BOM (พื้นที่ ÷ หน้ากว้าง ฯลฯ) ใช้กับวัตถุดิบทุกชนิด (classic-calc.tsx)
 * ต่างจาก /master/fabric-plan: หน้านั้นวางแผนตัดจากใบสั่งผลิตที่มีอยู่แล้ว · หน้านี้คิดก่อนมีใบสั่งผลิต/ก่อนซื้อผ้า
 */
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { FabricBuyCalc } from "./buy-calc";
import { ClassicFabricCalc } from "./classic-calc";
import { QuickFabricCalc, QUICK_HANDOFF_KEY, type QuickSend } from "./quick-calc";

// แท็บแพตเทิร์น → สูตร BOM (หนัก: ตัวอ่านไฟล์/ตัววาด/ตัวจัดวาง) — โหลดเมื่อเปิดแท็บ
const PatternBomTab = dynamic(() => import("./pattern-bom").then((m) => m.PatternBomTab), { ssr: false });

type Tab = "buy" | "classic" | "pattern";
const TAB_KEY = "fabric-calc.tab";
const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: "buy", label: "คิดผ้าก่อนซื้อ", hint: "วางชิ้นบนผ้าจริง · ต้องซื้อกี่หลา/ม้วน · งบ · เทียบสต็อก" },
  { key: "classic", label: "สูตร BOM (แบบเดิม)", hint: "คิดเร็วด้วยสูตรเดียวกับ BOM · ใช้กับวัตถุดิบทุกชนิด" },
  { key: "pattern", label: "แพตเทิร์น → สูตร BOM", hint: "ไฟล์แพตเทิร์น/รูปถ่ายแบบกระดาษ → ชิ้นขนาดจริง → จัดวางผ้า → ร่างสูตรเข้าคิวอนุมัติ" },
];

export default function FabricCalcPage() {
  const [tab, setTab] = useState<Tab>("buy");
  useEffect(() => {
    try { const t = localStorage.getItem(TAB_KEY); if (t === "classic" || t === "buy" || t === "pattern") setTab(t); } catch { /* ignore */ }
  }, []);
  const choose = (t: Tab) => { setTab(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* ignore */ } };
  const cur = TABS.find((t) => t.key === tab)!;
  // แท็บสูตร BOM: คิดเร็วยังลอยอยู่ → "ส่งเข้าคิดละเอียด" ฝากค่าไว้แล้วสลับไปแท็บคิดผ้าก่อนซื้อ (หน้านั้นหยิบไปใช้ตอนเปิด)
  const quickToBuy = (q: QuickSend) => { try { sessionStorage.setItem(QUICK_HANDOFF_KEY, JSON.stringify(q)); } catch { /* ไม่ได้ก็แค่ไม่ยกค่า */ } choose("buy"); };

  return (
    <PlaygroundShell>
      <div className="min-h-full bg-gradient-to-b from-indigo-50 to-slate-50">
        <div className="mx-auto max-w-[1840px] p-3 sm:p-4 lg:px-6">
          <h1 className="mb-1 flex items-center gap-2 text-2xl font-bold text-indigo-700"><Icon name="calc" /> คำนวณผ้า</h1>
          <p className="mb-3 text-sm text-indigo-400">{cur.hint}{tab === "pattern" ? "" : " — ไม่บันทึก"}</p>
          <ScrollTabs activeKey={tab} className="mb-4 border-b border-indigo-100">
            {TABS.map((t) => (
              <button key={t.key} type="button" data-tab-key={t.key} onClick={() => choose(t.key)}
                className={`-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium ${tab === t.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
                {t.label}
              </button>
            ))}
          </ScrollTabs>
          {tab === "buy" ? <FabricBuyCalc /> : tab === "pattern" ? <PatternBomTab /> : <div className="max-w-5xl"><ClassicFabricCalc /><QuickFabricCalc onSend={quickToBuy} /></div>}
        </div>
      </div>
    </PlaygroundShell>
  );
}
