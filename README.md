# XBPM Voice

An add-on for [XBPM](https://github.com/XCalibrum/abpm): dictate into text fields. Speech is recognised by a model
running on the XBPM server (NVIDIA Parakeet TDT 0.6B v3, 25 languages including Polish). Recordings are not stored
and do not leave the server. Polski opis: [README.pl.md](README.pl.md).

**Requires XBPM 0.4.4 or newer.**

## Install

1. In XBPM (with add-on support) open **Settings → Add-ons** and click **Install XBPM Voice**, or install
   [xbpm-voice.zip](https://github.com/XCalibrum/xbpm-voice/releases/latest/download/xbpm-voice.zip) from a file.
2. In the **XBPM Voice** section click **Install** to download the libraries and the model (about 800 MB).
3. A microphone appears next to the field you type in. The browser needs https or localhost.

If dictation was installed while it was part of XBPM, the model is found and reused.

## Development

```
npm install
npm test
npm run pack      # web/index.js and dist/xbpm-voice.zip
```

`tests/test_in_xbpm.py` runs inside XBPM (see the file header). License: [Apache 2.0](LICENSE).
