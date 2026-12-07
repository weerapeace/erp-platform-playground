"use client";
/**
 * 🛡️ "AI โพสต์ได้แค่ไหน" รายแบรนด์ × แพลตฟอร์ม (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 1 · ข้อ ก.)
 *   ใช้ในหน้า /admin/platform-accounts (Facebook / Instagram) · เก็บผ่าน /api/social-publish/policy · กติกา lib/social-publish/post-policy
 *   ค่าเริ่มต้น = พิมพ์ยืนยันก่อน · เปลี่ยนแล้วบันทึกทันที + ลง audit · กดเลือกค่าเดิมกลับได้ (ย้อนได้)
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { POST_POLICY_LABEL, POST_POLICY_MODES, normalizePostPolicy, policyFor, type PostPolicy, type PostPolicyMode } from "@/lib/social-publish/post-policy";

export function AiPostPolicyPanel({ brandId, platform, canManage, say }: { brandId: string; platform: string; canManage: boolean; say: (text: string, bad?: boolean) => void }) {
  const [policy, setPolicy] = useState<PostPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    apiFetch("/api/social-publish/policy").then((r) => r.json()).then((j) => { if (alive) setPolicy(normalizePostPolicy(j.data)); }).catch(() => { if (alive) setPolicy(normalizePostPolicy(null)); });
    return () => { alive = false; };
  }, []);
  if (!policy) return <p className="text-xs text-slate-400">กำลังโหลด…</p>;
  const cur = policyFor(policy, brandId, platform);
  const set = async (mode: PostPolicyMode) => {
    if (mode === cur || busy) return;
    const prev = cur;
    setBusy(true);
    try {
      const r = await apiFetch("/api/social-publish/policy", { method: "PUT", body: JSON.stringify({ brand_id: brandId, platform, mode: mode === policy.def ? null : mode }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      setPolicy(normalizePostPolicy(j.data));
      say(`บันทึกแล้ว: ${POST_POLICY_LABEL[mode].th} (เดิม: ${POST_POLICY_LABEL[prev].th})`);
    } catch (e) { say((e as Error).message, true); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <div className="inline-flex flex-wrap rounded-lg border border-slate-200 p-0.5 bg-slate-50">
        {POST_POLICY_MODES.map((m) => (
          <button key={m} type="button" disabled={!canManage || busy} onClick={() => void set(m)}
            className={`h-8 px-3 rounded-md text-sm ${cur === m ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-500 hover:text-slate-800"} disabled:cursor-not-allowed`}>
            {POST_POLICY_LABEL[m].th}{m === policy.def ? " (ค่าเริ่มต้น)" : ""}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">{POST_POLICY_LABEL[cur].hint} · พนักงานที่ไม่มีสิทธิ์ “อนุมัติงาน” สั่ง AI โพสต์ = ส่งคำขอเข้ากระดิ่งหัวหน้าเสมอ</p>
    </div>
  );
}
