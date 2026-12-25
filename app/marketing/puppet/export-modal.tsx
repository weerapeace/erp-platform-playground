"use client";
/** ส่งออก: วิดีโอ / GIF / รูปนิ่ง (ดาวน์โหลด) · ส่งเข้าสตูดิโอวิดีโอโปรโมท (พื้นใส วนได้) */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { RangeInput } from "@/components/range-input";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { createPromoProject, getPromoProject, listPromoProjects, updatePromoProject, uploadPromoFile } from "@/lib/promo-video/client";
import { newElId, type PromoElement } from "@/lib/promo-video/elements";
import { canRecordVideo, downloadBlob } from "@/lib/promo-video/media";
import { PROMO_MAX_SCENES, type PromoProject } from "@/lib/promo-video/types";
import { OUT_SIZES, exportGif, exportSheet, exportStill, exportVideo, outLength, type OutSize } from "@/lib/puppet2d/export";
import type { Srcs } from "@/lib/puppet2d/images";
import type { PuppetDoc } from "@/lib/puppet2d/types";
import { btnLine, btnMain, chip, field, lab } from "./ui";

type Kind = "video" | "gif" | "png" | "promo";
const RATIO: Record<string, number> = { "9:16": 9 / 16, "4:5": 4 / 5, "1:1": 1, "16:9": 16 / 9 };

export function ExportModal({ doc, srcs, name, time, canEdit, onClose }: { doc: PuppetDoc; srcs: Srcs; name: string; time: number; canEdit: boolean; onClose: () => void }) {
  const t = useT(), toast = useToast();
  const [kind, setKind] = useState<Kind>("video"), [size, setSize] = useState<OutSize>("9:16"), [bg, setBg] = useState("#ffffff"), [clear, setClear] = useState(true), [loops, setLoops] = useState(3);
  const [pct, setPct] = useState<number | null>(null), [err, setErr] = useState<string | null>(null), [sent, setSent] = useState<string | null>(null);
  const [rows, setRows] = useState<PromoProject[] | null>(null), [target, setTarget] = useState("");
  const abort = useRef<AbortController | null>(null); useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { if (kind === "promo" && !rows) listPromoProjects().then(setRows).catch((e: Error) => { setRows([]); setErr(e.message); }); }, [kind, rows]);
  const busy = pct != null, file = (name.trim() || "puppet").replace(/[\\/:*?"<>|]+/g, "-"), sec = outLength(doc, kind === "video" ? loops : 1);

  const go = async () => {
    setErr(null); setSent(null); setPct(0);
    const ac = new AbortController(); abort.current = ac; const o = { size, bg, loops, signal: ac.signal, onProgress: (p: number) => { if (!ac.signal.aborted) setPct(p); } };
    try {
      if (kind === "video") { const r = await exportVideo(doc, srcs, o); downloadBlob(r.blob, `${file}.${r.ext}`); }
      else if (kind === "gif") downloadBlob(await exportGif(doc, srcs, o), `${file}.gif`);
      else if (kind === "png") downloadBlob(await exportStill(doc, srcs, time, size, clear ? null : bg), `${file}.png`);
      else {
        const s = await exportSheet(doc, srcs, (p) => setPct(p * 0.6)); if (ac.signal.aborted) return;
        const key = await uploadPromoFile(s.file, "promo-video-sprite"); setPct(0.9); if (ac.signal.aborted) return;
        const add = (aspect: string): PromoElement => { const r = RATIO[aspect] ?? 9 / 16, h = 0.62; return { id: newElId(), kind: "image", image_key: key, name: name.trim().slice(0, 60) || undefined, x: 0.5, y: 0.65, h, w: Math.min(0.95, (h * s.aspect) / r), anim: "fade", at: 0, sprite: { cols: s.cols, n: s.n, fps: s.fps } }; };
        let id = target;
        if (id) {   // ใส่ในฉากแรกของงานที่มีอยู่ (อ่านล่าสุดก่อน ไม่ทับของคนอื่น)
          const p = await getPromoProject(id), sc = p.scenes.length ? p.scenes : [{ id: newElId(), template_key: p.template_key, item_ids: null, duration: null }];
          await updatePromoProject(id, { scenes: sc.slice(0, PROMO_MAX_SCENES).map((x, i) => (i ? x : { ...x, elements: [...(x.elements ?? []), add(p.aspect)] })) });
        } else {
          const p = await createPromoProject({ name: name.trim() || t("ตัวละครขยับได้", "Moving character"), template_key: "pop", aspect: "9:16", texts: {} }); id = p.id;
          await updatePromoProject(id, { scenes: [{ id: newElId(), template_key: "pop", item_ids: null, duration: Math.max(3, Math.min(15, Math.round(sec * 2 * 100) / 100)), elements: [add("9:16")] }] });
        }
        setSent(id); toast.success(t("ส่งเข้าสตูดิโอวิดีโอแล้ว", "Sent to the video studio")); return;
      }
      toast.success(t("สร้างไฟล์เสร็จแล้ว", "File created"));
    } catch (e) { if ((e as Error).name !== "AbortError") setErr(`${t("ส่งออกไม่สำเร็จ", "Export failed")}: ${(e as Error).message}`); }
    finally { setPct(null); }
  };
  const noVideo = kind === "video" && !canRecordVideo();
  return (
    <ERPModal open onClose={() => { abort.current?.abort(); onClose(); }} title={t("ส่งออก", "Export")} size="md" closeOnBackdrop={!busy}
      footer={busy ? <button className={btnLine} onClick={() => { abort.current?.abort(); setPct(null); }}>{t("ยกเลิก", "Cancel")}</button> : <><button className={btnLine} onClick={onClose}>{t("ปิด", "Close")}</button><button className={btnMain} disabled={noVideo || (kind === "promo" && !canEdit)} onClick={() => void go()}>{kind === "promo" ? t("ส่งเข้าสตูดิโอวิดีโอ", "Send to video studio") : t("สร้างไฟล์", "Create file")}</button></>}>
      <div className="space-y-4 text-[13px] text-[var(--ui-text)]">
        <ScrollTabs fill activeKey={kind} onChange={(k) => { if (!busy) { setKind(k as Kind); setErr(null); } }} items={[{ key: "video", label: t("วิดีโอ", "Video"), icon: "movie" }, { key: "gif", label: "GIF", icon: "refresh" }, { key: "png", label: t("รูปนิ่ง", "Still"), icon: "photo" }, { key: "promo", label: t("วิดีโอโปรโมท", "Promo video"), icon: "upload" }]} />
        <fieldset disabled={busy} className="space-y-4">
          {kind !== "promo" && <div><div className={lab}>{t("ขนาดภาพ", "Size")}</div><div className="mt-1 flex flex-wrap gap-2">{OUT_SIZES.map((s) => <button key={s} type="button" className={chip(size === s)} aria-pressed={size === s} onClick={() => setSize(s)}>{s === "fit" ? t("พอดีตัวละคร", "Fit character") : s}</button>)}</div></div>}
          {kind === "png" && <ToggleSwitch on={clear} onChange={setClear} label={t("พื้นใส", "Transparent background")} />}
          {kind !== "promo" && !(kind === "png" && clear) && <div><div className={`${lab} mb-1`}>{t("สีพื้นหลัง", "Background colour")}</div><ColorFamilyPicker set="general" value={{ color: bg, th: bg, en: bg }} allowClear={false} onChange={(v) => { if (v) setBg(v.color); }} /></div>}
          {kind === "video" && <RangeInput label={t("เล่นวนกี่รอบ", "Number of loops")} min={1} max={10} step={1} value={loops} onChange={setLoops} />}
          {kind === "promo" && <><p>{t("ตัวละครจะเข้าไปเป็นชิ้นหนึ่งในวิดีโอ พื้นใส ขยับวนไปเรื่อย ๆ ลากย้ายและย่อขยายต่อได้", "The character becomes a movable, resizable piece in the video with a transparent background, looping.")}</p>
            <label className={lab}>{t("ใส่ในงาน", "Add to")}<select className={`${field} mt-1`} value={target} onChange={(e) => setTarget(e.target.value)}><option value="">{t("สร้างงานวิดีโอใหม่", "New video project")}</option>{(rows ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label></>}
          {(kind === "video" || kind === "gif") && <p className="text-[12px] text-[var(--ui-text-3)]">{t(`ยาว ${sec.toFixed(1)} วินาที`, `${sec.toFixed(1)} seconds`)}{kind === "video" && ` · ${t("อัดตามเวลาจริง เปิดหน้านี้ไว้จนเสร็จ", "recorded in real time, keep this page open")}`}</p>}
        </fieldset>
        {noVideo && <p role="alert">{t("เบราว์เซอร์นี้อัดวิดีโอไม่ได้ ใช้ GIF แทนได้", "This browser can't record video. Use GIF instead.")}</p>}
        {busy && <div role="status">{t("กำลังสร้าง…", "Working…")} {Math.round((pct ?? 0) * 100)}%<div className="mt-1 h-2 overflow-hidden rounded bg-[var(--ui-raised)]"><div className="h-full bg-[var(--ui-accent)]" style={{ width: `${(pct ?? 0) * 100}%` }} /></div></div>}
        {err && <div role="alert" className="rounded-lg bg-[var(--ui-danger-bg)] p-3">{err}</div>}
        {sent && <Link className={`${btnLine} w-full`} href={`/marketing/promo-video?id=${sent}`} target="_blank">{t("เปิดงานวิดีโอ", "Open the video project")}</Link>}
      </div>
    </ERPModal>
  );
}
