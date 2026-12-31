// SPDX-License-Identifier: Apache-2.0
import { api, ApiError } from "@xbpm/sdk";

export interface VoiceModel {
  id: string;
  label: string;
  download_mb: number;
  downloaded: boolean;
}

export interface VoiceStatus {
  installed: boolean;
  /** model w użyciu albo "" */
  active: string;
  /** model właśnie pobierany albo "" */
  installing: string;
  error: string;
  models: VoiceModel[];
  max_seconds: number;
  /** model działa na zewnętrznym serwerze mowy */
  remote: boolean;
}

export interface RemoteSettings {
  url: string;
  credential_id: string;
  credential_name: string;
  credential_kind: string;
}

/** Instalacja albo usunięcie modelu: warstwa mikrofonu odświeża stan bez przeładowania strony. */
export const VOICE_CHANGED = "abpm:voice-changed";

export const voiceStatus = () => api<VoiceStatus>("/x/voice/status");

/** Nagranie idzie jako surowy WAV (bez ośmiornicy zapisu: niczego nie zapisujemy). */
export async function transcribe(wav: Blob, language: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`/api/x/voice/transcribe?language=${encodeURIComponent(language)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav, signal });
  const data = (await res.json().catch(() => null)) as { text?: string; error?: { code?: string; message?: string } } | null;
  if (!res.ok || !data) throw new ApiError(res.status, data?.error?.code ?? "http_error", data?.error?.message ?? "errors.generic");
  return data.text ?? "";
}
