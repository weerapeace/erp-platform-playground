"use client";
/**
 * ✂️ ตัวแยกชิ้น — สรุปผลหลังบันทึก: รายการ PNG ที่ได้ (ขนาด KB/MB) + สถานะ Google Drive + คัดลอกลิงก์ / เปิดใน Drive / ลองใหม่
 *   pushPieces = ส่ง PNG ขึ้น Drive ทีละชิ้น (POST /api/assets/split-pieces action=push) · พัง = PNG ยังอยู่ในคลัง กดลองใหม่ได้
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { CopyButton, copyText } from "@/components/copy-button";
import { formatBytes } from "@/lib/assets";

export type PieceDriveState = { status: "ok" | "pending" | "failed"; url?: string | null; name?: string | null; folder_url?: string | null; error?: string | null };
export type PieceResult = { id: string; name: string; source: string; bytes: number; w: number; h: number; drive: PieceDriveState | null; webCopy?: boolean };

export async function pushPieceDrive(id: string): Promise<PieceDriveState> {
  try {
    const res = await apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "push", id }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) return { status: "failed", error: j.error || `อัปไม่สำเร็จ (${res.status})` };
    return j.data as PieceDriveState;
  } catch (e) { return { status: "failed", error: e instanceof Error ? e.message : String(e) }; }
}

export function PieceResultList({ results, onChange }: { results: PieceResult[]; onChange: (r: PieceResult[]) => void }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const main = results.filter((r) => !r.webCopy);
  const okLinks = main.filter((r) => r.drive?.status === "ok" && r.drive.url);
  const failed = main.filter((r) => r.drive && r.drive.status !== "ok");
  const folders = [...new Set(okLinks.map((r) => r.drive!.folder_url).filter((x): x is string => !!x))];

  const retry = async (ids: string[]) => {
    setBusy((b) => new Set([...b, ...ids]));
    let next = results;
    for (const id of ids) {
      const d = await pushPieceDrive(id);
      next = next.map((r) => (r.id === id ? { ...r, drive: d } : r));
      onChange(next);
    }
    setBusy((b) => { const n = new Set(b); ids.forEach((x) => n.delete(x)); return n; });
    const still = next.filter((r) => ids.includes(r.id) && r.drive?.status !== "ok").length;
    if (still) toast.warning(`${t("ยังอัปไม่ผ่าน", "Still failing")} ${still} — ${t("PNG อยู่ในคลังแล้ว ระบบจะลองให้อีกตอนเปิดคลังครั้งหน้า", "PNGs are safe in the library; we'll retry next time")}`);
    else toast.success(t("อัปขึ้น Google Drive ครบแล้ว", "All uploaded to Google Drive"));
  };

  return (
    <div className="text-[13px]">
      <div className="grid grid-cols-3 gap-2 mb-3">
        <Stat label={t("PNG ในคลัง", "PNGs in library")} value={main.length} />
        <Stat label={t("ขึ้น Drive แล้ว", "On Drive")} value={okLinks.length} />
        <Stat label={t("รอลองใหม่", "To retry")} value={failed.length} warn={failed.length > 0} />
      </div>
      <div className="max-h-[45vh] overflow-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
        {results.map((r) => (
          <div key={r.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-2.5 py-1.5">
            <span className="min-w-0 flex-1 truncate" title={r.drive?.name ?? r.name}>
              {r.drive?.name ?? `${r.name}.png`}
              <span className="block text-[11px] text-slate-400">{r.source} · {r.w}×{r.h} px{r.webCopy ? ` · ${t("รูปย่อเว็บ (คลังเท่านั้น)", "web copy (library only)")}` : ""}</span>
            </span>
            <span className="text-[11px] text-slate-500 shrink-0">{formatBytes(r.bytes)}</span>
            {r.webCopy ? null : !r.drive ? <Chip tone="muted">{t("ไม่ได้ส่ง Drive", "Not sent")}</Chip>
              : r.drive.status === "ok" ? (
                <>
                  <Chip tone="ok">Drive{/_v\d+\.png$/i.test(r.drive.name ?? "") ? ` (${r.drive.name!.match(/_(v\d+)\.png$/i)![1]})` : ""}</Chip>
                  {r.drive.url && <CopyButton value={r.drive.url} title={t("คัดลอกลิงก์", "Copy link")} />}
                  {r.drive.url && <a href={r.drive.url} target="_blank" rel="noreferrer" className="text-[11px] text-indigo-600 hover:underline shrink-0">{t("เปิดใน Drive", "Open in Drive")}</a>}
                </>
              ) : (
                <>
                  <Chip tone="warn" title={r.drive.error ?? ""}>{r.drive.status === "pending" ? t("รออัป", "Pending") : t("อัปไม่ผ่าน · เก็บในคลังแล้ว", "Failed · kept in library")}</Chip>
                  <button type="button" disabled={busy.has(r.id)} onClick={() => void retry([r.id])} className="h-6 px-2 text-[11px] rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-50 shrink-0">
                    {busy.has(r.id) ? t("กำลังอัป…", "Uploading…") : t("ลองใหม่", "Retry")}
                  </button>
                </>
              )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mt-2">
        {failed.length > 1 && <button type="button" onClick={() => void retry(failed.map((r) => r.id))} className="h-8 px-3 text-[12px] rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50">{t("ลองใหม่ทั้งหมด", "Retry all")} ({failed.length})</button>}
        {okLinks.length > 0 && (
          <button type="button" onClick={async () => { if (await copyText(okLinks.map((r) => `${r.drive!.name}: ${r.drive!.url}`).join("\n"))) toast.success(t("คัดลอกลิงก์ทั้งหมดแล้ว", "Copied all links")); }}
            className="h-8 px-3 text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">{t("คัดลอกลิงก์ทั้งหมด", "Copy all links")}</button>
        )}
        {folders.map((f, i) => (
          <a key={f} href={f} target="_blank" rel="noreferrer" className="h-8 px-3 inline-flex items-center text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">
            {t("เปิดโฟลเดอร์ Drive", "Open Drive folder")}{folders.length > 1 ? ` ${i + 1}` : ""}
          </a>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-lg font-medium ${warn ? "text-amber-600" : "text-slate-800"}`}>{value}</p>
    </div>
  );
}

function Chip({ tone, children, title }: { tone: "ok" | "warn" | "muted"; children: React.ReactNode; title?: string }) {
  const c = tone === "ok" ? "bg-emerald-50 text-emerald-700" : tone === "warn" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500";
  return <span title={title} className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full ${c}`}>{children}</span>;
}
