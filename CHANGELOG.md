# Kanban GameDev · Historia zmian

[Powrót do README](README.md)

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

### Migracja bazy

Przy pierwszym otwarciu starej bazy wersja 0.11.0 automatycznie tworzy i sprawdza kopię `tasks.db.pre-0.11-<UUID>.db` obok bazy. Kopia zawiera też poufne dane. Zachowaj ją lokalnie.

**Powrót do 0.10.0** wymaga starego formatu bazy. Zamknij Board.cmd, Codexa i procesy MCP, zachowaj osobno cały aktualny katalog danych i przywróć katalog sprzed migracji wraz ze starą wersją aplikacji. W przywróconej kopii zabraknie zmian dokonanych po migracji.

### Pomiary na 11 500 kartach

Linux i Chromium, 500 zadań To Do, 1000 pomysłów i 10 000 ukończonych zadań. Mediany z trzech serii HTTP i siedmiu aktualizacji w przeglądarce.

| Pomiar | 0.10.0 | 0.11.0 |
|---|---:|---:|
| 10 równoległych zapisów notatek | 711 ms | 18 ms |
| Odczyt po zapisie wraz z parsowaniem JSON | 172 ms | 10 ms |
| Rozmiar odpowiedzi po zapisie | 4 361 555 B | 9 469 B |
| Odświeżenie po jednej zmianie wraz z układem strony | 289 ms | 21 ms |

Czas odświeżenia pomija oczekiwanie na powiadomienie. Pierwszy pełny odczyt zajął 278 i 286 ms w pojedynczej próbie bez migracji. W tym przebiegu filtrowanie zwolniło z 41 do 119 ms. Wyniki dotyczą lokalnego testu na danych syntetycznych.

Testy można powtórzyć przez `node tests/migrate.mjs`, `node tests/writes.mjs` i `LIVE=1 node tests/scale.mjs` (Bash, Chromium i Playwright). Przed aktualizacją przeczytaj [instrukcję migracji](README.md#aktualizacja).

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
