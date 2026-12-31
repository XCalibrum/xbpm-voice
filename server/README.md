# Voice speech server

Runs the speech models of the Voice and Talker add-ons on a machine other than the XBPM server. Recordings are not
stored.

## Start

From the repository root, on the speech machine (Docker):

```
echo "VOICE_TOKEN=$(openssl rand -hex 32)" > server/.env
docker compose -f server/compose.yml up -d --build
```

By default the port `8765` listens on `127.0.0.1` only. When XBPM runs on another computer, either use an SSH tunnel
(`ssh -N -L 8765:127.0.0.1:8765 user@speech-machine`) or add `VOICE_BIND=<LAN address>` to `server/.env`. The
traffic (recordings and the token) is plain HTTP, so outside a trusted network put it behind HTTPS or a tunnel.

## Connect XBPM

1. In XBPM add a credential of kind **Token** with the value of `VOICE_TOKEN`.
2. In **Settings → Add-ons → Voice** enter the server address (for example `http://127.0.0.1:8765` with a tunnel) and
   pick the credential.
3. Download a model in the same section. It is stored on the speech machine.

Clear the address to run the model on the XBPM server again.

## Connect Talker

In **Settings → Add-ons → Talker**, section **Local mode**, enter the same address, pick the same credential and save.
Then install Supertonic (the voice) and speech recognition there. Talker recognises speech with the model that is
turned on for Voice. After an update of the server rebuild the image (`docker compose ... up -d --build`).

## Stop and remove

```
docker compose -f server/compose.yml down        # stop
docker compose -f server/compose.yml down -v     # stop and delete downloaded models
```

The server runs on the CPU and may use all cores for the second or so a recording takes. `VOICE_CPUS` sets a limit,
but a limit below the number of cores slows recognition down several times, because the library still starts a thread
for every core.
