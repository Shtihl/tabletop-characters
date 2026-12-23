# Frontend (SPA)

SPA написано на Vue 3 + TypeScript (strict) и собирается Vite. Исходники — в `frontend/src`, статика после сборки — в `frontend/dist` и раздаётся FastAPI с того же origin. Контракты API — в [api.md](api.md), серверная безопасность — в [security.md](security.md), дизайн-токены ниже сверены с `frontend/src/style.css`.

## 1. Стек и сборка

| Компонент | Версия / назначение |
| --- | --- |
| Vue | 3.5, `<script setup lang="ts">`, Composition API |
| TypeScript | 5.9, `strict`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` |
| Vite | 7 + `@vitejs/plugin-vue`; alias `@` → `./src`; dev-порт `5173`, proxy `/api` → `http://localhost:8000` |
| Pinia | 3 (`auth`, `characters`, `ui`) |
| Vue Router | 4, `createWebHistory` |
| vue-i18n | 11, `legacy: false`, единственная локаль `ru` |
| Tailwind CSS | 4 через `@tailwindcss/vite`; токены и компонентные классы — в `style.css` |
| Тесты | Vitest 5 + `happy-dom`, setup-файл `src/tests/setup.ts` |
| Node / npm | Node 26 / npm 11 (CI и Docker-сборка) |

Скрипты `frontend/package.json`:

- `npm run dev` — dev-сервер Vite с proxy на backend;
- `npm run build` — `vue-tsc -b && vite build` (сборка в `frontend/dist`);
- `npm run typecheck` — `vue-tsc -b`;
- `npm test` — `vitest run`;
- `npm run preview` — локальный предпросмотр собранной статики.

`index.html`: `lang="ru"`, `data-theme="dark"`, `viewport-fit=cover`, `meta name="theme-color" content="#14121a"`, описание; точка монтирования `#app`. Внешних шрифтов и CDN нет.

## 2. Структура

```text
frontend/src/
  main.ts                 # Pinia, i18n, router, initTheme, 401-handler, bootstrap
  App.vue                 # статус bootstrap (loading/error/ready), RouterView + fade, ToastHost
  style.css               # CSS-токены, Tailwind @theme inline, компонентные классы, переходы
  app/
    router.ts             # маршруты, guard, scrollBehavior, document.title
    layout/
      AppShell.vue        # залипающая шапка, навигация, меню пользователя, выход
      AuthLayout.vue      # центрированная карточка для входа/регистрации/callback (max-w 420px)
      PublicLayout.vue    # публичные страницы: логотип, ссылки Войти/Регистрация, футер
  components/
    AppFooter.vue         # ссылки «О проекте» и «Политика конфиденциальности»
    AvatarBadge.vue       # цветной круг с инициалами (sm/md/lg)
    BaseDialog.vue        # доступный диалог: teleport, scrim, Escape, focus-trap, bottom sheet на мобильном
    BrandLogo.vue, PasswordField.vue, ToastHost.vue, YandexMark.vue
    characters/
      CharacterCard.vue        # карточка списка, меню, inline rename/delete, архив
      CreateCharacterDialog.vue # выбор системы → имя или переход к визарду
    settings/
      PasswordDialog.vue       # смена/установка пароля
      DeleteAccountDialog.vue  # подтверждение удаления аккаунта
  pages/
    LoginPage.vue, RegisterPage.vue, OAuthCallbackPage.vue
    CharactersPage.vue, CharacterSheetPage.vue, CharacterWizardPage.vue
    SettingsPage.vue, AboutPage.vue, PrivacyPage.vue, NotFoundPage.vue
  stores/
    auth.ts, characters.ts, ui.ts
  shared/
    api.ts                # fetch-обёртка, CSRF, ApiError, describeError
    types.ts              # типы ответов API и домена
    validation.ts         # валидаторы, sanitizeNext, инициалы, тема в localStorage
    theme.ts              # разрешение темы, data-theme, theme-color, prefers-color-scheme
    oauth.ts              # startOAuthLogin / consumeOAuthNext (sessionStorage tc:oauth-next)
    characters.ts         # лейблы систем, characterMeta, склонения, даты
  i18n/
    index.ts              # createI18n({ legacy: false, locale: 'ru', ... })
    ru.ts                 # все пользовательские строки
  tests/                  # Vitest: api, auth, characters, validation, setup
```

## 3. Роутинг и guard

Маршруты (`app/router.ts`):

| Путь | Имя | Компонент | Meta | Доступ |
| --- | --- | --- | --- | --- |
| `/` | `characters` | `CharactersPage` | `requiresAuth`, title `characters.title` | Только авторизованные |
| `/characters/new` | `characterWizard` | `CharacterWizardPage` | `requiresAuth`, `wizard.title` | Только авторизованные; `?ruleset=` |
| `/characters/:id` | `characterSheet` | `CharacterSheetPage` | `requiresAuth`, `sheet.title` | Только авторизованные |
| `/settings` | `settings` | `SettingsPage` | `requiresAuth`, `settings.title` | Только авторизованные; `?oauth=` |
| `/login` | `login` | `LoginPage` | `guestOnly`, `auth.loginTitle` | Только гости; `?next=`, `?expired=1`, `?oauth_error=` |
| `/register` | `register` | `RegisterPage` | `guestOnly`, `auth.registerTitle` | Только гости; `?next=` |
| `/auth/callback` | `oauthCallback` | `OAuthCallbackPage` | `auth.callbackTitle` | Публичный (SPA-маршрут OAuth) |
| `/about` | `about` | `AboutPage` | `about.title` | Публичный; якорь `#licenses` |
| `/privacy` | `privacy` | `PrivacyPage` | `privacy.title` | Публичный |
| `/:pathMatch(.*)*` | `notFound` | `NotFoundPage` | `notFound.title` | Публичный |

Поведение:

- `scrollBehavior`: сохранённая позиция → её восстановление; `hash` → плавный скролл к элементу с отступом `top: 80`; иначе — наверх.
- `beforeEach`: если `auth.status` — `idle`/`loading`, ждёт `auth.bootstrap()` (single-flight). При `status === 'error'` навигация пропускается и `App.vue` показывает экран ошибки с «Повторить». Для `requiresAuth` без сессии — редирект на `/login` с `next = to.fullPath`, если путь не `/`. Для `guestOnly` с сессией — редирект на `sanitizeNext(to.query.next)` или на `characters`.
- `sanitizeNext` допускает только внутренние относительные пути: первый символ `/`, без `//`, `/\`, обратных слэшей, управляющих символов, схемы (`/http:` и т.п.), длины ≤ 2000 и не начинается с `/login`, `/register`, `/auth`; иначе `null`.
- `afterEach` ставит `document.title = "{title} — Tabletop Characters"` (или только имя приложения). `CharacterSheetPage` после загрузки переопределяет заголовок: `"{имя} — Лист персонажа — Tabletop Characters"`.
- `App.vue` при `status === 'ready'` рендерит `RouterView` с переходом `fade`; при `status === 'error'` — карточку с `auth.bootstrapError` и кнопкой «Повторить» (`auth.bootstrap(true)`); в остальных случаях — экран загрузки со спиннером. `ToastHost` подключён всегда.

### 3.1. Глобальная обработка истёкшей сессии

В `main.ts` в `api.ts` регистрируется `setUnauthorizedHandler`. При `401` (кроме запросов с `skipAuthRedirect: true`) вызывается `auth.handleSessionExpired()`: состояние очищается, статус становится `ready`, запрашивается анонимный CSRF. Затем:

- если пользователь не был авторизован и текущий маршрут не требует входа — редиректа нет;
- если текущий маршрут — `login`/`register` — редиректа нет;
- иначе `router.replace({ name: 'login', query: { expired: '1', ...(next) } })`, где `next` добавляется для `requiresAuth`-маршрута (кроме `/`).

На странице входа `expired=1` показывает предупреждающий баннер «Сессия истекла…». При истечении сессии пользовательские черновики/кеш в `localStorage` не стираются (в отличие от явного выхода), чтобы черновики визарда переживали повторный вход.

## 4. Pinia-сторы

### 4.1. `stores/auth.ts`

Состояние: `user: User | null`, `identities: Identity[]`, `settings: UserSettings | null`, `status: 'idle' | 'loading' | 'ready' | 'error'`, `bootstrapError: string | null`.

Геттеры: `isAuthenticated` (`user !== null`), `displayName`, `hasPassword`, `hasEmail`, `hasIdentity(provider)`, `canUnlink(provider)` (истина, если идентификатор не последний способ входа или есть пароль).

Ключевые действия:

- `bootstrap(force?)` — single-flight; `GET /auth/me` (`skipAuthRedirect`). Успех → `applyAuth`, `status='ready'`. `401` → очистка, `fetchCsrfToken()` для анонимных мутаций, `ready`; если CSRF не получен — `error`. Сетевая/503-ошибка → `status='error'` и `bootstrapError` (без разлогина). `force=true` перезапускает попытку с экрана ошибки.
- `applyAuth(payload)` — записывает пользователя, идентичности, настройки, CSRF-токен в память и вызывает `applyTheme(settings.theme, { persist: true })`.
- `clearAuthState()` — обнуляет пользователя/идентичности/настройки/CSRF и вызывает `characters.reset()`.
- `clearUserScopedStorage(userId)` (внутренняя) — удаляет из `localStorage` ключи с префиксами `tc:wizard:{id}:`, `tc:cache:{id}:`, `tc:characters:{id}:` и из `sessionStorage` — `tc:oauth-next`. Вызывается при `logout` и `deleteAccount`, а не при истечении сессии.
- `refreshMe()` — `GET /auth/me`, применяет ответ (используется на `/auth/callback`).
- `login(email, password)` / `register(displayName, email, password)` — нормализуют email (`trim().toLowerCase()`), шлют `skipAuthRedirect`, применяют ответ, ставят `ready`.
- `logout()` — `POST /auth/logout`, очищает пользовательский storage, сбрасывает состояние и получает анонимный CSRF. Ошибки выхода показывает `AppShell` баннером, не разлогинивая локально.
- `handleSessionExpired()` — очищает состояние, ставит `ready`, получает анонимный CSRF; storage не трогает (см. выше).
- `changePassword` / `setPassword` — `POST /auth/password/change|set`, `applyAuth` (новый токен/CSRF текущей сессии).
- `updateDisplayName` — `PATCH /me`, `applyAuth`.
- `updateSettings(patch)` — `PATCH /me/settings`, сохраняет настройки и применяет тему с `persist: true`.
- `unlinkIdentity(provider)` — `DELETE /account/identities/{provider}`, `applyAuth`.
- `startOAuthLink(provider)` — `POST /auth/oauth/{provider}/link/start`, возвращает `authorize_url`.
- `deleteAccount(password?)` — для аккаунта с паролем шлёт `DELETE /account` с `{password: password ?? ''}`, иначе без тела; очищает storage и состояние, получает анонимный CSRF.

### 4.2. `stores/characters.ts`

Состояние: `items`, `total`, `loaded`, `loading`, `error` (ошибка загрузки списка), `actionError` (ошибка действия с карточкой), фильтры `q`, `ruleset`, `status` (по умолчанию `'active'`), `sort` (по умолчанию `'updated'`), `requestSeq` (защита от гонки ответов), `lastArchived: { item, index, total } | null` (для отката/возврата).

Фильтры намеренно живут только в памяти Pinia: **не** пишутся в URL/localStorage, сбрасываются при перезагрузке и при `reset()` (выход/удаление аккаунта/истечение сессии).

Геттеры:

- `hasNarrowingFilters` — истина, если задан `q`, `ruleset` или отличен от дефолта `status`/`sort` (используется для пустого результата и кнопки сброса);
- `filterBadgeCount` — число не-дефолтных `status` и `sort` (бейдж на кнопке «Фильтры» в мобильной шапке; поиск и чипы систем видны отдельно).

Действия:

- `load()` — `GET /characters?status&sort&page=1&page_size=100[&ruleset][&q]`; ответ применяется только если `requestSeq` не изменился (устаревшие ответы игнорируются). Ошибка → `error = describeError`.
- `setQuery` / `setRuleset` / `setStatus` / `setSort` — меняют значение и перезагружают список; `resetFilters()` возвращает `q=''`, `ruleset=null`, `status='active'`, `sort='updated'` и перезагружает.
- `matchesCurrentFilters(item)` — клиентская проверка для локальных вставок/удалений: статус (кроме `'all'`), система, подстрочный поиск без учёта регистра по имени или `summary.classes[].name`.
- `createCharacter(rulesetCode, name)` — `POST /characters`; если список уже загружен и новый персонаж подходит под фильтры, вставляет его (в конец с сортировкой по имени при `sort='name'`, иначе `unshift`) и увеличивает `total`.
- `getCharacter(id)` — `GET /characters/{id}`.
- `renameCharacter(id, name)` — `PATCH /characters/{id}` с `{name}`; обновляет или убирает элемент из списка по текущим фильтрам; при `404` удаляет локально и пробрасывает ошибку.
- `archiveCharacter(id)` — оптимистично: запоминает снимок и позицию, убирает карточку из активного/архивного списка либо (в режиме `all`) сразу меняет `status` на `archived` и ставит `archived_at`; затем `POST /characters/{id}/archive`. Успех — синхронизирует элемент. `404` — убирает локально; прочая ошибка — откатывает снимок на прежнее место/статус и пробрасывает ошибку.
- `restoreCharacter(id)` — `POST /characters/{id}/restore`, затем локальная вставка: в режиме `archived` элемент убирается; в остальных режимах — заменяется/вставляется на `lastArchived.index` (или в начало) либо убирается, если не проходит фильтры.
- `deleteCharacter(id)` — `DELETE /characters/{id}`, при успехе или `404` удаляет локально; прочие ошибки пробрасывает.
- `setActionError` / `clearActionError` — баннер ошибки действия в списке.

### 4.3. `stores/ui.ts`

Тосты: `notify(message, kind='success', timeoutMs=4200)`, `success` (4200 мс), `info` (5200 мс), `error` (6500 мс), `notifyAction(message, actionLabel, onAction, kind='info', timeoutMs=6000)` — используется для «Персонаж в архиве» с кнопкой «Вернуть» (6 с). `runAction(id)` закрывает тост и вызывает `onAction`; `dismiss(id)`/`clear()`. `ToastHost` рендерит их в `Teleport` в правом нижнем углу (на мобильном — по центру снизу), `aria-live="polite"`, для `error` — `role="alert"`, для остальных — `status`.

## 5. API-клиент (`shared/api.ts`)

- Базовый путь `/api/v1`; все запросы идут с `credentials: 'same-origin'`, `Accept: application/json`; тело сериализуется в JSON и получает `Content-Type: application/json`.
- Мутирующие методы (`POST`, `PUT`, `PATCH`, `DELETE`) требуют CSRF: если токена в памяти нет, сначала вызывается `fetchCsrfToken()` — single-flight `GET /api/v1/auth/csrf` (параллельные запросы ждут один промис); полученный токен кладётся в память и в заголовок `X-CSRF-Token`. `GET`/`HEAD`/`OPTIONS` токен не требуют.
- `204` (и `202`) → `undefined`; пустое тело → `undefined`; иначе JSON парсится; неожиданный ответ/невалидный JSON → `ApiError` с сообщением «Сервер вернул неожиданный ответ…».
- Сетевая ошибка `fetch` → `ApiError(status=0, …)` с сообщением про соединение; `isNetwork` — `status === 0`; `isUnavailable` — `status === 0 || status === 503`.
- `readError` разбирает `detail`: строка → сообщение; массив issue → `humanizeIssue` для каждого элемента, дедупликация сообщений через `; `, заполнение `fieldErrors` по `field`/`loc` (без префиксов `body/query/path`); произвольная короткая строка (< 300 символов) тоже считается сообщением; fallback по статусу (401 «Требуется вход», 403, 404, 409, 413, 422, 429, 503 и т.д.). `Retry-After` читается только если состоит из цифр → `retryAfter`.
- `humanizeIssue`: если `msg` содержит кириллицу — используется как есть (сообщения правил листов); иначе по `type` (`missing`, `string_too_short`, `string_too_long`, `int_*`, `string_type`, `value_error` и т.д.) выдаётся понятный русский текст.
- `ApiError` содержит `status`, `detail`, `fieldErrors`, `retryAfter`.
- `401` без `skipAuthRedirect` вызывает зарегистрированный `unauthorizedHandler` (см. раздел 3.1); `skipAuthRedirect: true` используется в `bootstrap`, `refreshMe`, `login`, `register`, `/meta/licenses` и `/rulesets`, чтобы не запускать редирект на страницах входа и публичных справочниках.
- `describeError(error)`: для `429` с `retryAfter` добавляет «. Повторите через N с.»; для `ApiError` — сообщение; для `Error` — его сообщение; иначе общий fallback.

## 6. Тема и дизайн-система

### 6.1. Тема

- Тёмная тема — по умолчанию в `:root`; светлая переопределяет переменные в `:root[data-theme="light"]`. `color-scheme` синхронизируется.
- `shared/theme.ts`: `resolveTheme('system')` смотрит `prefers-color-scheme: light` (иначе `dark`); `applyTheme(theme, {persist?})` пишет фактическую тему (`light`/`dark`) в `document.documentElement.dataset.theme`, `style.colorScheme` и обновляет `meta[name="theme-color"]` (`#f4efe4` для светлой, `#14121a` для тёмной), при `persist` сохраняет выбор в `localStorage` под ключом `tc:theme` (`validateTheme`/`getStoredTheme`/`storeTheme` в `validation.ts`).
- `initTheme()` вызывается в `main.ts` до монтирования: применяет сохранённое значение (по умолчанию `system`) и подписывается на изменение `prefers-color-scheme`, пока выбрана системная тема.
- Тема синхронизируется с профилем: `applyAuth` и `updateSettings` применяют `settings.theme` с сохранением в `localStorage`; на странице настроек выбор темы оптимистичен (сразу применяется и сохраняется), при ошибке `PATCH /me/settings` откатывается к предыдущей и показывается баннер. До входа (на страницах логина/регистрации) тема берётся из `localStorage`.

### 6.2. CSS-токены (`style.css`)

Фактические переменные тёмной темы (`:root`), светлая переопределяет цветовые:

- Поверхности и текст: `--bg`, `--surface`, `--surface-raised`, `--input-bg`, `--border`, `--border-strong`, `--text`, `--text-muted`, `--text-subtle`.
- Акцент: `--accent`, `--accent-contrast`, `--accent-hover`.
- Семантика: `--danger`, `--danger-border`, `--danger-surface`, `--danger-solid`, `--danger-solid-hover`; `--success`, `--success-border`, `--success-surface`; `--warning`, `--warning-border`, `--warning-surface`; `--info`, `--info-border`, `--info-surface`.
- Служебные: `--scrim`, `--shadow-card`, `--bg-glow-1`, `--bg-glow-2`.
- Типографика: `--font-ui` (system sans), `--text-xs`, `--text-sm`, `--text-base`, `--text-lg`, `--title` (`clamp(1.75rem, 5vw, 3rem)`).
- Отступы (шаг 4px): `--space-1` (4px), `--space-2` (8), `--space-3` (12), `--space-4` (16), `--space-5` (24), `--space-6` (32), `--space-8` (48).
- Радиусы: `--r-sm` (8px), `--r-md` (10px), `--r-lg` (14px), `--r-full` (999px).
- Движение: `--ease-out`, `--duration-fast` (120ms), `--duration-sheet` (240ms).

Tailwind-алиасы (`@theme inline`): `--color-canvas` ← `--bg`, `--color-surface`, `--color-raised`, `--color-line`, `--color-line-strong`, `--color-ink`, `--color-muted`, `--color-subtle`, `--color-accent`, `--color-accent-contrast`, `--color-danger`/`danger-line`/`danger-soft`, `--color-success`/`success-line`/`success-soft`, `--color-warning`/`warning-line`/`warning-soft`, `--color-info`/`info-line`/`info-soft`; `--font-sans` ← `--font-ui`; `--radius-card` ← `--r-lg`, `--radius-control` ← `--r-md`, `--radius-chip` ← `--r-full`. В разметке используются классы вроде `bg-surface`, `text-muted`, `border-line`, `bg-accent/15`, `rounded-card`, `rounded-control`, `rounded-chip`.

Палитра перенесена из прототипа `dnd-char-list`; фон `body` — два радиальных свечения (`--bg-glow-1/2`) поверх `--bg`.

### 6.3. Компонентные классы и переходы

- `.card` — поверхность с рамкой, радиусом `--r-lg`, тенью; padding 16px, с `sm` — 24px.
- `.btn` — inline-flex, `min-height: 44px`, радиус `--r-md`, `touch-action: manipulation`, без «залипания» hover на тач; варианты `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`, `.btn-danger-solid`; размеры `.btn-sm` (36px), `.btn-block`; disabled — opacity 0.55; активное нажатие — сдвиг на 1px.
- `.field`, `.label`, `.input` (`min-height: 44px`, `font-size: 16px` против зума iOS, рамка `--border-strong`, focus-ring `accent` 3px, `aria-invalid="true"` — danger-рамка), `select.input`, `.field-hint`, `.field-error`.
- `.banner` и `.banner-danger`, `.banner-success`, `.banner-warning`, `.banner-info`.
- `.link` (accent + подчёркивание), `.divider-label`, `.spinner`, `.skeleton`, `.nav-link`/`.nav-link-active`, `.menu-item`, `.radio`/`.checkbox` (`accent-color`).
- Переходы Vue: `.fade-*` (маршруты и поповеры), `.dialog-*` + `.dialog-panel` (scrim fade и подъём панели), `.toast-*`.
- `:focus-visible` — `outline: 2px solid var(--accent); outline-offset: 2px`. `@media (prefers-reduced-motion: reduce)` отключает анимации и плавный скролл.
- Mobile-first: базовые стили под узкий экран, брейкпоинты Tailwind `sm`/`md`/`xl`; `100dvh`, `env(safe-area-inset-bottom)` для FAB, футера диалога и тостов.

## 7. Экраны и UX-паттерны

### 7.1. Каркасы

- **`AppShell`** — залипающая шапка (`bg-surface/85` + blur), логотип, ссылки «Персонажи»/«Настройки», кнопка пользователя с аватаром-инициалами, именем и выпадающим меню (профиль, выход). Меню закрывается по клику вне, Escape, смене маршрута; ошибка выхода — баннер под шапкой. Контент — `max-w-5xl`.
- **`AuthLayout`** — узкая колонка `max-w-[420px]`, логотип, карточка (на мобильном без рамки), футер; используется в Login/Register/OAuthCallback.
- **`PublicLayout`** — логотип, справа «Войти»/«Регистрация» (или «К списку персонажей» для авторизованного), футер; используется в About/Privacy.
- **`AppFooter`** — ссылки «О проекте» и «Политика конфиденциальности».

### 7.2. Список персонажей (`/`)

- Заголовок и счётчик с русской плюрализацией (`pluralizeRu`: «1 персонаж / 2 персонажа / 5 персонажей»), `aria-live="polite"`; при фоновой перезагрузке — спиннер рядом со счётчиком.
- Кнопка «Создать персонажа» справа в шапке на десктопе (`md+`); на мобильном — плавающая круглая FAB-кнопка (`+`) с учётом safe-area.
- **Поиск**: поле `type="search"` с debounce 250 мс (Enter отправляет сразу); запрос уходит в API (`q` ищет по имени и классам). `queryInput` синхронизируется с `characters.q` (например, при сбросе фильтров).
- **Фильтр систем**: горизонтальный ряд чипов «Все / D&D 5e (2024) / D&D 5e (2014) / Daggerheart» с `aria-pressed`; выбранный — accent-рамка и фон.
- **Статус и сортировка**: на десктопе — два `<select>` в тулбаре (статус: «Активные/Архив/Все»; сортировка: «По обновлению/По имени»). На мобильном — кнопка «Фильтры» с бейджем (`filterBadgeCount`), открывающая `BaseDialog` как bottom sheet с теми же селектами, кнопкой «Сбросить фильтры» (неактивна без активных фильтров) и «Применить».
- **Состояния**: первичная загрузка — skeleton из 3 карточек; ошибка загрузки — danger-баннер с текстом ошибки и «Повторить»; ошибка действия — отдельный закрываемый баннер `actionError`; пустой список без фильтров — приглашение создать первого персонажа с кнопкой; пустой результат с фильтрами — «Ничего не найдено» и «Сбросить фильтры».
- **Сетка карточек**: 1 колонка на мобильном, 2 на `md`, 3 на `xl`.
- `onMounted` вызывает `characters.load()`; при уходе со страницы таймер поиска очищается.

### 7.3. Карточка персонажа (`CharacterCard`)

- Основная часть — ссылка на `/characters/:id`: аватар (цвет `summary.avatar_color` + инициалы), имя (truncate), строка метаданных через `characterMeta` (D&D: «{вид} · {класс} {уровень} / …»; Daggerheart: «{ancestry} · Ур. {level}»; пустой лист — «Пустой лист»), чип системы, относительное время обновления (`formatRelativeTime`, обновляется раз в минуту) с полной датой в `title`. Для архивных — чип «В архиве».
- Кнопка «⋯» вынесена отдельно от ссылки (абсолютно справа сверху). На десктопе (`min-width: 768px`) открывает поповер-меню (`role="menu"`), на мобильном — `BaseDialog` как bottom sheet с крупными пунктами. Пункты для активного: «Переименовать», «В архив», «Удалить» (danger).
- **Inline-переименование**: карточка заменяется формой с авт фокусом и выделением текста; валидация имени 1–100 символов после trim; Enter — сохранить, Escape — отмена; ошибка сервера/сети — `actionError`; при `404` элемент убирается локально стором. Пока идёт запрос, кнопки заблокированы.
- **Архивация**: оптимистично (см. стор), после успеха — toast «Персонаж в архиве» с действием «Вернуть» (6 с); «Вернуть» вызывает `restoreCharacter` и показывает успех; ошибка — баннер `actionError`. В режиме `all` карточка остаётся на месте с чипом «В архиве».
- **Удаление**: без `window.confirm` — карточка переключается в inline-подтверждение (`role="alertdialog"`, фокус на «Отмена»), кнопки «Отмена» / «Удалить» (danger-solid), текст с именем и предупреждением о необратимости. Успех — toast «Персонаж удалён»; ошибка — баннер.
- **Архивная карточка**: ссылка остаётся, снизу — кнопки «Вернуть из архива» (со спиннером) и «Удалить» (открывает inline-подтверждение).
- `AvatarBadge`: инициалы — первые буквы первых двух слов (кириллица/латиница, `Array.from`), при отсутствии — `?`; цвет задаётся inline-стилем (белый текст), без цвета — accent-вариант.

### 7.4. Диалог создания (`CreateCharacterDialog`)

- Шаг 1 — выбор системы: три radio-карточки с названием и описанием. Предвыбор: `initialRuleset` (текущий фильтр систем в списке) → `auth.settings.default_ruleset` → `dnd5e-2024`.
- Кнопка «Пройти мастер создания» — `emit('wizard', selected)`, список переходит на `/characters/new?ruleset=...` (заглушка визарда).
- Кнопка «Создать пустой лист» — шаг 2: поле имени (1–100 после trim, `maxlength=100`) с валидацией на клиенте и сервере (`fieldErrors.name`). Ошибка `409` (лимит) или иная — danger-баннер; во время отправки кнопки заблокированы, показывается спиннер.
- Успех — `emit('created', detail)`, страница закрывает диалог и переходит на `/characters/:id`. «Назад» возвращает к выбору системы.
- Диалог закрывается по Escape/крестику/клику по scrim, кроме момента отправки.

### 7.5. Лист и визард (заглушки этапа 2)

- **`CharacterSheetPage` (`/characters/:id`)**: загружает `GET /characters/{id}`; состояния — skeleton, баннер ошибки с «Повторить», «Персонаж не найден» (при `404`) с кнопкой к списку, либо шапка (аватар, имя, чип «В архиве», метаданные, чип системы) и карточка-заглушка с текстом, зависящим от системы (D&D или Daggerheart), и кнопкой «К списку персонажей». Полный лист — этапы 3–4.
- **`CharacterWizardPage` (`/characters/new?ruleset=`)**: валидирует код системы из query (иначе `dnd5e-2024`), показывает заглушку с выбранной системой и возвратом к списку.

### 7.6. Вход, регистрация и OAuth

- **`LoginPage` (`/login`)**: email + пароль, клиентская валидация (`validateEmail`, `validateLoginPassword` — вход не требует минимум 8 символов), показ/скрытие пароля (`PasswordField`), состояние загрузки. Баннеры: `expired=1` («Сессия истекла…»), `deleted=1` («Аккаунт удалён»), `oauth_error` (`email_conflict`, `cancelled`, `unavailable`, `failed` → понятные русские тексты, неизвестный код → `failed`). Ошибки: `422` — по полям, `401` — форма, `unavailable` (`isUnavailable`) — с кнопкой «Повторить». Ссылка на регистрацию сохраняет безопасный `next`.
- **`RegisterPage` (`/register`)**: имя (1–100), email, пароль (8–128, подсказка), валидация на blur/при вводе; `409` → «Аккаунт с таким email уже существует»; `422` — по полям; недоступность — «Повторить». Ссылка на вход сохраняет `next`.
- Обе страницы после успеха переходят на `sanitizeNext(next)` или на список персонажей. Кнопка «Войти через Yandex ID» вызывает `startOAuthLogin('yandex', next)`: безопасный `next` сохраняется в `sessionStorage` (`tc:oauth-next`) и браузер уходит на `/api/v1/auth/oauth/yandex/start`.
- **`OAuthCallbackPage` (`/auth/callback`)**: если `status !== 'ok'` — экран ошибки; иначе `auth.refreshMe()`, затем `consumeOAuthNext()` (удаляет ключ из `sessionStorage`) или `/`, и `router.replace(next)`. При ошибке — экран с кнопками «Повторить» (повторный `startOAuthLogin()` без `next`, сохранённый `next` остаётся) и «Войти по email».

### 7.7. Настройки (`/settings`)

Секции:

1. **Профиль** — крупный аватар-инициалы, поле отображаемого имени (1–100, кнопка «Сохранить» активна только при изменении и валидности), email только для чтения (или пометка об отсутствии email у OAuth-аккаунта), успех — toast «Сохранено». При `422` — ошибка у поля; при недоступности — баннер с «Повторить»; при прочих — общий текст ошибки.
2. **Способы входа** — карточка «Email и пароль» (статус «Активен»/«Не задан», email, кнопка «Сменить пароль»/«Задать пароль» при наличии email; если email нет — пояснение, что задать пароль нельзя) и карточка Yandex ID (статус привязан/не привязан, кнопка «Привязать» → `POST link/start` → редирект на `authorize_url`, либо «Отвязать» с inline-подтверждением). Кнопка отвязки заблокирована, если это единственный способ входа (`canUnlink`), с пояснением. Конфликт `409` показывает текст про единственный способ входа; недоступность — баннер с «Повторить».
   - `PasswordDialog` (`mode='change' | 'set'`): текущий пароль (только для смены), новый пароль (8–128) и повтор; проверка совпадения; подсказка, что остальные устройства выйдут; `422` раскладывается по полям (или в баннер); `409` — баннер; успех — toast и закрытие.
   - OAuth-возврат: `?oauth=linked` → toast; `already_linked_other|provider_already_linked|failed|cancelled|user_missing` → баннер с соответствующим текстом (неизвестный код → `failed`); после обработки query очищается (`router.replace({ name: 'settings' })`).
3. **Оформление** — тема (radio «Светлая/Тёмная/Системная», оптимистичное сохранение, откат при ошибке), язык (select только `ru`, заблокирован, пояснение про i18n-слой), система по умолчанию (загружается `GET /rulesets` с `skipAuthRedirect`, select сохраняет `PATCH /me/settings` с toast; ошибка загрузки справочника — баннер с «Повторить», ошибка сохранения — баннер и откат значения).
4. **Опасная зона** — «Удалить аккаунт» открывает `DeleteAccountDialog`: чекбокс подтверждения (обязателен), поле текущего пароля при `has_password`, предупреждение для OAuth-only; кнопка отправки активна только при подтверждении (и пароле, если нужен). `422` с `fieldErrors.password` → ошибка пароля, иначе баннер; успех — toast, очистка состояния и переход на `/login`.
5. Ссылки в футере секции: «О проекте», «Политика конфиденциальности», «Лицензии» (якорь `/about#licenses`).

### 7.8. Публичные страницы

- **`AboutPage` (`/about`)**: вступление, секция `#licenses` со списком пакетов из `GET /meta/licenses` (skeleton → ошибка с «Повторить» → пусто → список: название, версия, лицензия, атрибуция); ссылки на политику и назад (к списку персонажей или входу).
- **`PrivacyPage` (`/privacy`)**: заголовок, дата обновления, 5 статических секций из `ru.ts` (какие данные, цели, хранение/удаление, cookie, контакты), ссылка назад.
- **`NotFoundPage`**: код 404, текст, кнопка на список персонажей или вход.

### 7.9. Доступность и мобильный UX

- Семантические `header`/`main`/`nav`/`section`/`article`/`footer`, `aria-label` у навигаций и иконочных кнопок, `aria-live` у счётчика и тостов, `role="alert"` у ошибок, `role="alertdialog"` у inline-удаления.
- `BaseDialog`: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, фокус на первый интерактивный элемент при открытии, focus-trap по Tab/Shift+Tab, Escape закрывает, клик по scrim закрывает, блокировка прокрутки `body`, возврат фокуса на прежний элемент после закрытия. На мобильном панель прижата к низу (`items-end`, скругление сверху), на десктопе центрирована; высота ограничена `92dvh`, контент скроллится, футер с учётом safe-area.
- Тач-цели: базовые кнопки ≥ 44px, поля ≥ 44px, чипы/мелкие кнопки ≥ 36px; шрифт полей 16px; `prefers-reduced-motion` отключает анимации; `:focus-visible` всегда видим.
- Все интерактивные элементы доступны с клавиатуры; inline-формы поддерживают Enter/Escape.

## 8. i18n

- Все строки интерфейса — в `i18n/ru.ts`; `createI18n` с `legacy: false`, `locale: 'ru'`, `fallbackLocale: 'ru'`, без предупреждений о пропусках. На этапе 2 поддерживается только русский; язык в настройках заблокирован.
- Названия SRD-сущностей (классы, виды, заклинания) могут оставаться на английском — это данные листа, а не строки интерфейса.
- Форматирование: склонения — `pluralizeRu`; относительное время — `formatRelativeTime` («только что», «N минут назад», «вчера», «N дней назад», затем `dd.mm.yyyy`); полная дата — `formatFullDate` (`toLocaleString('ru-RU')`).

## 9. Тестирование

- Vitest + `happy-dom`; `vite.config.ts` задаёт `environment: 'happy-dom'` и `setupFiles: ['./src/tests/setup.ts']`. Setup после каждого теста сбрасывает CSRF-токен, `unauthorizedHandler`, `localStorage`/`sessionStorage`, моки и `vi.unstubAllGlobals()`.
- Наборы: `api.test.ts` (клиент, CSRF, разбор ошибок, `describeError`), `auth.test.ts` (стор авторизации, bootstrap, сессии, storage), `characters.test.ts` (стор списка, фильтры, оптимистичная архивация/откат, restore/rename/delete), `validation.test.ts` (валидаторы, `sanitizeNext`, инициалы, тема).
- На конец этапа 2 — **46 тестов**; команды запуска и проверок — в [development.md](development.md#проверки-и-тесты). E2E-тестов браузера и компонентных тестов пока нет.

## 10. Текущие ограничения и развитие

- Страницы листа и визарда — заглушки; полноценные листы, визард и SRD-пикер — этапы 3–4 (см. [roadmap.md](roadmap.md)).
- Фильтры списка не сохраняются между перезагрузками и не синхронизируются с URL (сознательное решение для MVP); пагинации в UI нет — SPA запрашивает `page_size=100`, при превышении лимита `MAX_CHARACTERS` (100) этого достаточно.
- Аватары — только цвет и инициалы; загрузки файлов нет.
- Только русская локаль; внешних UI-библиотек и шрифтов нет.
- Нет тёмной/светлой темы «по расписанию» и PWA/офлайна.
- Черновики визарда и кеши этапов 3–4 зарезервированы под префиксы `tc:wizard:{id}:`, `tc:cache:{id}:`, `tc:characters:{id}:` и очищаются при выходе/удалении аккаунта.
