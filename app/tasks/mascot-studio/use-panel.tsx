"use client";

/** 🎀 ขั้น 4: ส่งเข้าร่างหน้าแรกของร้าน (ลูกค้ายังไม่เห็น จนกว่าจะเผยแพร่ในหน้าจัดการเว็บ) · เก็บเป็นไฟล์ภาพเคลื่อนไหวพื้นใส / วิดีโอ */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { ColorInput } from "@/components/color-picker";
import { canRecordVideo, downloadBlob } from "@/lib/promo-video/media";
import type { MascotPose } from "@/lib/mascot/engine";
import type { MascotDoc, MascotPub } from "@/lib/mascot/rig";
import { clipSeconds, makeVideo, makeWebp } from "./export";
import { packForm } from "./pictures";
import { listShops, placeInShop, publishPack, type Shop } from "./store";

const box = "space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 text-sm";
const main = "inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40";
const ALL: MascotPose[] = ["wave", "wink", "jump", "shake"];

export function UsePanel({ id, name, doc, noWave, canEdit, dirty, save, onPublished }: { id: string; name: string; doc: MascotDoc; noWave: boolean; canEdit: boolean; dirty: boolean; save: () => Promise<boolean>; onPublished: (pub: MascotPub, version: number) => void }) {
  const t = useT(), toast = useToast();
  const [shops, setShops] = useState<Shop[] | null>(null), [shopErr, setShopErr] = useState(""), [slug, setSlug] = useState(""), [banner, setBanner] = useState(true), [corner, setCorner] = useState(false);
  const [ask, setAsk] = useState(false), [sending, setSending] = useState(""), [sent, setSent] = useState<Shop | null>(null);
  const [kind, setKind] = useState<"webp" | "mp4">("webp"), [height, setHeight] = useState(720), [bg, setBg] = useState("#ffffff"), [poses, setPoses] = useState<MascotPose[]>(() => ALL.filter((p) => doc.play.poses[p].on && !(p === "wave" && noWave))), [pct, setPct] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { let off = false; if (canEdit) listShops().then((s) => { if (!off) { setShops(s); setSlug((v) => v || s[0]?.slug || ""); } }).catch((e) => { if (!off) { setShops([]); setShopErr(e instanceof Error ? e.message : ""); } }); return () => { off = true; }; }, [canEdit]);
  useEffect(() => () => abort.current?.abort(), []);
  const shop = shops?.find((s) => s.slug === slug) ?? null;
  const LABEL: Record<MascotPose, string> = { wave: t("โบกมือ", "Wave"), wink: t("ขยิบตา", "Wink"), jump: t("กระโดด", "Jump"), shake: t("ส่ายหัว", "Shake head") };
  const send = async () => {
    setAsk(false); if (!shop) return;
    try {
      if (dirty) { setSending(t("กำลังบันทึก…", "Saving…")); if (!(await save())) return; }
      setSending(t("กำลังทำภาพสำหรับเว็บ…", "Preparing the web pictures…")); const r = await publishPack(id, await packForm(doc)); onPublished(r.pub, r.version);
      setSending(t("กำลังใส่ในหน้าร้าน…", "Adding to the shop…")); const p = await placeInShop(shop, r.pub.ref, doc.lines, { banner, corner });
      setSent(shop);
      toast.undo(t(`ใส่ในร่างหน้าแรกของ ${shop.name} แล้ว`, `Added to the home page draft of ${shop.name}`), () => p.undo().then(() => setSent(null), (e) => { toast.error(e instanceof Error ? e.message : ""); }), { ms: 12000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งไม่สำเร็จ", "Couldn't send")); } finally { setSending(""); }
  };
  const make = async () => {
    const a = new AbortController(); abort.current = a; setPct(0);
    const o = { poses, height, bg, signal: a.signal, onProgress: (p: number) => setPct(Math.round(p * 100)) }, file = (name || "mascot").replace(/[\\/:*?"<>|]+/g, " ").trim();
    try {
      if (kind === "webp") downloadBlob(await makeWebp(doc, o), `${file}.webp`);
      else { const v = await makeVideo(doc, o); if (!a.signal.aborted) { downloadBlob(v.blob, `${file}.${v.ext}`); if (v.ext !== "mp4") toast.info(t("เบราว์เซอร์นี้ได้ไฟล์ WebM แทน MP4 · อยากได้ MP4 ใช้ Chrome รุ่นใหม่", "This browser made a WebM instead of an MP4. Use a recent Chrome for MP4")); } }
    } catch (e) { if (!a.signal.aborted) toast.error(e instanceof Error ? e.message : t("ทำไฟล์ไม่สำเร็จ", "Couldn't make the file")); } finally { setPct(null); }
  };
  const seg = (on: boolean) => `flex-1 rounded-lg border px-2 py-1.5 ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white"}`;
  const tick = (on: boolean, set: (v: boolean) => void, label: string) => <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => set(e.target.checked)} />{label}</label>;
  return (<>
    {canEdit && <section className={box}>
      <h3 className="font-semibold">{t("ใส่ในหน้าร้าน", "Put it in a shop")}</h3>
      {shopErr ? <p className="text-amber-700">{shopErr}</p> : !shops ? <p className="text-slate-500">{t("กำลังโหลดรายชื่อร้าน…", "Loading shops…")}</p> : !shops.length ? <p className="text-slate-500">{t("ไม่มีร้านที่คุณแก้ได้", "There are no shops you can edit")}</p> : <>
        <label className="block">{t("ร้าน", "Shop")}<select className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2" value={slug} onChange={(e) => { setSlug(e.target.value); setSent(null); }}>{shops.map((s) => <option key={s.id} value={s.slug}>{s.name}</option>)}</select></label>
        {tick(banner, setBanner, t("แบนเนอร์ในหน้าแรก", "Banner on the home page"))}{tick(corner, setCorner, t("ตัวเล็กมุมจอหน้าอื่น", "Small one in the corner of other pages"))}
        <button type="button" className={main} disabled={!shop || !!sending || (!banner && !corner) || pct !== null} onClick={() => setAsk(true)}><Icon name={sending ? "refresh" : "send"} className={sending ? "animate-spin" : ""} />{sending || t("ใส่ในร่างของร้าน", "Add to the shop draft")}</button>
        <p className="text-xs text-slate-500">{t("ลูกค้ายังไม่เห็น จนกว่าจะกดเผยแพร่ในหน้าจัดการเว็บ", "Customers won't see it until you publish in the website manager")}</p>
        {sent && <a className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" href={`/website/${sent.slug}`} target="_blank" rel="noreferrer"><Icon name="external-link" />{t(`เปิดหน้าจัดการเว็บ ${sent.name} เพื่อดูและเผยแพร่`, `Open the ${sent.name} website manager to check and publish`)}</a>}
      </>}
    </section>}
    <section className={box}>
      <h3 className="font-semibold">{t("เก็บเป็นไฟล์", "Save as a file")}</h3>
      <div className="flex gap-1.5"><button type="button" aria-pressed={kind === "webp"} className={seg(kind === "webp")} onClick={() => setKind("webp")}>{t("ภาพขยับพื้นใส", "Transparent animation")}</button><button type="button" aria-pressed={kind === "mp4"} disabled={!canRecordVideo()} className={`${seg(kind === "mp4")} disabled:opacity-40`} onClick={() => setKind("mp4")}>{t("วิดีโอ MP4", "MP4 video")}</button></div>
      <p className="text-xs text-slate-500">{kind === "webp" ? t("ไฟล์ WebP วางบนเว็บหรือซ้อนบนภาพได้ เล่นวนเอง", "A WebP file for websites or placing over pictures. It loops by itself") : t("สำหรับลงโซเชียล · วิดีโอต้องมีสีพื้น", "For social media. Videos need a background colour")}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">{ALL.map((p) => <label key={p} className={`flex items-center gap-1.5 ${p === "wave" && noWave ? "opacity-40" : ""}`}><input type="checkbox" className="h-4 w-4" disabled={p === "wave" && noWave} checked={poses.includes(p)} onChange={(e) => setPoses(ALL.filter((x) => (x === p ? e.target.checked : poses.includes(x))))} />{LABEL[p]}</label>)}</div>
      <label className="flex items-center gap-2"><span className="flex-1">{t("ความสูงภาพ", "Picture height")}</span><select className="rounded-lg border border-slate-200 bg-white px-2 py-1.5" value={height} onChange={(e) => setHeight(+e.target.value)}>{[480, 720, 1080].map((h) => <option key={h} value={h}>{h} px</option>)}</select></label>
      {kind === "mp4" && <div className="flex items-center gap-2"><span className="flex-1">{t("สีพื้น", "Background")}</span><ColorInput value={bg} onChange={(c) => setBg(c || "#ffffff")} /></div>}
      <button type="button" className={main} disabled={!poses.length || !!sending} onClick={() => (pct === null ? void make() : abort.current?.abort())}><Icon name={pct === null ? "download" : "x"} />{pct === null ? t(`ทำไฟล์ (${clipSeconds(poses, doc.play.speed).toFixed(1)} วินาที)`, `Make the file (${clipSeconds(poses, doc.play.speed).toFixed(1)} s)`) : t(`กำลังทำ ${pct}% · กดเพื่อหยุด`, `Working ${pct}% · tap to stop`)}</button>
      {pct !== null && kind === "mp4" && <p className="text-xs text-amber-700">{t("เปิดหน้านี้ค้างไว้จนเสร็จ ถ้าสลับแท็บต้องอัดใหม่", "Keep this page in view until it finishes. Switching tabs means recording again")}</p>}
      {pct !== null && <div className="h-1.5 overflow-hidden rounded bg-slate-100"><div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} /></div>}
    </section>
    <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={() => void send()} title={t("ใส่ในร่างหน้าแรก?", "Add to the home page draft?")} confirmText={t("ใส่ในร่าง", "Add to draft")}
      message={t(`ร้าน ${shop?.name ?? ""}: ${[banner && "แบนเนอร์หน้าแรก", corner && "ตัวเล็กมุมจอ"].filter(Boolean).join(" + ")} · แก้เฉพาะร่าง ลูกค้ายังไม่เห็น · ถ้ามีคนแก้ร่างของร้านนี้ค้างอยู่ ให้เขาบันทึกก่อน`, `Shop ${shop?.name ?? ""}: ${[banner && "home page banner", corner && "small corner mascot"].filter(Boolean).join(" + ")}. Only the draft changes; customers won't see it. If someone is editing this shop's draft, ask them to save first`)} />
  </>);
}
