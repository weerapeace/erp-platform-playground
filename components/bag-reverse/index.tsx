"use client";
/**
 * 👜 BagReverseStudio — แกะแพทเทิร์นจากกระเป๋าใบจริง (สองจอเชื่อมกัน: กระเป๋า 3 มิติ | แพทเทิร์น)
 *   ถ่ายรูปนำทางแล้วซ้อนบน 3 มิติ · ดัดได้ทั้งสองจอ · เอาชิ้นออก/เอากลับ · อะไหล่จริงจากวัตถุดิบ + โมเดล 3 มิติ · ช่างยืนยันทีละตะเข็บ
 *   หน้านี้ถือสถานะและการย้อนกลับ · หน้าแม่เป็นคนบันทึก (onSave) และส่งชิ้นเข้ากระดาน (onSend)
 * สูตร lib/bag-reverse · ผ้า lib/bag-reverse-cloth · ภาพ ./scene · คู่มือ docs/bag-reverse.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointer } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useContextMenu } from "@/components/context-menu";
import { useToast } from "@/components/toast";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ConfirmDialog } from "@/components/modal";
import { axisRows, setAxis, type Grip } from "@/lib/bag-reverse-pose";
import { AXIS_COLOR } from "./pose-panel";
import type { Board, Picks } from "@/lib/bag-reverse-send";
import { SendDialog } from "./send-dialog";
import { useFillHeight } from "@/components/work-stage";
import { useMediaQuery } from "@/lib/use-media-query";
import { shortcutKey } from "@/lib/shortcut-key";
import { loadThree } from "@/lib/three-loader";
import { clamp, f1, newReverse, type BagModel, type BagSeam, type Handle, type PartId, type PieceId, type PoseSlot, type ReverseState, type ShotKey } from "@/lib/bag-reverse";
import { modelFor } from "@/lib/bag-reverse-shapes";
import { SHAPES } from "@/lib/bag-reverse-kinds";
import { isPocket, pocketOf } from "@/lib/bag-reverse-pockets";
import { addonOf, isAddon } from "@/lib/bag-reverse-addons";
import { AddonPanel } from "./addon-panel";
import type { Pt } from "@/lib/pattern-shape";
import { createBagScene, type BagScene } from "./scene";
import { ACTIVE, HANDLE, PIN, PatternSheet, alongLine, gripPiece, pinAt, sheetPoint } from "./pattern-sheet";
import { ShapeStrip } from "./shape-strip";
import { menuFor, type Target } from "./right-click";
import { InsidePanel } from "./inside-panel";
import { LookPanel, StuffPanel } from "./look-panel";
import { ZipBars } from "./zip-panel";
import { StepList, StepStage, useStepPlay } from "./step-panel";
import { moodBg } from "@/components/bag-look-3d/mood";
import type { StuffKey } from "@/lib/bag-reverse-look";
import { FitPanel, HwPanel, PhotoPanel, SewPanel, type Change, type PanelProps } from "./panels";

type Tab = "photo" | "fit" | "in" | "hw" | "look" | "sew" | "steps";
type Drag = { k: string; x: number; y: number; sel: PartId; h: Handle; v: number; from: ReverseState; J: [number, number, number, number] | null; px: number };
const copy = (s: ReverseState): ReverseState => JSON.parse(JSON.stringify(s)) as ReverseState;
/** ชิ้นนี้หันไปทางไหน (1 หน้า · −1 หลัง · 0 เห็นได้ทั้งสองทาง) */
function facing(m: BagModel, S: ReverseState, id: PartId): number {
  const own = addonOf(S, id)?.on ?? id, at = pocketOf(S, own)?.on ?? own; if (m.shape === "wallet") return at === "IN" ? 1 : -1;
  return at === "B" || at === "SP" || (at === "LP" && m.shape === "flap") ? -1 : ["F", "LF", "PB", "FO", "TR"].includes(at) ? 1 : 0;
}
/** จุดปักเลขตะเข็บบนกระเป๋า */
function pinSpot(m: BagModel, s: BagSeam, n: number): [PieceId, Pt] {
  const [id, k] = Object.entries(s.edges)[0] as [PieceId, NonNullable<BagSeam["edges"][PieceId]>], l = m.edge(id, k)[0];
  return [id, alongLine(l, pinAt(n))];
}

export function BagReverseStudio({ initial, name = "", fresh, canEdit, canCost, userName, onChange, onSend, loadBoard }: {
  /** ชื่องาน (หัวใบขั้นตอน) */ name?: string;
  initial: ReverseState; /** งานใหม่ ยังไม่เคยบันทึก → เปิดแถบเลือกทรงให้เลย */ fresh?: boolean; canEdit: boolean; canCost: boolean; userName: string;
  /** ค่าเปลี่ยน (หน้าแม่ตั้งเวลาบันทึกเอง) */ onChange: (s: ReverseState) => void;
  /** ส่งชิ้นเข้ากระดานแพทเทิร์น — คืนเมื่อเสร็จ */ onSend: (s: ReverseState, picks: Picks) => Promise<void>; /** ของบนกระดานตอนนี้ (หน้าต่างส่งใช้ดูว่าเลือกวัสดุไว้แล้วหรือยัง) */ loadBoard: () => Promise<Board>;
}) {
  const t = useT(), [S, setS] = useState(initial), cur = useRef(initial), m = useMemo(() => { void S.shape; return modelFor(() => cur.current); }, [S.shape]);
  const past = useRef<string[]>([]), next = useRef<string[]>([]), sliding = useRef(false);
  const [picked, setSel] = useState<PartId | null>(null), [seamKey, setSeamKey] = useState<string | null>(null), [tab, setTab] = useState<Tab>(Object.keys(initial.shots).length ? "fit" : "photo"), [lining, setLining] = useState(false), [stuff, setStuff] = useState<StuffKey[]>([]), [host, setHost] = useState<PieceId | null>(null);
  const [grav, setGrav] = useState<0 | 1 | 2>(1), [ex, setEx] = useState(0), [open, setOpen] = useState(SHAPES[initial.shape].opens?.from ?? 0), [overlay, setOverlay] = useState<ShotKey | null>(null), [aligning, setAligning] = useState(false);
  const [err, setErr] = useState(false), [ready, setReady] = useState(0), [boot, setBoot] = useState(0), [ask, setAsk] = useState<"send" | "reset" | null>(null), [sending, setSending] = useState(false), [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), sheet = useRef<HTMLDivElement>(null), dots = useRef<HTMLDivElement>(null), link = useRef<SVGSVGElement>(null), scene = useRef<BagScene | null>(null), drag = useRef<Drag | null>(null);
  const wide = useMediaQuery("(min-width: 1180px)"), mid = useMediaQuery("(min-width: 700px)"), height = useFillHeight(root, { min: 560, gap: 8, enabled: wide });
  const sel = picked && (picked === "TR" || m.shown(picked)) ? picked : null, made = useRef(0), opens = m.shape === "flap" && !m.on("flap") ? null : m.opens, seams = m.seams(), making = tab === "steps", seam = seams.find((s) => s.key === seamKey) ?? null, sewing = tab === "sew", play = useStepPlay({ m, S, active: making && ready > 0, bag: scene }), shownSeam = making ? (play.step?.seam ?? null) : seam;
  /** แยกชิ้นให้เองตอนดูตะเข็บ → ออกจากแท็บวิธีเย็บแล้วประกอบกลับ */ const autoEx = useRef(false);
  const [posing, setPosing] = useState<PoseSlot | null>(null), grip: Grip | null = !canEdit || tab !== "hw" || seam ? null : isAddon(sel) ? sel : posing, arrows = useRef<SVGSVGElement>(null);
  const seeLining = lining && m.on("lin"), own = pocketOf(S, sel)?.on ?? host, peek = tab === "in" && own && !seeLining && m.isLin(own) && m.shape !== "wallet" ? own : null, ui = useRef({ sel, seam, lining: seeLining, sewing, stuff, tab, peek, grip }); ui.current = { sel, seam, lining: seeLining, sewing, stuff, tab, peek, grip };

  /* ── แก้ค่า + ย้อนกลับ ── */
  const push = useCallback((s: ReverseState) => { cur.current = s; setS(s); onChange(s); }, [onChange]);
  const mark = () => { past.current.push(JSON.stringify(cur.current)); if (past.current.length > 80) past.current.shift(); next.current = []; };
  const mutate = useCallback((fn: (s: ReverseState) => void) => { const n = copy(cur.current); cur.current = n; fn(n); push(n); }, [push]);
  const change: Change = useCallback((fn) => { if (!canEdit) return; mark(); mutate(fn); }, [canEdit, mutate]);
  const slide: Change = useCallback((fn) => { if (!canEdit) return; if (!sliding.current) { mark(); sliding.current = true; } mutate(fn); }, [canEdit, mutate]);
  const slideEnd = useCallback(() => { sliding.current = false; }, []);
  const jump = useCallback((from: string[], to: string[]) => { const s = from.pop(); if (!s) return; to.push(JSON.stringify(cur.current)); push(JSON.parse(s) as ReverseState); }, [push]);
  useEffect(() => {
    if (!canEdit) return;
    const key = (e: KeyboardEvent) => { if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest("input:not([type=range]):not([type=checkbox]),textarea,select")) return; const k = shortcutKey(e); if (k === "z") { e.preventDefault(); if (e.shiftKey) jump(next.current, past.current); else jump(past.current, next.current); } else if (k === "y") { e.preventDefault(); jump(next.current, past.current); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [canEdit, jump]);

  /* ── เลือกชิ้น / ตะเข็บ (สองจอใช้ชุดเดียวกัน) ── */
  const playRef = useRef(play); playRef.current = play;
  /** หันไปดูชิ้นที่จะติดช่อง (ชิ้นซับ = ส่องจากด้านในของมัน ชิ้นอื่นจางลง) */
  const showHost = useCallback((id: PieceId) => {
    const sc = scene.current; setHost(id); setLining(false); setSeamKey(null); if (!sc) return; if (m.shape === "wallet") { setOpen((v) => Math.max(v, 0.62)); return; }
    setEx(0); const back = id === "B" || id === "LF"; sc.cam.ry = back ? 2.85 : -0.3; sc.wake(1);
  }, [m]);
  const pickPart = useCallback((id: PartId | null) => {
    setSeamKey(null); const n = id && ui.current.sel === id ? null : id; setSel(n); if (!n) return;
    if (ui.current.tab === "steps") { setSel(null); const q = playRef.current, i = q.steps.findIndex((s, k) => k > 0 && s.kind === "seam" && s.ids.includes(n)); if (i > 0) { q.go(i); q.setPlaying(true); } return; }
    setTab(n === "TR" || isAddon(n) ? "hw" : ui.current.tab === "look" ? "look" : isPocket(n) ? "in" : "fit"); const sc = scene.current; if (!sc) return;
    if (isPocket(n)) { showHost(pocketOf(cur.current, n)!.on); return; }
    if (m.isLin(n) && m.shape !== "wallet") setEx((v) => (v < 0.3 ? 0.5 : v)); else setLining(false);
    const to = facing(m, cur.current, n), now = Math.cos(sc.cam.ry); if (to < 0 && now > 0) sc.cam.ry = 2.6; if (to > 0 && now < 0) sc.cam.ry = -0.5; if (m.shape === "wallet") setOpen((v) => Math.max(v, 0.62)); if (n === "FI") setOpen((v) => (v < 0.5 ? 1 : v));
  }, [m, showHost]);
  const pickSeam = useCallback((k: string | null) => {
    setSel(null); setTab("sew"); const s = k && k !== ui.current.seam?.key ? m.seams().find((q) => q.key === k) ?? null : null; setSeamKey(s?.key ?? null);
    if (s && scene.current) { setEx((v) => { if (v >= 0.3) return v; autoEx.current = true; return 0.45; }); scene.current.cam.ry = (m.shape === "wallet" ? s.edges.F : (s.edges.B && !s.edges.F) || (m.shape === "flap" && s.edges.BN)) ? 2.55 : -0.75; if (s && m.shape === "wallet") setOpen((v) => Math.max(v, 0.62)); }
  }, [m]);

  /* ── จุดบนภาพ 3 มิติ และเส้นโยงสองจอ (ขยับตามทุกเฟรม ไม่ผ่าน React) ── */
  const spots = useRef<{ id: PartId; p: Pt; k?: string }[]>([]);
  const place = useCallback(() => {
    const sc = scene.current, box = dots.current, el = link.current; if (!sc || !box) return;
    const xy = spots.current.map((s) => sc.spot(s.id, s.p[0], s.p[1])); Array.from(box.children).forEach((c, i) => { if (xy[i]) (c as HTMLElement).style.transform = `translate(${xy[i][0].toFixed(1)}px,${xy[i][1].toFixed(1)}px)`; });
    if (arrows.current) { const a = sc.axes(); Array.from(arrows.current.children).forEach((g, i) => { const q = a?.tips[i], dx = a && q ? q[0] - a.o[0] : 0, dy = a && q ? q[1] - a.o[1] : 0, l = Math.hypot(dx, dy); (g as SVGElement).style.display = l > 16 ? "" : "none"; if (!a || !q || l <= 16) return; const ux = dx / l, uy = dy / l, [line, hit, head, tag] = Array.from(g.children), s = Math.min(16, l * 0.3); for (const n of [line, hit]) for (const [k, v] of [["x1", a.o[0] + ux * s], ["y1", a.o[1] + uy * s], ["x2", q[0]], ["y2", q[1]]] as const) n.setAttribute(k, v.toFixed(1)); head.setAttribute("points", [[q[0] + ux * 11, q[1] + uy * 11], [q[0] - uy * 6, q[1] + ux * 6], [q[0] + uy * 6, q[1] - ux * 6]].map((p) => p.map((v) => v.toFixed(1)).join()).join(" ")); tag.setAttribute("x", (q[0] + ux * 21).toFixed(1)); tag.setAttribute("y", (q[1] + uy * 21 + 4.5).toFixed(1)); }); }
    if (!el || !stage.current || !sheet.current || !root.current) return;
    const { sel: s, seam: q, sewing: w } = ui.current, R = root.current.getBoundingClientRect(), C = stage.current.getBoundingClientRect(), B = sheet.current.getBoundingClientRect(); let from: Pt | null = null, to: Element[] = [];
    if (q && xy[0]) { from = xy[0]; to = [...sheet.current.querySelectorAll(`[data-pin="${q.key}"]`)]; }
    else if (s && s !== "TR" && !isAddon(s) && !w && m.shown(s)) { const tag = sheet.current.querySelector(`[data-piece="${s}"]`); if (tag) { from = sc.spot(s, ...m.anchor(s)); to = [tag]; } }
    else if (s && isAddon(s) && !w) { const a = addonOf(cur.current, s), h = m.handles(s)[0], tag = a && h ? sheet.current.querySelector(`[data-piece="${a.on}"]`) : null; if (tag) { from = sc.spot(s, h.p[0], h.p[1]); to = [tag]; } }
    const bits: string[] = [];
    if (from) { const x = from[0] + C.left - R.left, y = from[1] + C.top - R.top; if (!q) bits.push(`<circle cx="${x}" cy="${y}" r="5" fill="${ACTIVE}"/>`); for (const e of to) { const r = e.getBoundingClientRect(), Y = r.top + r.height / 2; if (Y < B.top || Y > B.bottom) continue; const X = r.left - R.left, yy = Y - R.top, mx = (x + X) / 2; bits.push(`<path d="M${x} ${y}C${mx} ${y} ${mx} ${yy} ${X} ${yy}" fill="none" stroke="${ACTIVE}" stroke-width="2" stroke-dasharray="6 5"/>`); } }
    el.innerHTML = bits.join("");
  }, [m]);
  const pickRef = useRef(pickPart); pickRef.current = pickPart;
  /** ลากอะไหล่บน 3 มิติ: ข้ามไปชิ้นอื่นได้ */
  const carryRef = useRef<(id: PartId, to: { on: PieceId; at: Pt } | null) => void>(() => undefined);
  carryRef.current = (id, to) => { if (!to) { mark(); if (ui.current.sel !== id) { setSeamKey(null); setSel(id); setTab("hw"); } return; } mutate((s) => { const a = addonOf(s, id), d = m.piece(to.on); if (a) { a.on = to.on; a.x = clamp(Math.round((to.at[0] / d.w) * 1000) / 1000, -0.5, 0.5); a.y = clamp(Math.round((to.at[1] / d.h) * 1000) / 1000, 0, 1); } }); };
  const grips = canEdit && sel && !seam && !sewing ? m.handles(sel).filter((h) => h.k !== (!grip ? "" : grip === "lab" ? "lxy" : grip === "clo" ? "cy" : "mv")) : [], pins = seam ? [seam] : sewing ? seams : [];
  spots.current = pins.length ? pins.map((s) => { const [id, p] = pinSpot(m, s, seams.findIndex((q) => q.key === s.key) + 1); return { id, p }; }) : grips.map((h) => ({ id: isAddon(sel) ? sel : gripPiece(sel!, h), p: h.p, k: h.k }));

  /* ── เปิดฉาก ── */
  useEffect(() => {
    let off = false, sc: BagScene | null = null, ro: ResizeObserver | null = null; setErr(false);
    loadThree().then((T) => { if (off || !canvas.current || !stage.current) return; sc = createBagScene(T, canvas.current, m, { ui: () => ui.current, onPick: (id) => pickRef.current(id), onView: place, ...(canEdit ? { onAddon: (id, to) => carryRef.current(id, to) } : {}) }); scene.current = sc; ro = new ResizeObserver(() => sc?.wake(1)); ro.observe(stage.current); setReady(++made.current); }).catch(() => { if (!off) setErr(true); });
    return () => { off = true; ro?.disconnect(); sc?.dispose(); scene.current = null; setReady(0); };
  }, [m, place, boot, canEdit]);
  const cloth0 = useRef(""); useEffect(() => { const sc = scene.current, k = `${ready}${JSON.stringify({ ...S, ad: 0, st: 0, ok: 0, mat: 0, pose: 0 })}`; if (!sc) return; if (k === cloth0.current) sc.relook(); else { cloth0.current = k; sc.refresh(); } }, [S, ready]);   // ขยับแค่อะไหล่ = ผ้าไม่ต้องเดินใหม่
  useEffect(() => { const sc = scene.current; if (sc && tab !== "steps") { sc.view.ex = ex; sc.relook(); } }, [ex, sel, peek, seamKey, seeLining, tab, stuff, ready, grip]);
  useEffect(() => { const sc = scene.current; if (sc) { sc.view.open = open; sc.relook(); sc.wake(220); } }, [open, ready]);
  useEffect(() => { const sc = scene.current; if (sc) { sc.view.grav = grav; sc.replace(); } }, [grav, ready]);
  useEffect(() => { place(); });
  useEffect(() => { const sc = scene.current, d = m.shots.find((s) => s.key === overlay); if (!sc || !d) return; Object.assign(sc.cam, { ry: d.view.ry, rx: d.view.rx, zoom: 1 }); setOpen(d.view.open ?? 0); setEx(d.view.ex ?? 0); setSel(null); setSeamKey(null); sc.wake(1); }, [overlay, ready, m]);
  const shape0 = useRef(S.shape); useEffect(() => { if (shape0.current === S.shape) return; shape0.current = S.shape; setOpen(SHAPES[S.shape].opens?.from ?? 0); setEx(0); setOverlay(null); setAligning(false); setSel(null); setSeamKey(null); setLining(false); setStuff([]); }, [S.shape]);
  useEffect(() => { const f = () => place(); window.addEventListener("scroll", f, true); return () => window.removeEventListener("scroll", f, true); }, [place]);

  /* ── ดัดด้วยการลาก (ทั้งสองจอ) ── */
  const grab = (e: RPointer, k: string, px: number | null) => {
    if (!sel || !canEdit || e.button > 0) return; const h = m.handles(sel).find((q) => q.k === k); if (!h) return;
    e.preventDefault(); e.stopPropagation(); mark();
    drag.current = { k, x: e.clientX, y: e.clientY, sel, h, v: m.isEdit(sel) && !h.on ? m.eff(sel)[k] : 0, from: copy(cur.current), J: px == null ? scene.current?.jacobian(isAddon(sel) ? sel : gripPiece(sel, h), h.p) ?? null : null, px: px ?? 1 };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current; if (!d) return; const x = e.clientX - d.x, y = e.clientY - d.y; let dx = 0, dy = 0;
      if (d.J) { const [a, b, c, f] = d.J, ax = d.h.ax; if (ax) { const u = a * ax[0] + b * ax[1], v = c * ax[0] + f * ax[1], l = u * u + v * v, k = l < 16 ? (x - y) / 20 : (x * u + y * v) / l; dx = k * ax[0]; dy = k * ax[1]; } else { const D = a * f - b * c; if (Math.abs(D) < 20) return; dx = (x * f - b * y) / D; dy = (a * y - x * c) / D; } }
      else { dx = x / d.px; dy = -y / d.px; }
      mutate((s) => {
        void s; const ax = d.h.ax; if (ax && !d.h.on && m.isEdit(d.sel)) m.setEdit(d.sel, d.k, d.v + (dx * ax[0] + dy * ax[1]) * d.h.f); else m.move(d.sel, d.k, dx, dy, d.from);
      });
      const h = m.handles(d.sel).find((q) => q.k === d.k); if (h) setTip({ x: e.clientX, y: e.clientY, text: isAddon(d.sel) && h.k !== "mv" ? `${t(...h.name)} ${h.k === "rot" ? `${Math.round(h.get())}°` : `${f1(h.get())} ${t("มม.", "mm")}`}` : d.sel === "TR" || !h.ax ? t(`ย้าย${h.name[0]}`, `Moving ${h.name[1].toLowerCase()}`) : `${t(...h.name)} ${f1(h.get())} ${t("ซม.", "cm")}` });
    };
    const up = () => { if (drag.current) { drag.current = null; setTip(null); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [m, mutate, t]);
  /** ลากลูกศร: ขยับเฉพาะแกนนั้น */
  const pull = useRef<{ i: 0 | 1 | 2; g: Grip; x: number; y: number; v: number; per: number; ux: number; uy: number } | null>(null);
  const grabAxis = (e: RPointer<SVGElement>, i: 0 | 1 | 2) => {
    const a = scene.current?.axes(), k = (["x", "y", "z"] as const)[i], row = grip && axisRows(m, cur.current, grip).find((r) => r.k === k); if (!a || !grip || !row || e.button > 0) return; e.preventDefault(); e.stopPropagation(); mark();
    const dx = a.tips[i][0] - a.o[0], dy = a.tips[i][1] - a.o[1], l = Math.hypot(dx, dy); pull.current = { i, g: grip, x: e.clientX, y: e.clientY, v: row.value, per: (a.L * 10) / l, ux: dx / l, uy: dy / l }; e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pullAxis = (e: RPointer<SVGElement>) => { const p = pull.current; if (!p) return; const k = (["x", "y", "z"] as const)[p.i], v = Math.round(p.v + ((e.clientX - p.x) * p.ux + (e.clientY - p.y) * p.uy) * p.per); mutate((s) => setAxis(m, s, p.g, k, v)); const now = axisRows(m, cur.current, p.g).find((r) => r.k === k); if (now) setTip({ x: e.clientX, y: e.clientY, text: `${k.toUpperCase()} ${now.value} ${t("มม.", "mm")}` }); };
  const dropAxis = () => { if (pull.current) { pull.current = null; setTip(null); } };
  const alignFrom = useRef<{ x: number; y: number; sx: number; sy: number } | null>(null), shot = overlay ? S.shots[overlay] : undefined;

  /* ── มุมมอง และเมนูคลิกขวา (มือถือแตะค้าง) ── */
  const turns = (m.shape === "wallet" ? ([[0, "ข้างใน", "Inside"], [Math.PI / 2, "ปก", "Cover"], [Math.PI, "ข้างนอก", "Outside"]] as const) : ([[0, "หน้า", "Front"], [Math.PI / 2, "ข้าง", "Side"], [Math.PI, "หลัง", "Back"]] as const)).map(([ry, th, en]) => ({ key: en, name: t(th, en), go: () => { const c = scene.current; if (c) { Object.assign(c.cam, { ry, rx: 0.06, zoom: 1 }); c.wake(1); } if (m.shape === "wallet") setOpen(en === "Cover" ? 0 : 1); } }));
  const toggleLining = () => { setSel(null); setSeamKey(null); setLining((v) => !v); }, clearAll = () => { setSel(null); setSeamKey(null); setHost(null); };
  /** ใส่ของ = เปิดกระเป๋าให้เห็นข้างใน */
  const putStuff = (k: StuffKey[]) => { if (k.length > stuff.length) { scene.current?.zips.set("main", 1); if (m.shape === "flap") setOpen(1); setEx(0); const c = scene.current?.cam; if (c && c.rx < 0.45) c.rx = 0.62; } setStuff(k); };
  const ctx = useContextMenu(), toast = useToast(), spotAt = useRef<{ x: number; y: number; el: Element | null }>({ x: 0, y: 0, el: null }), note = (e: { clientX: number; clientY: number; target: EventTarget }) => { spotAt.current = { x: e.clientX, y: e.clientY, el: e.target as Element }; };
  const menu = (in3d: boolean) => {
    const { x, y, el } = spotAt.current, pin = el?.closest("[data-seam-at]")?.getAttribute("data-seam-at"), g = el?.closest("[data-part]"); let q: Target = {};
    if (aligning) return []; if (pin) q = { seam: pin }; else if (in3d) q = scene.current?.target(x, y) ?? {}; else if (g) q = { id: g.getAttribute("data-part") as PartId, at: sheetPoint(g, x, y) };
    const o = menuFor({ S: cur.current, m, t, canEdit, userName, change, sel, seamOpen: seam?.key ?? null, pick: pickPart, seam: pickSeam, clear: clearAll, zips: { get: (k) => scene.current?.zips.get(k) ?? 0, set: (k, to) => scene.current?.zips.set(k, to) }, undoToast: (msg, back) => toast.undo(msg, back),
      view: { grav, setGrav, ex, setEx: (n) => { autoEx.current = false; setEx(n); }, lining: seeLining, setLining: toggleLining, turns }, undo: past.current.length ? () => jump(past.current, next.current) : null, redo: next.current.length ? () => jump(next.current, past.current) : null }, q);
    return [{ type: "section" as const, key: "title", label: o.title }, ...o.items];
  };
  const menu3d = ctx.bind(() => menu(true)), menuSheet = ctx.bind(() => menu(false));

  const btn = "inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs disabled:opacity-40", idle = "border-slate-200 bg-white text-slate-700 hover:bg-slate-50", on = "border-blue-300 bg-blue-50 font-medium text-blue-800";
  const panel: PanelProps = { S, m, canEdit, canCost, userName, change, slide, slideEnd, sel, seamKey: seam?.key ?? null, setSeam: pickSeam, clearSel: () => setSel(null) };
  const onto = addonOf(S, sel)?.on, heading = seam ? `${t("ตะเข็บ", "Seam")} ${seams.indexOf(seam) + 1}: ${t(...seam.title)}` : sel === "TR" ? t("ตำแหน่งอะไหล่", "Hardware positions") : onto ? t(`${m.name(sel!)[0]} บน${m.name(onto)[0]}`, `${m.name(sel!)[1]} on the ${m.name(onto)[1].toLowerCase()}`) : sel ? t(`${m.name(sel)[0]} และชิ้นที่เย็บติดกัน`, `${m.name(sel)[1]} and the pieces it joins`) : t("แพทเทิร์นทุกชิ้น", "All pattern pieces");
  const send = async (picks: Picks) => { setSending(true); try { await onSend(cur.current, picks); setAsk(null); } finally { setSending(false); } };

  /** มือถือ: ตรึงภาพ 3 มิติไว้บนสุดตอนเลือกผิว/อะไหล่ จะได้เห็นผลทันที (48px = แถบบนของแอป) */
  const pin = !wide && !mid && (tab === "look" || tab === "hw" || tab === "in" || making);
  return (<div className="space-y-3">
    <ShapeStrip S={S} canEdit={canEdit} change={change} startOpen={!!fresh} />
    <div ref={root} data-bag-reverse className="relative scroll-mt-14 overflow-clip rounded-xl border border-slate-200 bg-white" style={wide ? { height: height ?? 640 } : undefined}>
      <div className={wide ? "grid h-full grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_340px]" : mid ? "grid grid-cols-2" : "block"}>
        <section aria-label={t("กระเป๋า 3 มิติ", "3D bag")} className={`flex min-h-0 flex-col border-slate-200 ${mid ? "border-r" : "border-b"} ${pin ? "sticky top-12 z-10 bg-white" : ""}`} style={wide ? undefined : mid ? { height: "62vh", minHeight: 380 } : pin ? { height: "34vh", minHeight: 230 } : { height: "50vh", minHeight: 340 }}>
          <div className={`flex-wrap items-center gap-1.5 border-b border-slate-100 p-2 ${pin ? "hidden" : "flex"}`}>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label={t("แรงโน้มถ่วง", "Gravity")}>{([[0, "คงทรง", "Hold shape"], [1, "วางบนโต๊ะ", "On table"], [2, "แขวน", "Hang"]] as const).map(([k, th, en]) => <button key={k} type="button" aria-pressed={grav === k} onClick={() => setGrav(k)} className={`h-7 rounded-md px-2 text-xs ${grav === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{t(th, en)}</button>)}</div>
            <div className="inline-flex gap-1">{turns.map((v) => <button key={v.key} type="button" onClick={v.go} className={`${btn} ${idle}`}>{v.name}</button>)}</div>
            <button type="button" aria-pressed={seeLining} onClick={toggleLining} disabled={!m.on("lin")} className={`${btn} ${seeLining ? on : idle}`}>{t("ดูซับใน", "Show lining")}</button>
          </div>
          <div ref={stage} data-menu-3d {...menu3d} onPointerDownCapture={note} onContextMenuCapture={note} className="relative min-h-0 flex-1 overflow-hidden" style={{ background: moodBg(S.light.mood) }}>
            <canvas key={`${S.shape}${boot}`} ref={canvas} className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing" style={{ touchAction: "none" }} aria-label={t("กระเป๋า 3 มิติ ลากเพื่อหมุน กดชิ้นเพื่อดูแพทเทิร์น", "3D bag. Drag to turn, click a piece to see its pattern")} />
            {shot && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/r2-image?key=${encodeURIComponent(shot.key)}`} alt={t("รูปกระเป๋าจริงที่ซ้อนอยู่", "Overlaid photo of the real bag")} draggable={false} className={`absolute inset-0 h-full w-full select-none object-contain ${aligning ? "cursor-move" : "pointer-events-none"}`}
                style={{ opacity: aligning ? Math.max(0.35, shot.o) : shot.o, transform: `translate(${shot.x * 100}%,${shot.y * 100}%) scale(${shot.s})`, touchAction: "none" }}
                onPointerDown={(e) => { alignFrom.current = { x: e.clientX, y: e.clientY, sx: shot.x, sy: shot.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={(e) => { const a = alignFrom.current, b = stage.current; if (!a || !b || !overlay) return; slide((s) => { const q = s.shots[overlay]; if (q) { q.x = clamp(a.sx + (e.clientX - a.x) / b.clientWidth, -2, 2); q.y = clamp(a.sy + (e.clientY - a.y) / b.clientHeight, -2, 2); } }); }}
                onPointerUp={() => { alignFrom.current = null; slideEnd(); }} onPointerCancel={() => { alignFrom.current = null; slideEnd(); }} />
            )}
            {grip && !overlay && <svg ref={arrows} data-axes aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">{([0, 1, 2] as const).map((i) => { const k = (["x", "y", "z"] as const)[i], c = AXIS_COLOR[k]; return grip === "clo" && k === "x" ? <g key={k}><line /><line /><polygon /><text /></g> : <g key={k} data-axis={k} className="pointer-events-auto cursor-move" style={{ touchAction: "none" }} onPointerDown={(e) => grabAxis(e, i)} onPointerMove={pullAxis} onPointerUp={dropAxis} onPointerCancel={dropAxis}><line stroke={c} strokeWidth={3} strokeLinecap="round" /><line stroke="transparent" strokeWidth={26} strokeLinecap="round" pointerEvents="stroke" /><polygon fill={c} stroke="#fff" strokeWidth={1} /><text fill={c} stroke="#fff" strokeWidth={3} paintOrder="stroke" fontSize={13} fontWeight={700} textAnchor="middle">{k.toUpperCase()}</text></g>; })}</svg>}
            <div ref={dots} className="pointer-events-none absolute inset-0">
              {pins.length ? pins.map((s) => <button key={s.key} type="button" data-seam-at={s.key} onClick={() => pickSeam(s.key)} aria-label={`${t("ตะเข็บ", "Seam")} ${seams.findIndex((q) => q.key === s.key) + 1} ${t(...s.title)}`} className="pointer-events-auto absolute -left-3 -top-3 h-6 w-6 rounded-full border text-xs" style={{ borderColor: PIN, background: seam ? PIN : "#fff", color: seam ? "#fff" : PIN }}>{seams.findIndex((q) => q.key === s.key) + 1}</button>)
                : !overlay && grips.map((h) => <button key={h.k} type="button" data-grip={h.k} onPointerDown={(e) => grab(e, h.k, null)} title={t(`ดึง${h.name[0]}`, `Drag ${h.name[1].toLowerCase()}`)} aria-label={t(`ดึง${h.name[0]}`, `Drag ${h.name[1].toLowerCase()}`)} className="pointer-events-auto absolute -left-3 -top-3 grid h-6 w-6 cursor-move place-items-center rounded-full bg-white text-[11px] shadow" style={{ border: `3px solid ${HANDLE}`, touchAction: "none", color: HANDLE }}>{h.k === "rot" ? <Icon value="i:refresh" /> : h.k === "w" && isAddon(sel) ? <Icon value="i:arrows-exchange" /> : null}</button>)}
            </div>
            {err ? <div className="absolute inset-0 grid place-items-center bg-slate-100 p-4 text-center text-sm text-slate-700"><div className="space-y-2"><p>{t("เปิดภาพ 3 มิติไม่สำเร็จ แพทเทิร์นยังแก้ได้ตามปกติ", "Could not open the 3D view. The pattern still works")}</p><button type="button" onClick={() => setBoot((n) => n + 1)} className={`${btn} ${idle}`}>{t("ลองใหม่", "Try again")}</button></div></div> : !ready && <p className="absolute inset-0 grid place-items-center text-sm text-slate-500">{t("กำลังเตรียมกระเป๋า 3 มิติ…", "Preparing the 3D bag…")}</p>}
          </div>
          <div className={`flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-3 py-2 text-xs text-slate-600 ${pin ? "hidden" : "flex"}`}>
            <label className={`flex-1 items-center gap-2 ${making ? "hidden" : "flex"}`}>{t("แยกชิ้น", "Pull apart")}<input type="range" min={0} max={1} step={0.01} value={ex} onChange={(e) => { autoEx.current = false; setEx(Number(e.target.value)); }} className="min-w-16 flex-1 accent-blue-600" /></label>
            <ZipBars scene={ready ? scene.current : null} m={m} sig={S} />
            {opens && <label className="flex flex-1 items-center gap-2">{t(...opens.name)}<input type="range" min={0} max={1} step={0.01} value={open} onChange={(e) => setOpen(Number(e.target.value))} className="min-w-16 flex-1 accent-blue-600" /></label>}
          </div>
        </section>
        <section aria-label={making ? t("ท่ามือและแพทเทิร์น", "Close-up and pattern") : t("แพทเทิร์น", "Pattern")} className={`min-h-0 flex-col ${pin && (tab === "look" || tab === "in") ? "hidden" : "flex"} ${wide ? "border-r border-slate-200" : ""}`} style={wide ? undefined : mid ? { height: "62vh", minHeight: 380 } : making ? undefined : { maxHeight: "42vh" }}>
          {making && <StepStage p={play} m={m} S={S} className={wide ? "basis-[64%] border-b border-slate-200" : mid ? "h-full" : "h-[52vh] min-h-[380px]"} />}
          <div className={`min-h-12 items-center gap-2 border-b border-slate-100 px-3 py-2 ${making ? "hidden" : "flex"}`}><h2 data-sheet-title className="min-w-0 flex-1 text-sm font-semibold text-slate-800">{heading}</h2>{(sel || seam) && <button type="button" onClick={clearAll} className={`${btn} ${idle}`}>{t("ดูทุกชิ้น", "All pieces")}</button>}</div>
          <div ref={sheet} data-menu-sheet {...menuSheet} onPointerDownCapture={note} onContextMenuCapture={note} style={{ WebkitTouchCallout: "none" }} className={`min-h-0 flex-1 overflow-auto p-3 ${making && !wide ? "hidden" : ""}`}><PatternSheet m={m} sel={making ? null : sel} seam={shownSeam} sewing={sewing} canEdit={canEdit} onPick={pickPart} onSeam={pickSeam} onGrab={(e, k, px) => grab(e, k, px)} /></div>
        </section>
        <aside className={`flex min-h-0 flex-col ${wide ? "" : mid ? "col-span-2 border-t border-slate-200" : "border-t border-slate-200"}`}>
          <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as Tab); setHost(null); if ((k === "look" || k === "in") && !wide && !mid) requestAnimationFrame(() => root.current?.scrollIntoView({ block: "start" })); setSeamKey(null); if (k !== "sew" && autoEx.current) { autoEx.current = false; setEx(0); } if (k === "steps") { setLining(false); if (m.shape === "wallet") setOpen(1); play.setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); } setSel(k === "hw" ? "TR" : null); if (k !== "photo") { setOverlay(null); setAligning(false); } }} ariaLabel={t("ขั้นตอนแกะแบบ", "Steps")} items={[{ key: "photo", label: t("ถ่ายรูป", "Photos") }, { key: "fit", label: t("ปรับแบบ", "Fit") }, { key: "in", label: t("ช่องและข้างใน", "Pockets") }, { key: "hw", label: t("อะไหล่", "Hardware") }, { key: "look", label: t("ผิวและแสง", "Look") }, { key: "sew", label: t("วิธีเย็บ", "Sewing") }, { key: "steps", label: t("ขั้นตอนทำ", "Steps") }]} />
          <div key={tab} data-reverse-panel className={`p-4 ${wide ? "min-h-0 flex-1 overflow-y-auto" : ""}`}>
            {tab === "photo" ? <PhotoPanel {...panel} overlay={overlay} setOverlay={setOverlay} aligning={aligning} setAligning={setAligning} /> : tab === "fit" ? <FitPanel {...panel} pick={pickPart} /> : tab === "in" ? <div className="space-y-5"><InsidePanel {...panel} m={m} pick={pickPart} onHost={showHost} /><StuffPanel S={S} m={m} keys={stuff} setKeys={putStuff} /></div> : tab === "hw" ? <div className="space-y-6"><AddonPanel {...panel} m={m} pick={pickPart} failed={(id) => scene.current?.addonFailed(id) ?? false} /><HwPanel {...panel} posing={posing} setPosing={(k) => { setPosing(k); if (k) setSel("TR"); }} moldFailed={(k) => scene.current?.moldFailed(k) ?? false} /></div> : tab === "look" ? <LookPanel {...panel} /> : tab === "sew" ? <SewPanel {...panel} /> : <StepList p={play} m={m} S={S} canEdit={canEdit} change={change} undo={() => jump(past.current, next.current)} onSeam={pickSeam} name={name} />}
          </div>
          {canEdit && <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 p-2.5">
            <button type="button" onClick={() => jump(past.current, next.current)} disabled={!past.current.length} title="Ctrl+Z" className={`${btn} ${idle}`}><Icon value="i:arrow-back-up" />{t("ย้อนกลับ", "Undo")}</button>
            <button type="button" onClick={() => jump(next.current, past.current)} disabled={!next.current.length} title="Ctrl+Y" className={`${btn} ${idle}`}><Icon value="i:arrow-forward-up" />{t("ทำซ้ำ", "Redo")}</button>
            <button type="button" onClick={() => setAsk("reset")} className={`${btn} ${idle}`}>{t("เริ่มใหม่", "Start over")}</button>
            <button type="button" data-send-board onClick={() => setAsk("send")} className={`${btn} ml-auto border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}>{t("ส่งเข้ากระดาน", "Send to board")}</button>
          </div>}
        </aside>
      </div>
      <svg ref={link} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
      {tip && <div role="status" className="pointer-events-none fixed z-50 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white" style={{ left: Math.min(window.innerWidth - 150, tip.x + 18), top: tip.y - 36 }}>{tip.text}</div>}
      {ctx.element}
      {ask === "send" && <SendDialog S={S} canCost={canCost} loadBoard={loadBoard} sending={sending} onClose={() => setAsk(null)} onSend={(p) => void send(p)} />}
      <ConfirmDialog open={ask === "reset"} onClose={() => setAsk(null)} onConfirm={() => { setAsk(null); setSel(null); setSeamKey(null); setOverlay(null); change((s) => { const { shots, shape } = s; Object.assign(s, newReverse(shape), { shots }); }); }} title={t("เริ่มแกะใบนี้ใหม่", "Start this bag over")} confirmText={t("เริ่มใหม่", "Start over")} message={t("ขนาด ช่อง อะไหล่ และการยืนยันของช่างกลับเป็นค่าเริ่มต้นของทรงนี้ รูปที่ถ่ายไว้ยังอยู่ กดย้อนกลับได้", "Sizes, pockets, hardware and confirmations go back to this shape's defaults. Photos stay. You can undo")} />
    </div></div>
  );
}
