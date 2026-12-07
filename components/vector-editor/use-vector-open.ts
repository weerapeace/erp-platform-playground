"use client";
/**
 * Vector Editor — เปิดไฟล์ 1 เวอร์ชันในเบราว์เซอร์: โหลดจาก Drive ทีละชิ้น → แปลงใน Web Worker → เอกสารพร้อมแสดง
 *   คืน state สำหรับแถบความคืบหน้า (UploadProgress) + เอกสาร + URL รูปฝัง · เปลี่ยนเวอร์ชัน = ยกเลิกงานเก่า
 *   reopen(opts) = แปลงใหม่จาก bytes เดิม (เช่น DXF เปลี่ยนหน่วย/ระยะเชื่อมเส้น) ไม่ต้องโหลดไฟล์ซ้ำ
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { downloadVectorVersion, imageObjectUrls, openVectorBytes } from "@/lib/vector-editor/open";
import type { ImportOptions, VectorImportDoc } from "@/lib/vector-editor/import";
import type { VectorKind } from "@/lib/vector-editor/shared";

export type VectorOpenState =
  | { phase: "idle" }
  | { phase: "download"; pct: number; loaded: number; total: number }
  | { phase: "convert"; pct: number; step: string }
  | { phase: "ready"; doc: VectorImportDoc; urls: Map<string, string> }
  | { phase: "error"; message: string };

type Target = { fileId: string; versionId: string; kind: VectorKind | null; size: number | null; name: string } | null;
type Opts = Omit<ImportOptions, "onProgress">;

export function useVectorOpen(target: Target) {
  const [state, setState] = useState<VectorOpenState>({ phase: "idle" });
  const bytesRef = useRef<{ key: string; bytes: Uint8Array } | null>(null);
  const runRef = useRef(0);
  const urlsRef = useRef<Map<string, string> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const key = target ? `${target.fileId}:${target.versionId}` : "";

  const freeUrls = () => { urlsRef.current?.forEach((u) => URL.revokeObjectURL(u)); urlsRef.current = null; };

  const run = useCallback(async (opts: Opts = {}) => {
    if (!target || !target.kind) return;
    const my = ++runRef.current;
    const alive = () => my === runRef.current;
    try {
      let bytes = bytesRef.current?.key === key ? bytesRef.current.bytes : null;
      if (!bytes) {
        abortRef.current?.abort();
        const ac = new AbortController(); abortRef.current = ac;
        setState({ phase: "download", pct: 0, loaded: 0, total: target.size ?? 0 });
        bytes = await downloadVectorVersion(target.fileId, target.versionId, target.size, (loaded, total) => {
          if (alive()) setState({ phase: "download", pct: total ? Math.round((loaded / total) * 100) : 0, loaded, total });
        }, ac.signal);
        if (!alive()) return;
        bytesRef.current = { key, bytes };
      }
      setState({ phase: "convert", pct: 0, step: "เริ่มแปลงไฟล์" });
      const doc = await openVectorBytes(bytes, target.kind, opts, (step, pct) => { if (alive()) setState({ phase: "convert", pct, step }); });
      if (!alive()) return;
      freeUrls();
      const urls = imageObjectUrls(doc);
      urlsRef.current = urls;
      setState({ phase: "ready", doc, urls });
    } catch (e) {
      if (!alive() || (e as Error).name === "AbortError") return;
      setState({ phase: "error", message: (e as Error).message || "เปิดไฟล์ไม่สำเร็จ" });
    }
  }, [key, target]);

  useEffect(() => {
    if (!key) { setState({ phase: "idle" }); return; }
    void run();
    return () => { runRef.current++; abortRef.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => freeUrls(), []);

  const cancel = () => { runRef.current++; abortRef.current?.abort(); setState({ phase: "error", message: "ยกเลิกการเปิดไฟล์แล้ว" }); };
  return { state, reopen: run, cancel };
}
