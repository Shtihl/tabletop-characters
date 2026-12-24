# Контракт поля `data`

`Character.data` — JSON-объект листа конкретной игровой системы. Он валидируется Pydantic-схемой (`DndSheet` для `dnd5e-2014`/`dnd5e-2024`, `DaggerheartSheet` для `daggerheart`). Схемы живут в `backend/app/modules/characters/dnd.py` и `daggerheart.py`, общие типы — в `common.py`, расчёты — в `engine.py`.

## 1. Общие принципы

- **`data` — только источник истины для ввода:** базовые значения, изменяемое состояние (текущие HP, потраченные ячейки, заметки) и `overrides`. Производные величины (модификаторы, спасброски, КД, инициатива, пассивное восприятие, максимумы ресурсов и т.п.) в `data` не хранятся и приходят в `computed`.
- **Строгая схема:** `extra="forbid"` (лишний ключ — ошибка `extra_forbidden`), `str_strip_whitespace=True` (строки обрезаются до проверки длины), `schema_version: Literal[1]`.
- **Предсказуемая структура:** незаполненные объекты — `null` (`species`, `background`, `armor`, `ancestry`, `class` и т.п.), списки — `[]`, словари — `{}`. После валидации ответ API содержит все поля схемы со значениями по умолчанию.
- **ID элементов списков** (`attacks[]`, `spells[]`, `features[]`, `inventory[]`, `experiences[]`, `armor`, `weapons.primary/secondary`, `domain_cards.loadout/vault`) — клиентские UUID (`UuidStr`: строка, приводимая к `UUID`). В пределах листа ID должны быть уникальны. Повтор ID — ошибка модели «ID элементов листа должны быть уникальны».
- **`ref`** (`string | null`, до 200 символов) — ссылка на сущность SRD/контент-пакета, например `srd-5.2:species:elf`. `null` означает ручной ввод/хоумбрю. На этапе 3 справочник подключён (SRD 5.1/5.2, коллекция `srd_entries`), но `ref` остаётся трассировочной ссылкой: Pydantic-схема не проверяет его существование в БД, а расчёт при необходимости читает метаданные класса/подкласса/вида из пакета с fallback по имени.
- **`overrides`** — разреженный объект ручных переопределений. Все его поля опциональны; при сохранении `null`-ключи верхнего уровня выбрасываются (`clean_overrides_dump`), так что в БД лежат только реально заданные значения. `overrides` не влияют на `data`-валидацию, кроме отдельных правил (см. ниже), и применяются в расчёте.
- **`avatar_color`** — `#RRGGBB` строго из палитры (регистр приводится к верхнему):
  `AVATAR_PALETTE = ["#4C6FFF", "#7C5CFF", "#2FA37A", "#D9822B", "#C4536B", "#3A9BB8"]`.
  Для пустого листа цвет выбирается детерминированно: SHA-256 от `name.strip().lower()`, первый байт дайджеста по модулю длины палитры (`deterministic_avatar_color`).
- **`schema_version`** сейчас всегда `1`. При несовместимом изменении схемы потребуется инкремент и миграция.

## 2. Конвейер валидации и сохранения

1. **Pydantic-схема** (`validate_data`): проверяются типы, диапазоны, длины, `extra="forbid"`, уникальность ID и редакционные правила системы (для D&D контекст `ruleset_code`). Возвращается нормализованный словарь для хранения (`to_storage_dict()`).
2. **Расчёт** (`compute_sheet`): чистые функции `compute_dnd` / `compute_daggerheart` строят `computed`.
3. **Правила ресурсов** (`validate_rules`): проверяют согласованность состояния с рассчитанными максимумами (например, `current_hp <= hp.max`). Код правил — `resource_overflow` (для D&D 5e — HP, кости хитов, ячейки обычные и договора; для Daggerheart — HP, Stress, Hope).
4. **`summary`** (`build_summary`): сервер строит единую сводку для списка из нормализованных `data`.

В API:

- `POST /characters` и `PUT /characters/{id}` при ошибках схемы или правил отвечают `422` со списком `{loc, field, msg, type}` в `detail` (без поля `message`). Для ошибок схемы `field` — путь внутри `data`/тела; для ошибок правил `loc = ["body", "data", ...path.split(".")]`, `field = "data." + path`, `type = code`.
- `POST /rulesets/{code}/calculate` возвращает `200 {computed, errors}`: при ошибках схемы `computed: {}`, при ошибках правил `computed` уже посчитан; `errors[].path` — путь внутри `data` без префикса (`combat.current_hp`, `hp.marked`).

## 3. `summary`

Единая форма для всех систем (`CharacterSummary`):

```json
{
  "classes": [{ "name": "Wizard", "level": 5, "subclass": "Evoker" }],
  "level": 5,
  "species": "Elf",
  "avatar_color": "#4C6FFF"
}
```

| Система | `classes` | `level` | `species` |
| --- | --- | --- | --- |
| `dnd5e-2014`, `dnd5e-2024` | По одному элементу на `data.classes`: `name`, `level`, `subclass.name` или `null` | Сумма уровней классов | `data.species.name` или `null` |
| `daggerheart` | `[{name, level: data.level, subclass: data.subclass?.name ?? null}]` при выбранном `class`; иначе `[]` | `data.level`, если `class` выбран; иначе `0` | `data.ancestry.name` или `null` |
| Пустой лист | `[]` | `0` | `null` |

`avatar_color` в `summary` совпадает с `data.avatar_color`.

## 4. `computed`

`computed` рассчитывается заново при каждом чтении (`GET /characters/{id}`), создании/сохранении (`POST`, `PUT`) и в `calculate`; в MongoDB он не хранится. Формулы и полный состав полей:

- D&D 5e — [dnd5e.md](dnd5e.md#6-расчёты-computed): полный движок этапа 3 (мультикласс, полу-/третькастеры, отдельный пул договора, Unarmored Defense, скорость из SRD-пакета);
- Daggerheart — [daggerheart.md](daggerheart.md#5-расчёты-computed-на-этапе-2): **baseline**-расчёт этапа 2, полный движок — этап 4.

Ограничения движков явно перечислены в документах систем.

## 5. Пустые листы

`POST /characters` без `data` создаёт пустой лист через `empty_data(ruleset_code, avatar_color)`:

- **D&D 5e (обе редакции):** `schema_version: 1`, `avatar_color`, `species: null`, `background: null`, `alignment: ""`, `xp: 0`, `abilities` все `10`, `classes: []`, спасброски `false`, все навыки `"none"`, `combat` с нулями и пустыми словарями, `attacks: []`, `spellcasting: {slots_used: {}, pact_slots_used: 0, spells: []}`, `features: []`, пустые `proficiencies`, `inventory: []`, `overrides: {}`, пустые `notes`.
- **Daggerheart:** `schema_version: 1`, `avatar_color`, `level: 1`, `pronouns: ""`, `age: ""`, `ancestry: null`, `community: null`, `class: null`, `subclass: null`, `traits` все `0`, `armor: null`, `hp.marked: 0`, `stress.marked: 0`, `hope.current: 0`, `experiences: []`, `weapons: {primary: null, secondary: null}`, `domain_cards: {loadout: [], vault: []}`, `features: []`, `inventory: []`, `overrides: {}`, пустые `notes`.

## 6. Связанные документы

- Схема и расчёты D&D 5e — [dnd5e.md](dnd5e.md)
- Схема и расчёты Daggerheart — [daggerheart.md](daggerheart.md)
- Коллекция `characters` и инварианты — [../data-model.md](../data-model.md)
- Маршруты API — [../api.md](../api.md)
