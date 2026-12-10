"use client";

/**
 * /admin/mcp — ตั้งค่าเชื่อมต่อ AI (MCP) สำหรับแอดมิน (เจ้าของเลือก 2026-12-10 · widget ข้อ 1)
 *   รวมของเดิมที่เคยอยู่ท้ายหน้า /account/ai-connect มาเป็นแท็บ:
 *     ภาพรวม · แอป AI · ใครทำได้แค่ไหน · เครื่องมือ (ปิดรายตัว) · งานที่ AI ทำ · การเชื่อมต่อ · ประวัติการเรียก
 *   แท็บ ภาพรวม/แอป AI/ใครทำได้แค่ไหน/การเชื่อมต่อ = ของกลาง <AiConnectAdminPanel section> ตัวเดียว (ค้างไว้ตัวเดียว → สลับแท็บแล้วค่าที่ยังไม่บันทึกไม่หาย)
 *   งานที่ AI ทำ = <AiConnectJobsPanel> (ตัวเดียวกับแท็บในหน้าส่วนตัว)
 *   สิทธิ์: ai_connect.manage (API /api/ai-connect/settings บังคับเองที่เซิร์ฟเวอร์) · เอกสาร docs/ai-connect.md
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { ScrollTabs, type TabItem } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { useRememberedTab } from "@/lib/use-remembered-tab";
import type { AiConnectAdminSection } from "@/components/ai-connect/admin-panel";

const AdminPanel = dynamic(() => import("@/components/ai-connect/admin-panel").then((m) => m.AiConnectAdminPanel), { ssr: false, loading: () => <LoadingState rows={5} /> });
const ToolsPanel = dynamic(() => import("@/components/ai-connect/tools-panel").then((m) => m.AiConnectToolsPanel), { ssr: false, loading: () => <LoadingState rows={6} /> });
const CallLogPanel = dynamic(() => import("@/components/ai-connect/call-log-panel").then((m) => m.AiConnectCallLogPanel), { ssr: false, loading: () => <LoadingState rows={6} /> });
const JobsPanel = dynamic(() => import("@/components/ai-connect/jobs-panel").then((m) => m.AiConnectJobsPanel), { ssr: false, loading: () => <LoadingState rows={6} /> });

const TABS = ["overview", "apps", "who", "tools", "jobs", "tokens", "log"] as const;
type Tab = (typeof TABS)[number];
const ITEMS: TabItem[] = [
  { key: "overview", label: "ภาพรวม", icon: "i:chart-bar" },
  { key: "apps", label: "แอป AI", icon: "i:plug" },
  { key: "who", label: "ใครทำได้แค่ไหน", icon: "i:users" },
  { key: "tools", label: "เครื่องมือ", icon: "i:tool" },
  { key: "jobs", label: "งานที่ AI ทำ", icon: "i:sparkles" },
  { key: "tokens", label: "การเชื่อมต่อ", icon: "i:key" },
  { key: "log", label: "ประวัติการเรียก", icon: "i:history" },
];

export default function AdminMcpPage() {
  const { can, permsReady } = useAuth();
  const canManage = can("ai_connect.manage" as Parameters<typeof can>[0]);
  const [tab, setTab] = useRememberedTab<Tab>("admin-mcp", TABS, "overview");

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><Icon value="i:plugin" /> ตั้งค่าเชื่อมต่อ AI (MCP)</h1>
            <p className="text-sm text-slate-500">Claude, ChatGPT, Codex ทำอะไรใน ERP ได้แค่ไหน · ERP ตัดสินเองทุกครั้งที่ AI เรียก AI เปลี่ยนเองไม่ได้</p>
          </div>
          <Link href="/account/ai-connect" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50">
            <Icon value="i:user" /> การเชื่อมต่อของฉัน
          </Link>
        </div>

        {!permsReady ? <LoadingState rows={4} /> : !canManage ? (
          <AccessDenied message="หน้านี้สำหรับผู้ดูแลระบบ (สิทธิ์ &quot;จัดการการเชื่อมต่อ AI&quot;)" />
        ) : (
          <div className="space-y-4">
            <ScrollTabs items={ITEMS} activeKey={tab} onChange={(k) => setTab(k as Tab)} />
            {tab === "jobs" ? <JobsPanel />
              : tab === "tools" ? <ToolsPanel />
              : tab === "log" ? <CallLogPanel />
              : <AdminPanel section={tab as AiConnectAdminSection} onGoto={(s) => setTab(s)} />}
          </div>
        )}
      </div>
    </PlaygroundShell>
  );
}
