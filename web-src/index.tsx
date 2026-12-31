// SPDX-License-Identifier: Apache-2.0
/** Interfejs dodatku: `Settings` (Ustawienia → Dodatki) i `Layer` (mikrofon przy polach na każdym ekranie). */
import { api, humanMessage, ui, useCurrentUser } from "@xbpm/sdk";
import { KeyRound, Trash2, X } from "lucide-react";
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

interface Credential {
  id: string;
  name: string;
  kind: string;
}

const CREDENTIALS = {
  path: "/x/voice/credential-options",
  toItem: (c: Credential) => ({ id: c.id, label: c.name }),
};

/** Jak wybór poświadczenia w XBPM: przycisk pokazuje wybrane, wybór w oknie z szukaniem. */
function TokenPicker({ value, onChange }: { value: RemoteSettings; onChange: (id: string) => void }) {
  const t = useTexts();
  const { Button, ChoiceList, PickerDialog } = ui;
  const [open, setOpen] = useState(false);
  const label = t("server_token");
  // nazwę widzi tylko osoba z prawem do poświadczeń, inni sam identyfikator
  const current = value.credential_name ? `${value.credential_name} · ${t(`kind_${value.credential_kind}`)}` : value.credential_id;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex items-center gap-1">
        <Button type="button" aria-label={t("choose", { label })} onClick={() => setOpen(true)} className="h-auto max-w-full justify-start text-left">
          <KeyRound size={14} aria-hidden className="shrink-0" />
          <span className="min-w-0 whitespace-normal break-words">{current || t("server_token_empty")}</span>
        </Button>
        {value.credential_id && (
          <Button variant="ghost" aria-label={t("clear_token")} title={t("clear_token")} onClick={() => onChange("")}>
            <X size={14} aria-hidden />
          </Button>
        )}
      </div>
      <PickerDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        source={CREDENTIALS}
        render={(rows) => (
          <ChoiceList
            label={label}
            value={value.credential_id}
            choices={rows.map((c) => ({ value: c.id, label: c.name, detail: t(`kind_${c.kind}`) }))}
            onChange={(id) => {
              onChange(id);
              setOpen(false);
            }}
          />
        )}
      />
    </div>
  );
}

/** Gdzie działa model. Widzi i zmienia tylko administrator (`settings.manage`). */
function ServerSettings({ onSaved }: { onSaved: () => void }) {
  const t = useTexts();
  const { Alert, TextField } = ui;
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
      {value.url && <TokenPicker value={value} onChange={(credential_id) => void save({ url: value.url, credential_id })} />}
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
