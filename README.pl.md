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

## Auto Enter po ciszy

Domyślnie wyłączone. Włącza się w **Ustawienia → Dodatki → XBPM Voice** (osobno dla użytkownika i przeglądarki),
z liczbą sekund ciszy od 3 do 60. Po wstawieniu tekstu widać odliczanie, a potem XBPM Voice naciska Enter w polu:
wysyła wiadomość w rozmowie albo formularz z polem jednowierszowym. W polu wielowierszowym, które samo nie wysyła
po Enter, nic się nie wysyła. Dalsza mowa dopisuje tekst i liczy od nowa. Enter nie zostanie naciśnięty po klawiszu,
kliknięciu, przejściu do innego okna lub pola, ręcznej zmianie treści ani bez rozpoznanego tekstu. Mikrofon w czasie
odliczania nadal słucha.

Licencja: [Apache 2.0](LICENSE).
