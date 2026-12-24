# Разработка и деплой

Практическое руководство: локальный запуск backend и frontend, параметры конфигурации, проверки, CI, Docker-сборка и эксплуатация на VPS. Контракты API — в [api.md](api.md), архитектура — в [architecture.md](architecture.md), меры безопасности — в [security.md](security.md).

## Требования

- **Python 3.12+** (CI и Docker-образ используют Python 3.13);
- **Node.js 26 / npm 11** (версии CI и Docker-сборки; для локальной работы подойдёт совместимая версия Node);
- **MongoDB 7** — опционально: без неё можно работать на in-memory репозиториях;
- **Docker + Docker Compose** — для production-подобного запуска и деплоя.

Команды ниже показаны для Windows PowerShell; на Linux/macOS пути к интерпретатору виртуального окружения — `.venv/bin/python`.

## Быстрый старт

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

Запуск с in-memory хранилищем (MongoDB не нужна, данные теряются при перезапуске):

```powershell
$env:USE_MEMORY_DB = "true"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Запуск с MongoDB: скопируйте `.env.example` из корня репозитория в `.env`, при необходимости поправьте `MONGODB_URL` и запустите:

```powershell
# из backend/
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000 --env-file ../.env
```

Либо из корня репозитория (с интерпретатором из `backend/.venv`):

```powershell
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000 --env-file .env
```

- `Settings` читает `.env` из **текущей рабочей директории**; если запускать `uvicorn` из `backend/` без `--env-file`, корневой `.env` не подхватится.
- По умолчанию `MONGODB_URL=mongodb://localhost:27017/?replicaSet=rs0` — это адрес single-node replica set из `deploy/docker-compose.yml`. Для standalone MongoDB локально уберите параметр `replicaSet`.
- Swagger UI в development: `http://localhost:8000/docs`; ReDoc: `/redoc`; OpenAPI: `/openapi.json`. Health-check: `GET /api/health` → `{"status":"ok"}` (или `503`, если хранилище недоступно).
- Если SPA ещё не собрана, backend всё равно отдаёт API; корневые GET-маршруты вернут `404` с подсказкой выполнить `npm run build` во `frontend/`.

### Frontend

```powershell
cd frontend
npm ci
npm run dev
```

Vite поднимает dev-сервер на `http://localhost:5173` и проксирует `/api` на `http://localhost:8000` (см. `vite.config.ts`). Удобный рабочий режим: backend на 8000 (с `USE_MEMORY_DB=true`) и Vite на 5173.

Production-сборка:

```powershell
cd frontend
npm run build
```

Результат — `frontend/dist`; его раздаёт FastAPI на том же origin (`http://localhost:8000`). `index.html` отдаётся с `Cache-Control: no-cache`, статика — из `/assets`; SPA-fallback не срабатывает для путей с точкой в последнем сегменте и для `docs`/`redoc`/`openapi.json`. Каталог можно переопределить через `FRONTEND_DIST`.

## Конфигурация

Параметры задаются переменными окружения или файлом `.env` (`Settings` в `backend/app/core/config.py`, `pydantic-settings`). Загрузка: `.env` из текущей рабочей директории, кодировка UTF-8, имена переменных регистронезависимы, неизвестные переменные игнорируются (`extra="ignore"`, поэтому `DOMAIN` для Caddy не мешает backend). Шаблон — [`.env.example`](../.env.example); `.env` в `.gitignore` и не должен попадать в репозиторий.

| Переменная | По умолчанию | Ограничения и поведение |
| --- | --- | --- |
| `APP_ENV` | `development` | Строка; пробелы обрезаются, регистр приводится к нижнему. Значения `prod` и `production` включают production-режим (`production=true`). |
| `DOCS_ENABLED` | не задано (`None`) | `true`/`false` или пусто. Если не задано: документация доступна вне production и отключена в production. Явное значение переопределяет авторежим. |
| `FRONTEND_DIST` | `<repo>/frontend/dist` | Путь к собранной SPA; по умолчанию вычисляется относительно `backend/app/core/config.py` и не зависит от CWD. |
| `MAX_BODY_BYTES` | `65536` | Минимум `1024`. Лимит тела HTTP-запроса (`413` при превышении). |
| `MAX_CHARACTERS` | `100` | Минимум `1`. Лимит числа персонажей пользователя по всем статусам (`409` при превышении). |
| `MONGODB_URL` | `mongodb://localhost:27017/?replicaSet=rs0` | Строка подключения PyMongo; в Compose переопределяется на `mongodb://mongo:27017/?replicaSet=rs0`. |
| `MONGODB_DB` | `tabletop_characters` | Имя базы данных. |
| `USE_MEMORY_DB` | `false` | `true` переключает репозитории на in-memory реализации; MongoDB не используется, данные теряются при перезапуске. |
| `SESSION_TTL_DAYS` | `30` | Целое `1..365`. Срок жизни серверной сессии; продлевается при активности (см. [security.md](security.md#3-сессии)). |
| `COOKIE_SECURE` | не задано (`None`) | `true`/`false` или пусто. Если не задано: `true` в production, иначе `false`. |
| `SECRET_KEY` | `dev-insecure-change-me` | Ключ HMAC для подписи OAuth-cookie. В production обязательно заменить на длинную случайную строку. |
| `PUBLIC_BASE_URL` | `http://localhost:8000` | Публичный origin приложения без завершающего `/`; используется для вычисления OAuth redirect URI. |
| `YANDEX_CLIENT_ID` | `""` | Client ID приложения Yandex ID; пустое значение — провайдер не настроен. |
| `YANDEX_CLIENT_SECRET` | `""` | Client Secret приложения Yandex ID. |
| `YANDEX_REDIRECT_URI` | `""` | Явный redirect URI; если пусто — `<PUBLIC_BASE_URL>/api/v1/auth/oauth/yandex/callback`. |
| `OAUTH_STATE_TTL_SECONDS` | `600` | Целое `60..3600`. Срок жизни подписанной OAuth-cookie `tc_oauth`. |
| `RATE_LIMIT_ATTEMPTS` | `10` | Минимум `1`. Число попыток `POST /auth/register` и `POST /auth/login` в окне (по IP). |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Минимум `1`. Длина окна rate limiting в секундах. |

Производные свойства `Settings`:

- `production` — `true` для `APP_ENV=prod|production`; включает `Secure`-cookie по умолчанию, HSTS и отключение docs.
- `docs_available` — `DOCS_ENABLED`, если задан явно, иначе `not production`.
- `cookies_secure` — `COOKIE_SECURE`, если задан явно, иначе `production`.
- `yandex_callback_url()` — `YANDEX_REDIRECT_URI` или `<PUBLIC_BASE_URL без завершающего />/api/v1/auth/oauth/yandex/callback`.
- `is_memory()` — выбор реализаций репозиториев (`memory`/`mongo`).

Дополнительно `deploy/docker-compose.yml` и `deploy/Caddyfile` читают из корневого `.env` переменную `DOMAIN` (домен для автоматического HTTPS Caddy; по умолчанию `localhost`). В `deploy/` Compose также принудительно задаёт `APP_ENV=production` и `MONGODB_URL` для сервиса `api`.

Для OAuth в Yandex ID redirect URI должен совпадать с `YANDEX_REDIRECT_URI` (или вычисленным значением): локально — `http://localhost:8000/api/v1/auth/oauth/yandex/callback` (при входе через backend), в production — `https://<домен>/api/v1/auth/oauth/yandex/callback`. Без `YANDEX_CLIENT_ID`/`YANDEX_CLIENT_SECRET` кнопка входа через Yandex недоступна (старт входа вернёт редирект с `oauth_error=unavailable`, привязка — `503`).

## Проверки и тесты

Backend (из `backend/`, MongoDB не требуется — тесты используют in-memory репозитории):

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check app tests
```

Frontend (из `frontend/`):

```powershell
npm run typecheck
npm test
npm run build
```

- `npm test` запускает Vitest (`vitest run`) с `happy-dom` и `src/tests/setup.ts`; `npm run build` включает `vue-tsc -b` и `vite build`.
- Состояние на конец этапа 3: backend **57 passed**, `ruff` без замечаний; frontend **89 тестов**, `typecheck` и `build` успешны (Vite предупреждает о размере чанка >500 kB — не ошибка).
- `mypy` присутствует в dev-зависимостях и настроен в `pyproject.toml`, но в обязательный набор проверок и CI не входит.
- Покрытие кода и E2E-тесты браузера на этапе 3 не настроены; API-тесты покрывают auth/OAuth (с моками), платформу, персонажей, ownership, optimistic locking, контракты листов, SRD-справочник и расширенный движок D&D 5e (мультикласс, редакционные различия, данные визарда). Frontend-тесты — стор авторизации/персонажей, API-клиент, валидаторы, хелперы D&D, SRD-утилиты и логика визарда (черновик, характеристики, валидация шагов, сборка листа на реальных SRD-пакетах).

## CI

`.github/workflows/ci.yml` запускается на `push` в `master`/`main` и на `pull_request`, с правами `contents: read`:

- **backend** (Ubuntu, Python 3.13, `working-directory: backend`): установка `pip install -e ".[dev]"`, `ruff check app tests`, `pytest -q`;
- **frontend** (Ubuntu, Node 26, `working-directory: frontend`): `npm ci --no-audit --no-fund`, `npm run typecheck`, `npm test`, `npm run build`.

## Деплой

Целевая схема — VPS с Docker и Docker Compose, домен направлен A/AAAA-записью на сервер, открыты порты 80 и 443 (TCP и UDP для HTTP/3 Caddy). TLS и редирект на HTTPS выполняет Caddy.

### Первичный запуск

1. Клонируйте репозиторий на сервер и создайте `.env` в корне из `.env.example`.
2. Заполните минимум:

   ```dotenv
   APP_ENV=production
   SECRET_KEY=<длинная случайная строка>
   DOMAIN=app.example.com
   PUBLIC_BASE_URL=https://app.example.com
   YANDEX_CLIENT_ID=...
   YANDEX_CLIENT_SECRET=...
   ```

   `COOKIE_SECURE` можно не задавать — в production cookie будут `Secure`. При необходимости задайте `SESSION_TTL_DAYS`, `MAX_BODY_BYTES`, `MAX_CHARACTERS`, `RATE_LIMIT_*`, `OAUTH_STATE_TTL_SECONDS`.
3. В кабинете Yandex OAuth добавьте redirect URI `https://app.example.com/api/v1/auth/oauth/yandex/callback` (либо значение `YANDEX_REDIRECT_URI`, если задаёте его явно).
4. Соберите и запустите сервисы:

   ```bash
   cd deploy
   docker compose up -d --build
   docker compose ps
   ```

5. Проверьте `https://app.example.com/api/health` — должен вернуться `{"status":"ok"}`; откройте SPA и пройдите вход.

### Сервисы Compose

| Сервис | Назначение |
| --- | --- |
| `mongo` | `mongo:7`, запуск с `--replSet rs0 --bind_ip_all`, healthcheck через `mongosh`, volume `mongo_data`, только внутренняя сеть `internal`. |
| `mongo-init` | Одноразовый контейнер `mongo:7`: инициализирует replica set `rs0` (`mongo:27017`), если он ещё не инициализирован; завершается с кодом `0`. |
| `api` | Образ из `deploy/Dockerfile.api`: stage `node:26-alpine` собирает SPA, runtime `python:3.13-slim` ставит backend, работает под непривилегированным пользователем `app`, healthcheck бьёт `/api/health`. Порт 8000 не публикуется наружу; сети `internal` и `edge`. |
| `caddy` | `caddy:2-alpine`, публикует 80/443, проксирует на `api:8000` с передачей `X-Real-IP`, автоматически получает сертификат для `DOMAIN`, пишет access-лог в stdout. Volume `caddy_data` и `caddy_config`. |

`deploy/Caddyfile` использует `{$DOMAIN:localhost}`, сжатие zstd/gzip и `reverse_proxy api:8000` с `header_up X-Real-IP {remote_host}`. Именно корректный `client_host` важен для in-memory rate limiting (см. [security.md](security.md#7-rate-limiting)). При изменении схемы прокси нужно сохранить передачу реального IP клиента.

### Обновление и эксплуатация

```bash
cd deploy
git -C .. pull
docker compose up -d --build
docker compose ps
docker compose logs -f --tail=100 api
docker compose logs -f --tail=100 caddy
```

- Данные MongoDB и сертификаты Caddy сохраняются в именованных volumes `mongo_data`, `caddy_data`, `caddy_config`. `docker compose down` volumes не удаляет; `docker compose down -v` **уничтожает данные** — не используйте без бэкапа.
- Миграций БД нет; индексы создаются при старте приложения (`ensure_indexes`), тогда же в коллекцию `srd_entries` идемпотентно загружаются встроенные SRD-пакеты 5.1/5.2 (`ReplaceOne` upsert). Если MongoDB недоступна на старте, API не падает: пишет предупреждение в лог, `/api/health` отвечает `503`, клиентские запросы получают `503` с `Retry-After: 5`. После восстановления БД перезапустите API (для досева SRD) и проверьте health и логи.
- В production `/docs`, `/redoc`, `/openapi.json` отключены (если `DOCS_ENABLED` не задан явно) и отдают `404`; HSTS и `Secure`-cookie включены.
- Rate limiter хранится в памяти процесса; API запускается одним процессом uvicorn. Для нескольких воркеров/реплик потребуется общий стор (Redis/MongoDB).

### Резервное копирование

Compose не делает бэкапы автоматически. Регулярный дамп удобно запускать с хоста (MongoDB наружу не опубликована):

```bash
cd deploy
mkdir -p backups
docker compose exec -T mongo mongodump --db tabletop_characters --archive --gzip > "backups/mongo-$(date +%F-%H%M).gz"
```

Восстановление:

```bash
docker compose exec -T mongo mongorestore --archive --gzip --drop < backups/mongo-YYYY-MM-DD-HHMM.gz
```

- Убедитесь, что в образе `mongo:7` доступны `mongodump`/`mongorestore` (MongoDB Database Tools); иначе установите инструменты на хост и запускайте их из контейнера в сети `internal` либо подключитесь к опубликованному только для бэкапа порту.
- Дампы содержат персональные данные (email, имена, персонажей) и хеши паролей — храните их с ограниченным доступом, желательно в зашифрованном виде и вне сервера приложения; периодически проверяйте восстановление на тестовом окружении.
- Бэкапы стоит запускать по cron/systemd timer с ротацией и контролем успешности; мониторинг и алерты на `/api/health` — задача этапа 5 (см. [roadmap.md](roadmap.md)).

### Чек-лист production

- `APP_ENV=production` (или `prod`), `SECRET_KEY` заменён, `.env` не закоммичен и имеет ограниченные права.
- `DOMAIN` и `PUBLIC_BASE_URL` соответствуют реальному HTTPS-домену, без завершающего `/`; Yandex redirect URI совпадает.
- Порты 80/443 открыты, MongoDB и API недоступны извне (только сети Docker).
- Настроены бэкапы MongoDB и проверено восстановление.
- Пройдены сценарии входа по email и Yandex ID, смены пароля, выхода, создания/архивации персонажа на production-домене.
- Для нескольких процессов/реплик rate limiting вынесен во внешнее хранилище (в текущей конфигурации — один процесс).
