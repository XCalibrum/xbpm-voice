// SPDX-License-Identifier: Apache-2.0
/** Interfejs dodatku: `Settings` (Ustawienia → Dodatki) i `Layer` (mikrofon przy polach na każdym ekranie). */
import { api, humanMessage, ui } from "@xbpm/sdk";
import { useCallback, useEffect, useState } from "react";
import { VOICE_CHANGED, voiceStatus, type VoiceStatus } from "./api";
import { useTexts } from "./texts";

export { VoiceLayer as Layer } from "./layer";

export function Settings() {
  const t = useTexts();
  const { Alert, Button, ConfirmDialog } = ui;
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const load = useCallback(
    () =>
      voiceStatus().then(
        (next) => {
          setStatus((prev) => {
            if (prev && prev.installed !== next.installed) window.dispatchEvent(new Event(VOICE_CHANGED));
            return next;
          });
        },
        (e: unknown) => setProblem(humanMessage(e)),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const installing = status?.installing === true;
  useEffect(() => {
    if (!installing) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [installing, load]);

  const change = async (method: "POST" | "DELETE") => {
    setProblem(null);
    try {
      setStatus(await api<VoiceStatus>("/x/voice/install", { method }));
      window.dispatchEvent(new Event(VOICE_CHANGED));
    } catch (e) {
      setProblem(humanMessage(e));
    }
  };

  if (!status) return problem ? <Alert>{problem}</Alert> : null;
  return (
    <div className="space-y-3">
      <p className="text-sm">{status.installed ? t("installed") : installing ? t("installing") : t("offer", { mb: String(status.download_mb) })}</p>
      {(problem || status.error) && <Alert>{problem || status.error}</Alert>}
      <p className="text-xs text-muted">{t("model", { model: status.model })}</p>
      {status.installed ? (
        <Button variant="ghost" onClick={() => setRemoving(true)}>
          {t("remove")}
        </Button>
      ) : (
        <Button disabled={installing} onClick={() => void change("POST")}>
          {t("install")}
        </Button>
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("remove")}
        message={t("remove_confirm")}
        confirmLabel={t("delete")}
        onConfirm={() => {
          setRemoving(false);
          void change("DELETE");
        }}
      />
    </div>
  );
}
