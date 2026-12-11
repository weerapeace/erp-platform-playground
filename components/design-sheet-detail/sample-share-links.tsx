"use client";
// "ลิงก์ให้ลูกค้า" ในแท็บ Comment ลูกค้าของใบงานออกแบบ — เจ้าของเลือก 2026-12-11 ข้อ 4
//   ลิงก์ดูอย่างเดียว ไม่ต้องล็อกอิน อายุ 30 วัน (รูป · สถานะ · ใบเสนอราคาที่ส่งแล้ว · คอมเมนต์) — ใครได้ลิงก์ไปก็ดูได้ จึงยกเลิกได้ทุกเมื่อ
//   สร้าง (products.edit) · คัดลอก · ยกเลิก (มีปุ่มย้อนกลับ) · เปิดใช้อีกครั้ง+ต่ออายุ · API /api/design-sheets/[id]/share-links · กติกา lib/design-sheet-share-server.ts
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { CopyButton, copyText } from "@/components/copy-button";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { ShareLinkInfo } from "@/lib/design-sheet-share-server";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

export function SampleShareLinks({ sheetId, canEdit }: { sheetId: string; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [links, setLinks] = useState<ShareLinkInfo[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/design-sheets/${sheetId}/share-links`).then((x) => x.json()).catch(() => null);
    if (r && !r.error) setLinks(r.data as ShareLinkInfo[]);
  }, [sheetId]);
  useEffect(() => { if (open) void load(); }, [open, load]);

  const setRevoked = async (id: string, revoke: boolean, quiet = false) => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/design-sheets/${sheetId}/share-links`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link_id: id, revoke }) }).then((x) => x.json());
      if (r.error) { toast.error(r.error); return; }
      await load();
      if (quiet) return;
      if (revoke) toast.undo(t("ยกเลิกลิงก์แล้ว ลูกค้าเปิดไม่ได้อีก", "Link cancelled — the customer can no longer open it"), () => setRevoked(id, false, true), { label: t("ย้อนกลับ", "Undo") });
      else toast.success(t("เปิดใช้ลิงก์อีกครั้ง ต่ออายุ 30 วัน", "Link re-enabled for 30 more days"));
    } finally { setBusy(false); }
  };

  const create = async () => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/design-sheets/${sheetId}/share-links`, { method: "POST" }).then((x) => x.json());
      if (r.error) { toast.error(r.error); return; }
      const info = r.data as ShareLinkInfo;
      await load();
      const ok = await copyText(info.url);
      toast.success(ok ? t("สร้างลิงก์แล้ว คัดลอกให้แล้ว ส่งให้ลูกค้าได้เลย", "Link created and copied — send it to the customer") : t("สร้างลิงก์แล้ว", "Link created"));
    } finally { setBusy(false); }
  };

  const active = links.filter((l) => l.state === "active").length;
  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
        <Icon name="link" size={15} />
        <span className="flex-1">{t("ลิงก์ให้ลูกค้าดูงานนี้ (ไม่ต้องล็อกอิน)", "Customer view link (no login)")}</span>
        {active > 0 && <ToneChip tone="success" size="xs">{t(`ใช้อยู่ ${active}`, `${active} active`)}</ToneChip>}
        <Icon name={open ? "chevron-up" : "chevron-down"} size={14} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-slate-100 p-3">
          <p className="text-[11px] text-slate-500">{t(
            "ลูกค้าเห็นรูป สถานะ ใบเสนอราคาที่ส่งแล้ว และคอมเมนต์ — ไม่เห็นต้นทุน/โน้ตภายใน/ชื่อพนักงาน · ใครได้ลิงก์ไปก็ดูได้ ยกเลิกได้ทุกเมื่อ · อยากให้ลูกค้าตอบ/อนุมัติ ให้เข้าพอร์ทัลลูกค้า",
            "Shows photos, status, sent quotations and comments — no cost, internal notes or staff names. Anyone with the link can view; cancel anytime. For replies/approval use the customer portal.",
          )}</p>
          {links.length === 0 && <p className="text-xs text-slate-400">{t("ยังไม่มีลิงก์", "No links yet")}</p>}
          {links.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs">
              <ToneChip tone={l.state === "active" ? "success" : "neutral"} size="xs">
                {l.state === "active" ? t("ใช้ได้", "Active") : l.state === "expired" ? t("หมดอายุ", "Expired") : t("ยกเลิกแล้ว", "Cancelled")}
              </ToneChip>
              <span className="text-slate-500">{t(`ถึง ${fmt(l.expires_at)}`, `until ${fmt(l.expires_at)}`)}{l.created_by_name ? ` · ${l.created_by_name}` : ""}</span>
              <span className="ml-auto flex items-center gap-1">
                {l.state === "active" && <CopyButton value={l.url} title={t("คัดลอกลิงก์", "Copy link")} />}
                {l.state === "active" && <a href={l.url} target="_blank" rel="noreferrer" className="rounded p-1 text-slate-500 hover:bg-white" title={t("เปิดดูแบบลูกค้า", "Open as customer")}><Icon name="external-link" size={13} /></a>}
                {canEdit && l.state === "active" && <button type="button" disabled={busy} onClick={() => void setRevoked(l.id, true)} className="rounded px-1.5 py-0.5 text-rose-600 hover:bg-rose-50">{t("ยกเลิก", "Cancel")}</button>}
                {canEdit && l.state !== "active" && <button type="button" disabled={busy} onClick={() => void setRevoked(l.id, false)} className="rounded px-1.5 py-0.5 text-sky-700 hover:bg-sky-50">{t("เปิดใช้อีกครั้ง", "Re-enable")}</button>}
              </span>
            </div>
          ))}
          {canEdit && (
            <button type="button" disabled={busy} onClick={() => void create()} className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs text-white hover:bg-sky-700 disabled:opacity-50">
              <Icon name="plus" size={13} /> {t("สร้างลิงก์ใหม่ (30 วัน) + คัดลอก", "New link (30 days) + copy")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
