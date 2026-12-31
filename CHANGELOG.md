# Changelog

## 0.5.0
- The speech server also generates speech (Supertonic), so the Talker add-on can use it. Rebuild the server image.

## 0.4.0
- The speech model can run on another machine: a speech server (`server/`) and its address and token in the add-on settings.

## 0.3.1
- The add-on is shown in XBPM as "Voice".

## 0.3.0
- Choice of speech model: NVIDIA Canary 1B v2 next to Parakeet. Canary is told the language of the interface instead of guessing it, and is about twice as slow.
- NVIDIA Nemotron Unified 0.6B as a third model (runs on sherpa-onnx).
- A model is removed with a trash icon.

## 0.2.0
- Auto Enter after silence: optional, per user, off by default. Visible countdown, stopped by speech, a key, a click or a focus change.

## 0.1.0
- XBPM Voice moved out of XBPM into an add-on. A model installed earlier is reused.
