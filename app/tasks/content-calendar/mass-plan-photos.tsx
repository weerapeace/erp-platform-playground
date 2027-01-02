"use client";
/**
 * 📷 ขั้น "เริ่มจากรูป" ในป๊อปวางแผนแบบ Mass — ลากรูปหลายรูป → จัดกลุ่ม (1 กลุ่ม = 1 แผน) → บันทึกเป็นแผนบนปฏิทิน
 *   เจ้าของเลือก 2026-12-15: แบบ B + ข้อ 1 (ลากรูปลงช่องวัน/ปุ่ม) · 2 รหัสจากชื่อไฟล์ · 3 เก็บเข้าอัลบั้ม Contents
 *     · 8 วางเพิ่มทีหลัง = ถาม "เพิ่มเข้ากลุ่ม ▾ / เป็นแผนใหม่" · 9 รหัสตรงกลุ่มเดิม = เข้าเอง (ย้อนได้) · 10 รวม/แยกกลุ่มด้วยการติ๊ก
 *   ของกลางที่ใช้: ImageDropBox + useUploadResize (จุด content_plan_photos) · uploadImagesWithDupCheck (ตรวจรูปซ้ำ) · UploadProgress
 *     · findParentSkuByCode / ParentSkuPicker · ชุดประเภท+ช่องทาง (usePlanPresets) · autoPlanTitle · เวลาว่าง pickPostSlot (lib/content-post-slot)
 *     · useSelectMode + BulkActionBar (inline) · toast.undo · createContent / addContentAttachment / อัลบั้ม op create+sync (audit ฝั่งเซิร์ฟเวอร์)
 *   กติกาบริสุทธิ์ lib/content-plan-photos · คืน { body, footer, dirty } ให้ mass-plan-modal วางเอง
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { ImageDropBox, useUploadResize, resizeAndCap } from "@/components/upload-resize";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { ParentSkuPicker, findParentSkuByCode } from "@/components/pickers";
import { DateInput } from "@/components/date-input";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { useSelectMode } from "@/components/select-mode";
import { askConfirm } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { todayBangkok } from "@/lib/date";
import { joinPostTypes } from "@/lib/creative-tasks";
import { useUserPref } from "@/lib/use-user-pref";
import { autoPlanTitle, type PlanPreset } from "@/lib/content-plan-presets";
import { pickPostSlot, recTimesForDay, isHHMM, type SlotTaken } from "@/lib/content-post-slot";
import {
  codeFromFileName, codeCandidates, groupPhotos, autoJoin, addToGroup, mergeGroups, splitGroup, removePhotos, fillDates, groupIssues, groupCode,
  PLAN_PHOTOS_MAX, PLAN_PHOTO_GROUPS_MAX, type PlanPhoto, type PlanPhotoGroup, type PlanPhotoProduct, type PlanGroupMode,
} from "@/lib/content-plan-photos";
import { createContent, addContentAttachment, deleteContent, type BrandOption, type ContentItem, type RecommendedTimes } from "../data";
import { usePlanPresets, presetName } from "./plan-cards/plan-presets";

import type { PlatformOpt } from "../use-options";

/** รูปอ้างอิงของแผน (ช่อง "รูปอ้างอิง" ในป๊อปข้อมูลแผน) ได้สูงสุด 12 — ตรงกับ MAX_PLAN_REF_IMAGES (lib/content-plan-refs) + เซิร์ฟเวอร์ · ไม่ import เพื่อไม่ลากตัวแก้ข้อความมาด้วย */
const MAX_PLAN_REF_IMAGES = 12;
const LAST_PRESET_PREF = "content_plan_last_preset";   // ตัวเดียวกับป๊อปเพิ่มแผน (จำชุดล่าสุดต่อคน)
const parsePref = (v: unknown) => (typeof v === "string" ? v : null);
const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-violet-400 focus:outline-none";
const chip = (on: boolean) => `h-8 px-3 rounded-full border text-xs inline-flex items-center gap-1.5 ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;

async function albumCall<T>(contentId: string, body: Record<string, unknown>): Promise<T> {
  const res = await apiFetch(`/api/creative-content/${contentId}/album`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => null) as { data?: T; error?: string } | null;
  if (!res.ok || !j || j.error) throw new Error(j?.error || `HTTP ${res.status}`);
  return j.data as T;
}

export function useMassPlanPhotos({ active, brands, brandId, setBrandId, platforms, items, recTimes, startDate, onCreated, onClose }: {
  active: boolean;
  brands: BrandOption[]; brandId: string; setBrandId: (id: string) => void;
  platforms: PlatformOpt[];
  /** คอนเทนต์ที่ปฏิทินโหลดไว้ — นับเวลาที่ถูกจองแล้ว (ทุกแบรนด์) */
  items: ContentItem[];
  recTimes: RecommendedTimes;
  /** วันเริ่ม (ช่องวันที่วางรูปลง) · ไม่ส่ง = พรุ่งนี้ */
  startDate?: string | null;
  onCreated: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const { can } = useAuth();
  const canAlbum = can("assets.upload" as never);
  const today = todayBangkok();
  const start = startDate && startDate >= today ? startDate : today;
  const rz = useUploadResize("content_plan_photos", { fallbackPx: 1600 });
  const { active: presets } = usePlanPresets();
  const [lastPreset, setLastPreset] = useUserPref<string>(LAST_PRESET_PREF, "", parsePref);
  const enabled = useMemo(() => platforms.map((p) => p.value), [platforms]);
  const preset: PlanPreset | null = presets.find((p) => p.id === lastPreset) ?? null;

  const [groups, setGroups] = useState<PlanPhotoGroup[]>([]);
  const [history, setHistory] = useState<PlanPhotoGroup[][]>([]);
  const [mode, setMode] = useState<PlanGroupMode>("product");
  const [pending, setPending] = useState<PlanPhoto[] | null>(null);   // ข้อ 8: รูปที่วางเพิ่ม รอเลือกกลุ่ม
  const [pendingTo, setPendingTo] = useState<string>("");
  const [prog, setProg] = useState<UploadProgressState | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [albumOn, setAlbumOn] = useState(true);
  const [selGroups, setSelGroups] = useState<Set<string>>(new Set());
  const [selPhotos, setSelPhotos] = useState<{ gid: string; keys: Set<string> } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const products = useRef(new Map<string, PlanPhotoProduct | null>());   // รหัส → Parent SKU (null = หาแล้วไม่เจอ)

  /** เติมสินค้า/ชื่อ/วัน/เวลาให้กลุ่มที่ยังไม่ได้แก้เอง (เรียกทุกครั้งที่โครงเปลี่ยน) */
  const enrich = useCallback((list: PlanPhotoGroup[]): PlanPhotoGroup[] => {
    const head = preset ? presetName(preset) : t("แผนจากรูป", "Photo plan");
    const dated = fillDates(list.map((g) => {
      const product = g.product ?? (g.code ? products.current.get(g.code) ?? null : null);
      const names = product ? [{ code: product.code, name: product.name }] : g.code ? [{ code: g.code, name: "" }] : [];
      return { ...g, product, title: g.titleTouched ? g.title : autoPlanTitle(head, names, lang === "en" ? "en" : "th") };
    }), start);
    // เวลา: ชุดตั้งเวลาไว้ = ใช้ตามชุด · ไม่งั้นเวลาแนะนำแรกที่ว่าง (นับโพสต์ทุกแบรนด์ + กลุ่มก่อนหน้าในชุดนี้)
    const batch = new Map<string, SlotTaken[]>();
    return dated.map((g) => {
      let time = g.time;
      if (!g.timeTouched) {
        const taken: SlotTaken[] = [
          ...items.filter((c) => !c.is_template && c.status !== "cancelled" && c.plan_state !== "proposal" && c.scheduled_at?.slice(0, 10) === g.date && (c.scheduled_at?.length ?? 0) >= 16)
            .map((c) => ({ id: c.id, time: c.scheduled_at!.slice(11, 16) })),
          ...(batch.get(g.date) ?? []),
        ];
        time = isHHMM(preset?.time) ? preset!.time! : (pickPostSlot(recTimesForDay(recTimes, g.date), taken, "10:00").time ?? "10:00");
      }
      batch.set(g.date, [...(batch.get(g.date) ?? []), { id: g.id, time }]);
      return { ...g, time };
    });
  }, [preset, t, lang, start, items, recTimes]);

  // ชุดประเภท+ช่องทางเปลี่ยน → ชื่อ/เวลาอัตโนมัติตาม
  useEffect(() => { setGroups((g) => (g.length ? enrich(g) : g)); }, [enrich]);

  /** เปลี่ยนโครงกลุ่ม (เก็บประวัติไว้ย้อน) · msg = แจ้งมุมจอพร้อมปุ่มย้อนกลับ */
  const commit = useCallback((next: PlanPhotoGroup[], msg?: string) => {
    const prev = groups;
    setHistory((h) => [...h.slice(-29), prev]);
    setGroups(enrich(next));
    setSelGroups(new Set()); setSelPhotos(null); setErr(null);
    if (msg) toast.undo(msg, () => { setGroups(prev); setHistory((h) => h.slice(0, -1)); }, { label: t("ย้อนกลับ", "Undo") });
  }, [groups, enrich, toast, t]);
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1)); setGroups(prev); setSelGroups(new Set()); setSelPhotos(null);
  };

  /** หา Parent SKU จากชื่อไฟล์ — ลองรหัสที่น่าจะเป็นทีละตัว (ยาวก่อน) · เจอ = ใช้รหัสจริงจับกลุ่ม · ไม่เจอ = รหัสแบบง่าย (หรือไม่รู้สินค้า) */
  const asking = useRef(new Map<string, Promise<PlanPhotoProduct | null>>());   // รหัสเดียวกันถามครั้งเดียว (หลายรูปพร้อมกัน)
  const lookup = (code: string): Promise<PlanPhotoProduct | null> => {
    if (products.current.has(code)) return Promise.resolve(products.current.get(code) ?? null);
    let q = asking.current.get(code);
    if (!q) {
      q = findParentSkuByCode(code).then((v) => { products.current.set(code, v ?? null); return v ?? null; }, () => null);
      asking.current.set(code, q);
    }
    return q;
  };
  const resolveCodes = async (photos: PlanPhoto[]): Promise<PlanPhoto[]> => Promise.all(photos.map(async (p) => {
    for (const c of codeCandidates(p.name)) {
      const hit = await lookup(c);
      if (hit) { const code = hit.code.toUpperCase(); products.current.set(code, hit); return { ...p, code }; }
    }
    return p;
  }));

  /** ไฟล์ที่วาง/เลือก → ย่อตามกฎจุดนี้ → ตรวจซ้ำในคลัง → อัป → จัดกลุ่ม */
  const addFiles = useCallback(async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) { toast.warning(t("รับเฉพาะไฟล์รูป", "Images only")); return; }
    const have = groups.reduce((n, g) => n + g.photos.length, 0);
    const room = PLAN_PHOTOS_MAX - have;
    if (room <= 0) { toast.warning(t(`ใส่รูปได้ไม่เกิน ${PLAN_PHOTOS_MAX} รูปต่อครั้ง`, `Max ${PLAN_PHOTOS_MAX} photos per batch`)); return; }
    const use = imgs.slice(0, room);
    if (use.length < imgs.length) toast.warning(t(`รับ ${use.length} รูป (เกินเพดาน ${PLAN_PHOTOS_MAX})`, `Took ${use.length} photos (limit ${PLAN_PHOTOS_MAX})`));
    const d = await rz.resolve();
    if (!d) return;
    setBusy(true);
    const failed = new Set<File>();
    try {
      const r = await uploadImagesWithDupCheck(use, {
        folder: "creative-content", target: t("แผนคอนเทนต์จากรูป", "Content plans from photos"),
        prepare: async (f) => (await resizeAndCap(f, d, "long")).file,
        onError: (f, e) => { failed.add(f); toast.error(`${f.name}: ${e.message}`); },
        onProgress: setProg,
      });
      if (!r) return;
      const ok = use.filter((f) => !failed.has(f));
      const known = new Set(groups.flatMap((g) => g.photos.map((p) => p.key)));
      const photos: PlanPhoto[] = [];
      ok.forEach((f, i) => { const key = r.keys[i]; if (key && !known.has(key)) { known.add(key); photos.push({ key, name: f.name, code: codeFromFileName(f.name) }); } });
      if (!photos.length) { toast.info(t("รูปเหล่านี้อยู่ในรายการแล้ว", "Those photos are already here")); return; }
      const found = await resolveCodes(photos);
      if (!groups.length) { commit(groupPhotos(found, mode).slice(0, PLAN_PHOTO_GROUPS_MAX)); return; }
      // ข้อ 9: รหัสตรงกลุ่มเดิม → เข้าเลย · ที่เหลือ → ข้อ 8 ถาม
      const j = autoJoin(groups, found);
      if (j.joined) commit(j.groups, t(`เพิ่ม ${j.joined} รูปเข้ากลุ่มสินค้าเดิม`, `Added ${j.joined} photo(s) to matching groups`));
      if (j.rest.length) { setPending(j.rest); setPendingTo(""); }
    } finally { setBusy(false); setProg(null); }
  }, [groups, mode, rz, toast, t, commit]); // eslint-disable-line react-hooks/exhaustive-deps

  const placePending = (to: string) => {
    if (!pending) return;
    const n = pending.length;
    if (to) commit(addToGroup(groups, to, pending), t(`เพิ่ม ${n} รูปเข้ากลุ่มแล้ว`, `Added ${n} photo(s) to the group`));
    else commit([...groups, ...groupPhotos(pending, mode)].slice(0, PLAN_PHOTO_GROUPS_MAX), t(`เพิ่มเป็นแผนใหม่ ${n} รูป`, `Added ${n} photo(s) as new plan(s)`));
    setPending(null);
  };

  const regroup = (m: PlanGroupMode) => {
    setMode(m);
    if (!groups.length) return;
    const all = groups.flatMap((g) => g.photos);
    commit(groupPhotos(all, m).slice(0, PLAN_PHOTO_GROUPS_MAX), t("จัดกลุ่มใหม่แล้ว", "Regrouped"));
  };

  const patch = (id: string, p: Partial<PlanPhotoGroup>) => setGroups((list) => enrich(list.map((g) => (g.id === id ? { ...g, ...p } : g))));

  // ── ติ๊กกลุ่ม (รวม/ลบ) · ติ๊กรูปในกลุ่ม (แยก/เอาออก) ──
  const sm = useSelectMode({ order: groups.map((g) => g.id), selected: selGroups, onChange: (s) => { setSelGroups(s); if (s.size) setSelPhotos(null); } });
  const togglePhoto = (gid: string, key: string) => {
    setSelGroups(new Set());
    setSelPhotos((cur) => {
      const keys = new Set(cur?.gid === gid ? cur.keys : []);
      if (keys.has(key)) keys.delete(key); else keys.add(key);
      return keys.size ? { gid, keys } : null;
    });
  };
  const doMerge = () => commit(mergeGroups(groups, selGroups), t(`รวม ${selGroups.size} กลุ่มเป็นแผนเดียวแล้ว`, `Merged ${selGroups.size} groups into one plan`));
  const doDeleteGroups = () => commit(groups.filter((g) => !selGroups.has(g.id)), t(`ลบ ${selGroups.size} กลุ่มแล้ว`, `Deleted ${selGroups.size} group(s)`));
  const doSplit = () => {
    if (!selPhotos) return;
    const r = splitGroup(groups, selPhotos.gid, selPhotos.keys);
    if (!r.newId) { toast.warning(t("ต้องเหลือรูปในกลุ่มเดิมอย่างน้อย 1 รูป", "Leave at least one photo in the group")); return; }
    commit(r.groups, t(`แยก ${selPhotos.keys.size} รูปเป็นแผนใหม่แล้ว`, `Split ${selPhotos.keys.size} photo(s) into a new plan`));
  };
  const doRemovePhotos = (keys: Set<string>) => commit(removePhotos(groups, keys), t(`เอารูปออก ${keys.size} รูป`, `Removed ${keys.size} photo(s)`));

  // ── บันทึก: 1 กลุ่ม = 1 แผน + รูปแนบ (+ อัลบั้ม) · ย้อนทั้งชุดได้จากแจ้งมุมจอ ──
  const save = async () => {
    if (!brandId) { setErr(t("เลือกแบรนด์ก่อน", "Pick a brand first")); return; }
    if (!groups.length) { setErr(t("ยังไม่มีรูป — ลากรูปมาวางก่อน", "No photos yet — drop some first")); return; }
    const bad = groups.find((g) => groupIssues(g, today).length);
    if (bad) { setErr(t(`แผน "${bad.title || "—"}" ยังไม่ครบ (ชื่อ/วันที่ต้องไม่ว่าง และไม่ใช่วันที่ผ่านไปแล้ว)`, `Plan "${bad.title || "—"}" is incomplete (needs a title and a future date)`)); return; }
    if (groups.length >= 10 && !(await askConfirm({ title: t(`สร้างแผน ${groups.length} ใบทีเดียว?`, `Create ${groups.length} plans at once?`), message: t("ย้อนกลับได้ทั้งชุดจากแจ้งผลมุมจอ", "You can undo the whole batch from the notice") }))) return;
    setSaving(true); setErr(null);
    const made: { id: string; album: string | null }[] = [];
    let fails = 0;
    const plats = (preset?.platforms ?? []).filter((x) => enabled.includes(x));
    for (const g of groups) {
      try {
        const p = g.product;
        const r = await createContent({
          plan_state: "plan", title: g.title.trim(), brand_id: brandId, scheduled_at: `${g.date}T${g.time || "10:00"}`,
          post_type: joinPostTypes(preset?.post_types ?? []), platforms: plats, job_type: preset?.job_type ?? null,
          parent_sku_id: p?.id ?? null, product_name: p?.name ?? null, ref_image_keys: g.photos.slice(0, MAX_PLAN_REF_IMAGES).map((ph) => ph.key), ...(p ? { products: [{ parent_sku_id: p.id, sku_id: null }] } : {}),
        });
        const entry = { id: r.id, album: null as string | null };
        made.push(entry);
        const attIds: string[] = [];
        for (const ph of g.photos) attIds.push((await addContentAttachment(r.id, { kind: "image", r2_key: ph.key, file_name: ph.name })).id);
        if (albumOn && canAlbum) {
          try {
            const a = await albumCall<{ album_id: string }>(r.id, { op: "create" });
            entry.album = a.album_id;
            for (const id of attIds) await albumCall(r.id, { op: "sync", attachment_id: id });
          } catch (e) { toast.error(t(`เก็บเข้าอัลบั้มไม่สำเร็จ: ${(e as Error).message}`, `Couldn't save to album: ${(e as Error).message}`)); }
        }
      } catch (e) { fails++; toast.error(`${g.title}: ${(e as Error).message}`); }
    }
    setSaving(false);
    if (!made.length) return;
    onCreated();
    const msg = t(`สร้างแผนจากรูปแล้ว ${made.length} ใบ`, `${made.length} plan(s) created from photos`) + (fails ? t(` · ไม่สำเร็จ ${fails}`, ` · ${fails} failed`) : "");
    toast.undo(msg, async () => {
      let bad2 = 0;
      for (const m of made) {
        try { await deleteContent(m.id); } catch { bad2++; }
        if (m.album) await apiFetch(`/api/content-albums/${m.album}`, { method: "DELETE" }).catch(() => {});
      }
      if (bad2) toast.error(t(`ย้อนไม่สำเร็จ ${bad2} ใบ`, `${bad2} couldn't be undone`)); else toast.info(t("ย้อนกลับแล้ว (แผนและอัลบั้มที่เพิ่งสร้างอยู่ในถังขยะ)", "Undone (the new plans and albums are in the trash)"));
      onCreated();
    }, { label: t("ย้อนกลับ", "Undo"), ms: 10000 });
    setGroups([]); setHistory([]);
    onClose();
  };

  const photoCount = groups.reduce((n, g) => n + g.photos.length, 0);
  const dirty = groups.length > 0 || !!pending;

  const body = !active ? null : (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">{t("แบรนด์", "Brand")}</span>
          <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className={inputCls}>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-xs text-slate-500">{t("ชุดประเภท + ช่องทาง (เหมือนป๊อปเพิ่มแผน)", "Type + channel set (same as Add plan)")}</span>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button key={p.id} type="button" onClick={() => setLastPreset(p.id === lastPreset ? "" : p.id)} className={chip(p.id === lastPreset)}>{presetName(p)}</button>
            ))}
            {!presets.length && <span className="text-xs text-slate-400">{t("ยังไม่มีชุด — ตั้งได้ในป๊อปเพิ่มแผน", "No sets yet — create them in Add plan")}</span>}
          </div>
        </label>
      </div>

      <ImageDropBox rz={rz} onFiles={(fs) => void addFiles(fs)} busy={busy || saving}
        title={groups.length ? t("ลากรูปมาวางเพิ่ม · รหัสตรงกลุ่มเดิม = เข้ากลุ่มนั้นเลย", "Drop more photos · matching codes join their group") : undefined}
        hint={t("ตั้งชื่อไฟล์ด้วยรหัสสินค้า (เช่น BT01_1.jpg) ระบบจะจัดกลุ่มให้เอง · หรือชี้แล้วกด Ctrl+V", "Name files with the product code (e.g. BT01_1.jpg) to group them automatically · or point and press Ctrl+V")} />
      {prog && <UploadProgress {...prog} />}

      {pending && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
          <span className="font-medium">{t(`รูปใหม่ ${pending.length} รูป ไปที่`, `${pending.length} new photo(s) go to`)}</span>
          <select value={pendingTo} onChange={(e) => setPendingTo(e.target.value)} className="h-8 rounded-lg border border-violet-200 bg-white px-2 text-sm" aria-label={t("เลือกกลุ่ม", "Pick a group")}>
            <option value="">{t("เป็นแผนใหม่", "A new plan")}</option>
            {groups.map((g, i) => <option key={g.id} value={g.id}>{`${i + 1}. ${g.title || groupCode(g) || t("ยังไม่รู้สินค้า", "Unknown product")}`}</option>)}
          </select>
          <button type="button" onClick={() => placePending(pendingTo)} className="h-8 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700">{pendingTo ? t("เพิ่มเข้ากลุ่ม", "Add to group") : t("สร้างแผนใหม่", "Create new plan")}</button>
          <button type="button" onClick={() => setPending(null)} className="h-8 rounded-lg border border-violet-200 bg-white px-3 text-sm text-slate-600">{t("ทิ้งรูปชุดนี้", "Discard")}</button>
        </div>
      )}

      {groups.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">{t("แบ่งแผน", "Split into plans")}</span>
          {([["product", t("ตามรหัสสินค้า", "By product code")], ["each", t("1 รูป = 1 แผน", "1 photo = 1 plan")], ["all", t("ทั้งหมด = 1 แผน", "All = 1 plan")]] as [PlanGroupMode, string][]).map(([m, l]) => (
            <button key={m} type="button" onClick={() => regroup(m)} className={chip(mode === m)}>{l}</button>
          ))}
          <span className="ml-auto text-xs text-slate-500">{t(`${photoCount} รูป · ${groups.length} แผน`, `${photoCount} photos · ${groups.length} plans`)}</span>
        </div>
      )}

      <div className="space-y-2">
        {groups.map((g, i) => {
          const issues = groupIssues(g, today);
          const ticked = selGroups.has(g.id);
          return (
            <div key={g.id} className={`rounded-xl border bg-white p-2.5 ${ticked ? "border-blue-300 ring-1 ring-blue-200" : !g.product ? "border-amber-200" : "border-slate-200"}`}>
              <div className="flex flex-col gap-2 lg:flex-row lg:items-start">
                <div className="flex items-start gap-2 lg:w-[42%]">
                  <input type="checkbox" checked={ticked} onClick={(e) => { e.stopPropagation(); sm.pick(g.id, e); }} onChange={() => {}} className="mt-1 accent-blue-600" aria-label={t(`เลือกกลุ่ม ${i + 1}`, `Select group ${i + 1}`)} />
                  <div className="flex min-w-0 flex-wrap gap-1.5">
                    {g.photos.map((p) => {
                      const on = selPhotos?.gid === g.id && selPhotos.keys.has(p.key);
                      return (
                        <div key={p.key} className="group relative">
                          <button type="button" onClick={() => togglePhoto(g.id, p.key)} title={`${p.name}${p.code ? ` · ${p.code}` : ""} — ${t("แตะเพื่อติ๊ก (แยก/เอาออก)", "tap to tick (split/remove)")}`}
                            className={`block h-14 w-14 overflow-hidden rounded-lg border bg-slate-50 ${on ? "border-blue-500 ring-2 ring-blue-300" : "border-slate-200"}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={r2ImageUrl(p.key, 160) ?? ""} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
                          </button>
                          <button type="button" onClick={() => doRemovePhotos(new Set([p.key]))} aria-label={t("เอารูปออก", "Remove photo")}
                            className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-[10px] text-white group-hover:flex">×</button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <input value={g.title} onChange={(e) => patch(g.id, { title: e.target.value, titleTouched: true })} className={`${inputCls} font-medium`} aria-label={t("ชื่อแผน", "Plan title")} placeholder={t("ชื่อแผน", "Plan title")} />
                  </div>
                  <div>
                    <ParentSkuPicker value={g.product ? { id: g.product.id, code: g.product.code, name: g.product.name, image_url: g.product.image_url ?? null } : null} disableCreate
                      onChange={(v) => patch(g.id, { product: v ? { id: v.id, code: v.code, name: v.name, image_url: v.image_url ?? null } : null, code: v ? v.code.toUpperCase() : g.code })}
                      placeholder={g.code && !g.product ? t(`ไม่พบรหัส ${g.code} — เลือกสินค้า`, `${g.code} not found — pick a product`) : t("เลือกสินค้า (ไม่บังคับ)", "Pick a product (optional)")} />
                  </div>
                  <div className="flex gap-1.5">
                    <div className="min-w-0 flex-1"><DateInput value={g.date} onChange={(v) => patch(g.id, { date: v })} quick={false} /></div>
                    <input type="time" value={g.time} onChange={(e) => patch(g.id, { time: e.target.value, timeTouched: true })} className="h-9 w-[6.5rem] rounded-lg border border-slate-200 px-2 text-sm" aria-label={t("เวลา", "Time")} />
                  </div>
                </div>
                <button type="button" onClick={() => commit(groups.filter((x) => x.id !== g.id), t("ลบกลุ่มแล้ว", "Group deleted"))} title={t("ลบกลุ่มนี้ (ย้อนได้)", "Delete this group (undoable)")}
                  className="self-end rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 lg:self-start" aria-label={t("ลบกลุ่ม", "Delete group")}><Icon value="i:trash" /></button>
              </div>
              {(issues.length > 0 || !g.product) && (
                <div className="mt-1.5 text-xs text-amber-700">
                  {issues.includes("no_title") && t("ใส่ชื่อแผน · ", "Add a title · ")}
                  {issues.includes("no_date") && t("เลือกวันที่ · ", "Pick a date · ")}
                  {issues.includes("past") && t("วันที่ผ่านไปแล้ว · ", "Date is in the past · ")}
                  {!g.product && t("ยังไม่รู้สินค้า (บันทึกได้ เลือกทีหลังก็ได้)", "Product unknown (you can still save)")}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {groups.length > 0 && canAlbum && (
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={albumOn} onChange={(e) => setAlbumOn(e.target.checked)} className="mt-0.5 accent-violet-600" />
          <span>{t("เก็บรูปเข้าอัลบั้ม Contents ด้วย (1 แผน = 1 อัลบั้มใหม่ ผูกกับแผน · ไฟล์เดียวกัน ไม่ก๊อปซ้ำ)", "Also save photos to Contents albums (1 plan = 1 new album linked to it · same files, no copies)")}</span>
        </label>
      )}
      {err && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}

      <BulkActionBar placement="inline" count={selGroups.size || selPhotos?.keys.size || 0} unit={selGroups.size ? t("กลุ่ม", "groups") : t("รูป", "photos")}
        onClear={() => { setSelGroups(new Set()); setSelPhotos(null); }}>
        {selGroups.size >= 2 && <button type="button" onClick={doMerge} className="h-8 rounded-lg bg-white px-3 text-sm font-medium text-blue-700 hover:bg-blue-50"><Icon value="i:link" className="mr-1" />{t("รวมเป็นแผนเดียว", "Merge into one plan")}</button>}
        {selGroups.size > 0 && <button type="button" onClick={doDeleteGroups} className="h-8 rounded-lg bg-white px-3 text-sm text-rose-600 hover:bg-rose-50"><Icon value="i:trash" className="mr-1" />{t("ลบกลุ่ม", "Delete groups")}</button>}
        {selPhotos && <button type="button" onClick={doSplit} className="h-8 rounded-lg bg-white px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">{t("แยกเป็นแผนใหม่", "Split into a new plan")}</button>}
        {selPhotos && <button type="button" onClick={() => doRemovePhotos(selPhotos.keys)} className="h-8 rounded-lg bg-white px-3 text-sm text-rose-600 hover:bg-rose-50">{t("เอารูปออก", "Remove photos")}</button>}
      </BulkActionBar>
    </div>
  );

  const footer = (
    <div className="flex w-full flex-wrap items-center gap-2">
      <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
      <button type="button" onClick={undo} disabled={!history.length} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40" title={t("ย้อนการจัดกลุ่มครั้งล่าสุด", "Undo the last grouping change")}>
        <Icon name="back" /> {t("ย้อน", "Undo")}
      </button>
      <div className="flex-1" />
      <button type="button" onClick={() => void save()} disabled={saving || busy || !groups.length}
        className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
        <Icon name="calendar" /> {saving ? t("กำลังบันทึก…", "Saving…") : t(`บันทึกเป็นแผน ${groups.length} ใบ`, `Save ${groups.length} plan(s)`)}
      </button>
    </div>
  );

  return { body, footer, dirty, addFiles };
}
