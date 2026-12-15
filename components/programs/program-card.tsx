"use client";

// การ์ดโปรแกรม 1 ตัว (ของกลางของระบบโปรแกรมให้ดาวน์โหลด) (หน้า /admin/downloads และ /my-programs ใช้ร่วม)
//   ดาวน์โหลด / เปิดโฟลเดอร์ (erpfolder: ผ่านตัวเปิดโฟลเดอร์ .reg) + คัดลอก path (CopyPathButton) · วิธีใช้ · เวอร์ชัน/วันที่อัปเดต
//   admin: ส่งให้พนักงาน · แก้ · ซ่อน · ลบ · ผู้รับ + สถานะ + ส่งเตือนอีกครั้ง · คนที่เชื่อมบัญชีแล้ว

import { useState, type ReactNode } from "react";
import { CopyPathButton } from "@/components/copy-path-button";
import { openCanvasFolder } from "@/components/canvas-sketch/folder-card";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { RECIPIENT_STATUS_LABEL, type Program, type RecipientStatus } from "@/lib/programs";
import { fmtDate, type AdminProgram } from "@/components/programs/types";

const chip = "inline-flex items-center h-5 px-1.5 rounded text-[11px]";
const btn = "h-8 px-3 text-xs rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap";

export function ProgramCard({ program, admin, extra, onOpened }: {
  program: Program | AdminProgram;
  /** ส่วนของแอดมิน (ปุ่มส่ง/แก้ + ผู้รับ) */
  admin?: { onSend: () => void; onEdit: () => void; onToggleHidden: () => void; onDelete: () => void; onRemind: (ids: string[]) => void };
  /** แถบเพิ่มท้ายการ์ด (หน้าโปรแกรมของฉัน) */
  extra?: ReactNode;
  /** กดดาวน์โหลด/เปิดโฟลเดอร์/วิธีใช้ (หน้าโปรแกรมของฉันใช้จด "เปิดแล้ว") */
  onOpened?: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const [howto, setHowto] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const p = program;
  const name = t(p.name, p.name_en || p.name);
  const desc = t(p.description ?? "", p.description_en || p.description || "");
  const how = t(p.howto ?? "", p.howto_en || p.howto || "");
  const ap = "recipients" in p ? p : null;
  const counts = ap ? ap.recipients.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {} as Partial<Record<RecipientStatus, number>>) : {};
  const pending = ap ? ap.recipients.filter((r) => r.pending) : [];

  return (
    <div className={`rounded-xl border bg-white p-4 flex flex-col gap-3 min-w-0 ${p.hidden ? "border-dashed border-slate-300 opacity-70" : "border-slate-200"}`}>
      <div className="flex items-start gap-3 min-w-0">
        <div className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-lg ${p.kind === "nas" ? "bg-cyan-50 text-cyan-700" : "bg-orange-50 text-orange-600"}`}>
          <Icon name={p.kind === "nas" ? "folder" : "download"} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-800 break-words">{name}</div>
          <div className="flex flex-wrap gap-1 mt-1">
            {p.platform && <span className={`${chip} bg-slate-100 text-slate-600`}>{p.platform}</span>}
            {p.version && <span className={`${chip} bg-slate-100 text-slate-600`}>v{p.version}</span>}
            {p.updated_on && <span className={`${chip} bg-slate-100 text-slate-600`}>{t("อัปเดต", "Updated")} {fmtDate(p.updated_on, lang)}</span>}
            {admin && !p.verified && <span className={`${chip} bg-amber-50 text-amber-700`} title={t("ข้อมูลตั้งต้นจากบันทึกเก่า — ตรวจแล้วกดแก้ ติ๊ก \"ตรวจข้อมูลแล้ว\"", "Seed data from old notes — check it, then tick \"Checked\" in Edit")}>{t("ยังไม่ยืนยัน", "Unverified")}</span>}
            {admin && p.hidden && <span className={`${chip} bg-slate-200 text-slate-600`}>{t("ซ่อนจากพนักงาน", "Hidden from staff")}</span>}
          </div>
        </div>
      </div>

      {desc && <p className="text-sm text-slate-600">{desc}</p>}
      {p.kind === "nas" && p.nas_path && <p className="font-mono text-[11px] text-slate-500 break-all bg-slate-50 rounded px-2 py-1">{p.nas_path}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {p.kind === "download" && p.url && (
          <a href={p.url} download onClick={onOpened} className={`${btn} bg-orange-500 text-white hover:bg-orange-600`}><Icon name="download" />{t("ดาวน์โหลด", "Download")}</a>
        )}
        {p.kind === "nas" && p.nas_path && (<>
          <button type="button" onClick={() => { openCanvasFolder(p.nas_path!); onOpened?.(); }} title={t("เปิดใน File Explorer (ต้องติดตั้งตัวเปิดโฟลเดอร์ครั้งเดียว) · คัดลอก path ให้ด้วย", "Open in File Explorer (needs the folder opener once) · also copies the path")}
            className={`${btn} bg-cyan-600 text-white hover:bg-cyan-700`}><Icon name="folder-open" />{t("เปิดโฟลเดอร์", "Open folder")}</button>
          <CopyPathButton paths={[{ path: p.nas_path, label: name }]} className="!h-8 !w-8" />
        </>)}
        {(how || p.howto_url) && (
          <button type="button" onClick={() => { setHowto((v) => !v); onOpened?.(); }} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 ${howto ? "bg-slate-50" : ""}`}><Icon name="info" />{t("วิธีใช้", "How to use")}</button>
        )}
      </div>

      {howto && (
        <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm text-slate-700 space-y-2">
          {how && <p className="whitespace-pre-line">{how}</p>}
          {p.howto_url && <a href={p.howto_url} className="inline-flex items-center gap-1 text-xs text-orange-600 hover:underline"><Icon name="external-link" />{t("ไปหน้าที่ใช้ใน ERP", "Open the ERP page")}</a>}
          {p.kind === "nas" && <p className="text-[11px] text-slate-500">{t("ปุ่ม \"เปิดโฟลเดอร์\" ไม่ทำงาน? ติดตั้ง \"ตัวเปิดโฟลเดอร์\" ก่อน (ไฟล์ .reg ครั้งเดียวต่อเครื่อง) หรือกดคัดลอก path แล้ววางในช่องที่อยู่ของ File Explorer", "\"Open folder\" does nothing? Install the folder opener (.reg, once per PC), or copy the path and paste it into File Explorer")}{" "}<a href="/erp-open-folder.reg" download className="underline text-cyan-700">.reg</a></p>}
        </div>
      )}

      {extra}

      {admin && ap && (
        <div className="border-t border-slate-100 pt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={admin.onSend} disabled={p.hidden} className={`${btn} bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-40`}><Icon name="send" />{t("ส่งให้พนักงาน", "Send to staff")}</button>
            <button type="button" onClick={admin.onEdit} className={`${btn} border border-slate-200 hover:bg-slate-50`} title={t("แก้", "Edit")}><Icon name="edit" /><span className="sr-only sm:not-sr-only">{t("แก้", "Edit")}</span></button>
            <button type="button" onClick={admin.onToggleHidden} className={`${btn} border border-slate-200 hover:bg-slate-50`} title={p.hidden ? t("แสดงให้พนักงาน", "Show to staff") : t("ซ่อนจากพนักงาน", "Hide from staff")}><Icon name={p.hidden ? "eye" : "eye-off"} /></button>
            <button type="button" onClick={admin.onDelete} className={`${btn} border border-slate-200 text-red-600 hover:bg-red-50`} title={t("ลบ (กู้คืนได้)", "Delete (restorable)")}><Icon name="trash" /></button>
          </div>

          {ap.recipients.length > 0 && (
            <div className="text-xs space-y-1.5">
              <button type="button" onClick={() => setShowPeople((v) => !v)} className="flex flex-wrap items-center gap-1.5 text-slate-600 hover:text-slate-900">
                <span>{t(`ส่งแล้ว ${ap.recipients.length} คน`, `Sent to ${ap.recipients.length}`)}</span>
                {(["linked", "opened", "sent"] as RecipientStatus[]).filter((s) => counts[s]).map((s) => (
                  <span key={s} className={`${chip} ${RECIPIENT_STATUS_LABEL[s].tone}`}>{t(RECIPIENT_STATUS_LABEL[s].th, RECIPIENT_STATUS_LABEL[s].en)} {counts[s]}</span>
                ))}
                <span className="text-slate-400">{showPeople ? "▴" : "▾"}</span>
              </button>
              {showPeople && (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 max-h-56 overflow-y-auto">
                  {ap.recipients.map((r) => (
                    <li key={r.user_id} className="flex items-center gap-2 px-2 py-1.5 min-w-0">
                      <span className="truncate flex-1 text-slate-700">{r.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">{fmtDate(r.reminded_at ?? r.last_sent_at, lang)}</span>
                      <span className={`${chip} shrink-0 ${RECIPIENT_STATUS_LABEL[r.status].tone}`}>{t(RECIPIENT_STATUS_LABEL[r.status].th, RECIPIENT_STATUS_LABEL[r.status].en)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {pending.length > 0 && (
                <button type="button" onClick={() => admin.onRemind(pending.map((r) => r.user_id))} className="text-orange-600 hover:underline inline-flex items-center gap-1">
                  <Icon name="bell" />{t(`ส่งเตือนอีกครั้ง (${pending.length} คนที่ยังไม่เสร็จ)`, `Remind again (${pending.length} not done)`)}
                </button>
              )}
            </div>
          )}

          {p.desktop_app && (
            <p className="text-[11px] text-slate-500">
              {t(`เชื่อมบัญชีในโปรแกรมแล้ว ${ap.linked_users.length} คน`, `${ap.linked_users.length} linked an ERP account`)}
              {ap.linked_users.length > 0 && <>: {ap.linked_users.slice(0, 8).map((u) => u.name).join(", ")}{ap.linked_users.length > 8 ? ` +${ap.linked_users.length - 8}` : ""}</>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
