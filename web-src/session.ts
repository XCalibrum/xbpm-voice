// SPDX-License-Identifier: Apache-2.0
/**
 * Przebieg dyktowania: nagranie, rozpoznanie, wstawienie tekstu i opcjonalnie Enter po N sekundach ciszy.
 *
 * Przy włączonym auto Enter nowe nagranie zaczyna się od razu po poprzednim, więc mowa w trakcie rozpoznawania
 * i odliczania nie ginie: przerywa odliczanie i dopisuje dalszy tekst. Enter nie jest naciskany, gdy ktoś
 * nacisnął klawisz lub kliknął, fokus opuścił okno albo pole, treść pola się zmieniła lub nic nie rozpoznano.
 */
import { SPEECH, type Ending, type Recording } from "./recorder";

export type Problem = "nothing" | "denied" | "lost" | "moved" | "unrecognised" | "error";

export type Phase =
  | { name: "idle" }
  | { name: "listening" }
  | { name: "thinking" }
  | { name: "countdown"; left: number }
  | { name: "problem"; problem: Problem; detail?: string };

export interface Deps {
  record: (opts: { maxSeconds: number; nothingMs?: number; onLevel: (level: number) => void; onEnd: (ending: Ending) => void }) => Promise<Recording>;
  transcribe: (wav: Blob, signal: AbortSignal) => Promise<string>;
  insert: (field: HTMLElement, text: string) => boolean;
  pressEnter: (field: HTMLElement) => void;
  errorMessage: (error: unknown) => string;
  onPhase: (phase: Phase) => void;
  onLevel: (level: number) => void;
}

export interface Options {
  maxSeconds: number;
  /** null: auto Enter wyłączone */
  autoEnterSeconds: number | null;
}

/** tyle co najmniej widać odliczanie, choćby cisza trwała już dłużej niż ustawiono */
export const MIN_COUNTDOWN_MS = 2000;
/** spóźnienie zegara (uśpiony komputer), po którym Enter jest już nieaktualny */
const STALE_MS = 2000;
const TICK_MS = 200;

interface Take {
  rec: Recording | null;
  /** nagranie zaczęte na zapas, po poprzednim fragmencie */
  follow: boolean;
  spoke: boolean;
}

const content = (field: HTMLElement) => (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : (field.textContent ?? ""));
const inPlace = (field: HTMLElement) => field.isConnected && document.hasFocus() && document.activeElement === field;

export function createDictation(deps: Deps) {
  let run = 0;
  let field: HTMLElement | null = null;
  let options: Options = { maxSeconds: 0, autoEnterSeconds: null };
  let phase: Phase = { name: "idle" };
  let take: Take | null = null;
  let abort = new AbortController();
  let queue: Promise<void> = Promise.resolve();
  let pending = 0;
  let inserted = false;
  /** klawisz albo klik w trakcie dyktowania: użytkownik przejął sterowanie, bez Enter */
  let blocked = false;
  let lastSpeechAt = 0;
  let disarm: (() => void) | null = null;
  let unlisten: (() => void) | null = null;

  const set = (next: Phase) => {
    phase = next;
    if (next.name === "idle") {
      unlisten?.();
      unlisten = null;
    }
    deps.onPhase(next);
  };

  const stopCountdown = () => {
    disarm?.();
    disarm = null;
  };

  const drop = () => {
    take?.rec?.cancel();
    take = null;
  };

  const reset = () => {
    run += 1;
    stopCountdown();
    drop();
    abort.abort();
    abort = new AbortController();
    queue = Promise.resolve();
    pending = 0;
    inserted = false;
    blocked = false;
  };

  const fail = (problem: Problem, detail?: string) => {
    stopCountdown();
    drop();
    set({ name: "problem", problem, detail });
  };

  const listen = async (follow: boolean) => {
    const mine: Take = { rec: null, follow, spoke: false };
    take = mine;
    try {
      const rec = await deps.record({
        maxSeconds: options.maxSeconds,
        // na zapas: ciszę odmierza odliczanie, nie nagranie
        nothingMs: follow ? Infinity : undefined,
        onLevel: (level) => {
          if (take !== mine) return;
          deps.onLevel(level);
          if (level < SPEECH) return;
          lastSpeechAt = Date.now();
          if (!mine.spoke && mine.follow) {
            stopCountdown();
            set({ name: "listening" });
          }
          mine.spoke = true;
        },
        onEnd: (ending) => {
          if (take !== mine) return;
          if (ending === "nothing") fail("nothing");
          else if (mine.follow && !mine.spoke) drop();
          else finish(ending);
        },
      });
      if (take === mine) mine.rec = rec;
      else rec.cancel();
    } catch {
      if (take !== mine) return;
      take = null;
      if (follow) blocked = true; // bez mikrofonu nie usłyszymy sprzeciwu
      else fail("denied");
    }
  };

  const countdown = (target: HTMLElement, seconds: number) => {
    const deadline = Math.max(lastSpeechAt + seconds * 1000, Date.now() + MIN_COUNTDOWN_MS);
    const snapshot = content(target);
    const moved = () => fail("moved");
    const hidden = () => {
      if (document.visibilityState === "hidden") moved();
    };
    const focused = (e: FocusEvent) => {
      const to = e.target as Element;
      if (to !== target && !to.closest?.(".xv-panel")) moved();
    };
    const edited = () => interrupt();
    const tick = () => {
      const now = Date.now();
      const left = Math.ceil((deadline - now) / 1000);
      if (left > 0) {
        if (phase.name !== "countdown" || phase.left !== left) set({ name: "countdown", left });
        return;
      }
      if (!inPlace(target)) return moved();
      const text = content(target);
      // bez Enter, gdy treść się zmieniła albo jest pusta, gdy nie słuchaliśmy, albo gdy zegar się spóźnił
      const send = text === snapshot && text.trim() !== "" && take?.rec != null && now - deadline <= STALE_MS;
      stopCountdown();
      drop();
      set({ name: "idle" }); // najpierw nasze nasłuchy precz, żeby własny Enter nie przerwał sam siebie
      if (send) deps.pressEnter(target);
    };
    const timer = setInterval(tick, TICK_MS);
    window.addEventListener("blur", moved);
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("focusin", focused);
    target.addEventListener("input", edited);
    disarm = () => {
      clearInterval(timer);
      window.removeEventListener("blur", moved);
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("focusin", focused);
      target.removeEventListener("input", edited);
    };
    tick();
  };

  const recognised = (text: string) => {
    const speaking = take?.spoke === true;
    if (!text.trim()) {
      if (!speaking && !pending) fail(inserted ? "unrecognised" : "nothing");
      return;
    }
    const target = field;
    if (!target || !deps.insert(target, text)) return fail("lost", text);
    inserted = true;
    if (speaking || pending) return;
    const seconds = options.autoEnterSeconds;
    if (seconds === null || blocked || !/[\p{L}\p{N}]/u.test(text)) {
      drop();
      set({ name: "idle" });
    } else if (!inPlace(target)) fail("moved");
    else countdown(target, seconds);
  };

  const finish = (ending: Ending | "button") => {
    const current = take;
    if (!current?.rec) return;
    take = null;
    // przy limicie ktoś jeszcze mówi; bez zmierzonej mowy (cichy mikrofon i „Gotowe”) liczymy od teraz
    if (ending === "limit" || !lastSpeechAt) lastSpeechAt = Date.now();
    const wav = current.rec.stop();
    wav.catch(() => undefined); // błąd obsłuży kolejka
    set({ name: "thinking" });
    if (options.autoEnterSeconds !== null && !blocked) void listen(true);
    const mine = run;
    const signal = abort.signal;
    pending += 1;
    queue = queue.then(async () => {
      try {
        const text = await deps.transcribe(await wav, signal);
        if (mine !== run) return;
        pending -= 1;
        recognised(text);
      } catch (e) {
        if (mine !== run) return;
        reset();
        fail("error", deps.errorMessage(e));
      }
    });
  };

  const cancel = () => {
    reset();
    set({ name: "idle" });
    field?.focus();
  };

  /** klawisz, klik albo ręczna zmiana treści: użytkownik przejmuje sterowanie */
  const interrupt = () => {
    blocked = true;
    if (phase.name === "countdown") {
      stopCountdown();
      drop();
      set({ name: "idle" });
    } else if (take?.follow && !take.spoke) drop();
  };

  const listenToUser = () => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return interrupt();
      e.stopPropagation(); // Esc kończy słuchanie, nie zamyka okna pod spodem
      e.preventDefault();
      cancel();
    };
    const pointer = (e: Event) => {
      if (!(e.target as Element).closest?.(".xv-panel")) interrupt();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", pointer, true);
    unlisten = () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", pointer, true);
    };
  };

  return {
    start(target: HTMLElement, next: Options) {
      reset();
      unlisten?.();
      field = target;
      options = next;
      lastSpeechAt = 0;
      listenToUser();
      set({ name: "listening" });
      return listen(false);
    },
    done: () => finish("button"),
    cancel,
    dispose() {
      reset();
      unlisten?.();
      unlisten = null;
    },
    /** dla testów: koniec kolejki rozpoznawania */
    settled: () => queue,
  };
}
