"use client";

/**
 * PlatformIcon (ของกลาง) — โลโก้ช่องทางขายที่ถูกต้องทุกที่ (คู่มือ docs/platform-icon.md)
 *   โลโก้จริง = รูปที่อัปโหลดไว้ในหน้าตั้งค่าแพลตฟอร์ม (erp_platforms.icon_key) — แก้ที่เดียว ทุกหน้าเปลี่ยนตาม
 *   ส่งแค่ code (หรือแค่ชื่อช่องทาง name เช่น "Shopee") ก็พอ → ตัวนี้หาโลโก้เองจาก /api/platforms/logos (แคชในเครื่อง 10 นาที)
 *   ส่ง iconKey มาเอง = ใช้ค่านั้น (path รูป → <img> · emoji → emoji)
 *   ยังไม่มีโลโก้ / ยังโหลดไม่เสร็จ → ช่องสีประจำแพลตฟอร์ม + ตัวอักษรแรก (เว็บไซต์ = รูปลูกโลก) — ไม่ใช้อีโมจิแล้ว
 *   ชี้ = ชื่อเต็ม "ช่องทาง · ร้าน" (ส่ง shop) · title={false} = ไม่ต้องมี (เช่น ข้างชื่ออยู่แล้ว)
 *   ขนาดแนะนำ 16 (ในตาราง/แถวแน่น) · 20 (ทั่วไป) · 24 (หัวการ์ด) · โหมดมืด = โลโก้มีขอบขาวบางกันโลโก้สีเข้มจม
 * หลายช่องทางในแถวเดียว = PlatformIconRow (ไม่ทับกัน · เกิน max = +N)
 * สำหรับ <option> ที่ใส่ <img> ไม่ได้ ให้ใช้ชื่ออย่างเดียว (platformGlyph() ยังคืน emoji ให้โค้ดเก่า)
 */
import { useEffect, useSyncExternalStore } from "react";
import { r2ImageUrl } from "@/lib/r2-image";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";

const PLATFORM_EMOJI: Record<string, string> = {
  shopee: "🛍️", lazada: "🛒", tiktok: "🎵", tiktok_shop: "🎵", website: "🌐",
  instagram: "📸", facebook: "👍", line_oa: "💬", line_shopping: "💚",
  youtube: "▶️", pinterest: "📌", x: "✖️",
};

/** icon_key เป็น path รูปไหม (มี / หรือ ลงท้ายด้วยนามสกุลรูป) */
function looksLikePath(v: string): boolean {
  return v.includes("/") || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(v);
}

/** emoji ของแพลตฟอร์ม (fallback ตาม code) — โค้ดเก่า/ที่ใส่รูปไม่ได้เท่านั้น */
export function platformEmoji(code?: string | null): string {
  return (code && PLATFORM_EMOJI[code]) || "🏬";
}

/** สำหรับที่ใส่ <img> ไม่ได้ (เช่น <option>) — คืน "emoji" เสมอ ไม่คืน path */
export function platformGlyph(code?: string | null, iconKey?: string | null): string {
  if (iconKey && !looksLikePath(iconKey)) return iconKey; // icon_key เป็น emoji
  return platformEmoji(code);
}

// ---- คลังโลโก้กลาง (โหลดครั้งเดียวต่อแท็บ + แคช localStorage) ----
type LogoRow = { code: string; name_th: string | null; icon_key: string | null; color: string | null };
const LS_KEY = "erp_platform_logos_v1";
const FRESH_MS = 10 * 60 * 1000;
let byCode = new Map<string, LogoRow>();
let byName = new Map<string, string>(); // ชื่อ (ตัดช่องว่าง ตัวเล็ก) → code
let version = 0;
let loading = false;
const listeners = new Set<() => void>();
const norm = (s: string) => s.toLowerCase().replace(/[\s_\-.]/g, "");
/** ชื่อที่ใช้กันในระบบเก่า (ศูนย์คำสั่งพิเศษ ฯลฯ เก็บชื่อเป็นข้อความ) → code */
const NAME_ALIAS: Record<string, string> = {
  line: "line_shopping", lineshop: "line_shopping", tiktokshop: "tiktok", web: "website", เว็บ: "website", เว็บไซต์: "website", fb: "facebook", ig: "instagram",
};

function setLogos(rows: LogoRow[]) {
  byCode = new Map(rows.map((r) => [r.code, r]));
  byName = new Map();
  for (const r of rows) { byName.set(norm(r.code), r.code); if (r.name_th) byName.set(norm(r.name_th), r.code); }
  version++;
  listeners.forEach((f) => f());
}

function ensureLogos() {
  if (loading || typeof window === "undefined") return;
  loading = true;
  try {
    const c = JSON.parse(localStorage.getItem(LS_KEY) || "null") as { at: number; rows: LogoRow[] } | null;
    if (c?.rows && !byCode.size) setLogos(c.rows);
    if (c && Date.now() - c.at < FRESH_MS) return; // ยังใหม่ ไม่ต้องโหลดซ้ำ
  } catch { /* แคชเสีย = โหลดใหม่ */ }
  apiFetch("/api/platforms/logos")
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { data?: LogoRow[] } | null) => {
      if (!j?.data) throw new Error("no data");
      setLogos(j.data);
      try { localStorage.setItem(LS_KEY, JSON.stringify({ at: Date.now(), rows: j.data })); } catch { /* เต็ม = ข้าม */ }
    })
    .catch(() => { setTimeout(() => { loading = false; }, 30000); }); // ยังไม่ล็อกอิน/เน็ตหลุด → ลองใหม่ได้ใน 30 วิ
}

/** ให้ component วาดใหม่เมื่อโลโก้โหลดเสร็จ */
export function usePlatformLogos(): number {
  const v = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => version, () => 0);
  useEffect(() => { ensureLogos(); }, []);
  return v;
}

/** หา code จากชื่อช่องทางที่เป็นข้อความ ("Shopee" · "TikTok Shop" · "LINE") */
function codeFromName(name: string): string | null {
  const n = norm(name);
  if (!n) return null;
  if (byName.has(n)) return byName.get(n)!;
  if (NAME_ALIAS[n]) return NAME_ALIAS[n];
  let best: string | null = null; // ขึ้นต้นด้วย code (เช่น "shopeelouis" → shopee) เลือกตัวยาวสุด
  for (const [k, c] of byName) if (k.length >= 2 && n.startsWith(k) && (!best || k.length > norm(best).length)) best = c;
  if (best) return best;
  for (const k of Object.keys(PLATFORM_EMOJI)) if (n.startsWith(norm(k))) return k;
  return null;
}

/** ข้อมูลแพลตฟอร์มจาก code หรือชื่อ: code · ชื่อ · โลโก้ · สี (ยังไม่โหลด = เท่าที่รู้) */
export function resolvePlatform(code?: string | null, name?: string | null): { code: string | null; name: string | null; iconKey: string | null; color: string | null } {
  const c = (code && byCode.has(code) ? code : null) ?? (name ? codeFromName(name) : null) ?? code ?? null;
  const row = c ? byCode.get(c) : undefined;
  return { code: c, name: row?.name_th || name || (c ? c.charAt(0).toUpperCase() + c.slice(1) : null), iconKey: row?.icon_key ?? null, color: row?.color ?? null };
}

export function PlatformIcon({
  code, name, iconKey, shop, title, size = 18, className = "",
}: {
  code?: string | null;
  /** ชื่อช่องทางเป็นข้อความ (ใช้เมื่อไม่มี code เช่น "Shopee") */
  name?: string | null;
  iconKey?: string | null;
  /** ชื่อร้าน → ชี้แล้วขึ้น "Shopee · ร้าน" */
  shop?: string | null;
  /** ข้อความตอนชี้ (ค่าเริ่ม = ชื่อช่องทาง · ร้าน) · false = ไม่มี */
  title?: string | false;
  /** แนะนำ 16 / 20 / 24 */
  size?: number;
  className?: string;
}) {
  usePlatformLogos();
  const p = resolvePlatform(code, name);
  const key = iconKey || p.iconKey;
  const tip = title === false ? undefined : (title ?? ([p.name, shop].filter(Boolean).join(" · ") || undefined));
  if (key && looksLikePath(key)) {
    const src = r2ImageUrl(key, size * 2); // ×2 เผื่อจอความละเอียดสูง
    return (
      <img src={src ?? ""} alt={p.name ?? ""} title={tip} width={size} height={size} loading="lazy"
        className={`inline-block shrink-0 rounded-[22%] object-contain align-[-0.15em] dark:ring-1 dark:ring-white/70 ${className}`}
        style={{ width: size, height: size }} />
    );
  }
  if (key) { // แอดมินตั้งเป็น emoji เอง
    return <span title={tip} className={`inline-block shrink-0 leading-none ${className}`} style={{ fontSize: size * 0.9 }}>{key}</span>;
  }
  const box = { width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.55)) };
  if (!p.code || p.code === "website") {
    return (
      <span title={tip} className={`inline-flex shrink-0 items-center justify-center rounded-[22%] bg-slate-100 align-[-0.15em] text-slate-500 dark:bg-slate-700 dark:text-slate-200 ${className}`} style={box}>
        <Icon name={p.code === "website" ? "world" : "building-store"} size={Math.round(size * 0.75)} />
      </span>
    );
  }
  return (
    <span title={tip} className={`inline-flex shrink-0 items-center justify-center rounded-[22%] align-[-0.15em] font-semibold leading-none text-white dark:ring-1 dark:ring-white/70 ${className}`}
      style={{ ...box, backgroundColor: platformColor(p.code, p.color) }}>
      {(p.name || p.code).charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * PlatformIconRow (ของกลาง) — โลโก้หลายช่องทางเรียงในแถวเดียว ไม่ทับกัน · เกิน max = ป้าย +N (ชี้ดูชื่อที่เหลือ)
 */
export function PlatformIconRow({
  items, size = 20, max = 4, className = "",
}: {
  items: { code?: string | null; name?: string | null; iconKey?: string | null; shop?: string | null }[];
  size?: number; max?: number; className?: string;
}) {
  usePlatformLogos();
  const over = items.length > max;
  const shown = over ? items.slice(0, max) : items;
  const rest = over ? items.slice(max) : [];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 ${className}`}>
      {shown.map((it, i) => <PlatformIcon key={`${it.code ?? it.name ?? ""}-${i}`} code={it.code} name={it.name} iconKey={it.iconKey} shop={it.shop} size={size} />)}
      {rest.length > 0 && (
        <span title={rest.map((it) => [resolvePlatform(it.code, it.name).name, it.shop].filter(Boolean).join(" · ")).join("\n")}
          className="inline-flex shrink-0 items-center rounded-md bg-slate-100 px-1.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-slate-700 dark:text-slate-200"
          style={{ height: size }}>+{rest.length}</span>
      )}
    </span>
  );
}

// ---- สีประจำแพลตฟอร์ม ----
// ค่าจริงตั้งที่หน้าแพลตฟอร์ม (erp_platforms.color) — ตารางนี้เป็นค่าสำรองตอนยังไม่ได้โหลด/ยังไม่ได้ตั้ง (ตรงกับค่าในฐานข้อมูล ณ 2026-11-01)
const PLATFORM_COLOR_FALLBACK: Record<string, string> = {
  shopee: "#ee4d2d", lazada: "#1a4f9c", tiktok: "#111827", tiktok_shop: "#111827", website: "#475569",
  instagram: "#e1306c", facebook: "#1877f2", line_oa: "#06c755", line_shopping: "#06c755",
  youtube: "#ff0000", pinterest: "#e60023", x: "#111827",
};

/** สีของแพลตฟอร์ม: สีที่ตั้งไว้ในฐานข้อมูลก่อน → ค่าสำรองตาม code → เทา */
export function platformColor(code?: string | null, color?: string | null): string {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  return (code && PLATFORM_COLOR_FALLBACK[code]) || "#64748b";
}

/**
 * PlatformBadge (ของกลาง) — ป้ายแพลตฟอร์มมีสี + โลโก้ + ชื่อ
 * ส่ง color/iconKey จาก erp_platforms ถ้ามี (แก้สี/โลโก้ที่หน้าแพลตฟอร์มที่เดียว) · ไม่ส่ง = ใช้ค่าสำรองตาม code
 * active=false → ป้ายจาง (ใช้เป็นชิปกรองที่ยังไม่ได้เลือก)
 */
export function PlatformBadge({
  code, name, color, iconKey, count, active = true, size = "sm", className = "",
}: {
  code?: string | null; name?: string | null; color?: string | null; iconKey?: string | null;
  /** ตัวเลขต่อท้าย (เช่น จำนวนรายการ) */
  count?: number | null;
  active?: boolean;
  size?: "xs" | "sm";
  className?: string;
}) {
  const c = platformColor(code, color);
  const label = name || (code ? code.charAt(0).toUpperCase() + code.slice(1) : "—");
  const pad = size === "xs" ? "px-1.5 py-px text-[11px] gap-1" : "px-2 py-0.5 text-xs gap-1.5";
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border font-medium ${pad} ${className}`}
      style={active
        ? { color: c, backgroundColor: `${c}14`, borderColor: `${c}40` }
        : { color: "#64748b", backgroundColor: "#ffffff", borderColor: "#e2e8f0" }}>
      <PlatformIcon code={code} name={name} iconKey={iconKey} title={false} size={size === "xs" ? 12 : 14} />
      {label}
      {count != null && <span className="tabular-nums opacity-70">{count.toLocaleString()}</span>}
    </span>
  );
}
