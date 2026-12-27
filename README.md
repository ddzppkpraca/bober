# DDZPPK TEAM — backend panelu moderatora

Backend Node.js/Express + PostgreSQL dla strony Webflow `/moderator`.

## Funkcje
- Logowanie Discord OAuth2 (`identify`).
- Sprawdzenie członkostwa na serwerze `772788544917209099` oraz roli `1241810052386394233` przez token bota po stronie serwera.
- Sesja w ciasteczku HttpOnly, token przechowywany w bazie wyłącznie jako SHA-256.
- Ponowna kontrola roli przy każdym chronionym żądaniu.
- Notatki sesji moderatorów, historia i dane CPU/RAM.
- Osobny agent metryk uruchamiany na hoście, który ma być monitorowany.

## Ważne przed uruchomieniem
Nie wklejaj tokenów ani sekretów do kodu, GitHuba, Webflow custom code ani czatu. Ustaw je jako zmienne środowiskowe w hostingu backendu. Używaj HTTPS. Backend musi mieć publiczny adres URL. Baza PostgreSQL musi być trwała.

## Wymagania
- Node.js 20+
- PostgreSQL 14+
- Aplikacja Discord Developer Portal z OAuth2 Redirect URL ustawionym dokładnie na `DISCORD_REDIRECT_URI`.
- Bot Discord na serwerze z uprawnieniem do odczytu członków serwera; bot musi być członkiem serwera.

## Uruchomienie lokalne
1. Skopiuj `.env.example` do `.env` i uzupełnij wszystkie wartości.
2. Utwórz bazę PostgreSQL i ustaw `DATABASE_URL`.
3. `npm install`
4. `npm run migrate`
5. `npm start`

## Wymagane zmienne
`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `DISCORD_BOT_TOKEN`, `SESSION_SECRET`, `METRICS_INGEST_TOKEN`, `DATABASE_URL`, `WEB_ORIGIN`, `API_BASE_URL`.

Wygeneruj sekrety poleceniem `openssl rand -base64 48`. Nie używaj jednego sekretu w obu polach.

## API
- `GET /health` — health check.
- `GET /auth/discord` — rozpoczęcie logowania.
- `GET /auth/discord/callback` — callback OAuth2.
- `GET /api/me` — bieżąca sesja.
- `POST /api/logout` — wylogowanie.
- `GET /api/notes` — ostatnie 100 notatek (tylko moderator).
- `POST /api/notes` — zapis notatki (JSON `{ "note": "..." }`).
- `GET /api/metrics/latest` — ostatni odczyt hosta.
- `POST /api/metrics` — endpoint agenta, chroniony `X-Metrics-Token`.

## Deployment
Ten backend jest przygotowany jako niezależna usługa Node.js. Nie zakładaj, że Webflow Designer sam uruchomi API. W hostingu ustaw Build/Install: `npm install`, Start: `npm start`, a migrację uruchom jednorazowo: `npm run migrate`. Ustaw wszystkie zmienne środowiskowe z `.env.example`. Dodaj domenę frontendu do `WEB_ORIGIN`.

## Podłączenie Webflow
Na stronie `/moderator` przycisk logowania powinien kierować do `${API_BASE_URL}/auth/discord`. Po zalogowaniu frontend pobiera `${API_BASE_URL}/api/me` z `credentials: 'include'`. Notatki i metryki również wymagają `credentials: 'include'`. Nie umieszczaj żadnego sekretu w JavaScript frontendu.

## Uwagi bezpieczeństwa / produkcja
Przed publikacją skonfiguruj domenę HTTPS dla API i Webflow. Jeśli frontend i API są na różnych domenach, przeglądarki mogą blokować third-party cookies; najlepiej użyć API pod subdomeną tej samej domeny (np. `api.twojadomena.pl`) albo wdrożyć proxy/BFF. Dodaj kopię zapasową PostgreSQL, monitoring błędów i politykę retencji notatek. Użytkownik bez wymaganej roli otrzymuje odmowę dostępu.
