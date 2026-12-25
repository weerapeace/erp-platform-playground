/** คลาสปุ่ม/การ์ดของสตูดิโอขยับรูปวาด (สีจาก --ui-* กลาง) */
export const btnLine = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-hover)] disabled:opacity-40";
export const btnMain = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
export const chip = (on: boolean) => `inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[13px] disabled:opacity-40 ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] font-semibold text-[var(--ui-accent-text)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-text)] hover:bg-[var(--ui-hover)]"}`;
export const card = "rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)]";
export const field = "h-9 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[13px] text-[var(--ui-text)]";
export const lab = "text-[12px] font-medium text-[var(--ui-text-2)]";
