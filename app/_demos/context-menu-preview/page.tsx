"use client";

// ตัวอย่างของกลาง ContextMenu (เมนูคลิกขวา) — components/context-menu · คู่มือ docs/context-menu.md
import { useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";

type Card = { id: string; code: string; name: string; status: string };
const STATUSES = ["ออกแบบ", "รอส่งลูกค้า", "ส่งลูกค้าแล้ว", "ปิดงาน"];

export default function ContextMenuPreviewPage() {
  const ctx = useContextMenu();
  const [cards, setCards] = useState<Card[]>([
    { id: "1", code: "DS-0101", name: "เสื้อโปโลทีมขาย", status: "ออกแบบ" },
    { id: "2", code: "DS-0102", name: "หมวกแก๊ปโลโก้ปัก", status: "รอส่งลูกค้า" },
    { id: "3", code: "DS-0103", name: "กระเป๋าผ้าแคนวาส", status: "ส่งลูกค้าแล้ว" },
  ]);
  const [log, setLog] = useState<string[]>([]);
  const say = (s: string) => setLog((l) => [s, ...l].slice(0, 6));

  const itemsFor = (c: Card): ContextMenuItem[] => [
    { key: "open", icon: "external-link", label: "เปิดใบงาน", shortcut: "Enter", onSelect: () => say(`เปิด ${c.code}`) },
    { key: "status", type: "submenu", icon: "arrows-exchange", label: "เปลี่ยนสถานะ", shortcut: "S",
      items: STATUSES.map((s) => ({ type: "radio" as const, key: s, label: s, checked: c.status === s,
        onSelect: () => { setCards((cs) => cs.map((x) => (x.id === c.id ? { ...x, status: s } : x))); say(`${c.code} → ${s}`); } })) },
    { key: "copy", icon: "link", label: "คัดลอกลิงก์", shortcut: "L", onSelect: () => say(`คัดลอกลิงก์ ${c.code}`) },
    { key: "trash", icon: "trash", label: "ย้ายไปถังขยะ", danger: true, onSelect: () => say(`ถังขยะ ${c.code}`) },
    { key: "d1", type: "divider" },
    { key: "note", icon: "note", label: "เพิ่มโน้ต", shortcut: "N", onSelect: () => say(`โน้ต ${c.code}`) },
  ];

  return (
    <PlaygroundShell>
      <div className="max-w-4xl space-y-4 px-4 py-6 sm:px-8">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">เมนูคลิกขวา (ContextMenu)</h1>
          <p className="mt-1 text-sm text-slate-500">
            คอม: คลิกขวาที่การ์ด · มือถือ: กดค้างที่การ์ด · Shift+คลิกขวา = เมนูเบราว์เซอร์ · เมนูเปิดอยู่กด S / L / N / Enter ได้ ·
            "ย้ายไปถังขยะ" ถูกย้ายไปท้ายเมนูเองแม้ใส่ไว้กลางรายการ
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {cards.map((c) => (
            <div key={c.id} {...ctx.bind(() => itemsFor(c), { title: `${c.code} · ${c.name}` })}
              className="cursor-context-menu select-none rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-slate-300">
              <div className="text-xs text-slate-400">{c.code}</div>
              <div className="font-medium text-slate-800">{c.name}</div>
              <div className="mt-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{c.status}</div>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-dashed border-slate-200 p-3 text-sm text-slate-500">
          <div className="mb-1 font-medium text-slate-600">ผลที่กด</div>
          {log.length ? log.map((l, i) => <div key={i}>{l}</div>) : <div>— ยังไม่ได้กด —</div>}
        </div>
      </div>
      {ctx.element}
    </PlaygroundShell>
  );
}
