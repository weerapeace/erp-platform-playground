"use client";

/**
 * 📡 ห้องส่งข้อมูลสดระหว่างคอมกับมือถือ (แบบ A) — กติกา/ชนิดข้อมูล lib/packing-remote
 *   ใช้ supabaseBrowser.channel (Realtime Broadcast) แบบเดียวกับจอทีวี/กระดานวาด · ห้องสาธารณะชื่อลับ
 *   คอม: รับ scan/cmd/hello · ส่ง state (ทุกครั้งที่เปลี่ยน + ทุก 5 วิ)
 *   มือถือ: รับ state/bye · ส่ง scan/cmd/hello (ทุก 10 วิ)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { remoteTopic, cleanScan, cleanCmd, type RemoteCmd, type RemoteState } from "@/lib/packing-remote";

type Ch = ReturnType<typeof supabaseBrowser.channel>;

function useRoom(ch: string | null, on: Record<string, (payload: unknown) => void>) {
  const onRef = useRef(on);
  useEffect(() => { onRef.current = on; });
  const room = useRef<Ch | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ch) return;
    const c = supabaseBrowser.channel(remoteTopic(ch), { config: { broadcast: { self: false } } });
    for (const ev of ["scan", "cmd", "hello", "state", "bye"]) {
      c.on("broadcast", { event: ev }, (msg: { payload?: unknown }) => onRef.current[ev]?.(msg?.payload));
    }
    c.subscribe((status: string) => setReady(status === "SUBSCRIBED"));
    room.current = c;
    return () => { room.current = null; setReady(false); void supabaseBrowser.removeChannel(c).catch(() => {}); };
  }, [ch]);
  const send = useCallback((event: string, payload: Record<string, unknown>) => {
    try { void room.current?.send({ type: "broadcast", event, payload }); } catch { /* หลุดชั่วคราว — ครั้งหน้าส่งใหม่ */ }
  }, []);
  return { ready, send };
}

/** ฝั่งคอม */
export function useRemotePc(ch: string | null, opts: { onScan: (code: string) => void; onCmd: (cmd: RemoteCmd) => void; state: RemoteState | null }) {
  const [phone, setPhone] = useState<{ name: string; at: number } | null>(null);
  const { ready, send } = useRoom(ch, {
    scan: (p) => { const c = cleanScan(p); if (c) { setPhone((x) => ({ name: x?.name ?? "", at: Date.now() })); opts.onScan(c); } },
    cmd: (p) => { const c = cleanCmd(p); if (c) opts.onCmd(c); },
    hello: (p) => { const n = (p as { name?: unknown } | null)?.name; setPhone({ name: typeof n === "string" ? n.slice(0, 40) : "", at: Date.now() }); },
  });
  const stateRef = useRef(opts.state);
  useEffect(() => { stateRef.current = opts.state; if (ready && opts.state) send("state", opts.state as unknown as Record<string, unknown>); }, [opts.state, ready, send]);
  useEffect(() => {
    if (!ready) return;
    const t = window.setInterval(() => { if (stateRef.current) send("state", { ...stateRef.current, at: Date.now() } as unknown as Record<string, unknown>); }, 5000);
    return () => window.clearInterval(t);
  }, [ready, send]);
  const bye = useCallback(() => send("bye", {}), [send]);
  return { ready, phone, bye };
}

/** ฝั่งมือถือ */
export function useRemotePhone(ch: string | null, name: string, onBye: () => void) {
  const [state, setState] = useState<RemoteState | null>(null);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const byeRef = useRef(onBye);
  useEffect(() => { byeRef.current = onBye; });
  const { ready, send } = useRoom(ch, {
    state: (p) => { if (p && typeof p === "object") { setState(p as RemoteState); setLastAt(Date.now()); } },
    bye: () => byeRef.current(),
  });
  useEffect(() => {
    if (!ready) return;
    send("hello", { name });
    const t = window.setInterval(() => send("hello", { name }), 10_000);
    return () => window.clearInterval(t);
  }, [ready, send, name]);
  const scan = useCallback((code: string) => send("scan", { code }), [send]);
  const cmd = useCallback((c: RemoteCmd) => send("cmd", { cmd: c }), [send]);
  const bye = useCallback(() => send("bye", {}), [send]);
  return { ready, state, lastAt, scan, cmd, bye };
}
