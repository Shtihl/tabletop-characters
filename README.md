# Tabletop Characters

SPA для ведения персонажей настольных ролевых игр: **D&D 5e** (редакции 2014 и 2024) и **Daggerheart**. Интерфейс на русском языке, mobile-first, тёмная и светлая темы. Backend — FastAPI + MongoDB, frontend — Vue 3 + TypeScript; SPA и API раздаются с одного origin.

## Статус

Завершены этапы **0 (проектирование)**, **1 (каркас и аккаунты)**, **2 (ядро персонажей)** и **3 (D&D 5e: SRD, визард и листы)**.

- **Аккаунты:** регистрация и вход по email + паролю, Yandex ID, серверные сессии на 30 дней с продлением, CSRF-защита, профиль и настройки, смена/установка пароля, привязка и отвязка Yandex ID, удаление аккаунта, «О проекте» и «Политика конфиденциальности».
- **Персонажи:** CRUD, архивация и восстановление, переименование, поиск и фильтры по системе/статусу, сортировка, optimistic locking (`version` / `If-Match`, `409`), проверка владельца (`404` для чужих), лимит числа персонажей. Сервер валидирует листы D&D 5e (2014/2024) и Daggerheart, строит `summary` и `computed`, доступен `POST /api/v1/rulesets/{code}/calculate`.
- **SRD и движок D&D 5e:** встроенные пакеты SRD 5.1 (2014, 1002 записи) и SRD 5.2 (2024, 831 запись), публичный API справочника (`/api/v1/srd/{ruleset}/entries`, `.../kinds`) и seed `srd_entries` при старте. Движок D&D 5e считает мультикласс (полу-/третькастеры, отдельный пул договора, `caster_level`), Unarmored Defense, HP/кости хитов, КД, атаки, spell save DC/атаку, ручные `overrides` и скорость из SRD.
- **Визард и лист D&D 5e:** пошаговый визард 1 уровня с одним классом для 2024 и 2014 (выбор из SRD, point buy/standard array/ручной ввод, снаряжение и заклинания, черновик в `localStorage`); полноценный лист обеих редакций с мультиклассом, live-пересчётом, ручными переопределениями, SRD-пикером для видов/классов/подклассов/атак/заклинаний/особенностей/инвентаря, явным сохранением и обработкой `409`/`422`/`404`/`503`, архивацией/восстановлением/удалением. Для Daggerheart остаются схема, пустой лист и baseline-расчёты.
- **Интерфейс:** список персонажей по прототипу (debounce-поиск, чипы систем, bottom sheet фильтров, FAB, skeleton/empty/error, inline-переименование и удаление, оптимистичная архивация с «Вернуть») и диалог создания с выбором системы и пустым листом.

Полный лист и визард Daggerheart — этап 4; production-полировка и релиз — этап 5. Актуальные ограничения и план — в [docs/roadmap.md](docs/roadmap.md).

## Стек

| Слой | Технологии |
| --- | --- |
| Backend | Python 3.12+ (CI/Docker — 3.13), FastAPI, Pydantic v2 / pydantic-settings, PyMongo (async), pwdlib + Argon2id, httpx |
| Frontend | Vue 3.5, TypeScript 5.9 (strict), Vite 7, Pinia 3, Vue Router 4, vue-i18n 11, Tailwind CSS 4 |
| Тесты и проверки | pytest, pytest-asyncio, ruff (mypy настроен); Vitest 5 + happy-dom |
| Хранение | MongoDB 7 (single-node replica set `rs0`), индекс и коллекции; в тестах и локально — in-memory репозитории за Protocol-интерфейсами |
| Деплой | Docker Compose: `api`, `mongo`, `mongo-init`, `caddy` (автоматический HTTPS) |

## Структура

```text
backend/
  app/
    core/            # настройки, модели домена, безопасность, middleware, rate limit, ошибки
    repositories/    # Protocol-интерфейсы + memory.py и mongo.py
    modules/
      auth/          # регистрация, вход, сессии, CSRF, пароли, OAuth (Yandex ID)
      account/       # профиль, настройки, удаление аккаунта, отвязка identity
      meta/          # список систем, лицензии и метаданные SRD-пакетов
      srd/           # загрузчик SRD-пакетов и публичный API справочника
      characters/    # схемы листов, движок расчётов, сервис и роутер персонажей
    data/srd/        # встроенные SRD-пакеты srd-5.1.json и srd-5.2.json
    main.py          # сборка приложения, health, раздача SPA
  tests/             # pytest: auth, oauth, platform, characters, srd_rules
frontend/
  src/
    app/             # router, layout (AppShell, AuthLayout, PublicLayout)
    components/      # диалоги, поля пароля, тосты, аватары, карточки персонажей,
                     # srd/SrdPicker, sheet/*, wizard/*
    pages/           # Login, Register, OAuthCallback, Characters, CharacterSheet,
                     # CharacterWizard, Settings, About, Privacy, NotFound
    stores/          # Pinia: auth, characters, ui (тосты)
    shared/          # api-клиент, типы, валидация, тема, OAuth-хелперы, хелперы персонажей,
                     # srd.ts, dnd.ts, dndSheet.ts, wizard.ts
    i18n/            # русские строки (ru.ts)
    tests/           # Vitest-тесты
docs/                # проектная и техническая документация (индекс — docs/README.md)
deploy/              # Dockerfile.api, docker-compose.yml, Caddyfile
.github/workflows/   # CI
.env.example         # шаблон переменных окружения
```

## Документация

Полный индекс — [docs/README.md](docs/README.md); документы описывают фактическое состояние кода на конец этапа 3.

| Документ | Содержание |
| --- | --- |
| [docs/product.md](docs/product.md) | Продукт, роли, функциональные и нефункциональные требования, границы MVP, сценарии |
| [docs/architecture.md](docs/architecture.md) | Архитектура, стек, структура, поток запроса, ключевые решения |
| [docs/data-model.md](docs/data-model.md) | Коллекции MongoDB, индексы, документ `Character`, репозитории, инварианты |
| [docs/api.md](docs/api.md) | REST API, аутентификация, cookies, ошибки, CSRF, лимиты, SRD API, `calculate` |
| [docs/sheets/README.md](docs/sheets/README.md) | Общий контракт `data`: принципы, `computed`, `summary`, валидация, палитра |
| [docs/sheets/dnd5e.md](docs/sheets/dnd5e.md) | Схема и расчёты D&D 5e 2014/2024, мультикласс, overrides |
| [docs/sheets/daggerheart.md](docs/sheets/daggerheart.md) | Схема и расчёты Daggerheart, overrides |
| [docs/security.md](docs/security.md) | Пароли, сессии, CSRF, OAuth, ownership, заголовки, лимиты, приватность |
| [docs/frontend.md](docs/frontend.md) | Роуты, сторы, API-клиент, дизайн-система, экраны и UX-паттерны |
| [docs/development.md](docs/development.md) | Локальный запуск, конфигурация, проверки, CI, Docker-деплой, бэкапы |
| [docs/roadmap.md](docs/roadmap.md) | Этапы 0–5, критерии готовности, ограничения и кандидаты после MVP |

## Быстрый старт

Нужны Python 3.12+, Node.js 26 / npm 11 (версии CI и Docker-сборки). MongoDB 7 нужна только для запуска с реальным хранилищем.

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

In-memory хранилище (MongoDB не нужна, данные теряются при перезапуске):

```powershell
$env:USE_MEMORY_DB = "true"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

С MongoDB: скопируйте `.env.example` в корневой `.env`, настройте `MONGODB_URL` и запустите из `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000 --env-file ../.env
```

`Settings` читает `.env` из текущей рабочей директории. В development доступны `/docs`, `/redoc`, `/openapi.json`; health-check — `GET /api/health`. На Linux/macOS используйте `.venv/bin/python`.

### Frontend

```powershell
cd frontend
npm ci
npm run dev
```

Vite поднимает dev-сервер на `http://localhost:5173` и проксирует `/api` на `http://localhost:8000`. Production-сборка:

```powershell
npm run build
```

Собранная SPA (`frontend/dist`) раздаётся FastAPI на том же origin (`http://localhost:8000`); путь можно переопределить через `FRONTEND_DIST`.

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

На конец этапа 3: backend — **57 passed**, `ruff` без замечаний; frontend — **89 тестов**, `typecheck` и `build` успешны (Vite предупреждает о размере чанка >500 kB — не ошибка). Тесты backend не требуют MongoDB (in-memory репозитории, SRD-пакеты загружаются из встроенных JSON).

## Конфигурация

Параметры задаются переменными окружения или `.env` (шаблон — [`.env.example`](.env.example), полная таблица — [docs/development.md#конфигурация](docs/development.md#конфигурация)). Основные:

| Переменная | Назначение |
| --- | --- |
| `APP_ENV` | `development` (по умолчанию) или `production`/`prod`: включает `Secure`-cookie, HSTS и отключает docs. |
| `USE_MEMORY_DB`, `MONGODB_URL`, `MONGODB_DB` | Выбор хранилища и подключение к MongoDB. |
| `SECRET_KEY` | Ключ HMAC для OAuth-cookie; в production обязательно заменить. |
| `PUBLIC_BASE_URL`, `YANDEX_CLIENT_ID`, `YANDEX_CLIENT_SECRET`, `YANDEX_REDIRECT_URI` | Публичный origin и настройки Yandex ID; redirect URI по умолчанию — `<PUBLIC_BASE_URL>/api/v1/auth/oauth/yandex/callback`. |
| `SESSION_TTL_DAYS`, `COOKIE_SECURE`, `OAUTH_STATE_TTL_SECONDS` | Сессии и cookie (по умолчанию 30 дней; `Secure` следует `APP_ENV`). |
| `MAX_BODY_BYTES`, `MAX_CHARACTERS` | Лимит тела запроса (65 536) и числа персонажей (100). |
| `RATE_LIMIT_ATTEMPTS`, `RATE_LIMIT_WINDOW_SECONDS` | Лимит попыток входа и регистрации (10 за 60 с на IP). |
| `FRONTEND_DIST` | Каталог собранной SPA (по умолчанию `<repo>/frontend/dist`). |
| `DOMAIN` | Только для Caddy в `deploy/` — домен для автоматического HTTPS. |

## Безопасность

- Серверные сессии в cookie `tc_session` (`HttpOnly`, `SameSite=Lax`, `Secure` в production), без JWT; в БД хранится SHA-256 токена. Сессия продлевается при активности не чаще раза в час.
- CSRF: `HttpOnly`-cookie `tc_csrf` (path `/api`) + заголовок `X-CSRF-Token`; проверяется до сессии, сравнение constant-time; токен живёт в памяти SPA, не в `localStorage`.
- Пароли — Argon2id (`pwdlib[argon2]`), 8–128 символов; неверный email и пароль дают одинаковый `401`. Смена пароля отзывает остальные сессии и перевыпускает текущую.
- OAuth Yandex ID — Authorization Code + PKCE (S256), подписанная HMAC-cookie `tc_oauth`, проверка `state`/срока; автолинковка по email запрещена (`oauth_error=email_conflict`).
- Персонажи изолированы по владельцу: чужие и отсутствующие → `404`; мутации дополнительно требуют CSRF; `PUT` проверяет `version`/`If-Match` и при конфликте отвечает `409` с актуальными `version`, `updated_at`, `status`.
- `summary` и `computed` рассчитываются только на сервере; неизвестные поля листа запрещены (`extra="forbid"`).
- Заголовки безопасности (CSP без inline-скриптов, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP), HSTS в production, лимит тела (`413`), лимит персонажей (`409`), in-memory rate limiting (`429` + `Retry-After`).
- При недоступной БД API отвечает `503` с `Retry-After`, SPA показывает состояние с «Повторить». Удаление аккаунта безвозвратно удаляет персонажей, идентичности, сессии и пользователя; для аккаунта с паролем требуется его подтверждение.
- Подробности и модель угроз — [docs/security.md](docs/security.md).

## Деплой

Требуется VPS с Docker и Docker Compose, домен, направленный на сервер, и открытые порты 80/443.

```bash
cd deploy
cp ../.env.example ../.env
# заполните .env: APP_ENV=production, SECRET_KEY, DOMAIN, PUBLIC_BASE_URL,
# YANDEX_CLIENT_ID, YANDEX_CLIENT_SECRET
docker compose up -d --build
docker compose ps
```

Compose поднимает:

- `mongo` — MongoDB 7 как single-node replica set `rs0` с volume `mongo_data` (только внутренняя сеть);
- `mongo-init` — одноразовая инициализация replica set `rs0`;
- `api` — образ из `deploy/Dockerfile.api` (сборка SPA на Node 26 + Python 3.13 runtime, non-root пользователь `app`, healthcheck `/api/health`), наружу не публикуется;
- `caddy` — reverse proxy на 80/443 с автоматическим HTTPS для `DOMAIN`, передаёт `X-Real-IP` для rate limiting.

Для production укажите `DOMAIN=app.example.com` и `PUBLIC_BASE_URL=https://app.example.com`; в приложении Yandex OAuth добавьте redirect URI `https://app.example.com/api/v1/auth/oauth/yandex/callback`. Обновления, логи, резервное копирование MongoDB и чек-лист production — в [docs/development.md#деплой](docs/development.md#деплой).

## CI

`.github/workflows/ci.yml` на push в `master`/`main` и pull request выполняет:

- backend (Python 3.13): `ruff check app tests` и `pytest -q`;
- frontend (Node 26): `npm run typecheck`, `npm test`, `npm run build`.

## Ограничения и развитие

На этапе 3 полный лист и визард реализованы для D&D 5e 2014/2024; для Daggerheart лист и визард — заглушки, расчёты Daggerheart остаются baseline до этапа 4. Движок D&D 5e — расчётный (без проверки допустимости заклинаний/особенностей/свойств Weapon Mastery и без импорта пользовательских SRD-паков). SRD-пакеты встроены в приложение (5.1/5.2). Визард создаёт персонажа 1 уровня с одним классом; мультикласс и уровни 2–20 — в листе. Нет шаринга, импорта/экспорта, подтверждения email и сброса пароля по почте, списка активных сессий, загрузки портретов и дополнительных OAuth-провайдеров. Фильтры списка не сохраняются между перезагрузками, rate limiting работает в памяти одного процесса. План этапов 4–5 и кандидаты после MVP — в [docs/roadmap.md](docs/roadmap.md).
