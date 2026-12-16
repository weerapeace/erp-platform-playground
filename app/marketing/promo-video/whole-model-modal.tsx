"use client";
/**
 * ใส่ทั้งรุ่นทีเดียว (ระยะ 4) — เลือกรุ่น (ParentSkuPicker กลาง) → เห็น SKU ลูกทุกสีพร้อมรูป/ราคา → ติ๊กแล้วใส่
 *   ตัวที่มีอยู่ในงานแล้ว/ไม่มีรูป = ไม่ติ๊กให้ · ใส่ได้ไม่เกินที่เหลือ (สูงสุด 8 ชิ้นต่องาน)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ParentSkuPicker, type ParentSkuPickerValue, type SkuPickerValue } from "@/components/pickers";
import { r2ImageUrl } from "@/lib/r2-image";
import { listSkusOfParent } from "@/lib/promo-video/client";
import { baht } from "./panels";

const btnLine = "h-9 rounded-lg border border-[#DCDBD6] bg-white px-3 text-[13px] text-[#1C1C1B] hover:bg-[#F6F5F2] disabled:opacity-40";
const btnMain = "h-9 rounded-lg bg-[#F26B1D] px-3 text-[13px] font-semibold text-white hover:bg-[#DB5C12] disabled:opacity-40";

export function WholeModelModal({ open, onClose, room, haveIds, onAdd }: {
  open: boolean; onClose: () => void; room: number; haveIds: string[]; onAdd: (skus: SkuPickerValue[]) => void;
}) {
  const t = useT();
  const [parent, setParent] = useState<ParentSkuPickerValue | null>(null);
  const [rows, setRows] = useState<SkuPickerValue[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!open) { setParent(null); setRows([]); setSel([]); setErr(null); } }, [open]);
  useEffect(() => {
    if (!parent) return;
    let alive = true; setLoading(true); setErr(null);
    listSkusOfParent(parent.id).then((r) => {
      if (!alive) return;
      const ok = r.filter((s) => s.sale_ok !== false);
      setRows(ok);
      setSel(ok.filter((s) => !haveIds.includes(s.id) && s.image_key).slice(0, room).map((s) => s.id));
    }).catch((e) => { if (alive) setErr((e as Error).message); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parent?.id]);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= room ? s : [...s, id]));
  return (
    <ERPModal open={open} onClose={onClose} title={t("ใส่ทั้งรุ่น", "Add a whole model")} size="md"
      description={t(`เลือกรุ่นแล้วติ๊กสีที่จะใส่ · ใส่ได้อีก ${room} ชิ้น`, `Pick a model and tick the colors · ${room} more allowed`)}
      footer={<><button className={btnLine} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <button className={btnMain} disabled={!sel.length} onClick={() => { onAdd(rows.filter((r) => sel.includes(r.id))); onClose(); }}>{t(`ใส่ ${sel.length} ชิ้น`, `Add ${sel.length}`)}</button></>}>
      <div className="space-y-3">
        <ParentSkuPicker value={parent} onChange={setParent} placeholder={t("ค้นรุ่น (Parent SKU)…", "Search a model (Parent SKU)…")} disableCreate />
        {loading && <div className="text-[13px] text-[#6B6B66]">{t("กำลังโหลด…", "Loading…")}</div>}
        {err && <div className="text-[13px] text-[#B42318]">{err}</div>}
        {parent && !loading && !rows.length && !err && <div className="text-[13px] text-[#6B6B66]">{t("รุ่นนี้ยังไม่มี SKU ที่ขายได้", "This model has no sellable SKUs")}</div>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {rows.map((r) => {
            const have = haveIds.includes(r.id), on = sel.includes(r.id);
            return (
              <button key={r.id} disabled={have} onClick={() => toggle(r.id)}
                className={`flex items-center gap-2 rounded-lg border p-1.5 text-left disabled:opacity-50 ${on ? "border-[#F26B1D] bg-[#FFF1E8]" : "border-[#E6E5E1] bg-white"}`}>
                {r.image_key
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={r2ImageUrl(r.image_key, 96) ?? ""} alt="" className="h-10 w-10 rounded object-cover" />
                  : <span className="h-10 w-10 rounded bg-[#E8E6E1]" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium">{r.code}</span>
                  <span className="block truncate text-[11px] text-[#6B6B66]">{have ? t("อยู่ในงานแล้ว", "Already added") : `${r.color ?? ""}${r.list_price ? ` · ${baht(r.list_price)}` : ""}`}</span>
                </span>
                {on && <Icon name="check" />}
              </button>
            );
          })}
        </div>
      </div>
    </ERPModal>
  );
}
