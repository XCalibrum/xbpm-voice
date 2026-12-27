// SPDX-License-Identifier: Apache-2.0
// @vitest-environment jsdom
/** Cisza i auto Enter na atrapach: bez mikrofonu, bez klawiatury systemowej, z udawanym zegarem. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressEnter } from "../web-src/enter";
import { createSilenceDetector, type Ending } from "../web-src/recorder";
import { createDictation, type Phase } from "../web-src/session";
import { clampSeconds, loadAutoEnter, saveAutoEnter } from "../web-src/settings";

interface Take {
  nothingMs?: number;
  level: (level: number) => void;
  end: (ending: Ending) => void;
  cancelled: boolean;
}

function setup(seconds: number | null = 5, html = "<textarea></textarea>") {
  document.body.innerHTML = `${html}<button id="other"></button>`;
  const field = document.body.firstElementChild as HTMLTextAreaElement;
  field.focus();
  const takes: Take[] = [];
  const texts: string[] = [];
  const phases: Phase[] = [];
  const enter = vi.fn();
  const session = createDictation({
    record: async (opts) => {
      const take: Take = { nothingMs: opts.nothingMs, level: opts.onLevel, end: opts.onEnd, cancelled: false };
      takes.push(take);
      return { stop: async () => new Blob(), cancel: () => void (take.cancelled = true) };
    },
    transcribe: async () => texts.shift() ?? "",
    insert: (target, text) => {
      (target as HTMLTextAreaElement).value += text;
      return true;
    },
    pressEnter: enter,
    errorMessage: String,
    onPhase: (phase) => phases.push(phase),
    onLevel: () => undefined,
  });
  const flush = async () => {
    await session.settled();
    await vi.advanceTimersByTimeAsync(0);
  };
  /** ktoś mówi, a potem 2 s ciszy kończą nagranie (tyle trwa wykrycie ciszy) */
  const say = async (text: string) => {
    texts.push(text);
    const take = takes.at(-1)!;
    take.level(0.2);
    await vi.advanceTimersByTimeAsync(2000);
    take.end("silence");
    await flush();
  };
  const start = () => session.start(field, { maxSeconds: 60, autoEnterSeconds: seconds });
  const phase = () => phases.at(-1)!;
  const wait = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);
  return { session, field, takes, texts, phases, enter, start, say, phase, wait, flush };
}

const press = (key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("auto Enter po ciszy", () => {
  it("wyłączone: wstawia tekst i nic nie naciska ani nie nagrywa dalej", async () => {
    const s = setup(null);
    await s.start();
    await s.say("raport");
    await s.wait(120);
    expect(s.field.value).toBe("raport");
    expect(s.takes).toHaveLength(1);
    expect(s.phase()).toEqual({ name: "idle" });
    expect(s.enter).not.toHaveBeenCalled();
  });

  it("odlicza widocznie N sekund od końca mowy i naciska Enter raz", async () => {
    const s = setup(5);
    await s.start();
    await s.say("raport");
    expect(s.phase()).toEqual({ name: "countdown", left: 3 });
    expect(s.takes).toHaveLength(2);
    expect(s.takes[1]!.nothingMs).toBe(Infinity);
    await s.wait(2.8);
    expect(s.enter).not.toHaveBeenCalled();
    await s.wait(0.4);
    expect(s.enter).toHaveBeenCalledWith(s.field);
    expect(s.enter).toHaveBeenCalledTimes(1);
    expect(s.takes[1]!.cancelled).toBe(true);
    expect(s.phases.filter((p) => p.name === "countdown").map((p) => (p as { left: number }).left)).toEqual([3, 2, 1]);
    expect(s.phase()).toEqual({ name: "idle" });
  });

  it("krótkie N i tak pokazuje co najmniej 2 sekundy odliczania", async () => {
    const s = setup(3);
    await s.start();
    await s.say("raport");
    await s.wait(1.8);
    expect(s.enter).not.toHaveBeenCalled();
    await s.wait(0.4);
    expect(s.enter).toHaveBeenCalledTimes(1);
  });

  it("mowa przerywa odliczanie, dopisuje tekst i liczy od nowa", async () => {
    const s = setup(5);
    await s.start();
    await s.say("raport");
    s.takes[1]!.level(0.2);
    expect(s.phase()).toEqual({ name: "listening" });
    await s.wait(30);
    expect(s.enter).not.toHaveBeenCalled();
    await s.say(" za maj");
    expect(s.field.value).toBe("raport za maj");
    await s.wait(3.2);
    expect(s.enter).toHaveBeenCalledTimes(1);
  });

  it("mowa w trakcie rozpoznawania nie ginie i nie kończy się Enterem w pół zdania", async () => {
    const s = setup(5);
    await s.start();
    s.texts.push("raport");
    s.takes[0]!.level(0.2);
    s.takes[0]!.end("silence");
    await vi.advanceTimersByTimeAsync(0); // nagranie na zapas już słucha
    s.takes[1]!.level(0.2);
    await s.flush();
    expect(s.phase()).toEqual({ name: "listening" });
    await s.wait(30);
    expect(s.enter).not.toHaveBeenCalled();
  });

  it("cisza i szum poniżej progu mowy nie przerywają odliczania", async () => {
    const s = setup(5);
    await s.start();
    await s.say("raport");
    s.takes[1]!.level(0.02);
    await s.wait(3.2);
    expect(s.enter).toHaveBeenCalledTimes(1);
  });

  it.each(["a", "Enter", "Shift", "Escape"])("klawisz %s przerywa odliczanie", async (key) => {
    const s = setup(5);
    await s.start();
    await s.say("raport");
    const event = press(key);
    expect(event.defaultPrevented).toBe(key === "Escape");
    expect(s.phase()).toEqual({ name: "idle" });
    await s.wait(30);
    expect(s.enter).not.toHaveBeenCalled();
    expect(s.takes[1]!.cancelled).toBe(true);
    expect(s.field.value).toBe("raport");
  });

  it("klawisz albo klik przed wstawieniem tekstu też wyłącza Enter, klik w panel nie", async () => {
    for (const act of [() => press("a"), () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))]) {
      const s = setup(5);
      await s.start();
      act();
      await s.say("raport");
      await s.wait(30);
      expect(s.enter).not.toHaveBeenCalled();
    }
    const s = setup(5, '<textarea></textarea><div class="xv-panel"></div>');
    await s.start();
    document.querySelector(".xv-panel")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await s.say("raport");
    await s.wait(5);
    expect(s.enter).toHaveBeenCalledTimes(1);
  });

  it("nie naciska Enter, gdy okno straciło fokus, nawet jeśli wróciło", async () => {
    const s = setup(5);
    await s.start();
    await s.say("raport");
    window.dispatchEvent(new Event("blur"));
    await s.wait(30);
    expect(s.enter).not.toHaveBeenCalled();
    expect(s.phase()).toEqual({ name: "problem", problem: "moved", detail: undefined });
  });

  it("nie naciska Enter po przejściu do innej kontrolki, ukryciu karty ani bez fokusu okna", async () => {
    const other = setup(5);
    await other.start();
    await other.say("raport");
    document.getElementById("other")!.focus();
    await other.wait(30);
    expect(other.enter).not.toHaveBeenCalled();

    const hidden = setup(5);
    await hidden.start();
    await hidden.say("raport");
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await hidden.wait(30);
    expect(hidden.enter).not.toHaveBeenCalled();

    const away = setup(5);
    await away.start();
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    await away.say("raport");
    await away.wait(30);
    expect(away.enter).not.toHaveBeenCalled();
    expect(away.phase()).toMatchObject({ problem: "moved" });
  });

  it("nie wysyła pustego: brak rozpoznania, sama interpunkcja, wyczyszczone albo zmienione pole", async () => {
    for (const text of ["", "   ", "."]) {
      const s = setup(5);
      await s.start();
      await s.say(text);
      await s.wait(30);
      expect(s.enter).not.toHaveBeenCalled();
    }
    for (const change of ["", "raport!"]) {
      const s = setup(5);
      await s.start();
      await s.say("raport");
      s.field.value = change;
      await s.wait(30);
      expect(s.enter).not.toHaveBeenCalled();
    }
  });

  it("nierozpoznany dźwięk po przerwaniu odliczania nie kończy się Enterem", async () => {
    const s = setup(5);
    await s.start();
    await s.say("raport");
    await s.say("");
    await s.wait(30);
    expect(s.enter).not.toHaveBeenCalled();
    expect(s.phase()).toMatchObject({ problem: "unrecognised" });
  });

  it("Anuluj w trakcie rozpoznawania nic nie wstawia i nie zostawia nagrania", async () => {
    const s = setup(5);
    await s.start();
    s.texts.push("raport");
    s.takes[0]!.level(0.2);
    s.takes[0]!.end("silence");
    s.session.cancel();
    await s.wait(30);
    expect(s.field.value).toBe("");
    expect(s.takes.slice(1).every((t) => t.cancelled)).toBe(true);
    expect(s.enter).not.toHaveBeenCalled();
  });

  it("nagranie na zapas nie kończy się samo po 10 sekundach bez mowy", () => {
    const detect = createSilenceDetector(120, Infinity);
    expect(Array.from({ length: 600 }, () => detect(0.001)).every((e) => e === null)).toBe(true);
  });
});

describe("naciśnięcie Enter", () => {
  const form = (button = "") => {
    document.body.innerHTML = `<form><input type="text" value="x">${button}</form>`;
    const submitted = vi.fn((e: Event) => e.preventDefault());
    document.querySelector("form")!.addEventListener("submit", submitted);
    return { input: document.querySelector("input")!, submitted };
  };

  it("pole z własną obsługą dostaje Enter bez wysyłania formularza", () => {
    const { input, submitted } = form();
    const seen: string[] = [];
    input.addEventListener("keydown", (e) => {
      seen.push(e.key);
      e.preventDefault();
    });
    pressEnter(input);
    expect(seen).toEqual(["Enter"]);
    expect(submitted).not.toHaveBeenCalled();
  });

  it("wysyła formularz z polem jednowierszowym, ale nie przy wyłączonym przycisku", () => {
    const ok = form('<button type="button">inny</button><button>Wyślij</button>');
    pressEnter(ok.input);
    expect(ok.submitted).toHaveBeenCalledTimes(1);
    const off = form("<button disabled>Wyślij</button>");
    pressEnter(off.input);
    expect(off.submitted).not.toHaveBeenCalled();
  });
});

describe("ustawienie", () => {
  it("domyślnie wyłączone, osobne dla użytkownika, sekundy w zakresie", () => {
    expect(loadAutoEnter(1)).toEqual({ enabled: false, seconds: 5 });
    saveAutoEnter(1, { enabled: true, seconds: 8 });
    expect(loadAutoEnter(1)).toEqual({ enabled: true, seconds: 8 });
    expect(loadAutoEnter(2).enabled).toBe(false);
    expect([clampSeconds("1"), clampSeconds("500"), clampSeconds(""), clampSeconds("abc"), clampSeconds("7.4")]).toEqual([3, 60, 5, 5, 7]);
  });
});
