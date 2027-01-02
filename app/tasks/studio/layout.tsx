import type { ReactNode } from "react";
import { GraphiteLayer } from "@/components/erp-theme/graphite-layer";

/** Creative Studio ทุกหน้า: โหมดมืดเทาเข้มรายคน (docs/dark-pages.md) */
export default function StudioLayout({ children }: { children: ReactNode }) {
  return <><GraphiteLayer appKey="tasks" />{children}</>;
}
