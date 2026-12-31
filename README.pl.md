# XBPM Voice

Dodatek do [XBPM](https://github.com/XCalibrum/abpm): dyktowanie do pól tekstowych. Mowę rozpoznaje model działający
na serwerze XBPM (NVIDIA Parakeet TDT 0.6B v3, Canary 1B v2 albo Nemotron Unified 0.6B, języki europejskie, w tym polski). Model może też działać na
[własnym serwerze mowy](server/README.md). Nagrania nie są zapisywane, a przy modelu na serwerze XBPM nie opuszczają go.

**Wymaga XBPM 0.4.4 lub nowszego.**

## Instalacja

1. W XBPM (z obsługą dodatków) otwórz **Ustawienia → Dodatki** i kliknij **Zainstaluj Voice** albo zainstaluj
   z pliku [xbpm-voice.zip](https://github.com/XCalibrum/xbpm-voice/releases/latest/download/xbpm-voice.zip).
2. W sekcji **Voice** kliknij **Zainstaluj**, żeby pobrać biblioteki i model (patrz niżej).
3. Mikrofon pokazuje się przy polu, w którym piszesz. Przeglądarka wymaga https albo localhost.

Model zainstalowany, gdy dyktowanie było częścią XBPM, zostaje znaleziony i użyty.

## Modele

Administrator pobiera i przełącza modele w tej samej sekcji. W użyciu jest jeden model dla całego serwera.

| Model | Do pobrania | Język | Czas dla 10 s mowy |
|---|---|---|---|
| Parakeet TDT 0.6B v3 | około 800 MB | model rozpoznaje sam | około 0,5 s |
| Canary 1B v2 | około 1,2 GB | język interfejsu XBPM | około 1,2 s |
| Nemotron Unified 0.6B | około 800 MB | język interfejsu XBPM | około 0,6 s |

Czasy zmierzone na komputerze z 16 wątkami. Na 100 czystych polskich nagraniach (FLEURS dev) wszystkie trzy myliły od
6,3 do 6,5% słów, więc warto sprawdzić je na własnym głosie i mikrofonie.

Nemotron korzysta ze społecznościowego eksportu ONNX
([pisar](https://huggingface.co/pisar/nemotron-unified-asr-0.6b-sherpa-onnx), przypięta rewizja). Język jest wpisywany
w plik modelu, więc zmiana języka wczytuje model od nowa.

## Auto Enter po ciszy

Domyślnie wyłączone. Włącza się w **Ustawienia → Dodatki → Voice** (osobno dla użytkownika i przeglądarki),
z liczbą sekund ciszy od 3 do 60. Po wstawieniu tekstu widać odliczanie, a potem XBPM Voice naciska Enter w polu:
wysyła wiadomość w rozmowie albo formularz z polem jednowierszowym. W polu wielowierszowym, które samo nie wysyła
po Enter, nic się nie wysyła. Dalsza mowa dopisuje tekst i liczy od nowa. Enter nie zostanie naciśnięty po klawiszu,
kliknięciu, przejściu do innego okna lub pola, ręcznej zmianie treści ani bez rozpoznanego tekstu. Mikrofon w czasie
odliczania nadal słucha.

Licencja: [Apache 2.0](LICENSE).
