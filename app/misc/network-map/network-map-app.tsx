"use client";
/**
 * 🌐 ผังอินเทอร์เน็ต — หน้าหลัก (แบบ A: ไอคอนซ้าย · ผังกลาง · แก้ขวา · แท็บล่าง) · มือถือ: ผังบน แถบไอคอนเลื่อนข้าง แผงแก้ใต้ผัง
 *   ข้อมูล = lib/network-map (ผังเดียวทั้งบริษัท) เก็บผ่าน /api/canvas-sketch (entity network_map/main · กันบันทึกทับกัน · audit พร้อมสรุปสิ่งที่เปลี่ยน)
 *   ย้อนกลับ/ทำซ้ำ 100 ขั้น (Ctrl+Z / Ctrl+Y) · ลบ = ถังขยะ (แจ้งผลมีปุ่มย้อนกลับ) · บันทึก Ctrl+S (SaveButton กลาง)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { SaveButton } from "@/components/save-button";
import { SaveImageButton } from "@/components/report/save-image-button";
import { ErrorState, LoadingState } from "@/components/state-views";
import { askConfirm } from "@/components/modal/ask-dialog";
import { BoardFullscreenButton } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { shortcutKey } from "@/lib/shortcut-key";
import { isTypingTarget } from "@/lib/board-kit";
import { ERP_ICONS } from "@/lib/erp-icons";
import {
  NET_ENTITY_ID, NET_ENTITY_TYPE, NET_PRINT_DEFAULT, setCableColorLabel, type NetPrintParts, addFloorTop, arrangeIntoFloors, buildingAt, deviceSize, floorAt, hasLink, isLive, liveFloors, misplacedInFloors, moveFloor, removeFloor, resizeFloor, meshSummary, netSceneChanges, networkMapPrintHtml, newNetId,
  parseNetScene, pathToInternet, portAlerts, purgeDevice, restoreDevice, seedNetworkMap, trashDevice, typeOf, looksLikeSecret,
  type NetBuilding, type NetCheckItem, type NetDevice, type NetDeviceType, type NetLink, type NetScene,
} from "@/lib/network-map";
import { MapCanvas, type NmSelection } from "./map-canvas";
import { ERPModal } from "@/components/modal";
import { CableTable, CheckModal, Checklist, DeviceTable, Inspector, Palette, Trash, TypeModal, type BottomActions, type InspectorActions } from "./panels";

const HISTORY_MAX = 100;
const parseBool = (v: unknown) => (typeof v === "boolean" ? v : null);
type Tab = "table" | "cables" | "kit" | "setup" | "trash";
const parseParts = (v: unknown): NetPrintParts | null => (v && typeof v === "object" && "map" in v ? { ...NET_PRINT_DEFAULT, ...(v as Partial<NetPrintParts>) } : null);

/** ไอคอนเส้นจากทะเบียนกลาง → path ใช้วาดในภาพส่งออก (ไอคอนอัปโหลด/ขยับ = ไม่มีเส้น ใช้กล่องแทน) */
function iconPaths(icon: string): string[] | null {
  const key = icon.startsWith("i:") ? icon.slice(2).split("#")[0] : null;
  const hit = ERP_ICONS.find((i) => i.key === (key ?? "box")) ?? ERP_ICONS.find((i) => i.key === "box");
  return hit?.d ?? null;
}

export function NetworkMapApp({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void } = {}) {
  const t = useT();
  const toast = useToast();
  const [scene, setScene] = useState<NetScene | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  const [editable, setEditable] = useState(false);
  const [fromSeed, setFromSeed] = useState(false);
  const savedRef = useRef<NetScene | null>(null);
  const [savedSig, setSavedSig] = useState("");
  const past = useRef<NetScene[]>([]);
  const future = useRef<NetScene[]>([]);
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const [histTick, setHistTick] = useState(0);
  const [selected, setSelected] = useState<NmSelection>(null);
  const [building, setBuilding] = useState<string | null>(null);
  const [floor, setFloor] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const [tab, setTab] = useState<Tab>("table");
  const [anim, setAnim] = useUserPref<boolean>("network_map_anim", true, parseBool);
  const [dark, setDark] = useUserPref<boolean>("network_map_dark", false, parseBool);
  const [printParts, setPrintParts] = useUserPref<NetPrintParts>("network_map_print_parts", NET_PRINT_DEFAULT, parseParts);
  const [printOpen, setPrintOpen] = useState(false);
  const [typeModal, setTypeModal] = useState<{ open: boolean; ty: NetDeviceType | null }>({ open: false, ty: null });
  const [checkModal, setCheckModal] = useState<{ open: boolean; item: NetCheckItem | null; group: NetCheckItem["group"] }>({ open: false, item: null, group: "device" });
  const fs = useFullscreenStage("network_map_fullscreen", { phoneAlways: false });
  const sceneRef = useRef<NetScene | null>(null);
  sceneRef.current = scene;

  // ─── โหลด ───
  const load = useCallback(async () => {
    setLoadErr(null);
    try {
      const r = await apiFetch(`/api/canvas-sketch?entity_type=${NET_ENTITY_TYPE}&entity_id=${NET_ENTITY_ID}`);
      if (r.status === 401 || r.status === 403) { setLoadErr(t("คุณไม่มีสิทธิ์ดูผังอินเทอร์เน็ต — ขอสิทธิ์ \"ดูผังอินเทอร์เน็ต\" จากผู้ดูแล", "You don't have access to the network map — ask an admin for \"View network map\"")); return; }
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      const parsed = parseNetScene(j.data?.scene);
      setEditable(!!j.data?.can_edit);
      setRev(Number(j.data?.rev) || 0);
      if (parsed) { setScene(parsed); savedRef.current = parsed; setSavedSig(JSON.stringify(parsed)); setFromSeed(false); }
      else { const s = seedNetworkMap(); setScene(s); savedRef.current = null; setSavedSig(""); setFromSeed(true); }
      past.current = []; future.current = []; setHistTick((x) => x + 1);
      setFocusKey((k) => k + 1);
    } catch (e) {
      setLoadErr(t("โหลดผังไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the map. Try again.") + (e instanceof Error ? ` (${e.message})` : ""));
    }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const sig = useMemo(() => (scene ? JSON.stringify(scene) : ""), [scene]);
  const dirty = !!scene && sig !== savedSig;
  // บอกหน้าแม่ว่ามีงานค้างไหม (ถามก่อนสลับแท็บ) — ผังตั้งต้นที่ยังไม่ได้แตะ ไม่นับ
  const onDirtyRef = useRef(onDirtyChange);
  onDirtyRef.current = onDirtyChange;
  const unsaved = dirty && !(fromSeed && !past.current.length);
  useEffect(() => { onDirtyRef.current?.(unsaved); }, [unsaved]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ─── แก้ + ประวัติย้อนกลับ ───
  /** key = รวมการพิมพ์ช่องเดียวกันติด ๆ กันเป็น 1 ขั้นย้อน */
  const update = useCallback((fn: (s: NetScene) => NetScene, key?: string) => {
    const cur = sceneRef.current;
    if (!cur) return;
    const next = fn(cur);
    if (next === cur) return;
    const nowMs = Date.now();
    const merge = key && lastKey.current && lastKey.current.key === key && nowMs - lastKey.current.at < 1500;
    if (!merge) { past.current.push(cur); if (past.current.length > HISTORY_MAX) past.current.shift(); future.current = []; }
    lastKey.current = key ? { key, at: nowMs } : null;
    setScene(next);
    setHistTick((x) => x + 1);
  }, []);
  const gesture = useRef<NetScene | null>(null);
  const onGestureStart = useCallback(() => { gesture.current = sceneRef.current; }, []);
  /** การลาก = 1 ขั้นย้อน (เก็บจุดก่อนลาก) */
  const commitGesture = useCallback((fn: (s: NetScene) => NetScene) => {
    const before = gesture.current ?? sceneRef.current;
    const cur = sceneRef.current;
    if (!cur || !before) return;
    const next = fn(cur);
    past.current.push(before); if (past.current.length > HISTORY_MAX) past.current.shift(); future.current = [];
    gesture.current = null; lastKey.current = null;
    setScene(next); setHistTick((x) => x + 1);
  }, []);
  const undo = useCallback(() => {
    const prev = past.current.pop(); const cur = sceneRef.current;
    if (!prev || !cur) return;
    future.current.push(cur); lastKey.current = null; setScene(prev); setHistTick((x) => x + 1);
  }, []);
  const redo = useCallback(() => {
    const nxt = future.current.pop(); const cur = sceneRef.current;
    if (!nxt || !cur) return;
    past.current.push(cur); lastKey.current = null; setScene(nxt); setHistTick((x) => x + 1);
  }, []);
  void histTick;

  // ─── บันทึก ───
  const save = useCallback(async () => {
    const cur = sceneRef.current;
    if (!cur || !editable) return;
    if (!dirty) { toast.info(t("ยังไม่มีอะไรเปลี่ยน", "Nothing to save")); return; }
    const secrets = cur.devices.filter((d) => isLive(d) && looksLikeSecret(d.note));
    if (secrets.length) {
      toast.warning(t(`หมายเหตุของ "${secrets[0].name}" ดูเหมือนมีรหัสผ่าน — ลบออกก่อนบันทึก`, `The note on "${secrets[0].name_en || secrets[0].name}" looks like a password — remove it before saving`));
      setSelected({ kind: "device", id: secrets[0].id });
      return;
    }
    try {
      const r = await apiFetch("/api/canvas-sketch", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type: NET_ENTITY_TYPE, entity_id: NET_ENTITY_ID, scene: cur, base_rev: rev, changes: netSceneChanges(savedRef.current, cur) }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 || r.status === 403) { toast.error(t("คุณไม่มีสิทธิ์แก้ผังนี้", "You can't edit this map")); return; }
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      if (j.conflict) {
        toast.action(t("มีคนบันทึกผังนี้ไปก่อน — โหลดของล่าสุดแล้วแก้ใหม่", "Someone saved this map first — reload the latest and redo your change"), t("โหลดใหม่", "Reload"), () => void load(), { variant: "warning", ms: 15000 });
        return;
      }
      setRev(Number(j.rev) || rev + 1);
      savedRef.current = cur; setSavedSig(JSON.stringify(cur)); setFromSeed(false);
      toast.success(t("บันทึกผังแล้ว", "Map saved"));
    } catch (e) {
      toast.error(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Couldn't save. Try again."), { details: e });
    }
  }, [dirty, editable, load, rev, t, toast]);

  // ─── คำสั่ง ───
  const addDevice = useCallback((typeKey: string, at?: { x: number; y: number }) => {
    const s = sceneRef.current; if (!s || !editable) return;
    const ty = typeOf(s, typeKey);
    const b = (building && s.buildings.find((x) => x.id === building && isLive(x))) || s.buildings.find(isLive);
    const pos = at ?? (b ? { x: b.x + 24 + Math.round(Math.random() * 40), y: b.y + 50 + Math.round(Math.random() * 40) } : { x: 40, y: 40 });
    const id = newNetId("d");
    const bid = buildingAt(s, pos.x + 10, pos.y + 10) ?? b?.id ?? "";
    const fl = floorAt(s, bid, pos.y + 20);
    const d: NetDevice = {
      id, name: ty.label, name_en: ty.label_en, type: ty.key, building: bid, x: pos.x, y: pos.y, status: "active", ...(fl ? { floor: fl } : {}),
      ...(ty.ports ? { ports: ty.ports } : {}), ...(["pc", "laptop", "printer", "camera", "tv"].includes(ty.key) ? { small: true } : {}),
    };
    update((sc) => ({ ...sc, devices: [...sc.devices, d] }));
    setSelected({ kind: "device", id });
  }, [building, editable, update]);

  const deleteSelected = useCallback(() => {
    const s = sceneRef.current; if (!s || !selected || !editable) return;
    const at = new Date().toISOString();
    if (selected.kind === "device") {
      const d = s.devices.find((x) => x.id === selected.id); if (!d) return;
      update((sc) => trashDevice(sc, d.id, at));
      toast.undo(t(`ลบ "${d.name}" ไปถังขยะแล้ว`, `Moved "${d.name_en || d.name}" to trash`), () => update((sc) => restoreDevice(sc, d.id)));
    } else if (selected.kind === "link") {
      const ids = new Set(selected.ids?.length ? selected.ids : [selected.id]);
      update((sc) => ({ ...sc, links: sc.links.map((l) => (ids.has(l.id) ? { ...l, deleted_at: at } : l)) }));
      toast.undo(ids.size > 1 ? t(`ลบสาย ${ids.size} เส้นแล้ว`, `${ids.size} cables deleted`) : t("ลบสายแล้ว", "Cable deleted"), () => update((sc) => ({ ...sc, links: sc.links.map((l) => (ids.has(l.id) ? { ...l, deleted_at: null } : l)) })));
    } else {
      const inside = s.devices.filter((d) => isLive(d) && d.building === selected.id).length;
      if (inside) { toast.warning(t(`ตึกนี้ยังมีอุปกรณ์ ${inside} ชิ้น — ย้ายหรือลบอุปกรณ์ก่อน`, `This building still has ${inside} devices — move or delete them first`)); return; }
      update((sc) => ({ ...sc, buildings: sc.buildings.map((b) => (b.id === selected.id ? { ...b, deleted_at: at } : b)) }));
      toast.undo(t("ลบตึกไปถังขยะแล้ว", "Building moved to trash"), () => update((sc) => ({ ...sc, buildings: sc.buildings.map((b) => (b.id === selected.id ? { ...b, deleted_at: null } : b)) })));
    }
    setSelected(null);
  }, [editable, selected, t, toast, update]);

  const connect = useCallback((from: string, to: string) => {
    const s = sceneRef.current; if (!s || !editable || from === to) return;
    if (hasLink(s, from, to)) { toast.info(t("2 อุปกรณ์นี้ต่อสายกันอยู่แล้ว", "These two are already connected")); return; }
    const id = newNetId("l");
    update((sc) => ({ ...sc, links: [...sc.links, { id, from, to, kind: "lan" }] }));
    setSelected({ kind: "link", id });
  }, [editable, t, toast, update]);

  const ia: InspectorActions = {
    patchDevice: (id, patch, key) => update((sc) => ({ ...sc, devices: sc.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }), key),
    patchLink: (id, patch, key) => update((sc) => ({ ...sc, links: sc.links.map((l) => (l.id === id ? { ...l, ...patch } : l)) }), key),
    patchBuilding: (id, patch, key) => update((sc) => ({ ...sc, buildings: sc.buildings.map((b) => (b.id === id ? { ...b, ...patch } : b)) }), key),
    deleteSelected, connect, select: setSelected,
    setLinksColor: (ids, color) => {
      const set = new Set(ids);
      update((sc) => ({ ...sc, links: sc.links.map((l) => { if (!set.has(l.id)) return l; if (color) return { ...l, color }; const { color: _c, ...rest } = l; return rest; }) }));
      if (ids.length > 1) toast.undo(t(`เปลี่ยนสีสาย ${ids.length} เส้นแล้ว`, `Recolored ${ids.length} cables`), undo);
    },
    setColorLabel: (color, label, label_en, key) => update((sc) => setCableColorLabel(sc, color, label, label_en), key),
    setDeviceFloor: (id, fid) => update((sc) => {
      const next = { ...sc, devices: sc.devices.map((d) => (d.id === id ? { ...d, floor: fid } : d)) };
      const d = next.devices.find((x) => x.id === id);
      if (!d || !misplacedInFloors(next, d.building).some((x) => x.id === id)) return next;
      // ย้ายกล่องเข้าแถบชั้นใหม่ — เฉพาะตัวนี้ ตัวอื่นอยู่ที่เดิม
      const moved = arrangeIntoFloors(next, d.building).devices.find((x) => x.id === id);
      return moved ? { ...next, devices: next.devices.map((x) => (x.id === id ? { ...x, x: moved.x, y: moved.y } : x)) } : next;
    }),
    addFloor: (bid) => {
      const b = sceneRef.current?.buildings.find((x) => x.id === bid);
      const n = liveFloors(b).length + 1;
      update((sc) => addFloorTop(sc, bid, { id: newNetId("f"), name: `ชั้น ${n}`, name_en: `Floor ${n}`, h: 160 }));
    },
    patchFloor: (bid, fid, patch, key) => update((sc) => ({ ...sc, buildings: sc.buildings.map((b) => (b.id === bid ? { ...b, floors: liveFloors(b).map((f) => (f.id === fid ? { ...f, ...patch } : f)) } : b)) }), key),
    moveFloor: (bid, i, dir) => update((sc) => moveFloor(sc, bid, i, dir)),
    removeFloor: (bid, fid) => {
      update((sc) => removeFloor(sc, bid, fid));
      toast.undo(t("ลบชั้นแล้ว", "Floor deleted"), undo);
      if (floor === fid) setFloor(null);
    },
    arrangeFloors: (bid) => {
      const n = sceneRef.current ? misplacedInFloors(sceneRef.current, bid).length : 0;
      update((sc) => arrangeIntoFloors(sc, bid));
      toast.undo(t(`จัดอุปกรณ์ ${n} ชิ้นเข้าชั้นแล้ว`, `Moved ${n} devices into their floors`), undo);
    },
  };

  const setChecks = (fn: (c: NetCheckItem[]) => NetCheckItem[], key?: string) => update((sc) => ({ ...sc, checklist: fn(sc.checklist) }), key);
  const ba: BottomActions = {
    select: setSelected,
    toggleCheck: (id) => setChecks((cs) => cs.map((c) => (c.id === id ? { ...c, done: !c.done } : c))),
    editCheck: (item, group) => setCheckModal({ open: true, item, group }),
    deleteCheck: (id) => {
      const at = new Date().toISOString();
      setChecks((cs) => cs.map((c) => (c.id === id ? { ...c, deleted_at: at } : c)));
      toast.undo(t("ลบรายการแล้ว", "Item deleted"), () => setChecks((cs) => cs.map((c) => (c.id === id ? { ...c, deleted_at: null } : c))));
    },
    moveCheck: (id, dir) => setChecks((cs) => {
      const item = cs.find((c) => c.id === id); if (!item) return cs;
      const same = cs.filter((c) => isLive(c) && c.group === item.group);
      const i = same.findIndex((c) => c.id === id); const j = i + dir;
      if (j < 0 || j >= same.length) return cs;
      const other = same[j];
      const out = [...cs]; const a = out.findIndex((c) => c.id === id), b = out.findIndex((c) => c.id === other.id);
      [out[a], out[b]] = [out[b], out[a]];
      return out;
    }),
    restore: (kind, id) => {
      if (kind === "device") update((sc) => restoreDevice(sc, id));
      else if (kind === "link") update((sc) => ({ ...sc, links: sc.links.map((l) => (l.id === id ? { ...l, deleted_at: null } : l)) }));
      else if (kind === "building") update((sc) => ({ ...sc, buildings: sc.buildings.map((b) => (b.id === id ? { ...b, deleted_at: null } : b)) }));
      else if (kind === "type") update((sc) => ({ ...sc, types: sc.types.map((x) => (x.key === id ? { ...x, deleted_at: null } : x)) }));
      else setChecks((cs) => cs.map((c) => (c.id === id ? { ...c, deleted_at: null } : c)));
      toast.success(t("กู้คืนแล้ว", "Restored"));
    },
    purge: async (kind, id) => {
      const ok = await askConfirm({ title: t("ลบถาวร?", "Delete forever?"), message: t("ลบแล้วกู้คืนจากถังขยะไม่ได้ (ยังกด ย้อนกลับ ได้จนกว่าจะออกจากหน้า)", "This can't be restored from the trash (you can still Undo until you leave the page)"), variant: "danger", confirmText: t("ลบถาวร", "Delete forever"), cancelText: t("ยกเลิก", "Cancel") });
      if (!ok) return;
      if (kind === "device") update((sc) => purgeDevice(sc, id));
      else if (kind === "link") update((sc) => ({ ...sc, links: sc.links.filter((l) => l.id !== id) }));
      else if (kind === "building") update((sc) => ({ ...sc, buildings: sc.buildings.filter((b) => b.id !== id) }));
      else if (kind === "type") update((sc) => ({ ...sc, types: sc.types.filter((x) => x.key !== id) }));
      else setChecks((cs) => cs.filter((c) => c.id !== id));
    },
  };

  const addBuilding = () => {
    const s = sceneRef.current; if (!s) return;
    const live = s.buildings.filter(isLive);
    const right = live.reduce((m, b) => Math.max(m, b.x + b.w), 0);
    const id = newNetId("b"); const n = live.length + 1;
    const b: NetBuilding = { id, name: `ตึก ${n}`, name_en: `Building ${n}`, x: right + 30, y: 0, w: 280, h: 640, floors: [{ id: "1", name: "ชั้น 1", name_en: "Floor 1" }] };
    update((sc) => ({ ...sc, buildings: [...sc.buildings, b] }));
    setSelected({ kind: "building", id }); setFocusKey((k) => k + 1);
  };

  // ─── คีย์ลัด: Ctrl+Z / Ctrl+Y / Delete / Esc ───
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      const k = shortcutKey(e);
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selected && editable) { e.preventDefault(); deleteSelected(); }
      else if (e.key === "Escape" && selected) setSelected(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [deleteSelected, editable, redo, selected, undo]);

  const path = useMemo(() => (scene && selected?.kind === "device" ? pathToInternet(scene, selected.id) : null), [scene, selected]);
  const printHtml = useMemo(() => (scene ? networkMapPrintHtml(scene, { t, building, floor: building ? floor : null, iconPaths, parts: printParts }) : null), [scene, t, building, floor, printParts]);
  const openPrint = () => {
    if (!printHtml) return;
    const w = window.open("", "_blank");
    if (!w) { toast.warning(t("เบราว์เซอร์บล็อกหน้าต่างใหม่ — อนุญาตป๊อปอัปแล้วลองอีกครั้ง", "The browser blocked the new window — allow pop-ups and try again")); return; }
    w.document.open(); w.document.write(printHtml.replace("</body>", "<script>setTimeout(function(){window.print()},700)</script></body>")); w.document.close();
  };

  if (loadErr) return <div className="p-4"><ErrorState title={loadErr} onRetry={() => void load()} /></div>;
  if (!scene) return <div className="p-4"><LoadingState label={t("กำลังเปิดผัง…", "Opening the map…")} /></div>;

  const alerts = portAlerts(scene).filter((a) => a.level !== "near");
  const byId = new Map(scene.devices.map((d) => [d.id, d]));
  const live = scene.buildings.filter(isLive);
  const selFloors = building ? liveFloors(scene.buildings.find((b) => b.id === building)) : [];
  const chip = (on: boolean) => `shrink-0 rounded-full border px-3 py-1 text-[12.5px] ${on ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const iconBtn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[12.5px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";

  return (
    <div className={`space-y-3 p-3 md:p-4 ${dark ? "nm-dark" : ""}`}>
      {/* หัวแอป */}
      <div className="flex flex-wrap items-center gap-2">
        {alerts.map((a) => (
          <button key={a.id} type="button" onClick={() => setSelected({ kind: "device", id: a.id })}
            className="nm-port-full inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[12px] font-medium text-red-700" style={{ animationName: anim ? undefined : "none" }}>
            <Icon value="i:alert-triangle" size={13} />
            {a.level === "over" ? t(`${byId.get(a.id)?.name} ช่องเกิน ${a.used}/${a.total}`, `${byId.get(a.id)?.name_en || byId.get(a.id)?.name} over ${a.used}/${a.total}`)
              : t(`${byId.get(a.id)?.name} เต็ม ${a.used}/${a.total}`, `${byId.get(a.id)?.name_en || byId.get(a.id)?.name} full ${a.used}/${a.total}`)}
          </button>
        ))}
        <span className="hidden gap-1.5 md:inline-flex">
          {meshSummary(scene).map((m) => (
            <span key={m.key} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] text-slate-600">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: m.color }} />{t(`ชุด ${m.key}: ${m.total}`, `Set ${m.key}: ${m.total}`)}
            </span>
          ))}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button type="button" className={iconBtn} onClick={undo} disabled={!past.current.length} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")}><Icon value="i:arrow-back-up" size={15} /><span className="hidden sm:inline">{t("ย้อน", "Undo")}</span></button>
          <button type="button" className={iconBtn} onClick={redo} disabled={!future.current.length} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")}><Icon value="i:arrow-forward-up" size={15} /></button>
          <button type="button" className={iconBtn} onClick={() => setAnim(!anim)} aria-pressed={anim} title={anim ? t("หยุดแอนิเมชัน", "Pause animation") : t("เล่นแอนิเมชัน", "Play animation")}><Icon value={anim ? "i:player-pause" : "i:player-play"} size={15} /></button>
          <button type="button" className={iconBtn} onClick={() => setDark(!dark)} aria-pressed={dark} title={t("สลับธีมสว่าง/มืดของผัง", "Toggle light/dark map")}><Icon value={dark ? "i:sun" : "i:moon"} size={15} /></button>
          <SaveImageButton html={printHtml} fileName={t("ผังอินเทอร์เน็ต", "network-map")} pageWidthPx={1123} label={t("รูป JPG", "JPG")} className={iconBtn} />
          <button type="button" className={iconBtn} onClick={() => setPrintOpen(true)} title={t("พิมพ์ / บันทึกเป็น PDF", "Print / save as PDF")}><Icon value="i:printer" size={15} /><span className="hidden sm:inline">PDF</span></button>
          <ERPModal open={printOpen} onClose={() => setPrintOpen(false)} title={t("พิมพ์ / บันทึก PDF", "Print / save as PDF")} size="sm"
            footer={
              <div className="flex w-full items-center justify-end gap-2">
                <SaveImageButton html={printHtml} fileName={t("ผังอินเทอร์เน็ต", "network-map")} pageWidthPx={1123} label={t("รูป JPG", "JPG")} className={iconBtn} />
                <button type="button" className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  disabled={!printParts.map && !printParts.devices && !printParts.cables} onClick={() => { openPrint(); setPrintOpen(false); }}>
                  <Icon value="i:printer" size={15} />{t("พิมพ์ / PDF", "Print / PDF")}
                </button>
              </div>
            }>
            <div className="space-y-2 text-[13px] text-slate-700">
              <div className="text-[12px] text-slate-500">{t("เลือกส่วนที่จะพิมพ์ (จำไว้ครั้งหน้า)", "Choose what to print (remembered next time)")}</div>
              {([
                ["map", t("รูปผัง (พร้อมคำอธิบายสีสาย)", "Map picture (with cable color legend)")],
                ["devices", t("ตารางอุปกรณ์", "Device table")],
                ["cables", t("ตารางสาย (ต้นทาง · ปลายทาง · สี)", "Cable table (from · to · color)")],
              ] as [keyof NetPrintParts, string][]).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="checkbox" checked={printParts[k]} onChange={(e) => setPrintParts({ ...printParts, [k]: e.target.checked })} />{label}
                </label>
              ))}
              {!printParts.map && !printParts.devices && !printParts.cables ? <div className="text-[12px] text-red-600">{t("เลือกอย่างน้อย 1 ส่วน", "Pick at least one part")}</div> : null}
              <div className="text-[12px] text-slate-500">{building ? t("พิมพ์เฉพาะตึก/ชั้นที่กรองอยู่", "Prints only the filtered building/floor") : t("พิมพ์ทุกตึก", "Prints all buildings")}</div>
            </div>
          </ERPModal>
          {editable ? <SaveButton onSave={save} disabled={!dirty} size="sm" /> : <span className="rounded-full bg-slate-100 px-2 py-1 text-[11.5px] text-slate-500">{t("ดูอย่างเดียว", "View only")}</span>}
        </div>
      </div>

      {fromSeed ? (
        <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12.5px] text-blue-800">
          <Icon value="i:info-circle" size={15} />
          {t("นี่คือข้อมูลตั้งต้นจากสเปก (4 ตึก · เมช 8 ตัว) ยังไม่ได้บันทึก — แก้ได้เลย แล้วกดบันทึกเพื่อเก็บ", "This is the starter map from the spec (4 buildings · 8 mesh units), not saved yet — edit it, then press Save")}
        </div>
      ) : dirty ? (
        <div className="text-[12px] text-amber-700">{t("มีการแก้ที่ยังไม่บันทึก", "You have unsaved changes")}</div>
      ) : null}

      {/* กรองตึก */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button type="button" className={chip(!building)} onClick={() => { setBuilding(null); setFloor(null); setFocusKey((k) => k + 1); }}>{t("ทุกตึก", "All buildings")}</button>
        {live.map((b) => (
          <button key={b.id} type="button" className={chip(building === b.id)} onClick={() => { setBuilding(b.id); setFloor(null); setFocusKey((k) => k + 1); }}>{t(b.name, b.name_en || b.name)}</button>
        ))}
        {selFloors.length > 1 ? (
          <>
            <span className="mx-1 w-px shrink-0 self-stretch bg-slate-200" />
            <button type="button" className={chip(!floor)} onClick={() => { setFloor(null); setFocusKey((k) => k + 1); }}>{t("ทุกชั้น", "All floors")}</button>
            {selFloors.map((f) => (
              <button key={f.id} type="button" className={chip(floor === f.id)} onClick={() => { setFloor(f.id); setFocusKey((k) => k + 1); }}>{t(f.name, f.name_en || f.name)}</button>
            ))}
          </>
        ) : null}
      </div>

      <FullscreenStage fs={fs} className="">
        <div className={`overflow-hidden rounded-xl border ${dark ? "border-slate-700 bg-[#14191b]" : "border-slate-200 bg-white"} ${anim ? "" : "nm-still"}`}>
          <div className={`flex flex-col lg:grid ${fs.on ? "h-full" : ""}`} style={{ gridTemplateColumns: "172px minmax(0,1fr) 290px" }}>
            {/* ซ้าย: ไอคอน */}
            <aside className="order-2 border-t border-slate-200 bg-slate-50/70 lg:order-1 lg:border-r lg:border-t-0 lg:overflow-y-auto" style={{ maxHeight: fs.on ? undefined : 680 }}>
              <Palette scene={scene} t={t} editable={editable}
                onAdd={(k) => addDevice(k)}
                onNewType={() => setTypeModal({ open: true, ty: null })}
                onEditType={(ty) => setTypeModal({ open: true, ty })}
                onAddBuilding={addBuilding} />
            </aside>
            {/* กลาง: ผัง */}
            <div className="relative order-1 lg:order-2">
              <MapCanvas
                scene={scene} t={t} dark={dark} anim={anim} editable={editable} building={building} floor={building ? floor : null} selected={selected} path={path}
                height={fs.on ? "calc(100vh - 24px)" : "min(680px, 70vh)"} focusKey={focusKey}
                onSelect={setSelected} onGestureStart={onGestureStart}
                onMoveDevices={(moves) => commitGesture((sc) => {
                  const m = new Map(moves.map((x) => [x.id, x]));
                  return { ...sc, devices: sc.devices.map((d) => {
                    const mv = m.get(d.id); if (!mv) return d;
                    const { w, h } = deviceSize(d);
                    const b = buildingAt(sc, mv.x + w / 2, mv.y + h / 2);
                    const fl = b ? floorAt(sc, b, mv.y + h / 2) : null;   // ลากข้ามแถบชั้น = เปลี่ยนชั้นให้เอง
                    return { ...d, x: mv.x, y: mv.y, ...(b ? { building: b } : {}), ...(fl ? { floor: fl } : {}) };
                  }) };
                })}
                onMoveBuilding={(id, x, y, moves) => commitGesture((sc) => {
                  const m = new Map(moves.map((v) => [v.id, v]));
                  return { ...sc, buildings: sc.buildings.map((b) => (b.id === id ? { ...b, x, y } : b)), devices: sc.devices.map((d) => { const mv = m.get(d.id); return mv ? { ...d, x: mv.x, y: mv.y } : d; }) };
                })}
                onResizeBuilding={(id, box) => commitGesture((sc) => ({ ...sc, buildings: sc.buildings.map((b) => (b.id === id ? { ...b, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) } : b)) }))}
                onResizeFloor={(bid, i, h) => commitGesture((sc) => resizeFloor(sc, bid, i, h))}
                onConnect={connect}
                onDropType={(k, x, y) => addDevice(k, { x, y })}
              />
              <div className="absolute right-2 top-2 z-10"><BoardFullscreenButton on={fs.on} onToggle={fs.toggle} /></div>
            </div>
            {/* ขวา: แก้สิ่งที่เลือก */}
            <aside className={`order-3 border-t border-slate-200 bg-white lg:border-l lg:border-t-0 lg:overflow-y-auto ${dark ? "lg:bg-white" : ""}`} style={{ maxHeight: fs.on ? undefined : 680 }}>
              <Inspector scene={scene} t={t} editable={editable} selected={selected} path={path} a={ia} />
            </aside>
          </div>
        </div>
      </FullscreenStage>

      {/* แท็บล่าง */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-2">
          {([
            ["table", "i:table", t("ตารางอุปกรณ์", "Device table")],
            ["cables", "i:link", t("ตารางสาย", "Cable table")],
            ["kit", "i:list-check", t("ของที่ต้องเตรียม", "Shopping list")],
            ["setup", "i:settings", t("วิธีตั้งค่า 7 ขั้น", "7-step setup")],
            ["trash", "i:trash", t("ถังขยะ", "Trash")],
          ] as [Tab, string, string][]).map(([k, ic, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] ${tab === k ? "border-blue-500 font-medium text-blue-700" : "border-transparent text-slate-600 hover:text-slate-800"}`}>
              <Icon value={ic} size={15} />{label}
            </button>
          ))}
        </div>
        <div className="p-3">
          {tab === "cables" ? <CableTable scene={scene} t={t} building={building} floor={building ? floor : null} selected={selected} onPick={(id) => setSelected({ kind: "link", id })} />
            : tab === "table" ? <DeviceTable scene={scene} t={t} building={building} floor={building ? floor : null} selected={selected} onPick={(id) => { setSelected({ kind: "device", id }); }} />
            : tab === "kit" ? <Checklist scene={scene} t={t} editable={editable} a={ba} groups={[{ key: "device", title: t("อุปกรณ์", "Equipment") }, { key: "tool", title: t("เครื่องมือช่าง", "Tools") }, { key: "software", title: t("โปรแกรม", "Software") }]} />
              : tab === "setup" ? (
                <div className="space-y-2">
                  <Checklist scene={scene} t={t} editable={editable} a={ba} numbered groups={[{ key: "setup", title: t("วิธีตั้งค่า", "How to set up") }]} />
                  <p className="text-[12px] text-slate-500">{t("ชื่อไวไฟและรหัสผ่านใช้เหมือนกันทุกชุด — แต่ไม่ต้องจดรหัสไว้ในระบบนี้", "All sets share the same Wi-Fi name and password — but don't write the password in this system")}</p>
                </div>
              )
                : <Trash scene={scene} t={t} editable={editable} a={ba} />}
        </div>
      </div>

      {typeModal.open ? (
        <TypeModal open initial={typeModal.ty} t={t} onClose={() => setTypeModal({ open: false, ty: null })}
          onSave={(ty) => {
            update((sc) => ({ ...sc, types: sc.types.some((x) => x.key === ty.key) ? sc.types.map((x) => (x.key === ty.key ? { ...x, ...ty } : x)) : [...sc.types, ty] }));
            setTypeModal({ open: false, ty: null });
            toast.success(t("บันทึกชนิดอุปกรณ์แล้ว (กดบันทึกผังเพื่อเก็บถาวร)", "Device type saved (press Save to keep it)"));
          }}
          onDelete={(key) => {
            const at = new Date().toISOString();
            update((sc) => ({ ...sc, types: sc.types.map((x) => (x.key === key ? { ...x, deleted_at: at } : x)) }));
            setTypeModal({ open: false, ty: null });
            toast.undo(t("ลบชนิดอุปกรณ์แล้ว (อุปกรณ์เดิมยังอยู่)", "Device type deleted (existing devices stay)"), () => update((sc) => ({ ...sc, types: sc.types.map((x) => (x.key === key ? { ...x, deleted_at: null } : x)) })));
          }} />
      ) : null}
      {checkModal.open ? (
        <CheckModal open initial={checkModal.item} group={checkModal.group} t={t} onClose={() => setCheckModal({ open: false, item: null, group: "device" })}
          onSave={(c) => {
            setChecks((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? { ...x, ...c } : x)) : [...cs, c]));
            setCheckModal({ open: false, item: null, group: "device" });
          }} />
      ) : null}
    </div>
  );
}

export type { NetLink };
