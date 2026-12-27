// SPDX-License-Identifier: Apache-2.0
/**
 * „Naciśnięcie” Enter w polu. Przeglądarka nie pozwala stronie nacisnąć prawdziwego klawisza, więc pole dostaje
 * zdarzenie (na nie reagują np. pola rozmowy), a formularz z polem jednowierszowym wysyłamy sami.
 */
export function pressEnter(field: HTMLElement): void {
  const event = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true });
  if (!field.dispatchEvent(event)) return; // aplikacja obsłużyła Enter po swojemu
  if (!(field instanceof HTMLInputElement) || !field.form) return;
  const button = Array.from(field.form.elements).find(
    (el): el is HTMLButtonElement | HTMLInputElement => (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) && el.type === "submit",
  );
  if (button?.disabled) return; // tak samo jak prawdziwy Enter
  field.form.requestSubmit(button);
}
