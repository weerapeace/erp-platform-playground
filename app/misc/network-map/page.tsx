"use client";

/**
 * /misc/network-map — แอป "ผัง" (แท็บ ผังอินเทอร์เน็ต · ผังการเก็บไฟล์) · แอป "งานอื่นๆ"
 *   ผังเครือข่าย 4 ตึก (โมเด็ม · เราเตอร์ · สวิตช์ · NAS · เมช) บนแคนวาส ลากวาง ต่อสาย แก้ ลบ (ถังขยะ) ย้อนกลับได้
 *   สิทธิ์ network_map.view / network_map.edit · กติกา lib/network-map.ts · คู่มือ docs/network-map.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { MapsApp } from "./maps-app";

export default function NetworkMapPage() {
  return (
    <PlaygroundShell>
      <MapsApp />
    </PlaygroundShell>
  );
}
