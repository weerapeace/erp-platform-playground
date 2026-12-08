"use client";
/**
 * ป๊อปอัปโหลดสลิป (PayConfirm ข้อ 5.3) — ลากวาง / Ctrl+V / เลือกไฟล์ หลายไฟล์ (รูป หรือ PDF)
 *   ต่อไฟล์: สร้างแถวสลิป → อัปเข้าไฟล์แนบกลาง (uploadRecordFile · entity payment_matches · ที่เก็บส่วนตัว)
 *            → ให้ระบบอ่านสลิป + จับคู่ (ตรงชัด + เปิดตัดเอง = ตัดให้) → โชว์ผล + ปุ่ม "ไปยืนยันรายการนี้"
 *   + "เลือกจากคลัง" = คลังรูปกลาง (AssetPicker) → ดึงรูปมาเป็นไฟล์ แล้วเข้าขั้นตอนเดียวกัน (สลิปที่เคยเก็บในคลังไว้แล้ว)
 * ของกลางที่ใช้: useFileDrop (ไม่ใช้ FileDropHint เพราะมีอีโมจิ — หน้านี้ห้ามอีโมจิ) · uploadRecordFile · UploadProgress · ERPModal · AssetPicker
 */
import { useRef, useState } from "react";
import nextDynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { useFileDrop } from "@/components/file-drop";
import { uploadRecordFile } from "@/components/record-files";
import { UploadProgress } from "@/components/upload-progress";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { PAY_STATUS_LABEL, type PayMatchStatus } from "@/lib/payconfirm";
import { money, readJson } from "./shared";
import type { AssetRow } from "@/app/api/assets/shared";

const AssetPicker = nextDynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

type Item = { key: string; name: string; size: number; step: "upload" | "read" | "done" | "error"; id?: string; status?: PayMatchStatus; amount?: number | null; to?: string; reason?: string; error?: string; auto?: boolean };

const ACCEPT = ["image/", "application/pdf"];
const MAX = 20 * 1024 * 1024;

export function UploadSlipsModal({ open, onClose, onGoTo }: { open: boolean; onClose: () => void; onGoTo: (id: string, status: PayMatchStatus) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  const [libBusy, setLibBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const run = async (files: File[]) => {
    const ok = files.filter((f) => ACCEPT.some((a) => f.type.startsWith(a) || f.type === a));
    if (!ok.length) return;
    const fresh: Item[] = ok.map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, name: f.name, size: f.size, step: "upload" }));
    setItems((list) => [...fresh, ...list]);
    setRunning(true);
    for (let i = 0; i < ok.length; i++) {
      const f = ok[i], it = fresh[i];
      if (f.size > MAX) { patch(it.key, { step: "error", error: "ไฟล์ใหญ่เกิน 20 MB" }); continue; }
      try {
        const cr = await apiFetch("/api/payconfirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file_name: f.name, channel: "upload" }) });
        const cj = await readJson(cr);
        if (!cr.ok || cj.error || !cj.id) throw new Error(String(cj.error || "สร้างรายการไม่สำเร็จ"));
        const id = String(cj.id);
        patch(it.key, { id });
        const up = await uploadRecordFile({ entityType: "payment_matches", entityId: id, file: f });
        patch(it.key, { step: "read" });
        const rr = await apiFetch(`/api/payconfirm/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "read", file_id: up.id }) });
        const rj = await readJson(rr);
        if (!rr.ok || rj.error) throw new Error(String(rj.error || "อ่านสลิปไม่สำเร็จ"));
        const d = (rj.data ?? {}) as { status?: PayMatchStatus; amount?: number | null; to_name?: string; match_reason?: string; error?: string; target_label?: string };
        const auto = rj.auto as { ok?: boolean; error?: string } | null;
        patch(it.key, {
          step: "done", status: d.status, amount: d.amount ?? null, to: d.target_label || d.to_name || "",
          reason: [d.error, auto && !auto.ok ? `ตัดเองไม่สำเร็จ: ${auto.error}` : "", d.match_reason].filter(Boolean).join(" · "), auto: !!auto?.ok,
        });
      } catch (e) { patch(it.key, { step: "error", error: (e as Error).message }); }
    }
    setRunning(false);
  };

  /** เลือกจากคลังรูปกลาง → ดึงไฟล์มาแล้วเข้าขั้นตอนอัป/อ่าน/จับคู่เดียวกับไฟล์จากเครื่อง */
  const pickLibrary = async (assets: AssetRow[]) => {
    setLibOpen(false);
    if (!assets.length) return;
    setLibBusy(true);
    const files: File[] = [];
    for (const a of assets) {
      try {
        const res = await fetch(a.url);
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        files.push(new File([blob], a.file_name || `${a.title || "slip"}.jpg`, { type: blob.type || a.content_type || "image/jpeg" }));
      } catch {
        setItems((list) => [{ key: `lib-${a.id}-${Date.now()}`, name: a.file_name || a.title, size: 0, step: "error", error: "โหลดรูปจากคลังไม่สำเร็จ ลองใหม่อีกครั้ง" }, ...list]);
      }
    }
    setLibBusy(false);
    if (files.length) await run(files);
  };

  const drop = useFileDrop((files) => run(files), { accept: ACCEPT, disabled: running });
  const current = items.find((x) => x.step === "upload" || x.step === "read");
  const total = items.length;

  return (
    <ERPModal open={open} onClose={() => { if (!running) onClose(); }} title="อัปโหลดสลิป" size="md" defaultExpanded={false} closeOnBackdrop={!running} storageKey="payconfirm-upload"
      footer={<div className="flex justify-end gap-2"><button type="button" disabled={running} onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">ปิด</button></div>}>
      <div {...drop.guard} className="space-y-3">
        <div {...drop.zone("slips")} tabIndex={0}
          onClick={() => inputRef.current?.click()}
          className={`relative flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed p-6 text-center text-sm ${drop.over === "slips" ? "border-orange-400 bg-orange-50" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`}>
          <Icon value="i:upload" size={26} />
          <span>{drop.over === "slips" ? "ปล่อยเพื่ออัปโหลดสลิป" : "ลากสลิปมาวาง · วาง Ctrl+V · หรือกดเลือกไฟล์"}</span>
          <span className="text-xs text-slate-500">หลายไฟล์ได้ · รูป (jpg / png / webp) หรือ PDF · ไม่เกิน 20 MB ต่อไฟล์</span>
          <input ref={inputRef} type="file" multiple accept="image/*,application/pdf" className="hidden"
            onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; run(fs); }} />
        </div>

        <div className="flex justify-center">
          <button type="button" disabled={running || libBusy} onClick={() => setLibOpen(true)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-slate-300 px-4 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            <Icon value="i:photo" size={16} /> {libBusy ? "กำลังดึงรูปจากคลัง" : "เลือกจากคลัง"}
          </button>
        </div>

        {current && (
          <UploadProgress name={current.name} size={current.size} pct={null}
            label={current.step === "read" ? "กำลังอ่านสลิปและหารายการ" : "กำลังอัปโหลด"}
            count={{ current: items.filter((x) => x.step === "done" || x.step === "error").length + 1, total }} />
        )}

        {items.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {items.map((it) => {
              const st = it.status ? PAY_STATUS_LABEL[it.status] : null;
              return (
                <div key={it.key} className="flex items-start gap-2 px-3 py-2 text-sm">
                  <Icon value="i:file-invoice" size={18} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{it.name}</div>
                    {it.step === "done" && (
                      <div className="text-xs text-slate-500">{it.amount != null ? `฿${money(it.amount)}` : "อ่านยอดไม่ได้"}{it.to ? ` → ${it.to}` : ""}</div>
                    )}
                    {it.reason && <div className="text-xs text-slate-500">{it.reason}</div>}
                    {it.error && <div className="text-xs text-red-700">{it.error}</div>}
                  </div>
                  {it.step === "upload" || it.step === "read" ? <span className="text-xs text-slate-500">{it.step === "read" ? "กำลังอ่าน" : "กำลังอัป"}</span> : null}
                  {it.step === "done" && st && <span className="whitespace-nowrap rounded border border-slate-200 px-1.5 py-0.5 text-[11px]">{it.auto ? "ตัดอัตโนมัติแล้ว" : st.label}</span>}
                  {it.step === "done" && it.id && it.status && (
                    <button type="button" disabled={running} onClick={() => onGoTo(it.id!, it.status!)} className="whitespace-nowrap text-xs text-blue-700 hover:underline">ไปยืนยันรายการนี้</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {libOpen && <AssetPicker open multiple typeFilter="image" title="เลือกสลิปจากคลังรูป" contextLabel="ระบบจะอ่านสลิปและหารายการที่จ่ายให้ เหมือนอัปจากเครื่อง" favoriteKey="payconfirm-slips" rememberAlbum onClose={() => setLibOpen(false)} onSelect={(a) => void pickLibrary(a)} />}
    </ERPModal>
  );
}
