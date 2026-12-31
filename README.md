# XBPM Voice

An add-on for [XBPM](https://github.com/XCalibrum/abpm): dictate into text fields. Speech is recognised by a model
running on the XBPM server (NVIDIA Parakeet TDT 0.6B v3, Canary 1B v2 or Nemotron Unified 0.6B, European languages including Polish).
The model can also run on [your own speech server](server/README.md).
Recordings are not stored. With a model on the XBPM server they do not leave it. Polski opis: [README.pl.md](README.pl.md).

**Requires XBPM 0.4.4 or newer.**

## Install

1. In XBPM (with add-on support) open **Settings → Add-ons** and click **Install Voice**, or install
   [xbpm-voice.zip](https://github.com/XCalibrum/xbpm-voice/releases/latest/download/xbpm-voice.zip) from a file.
2. In the **Voice** section click **Install** to download the libraries and a model (see below).
3. A microphone appears next to the field you type in. The browser needs https or localhost.

If dictation was installed while it was part of XBPM, the model is found and reused.

## Models

An administrator downloads and switches models in the same section. One model is in use for the whole server.

| Model | Download | Language | Time for 10 s of speech |
|---|---|---|---|
| Parakeet TDT 0.6B v3 | about 800 MB | detected by the model | about 0.5 s |
| Canary 1B v2 | about 1.2 GB | language of the XBPM interface | about 1.2 s |
| Nemotron Unified 0.6B | about 800 MB | language of the XBPM interface | about 0.6 s |

Times were measured on a 16 thread desktop CPU. On 100 clean Polish recordings (FLEURS dev) all three had a word
error rate of 6.3 to 6.5%, so try them with your own voice and microphone.

Nemotron uses a community ONNX export ([pisar](https://huggingface.co/pisar/nemotron-unified-asr-0.6b-sherpa-onnx), a
pinned revision). Its language is written into the model file, so a change of language reloads the model.

## Auto Enter after silence

Off by default. Turn it on in **Settings → Add-ons → Voice** (per user and browser) and choose 3 to 60 seconds of
silence. After the text is inserted a countdown is shown, then XBPM Voice presses Enter in the field: a chat message is
sent, or a form with a single line field is submitted. In a multiline field that does not send on Enter nothing is sent.
Further speech adds text and restarts the count. Enter is not pressed after a key, a click, a switch to another window
or field, a manual edit, or when no text was recognised. The microphone stays on during the countdown.

## Development

```
npm install
npm test
npm run pack      # web/index.js and dist/xbpm-voice.zip
```

`tests/test_in_xbpm.py` runs inside XBPM (see the file header). License: [Apache 2.0](LICENSE).
