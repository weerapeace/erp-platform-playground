"use client";

/**
 * 🛋️ แอปจัดร้าน — ตัวแก้ผัง (เจ้าของเลือกแบบ: PC 3 ช่อง / มือถือ ผังบน + แท็บล่าง)
 *   ซ้าย = คลังเฟอร์นิเจอร์ · กลาง = ผัง 2D / 3D (ข้อมูลเดียวกัน) · ขวา = ชิ้นที่เลือก หรือ ขนาดห้อง+ประตู/หน้าต่าง
 *   ล่าง = แท็บ สรุปรายการ · เช็กลิสต์ร้านต้องมี · คำเตือน · เวอร์ชัน
 *   ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y) ได้ทุกการแก้ในหน้าจอ · บันทึก (Ctrl+S) = เวอร์ชันใหม่ · เปิดเวอร์ชันเก่าได้
 *   ปุ่มลัด: R หมุน · D ทำสำเนา · Delete เอาออก · ลูกศร ขยับ 1 ซม. (Shift = 10 ซม.) · Esc ยกเลิกเลือก
 *   รอบ 2: จัดกระเป๋าบนชั้น (goods-modal) · แท็บให้ AI ทำภาพ (prompt-panel) · โมเดล .glb (model-upload)
 *          ลาก/หมุนชิ้นในภาพ 3D · เอาผนังออก · เต็มจอ (ของกลาง FullscreenStage + BoardFullscreenButton)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { MAX_ITEMS } from "@/lib/shop-planner";
import type { Tool } from "@/lib/shop-sketch";
import { StudioShelf, SelectedPreview } from "./studio-shelf";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { BoardFullscreenButton, BoardToolbox } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { useFileRefUrls } from "@/components/file-ref";
import { isTypingTarget } from "@/lib/board-kit";
import { shortcutKey } from "@/lib/shortcut-key";
import { attachSpot, checklistStatus, followAttached, freeSpot, itemFromCatalog, itemFromLibModel, newId, placeInRoom, planSummary, planWarnings, type Good, type LevelDef, type LibModel, type Opening, type PlanData, type PlanItem, type Surfaces, type Wall } from "@/lib/shop-planner";
import { LightSettings, ModelExtras, ModelLibrary, SignSettings, SurfacePanel } from "./item-extras";
import { ShelfGoodsModal } from "./goods-modal";
import { ModelSlot } from "./model-upload";
import { ReferencePanel } from "./reference-panel";
import { PromptPanel } from "./prompt-panel";
import { Plan2D } from "./plan-2d";
import { Plan3D, plan3dSnapshot } from "./plan-3d";
import { exportPlanExcel, savePlanImage, stashForPrint } from "./plan-export";
import { CatalogPanel, ChecklistPanel, ItemPanel, RoomPanel, SummaryPanel, WarningPanel } from "./panels";
import { fmtBaht, fmtWhen, spCall, type PlanFull, type PlanVersion } from "./use-shop-planner";

type BottomTab = "summary" | "ai" | "checklist" | "warnings" | "versions";
type MobileTab = "catalog" | "detail" | "bottom";

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const apply = () => setPhone(mq.matches);
    apply(); mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);
  return phone;
}

export function PlanEditor({ plan: initial, canEdit, onBack, onRenamed }: { plan: PlanFull; canEdit: boolean; onBack: () => void; onRenamed: () => void }) {
  const t=useT();
  const [tool,setTool]=useState<Tool>("select");
  const toast = useToast();
  const phone = useIsPhone();
  const [plan, setPlan] = useState(initial);
  const [data, setData] = useState<PlanData>(initial.data!);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial.data));
  const [viewing, setViewing] = useState<PlanVersion | null>(null);   // กำลังเปิดเวอร์ชันเก่า
  const [past, setPast] = useState<PlanData[]>([]);
  const [future, setFuture] = useState<PlanData[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<"2d" | "3d">("3d");
  const [bottom, setBottom] = useState<BottomTab>("summary");
  const [mtab, setMtab] = useState<MobileTab>("catalog");
  const [saving, setSaving] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [goodsFor, setGoodsFor] = useState<string | null>(null);   // ชิ้นที่เปิดป๊อปจัดกระเป๋า
  const [busy, setBusy] = useState<null | "print" | "excel" | "image">(null);   // รอบ 3: พิมพ์/Excel/บันทึกรูป
  const [libOpen, setLibOpen] = useState(true);   // รอบ 4: คลังโมเดลของทีม
  const fsStage = useFullscreenStage("shop_planner_fullscreen", { phoneAlways: false });
  const readOnly = !canEdit;
  const dirty = JSON.stringify(data) !== savedJson;
  const dataRef = useRef(data); dataRef.current = data;

  // ── ประวัติย้อนกลับ ──
  // อ่าน/เขียนผ่าน ref (ไม่ซ้อน setState ในตัวอัปเดตอื่น — กดเร็ว ๆ ก็ไม่เพี้ยน)
  const pastRef = useRef(past); pastRef.current = past;
  const futureRef = useRef(future); futureRef.current = future;
  const setDataNow = (n: PlanData) => { dataRef.current = n; setData(n); };
  const commit = useCallback((next: PlanData | ((d: PlanData) => PlanData)) => {
    const cur = dataRef.current;
    const n = typeof next === "function" ? next(cur) : next;
    if (n === cur) return;
    pastRef.current = [...pastRef.current.slice(-99), cur]; setPast(pastRef.current);
    futureRef.current = []; setFuture([]);
    setDataNow(n);
  }, []);
  const undo = useCallback(() => {
    const p = pastRef.current;
    if (!p.length) return;
    futureRef.current = [dataRef.current, ...futureRef.current].slice(0, 100); setFuture(futureRef.current);
    pastRef.current = p.slice(0, -1); setPast(pastRef.current);
    setDataNow(p[p.length - 1]);
  }, []);
  const redo = useCallback(() => {
    const f = futureRef.current;
    if (!f.length) return;
    pastRef.current = [...pastRef.current.slice(-99), dataRef.current]; setPast(pastRef.current);
    futureRef.current = f.slice(1); setFuture(futureRef.current);
    setDataNow(f[0]);
  }, []);

  // ── แก้ชิ้น ──
  const selected = data.items.find((i) => i.id === sel) ?? null;
  const patchItem = useCallback((id: string, p: Partial<PlanItem>) => commit((d) => ({
    ...d,
    items: (() => {
      const before = d.items.find((it) => it.id === id);
      let after: PlanItem | null = null;
      const items = d.items.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...p };
        // ขนาดเปลี่ยน → ดึงกลับเข้าห้อง (ตำแหน่งที่พิมพ์เอง ไม่ปัด)
        after = "w" in p || "d" in p || "rot" in p ? { ...next, ...placeInRoom(next, d.room, 0, 0) } : next;
        return after;
      });
      // ป้ายที่ติดกับชิ้นนี้ ย้าย/หมุนตาม (รอบ 4)
      return before && after ? followAttached(items, before, after) : items;
    })(),
  })), [commit]);
  const addLibItem = useCallback((m: LibModel) => {
    if (readOnly) return;
    const it0 = itemFromLibModel(m, 0, 0);
    const it = { ...it0, ...freeSpot(dataRef.current, it0) };
    commit((d) => ({ ...d, items: [...d.items, it] }));
    setSel(it.id);
    if (phone) setMtab("detail");
  }, [commit, readOnly, phone]);
  const attachSign = useCallback((signId: string, hostId: string | null) => commit((d) => ({
    ...d,
    items: d.items.map((it) => {
      if (it.id !== signId) return it;
      const host = hostId ? d.items.find((h) => h.id === hostId) : null;
      const sign = { text: "", bg: it.color, fg: "#ffffff", ...it.sign };
      if (!host) { const { attachTo: _a, ...rest } = sign; void _a; return { ...it, sign: rest }; }
      return { ...it, ...attachSpot(it, host), sign: { ...sign, attachTo: host.id } };
    }),
  })), [commit]);
  const addItem = useCallback((key: string) => {
    if (readOnly) return;
    setTool("select");
    const it0 = itemFromCatalog(key, 0, 0, dataRef.current.room.h);
    const pos = freeSpot(dataRef.current, it0);
    const it = { ...it0, ...pos };
    commit((d) => ({ ...d, items: [...d.items, it] }));
    setSel(it.id);
    if (phone) setMtab("detail");
  }, [commit, readOnly, phone]);
  const rotate = useCallback((id = sel, dir: 1 | -1 = 1) => { const it = dataRef.current.items.find((i) => i.id === id); if (it && !readOnly) patchItem(it.id, { rot: (it.rot + 90 * dir + 360) % 360 }); }, [sel, readOnly, patchItem]);
  const duplicate = useCallback((id = sel) => {
    const it = dataRef.current.items.find((i) => i.id === id);
    if (!it || readOnly) return;
    const copy0 = { ...it, id: newId() };
    const pos = freeSpot(dataRef.current, { ...copy0, x: it.x + 20, y: it.y + 20 });
    const copy = { ...copy0, ...pos };
    commit((d) => ({ ...d, items: [...d.items, copy] }));
    setSel(copy.id);
  }, [sel, readOnly, commit]);
  const remove = useCallback((id = sel) => {
    const it = dataRef.current.items.find((i) => i.id === id);
    if (!it || readOnly) return;
    commit((d) => ({ ...d, items: d.items.filter((x) => x.id !== it.id) }));
    setSel(null);
    toast.undo(`เอา ${it.name} ออกแล้ว`, () => undo());
  }, [sel, readOnly, commit, toast, undo]);
  const nudge = useCallback((dx: number, dy: number) => {
    const it = dataRef.current.items.find((i) => i.id === sel);
    if (!it || readOnly) return;
    patchItem(it.id, placeInRoom({ ...it, x: it.x + dx, y: it.y + dy }, dataRef.current.room, 0, 0));
  }, [sel, readOnly, patchItem]);

  // ── ปุ่มลัด ──
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      const k = shortcutKey(e);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (mod && k === "d") { e.preventDefault(); duplicate(); return; }
      if (mod) return;
      if (k === "escape") setSel(null);
      if (!sel) return;
      if (k === "delete" || k === "backspace") { e.preventDefault(); remove(); }
      const step = e.shiftKey ? 10 : 1;
      if (k === "arrowleft") { e.preventDefault(); nudge(-step, 0); }
      if (k === "arrowright") { e.preventDefault(); nudge(step, 0); }
      if (k === "arrowup") { e.preventDefault(); nudge(0, -step); }
      if (k === "arrowdown") { e.preventDefault(); nudge(0, step); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [undo, redo, duplicate, remove, nudge, sel]);

  // ── ยังไม่บันทึก: เตือนก่อนปิดแท็บ ──
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ── บันทึก = เวอร์ชันใหม่ ──
  const save = useCallback(async () => {
    if (readOnly || saving) return;
    setSaving(true);
    const label = viewing ? `ย้อนกลับไปใช้เวอร์ชัน ${viewing.version}` : undefined;
    const r = await spCall<PlanFull>(`/api/shop-planner/${plan.id}`, "PATCH", { data: dataRef.current, base_version: plan.version, label });
    setSaving(false);
    if (r.error || !r.data) { toast.error(r.error ?? "บันทึกไม่ได้ ลองใหม่อีกครั้ง"); return; }
    const saved = r.data;
    setSavedJson(JSON.stringify(saved.data ?? dataRef.current));
    setViewing(null);
    // โหลดรายการเวอร์ชันใหม่
    const full = await spCall<PlanFull>(`/api/shop-planner/${plan.id}`);
    setPlan((p) => ({ ...p, ...saved, versions: full.data?.versions ?? p.versions }));
    toast.success(`บันทึกแล้ว (เวอร์ชัน ${saved.version})`);
  }, [readOnly, saving, viewing, plan.id, plan.version, toast]);

  const openVersion = async (v: PlanVersion) => {
    const r = await spCall<{ data: PlanData | null }>(`/api/shop-planner/${plan.id}?version=${v.id}`);
    if (r.error || !r.data?.data) { toast.error(r.error ?? "เปิดเวอร์ชันนี้ไม่ได้"); return; }
    commit(r.data.data);
    setViewing(v.version === plan.version ? null : v);
    setSel(null);
    if (v.version !== plan.version) toast.info(`กำลังดูเวอร์ชัน ${v.version} — กดบันทึกเพื่อใช้เป็นของล่าสุด หรือกดย้อนกลับ (Ctrl+Z)`);
  };

  const warnings = useMemo(() => planWarnings(data), [data]);
  const warnIds = useMemo(() => new Set(warnings.flatMap((w) => w.ids)), [warnings]);
  const summary = useMemo(() => planSummary(data), [data]);
  const missingMust = useMemo(() => checklistStatus(data).filter((r) => r.level === "must" && (r.state === "missing" || r.state === "few")).length, [data]);

  const onDragStart = useCallback(() => { pastRef.current = [...pastRef.current.slice(-99), dataRef.current]; setPast(pastRef.current); futureRef.current = []; setFuture([]); }, []);
  const onMove = useCallback((id: string, x: number, y: number) => {
    const d = dataRef.current;
    const before = d.items.find((it) => it.id === id);
    if (!before) return;
    const after = { ...before, x, y };
    dataRef.current = { ...d, items: followAttached(d.items.map((it) => (it.id === id ? after : it)), before, after) };
    setData(dataRef.current);
  }, []);
  const onElev = useCallback((id: string, elev: number) => {
    const d = dataRef.current;
    const before = d.items.find((it) => it.id === id);
    if (!before) return;
    const after = { ...before, elev };
    dataRef.current = { ...d, items: followAttached(d.items.map((it) => (it.id === id ? after : it)), before, after) };
    setData(dataRef.current);
  }, []);
  const pick = useCallback((id: string | null) => { setSel(id); if (id && phone) setMtab("detail"); }, [phone]);

  // โมเดล .glb → ลิงก์เปิดไฟล์ (ตัวกลาง file-ref · ลิงก์ชั่วคราว) · จำผลไว้ไม่ให้ภาพ 3D วาดใหม่ทุกครั้ง
  // รอบ 4: รวมรูปลายพื้น/ผนัง + โลโก้ป้าย (ลิงก์ชุดเดียวกัน)
  const modelRefs = [
    ...data.items.flatMap((it) => [it.model?.ref, it.sign?.logo]),
    data.surfaces?.floor?.tex, data.surfaces?.wall?.tex, ...Object.values(data.surfaces?.walls ?? {}).map((s) => s?.tex),
  ].filter((r): r is string => !!r);
  const rawUrls = useFileRefUrls(modelRefs);
  const urlsKey = JSON.stringify(rawUrls);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const modelUrls = useMemo(() => rawUrls, [urlsKey]);

  const build=(items:PlanItem[])=>{
    if(readOnly)return;
    if(!items.length)return toast.error(t("ลากห้องอย่างน้อย 50 × 50 ซม. หรือผนัง 20 ซม.","Minimum room 50 × 50 cm or wall 20 cm"));
    if(data.items.length+items.length>MAX_ITEMS)return toast.error(t("จำนวนชิ้นเกินกำหนด","Too many items"));
    const fresh=items.filter(n=>!data.items.some(i=>i.cat===n.cat && i.x===n.x && i.y===n.y && i.w===n.w && i.d===n.d && !i.rot));
    if(!fresh.length)return toast.error(t("มีผนังตรงนี้แล้ว","Walls already exist here"));
    commit(d=>({...d,items:[...d.items,...fresh]}));
    setSel(fresh[0].id);
  };
  const tools=!readOnly && <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
    {(["select","room","wall"] as const).map((mode,i)=><button type="button" key={mode} aria-pressed={tool===mode}
      onClick={()=>{setTool(mode);if(mode!=="select"){setView("2d");setSel(null)}}}
      className={"flex items-center gap-1 rounded-lg px-3 py-2 text-sm "+(tool===mode?"bg-indigo-600 text-white":"hover:bg-indigo-50")}>
      <Icon value={["i:pointer","i:square","i:line"][i]}/>{[t("เลือก","Select"),t("สร้างห้อง","Room"),t("กำแพง","Wall")][i]}</button>)}
    <span className="px-2 text-xs text-slate-500">{tool==="room"?t("ลากจากมุมหนึ่งไปอีกมุม","Drag between opposite corners"):tool==="wall"?t("ลากแนวนอนหรือแนวตั้ง · หนา 10 ซม.","Drag horizontally or vertically · 10 cm thick"):data.room.w+" × "+data.room.d+" cm"}</span>
  </div>;
  const shelf=!readOnly && <StudioShelf add={addItem}/>;
  const stageH: number | string = fsStage.on ? (phone ? "calc(100dvh - 260px)" : "calc(100dvh - 120px)") : phone ? 340 : "clamp(420px,56vh,780px)";
  const stage = (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white">
      {view === "2d"
        ? <Plan2D tool={tool} onBuild={build} data={data} selectedId={sel} warnIds={warnIds} readOnly={readOnly} onSelect={pick} onDragStart={onDragStart} onMove={onMove} onDragEnd={() => {}} height={stageH} />
        : <Plan3D data={data} selectedId={sel} onSelect={pick} height={stageH} readOnly={readOnly} modelUrls={modelUrls}
            onDragStart={onDragStart} onMove={onMove} onElev={onElev} onRotate={(id, dir) => rotate(id, dir)} />}
      <div className="absolute right-2 top-2 z-10"><BoardFullscreenButton on={fsStage.on} onToggle={fsStage.toggle} /></div>
      {!readOnly && (
        <BoardToolbox prefKey="shop_planner_toolbox" groups={[
          { key: "hist", label: "ย้อน", tools: [
            { key: "undo", icon: "i:arrow-back-up", label: "ย้อนกลับ", hint: "Ctrl+Z", disabled: !past.length, onClick: undo },
            { key: "redo", icon: "i:arrow-forward-up", label: "ทำซ้ำ", hint: "Ctrl+Y", disabled: !future.length, onClick: redo },
          ] },
          { key: "item", label: "ชิ้นที่เลือก", tools: [
            { key: "rot", icon: "i:refresh", label: "หมุน 90°", hotkey: "R", disabled: !selected, onClick: () => rotate() },
            { key: "dup", icon: "i:copy", label: "ทำสำเนา", hint: "Ctrl+D", disabled: !selected, onClick: () => duplicate() },
            { key: "del", icon: "i:trash", label: "เอาออก", hint: "Delete", disabled: !selected, onClick: () => remove() },
          ] },
        ]} extraShortcuts={[{ keys: "Ctrl+S", label: "บันทึก" }, { keys: "ลูกศร", label: "ขยับ 1 ซม. (Shift = 10)" }, { keys: "Esc", label: "ยกเลิกเลือก" }]} />
      )}
    </div>
  );

  const detail = selected
    ? <ItemPanel key={selected.id} it={selected} room={data.room} readOnly={readOnly} onPatch={(p) => patchItem(selected.id, p)} onRotate={() => rotate()} onDuplicate={() => duplicate()} onDelete={() => remove()} onClose={() => setSel(null)}
        onGoods={() => setGoodsFor(selected.id)}
        modelSlot={<>
          <LightSettings it={selected} readOnly={readOnly} onPatch={(p) => patchItem(selected.id, p)} />
          <SignSettings it={selected} items={data.items} readOnly={readOnly} onPatch={(p) => patchItem(selected.id, p)} onAttach={(hostId) => attachSign(selected.id, hostId)} />
          <ModelSlot it={selected} readOnly={readOnly} onPatch={(p) => patchItem(selected.id, p)} />
          <ModelExtras it={selected} readOnly={readOnly} onPatch={(p) => patchItem(selected.id, p)} />
        </>} />
    : <div className="space-y-3"><RoomPanel data={data} readOnly={readOnly}
        onRoom={(room) => commit((d) => ({ ...d, room, items: d.items.map((it) => ({ ...it, ...placeInRoom(it, room, 0, 0) })) }))}
        onOpenings={(openings: Opening[]) => commit((d) => ({ ...d, openings }))}
        onOpenWalls={(openWalls: Wall[]) => commit((d) => { const { openWalls: _old, ...rest } = d; void _old; return openWalls.length ? { ...rest, openWalls } : rest; })} />
      <SurfacePanel surfaces={data.surfaces} openWalls={data.openWalls} readOnly={readOnly}
        onChange={(surfaces: Surfaces | undefined) => commit((d) => { const { surfaces: _s, ...rest } = d; void _s; return surfaces ? { ...rest, surfaces } : rest; })} /></div>;
  const reference = <>
    {!readOnly && <ReferencePanel data={data} apply={items=>{commit(d=>({...d,items:[...d.items,...items]})); setTool("select");setView("3d"); setSel(items[0].id); if(phone) setMtab("detail");}} />}
    </>;
  const libSection = (<>
    <details className="mb-2 rounded-lg border border-indigo-100 bg-indigo-50/40 px-2 py-1.5" open={libOpen} onToggle={(e) => setLibOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer select-none text-sm font-medium text-indigo-800"><Icon value="i:cube" /> โมเดลที่อัปเอง (ของทีม)</summary>
      {libOpen && <div className="pt-1.5"><ModelLibrary readOnly={readOnly} onAdd={addLibItem} /></div>}
    </details></>
  );

  const bottomTabs = (
    <div>
      <ScrollTabs activeKey={bottom} onChange={(k) => setBottom(k as BottomTab)} items={[
        { key: "summary", label: "สรุปรายการ", icon: "list", count: summary.totalQty },
        { key: "ai", label: "ให้ AI ทำภาพ", icon: "sparkles" },
        { key: "checklist", label: "ร้านต้องมี", icon: "checklist", count: missingMust ? `ขาด ${missingMust}` : null },
        { key: "warnings", label: "คำเตือน", icon: "alert-triangle", count: warnings.length || null },
        { key: "versions", label: "เวอร์ชัน", icon: "history", count: plan.versions.length },
      ]} />
      <div className="pt-3">
        {bottom === "summary" && <SummaryPanel data={data} />}
        {bottom === "ai" && <PromptPanel data={data} onOpenGoods={(id) => { setSel(id); setGoodsFor(id); }} />}
        {bottom === "checklist" && <ChecklistPanel data={data} readOnly={readOnly} onAdd={addItem}
          onToggleSkip={(k) => commit((d) => ({ ...d, checklistSkip: d.checklistSkip.includes(k) ? d.checklistSkip.filter((x) => x !== k) : [...d.checklistSkip, k] }))} />}
        {bottom === "warnings" && <WarningPanel warnings={warnings} onPick={(id) => { if (data.items.some((i) => i.id === id)) pick(id); }} />}
        {bottom === "versions" && (
          <ul className="divide-y divide-slate-100">
            {plan.versions.map((v) => (
              <li key={v.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="w-12 flex-none font-medium">v{v.version}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{v.label || `${v.item_count} ชิ้น`}{v.version === plan.version && <span className="ml-1.5 rounded bg-emerald-50 px-1.5 text-[11px] text-emerald-700">ล่าสุด</span>}</span>
                  <span className="text-[11px] text-slate-400">{fmtWhen(v.created_at)} · {v.created_by ?? "-"}</span>
                </span>
                <button type="button" onClick={() => void openVersion(v)} className="rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50">เปิดดู</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  const goodsItem = goodsFor ? data.items.find((i) => i.id === goodsFor) ?? null : null;
  // ── รอบ 3: ภาพ 3D มุมที่เปิดอยู่ (อยู่หน้า 2D = สลับไป 3D ชั่วครู่ ถ่าย แล้วกลับ) ──
  const grab3d = async (): Promise<string | null> => {
    if (view === "3d" && plan3dSnapshot.current) return plan3dSnapshot.current("image/jpeg");
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    setView("3d");
    const t0 = Date.now();
    while (!plan3dSnapshot.current && Date.now() - t0 < 6000) await wait(100);
    if (plan3dSnapshot.current) await wait(1500);   // รอรูปกระเป๋า/โมเดลโหลด
    const url = plan3dSnapshot.current?.("image/jpeg") ?? null;
    setView("2d");
    return url;
  };
  const openPrint = async () => {
    if (busy) return;
    const win = window.open("about:blank", "_blank");   // เปิดก่อน กันเบราว์เซอร์บล็อกป๊อปอัป
    setBusy("print");
    try {
      const img3d = await grab3d();
      const key = stashForPrint({ planId: plan.id, name: plan.name, branch: plan.branch ?? null, data, img3d });
      const url = `/print/shop-planner?id=${encodeURIComponent(plan.id)}${key ? `&k=${encodeURIComponent(key)}` : ""}`;
      if (win) win.location.href = url; else window.open(url, "_blank");
      if (!key && dirty) toast.error("ส่งผังที่ยังไม่บันทึกไปหน้าพิมพ์ไม่ได้ — ใบพิมพ์จะใช้ผังที่บันทึกล่าสุด");
    } catch (e) {
      win?.close();
      toast.error(e instanceof Error ? e.message : "เปิดหน้าพิมพ์ไม่สำเร็จ");
    } finally { setBusy(null); }
  };
  const doExcel = async () => {
    if (busy) return;
    setBusy("excel");
    try { await exportPlanExcel(data, plan.name, plan.id); toast.success("ดาวน์โหลด Excel แล้ว (แผ่นเฟอร์นิเจอร์ + กระเป๋าบนชั้น)"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "ส่งออก Excel ไม่สำเร็จ"); }
    finally { setBusy(null); }
  };
  const doImage = async () => {
    if (busy) return;
    setBusy("image");
    try {
      const shot = view === "3d" ? plan3dSnapshot.current?.("image/png") ?? null : null;
      await savePlanImage(data, plan.name, shot);
      toast.success(`บันทึกรูปผัง ${shot ? "3D" : "2D"} แล้ว — ดูในโฟลเดอร์ดาวน์โหลด`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกรูปไม่สำเร็จ"); }
    finally { setBusy(null); }
  };
  const outBtn = "flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50";

  return (
    <FullscreenStage fs={fsStage} className="">
    <div className={fsStage.on ? "min-h-0 flex-1 space-y-3 overflow-y-auto" : "space-y-3"}>
      {/* แถบบน */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => (dirty ? setLeaveAsk(true) : onBack())} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm hover:bg-slate-50"><Icon value="i:arrow-left" /> ผังทั้งหมด</button>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-indigo-700">Space Studio</div>
          <div className="flex items-center gap-2 truncate text-base font-medium">{plan.name}{dirty && <span className="h-2 w-2 flex-none rounded-full bg-amber-500" title="ยังไม่บันทึก" />}</div>
          <div className="text-[11px] text-slate-500">{plan.branch ? `${plan.branch} · ` : ""}v{plan.version} · บันทึก {fmtWhen(plan.updated_at)} · {data.room.w}×{data.room.d} ซม. · {data.items.length} ชิ้น · ~{fmtBaht(summary.totalPrice)}</div>
        </div>
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
          {(["2d", "3d"] as const).map((v) => (
            <button key={v} type="button" onClick={() => {setTool("select");setView(v)}} className={`rounded-md px-3 py-1 ${view === v ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{v === "2d" ? "ผัง 2D" : "3D"}</button>
          ))}
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => void openPrint()} disabled={!!busy} className={outBtn} title="พิมพ์สรุปผัง (ภาพผัง 2D + 3D · รายการเฟอร์นิเจอร์ · กระเป๋าบนชั้น)"><Icon value="i:printer" /><span className="hidden sm:inline">{busy === "print" ? "กำลังเตรียม…" : "พิมพ์สรุป"}</span></button>
          <button type="button" onClick={() => void doExcel()} disabled={!!busy} className={outBtn} title="ดาวน์โหลด Excel 2 แผ่น: เฟอร์นิเจอร์ + กระเป๋าบนชั้น"><Icon value="i:file-spreadsheet" /><span className="hidden sm:inline">Excel</span></button>
          <button type="button" onClick={() => void doImage()} disabled={!!busy} className={outBtn} title={view === "3d" ? "บันทึกภาพ 3D มุมที่เห็นอยู่เป็นรูป PNG" : "บันทึกผัง 2D มองจากบนเป็นรูป PNG"}><Icon value="i:photo" /><span className="hidden sm:inline">บันทึกรูปผัง</span></button>
        </div>
        {!readOnly && <button type="button" onClick={onRenamed} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm hover:bg-slate-50" title="แก้ชื่อ/สาขา/โน้ต"><Icon value="i:pencil" /></button>}
        {!readOnly && <SaveButton onSave={save} saving={saving} disabled={!dirty && !viewing} label={viewing ? `ใช้เวอร์ชัน ${viewing.version}` : "บันทึก"} />}
      </div>
      {viewing && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Icon value="i:history" /> กำลังดูเวอร์ชัน {viewing.version} ({fmtWhen(viewing.created_at)}) — กด "ใช้เวอร์ชัน {viewing.version}" เพื่อบันทึกเป็นของล่าสุด
          <button type="button" onClick={() => { undo(); setViewing(null); }} className="ml-auto rounded border border-amber-300 bg-white px-2 py-0.5 text-xs">กลับไปของล่าสุด</button>
        </div>
      )}
      {readOnly && <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">ดูได้อย่างเดียว — ขอสิทธิ์ "สร้าง/แก้ผังจัดร้าน" จากแอดมินเพื่อแก้ผัง</div>}

      {phone ? (
        <>
          {tools}{stage}{shelf}
          <ScrollTabs activeKey={mtab} onChange={(k) => setMtab(k as MobileTab)} items={[
            { key: "catalog", label: "คลัง", icon: "sofa", hidden: readOnly },
            { key: "detail", label: selected ? "ชิ้นที่เลือก" : "ห้อง/ประตู", icon: "dimensions" },
            { key: "bottom", label: "รายการ", icon: "list", count: warnings.length ? `เตือน ${warnings.length}` : null },
          ]} />
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            {mtab === "catalog" && !readOnly && <>{reference}<CatalogPanel onAdd={addItem} extra={libSection} /></>}
            {mtab === "detail" && detail}
            {(mtab === "bottom" || (mtab === "catalog" && readOnly)) && bottomTabs}
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(210px,20%)_minmax(0,1fr)_minmax(245px,21%)] gap-3 rounded-2xl bg-slate-100/80 p-2">
            <div className={`${fsStage.on ? "max-h-[calc(100dvh-120px)]" : "max-h-[calc(56vh+200px)]"} overflow-y-auto rounded-xl border border-slate-200 bg-white p-3`}>
              {readOnly ? <div className="text-sm text-slate-400">ดูได้อย่างเดียว</div> : <>{reference}<CatalogPanel onAdd={addItem} extra={libSection} /></>}
            </div>
            <div className="min-w-0 space-y-2">{tools}{stage}{shelf}</div>
            <div className={`${fsStage.on ? "max-h-[calc(100dvh-120px)]" : "max-h-[calc(56vh+200px)]"} overflow-y-auto rounded-xl border border-slate-200 bg-white p-3`}>{selected && !selected.model && <SelectedPreview item={selected}/>}{detail}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3">{bottomTabs}</div>
        </>
      )}

      <ConfirmDialog open={leaveAsk} onClose={() => setLeaveAsk(false)} onConfirm={() => { setLeaveAsk(false); onBack(); }}
        title="ยังไม่ได้บันทึกผัง" message="คุณมีการแก้ผังที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?" confirmText="ออกโดยไม่บันทึก" cancelText="อยู่ต่อ" variant="danger" />
      {goodsItem && (
        <ShelfGoodsModal item={goodsItem} readOnly={readOnly} onClose={() => setGoodsFor(null)}
          onApply={(goods: Good[], levels?: (number | LevelDef)[] | null) => {
            const id = goodsItem.id;
            commit((d) => ({ ...d, items: d.items.map((it) => {
              if (it.id !== id) return it;
              const { goods: _g, levels: _l, ...rest } = it; void _g; void _l;
              const lv = levels === undefined ? it.levels : levels ?? undefined;
              return { ...rest, ...(goods.length ? { goods } : {}), ...(lv?.length ? { levels: lv } : {}) };
            }) }));
            setGoodsFor(null);
            toast.undo(`จัดกระเป๋าบน ${goodsItem.name} แล้ว (${goods.length} ใบ)`, () => undo());
          }} />
      )}
    </div>
    </FullscreenStage>
  );
}
