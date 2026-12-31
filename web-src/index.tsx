// SPDX-License-Identifier: Apache-2.0
/** Interfejs dodatku: `Settings` (Ustawienia → Dodatki) i `Layer` (mikrofon przy polach na każdym ekranie). */
import { api, humanMessage, ui, useCurrentUser } from "@xbpm/sdk";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { VOICE_CHANGED, voiceStatus, type RemoteSettings, type VoiceModel, type VoiceStatus } from "./api";
import { useTexts } from "./texts";
import { MAX_SECONDS, MIN_SECONDS, clampSeconds, loadAutoEnter, saveAutoEnter, type AutoEnter } from "./settings";

export { VoiceLayer as Layer } from "./layer";

/** „Auto Enter po ciszy”: każdy ustawia dla siebie, w tej przeglądarce. */
function AutoEnterSettings() {
  const t = useTexts();
  const { Switch, TextField } = ui;
  const userId = useCurrentUser().user?.id;
  const [value, setValue] = useState(() => loadAutoEnter(userId));
  useEffect(() => setValue(loadAutoEnter(userId)), [userId]);
  const change = (next: AutoEnter) => {
    saveAutoEnter(userId, next);
    setValue(next);
  };
  return (
    <div className="space-y-2">
      <Switch checked={value.enabled} onChange={(enabled) => change({ ...value, enabled })} label={t("auto_enter")} info={t("auto_enter_hint")} />
      {value.enabled && (
          <TextField
            type="number"
            label={t("auto_enter_seconds", { min: String(MIN_SECONDS), max: String(MAX_SECONDS) })}
            value={String(value.seconds)}
            onCommit={(seconds) => change({ ...value, seconds: clampSeconds(seconds) })}
          />
      )}
    </div>
  );
}

const CREDENTIALS = {
  path: "/x/voice/credential-options",
  toItem: (c: { id: string; name: string }) => ({ id: c.id, label: c.name }),
};

/** Gdzie działa model. Widzi i zmienia tylko administrator (`settings.manage`). */
function ServerSettings({ onSaved }: { onSaved: () => void }) {
  const t = useTexts();
  const { Alert, PickerField, TextField } = ui;
  const [value, setValue] = useState<RemoteSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    // bez uprawnienia sekcji po prostu nie ma
    api<RemoteSettings>("/x/voice/settings").then(setValue, () => setValue(null));
  }, []);
  if (!value) return null;
  const save = async (next: { url: string; credential_id: string }) => {
    setProblem(null);
    try {
      setValue(await api<RemoteSettings>("/x/voice/settings", { method: "PUT", body: next }));
      onSaved();
    } catch (e) {
      setProblem(humanMessage(e));
    }
  };
  return (
    <div className="space-y-2">
      <TextField label={t("server_url")} info={t("server_url_hint")} value={value.url} onCommit={(url) => void save({ url, credential_id: value.credential_id })} />
      {value.url && (
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("server_token")}</p>
          <PickerField
            label={t("server_token")}
            source={CREDENTIALS}
            value={value.credential_id ? [value.credential_id] : []}
            onChange={(ids) => void save({ url: value.url, credential_id: ids.filter((id) => id !== value.credential_id).pop() ?? "" })}
            empty={t("server_token_empty")}
            addLabel={t("server_token_pick")}
          />
        </div>
      )}
      {problem && <Alert>{problem}</Alert>}
    </div>
  );
}

export function Settings() {
  const t = useTexts();
  const { Alert, Button, ConfirmDialog } = ui;
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<VoiceModel | null>(null);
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
  const installing = !!status?.installing;
  useEffect(() => {
    if (!installing) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [installing, load]);

  const change = async (method: "POST" | "DELETE", model: string) => {
    setProblem(null);
    try {
      setStatus(await api<VoiceStatus>(`/x/voice/install?model=${model}`, { method }));
      window.dispatchEvent(new Event(VOICE_CHANGED));
    } catch (e) {
      setProblem(humanMessage(e));
    }
  };

  if (!status) return problem ? <Alert>{problem}</Alert> : null;
  return (
    <div className="space-y-3">
      <ServerSettings
        onSaved={() => {
          void load();
          window.dispatchEvent(new Event(VOICE_CHANGED));
        }}
      />
      {(installing || !status.installed) && <p className="text-sm">{installing ? t("installing") : t(status.remote ? "offer_remote" : "offer")}</p>}
      {(problem || status.error) && <Alert>{problem || status.error}</Alert>}
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("models")}</p>
        <ul className="space-y-1">
          {status.models.map((model) => (
            <li key={model.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-sm">{model.label}</span>
              {status.active === model.id ? (
                <span className="text-xs text-muted">{t("active")}</span>
              ) : (
                <Button disabled={installing} onClick={() => void change("POST", model.id)}>
                  {status.installing === model.id
                    ? t("downloading")
                    : model.downloaded
                      ? t("use")
                      : t("download", { mb: String(model.download_mb) })}
                </Button>
              )}
              {model.downloaded && (
                <Button
                  variant="ghost"
                  disabled={installing}
                  aria-label={t("remove", { model: model.label })}
                  title={t("remove", { model: model.label })}
                  onClick={() => setRemoving(model)}
                >
                  <Trash2 size={16} aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">{t(status.remote ? "privacy_remote" : "privacy")}</p>
      </div>
      {status.installed && <AutoEnterSettings />}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("remove", { model: removing?.label ?? "" })}
        message={t("remove_confirm", { model: removing?.label ?? "" })}
        confirmLabel={t("delete")}
        onConfirm={() => {
          if (removing) void change("DELETE", removing.id);
          setRemoving(null);
        }}
      />
    </div>
  );
}
