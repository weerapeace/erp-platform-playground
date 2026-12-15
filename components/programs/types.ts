import type { Program, Recipient } from "@/lib/programs";

export type AdminProgram = Program & {
  recipients: (Recipient & { name: string })[];
  linked_users: { user_id: string; name: string; at: string }[];
};
export type Dept = { id: string; name: string; name_en: string | null };
export type ProgramsData = { programs: AdminProgram[]; desktop_apps: string[]; departments?: Dept[] };

export const fmtDate = (s: string | null | undefined, lang: "th" | "en" = "th") =>
  s ? new Date(s.length === 10 ? `${s}T00:00:00Z` : s).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: s.length === 10 ? "UTC" : "Asia/Bangkok" }) : "";
