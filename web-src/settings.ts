// SPDX-License-Identifier: Apache-2.0
/** Ustawienie „auto Enter po ciszy”: osobne dla użytkownika, zapisane w przeglądarce. Domyślnie wyłączone. */

export const MIN_SECONDS = 3;
export const MAX_SECONDS = 60;
export const DEFAULT_SECONDS = 5;

export interface AutoEnter {
  enabled: boolean;
  seconds: number;
}

const key = (userId: string | number | undefined) => `xbpm-voice.auto-enter.${userId ?? ""}`;

export function clampSeconds(value: unknown): number {
  const n = Math.round(Number(value));
  return value === "" || !Number.isFinite(n) ? DEFAULT_SECONDS : Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, n));
}

export function loadAutoEnter(userId: string | number | undefined): AutoEnter {
  try {
    const stored = JSON.parse(localStorage.getItem(key(userId)) ?? "null") as Partial<AutoEnter> | null;
    return { enabled: stored?.enabled === true, seconds: clampSeconds(stored?.seconds ?? DEFAULT_SECONDS) };
  } catch {
    return { enabled: false, seconds: DEFAULT_SECONDS };
  }
}

export function saveAutoEnter(userId: string | number | undefined, next: AutoEnter): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(next));
  } catch {
    // przeglądarka bez pamięci lokalnej: ustawienie działa tylko do zamknięcia ekranu
  }
}
