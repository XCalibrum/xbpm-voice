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
  installing: "Instaluję: pobieram biblioteki i model. To może potrwać kilka minut.",
  offer: "Dyktowanie treści do pól, rozpoznawanie mowy na tym serwerze. Pobierz jeden z modeli.",
  remove: "Usuń model {model}",
  remove_confirm: "Model {model} zostanie skasowany z serwera.",
  models: "Model mowy",
  use: "Użyj",
  download: "Pobierz ({mb} MB)",
  active: "W użyciu",
  downloading: "Pobieram…",
  privacy: "Nagrania nie są zapisywane ani wysyłane poza serwer.",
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
  installing: "Installing: downloading libraries and the model. This can take a few minutes.",
  offer: "Dictate into fields, speech is recognised on this server. Download one of the models.",
  remove: "Remove model {model}",
  remove_confirm: "Model {model} will be deleted from the server.",
  models: "Speech model",
  use: "Use",
  download: "Download ({mb} MB)",
  active: "In use",
  downloading: "Downloading…",
  privacy: "Recordings are not stored and do not leave the server.",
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
