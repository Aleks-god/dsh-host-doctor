# DSH Host Doctor

[English](README.md) | Русский | [中文](README.zh-CN.md)

[![npm version](https://img.shields.io/npm/v/dsh-host-doctor)](https://www.npmjs.com/package/dsh-host-doctor)
[![ci](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D24.9-339933)](package.json)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-4b6bfb)](package.json)

Диагностика окружения **DeepSeek Harness (DSH)** без изменения файлов. Один отчёт отвечает, почему DSH или плагин не работает: версии рантайма, зависимости профиля, совместимость плагинов, состояние строк плагинов в рантайме, Windows ACL и пути, место на диске и хранилище сессий.

- **Внутри DSH** — команда `/doctor`, инструмент агента `dsh_doctor` и метаданные на странице плагина.
- **В командной строке** — `npx dsh-host-doctor`: то же ядро, вывод `--json` и понятные коды возврата.
- **Только чтение** — плагин ничего не пишет на диск, не делает сетевых запросов и не читает учётные данные и содержимое сессий.

> **Про имя.** Пакет [`dsh-doctor`](https://www.npmjs.com/package/dsh-doctor) — другой, более старый инструмент восстановления: последняя публикация 15.08.2026, привязка к DSH `0.1.0-rc.6`. `dsh-host-doctor` — диагностический компаньон для DSH 0.4: он сообщает о проблемах и даёт подсказки, но никогда не переписывает профиль, сессии или чекпоинты.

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
| Инструмент `dsh_doctor` | Агент запускает тот же отчёт; необязательные аргументы `workspace`, `sections`, `brief` и `redact`. Возвращает текст отчёта и поля `ok`, `exitCode`, `summary`. |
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
| `--strict` | Код 1 при наличии предупреждений (теперь отражается и в поле `exitCode` JSON) |
| `--no-color` | Отключить ANSI-цвета |
| `--version`, `--help` | Версия / справка |

**Коды возврата:** `0` — ошибок нет (предупреждения допустимы, если не `--strict`); `1` — есть FAIL (или WARN при `--strict`); `2` — ошибка аргументов или внутренняя ошибка.

**Про ASAR.** Если DSH Desktop установлен внутри `app.asar`, обычный Node не может прочитать установку. Тогда CLI перезапускает себя через встроенный Electron в режиме `ELECTRON_RUN_AS_NODE=1`: это по-прежнему Node-процесс, но ему доступны манифест установки и штатный `evaluatePluginCompatibility`. Установка берётся из `--install-dir`, `DSH_INSTALL_DIR` или (в Windows) из стандартного пользовательского пути `%LOCALAPPDATA%\\Programs\\DeepSeek Harness`. Если это невозможно, используется встроенный оценщик диапазонов, и отчёт это явно указывает (`environment.evaluator: "fallback"`).

### Формат JSON

Полная схема и пример — в [README.md](README.md#json-shape). Ключевые поля: `schemaVersion` (1), `generator`, `generatedAt`, `ok`, `exitCode`, `summary {pass, warn, fail, info}`, `sections`, `environment`, `checks[] {section, id, status, title, message, hint?}`. `status` — `PASS | WARN | FAIL | INFO`; `ok === true`, когда `summary.fail === 0`.

Два необязательных поля добавляются при использовании соответствующих опций, `schemaVersion` остаётся `1`:

- `redacted: true` при `--redact` — локальные пути в `environment` и в сообщениях всех проверок заменены на `<home>`, `<profile>`, `<workspace>`, `<install>` или `<user>`;
- `changes: { baseline, counts, fixed[], newProblems[], statusChanged[], added[], removed[] }` при `--baseline` — ставшая проблемой проверка попадает в `newProblems`, переставшая быть проблемой — в `fixed`, а изменение серьёзности внутри проблемы (например `WARN → FAIL`) — в `statusChanged`. Сравнение использует только id и статусы проверок, поэтому работает между машинами и по redacted-отчётам.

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

### Чего плагин сознательно не делает

- Ничего не исправляет, не удаляет, не переименовывает, не сбрасывает и не переписывает: ни профиль, ни ACL, ни чекпоинты.
- Не дёргает модель, не запускает boot-пробу и не открывает порты.
- Не читает `.env`, `.credentials.yaml`, токены и содержимое сессий. Читаются только `package.json`, `compatibility.json`, `cordis.patch.yml`, имя lockfile, метаданные каталогов; в Windows выполняется `icacls <каталог>` для чтения прав.
- Не делает сетевых запросов. `--redact` лишь маскирует пути в печатаемом отчёте — используйте его перед публикацией.

Если нужно восстановление (откат к чекпоинту, переустановка зависимостей, карантин битой сессии), используйте инструмент восстановления (например, `dsh-doctor`) или собственный менеджер плагинов DSH.

## Проверенная матрица

| | Проверено | Примечание |
|---|---|---|
| DSH | `0.4.0-rc.1` (Desktop, Windows 11) | `engines.dsh: ^0.4.0-rc.1`; старые версии установщик отклонит, а CLI работает как самостоятельная диагностика |
| Node (CLI) | 24.22.3 (Electron 44.11.5) и 26.14.0 | `>=24.9.0` |
| ОС | Windows 11 (ACL-проверки активны) | Linux/macOS: все проверки, кроме Windows-специфичных |

## Публикация

Релизы публикуются в npm через GitHub Actions:

- пуш тега `v*` запускает [`.github/workflows/publish.yml`](.github/workflows/publish.yml): сначала тесты, затем `npm publish --access public`;
- авторизация в npm — через секрет репозитория `NPM_TOKEN`: granular-токен npm, ограниченный этим пакетом, с включённым **Bypass 2FA** (задаётся в **Settings → Secrets and variables → Actions** репозитория);
- `npm publish --provenance` (при `id-token: write`) прикрепляет provenance-аттестации к опубликованному пакету;
- сам токен в файлах репозитория не хранится.

Trusted Publishing (OIDC, без долгоживущего токена) — следующий шаг; для него сначала нужно настроить двухфакторную аутентификацию npm-аккаунта.

Как выпустить релиз: подними `version` в `package.json` и `src/version.js`, обнови `CHANGELOG.md`, закоммить, затем `git tag vX.Y.Z && git push origin vX.Y.Z` (по желанию — создай GitHub Release для тега).

## Разработка

Сборки нет, зависимостей нет; тесты на встроенном `node:test`.

```bash
node --test            # или: npm test
npm pack --dry-run     # посмотреть список файлов пакета
node bin/dsh-host-doctor.mjs --profile desktop --json
```

Ядро — обычный ESM в `src/core`: `semver.js` (запасной оценщик диапазонов), `compatibility.js` (запасные правила совместимости), `state.js` (чтение профиля), `evaluator.js` (штатный → дочерний Electron → запасной), `checks/*.js` (по файлу на секцию), `report.js` (текст, JSON, Markdown), `redact.js` (маскирование путей), `compare.js` (сравнение с базой), `run.js`. Точка входа плагина `index.js` связывает `dsh_doctor` и `/doctor` с тем же ядром; `bin/dsh-host-doctor.mjs` — CLI.

Как добавить проверку и как проверять плагин в DSH — в [CONTRIBUTING.md](CONTRIBUTING.md).

## Приватность и безопасность

Отчёты содержат локальные пути и имена пакетов. `--redact` (или `/doctor redact`) заменяет пути DSH home, профиля, workspace и установки на плейсхолдеры и маскирует имена пользователя в остальных домашних путях; всё равно просмотрите вывод перед публикацией. Подробности — в [SECURITY.md](SECURITY.md).

## Лицензия

[MIT](LICENSE)
