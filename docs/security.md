# Безопасность

Документ описывает фактические механизмы защиты на конец этапа 3: пароли, токены, серверные сессии, CSRF, OAuth, изоляцию данных, лимиты и заголовки. Контракты HTTP-ошибок и cookie — в [api.md](api.md), хранение данных — в [data-model.md](data-model.md), параметры окружения — в [development.md](development.md#конфигурация).

## 1. Модель угроз и границы

- SPA и API живут на **одном origin**: CORS не настроен и не нужен, браузер сам отправляет cookie. Это упрощает защиту сессий, но требует CSRF-защиты мутаций, потому что cookie отправляются автоматически.
- Аутентификация — только **серверные сессии** в `HttpOnly` cookie; JWT и токенов в `localStorage` нет. CSRF-токен живёт в памяти SPA и в `HttpOnly` cookie, но не в `localStorage`.
- Пользователь видит и меняет только **своих** персонажей; чужие и несуществующие объекты неотличимы (`404`).
- Секреты (пароли, токены сессий, OAuth-секрет) не хранятся в открытом виде в БД и не пишутся в логи приложения. Секреты конфигурации задаются только переменными окружения / `.env` (`.env` в `.gitignore`).
- Внешний вход в MVP — только Yandex ID. Слой OAuth провайдер-агностичен, но новые провайдеры требуют отдельного адаптера и проверки.

Считается, что TLS терминируется на Caddy в production (см. [development.md](development.md#деплой)); приложение получает `Secure`-cookie и HSTS. В локальной разработке TLS нет, поэтому `Secure` по умолчанию выключен.

## 2. Пароли и токены

### 2.1. Пароли

- Хеширование — `PasswordHash.recommended()` из `pwdlib[argon2]` (Argon2id). Хеш хранится в `users.password_hash`; `null` означает OAuth-only аккаунт без пароля.
- Требования к новому паролю: **8–128 символов** (проверяются Pydantic-схемой; для входа минимум 1 символ, чтобы старые/нестандартные пароли не блокировались валидацией payload). Верхняя граница 128 защищает от чрезмерно длинных входов в Argon2.
- При входе неверный email и неверный пароль дают одинаковый ответ `401 {"detail":"Неверный email или пароль"}`. Для несуществующего пользователя или OAuth-only аккаунта пароль не проверяется.
- `verify_password` перехватывает любые исключения проверки хеша и возвращает `False`, не раскрывая детали.
- Смена пароля требует текущий пароль; установка пароля доступна OAuth-аккаунту только при наличии email и только если пароль ещё не задан.
- В БД хранится только хеш; пароль в открытом виде существует только в теле запроса и не логируется.

### 2.2. Токены и хеширование

Все случайные значения генерируются `secrets.token_urlsafe`: `new_token(bytes_count)`.

| Значение | Где создаётся | Длина `bytes_count` | Хранение |
| --- | --- | --- | --- |
| Токен сессии (`tc_session`) | `AuthService._create_session`, `_rotate_session` | 32 | В cookie — открытый токен; в БД — только `sha256_hex(raw_token)` в `sessions.token_hash` |
| CSRF-токен сессии | `_create_session`, `_rotate_session` | 24 | В `sessions.csrf_token`, в cookie `tc_csrf` и в ответах `AuthResponse.csrf_token` |
| CSRF-токен анонимного запроса | `GET /api/v1/auth/csrf` | 24 | В cookie `tc_csrf`; в БД не хранится |
| OAuth `state` | `make_state_and_verifier()` | 24 | В подписанной cookie `tc_oauth` |
| PKCE `code_verifier` | `make_state_and_verifier()` | 48 | В подписанной cookie `tc_oauth`; провайдеру уходит только `code_challenge` S256 |
| ID сущностей | `new_id()` | UUID v4 | Строковый UUID |

- Сравнение секретов и подписей — только через `constant_time_equals` (`hmac.compare_digest`); пустые значения не считаются совпадением.
- OAuth-state (`sign_payload`/`verify_payload`) — компактный токен `base64url(JSON).base64url(HMAC-SHA256)`. Внутри JSON лежат `state`, `verifier`, `mode`, `provider`, `redirect_uri` (и `user_id` для привязки) плюс `iat` (Unix-время). Подпись считается от закодированного тела ключом `SECRET_KEY`; при проверке контролируются подпись, корректность JSON и срок `iat` (`OAUTH_STATE_TTL_SECONDS`, по умолчанию 600 с). Cookie `tc_oauth` — `HttpOnly`, `SameSite=Lax`, `Secure` в production, `Path=/api/v1/auth/oauth`.
- PKCE: `code_challenge = base64url(SHA-256(verifier))` без `=`; метод `S256`.

## 3. Сессии

### 3.1. Cookie

| Cookie | Назначение | Атрибуты |
| --- | --- | --- |
| `tc_session` | Открытый токен серверной сессии | `HttpOnly`, `SameSite=Lax`, `Secure` при `cookies_secure`, `Path=/`, `Max-Age = SESSION_TTL_DAYS × 86400` |
| `tc_csrf` | CSRF-токен (double-submit для анонимных запросов; для авторизованных совпадает с токеном сессии) | `HttpOnly`, `SameSite=Lax`, `Secure` при `cookies_secure`, `Path=/api`, `Max-Age = SESSION_TTL_DAYS × 86400` |
| `tc_oauth` | Подписанное HMAC состояние OAuth-потока | `HttpOnly`, `SameSite=Lax`, `Secure` при `cookies_secure`, `Path=/api/v1/auth/oauth`, `Max-Age = OAUTH_STATE_TTL_SECONDS` |

`cookies_secure` = `COOKIE_SECURE`, если он задан явно, иначе `True` при `APP_ENV=production`/`prod` и `False` в остальных случаях. `SameSite=Lax` выбран, потому что OAuth-callback приходит cross-site GET-редиректом; при этом мутации защищены CSRF-токеном и не выполняются cross-site формами.

Выход и удаление аккаунта очищают `tc_session` (path `/`) и `tc_csrf` (path `/api`). `tc_oauth` удаляется при любом завершении OAuth-потока (успех, ошибка, отмена).

### 3.2. Документ сессии

Сессия (`sessions`) содержит `_id`, `user_id`, `token_hash` (SHA-256 токена), `csrf_token`, `user_agent` (до 300 символов), `created_at`, `last_used_at`, `expires_at`, `revoked_at`. Индексы: уникальный `token_hash`, `(user_id)`, TTL по `expires_at`. Подробнее — [data-model.md](data-model.md#23-sessions).

### 3.3. Проверка, продление и отзыв

`AuthService.resolve_session(raw_token)`:

1. Без cookie или с пустым значением — сессии нет.
2. Ищет сессию по `sha256_hex(raw_token)`; сырой токен в БД не сравнивается и не хранится.
3. Отклоняет сессию при `revoked_at != null` и при `expires_at <= now`.
4. Проверяет, что пользователь ещё существует (иначе сессия недействительна).
5. Продлевает сессию при активности, но не чаще раза в час: обновление происходит, если `last_used_at + 1h <= now` или оставшийся срок меньше `ttl − 1h`. При обновлении ставятся `last_used_at = now` и `expires_at = now + SESSION_TTL_DAYS`. Иначе запись в БД не выполняется.

Сессия живёт `SESSION_TTL_DAYS` (по умолчанию 30, допустимо 1–365) от последнего продления; TTL-индекс MongoDB удаляет истёкшие документы. «Запомнить меня» нет; на разных устройствах могут быть независимые сессии.

Отзыв:

- `POST /auth/logout` отзывает текущую сессию (`revoked_at = now`) и очищает cookie.
- Смена или установка пароля (`_rotate_session`): текущая сессия сохраняется, но получает **новый** токен, новый CSRF-токен, сброшенные `last_used_at`/`expires_at`; все остальные сессии пользователя отзываются. Ответ устанавливает новые cookie и возвращает новый `csrf_token`.
- Удаление аккаунта удаляет все сессии пользователя.
- Сессия также становится недействительной при истечении срока или удалении пользователя.

## 4. Защита от CSRF

- Защищены все мутирующие методы (`POST`, `PUT`, `PATCH`, `DELETE`) на маршрутах, где объявлена зависимость `require_csrf`; для персонажей — все мутации, включая `POST /rulesets/{code}/calculate`.
- Клиент передаёт токен в заголовке `X-CSRF-Token`; сравнение — `constant_time_equals`.
- Для авторизованного запроса ожидаемое значение — `session.csrf_token`; для анонимного (`register`, `login`) — cookie `tc_csrf`. Cookie `tc_csrf` ставится `GET /auth/csrf`, а также при входе/регистрации и смене пароля.
- Проверка CSRF выполняется до требования сессии: запрос без токена и без входа получает `403`, а не `401`. Если CSRF пройден, но сессии нет — `401`.
- Токен хранится в памяти SPA (`shared/api.ts`), автоматически подставляется для мутаций; при отсутствии токена клиент сначала запрашивает `GET /auth/csrf` (single-flight, чтобы параллельные запросы не плодили запросы). В `localStorage` CSRF-токен не пишется.
- `tc_csrf` — `HttpOnly`, `Path=/api`: JavaScript не может прочитать cookie, но получает значение из JSON-ответа и отправляет его в заголовке. Это сознательный double-submit-вариант для одного origin: без валидного токена в заголовке мутация невозможна, а злоумышленник с другого origin не может прочитать ответ или выставить произвольный заголовок без CORS.
- Ошибка: `403 {"detail":"CSRF token missing or invalid"}`.

## 5. OAuth 2.0 (Yandex ID)

Поток — **Authorization Code + PKCE (S256)** с `state`, привязанным к подписанной `HttpOnly` cookie. Провайдер по умолчанию и единственный в MVP — `yandex`; неизвестный провайдер даёт `404 {"detail":"Провайдер входа не найден"}`.

### 5.1. Начало входа и привязки

- `GET /auth/oauth/{provider}/start` — публичный. Создаёт `state` и `verifier`, формирует `authorize_url` с `code_challenge`/`code_challenge_method=S256`, сохраняет подписанный payload в `tc_oauth` (`mode=login`) и отвечает `302` на провайдера. Если провайдер не настроен или адаптер вернул `ServiceError` — `302 /login?oauth_error=unavailable` (без раскрытия деталей).
- `POST /auth/oauth/{provider}/link/start` — требует CSRF и сессию. Возвращает `200 {authorize_url}` и ставит `tc_oauth` с `mode=link` и `user_id` текущего пользователя. Не настроенный провайдер — `503`.
- `redirect_uri` фиксируется в подписанном cookie и передаётся провайдеру и при обмене кода; подменить его параметром запроса нельзя.

### 5.2. Callback

Обработчик `GET /auth/oauth/{provider}/callback` (и `/link/callback`) до обмена кода проверяет:

1. Подпись, срок `iat` и структуру `tc_oauth`.
2. Совпадение `provider` в URL и в payload.
3. Совпадение `state` из query с payload (constant-time).

Любая ошибка → `failed`. Если провайдер вернул `error` или нет `code` → `cancelled`. Только после этого выполняется обмен кода с `code_verifier` и сохранённым `redirect_uri` (`httpx.AsyncClient(timeout=10.0)`); сетевая ошибка/некорректный ответ/отсутствие `access_token` или `id` → `failed` (внутри — `ServiceError(502, ...)`).

**Вход (`mode=login`):**

- Известная идентичность `(provider, provider_user_id)` → сессия для её пользователя.
- Если email провайдера совпадает с email существующего аккаунта → **`email_conflict`**, автоматическая привязка по email запрещена (защита от захвата аккаунта через провайдера с неподтверждённым/чужим email). Пользователь должен войти существующим способом и привязать провайдера явно в настройках.
- Иначе создаётся новый пользователь (email может быть `null`, если провайдер его не вернул) и идентичность. При гонке двух первых входов (`DuplicateError`) используется победившая идентичность; при прочих ошибках созданный пользователь удаляется; если завершить вход нельзя — `409`.
- Успех: `302 /auth/callback?status=ok`, устанавливаются `tc_session` и `tc_csrf`, `tc_oauth` удаляется. SPA-страница `/auth/callback` вызывает `GET /auth/me` и переходит на сохранённый безопасный `next` или `/`.
- Ошибки: `302 /login?oauth_error=email_conflict|failed|cancelled|unavailable`.

**Привязка (`mode=link`):**

- Привязывает профиль к `user_id` из подписанной cookie; результат — `302 /settings?oauth=...` (`linked`, `already_linked_other`, `provider_already_linked`, `user_missing`, `failed`, `cancelled`).
- Повторная привязка той же идентичности к тому же пользователю идемпотентна. Идентичность, уже принадлежащая другому пользователю, не перепривязывается.
- Отвязка доступна только для привязанного провайдера (`404`, если не привязан) и запрещена, если это единственный способ входа (`409 "Нельзя отвязать единственный способ входа"`). Если задан пароль, единственную OAuth-идентичность отвязать можно.

`tc_oauth` удаляется при любом исходе callback, поэтому повторное использование перехваченного состояния/кода невозможно в рамках одного браузера.

## 6. Изоляция данных и приватность

- Все операции с персонажами (`list`, `get`, `update`, `patch`, `archive`, `restore`, `delete`, `calculate`) требуют действующую сессию. Мутации дополнительно требуют CSRF. Публичный SRD-справочник (`GET /api/v1/srd/{ruleset}/...`, `GET /api/v1/rulesets`, `GET /api/v1/meta/licenses`) доступен без сессии и CSRF; пользовательских данных он не содержит.
- Владелец не принимается из тела/query: `owner_id` берётся только из сессии. Репозитории фильтруют по `owner_id`; чужой или отсутствующий персонаж всегда даёт `404 {"detail":"Персонаж не найден"}` — существование чужих записей не раскрывается.
- `ruleset_code` иммутабелен после создания; `PATCH` меняет только `name`, `summary`, `status`; `PUT` — `name` (опционально) и `data` с полной валидацией. `extra="forbid"` не позволяет подменить служебные поля.
- Optimistic locking (`version` / `If-Match`) защищает от «тихого» затирания: при устаревшей версии `PUT` отвечает `409` с актуальными `version`, `updated_at`, `status`, не меняя документ.
- Лимит `MAX_CHARACTERS` (по умолчанию 100, по всем статусам) ограничивает объём данных одного пользователя; превышение — `409`.
- Email нормализуется к нижнему регистру и уникален (partial unique index); в MVP email нельзя изменить. `display_name` обрезается, 1–100 символов.
- Удаление аккаунта (`DELETE /account`) необратимо удаляет персонажей, идентичности, сессии и пользователя. Для аккаунта с паролем обязателен текущий пароль (проверяется по хешу; без/с неверным паролем — `422`). OAuth-only аккаунт можно удалить без тела запроса. После удаления cookie очищаются, а SPA дополнительно стирает пользовательские ключи `localStorage` с префиксами `tc:wizard:{id}:`, `tc:cache:{id}:`, `tc:characters:{id}:` и `tc:oauth-next` из `sessionStorage`.
- Минимизация ПДн: хранятся email (если есть), отображаемое имя, хеш пароля, идентификаторы провайдера, `email_at_provider` (информационно), настройки, сессии и личные данные персонажей. Подтверждения email, рассылок и сброса пароля по почте в MVP нет.

## 7. Rate limiting

- `RateLimiter` (`app/core/rate_limit.py`) — in-memory скользящее окно на `deque` меток `time.monotonic()` под `asyncio.Lock`.
- Параметры: `RATE_LIMIT_ATTEMPTS` (по умолчанию 10), `RATE_LIMIT_WINDOW_SECONDS` (по умолчанию 60). Ключ — `f"{request.url.path}:{client_host}"`, то есть лимиты на `POST /api/v1/auth/register` и `POST /api/v1/auth/login` независимы и считаются по IP клиента.
- Учитываются все попытки (успешные и неуспешные); после успешного входа счётчик не сбрасывается.
- Превышение — `429 {"detail":"Слишком много попыток. Попробуйте позже"}` с `Retry-After` (целые секунды до освобождения окна, минимум 1). SPA показывает сообщение с «Повторите через N с.».
- **Ограничения:** состояние живёт в памяти одного процесса и теряется при перезапуске; при нескольких воркерах/инстансах нужен общий стор (Redis/MongoDB). SRD-запросы (`GET /api/v1/srd/...`) rate limiting не ограничивает — это публичное чтение справочника. В Docker API запускается одним процессом uvicorn с `--proxy-headers --forwarded-allow-ips "*"`, а Caddy проксирует запросы и передаёт `X-Real-IP`; при изменении схемы прокси нужно сохранить корректный `client_host`, иначе все клиенты попадут в один bucket. За обратным прокси доверять `X-Forwarded-*` можно только от доверенного прокси.

## 8. Ограничение размера запросов

`BodySizeLimitMiddleware` (`app/core/middleware.py`) применяется ко всем HTTP-запросам:

- Если `Content-Length` больше `MAX_BODY_BYTES` (по умолчанию 65 536, минимум 1024), запрос сразу отклоняется.
- Иначе тело читается чанками и суммируется; при превышении лимита в процессе чтения возвращается `413 {"detail":"Request body is too large"}`, запрос дальше не передаётся.
- Допустимое тело буферизуется в памяти и передаётся приложению через `replay_receive`.
- `MAX_BODY_BYTES` ограничивает и JSON-листы персонажей; при росте листов (этапы 3–4) лимит при необходимости увеличивается в конфигурации.

## 9. Заголовки безопасности и CSP

`SecurityHeadersMiddleware` добавляет заголовки к каждому HTTP-ответу и **не перезаписывает** уже установленные приложением значения.

| Заголовок | Значение |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |
| `Content-Security-Policy` | см. ниже |
| `Cache-Control` | `no-store` только для `/api` и `/api/*` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` только в production |

CSP:

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'
```

- `script-src 'self'` — без inline-скриптов и внешних источников; `style-src 'unsafe-inline'` нужен для инлайн-стилей Vue/Tailwind (динамические CSS-переменные, `style="..."` в шаблонах); `img-src 'self' data:` — только свои ресурсы и data-URI; `frame-ancestors 'none'` и `X-Frame-Options: DENY` запрещают встраивание.
- В development для страниц Swagger/ReDoc (`/docs`, `/docs/*`, `/redoc`, `/redoc/*`) CSP не выставляется, чтобы работала их встроенная разметка; на `/openapi.json` CSP остаётся. В production `/docs`, `/redoc`, `/openapi.json` не монтируются (если `DOCS_ENABLED` не включён явно) и отдают `404`.
- `Cache-Control: no-store` для API предотвращает кеширование ответов с пользовательскими данными; `index.html` SPA отдаётся с `no-cache`, статика `/assets` — как обычно.
- HSTS включается только при `APP_ENV=production`/`prod`. Заголовок `Cache-Control: no-store` не ставится для SPA-маршрутов и статики.

## 10. Ошибки и утечки

- `ServiceError` → JSON `{"detail": <строка или список issue>, ...extra}`; поле `field`, переданное в `ServiceError`, сохраняется на объекте исключения, но **не попадает в JSON**. `StorageError` → `503 {"detail":"Сервис временно недоступен. Попробуйте позже."}` + `Retry-After: 5`; подробности пишутся в серверный лог, клиенту не отдаются.
- Ошибки валидации FastAPI/Pydantic → `422` со списком `{loc, field, msg, type}` без префиксов `body/query/path`; ошибки схем/правил листов → `422` со списком `{loc, field, msg, type}` (тексты правил на русском).
- Неизвестные `/api/*` — `404 {"detail":"Not found"}`; SPA fallback не отдаёт `index.html` для путей с точкой в последнем сегменте и для `docs/redoc/openapi.json` (защита от обхода отключённой документации).
- В production документация отключена по умолчанию; исключение — явный `DOCS_ENABLED=true`. В лог пишутся только предупреждение о недоступности БД на старте и ошибки `StorageError` (без тел запросов и секретов).

## 11. Конфигурация production

Чек-лист (полная таблица параметров — [development.md](development.md#конфигурация)):

- `APP_ENV=production` (или `prod`): включает `Secure`-cookie, HSTS и отключает `/docs`, `/redoc`, `/openapi.json`, если `DOCS_ENABLED` не задан явно. Регистр и пробелы нормализуются.
- `SECRET_KEY` — длинная случайная строка, уникальная для окружения; значение по умолчанию `dev-insecure-change-me` предназначено только для разработки (им подписывается OAuth-cookie).
- `COOKIE_SECURE` — оставить не заданным (тогда следует `APP_ENV`) или явно `true`; `false` в production допустим только для осознанной отладки.
- `PUBLIC_BASE_URL=https://<домен>` без завершающего `/`; `YANDEX_CLIENT_ID` / `YANDEX_CLIENT_SECRET` — только через окружение; `YANDEX_REDIRECT_URI` по умолчанию `<PUBLIC_BASE_URL>/api/v1/auth/oauth/yandex/callback` и должен совпадать с настройкой приложения Yandex OAuth.
- `DOMAIN` для Caddy; порты 80/443 открыты, MongoDB и API доступны только во внутренней сети Docker.
- `MAX_BODY_BYTES`, `MAX_CHARACTERS`, `RATE_LIMIT_*`, `SESSION_TTL_DAYS` — задать осознанно; для нескольких воркеров потребуется внешний rate limiter.
- В production `/docs` недоступны; при необходимости временно включить `DOCS_ENABLED=true` и затем выключить.
- `.env` не коммитится; бэкапы MongoDB (`mongodump`) содержат ПДн и должны храниться защищённо (см. [development.md](development.md#деплой)).

## 12. Ограничения и дальнейшие шаги

- Rate limiter in-memory (один процесс); распределённый лимит — при масштабировании.
- Нет подтверждения email, сброса пароля по почте, MFA и списка активных сессий с отзывом по одной (отзыв всех прочих есть при смене пароля). Кандидаты — в [roadmap.md](roadmap.md).
- Нет отдельного аудит-лога входов и изменений; есть только серверные логи ошибок хранилища.
- CSP допускает `style-src 'unsafe-inline'`; при желании ужесточить до nonce/hash потребуется пересмотреть инлайн-стили SPA.
- В MVP нет шаринга: доступ только у владельца. Модель данных готова к `character_shares` (см. [data-model.md](data-model.md#6-будущие-сущности-вне-mvp)).
- При добавлении новых OAuth-провайдеров нужно реализовать адаптер `OAuthProvider`, проверить поток привязки и запрет автолинковки по email, а также обновить UI-ошибки OAuth.
