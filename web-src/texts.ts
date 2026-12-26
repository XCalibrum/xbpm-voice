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
};

export function useTexts() {
  const texts = useLocale() === "pl" ? PL : EN;
  return useCallback((key: string, params: Record<string, string> = {}) => (texts[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? ""), [texts]);
}
