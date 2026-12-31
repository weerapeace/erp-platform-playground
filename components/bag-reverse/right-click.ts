/**
 * 🖱️ เมนูคลิกขวาของงานแกะแพทเทิร์น — ใช้ร่วมกันทั้งกระเป๋า 3 มิติและแพทเทิร์น (เปิดด้วยของกลาง components/context-menu · มือถือแตะค้าง)
 *   ชิ้น · ช่อง · อะไหล่ · เลขตะเข็บ · ที่ว่าง — ทุกคำสั่งมีปุ่มปกติในแผงด้วย และคำสั่งที่แก้แบบกดย้อนกลับได้
 */
import type { ContextMenuItem as Item } from "@/components/context-menu";
import { FINISH_KEYS, FINISH_NAME, MAX_POCKETS, POCKET_NAME, type PocketKind } from "@/lib/bag-reverse-kinds";
import { addPocket, addPocketAt, centrePocket, duplicatePocket, pocketOf, removePocket, restorePocket, setPocketHost, setPocketKind } from "@/lib/bag-reverse-pockets";
import { ADDONS, ADD_GROUP, ADD_KINDS, ADD_METAL, MAX_ADDONS, addDef, type AddGroup, type AddMetal } from "@/lib/bag-reverse-addon-kinds";
import { addHosts, addNew, addonOf, cloneAddon, cornersAddon, hostAddon, mirrorAddon, removeAddon, restoreAddon, turnTo, type AddonModel } from "@/lib/bag-reverse-addons";
import { EDIT_BASE, GROUP_NAME, GROUP_OF, MAIN, PULL_KIND, ZIP_KIND, finishOf, resetPiece, seamSig, seamSure, setFinish, toggleGroup, type EditId, type PartId, type PieceId, type ReverseState } from "@/lib/bag-reverse";
import { zipSize } from "@/lib/bag-reverse-look";
import type { Pt } from "@/lib/pattern-shape";
import type { Change } from "./panels";

/** สิ่งที่อยู่ตรงจุดที่คลิก: at = จุดบนชิ้น (ซม.) */
export type Target = { /** ซิปที่ชี้อยู่ (main / q1…) */ zip?: string; seam?: string; id?: PartId | null; at?: Pt | null };
export type MenuCtx = {
  S: ReverseState; m: AddonModel; t: (th: string, en: string) => string; canEdit: boolean; userName: string; change: Change; sel: PartId | null; seamOpen: string | null;
  pick: (id: PartId) => void; seam: (k: string) => void; clear: () => void; undoToast: (msg: string, back: () => void) => void;
  view: { grav: 0 | 1 | 2; setGrav: (g: 0 | 1 | 2) => void; ex: number; setEx: (n: number) => void; lining: boolean; setLining: () => void; turns: readonly { key: string; name: string; go: () => void }[] };
  zips: { get: (k: string) => number; set: (k: string, to: number) => void };
  undo: (() => void) | null; redo: (() => void) | null;
};
const KINDS = Object.keys(POCKET_NAME) as PocketKind[], POCKET_ICON: Record<PocketKind, string> = { zip: "minus", patch: "square", card: "stack-2", flap: "mail", mesh: "layout-grid", elastic: "droplet", pen: "table", pad: "device-laptop" };

export function menuFor(c: MenuCtx, q: Target): { title: string; items: Item[] } {
  const { S, m, t, canEdit, change } = c, full = S.pk.length >= MAX_POCKETS, seams = m.seams();
  const pocketItems = (make: (s: ReverseState, k: PocketKind) => PieceId | null): Item[] => KINDS.map((k) => ({ key: `add-${k}`, icon: POCKET_ICON[k], label: t(...POCKET_NAME[k]), onSelect: () => { let id: PieceId | null = null; change((s) => { id = make(s, k); }); if (id && c.sel !== id) c.pick(id); } }));
  const back: Item[] = canEdit ? [{ type: "divider", key: "d-undo" }, { key: "undo", icon: "arrow-back-up", label: t("ย้อนกลับ", "Undo"), hint: "Ctrl+Z", disabled: !c.undo, onSelect: () => c.undo?.() }, { key: "redo", icon: "repeat", label: t("ทำซ้ำที่ย้อนไป", "Redo"), hint: "Ctrl+Y", disabled: !c.redo, onSelect: () => c.redo?.() }] : [];
  const views: Item = { key: "view", type: "submenu", icon: "eye", label: t("มุมมอง", "View"), items: [
    ...c.view.turns.map((v): Item => ({ key: `v-${v.key}`, label: v.name, onSelect: v.go })), { type: "divider", key: "d-view" },
    ...([[0, "คงทรง", "Hold shape"], [1, "วางบนโต๊ะ", "On table"], [2, "แขวน", "Hang"]] as const).map(([g, th, en]): Item => ({ key: `g-${g}`, type: "radio", label: t(th, en), checked: c.view.grav === g, onSelect: () => c.view.setGrav(g) })), { type: "divider", key: "d-view2" },
    { key: "ex", icon: "arrows-split-2", label: c.view.ex > 0.02 ? t("ประกอบกลับ", "Put together") : t("แยกชิ้น", "Pull apart"), onSelect: () => c.view.setEx(c.view.ex > 0.02 ? 0 : 0.6) },
    ...(m.on("lin") ? [{ key: "lining", type: "check", label: t("ดูซับใน", "Show lining"), checked: c.view.lining, onSelect: c.view.setLining } as Item] : []),
  ] };

  const s = q.seam ? seams.find((x) => x.key === q.seam) : null;
  if (s) {
    const state = seamSure(S, s);
    return { title: `${t("ตะเข็บ", "Seam")} ${seams.indexOf(s) + 1} · ${t(...s.title)}`, items: [
      { key: "how", icon: "eye", label: c.seamOpen === s.key ? t("ดูทุกตะเข็บ", "Show all seams") : t("ดูวิธีเย็บ", "How to sew it"), onSelect: () => c.seam(s.key) },
      ...(canEdit ? [
        state === "ok" ? { key: "unok", icon: "circle-x", label: t("ยกเลิกการยืนยัน", "Undo confirmation"), onSelect: () => change((x) => { delete x.ok[s.key]; }) } as Item
          : { key: "ok", icon: "circle-check", label: t("ยืนยันว่าเย็บแบบนี้", "Confirm this seam"), onSelect: () => change((x) => { const note = x.ok[s.key]?.note; x.ok[s.key] = { by: c.userName, at: new Date().toISOString(), sig: seamSig(s), ...(note ? { note } : {}) }; }) } as Item,
        ...(S.cut[s.key] != null ? [{ key: "cut", icon: "refresh", label: t("ใช้ค่าเผื่อที่แนะนำ", "Use suggested allowance"), onSelect: () => change((x) => { delete x.cut[s.key]; }) } as Item] : []),
      ] : []), views, ...back] };
  }

  const id = q.id ?? null;
  if (q.zip) {
    const z = q.zip, now = c.zips.get(z), pocket = id && id !== "TR" ? id : null;
    return { title: pocket ? `${t("ซิป", "Zip")} ${t(...m.name(pocket))}` : t("ซิป", "Zip"), items: [
      { key: "z-open", icon: "chevron-right", label: t("รูดเปิดสุด", "Open fully"), disabled: now > 0.99, onSelect: () => c.zips.set(z, 1) }, { key: "z-shut", icon: "chevron-left", label: t("รูดปิดสุด", "Close fully"), disabled: now < 0.01, onSelect: () => c.zips.set(z, 0) },
      ...(canEdit ? [
        { key: "z-pull", type: "submenu", icon: "arrows-exchange", label: t("เปลี่ยนตัวดึง", "Change the pull"), items: [...[...new Set(["bar", "ring", "tab", "ltab", "tassel", "ball", "cord", S.hw.pull])].map((k): Item => ({ key: `zp-${k}`, type: "radio", label: t(...PULL_KIND[k]), checked: S.hw.pull === k, onSelect: () => { if (S.hw.pull !== k) change((y) => { y.hw.pull = k; }); } })), { type: "divider", key: "zp-d" }, { key: "zp-all", icon: "layout-grid", label: t("ดูหางซิปทั้งหมด", "See every pull"), onSelect: () => { if (c.sel !== "TR") c.pick("TR"); } }] } as Item,
        { key: "z-kind", type: "submenu", icon: "arrows-exchange", label: t("เปลี่ยนชนิดซิป", "Change the zip type"), items: Object.entries(ZIP_KIND).map(([k, n]): Item => ({ key: `zk-${k}`, type: "radio", label: t(...n), checked: S.hw.zip === k, onSelect: () => { if (S.hw.zip !== k) change((y) => { y.hw.zip = k; y.hz.zipS = zipSize(k, y.hz.zipS); }); } })) } as Item,
      ] : []),
      { key: "hw", icon: "tool", label: t("เลือกอะไหล่และขนาด", "Choose hardware and sizes"), onSelect: () => { if (c.sel !== "TR") c.pick("TR"); } },
      ...(pocket ? [{ key: "edit", icon: "pencil", label: t("แก้ช่องนี้", "Edit this pocket"), disabled: c.sel === pocket, onSelect: () => c.pick(pocket) } as Item] : []), views, ...back] };
  }
  if (id === "TR") return { title: t("อะไหล่", "Hardware"), items: [{ key: "hw", icon: "tool", label: t("เลือกอะไหล่และขนาด", "Choose hardware and sizes"), onSelect: () => { if (c.sel !== "TR") c.pick("TR"); } }, views, ...back] };
  const ad = addonOf(S, id);
  if (ad && id) {
    const k = ad.k, d = addDef(ad.kind), crowded = S.ad.length >= MAX_ADDONS, set = (f: (x: NonNullable<typeof ad>) => void) => change((y) => { const x = addonOf(y, id); if (x) f(x); }), made = (f: (y: ReverseState) => PartId | null) => { let n: PartId | null = null; change((y) => { n = f(y); }); if (n) c.pick(n); };
    return { title: t(...m.name(id)), items: [
      { key: "edit", icon: "pencil", label: canEdit ? t("ปรับขนาด หมุน ดัด", "Size, turn, bend") : t("ดูอะไหล่นี้", "View this part"), disabled: c.sel === id, onSelect: () => c.pick(id) },
      ...(canEdit ? [
        ...(d.metal !== false ? [{ key: "fin", type: "submenu", icon: "palette", label: t("สีโลหะ", "Metal"), items: (Object.keys(ADD_METAL) as AddMetal[]).map((f): Item => ({ key: `f-${f}`, type: "radio", label: t(...ADD_METAL[f].name), checked: ad.fin === f, onSelect: () => set((x) => { x.fin = f; }) })) } as Item] : []),
        { key: "turn", icon: "refresh", label: t("หมุน 90°", "Turn 90°"), onSelect: () => set((x) => { x.rot = turnTo(x.rot + 90); }) } as Item,
        { key: "host", type: "submenu", icon: "arrows-move", label: t("ย้ายไปอยู่บน", "Move onto"), items: addHosts(m).map((h): Item => ({ key: `h-${h}`, type: "radio", label: t(...m.name(h)), checked: ad.on === h, onSelect: () => { if (ad.on !== h) change((y) => hostAddon(y, k, h)); } })) } as Item,
        { key: "dup", icon: "copy", label: t("ทำซ้ำ", "Duplicate"), disabled: crowded, onSelect: () => made((y) => cloneAddon(y, k, { x: ad.x > 0.35 ? ad.x - 0.1 : ad.x + 0.1 })) } as Item,
        { key: "mir", icon: "arrows-exchange", label: t("ใส่อีกข้างให้เท่ากัน", "Match on the other side"), disabled: crowded, onSelect: () => made((y) => mirrorAddon(y, k)) } as Item,
        { key: "four", icon: "layout-grid", label: t("ใส่ให้ครบ 4 มุม", "Fill all 4 corners"), disabled: crowded, onSelect: () => change((y) => { cornersAddon(y, k); }) } as Item,
        { key: "del", icon: "trash", danger: true, label: t("เอาตัวนี้ออก", "Remove this part"), onSelect: () => { const old = { ...ad }; c.clear(); change((y) => removeAddon(y, k)); c.undoToast(t("เอาอะไหล่ออกแล้ว", "Part removed"), () => change((y) => restoreAddon(y, old))); } } as Item,
      ] : []), { type: "divider", key: "d-more" }, views, ...back] };
  }
  if (id && m.shown(id)) {
    const pid = id as PieceId, mine = seams.filter((x) => x.edges[pid] || x.ids.includes(id)), p = pocketOf(S, id), items: Item[] = [];
    items.push({ key: "edit", icon: "pencil", label: canEdit ? t("แก้ชิ้นนี้", "Edit this piece") : t("ดูชิ้นนี้", "View this piece"), disabled: c.sel === id, onSelect: () => c.pick(id) });
    if (mine.length) items.push({ key: "sew", type: "submenu", icon: "scissors", label: t("วิธีเย็บของชิ้นนี้", "How this piece is sewn"), items: mine.map((x): Item => ({ key: `s-${x.key}`, label: `${seams.indexOf(x) + 1}. ${t(...x.title)}`, onSelect: () => { if (c.seamOpen !== x.key) c.seam(x.key); } })) });
    if (canEdit && p) {
      const k = p.k;
      items.push(
        { key: "kind", type: "submenu", icon: "arrows-exchange", label: t("เปลี่ยนชนิดช่อง", "Change pocket type"), items: KINDS.map((x): Item => ({ key: `k-${x}`, type: "radio", label: t(...POCKET_NAME[x]), checked: p.kind === x, onSelect: () => { if (p.kind !== x) change((y) => setPocketKind(y, k, x)); } })) },
        { key: "host", type: "submenu", icon: "arrows-move", label: t("ย้ายไปอยู่บน", "Move onto"), items: m.hosts.filter((h) => m.shown(h)).map((h): Item => ({ key: `h-${h}`, type: "radio", label: t(...m.name(h)), checked: p.on === h, onSelect: () => { if (p.on !== h) change((y) => setPocketHost(y, k, h)); } })) },
        { key: "mid", icon: "ve-align-hcenter", label: t("จัดกึ่งกลาง", "Centre it"), onSelect: () => change((y) => centrePocket(y, k)) },
        { key: "dup", icon: "copy", label: t("ทำซ้ำช่องนี้", "Duplicate pocket"), disabled: full, onSelect: () => { let n: PieceId | null = null; change((y) => { n = duplicatePocket(y, k); }); if (n) c.pick(n); } },
        { key: "del", icon: "trash", danger: true, label: t("เอาช่องนี้ออก", "Remove this pocket"), onSelect: () => { const old = { ...p }, was = S; c.clear(); change((y) => removePocket(y, k)); c.undoToast(t("เอาช่องออกแล้ว", "Pocket removed"), () => change((y) => restorePocket(y, old, was))); } },
      );
    } else if (canEdit) {
      const at = q.at, ed = m.isEdit(id) ? (id as EditId) : null, grp = GROUP_OF[id] && m.groups.includes(GROUP_OF[id]!) ? GROUP_OF[id]! : null, lab = id === "F" ? m.handles("TR").find((h) => h.k === "lxy") : undefined;
      if (at && m.hosts.includes(pid)) items.push({ key: "add", type: "submenu", icon: "plus", label: full ? t(`ช่องครบ ${MAX_POCKETS} แล้ว`, `All ${MAX_POCKETS} pockets used`) : t("เพิ่มช่องตรงนี้", "Add a pocket here"), disabled: full, items: pocketItems((y, k) => addPocketAt(y, m, k, pid, at)) });
      if (at && addHosts(m).includes(pid)) { const crowded = S.ad.length >= MAX_ADDONS; items.push({ key: "hwadd", type: "submenu", icon: "tool", label: crowded ? t(`อะไหล่ครบ ${MAX_ADDONS} ตัวแล้ว`, `All ${MAX_ADDONS} parts used`) : t("วางอะไหล่ตรงนี้", "Place hardware here"), disabled: crowded, items: (Object.keys(ADD_GROUP) as AddGroup[]).flatMap((g, i): Item[] => [...(i ? [{ type: "divider", key: `dg-${g}` } as Item] : []), { type: "section", key: `sg-${g}`, label: t(...ADD_GROUP[g]) } as Item, ...ADD_KINDS.filter((x) => x !== "model" && addDef(x).group === g).slice(0, 5).map((x): Item => ({ key: `ad-${x}`, label: t(...ADDONS[x].name), onSelect: () => { let n: PartId | null = null; change((y) => { n = addNew(y, m, x, pid, at); }); if (n) c.pick(n); } }))]) }); }
      if (at && lab) items.push({ key: "label", icon: "tag", label: t("ย้ายป้ายมาตรงนี้", "Move the label here"), onSelect: () => change((y) => m.move("TR", "lxy", at[0] - lab.p[0], at[1] - lab.p[1], JSON.parse(JSON.stringify(y)) as ReverseState)) });
      if (ed) { const e = m.eff(ed); items.push({ key: "reset", icon: "refresh", label: t("คืนค่าที่ดัดไว้", "Reset reshaping"), disabled: Object.keys(EDIT_BASE[MAIN[ed] ?? ed]).every((k) => e[k] === EDIT_BASE[ed][k]), onSelect: () => change((y) => resetPiece(y, ed)) }); }
      if (grp) items.push({ key: "off", icon: "trash", danger: true, label: t(`เอา${GROUP_NAME[grp][0]}ออก`, `Remove ${GROUP_NAME[grp][1].toLowerCase()}`), onSelect: () => { c.clear(); change((y) => toggleGroup(y, grp)); c.undoToast(t(`เอา${GROUP_NAME[grp][0]}ออกแล้ว`, `${GROUP_NAME[grp][1]} removed`), () => change((y) => { if (y.off[grp]) toggleGroup(y, grp); })); } });
    }
    return { title: t(...m.name(id)), items: [...items, { type: "divider", key: "d-more" }, views, ...back] };
  }

  const f = finishOf(S), gone = m.groups.filter((g) => !m.on(g));
  return { title: t("ทั้งใบ", "Whole bag"), items: [views,
    ...(canEdit ? [
      { key: "add", type: "submenu", icon: "plus", label: full ? t(`ช่องครบ ${MAX_POCKETS} แล้ว`, `All ${MAX_POCKETS} pockets used`) : t("เพิ่มช่อง", "Add a pocket"), disabled: full, items: pocketItems(addPocket) } as Item,
      { key: "finish", type: "submenu", icon: "scissors", label: t("เก็บขอบ", "Edge finish"), items: FINISH_KEYS.map((k): Item => ({ key: `f-${k}`, type: "radio", label: t(...FINISH_NAME[k].name), checked: f === k, onSelect: () => { if (k !== f) change((y) => setFinish(y, k)); } })) } as Item,
      ...(gone.length ? [{ key: "bring", type: "submenu", icon: "package", label: t("เอาชิ้นกลับมา", "Bring a piece back"), items: gone.map((g): Item => ({ key: `b-${g}`, label: t(...GROUP_NAME[g]), onSelect: () => change((y) => { if (y.off[g]) toggleGroup(y, g); }) })) } as Item] : []),
    ] : []),
    ...(c.sel || c.seamOpen ? [{ key: "all", icon: "layout-grid", label: t("ดูทุกชิ้น", "Show all pieces"), onSelect: c.clear } as Item] : []), ...back] };
}
