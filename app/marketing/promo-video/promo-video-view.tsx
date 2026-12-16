"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — รายการงาน (ไม่มี ?id) · หน้าแก้งาน (?id=... → ./editor)
 *   ลบ = ลงถังขยะ + ย้อนกลับได้ · ทำสำเนา · คู่มือ docs/promo-video.md
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import { createPromoProject, deletePromoProject, duplicatePromoProject, listPromoProjects, restorePromoProject } from "@/lib/promo-video/client";
import type { PromoProject } from "@/lib/promo-video/types";
import { Editor } from "./editor";

const btnLine = "h-9 shrink-0 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] hover:bg-[#F6F5F2] disabled:opacity-40";
const btnMain = "h-9 shrink-0 rounded-lg bg-[#F26B1D] px-3 text-[13px] font-semibold text-white hover:bg-[#DB5C12] disabled:opacity-40";
const card = "rounded-xl border border-[#E6E5E1] bg-white";

export function PromoVideoView() {
  const sp = useSearchParams();
  const id = sp.get("id");
  const t = useT();
  const { can, permsReady } = useAuth();
  if (!permsReady) return <LoadingState />;
  if (!can("tasks.view")) return <div className="p-8 text-sm text-[#6B6B66]">{t("คุณไม่มีสิทธิ์ใช้สตูดิโอวิดีโอ (ต้องมีสิทธิ์ดูงาน Creative)", "You don't have access to the video studio (needs Creative work view).")}</div>;
  return id ? <Editor id={id} canEdit={can("tasks.edit")} /> : <ProjectList canEdit={can("tasks.edit")} />;
}

/* ───────── รายการงาน ───────── */
function ProjectList({ canEdit }: { canEdit: boolean }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<PromoProject[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await listPromoProjects(trash)); } catch (e) { setErr((e as Error).message); }
  }, [trash]);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    if (!newName.trim()) { toast.error(t("กรุณาตั้งชื่องาน", "Enter a name")); return; }
    setBusy(true);
    try {
      const p = await createPromoProject({ name: newName.trim(), template_key: "pop", aspect: "9:16", texts: { title: newName.trim(), cta: t("สั่งซื้อเลย", "Shop now") } });
      router.push(`/marketing/promo-video?id=${p.id}`);
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };
  const remove = async (p: PromoProject) => {
    try {
      await deletePromoProject(p.id);
      setRows((xs) => (xs ?? []).filter((x) => x.id !== p.id));
      toast.undo(t(`ย้าย "${p.name}" ลงถังขยะแล้ว`, `Moved "${p.name}" to trash`), async () => { await restorePromoProject(p.id); void load(); }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (p: PromoProject) => {
    try { await restorePromoProject(p.id); setRows((xs) => (xs ?? []).filter((x) => x.id !== p.id)); toast.success(t(`กู้ "${p.name}" คืนแล้ว`, `Restored "${p.name}"`)); }
    catch (e) { toast.error((e as Error).message); }
  };
  const duplicate = async (p: PromoProject) => {
    try { const c = await duplicatePromoProject(p.id); toast.success(t("ทำสำเนาแล้ว", "Duplicated")); setRows((xs) => [c, ...(xs ?? [])]); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-[#1C1C1B]">{trash ? t("วิดีโอในถังขยะ", "Videos in trash") : t("สตูดิโอวิดีโอโปรโมท", "Promo video studio")}</h1>
          <p className="text-[13px] text-[#6B6B66]">{t("เลือกเทมเพลต ใส่สินค้าจาก ERP แล้วส่งออกเป็นไฟล์วิดีโอ", "Pick a template, add products from the ERP, and export a video file")}</p>
        </div>
        <button className={btnLine} onClick={() => setTrash((v) => !v)}>
          <Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับรายการ", "Back to list") : t("ถังขยะ", "Trash")}
        </button>
        {!trash && canEdit && <button className={btnMain} onClick={() => { setNewName(""); setNewOpen(true); }}><Icon name="plus" /> {t("งานวิดีโอใหม่", "New video")}</button>}
      </div>
      {err ? <ErrorState title={err} onRetry={load} /> : !rows ? <LoadingState /> : rows.length === 0 ? (
        <div className={`${card} p-10 text-center`}>
          <div className="text-[15px] font-semibold text-[#1C1C1B]">{trash ? t("ถังขยะว่าง", "Trash is empty") : t("เริ่มวิดีโอแรกของคุณ", "Start your first video")}</div>
          {!trash && <p className="mt-1 text-[13px] text-[#6B6B66]">{t("กด \"งานวิดีโอใหม่\" แล้วเลือกสินค้าที่จะโปรโมท", "Press \"New video\" and pick the products to promote")}</p>}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map((p) => (
            <div key={p.id} className={`${card} overflow-hidden`}>
              <Link href={trash ? "#" : `/marketing/promo-video?id=${p.id}`} onClick={(e) => { if (trash) e.preventDefault(); }} className="block">
                <div className="grid aspect-[4/3] grid-cols-3 gap-0.5 bg-[#F6E7DC] p-2">
                  {p.items.slice(0, 6).map((it) => it.image_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img key={it.sku_id} src={r2ImageUrl(it.image_key, 160) ?? ""} alt={it.code} className="aspect-square w-full rounded object-cover" loading="lazy" />
                    : <div key={it.sku_id} className="flex aspect-square items-center justify-center rounded bg-white text-[10px] text-[#8A8984]">{it.code}</div>)}
                  {p.items.length === 0 && <div className="col-span-3 flex items-center justify-center text-[12px] text-[#8A8984]">{t("ยังไม่มีสินค้า", "No products yet")}</div>}
                </div>
                <div className="p-3">
                  <div className="truncate text-[14px] font-semibold text-[#1C1C1B]">{p.name}</div>
                  <div className="text-[12px] text-[#6B6B66]">{p.aspect} · {p.items.length} {t("ชิ้น", "items")} · {new Date(p.updated_at).toLocaleDateString("th-TH")}</div>
                </div>
              </Link>
              {canEdit && (
                <div className="flex gap-1 border-t border-[#E6E5E1] p-2">
                  {trash ? <button className={`${btnLine} flex-1`} onClick={() => restore(p)}><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button> : <>
                    <button className={`${btnLine} flex-1`} onClick={() => duplicate(p)} title={t("ทำสำเนา", "Duplicate")}><Icon name="copy" /> {t("สำเนา", "Copy")}</button>
                    <button className={btnLine} onClick={() => remove(p)} title={t("ลบ (ลงถังขยะ)", "Delete (to trash)")} aria-label={t("ลบ", "Delete")}><Icon name="trash" /></button>
                  </>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <ERPModal open={newOpen} onClose={() => setNewOpen(false)} title={t("งานวิดีโอใหม่", "New video")} size="sm"
        footer={<><button className={btnLine} onClick={() => setNewOpen(false)}>{t("ยกเลิก", "Cancel")}</button><button className={btnMain} disabled={busy} onClick={create}>{t("สร้าง", "Create")}</button></>}>
        <label className="block text-[13px] text-[#55534E]">{t("ชื่องาน", "Name")}</label>
        <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void create(); }}
          placeholder={t("โปร 12.12 Pixie", "12.12 Pixie promo")} className="mt-1 h-10 w-full rounded-lg border border-[#DCDBD6] px-3 text-[14px]" />
      </ERPModal>
    </div>
  );
}
