# XBPM Voice

Dodatek do [XBPM](https://github.com/XCalibrum/abpm): dyktowanie do pól tekstowych. Mowę rozpoznaje model działający
na serwerze XBPM (NVIDIA Parakeet TDT 0.6B v3, 25 języków, w tym polski). Nagrania nie są zapisywane i nie
opuszczają serwera.

**Wymaga XBPM 0.4.4 lub nowszego.**

## Instalacja

1. W XBPM (z obsługą dodatków) otwórz **Ustawienia → Dodatki** i kliknij **Zainstaluj XBPM Voice** albo zainstaluj
   z pliku [xbpm-voice.zip](https://github.com/XCalibrum/xbpm-voice/releases/latest/download/xbpm-voice.zip).
2. W sekcji **XBPM Voice** kliknij **Zainstaluj**, żeby pobrać biblioteki i model (około 800 MB).
3. Mikrofon pokazuje się przy polu, w którym piszesz. Przeglądarka wymaga https albo localhost.

Model zainstalowany, gdy dyktowanie było częścią XBPM, zostaje znaleziony i użyty.

Licencja: [Apache 2.0](LICENSE).
