"use client";

/**
 * จัดสาขาเข้ากลุ่มแบรนด์ (หน้า /cashflow/credit-terms · สเปกการเงิน ข้อ 4 ข้อเสนอ 5)
 *
 * กลุ่ม = "ลูกค้าประจำของแบรนด์" ที่มีอยู่แล้ว (brands.default_customer_ids) — ไม่สร้างตารางใหม่
 * เลือกกลุ่ม → เห็นสาขาในกลุ่ม → เพิ่มด้วยตัวเลือกลูกค้ากลาง (CustomerPicker โหมดติ๊กหลายราย) / เอาออก
 * บันทึก = ยืนยันก่อน → POST group_members → แจ้งผลพร้อมปุ่ม "ย้อนกลับ" (ส่งรายชื่อเดิมกลับไป)
 * ลูกค้าอยู่ได้กลุ่มเดียว — ตัวที่อยู่กลุ่มอื่นแล้วซ่อนจากตัวเลือก (API กันซ้ำอีกชั้น)
 */
import { useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { CustomerPicker } from "@/components/pickers";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { formatCreditTerm } from "@/lib/credit-term";
import type { CreditGroupInfo, CreditManageRow } from "@/app/api/partners/credit-terms/route";

type Member = { id: string; name: string; code: string | null };

async function saveMembers(groupId: string, memberIds: string[]): Promise<string[]> {
  const res = await apiFetch("/api/partners/credit-terms", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "group_members", groupId, memberIds }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "บันทึกสาขาในกลุ่มไม่สำเร็จ");
  return (j.data?.before?.memberIds ?? []) as string[];
}

export function GroupMembersModal({ groups, rows, initialGroupId, onClose, onSaved }: {
  groups: CreditGroupInfo[];
  rows: CreditManageRow[];
  initialGroupId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [groupId, setGroupId] = useState<string>(initialGroupId ?? groups[0]?.id ?? "");
  const group = groups.find((g) => g.id === groupId) ?? null;
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const toMember = (id: string): Member => {
    const r = rowById.get(id);
    return { id, name: r?.name ?? "(ไม่พบชื่อ)", code: r?.code ?? null };
  };
  const [members, setMembers] = useState<Member[]>(() => (group?.memberIds ?? []).map(toMember));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const original = useMemo(() => new Set(group?.memberIds ?? []), [group]);
  const added = members.filter((m) => !original.has(m.id));
  const removed = [...original].filter((id) => !members.some((m) => m.id === id));
  const dirty = added.length > 0 || removed.length > 0;
  // ซ่อน: ตัวที่อยู่ในกลุ่มนี้แล้ว + ตัวที่อยู่กลุ่มอื่น
  const exclude = useMemo(() => [
    ...members.map((m) => m.id),
    ...groups.filter((g) => g.id !== groupId).flatMap((g) => g.memberIds),
  ], [members, groups, groupId]);

  function switchGroup(id: string) {
    if (dirty && !window.confirm("มีการเปลี่ยนที่ยังไม่บันทึก เปลี่ยนกลุ่มโดยไม่บันทึกหรือไม่?")) return;
    setGroupId(id);
    setMembers((groups.find((g) => g.id === id)?.memberIds ?? []).map(toMember));
  }

  async function run() {
    if (!group) return;
    setBusy(true);
    try {
      const before = await saveMembers(group.id, members.map((m) => m.id));
      setConfirm(false);
      onSaved();
      toast.action(`บันทึกสาขาในกลุ่ม ${group.name} แล้ว (${members.length} สาขา)`, "ย้อนกลับ", async () => {
        try { await saveMembers(group.id, before); toast.success("ย้อนกลับเป็นรายชื่อเดิมแล้ว"); onSaved(); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally { setBusy(false); }
  }

  return (
    <>
      <ERPModal open onClose={onClose} size="md" title="จัดสาขาเข้ากลุ่ม" hasUnsavedChanges={dirty}
        description="สาขาในกลุ่มใช้เครดิตของกลุ่ม เว้นแต่สาขานั้นตั้งทับเอง · ลูกค้า 1 รายอยู่ได้กลุ่มเดียว"
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">ปิด</button>
          <button type="button" disabled={!dirty || !group} onClick={() => setConfirm(true)}
            className="px-3 py-1.5 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">บันทึก</button>
        </div>}>
        {groups.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">ยังไม่มีกลุ่มแบรนด์ — ตั้ง &quot;ลูกค้าประจำ&quot; ที่หน้าแบรนด์ก่อน แล้วกลุ่มจะขึ้นที่นี่</p>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">กลุ่ม (แบรนด์)</label>
              <select value={groupId} onChange={(e) => switchGroup(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name} · {g.memberIds.length} สาขา · {g.term ? formatCreditTerm(g.term) : "ยังไม่ตั้งเครดิต"}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">เพิ่มสาขา</label>
              <CustomerPicker value={null} onChange={() => {}} exclude={exclude} placeholder="ค้นหาลูกค้า แล้วติ๊กได้หลายราย..."
                onPickMany={(vs) => setMembers((cur) => [...cur, ...vs.filter((v) => !cur.some((c) => c.id === v.id)).map((v) => ({ id: v.id, name: v.name, code: v.code }))])} />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-slate-500">สาขาในกลุ่ม ({members.length})</span>
                {dirty && <span className="text-xs text-amber-600">เพิ่ม {added.length} · เอาออก {removed.length} — ยังไม่บันทึก</span>}
              </div>
              {members.length === 0 ? (
                <p className="text-sm text-slate-400 border border-dashed border-slate-200 rounded-lg py-4 text-center">ยังไม่มีสาขาในกลุ่มนี้</p>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-72 overflow-auto">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 px-3 py-2 text-sm min-w-0">
                      {m.code && <span className="font-mono text-xs text-slate-400 shrink-0">{m.code}</span>}
                      <span className="truncate flex-1 min-w-0">{m.name}</span>
                      {!original.has(m.id) && <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 shrink-0">ใหม่</span>}
                      <button type="button" title="เอาออกจากกลุ่ม" onClick={() => setMembers((cur) => cur.filter((c) => c.id !== m.id))}
                        className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0">
                        <Icon value="i:x" size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </ERPModal>

      <ConfirmDialog open={confirm} onClose={() => !busy && setConfirm(false)} onConfirm={() => void run()} loading={busy}
        title="บันทึกสาขาในกลุ่ม" confirmText="ยืนยันบันทึก"
        message={<div className="space-y-1 text-sm">
          <p>กลุ่ม <b>{group?.name}</b> จะมี {members.length} สาขา</p>
          {added.length > 0 && <p>เพิ่ม: {added.map((m) => m.name).join(", ")}</p>}
          {removed.length > 0 && <p>เอาออก: {removed.map((id) => toMember(id).name).join(", ")}</p>}
          <p className="text-slate-500">สาขาที่เพิ่มจะใช้เครดิตของกลุ่ม ({group?.term ? formatCreditTerm(group.term) : "กลุ่มยังไม่ตั้ง"}) เว้นแต่ตั้งทับเอง · ย้อนกลับได้จากแจ้งผลมุมจอ</p>
        </div>} />
    </>
  );
}
