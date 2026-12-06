"use client";
/**
 * คลังไฟล์: ป๊อป "ย่อไซส์" (เจ้าของเลือก 2026-12-06 · แบบตามตัวอย่าง + ข้อเสนอ 1-4)
 *   แบบตั้งต้น เว็บ/ใหญ่/เล็ก + กำหนดเอง · รูปแบบไฟล์ · แทนที่ (ต้นฉบับเก็บในประวัติ) หรือเพิ่มสำเนา
 *   ดูก่อนกด: ขนาดเดิม → ใหม่ · ประหยัด · ข้ามไฟล์ที่เล็กอยู่แล้ว · จำตัวเลือกล่าสุดต่อคน (useUserPref)
 *   กดย่อ → ปิดป๊อปทันที งานวิ่งเบื้องหลัง (ของกลาง runBackgroundTask) · จบแล้วมีปุ่ม "ย้อนกลับทั้งชุด"
 * ตัวย่อ: lib/image-library-resize · ต้นฉบับ/กู้คืน: lib/asset-file-versions-server ผ่าน /api/assets/[id]/replace + /versions
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useUserPref } from "@/lib/use-user-pref";
import { fetchR2Blob } from "@/lib/r2-image";
import { runBackgroundTask } from "@/lib/background-tasks";
import { triggerRefresh } from "@/lib/refresh-bus";
import type { AssetRow } from "@/app/api/assets/shared";
import {
  RESIZE_PRESETS, DEFAULT_RESIZE_SETTINGS, parseResizeSettings, effectiveResize, resizableType, looksAlreadySmall,
  resizeLibraryImage, fmtBytes, newResizeBatchId, type ResizeSettings, type ResizeFormat,
} from "@/lib/image-library-resize";

const PREVIEW_MAX = 24;

type PreviewRow = { status: "wait" | "calc" | "ok" | "skip" | "error"; newSize?: number; note?: string };

type ResizeAsset = Pick<AssetRow, "id" | "title" | "file_name" | "url" | "asset_type" | "content_type" | "ext" | "size_bytes" | "width" | "height" | "source" | "tags" | "collection_id">;

export function ResizeModal({ assets, actor, onClose, onStarted }: {
  assets: ResizeAsset[]; actor: string | null; onClose: () => void;
  /** เริ่มงานแล้ว (ป๊อปปิด) — เช่น ล้างการเลือก */
  onStarted?: () => void;
}) {
  const t = useT();
  const [settings, setSettings] = useUserPref<ResizeSettings>("asset_resize_settings", DEFAULT_RESIZE_SETTINGS, parseResizeSettings);
  const set = (p: Partial<ResizeSettings>) => setSettings({ ...settings, ...p });
  const eff = effectiveResize(settings);

  const images = useMemo(() => assets.filter((a) => resizableType(a)), [assets]);
  const nonImages = assets.length - images.length;

  // ── ดูตัวอย่าง: ย่อจริง 24 ไฟล์แรกในเครื่อง (ยังไม่บันทึก) · ที่เหลือประมาณจากสัดส่วนเฉลี่ย ──
  const blobs = useRef(new Map<string, Blob>());
  const [preview, setPreview] = useState<Record<string, PreviewRow>>({});
  const key = JSON.stringify([settings.preset, eff.px, eff.quality, eff.maxKb, settings.format]);
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const list = images.slice(0, PREVIEW_MAX);
      setPreview(Object.fromEntries(list.map((a) => [a.id, { status: "wait" } as PreviewRow])));
      for (const a of list) {
        if (!alive) return;
        setPreview((p) => ({ ...p, [a.id]: { status: "calc" } }));
        try {
          let b = blobs.current.get(a.id);
          if (!b) { b = await fetchR2Blob(a.url); blobs.current.set(a.id, b); }
          const r = await resizeLibraryImage(b, a.file_name || a.title, resizableType(a)!, settings);
          if (!alive) return;
          setPreview((p) => ({ ...p, [a.id]: r.kind === "ok" ? { status: "ok", newSize: r.file.size, note: r.note } : { status: "skip", note: r.note } }));
        } catch {
          if (alive) setPreview((p) => ({ ...p, [a.id]: { status: "error", note: t("โหลดรูปไม่ได้", "Could not load") } }));
        }
      }
    };
    const h = setTimeout(() => void run(), 250);
    return () => { alive = false; clearTimeout(h); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, images]);

  const sum = useMemo(() => {
    let oldB = 0, newB = 0, skip = 0, todo = 0, done = 0;
    for (const a of images.slice(0, PREVIEW_MAX)) {
      const p = preview[a.id];
      if (!p || p.status === "wait" || p.status === "calc") continue;
      done++;
      if (p.status === "ok") { oldB += a.size_bytes ?? 0; newB += p.newSize ?? 0; todo++; } else skip++;
    }
    const rest = images.slice(PREVIEW_MAX);
    const restSmall = rest.filter((a) => looksAlreadySmall(a, eff)).length;
    const ratio = oldB > 0 ? newB / oldB : 0.25;
    const restBig = rest.filter((a) => !looksAlreadySmall(a, eff));
    const restOld = restBig.reduce((s, a) => s + (a.size_bytes ?? 0), 0);
    return {
      saved: oldB - newB + restOld * (1 - ratio), estimated: rest.length > 0,
      skip: skip + restSmall, todo: todo + restBig.length, calculating: done < Math.min(images.length, PREVIEW_MAX),
    };
  }, [preview, images, eff]);

  const start = () => {
    const list = images.filter((a) => {
      const p = preview[a.id];
      if (p) return p.status !== "skip";
      return !looksAlreadySmall(a, eff);
    });
    if (!list.length) { onClose(); return; }
    const snap = { ...settings };
    const cache = blobs.current;
    const batchId = newResizeBatchId();
    const target = snap.target;
    onClose(); onStarted?.();
    runBackgroundTask({
      label: t(`ย่อไซส์ ${list.length} รูป`, `Resizing ${list.length} images`), total: list.length, icon: "i:minimize", keepOnDone: true, keepOnError: true,
      run: async (report) => {
        let ok = 0, skipped = 0, saved = 0;
        const failed: string[] = [];
        const undo: { id: string; versionId?: string; copyId?: string }[] = [];
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          report(i, list.length, a.title);
          try {
            const blob = cache.get(a.id) ?? await fetchR2Blob(a.url);
            const r = await resizeLibraryImage(blob, a.file_name || a.title, resizableType(a)!, snap);
            cache.delete(a.id);
            if (r.kind !== "ok") { skipped++; continue; }
            const fd = new FormData();
            fd.append("file", r.file); fd.append("width", String(r.width)); fd.append("height", String(r.height));
            if (actor) fd.append("actor", actor);
            if (target === "replace") {
              fd.append("reason", "resize"); fd.append("batch_id", batchId);
              const res = await apiFetch(`/api/assets/${a.id}/replace`, { method: "POST", body: fd });
              const j = await res.json().catch(() => ({}));
              if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
              undo.push({ id: a.id, versionId: j.version_id });
              saved += Math.max(0, (a.size_bytes ?? blob.size) - r.file.size);
            } else {
              // เพิ่มสำเนา: อยู่อัลบั้ม/แท็ก/ที่มาเดียวกับต้นฉบับ
              const dr = await apiFetch(`/api/assets/${a.id}`).then((x) => x.json()).catch(() => null);
              const det = (dr?.data ?? {}) as { collection_ids?: string[]; brand_id?: string | null };
              fd.append("title", `${a.title} (${t("ย่อ", "resized")})`);
              fd.append("source", a.source || "upload");
              const cols = det.collection_ids?.length ? det.collection_ids : a.collection_id ? [a.collection_id] : [];
              if (cols.length) fd.append("collection_ids", JSON.stringify(cols));
              if (a.tags?.length) fd.append("tags", a.tags.join(","));
              if (det.brand_id) fd.append("brand_id", det.brand_id);
              const res = await apiFetch(`/api/assets`, { method: "POST", body: fd });
              const j = await res.json().catch(() => ({}));
              if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
              if (j.data?.id) undo.push({ id: a.id, copyId: j.data.id });
            }
            ok++;
          } catch (e) {
            failed.push(`${a.title}: ${e instanceof Error ? e.message : "ผิดพลาด"}`);
          }
        }
        report(list.length, list.length);
        triggerRefresh();
        const parts = [
          target === "replace" ? t(`ย่อแล้ว ${ok} รูป · ประหยัด ${fmtBytes(saved)}`, `Resized ${ok} · saved ${fmtBytes(saved)}`) : t(`เพิ่มสำเนา ${ok} รูป`, `Added ${ok} copies`),
          skipped ? t(`ข้าม ${skipped} (เล็กอยู่แล้ว)`, `skipped ${skipped} (already small)`) : "",
          failed.length ? t(`ไม่สำเร็จ ${failed.length}: `, `failed ${failed.length}: `) + failed.slice(0, 3).join(" · ") + (failed.length > 3 ? " …" : "") : "",
        ].filter(Boolean);
        return {
          ok, fail: failed.length, message: parts.join(" · "),
          action: undo.length ? { label: t("ย้อนกลับทั้งชุด", "Undo all"), run: () => undoResizeBatch(undo, actor, t) } : undefined,
        };
      },
    });
  };

  const seg = (on: boolean) => `h-8 px-3 rounded-lg border text-[13px] ${on ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`;
  const FORMATS: { key: ResizeFormat; label: string; en: string }[] = [
    { key: "auto", label: "อัตโนมัติ", en: "Auto" }, { key: "keep", label: "คงเดิม", en: "Keep" },
    { key: "jpeg", label: "JPEG", en: "JPEG" }, { key: "webp", label: "WebP", en: "WebP" },
  ];

  return (
    <ERPModal open onClose={onClose} size="lg"
      title={`${t("ย่อไซส์", "Resize")} ${images.length} ${t("รูป", "images")}`}
      footer={
        <div className="flex flex-wrap items-center gap-2 w-full">
          <span className="text-[13px] text-slate-600 mr-auto">
            {t("รวมประหยัด", "Total saved")} <b className="text-emerald-700">{sum.estimated ? "~" : ""}{fmtBytes(sum.saved)}</b>
            {sum.skip > 0 && <> · {t("ข้าม", "skip")} {sum.skip}</>}
            {sum.calculating && <span className="text-slate-400"> · {t("กำลังคำนวณ…", "calculating…")}</span>}
          </span>
          <button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={start} disabled={!images.length || (sum.todo === 0 && !sum.calculating)}
            className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">
            {settings.target === "copy" ? t(`ทำสำเนาย่อ ${sum.todo} รูป`, `Make ${sum.todo} resized copies`) : t(`ย่อ ${sum.todo} รูป`, `Resize ${sum.todo}`)}
          </button>
        </div>
      }>
      <div className="space-y-3 text-[13px]">
        <div>
          <p className="text-[12px] text-slate-500 mb-1">{t("ขนาด (ด้านยาวสุด)", "Size (long side)")}</p>
          <div className="flex flex-wrap gap-1.5">
            {RESIZE_PRESETS.map((p) => (
              <button key={p.key} type="button" title={t(p.hint, p.hintEn)} onClick={() => set({ preset: p.key })} className={seg(settings.preset === p.key)}>
                {t(p.label, p.en)} {p.px.toLocaleString()}px
              </button>
            ))}
            <button type="button" onClick={() => set({ preset: "custom" })} className={seg(settings.preset === "custom")}>{t("กำหนดเอง", "Custom")}</button>
          </div>
          {settings.preset === "custom" && (
            <div className="mt-2 grid grid-cols-3 gap-2 max-sm:grid-cols-1">
              <label className="block"><span className="text-[11px] text-slate-500">{t("ด้านยาวไม่เกิน (px)", "Max long side (px)")}</span>
                <input type="number" min={200} max={8000} value={settings.px} onChange={(e) => set({ px: Number(e.target.value) })} className="w-full h-9 px-2 border border-slate-200 rounded-lg" /></label>
              <label className="block"><span className="text-[11px] text-slate-500">{t("คุณภาพ (%)", "Quality (%)")}</span>
                <input type="number" min={30} max={100} value={settings.quality} onChange={(e) => set({ quality: Number(e.target.value) })} className="w-full h-9 px-2 border border-slate-200 rounded-lg" /></label>
              <label className="block"><span className="text-[11px] text-slate-500">{t("ไฟล์ไม่เกิน (KB · ว่าง = ไม่จำกัด)", "Max file (KB · blank = any)")}</span>
                <input type="number" min={50} value={settings.maxKb ?? ""} placeholder="500" onChange={(e) => set({ maxKb: e.target.value ? Number(e.target.value) : null })} className="w-full h-9 px-2 border border-slate-200 rounded-lg" /></label>
            </div>
          )}
        </div>
        <div>
          <p className="text-[12px] text-slate-500 mb-1">{t("รูปแบบไฟล์", "Format")}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {FORMATS.map((f) => <button key={f.key} type="button" onClick={() => set({ format: f.key })} className={seg(settings.format === f.key)}>{t(f.label, f.en)}</button>)}
            <span className="text-[11px] text-amber-700">{settings.format === "auto" ? t("PNG ไม่มีพื้นใส → JPEG · พื้นใสคง PNG", "Opaque PNG → JPEG · transparent stays PNG") : t("PNG พื้นใสคง PNG (WebP เก็บพื้นใสได้)", "Transparent PNG stays PNG (WebP keeps transparency)")}</span>
          </div>
        </div>
        <div>
          <p className="text-[12px] text-slate-500 mb-1">{t("ต้นฉบับ", "Original")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => set({ target: "replace" })} className={seg(settings.target === "replace")}>{t("แทนที่ (ต้นฉบับเก็บในประวัติ กู้ได้)", "Replace (original kept in history)")}</button>
            <button type="button" onClick={() => set({ target: "copy" })} className={seg(settings.target === "copy")}>{t("เก็บต้นฉบับ + เพิ่มสำเนา", "Keep original + add copy")}</button>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">{settings.target === "replace"
            ? t("ลิงก์เดิมและทุกที่ที่ใช้รูปนี้ยังใช้ได้ และเห็นรูปที่ย่อแล้ว · ข้อมูลแฝงในรูปถูกล้าง", "Links and every place using it keep working · metadata is stripped")
            : t("สำเนาอยู่อัลบั้มและแท็กเดียวกับต้นฉบับ ชื่อต่อท้าย (ย่อ)", "Copy goes to the same albums and tags, titled (resized)")}</p>
        </div>

        <div className="rounded-lg border border-slate-200 overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_64px_64px_80px] gap-2 px-3 py-1.5 bg-slate-50 text-[11px] text-slate-500">
            <span>{t("ไฟล์", "File")}</span><span className="text-right">{t("เดิม", "Before")}</span><span className="text-right">{t("ใหม่", "After")}</span><span className="text-right">{t("ประหยัด", "Saved")}</span>
          </div>
          <div className="max-h-[40vh] overflow-y-auto divide-y divide-slate-100">
            {images.map((a, i) => {
              const p = preview[a.id];
              const est = i >= PREVIEW_MAX;
              const small = est && looksAlreadySmall(a, eff);
              return (
                <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_64px_64px_80px] gap-2 px-3 py-1.5 items-center">
                  <span className="truncate" title={a.title}>{a.title}{p?.note && <span className="ml-1 text-[11px] text-amber-700">· {p.note}</span>}</span>
                  <span className="text-right tabular-nums text-slate-600">{fmtBytes(a.size_bytes)}</span>
                  <span className="text-right tabular-nums">
                    {p?.status === "ok" ? fmtBytes(p.newSize) : p?.status === "calc" || p?.status === "wait" ? <span className="text-slate-300">…</span> : "—"}
                  </span>
                  <span className="text-right text-[12px]">
                    {p?.status === "ok" && a.size_bytes ? <span className="text-emerald-700">−{Math.round((1 - (p.newSize ?? 0) / a.size_bytes) * 100)}%</span>
                      : p?.status === "skip" || small ? <span className="text-slate-400">{t("เล็กอยู่แล้ว", "Already small")}</span>
                      : p?.status === "error" ? <span className="text-rose-600">{t("โหลดไม่ได้", "Load failed")}</span>
                      : est ? <span className="text-slate-400">{t("ย่อตอนทำ", "On run")}</span> : null}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {nonImages > 0 && <p className="text-[12px] text-slate-500"><Icon value="i:info-circle" /> {t(`ข้าม ${nonImages} ไฟล์ที่ไม่ใช่รูป (วิดีโอ · GIF · SVG · .ai/.psd · เอกสาร)`, `Skipping ${nonImages} non-image files`)}</p>}
        {images.length > 20 && <p className="text-[12px] text-slate-500">{t("ระหว่างย่อ ปิดป๊อปทำงานอื่นได้ (ดูความคืบหน้ามุมจอ) แต่อย่าปิดหน้าเว็บจนเสร็จ", "You can keep working while it runs — just keep this page open")}</p>}
      </div>
    </ERPModal>
  );
}

/** ย้อนกลับทั้งชุด: แทนที่ → กู้ต้นฉบับจากประวัติ · สำเนา → ย้ายสำเนาลงถังขยะ */
export function undoResizeBatch(items: { id: string; versionId?: string; copyId?: string }[], actor: string | null, t: (th: string, en: string) => string) {
  runBackgroundTask({
    label: t(`ย้อนกลับ ${items.length} รูป`, `Undoing ${items.length} images`), total: items.length, icon: "i:arrow-back-up", keepOnError: true,
    run: async (report) => {
      let ok = 0, fail = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        report(i, items.length);
        try {
          const res = it.versionId
            ? await apiFetch(`/api/assets/${it.id}/versions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version_id: it.versionId, actor }) })
            : it.copyId ? await apiFetch(`/api/assets/${it.copyId}`, { method: "DELETE" }) : null;
          if (res && res.ok) ok++; else fail++;
        } catch { fail++; }
      }
      report(items.length, items.length);
      triggerRefresh();
      return { ok, fail, message: t(`ย้อนกลับแล้ว ${ok} รูป`, `Restored ${ok}`) + (fail ? t(` · ไม่สำเร็จ ${fail}`, ` · failed ${fail}`) : "") };
    },
  });
}
