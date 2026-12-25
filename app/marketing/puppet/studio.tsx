"use client";
/**
 * สตูดิโอขยับรูปวาด — หน้าแก้ (แบบ B: ชั้นซ้าย · จอกลาง · ท่าขวา · ไทม์ไลน์ล่าง) · มือถือ = จอบน ไทม์ไลน์ แล้วแท็บ
 *   ทุกคำสั่งผ่าน commit() = ประวัติ 1 ขั้น (Ctrl+Z / Ctrl+Y) · ลาก = ขั้นเดียวตอนปล่อย
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { LayersPanel, useLayerActions, type LayerSource } from "@/components/layers-panel";
import { ConfirmDialog } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { dropFace, dropKey, keyedPose, moveKey, poseAt, setFace, setKey } from "@/lib/puppet2d/anim";
import { checkPuppet, type Check } from "@/lib/puppet2d/check";
import type { FillWay } from "@/lib/puppet2d/fill";
import { alphaReader, buildDoc, cutPieces, findEyes, newId, type Srcs } from "@/lib/puppet2d/images";
import { addStep, faceRange, growTo, moveStep, removeStep, seqOf, stepRange, type PoseKey } from "@/lib/puppet2d/poses";
import { addFullBody, aimBone, moveJoint } from "@/lib/puppet2d/rig";
import { ConflictError, PUPPET_EXT, puppetFile, savePuppet, type Opened } from "@/lib/puppet2d/store";
import { DUR_MAX, type FaceKey, type Key, type LayerRole, type Pt, type PuppetDoc, type PuppetLayer } from "@/lib/puppet2d/types";
import { useShellCompactRequest } from "@/lib/shell-compact";
import { isTypingTarget } from "@/lib/record-nav-keys";
import { shortcutKey } from "@/lib/shortcut-key";
import { useMediaQuery } from "@/lib/use-media-query";
import { Clock } from "./clock";
import { CutPanel, type Part } from "./cut-panel";
import { ExportModal } from "./export-modal";
import { ImportModal } from "./import-modal";
import { BonePanel, CheckPanel, LayerPanel } from "./panels";
import { PartsGuide } from "./parts-guide";
import { PosePanel, useShots } from "./pose-panel";
import { SeqStrip } from "./seq-strip";
import { ShopModal } from "./shop-modal";
import { Stage, type Mode } from "./stage";
import { TalkPanel } from "./talk-panel";
import { Timeline, type KeySel } from "./timeline";
import { btnLine, card, chip } from "./ui";
import { useVoice } from "./use-voice";

const HISTORY = 80;
const PAIR = ["@x", "@y"];

export function Studio({ opened, canEdit, onBack, onForked }: { opened: Opened; canEdit: boolean; onBack: () => void; onForked: (id: string) => void }) {
  const t = useT(), toast = useToast(), wide = useMediaQuery("(min-width: 1024px)");
  useShellCompactRequest();
  const isNew = opened.rev == null, rev = useRef(opened.rev), [clash, setClash] = useState<string | null>(null), [upPct, setUpPct] = useState<number | null>(null);
  const srcs = useRef<Srcs>(opened.srcs).current;
  const [doc, setDoc] = useState<PuppetDoc>(opened.doc), [name, setName] = useState(opened.name);
  const live = useRef(doc); live.current = doc;
  const past = useRef<PuppetDoc[]>([]), future = useRef<PuppetDoc[]>([]), base = useRef<PuppetDoc | null>(null);
  const [saved, setSaved] = useState<{ doc: PuppetDoc; name: string } | null>(isNew ? null : { doc: opened.doc, name: opened.name });
  const dirty = !saved || saved.doc !== doc || saved.name !== name;
  const clock = useRef<Clock | null>(null); clock.current ??= new Clock(); const ck = clock.current;
  ck.dur = doc.dur; ck.speed = doc.speed;
  useEffect(() => ck.stop, [ck]);
  const [mode, setModeRaw] = useState<Mode>(isNew && canEdit ? "rig" : "move"), [showBones, setShowBones] = useState(true);
  const [selLayers, setSelLayers] = useState<string[]>([]), [hover, setHover] = useState<string[]>([]);
  const [selBone, setSelBone] = useState<string | null>(null), [selKey, setSelKey] = useState<KeySel>(null);
  const [poly, setPoly] = useState<Pt[]>([]), [polyDone, setPolyDone] = useState(false), [cutPart, setCutPart] = useState("arm");
  const [tab, setTab] = useState("move"), [exportOpen, setExportOpen] = useState(false), [addOpen, setAddOpen] = useState<{ face?: FaceKey; role?: LayerRole } | null>(null), [shopOpen, setShopOpen] = useState(false), [filling, setFilling] = useState<string | null>(null), [leave, setLeave] = useState(false);

  const [pickStep, setPickStep] = useState<string | null>(null), selStep = pickStep && stepRange(doc, pickStep) ? pickStep : null, shots = useShots(doc, srcs);
  useVoice(ck, doc.voice, (e) => toast.error(t("โหลดเสียงพูดไม่สำเร็จ", "Couldn't load the voice"), { details: e }));

  /* ── ประวัติ ── */
  const show = useCallback((d: PuppetDoc) => { live.current = d; setDoc(d); }, []);
  const commit = useCallback((next: PuppetDoc | ((d: PuppetDoc) => PuppetDoc)) => {
    const cur = live.current, n = typeof next === "function" ? next(cur) : next; if (n === cur) return;
    past.current = [...past.current.slice(1 - HISTORY), cur]; future.current = []; show(n);
  }, [show]);
  const step = useCallback((dir: "undo" | "redo") => {
    const from = dir === "undo" ? past : future, to = dir === "undo" ? future : past, d = from.current.at(-1); if (!d) return;
    from.current = from.current.slice(0, -1); to.current = [...to.current, live.current]; setSelKey(null); show(d);
    if (ck.t > d.dur) { ck.dur = d.dur; ck.seek(0); }
  }, [show, ck]);
  /* ลาก: เปลี่ยนสด ๆ แล้วเก็บเป็น 1 ขั้นตอนปล่อย */
  const dragStart = () => { settle(); base.current = live.current; };
  const dragEnd = () => { const b = base.current; base.current = null; if (b && b !== live.current) { past.current = [...past.current.slice(1 - HISTORY), b]; future.current = []; setDoc({ ...live.current }); } };

  const now = () => Math.min(Math.round(ck.t * 100) / 100, Math.round((live.current.dur - 0.01) * 100) / 100);
  /** หยุดแล้วขยับเส้นเวลาไปตรงจังหวะพอดี (ค่าที่ตั้งจะได้เห็นผลทันที) */
  const settle = () => { ck.stop(); const v = now(); if (v !== ck.t) ck.seek(v); return v; };
  /** ตั้งค่าช่อง ณ เวลานี้ · ช่องที่ยังว่างและไม่ได้อยู่ต้นคลิป → ใส่ท่าพักที่ 0 ให้ก่อน จะได้เห็นการเคลื่อนไหว */
  const put = (ks: Key[] | undefined, v: number) => setKey(ks?.length || now() < 0.05 ? ks : [{ t: 0, v: 0 }], now(), v);

  const onDragBone = (id: string, to: Pt) => {
    const b = base.current; if (!b) return;
    const pose = poseAt(live.current, now()), key = keyedPose(live.current, now()).rot[id] ?? 0;
    const v = key + aimBone(live.current.bones, pose, id, to) - (pose.rot[id] ?? 0);
    show({ ...live.current, tracks: { ...live.current.tracks, [id]: put(b.tracks[id], v) } });
  };
  const onDragRoot = (dx: number, dy: number) => {
    const b = base.current; if (!b) return; const p = keyedPose(b, now());
    show({ ...b, tracks: { ...b.tracks, "@x": put(b.tracks["@x"], p.x + dx), "@y": put(b.tracks["@y"], p.y + dy) } });
  };
  const onDragJoint = (a: Pt, to: Pt) => show({ ...live.current, bones: moveJoint(live.current.bones, a, to) });

  /* ── จังหวะ ── */
  const addKey = () => {
    settle(); const d = live.current, p = keyedPose(d, now());
    if (selBone === "@face") { face("normal"); return; }
    const ids = selBone === "@" ? PAIR : selBone ? [selBone] : Object.keys(d.tracks).filter((k) => d.tracks[k].length);
    if (!ids.length) { toast.info(t("เลือกข้อต่อก่อน แล้วค่อยเพิ่มจังหวะ", "Select a joint first, then add a key")); return; }
    const tr = { ...d.tracks }; for (const id of ids) tr[id] = setKey(tr[id], now(), id === "@x" ? p.x : id === "@y" ? p.y : p.rot[id] ?? 0);
    commit({ ...d, tracks: tr }); if (selBone) setSelKey({ row: selBone, t: now() });
  };
  const delKey = useCallback(() => {
    if (!selKey) return;
    commit((d) => {
      if (selKey.row === "@face") return { ...d, faces: dropFace(d.faces, selKey.t) };
      const tr = { ...d.tracks }; for (const id of selKey.row === "@" ? PAIR : [selKey.row]) tr[id] = dropKey(tr[id], selKey.t); return { ...d, tracks: tr };
    });
    setSelKey(null);
  }, [selKey, commit]);
  const mvKey = (row: string, a: number, b: number) => commit((d) => {
    if (row === "@face") { const m = d.faces.find((f) => Math.abs(f.t - a) < 0.02); return m ? { ...d, faces: setFace(dropFace(d.faces, a), b, m.face) } : d; }
    const tr = { ...d.tracks }; for (const id of row === "@" ? PAIR : [row]) if (tr[id]) tr[id] = moveKey(tr[id], a, b); return { ...d, tracks: tr };
  });
  const atMoment = selBone === "@face" || selKey?.row === "@face";
  const pickFace = (f: FaceKey) => {
    if (atMoment) { face(f); return; }
    const r = selStep ? stepRange(live.current, selStep) : null; commit((d) => faceRange(d, r, f)); if (!ck.playing) ck.seek(r ? r[0] : ck.t);
  };
  const face = (f: FaceKey) => { const at = settle(); commit((d) => ({ ...d, faces: setFace(d.faces.length || at < 0.05 ? d.faces : [{ t: 0, face: "normal" }], at, f) })); setSelKey({ row: "@face", t: at }); };
  const pose = (k: PoseKey) => {
    const r = addStep(live.current, k); if (!r) { toast.warning(t(`ชุดท่ายาวได้ไม่เกิน ${DUR_MAX} วินาที ลบท่าอื่นก่อน`, `The sequence can't be longer than ${DUR_MAX} seconds. Remove a motion first.`)); return; }
    setSelKey(null); commit(fitVoice(r.doc)); setPickStep(r.step.id); setMode("move"); ck.dur = live.current.dur; ck.seek(r.step.t); ck.play();
  };
  /** ชุดท่าสั้นลงแล้วเสียงพูดต้องยังเล่นจบ */
  const fitVoice = (d: PuppetDoc) => (d.voice ? growTo(d, d.voice.at + d.voice.dur) : d);
  const dropStep = (id: string) => { ck.stop(); commit((d) => fitVoice(removeStep(d, id))); setPickStep(null); setSelKey(null); ck.dur = live.current.dur; ck.seek(0); toast.undo(t("เอาท่าออกแล้ว", "Motion removed"), () => step("undo")); };
  const reorder = (a: number, b: number) => { ck.stop(); const id = seqOf(live.current)[a]?.id; setSelKey(null); commit((d) => moveStep(d, a, b)); const r = stepRange(live.current, id ?? null); if (r) ck.seek(r[0]); };

  /* ── ชั้น ── */
  const withEyes = (d: PuppetDoc): PuppetDoc => ({ ...d, eyes: findEyes(d.layers, srcs) });
  const thumbs = useRef(new Map<string, string>()).current;
  const thumb = (src: string) => {
    let u = thumbs.get(src); const c = srcs.get(src);
    if (!u && c) { const s = 48 / Math.max(c.width, c.height), x = document.createElement("canvas"); x.width = 48; x.height = 48; x.getContext("2d")!.drawImage(c, 24 - (c.width * s) / 2, 24 - (c.height * s) / 2, c.width * s, c.height * s); u = x.toDataURL(); thumbs.set(src, u); }
    return u ?? null;
  };
  const source: LayerSource<PuppetLayer> = {
    items: doc.layers,
    info: (l) => ({ id: l.id, name: l.name, autoName: t("ชั้น", "Layer"), thumb: thumb(l.src), hidden: l.hidden, locked: l.locked, groupId: l.groupId, groupName: l.groupName, badge: l.role === "eye" ? t("ตา", "Eyes") : l.role === "mouth" ? t("ปาก", "Mouth") : l.role === "brow" ? t("คิ้ว", "Brows") : null }),
    patch: (l, p) => ({ ...l, ...p, name: p.name ?? l.name }),
    onChange: (layers, kind) => commit((d) => (kind === "hide" || kind === "delete" || kind === "restore" ? withEyes({ ...d, layers }) : { ...d, layers })),
    selected: selLayers, onSelect: (ids) => { setSelLayers(ids); if (ids.length && wide) setTab("layer"); },
  };
  const layers = useLayerActions(source);
  const patchLayers = (ids: string[], p: Partial<PuppetLayer>) => commit((d) => { const n = { ...d, layers: d.layers.map((l) => (ids.includes(l.id) ? { ...l, ...p } : l)) }; return "role" in p || "face" in p ? withEyes(n) : n; });

  const checks = useMemo(() => checkPuppet(doc, alphaReader(doc.layers, srcs)),
    // ผลตรวจขึ้นกับชั้นและกระดูกเท่านั้น (ไม่คิดใหม่ตอนแก้จังหวะ)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.layers, base.current ? null : doc.bones]);
  const bad = checks.filter((c) => c.level !== "ok").length;

  /* ── โหมด / กรรไกร ── */
  const setMode = (m: Mode) => { if (m !== "move") ck.stop(); setModeRaw(m); setPoly([]); setPolyDone(false); };
  const stageRef = useRef<HTMLElement>(null), [tip, setTip] = useState(true);
  useEffect(() => { setTip(true); const h = setTimeout(() => setTip(false), 6000); return () => clearTimeout(h); }, [mode]);   // คำแนะนำหายเอง ไม่บังหัวตัวละคร
  const doCut = (ids: string[], part: Part, label: string, keep: boolean) => {
    const a = live.current.bones.find((b) => b.id === part.bones[0]);
    const r = cutPieces(live.current, srcs, new Set(ids), poly, part.bones, label, keep && a && !part.role ? { x: a.x, y: a.y, r: Math.max(10, Math.hypot(a.tx - a.x, a.ty - a.y) * 0.3) } : null, part.role);
    if (!r.newIds.length) { toast.warning(t("ในเส้นที่วาดไม่มีภาพของชั้นที่เลือก", "The outline contains nothing from the chosen layers")); return; }
    commit(withEyes(r.doc)); setSelLayers([]); setMode(part.role === "eye" ? "cut" : "move");
    toast.undo(t(`ตัดออกมา ${r.newIds.length} ชิ้นแล้ว`, `Cut out ${r.newIds.length} piece(s)`), () => step("undo"));
  };
  const openCut = (part: string) => { setCutPart(part); setMode("cut"); if (!wide) stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const fill = async (id: string, way: FillWay, line: Pt[] | null = null) => {
    if (filling) return; setFilling(t("กำลังเติมภาพ…", "Filling…")); const from = live.current;
    try {
      await new Promise((r) => setTimeout(r, 30));   // ให้ข้อความขึ้นก่อนเริ่มงานหนัก
      const { fillLayer } = await import("@/lib/puppet2d/fill"), r = await fillLayer(from, srcs, id, line, way, (p) => setFilling(p.pct != null && p.pct < 100 ? t(`กำลังโหลดตัวช่วยเติมภาพ ${Math.round(p.pct)}% (ครั้งแรกครั้งเดียว)`, `Downloading the fill helper ${Math.round(p.pct)}% (first time only)`) : t("กำลังเติมภาพ อาจใช้เวลา 5-60 วินาที…", "Filling. This can take 5-60 seconds…")));
      if (!r) { toast.info(line ? t("ในเส้นไม่มีที่โปร่งใสของชั้นนี้", "This layer has no transparent area inside the outline") : t("ชั้นนี้ไม่มีรูที่ถูกชิ้นอื่นบัง", "Nothing on this layer is hidden by other pieces")); return; }
      const next = r.doc.layers.find((l) => l.id === id)!;
      commit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id && l.src === from.layers.find((q) => q.id === id)?.src ? { ...l, src: next.src, left: next.left, top: next.top, w: next.w, h: next.h } : l)) }));
      if (line) { setMode("move"); }
      toast.undo(t("เติมภาพแล้ว ลองกดเล่นดู", "Filled. Press play to check"), () => step("undo"));
    } catch (e) { toast.error(`${t("เติมภาพไม่สำเร็จ", "Couldn't fill it")} · ${(e as Error).message}`, { details: e }); } finally { setFilling(null); }
  };
  const onFix = (c: Check) => {
    if (c.layerId) setSelLayers([c.layerId]);
    if (c.fix === "fill") { if (c.layerId) void fill(c.layerId, "fast"); return; }
    if (c.fix === "hide") { commit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === c.layerId ? { ...l, hidden: true } : l)) })); toast.undo(t("ซ่อนชั้นแล้ว", "Layer hidden"), () => step("undo")); return; }
    if (c.fix === "full-body") { commit(addFullBody); setMode("rig"); setTab("bones"); return; }
    if (c.fix !== "bind-hair") { openCut(c.fix === "mark-eye" ? "eye" : c.fix === "mark-mouth" ? "mouth" : c.part ?? "arm"); return; }
    setTab(wide || selLayers.length ? "layer" : "layers");
  };

  /* ── บันทึก ── */
  const save = async (): Promise<boolean> => {
    try {
      const d = live.current, { thumbOf } = await import("@/lib/puppet2d/export");
      const nm = name.trim() || t("ตัวละครไม่มีชื่อ", "Untitled character");
      rev.current = await savePuppet({ id: opened.id, name: nm, doc: d, srcs, rev: rev.current }, thumbOf(d, srcs), setUpPct); setName((n) => (n.trim() ? n : nm)); setSaved({ doc: d, name: nm });
      toast.success(t("บันทึกแล้ว เปิดได้ทุกเครื่อง", "Saved. You can open it on any computer.")); return true;
    } catch (e) {
      if (e instanceof ConflictError) setClash(e.message);
      else toast.error(`${t("บันทึกไม่สำเร็จ งานยังอยู่บนจอ ลองใหม่หรือดาวน์โหลดไฟล์งานเก็บไว้", "Couldn't save. Your work is still on screen; retry or download the project file.")} · ${(e as Error).message}`, { details: e });
      return false;
    } finally { setUpPct(null); }
  };
  /** มีคนบันทึกไปก่อน → เก็บของเราเป็นตัวใหม่ ไม่ทับของเขา */
  const saveAsCopy = async () => {
    setClash(null);
    try {
      const d = live.current, { thumbOf } = await import("@/lib/puppet2d/export"), id = crypto.randomUUID(), nm = `${name.trim() || t("ตัวละคร", "Character")} (${t("ของฉัน", "mine")})`;
      await savePuppet({ id, name: nm, doc: d, srcs, rev: null }, thumbOf(d, srcs), setUpPct); setSaved({ doc: d, name }); toast.success(t(`เก็บเป็น "${nm}" แล้ว`, `Saved as "${nm}"`)); onForked(id);
    } catch (e) { toast.error((e as Error).message, { details: e }); } finally { setUpPct(null); }
  };
  const download = async () => {
    try { const { downloadBlob } = await import("@/lib/promo-video/media"); downloadBlob(await puppetFile({ id: opened.id, name, doc: live.current, srcs }), `${name || "puppet"}${PUPPET_EXT}`); }
    catch (e) { toast.error(t("สร้างไฟล์งานไม่สำเร็จ", "Couldn't create the project file"), { details: e }); }
  };
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [dirty]);

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.defaultPrevented || isTypingTarget(e.target) || exportOpen || addOpen || shopOpen || leave || !canEdit) return;
    const mod = e.ctrlKey || e.metaKey, k = shortcutKey(e);
    if (mod && k === "z") { e.preventDefault(); step(e.shiftKey ? "redo" : "undo"); } else if (mod && k === "y") { e.preventDefault(); step("redo"); }
    else if (e.key === "Escape" && mode === "cut") setMode("move");
    else if ((e.key === "Delete" || e.key === "Backspace") && selKey) { e.preventDefault(); delKey(); }
    else if (layers.hotkey(e as unknown as Parameters<typeof layers.hotkey>[0])) e.preventDefault();
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);

  const pickBone = (id: string | null) => setSelBone(id);
  const one = selLayers.filter((i) => doc.layers.some((l) => l.id === i));
  const modes: { k: Mode; icon: string; label: string; tip: string }[] = [
    { k: "move", icon: "hand-finger", label: t("ขยับ", "Pose"), tip: t("ลากจุดเพื่อเปลี่ยนท่า", "Drag dots to change the pose") },
    { k: "rig", icon: "arrows-move", label: t("จัดกระดูก", "Place bones"), tip: t("ลากจุดให้ตรงคอ ไหล่ ศอก มือ เอว แล้วกด \"ขยับ\"", "Drag dots onto the neck, shoulder, elbow, hand and waist, then choose \"Pose\"") },
    { k: "cut", icon: "scissors", label: t("กรรไกร", "Scissors"), tip: t("วาดล้อมส่วนที่จะแยกเป็นชิ้น", "Draw around a part to separate it") },
  ];
  const layersUi = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 p-2"><b className="text-[13px] text-[var(--ui-text)]">{t("ชั้นภาพ", "Layers")} · {doc.layers.length}</b>
        <button type="button" className={btnLine} disabled={!canEdit} onClick={() => setAddOpen({})} title={t("เพิ่มชั้น เช่น ตายิ้มที่วาดแยกไว้", "Add layers, such as a separate smiling-eyes drawing")}><Icon name="plus" /> {t("เพิ่มรูป", "Add")}</button></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2"><LayersPanel {...source} actions={layers} onHover={(ids) => setHover(ids ?? [])} collapseKey={`puppet.${opened.id}`} readOnly={!canEdit} /></div>
    </div>
  );
  const cutUi = mode === "cut" && polyDone ? <CutPanel doc={doc} srcs={srcs} thumb={thumb} poly={poly} selected={one} start={cutPart} onStart={setCutPart} onHover={setHover} onCancel={() => { setPoly([]); setPolyDone(false); setHover([]); }} onCut={(...a) => { setHover([]); doCut(...a); }} onFill={(id) => { setHover([]); void fill(id, "fast", poly); }} /> : null;
  const active = !wide || tab !== "layers" ? tab : "move";
  const side = cutUi && wide ? <div className="h-full overflow-y-auto p-3">{cutUi}</div> : (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-2 pt-2"><ScrollTabs activeKey={active} onChange={setTab} fill ariaLabel={t("เครื่องมือ", "Tools")} items={[
        { key: "move", label: t("ท่า", "Motion"), icon: "run" }, { key: "talk", label: t("พูด", "Talk"), icon: "message-circle" }, { key: "check", label: t("แยกชิ้น", "Parts"), icon: "puzzle", count: bad }, ...(wide ? [] : [{ key: "layers", label: t("ชั้น", "Layers"), icon: "photo" }]),
        { key: "layer", label: t("ตั้งค่าชั้น", "Setup"), icon: "settings" }, { key: "bones", label: t("กระดูก", "Bones"), icon: "arrows-move" },
      ]} /></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {active === "move" && <PosePanel doc={doc} clock={ck} canEdit={canEdit} shots={shots} selStep={selStep} atMoment={atMoment} onPose={pose} onFace={pickFace} onOwnFace={(f, role) => setAddOpen({ face: f, role })} onChange={commit} />}
        {active === "talk" && <TalkPanel doc={doc} clock={ck} canEdit={canEdit} selStep={selStep} onChange={commit} onUndo={() => step("undo")} />}
        {active === "bones" && <BonePanel doc={doc} canEdit={canEdit} showBones={showBones} onShowBones={setShowBones} selBone={selBone} onSelBone={pickBone} onChange={commit} />}
        {active === "layers" && <div className="h-[420px]">{layersUi}</div>}
        {active === "layer" && <LayerPanel doc={doc} ids={one} canEdit={canEdit} filling={filling} onFill={(id, way) => void fill(id, way)} onPatch={patchLayers} />}
        {active === "check" && <><PartsGuide doc={doc} canEdit={canEdit} onCut={openCut} />{filling && <p role="status" className="mb-2 text-[13px]">{filling}</p>}<CheckPanel checks={checks} canEdit={canEdit} onFix={onFix} onHover={(id) => setHover(id ? [id] : [])} /></>}
      </div>
    </div>
  );
  const stage = (
    <div className="relative h-full min-h-0">
      <Stage doc={doc} srcs={srcs} clock={ck} mode={mode} showBones={showBones} selBone={selBone} hover={hover} poly={poly} canEdit={canEdit} onSelBone={pickBone}
        onDragStart={dragStart} onDragBone={onDragBone} onDragRoot={onDragRoot} onDragJoint={onDragJoint} onDragEnd={dragEnd} onPoly={(p, done, small) => { setPoly(p); setPolyDone(done && p.length > 0); if (small) toast.info(t("เส้นเล็กเกินไป กด + ซูมเข้าก่อนแล้ววาดใหม่", "That outline is too small. Zoom in with + and draw again")); }} />
      <div className={`${card} absolute left-2 top-2 z-20 flex gap-1 p-1`} role="group" aria-label={t("โหมด", "Mode")}>
        {modes.map((m) => <button key={m.k} type="button" className={chip(mode === m.k)} aria-pressed={mode === m.k} disabled={!canEdit} title={m.tip} onClick={() => setMode(m.k)}><Icon name={m.icon} /><span className="hidden sm:inline">{m.label}</span></button>)}
      </div>
      {tip && mode !== "move" && !polyDone && <div className="pointer-events-none absolute inset-x-0 top-14 z-20 text-center"><span className="rounded-full bg-[var(--ui-text)] px-3 py-1 text-[12px] text-[var(--ui-panel)]">{modes.find((m) => m.k === mode)!.tip}</span></div>}
      {mode === "cut" && polyDone && !wide && <div className={`${card} absolute inset-x-2 bottom-2 z-30 max-h-[48%] overflow-y-auto p-3 shadow-lg`}>{cutUi}</div>}
    </div>
  );
  const time = <div className="flex h-full min-h-0 flex-col"><SeqStrip doc={doc} clock={ck} sel={selStep} shots={shots} canEdit={canEdit} onSel={(id) => { setPickStep(id); setSelKey(null); if (selBone === "@face") setSelBone(null); }} onRemove={dropStep} onMove={reorder} /><div className="min-h-0 flex-1"><Timeline doc={doc} clock={ck} sel={selKey} selBone={selBone} canEdit={canEdit} onSel={setSelKey} onSelBone={pickBone} onAdd={addKey} onDelete={delKey} onMove={mvKey} /></div></div>;

  return (
    <div className="flex h-[calc(100dvh-var(--app-topbar-h,64px))] min-h-[560px] flex-col gap-2 bg-[var(--ui-page)] p-2 max-lg:h-auto">
      <header className={`${card} flex flex-wrap items-center gap-2 p-2`}>
        <button type="button" className={btnLine} onClick={() => (dirty && canEdit ? setLeave(true) : onBack())}><Icon name="arrow-left" /> <span className="hidden sm:inline">{t("งานทั้งหมด", "All characters")}</span></button>
        <input value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label={t("ชื่อตัวละคร", "Character name")} className="h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-[15px] font-semibold text-[var(--ui-text)] hover:border-[var(--ui-border)] sm:max-w-xs" />
        <span className="flex-1 max-sm:hidden" />
        <button type="button" className={btnLine} disabled={!canEdit || !past.current.length} onClick={() => step("undo")} title="Ctrl+Z" aria-label={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" /></button>
        <button type="button" className={btnLine} disabled={!canEdit || !future.current.length} onClick={() => step("redo")} title="Ctrl+Y" aria-label={t("ทำซ้ำ", "Redo")}><Icon name="arrow-forward-up" /></button>
        <button type="button" className={btnLine} onClick={() => void download()} title={t("เก็บเป็นไฟล์ ย้ายไปเปิดเครื่องอื่นได้", "Keep a file you can open on another computer")}><Icon name="download" /> <span className="hidden sm:inline">{t("ไฟล์งาน", "Project file")}</span></button>
        <button type="button" className={btnLine} onClick={() => { ck.stop(); setExportOpen(true); }}><Icon name="movie" /> {t("ส่งออก", "Export")}</button>
        {canEdit && <button type="button" className={btnLine} onClick={() => { ck.stop(); setShopOpen(true); }}><Icon name="building-store" /> <span className="hidden sm:inline">{t("ขึ้นหน้าร้าน", "Put in a shop")}</span><span className="sm:hidden">{t("หน้าร้าน", "Shop")}</span></button>}
        {canEdit && <SaveButton onSave={async () => { await save(); }} disabled={!dirty} label={upPct != null ? `${Math.round(upPct * 100)}%` : dirty ? t("บันทึก", "Save") : t("บันทึกแล้ว", "Saved")} />}
      </header>
      {wide ? (
        <div className="grid min-h-0 flex-1 grid-cols-[260px_minmax(0,1fr)_300px] xl:grid-cols-[300px_minmax(0,1fr)_320px] gap-2">
          <section className={`${card} min-h-0 overflow-hidden`}>{layersUi}</section>
          <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_270px] gap-2"><section className={`${card} min-h-0 overflow-hidden`}>{stage}</section><section className={`${card} min-h-0 overflow-hidden`}>{time}</section></div>
          <section className={`${card} min-h-0 overflow-hidden`}>{side}</section>
        </div>
      ) : (
        <><section ref={stageRef} className={`${card} h-[56dvh] min-h-[320px] overflow-hidden`}>{stage}</section><section className={`${card} h-[280px] overflow-hidden`}>{time}</section><section className={`${card} overflow-hidden`}>{side}</section></>
      )}
      {exportOpen && <ExportModal doc={doc} srcs={srcs} name={name} time={ck.t} canEdit={canEdit} onClose={() => setExportOpen(false)} />}
      {shopOpen && <ShopModal id={opened.id} doc={doc} srcs={srcs} save={async () => (dirty ? save() : true)} onClose={() => setShopOpen(false)} />}
      {addOpen && <ImportModal title={addOpen.face ? t("เลือกภาพที่วาดเอง", "Choose your own picture") : t("เพิ่มชั้นจากไฟล์", "Add layers from a file")} onClose={() => setAddOpen(null)} onDone={(r) => {
        const b = buildDoc(r); b.srcs.forEach((c, k) => srcs.set(k, c));
        const k = Math.min(live.current.w / r.w, live.current.h / r.h);   // ไฟล์คนละขนาด → ย่อให้เท่าแผ่นงาน
        const resize = (l: PuppetLayer, z: number, left: number, top: number): PuppetLayer => { const n = document.createElement("canvas"); n.width = Math.max(1, Math.round(l.w * z)); n.height = Math.max(1, Math.round(l.h * z)); const x = n.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(srcs.get(l.src)!, 0, 0, n.width, n.height); const s = newId("s"); srcs.set(s, n); return { ...l, src: s, left, top, w: n.width, h: n.height }; };
        const { face: f, role } = addOpen, same = Math.abs(r.w / r.h - live.current.w / live.current.h) < 0.03;
        const tag = (l: PuppetLayer): PuppetLayer => (f && role ? { ...l, hidden: undefined, role, face: f, bones: live.current.bones.some((q) => q.id === "head") ? ["head"] : l.bones } : l);
        const now = f && role && !same ? live.current.layers.filter((l) => l.role === role && !l.face && !l.hidden) : [];   // รูปที่ตัดมาแค่ตา/ปาก → วางทับของเดิมพอดี
        const add = now.length ? (() => { const x0 = Math.min(...now.map((l) => l.left)), y0 = Math.min(...now.map((l) => l.top)), w = Math.max(...now.map((l) => l.left + l.w)) - x0, h = Math.max(...now.map((l) => l.top + l.h)) - y0, bx = Math.min(...b.doc.layers.map((l) => l.left)), by = Math.min(...b.doc.layers.map((l) => l.top)), bw = Math.max(...b.doc.layers.map((l) => l.left + l.w)) - bx, bh = Math.max(...b.doc.layers.map((l) => l.top + l.h)) - by, q = w / bw;
          return b.doc.layers.map((l) => tag(resize(l, q, Math.round(x0 + (l.left - bx) * q), Math.round(y0 + h / 2 - (bh * q) / 2 + (l.top - by) * q)))); })()
          : b.doc.layers.map(tag).map((l) => (Math.abs(k - 1) < 0.004 ? l : resize(l, k, Math.round(l.left * k), Math.round(l.top * k))));
        commit((d) => withEyes({ ...d, layers: [...d.layers, ...add] })); setSelLayers(add.map((l) => l.id)); if (!f) setTab("layer"); setAddOpen(null);
      }} />}
      <ConfirmDialog open={!!clash} onClose={() => setClash(null)} onConfirm={() => void saveAsCopy()} title={t("มีคนบันทึกงานนี้ไปก่อน", "Someone else saved this first")} message={`${clash ?? ""} · ${t("เก็บงานของคุณเป็นตัวใหม่แยกไว้ เพื่อไม่ทับกัน", "Save yours as a separate character so nothing is overwritten.")}`} confirmText={t("เก็บเป็นตัวใหม่", "Save as new")} cancelText={t("กลับไปก่อน", "Not now")} />
      <ConfirmDialog open={leave} onClose={() => setLeave(false)} onConfirm={onBack} title={t("ยังไม่ได้บันทึก", "Unsaved changes")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")} confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} variant="danger" />
    </div>
  );
}
