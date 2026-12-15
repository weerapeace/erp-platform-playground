"use client";

/**
 * 🎛️ Choice (ของกลาง) — "ตัวเลือก" ตัวเดียว เลือกหน้าตาเองตาม "หน้าที่" (เจ้าของเลือก 2026-12-13 · ข้อ 1-4)
 *   ปัญหาเดิม: ทุกตัวเลือกเป็นชิปกลม ๆ หน้าตาเดียวกัน (แผนก/เอกสาร/เหตุการณ์/ช่องทาง/ตำแหน่ง) → อ่านยาก ไม่รู้อันไหนทำอะไร
 *
 *   use="section"   เลือกหมวด (เปลี่ยนเนื้อหาข้างล่าง)       → แท็บขีดเส้นใต้ (ScrollTabs กลาง)
 *   use="one"       เลือก 1 จากไม่กี่อย่าง                   → สวิตช์กลุ่ม (พื้นเทา ตัวที่เลือกยกขาว) · fill = เต็มกว้างแบ่งเท่ากัน (แท็บในกล่องแคบ) · ตัวเลือกใส่ count = ป้ายตัวเลข
 *   use="action"    การกระทำ / เหตุการณ์ (เลือก 1)            → ไทล์ไอคอน (ไอคอนใหญ่บนชื่อ · เลือกแล้วสีหลักของธีม)
 *   use="switches"  เปิดหลายอย่างพร้อมกัน (เช่น ช่องทาง)       → การ์ดเปิด/ปิด (ไอคอนสีประจำ + สวิตช์ · ปิด = จาง)
 *   use="few"       เลือกหลายอันจากน้อย ๆ (≤ 4)               → ติ๊กเล็กเรียงแถว
 *   use="many"      รายการยาว เลือกหลายอัน                    → ดรอปดาวน์ค้นได้ ที่เลือกเป็นป้ายมี × (SearchableMultiSelect กลาง)
 *
 *   ยุบเป็นดรอปดาวน์ค้นได้เอง เมื่อตัวเลือกเกิน collapseAt (ค่าเริ่ม PC 6 · มือถือ 4) — ใช้กับ one / action / few
 *     ตั้งต่อจุดได้ (collapseAt={8} · collapseAt={false} = ไม่ยุบ) · section ไม่ยุบ (ScrollTabs จัดการมือถือเอง) · switches ค่าเริ่มไม่ยุบ
 *   ตัวเลือกรับ icon / color (hex สีประจำ เช่น สีแบรนด์ LINE) / label_en (2 ภาษา) / disabled (ไม่มีสิทธิ์) / hint
 *   คีย์บอร์ด: one/action = ลูกศร ←→ เลื่อนตัวเลือก · Space/Enter เลือก · switches/few = Tab + Space
 *   สีที่เลือก = สีหลักของธีมกลาง (คลาส blue-* ผูกกับ --tm-primary-*) ไม่ฝังสีเอง
 *
 *   <Choice use="one" label={t("เอกสาร","Document")} options={docs} value={doc} onChange={setDoc} />
 *   <Choice use="switches" options={channels} values={chs} onChange={setChs} />
 *
 * คู่มือ: docs/choice.md · ตัวอย่าง: /playground/choice · ทะเบียน: lib/shared-parts-registry (key: choice)
 */
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SearchableMultiSelect, SearchableSelect } from "@/components/searchable-select";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useMediaQuery } from "@/lib/use-media-query";
import { choiceCollapses, type ChoiceUse } from "@/lib/choice";

export type { ChoiceUse } from "@/lib/choice";

export type ChoiceOption<K extends string = string> = {
  key: K;
  label: string;
  /** ชื่ออังกฤษ (ว่าง = ใช้ไทย) */
  label_en?: string | null;
  /** ไอคอน: ชื่อความหมาย ("save") หรือ "i:key" */
  icon?: string | null;
  /** สีประจำตัวเลือก (#hex) — การ์ดเปิด/ปิดใช้ทาไอคอน · ไทล์ใช้ทาไอคอนตอนเลือก */
  color?: string | null;
  /** คำอธิบายสั้นใต้ชื่อ (การ์ดเปิด/ปิด · ไทล์) */
  hint?: string | null;
  hint_en?: string | null;
  /** กดไม่ได้ (เช่น ไม่มีสิทธิ์) */
  disabled?: boolean;
  title?: string;
  /** ป้ายตัวเลขกลมเล็กท้ายชื่อ (สวิตช์กลุ่ม one) — null/undefined = ไม่โชว์ */
  count?: number | null;
};

type Base<K extends string> = {
  options: ChoiceOption<K>[];
  /** หัวข้อเล็กของกลุ่ม (ชัดกว่าข้อความทั่วไป) */
  label?: ReactNode;
  /** ข้อความเล็กข้างหัวข้อ เช่น "ไม่เลือก = ทุกช่อง" */
  note?: ReactNode;
  disabled?: boolean;
  /** ยุบเป็นดรอปดาวน์เมื่อเกินกี่ตัว (PC) · false = ไม่ยุบ */
  collapseAt?: number | false;
  /** ยุบเมื่อเกินกี่ตัว (มือถือ < 768px) · false = ไม่ยุบ */
  collapseAtMobile?: number | false;
  placeholder?: string;
  /** สวิตช์กลุ่ม (one) เต็มความกว้าง แบ่งเท่ากัน ชื่อยาวตัด … (ใช้เป็นแท็บในกล่องแคบ) */
  fill?: boolean;
  className?: string;
};
type OneProps<K extends string> = Base<K> & { use: "section" | "one" | "action"; value: K | null; onChange: (key: K) => void };
type ManyProps<K extends string> = Base<K> & { use: "switches" | "few" | "many"; values: K[]; onChange: (keys: K[]) => void };
export type ChoiceProps<K extends string = string> = OneProps<K> | ManyProps<K>;

const iconProps = (v: string) => (v.includes(":") ? { value: v } : { name: v });

/** หัวข้อเล็กของกลุ่มตัวเลือก — ใช้เดี่ยว ๆ ได้ (เช่น หัวข้อเหนือช่องกรอก) */
export function ChoiceLabel({ children, note, className = "" }: { children: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-wrap items-baseline gap-x-2 ${className}`}>
      <span className="text-[11.5px] font-semibold tracking-wide text-slate-700">{children}</span>
      {note != null && <span className="text-[11px] text-slate-400">{note}</span>}
    </div>
  );
}

export function Choice<K extends string>(props: ChoiceProps<K>) {
  const t = useT();
  const mobile = useMediaQuery("(max-width: 767px)");
  const { options, label, note, disabled, className = "" } = props;
  const lab = (o: ChoiceOption<K>) => t(o.label, o.label_en || o.label);
  const hint = (o: ChoiceOption<K>) => (o.hint ? t(o.hint, o.hint_en || o.hint) : null);
  const collapsed = choiceCollapses(props.use, options.length, mobile, props.collapseAt, props.collapseAtMobile);

  let body: ReactNode;
  if (props.use === "many" || ((props.use === "few" || props.use === "switches") && collapsed)) {
    const p = props as ManyProps<K>;
    body = (
      <SearchableMultiSelect values={p.values} removable maxChips={mobile ? 3 : 5} disabled={disabled} placeholder={props.placeholder}
        options={options.filter((o) => !o.disabled || p.values.includes(o.key)).map((o) => ({ value: o.key, label: lab(o) }))}
        onChange={(v) => p.onChange(v as K[])} />
    );
  } else if (collapsed) {
    const p = props as OneProps<K>;
    body = (
      <SearchableSelect value={p.value ?? ""} disabled={disabled} placeholder={props.placeholder}
        options={options.filter((o) => !o.disabled || o.key === p.value).map((o) => ({ value: o.key, label: lab(o) }))}
        onChange={(v) => v && p.onChange(v as K)} />
    );
  } else if (props.use === "section") {
    const p = props;
    body = (
      <ScrollTabs items={options.map((o) => ({ key: o.key, label: lab(o), icon: o.icon, disabled: o.disabled || disabled, title: o.title }))}
        activeKey={p.value} onChange={(k) => p.onChange(k as K)} kit={{ style: "underline", size: "sm", mobile: "scroll" }}
        ariaLabel={typeof label === "string" ? label : undefined} className="border-b border-slate-100" />
    );
  } else if (props.use === "one" || props.use === "action") {
    body = <OneGroup {...props} lab={lab} hint={hint} />;
  } else if (props.use === "switches") {
    const p = props;
    const set = new Set(p.values);
    body = (
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(136px,1fr))]">
        {options.map((o) => {
          const on = set.has(o.key);
          const off = o.disabled || disabled;
          const flip = () => { if (!off) p.onChange(on ? p.values.filter((x) => x !== o.key) : [...p.values, o.key]); };
          return (
            <div key={o.key} title={o.title} onClick={flip}
              className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 transition ${off ? "cursor-not-allowed opacity-40" : "cursor-pointer"} ${on ? "border-slate-300 bg-white shadow-sm" : "border-slate-200 bg-slate-50 opacity-60 hover:opacity-90"}`}>
              {o.icon && (
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                  style={{ background: on ? o.color || "rgb(var(--tm-primary-600))" : "#94a3b8" }}>
                  <Icon {...iconProps(o.icon)} size={15} />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[12.5px] ${on ? "font-medium text-slate-800" : "text-slate-500"}`}>{lab(o)}</span>
                {hint(o) && <span className="block truncate text-[10.5px] text-slate-400">{hint(o)}</span>}
              </span>
              <ToggleSwitch size="sm" on={on} disabled={off} onChange={flip} title={lab(o)} />
            </div>
          );
        })}
      </div>
    );
  } else {
    const p = props as ManyProps<K>;
    const set = new Set(p.values);
    body = (
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {options.map((o) => {
          const on = set.has(o.key);
          const off = o.disabled || disabled;
          return (
            <label key={o.key} title={o.title} className={`inline-flex items-center gap-1.5 text-[12.5px] ${off ? "cursor-not-allowed opacity-40" : "cursor-pointer"} ${on ? "text-slate-800" : "text-slate-600"}`}>
              <input type="checkbox" checked={on} disabled={off} className="h-3.5 w-3.5 accent-blue-600"
                onChange={() => p.onChange(on ? p.values.filter((x) => x !== o.key) : [...p.values, o.key])} />
              {o.icon && <Icon {...iconProps(o.icon)} size={13} className="text-slate-400" />}
              {lab(o)}
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`min-w-0 space-y-1.5 ${className}`} data-choice={props.use}>
      {label != null && <ChoiceLabel note={note}>{label}</ChoiceLabel>}
      {body}
    </div>
  );
}

/** สวิตช์กลุ่ม / ไทล์ไอคอน — radiogroup + ลูกศรเลื่อน */
function OneGroup<K extends string>({ use, options, value, onChange, disabled, label, lab, hint, fill }: OneProps<K> & { lab: (o: ChoiceOption<K>) => string; hint: (o: ChoiceOption<K>) => string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = options.filter((o) => !o.disabled && !disabled);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir || !enabled.length) return;
    e.preventDefault();
    const i = enabled.findIndex((o) => o.key === value);
    const next = enabled[(i + dir + enabled.length) % enabled.length];
    onChange(next.key);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(next.key)}"]`)?.focus());
  };
  const tabStop = value && enabled.some((o) => o.key === value) ? value : enabled[0]?.key;
  const aria = typeof label === "string" ? label : undefined;

  if (use === "action") {
    return (
      <div ref={ref} role="radiogroup" aria-label={aria} onKeyDown={onKey} className="grid grid-cols-3 gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(84px,1fr))]">
        {options.map((o) => {
          const on = o.key === value;
          const off = o.disabled || disabled;
          return (
            <button key={o.key} type="button" role="radio" aria-checked={on} data-key={o.key} tabIndex={o.key === tabStop ? 0 : -1} disabled={off} title={o.title ?? hint(o) ?? undefined}
              onClick={() => onChange(o.key)}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-blue-500 bg-blue-50 text-blue-800 shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>
              {o.icon && <span className={on ? "text-blue-600" : "text-slate-400"} style={on && o.color ? { color: o.color } : undefined}><Icon {...iconProps(o.icon)} size={20} /></span>}
              <span className={`line-clamp-2 w-full break-words text-[11.5px] leading-tight ${on ? "font-semibold" : ""}`}>{lab(o)}</span>
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div ref={ref} role="radiogroup" aria-label={aria} onKeyDown={onKey} className={`${fill ? "flex w-full" : "inline-flex max-w-full flex-wrap"} gap-0.5 rounded-lg bg-slate-100 p-0.5`}>
      {options.map((o) => {
        const on = o.key === value;
        const off = o.disabled || disabled;
        return (
          <button key={o.key} type="button" role="radio" aria-checked={on} data-key={o.key} tabIndex={o.key === tabStop ? 0 : -1} disabled={off} title={o.title ?? (fill ? lab(o) : undefined)}
            onClick={() => onChange(o.key)}
            className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[12px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-40 ${fill ? "min-w-0 flex-1 justify-center !px-1.5" : ""} ${on ? `bg-white ${fill ? "font-semibold" : "font-medium"} text-slate-900 shadow-sm` : "text-slate-500 hover:text-slate-800"}`}>
            {o.icon && <Icon {...iconProps(o.icon)} size={13} className="shrink-0" />}
            {fill ? <span className="min-w-0 truncate">{lab(o)}</span> : lab(o)}
            {o.count != null && (
              <span className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums ${on ? "bg-slate-700 text-white" : "bg-slate-200 text-slate-600"}`}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
