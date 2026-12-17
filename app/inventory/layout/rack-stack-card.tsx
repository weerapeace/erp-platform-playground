"use client";
/**
 * จัดผัง: ชั้นซ้อน (2026-12-17 เจ้าของเลือก แบบ A + 2.1 + 2.2) — ชั้นวางเล็กวางบนชั้นวางใหญ่
 *   ชั้นบน = ชั้นวางปกติ (รหัส/ช่องของตัวเอง) · ย้าย/หมุนตามชั้นล่าง · ชิดหน้า/กลาง/หลัง/ซ้าย/ขวา
 *   เตือนสูงรวม/ชนไฟ · ซ้อนได้ 1 ตัวต่อชั้นล่าง · มือถือไม่ต้องลาก = เลือกจากรายการ
 *   กติกา: lib/warehouse-stack · ทุกการแก้ = 1 ขั้นในประวัติ (ย้อนกลับได้)
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ITEM_DEF, rackTotalHeight, type WhFloorItem, type WhRack } from "@/lib/warehouse-layout";
import { STACK_ALIGNS, stackChild, stackClash, stackCode, stackFits, type StackAlign } from "@/lib/warehouse-stack";

const card = "rounded-xl border border-slate-200 bg-white p-3";
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

export type StackApi = {
  /** baseId = ซ้อนบนตัวนี้ · null = ยกลงพื้น (หาที่ว่างใกล้ชั้นล่าง) */
  stackRack: (id: string, baseId: string | null) => void;
  stackAlign: (id: string, align: StackAlign) => void;
  selectRack: (id: string) => void;
  updateRack: (id: string, patch: Partial<WhRack>) => void;
};

export function RackStackCard({ rack, racks, items, api }: { rack: WhRack; racks: WhRack[]; items: WhFloorItem[]; api: StackApi }) {
  const t = useT();
  const base = rack.stack_on ? racks.find((r) => r.id === rack.stack_on) : undefined;
  const child = stackChild(racks, rack.id);
  const bases = base || child ? [] : racks.filter((b) => stackFits(b, rack, racks));
  const overhead = items.filter((v) => !v.parked && (ITEM_DEF[v.kind]?.light || ITEM_DEF[v.kind]?.ceil)).map((v) => ({ ...v, name: v.label || ITEM_DEF[v.kind].label }));
  const pair = base ? { b: base, c: rack } : child ? { b: rack, c: child } : null;
  const warn = pair ? stackClash(rackTotalHeight(pair.b) + rackTotalHeight(pair.c), pair.b, overhead) : null;
  // ไม่มีอะไรให้ทำ (ไม่ได้ซ้อน · ไม่มีชั้นไหนรับได้) = บอกวิธีสั้น ๆ พอ
  if (!pair && !bases.length) {
    return (
      <div className={`${card} text-xs text-slate-500`}>
        <div className="mb-0.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"><Icon name="stack" size={14} />{t("ชั้นซ้อน", "Stacked rack")}</div>
        {t("ลากชั้นวางที่เล็กกว่ามาวางบนชั้นนี้ = ซ้อนเป็นชั้นบน (มีช่องของตัวเอง)", "Drag a smaller rack onto this one to stack it on top (it keeps its own bins)")}
      </div>
    );
  }
  return (
    <div className={card}>
      <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-700"><Icon name="stack" size={14} />{t("ชั้นซ้อน", "Stacked rack")}</div>
      {base && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">{t("วางอยู่บน", "Sits on")}</span>
            <button type="button" className="font-medium text-blue-700 hover:underline" onClick={() => api.selectRack(base.id)}>{base.code}</button>
          </div>
          <div>
            <div className="mb-1 text-xs text-slate-500">{t("ชิดด้าน", "Align")}</div>
            <div className="flex flex-wrap gap-1">
              {STACK_ALIGNS.map((a) => (
                <button key={a.key} type="button" className={chip((rack.stack_align ?? "center") === a.key)} onClick={() => api.stackAlign(rack.id, a.key)}>{t(a.th, a.en)}</button>
              ))}
            </div>
          </div>
          {!/-TOP\d*$/.test(rack.code) && (
            <button type="button" className={`${btn} w-full`} onClick={() => api.updateRack(rack.id, { code: stackCode(base.code, racks.map((r) => r.code)) })}>
              <Icon name="tag" size={13} />{t(`ตั้งรหัสเป็น ${stackCode(base.code, racks.map((r) => r.code))}`, `Rename to ${stackCode(base.code, racks.map((r) => r.code))}`)}
            </button>
          )}
          <button type="button" className={`${btn} w-full`} onClick={() => api.stackRack(rack.id, null)}><Icon name="download" size={13} />{t("ยกลงพื้น", "Move to the floor")}</button>
        </div>
      )}
      {child && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">{t("ชั้นบน", "On top")}</span>
            <button type="button" className="font-medium text-blue-700 hover:underline" onClick={() => api.selectRack(child.id)}>{child.code}</button>
          </div>
          <div className="text-xs text-slate-500">{t("ย้าย/หมุนชั้นนี้ ชั้นบนจะตามไปด้วย", "Moving or rotating this rack carries the top one with it")}</div>
          <button type="button" className={`${btn} w-full`} onClick={() => api.stackRack(child.id, null)}><Icon name="download" size={13} />{t(`ยก ${child.code} ลงพื้น`, `Move ${child.code} to the floor`)}</button>
        </div>
      )}
      {warn && (
        <div className={`mt-2 rounded-lg px-2 py-1.5 text-xs ${warn.hits.length || warn.tall ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-slate-500"}`}>
          {t(`สูงรวม ${warn.top} ม.`, `Total height ${warn.top} m`)}
          {warn.hits.length > 0 && <> · {t(`อาจชน: ${warn.hits.join(", ")}`, `may hit: ${warn.hits.join(", ")}`)}</>}
          {!warn.hits.length && warn.tall && <> · {t("เช็กว่าไม่ชนเพดาน/คาน", "check the ceiling/beams")}</>}
        </div>
      )}
      {bases.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500">{t("ซ้อนชั้นนี้บนชั้นวาง (หรือลากไปวางบนชั้นนั้นก็ได้)", "Stack this rack on (or drag it onto one)")}</div>
          <div className="flex flex-wrap gap-1">
            {bases.map((b) => (
              <button key={b.id} type="button" className={chip(false)} onClick={() => api.stackRack(rack.id, b.id)}>{b.code}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
