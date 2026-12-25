"use client";

/** 🎀 ช่องเลือกตัวละครใน Section "ตัวละครขยับได้" — 3 ตัวที่มีให้ + ตัวที่ทำเองและเคยส่งขึ้นเว็บแล้ว (/tasks/mascot-studio) */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { cleanDoc, isMascotRef } from "@/lib/mascot/rig";
import type { FieldDef } from "@/lib/website-schema";

type Own = { ref: string; name: string };
let cache: Promise<Own[]> | null = null;
/** ไม่มีสิทธิ์ดูหน้าทำตัวละคร = เห็นแค่ตัวที่มีให้ (ค่าที่เลือกไว้แล้วไม่หาย) */
const loadOwn = (lang: (th: string, en: string) => string) => (cache ??= Promise.all([simple(lang), full()]).then((x) => { if (x.some((o) => !o)) cache = null; return x.flatMap((o) => o ?? []); }));
/** แบบเต็มตัว (/marketing/puppet) */
const full = () => apiFetch("/api/puppet?pub=1").then(async (r) => (r.ok ? (((await r.json()) as { data: Own[] }).data ?? []).filter((o) => isMascotRef(o.ref)) : null)).catch(() => null);
const simple = (lang: (th: string, en: string) => string) => apiFetch("/api/mascot-studio").then(async (r): Promise<Own[] | null> => {
  if (!r.ok) return null;
  const { data } = (await r.json()) as { data: { name: string; name_en: string | null; doc: unknown; is_active: boolean }[] };
  return data.flatMap((x) => { const ref = x.is_active ? cleanDoc(x.doc)?.pub?.ref : null; return ref ? [{ ref, name: lang(x.name, x.name_en || x.name) }] : []; });
}).catch(() => null);

export function SchemaMascotField({ fd, value, onChange }: { fd: FieldDef; value: string; onChange: (v: string) => void }) {
  const t = useT(), [own, setOwn] = useState<Own[]>([]);
  useEffect(() => { let off = false; void loadOwn(t).then((o) => { if (!off) setOwn(o); }); return () => { off = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const custom = isMascotRef(value), id = custom ? value.split(":")[1] : "", now = own.find((o) => o.ref.split(":")[1] === id), older = custom && now && now.ref !== value;
  return (
    <div className="space-y-1 text-sm">
      <label className="block"><span className="mb-1 block text-xs text-slate-500">{fd.label}</span>
        <select className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5" value={value} onChange={(e) => onChange(e.target.value)}>
          {(fd.options ?? []).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          {custom && (!now || older) && <option value={value}>{now ? t(`${now.name} (แบบก่อนหน้า)`, `${now.name} (older version)`) : t("ตัวที่ทำเอง", "Your own mascot")}</option>}
          {own.map((o) => <option key={o.ref} value={o.ref}>{o.name}</option>)}
        </select></label>
      {older && <button type="button" className="text-xs text-indigo-600 underline" onClick={() => onChange(now.ref)}>{t("มีแบบใหม่กว่า กดเพื่อใช้", "A newer version is available. Use it")}</button>}
      <a className="inline-flex items-center gap-1 text-xs text-indigo-600" href="/tasks/mascot-studio" target="_blank" rel="noreferrer"><Icon name="external-link" />{t("ทำตัวละครเอง", "Make your own mascot")}</a>
    </div>
  );
}
