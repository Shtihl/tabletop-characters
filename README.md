# Tabletop Characters

SPA для отслеживания персонажей настольных ролевых игр: **D&D 5e** (редакции 2014 и 2024) и **Daggerheart**. Интерфейс на русском языке, mobile-first, тёмная и светлая темы.

Реализованы **этап 1 — каркас и аккаунты** (регистрация и вход по email + паролю, Yandex ID, серверные сессии, CSRF-защита, профиль и настройки, смена/установка пароля, привязка и отвязка Yandex ID, удаление аккаунта, «О проекте» и «Политика конфиденциальности») и **этап 2 — ядро персонажей**: CRUD персонажей, архивация и восстановление, переименование, поиск и фильтры по системе/статусу, optimistic locking (`version` / `If-Match`, `409`), проверка владельца (`404` для чужих), валидация листов D&D 5e (2014/2024) и Daggerheart, серверный `summary` и базовый расчёт `computed`, список персонажей с адаптивным интерфейсом, создание пустых листов и страница-заглушка листа. Полные листы, визард и движок правил — этапы 3–4.

## Стек

| Слой | Технологии |
| --- | --- |
| Backend | Python 3.12+, FastAPI, Pydantic v2 / pydantic-settings, PyMongo (async), pwdlib + Argon2, httpx |
| Frontend | Vue 3.5, TypeScript 5.9 (strict), Vite 7, Pinia 3, Vue Router 4, vue-i18n 11, Tailwind CSS 4 |
| Тесты | pytest, pytest-asyncio, ruff, mypy; Vitest + happy-dom |
| Хранение | MongoDB 7 (single-node replica set), в тестах и для локальной разработки — in-memory репозитории |
| Деплой | Docker Compose: `api`, `mongo`, `caddy` (автоматический HTTPS) |

## Структура

```
backend/
  app/
    core/            # настройки, модели домена, безопасность, middleware, rate limit, ошибки
    repositories/    # интерфейсы (Protocol) + memory.py и mongo.py
    modules/
      auth/          # регистрация, вход, сессии, CSRF, пароли, OAuth (Yandex ID)
      account/       # профиль, настройки, удаление аккаунта, отвязка identity
      meta/          # список систем и лицензии контент-пакетов
      characters/    # схемы листов, движок расчётов, сервис и роутер персонажей
    main.py          # сборка приложения, health, раздача SPA
  tests/             # pytest-тесты (auth, oauth, platform, characters)
frontend/
  src/
    app/             # router, layout (AppShell, AuthLayout, PublicLayout)
    components/      # диалоги, поля пароля, тосты, аватары, карточки персонажей
    pages/           # Login, Register, OAuthCallback, Characters, CharacterSheet, CharacterWizard, Settings, About, Privacy, 404
    stores/          # Pinia: auth, characters, ui (тосты)
    shared/          # api-клиент, типы, валидация, тема, OAuth-хелперы, хелперы персонажей
    i18n/            # русские строки
    tests/           # Vitest-тесты
deploy/              # Dockerfile.api, docker-compose.yml, Caddyfile
.github/workflows/   # CI
```

## Локальная разработка

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

Запуск с in-memory хранилищем (MongoDB не нужна):

```powershell
$env:USE_MEMORY_DB = "true"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Запуск с MongoDB: скопируйте `.env.example` в `.env`, укажите `MONGODB_URL` (например, `mongodb://localhost:27017/?replicaSet=rs0`) и запустите:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000 --env-file ../.env
```

Документация API доступна в development на `http://localhost:8000/docs` (в production отключена, если не задано `DOCS_ENABLED=true`). Health-check: `GET /api/health`.

### Frontend

```powershell
cd frontend
npm ci
npm run dev
```

Vite поднимает dev-сервер (по умолчанию `http://localhost:5173`) и проксирует `/api` на `http://localhost:8000`.

Production-сборка кладётся в `frontend/dist` и раздаётся FastAPI как SPA:

```powershell
npm run build
```

### Проверки

```powershell
# backend (из backend/)
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check app tests

# frontend (из frontend/)
npm run typecheck
npm test
npm run build
```

## Конфигурация

Все переменные окружения описаны в `.env.example`. Основные:

- `APP_ENV` — `development` / `production`; в production включаются `Secure`-cookie, HSTS, отключаются docs.
- `MONGODB_URL`, `MONGODB_DB`, `USE_MEMORY_DB` — хранилище.
- `SECRET_KEY` — ключ подписи OAuth-state cookie; обязательно замените в production.
- `PUBLIC_BASE_URL` — публичный origin приложения (для OAuth-callback).
- `YANDEX_CLIENT_ID`, `YANDEX_CLIENT_SECRET`, `YANDEX_REDIRECT_URI` — OAuth-приложение Yandex ID. Redirect URI по умолчанию: `<PUBLIC_BASE_URL>/api/v1/auth/oauth/yandex/callback`.
- `SESSION_TTL_DAYS` — срок жизни серверной сессии (по умолчанию 30 дней, продлевается при активности).
- `COOKIE_SECURE` — переопределение флага `Secure` для cookie.
- `RATE_LIMIT_ATTEMPTS`, `RATE_LIMIT_WINDOW_SECONDS` — лимит попыток входа/регистрации/OAuth.
- `MAX_BODY_BYTES`, `MAX_CHARACTERS`, `FRONTEND_DIST` — ограничения и путь к собранному SPA.

## Безопасность

- Серверные сессии в cookie `tc_session` (`HttpOnly`, `SameSite=Lax`, `Secure` в production), без JWT.
- CSRF: double-submit cookie `tc_csrf` (path `/api`) + заголовок `X-CSRF-Token`; фронтенд получает токен через `GET /api/v1/auth/csrf` или из ответов `/auth/*`.
- Пароли — Argon2id (`pwdlib[argon2]`), минимум 8 символов.
- OAuth — Authorization Code + PKCE, подписанная HMAC-cookie `tc_oauth`; автоматическая привязка по email запрещена (конфликт показывается как `oauth_error=email_conflict`).
- Смена пароля отзывает остальные сессии и перевыпускает текущую; текущая сессия сохраняется.
- `next` при редиректах — только внутренний относительный путь.
- Security headers (CSP без inline-скриптов, X-Frame-Options, Referrer-Policy и др.), ограничение размера тела запроса, rate limiting на попытки входа.
- При недоступной БД API отвечает `503` с `Retry-After`, SPA показывает понятное состояние с кнопкой «Повторить».
- Аккаунт удаляется безвозвратно вместе с персонажами, настройками, сессиями и привязками; для аккаунта с паролем требуется подтверждение паролем.
- Персонажи изолированы по владельцу: чужие и несуществующие возвращают `404`; `PUT` проверяет `version` (и опциональный `If-Match: "v{version}"`) и при конфликте отвечает `409` с актуальной версией и временем обновления, не меняя данные.
- Лимит числа персонажей (`MAX_CHARACTERS`) → `409`; размер тела запроса (`MAX_BODY_BYTES`) → `413`; `computed` и `summary` рассчитываются только на сервере.

## Деплой

Требуется VPS с Docker и Docker Compose, а также домен, направленный на сервер.

```bash
cd deploy
cp ../.env.example ../.env
# заполните .env: APP_ENV=production, SECRET_KEY, DOMAIN, PUBLIC_BASE_URL,
# YANDEX_CLIENT_ID, YANDEX_CLIENT_SECRET
docker compose up -d --build
```

Compose поднимает:

- `mongo` — MongoDB 7 как single-node replica set `rs0` с volume `mongo_data`;
- `mongo-init` — одноразовая инициализация replica set;
- `api` — образ из `deploy/Dockerfile.api` (multi-stage: сборка SPA на Node 26 + Python 3.13 runtime), только во внутренней сети;
- `caddy` — reverse proxy на 80/443 с автоматическим HTTPS для `DOMAIN`.

В `.env` для продакшена укажите `DOMAIN=app.example.com` и `PUBLIC_BASE_URL=https://app.example.com`; в кабинете Yandex OAuth добавьте redirect URI `https://app.example.com/api/v1/auth/oauth/yandex/callback`.

## CI

`.github/workflows/ci.yml` выполняет:

- backend: `ruff check app tests` и `pytest -q`;
- frontend: `npm run typecheck`, `npm test`, `npm run build`.

## Документация проекта

Проектные решения, модель данных, контракт API, этапы и прототипы экранов ведутся в Obsidian-vault (заметки проекта «Tabletop Characters»).
