# DDZPPK TEAM — backend panelu moderatora

Backend Node.js 20+ / Express / PostgreSQL dla panelu Webflow /moderator.

## Co jest zaimplementowane
- Discord OAuth2 (identify) i sprawdzenie członkostwa na serwerze 772788544917209099.
- Wymagana rola moderatora: 1241810052386394233, sprawdzana po stronie serwera przez token bota.
- Sesja w ciasteczku HttpOnly; token sesji w bazie przechowywany jako SHA-256.
- Kontrola roli Discord przy każdym chronionym żądaniu; usunięcie roli unieważnia sesję.
- Wymagany check-in/notatka po każdym logowaniu. Do czasu zapisu notatki API zwraca 428 session_note_required dla danych panelu.
- Historia notatek przypisana do Discord ID, nazwy moderatora, sesji i czasu; wylogowanie unieważnia sesję, ale zachowuje historię.
- Dane CPU/RAM przesyłane przez osobnego agenta na monitorowanym hoście.
- Ograniczanie częstotliwości żądań, Helmet, CORS z listą dozwolonego originu, walidacja danych, niezależny token agenta.
- Migracje PostgreSQL i testy pomocniczych funkcji bezpieczeństwa.

## Struktura repozytorium
- server.js — API i logowanie Discord.
- db.js, security.js — baza danych i funkcje bezpieczeństwa.
- migrate.js, migrations/001_init.sql — migracja bazy.
- agent.js — agent CPU/RAM uruchamiany na hoście, który ma być monitorowany.
- .env.example, agent.env.example — wzory konfiguracji bez sekretów.
- render.yaml — blueprint testowego wdrożenia API i PostgreSQL na Render.
- .github/workflows/ci.yml — testy i kontrola składni JavaScript.

## Uruchomienie lokalne
1. Wymagany Node.js 20+ i PostgreSQL.
2. Skopiuj .env.example do .env i uzupełnij wartości.
3. Uruchom npm install.
4. Uruchom npm run migrate.
5. Uruchom npm start.
6. Testy: npm test.

## Zmienne środowiskowe API
Uzupełnij zmienne z .env.example: DATABASE_URL, WEB_ORIGIN, API_BASE_URL, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_REDIRECT_URI, DISCORD_BOT_TOKEN, SESSION_SECRET, METRICS_INGEST_TOKEN.
ID serwera i roli są już domyślnie ustawione. Sekrety generuj niezależnie, np. poleceniem openssl rand -base64 48. Nie commituj pliku .env, nie umieszczaj sekretów w Webflow ani w JavaScript przeglądarki.

## Konfiguracja Discord Developer Portal
1. Utwórz/wybierz aplikację Discord.
2. W OAuth2 dodaj dokładny Redirect URL z DISCORD_REDIRECT_URI, np. https://<API-DOMAIN>/auth/discord/callback.
3. Bot musi być na serwerze DDZPPK TEAM.
4. Włącz privileged Gateway Intent SERVER MEMBERS INTENT (GUILD_MEMBERS), jeśli panel ma odpytywać endpoint membera.
5. Bot musi mieć dostęp do członków serwera. Token bota pozostaje wyłącznie w zmiennych backendu.

## Testowe wdrożenie Render
Repo zawiera render.yaml dla usługi API i testowej bazy PostgreSQL w regionie Frankfurt:
1. Zaloguj się do Render i wybierz New → Blueprint.
2. Wskaż repozytorium ddzppkpraca/bober i gałąź feature/ddzppk-backend-api.
3. Przejrzyj plan przed utworzeniem zasobów. Blueprint ma autoDeployTrigger: off, więc kolejne commity nie wdrażają się automatycznie.
4. Uzupełnij WEB_ORIGIN, API_BASE_URL, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_REDIRECT_URI i DISCORD_BOT_TOKEN w ustawieniach usługi.
5. Uruchom deploy ręcznie. Komenda startowa wykonuje migrację, a potem uruchamia API.
6. Sprawdź https://<API-DOMAIN>/health.

**Ograniczenia planu Free:** Render opisuje bezpłatne usługi jako przeznaczone do testów i projektów hobbystycznych, nie do produkcji. Bezpłatna baza PostgreSQL wygasa po 30 dniach; dane należy wyeksportować lub przejść na plan płatny przed upływem terminu. Nie używaj bezpłatnej bazy do trwałej historii moderatorów.

## Agent CPU/RAM
Agent nie mierzy zasobów bota Discord ani API Render, tylko maszynę, na której działa. W folderze głównym uruchom:

    cp agent.env.example .env
    npm install

Na osobnym hoście agenta ustaw API_BASE_URL i ten sam METRICS_INGEST_TOKEN, co w API, w jego pliku .env, po czym uruchom:

    node agent.js

Agent powinien działać jako osobna usługa lub proces na docelowym hoście. Nie uruchamiaj go w tej samej usłudze API, jeżeli chcesz mierzyć zasoby innego hosta.

## Integracja Webflow
Strona Webflow /moderator znajduje się obecnie jako szkic, nie jest opublikowana, a witryna nie ma skonfigurowanej domeny niestandardowej. Frontend ma wywoływać:
- GET {API_BASE_URL}/auth/discord — przekierowanie do logowania.
- GET {API_BASE_URL}/api/me z credentials: include.
- POST {API_BASE_URL}/api/notes z JSON { "note": "..." } i credentials: include.
- GET {API_BASE_URL}/api/notes oraz GET {API_BASE_URL}/api/metrics/latest z credentials: include.
- POST {API_BASE_URL}/api/logout z credentials: include.

Ważne: frontend i API powinny docelowo być w obrębie tej samej domeny rejestrowalnej (np. panel.twojadomena.pl, API api.twojadomena.pl). Przy odrębnych domenach ustaw COOKIE_SAME_SITE=none i HTTPS, ale przeglądarki mogą blokować third-party cookies. Samo SameSite=None tego nie gwarantuje. Nie konfiguruj logowania na domenie produkcyjnej przed uzyskaniem faktycznego adresu API i sprawdzeniem przepływu OAuth.

## Endpointy
- GET /health — health check z kontrolą połączenia z bazą.
- GET /auth/discord, GET /auth/discord/callback — OAuth2.
- GET /api/me — status sesji i informacja, czy potrzebna jest notatka.
- POST /api/notes — zapis obowiązkowej notatki.
- GET /api/notes — historia 100 ostatnich notatek (po check-in).
- GET /api/metrics/latest — ostatni odczyt CPU/RAM (po check-in).
- POST /api/metrics — endpoint agenta, chroniony nagłówkiem X-Metrics-Token.
- POST /api/logout — unieważnienie sesji.

## Status
Kod backendu i infrastruktury testowej jest w gałęzi feature/ddzppk-backend-api. To nie oznacza jeszcze wdrożonej usługi: trzeba utworzyć Blueprint w Render, ustawić sekrety, wskazać prawdziwe domeny i przejść test logowania. Nie publikowano strony Webflow.

### Elementy frontendu przygotowane w Webflow
- Strona szkicu ma dołączony kontener interfejsu logowania, formularz check-in, historię notatek i wskaźniki CPU/RAM.
- Skrypt frontendowy znajduje się w `public/moderator-panel.js` i jest dołączony do elementu HTML Embed na stronie szkicu przez adres raw GitHub z kontrolą SRI.
- Kontener ma atrybut `data-api-base`; obecnie celowo zawiera adres zastępczy `https://YOUR-API-SERVICE.onrender.com`. Po utworzeniu API należy zmienić ten atrybut na rzeczywisty URL usługi i ustawić identyczny origin w `WEB_ORIGIN`.
- Formularz i odczyty panelu korzystają z `credentials: include`; publikacja jest zablokowana do czasu skonfigurowania rzeczywistej domeny i testów logowania.
