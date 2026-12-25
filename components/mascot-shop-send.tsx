"use client";
/**
 * 🎀 กล่อง "ใส่ในหน้าร้าน" ของตัวละครขยับได้ — เลือกร้าน + ตำแหน่ง → ใส่ในร่างหน้าแรก (ลูกค้ายังไม่เห็น) · ย้อนกลับได้
 *   ใช้ที่: /tasks/mascot-studio (แบบง่าย) · /marketing/puppet (แบบเต็มตัว) — ต่างกันแค่ prepare (บันทึก + ทำชุดภาพ → คืนรหัส pack)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { listShops, placeInShop, type Shop } from "@/lib/mascot/shop";

const main = "inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40";

export function MascotShopSend({ lines, prepare, busy = false, onBusy }: {
  lines: { th: string; en: string }[]; /** คืนรหัสชุดภาพ · null = ยกเลิก (เช่น บันทึกไม่ผ่าน แจ้งไปแล้ว) */ prepare: (step: (text: string) => void) => Promise<string | null>; busy?: boolean; onBusy?: (v: boolean) => void;
}) {
  const t = useT(), toast = useToast();
  const [shops, setShops] = useState<Shop[] | null>(null), [err, setErr] = useState(""), [slug, setSlug] = useState(""), [banner, setBanner] = useState(true), [corner, setCorner] = useState(false);
  const [ask, setAsk] = useState(false), [sending, setSending] = useState(""), [sent, setSent] = useState<Shop | null>(null);
  useEffect(() => { let off = false; listShops().then((s) => { if (!off) { setShops(s); setSlug((v) => v || s[0]?.slug || ""); } }).catch((e) => { if (!off) { setShops([]); setErr(e instanceof Error ? e.message : ""); } }); return () => { off = true; }; }, []);
  const shop = shops?.find((s) => s.slug === slug) ?? null;
  const send = async () => {
    setAsk(false); if (!shop) return; onBusy?.(true);
    try {
      setSending(t("กำลังเตรียม…", "Preparing…")); const ref = await prepare(setSending); if (!ref) return;
      setSending(t("กำลังใส่ในหน้าร้าน…", "Adding to the shop…")); const p = await placeInShop(shop, ref, lines, { banner, corner });
      setSent(shop);
      toast.undo(t(`ใส่ในร่างหน้าแรกของ ${shop.name} แล้ว`, `Added to the home page draft of ${shop.name}`), () => p.undo().then(() => setSent(null), (e) => { toast.error(e instanceof Error ? e.message : ""); }), { ms: 12000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งไม่สำเร็จ", "Couldn't send")); } finally { setSending(""); onBusy?.(false); }
  };
  const tick = (on: boolean, set: (v: boolean) => void, label: string) => <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => set(e.target.checked)} />{label}</label>;
  if (err) return <p className="text-sm text-amber-700">{err}</p>;
  if (!shops) return <p className="text-sm text-slate-500">{t("กำลังโหลดรายชื่อร้าน…", "Loading shops…")}</p>;
  if (!shops.length) return <p className="text-sm text-slate-500">{t("ไม่มีร้านที่คุณแก้ได้", "There are no shops you can edit")}</p>;
  return (
    <div className="space-y-2.5 text-sm">
      <label className="block">{t("ร้าน", "Shop")}<select className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2" value={slug} onChange={(e) => { setSlug(e.target.value); setSent(null); }}>{shops.map((s) => <option key={s.id} value={s.slug}>{s.name}</option>)}</select></label>
      {tick(banner, setBanner, t("แบนเนอร์ในหน้าแรก", "Banner on the home page"))}{tick(corner, setCorner, t("ตัวเล็กมุมจอหน้าอื่น", "Small one in the corner of other pages"))}
      <button type="button" className={main} disabled={!shop || !!sending || (!banner && !corner) || busy} onClick={() => setAsk(true)}><Icon name={sending ? "refresh" : "send"} className={sending ? "animate-spin" : ""} />{sending || t("ใส่ในร่างของร้าน", "Add to the shop draft")}</button>
      <p className="text-xs text-slate-500">{t("ลูกค้ายังไม่เห็น จนกว่าจะกดเผยแพร่ในหน้าจัดการเว็บ", "Customers won't see it until you publish in the website manager")}</p>
      {sent && <a className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" href={`/website/${sent.slug}`} target="_blank" rel="noreferrer"><Icon name="external-link" />{t(`เปิดหน้าจัดการเว็บ ${sent.name} เพื่อดูและเผยแพร่`, `Open the ${sent.name} website manager to check and publish`)}</a>}
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={() => void send()} title={t("ใส่ในร่างหน้าแรก?", "Add to the home page draft?")} confirmText={t("ใส่ในร่าง", "Add to draft")}
        message={t(`ร้าน ${shop?.name ?? ""}: ${[banner && "แบนเนอร์หน้าแรก", corner && "ตัวเล็กมุมจอ"].filter(Boolean).join(" + ")} · แก้เฉพาะร่าง ลูกค้ายังไม่เห็น · ถ้ามีคนแก้ร่างของร้านนี้ค้างอยู่ ให้เขาบันทึกก่อน`, `Shop ${shop?.name ?? ""}: ${[banner && "home page banner", corner && "small corner mascot"].filter(Boolean).join(" + ")}. Only the draft changes; customers won't see it. If someone is editing this shop's draft, ask them to save first`)} />
    </div>
  );
}
