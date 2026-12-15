"use client";
/**
 * 🎯 หน้าตา "ความคืบหน้าสู่เป้าวันนี้" 9 แบบ (ของกลาง · เจ้าของเลือก 2026-12-15) — ใช้ในกล่องเป้าทุกชนิดบนจอทีวี
 *   กล่องยอดผลิตเดิม · กล่องโพสต์วันนี้ · กล่องงานวันนี้ (สถานะจาก lib/tv-dashboard goalStateX · ตั้งค่า lib/tv-goal)
 *   วาดที่ /tv และหน้าจัดจอ /admin/tv/editor ด้วยตัวเดียวกัน → ตัวอย่างตรงกับทีวีทุกพิกเซล
 *   แบบ: วงแหวน+รายการ · รายการ+แถบ · ช่องเช็ก · มาตรวัด · แบตเตอรี่ · วิ่งเข้าเส้นชัย · ดาว · แก้วน้ำ · ตัวเลขใหญ่+แพลตฟอร์ม
 *   ⚠️ ทีวี Android 9 WebView: ไม่ใช้ flex gap · ขยับด้วย transform/opacity/stroke-dashoffset เท่านั้น · ไม่มี filter หนัก ๆ
 *   ช่อง/ดาวทีละรายการ: เป้าเกิน TV_GOAL_TILE_CAP (12) → เปลี่ยนเป็นแบบรายการ+แถบ / ดาวใหญ่ดวงเดียว อัตโนมัติ
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { TvPal } from "@/lib/tv-theme-pal";
import type { TvWidget } from "@/lib/tv-dashboard";
import { cheerText, platformColor, platformLabel, TV_GOAL_KINDS, TV_GOAL_TILE_CAP, type TvGoalItem, type TvGoalLook, type TvGoalStateX } from "@/lib/tv-goal";

const MONO = "'Roboto Mono', 'DejaVu Sans Mono', 'Droid Sans Mono', ui-monospace, monospace";
const FILL: CSSProperties = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };
const fmtN = (n: number) => n.toLocaleString("th-TH");

export type GoalLookProps = {
  look: TvGoalLook; w: TvWidget; g: TvGoalStateX; k: number; alert: boolean; P: TvPal; motion: boolean;
  /** พื้นที่ใต้หัวกล่อง (px ที่ขนาดจอจริง 1920×1080) */
  boxW: number; boxH: number;
};
type Cx = { fill: string; track: string; ok: string; text: string; sub: string; mono?: string; k: number; motion: boolean };

/** หลังวาดครั้งแรกค่อยขยับไปค่าจริง (ทำให้ transition ทำงาน) · ปิดแอนิเมชัน = ค่าจริงทันที */
function useArrive(motion: boolean): boolean {
  const [on, setOn] = useState(!motion);
  useEffect(() => {
    if (!motion) { setOn(true); return; }
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, [motion]);
  return on;
}

export function GoalLookStyles() {
  return <style>{`
@keyframes tvgBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes tvgPop{0%{transform:scale(.6);opacity:0}100%{transform:scale(1);opacity:1}}
`}</style>;
}

export function GoalLookBody(p: GoalLookProps) {
  const { g, w, k, alert, P, motion } = p;
  const t = useT();
  const en = t("th", "en") === "en";
  const c: Cx = {
    fill: alert ? "#ffffff" : w.gx?.fill ?? (g.done ? P.ok : P.bar),
    track: alert ? "rgba(255,255,255,0.25)" : w.gx?.track ?? P.thumbBg,
    ok: alert ? "#ffffff" : P.ok, text: alert ? "#ffffff" : w.fg ?? P.text, sub: alert ? "#fee2e2" : P.sub,
    mono: P.mono ? MONO : undefined, k, motion,
  };
  if (g.noTarget) return <NoTarget g={g} w={w} c={c} en={en} />;
  const frac = g.target > 0 ? Math.min(1, Math.max(0, (g.value ?? 0) / g.target)) : 0;
  const foot = <Foot g={g} w={w} c={c} en={en} />;
  const gMax = p.look !== "big_platform" && g.groups.length && p.boxH >= 300 ? Math.min(g.groups.length, p.boxH >= 480 ? 4 : 2) : 0;
  const groups = gMax ? <GroupBars g={g} c={c} max={gMax} /> : null;
  // พื้นที่ของหน้าตาหลัก = กล่อง − บรรทัดกำลังใจ − แท่งย่อย (ไม่งั้นวง/แก้ว/มาตรวัดล้นโดนตัด)
  const hasFoot = !w.gx?.noCheer || (g.streak ?? 0) > 0 || g.behind;
  const footH = hasFoot ? Math.round(42 * k) : 0;
  const groupH = gMax ? gMax * (Math.round(20 * k) + 12) + 6 : 0;
  const q: GoalLookProps = { ...p, boxH: Math.max(60, p.boxH - footH - groupH) };
  let look = p.look;
  if ((look === "tiles" || look === "stars") && (g.target > TV_GOAL_TILE_CAP)) look = look === "tiles" ? "list_bar" : "stars";
  const body = (() => {
    switch (look) {
      case "ring_list": return <RingList {...q} c={c} frac={frac} en={en} />;
      case "list_bar": return <ListBar {...q} c={c} frac={frac} en={en} />;
      case "tiles": return <Tiles {...q} c={c} en={en} />;
      case "gauge": return <Gauge {...q} c={c} frac={frac} />;
      case "battery": return <Battery {...q} c={c} frac={frac} />;
      case "runner": return <Runner {...q} c={c} frac={frac} />;
      case "stars": return <Stars {...q} c={c} frac={frac} />;
      case "glass": return <Glass {...q} c={c} frac={frac} />;
      case "big_platform": return <BigPlatform {...q} c={c} frac={frac} />;
    }
  })();
  return (
    <div className="flex h-full flex-col">
      <GoalLookStyles />
      <div className="relative min-h-0 flex-1">{body}</div>
      {groups}
      {foot}
    </div>
  );
}

// ── ส่วนร่วม ──

function Num({ g, c, size, center }: { g: TvGoalStateX; c: Cx; size: number; center?: boolean }) {
  return (
    <div className="flex items-baseline tabular-nums" style={{ justifyContent: center ? "center" : undefined, fontFamily: c.mono, whiteSpace: "nowrap" }}>
      <span style={{ fontSize: size, fontWeight: 700, lineHeight: 1, color: g.done ? c.ok : c.text }}>{g.value == null ? "–" : fmtN(g.value)}</span>
      <span style={{ fontSize: Math.max(18, size * 0.4), marginLeft: 10, color: c.sub }}>/ {fmtN(g.target)} {g.unit}</span>
    </div>
  );
}

function Foot({ g, w, c, en }: { g: TvGoalStateX; w: TvWidget; c: Cx; en: boolean }) {
  const t = useT();
  const cheer = w.gx?.noCheer ? null : cheerText(w.gx?.cheer, g.pct, en);
  const streak = g.streak != null && g.streak > 0 ? t(`ครบเป้า ${g.streak} วันติด`, `${g.streak}-day streak`) : null;
  if (!cheer && !streak && !g.behind) return null;
  const fs = Math.round(24 * c.k);
  return (
    <div className="flex shrink-0 items-center" style={{ fontSize: fs, marginTop: Math.round(6 * c.k), color: c.sub, whiteSpace: "nowrap", overflow: "hidden" }}>
      {cheer && <span className="truncate" style={{ fontWeight: 600, color: g.done ? c.ok : c.text }}>{cheer}</span>}
      {g.behind && <span style={{ marginLeft: 14, fontWeight: 700, color: "#fff" }}>{t("ช้ากว่าแผน", "Behind plan")}</span>}
      {streak && (
        <span className="flex shrink-0 items-center" style={{ marginLeft: "auto", paddingLeft: 14, fontWeight: 700, color: "#f59e0b" }}>
          <Icon value="i:flame" size={fs + 2} /><span style={{ marginLeft: 4 }}>{streak}</span>
        </span>
      )}
    </div>
  );
}

function NoTarget({ g, w, c, en }: { g: TvGoalStateX; w: TvWidget; c: Cx; en: boolean }) {
  const t = useT();
  const kind = w.gx?.kind;
  const doneN = g.items?.filter((i) => i.done).length ?? 0;
  return (
    <div className="flex h-full flex-col items-center justify-center text-center" style={{ color: c.sub }}>
      <Icon value="i:target" size={Math.round(48 * c.k)} />
      <div style={{ fontSize: Math.round(28 * c.k), fontWeight: 600, color: c.text, marginTop: 8 }}>{t("ยังไม่มีเป้าวันนี้", "No goal set for today")}</div>
      <div style={{ fontSize: Math.round(22 * c.k), marginTop: 6, maxWidth: "90%" }}>
        {kind === "posts"
          ? t("ตั้งเป้าที่หน้าจัดจอ หรือวางแผนโพสต์ในหน้าแผนคอนเทนต์", "Set a goal in the TV editor, or plan posts on the content plan page")
          : t("ตั้งเป้าที่หน้าจัดจอ (คลิกกล่องนี้)", "Set a goal in the TV editor (click this box)")}
      </div>
      {doneN > 0 && kind && <div style={{ fontSize: Math.round(26 * c.k), marginTop: 10, fontWeight: 700, color: c.ok }}>{t(`ทำแล้ว ${doneN} ${TV_GOAL_KINDS[kind].unitTh}`, `${doneN} ${TV_GOAL_KINDS[kind].unitEn} done`)}</div>}
    </div>
  );
}

function PlatChip({ p, k }: { p: string | null | undefined; k: number }) {
  if (!p) return null;
  return <span className="shrink-0" style={{ fontSize: Math.round(18 * k), fontWeight: 700, color: "#fff", background: platformColor(p), borderRadius: 6, padding: "1px 7px", marginLeft: 8 }}>{platformLabel(p)}</span>;
}

/** รายการเช็ก (ทำแล้ว = ติ๊ก + ขีดฆ่า) · พอดีความสูง เกิน = "+N รายการ" */
function CheckList({ items, c, h, en, emptyText }: { items: TvGoalItem[]; c: Cx; h: number; en: boolean; emptyText: string }) {
  const t = useT();
  const rowH = Math.round(42 * c.k), fs = Math.round(24 * c.k);
  if (!items.length) return <div style={{ fontSize: fs, color: c.sub, paddingTop: 6 }}>{emptyText}</div>;
  const fit = Math.max(1, Math.floor(h / rowH));
  const shown = items.length > fit ? items.slice(0, fit - 1) : items;
  const more = items.length - shown.length;
  return (
    <div>
      {shown.map((i) => (
        <div key={i.id} className="flex items-center" style={{ height: rowH, fontSize: fs, color: i.done ? c.sub : c.text }}>
          <span className="flex shrink-0 items-center justify-center" style={{ width: fs + 6, height: fs + 6, borderRadius: 999, marginRight: 10, background: i.done ? c.ok : "transparent", boxShadow: i.done ? undefined : `inset 0 0 0 3px ${c.sub}`, color: "#fff" }}>
            {i.done && <Icon value="i:check" size={fs - 4} />}
          </span>
          <span className="min-w-0 truncate" style={{ textDecoration: i.done ? "line-through" : undefined }}>{i.t}</span>
          <PlatChip p={i.p} k={c.k} />
          {i.at && <span className="shrink-0 tabular-nums" style={{ marginLeft: "auto", paddingLeft: 10, color: c.sub, fontSize: fs - 4 }}>{i.at}</span>}
        </div>
      ))}
      {more > 0 && <div style={{ fontSize: fs - 4, color: c.sub }}>{t(`+ อีก ${more} รายการ`, `+ ${more} more`)}</div>}
    </div>
  );
}

function Bar({ frac, c, h, pace }: { frac: number; c: Cx; h: number; pace?: number | null }) {
  const on = useArrive(c.motion);
  return (
    <div className="relative" style={{ height: h }}>
      <div className="h-full overflow-hidden" style={{ borderRadius: 999, background: c.track }}>
        <div className="h-full" style={{ borderRadius: 999, background: c.fill, transformOrigin: "left", transform: `scaleX(${on ? frac : 0})`, transition: c.motion ? "transform 1.4s ease-out" : undefined }} />
      </div>
      {pace != null && <div style={{ position: "absolute", top: -5, bottom: -5, left: `${pace * 100}%`, width: 4, marginLeft: -2, borderRadius: 2, background: c.text, opacity: 0.8 }} />}
    </div>
  );
}

/** แท่งย่อยแยกแบรนด์/แพลตฟอร์ม */
function GroupBars({ g, c, max }: { g: TvGoalStateX; c: Cx; max: number }) {
  const fs = Math.round(20 * c.k);
  const top = Math.max(1, ...g.groups.map((x) => x.total));
  return (
    <div className="shrink-0" style={{ marginTop: 6 }}>
      {g.groups.slice(0, max).map((x) => (
        <div key={x.key} className="flex items-center" style={{ fontSize: fs, height: fs + 12, color: c.text }}>
          <span className="shrink-0 truncate" style={{ width: Math.round(110 * c.k), fontWeight: 600, color: x.color ?? c.text }}>{x.label}</span>
          <div className="min-w-0 flex-1" style={{ marginRight: 10 }}><Bar frac={x.total ? x.done / top : 0} c={{ ...c, fill: x.color ?? c.fill }} h={Math.round(10 * c.k)} /></div>
          <span className="shrink-0 tabular-nums" style={{ color: c.sub }}>{x.done}/{x.total}</span>
        </div>
      ))}
    </div>
  );
}

function emptyListText(w: TvWidget, t: (a: string, b: string) => string) {
  return w.gx?.kind === "posts" ? t("วันนี้ยังไม่มีโพสต์ในแผน", "No posts planned today") : t("วันนี้ยังไม่มีงานครบกำหนด", "No tasks due today");
}

// ── 1 วงแหวน + รายการ ──
function RingList({ g, w, c, frac, boxW, boxH, en }: GoalLookProps & { c: Cx; frac: number; en: boolean }) {
  const t = useT();
  const on = useArrive(c.motion);
  const hasList = !!g.items && boxW >= 520 && boxH >= 120;
  const d = Math.max(90, Math.min(boxH - 10, hasList ? boxW * 0.4 : boxW * 0.45, 420));
  const sw = Math.max(10, Math.round(d * 0.1)), r = (d - sw) / 2, C = 2 * Math.PI * r;
  return (
    <div className="flex h-full items-center">
      <div className="relative shrink-0" style={{ width: d, height: d }}>
        <svg width={d} height={d} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke={c.track} strokeWidth={sw} />
          <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke={c.fill} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${C} ${C}`}
            style={{ strokeDashoffset: C * (1 - (on ? frac : 0)), transition: c.motion ? "stroke-dashoffset 1.4s ease-out" : undefined }} />
        </svg>
        <div className="flex flex-col items-center justify-center tabular-nums" style={{ ...FILL, fontFamily: c.mono, color: g.done ? c.ok : c.text }}>
          <span style={{ fontSize: Math.round(d * 0.26), fontWeight: 700, lineHeight: 1 }}>{g.value == null ? "–" : fmtN(g.value)}</span>
          <span style={{ fontSize: Math.round(d * 0.1), color: c.sub, marginTop: 4 }}>/ {fmtN(g.target)} {g.unit}</span>
        </div>
      </div>
      <div className="h-full min-w-0 flex-1" style={{ marginLeft: Math.round(24 * c.k), paddingTop: 4, overflow: "hidden" }}>
        {hasList ? <CheckList items={g.items!} c={c} h={boxH - 8} en={en} emptyText={emptyListText(w, t)} /> : (
          <div className="flex h-full flex-col justify-center">
            <div className="tabular-nums" style={{ fontSize: Math.round(Math.min(110, boxH * 0.35) * c.k), fontWeight: 700, color: g.done ? c.ok : c.text, fontFamily: c.mono }}>{g.pct}%</div>
            {g.shouldBe != null && !g.done && g.pace != null && <div style={{ fontSize: Math.round(24 * c.k), color: c.sub }}>{t(`ควรถึง ${fmtN(g.shouldBe)} ตอนนี้`, `Should be ${fmtN(g.shouldBe)} by now`)}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

// ── 2 รายการ + แถบ ──
function ListBar({ g, w, c, frac, boxH, en }: GoalLookProps & { c: Cx; frac: number; en: boolean }) {
  const t = useT();
  const num = Math.round(Math.min(96, boxH * 0.3) * c.k);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline">
        <Num g={g} c={c} size={num} />
        <span className="tabular-nums" style={{ marginLeft: "auto", fontSize: Math.round(num * 0.45), fontWeight: 700, color: g.done ? c.ok : c.text }}>{g.pct}%</span>
      </div>
      <div style={{ marginTop: Math.round(10 * c.k), marginBottom: Math.round(8 * c.k) }}><Bar frac={frac} c={c} h={Math.round(20 * c.k)} pace={g.done ? null : g.pace} /></div>
      {g.items && <div className="min-h-0 flex-1 overflow-hidden"><CheckList items={g.items} c={c} h={boxH - num - Math.round(30 * c.k)} en={en} emptyText={emptyListText(w, t)} /></div>}
    </div>
  );
}

/** ช่องตาราง n ช่องให้ใหญ่สุดในกรอบ */
function gridFit(n: number, W: number, H: number): { cols: number; size: number } {
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const size = Math.min(W / cols, H / rows);
    if (size > best.size) best = { cols, size };
  }
  return best;
}

// ── 3 ช่องเช็กทีละรายการ ──
function Tiles({ g, c, boxW, boxH }: GoalLookProps & { c: Cx; en: boolean }) {
  const n = Math.max(1, g.target);
  const items = g.items ? [...g.items.filter((i) => i.done), ...g.items.filter((i) => !i.done)] : null;
  const headH = Math.round(50 * c.k);
  const { cols, size } = gridFit(n, boxW, boxH - headH - 40);
  const tile = Math.floor(size) - 10, fs = Math.max(14, Math.round(tile * 0.2));
  const v = g.value ?? 0;
  return (
    <div className="flex h-full flex-col">
      <div style={{ height: headH }}><Num g={g} c={c} size={Math.round(40 * c.k)} /></div>
      <div className="flex flex-wrap content-center justify-center" style={{ flex: 1, width: cols * (tile + 10), margin: "0 auto" }}>
        {Array.from({ length: n }, (_, i) => {
          const it = items?.[i];
          const done = it ? it.done : i < v;
          return (
            <div key={i} className="flex flex-col items-center justify-center overflow-hidden" style={{
              width: tile, height: tile, margin: 5, borderRadius: Math.round(tile * 0.16), background: done ? c.ok : "transparent",
              boxShadow: done ? undefined : `inset 0 0 0 3px ${c.sub}`, color: done ? "#fff" : c.sub,
              animation: c.motion && done ? `tvgPop .5s ease-out ${i * 0.08}s both` : undefined,
            }}>
              {done ? <Icon value="i:check" size={Math.round(tile * 0.4)} /> : <span style={{ fontSize: fs * 1.4, fontWeight: 700, opacity: 0.6 }}>{i + 1}</span>}
              {it?.p && <span style={{ fontSize: fs, fontWeight: 700, marginTop: 2 }}>{platformLabel(it.p)}</span>}
              {!it?.p && it?.at && <span className="tabular-nums" style={{ fontSize: fs, marginTop: 2 }}>{it.at}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── 4 มาตรวัดครึ่งวงกลม ──
function Gauge({ g, c, frac, boxW, boxH }: GoalLookProps & { c: Cx; frac: number }) {
  const on = useArrive(c.motion);
  const d = Math.max(120, Math.min(boxW * 0.9, (boxH - Math.round(60 * c.k)) * 2 - 30, 640));
  const sw = Math.max(14, Math.round(d * 0.09)), r = (d - sw) / 2, L = Math.PI * r, h = d / 2 + sw / 2;
  const arc = `M ${sw / 2} ${d / 2} A ${r} ${r} 0 0 1 ${d - sw / 2} ${d / 2}`;
  const f = on ? frac : 0;
  const needle = r * 0.82;
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <div className="relative" style={{ width: d, height: h }}>
        <svg width={d} height={h}>
          <path d={arc} fill="none" stroke={c.track} strokeWidth={sw} strokeLinecap="round" />
          <path d={arc} fill="none" stroke={c.fill} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${L} ${L}`}
            style={{ strokeDashoffset: L * (1 - f), transition: c.motion ? "stroke-dashoffset 1.4s ease-out" : undefined }} />
        </svg>
        <div style={{ position: "absolute", left: d / 2 - needle, top: d / 2 - 3, width: needle * 2, height: 6, transform: `rotate(${f * 180}deg)`, transition: c.motion ? "transform 1.4s ease-out" : undefined }}>
          <div style={{ width: needle, height: 6, borderRadius: 3, background: c.text }} />
        </div>
        <div style={{ position: "absolute", left: d / 2 - 14, top: d / 2 - 14, width: 28, height: 28, borderRadius: 999, background: c.text }} />
      </div>
      <div style={{ marginTop: 6 }}><Num g={g} c={c} size={Math.round(Math.min(64, d * 0.12) * c.k)} center /></div>
    </div>
  );
}

// ── 5 แบตเตอรี่ ──
function Battery({ g, c, frac, boxW, boxH }: GoalLookProps & { c: Cx; frac: number }) {
  const on = useArrive(c.motion);
  const segs = Math.max(1, Math.min(10, g.target || 1));
  const full = g.done ? segs : Math.floor(frac * segs + 1e-9);
  const bw = Math.min(boxW * 0.62, 640), bh = Math.min(boxH - 30, bw * 0.42, 260);
  const col = g.done ? c.ok : frac < 0.3 ? "#f59e0b" : c.fill;
  const segW = (bw - 24 - (segs - 1) * 6) / segs;
  return (
    <div className="flex h-full items-center justify-center">
      <div className="relative flex shrink-0 items-center" style={{ width: bw, height: bh, borderRadius: 16, boxShadow: `inset 0 0 0 6px ${c.sub}`, padding: 12 }}>
        {Array.from({ length: segs }, (_, i) => (
          <div key={i} style={{ width: segW, height: "100%", marginLeft: i ? 6 : 0, borderRadius: 6, background: i < full ? col : c.track, opacity: on || i >= full ? 1 : 0, transition: c.motion ? `opacity .3s ease-out ${i * 0.12}s` : undefined }} />
        ))}
        <div style={{ position: "absolute", right: -18, top: bh * 0.3, width: 14, height: bh * 0.4, borderRadius: "0 6px 6px 0", background: c.sub }} />
      </div>
      <div style={{ marginLeft: Math.round(36 * c.k) }}>
        <div className="tabular-nums" style={{ fontSize: Math.round(Math.min(96, bh * 0.5) * c.k), fontWeight: 700, lineHeight: 1, color: col, fontFamily: c.mono }}>{g.pct}%</div>
        <div style={{ marginTop: 8 }}><Num g={g} c={c} size={Math.round(36 * c.k)} /></div>
      </div>
    </div>
  );
}

// ── 6 วิ่งเข้าเส้นชัย ──
function Runner({ g, c, frac, boxW, boxH }: GoalLookProps & { c: Cx; frac: number }) {
  const on = useArrive(c.motion);
  const icon = Math.round(Math.min(90, boxH * 0.32) * c.k);
  const trackW = boxW - icon - 20;
  const f = on ? frac : 0;
  return (
    <div className="flex h-full flex-col justify-center">
      <Num g={g} c={c} size={Math.round(Math.min(72, boxH * 0.22) * c.k)} />
      <div className="relative" style={{ height: icon + 24, marginTop: 8 }}>
        <div style={{ position: "absolute", left: 0, top: icon + 6, width: trackW, height: Math.round(12 * c.k), borderRadius: 999, background: c.track, overflow: "hidden" }}>
          <div style={{ height: "100%", borderRadius: 999, background: c.fill, transformOrigin: "left", transform: `scaleX(${f})`, transition: c.motion ? "transform 1.6s ease-out" : undefined }} />
        </div>
        <div style={{ position: "absolute", left: trackW, top: 0, color: g.done ? c.ok : c.sub }}><Icon value="i:flag" size={icon} /></div>
        <div style={{ position: "absolute", left: 0, top: 0, transform: `translateX(${f * (trackW - icon)}px)`, transition: c.motion ? "transform 1.6s ease-out" : undefined }}>
          <div style={{ color: g.done ? c.ok : c.fill, animation: c.motion && !g.done ? "tvgBob .7s ease-in-out infinite" : undefined }}>
            <Icon value={g.done ? "i:trophy" : "i:run"} size={icon} />
          </div>
        </div>
      </div>
    </div>
  );
}

function StarSvg({ size, fill, stroke }: { size: number; fill: string; stroke: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill={fill} stroke={stroke} strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

// ── 7 ดาวสะสม ──
function Stars({ g, c, frac, boxW, boxH }: GoalLookProps & { c: Cx; frac: number }) {
  const gold = g.done ? c.ok : "#f59e0b";
  const headH = Math.round(50 * c.k);
  if (g.target > TV_GOAL_TILE_CAP) {
    // เป้าเยอะ = ดาวใหญ่ดวงเดียว เติมตาม %
    const s = Math.min(boxH - headH - 20, boxW * 0.4, 300);
    return (
      <div className="flex h-full items-center justify-center">
        <div className="relative" style={{ width: s, height: s }}>
          <StarSvg size={s} fill={c.track} stroke={c.sub} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: s * frac, overflow: "hidden" }}><div style={{ position: "absolute", left: 0, bottom: 0 }}><StarSvg size={s} fill={gold} stroke={gold} /></div></div>
        </div>
        <div style={{ marginLeft: 24 }}><Num g={g} c={c} size={Math.round(56 * c.k)} /></div>
      </div>
    );
  }
  const n = Math.max(1, g.target), v = g.value ?? 0;
  const { cols, size } = gridFit(n, boxW, boxH - headH - 20);
  const s = Math.floor(size) - 8;
  return (
    <div className="flex h-full flex-col">
      <div style={{ height: headH }}><Num g={g} c={c} size={Math.round(40 * c.k)} /></div>
      <div className="flex flex-wrap content-center justify-center" style={{ flex: 1, width: cols * (s + 8), margin: "0 auto" }}>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} style={{ margin: 4, animation: c.motion && i < v ? `tvgPop .5s ease-out ${i * 0.1}s both` : undefined }}>
            <StarSvg size={s} fill={i < v ? gold : "transparent"} stroke={i < v ? gold : c.sub} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 8 แก้วน้ำเติมเต็ม ──
function Glass({ g, c, frac, boxW, boxH }: GoalLookProps & { c: Cx; frac: number }) {
  const on = useArrive(c.motion);
  const gh = Math.max(80, Math.min(boxH - 20, 380)), gw = Math.min(gh * 0.72, boxW * 0.35);
  const water = g.done ? c.ok : c.fill;
  return (
    <div className="flex h-full items-center justify-center">
      <div className="relative shrink-0 overflow-hidden" style={{ width: gw, height: gh, borderRadius: `6px 6px ${Math.round(gw * 0.22)}px ${Math.round(gw * 0.22)}px`, boxShadow: `inset 0 0 0 5px ${c.sub}` }}>
        <div style={{ position: "absolute", left: 5, right: 5, bottom: 5, top: 5, borderRadius: `0 0 ${Math.round(gw * 0.2)}px ${Math.round(gw * 0.2)}px`, overflow: "hidden" }}>
          <div style={{ ...FILL, background: water, transformOrigin: "bottom", transform: `scaleY(${on ? frac : 0})`, transition: c.motion ? "transform 1.8s ease-out" : undefined }} />
          <div style={{ position: "absolute", left: 0, right: 0, height: 10, bottom: 0, background: "rgba(255,255,255,0.35)", transform: `translateY(${-(on ? frac : 0) * (gh - 10)}px)`, opacity: frac > 0 && frac < 1 ? 1 : 0, transition: c.motion ? "transform 1.8s ease-out" : undefined }} />
        </div>
        <div className="flex items-center justify-center tabular-nums" style={{ ...FILL, fontSize: Math.round(gw * 0.26), fontWeight: 700, color: frac > 0.45 ? "#fff" : c.text, fontFamily: c.mono }}>{g.pct}%</div>
      </div>
      <div style={{ marginLeft: Math.round(32 * c.k) }}><Num g={g} c={c} size={Math.round(Math.min(72, boxH * 0.22) * c.k)} /></div>
    </div>
  );
}

// ── 9 ตัวเลขใหญ่ + แพลตฟอร์ม ──
function BigPlatform({ g, c, frac, boxW, boxH }: GoalLookProps & { c: Cx; frac: number }) {
  const has = g.groups.length > 0;
  const big = Math.round(Math.min(has ? boxH * 0.45 : boxH * 0.55, boxW * 0.22, 200) * c.k);
  return (
    <div className="flex h-full items-center">
      <div className="shrink-0 text-center" style={{ minWidth: has ? boxW * 0.38 : boxW }}>
        <div className="tabular-nums" style={{ fontSize: big, fontWeight: 700, lineHeight: 1, color: g.done ? c.ok : c.text, fontFamily: c.mono }}>{g.value == null ? "–" : fmtN(g.value)}</div>
        <div className="tabular-nums" style={{ fontSize: Math.round(30 * c.k), color: c.sub, marginTop: 6 }}>/ {fmtN(g.target)} {g.unit} · <b style={{ color: g.done ? c.ok : c.text }}>{g.pct}%</b></div>
        {!has && <div style={{ width: "70%", margin: "10px auto 0" }}><Bar frac={frac} c={c} h={Math.round(14 * c.k)} /></div>}
      </div>
      {has && <div className="min-w-0 flex-1" style={{ marginLeft: 24 }}><GroupBarsBig g={g} c={c} h={boxH - 20} /></div>}
    </div>
  );
}
function GroupBarsBig({ g, c, h }: { g: TvGoalStateX; c: Cx; h: number }) {
  const fs = Math.round(26 * c.k), rowH = fs * 2 + 10;
  const fit = Math.max(1, Math.floor(h / rowH));
  return (
    <div>
      {g.groups.slice(0, fit).map((x) => (
        <div key={x.key} style={{ height: rowH }}>
          <div className="flex items-baseline" style={{ fontSize: fs }}>
            <span className="truncate" style={{ fontWeight: 700, color: x.color ?? c.text }}>{x.label}</span>
            <span className="tabular-nums" style={{ marginLeft: "auto", color: c.sub }}>{x.done} / {x.total}</span>
          </div>
          <Bar frac={x.total ? x.done / x.total : 0} c={{ ...c, fill: x.color ?? c.fill }} h={Math.round(12 * c.k)} />
        </div>
      ))}
    </div>
  );
}

/** ชิ้นตัวอย่างเล็ก ๆ ของแต่ละแบบ (ปุ่มเลือกแบบในแผงตั้งค่า) */
export function GoalLookThumb({ look, active }: { look: TvGoalLook | "bar" | "ring" | "big"; active: boolean }): ReactNode {
  const col = active ? "#7c3aed" : "#94a3b8";
  const s = { stroke: col, strokeWidth: 3, fill: "none" } as const;
  const parts: Record<string, ReactNode> = {
    bar: <><rect x="6" y="20" width="52" height="8" rx="4" {...s} /><rect x="6" y="20" width="32" height="8" rx="4" fill={col} /></>,
    ring: <><circle cx="32" cy="24" r="14" {...s} /><path d="M32 10a14 14 0 0 1 12 21" {...s} strokeWidth={5} /></>,
    big: <text x="32" y="32" textAnchor="middle" fontSize="22" fontWeight="700" fill={col}>42</text>,
    ring_list: <><circle cx="17" cy="24" r="11" {...s} /><path d="M17 13a11 11 0 0 1 9 17" {...s} strokeWidth={5} /><path d="M34 16h22M34 24h22M34 32h16" {...s} /></>,
    list_bar: <><rect x="6" y="9" width="52" height="6" rx="3" fill={col} /><path d="M8 24h46M8 32h46M8 40h30" {...s} /></>,
    tiles: <>{[0, 1, 2, 3].map((i) => <rect key={i} x={8 + i * 13} y="16" width="10" height="16" rx="2" fill={i < 2 ? col : "none"} stroke={col} strokeWidth={2} />)}</>,
    gauge: <><path d="M10 36a22 22 0 0 1 44 0" {...s} strokeWidth={5} /><path d="M32 36l10-12" {...s} /></>,
    battery: <><rect x="8" y="14" width="44" height="20" rx="3" {...s} /><rect x="12" y="18" width="24" height="12" fill={col} /><rect x="53" y="20" width="4" height="8" fill={col} /></>,
    runner: <><path d="M6 36h46" {...s} /><circle cx="26" cy="22" r="5" fill={col} /><path d="M54 12v24M54 12h-8l2 4-2 4h8" {...s} strokeWidth={2} /></>,
    stars: <>{[0, 1, 2].map((i) => <path key={i} transform={`translate(${6 + i * 18} 14) scale(0.75)`} d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill={i < 2 ? col : "none"} stroke={col} strokeWidth={2} />)}</>,
    glass: <><path d="M20 8h24l-3 32H23z" {...s} /><path d="M22 26h20l-1.5 14h-17z" fill={col} /></>,
    big_platform: <><text x="16" y="32" textAnchor="middle" fontSize="18" fontWeight="700" fill={col}>7</text><path d="M30 16h26M30 24h18M30 32h22" {...s} strokeWidth={4} /></>,
  };
  return <svg width="64" height="48" viewBox="0 0 64 48">{parts[look]}</svg>;
}
