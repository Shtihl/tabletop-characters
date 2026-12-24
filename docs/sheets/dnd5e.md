# Лист D&D 5e (2014 и 2024)

Системы: `dnd5e-2014` (SRD 5.1) и `dnd5e-2024` (SRD 5.2). Обе используют одну Pydantic-модель `DndSheet` (`backend/app/modules/characters/dnd.py`); различия редакций проверяются в `model_validator` с контекстом `ruleset_code` и учитываются расчётом. Общие принципы контракта `data` — в [README.md](README.md).

## 1. Верхний уровень `DndSheet`

`StrictModel`: `extra="forbid"`, `str_strip_whitespace=True`.

| Поле | Тип | По умолчанию | Ограничения / примечание |
| --- | --- | --- | --- |
| `schema_version` | `1` | обязательно | Литерал `1` |
| `avatar_color` | string | обязательно | `#RRGGBB` из палитры (см. README) |
| `species` | `Species \| null` | обязательно | Вид/раса |
| `background` | `Background \| null` | обязательно | Предыстория |
| `alignment` | string | `""` | до 100 |
| `xp` | int | `0` | ≥ 0 |
| `abilities` | `AbilityScores` | обязательно | Шесть характеристик |
| `classes` | `ClassEntry[]` | `[]` | Не более 20 элементов; сумма уровней ≤ 20 |
| `saving_throws` | `SavingThrows` | все `false` | Владение спасбросками |
| `skills` | `Skills` | все `"none"` | 18 навыков |
| `combat` | `Combat` | нули/пустые | Текущее состояние боя |
| `attacks` | `Attack[]` | `[]` | Атаки |
| `spellcasting` | `Spellcasting` | пустое | Заклинания и потраченные ячейки |
| `features` | `Feature[]` | `[]` | Особенности |
| `proficiencies` | `Proficiencies` | пустые списки | Владения и языки |
| `inventory` | `InventoryItem[]` | `[]` | Предметы |
| `overrides` | `Overrides` | `{}` | Ручные переопределения (разреженный объект) |
| `notes` | `Notes` | пустые строки | Заметки |

Уровень персонажа в `data` не хранится: он равен сумме `classes[].level` и приходит в `computed.level` и `summary.level`.

## 2. Вложенные структуры и ограничения

### 2.1. Характеристики и бонусы

- `AbilityScores`: обязательные целые `str`, `dex`, `con`, `int`, `wis`, `cha`, каждое **1–30**.
- `AbilityBonuses`: те же шесть ключей, целые, по умолчанию `0`, диапазон **−10…10**. Используется в `species.ability_bonuses` и `background.ability_bonuses` как информационный снимок; в `computed` не добавляется (см. редакционные правила ниже).

### 2.2. `Species`

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `ref` | string \| null | `null` | до 200 |
| `name` | string | обязательно | 1–100 |
| `lineage` | string | `""` | до 100 |
| `size` | `""`, `"Small"`, `"Medium"` | `""` | |
| `speed` | int | `0` | 0–200 |
| `ability_bonuses` | `AbilityBonuses` | нули | |
| `traits` | string[] | `[]` | до 50 элементов |
| `notes` | string | `""` | до 2000 |

### 2.3. `Background`

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `ref` | string \| null | `null` | до 200 |
| `name` | string | обязательно | 1–100 |
| `origin_feat` | string \| null | `null` | до 100 |
| `ability_bonuses` | `AbilityBonuses` | нули | |
| `skill_proficiencies` | string[] | `[]` | до 50 |
| `tool_proficiencies` | string[] | `[]` | до 50 |
| `equipment_option` | `"A"`, `"B"`, `"C"`, `"manual"`, `null` | `null` | |
| `equipment_notes` | string | `""` | до 2000 |
| `notes` | string | `""` | до 2000 |

### 2.4. Классы

`Subclass`: `ref` (string | null, до 200), `name` (string, 1–100, обязательно).

`ClassEntry`:

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `ref` | string \| null | `null` | до 200 |
| `name` | string | обязательно | 1–100 |
| `level` | int | обязательно | 1–20 |
| `hit_die` | `"d6"`, `"d8"`, `"d10"`, `"d12"` | обязательно | |
| `subclass` | `Subclass \| null` | `null` | В 2024 допускается только при `level ≥ 3` |
| `weapon_mastery` | string[] | `[]` | До 10; в 2014 должен быть пустым |
| `spellcasting_ability` | `"int"`, `"wis"`, `"cha"`, `null` | `null` | Признак класса-кастера; тип кастера (full/half/third/pact/none) берётся из SRD-пакета по `ref`/имени класса и подкласса, с fallback по slug |
| `notes` | string | `""` | до 2000 |

Сумма `level` по всем `classes` не может превышать 20 (мультикласс поддерживается).

### 2.5. Спасброски и навыки

- `SavingThrows`: `str`, `dex`, `con`, `int`, `wis`, `cha` — булевы, по умолчанию `false`.
- `Skills`: 18 ключей, каждый `"none" | "proficient" | "expertise"`, по умолчанию `"none"`:
  - STR: `athletics`;
  - DEX: `acrobatics`, `sleight_of_hand`, `stealth`;
  - INT: `investigation`, `arcana`, `history`, `nature`, `religion`;
  - WIS: `insight`, `perception`, `survival`, `animal_handling`, `medicine`;
  - CHA: `deception`, `intimidation`, `performance`, `persuasion`.

### 2.6. Бой

`Combat`:

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `current_hp` | int | `0` | ≥ 0 |
| `temp_hp` | int | `0` | ≥ 0 |
| `hit_dice_remaining` | `Partial<Record<"d6"\|"d8"\|"d10"\|"d12", int>>` | `{}` | Каждое значение 0–20; неизвестные ключи запрещены типом |
| `death_saves` | `DeathSaves` | `{successes:0, failures:0}` | Каждое поле 0–3 |

### 2.7. Атаки, заклинания, особенности

`Attack`: `id` (UUID, обязательно), `ref` (до 200), `name` (1–100), `ability` (`str|dex|con|int|wis|cha|null`), `proficient` (bool, `false`), `magic_bonus` (int, −5…10, `0`), `damage_dice` (до 20), `damage_bonus` (int, −20…20, `0`), `damage_type` (до 50), `versatile_dice` (до 20), `properties` (string[], до 30), `notes` (до 1000).

`Spell`: `id` (UUID), `ref` (до 200), `name` (1–100), `level` (int, 0–9), `source_class` (string | null, до 100), `school` (до 100), `prepared`, `always_prepared`, `concentration`, `ritual` (bool, `false`), `casting_time`, `range`, `components`, `duration` (до 100), `description` (до 4000), `notes` (до 1000).

`Spellcasting`:

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `slots_used` | `Record<string, int>` | `{}` | Ключ — уровень ячейки `"1"`…`"9"`; значение 0–9 |
| `pact_slots_used` | int | `0` | ≥ 0 (верхняя граница проверяется правилами) |
| `spells` | `Spell[]` | `[]` | |

`FeatureUses`: `max` (1–99), `used` (≥ 0, не больше `max`), `recharge` (`"short" | "long" | "day" | null`).

`Feature`: `id` (UUID), `ref` (до 200), `name` (1–100), `source` (до 100), `uses` (`FeatureUses | null`), `notes` (до 2000).

`Proficiencies`: `armor`, `weapons`, `tools`, `languages` — string[], до 50 каждый.

### 2.8. Инвентарь

`ArmorSnapshot`: `base_ac` (int, 0–30, обязательно), `max_dex` (int | null, 0–10), `strength_req` (int | null, 0–30).

`InventoryItem`:

| Поле | Тип | По умолчанию | Ограничения |
| --- | --- | --- | --- |
| `id` | UUID | обязательно | |
| `ref` | string \| null | `null` | до 200 |
| `name` | string | обязательно | 1–200 |
| `qty` | int | `1` | 1–999 |
| `weight` | float | `0` | 0–10000 (за 1 единицу; в `weight_total` умножается на `qty`) |
| `equipped` | bool | `false` | |
| `category` | `"weapon"`, `"armor"`, `"shield"`, `"gear"`, `"other"` | `"other"` | |
| `armor` | `ArmorSnapshot \| null` | `null` | Обязателен с `base_ac > 0` для `category` `"armor"` и `"shield"` |
| `notes` | string | `""` | до 1000 |

### 2.9. Заметки

`Notes`: `personality`, `ideals`, `bonds`, `flaws`, `backstory` — строки до 5000, по умолчанию `""`.

### 2.10. `Overrides`

Все поля опциональны; `null`-ключи верхнего уровня не сохраняются.

| Поле | Тип | Ограничения | Что заменяет |
| --- | --- | --- | --- |
| `proficiency_bonus` | int \| null | 0–10 | Бонус мастерства (влияет также на спасброски, навыки, пассивное восприятие, DC/атаку заклинаний) |
| `armor_class` | int \| null | 1–40 | Итоговую КД |
| `initiative` | int \| null | −20…20 | Инициативу |
| `speed` | int \| null | 0–200 | Скорость |
| `max_hp` | int \| null | 1–1000 | Максимум HP |
| `passive_perception` | int \| null | 0–40 | Пассивное восприятие |
| `spellcasting` | `Record<string, {save_dc?: 1–40, attack_bonus?: −10…30}> \| null` | Ключ — имя класса-кастера из `classes` | DC спасброска и/или бонус атаки заклинаний для класса |
| `slot_max` | `Record<string, int> \| null` | Ключ `"1"`…`"9"`, значение 0–9 | Максимумы ячеек: значение `> 0` заменяет, `0` удаляет уровень |
| `pact_slot_max` | int \| null | 0–9 | Максимум ячеек договора (warlock) |

## 3. Редакционные и структурные правила (`model_validator`)

Сообщения об ошибках этих правил имеют `type: "value_error"` (Pydantic) и попадают в `422`/`errors` с путём `data` (корень листа):

1. Сумма `classes[].level` ≤ 20.
2. В `dnd5e-2024` `subclass` допустим только при `level ≥ 3` у этого класса.
3. В `dnd5e-2014` `weapon_mastery` должен быть пустым.
4. В `dnd5e-2024` `species.ability_bonuses` должны быть все нулевыми.
5. В `dnd5e-2024` `background.ability_bonuses`: каждое значение 0–2, сумма ≤ 3.
6. В `dnd5e-2014` `background.ability_bonuses` должны быть все нулевыми.
7. `spell.source_class` (если не `null`) должен совпадать с именем одного из классов-кастеров (классов с `spellcasting_ability != null`).
8. Ключи `overrides.spellcasting` должны быть именами классов-кастеров.
9. Предметы `inventory` с `category = "armor"` или `"shield"` требуют `armor` с `base_ac > 0`.
10. ID во всех `attacks`, `spellcasting.spells`, `features`, `inventory` должны быть уникальны в пределах листа.

Диапазоны и типы полей проверяются отдельно каждой моделью; ошибки полей имеют путь внутри `data` (например, `classes.0.level`).

## 4. Пустой лист

`empty_dnd_data(avatar_color)` создаёт:

```json
{
  "schema_version": 1,
  "avatar_color": "#4C6FFF",
  "species": null,
  "background": null,
  "alignment": "",
  "xp": 0,
  "abilities": { "str": 10, "dex": 10, "con": 10, "int": 10, "wis": 10, "cha": 10 },
  "classes": [],
  "saving_throws": { "str": false, "dex": false, "con": false, "int": false, "wis": false, "cha": false },
  "skills": { "athletics": "none", "...": "none" },
  "combat": {
    "current_hp": 0,
    "temp_hp": 0,
    "hit_dice_remaining": {},
    "death_saves": { "successes": 0, "failures": 0 }
  },
  "attacks": [],
  "spellcasting": { "slots_used": {}, "pact_slots_used": 0, "spells": [] },
  "features": [],
  "proficiencies": { "armor": [], "weapons": [], "tools": [], "languages": [] },
  "inventory": [],
  "overrides": {},
  "notes": { "personality": "", "ideals": "", "bonds": "", "flaws": "", "backstory": "" }
}
```

`summary` пустого листа: `classes: []`, `level: 0`, `species: null`, `avatar_color` — переданный/детерминированный.

## 5. Расчёт `summary`

- `classes[]` — `name`, `level`, `subclass.name` (или `null`), в порядке `data.classes`.
- `level` — сумма уровней классов.
- `species` — `species.name` или `null`.
- `avatar_color` — `data.avatar_color`.

## 6. Расчёты `computed`

`compute_dnd(data, ruleset_code)` — полный движок листа D&D 5e (этап 3). Формулы:

### 6.1. Базовые величины

- `level = Σ classes[].level` (`0`, если классов нет).
- `modifiers[key] = floor((abilities[key] − 10) / 2)` для шести характеристик.
- `proficiency_bonus = overrides.proficiency_bonus ?? (level > 0 ? 2 + floor((level − 1) / 4) : 0)`.

### 6.2. Спасброски, навыки, восприятие, инициатива

- `saving_throws[key] = modifiers[key] + (saving_throws[key] ? proficiency_bonus : 0)`.
- `skills[skill] = modifiers[ability(skill)] + (proficient ? pb : expertise ? 2·pb : 0)`.
- `passive_perception = overrides.passive_perception ?? 10 + skills.perception`.
- `initiative = overrides.initiative ?? modifiers.dex`.

### 6.3. Класс брони

1. База: `10 + modifiers.dex`.
2. Проход по `inventory` в порядке списка; учитываются только `equipped = true` и заданный `armor`.
   - Первый предмет с `category = "armor"` задаёт броню: `armor.base_ac + (max_dex is null ? dex_mod : min(dex_mod, max_dex))`.
   - Каждый предмет с `category = "shield"` добавляет `armor.base_ac` к КД.
   - Предметы других категорий на КД не влияют.
3. **Unarmored Defense** допускается только без надетой брони (`category = "armor"`) и при наличии классов: база `10 + dex`, а если среди классов есть `barbarian` — добавляется вариант `10 + dex + con`, если `monk` — `10 + dex + wis`; берётся максимум из доступных вариантов. Слаг класса определяется по `ref` (`...:class:<slug>`) либо по имени в нижнем регистре. Щит по-прежнему добавляет свой бонус.
4. Если задан `overrides.armor_class`, он заменяет итоговый КД (включая бонус щита и Unarmored Defense).

### 6.4. Скорость

`overrides.speed`, иначе `species.speed`. Если у вида указана скорость `0` (снимок без скорости), значение подставляется из SRD-пакета: `species_metadata(ruleset_code, species.ref, species.name)` → `speed`; иначе `0`.

### 6.5. HP и кости хитов

- `hp.max` считается только если `level > 0`: классы перебираются в порядке `classes`, уровни — от 1 до `classes[].level`.
  - Первый уровень персонажа (самый первый шаг перебора) даёт полную кость хитов: `sides`.
  - Каждый последующий уровень любого класса даёт `floor(sides / 2) + 1`.
  - Прибавка за уровень: `max(1, base + modifiers.con)`.
  - `hit_dice` — словарь `{d6, d8, d10, d12}` с количеством костей каждого типа (сумма уровней классов с этой костью); все четыре ключа присутствуют, нули для отсутствующих.
- `overrides.max_hp` заменяет `hp.max` (в том числе для пустого листа/мультикласса).
- При `level = 0` без override: `hp.max = 0`, `hit_dice` — все нули.

### 6.6. Заклинания и мультикласс

Если среди классов нет классов с `spellcasting_ability` (классов-кастеров), `spellcasting = null`.

Иначе:

- `classes[]` — для каждого класса-кастера в порядке `classes`: `{class: name, ability, save_dc, attack_bonus}`, где
  `save_dc = 8 + pb + modifier(ability)`, `attack_bonus = pb + modifier(ability)`; затем применяются `overrides.spellcasting[name].save_dc` / `.attack_bonus`, если заданы.
- **Тип кастера** определяется по метаданным SRD-пакета (`class_metadata(ruleset_code, ref, name)` → `spellcasting.type`), а при отсутствии записи/поля — по `FALLBACK_CASTER_TYPES` по slug/имени: `full` (Bard, Cleric, Druid, Sorcerer, Wizard), `half` (Paladin, Ranger), `third` (Fighter, Rogue), `pact` (Warlock), `none` (Barbarian, Monk). Класс с `spellcasting_ability`, но типом `none`, считается полным кастером (ручной ввод).
- **Полукастеры (half).**
  - В мультиклассе добавляют `level // 2` (2014) или `(level + 1) // 2` (2024) к общему уровню кастера.
  - Единственный класс-кастер: используется `ceil(level / 2)` по таблице `FULL_CASTER_SLOTS`; в 2014 на 1 уровне ячеек нет (например, 2 ур. → `{1:2}`, 5 ур. → `{1:4, 2:2}`), в 2024 на 1 уровне есть `{1:2}`.
- **Третькастеры (third).** Третькастером считается только класс с подклассом `Eldritch Knight` или `Arcane Trickster` (проверяется имя подкласса и slug из метаданных SRD). Такой класс добавляет `level // 3` к общему уровню кастера; единственный класс использует `ceil(level / 3)` по `FULL_CASTER_SLOTS`. Класс типа `third` без такого подкласса считается полным кастером (гибкость ручного листа).
- **Обычные ячейки (full + half + third):**
  - в мультиклассе (`len(caster_classes) > 1`) `caster_level = min(20, full_level + half_level + third_level)`, ячейки — `FULL_CASTER_SLOTS[caster_level]` (например, Wizard 3 / Cleric 2 → 5 → `{1:4, 2:3, 3:2}`; Paladin 5 / Wizard 1 в 2024 → 1 + 3 + 1 = 5);
  - таблица `FULL_CASTER_SLOTS` — 1–20 (1 → `{1:2}`, 3 → `{1:4, 2:2}`, 5 → `{1:4, 2:3, 3:2}`, 20 → `{1:4,2:3,3:3,4:3,5:3,6:2,7:2,8:1,9:1}`).
- **Договор (pact / Warlock):** уровни warlock не входят в обычные ячейки; суммарный `warlock_level` даёт отдельный пул: `pact_slots_max` = 1 (1 ур.), 2 (2–10), 3 (11–16), 4 (17–20), иначе `0`. `pact_slot_level`: 1–2 → 1, 3–4 → 2, 5–6 → 3, 7–8 → 4, 9+ → 5 (0 без warlock).
- `overrides.slot_max`: для каждого ключа значение `> 0` заменяет максимум, `0` удаляет уровень. Ключи `slots_max` в ответе отсортированы по уровню.
- `overrides.pact_slot_max` заменяет `pact_slots_max`.
- В ответе `spellcasting` дополнительно содержит `pact_slot_level` и `caster_level` (общий уровень кастера, `0` при одном классе-кастере).

### 6.7. Атаки

Для каждой `attacks[]`:

- `attack_bonus = (ability ? modifiers[ability] : 0) + (proficient ? pb : 0) + magic_bonus`.
- `damage_bonus_total = (ability ? modifiers[ability] : 0) + damage_bonus`.
- `damage` — строка: если `damage_dice` пуст, то `+N`/`−N` (или пустая строка при нуле); иначе `dice`, `dice+N` или `dice−N`.
- `versatile_damage` — та же функция от `versatile_dice` с тем же бонусом; `null`, если итоговая строка пустая.

Ответ: `attacks: [{id, attack_bonus, damage, versatile_damage}]` в порядке `data.attacks`.

### 6.8. Вес

`weight_total = Σ weight · qty` по `inventory`. Если результат — целое число, возвращается как int, иначе как float.

### 6.9. Полная форма `computed`

```json
{
  "level": 5,
  "proficiency_bonus": 3,
  "modifiers": { "str": 0, "dex": 2, "con": 1, "int": 3, "wis": 0, "cha": -1 },
  "saving_throws": { "str": 0, "dex": 2, "con": 1, "int": 6, "wis": 3, "cha": -1 },
  "skills": { "athletics": 0, "arcana": 6, "...": 0 },
  "passive_perception": 10,
  "armor_class": 14,
  "initiative": 2,
  "speed": 30,
  "hp": { "max": 32 },
  "hit_dice": { "d6": 5, "d8": 0, "d10": 0, "d12": 0 },
  "spellcasting": {
    "classes": [
      { "class": "Wizard", "ability": "int", "save_dc": 14, "attack_bonus": 6 }
    ],
    "slots_max": { "1": 4, "2": 3, "3": 2 },
    "pact_slots_max": 0,
    "pact_slot_level": 0,
    "caster_level": 0
  },
  "attacks": [
    { "id": "…", "attack_bonus": 5, "damage": "1d8+2", "versatile_damage": null }
  ],
  "weight_total": 12.5
}
```

Для пустого листа: `level 0`, `proficiency_bonus 0`, все модификаторы/спасброски/навыки `0`, `passive_perception 10`, `armor_class 10`, `initiative 0`, `speed 0`, `hp.max 0`, `hit_dice` все `0`, `spellcasting null`, `attacks []`, `weight_total 0`.

## 7. Проверка правил ресурсов

После расчёта (`validate_dnd_rules`) возвращаются ошибки `resource_overflow`:

| Условие | `path` | Сообщение (шаблон) |
| --- | --- | --- |
| `combat.current_hp > computed.hp.max` | `combat.current_hp` | Текущие HP (X) выше максимума (Y) |
| Для ключа `hit_dice_remaining[k]`, если `computed.hit_dice[k] <= 0` | `combat.hit_dice_remaining.k` | У персонажа нет костей хитов типа k |
| `hit_dice_remaining[k] > computed.hit_dice[k]` | `combat.hit_dice_remaining.k` | Остаток костей k выше максимума (Y) |
| `spellcasting.slots_used[level] > spellcasting.slots_max.get(level, 0)` (или `spellcasting = null`, т.е. максимум 0) | `spellcasting.slots_used.level` | Использовано ячеек X выше максимума (Y) |
| `spellcasting.pact_slots_used > pact_slots_max` (или `spellcasting = null`) | `spellcasting.pact_slots_used` | Использовано ячеек договора (X) выше максимума (Y) |

Схема уже гарантирует неотрицательность значений; проверки правил не блокируют сохранение при `used = max` и не проверяют `temp_hp`/`death_saves`.

## 8. Текущие ограничения

- SRD-справочник ограничен встроенными пакетами 5.1/5.2; импорта собственных/хоумбрю-паков нет, но ручные сущности с `ref: null` допустимы.
- Бонусы характеристик вида (2014) и предыстории (2024) хранятся в снимке и проверяются на соответствие редакции; в `abilities` хранятся уже итоговые значения, поэтому `computed` бонусы повторно не добавляет (их распределяет визард).
- Нет проверки уровня подкласса для конкретных классов сверх общего правила 2024 «с 3 уровня»; нет ограничений на количество/состав заклинаний, атак, особенностей и выбор свойств Weapon Mastery — используется то, что записано в листе.
- Нет расчёта веса отдельно для надетого/ненадетого, нет денег/валют; вес — сумма `weight × qty` по всему инвентарю.
- `overrides` покрывают только перечисленные выше поля; хоумбрю-правила сверх этого не выражаются.
- Редактирование листа и визард — этап 3 ([../roadmap.md](../roadmap.md)); полный движок Daggerheart — этап 4.
