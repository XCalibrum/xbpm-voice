// SPDX-License-Identifier: Apache-2.0
import { Mic, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { humanMessage, ui, useCurrentUser, useLocale } from "@xbpm/sdk";
import { useTexts } from "./texts";
import { css } from "./css";
import { VOICE_CHANGED, transcribe, voiceStatus, type VoiceStatus } from "./api";
import { dictationField, insertText } from "./field";
import { record } from "./recorder";
import { pressEnter } from "./enter";
import { createDictation, type Phase } from "./session";
import { loadAutoEnter } from "./settings";

const SIZE = 28;
const BARS = 9;

interface Spot {
  host: HTMLElement;
  style: React.CSSProperties;
}

/** Miejsce mikrofonu: w rogu pola. W oknie dialogowym przycisk trafia do okna, inaczej klik by je zamknął. */
function spotOf(field: HTMLElement): Spot {
  const dialog = field.closest<HTMLElement>('[role="dialog"]');
  const box = field.getBoundingClientRect();
  const origin = dialog?.getBoundingClientRect();
  const single = field instanceof HTMLInputElement;
  const top = single ? box.top + (box.height - SIZE) / 2 : box.bottom - SIZE - 4;
  return {
    host: dialog ?? document.body,
    style: { position: dialog ? "absolute" : "fixed", left: box.right - SIZE - 4 - (origin?.left ?? 0), top: top - (origin?.top ?? 0), width: SIZE, height: SIZE },
  };
}

/**
 * XBPM Voice: gdy dodatek jest zainstalowany, przy polu z kursorem pojawia się mikrofon. Dyktowana treść trafia
 * w miejsce kursora. Koniec: przycisk „Gotowe” albo chwila ciszy. Opcjonalnie auto Enter (`session.ts`).
 */
export function VoiceLayer() {
  const t = useTexts();
  const { Button } = ui;
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [field, setField] = useState<HTMLElement | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [levels, setLevels] = useState<number[]>(() => Array<number>(BARS).fill(0));
  const target = useRef<HTMLElement | null>(null);
  const session = useRef<ReturnType<typeof createDictation> | null>(null);
  const userId = useCurrentUser().user?.id;
  const busy = phase.name !== "idle";
  // modele, które same nie rozpoznają języka, dostają język interfejsu
  const locale = useLocale();
  const language = useRef(locale);
  language.current = locale;

  useEffect(() => {
    const load = () => void voiceStatus().then(setStatus, () => setStatus(null));
    load();
    window.addEventListener(VOICE_CHANGED, load);
    return () => window.removeEventListener(VOICE_CHANGED, load);
  }, []);

  const installed = status?.installed === true;
  const available = installed && typeof navigator.mediaDevices?.getUserMedia === "function";

  useEffect(() => {
    if (!available) return;
    const focusIn = (e: FocusEvent) => setField(dictationField(e.target));
    const focusOut = () => setTimeout(() => setField(dictationField(document.activeElement)), 0);
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    setField(dictationField(document.activeElement));
    return () => {
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
    };
  }, [available]);

  // pole rośnie przy pisaniu i jeździ przy przewijaniu: mikrofon idzie za nim
  const anchor = busy ? target.current : field;
  useEffect(() => {
    if (!anchor) {
      setSpot(null);
      return;
    }
    const place = () => setSpot(spotOf(anchor));
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    anchor.addEventListener("input", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      anchor.removeEventListener("input", place);
    };
  }, [anchor]);

  useEffect(() => () => session.current?.dispose(), []);

  const start = () => {
    if (!field || !status) return;
    session.current ??= createDictation({
      record,
      transcribe: (wav, signal) => transcribe(wav, language.current, signal),
      insert: insertText,
      pressEnter,
      errorMessage: humanMessage,
      onPhase: setPhase,
      onLevel: (level) => setLevels((prev) => [...prev.slice(1), level]),
    });
    target.current = field;
    setLevels(Array<number>(BARS).fill(0));
    const autoEnter = loadAutoEnter(userId);
    void session.current.start(field, { maxSeconds: status.max_seconds, autoEnterSeconds: autoEnter.enabled ? autoEnter.seconds : null });
  };

  const message = () => {
    if (phase.name === "listening") return t("listening");
    if (phase.name === "thinking") return t("thinking");
    if (phase.name === "countdown") return t("countdown", { s: String(phase.left) });
    if (phase.name !== "problem") return "";
    if (phase.problem === "error") return phase.detail ?? "";
    return t(phase.problem, { text: phase.detail ?? "" });
  };

  if (!available || !spot) return null;
  const keep = (e: React.MouseEvent) => e.preventDefault(); // kursor zostaje w polu
  return createPortal(
    <>
      <style>{css}</style>
      {!busy && (
        <button
          type="button"
          aria-label={t("start")}
          title={t("start")}
          style={spot.style}
          onMouseDown={keep}
          onClick={start}
          className="xv-mic"
        >
          <Mic size={14} aria-hidden />
        </button>
      )}
      {busy && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- klik w panel nie zabiera kursora
        <div
          role="status"
          onMouseDown={keep}
          className="xv-panel"
          style={{ position: spot.host === document.body ? "fixed" : "absolute" }}
        >
          {(phase.name === "listening" || phase.name === "countdown") && (
            <div aria-hidden className="xv-bars">
              {levels.map((level, i) => (
                <span key={i} className="xv-bar" style={{ height: `${Math.min(100, 12 + level * 700)}%` }} />
              ))}
            </div>
          )}
          <p className="text-center text-sm">{message()}</p>
          <div className="flex gap-2">
            {phase.name === "listening" && (
              <Button type="button" onClick={() => session.current?.done()}>
                {t("done")}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => session.current?.cancel()}>
              <X size={14} aria-hidden />
              {phase.name === "problem" ? t("close") : t("cancel")}
            </Button>
          </div>
        </div>
      )}
    </>,
    spot.host,
  );
}
