# Лист Daggerheart

Система: `daggerheart`. Схема — `DaggerheartSheet` (`backend/app/modules/characters/daggerheart.py`), расчёты — `compute_daggerheart` / `validate_daggerheart_rules` (`engine.py`). Общие принципы контракта `data` — в [README.md](README.md).

## 1. Верхний уровень `DaggerheartSheet`

`model_config = {"extra": "forbid", "str_strip_whitespace": True, "populate_by_name": True}`.

| Поле | Тип | По умолчанию | Ограничения / примечание |
| --- | --- | --- | --- |
| `schema_version` | `1` | обязательно | Литерал `1` |
| `avatar_color` | string | обязательно | `#RRGGBB` из палитры |
| `level` | int | обязательно | 1–10 |
| `pronouns` | string | `""` | до 50 |
| `age` | string | `""` | до 20 |
| `ancestry` | `EntityRef \| null` | обязательно | |
| `community` | `EntityRef \| null` | обязательно | |
| `class` | `ClassRef \| null` | обязательно | Внутреннее имя поля `class_` с alias `class`; в JSON/storage — ключ `class` |
| `subclass` | `SubclassRef \| null` | обязательно | |
| `traits` | `Traits` | все `0` | Шесть черт |
| `armor` | `Armor \| null` | обязательно | |
| `hp` | `MarkedResource` | `marked: 0` | Отмеченные HP |
| `stress` | `MarkedResource` | `marked: 0` | Отмеченный стресс |
| `hope` | `HopeResource` | `current: 0` | Текущая надежда |
| `experiences` | `Experience[]` | `[]` | Опыты |
| `weapons` | `Weapons` | `primary: null, secondary: null` | Оружие |
| `domain_cards` | `DomainCards` | пустые `loadout`/`vault` | Карты доменов |
| `features` | `Feature[]` | `[]` | Особенности |
| `inventory` | `InventoryItem[]` | `[]` | Инвентарь |
| `overrides` | `Overrides` | `{}` | Ручные переопределения (разреженный объект) |
| `notes` | `Notes` | пустые строки | Заметки |

В ответах API и в БД поле `class` сериализуется по alias (`by_alias=True`), поэтому клиент и storage используют ключ `class`; при чтении принимаются оба варианта (`populate_by_name`).

## 2. Вложенные структуры и ограничения

### 2.1. Ссылки на сущности

- `EntityRef`: `ref` (string | null, до 200), `name` (string, 1–100, обязательно).
- `ClassRef`: `ref` (string | null, до 200), `name` (string, 1–100), `domains` (string[], до 10, по умолчанию `[]`; пустой список допустим).
- `SubclassRef`: `ref` (string | null, до 200), `name` (string, 1–100), `mastery` (bool, по умолчанию `false`).

### 2.2. Черты

`Traits`: `agility`, `strength`, `finesse`, `instinct`, `presence`, `knowledge` — целые, по умолчанию `0`, диапазон **−5…10**.

### 2.3. Броня и ресурсы

`Armor`:

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `id` | UUID | обязательно | |
| `ref` | string \| null | `null` | до 200 |
| `name` | string | обязательно | 1–100 |
| `score` | int | обязательно | 0–10 |
| `marked_slots` | int | `0` | ≥ 0; не больше `score` (иначе ошибка модели) |
| `notes` | string | `""` | до 1000 |

- `MarkedResource` (`hp`, `stress`): `marked` — int ≥ 0, по умолчанию `0`. Верхняя граница проверяется правилами относительно `computed.hp_max`/`stress_max`.
- `HopeResource`: `current` — int ≥ 0, по умолчанию `0`; верхняя граница — правилами относительно `hope_max`.

### 2.4. Опыты, оружие, domain cards

`Experience`: `id` (UUID), `name` (1–100), `modifier` (int −5…10, по умолчанию `2`), `marked` (bool, `false`).

`Weapon`: `id` (UUID), `ref` (string | null, до 200), `name` (1–100), `trait` (`agility|strength|finesse|instinct|presence|knowledge`, обязательно), `damage` (до 20), `range` (до 50), `notes` (до 1000).

`Weapons`: `primary` (`Weapon | null`), `secondary` (`Weapon | null`).

`DomainCard`: `id` (UUID), `ref` (string | null, до 200), `name` (1–100), `domain` (до 100), `level` (int 1–10, обязательно), `description` (до 4000), `notes` (до 1000).

`DomainCards`: `loadout` (`DomainCard[]`), `vault` (`DomainCard[]`).

### 2.5. Особенности, инвентарь, заметки

- `Feature`: `id` (UUID), `ref` (string | null, до 200), `name` (1–100), `source` (до 100), `notes` (до 2000).
- `InventoryItem`: `id` (UUID), `ref` (string | null, до 200), `name` (1–200), `qty` (int 1–999, по умолчанию `1`), `notes` (до 1000).
- `Notes`: `backstory`, `connections`, `goals` — строки до 5000, по умолчанию `""`.

### 2.6. `Overrides`

Все поля опциональны; `null`-ключи верхнего уровня не сохраняются.

| Поле | Тип | Ограничения | Что заменяет |
| --- | --- | --- | --- |
| `evasion` | int \| null | 0–30 | Уклонение |
| `hp_max` | int \| null | 1–99 | Максимум HP (а также базовые пороги, если они не переопределены отдельно) |
| `threshold_major` | int \| null | 1–999 | Порог Major |
| `threshold_severe` | int \| null | 1–999 | Порог Severe |
| `stress_max` | int \| null | 1–99 | Максимум стресса |
| `hope_max` | int \| null | 1–99 | Максимум надежды |
| `loadout_limit` | int \| null | 0–20 | Лимит карт в loadout |

## 3. Валидация структуры

- Схема проверяет типы/диапазоны каждого поля, `extra="forbid"`.
- `Armor.marked_slots <= Armor.score` (ошибка модели).
- **Уникальность ID** в пределах листа среди: `armor.id`, `experiences[].id`, `weapons.primary.id`, `weapons.secondary.id`, `domain_cards.loadout[].id`, `domain_cards.vault[].id`, `features[].id`, `inventory[].id`. Повтор → ошибка модели «ID элементов листа должны быть уникальны».
- `ref: null` допустим для всех ссылок и элементов — ручной ввод/кастомный контент.

## 4. Пустой лист

`empty_daggerheart_data(avatar_color)` создаёт:

```json
{
  "schema_version": 1,
  "avatar_color": "#4C6FFF",
  "level": 1,
  "pronouns": "",
  "age": "",
  "ancestry": null,
  "community": null,
  "class": null,
  "subclass": null,
  "traits": {
    "agility": 0, "strength": 0, "finesse": 0,
    "instinct": 0, "presence": 0, "knowledge": 0
  },
  "armor": null,
  "hp": { "marked": 0 },
  "stress": { "marked": 0 },
  "hope": { "current": 0 },
  "experiences": [],
  "weapons": { "primary": null, "secondary": null },
  "domain_cards": { "loadout": [], "vault": [] },
  "features": [],
  "inventory": [],
  "overrides": {},
  "notes": { "backstory": "", "connections": "", "goals": "" }
}
```

Важно: в `data` пустого листа `level = 1`, но в `summary` — `classes: []`, `level: 0`, `species: null` (потому что класс не выбран). `summary` для заполненного листа: `classes = [{name: class.name, level: data.level, subclass: subclass?.name ?? null}]`, `level = data.level`, `species = ancestry?.name ?? null`, `avatar_color`.

## 5. Расчёты `computed` на этапе 2

`compute_daggerheart` — baseline-движок; официальные таблицы классов/доменов/оружия подключаются на этапе 4.

| Поле | Формула по умолчанию | Override |
| --- | --- | --- |
| `tier` | `level = 1` → `1`; `2–4` → `2`; `5–7` → `3`; `8–10` → `4` | нет (зависит от `level` и overrides не имеет) |
| `hp_max` | `6 + 2 · (level − 1)` (для `level 1` → `6`, `level 10` → `24`) | `overrides.hp_max` |
| `threshold_major` | `hp_max` (уже с учётом override `hp_max`) | `overrides.threshold_major` |
| `threshold_severe` | `hp_max · 2` (уже с учётом override `hp_max`) | `overrides.threshold_severe` |
| `evasion` | `10` | `overrides.evasion` |
| `stress_max` | `6` | `overrides.stress_max` |
| `hope_max` | `6` | `overrides.hope_max` |
| `loadout_limit` | `2` | `overrides.loadout_limit` |

Форма ответа:

```json
{
  "tier": 1,
  "evasion": 10,
  "hp_max": 6,
  "threshold_major": 6,
  "threshold_severe": 12,
  "stress_max": 6,
  "hope_max": 6,
  "loadout_limit": 2
}
```

Для пустого листа значения совпадают с примером выше.

### 5.1. Проверка правил ресурсов

`validate_daggerheart_rules` возвращает ошибки с кодом `resource_overflow` и путём внутри `data`:

| Условие | `path` | Сообщение (шаблон) |
| --- | --- | --- |
| `hp.marked > computed.hp_max` | `hp.marked` | Отмечено HP больше максимума (Y) |
| `stress.marked > computed.stress_max` | `stress.marked` | Отмечено стресса больше максимума (Y) |
| `hope.current > computed.hope_max` | `hope.current` | Hope больше максимума (Y) |

Дополнительно на уровне правил:

- превышение `loadout_limit` (число карт в `domain_cards.loadout`) **не блокирует** сохранение: лимит носит информационный характер и доступен в `computed.loadout_limit`;
- `marked_slots > armor.score` отсекается ещё схемой `Armor` (ошибка модели, а не правило);
- значения `hp.marked`, `stress.marked`, `hope.current`, `armor.marked_slots` не могут быть отрицательными по схеме;
- при `overrides.hp_max` и отсутствии отдельных override пороги пересчитываются от нового `hp_max`; при отдельных override порогов используются они.

## 6. Ограничения baseline этапа 2

- Нет автоматического применения контент-пакета Daggerheart (ancestry/community/class/subclass/domain cards/оружие) — все значения вводятся вручную или приходят из будущего пикера; `ref` пока только хранится.
- `evasion`, `hp_max`, `stress_max`, `hope_max`, `loadout_limit` не зависят от класса, брони, черт и карт — это константы baseline с возможностью override.
- Нет расчёта урона/порогов от оружия, нет ограничений на число опытов/карт/особенностей (кроме `loadout_limit` как информационного поля).
- Полный движок, контент-пакет и визард — этап 4 ([../roadmap.md](../roadmap.md)).
