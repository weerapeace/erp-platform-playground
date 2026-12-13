"use client";

/**
 * AvatarMaker (ของกลาง) — แต่งตัวละครจิบิจากชิ้นส่วนที่ AI วาด
 *   <AvatarMaker value={cfg} onChange={setCfg} />   ตัวแต่ง (ตัวละคร + หมวด + ปุ่มเลือกมีรูป + สี + ย้อนกลับ/สุ่ม/เริ่มใหม่)
 *   <AvatarView config={cfg} className="w-40" />     โชว์ตัวละครเต็มตัว (อ่านอย่างเดียว)
 * ค่าที่เก็บ = AvatarConfig (lib/avatar-parts) · ผู้ใช้เก็บใน user_profiles.avatar_config
 * ใช้เมื่อ: ให้คนแต่งตัวละคร/โชว์ตัวละครของใคร · ห้ามใช้: รูปโปรไฟล์วงกลมเล็กทั่วไป (ใช้ avatar_url ตามเดิม)
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import {
  AVATAR_DEFAULT, AVATAR_HAT_COLOR, AVATAR_SWATCHES, applyDeptLook, avatarBrowColor, avatarOptions, avatarOptionSrc, normalizeAvatar,
  randomAvatar, setAvatarField, type AvatarCategory, type AvatarConfig, type AvatarDeptLook, type AvatarExtraPart,
} from "@/lib/avatar-parts";
import { drawAvatar, tintedPartUrl, type ZoneTint } from "./render";
import { avatarStageStyle } from "./stage";

export { avatarProfileBlob } from "./render";
export { useAvatarParts } from "./use-parts";
export { avatarStageStyle } from "./stage";

/** ตัวละครที่วาดแล้ว (จำไว้ ~200 ตัว · ผังพนักงานที่มีหลายสิบการ์ดไม่ต้องวาดซ้ำตอนลาก/เปิด drawer) */
const drawn = new Map<string, Promise<HTMLCanvasElement>>();
function drawCached(key: string, config: AvatarConfig, extra?: AvatarExtraPart[]) {
  let p = drawn.get(key);
  if (!p) {
    const off = document.createElement("canvas");
    p = drawAvatar(off, config, extra).then(() => off);
    p.catch(() => drawn.delete(key));
    drawn.set(key, p);
    if (drawn.size > 200) drawn.delete(drawn.keys().next().value as string);
  }
  return p;
}

/** โชว์ตัวละคร (canvas วาดใหม่เมื่อค่าเปลี่ยน) */
export function AvatarView({ config, className = "", title, extra, style, renderWidth }: { config: AvatarConfig; className?: string; title?: string; /** ชิ้นจากคลัง */ extra?: AvatarExtraPart[]; style?: React.CSSProperties;
  /** ความกว้างจริงของภาพในจอ (px · รวมความคมจอแล้ว) — ตัวละครเยอะ ๆ (ผังพนักงาน) ใส่ไว้ประหยัดหน่วยความจำ · ไม่ใส่ = เต็มขนาด 362×620 */
  renderWidth?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(config) + (extra ? extra.map((e) => e.id + e.src + (e.zones ?? "") + (e.dark ?? "")).join() : "");
  const rw = renderWidth ? Math.max(16, Math.min(362, Math.round(renderWidth))) : 0;
  useEffect(() => {
    let live = true;
    void drawCached(key, config, extra).then((off) => {
      const c = ref.current; if (!live || !c) return;
      const w = rw || off.width, h = rw ? Math.round((rw * off.height) / off.width) : off.height;
      c.width = w; c.height = h;
      const g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(off, 0, 0, w, h);
    }).catch(() => { /* รูปโหลดไม่ได้ = เว้นว่าง */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, rw]);
  return <canvas ref={ref} width={rw || 362} height={rw ? Math.round((rw * 620) / 362) : 620} className={`block h-auto ${className}`} style={style} aria-label={title} role="img" />;
}

/** รูปวงกลมซูมดูชิ้นส่วนบนตัวละคร (ใช้ในลิสต์/ตารางลองใส่) */
export function AvatarPartThumb({ config, cat, extra, size = 64, className = "", lite = false }: { config: AvatarConfig; cat: AvatarCategory; extra?: AvatarExtraPart[]; size?: number; className?: string;
  /** วาดภาพเล็กพอดีวง (ประหยัดหน่วยความจำ เวลาโชว์หน้าคนเยอะ ๆ) */
  lite?: boolean }) {
  const zk = cat === "eyes" || cat === "brows" || cat === "facc" ? "eyes" : cat === "mouth" ? "mouth" : cat === "outfit" ? "body" : "head";
  const z = ZOOM[zk], k = size / 64;
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full ring-1 ring-slate-200 ${className}`} style={{ width: size, height: size, ...avatarStageStyle(config.bg) }}>
      <AvatarView config={config} extra={extra} className="absolute max-w-none" style={{ width: z.w * k, left: z.l * k, top: z.t * k }} renderWidth={lite ? z.w * k * 2 : undefined} />
    </span>
  );
}

type Cat = AvatarCategory | "skin" | "bg";
type ColorKey = "hc" | "ec" | "bc" | "tc" | "oc" | "skin" | "bg";
/** ขยายรูปในวงกลมปุ่ม ให้เห็นชิ้นนั้นชัด (สเกลจากภาพ 362×620) */
const ZOOM: Record<"head" | "eyes" | "mouth" | "body", { w: number; l: number; t: number }> = {
  head: { w: 160, l: -48, t: -18 }, eyes: { w: 168, l: -52, t: -84 }, mouth: { w: 218, l: -77, t: -148 }, body: { w: 88, l: -12, t: -76 },
};

function OptButton({ on, label, layers, zoom, onClick }: {
  on: boolean; label: string; layers: (string | null)[]; zoom: keyof typeof ZOOM; onClick: () => void;
}) {
  const z = ZOOM[zoom];
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`flex w-[72px] flex-col items-center gap-1 text-[11px] leading-tight ${on ? "font-semibold text-slate-900" : "text-slate-500"}`}>
      <span className={`relative h-16 w-16 overflow-hidden rounded-full bg-pink-50 ${on ? "ring-4 ring-blue-500" : "ring-1 ring-slate-200"}`}>
        {layers.filter(Boolean).map((s, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={s!} alt="" draggable={false} className="absolute max-w-none"
            style={{ width: z.w, left: z.l, top: z.t }} />
        ))}
      </span>
      <span className="line-clamp-2 text-center">{label}</span>
    </button>
  );
}

/** รูปชิ้นส่วนที่ระบายสีแล้ว (async) */
function useTinted(list: { key: string; src: string | null; mode: "cloth" | "flat" | "hair" | "none"; color: string; zt?: ZoneTint | null }[]) {
  const [map, setMap] = useState<Record<string, string>>({});
  const sig = list.map((l) => `${l.key}|${l.src}|${l.mode}|${l.color}|${l.zt ? `${l.zt.zones}|${l.zt.c2}|${l.zt.skin}|${l.zt.dark}` : ""}`).join(",");
  useEffect(() => {
    let live = true;
    void Promise.all(list.map(async (l) => [l.key, l.src ? (l.mode === "none" ? l.src : await tintedPartUrl(l.src, l.mode, l.color, l.zt).catch(() => l.src!)) : ""] as const))
      .then((pairs) => { if (live) setMap(Object.fromEntries(pairs)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return map;
}

export function AvatarMaker({ value, onChange, initial, extra = [], deptLook = null, libraryHref = "/profile/avatar-parts" }: {
  value: AvatarConfig;
  onChange: (c: AvatarConfig) => void;
  /** ค่าตอนเปิด (ปุ่ม "เริ่มใหม่" กลับไปค่านี้) */
  initial?: AvatarConfig;
  /** ชิ้นจากคลังที่อนุมัติแล้ว (useAvatarParts().extra) */
  extra?: AvatarExtraPart[];
  /** ชุดตั้งต้นของแผนก (มี = โชว์ปุ่ม "ใส่ชุดแผนก") */
  deptLook?: AvatarDeptLook | null;
  /** ลิงก์ไปคลังชิ้นส่วน (เพิ่มผม/ชุด/หมวกใหม่) · null = ไม่โชว์ */
  libraryHref?: string | null;
}) {
  const t = useT();
  const [cat, setCat] = useState<Cat>("hair");
  const hist = useRef<AvatarConfig[]>([]);
  const c = value;
  const push = (n: AvatarConfig) => { hist.current.push(c); if (hist.current.length > 60) hist.current.shift(); onChange(n); };
  const set = (k: keyof AvatarConfig, v: string) => push(setAvatarField(c, k, v, extra));
  const undo = () => { const p = hist.current.pop(); if (p) onChange(p); };
  const base = `/avatar/base_${c.g}.png`;

  const isPart = cat !== "skin" && cat !== "bg";
  const opts = isPart ? avatarOptions(cat as AvatarCategory, c.g, extra) : [];
  const mode = (k: AvatarCategory) => (k === "hair" ? "hair" : k === "brows" ? "flat" : k === "mouth" || k === "facc" ? "none" : "cloth");
  const colorOf = (k: AvatarCategory, id: string) =>
    k === "hair" ? c.hc : k === "eyes" ? c.ec : k === "brows" ? avatarBrowColor(c) : k === "outfit" ? c.oc
      : k === "hat" ? (id === c.hat && c.tc ? c.tc : AVATAR_HAT_COLOR[id] ?? (id.startsWith("u-") ? "" : "#9aa1ab")) : "";
  // ชิ้นจากคลังที่มีโซนสี → ระบายตามโซน (สีที่ 2 / สีผิว)
  const exOf = (k: AvatarCategory, id: string) => (id.startsWith("u-") ? extra.find((e) => e.cat === k && e.id === id) : undefined);
  const c2Of = (k: AvatarCategory) => (k === "hair" ? c.hc2 : k === "outfit" ? c.oc2 : k === "hat" ? c.tc2 : undefined);
  const ztOf = (k: AvatarCategory, id: string): ZoneTint | null => { const e = exOf(k, id); return e?.zones ? { zones: e.zones, dark: e.dark, c2: c2Of(k), skin: c.skin } : null; };
  const tinted = useTinted(isPart ? opts.map((o) => {
    const k = cat as AvatarCategory, zt = ztOf(k, o.id);
    return { key: o.id, src: avatarOptionSrc(k, c.g, o.id, extra), mode: zt || colorOf(k, o.id) || mode(k) === "none" ? mode(k) : "none", color: colorOf(k, o.id), zt };
  }) : []);
  const eyesNow = useTinted([{ key: "e", src: avatarOptionSrc("eyes", c.g, c.eyes, extra), mode: "cloth", color: c.ec, zt: ztOf("eyes", c.eyes) }]).e ?? null;
  // ชิ้นที่ใส่อยู่มีโซนสีที่ 2 → แถวสีที่ 2
  const ck2 = cat === "hair" ? "hc2" : cat === "outfit" ? "oc2" : cat === "hat" ? "tc2" : null;
  const show2 = !!ck2 && !!exOf(cat as AvatarCategory, c[cat as "hair" | "outfit" | "hat"])?.z2;
  const sw2: readonly string[] = ck2 ? AVATAR_SWATCHES[ck2 === "hc2" ? "hc" : ck2 === "oc2" ? "oc" : "tc"] : [];
  const zoom = (k: AvatarCategory): keyof typeof ZOOM => (k === "eyes" || k === "brows" || k === "facc" ? "eyes" : k === "mouth" ? "mouth" : k === "outfit" ? "body" : "head");

  const colorKey: Partial<Record<Cat, ColorKey>> = { hair: "hc", eyes: "ec", brows: "bc", hat: "tc", outfit: "oc", skin: "skin", bg: "bg" };
  const ck = colorKey[cat];
  const curColor = ck ? c[ck] : "";
  const sw: readonly string[] = ck ? AVATAR_SWATCHES[ck] : [];
  const showColor = ck && !(cat === "hat" && !c.hat);
  const cats: { key: Cat; label: string }[] = [
    { key: "hair", label: t("ผม", "Hair") }, { key: "eyes", label: t("ตา", "Eyes") }, { key: "brows", label: t("คิ้ว", "Brows") },
    { key: "mouth", label: t("ปาก", "Mouth") }, { key: "hat", label: t("ของบนหัว", "Headwear") }, { key: "facc", label: t("ของบนหน้า", "Face") },
    { key: "outfit", label: t("ชุด", "Outfit") }, { key: "skin", label: t("ผิว", "Skin") }, { key: "bg", label: t("พื้นหลัง", "Background") },
  ];
  const tool = "inline-flex h-9 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";

  return (
    <div className="grid gap-4 sm:grid-cols-[150px_minmax(0,1fr)]">
      <div className="flex flex-col items-center gap-2">
        <div className="flex w-full max-w-[200px] justify-center rounded-3xl p-2 sm:sticky sm:top-2" style={avatarStageStyle(c.bg)}>
          <AvatarView config={c} extra={extra} className="w-full max-w-[150px]" title={t("ตัวละครของฉัน", "My character")} />
        </div>
        <div className="flex flex-wrap justify-center gap-1.5">
          <button type="button" className={tool} onClick={undo} disabled={!hist.current.length}><Icon name="arrow-back-up" /> {t("ย้อนกลับ", "Undo")}</button>
          <button type="button" className={tool} onClick={() => push(randomAvatar(Math.random, extra))}><Icon name="shuffle" /> {t("สุ่ม", "Random")}</button>
          <button type="button" className={tool} onClick={() => push(normalizeAvatar(initial ?? AVATAR_DEFAULT, extra))}><Icon name="refresh" /> {t("เริ่มใหม่", "Reset")}</button>
          {deptLook && <button type="button" className={tool} onClick={() => push(applyDeptLook(c, deptLook, extra))} title={t("ใส่ชุด/หมวกตามแผนกของคุณ", "Put on your department's outfit")}><Icon name="shirt" /> {t("ใส่ชุดแผนก", "Department outfit")}</button>}
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        <div className="flex gap-2">
          {(["f", "m"] as const).map((g) => (
            <button key={g} type="button" onClick={() => set("g", g)} aria-pressed={c.g === g}
              className={`h-9 rounded-full px-4 text-sm ${c.g === g ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>
              {g === "f" ? t("ผู้หญิง", "Female") : t("ผู้ชาย", "Male")}
            </button>
          ))}
        </div>
        <ScrollTabs ariaLabel={t("หมวดตัวละคร", "Character parts")} activeKey={cat} onChange={(k) => setCat(k as Cat)}
          items={cats.map((x) => ({ key: x.key, label: x.label }))} />
        {isPart && (
          <div className="flex flex-wrap gap-x-2 gap-y-3">
            {opts.map((o) => {
              const k = cat as AvatarCategory;
              const layers: (string | null)[] = [base];
              if (k === "facc" && eyesNow) layers.push(eyesNow);
              if (o.id) layers.push(tinted[o.id] || null);
              return <OptButton key={o.id || "none"} on={c[k] === o.id} label={t(o.th, o.en)} layers={layers} zoom={zoom(k)} onClick={() => set(k, o.id)} />;
            })}
            {libraryHref && (
              <a href={libraryHref} target="_blank" rel="noreferrer" title={t("เปิดคลังชิ้นส่วน: ส่งรูปจาก ChatGPT เพื่อเพิ่มแบบใหม่", "Open the parts library to add new styles from ChatGPT")}
                className="flex w-[72px] flex-col items-center gap-1 text-[11px] leading-tight text-blue-600">
                <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-blue-300 bg-blue-50"><Icon name="plus" size={22} /></span>
                <span className="line-clamp-2 text-center">{t("เพิ่มแบบใหม่", "Add new style")}</span>
              </a>
            )}
          </div>
        )}
        {showColor && ck && (
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-600">
              {cat === "skin" ? t("สีผิว", "Skin tone") : cat === "bg" ? t("สีพื้นหลัง", "Background color") : t("สี", "Color")}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(ck === "bc" || ck === "tc") && (
                <button type="button" onClick={() => set(ck, "")} aria-pressed={!curColor}
                  title={ck === "bc" ? t("ตามสีผม", "Match hair") : t("สีเดิม", "Original color")}
                  className={`h-8 rounded-full border-2 border-white px-3 text-[11px] text-white shadow-[0_0_0_1px_#e2e8f0] ${!curColor ? "ring-2 ring-blue-500" : ""}`}
                  style={{ background: ck === "bc" ? c.hc : AVATAR_HAT_COLOR[c.hat] ?? "#9aa1ab", textShadow: "0 0 2px #0008" }}>
                  {ck === "bc" ? t("ตามผม", "Hair") : t("สีเดิม", "Original")}
                </button>
              )}
              {sw.map((h) => (
                <button key={h} type="button" onClick={() => set(ck, h)} aria-label={h} aria-pressed={curColor === h}
                  className={`h-8 w-8 rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${curColor === h ? "ring-2 ring-blue-500" : ""}`}
                  style={{ background: h }} />
              ))}
              <label title={t("เลือกสีเอง", "Custom color")}
                className={`relative h-8 w-8 cursor-pointer overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${curColor && !sw.includes(curColor) ? "ring-2 ring-blue-500" : ""}`}
                style={{ background: curColor && !sw.includes(curColor) ? curColor : "conic-gradient(#f66,#fc6,#6c6,#6cf,#96f,#f6c,#f66)" }}>
                <input type="color" value={curColor || "#888888"} onChange={(e) => set(ck, e.target.value)} className="absolute -inset-2 h-12 w-12 cursor-pointer opacity-0" />
              </label>
            </div>
          </div>
        )}
        {show2 && ck2 && (
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-600">{t("สีที่ 2", "Second color")}</div>
            <div className="flex flex-wrap items-center gap-2">
              {sw2.map((h) => (
                <button key={h} type="button" onClick={() => set(ck2, h)} aria-label={h} aria-pressed={c[ck2] === h}
                  className={`h-8 w-8 rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${c[ck2] === h ? "ring-2 ring-blue-500" : ""}`}
                  style={{ background: h }} />
              ))}
              <label title={t("เลือกสีเอง", "Custom color")}
                className={`relative h-8 w-8 cursor-pointer overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${!sw2.includes(c[ck2]) ? "ring-2 ring-blue-500" : ""}`}
                style={{ background: !sw2.includes(c[ck2]) ? c[ck2] : "conic-gradient(#f66,#fc6,#6c6,#6cf,#96f,#f6c,#f66)" }}>
                <input type="color" value={c[ck2]} onChange={(e) => set(ck2, e.target.value)} className="absolute -inset-2 h-12 w-12 cursor-pointer opacity-0" />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
