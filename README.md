# Kanban GameDev · Codex Tasks

Powiedz Codexowi **„Zrób jedno gotowe zadanie z To Do”**. Agent rezerwuje kartę przed zmianą kodu, zapisuje wynik testów i zostawia link do rozmowy. Ty możesz dalej pracować w innym wątku.

![Tablica z przykładowymi zadaniami gry](preview.png)

## Windows · pierwsze uruchomienie

Zainstaluj [Node.js 24 LTS](https://nodejs.org/) i [Codex CLI](https://developers.openai.com/codex/cli/) z obsługą polecenia `codex plugin`. Używaj tego samego konta Windows i katalogu CODEX_HOME w CLI i aplikacji.

1. [Pobierz ZIP](https://github.com/morfidon/kanban-gamedev/archive/refs/heads/main.zip), rozpakuj do stałego folderu i uruchom **Install.cmd**. Skrypt rejestruje lokalny katalog pluginów i instaluje Codex Tasks. Nie wymaga npm install.
2. Uruchom Codexa ponownie. Otwórz repo gry na właściwej gałęzi. W nowym wątku wpisz **„Użyj game-tasks. Pokaż tablicę Game”**.
3. Jeżeli klient nie wyświetla widoku graficznego, uruchom **Board.cmd**. Zostaw okno terminala otwarte. [Tablica lokalna](http://127.0.0.1:47631) korzysta z tej samej bazy. Zamknięcie terminala zatrzymuje wyłącznie podgląd WWW.

Plugin zgłasza widok MCP Apps w bocznym menu. Wyświetlanie zależy od klienta. Potwierdzono wykrycie narzędzi przez Codex App Server na Linuxie i działanie lokalnego widoku WWW. Natywne menu, skrypty Windows i uruchamianie linków systemowych wymagają sprawdzenia na Twojej instalacji.

## Uruchom zadanie jednym przyciskiem · v0.3.1

Na gotowej karcie To Do wybierz **Start**.

1. Sprawdź **Folder projektu**. Przy pierwszym otwarciu tablicy z repo gry skill prosi Codexa o przekazanie bieżącego katalogu. Tablica zapamiętuje go w lokalnej bazie pod nazwą projektu. Jeśli klient nie przekaże ścieżki, wpisz ją raz lub przeciągnij folder gry na Board.cmd (dla domyślnej tablicy Game). Ręczna zmiana w formularzu aktualizuje powiązanie po starcie. Dla każdej gry użyj osobnej nazwy tablicy.
2. Wybierz model i **Thinking** z listy lokalnego Codexa. Pierwszy wybór to Astra 6.3, jeśli jest dostępna, potem domyślny model Codexa lub pierwszy na liście. Formularz preferuje light lub low. W przeglądarce folder i ostatni wybór są pamiętane osobno dla każdego projektu.
3. Opcjonalnie dopisz prompt, np. „Zacznij od pomiaru FPS i porównaj tę samą scenę po zmianach”. Trafi tylko do tej rozmowy razem z tytułem i opisem karty.
4. **Uruchom** rozpoczyna pracę na lokalnym koncie Codexa i może zużywać jego limit. Agent może zmieniać pliki w folderze gry. **Otwórz wątek** prowadzi do rozmowy.

![Formularz z symulowanym modelem testowym](launch-preview.png)

**Skróty** · `N` dodaje zadanie, `/` otwiera wyszukiwanie, `Ctrl + Enter` uruchamia wątek z formularza, `Esc` zamyka okno.

### Dwie opcje startu

Obie opcje są domyślnie wyłączone przy każdym nowym uruchomieniu.

- **Osobny worktree** tworzy gałąź `kanban/task-ID-losowyId` z bieżącego HEAD w katalogu obok repozytorium, np. `Projekt-worktrees/task-3-abc12345`. Jeśli gra leży w podfolderze, agent pracuje w odpowiadającym mu podfolderze worktree. Niezacommitowane i ignorowane pliki nie są kopiowane. Historia karty zawiera folder, gałąź i commit początkowy. Nie ma automatycznego scalania ani kasowania worktree, również po błędzie startu. Listę sprawdzisz przez `git worktree list`.
- **Persistent mode** ustawia natywny cel Codexa przez `thread/goal/set`. Cel obejmuje jedną kartę i dodatkowy prompt. Karta zostaje w In Progress podczas kolejnych tur aktywnego celu. Po zakończeniu celu liczy się raport końcowy. Pauza, blokada lub limit kierują kartę do Blocked. Wymaga klienta z obsługą celów. Pozostaw proces uruchomiony. Po zamknięciu tablica nie wznawia monitorowania sama.

Przetestowano prawdziwy Git, automatyczne podstawienie ścieżki i formularz. Wieloturowy cel sprawdzono na symulowanym App Serverze.

Aktualizacja z poprzedniej wersji wymaga pobrania nowych plików do tego samego katalogu, ponownego uruchomienia Install.cmd i restartu Codexa oraz Board.cmd. Baza pozostaje w katalogu użytkownika.

**Podczas pracy** zostaw proces Board.cmd lub host pluginu włączony. Start używa lokalnego Codex App Server z workspace-write i on-request. Przy żądaniu interakcji aplikacja nie udziela zgody automatycznie. Sprawdź Blocked. Po zakończeniu program odczytuje deklarację agenta DONE, REVIEW albo BLOCKED. Brak jednoznacznego wyniku trafia do Review. Aplikacja sama nie potwierdza testów. Przywrócenie karty nie zatrzymuje procesu Codexa. Najpierw zatrzymaj poprzednią pracę.

Przycisk w widoku osadzonym wymaga obsługi MCP Apps i narzędzi widocznych dla aplikacji. Jeśli klient ich nie udostępnia, użyj Board.cmd. Testy obejmują rzeczywiste pobieranie katalogu modeli i symulację uruchomienia oraz zakończenia wątku. Start rzeczywistego wątku i obsługa linku w Windows wymagają weryfikacji.

## Co powiedzieć agentowi

| Chcę | Przykładowe polecenie |
|---|---|
| Zapisać pomysł | Dodaj do To Do w Game zadanie P1 z obszaru UI. Sprawdź czytelność HUD w 1280×800. Na razie niczego nie zmieniaj. |
| Zacząć pracę | Zrób jedno zadanie z To Do o najwyższym priorytecie. |
| Pracować równolegle | Weź trzy niezależne zadania. Przydziel każde osobnemu agentowi, bez edycji tych samych plików. |
| Sprawdzić wynik | Pokaż, co dziś ukończono, wraz z testami i linkami do rozmów. |
| Wrócić do zadania | Przywróć #3 do To Do. Zachowaj historię. |

Domyślny projekt to **Game**. Aby używać innego, podaj jego nazwę w rozmowie. Możesz dopisać do AGENTS.md w repo gry poniższy fragment, zmieniając Game na wybraną nazwę.

> Przy zadaniach z To Do zawsze korzystaj z game-tasks dla projektu Game. Rezerwuj kartę przed edycją. Po testach zapisz wynik i status. Jeśli zmiana wymaga oceny w grze, wybierz Review. Nie zamykaj zadania po samym napisaniu kodu.

## Jak działa karta

- **To Do** przechowuje opis, warunki ukończenia, obszar, zależności i priorytet P0–P4. P0 jest najpilniejsze. Przy remisie pierwszeństwo ma starsza karta.
- **In Progress** oznacza rezerwację w SQLite. Dwa procesy nie mogą jednocześnie przejąć tej samej karty. Nie chroni to plików gry przed zmianami z dwóch różnych zadań.
- **Blocked** pokazuje przeszkodę w historii. Po jej rozwiązaniu przywróć kartę do To Do. Po awarii najpierw sprawdź, czy stary agent przestał pracować.
- **Review** pozwala ocenić np. animację w Godot. Możesz ją zaakceptować lub zwrócić do kolejki.
- **Completed** zawiera historię, wynik i opcjonalny hash commita. Kliknij kartę, aby zobaczyć szczegóły. „Otwórz wątek” używa codex://threads/UUID. Wymaga klienta obsługującego ten protokół i dostępnej lokalnej rozmowy. Bez ID subagenta można użyć zweryfikowanego ID nadrzędnego i oznaczyć to w notatce. Jeśli klient nie udostępnia CODEX_THREAD_ID, podaj agentowi skopiowany link do wątku.

Statusy zmienia agent przez narzędzia MCP w trakcie wykonywania polecenia. Samo dodanie karty nie uruchamia pracy. Brak identyfikatora blokuje rezerwację. Nie ma procesu obserwującego zakończenie rozmowy. Link nie jest kopią transkrypcji.

## Instalacja ręczna i testy

W katalogu tego repozytorium wykonaj kolejno

~~~sh
codex plugin marketplace add .
codex plugin add codex-tasks@game-studio
codex mcp get game_tasks
node test.mjs
node plugins/codex-tasks/tasks.mjs --web
~~~

Test używa tymczasowej bazy i osobnych procesów MCP. Sprawdza konflikty rezerwacji, zależności, projekty, odczyt po restarcie i akceptację. Po pierwszej instalacji przetestuj na karcie próbnej, zlecając przegląd bez zmian kodu. Sprawdź, czy link otwiera tę samą rozmowę.

Dane znajdują się w ~/.codex-tasks/tasks.db. Katalog można zmienić przez TASK_HOME dla wszystkich procesów. Ta sama baza działa dla lokalnych wątków i worktree na jednym komputerze. Nie synchronizuje się z chmurą ani telefonem. Serwer WWW działa na 127.0.0.1 i jest przeznaczony dla zaufanego komputera jednego użytkownika. Nie udostępniaj portu w sieci. Do usunięcia pluginu służy `codex plugin remove codex-tasks@game-studio`. Baza pozostaje na dysku.
