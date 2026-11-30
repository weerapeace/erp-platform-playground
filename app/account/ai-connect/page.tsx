"use client";

/**
 * /account/ai-connect — เชื่อมต่อ Claude / Codex (รหัสส่วนตัว · ร่างของฉัน · ตั้งค่าแอดมิน)
 * เนื้อหาอยู่ในของกลาง <AiConnectPage /> (components/ai-connect) · เอกสาร docs/ai-connect.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { AiConnectPage } from "@/components/ai-connect";
import { Icon } from "@/components/icon";

export default function AiConnectRoute() {
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-5">
        <h1 className="mb-1 flex items-center gap-2 text-xl font-semibold text-slate-900"><Icon value="i:plugin" /> เชื่อมต่อ Claude / Codex</h1>
        <p className="mb-4 text-sm text-slate-500">สั่งงาน ERP จากแอป Claude (เว็บ/มือถือ), Claude Code หรือ Codex ได้โดยตรง เช่น &quot;ทำรายละเอียดสินค้า LY22&quot; — AI ดูรูปและข้อมูลเอง แล้วบันทึกตามระดับที่บัญชีคุณได้รับ (ใช้แพ็กเกจ Claude/ChatGPT ของคุณ ไม่กินเครดิต AI ของ ERP)</p>
        <AiConnectPage />
      </div>
    </PlaygroundShell>
  );
}
