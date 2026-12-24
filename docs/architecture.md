# Архитектура и стек

## 1. Стек

| Слой | Технологии |
| --- | --- |
| Backend | Python 3.12+, FastAPI, Pydantic v2, pydantic-settings, PyMongo (async), pwdlib + Argon2, httpx |
| Frontend | Vue 3.5, TypeScript 5.9 (strict), Vite 7, Pinia 3, Vue Router 4, vue-i18n 11, Tailwind CSS 4 |
| Тесты | pytest, pytest-asyncio, ruff, mypy (конфигурация); Vitest + happy-dom |
| Хранилище | MongoDB 7 (single-node replica set `rs0`); в тестах и локально — in-memory репозитории |
| Деплой | Docker Compose: `api`, `mongo`, `mongo-init`, `caddy` |

## 2. Общая схема

```mermaid
flowchart LR
    Browser["Браузер (desktop / mobile)"] -->|HTTPS| Caddy["Caddy (TLS)"]
    Caddy --> API["FastAPI: /api + статика SPA"]
    API --> Auth["AuthService"]
    API --> Chars["CharacterService + rules engine"]
    Auth --> Repos["Repositories (Protocol)"]
    Chars --> Repos
    Repos --> Mongo[(MongoDB 7, rs0)]
    API -->|OAuth 2.0 + PKCE| Yandex["Yandex ID"]
```

- SPA и API живут на одном origin: сессионные cookie работают без CORS, CSRF защищается токеном.
- Backend — модульный монолит: `auth`, `account`, `characters` (включая движок правил), `meta`; бизнес-логика зависит от интерфейсов репозиториев, а не от драйвера MongoDB.
- Расчёты правил — чистые функции в `app/modules/characters/engine.py`, без зависимости от БД; легко тестируются.
- Backend — единственный источник истины для `summary` и `computed`; в `data` хранятся только базовые значения, состояние и `overrides`.

## 3. Backend

### 3.1. Структура

```text
backend/
  app/
    main.py                 # create_app, middleware, exception handlers, health, SPA fallback
    core/
      config.py             # Settings (pydantic-settings), значения по умолчанию
      errors.py             # StorageError, DuplicateError, ServiceError
      middleware.py         # BodySizeLimitMiddleware, SecurityHeadersMiddleware
      models.py             # User, ExternalIdentity, Session, Character, CharacterSummary
      rate_limit.py         # in-memory rate limiter
      security.py           # пароли, токены, HMAC-подпись, SHA-256
    repositories/
      base.py               # Protocol-интерфейсы репозиториев
      memory.py             # in-memory реализации (тесты, локальная разработка)
      mongo.py              # MongoDB-реализации, индексы
    modules/
      auth/                 # регистрация, вход, сессии, CSRF, пароли, OAuth (Yandex ID)
      account/              # профиль, настройки, удаление аккаунта, отвязка identity
      meta/                 # список систем, лицензии и метаданные SRD-пакетов
      srd/
        packs.py            # загрузчик кэшированных пакетов, метаданные класса/подкласса/вида
        schemas.py          # SrdEntryOut, SrdListResponse, SrdKindsResponse
        router.py           # публичный /api/v1/srd/{ruleset}/entries, /kinds
      characters/
        common.py           # StrictModel, UUID-валидатор, палитра, avatar_color
        dnd.py              # Pydantic-схема D&D 5e 2014/2024
        daggerheart.py      # Pydantic-схема Daggerheart
        engine.py           # валидация data, summary, computed D&D/Daggerheart, правила ресурсов
        schemas.py          # payload/response-модели API персонажей
        service.py          # CRUD, ownership, optimistic locking, calculate
        router.py           # /api/v1/characters и /api/v1/rulesets/{code}/calculate
  data/srd/                 # srd-5.1.json, srd-5.2.json — встроенные детерминированные SRD-пакеты
  tests/                    # pytest: auth, oauth, platform, characters, srd_rules
```

### 3.2. Модули и зависимости

- **`core`** — конфигурация, доменные модели, безопасность, middleware, ошибки. Не зависит от модулей.
- **`repositories`** — `UserRepository`, `IdentityRepository`, `SessionRepository`, `CharacterRepository`, `SrdRepository` и агрегат `Repositories` с `ensure_indexes()` (включая seed SRD-пакетов), `ping()`, `close()`. Реализации взаимозаменяемы через `Settings.use_memory_db`; `MemoryRepositories` наполняет SRD из пакетов при создании.
- **`auth`** — `AuthService` управляет пользователями, сессиями, паролями и OAuth; `deps.py` содержит зависимости `get_current_session`, `require_csrf`, `rate_limit_auth`.
- **`account`** — операции над текущим пользователем (`/me`, `/me/settings`, `/account`, `/account/identities/{provider}`), переиспользует `AuthService`.
- **`meta`** — публичные справочники систем и лицензий; `/api/v1/rulesets` обогащается `srd_available`, `srd_version`, `srd_entry_count` из загруженных пакетов, `/api/v1/meta/licenses` перечисляет `srd-5.1`/`srd-5.2` (CC BY 4.0).
- **`srd`** — встроенные пакеты SRD 5.1/5.2 (`load_srd_packs`, метаданные классов/подклассов/видов) и публичный API поиска/деталей/типов записей.
- **`characters`** — валидация листов по системам, расчёт `computed` (полный движок D&D 5e с мультиклассом, baseline Daggerheart) и `summary`, сервис с проверкой владельца, optimistic locking и лимитом персонажей.

### 3.3. Обработка запроса

1. `BodySizeLimitMiddleware` проверяет `Content-Length` и размер тела; при превышении — `413` JSON без передачи запроса дальше.
2. `SecurityHeadersMiddleware` добавляет заголовки безопасности, `Cache-Control: no-store` для `/api/*`, HSTS в production.
3. FastAPI валидирует payload Pydantic-схемами (`extra="forbid"`, `str_strip_whitespace`); ошибки валидации преобразуются в единый JSON.
4. Для защищённых маршрутов `get_current_session` читает cookie `tc_session`, находит сессию по SHA-256 токена, проверяет срок/отзыв и продлевает сессию (не чаще раза в час).
5. Для мутаций `require_csrf` сравнивает заголовок `X-CSRF-Token` с CSRF-токеном сессии (или cookie `tc_csrf` для анонимных запросов).
6. Сервис выполняет доменную операцию через репозитории; `ServiceError` преобразуется в JSON `{detail, ...}` с нужным статусом.
7. `StorageError` (MongoDB недоступна, повреждённый документ) → `503` с `Retry-After: 5` и понятным сообщением; приложение продолжает работать, `/api/health` сообщает об ошибке.
8. Неизвестные пути `/api/*` возвращают JSON-`404`; остальные GET-пути без расширения отдают `index.html` SPA (с `Cache-Control: no-cache`), если SPA собрана.

### 3.4. Конфигурация

Все параметры задаются переменными окружения / `.env` (`Settings` в `app/core/config.py`). Полная таблица — в [development.md](development.md#конфигурация). Ключевые режимы:

- `APP_ENV=production` включает `Secure`-cookie, HSTS и отключает `/docs`, `/redoc`, `/openapi.json`, если `DOCS_ENABLED` не задан явно.
- `USE_MEMORY_DB=true` переключает репозитории на in-memory (данные теряются при перезапуске).
- `MAX_BODY_BYTES` (по умолчанию 65 536) и `MAX_CHARACTERS` (по умолчанию 100) ограничивают нагрузку.

## 4. Frontend

SPA на Vue 3 + TypeScript strict. Исходники — в `frontend/src`:

```text
frontend/src/
  main.ts                 # создание приложения, Pinia, router, i18n, тема, 401-handler
  App.vue                 # корневой компонент + ToastHost
  style.css               # CSS-токены, Tailwind, компонентные классы
  app/
    router.ts             # маршруты, auth-guard, заголовки страниц
    layout/               # AppShell, AuthLayout, PublicLayout
  components/             # BaseDialog, ToastHost, AvatarBadge, PasswordField, ...
    characters/           # CharacterCard, CreateCharacterDialog
    srd/                  # SrdPicker (поиск, фильтры, карточки, bottom sheet/dialog)
    sheet/                # секции листа D&D 5e (Basics, Abilities, Combat, Spells,
                          # Features, Inventory, Notes) + SheetOverrideInput
    wizard/               # WizardChoiceCard и шаги визарда D&D 5e (System..Finish)
    settings/             # PasswordDialog, DeleteAccountDialog
  pages/                  # Login, Register, OAuthCallback, Characters, CharacterSheet,
                          # CharacterWizard, Settings, About, Privacy, NotFound
  stores/                 # Pinia: auth, characters, ui
  shared/                 # api.ts, types.ts, validation.ts, theme.ts, oauth.ts, characters.ts,
                          # srd.ts, dnd.ts, dndSheet.ts, wizard.ts
  i18n/                   # русские строки (ru.ts)
  tests/                  # Vitest: api, auth, characters, validation, dnd, srd, wizard
```

- **Роутинг:** `createWebHistory`, guard загружает `auth.bootstrap()`, защищает `requiresAuth` (редирект на `/login?next=...`), не пускает авторизованных на `guestOnly` (`/login`, `/register`), проверяет `next` только как внутренний путь.
- **Состояние:** Pinia-сторы `auth` (пользователь, идентичности, настройки, CSRF, bootstrap), `characters` (список, фильтры, действия), `ui` (тосты, в том числе с действием «Вернуть»). Фильтры списка намеренно не сохраняются в URL/localStorage и сбрасываются при выходе.
- **Лист и визард D&D 5e:** `useDndSheet` (`shared/dndSheet.ts`) держит загруженный `data`, `computed`, dirty-состояние, live-пересчёт через `calculate` (debounce 200 мс) и явное сохранение `PUT` с `version`/`If-Match` (обработка `409`/`422`/`404`/`503`); секции листа — `components/sheet/*`. Визард (`CharacterWizardPage` + `components/wizard/*`) хранит черновик в `localStorage` (`tc:wizard:{userId}:{ruleset}`), валидирует шаги и собирает `data` в `shared/wizard.ts` (используя `shared/srd.ts` и `shared/dnd.ts`).
- **SRD и пикер:** публичные функции `shared/srd.ts` (`searchSrdEntries`, детали, виды, русские подписи/факты); `SrdPicker` используется на листе и в визарде, выбранные сущности сохраняются в листе как `ref` + снимок.
- **HTTP:** `shared/api.ts` — обёртка над `fetch` с `credentials: 'same-origin'`, автоматической подстановкой `X-CSRF-Token` для мутаций, нормализацией ошибок в `ApiError`, обработкой `204`, `Retry-After` и глобальным обработчиком `401`.
- **Тема:** тёмная по умолчанию, светлая через `:root[data-theme="light"]`; выбор `system` следует `prefers-color-scheme`, значение хранится в `localStorage` (`tc:theme`) и синхронизируется с настройками пользователя.
- **i18n:** все пользовательские строки в `ru.ts`; форматирование дат/плюрализация — в `shared/characters.ts`.
- **Сборка:** Vite собирает в `frontend/dist`, который раздаёт FastAPI. В dev Vite проксирует `/api` на `http://localhost:8000`.

Подробнее об экранах, UX-паттернах и дизайн-системе — [frontend.md](frontend.md).

## 5. Развёртывание

```text
deploy/
  Dockerfile.api      # multi-stage: сборка SPA (node:26-alpine) + runtime Python 3.13
  docker-compose.yml  # mongo, mongo-init, api, caddy
  Caddyfile           # reverse_proxy api:8000, автоматический HTTPS для {$DOMAIN}
```

- **`mongo`** — `mongo:7` с `--replSet rs0` и volume `mongo_data`; healthcheck через `mongosh`.
- **`mongo-init`** — одноразово инициализирует replica set `rs0`.
- **`api`** — собирает SPA и backend в одном образе, работает во внутренней сети, наружу не публикуется. Healthcheck бьёт `/api/health`.
- **`caddy`** — публикует 80/443, проксирует на `api:8000`, автоматически получает TLS-сертификат для `DOMAIN`.

В production `.env` задаёт `APP_ENV=production`, `SECRET_KEY`, `DOMAIN`, `PUBLIC_BASE_URL`, ключи Yandex OAuth. Подробности и команды — [development.md](development.md#деплой).

## 6. Ключевые решения

| Решение | Выбор | Причина |
| --- | --- | --- |
| Backend framework | FastAPI + Pydantic v2 | API-first SPA, строгая типизация, автодокументация в dev |
| Хранилище | MongoDB 7 (replica set) | Листы — естественные JSON-документы; replica set готов к транзакциям |
| Доступ к данным | Protocol-репозитории + memory/Mongo | Возможность перейти на PostgreSQL без переписывания сервисов |
| Аутентификация | Серверные сессии в HttpOnly cookie, 30 дней | Проще отзывать, безопаснее для SPA на одном origin |
| OAuth | Authorization Code + PKCE, HMAC-cookie состояния | Современный безопасный flow; только Yandex ID в MVP |
| Линковка | Только явно из настроек, не по email | Защита от захвата аккаунта |
| Конкурентность | `version` + атомарный `find_one_and_update` → `409` | Проверено в предыдущей реализации; данные не затираются молча |
| Расчёты листов | Только backend; `computed` не хранится в `data` | Единственный источник истины, лист компактен, правила меняются централизованно |
| Раздача SPA | FastAPI отдаёт `frontend/dist` | Один origin, простые cookie/CSP, один контейнер |
| UI | CSS-токены + Tailwind CSS 4, без тяжёлой UI-библиотеки | Контроль размера и стиля, mobile-first |
| Деплой | VPS + Docker Compose + Caddy | Достаточно для пет-проекта, HTTPS из коробки |

## 7. Ограничения и развитие

- **Движок D&D 5e — расчётный (этап 3), Daggerheart — baseline (этап 2/4):** для D&D считаются мультикласс, полу-/третькастеры, пул договора, Unarmored Defense, HP/кости хитов, КД, атаки и spell save DC/атака; полный движок Daggerheart — этап 4. Подробный список формул — в [sheets/dnd5e.md](sheets/dnd5e.md#6-расчёты-computed) и [sheets/daggerheart.md](sheets/daggerheart.md#5-расчёты-computed-на-этапе-2).
- Страницы листа и визарда D&D 5e реализованы; для Daggerheart лист и визард — заглушки до этапа 4.
- SRD-справочник ограничен встроенными пакетами 5.1/5.2 (загружаются в `srd_entries` при старте); пользовательских/хоумбрю-паков и коллекции `rulesets` нет, системы и лицензии собираются в `meta` из пакетов.
- In-memory rate limiter подходит для одного процесса; при горизонтальном масштабировании потребуется общее хранилище.
- Переход на PostgreSQL возможен через новые реализации Protocol-репозиториев; сервисы и API при этом не меняются.
