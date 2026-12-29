# Kanban GameDev · 0.13.0

Lokalna tablica zadań dla Ciebie i agentów Codexa. Kliknij **Start** na karcie albo napisz w rozmowie **„Zrób najpilniejsze zadanie z To Do”**. Do rozmowy wrócisz z karty przez **Otwórz wątek**, również po zakończeniu pracy.

[**Pobierz ZIP**](https://github.com/morfidon/kanban-gamedev/archive/refs/heads/main.zip) · [Instalacja](#instalacja-na-windowsie) · [Pomysły](#pomysły-i-burza-mózgów) · [12 funkcji](#narzędzia-do-pracy-nad-grą) · [Skróty](#skróty) · [Polecenia](#co-napisać-w-codexie) · [Aktualizacja](#aktualizacja)

![Tablica z przykładowymi zadaniami gry i przyciskiem Start](preview.png)

## 0.13.0 · Odzyskiwanie pracy po awarii

Po restarcie Windowsa uruchom **Board.cmd** lub otwórz tablicę w Codexie. Dla zadań uruchomionych z tablicy od wersji 0.13.0 Kanban sprawdza, czy proces prowadzący sesję nadal istnieje. Serwer WWW ponawia kontrolę co 30 sekund.

1. W **Wymaga Twojej uwagi** wybierz **Przerwana sesja**. Karta zostaje w In Progress z rezerwacją. W historii znajdziesz ostatnie zapisane notatki oraz informacje o katalogu i gałęzi, jeśli powstał worktree.
2. Użyj **Otwórz wątek** i sprawdź stan plików. Utrata połączenia z procesem Kanbana nie przesądza, czy agent zakończył pracę. Jeśli proces naprawdę się zatrzymał, **Przywróć** zwolni rezerwację i cofnie kartę do To Do. Nowy start w trybie worktree tworzy osobny katalog. Najpierw zabezpiecz zmiany z poprzedniego.
3. Otwórz **Kolejkę**. Opcja **Wybierz pozostałe** pozwala przejrzeć oczekujące karty o nadal aktualnej wersji. Sprawdź model, limity i filtr ryzyka, a potem uruchom serię. Kanban nie powtarza automatycznie żadnego zadania.

Cloud z zapisanym identyfikatorem nadal podlega monitorowaniu. Jeśli połączenie zniknęło podczas wysyłania, sprawdź w Cloud, czy zadanie dotarło. Rezerwacje utworzone bezpośrednio przez MCP pozostają pod kontrolą agenta. Wykrywanie używa nazwy komputera i identyfikatora procesu. Przy ponownym użyciu numeru przez inny proces albo braku uprawnień znacznik przerwania może się nie pojawić.

**Szkice** formularzy, dodatkowego promptu i pomysłów zapisują się lokalnie w profilu przeglądarki. Otwórz ten sam formularz w tym samym projekcie. Dla edytowanych kart musi zgadzać się wersja. Po zapisie szkic znika. Tekst pozostaje na urządzeniu w postaci jawnej, więc nie wpisuj sekretów. Pliki dołącz ponownie. Jeśli host blokuje trwałą pamięć, szkice przetrwają tylko w otwartym widoku.

Test `node tests/recovery.mjs` wymusza zamknięcie procesu w trakcie pracy symulowanego agenta w tymczasowym repozytorium Git. Sprawdza zachowanie wątku, blokady, worktree i kolejki oraz ponowne otwarcie bazy. Odzyskiwanie obejmuje zapisany stan. Nie odtwarza pamięci modelu ani niezapisanych plików edytora.

## 0.12.1 · Odczyt archiwum z SQLite

Przy otwarciu tablicy bez filtra SQLite zwraca dla ukończonej karty liczbę zdarzeń i ostatni wpis zatwierdzenia lub ukończenia. Gdy takiego wpisu brakuje, zwraca ostatnie zdarzenie. Aplikacja pomija parsowanie pozostałych zdarzeń tych kart w JavaScript. Otwieranie karty, wyszukiwanie, aktualizacje przyrostowe i pełne odczyty MCP zachowują wcześniejsze działanie.

| Liczba kart | Wpisy na kartę (maks.) | Poprzedni odczyt | Skrócony odczyt |
|---:|---:|---:|---:|
| 11 500 | 2 | 107,5 ms | 76,7 ms |
| 2 000 | 50 | 152,3 ms | 59,3 ms |

Mediany siedmiu naprzemiennych prób w jednym uruchomieniu `node tests/archive.mjs`. Baza SQLite w pamięci, 90% kart ukończonych. Pomiar obejmuje przygotowanie danych po stronie serwera, bez HTTP i renderowania.

W [GitHub Actions](https://github.com/morfidon/kanban-gamedev/actions/workflows/performance.yml) podsumowanie każdego przebiegu pokazuje start serwera z migracją testowej bazy, czas od nawigacji do wykrycia widocznej kolumny, długość pierwszego żądania API i czas od odpowiedzi do wykrycia kolumny. Dwa ostatnie pomiary zawierają się w czasie otwarcia tablicy.

## 0.12.0 · Wyszukiwanie i praca wielu agentów

- **Board.cmd** pobiera skrót historii ukończonej karty przy otwarciu tablicy bez filtra. Pełną historię pobiera po otwarciu karty. Serwer nadal odczytuje zdarzenia z SQLite. MCP zachowuje pełne dane.
- Pierwsze wyszukiwanie obejmuje też dawne notatki. Przy ponad 2000 zadaniach i odroczonych historiach Web Worker pobiera zdarzenia i buduje indeks archiwum. Po dopisaniu znaku przeszukuje poprzednie wyniki. Zmiany kart uwzględnia lokalny indeks. Zmiana projektu lub minuta bez zapytania zwalnia worker. Bez obsługi workerów wyszukiwanie działa w głównym wątku.
- Przy ponad 250 wynikach w Completed dalsze grupy wypełniają się podczas przewijania i nawigacji klawiaturą. Niezmienione karty pomijają aktualizację potomnych elementów DOM. Pamięć ustawień i stanów rozwinięcia grup ma limit po 512 wpisów.
- Tablica łączy powiadomienia o zmianach przed odświeżeniem klatki. Podczas przeciągania czeka na zakończenie ruchu. Ukryta karta przeglądarki bez powiadomień dźwiękowych rozłącza SSE i wznawia synchronizację po powrocie.

### Test obciążeniowy

Syntetyczna tablica z 50 000 kart i 100 000 zdarzeń, Linux i Chromium. W dwóch uruchomieniach mediany serii 20 równoległych zapisów HTTP wyniosły 28 i 82 ms. To symulacja pracy agentów. Test nie uruchamia 20 modeli.

| Pomiar przy 50 000 kart | Bez workera | Z workerem |
|---|---:|---:|
| Najdłuższy odstęp między wywołaniami timera 16 ms | 395 ms | 134 ms |
| Mediana filtrowania z pięciu zapytań | 121 ms | 57 ms |
| Pierwsze zapytanie z budową indeksu | 744 ms | 789 ms |

Każda kolumna pochodzi z jednego przebiegu. Na 11 500 kart mediany w kolejnych próbach z workerem wynosiły od 38 do 104 ms. Wynik poniżej 41 ms pozostaje celem. Przy 9600 przyspieszonych odświeżeniach z przełączaniem projektów na 50 000 kart liczba elementów DOM utrzymała się na poziomie 3893. Sterta JS po wymuszonym odśmiecaniu wzrosła z 26,75 do 27,31 MB. Pomiar obejmuje główny kontekst strony.

<details>
<summary>Jak odtworzyć testy i sprawdzić limity</summary>

Zamknij Board.cmd. Polecenia dla Bash wymagają Node.js 24, playwright-core i Chromium. Testy tworzą tymczasowe bazy.

```bash
node tests/flow.mjs
BUDGET=1 STRESS=1 node tests/writes.mjs
BUDGET=1 LIVE=1 STRESS=1 SOAK=quick node tests/scale.mjs
```

Bez STRESS test używa 11 500 kart. SOAK=quick wykonuje 96 odświeżeń, SOAK=fast wykonuje 9600 przyspieszonych, a SOAK=8h rozkłada je na osiem godzin. BUDGET=1 sprawdza m.in. rozmiar odpowiedzi poniżej 64 KiB, serię zapisów poniżej 1500 ms i medianę wyszukiwania poniżej 150 ms lub 300 ms dla większej tablicy. To progi alarmowe dla różnych środowisk testowych.

</details>

## 0.11.0 · Aktualizacje dużych tablic

SQLite zapisuje karty i historię osobno. Po pierwszym pełnym odczycie **Board.cmd** pobiera zmienione karty i odświeża powiązane konflikty plików. Powiadomienia SSE działają także przy zapisie z osobnego procesu MCP. Gdy połączenie się urwie, tablica wraca do okresowego sprawdzania zmian. MCP zachowuje pełną historię.

Notatki aktualizują się w miejscu. Na dużych tablicach przeglądarka może pomijać renderowanie kart poza ekranem. Aplikacja ogranicza też animacje poza widokiem i krótko przechowuje listy projektów, modeli i recenzentów.

### Pomiary na 11 500 kartach

Linux i Chromium, 500 zadań To Do, 1000 pomysłów i 10 000 ukończonych zadań. Mediany z trzech serii HTTP i siedmiu aktualizacji w przeglądarce.

| Pomiar | 0.10.0 | 0.11.0 |
|---|---:|---:|
| 10 równoległych zapisów notatek | 711 ms | 18 ms |
| Odczyt po zapisie wraz z parsowaniem JSON | 172 ms | 10 ms |
| Rozmiar odpowiedzi po zapisie | 4 361 555 B | 9 469 B |
| Odświeżenie po jednej zmianie wraz z układem strony | 289 ms | 21 ms |

Czas odświeżenia pomija oczekiwanie na powiadomienie. Pierwszy pełny odczyt zajął 278 i 286 ms w pojedynczej próbie bez migracji. W tym przebiegu filtrowanie zwolniło z 41 do 119 ms. Wyniki dotyczą lokalnego testu na danych syntetycznych.

Testy można powtórzyć przez `node tests/migrate.mjs`, `node tests/writes.mjs` i `LIVE=1 node tests/scale.mjs` (Bash, Chromium i Playwright). Przed aktualizacją przeczytaj [instrukcję migracji](#aktualizacja).

## 0.10.0 · Czytelność i wydajność

- Zamknięcie panelu zachowuje szkic w pamięci otwartej karty przeglądarki. Dotyczy m.in. zadania, pomysłu w edycji, dodatkowego promptu, decyzji, pomiaru i opisu playtestu. Ponowne otwarcie tego samego formularza przywraca tekst, jeśli wersja źródłowa jest nadal aktualna. Od 0.13.0 szkice można również odzyskać po przeładowaniu strony. Plik dołącz ponownie.
- Przy dodawaniu zadania domyślny obszar pochodzi z bieżącego filtra lub ostatnio zapisanego zadania. Podwójne zgłoszenie identycznego aktywnego zadania wskazuje numer istniejącej karty.
- Agent wybierający dowolne zadanie omija konflikty plików. Zwolnienie czynnej rezerwacji wymaga aktualnej wersji karty. Odczyt MCP nadal zawiera pełną historię.
- W widoku WWW zwinięte grupy Completed tworzą karty dopiero po rozwinięciu. Gdy stan się nie zmienił, serwer odpowiada HTTP 204. W 0.10.0 po zmianie pobierana była pełna tablica.

<details>
<summary>Pomiary w Chromium i sposób powtórzenia testu</summary>

Mediany z trzech uruchomień tego samego testu na Linuksie. Baza testowa zawierała 500 zadań To Do, 1000 pomysłów i 10 000 ukończonych zadań ze starszych dni. Czas otwarcia mierzono do wykrycia pierwszej widocznej kolumny. Dla odświeżania i filtrowania każde uruchomienie zawierało pięć pomiarów.

| Pomiar | 0.9.0 | 0.10.0 |
|---|---:|---:|
| Otwarcie tablicy | 1506 ms | 505 ms |
| Odświeżenie bez zmian | 416 ms | 16 ms |
| Filtrowanie | 208 ms | 52 ms |
| Rozmiar treści odpowiedzi bez zmian | 4 355 785 B | 0 B |
| Elementy article po otwarciu | 10 500 | 500 |

W osobnym teście 9600 kolejnych odświeżeń po filtrowaniu liczba elementów DOM wynosiła 1111 na początku i na końcu. Po wymuszonym odśmiecaniu zajętość sterty JS wzrosła o ok. 52 kB. Test był przyspieszony. Wyniki dotyczą tej próbki, zależą od sprzętu i nie obejmują natywnej aplikacji Codex.

Do testów WWW zamknij Board.cmd, zainstaluj lokalnie playwright-core oraz Chromium i ustaw CHROMIUM_PATH na ścieżkę przeglądarki. Uruchom `node tests/flow.mjs` i `node tests/scale.mjs`. Zmienna środowiskowa `SOAK=1` włącza dodatkowe 9600 cykli. Testy tworzą osobne bazy tymczasowe.

</details>

## Ruch kart i powrót do tablicy

<details>
<summary>Zobacz animację przepływu zadania (GIF, przykładowy agent)</summary>

![Karta przechodzi z To Do do In Progress, pokazuje notatkę i trafia do Completed](docs/images/flow.gif)

</details>

W **Ustawieniach → Animacje** wybierz tryb dla projektu. Domyślny **Subtelny** pokazuje, dokąd trafiła karta. **Dynamiczny** dodaje sprężystość, **Minimalny** ogranicza przejścia do krótkiego przenikania, a **Wyłączony** usuwa ruch. Systemowe ograniczenie ruchu ma pierwszeństwo.

- Po powrocie do otwartej tablicy z Godota kliknij **Po powrocie**, żeby zobaczyć zmienione zadania. Podsumowanie porównuje stan przed utratą aktywności i po odświeżeniu. W widoku osadzonym zależy od sygnału widoczności przekazywanego przez hosta. Zamknięcie lub przeładowanie strony usuwa punkt odniesienia.
- Pulsująca kropka oznacza status **In Progress**. Informacje o pracy pochodzą z ostatniego odświeżenia. Podświetlenie kończy się przy błędzie pobierania danych. Kliknięcie alertu pokazuje szczegóły i wskazuje kartę, jeśli jest widoczna.
- Po zapisaniu pomysł trafia do sekcji nad zadaniami. Gdy AI dobierze kategorię, karta zmienia grupę. Przeciągnięcie do **To Do** pokazuje miejsce wynikające z priorytetu. Możesz od razu wykonać kolejną czynność.

## Codzienna praca

**Ctrl + K** wyszukuje polecenia, zapisane projekty, zadania i pomysły. Menu z lewej możesz zwinąć do ikon. Na telefonie przewijaj je w poziomie. Szczegóły otwierają się z prawej. W **Ustawieniach** znajdziesz widok kompaktowy, automatyczną kategoryzację i dźwięk nowych alertów (domyślnie wyłączony). Preferencje widoku i filtry są lokalne dla projektu.

**F** zostawia szybkie dodawanie pomysłów, alerty, trwające prace i najwyżej trzy gotowe zadania według priorytetu, bez konfliktów i audytów. Tryb skupienia pomija filtry tablicy. Wróć przez **F** lub **Esc**.

![Tryb skupienia na testowym projekcie](docs/images/focus.png)

**Wymaga Twojej uwagi** pojawia się przy blokadach, Review i konfliktach plików. Kliknij alert, żeby otworzyć kartę. W **Agenci** znajdziesz też odnośniki do wątków. Czas na karcie liczy się od przejęcia zadania. Lokalny wątek może pokazać ostatnią notatkę i liczbę różnych ścieżek z zakończonych zdarzeń edycji Codexa. Zmiany przez terminal mogą się nie liczyć.

![Alert o blokadzie na przykładowej tablicy](docs/images/attention.png)

- Kliknij dwukrotnie tytuł w **To Do**, wpisz nowy i naciśnij Enter. Esc anuluje edycję.
- **Ctrl + Z** cofa ostatnią obsługiwaną zmianę w tej sesji, np. edycję, archiwizację lub przeniesienie pomysłu. Zmiana karty przez agenta blokuje cofnięcie. Skrót nie wycofuje zmian w plikach gry.
- **Completed** rozwija dzisiejsze zadania. W szczegółach ukończonej karty wpisz wersję gry i zapisz. W kolumnie wybierz **Grupuj według wersji**. **Lista zmian** przygotuje do skopiowania tytuły i numery kart z wybranej grupy, z uwzględnieniem filtrów.

## Od pomysłu do testu w grze

![Audyt, wybór propozycji w Inbox, kolejka i ocena zmian](docs/images/praca.svg)

| Co chcesz zrobić? | Gdzie kliknąć? |
|---|---|
| Sprawdzić ostatnie 30 commitów | [Niedokończone](#10-niedokończone) → [Inbox](#2-inbox) |
| Wybrać recenzenta i ustalić zasady gry | [Agenci](#1-agenci) · [Decyzje](#3-decyzje) |
| Zapisać uwagę bez wychodzenia z gry | [Playtest](#4-playtest) · `Ctrl + Alt + K` |
| Puścić serię drobnych poprawek | [Quick Wins](#6-quick-wins) → [Kolejka](#9-kolejka) · [Konflikty](#7-konflikty) |
| Ocenić wynik | [Przed / po](#8-przed-i-po) · [Wydajność](#12-wydajność) |
| Sprawdzić, co zostało do zrobienia | [Funkcje](#11-funkcje) · [Pytania po zakończeniu](#5-co-jeszcze-sprawdzić) |

## Instalacja na Windowsie

Potrzebujesz [Node.js 24 LTS](https://nodejs.org/), zalogowanego [Codex CLI](https://developers.openai.com/codex/cli/) z poleceniem `codex plugin` oraz Git, jeśli chcesz tworzyć worktree.

1. Rozpakuj ZIP do stałego folderu i uruchom **Install.cmd**.
2. Uruchom Codexa ponownie. Otwórz repo gry i wpisz w nowej rozmowie **„Użyj game-tasks. Pokaż tablicę dla bieżącego folderu projektu”**.
3. Jeśli w Codexie nie widzisz tablicy lub przycisk Start nie działa, uruchom **Board.cmd**. [Widok w przeglądarce](http://127.0.0.1:47631) korzysta z tej samej lokalnej bazy.

## Jak wybrać projekt z Codexa?

Kliknij **+ Projekt** i wybierz grę z listy albo wpisz część nazwy lub ścieżki i naciśnij Enter. Istniejąca tablica otworzy się razem z kartami. Nowa powstanie po kliknięciu. Przy identycznych nazwach folderów kolejna tablica dostanie numer.

<img src="docs/images/recent.png" width="510" alt="Wyszukiwanie w ostatnich projektach Codexa na przykładowych danych">

- **Skąd ta lista?** Kanban pobiera do 60 projektów z maksymalnie 1000 ostatnich lokalnych wątków bieżącego konta. Pomija niedostępne katalogi. Nazwy pochodzą z folderów lub powiązanych tablic i mogą różnić się od nazw w menu Codexa.
- **Worktree** tej samej gry prowadzą do tablicy głównego repo. Osobne katalogi z `project.godot` mają własne tablice.
- **Powrót do pracy.** Przeglądarka pamięta ostatnią tablicę. Folder przekazany przez Codexa lub przeciągnięty na Board.cmd ma pierwszeństwo.
- **Brakuje gry?** Kliknij **+ Inny folder** i wpisz ścieżkę. Ustawienia istniejącej tablicy otworzysz przez **⚙**.

## Pomysły i burza mózgów

Naciśnij **I**, wpisz „A gdyby z jaskini było widać następną planetę?” i wciśnij **Enter**. Pomysł zapisze się od razu w osobnym rzędzie nad zadaniami. Nie zmieni postępu gry. Agent pobierający zadanie z To Do go pominie.

- Rozwiń **Pomysły**, żeby podejrzeć do trzech ostatnich notatek. **Zobacz wszystkie** otworzy pełny widok z filtrem i archiwum. Możesz przeciągnąć aktywny pomysł do **To Do**.
- **Przypomnij starszy** przechodzi kolejno przez dziesięć najdawniej aktualizowanych pomysłów. **Inspiracja AI** losuje pomysł i pokazuje jego warianty lub tworzy nowe, jeśli ich jeszcze nie ma.
- **Ocena AI** przy rozwinięciu zawiera przewidywaną wartość dla gracza, koszt, ryzyko i zgodność z decyzjami. Model może wskazać podobne notatki oraz zaproponować wspólną mechanikę. Sam decydujesz, czy rozwinąć połączenie.
- **Kategoria AI** domyślnie grupuje notatki według tematu. Kliknij treść i **Edytuj**, żeby poprawić kategorię lub wpisać własną. Gwiazdką wyróżnisz ulubione pomysły. Z archiwum możesz je przywrócić.
- **Rozwiń** proponuje mały prototyp, pełną wersję i alternatywę. Każdy wariant ma test w grze. Wybierz **Połącz z innym pomysłem**, żeby poszukać wspólnej mechaniki. Druga notatka pozostanie na tablicy.
- **→ To Do** przenosi oryginał lub wybrany wariant. Karta zachowuje numer i pierwotny pomysł. Uruchomienie agenta wymaga osobnego kroku.

<img src="docs/images/ideas.png" width="480" alt="Trzy warianty pomysłu z testami w grze">

Na zrzucie widać przykładową odpowiedź testową. Funkcje AI korzystają z zalogowanego Codex CLI i zużywają limit konta. Przy sortowaniu model otrzymuje treść notatek, ich numery i listę kategorii. Przy rozwijaniu dostaje pomysł, ewentualną drugą notatkę, decyzje projektowe oraz numery i początki maksymalnie 30 innych aktywnych pomysłów (do 240 znaków każdy, najpierw ta sama kategoria). W **Ustawieniach** wyłącz **Kategoria AI dla pomysłów**, żeby zapisywać pomysły bez automatycznego wysyłania. Gdy AI nie odpowie, notatka pozostanie na tablicy.

## Jak uruchomić zadanie

Dodaj kartę przez **＋ Zadanie**. Wpisz tytuł i po czym poznasz, że zadanie jest gotowe. Jeśli zależy od innych kart, podaj ich numery po przecinku. **Start** pojawi się po ukończeniu wszystkich zależności.

Kliknij **Start**. Kursor trafi do pola **Dodatkowy prompt**. Możesz dopisać np. „Porównaj FPS przed i po zmianie na tym samym zapisie gry”. Ten tekst trafi tylko do nowego wątku.

![Start z osobnym worktree i włączonym Persistent mode](launch-preview.png)

| Ustawienie | Jak działa |
|---|---|
| **Model** i **Thinking** | Dostępne opcje pochodzą z lokalnego Codexa. Przeglądarka pamięta ostatni wybór dla projektu. Przy pierwszym starcie formularz preferuje Astrę 6.3 i light lub low, jeśli są dostępne. |
| **Local** | Agent pracuje w folderze projektu. To ustawienie domyślne. |
| **Worktree** | Tworzy gałąź z bieżącego commita w osobnym katalogu. Przydatne, gdy kilka wątków zmienia kod równolegle. Niezacommitowane zmiany zostają w oryginalnym folderze. |
| **Cloud** | Eksperymentalne uruchomienie na zdalnej gałęzi przez Codex CLI. |
| **Persistent mode** | Ustawia cel Codexa `/goal` dla jednej karty. Agent może pracować przez kolejne tury. Wymaga obsługi celów i może zużyć więcej limitu. |

Przy każdym starcie wybrany jest Local, a Persistent mode jest wyłączony. Jeśli masz podłączonych recenzentów, rozwiniesz ich listę przez **+ Agent**. Kliknij **Uruchom** lub naciśnij **Ctrl + Enter**. Formularz zamknie się, a na tablicy pojawi się link do wątku.

**Zostaw uruchomiony proces, z którego wystartowało zadanie** — Board.cmd lub host pluginu. Po jego zamknięciu tablica nie wznowi automatycznie śledzenia wyniku.

<details>
<summary>Jak uruchomić zadanie w Cloud?</summary>

1. W **⚙ → Codex Cloud** wpisz ID środowiska przypisanego do repozytorium gry. Wymagany jest zalogowany Codex CLI z obsługą `codex cloud exec` i `codex cloud status`.
2. Upewnij się, że bieżąca gałąź jest dostępna zdalnie. Kanban nie wysyła lokalnych zmian ani nie wykonuje git push.
3. **Start → Cloud** pokazuje środowisko i nazwę gałęzi. **Wyślij do Cloud** przekazuje tytuł, opis, listę plików, decyzje projektu i dodatkowy prompt. Ustawienia lokalnego modelu, Thinking, recenzenci i Persistent mode nie są przekazywane.

<img src="docs/images/cloud.png" width="460" alt="Uruchomienie zadania Cloud na testowej gałęzi dev">

Po odebraniu identyfikatora tablica zapisuje link do zadania. Co 30 sekund sprawdza jego status, gdy działa proces Kanbana. Rozpoznany wynik trafia do Review, niepowodzenie do Blocked. Przy nieznanym formacie odpowiedzi sprawdź wynik w Cloud i użyj **Przekaż do Review**. Przywrócenie karty nie zatrzymuje zadania w chmurze. Zmiany nie są automatycznie pobierane ani scalane. Kolejka i audyt historii działają lokalnie.

Integracja została przetestowana z symulowanym CLI. Jeśli Windows nie znajduje polecenia, ustaw zmienną `CODEX_TASKS_CLI` na pełną ścieżkę do `codex.exe`.

</details>

<details>
<summary>Jak dwa zadania korzystają z osobnych worktree?</summary>

![Dwa worktree utworzone z HEAD, każde z własną oceną](docs/images/worktree.svg)

Oba zadania zaczynają od tego samego commita, jeśli między startami nie zmienisz HEAD. Jeśli drugie wymaga wyniku pierwszego, dodaj zależność i przed jego uruchomieniem scal potrzebne zmiany do gałęzi bazowej.

</details>

## Skróty

| Klawisz | Działanie |
|---|---|
| `F2` | Zmień tytuł zaznaczonej karty To Do |
| `Ctrl + K` lub `⌘ + K` | Znajdź polecenie, projekt lub kartę |
| `Ctrl + Z` lub `⌘ + Z` | Cofnij ostatnią obsługiwaną zmianę |
| `F` | Tryb skupienia |
| `?` | Pomoc klawiatury |
| `I` | Wpisz pomysł, zatwierdź Enterem |
| `N` | Nowe zadanie |
| `/` | Szukaj po tytule, agencie lub commicie |
| `Ctrl + Enter` lub `⌘ + Enter` | Uruchom wątek z formularza |
| `Esc` | Zamknij okno |

## Co napisać w Codexie

- **Dodaj pomysł** — „Dodaj do To Do sprawdzenie HUD w 1280 × 800. Obszar UI, priorytet P1. Na razie niczego nie zmieniaj”.
- **Wybierz z kolejki** — „Zrób najpilniejsze dostępne zadanie z obszaru Audio”.
- **Rozdziel pracę** — „Wybierz trzy niezależne zadania i przydziel je osobnym agentom. Unikaj zmian w tych samych plikach”.
- **Sprawdź efekt** — „Pokaż, co dziś ukończono, wyniki testów i linki do rozmów”.

W rozmowie agent aktualizuje kartę przez MCP. Po uruchomieniu przyciskiem **Start** robi to tablica na podstawie raportu agenta. Samo dodanie karty nie uruchamia pracy.

## Jak sprawdzić wynik

Kliknij kartę, żeby zobaczyć historię, raport i ewentualny commit. **Otwórz wątek** prowadzi do lokalnej rozmowy przez `codex://threads/UUID`. Link wymaga dostępnego wątku i klienta obsługującego ten protokół.

| Status | Co dalej |
|---|---|
| **To Do** | P0 ma pierwszeństwo przed P4. Przy tym samym priorytecie pierwsza jest starsza karta. |
| **In Progress** | Agent zarezerwował kartę. Inny agent nie może jej przejąć. |
| **Blocked** | Sprawdź w historii, czego brakuje. Po rozwiązaniu problemu wybierz **Przywróć**. |
| **Review** | Oceń wynik w grze, np. animację. Wybierz **Akceptuj** lub **Przywróć**. Tu trafia też niejednoznaczny raport. |
| **Completed** | Agent zgłosił wykonanie lub zaakceptowałeś wynik. Tablica sama nie weryfikuje testów. |

**Przywróć** zwalnia rezerwację i zachowuje historię. Jeśli agent nadal pracuje, zatrzymaj go przed ponownym uruchomieniem karty.

## Aktualizacja

1. Poczekaj na zakończenie zadań. Zamknij **Board.cmd**, Codexa i pozostałe procesy MCP korzystające z bazy.
2. Skopiuj katalog danych (domyślnie `~/.codex-tasks`) w bezpieczne miejsce. Pobierz nowe pliki aplikacji do tego samego katalogu instalacyjnego i uruchom **Install.cmd**.
3. Uruchom Codexa i opcjonalnie **Board.cmd**. Przy pierwszym otwarciu starej bazy wersja 0.11.0 automatycznie tworzy i sprawdza kopię `tasks.db.pre-0.11-<UUID>.db` obok bazy. Kopia zawiera też poufne dane. Zachowaj ją lokalnie.

**Powrót do 0.10.0** wymaga starego formatu bazy. Zamknij procesy jak w kroku 1, zachowaj osobno cały aktualny katalog danych i przywróć katalog sprzed migracji wraz ze starą wersją aplikacji. W przywróconej kopii zabraknie zmian dokonanych po migracji.

<details>
<summary>Gdzie są dane i gałęzie?</summary>

- Baza SQLite znajduje się w `~/.codex-tasks/tasks.db`. Możesz zmienić katalog przez `TASK_HOME`. Ustaw tę samą wartość dla wszystkich procesów. Baza pozostaje na komputerze. Funkcje AI przekazują wybrane dane do Codexa.
- Historia karty zawiera ścieżkę worktree, gałąź i commit początkowy. Listę katalogów pokaże `git worktree list`. Tablica nie scala gałęzi ani nie usuwa worktree.
- Widok WWW działa na `127.0.0.1:47631` dla jednego użytkownika. Nie udostępniaj portu w sieci.
- Odinstalowanie przez `codex plugin remove codex-tasks@game-studio` pozostawia bazę na dysku.

</details>

<details>
<summary>Instalacja ręczna i testy</summary>

W katalogu repozytorium wykonaj kolejno

~~~sh
codex plugin marketplace add .
codex plugin add codex-tasks@game-studio
codex mcp get game_tasks
node test.mjs
node plugins/codex-tasks/tasks.mjs --web
~~~

Sprawdzono lokalny interfejs WWW, rezerwacje MCP, tworzenie worktree w Git i pobieranie modeli. Uruchamianie wątku i wieloturowy cel przetestowano na symulowanym serwerze. Natywny widok MCP Apps, skrypty Windows (w tym globalny skrót Playtest) i otwieranie rozmów wymagają sprawdzenia na docelowej instalacji.

</details>

## Narzędzia do pracy nad grą

Zrzuty pokazują lokalną tablicę z przykładowymi zadaniami, testowym modelem i fikcyjnymi wynikami pomiarów. Kliknij obraz, żeby zobaczyć szczegóły.

[Agenci](#1-agenci) · [Inbox](#2-inbox) · [Decyzje](#3-decyzje) · [Playtest](#4-playtest) · [Testy](#5-co-jeszcze-sprawdzić) · [Quick Wins](#6-quick-wins) · [Konflikty](#7-konflikty) · [Przed i po](#8-przed-i-po) · [Kolejka](#9-kolejka) · [Audyt](#10-niedokończone) · [Funkcje](#11-funkcje) · [Wydajność](#12-wydajność)

### 1. Agenci

**Start → + Agent** pozwala wybrać recenzenta lub workflow. W przykładzie agent sprawdza, co stanie się ze 100 sztukami rudy, jeśli huta pomieści tylko 20. Audyt działa w trybie odczytu. „Automatyczny” pozostawia zwykły tryb pracy.

<a href="docs/images/01-agenci.png"><img src="docs/images/01-agenci.png" width="500" alt="Wybór recenzenta Feature Completeness i dodatkowe pytanie o pojemność huty"></a>

<details>
<summary>Jak podłączyć repo agentów?</summary>

Pobierz [ai-agent-gamedev](https://github.com/morfidon/ai-agent-gamedev). Dla Board.cmd umieść katalog `ai-agent-gamedev` obok `kanban-gamedev`. Dla pluginu zainstalowanego w pamięci podręcznej ustaw zmienną użytkownika `GAME_AGENTS` na pełną ścieżkę do zaufanej kopii i uruchom Codexa ponownie. Lista pochodzi z lokalnych plików Markdown. Workflow dołącza instrukcje agentów wymienionych po identyfikatorze.

</details>

### 2. Inbox

„Sprawdź przekazywanie rudy z pociągu do huty. Dodaj do Inbox tylko problemy z dowodami”. Przeczytaj ocenę agenta i dodaj uwagę przez **Omów**, zaakceptuj do kolejki lub odrzuć. Pewność to szacunek agenta. Powtarzające się tytuły są odrzucane po normalizacji. Raport z przycisku Start importuje do 20 poprawnych wierszy INBOX.

<a href="docs/images/02-inbox.png"><img src="docs/images/02-inbox.png" width="500" alt="Dwie propozycje z oceną ryzyka, wpływu i pewności"></a>

### 3. Decyzje

Zapisz np. „W solo da się ukończyć budowę statku bez pomocy drugiego gracza”. Każdy nowy wątek z tablicy otrzyma decyzje swojej gry. Są też dostępne przez MCP.

<a href="docs/images/03-decyzje.png"><img src="docs/images/03-decyzje.png" width="500" alt="Trzy decyzje projektowe dotyczące gry solo i transportu"></a>

### 4. Playtest

Wybierz **Playtest** i zapisz obserwację z opcjonalnym PNG lub JPEG (do 8 MB). Karta zawiera datę, wersję z Git i commit, jeśli folder jest powiązany. Na Windowsie uruchom Board.cmd i osobno **Playtest.cmd**, wpisz nazwę projektu. **Ctrl + Alt + K** przechwytuje cały ekran główny. Wpisz uwagę lub użyj Win + H. Anulowanie odrzuca zrzut. Zamknij okno skryptu, by wyłączyć skrót. Zrzuty są w lokalnej bazie, poza repo.

<a href="docs/images/04-playtest.png"><img src="docs/images/04-playtest.png" width="500" alt="Notatka z playtestu z dołączonym obrazem"></a>

[↑ Wróć do listy funkcji](#narzędzia-do-pracy-nad-grą)

### 5. Co jeszcze sprawdzić?

Po Review lub Completed otwórz kartę. Pytania wynikają z tematu, np. przy pociągach o pełny magazyn i zapis gry. Kliknij pytanie, by dodać powiązany test do To Do. To sugestie weryfikacji, nie stwierdzone błędy.

<a href="docs/images/05-testy.png"><img src="docs/images/05-testy.png" width="500" alt="Testy pełnego magazynu i zapisu po rozładunku wagonu"></a>

### 6. Quick Wins

Zobacz zaakceptowane propozycje bez blokujących zależności. Filtr wymaga niskiego ryzyka, wpływu medium lub high, trudności do 3/10 i pewności od 85%. Najpierw zobaczysz zadania o najwyższym priorytecie.

<a href="docs/images/06-quick-wins.png"><img src="docs/images/06-quick-wins.png" width="500" alt="Dwie zaakceptowane poprawki gotowe do uruchomienia"></a>

### 7. Konflikty

Wpisz pliki przy edycji karty. Tablica porównuje nazwy z polem Pliki, tytułem i opisem aktywnych zadań. Przy kolizji poczekaj, wybierz worktree albo świadomie uruchom mimo konfliktu. To ostrzeżenie o możliwym nakładaniu zmian. Nie monitoruje edytora ani niezapowiedzianych zmian.

<a href="docs/images/07-konflikt.png"><img src="docs/images/07-konflikt.png" width="500" alt="Konflikt z zadaniem nr 5 w Factory.gd i opcja kontynuowania"></a>

### 8. Przed i po

Otwórz Review lub Completed, dodaj dwa zrzuty tej samej sceny i przesuń suwak. Zdjęcia o tych samych wymiarach dają najlepsze porównanie.

<a href="docs/images/08-porownanie.png"><img src="docs/images/08-porownanie.png" width="500" alt="Suwak porównania dwóch demonstracyjnych widoków magazynu"></a>

<details>
<summary>Skąd agent pobiera obrazy?</summary>

Agent MCP z rezerwacją może przesłać parę przez akcję `pair`. Dla zmian wizualnych wątek z tablicy otrzymuje polecenie skorzystania z dostępnej w projekcie kamery testowej. Importer szuka plików `before.png` oraz `after.png` w `.kanban-captures/<UUID wątku>/`. Katalog można wykluczyć w lokalnym Git. Bez mechanizmu przechwytywania w grze dodaj zdjęcia ręcznie.

</details>

[↑ Wróć do listy funkcji](#narzędzia-do-pracy-nad-grą)

### 9. Kolejka

Zaznacz do 15 kart lub wybierz **Quick Wins → Uruchom serię**. Domyślnie działają dwa wątki, tylko przy niskim ryzyku, z zatrzymaniem kolejnych startów po trzech błędach. Każdy dostaje osobny worktree. Wyniki trafiają do Review, bez automatycznego scalenia. Wstrzymanie nie przerywa już rozpoczętych zadań. Na noc zostaw włączony jeden proces Board.cmd i komputer. Stan ostatniej serii zapisuje się w lokalnej bazie SQLite.

<a href="docs/images/09-kolejka.png"><img src="docs/images/09-kolejka.png" width="500" alt="Wybór kart do kolejki z limitem dwóch wątków i trzech błędów"></a>

### 10. Niedokończone

Wybierz 1–100 commitów i uruchom audyt. Agent dostaje skrócony log z nazwami plików, znaczniki TODO/FIXME i statusy ostatnich 150 kart. Weryfikuje je w kodzie w trybie odczytu. Propozycje z raportu trafiają do Inbox.

<a href="docs/images/10-audyt.png"><img src="docs/images/10-audyt.png" width="500" alt="Audyt ostatnich 30 commitów"></a>

### 11. Funkcje

Wpisz tę samą nazwę funkcji na kilku kartach, np. „Pociągi”. **Funkcje** pokazują ukończone karty względem wszystkich zaakceptowanych oraz brakujące zadania. Kliknij grupę, żeby przefiltrować tablicę. Każda karta ma tę samą wagę.

<a href="docs/images/11-funkcje.png"><img src="docs/images/11-funkcje.png" width="500" alt="Postęp prac nad pociągami i interfejsem"></a>

### 12. Wydajność

Zapisuj rzeczywiste pomiary ręcznie lub przez MCP (`measure`). Używaj tej samej nazwy scenariusza dla tego samego zapisu, trasy, sprzętu i ustawień. Widzisz 200 ostatnich wpisów. Różnice odnoszą się do poprzedniego wpisu o dokładnie tej samej nazwie. Pomarańczowy sygnalizuje spadek FPS lub wzrost zużycia zasobów.

<a href="docs/images/12-wydajnosc.png"><img src="docs/images/12-wydajnosc.png" width="500" alt="Zmiana FPS, 1% low, RAM i draw calls między wersjami"></a>

<details>
<summary>Jak przypisać pomiar do wersji gry?</summary>

Możesz powiązać pomiar z kartą i podać commit worktree. Puste pole commita odczytuje wersję z folderu tablicy. Wątek z tablicy może też zwrócić do pięciu wierszy `BENCH` z danymi JSON. Wtedy wersja pochodzi z katalogu pracy agenta. Aplikacja nie uruchamia wbudowanego benchmarku gry. Porównanie nie rozstrzyga przyczyny zmiany.

</details>

[↑ Wróć do listy funkcji](#narzędzia-do-pracy-nad-grą)
