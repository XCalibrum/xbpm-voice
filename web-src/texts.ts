// SPDX-License-Identifier: Apache-2.0
import { useCallback } from "react";
import { useLocale } from "@xbpm/sdk";

const PL: Record<string, string> = {
  start: "Dyktuj",
  listening: "Słucham. Mów, a po chwili ciszy wstawię treść.",
  thinking: "Zamieniam mowę na tekst…",
  done: "Gotowe",
  nothing: "Nic nie słychać. Sprawdź mikrofon i spróbuj jeszcze raz.",
  denied: "Brak dostępu do mikrofonu. Zezwól na niego w przeglądarce.",
  lost: "Pole zniknęło. Rozpoznany tekst: {text}",
  installed: "Dyktowanie jest włączone. Mikrofon pokazuje się przy polu, w którym piszesz.",
  installing: "Instaluję: pobieram biblioteki i model. To może potrwać kilka minut.",
  offer: "Dyktowanie treści do pól, rozpoznawanie mowy na tym serwerze. Do pobrania około {mb} MB.",
  install: "Zainstaluj",
  remove: "Usuń model",
  remove_confirm: "Usunąć dyktowanie? Model zostanie skasowany z serwera.",
  model: "Model mowy: {model}. Nagrania nie są zapisywane ani wysyłane poza serwer.",
  close: "Zamknij",
  cancel: "Anuluj",
  delete: "Usuń",
  countdown: "Enter za {s} s. Mów dalej albo naciśnij klawisz, żeby przerwać.",
  moved: "Fokus zmienił okno lub pole, więc nie naciskam Enter.",
  unrecognised: "Nie rozpoznałem dalszych słów, więc nie naciskam Enter.",
  auto_enter: "Auto Enter po ciszy",
  auto_enter_seconds: "Po ilu sekundach ciszy (od {min} do {max})",
  auto_enter_hint: "Działa jak klawisz Enter, na przykład wysyła wiadomość w rozmowie. Mowa, klawisz, klik albo przejście do innego okna przerywa odliczanie.",
};

const EN: Record<string, string> = {
  start: "Dictate",
  listening: "Listening. Speak, the text is inserted after a short pause.",
  thinking: "Turning speech into text…",
  done: "Done",
  nothing: "I hear nothing. Check the microphone and try again.",
  denied: "No microphone access. Allow it in the browser.",
  lost: "The field is gone. Recognised text: {text}",
  installed: "Dictation is on. A microphone appears next to the field you type in.",
  installing: "Installing: downloading libraries and the model. This can take a few minutes.",
  offer: "Dictate into fields, speech is recognised on this server. About {mb} MB to download.",
  install: "Install",
  remove: "Remove model",
  remove_confirm: "Remove dictation? The model will be deleted from the server.",
  model: "Speech model: {model}. Recordings are not stored and do not leave the server.",
  close: "Close",
  cancel: "Cancel",
  delete: "Delete",
  countdown: "Enter in {s} s. Keep speaking or press a key to stop.",
  moved: "Focus moved to another window or field, so Enter is not pressed.",
  unrecognised: "No further words recognised, so Enter is not pressed.",
  auto_enter: "Auto Enter after silence",
  auto_enter_seconds: "Seconds of silence ({min} to {max})",
  auto_enter_hint: "Works like the Enter key, for example it sends a chat message. Speech, a key, a click or switching windows stops the countdown.",
};

export function useTexts() {
  const texts = useLocale() === "pl" ? PL : EN;
  return useCallback((key: string, params: Record<string, string> = {}) => (texts[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? ""), [texts]);
}
