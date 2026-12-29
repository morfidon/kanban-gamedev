# Kanban GameDev · Codex Tasks

Powiedz Codexowi **„Zrób jedno gotowe zadanie z To Do”**. Agent rezerwuje kartę przed zmianą kodu, zapisuje wynik testów i zostawia link do rozmowy. Ty możesz dalej pracować w innym wątku.

![Tablica z przykładowymi zadaniami gry](preview.png)

## Windows · pierwsze uruchomienie

Zainstaluj [Node.js 24 LTS](https://nodejs.org/) i [Codex CLI](https://developers.openai.com/codex/cli/) z obsługą polecenia `codex plugin`. Używaj tego samego konta Windows i katalogu CODEX_HOME w CLI i aplikacji.

1. [Pobierz ZIP](https://github.com/morfidon/kanban-gamedev/archive/refs/heads/main.zip), rozpakuj do stałego folderu i uruchom **Install.cmd**. Skrypt rejestruje lokalny katalog pluginów i instaluje Codex Tasks. Nie wymaga npm install.
2. Uruchom Codexa ponownie. Otwórz repo gry na właściwej gałęzi. W nowym wątku wpisz **„Użyj game-tasks. Pokaż tablicę Game”**.
3. Jeżeli klient nie wyświetla widoku graficznego, uruchom **Board.cmd**. Zostaw okno terminala otwarte. [Tablica lokalna](http://127.0.0.1:47631) korzysta z tej samej bazy. Zamknięcie terminala zatrzymuje wyłącznie podgląd WWW.

Plugin zgłasza widok MCP Apps w bocznym menu. Wyświetlanie zależy od klienta. Potwierdzono wykrycie narzędzi przez Codex App Server na Linuxie i działanie lokalnego widoku WWW. Natywne menu, skrypty Windows i uruchamianie linków systemowych wymagają sprawdzenia na Twojej instalacji.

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
