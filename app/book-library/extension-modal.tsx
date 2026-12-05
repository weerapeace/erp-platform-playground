"use client";

/**
 * 🧩 ส่วนเสริม Chrome "ปกหนังสือ" — ติดตั้ง + จับคู่ + การเชื่อมต่อของฉัน (เปลี่ยนชื่อ / ยกเลิก)
 * ของกลางที่ใช้: ERPModal · useToast · ConfirmDialog-แบบ confirm() เดิมของหน้าคลังหนังสือ
 * คู่มือ: docs/book-cover-extension.md
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { EXT_TOKEN_NAME_PREFIX, EXT_ZIP_PATH } from "@/lib/book-ext";

type Conn = { id: string; name: string; token_hint: string; expires_at: string | null; last_used_at: string | null; created_at: string };

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—");

export function ExtensionModal({ open, onClose, installed, version }: { open: boolean; onClose: () => void; installed: boolean; version: string | null }) {
  const toast = useToast();
  const [conns, setConns] = useState<Conn[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const load = useCallback(async () => {
    const res = await apiFetch("/api/book-library/ext-pair");
    const j = await res.json().catch(() => ({}));
    if (j.error) toast.error(j.error); else setConns(j.tokens ?? []);
  }, [toast]);
  useEffect(() => { if (open) { setCode(null); void load(); } }, [open, load]);

  const create = async () => {
    setBusy(true);
    try {
      const n = conns.length + 1;
      const res = await apiFetch("/api/book-library/ext-pair", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `${EXT_TOKEN_NAME_PREFIX} — เครื่องที่ ${n}` }) });
      const j = await res.json().catch(() => ({}));
      if (j.error || !j.code) { toast.error(j.error ?? "สร้างรหัสไม่สำเร็จ"); return; }
      setCode(j.code);
      try { await navigator.clipboard.writeText(j.code); toast.success("คัดลอกรหัสจับคู่แล้ว — ไปวางในส่วนเสริม"); } catch { /* ให้กดคัดลอกเอง */ }
      void load();
    } finally { setBusy(false); }
  };

  const rename = async (id: string) => {
    const name = editName.trim();
    if (!name) return;
    const res = await apiFetch("/api/book-library/ext-pair", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name }) });
    const j = await res.json().catch(() => ({}));
    if (j.error) { toast.error(j.error); return; }
    setEditId(null); void load();
  };

  const revoke = async (c: Conn) => {
    if (!confirm(`ยกเลิก "${c.name}"?\nส่วนเสริมในเครื่องนั้นจะใช้ไม่ได้ทันที (ต้องสร้างรหัสใหม่ถ้าจะใช้อีก) — ย้อนกลับไม่ได้`)) return;
    const res = await apiFetch(`/api/book-library/ext-pair?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (j.error) toast.error(j.error); else { toast.success("ยกเลิกแล้ว"); void load(); }
  };

  const step = "flex gap-2.5 items-start";
  const num = "shrink-0 w-6 h-6 rounded-full bg-slate-800 text-white text-xs flex items-center justify-center mt-0.5";

  return (
    <ERPModal open={open} onClose={onClose} size="md" title="🧩 ส่วนเสริม Chrome — ส่งปกจากร้านเข้าคลัง"
      description="ฟรี ไม่ใช้ AI · ใช้บน Chrome ในคอมฯ (มือถือใช้ไม่ได้) · กดเดียวจากหน้าสินค้า · คลิกขวาที่รูป · หาให้ทั้งชุด"
      footer={<button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">ปิด</button>}>
      <div className="space-y-4 text-sm">
        <div className={`rounded-lg px-3 py-2 text-xs ${installed ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
          {installed ? `ติดตั้งส่วนเสริมในเบราว์เซอร์นี้แล้ว (v${version})` : "ยังไม่ได้ติดตั้งส่วนเสริมในเบราว์เซอร์นี้"}
        </div>

        <div className={step}>
          <span className={num}>1</span>
          <div className="flex-1">
            <div className="font-medium text-slate-700">ดาวน์โหลดแล้วแตกไฟล์</div>
            <a href={EXT_ZIP_PATH} download className="inline-block mt-1 h-8 px-3 leading-8 text-xs rounded-md border border-slate-200 text-blue-700 hover:bg-blue-50">⬇ ดาวน์โหลดส่วนเสริม (.zip)</a>
            <div className="text-xs text-slate-500 mt-1">คลิกขวาที่ไฟล์ → แตกไฟล์ทั้งหมด → ได้โฟลเดอร์ <b>erp-book-cover</b> (เก็บไว้ อย่าลบ)</div>
          </div>
        </div>
        <div className={step}>
          <span className={num}>2</span>
          <div className="flex-1">
            <div className="font-medium text-slate-700">ติดตั้งใน Chrome</div>
            <ol className="text-xs text-slate-500 mt-1 list-decimal pl-4 space-y-0.5">
              <li>พิมพ์ <code className="px-1 bg-slate-100 rounded">chrome://extensions</code> ในช่องที่อยู่เว็บ</li>
              <li>เปิดสวิตช์ <b>โหมดนักพัฒนาซอฟต์แวร์</b> มุมขวาบน</li>
              <li>กด <b>โหลดส่วนเสริมที่แตกไฟล์</b> → เลือกโฟลเดอร์ erp-book-cover</li>
              <li>กดรูปจิ๊กซอว์ข้างช่องที่อยู่เว็บ → ปักหมุด &quot;ERP ปกหนังสือ&quot;</li>
            </ol>
          </div>
        </div>
        <div className={step}>
          <span className={num}>3</span>
          <div className="flex-1">
            <div className="font-medium text-slate-700">จับคู่กับบัญชีของคุณ</div>
            <button onClick={() => void create()} disabled={busy} className="mt-1 h-8 px-3 text-xs rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
              {busy ? "กำลังสร้าง…" : "สร้างรหัสจับคู่"}
            </button>
            {code && (
              <div className="mt-2">
                <textarea readOnly value={code} rows={2} onFocus={(e) => e.currentTarget.select()} className="w-full text-[11px] font-mono p-2 border border-slate-200 rounded-md bg-slate-50" />
                <div className="flex items-center gap-2">
                  <button onClick={() => { void navigator.clipboard.writeText(code).then(() => toast.success("คัดลอกแล้ว")); }} className="h-7 px-2.5 text-xs rounded-md border border-slate-200 hover:bg-slate-50">คัดลอก</button>
                  <span className="text-[11px] text-slate-500">กดไอคอนส่วนเสริม → วางรหัสนี้ → เชื่อม ERP · รหัสโชว์ครั้งเดียว</span>
                </div>
              </div>
            )}
            <div className="text-[11px] text-slate-400 mt-1">ไม่ต้องกรอกรหัสผ่านในส่วนเสริม · รหัสนี้ใช้ได้แค่ใส่ปกหนังสือ · อายุ 1 ปี · ยกเลิกได้ทุกเมื่อ</div>
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-slate-600 mb-1">เครื่องที่เชื่อมไว้ ({conns.length})</div>
          {conns.length === 0 ? <div className="text-xs text-slate-400">ยังไม่มี</div> : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
              {conns.map((c) => (
                <div key={c.id} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                  {editId === c.id ? (
                    <>
                      <input value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus
                        onKeyDown={(e) => { if (e.key === "Enter") void rename(c.id); if (e.key === "Escape") setEditId(null); }}
                        className="h-7 flex-1 px-2 border border-slate-200 rounded" />
                      <button onClick={() => void rename(c.id)} className="h-7 px-2 rounded border border-slate-200 hover:bg-slate-50">บันทึก</button>
                    </>
                  ) : (
                    <>
                      <div className="flex-1 min-w-0">
                        <div className="truncate text-slate-700">{c.name}</div>
                        <div className="text-[10px] text-slate-400">สร้าง {fmt(c.created_at)} · ใช้ล่าสุด {fmt(c.last_used_at)} · หมดอายุ {fmt(c.expires_at)}</div>
                      </div>
                      <button onClick={() => { setEditId(c.id); setEditName(c.name); }} className="text-[11px] text-slate-500 hover:text-blue-600 hover:underline">เปลี่ยนชื่อ</button>
                      <button onClick={() => void revoke(c)} className="text-[11px] text-rose-600 hover:underline">ยกเลิก</button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
