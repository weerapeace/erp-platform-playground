"use client";

/**
 * 🛋️ แอปจัดร้าน — หน้ารวมผัง + เปิดตัวแก้ผัง (?plan=<id>)
 *   ผังทั้งหมด (การ์ด) · สร้างผังใหม่ (ชื่อ/สาขา/ขนาดห้อง) · แก้ชื่อ · ทำสำเนา · ลบ (เข้าถังขยะ + ปุ่มย้อนกลับ) · ถังขยะ (กู้คืน / ลบถาวรต้องพิมพ์ชื่อ)
 *   สิทธิ์ shop_planner.view / shop_planner.edit · ข้อมูลผ่าน /api/shop-planner · กติกา lib/shop-planner · คู่มือ docs/shop-planner.md
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { defaultPlanData, SHOP_PLANNER_EDIT, SHOP_PLANNER_VIEW } from "@/lib/shop-planner";
import { PlanEditor } from "./editor";
import { fmtBaht, fmtWhen, spCall, usePlanList, type PlanFull, type PlanListRow } from "./use-shop-planner";

type Form = { id?: string; name: string; branch: string; note: string; w: number; d: number; h: number };
const ROOM_PRESETS = [
  { label: "ร้านเล็ก 3×4 ม.", w: 300, d: 400 },
  { label: "ร้านกลาง 6×4 ม.", w: 600, d: 400 },
  { label: "ร้านใหญ่ 8×6 ม.", w: 800, d: 600 },
  { label: "ห้องแถว 4×12 ม.", w: 400, d: 1200 },
];

function readPlanParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("plan");
}

export function ShopPlannerApp() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canView = can(SHOP_PLANNER_VIEW);
  const canEdit = can(SHOP_PLANNER_EDIT);
  const [tab, setTab] = useState<"plans" | "trash">("plans");
  const [stamp, setStamp] = useState(0);
  const list = usePlanList(false, stamp);
  const trash = usePlanList(true, stamp);
  const [openId, setOpenId] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanFull | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [hardDel, setHardDel] = useState<PlanListRow | null>(null);
  const refresh = useCallback(() => setStamp((s) => s + 1), []);

  useEffect(() => {
    setOpenId(readPlanParam());
    const pop = () => setOpenId(readPlanParam());
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const go = (id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("plan", id); else u.searchParams.delete("plan");
    window.history.pushState({}, "", u.toString());
    setOpenId(id);
    if (!id) refresh();
  };

  useEffect(() => {
    if (!openId) { setPlan(null); return; }
    let alive = true;
    setPlan(null); setPlanErr(null);
    void spCall<PlanFull>(`/api/shop-planner/${openId}`).then((r) => {
      if (!alive) return;
      if (r.error || !r.data?.data) setPlanErr(r.error ?? "เปิดผังนี้ไม่ได้"); else setPlan(r.data);
    });
    return () => { alive = false; };
  }, [openId]);

  const saveForm = async () => {
    if (!form) return;
    if (!form.name.trim()) { toast.error("ตั้งชื่อผังก่อน"); return; }
    setSaving(true);
    if (form.id) {
      const r = await spCall(`/api/shop-planner/${form.id}`, "PATCH", { name: form.name, branch: form.branch, note: form.note });
      setSaving(false);
      if (r.error) { toast.error(r.error); return; }
      toast.success("แก้ชื่อผังแล้ว");
      setForm(null); refresh();
      if (plan && plan.id === form.id) setPlan({ ...plan, name: form.name.trim(), branch: form.branch.trim() || null, note: form.note.trim() || null });
      return;
    }
    const data = { ...defaultPlanData(), room: { w: form.w, d: form.d, h: form.h } };
    data.openings = [{ ...data.openings[0], offset: Math.max(0, Math.round((form.w - 90) / 2)) }];
    const r = await spCall<PlanListRow>("/api/shop-planner", "POST", { name: form.name, branch: form.branch, note: form.note, data });
    setSaving(false);
    if (r.error || !r.data) { toast.error(r.error ?? "สร้างผังไม่ได้"); return; }
    setForm(null);
    go(r.data.id);
  };

  const duplicate = async (row: PlanListRow) => {
    const r = await spCall<PlanListRow>("/api/shop-planner", "POST", { name: `${row.name} (สำเนา)`, branch: row.branch, note: row.note, copy_of: row.id });
    if (r.error || !r.data) { toast.error(r.error ?? "ทำสำเนาไม่ได้"); return; }
    refresh();
    const newId = r.data.id;
    toast.undo(`ทำสำเนาแล้ว: ${row.name} (สำเนา)`, async () => {
      const u = await spCall(`/api/shop-planner/${newId}`, "DELETE");
      if (u.error) toast.error(u.error); else refresh();
    });
  };
  const archive = async (row: PlanListRow) => {
    const r = await spCall(`/api/shop-planner/${row.id}`, "DELETE");
    if (r.error) { toast.error(r.error); return; }
    refresh();
    toast.undo(`ย้าย "${row.name}" เข้าถังขยะแล้ว`, async () => {
      const u = await spCall(`/api/shop-planner/${row.id}`, "PATCH", { is_active: true });
      if (u.error) toast.error(u.error); else refresh();
    });
  };
  const restore = async (row: PlanListRow) => {
    const r = await spCall(`/api/shop-planner/${row.id}`, "PATCH", { is_active: true });
    if (r.error) { toast.error(r.error); return; }
    toast.success(`กู้คืน "${row.name}" แล้ว`);
    refresh();
  };
  const destroy = async () => {
    if (!hardDel) return;
    const r = await spCall(`/api/shop-planner/${hardDel.id}?hard=1`, "DELETE");
    setHardDel(null);
    if (r.error) { toast.error(r.error); return; }
    toast.success("ลบถาวรแล้ว");
    refresh();
  };

  if (!permsReady) return <div className="p-4"><LoadingState /></div>;
  if (!canView) return <div className="p-4"><EmptyState icon="i:lock" title="ยังไม่มีสิทธิ์ดูผังจัดร้าน" hint="ขอสิทธิ์ ดูผังจัดร้าน จากแอดมิน" /></div>;

  if (openId) {
    return (
      <div className="mx-auto max-w-[1600px] p-3 md:p-4">
        {planErr ? <ErrorState title={planErr} onRetry={() => { const id = openId; setOpenId(null); setTimeout(() => setOpenId(id), 0); }} />
          : !plan ? <LoadingState label="กำลังเปิดผัง…" />
          : <PlanEditor key={plan.id} plan={plan} canEdit={canEdit} onBack={() => go(null)}
              onRenamed={() => setForm({ id: plan.id, name: plan.name, branch: plan.branch ?? "", note: plan.note ?? "", w: 0, d: 0, h: 0 })} />}
        {renderForm()}
      </div>
    );
  }

  function renderForm() {
    if (!form) return null;
    const set = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));
    const inp = "h-9 w-full rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none";
    return (
      <ERPModal open onClose={() => setForm(null)} title={form.id ? "แก้ชื่อผัง" : "สร้างผังร้านใหม่"} size="sm" storageKey="shop-plan-form"
        hasUnsavedChanges={!!form.name.trim()} footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">ยกเลิก</button><SaveButton onSave={saveForm} saving={saving} label={form.id ? "บันทึก" : "สร้างผัง"} /></div>}>
        <div className="space-y-3">
          <label className="block text-sm"><span className="text-xs text-slate-500">ชื่อผัง *</span><input autoFocus className={inp} value={form.name} placeholder="เช่น ร้านเซ็นทรัลลาดพร้าว แบบ A" onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="block text-sm"><span className="text-xs text-slate-500">สาขา / สถานที่</span><input className={inp} value={form.branch} placeholder="เช่น เซ็นทรัลลาดพร้าว ชั้น 2" onChange={(e) => set({ branch: e.target.value })} /></label>
          {!form.id && (
            <div>
              <div className="mb-1 text-xs text-slate-500">ขนาดห้อง (ซม.) — แก้ทีหลังได้</div>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {ROOM_PRESETS.map((p) => <button key={p.label} type="button" onClick={() => set({ w: p.w, d: p.d })} className={`rounded-full border px-2.5 py-1 text-xs ${form.w === p.w && form.d === p.d ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 hover:bg-slate-50"}`}>{p.label}</button>)}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(["w", "d", "h"] as const).map((k) => (
                  <label key={k} className="block text-sm"><span className="text-[11px] text-slate-500">{k === "w" ? "กว้าง" : k === "d" ? "ลึก" : "สูงเพดาน"}</span>
                    <input type="number" className={inp} value={form[k]} onChange={(e) => set({ [k]: Math.max(k === "h" ? 200 : 100, Number(e.target.value) || 0) } as Partial<Form>)} /></label>
                ))}
              </div>
            </div>
          )}
          <label className="block text-sm"><span className="text-xs text-slate-500">โน้ต</span><textarea className={`${inp} h-16 py-1`} value={form.note} onChange={(e) => set({ note: e.target.value })} /></label>
        </div>
      </ERPModal>
    );
  }

  const rows = tab === "plans" ? list : trash;
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-xl text-indigo-600"><Icon value="i:sofa" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-slate-800">จัดร้าน (ผัง 2D / 3D)</h1>
          <p className="text-sm text-slate-500">ทดลองจัดเฟอร์นิเจอร์ตามขนาดจริง ดูได้ทั้งผังมองบนและภาพ 3D พร้อมเช็กลิสต์ของที่ร้านต้องมีและสรุปราคาประมาณ</p>
        </div>
        {canEdit && <button type="button" onClick={() => setForm({ name: "", branch: "", note: "", w: 600, d: 400, h: 270 })} className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"><Icon value="i:plus" /> สร้างผังใหม่</button>}
      </div>

      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "plans" | "trash")} items={[
        { key: "plans", label: "ผังทั้งหมด", icon: "layout-grid", count: list.rows.length },
        { key: "trash", label: "ถังขยะ", icon: "trash", count: trash.rows.length || null, hidden: !canEdit },
      ]} />

      {rows.loading ? <LoadingState variant="cards" />
        : rows.error ? <ErrorState title={rows.error} onRetry={() => void rows.reload()} />
        : !rows.rows.length ? (tab === "plans"
          ? <EmptyState icon="i:sofa" title="เริ่มจัดร้านแรกของคุณ" hint="สร้างผัง ใส่ขนาดห้อง แล้วลากเฟอร์นิเจอร์จากคลังมาวาง" onCreate={canEdit ? () => setForm({ name: "", branch: "", note: "", w: 600, d: 400, h: 270 }) : undefined} createLabel="สร้างผังใหม่" />
          : <EmptyState icon="i:trash" title="ถังขยะว่าง" hint="ผังที่ลบจะมาอยู่ที่นี่ กู้คืนได้" />)
        : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.rows.map((r) => (
              <div key={r.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
                <button type="button" disabled={tab === "trash"} onClick={() => go(r.id)} className="mb-2 block text-left">
                  <MiniRoom w={r.room.w} d={r.room.d} />
                  <div className="mt-2 truncate font-medium text-slate-800">{r.name}</div>
                  <div className="truncate text-xs text-slate-500">{r.branch || "ไม่ระบุสาขา"}</div>
                </button>
                <div className="mb-2 grid grid-cols-3 gap-1 text-center text-[11px] text-slate-500">
                  <span className="rounded bg-slate-50 py-1">{r.room.w}×{r.room.d}<br />ซม.</span>
                  <span className="rounded bg-slate-50 py-1">{r.item_count}<br />ชิ้น</span>
                  <span className="rounded bg-slate-50 py-1">~{Math.round(r.total_price / 1000).toLocaleString("th-TH")}k<br />บาท</span>
                </div>
                <div className="mb-2 text-[11px] text-slate-400">v{r.version} · {tab === "trash" ? `ลบเมื่อ ${fmtWhen(r.deleted_at)}` : `แก้ล่าสุด ${fmtWhen(r.updated_at)} · ${r.updated_by ?? "-"}`}</div>
                <div className="mt-auto flex gap-1.5">
                  {tab === "plans" ? (
                    <>
                      <button type="button" onClick={() => go(r.id)} className="flex-1 rounded-md bg-indigo-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">เปิดผัง</button>
                      {canEdit && <>
                        <button type="button" onClick={() => setForm({ id: r.id, name: r.name, branch: r.branch ?? "", note: r.note ?? "", w: 0, d: 0, h: 0 })} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50" title="แก้ชื่อ" aria-label="แก้ชื่อผัง"><Icon value="i:pencil" /></button>
                        <button type="button" onClick={() => void duplicate(r)} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50" title="ทำสำเนา" aria-label="ทำสำเนาผัง"><Icon value="i:copy" /></button>
                        <button type="button" onClick={() => void archive(r)} className="rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50" title="ลบ (กู้คืนได้)" aria-label="ลบผัง"><Icon value="i:trash" /></button>
                      </>}
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => void restore(r)} className="flex-1 rounded-md border border-emerald-200 px-2 py-1.5 text-xs text-emerald-700 hover:bg-emerald-50">กู้คืน</button>
                      <button type="button" onClick={() => setHardDel(r)} className="rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50">ลบถาวร</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      <p className="text-xs text-slate-400">ทุกคนที่มีสิทธิ์เห็นผังชุดเดียวกัน · ทุกครั้งที่บันทึก = เก็บเป็นเวอร์ชัน ย้อนไปเวอร์ชันเก่าได้ในแท็บ "เวอร์ชัน" ของผัง</p>

      {renderForm()}
      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={() => void destroy()} variant="danger"
        title="ลบผังถาวร" message={<>ลบ "{hardDel?.name}" และทุกเวอร์ชันของผังนี้ถาวร กู้คืนไม่ได้ — พิมพ์ชื่อผังเพื่อยืนยัน</>}
        confirmText="ลบถาวร" requireTyped={hardDel?.name} />
    </div>
  );
}

/** รูปห้องย่อบนการ์ด (สัดส่วนจริง) */
function MiniRoom({ w, d }: { w: number; d: number }) {
  const k = Math.min(200 / (w || 1), 80 / (d || 1));
  return (
    <div className="flex h-24 items-center justify-center rounded-lg bg-slate-50">
      <div className="rounded-sm border-[3px] border-slate-500 bg-[#fbfaf7]" style={{ width: Math.max(20, w * k), height: Math.max(14, d * k) }} />
    </div>
  );
}
