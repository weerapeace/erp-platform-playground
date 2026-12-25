"use client";

/**
 * 🎀 ตัวทำตัวละคร — 4 ขั้น: 1 ตัวละคร (วาง PSD/PNG) · 2 จุดขยับ (ระบบเดา ลากแก้ ระบายแขน/ผม) · 3 ท่าและคำพูด · 4 เอาไปใช้ (หน้าร้าน / ไฟล์)
 *   คอม = ภาพซ้าย แผงขวา · มือถือ = ภาพบน แผงล่าง · Ctrl+Z / Ctrl+Y · บันทึก = เวอร์ชันใหม่ · ภาพขึ้นคลังตอนบันทึกเท่านั้น
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { LoadingState } from "@/components/state-views";
import { useFileDrop } from "@/components/file-drop";
import { useFillHeight } from "@/components/work-stage";
import { openPsd, type OpenedPsd } from "@/components/psd-splitter/read";
import { isPsdFile, type PsdNode } from "@/lib/psd-layers";
import { shortcutKey } from "@/lib/shortcut-key";
import type { MascotPose } from "@/lib/mascot/engine";
import { BUILTINS, builtinDoc, guessArm, guessHair, guessMarks, newDoc, type BuiltinId, type Marks, type MascotDoc } from "@/lib/mascot/rig";
import { MascotLive, type LiveHandle } from "./live";
import { MarksStage, type Tool } from "./marks-stage";
import { UsePanel } from "./use-panel";
import { addLocal, drawThumb, fromPsd, guessRole, isSolid, loadPic, maskImg, openFlat, toBlob, toCanvas, toMask, uploadLocals, type LayerRole } from "./pictures";
import { createCharacter, fmtWhen, getVersions, patchCharacter, saveCharacter, type Character, type CharacterVersion } from "./store";

type Step = "pic" | "marks" | "play" | "use";
const inp = "w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-blue-400 focus:outline-none";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40";
const flat = (ns: PsdNode[], depth = 0): { n: PsdNode; depth: number }[] => [...ns].reverse().flatMap((n) => (n.kind === "empty" ? [] : [{ n, depth }, ...flat(n.children, depth + 1)]));
const Box = ({ title, children }: { title?: ReactNode; children: ReactNode }) => <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 text-sm">{title && <h3 className="font-semibold">{title}</h3>}{children}</section>;

/** รูปเล็กของเลเยอร์ (ตัดขอบใส) — ชื่อเลเยอร์ส่วนใหญ่เป็น "Layer 36" ดูชื่ออย่างเดียวไม่รู้ว่าคืออะไร */
function LayerThumb({ psd, id }: { psd: OpenedPsd; id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!; const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect(); const r = psd.render(id); if (r) drawThumb(el, r.canvas); }); io.observe(el);
    return () => io.disconnect();
  }, [psd, id]);
  return <canvas ref={ref} width={88} height={88} className="h-11 w-11 shrink-0 rounded border border-slate-200 bg-slate-100" />;
}

export function MascotEditor({ row, starter, canEdit, onDirty, onCreated, onBack }: { row: Character | null; starter: BuiltinId | null; canEdit: boolean; onDirty: (v: boolean) => void; onCreated: (id: string) => void; onBack: () => void }) {
  const t = useT(), { lang } = useLang(), toast = useToast();
  const [doc, setDocRaw] = useState<MascotDoc | null>(() => row?.doc ?? (starter ? builtinDoc(starter) : null));
  const [saved, setSaved] = useState<string>(() => JSON.stringify(row?.doc ?? null)), [name, setName] = useState(row?.name ?? (starter ? t(BUILTINS[starter].th, BUILTINS[starter].en) : "")), [savedName, setSavedName] = useState(row?.name ?? "");
  const id = useRef(row?.id ?? crypto.randomUUID()), version = useRef(row?.version ?? 0);
  const past = useRef<(MascotDoc | null)[]>([]), future = useRef<(MascotDoc | null)[]>([]), merge = useRef({ key: "", at: 0 }), docRef = useRef(doc); docRef.current = doc;
  const [step, setStep] = useState<Step>(row ? "play" : starter ? "play" : "pic"), [busy, setBusy] = useState(""), [err, setErr] = useState("");
  const [psd, setPsd] = useState<OpenedPsd | null>(null), [roles, setRoles] = useState<Record<string, LayerRole>>({});
  const [tool, setTool] = useState<Tool>("points"), [erase, setErase] = useState(false), [brush, setBrush] = useState(50);
  const [leave, setLeave] = useState(false), [versions, setVersions] = useState<CharacterVersion[] | null | "load">(null);
  const live = useRef<LiveHandle>(null), area = useRef<HTMLDivElement>(null), fileIn = useRef<HTMLInputElement>(null), closedIn = useRef<HTMLInputElement>(null);
  const height = useFillHeight(area, { min: 460 });
  const dirty = !!doc && (JSON.stringify(doc) !== saved || name !== savedName);
  useEffect(() => { onDirty(dirty); if (!dirty) return; const w = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", w); return () => window.removeEventListener("beforeunload", w); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  /** key = ลากแถบ/พิมพ์ต่อเนื่อง รวมเป็นก้าวเดียว */
  const setDoc = useCallback((next: MascotDoc | null, key = "") => {
    const now = Date.now();
    if (!key || merge.current.key !== key || now - merge.current.at > 900) { past.current = [...past.current.slice(-59), docRef.current]; future.current = []; }
    merge.current = { key, at: now }; docRef.current = next; setDocRaw(next);
  }, []);
  const stepBack = useCallback((from: typeof past, to: typeof past) => { if (!from.current.length) return; const d = from.current.pop()!; to.current.push(docRef.current); merge.current.key = ""; docRef.current = d; setDocRaw(d); if (!d) setStep("pic"); }, []);
  useEffect(() => {
    if (!canEdit) return;
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName) || document.querySelector('[role="dialog"]')) return;
      const k = shortcutKey(e); if (k === "z" && !e.shiftKey) { e.preventDefault(); stepBack(past, future); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); stepBack(future, past); }
    };
    window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on);
  }, [canEdit, stepBack]);
  const work = async (label: string, fn: () => Promise<void>) => { setBusy(label); setErr(""); try { await new Promise((r) => setTimeout(r, 30)); await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); } };

  /* ── ขั้น 1 ── */
  const take = async (W: number, H: number, src: NonNullable<MascotDoc["src"]>) => {
    const pic = await loadPic(src.pic), g = guessMarks(pic), arm = src.arm ? guessArm(toMask(await loadPic(src.arm)), W, H, g.marks) : null;
    const d = newDoc(W, H, src, arm ? { ...g.marks, arm } : g.marks), old = docRef.current;
    setDoc(old ? { ...d, play: old.play, lines: old.lines, pub: old.pub } : d);
    if (!g.ok) toast.info(t("ระบบหาตาไม่เจอ ลากจุดตาเองในขั้น 2", "Couldn't find the eyes. Drag the eye points in step 2"));
  };
  const usePsd = async (p: OpenedPsd, r: Record<string, LayerRole>) => { const x = fromPsd(p, r); await take(x.W, x.H, x.src); };
  const openFile = (f: File) => work(t("กำลังเปิดภาพ…", "Opening the picture…"), async () => {
    if (isPsdFile(f)) {
      const p = await openPsd(f, { fit: 2600, onStep: (n, all) => setBusy(t(`กำลังอ่านเลเยอร์ ${n + 1}/${all}…`, `Reading layer ${n + 1}/${all}…`)) }), r: Record<string, LayerRole> = {};
      const walk = (ns: PsdNode[]) => ns.forEach((n) => { const g = guessRole(n.name); if (g && n.kind !== "empty") r[n.id] = g; else walk(n.children); }); walk(p.nodes);
      await usePsd(p, r); setPsd(p); setRoles(r);
    } else { const i = await openFlat(f); await take(i.w, i.h, { pic: addLocal(i) }); setPsd(null); setRoles({}); }
    setName((n) => n || f.name.replace(/\.[^.]+$/, "").slice(0, 80));
  });
  const drop = useFileDrop((fs) => { // ไม่ใช้ accept: เครื่องที่ไม่มี Photoshop ไฟล์ .psd ไม่มีชนิดไฟล์ติดมา
    const ok = fs.find((x) => isPsdFile(x) || x.type.startsWith("image/")); if (ok) void openFile(ok); else setErr(t("ใช้ไฟล์ PSD, PNG หรือ WebP", "Use a PSD, PNG or WebP file"));
  }, { disabled: !canEdit || !!busy, folders: false });
  const setRole = (nid: string, v: string) => { const r = { ...roles }; if (v) r[nid] = v as LayerRole; else delete r[nid]; setRoles(r); void work(t("กำลังแยกชิ้น…", "Splitting the pieces…"), () => usePsd(psd!, r)); };
  const [solid, setSolid] = useState(false);
  useEffect(() => { let off = false; setSolid(false); if (doc?.src) void loadPic(doc.src.pic).then((i) => { if (!off) setSolid(isSolid(i)); }).catch((e) => { if (!off) setErr(e instanceof Error ? e.message : ""); }); return () => { off = true; }; }, [doc?.src?.pic]); // eslint-disable-line react-hooks/exhaustive-deps
  const cutBg = () => work(t("กำลังตัดพื้นหลัง (ครั้งแรกรอโหลดสักครู่)…", "Removing the background (first time takes a moment)…"), async () => {
    const { removeBackground } = await import("@/lib/remove-bg"), url = URL.createObjectURL(await toBlob(toCanvas(await loadPic(doc!.src!.pic)), "image/png"));
    try { const i = await openFlat(await removeBackground(url)); await take(i.w, i.h, { pic: addLocal(i) }); setPsd(null); } finally { URL.revokeObjectURL(url); }
  });

  /* ── ขั้น 2 ── */
  const patchSrc = (p: Partial<NonNullable<MascotDoc["src"]>>, marks?: Marks) => { const d = docRef.current!; setDoc({ ...d, src: { ...d.src!, ...p }, marks: marks ?? d.marks }); };
  /** ข้อต่อที่ระบบเดาล่าสุด — ยังเท่าเดิม = ผู้ใช้ยังไม่ได้ลากเอง → ระบายเพิ่มแล้วเดาใหม่ให้ */
  const autoArm = useRef(""), jointsOf = (a: Marks["arm"]) => JSON.stringify([a.shoulder, a.elbow, a.wrist]);
  const mask = (which: "arm" | "hair", key: string) => void work(t("กำลังปรับ…", "Updating…"), async () => {
    const d = docRef.current!, m = toMask(await loadPic(key));
    if (!m.some(Boolean)) { patchSrc(which === "arm" ? { arm: null, body: null } : { hair: null }); return; }
    if (which === "hair") { patchSrc({ hair: key }); return; }
    const now = d.marks!.arm, g = d.src!.arm && jointsOf(now) !== autoArm.current ? null : guessArm(m, d.W, d.H, d.marks!); // ลากเองแล้ว = ไม่ทับ
    if (g) { g.raise = now.raise; autoArm.current = jointsOf(g); }
    patchSrc({ arm: key, body: null }, g ? { ...d.marks!, arm: g } : undefined); // พื้นที่แขนเปลี่ยน → ตัวที่ไม่มีแขนจาก PSD ไม่ตรงแล้ว ใช้แบบเติมเอง
  });
  const reguess = () => work(t("กำลังหาจุด…", "Finding the points…"), async () => {
    const d = docRef.current!, g = guessMarks(await loadPic(d.src!.pic)), arm = d.src!.arm ? guessArm(toMask(await loadPic(d.src!.arm)), d.W, d.H, g.marks) : null;
    setDoc({ ...d, marks: { ...g.marks, arm: arm ?? d.marks!.arm } }); if (!g.ok) toast.info(t("ระบบหาตาไม่เจอ ลากจุดเองได้เลย", "Couldn't find the eyes. Please drag the points"));
  });
  const autoHair = () => work(t("กำลังหาผม…", "Finding the hair…"), async () => { const d = docRef.current!, m = guessHair(await loadPic(d.src!.pic), d.marks!); if (!m.some(Boolean)) throw new Error(t("หาผมไม่เจอ ใช้แปรงระบายเองได้", "Couldn't find the hair. Paint it with the brush")); patchSrc({ hair: addLocal(maskImg(m, d.W, d.H)) }); });
  const setClosed = (f: File) => work(t("กำลังเปิดภาพ…", "Opening the picture…"), async () => {
    const d = docRef.current!, i = await openFlat(f); // ต้องเป็นภาพเดียวกัน ท่าเดียวกัน
    if (Math.abs(i.w / i.h - d.W / d.H) > 0.02 * (d.W / d.H)) throw new Error(t("ภาพหลับตาต้องเป็นท่าเดียวกันและขนาดเดียวกับภาพหลัก", "The closed-eye picture must have the same pose and size as the main one"));
    const c = document.createElement("canvas"); c.width = d.W; c.height = d.H; c.getContext("2d")!.drawImage(toCanvas(i), 0, 0, d.W, d.H);
    patchSrc({ closed: addLocal({ w: d.W, h: d.H, d: c.getContext("2d")!.getImageData(0, 0, d.W, d.H).data }) });
  });
  const setArm = (p: Partial<Marks["arm"]>, key?: string) => { const d = docRef.current!; setDoc({ ...d, marks: { ...d.marks!, arm: { ...d.marks!.arm, ...p } } }, key); };

  /* ── บันทึก ── */
  const save = async (): Promise<boolean> => {
    const d = docRef.current; if (!d || !canEdit) return false;
    if (!name.trim()) { toast.error(t("ตั้งชื่อตัวละครก่อน", "Name the character first")); return false; }
    try {
      setBusy(t("กำลังบันทึก…", "Saving…"));
      const ready = await uploadLocals(id.current, d, (n, all) => setBusy(t(`กำลังเก็บภาพ ${n + 1}/${all}…`, `Storing picture ${n + 1}/${all}…`)));
      if (docRef.current === d) { docRef.current = ready; setDocRaw(ready); }
      const isNew = !version.current;
      if (isNew) { const r = await createCharacter(id.current, { name: name.trim() }, ready); version.current = r.version; setSaved(JSON.stringify({ ...ready, pub: null })); if (docRef.current === ready) { docRef.current = { ...ready, pub: null }; setDocRaw(docRef.current); } }
      else {
        if (JSON.stringify(ready) !== saved) { const r = await saveCharacter(id.current, ready, version.current); version.current = r.version; setSaved(JSON.stringify(ready)); }
        if (name.trim() !== savedName) await patchCharacter(id.current, { name: name.trim() });
      }
      setName(name.trim()); setSavedName(name.trim()); toast.success(t("บันทึกแล้ว", "Saved"));
      if (isNew) onCreated(id.current);
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); return false; } finally { setBusy(""); }
  };
  const openVersions = async () => { setVersions("load"); try { setVersions(await getVersions(id.current)); } catch (e) { setVersions(null); toast.error(e instanceof Error ? e.message : ""); } };

  const POSES: { k: MascotPose; label: string; hint: string; icon: string }[] = [
    { k: "wave", label: t("โบกมือ", "Wave"), hint: doc && !doc.builtin && !doc.src?.arm ? t("ต้องระบายแขนในขั้น 2 ก่อน", "Paint the arm in step 2 first") : "", icon: "hand-stop" }, { k: "wink", label: t("ขยิบตา", "Wink"), hint: "", icon: "eye" },
    { k: "shake", label: t("ส่ายหัว", "Shake head"), hint: "", icon: "repeat" }, { k: "jump", label: t("กระโดด", "Jump"), hint: "", icon: "chevron-up" },
  ];
  const noWave = !!POSES[0].hint, own = !!doc?.src;
  const seg = (on: boolean) => `flex-1 rounded-lg border px-2 py-1.5 text-sm ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white"}`;

  const panel = !doc || step === "pic" ? (<>
    <Box title={t("ภาพตัวละคร", "Character picture")}>
      <p className="text-slate-500">{t("ใช้ไฟล์ PSD (แยกเลเยอร์แขนไว้ = ขยับเนียนที่สุด) หรือ PNG พื้นใส · เห็นเต็มตัว หันหน้าตรงหรือเฉียงนิดหน่อย", "Use a PSD (a separate arm layer moves best) or a transparent PNG. Full body, facing the front or slightly turned")}</p>
      {canEdit && <button type="button" className={`${btn} w-full`} onClick={() => fileIn.current?.click()} disabled={!!busy}><Icon name="upload" />{doc ? t("เปลี่ยนภาพ", "Change picture") : t("เลือกไฟล์", "Choose a file")}</button>}
      {doc?.builtin && <p className="text-slate-500">{t("ตัวนี้มาพร้อมจุดขยับแล้ว ไปเลือกท่าได้เลย", "This character is ready to move. Go choose its poses")}</p>}
      {own && solid && canEdit && <div className="rounded-lg bg-amber-50 p-2 text-amber-900"><p>{t("ภาพนี้มีพื้นหลังติดมา", "This picture still has a background")}</p><button type="button" className={`${btn} mt-1.5`} onClick={() => void cutBg()} disabled={!!busy}><Icon name="scissors" />{t("ตัดพื้นหลัง", "Remove background")}</button></div>}
    </Box>
    {psd && canEdit && <Box title={t("เลเยอร์ในไฟล์", "Layers in the file")}>
      <p className="text-slate-500">{t("บอกว่าเลเยอร์ไหนคือแขนที่จะโบก ผม หรือตาตอนหลับ (ระบบเดาจากชื่อให้แล้ว) · ถ้าชั้นบนสุดเป็นภาพรวม ให้เลือก \"ไม่ใช้\" แล้วเปิดกลุ่มที่แยกชิ้นไว้แทน", "Say which layers are the waving arm, the hair or closed eyes (guessed from the names). If the top layer is a flattened picture, set it to \"Not used\" and turn on the group with the separate pieces")}</p>
      <div className="max-h-96 space-y-1 overflow-y-auto pr-1">{flat(psd.nodes).slice(0, 200).map(({ n, depth }) => (
        <label key={n.id} className="flex items-center gap-2" style={{ paddingLeft: Math.min(depth, 5) * 12 }}><LayerThumb psd={psd} id={n.id} /><span className={`min-w-0 flex-1 truncate ${n.hidden ? "text-slate-400" : ""}`} title={n.name}>{n.name}{n.hidden ? ` (${t("ซ่อน", "hidden")})` : ""}</span>
          <select className="rounded-md border border-slate-200 bg-white px-1 py-1 text-xs" value={roles[n.id] ?? ""} disabled={!!busy} onChange={(e) => setRole(n.id, e.target.value)}><option value="">{n.hidden ? t("ซ่อนอยู่", "Hidden") : t("ตัว", "Body")}</option>{n.hidden && <option value="on">{t("ตัว", "Body")}</option>}<option value="arm">{t("แขนที่โบก", "Waving arm")}</option><option value="hair">{t("ผม", "Hair")}</option><option value="closed">{t("ตาหลับ", "Closed eyes")}</option><option value="off">{t("ไม่ใช้", "Not used")}</option></select></label>
      ))}</div>
    </Box>}
  </>) : step === "marks" ? (!own ? <Box><p className="text-slate-600">{t("ตัวละครที่มีให้ตั้งจุดขยับไว้พอดีแล้ว ไม่ต้องแก้", "Ready-made characters already have their points set")}</p></Box> : <>
    <Box title={t("ทำอะไรกับภาพ", "Work on the picture")}>
      <div className="flex gap-1.5">{([["points", t("ลากจุด", "Points")], ["arm", t("ระบายแขน", "Paint arm")], ["hair", t("ระบายผม", "Paint hair")]] as [Tool, string][]).map(([k, l]) => <button key={k} type="button" aria-pressed={tool === k} className={seg(tool === k)} onClick={() => { setTool(k); setErase(false); }}>{l}</button>)}</div>
      {tool === "points" ? <>
        <p className="text-slate-500">{t("ลากจุดให้ตรงตัว · สี่เหลี่ยมเล็ก = ปรับขนาดวง", "Drag the points onto the character. Small squares resize the ovals")}</p>
        <button type="button" className={`${btn} w-full`} disabled={!canEdit || !!busy} onClick={() => void reguess()}><Icon name="wand" />{t("ให้ระบบหาจุดใหม่", "Find the points again")}</button>
        <div className="flex items-center gap-2"><span className="flex-1">{t("ขยิบตาข้างไหน (ในภาพ)", "Winking eye (in the picture)")}</span>{([0, 1] as const).map((k) => <button key={k} type="button" disabled={!canEdit} aria-pressed={doc.marks!.wink === k} className={seg(doc.marks!.wink === k).replace("flex-1 ", "")} onClick={() => setDoc({ ...doc, marks: { ...doc.marks!, wink: k } })}>{k ? t("ขวา", "Right") : t("ซ้าย", "Left")}</button>)}</div>
      </> : <>
        <p className="text-slate-500">{tool === "arm" ? t("ระบายทับแขนข้างที่จะโบก ตั้งแต่ไหล่ถึงปลายนิ้ว แล้วระบบหาไหล่ ศอก ข้อมือให้", "Paint over the waving arm from shoulder to fingertips. The system then finds the shoulder, elbow and wrist") : t("ระบายผมที่อยากให้พลิ้ว · ไม่ระบายก็ได้", "Paint the hair that should sway. Optional")}</p>
        <div className="flex gap-1.5"><button type="button" aria-pressed={!erase} className={seg(!erase)} onClick={() => setErase(false)}><Icon name="brush" /> {t("ระบาย", "Paint")}</button><button type="button" aria-pressed={erase} className={seg(erase)} onClick={() => setErase(true)}><Icon name="eraser" /> {t("ลบ", "Erase")}</button></div>
        <RangeInput label={t("ขนาดแปรง", "Brush size")} min={6} max={200} value={brush} onChange={setBrush} defaultValue={50} />
        <div className="flex gap-1.5">{tool === "hair" && <button type="button" className={`${btn} flex-1`} disabled={!canEdit || !!busy} onClick={() => void autoHair()}><Icon name="wand" />{t("ให้ระบบหาผม", "Find the hair")}</button>}<button type="button" className={`${btn} flex-1`} disabled={!canEdit || !!busy || !doc.src![tool]} onClick={() => patchSrc(tool === "arm" ? { arm: null, body: null } : { hair: null })}>{t("ล้างที่ระบาย", "Clear paint")}</button></div>
      </>}
    </Box>
    {doc.src!.arm && <Box title={t("แขน", "Arm")}>
      <RangeInput label={t("ยกแขนตอนโบก (%)", "Raise the arm when waving (%)")} min={0} max={100} value={Math.round(doc.marks!.arm.raise * 100)} disabled={!canEdit} onChange={(v) => setArm({ raise: v / 100 }, "raise")} defaultValue={100} />
      <button type="button" className={`${btn} w-full`} disabled={!canEdit} onClick={() => setArm({ shoulder: doc.marks!.arm.wrist, wrist: doc.marks!.arm.shoulder })}><Icon name="exchange" />{t("สลับไหล่กับมือ", "Swap shoulder and hand")}</button>
      <ToggleSwitch on={doc.marks!.arm.back} disabled={!canEdit} onChange={(v) => setArm({ back: v })} label={t("แขนอยู่หลังตัว", "Arm is behind the body")} />
    </Box>}
    <Box title={t("ตาตอนหลับ", "Closed eyes")}>
      <p className="text-slate-500">{doc.src!.closed ? t("ใช้ภาพหลับตาของคุณ", "Using your closed-eye picture") : t("ระบบวาดให้ · มีภาพเดียวกันที่หลับตาอยู่ ใส่แทนได้", "Drawn automatically. You can use your own picture with closed eyes")}</p>
      <div className="flex gap-1.5"><button type="button" className={`${btn} flex-1`} disabled={!canEdit || !!busy} onClick={() => closedIn.current?.click()}><Icon name="upload" />{t("ใส่ภาพหลับตา", "Add closed-eye picture")}</button>{doc.src!.closed && <button type="button" className={btn} disabled={!canEdit} onClick={() => patchSrc({ closed: null })}>{t("เอาออก", "Remove")}</button>}</div>
    </Box>
    <Box title={t("ลองขยับ", "Try it")}>
      <MascotLive doc={doc} lang={lang} auto={false} className="h-64 rounded-lg bg-slate-50" ref={live} />
      <div className="flex flex-wrap gap-1.5">{POSES.map((p) => <button key={p.k} type="button" className={btn} disabled={!!p.hint} onClick={() => live.current?.go(p.k)}>{p.label}</button>)}</div>
    </Box>
  </>) : step === "play" ? (<>
    <Box title={t("ท่า", "Poses")}>
      {POSES.map((p) => { const v = doc.play.poses[p.k], set = (x: Partial<typeof v>, key?: string) => setDoc({ ...doc, play: { ...doc.play, poses: { ...doc.play.poses, [p.k]: { ...v, ...x } } } }, key); return (
        <div key={p.k} className="rounded-lg border border-slate-100 p-2.5">
          <div className="flex items-center gap-2"><Icon name={p.icon} /><span className="flex-1 font-medium">{p.label}</span><button type="button" className={btn} disabled={!!p.hint} onClick={() => live.current?.go(p.k)}><Icon name="play" />{t("ลอง", "Try")}</button><ToggleSwitch on={v.on && !p.hint} disabled={!canEdit || !!p.hint} onChange={(on) => set({ on })} title={p.label} /></div>
          {p.hint ? <p className="mt-1 text-xs text-amber-700">{p.hint}</p> : v.on && p.k !== "wink" && <div className="mt-2"><RangeInput label={t("ความแรง (%)", "Strength (%)")} min={30} max={200} step={5} value={Math.round(v.k * 100)} disabled={!canEdit} onChange={(n) => set({ k: n / 100 }, `k-${p.k}`)} defaultValue={100} /></div>}
        </div>); })}
      <RangeInput label={t("ความเร็ว (%)", "Speed (%)")} min={50} max={180} step={5} value={Math.round(doc.play.speed * 100)} disabled={!canEdit} onChange={(n) => setDoc({ ...doc, play: { ...doc.play, speed: n / 100 } }, "speed")} defaultValue={100} />
      <RangeInput label={t("เล่นท่าเองทุกกี่วินาที (0 = ไม่เล่นเอง)", "Play by itself every … seconds (0 = never)")} min={0} max={30} value={doc.play.auto} disabled={!canEdit} onChange={(n) => setDoc({ ...doc, play: { ...doc.play, auto: n } }, "auto")} defaultValue={9} />
    </Box>
    <Box title={t("คำพูดตอนแตะ", "Lines when tapped")}>
      <p className="text-slate-500">{t("แตะแต่ละครั้งพูดทีละข้อความ · ลองแตะที่ตัวละครได้เลย", "One line per tap. Tap the character to try")}</p>
      {doc.lines.map((l, i) => { const edit = (x: Partial<typeof l>) => setDoc({ ...doc, lines: doc.lines.map((o, n) => (n === i ? { ...o, ...x } : o)) }, `line-${i}`); return (
        <div key={i} className="flex items-start gap-1.5"><div className="flex-1 space-y-1"><input className={inp} maxLength={120} disabled={!canEdit} value={l.th} placeholder={t("ภาษาไทย", "Thai")} aria-label={t(`คำพูดที่ ${i + 1} ภาษาไทย`, `Line ${i + 1}, Thai`)} onChange={(e) => edit({ th: e.target.value })} /><input className={inp} maxLength={120} disabled={!canEdit} value={l.en} placeholder={t("ภาษาอังกฤษ (ว่าง = ใช้ไทย)", "English (empty = use Thai)")} aria-label={t(`คำพูดที่ ${i + 1} ภาษาอังกฤษ`, `Line ${i + 1}, English`)} onChange={(e) => edit({ en: e.target.value })} /></div>
          {canEdit && <button type="button" className={`${btn} px-2 text-red-600`} aria-label={t("ลบคำพูดนี้", "Delete this line")} onClick={() => setDoc({ ...doc, lines: doc.lines.filter((_, n) => n !== i) })}><Icon name="trash" /></button>}</div>); })}
      {canEdit && doc.lines.length < 6 && <button type="button" className={btn} onClick={() => setDoc({ ...doc, lines: [...doc.lines, { th: "", en: "" }] })}><Icon name="add" />{t("เพิ่มคำพูด", "Add a line")}</button>}
    </Box>
  </>) : <UsePanel id={id.current} name={name} doc={doc} noWave={noWave} canEdit={canEdit} dirty={dirty || !version.current} save={save}
    onPublished={(pub, v) => { version.current = v; const d = { ...docRef.current!, pub }; docRef.current = d; setDocRaw(d); setSaved(JSON.stringify(d)); }} />;

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={() => (dirty ? setLeave(true) : onBack())}><Icon name="arrow-left" />{t("ตัวละครทั้งหมด", "All characters")}</button>
        <input className={`${inp} min-w-0 flex-1 basis-40 font-medium sm:max-w-xs`} value={name} maxLength={80} disabled={!canEdit} placeholder={t("ชื่อตัวละคร", "Character name")} aria-label={t("ชื่อตัวละคร", "Character name")} onChange={(e) => setName(e.target.value)} />
        <div className="ml-auto flex items-center gap-2">
        {canEdit && <><button type="button" className={`${btn} px-2`} disabled={!past.current.length || !!busy} onClick={() => stepBack(past, future)} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" /></button>
        <button type="button" className={`${btn} px-2`} disabled={!future.current.length || !!busy} onClick={() => stepBack(future, past)} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} aria-label={t("ทำซ้ำ", "Redo")}><Icon name="arrow-forward-up" /></button></>}
        {!!version.current && <button type="button" className={btn} onClick={() => void openVersions()}><Icon name="history" />{t("ประวัติ", "History")}</button>}
        {canEdit && <SaveButton onSave={save} disabled={!dirty || !!busy} />}
        </div>
      </div>
      <ScrollTabs activeKey={step} onChange={(k) => setStep(k as Step)} items={[{ key: "pic", step: 1, label: t("ตัวละคร", "Character") }, { key: "marks", step: 2, label: t("จุดขยับ", "Moving points"), disabled: !doc }, { key: "play", step: 3, label: t("ท่าและคำพูด", "Poses and lines"), disabled: !doc }, { key: "use", step: 4, label: t("เอาไปใช้", "Use it"), disabled: !doc }]} />
      {(busy || err) && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${busy ? "bg-blue-50 text-blue-800" : "bg-red-50 text-red-700"}`}>{busy || err}</p>}
      <div ref={area} className="flex flex-col gap-3 lg:h-[var(--fill)] lg:flex-row" style={{ ["--fill" as string]: height ? `${height}px` : "70vh" }}>
        <div {...drop.zone("pic")} className={`relative h-[52vh] shrink-0 overflow-hidden rounded-xl border bg-gradient-to-b from-slate-50 to-slate-100 lg:h-full lg:flex-1 ${drop.over ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200"}`}>
          {!doc ? <button type="button" disabled={!canEdit || !!busy} onClick={() => fileIn.current?.click()} className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-slate-500"><Icon name="image" className="text-4xl" /><span className="text-base font-medium text-slate-700">{t("ลากภาพตัวละครมาวางที่นี่", "Drop a character picture here")}</span><span className="text-sm">{t("หรือแตะเพื่อเลือกไฟล์ PSD / PNG", "or tap to choose a PSD / PNG file")}</span></button>
            : step === "marks" && own ? <MarksStage doc={doc} tool={tool} erase={erase} brush={brush} disabled={!canEdit || !!busy} onMarks={(marks) => setDoc({ ...docRef.current!, marks })} onMask={mask} />
            : <MascotLive key={step === "marks" ? "m" : "live"} doc={doc} lang={lang} className="h-full w-full" ref={live} />}
        </div>
        <div className="space-y-3 lg:h-full lg:w-[380px] lg:overflow-y-auto lg:pr-1">{panel}</div>
      </div>
      <input ref={fileIn} type="file" hidden accept=".psd,image/vnd.adobe.photoshop,image/png,image/webp,image/jpeg" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void openFile(f); }} />
      <input ref={closedIn} type="file" hidden accept="image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void setClosed(f); }} />
      <ConfirmDialog open={leave} onClose={() => setLeave(false)} onConfirm={onBack} variant="danger" title={t("ออกโดยไม่บันทึก?", "Leave without saving?")} message={t("งานที่แก้ไว้จะหายไป", "Your changes will be lost")} cancelText={t("อยู่ต่อ", "Stay")} confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} />
      {versions && <ERPModal open onClose={() => setVersions(null)} size="sm" title={t("ประวัติการบันทึก", "Saved versions")}>{versions === "load" ? <LoadingState /> : <ul className="divide-y divide-slate-100 text-sm">{versions.map((v) => <li key={v.id} className="flex items-center gap-2 py-2"><span className="flex-1"><b>{t("ครั้งที่", "Version")} {v.n}</b> · {fmtWhen(v.at, lang)}<span className="block text-xs text-slate-500">{v.by}</span></span>{canEdit && <button type="button" className={btn} onClick={() => { setDoc({ ...v.doc, pub: docRef.current?.pub ?? null }); setVersions(null); setPsd(null); toast.info(t(`เปิดครั้งที่ ${v.n} แล้ว กดบันทึกเพื่อใช้จริง`, `Opened version ${v.n}. Press Save to keep it`)); }}>{t("กลับไปใช้", "Use this")}</button>}</li>)}</ul>}</ERPModal>}
    </div>
  );
}
