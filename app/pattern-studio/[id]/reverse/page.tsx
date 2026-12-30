"use client";

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState } from "@/components/state-views";

const ReverseView = dynamic(() => import("./view").then((m) => m.ReverseView), { ssr: false, loading: () => <LoadingState /> });

/** /pattern-studio/<id>/reverse — แกะแพทเทิร์นจากกระเป๋าใบจริง (3 มิติ + แพทเทิร์น + วิธีเย็บ) */
export default function PatternReversePage() {
  const params = useParams<{ id: string }>();
  return (
    <PlaygroundShell>
      <ReverseView id={String(params?.id ?? "")} />
    </PlaygroundShell>
  );
}
