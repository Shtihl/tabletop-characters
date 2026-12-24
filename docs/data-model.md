# Модель данных

Хранилище — **MongoDB 7** (документная JSON-БД). Доступ к данным идёт только через интерфейсы репозиториев (`app/repositories/base.py`), что оставляет путь к PostgreSQL без переписывания бизнес-логики. Общие для всех систем поля персонажа находятся в верхнем уровне документа, специфика системы — в `data`, валидируемом Pydantic-схемой выбранной системы.

## 1. Обзор коллекций

```mermaid
erDiagram
    USERS ||--o{ EXTERNAL_IDENTITIES : "has"
    USERS ||--o{ SESSIONS : "has"
    USERS ||--o{ CHARACTERS : "owns"
    RULESETS ||--o{ CHARACTERS : "defines"
    RULESETS ||--o{ SRD_ENTRIES : "contains"

    USERS {
        uuid _id PK
        string email UK "lowercase, nullable for OAuth-only"
        string password_hash "nullable if only OAuth"
        string display_name
        object settings "{theme, locale, default_ruleset}"
        datetime created_at
        datetime updated_at
    }
    EXTERNAL_IDENTITIES {
        uuid _id PK
        uuid user_id FK
        string provider "yandex"
        string provider_user_id
        string email_at_provider
        datetime linked_at
    }
    SESSIONS {
        uuid _id PK
        uuid user_id FK
        string token_hash UK
        string csrf_token
        string user_agent
        datetime created_at
        datetime last_used_at
        datetime expires_at "TTL index"
        datetime revoked_at
    }
    CHARACTERS {
        uuid _id PK
        uuid owner_id FK
        string ruleset_code FK
        string name
        object summary "classes, level, species, avatar_color"
        object data "character sheet"
        int version
        string status "active|archived"
        datetime created_at
        datetime updated_at
        datetime archived_at
    }
    RULESETS {
        string _id PK "dnd5e-2014|dnd5e-2024|daggerheart"
        string title
        string family
        object schema_meta
        bool is_active
    }
    SRD_ENTRIES {
        string _id PK "ref: srd-5.2:species:elf"
        string ruleset_code FK
        string content_version
        string kind
        string slug
        string name
        string summary
        string source
        object data
        string license
    }
```

**Фактически создаются коллекции:** `users`, `external_identities`, `sessions`, `characters`, `srd_entries` (на этапе 3).
`rulesets` как коллекция пока не создаётся: перечень систем, флаги SRD и лицензии отдаются из `app/modules/meta/router.py` на основе загруженных пакетов.

## 2. Коллекции

### 2.1. `users`

| Поле | Тип | Примечание |
| --- | --- | --- |
| `_id` | UUID (строка) | Первичный ключ |
| `email` | string / null | Нормализуется к нижнему регистру; уникальный partial-индекс по строковому email; может отсутствовать у OAuth-only пользователя, если провайдер не отдал email; в MVP не меняется |
| `password_hash` | string / null | Argon2id; `null`, если вход только через OAuth; задать пароль можно только при наличии email |
| `display_name` | string | 1–100 символов, обрезается |
| `settings` | object | `{theme: "light"|"dark"|"system", locale: "ru", default_ruleset}`; значения по умолчанию: `system`, `ru`, `dnd5e-2024` |
| `created_at`, `updated_at` | datetime (UTC) | |

Индексы: уникальный partial-индекс `uniq_email` по `email` для строковых значений.

### 2.2. `external_identities`

| Поле | Тип | Примечание |
| --- | --- | --- |
| `_id` | UUID | |
| `user_id` | UUID | Ссылка на `users._id` |
| `provider` | string | `yandex` в MVP; архитектурно поддерживает другие |
| `provider_user_id` | string | ID пользователя у провайдера |
| `email_at_provider` | string / null | Информационно; не используется для автолинковки |
| `linked_at` | datetime (UTC) | |

Индексы: `UNIQUE(provider, provider_user_id)` (`uniq_provider_identity`), `(user_id)`. У одного пользователя может быть несколько идентичностей разных провайдеров; при этом нельзя отвязать единственный способ входа (проверка в `AuthService`).

### 2.3. `sessions`

| Поле | Тип | Примечание |
| --- | --- | --- |
| `_id` | UUID | |
| `user_id` | UUID | Ссылка на `users._id` |
| `token_hash` | string | SHA-256 от токена из cookie `tc_session`; сам токен в БД не хранится |
| `csrf_token` | string | CSRF-токен сессии; возвращается в `AuthResponse` и проверяется по заголовку `X-CSRF-Token` |
| `user_agent` | string | Обрезается до 300 символов |
| `created_at`, `last_used_at` | datetime (UTC) | |
| `expires_at` | datetime (UTC) | TTL-индекс MongoDB; сессия продлевается при активности (не чаще раза в час) |
| `revoked_at` | datetime / null | Отзыв при выходе, смене/установке пароля, удалении аккаунта |

Индексы: `UNIQUE(token_hash)` (`uniq_token`), `(user_id)`, TTL по `expires_at` (`expireAfterSeconds=0`).

### 2.4. `characters`

| Поле | Тип | Примечание |
| --- | --- | --- |
| `_id` | UUID | |
| `owner_id` | UUID | Владелец; все запросы фильтруются по нему |
| `ruleset_code` | string | `dnd5e-2014`, `dnd5e-2024`, `daggerheart`; иммутабелен после создания |
| `name` | string | 1–100 символов, обрезается |
| `summary` | object | Денормализованная сводка для списка; строится сервером |
| `data` | object | Лист персонажа по схеме системы (`schema_version: 1`) |
| `version` | int | Начинается с `1`, увеличивается при каждом изменении документа; optimistic locking |
| `status` | string | `active` / `archived` |
| `created_at`, `updated_at` | datetime (UTC) | `updated_at` меняется при любом обновлении |
| `archived_at` | datetime / null | Устанавливается при архивации, очищается при восстановлении |

Индексы:

- `(owner_id ASC, status ASC, updated_at DESC)` — список активных/архивных, сортировка по обновлению;
- `(owner_id ASC, ruleset_code ASC)` — фильтр по системе.

Поиск `q` (имя или класс) выполняется регулярным выражением с экранированием `re.escape` и опцией `i` (безопасно от regex-инъекции). Для сортировки по имени используется `(name ASC, _id ASC)`, по обновлению — `(updated_at DESC, _id ASC)`. При росте данных возможен отдельный поисковый индекс/коллекция, но для MVP подстрочного поиска достаточно.

#### `summary`

Единая форма для всех систем:

```json
{
  "classes": [
    { "name": "Wizard", "level": 5, "subclass": "Evoker" },
    { "name": "Fighter", "level": 2, "subclass": null }
  ],
  "level": 7,
  "species": "Elf",
  "avatar_color": "#4C6FFF"
}
```

- **D&D 5e:** `classes[]` повторяет `data.classes` (имя, уровень, имя подкласса или `null`), `level` — сумма уровней классов, `species` — `data.species.name` или `null`.
- **Daggerheart:** `classes` содержит один элемент, если выбран класс (`name`, `level = data.level`, `subclass`), иначе `[]`; `level` = `data.level` при выбранном классе, иначе `0`; `species` = `data.ancestry.name` или `null`.
- **Пустой лист:** `classes: []`, `level: 0`, `species: null`, `avatar_color` — детерминированный цвет из палитры.

#### `computed`

В документе **не хранится**: пересчитывается из `data` при чтении (`GET /characters/{id}`) и при сохранении (`POST`, `PUT`, `calculate`). Формат по системам — в [sheets/README.md](sheets/README.md), [sheets/dnd5e.md](sheets/dnd5e.md) и [sheets/daggerheart.md](sheets/daggerheart.md).

### 2.5. `srd_entries` (этап 3)

Единая коллекция SRD-контента D&D 5e. Данные лежат в версионируемых пакетах `backend/app/data/srd/srd-5.1.json` (SRD 5.1, `dnd5e-2014`, 1002 записи) и `srd-5.2.json` (SRD 5.2, `dnd5e-2024`, 831 запись); пакеты генерируются детерминированно офлайн и читаются загрузчиком `app/modules/srd/packs.py` с кэшированием.

| Поле | Тип | Примечание |
| --- | --- | --- |
| `_id` | string | Он же `ref` записи: `f"{content_version}:{kind}:{slug}"`, например `srd-5.2:species:elf` |
| `ruleset_code` | string | `dnd5e-2014` или `dnd5e-2024` |
| `content_version` | string | `srd-5.1`, `srd-5.2` |
| `kind` | string | Один из `class`, `subclass`, `species`, `subspecies`, `background`, `feat`, `feature`, `spell`, `equipment` |
| `slug` | string | Стабильный идентификатор внутри пакета |
| `name` | string | Название (данные SRD, обычно на английском) |
| `summary` | string | Краткое описание для карточек/поиска |
| `source` | string | Источник/принадлежность (например, `Cleric · Life`) |
| `license` | string | `CC BY 4.0` |
| `data` | object | Структура, специфичная для `kind` (опции класса, заклинания, снаряжение, черты и т.д.) |

Индексы: уникальный `(ruleset_code, content_version, kind, slug)` (`uniq_srd_entry`) и `(ruleset_code, kind, name)` (`srd_kind_name`). При старте `ensure_indexes()` загружает пакеты и выполняет идемпотентный upsert `ReplaceOne({"_id": entry.id})`; `MemoryRepositories` наполняет SRD из тех же пакетов автоматически.

`GET /api/v1/srd/{ruleset_code}/entries` фильтрует по `ruleset_code`/`kind`, ищет подстроку без учёта регистра по `name`, `slug`, `summary` (regex экранируется) и сортирует по порядку типов и имени. В `data` персонажа выбранные сущности хранятся как снимок с `ref` (`srd-5.2:species:elf`) и полями, влияющими на отображение/расчёт; `ref: null` — кастомный/ручной ввод. Обновление SRD-пакета не переписывает существующие листы.

Проектная коллекция `rulesets` (`_id`, `title`, `family`, `schema_meta`, `is_active`) пока не создаётся: справочник систем и лицензий статичен и формируется из `srd`-пакетов.

## 3. Формат `data`

Общие принципы (детали — в [sheets/README.md](sheets/README.md)):

- `data` содержит только базовые значения, изменяемое состояние и `overrides`; производные значения приходят в `computed`.
- Строгая валидация Pydantic: `extra="forbid"`, обрезка строк, ограничения длин и диапазонов, уникальные UUID элементов списков.
- Незаполненные блоки — `null` для объектов или `[]`/`{}` для коллекций; структура предсказуема.
- `schema_version: 1`; при несовместимом изменении — инкремент и миграция/мягкая валидация.
- `avatar_color` — `#RRGGBB` из палитры `AVATAR_PALETTE` (`#4C6FFF`, `#7C5CFF`, `#2FA37A`, `#D9822B`, `#C4536B`, `#3A9BB8`). В пустом листе цвет выбирается детерминированно: SHA-256 от `name.strip().lower()`, первый байт по модулю длины палитры.

## 4. Инварианты и правила целостности

- `owner_id` проверяется во всех операциях с персонажем; клиентские ID владельца не принимаются. Чужой или отсутствующий персонаж → `404`.
- `ruleset_code` иммутабелен после создания.
- `name` персонажа — 1–100 символов после обрезки; `display_name` — 1–100.
- `version` увеличивается атомарно: `find_one_and_update({_id, owner_id, version: expected}, {$set: updates, $inc: {version: 1}})`; если документ не обновлён — различаются `404` (нет доступа/документа) и `409` (версия изменилась). `PATCH`, архивация и восстановление также увеличивают `version` (кроме идемпотентных вызовов archive/restore над объектом в целевом статусе).
- Лимит числа персонажей на владельца (`MAX_CHARACTERS`, по умолчанию 100) считается по всем статусам; превышение → `409`.
- Удаление пользователя последовательно удаляет его персонажей, идентичности, сессии и пользователя. MongoDB запускается как replica set, чтобы при необходимости заменить последовательность транзакцией.
- Повреждённые/невалидные документы при чтении не подменяются пустыми данными: репозиторий выбрасывает `StorageError`, API отвечает `503` с логом.
- Индексы создаются в `ensure_indexes()` при старте приложения; ошибка подключения на старте не роняет процесс — приложение продолжает работать, а запросы к БД получают `503`.

## 5. Слой репозиториев

Интерфейсы (`app/repositories/base.py`):

```python
class CharacterRepository(Protocol):
    async def list(
        self,
        owner_id: str,
        *,
        status: str | None = None,
        ruleset: str | None = None,
        q: str | None = None,
        sort: str = "updated",
        page: int = 1,
        size: int = 20,
    ) -> tuple[list[Character], int]: ...
    async def count_by_owner(self, owner_id: str) -> int: ...
    async def get(self, owner_id: str, character_id: str) -> Character | None: ...
    async def create(self, character: Character) -> Character: ...
    async def update_if_version(
        self, owner_id: str, character_id: str, *, expected_version: int, updates: dict[str, Any]
    ) -> Character | None: ...
    async def update(
        self, owner_id: str, character_id: str, *, updates: dict[str, Any]
    ) -> Character | None: ...
    async def delete(self, owner_id: str, character_id: str) -> bool: ...
    async def delete_by_owner(self, owner_id: str) -> int: ...

class SrdRepository(Protocol):
    async def list(
        self,
        ruleset_code: str,
        *,
        kind: str | None = None,
        q: str | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> tuple[list[SrdEntry], int]: ...
    async def get(self, ruleset_code: str, kind: str, slug: str) -> SrdEntry | None: ...
    async def kinds(self, ruleset_code: str) -> list[tuple[str, int]]: ...
    async def seed(self, entries: Sequence[SrdEntry]) -> int: ...
```

- `SrdRepository` (`list`, `get`, `kinds`, `seed`) обслуживает публичный справочник: чтение по `ruleset_code`, фильтр по `kind`, поиск `q`, пагинация `offset`/`limit`, агрегация количества по типам.
- `MemoryRepositories` используется в тестах и при `USE_MEMORY_DB=true`; данные живут в памяти процесса, `ensure_indexes`/`ping`/`close` — no-op; SRD-записи загружаются из пакетов при создании репозитория.
- `MongoRepositories` инкапсулирует индексы (включая `srd_entries` и стартовый upsert пакетов SRD), TTL, `$set`/`$inc` и преобразование `_id` ↔ `id`. Ошибки PyMongo преобразуются в `StorageError`, дубликаты ключей — в `DuplicateError`.
- При переезде на PostgreSQL добавляются SQL-реализации тех же интерфейсов; сервисы и API не меняются.

## 6. Будущие сущности (вне MVP)

- **`character_shares`** — доступ других пользователей/по ссылке; в MVP не создаётся, но модель не содержит блокирующих ограничений.
- **`character_versions`** — история изменений листа.
- **Импорт из `dnd-char-list`** — одноразовый импорт старого JSON (`backend/data/characters.json`) в `characters` с маппингом `race → species`, `character_class → classes[0].name`, `stats → abilities`; в MVP не реализован.
