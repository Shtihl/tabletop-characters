# REST API

Базовый префикс API — `/api/v1`, health-check — `/api/health`. Все запросы и ответы в формате JSON (UTF-8); даты — ISO 8601 UTC; идентификаторы — строковые UUID. SPA и API находятся на одном origin, поэтому CORS не используется, а браузер автоматически отправляет cookie.

## 1. Общие правила

### 1.1. Аутентификация и CSRF

- Защищённые маршруты читают cookie `tc_session`. Если cookie нет, сессия отозвана, истекла или пользователь удалён — `401 {"detail":"Требуется вход"}`.
- Все мутирующие запросы (`POST`, `PUT`, `PATCH`, `DELETE`) требуют заголовок `X-CSRF-Token`.
  - Для авторизованного запроса токен сравнивается с `session.csrf_token` (значение приходит в `AuthResponse.csrf_token` и в `GET /auth/me`).
  - Для анонимного запроса (`register`, `login`) токен сравнивается с cookie `tc_csrf`, которую ставит `GET /auth/csrf`.
  - При отсутствии или несовпадении токена — `403 {"detail":"CSRF token missing or invalid"}`. Проверка CSRF выполняется до проверки сессии, поэтому запрос без токена и без входа получает `403`, а не `401`.
- Токен в `localStorage` не хранится: SPA получает его из ответов `/auth/*` или через `/auth/csrf` и держит в памяти.

Cookie:

| Cookie | Назначение | Атрибуты |
| --- | --- | --- |
| `tc_session` | Токен серверной сессии | `HttpOnly`, `SameSite=Lax`, `Secure` в production, `Path=/`, `Max-Age = SESSION_TTL_DAYS` |
| `tc_csrf` | CSRF-токен (double-submit для анонимных запросов) | `HttpOnly`, `SameSite=Lax`, `Secure` в production, `Path=/api` |
| `tc_oauth` | Подписанное HMAC состояние OAuth-потока | `HttpOnly`, `SameSite=Lax`, `Secure` в production, `Path=/api/v1/auth/oauth`, `Max-Age = OAUTH_STATE_TTL_SECONDS` |

### 1.2. Форматы ошибок и статусы

| Статус | Когда | Тело |
| --- | --- | --- |
| `401` | Нет/недействительна сессия, неверный email или пароль | `{"detail": "..."}` |
| `403` | Отсутствует/неверный CSRF-токен | `{"detail": "CSRF token missing or invalid"}` |
| `404` | Нет сущности, чужая сущность, неизвестный маршрут, система или провайдер | `{"detail": "..."}` |
| `409` | Дубликат email, конфликт версии, лимит персонажей, конфликт привязки OAuth, нельзя отвязать единственный способ входа | `{"detail": "...", ...}` (см. ниже) |
| `413` | Тело запроса больше `MAX_BODY_BYTES` | `{"detail": "Request body is too large"}` |
| `422` | Ошибка валидации payload или схемы/правил листа | `{"detail": ...}` (см. ниже) |
| `429` | Превышен rate limit на `register`/`login` | `{"detail": "Слишком много попыток. Попробуйте позже"}` + заголовок `Retry-After` |
| `503` | Недоступно хранилище или OAuth-провайдер | `{"detail": "Сервис временно недоступен. Попробуйте позже."}` + `Retry-After: 5` (для хранилища) |

Особые форматы:

- **Валидация FastAPI/Pydantic (422):**
  ```json
  {
    "detail": [
      { "loc": ["body", "password"], "field": "password", "msg": "String should have at least 8 characters", "type": "string_too_short" }
    ],
    "message": "Проверьте заполнение полей"
  }
  ```
  `field` — путь без служебных префиксов `body`/`query`/`path`.
- **Ошибки доменного сервиса (422, `ServiceError`):** `{"detail": "Неверный текущий пароль"}` — строка без поля `message`; при удалении аккаунта и смене пароля это `422` с текстом причины (`Введите текущий пароль`, `Неверный пароль`, `Пароль ещё не задан`, `Неверный текущий пароль`). `422` при неверном `If-Match` — `{"detail":"Некорректный заголовок If-Match"}`.
- **Ошибки схемы/правил листа (422, `POST`/`PUT` персонажа):**
  ```json
  {
    "detail": [
      {
        "loc": ["body", "data", "combat", "current_hp"],
        "field": "data.combat.current_hp",
        "msg": "Текущие HP (5) выше максимума (0)",
        "type": "resource_overflow"
      }
    ]
  }
  ```
  `detail` — список без поля `message`. Ошибки Pydantic-схемы имеют `type` из Pydantic (например, `extra_forbidden`, `value_error`), ошибки правил — `type: "resource_overflow"`. Сообщения правил — на русском.
- **Конфликт версии `PUT` (409):**
  ```json
  {
    "detail": "Персонаж изменён в другом месте. Загрузите актуальную версию.",
    "version": 3,
    "updated_at": "2026-01-01T12:00:00+00:00",
    "status": "active"
  }
  ```
- **Неизвестный маршрут `/api/*`:** JSON-`404 {"detail":"Not found"}`. Остальные GET-пути без расширения отдают `index.html` SPA с `Cache-Control: no-cache` (если SPA собрана).

### 1.3. Ограничения

- `MAX_BODY_BYTES` (по умолчанию `65536`, минимум `1024`) проверяется по `Content-Length` и по факту чтения тела; превышение — `413` без передачи запроса в приложение.
- `MAX_CHARACTERS` (по умолчанию `100`) считается по всем статусам персонажа; превышение при создании — `409 {"detail":"Достигнут лимит персонажей"}`.
- Rate limit (`RATE_LIMIT_ATTEMPTS`/`RATE_LIMIT_WINDOW_SECONDS`, по умолчанию `10` за `60` секунд) применяется к `POST /auth/register` и `POST /auth/login` отдельно по пути и IP клиента; окно скользящее, in-memory.

## 2. Health и справочники

| Метод и путь | Доступ | Ответ |
| --- | --- | --- |
| `GET /api/health` | публичный | `200 {"status":"ok"}`; при недоступной БД `503` + `Retry-After: 5` |
| `GET /api/v1/rulesets` | публичный | `200` — массив `{code, title, family, srd_available, srd_version, srd_entry_count}` в порядке `dnd5e-2024` (`srd-5.2`, 831 запись), `dnd5e-2014` (`srd-5.1`, 1002 записи), `daggerheart` (`srd_available: false`, `srd_version: null`, `srd_entry_count: 0`) |
| `GET /api/v1/meta/licenses` | публичный | `200 {"packages":[{code,title,version,license,attribution}]}`; `srd-5.1` и `srd-5.2` (CC BY 4.0) |

### 2.1. Справочник SRD

Маршруты публичные (без сессии и CSRF), доступны только для систем с SRD-пакетом: `dnd5e-2014` → `srd-5.1`, `dnd5e-2024` → `srd-5.2`. Для остальных систем (`daggerheart`) — `404 {"detail":"SRD недоступен для этой системы"}`. Данные читаются из коллекции `srd_entries` (пакеты загружаются при старте, см. [data-model.md](data-model.md)).

| Метод и путь | Параметры / тело | Ответ |
| --- | --- | --- |
| `GET /api/v1/srd/{ruleset_code}/entries` | `kind?` — один из `class`, `subclass`, `species`, `subspecies`, `background`, `feat`, `feature`, `spell`, `equipment`; `q?` — строка до 200 символов (подстрочный поиск без учёта регистра по `name`, `slug` и `summary`, regex экранируется); `offset?` ≥ 0 (по умолчанию 0); `limit?` 1–200 (по умолчанию 100) | `200 {items: SrdEntryOut[], total, offset, limit}` |
| `GET /api/v1/srd/{ruleset_code}/entries/{kind}/{slug}` | — | `200 SrdEntryOut` |
| `GET /api/v1/srd/{ruleset_code}/kinds` | — | `200 {ruleset_code, content_version, kinds: [{kind, label, count}]}` в фиксированном порядке типов |

```ts
SrdEntryOut = {
  ref: string              // "{content_version}:{kind}:{slug}", например "srd-5.2:species:elf"
  ruleset_code: string     // dnd5e-2014 | dnd5e-2024
  content_version: string  // srd-5.1 | srd-5.2
  kind: string
  slug: string
  name: string
  summary: string
  source: string
  license: string          // "CC BY 4.0"
  data: Record<string, unknown> // структура, специфичная для kind (включая опции классов, снаряжение, заклинания и т.д.)
}
```

Ошибки: неизвестный `kind` в фильтре списка — `422 {"detail":"Неизвестный тип записи SRD"}`; неизвестный `kind` или отсутствующая запись в detail — `404 {"detail":"Запись SRD не найдена"}`; нечисловой/выходящий за границы `offset`/`limit`/слишком длинный `q` — `422` Pydantic. Выбранные в листе сущности хранят `ref` и снимок полей; обновление пакета не переписывает листы.

## 3. Аутентификация

Общие формы ответов:

```ts
AuthResponse = {
  user: { id, email: string | null, display_name, has_password: boolean, created_at }
  identities: Array<{ provider, linked_at, email_at_provider: string | null }>
  settings: { theme: 'light' | 'dark' | 'system', locale: 'ru', default_ruleset }
  csrf_token: string
}
```

| Метод и путь | Доступ/защита | Тело запроса | Успех | Ошибки |
| --- | --- | --- | --- | --- |
| `GET /auth/csrf` | публичный | — | `200 {csrf_token}`; ставит cookie `tc_csrf` | — |
| `POST /auth/register` | CSRF + rate limit | `{email, password, display_name}`; пароль 8–128, имя 1–100 | `201 AuthResponse`, ставит `tc_session` и `tc_csrf` | `409` дубликат email; `422`; `429` |
| `POST /auth/login` | CSRF + rate limit | `{email, password}`; пароль 1–128 | `200 AuthResponse`, ставит cookie | `401 "Неверный email или пароль"`; `422`; `429` |
| `POST /auth/logout` | CSRF + сессия | — | `204`, отзывает сессию и очищает cookie | `401`, `403` |
| `GET /auth/me` | сессия | — | `200 AuthResponse` | `401` |
| `POST /auth/password/change` | CSRF + сессия | `{current_password, new_password}` | `200 AuthResponse` с новым `csrf_token` и cookie; прочие сессии отзываются | `401`; `422 "Пароль ещё не задан"` / `"Неверный текущий пароль"` |
| `POST /auth/password/set` | CSRF + сессия | `{new_password}` (8–128) | `200 AuthResponse`; прочие сессии отзываются | `409 "Email не указан: задать пароль нельзя"` / `"Пароль уже задан"`; `422` |

Email нормализуется к нижнему регистру и обрезается. `display_name` обрезается. Текущая сессия при смене/установке пароля сохраняется, но получает новый токен и новый CSRF-токен (`_rotate_session`).

## 4. OAuth (Yandex ID)

Провайдер по умолчанию и единственный в MVP — `yandex`. Слой провайдер-агностичен: `OAuthRegistry` принимает адаптеры с методами `authorize_url` и `exchange_code`. Неизвестный провайдер даёт `404 {"detail":"Провайдер входа не найден"}`.

| Метод и путь | Доступ/защита | Поведение |
| --- | --- | --- |
| `GET /auth/oauth/{provider}/start` | публичный | Ставит `tc_oauth` (подписанный HMAC payload: `state`, `verifier`, `mode=login`, `provider`, `redirect_uri`, `iat`) и отвечает `302` на URL провайдера. Если провайдер не настроен (`YANDEX_CLIENT_ID`/`SECRET` пусты) или `authorize_url` вернул `ServiceError` — `302 /login?oauth_error=unavailable`. Неизвестный провайдер — `404` JSON |
| `POST /auth/oauth/{provider}/link/start` | CSRF + сессия | Ставит `tc_oauth` с `mode=link` и `user_id`, возвращает `200 {authorize_url}`. Неизвестный провайдер — `404`; не настроенный провайдер — `503` |
| `GET /auth/oauth/{provider}/callback` | по `tc_oauth` | Callback входа (см. ниже) |
| `GET /auth/oauth/{provider}/link/callback` | по `tc_oauth` | Тот же обработчик; режим определяется `mode` в подписанном cookie |

Логика callback:

1. Подпись, срок жизни `OAUTH_STATE_TTL_SECONDS` (по умолчанию 600), совпадение `provider` и `state` (constant-time) с payload cookie проверяются до обмена кода. Ошибка → `failed`.
2. Если провайдер вернул `error` или нет `code` → `cancelled`.
3. `exchange_code` (token + профиль Yandex ID) вызывается с `code_verifier` (PKCE S256) и сохранённым `redirect_uri`; любая ошибка → `failed`.
4. **Вход (`mode=login`):**
   - известная идентичность `(provider, provider_user_id)` → вход в существующий аккаунт;
   - иначе, если email провайдера совпадает с существующим аккаунтом → `email_conflict` (автолинковка по email запрещена);
   - иначе создаётся пользователь (email может быть `null`) и идентичность;
   - успех → `302 /auth/callback?status=ok`, устанавливаются `tc_session` и `tc_csrf`, `tc_oauth` удаляется;
   - ошибки → `302 /login?oauth_error=email_conflict|failed|cancelled|unavailable`.
5. **Привязка (`mode=link`):** привязка `profile` к `user_id` из cookie → `302 /settings?oauth=linked`; конфликты → `/settings?oauth=already_linked_other` (идентичность уже привязана к другому пользователю), `provider_already_linked` (у пользователя уже есть Yandex ID), `user_missing`, `failed`, `cancelled`. `tc_oauth` удаляется при любом завершении.

`GET /auth/callback` — это маршрут SPA, а не API: страница вызывает `GET /auth/me` и переходит на сохранённый `next` (или `/`).

## 5. Аккаунт и настройки

| Метод и путь | Доступ/защита | Тело | Успех | Ошибки |
| --- | --- | --- | --- | --- |
| `PATCH /me` | CSRF + сессия | `{display_name}` (1–100) | `200 AuthResponse` | `422` |
| `GET /me/settings` | сессия | — | `200 {theme, locale, default_ruleset}` | `401` |
| `PATCH /me/settings` | CSRF + сессия | Любое подмножество `{theme?, locale?, default_ruleset?}`; `null`/отсутствующие поля игнорируются | `200 SettingsOut` | `422` (тема не из `light|dark|system`, локаль не `ru`, система не из трёх кодов) |
| `DELETE /account` | CSRF + сессия | Опционально `{password}`; для аккаунта с паролем обязателен и проверяется | `204`; удаляются персонажи, идентичности, сессии, пользователь; cookie очищаются | `422` без/с неверным паролем |
| `DELETE /account/identities/{provider}` | CSRF + сессия | — | `200 AuthResponse` | `404 "Способ входа не привязан"`; `409 "Нельзя отвязать единственный способ входа"` |

`GET /me/settings` и `PATCH /me/settings` имеют префикс `/api/v1` и идут через модуль `account`. `PATCH /me/settings` меняет только переданные не-`null` поля.

## 6. Персонажи

Все маршруты требуют сессию; мутации (`POST`, `PUT`, `PATCH`, `DELETE`) — CSRF. Все операции фильтруют по `owner_id`; чужой или отсутствующий персонаж всегда даёт `404 {"detail":"Персонаж не найден"}`.

### 6.1. Модели ответа

```ts
CharacterListItemOut = {
  id, ruleset_code, name,
  summary: {
    classes: Array<{ name, level, subclass: string | null }>
    level, species: string | null, avatar_color
  },
  version, status: 'active' | 'archived',
  created_at, updated_at, archived_at: string | null
}

CharacterOut = CharacterListItemOut & {
  data: Record<string, unknown>     // лист по схеме системы (см. sheets/)
  computed: Record<string, unknown> // расчёт backend
}
```

`summary` и `computed` всегда строятся сервером; `computed` в БД не хранится. `data` в ответах записывается в нормализованном виде после Pydantic-валидации (строки обрезаны, значения по умолчанию заполнены, `overrides` очищены от `null`-ключей верхнего уровня).

### 6.2. Список

`GET /characters`

| Query-параметр | Значения | По умолчанию | Примечание |
| --- | --- | --- | --- |
| `status` | `active`, `archived`, `all` | `active` | `all` не фильтрует по статусу |
| `ruleset` | `dnd5e-2014`, `dnd5e-2024`, `daggerheart` | нет | |
| `q` | строка до 200 символов | нет | Подстрочный поиск без учёта регистра по `name` и именам классов в `summary.classes[].name`; regex экранируется |
| `sort` | `updated`, `name` | `updated` | `updated` — по `updated_at DESC, _id ASC`; `name` — по `name ASC, _id ASC` |
| `page` | целое ≥ 1 | `1` | |
| `page_size` | целое 1–100 | `20` | SPA запрашивает `page_size=100` |

Ответ: `200 {items: CharacterListItemOut[], total, page, page_size}`.

### 6.3. Создание, чтение, изменение

| Метод и путь | Тело | Успех | Примечания и ошибки |
| --- | --- | --- | --- |
| `POST /characters` | `{ruleset_code, name, data?}`; `name` 1–100 | `201 CharacterOut` | Без `data` создаётся пустой лист (`empty_data`), `avatar_color` выбирается детерминированно по имени. С `data` лист валидируется схемой и правилами. `409` лимит; `422` схема/правила; `413` |
| `GET /characters/{id}` | — | `200 CharacterOut` | `data` + `computed` |
| `PUT /characters/{id}` | `{version, name?, data}`; `version` ≥ 1 | `200 CharacterOut` | Optimistic locking. Обновляет `data`, пересчитывает `summary`, меняет `name` если передан, обновляет `updated_at`, увеличивает `version` на 1. `409` — версия устарела (с `version`, `updated_at`, `status`); `422` — невалидный `If-Match`, схема или правила |
| `PATCH /characters/{id}` | Хотя бы одно из `{name?, summary?, status?}`; `null` запрещён для переданных полей | `200 CharacterOut` | `summary` — полная сводка (используется для ручного обновления; UI меняет только `name`); `status` управляет `archived_at`; `updated_at` обновляется; `version` увеличивается на 1 |
| `POST /characters/{id}/archive` | — | `200 CharacterOut` | Идемпотентно: если уже `archived`, возвращает без изменений и без инкремента `version` |
| `POST /characters/{id}/restore` | — | `200 CharacterOut` | Идемпотентно: если уже `active`, возвращает без изменений |
| `DELETE /characters/{id}` | — | `204` | |

`If-Match` в `PUT` опционален. Формат: `"v{version}"`, допускается `W/` и необязательные кавычки; regex `^(?:W/)?"?v(\d+)"?$`. Если заголовок передан, его версия должна совпадать и с телом, и с текущей версией документа; иначе `409`. Пустой заголовок игнорируется. Некорректный формат — `422`.

`PATCH` и архивация/восстановление не требуют `version` и не используют optimistic locking; они увеличивают `version` при фактическом изменении документа.

### 6.4. Расчёт листа

`POST /api/v1/rulesets/{ruleset_code}/calculate` — CSRF + сессия.

Тело: `{data: {...}}`. Ответ `200`:

```json
{
  "computed": { "...": "..." },
  "errors": [
    { "path": "combat.current_hp", "code": "resource_overflow", "message": "Текущие HP (5) выше максимума (0)" }
  ]
}
```

- Неизвестный `ruleset_code` → `404 {"detail":"Неизвестная игровая система"}`.
- Ошибки схемы Pydantic → `200` с `computed: {}` и списком `errors` (пути без префикса `data`).
- Ошибки правил (например, `resource_overflow`) → `200` с рассчитанным `computed` и `errors`.
- Маршрут ничего не сохраняет и не требует, чтобы `data` была полной для существующего персонажа, — но схема листа валидируется полностью (`extra="forbid"`, обязательные поля).
- Для D&D 5e `computed.spellcasting` дополнительно содержит `pact_slot_level` (уровень ячеек договора, 0 без warlock) и `caster_level` (суммарный уровень заклинателя по правилам мультикласса; `0`, если кастер один). Полный состав `computed` — в [sheets/dnd5e.md](sheets/dnd5e.md).

## 7. Связанные документы

- Модель данных — [data-model.md](data-model.md)
- Контракты листов и `computed` — [sheets/README.md](sheets/README.md), [sheets/dnd5e.md](sheets/dnd5e.md), [sheets/daggerheart.md](sheets/daggerheart.md)
- Безопасность — [security.md](security.md)
