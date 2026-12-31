# DSH Host Doctor

[English](README.md) | Русский | [中文](README.zh-CN.md)

[![npm version](https://img.shields.io/npm/v/dsh-host-doctor)](https://www.npmjs.com/package/dsh-host-doctor)
[![ci](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D24.9-339933)](package.json)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-4b6bfb)](package.json)

Диагностика окружения **DeepSeek Harness (DSH)** — по умолчанию только чтение, с безопасным ремонтом по явному запросу. Один отчёт отвечает, почему DSH или плагин не работает: версии рантайма, зависимости профиля, совместимость плагинов, состояние строк плагинов в рантайме, Windows ACL и пути, место на диске и хранилище сессий.

- **Внутри DSH** — команда `/doctor` (`/doctor brief`, `/doctor redact`, `/doctor repair`), инструмент агента `dsh_doctor` и метаданные на странице плагина.
- **В командной строке** — `npx dsh-host-doctor`: то же ядро, вывод текстом, `--json` или `--markdown`, `--brief`, `--redact`, `--baseline` и понятные коды возврата.
- **Только чтение по умолчанию, ремонт — по явному запросу** — диагностика ничего не пишет на диск, не делает сетевых запросов и не читает учётные данные и содержимое сессий. `--repair` показывает план безопасных исправлений; `--apply` (или `/doctor apply`) выполняет их после JSON-бэкапов и повторно проверяет результат.

> **Про имя.** Пакет [`dsh-doctor`](https://www.npmjs.com/package/dsh-doctor) — другой, более старый инструмент восстановления: последняя публикация 15.08.2026, привязка к DSH `0.1.0-rc.6`. `dsh-host-doctor` — диагностический компаньон для DSH 0.4: он сообщает о проблемах и даёт подсказки; по умолчанию никогда не переписывает профиль, сессии или чекпоинты, а ремонт запускается только по явному запросу — с бэкапами и карантином.

---

## Установка

Требования: DSH `^0.4.0-rc.1` (проверено на `0.4.0-rc.1` Desktop, Windows 11); Node `>=24.9` для CLI.

```bash
# любой профиль под управлением CLI dsh
dsh plugin --profile web add dsh-host-doctor

# DSH Desktop: Plugins -> Add plugin -> dsh-host-doctor
# или из локальной копии
dsh plugin --profile web add link:/абсолютный/путь/к/dsh-host-doctor
```

После установки агенту доступен инструмент `dsh_doctor`, а в меню команд появляется `/doctor`. При включённом hot reload перезапуск не нужен.

## Использование в DSH

| Точка входа | Что делает |
|---|---|
| `/doctor` | Печатает полный отчёт прямо в результате команды (без токенов модели). `/doctor help` — справка. |
| `/doctor host,profile` | Ограничивает отчёт перечисленными секциями. |
| `/doctor brief` | Только предупреждения и ошибки плюс итог (`problems` — синоним). |
| `/doctor redact` | Маскирует локальные пути и имена пользователя перед выводом. |
| `/doctor repair [ids...]` | Показывает план безопасных автоматических исправлений, ничего не меняя (см. [Ремонт](#ремонт-по-явному-запросу)). |
| `/doctor apply [ids...]` | Применяет план с бэкапами и повторной проверкой; `ids` ограничивают набор действий. |
| Инструмент `dsh_doctor` | Агент запускает тот же отчёт; необязательные аргументы `workspace`, `sections`, `brief`, `redact`, `repair` (`"plan"` или `"apply"`) и `repairIds`. Возвращает текст отчёта и поля `ok`, `exitCode`, `summary`. Агент должен использовать `apply` только по явной просьбе пользователя. |
| Страница плагина | Локализованные название, описание и иллюстрация (английский / русский). |

Плагин читает живое состояние Host через сервис `pluginManager`: включённые строки в состоянии `pending` (например, ожидание сервиса, которого больше нет в этой версии DSH), строки `failed` с диагностикой, отсутствующие или сломанные бандлы, активные точные исключения совместимости.

## CLI

```bash
npx dsh-host-doctor                     # автоопределение профиля (desktop или единственный)
npx dsh-host-doctor --profile desktop   # явный профиль
npx dsh-host-doctor --json              # один JSON-документ в stdout
npx dsh-host-doctor --strict            # предупреждения дают код возврата 1
npx dsh-host-doctor --sections host,profile,compatibility
npx dsh-host-doctor --brief             # только предупреждения и ошибки плюс итог
npx dsh-host-doctor --markdown --redact # отчёт для issue без локальных путей
npx dsh-host-doctor --json > before.json
npx dsh-host-doctor --baseline before.json --brief
npx dsh-host-doctor --repair                              # план безопасного ремонта
npx dsh-host-doctor --apply                               # выполнить ремонт и перепроверить
npx dsh-host-doctor --apply --only bundles.dedupe,exemptions.remove-stale
```

| Опция | Значение |
|---|---|
| `--profile <name\|path>` | Имя профиля в `<home>/profiles` или каталог профиля |
| `--home <dir>` | Домашний каталог DSH (по умолчанию `$DSH_HOME` или `~/.dsh`) |
| `--workspace <dir>` | Рабочий каталог для проверки (по умолчанию текущий) |
| `--install-dir <dir>` | Каталог установки DSH (по умолчанию `$DSH_INSTALL_DIR`) |
| `--runtime-version <ver>` | Явно задать версию рантайма DSH |
| `--sections <list>` | Через запятую: `host`, `profile`, `compatibility`, `live`, `filesystem`, `sessions` |
| `--format <fmt>` | Формат вывода: `text` (по умолчанию), `json` или `markdown` |
| `--json` | Синоним `--format json` — один JSON-документ |
| `--markdown` | Синоним `--format markdown` — отчёт в GitHub-flavoured Markdown для issue и обсуждений |
| `--brief` | Только предупреждения и ошибки (текст и Markdown); итог по-прежнему считает все проверки |
| `--redact` | Заменяет пути DSH home/profile/workspace/install и имена пользователя на плейсхолдеры |
| `--baseline <file>` | Сравнить с прошлым `--json`-отчётом и показать исправленные, новые, изменившиеся, добавленные и исчезнувшие проверки |
| `--repair` | Показать план безопасных автоматических исправлений (ничего не меняет) |
| `--apply` | Применить план с бэкапами и проверить результат свежим прогоном (подразумевает `--repair`) |
| `--only <ids>` | С `--repair`/`--apply`: ограничить действия списком id через запятую |
| `--strict` | Код 1 при наличии предупреждений (теперь отражается и в поле `exitCode` JSON) |
| `--no-color` | Отключить ANSI-цвета |
| `--version`, `--help` | Версия / справка |

**Коды возврата:** `0` — ошибок нет (предупреждения допустимы, если не `--strict`); `1` — есть FAIL (или WARN при `--strict`); `2` — ошибка аргументов или внутренняя ошибка. При `--apply` отчёт, код возврата и сравнение с `--baseline` описывают состояние после ремонта и проверочного прогона.

**Про ASAR.** Если DSH Desktop установлен внутри `app.asar`, обычный Node не может прочитать установку. Тогда CLI перезапускает себя через встроенный Electron в режиме `ELECTRON_RUN_AS_NODE=1`: это по-прежнему Node-процесс, но ему доступны манифест установки и штатный `evaluatePluginCompatibility`. Установка берётся из `--install-dir`, `DSH_INSTALL_DIR` или (в Windows) из стандартного пользовательского пути `%LOCALAPPDATA%\\Programs\\DeepSeek Harness`. Если это невозможно, используется встроенный оценщик диапазонов, и отчёт это явно указывает (`environment.evaluator: "fallback"`).

### Формат JSON

Полная схема и пример — в [README.md](README.md#json-shape). Ключевые поля: `schemaVersion` (1), `generator`, `generatedAt`, `ok`, `exitCode`, `summary {pass, warn, fail, info}`, `sections`, `environment`, `checks[] {section, id, status, title, message, hint?}`. `status` — `PASS | WARN | FAIL | INFO`; `ok === true`, когда `summary.fail === 0`.

Два необязательных поля добавляются при использовании соответствующих опций, `schemaVersion` остаётся `1`:

- `redacted: true` при `--redact` — локальные пути в `environment` и в сообщениях всех проверок заменены на `<home>`, `<profile>`, `<workspace>`, `<install>` или `<user>`;
- `changes: { baseline, counts, fixed[], newProblems[], statusChanged[], added[], removed[] }` при `--baseline` — ставшая проблемой проверка попадает в `newProblems`, переставшая быть проблемой — в `fixed`, а изменение серьёзности внутри проблемы (например `WARN → FAIL`) — в `statusChanged`. Сравнение использует только id и статусы проверок, поэтому работает между машинами и по redacted-отчётам.
- `repairs` при `--repair` или `--apply` — `{ mode: "plan" | "apply", requestedOnly, plan[], notApplicable[], execution?, verification? }`. Элемент `plan[]` — `{ id, title, target, reason, items[], count }`; при `"apply"` в `execution` перечислены результаты действий (`status: "applied" | "unchanged" | "error"`), `backupRoot`, `quarantineRoot`, `backups[]`, `quarantined[]`, а `verification` содержит итог повторной проверки и `remainingProblems[]`. При `--apply` поля верхнего уровня (`ok`, `exitCode`, `summary`, `checks`) описывают состояние после ремонта.

## Что проверяется

| Секция | Проверки |
|---|---|
| `host` | версия DSH и источник её определения; Node против `engines.node` установленного DSH; доступность записи в DSH home; свободное место на томе DSH home |
| `profile` | `package.json` профиля; наличие всех зависимостей в `node_modules` и соответствие установленной версии объявленному semver-диапазону; существование целей `link:`/`file:`; манифесты бандлов (файлы `dsh.bundle.patch` существуют; включённые бандлы действительно объявляют `dsh.bundle`); включённые бандлы, неизвестные ни профилю, ни установке DSH (дубликаты, отсутствующие пакеты, нестроковые элементы); `cordis.patch.yml` (нет файла, пустой, табуляция); `pnpm-lock.yaml`; исключения `compatibility.json` (действующие, устаревшие, некорректные); другие профили, найденные, но не проверенные |
| `compatibility` | каждый установленный пакет против запущенной версии DSH через штатный `evaluatePluginCompatibility`, когда он доступен (те же правила, что у Plugin Manager, включая точные исключения); при конфликте показываются невыполненные требования |
| `live` | только внутри DSH Host: включённые строки плагинов в состоянии `failed` или `pending` (с диагностикой), отсутствующие или сломанные бандлы, активные исключения; в CLI секция поясняет, что живые данные недоступны |
| `filesystem` | существование и читаемость workspace; в Windows дополнительно — эффективный доступ на чтение/запись, AppContainer-записи (`S-1-15-2-*`, кроме двух известных групп), справочные счётчики грантов песочницы DSH (`S-1-4-*`) и `(DENY)`, а также не-ASCII пути |
| `sessions` | состав и размер каталога `sessions/`, нечитаемое хранилище или отдельные папки (WARN вместо пустого PASS), файлы `*.jsonl.zstd` нулевого размера, оставшиеся `*.tmp`, наличие `storages/` |

Пример отчёта на сломанном профиле и таблица «что делать» для частых находок — в [docs/EXAMPLE-REPORT.md](docs/EXAMPLE-REPORT.md).

## Ремонт по явному запросу

Диагностика никогда ничего не меняет. Ремонт — отдельный явный режим:

```bash
npx dsh-host-doctor --repair       # план; ничего не меняется
npx dsh-host-doctor --apply        # выполнить все запланированные исправления и перепроверить
npx dsh-host-doctor --apply --only bundles.dedupe,exemptions.remove-stale
```

Внутри DSH: `/doctor repair` — план, `/doctor apply` (можно с id) — применение. У инструмента `dsh_doctor` есть `repair: "plan" | "apply"` и `repairIds`. Существуют только следующие проверенные действия:

| Id ремонта | Что делает |
|---|---|
| `bundles.dedupe` | Удаляет дубликаты из `dsh.profile.bundles` |
| `bundles.remove-nonstring` | Удаляет нестроковые элементы из `dsh.profile.bundles` |
| `bundles.disable-broken` | Убирает из включённых бандлов записи, чей пакет отсутствует/нечитаем, не имеет `dsh.bundle` или файла патча; зависимость в `dependencies` остаётся |
| `bundles.remove-unknown` | Убирает включённые имена бандлов, которых нет ни в профиле, ни в установке DSH |
| `exemptions.fix-malformed` | Приводит значения `compatibility.json` к массивам строк-версий (некорректные значения отбрасываются, ключи без валидной версии удаляются) |
| `exemptions.remove-stale` | Удаляет ключи исключений, не совпадающие ни с одним установленным пакетом (`name@version`) |
| `exemptions.reset` | Заменяет нечитаемый `compatibility.json` на `{}` (исходник сохраняется в бэкапе) |
| `sessions.quarantine-tmp` | Переносит оставшиеся `*.tmp` из хранилища сессий в `<home>/doctor-quarantine/<stamp>/` |
| `sessions.quarantine-empty` | Переносит туда же файлы сессий `*.jsonl.zstd` нулевого размера (возможные следы неудачной записи) |

Правила безопасности:

- Для любых изменений нужен `--apply`; `--repair` без `--apply` — только предпросмотр. Обычная диагностика остаётся read-only.
- Перед изменением `package.json` или `compatibility.json` исходник копируется в `<home>/doctor-backups/<stamp>/<путь относительно home>`; корень бэкапа и список файлов есть в отчёте и JSON. Файлы сессий никогда не удаляются — они переносятся в `<home>/doctor-quarantine/<stamp>/` (можно вернуть обратно). За пределами DSH home ничего не пишется.
- JSON пишется атомарно (временный файл + переименование), каждое действие перечитывает актуальный файл, а `--apply` завершается свежим диагностическим прогоном. Отчёт показывает, что применено, что не удалось и какие проблемы остались; код возврата отражает состояние после ремонта.
- `--only <ids>` ограничивает набор действий; id без применимого действия попадают в отчёт (`notApplicable`), а не игнорируются молча.
- План считается до начала правок; если файлы изменились между планированием и применением — запустите команду заново. Правки профиля подхватываются работающим DSH после перезагрузки плагина или перезапуска.
- **Не чинится автоматически, только подсказки:** установка/переустановка пакетов и обновление lockfile (менеджер плагинов DSH или `pnpm install`), скачивание совместимой версии плагина, исправление Windows ACL, переписывание синтаксиса `cordis.patch.yml`, починка битого `package.json` профиля и любое содержимое сессий. Бэкапы и карантин накапливаются в DSH home — старые папки удаляйте вручную, когда они больше не нужны.

### Чего плагин сознательно не делает

- По умолчанию ничего не исправляет: диагностика только читает. Ремонт возможен только через `--apply` / `/doctor apply` и ограничен перечисленными безопасными действиями — плагин никогда не удаляет данные сессий, не устанавливает пакеты, не правит код плагинов, не меняет ACL, не трогает чекпоинты и не пишет за пределы DSH home.
- Не дёргает модель, не запускает boot-пробу и не открывает порты.
- Не читает `.env`, `.credentials.yaml`, токены и содержимое сессий. Читаются только `package.json`, `compatibility.json`, `cordis.patch.yml`, имя lockfile, метаданные каталогов; в Windows выполняется `icacls <каталог>` для чтения прав.
- Не делает сетевых запросов. `--redact` лишь маскирует пути в печатаемом отчёте — используйте его перед публикацией (включая пути ремонта и бэкапов).

Если нужно восстановление (откат к чекпоинту, переустановка зависимостей, карантин битой сессии), используйте инструмент восстановления (например, `dsh-doctor`) или собственный менеджер плагинов DSH.

## Проверенная матрица

| | Проверено | Примечание |
|---|---|---|
| DSH | `0.4.0-rc.1` (Desktop, Windows 11) | `engines.dsh: ^0.4.0-rc.1`; старые версии установщик отклонит, а CLI работает как самостоятельная диагностика |
| Node (CLI) | 24.22.3 (Electron 44.11.5) и 26.14.0 | `>=24.9.0` |
| ОС | Windows 11 (ACL-проверки активны) | Linux/macOS: все проверки, кроме Windows-специфичных |

## Публикация

Релизы публикуются в npm через GitHub Actions с помощью **npm Trusted Publishing (OIDC)** — долгоживущий npm-токен в репозитории не хранится:

- пуш тега `v*` запускает [`.github/workflows/publish.yml`](.github/workflows/publish.yml): сначала тесты, затем `npm publish --access public`;
- workflow запрашивает `id-token: write`, а npm аутентифицирует публикацию через Trusted Publisher, настроенный на npmjs.com для пакета `dsh-host-doctor`: GitHub-репозиторий `Aleks-god/dsh-host-doctor`, файл workflow `publish.yml`, разрешённые действия `npm publish` и `npm stage publish` (без environment);
- workflow проверяет, что npm CLI не ниже `11.5.1` (минимум для trusted publishing);
- npm автоматически создаёт provenance-аттестацию для trusted publishing из этого публичного репозитория — ни флаг `--provenance`, ни токен не нужны;
- новая привязка Trusted Publisher подтверждается первой успешной публикацией и истекает, если её не сделать в течение двух дней.

Публикация по токену для этого пакета отключена: доступ к публикации на npm выставлен в **Require two-factor authentication and disallow bypass 2fa tokens**, секрет репозитория `NPM_TOKEN` удалён, а на npm-аккаунте не осталось ни одного access token. Для форка создайте собственную привязку trusted publisher на npmjs.com с теми же полями (owner, repository, `publish.yml`, разрешение `npm publish`).

Как выпустить релиз: подними `version` в `package.json` и `src/version.js`, обнови `CHANGELOG.md`, закоммить, затем `git tag vX.Y.Z && git push origin vX.Y.Z` (по желанию — создай GitHub Release для тега).

## Разработка

Сборки нет, зависимостей нет; тесты на встроенном `node:test`.

```bash
node --test            # или: npm test
npm pack --dry-run     # посмотреть список файлов пакета
node bin/dsh-host-doctor.mjs --profile desktop --json
```

Ядро — обычный ESM в `src/core`: `semver.js` (запасной оценщик диапазонов), `compatibility.js` (запасные правила совместимости), `state.js` (чтение профиля), `evaluator.js` (штатный → дочерний Electron → запасной), `bundles.js` и `sessions-scan.js` (общие анализаторы), `checks/*.js` (по файлу на секцию), `report.js` (текст, JSON, Markdown), `redact.js` (маскирование путей), `compare.js` (сравнение с базой), `repair.js` (план, применение, бэкапы, проверка), `run.js`. Точка входа плагина `index.js` связывает `dsh_doctor` и `/doctor` с тем же ядром; `bin/dsh-host-doctor.mjs` — CLI.

Как добавить проверку и как проверять плагин в DSH — в [CONTRIBUTING.md](CONTRIBUTING.md).

## Приватность и безопасность

Отчёты содержат локальные пути и имена пакетов. `--redact` (или `/doctor redact`) заменяет пути DSH home, профиля, workspace и установки на плейсхолдеры и маскирует имена пользователя в остальных домашних путях; всё равно просмотрите вывод перед публикацией. Бэкапы (`<home>/doctor-backups/`) и карантин (`<home>/doctor-quarantine/`) содержат копии прежних файлов профиля и остатков сессий — они остаются локально, и старые папки стоит удалять вручную. Подробности — в [SECURITY.md](SECURITY.md).

## Лицензия

[MIT](LICENSE)
