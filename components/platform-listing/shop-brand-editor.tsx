"use client";

/**
 * ช่องแบรนด์ในหน้าดูก่อนลงสินค้า (ของกลาง · เจ้าของเลือก 2026-12-14 ข้อ B/D) — ใช้ร่วม Shopee + Lazada (ห้ามทำช่องแบรนด์เองต่อร้าน)
 * --------------------------------------------------------------------------
 * ShopBrandEditor: โชว์แบรนด์ที่จะส่ง + มาจากไหน · ปุ่ม อัตโนมัติ / ไม่มีแบรนด์ · ตัวเลือกเสริมต่อร้าน:
 *   pick = ดรอปดาวน์จากรายชื่อแบรนด์ที่ร้านรับ (Shopee · ตามหมวด) · type = พิมพ์ชื่อเอง (Lazada)
 *   ค่าเก็บในร่างของร้านนั้น (extra.shopee_brand / extra.lazada_brand) — ผู้เรียกบันทึก + ย้อนกลับ (toast.undo) · แบรนด์ใน ERP ไม่เปลี่ยน
 * ShopAccountLine: แถว "ส่งไปร้าน" — บัญชีร้านที่จะใช้ (ขายผ่านร้านของแบรนด์อื่นได้ · lib/shop-host-brand) กันส่งผิดร้าน · ใช้ในหน้าดูก่อนส่งทุกร้าน
 * ใช้ที่: shopee-create-preview · lazada-create-preview · tiktok-create-preview (แถวร้าน)
 */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { ShopAccount } from "@/lib/shop-host-brand";

const chip = (on: boolean) => `h-7 rounded-md border px-2 text-xs disabled:opacity-50 ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`;

export type ShopBrandMode = "auto" | "none" | "pick" | "name";

export function ShopBrandEditor({ value, noBrand, src, mode, canEdit, saving, onAuto, onNone, noneLabel, autoTitle, pick, type, warning, hint }: {
  /** ชื่อแบรนด์ที่จะส่ง (noBrand = ไม่มีแบรนด์) */
  value: string; noBrand: boolean; src: string; mode: ShopBrandMode;
  canEdit: boolean; saving: boolean;
  onAuto: () => void; onNone: () => void;
  /** ชื่อปุ่มไม่มีแบรนด์ (ไม่ส่ง = "ไม่มีแบรนด์") */
  noneLabel?: string; autoTitle?: string;
  /** ดรอปดาวน์เลือกจากรายชื่อที่ร้านรับ · options ว่าง = โชว์ emptyText */
  pick?: { options: { value: string; label: string }[]; current: string | null; placeholder: string; emptyText?: string; onPick: (value: string) => void };
  /** พิมพ์ชื่อเอง */
  type?: { current: string | null; placeholder: string; onSave: (name: string) => void };
  /** ป้ายเตือนเหลือง (เช่น ร้านเคยปัดแบรนด์นี้) */
  warning?: ReactNode;
  /** ข้อความช่วยใต้ปุ่ม */
  hint?: ReactNode;
}) {
  const t = useT();
  const [typing, setTyping] = useState(false);
  const [val, setVal] = useState("");
  const submit = () => { const v = val.trim(); if (!v || !type) return; setTyping(false); type.onSave(v); };
  return (
    <div className="min-w-0">
      <div className={`text-sm ${noBrand ? "text-amber-700" : "text-slate-800"}`}>{noBrand ? (noneLabel ?? t("ไม่มีแบรนด์", "No brand")) : value}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก", "From")}: {src}</div>
      {warning && <div className="mt-1 flex items-start gap-1 text-[11px] text-amber-700"><Icon name="warning" /> <span>{warning}</span></div>}
      {canEdit && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={saving || mode === "auto"} onClick={onAuto} className={chip(mode === "auto")} title={autoTitle}>{t("อัตโนมัติ", "Auto")}</button>
          <button type="button" disabled={saving || mode === "none"} onClick={onNone} className={chip(mode === "none")}>{noneLabel ?? t("ไม่มีแบรนด์", "No brand")}</button>
          {pick && (pick.options.length
            ? (
              <select value={mode === "pick" ? pick.current ?? "" : ""} disabled={saving} onChange={(e) => { if (e.target.value) pick.onPick(e.target.value); }}
                aria-label={pick.placeholder}
                className={`h-7 max-w-full rounded-md border px-1.5 text-xs disabled:opacity-50 sm:max-w-72 ${mode === "pick" ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>
                <option value="">{pick.placeholder}</option>
                {pick.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )
            : pick.emptyText ? <span className="text-[11px] text-slate-400">{pick.emptyText}</span> : null)}
          {type && (!typing
            ? <button type="button" disabled={saving} onClick={() => { setVal(mode === "name" ? type.current ?? "" : noBrand ? "" : value); setTyping(true); }} className={chip(mode === "name")}>{mode === "name" ? t("แก้ชื่อ", "Edit name") : t("พิมพ์ชื่อ", "Type a name")}</button>
            : (
              <span className="flex w-full items-center gap-1.5 sm:w-auto">
                <input autoFocus value={val} maxLength={120} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") setTyping(false); }}
                  placeholder={type.placeholder} className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-xs focus:outline-none focus:ring-2 focus:ring-violet-400 sm:w-56 sm:flex-none" />
                <button type="button" disabled={saving || !val.trim()} onClick={submit} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
                <button type="button" onClick={() => setTyping(false)} className="h-7 rounded-md px-1.5 text-xs text-slate-500 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
              </span>
            ))}
        </div>
      )}
      {hint && <div className="mt-1.5 flex items-start gap-1 text-[11px] leading-snug text-slate-400"><Icon name="info" /> <span>{hint}</span></div>}
    </div>
  );
}

/** แถว "ส่งไปร้าน" (ข้อ D) — แสดงในกริดแถวของหน้าดูก่อนส่ง (ป้าย 7rem + ค่า) */
export function ShopAccountLine({ account, platformName }: { account: ShopAccount | null | undefined; platformName: string }) {
  const t = useT();
  if (!account?.brand_id) return null;
  const shop = account.shop_name || t(`ร้าน ${platformName} ของ ${account.brand_name ?? "—"}`, `${account.brand_name ?? "—"}'s ${platformName} shop`);
  return (
    <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <span className="flex items-center gap-1 text-xs text-slate-500"><Icon name="store" /> {t("ส่งไปร้าน", "Shop")}</span>
      <div className="min-w-0">
        <div className="text-sm text-slate-800">{shop}</div>
        <div className={`mt-0.5 text-[11px] ${account.via_host ? "text-violet-700" : "text-slate-400"}`}>
          {account.via_host
            ? t(`บัญชีร้านของ ${account.brand_name ?? "—"} — ตั้งที่หน้าแบรนด์ ${account.product_brand_name ?? "—"} (ขายผ่านร้านของแบรนด์)`, `${account.brand_name ?? "—"}'s shop account — set on brand ${account.product_brand_name ?? "—"} (sell through another brand's shop)`)
            : t(`บัญชีร้านของแบรนด์ ${account.brand_name ?? "—"}`, `${account.brand_name ?? "—"}'s own shop account`)}
        </div>
      </div>
    </div>
  );
}
