"use client";

/** 🧩 แท็บ Element — โหลด/เขียนผ่านคลังไฟล์กลาง (/api/assets · /api/assets/collections) ไม่มีตารางของตัวเอง */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { r2ImageUrl } from "@/lib/r2-image";
import { isElementSet, isSilver, tintMetal } from "@/lib/studio-elements";

export type ElementSet = { id: string; name: string; count: number };
export type Piece = { id: string; title: string | null; keywords: string | null; r2_key: string | null };

const OOPS = () => tr("ทำรายการไม่สำเร็จ กรุณาลองใหม่", "That didn't work, please try again");
async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await apiFetch(url, method === "GET" ? undefined : { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || OOPS());
  return j.data as T;
}
export const addSet = (name: string) => call<{ id: string }>("/api/assets/collections", "POST", { name });
export const renameSet = (id: string, name: string) => call("/api/assets/collections", "PATCH", { id, name });
export const trashSet = (id: string) => call(`/api/assets/collections?id=${id}`, "DELETE");
export const restoreSet = (id: string) => call("/api/assets/collections", "PATCH", { id, restore: true });
export const savePiece = (id: string, title: string, keywords: string) => call(`/api/assets/${id}`, "PATCH", { title, keywords });
export const trashPiece = (id: string) => call(`/api/assets/${id}`, "DELETE");
export const restorePiece = (id: string) => call(`/api/assets/${id}`, "PATCH", { restore: true });

export function useSets(trash: boolean) {
  const [sets, setSets] = useState<ElementSet[]>([]), [state, setState] = useState<"loading" | "ok" | "error">("loading"), seq = useRef(0);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    try {
      const all = (await call<ElementSet[]>(`/api/assets/collections${trash ? "?trash=1" : ""}`)) ?? [];
      if (my === seq.current) { setSets(all.filter((a) => isElementSet(a.name))); setState("ok"); }
    } catch { if (my === seq.current) setState("error"); }
  }, [trash]);
  useEffect(() => { setState("loading"); void reload(); }, [reload]);
  return { sets, state, reload };
}

/** ชิ้นในชุด (หลายชุด = ค้นรวม) · size = จำนวนต่อครั้ง · rev เปลี่ยน = โหลดใหม่ */
export function usePieces(ids: string, search: string, size: number, rev: number) {
  const [rows, setRows] = useState<Piece[]>([]), [more, setMore] = useState(false), [state, setState] = useState<"loading" | "ok" | "error">("loading"), seq = useRef(0);
  const load = useCallback(async (offset: number) => {
    const my = ++seq.current; setState("loading");
    if (!ids) { setRows([]); setMore(false); setState("ok"); return; }
    try {
      const got = (await call<Piece[]>(`/api/assets?${new URLSearchParams({ collection_ids: ids, type: "image", source: "all", limit: String(size), offset: String(offset), ...(search ? { search } : {}) })}`)) ?? [];
      if (my !== seq.current) return;
      setRows((r) => (offset ? [...r, ...got.filter((x) => !r.some((y) => y.id === x.id))] : got)); setMore(got.length === size); setState("ok");
    } catch { if (my === seq.current) setState("error"); }
  }, [ids, search, size]);
  useEffect(() => { void load(0); }, [load, rev]);
  return { rows, more, state, load, setRows };
}

// ─── รูปของชิ้น ───
const open = (key: string, w: number) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => no(new Error("image")); i.src = r2ImageUrl(key, w) ?? ""; });
const paint = (im: HTMLImageElement, max: number) => {
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error("canvas");
  g.drawImage(im, 0, 0, c.width, c.height); return { c, g };
};
export async function looksSilver(key: string): Promise<boolean> { const { c, g } = paint(await open(key, 200), 96); return isSilver(g.getImageData(0, 0, c.width, c.height).data); }
/** PNG พื้นใสขนาดเต็ม · hex = เปลี่ยนเป็นโลหะสีนั้น */
export async function pieceImage(key: string, hex: string | null, max = 2400): Promise<Blob> {
  const { c, g } = paint(await open(key, max), max);
  if (hex) { const d = g.getImageData(0, 0, c.width, c.height); tintMetal(d.data, hex); g.putImageData(d, 0, 0); }
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
}
export function saveFile(b: Blob, name: string) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${name.replace(/[\\/:*?"<>|]+/g, "_") || "element"}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
