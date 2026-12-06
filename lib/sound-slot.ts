/** 🔊 ช่องเสียง (ของกลาง sound-slot) — ชนิดข้อมูลที่ใช้ร่วมกันฝั่งหน้าเว็บ/เซิร์ฟเวอร์ (ไม่มีโค้ดเบราว์เซอร์) */
export type SoundSlotMeta = {
  key: string; volume: number; audio_name: string | null; duration_ms: number | null; has_audio: boolean;
  has_prev: boolean; prev_audio_name: string | null; updated_at: string | null; updated_by_name: string | null;
};
export type SoundSlotPatch = { volume?: number; audio?: string | null; audio_name?: string; duration_ms?: number; restore_prev?: boolean };
export const blankSoundSlot = (key: string): SoundSlotMeta => ({ key, volume: 1, audio_name: null, duration_ms: null, has_audio: false, has_prev: false, prev_audio_name: null, updated_at: null, updated_by_name: null });
