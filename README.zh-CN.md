# DSH Host Doctor

[![npm version](https://img.shields.io/npm/v/dsh-host-doctor)](https://www.npmjs.com/package/dsh-host-doctor)
[![ci](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D24.9-339933)](package.json)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-4b6bfb)](package.json)

[English](README.md) | [Русский](README.ru.md) | 中文

**DeepSeek Harness（DSH）的只读主机与环境诊断。** 一份报告回答「DSH 或某个插件为什么不工作」：运行时版本、profile 依赖、插件兼容性、插件行的实时状态、Windows ACL 与路径陷阱、磁盘空间和会话存储。

- **在 DSH 内**：`/doctor` 斜杠命令、`dsh_doctor` 代理工具、插件页元数据。
- **命令行**：`npx dsh-host-doctor`，同一套引擎，支持 `--json` 与明确的退出码。
- **只读设计**：不写任何文件、不发起网络请求、不读取凭据或会话内容。

> **名称说明。** npm 上的 [`dsh-doctor`](https://www.npmjs.com/package/dsh-doctor) 是另一个较旧的恢复工具（最后发布于 2026-08-15，只适配 DSH `0.1.0-rc.6`）。`dsh-host-doctor` 是原生支持 DSH 0.4 的只读诊断搭档：它报告问题并给出具体建议，但从不改写你的 profile、会话或检查点。

---

## 安装

要求：DSH `^0.4.0-rc.1`（已在 `0.4.0-rc.1` Desktop、Windows 11 上验证）；CLI 需要 Node `>=24.9`。

```bash
# 由 dsh CLI 驱动的任意 profile
dsh plugin --profile web add dsh-host-doctor

# DSH Desktop：Plugins -> Add plugin -> dsh-host-doctor
# 或从本地目录安装
dsh plugin --profile web add link:/absolute/path/to/dsh-host-doctor
```

安装后，代理即可使用 `dsh_doctor` 工具，命令菜单中出现 `/doctor`。

## 在 DSH 内使用

| 入口 | 作用 |
|---|---|
| `/doctor` | 直接在命令结果中输出完整报告（不消耗模型 token）。`/doctor help` 查看用法。 |
| `/doctor host,profile` | 只输出列出的分区。 |
| `/doctor brief` | 只显示警告和失败项以及汇总（`problems` 为别名）。 |
| `/doctor redact` | 输出前用占位符遮盖本地路径和用户名。 |
| `dsh_doctor` 工具 | 让代理运行同一份报告；可选参数 `workspace`、`sections`、`brief`、`redact`。返回报告文本以及 `ok`、`exitCode`、`summary`。 |
| 插件页 | 显示本地化的标题、描述和插图（英文 / 俄文 / 中文）。 |

插件通过 DSH 自己的 `pluginManager` 服务读取实时状态：启用但卡在 `pending` 的插件行（例如等待当前 DSH 版本已不再提供的服务）、`failed` 行及其诊断信息、缺失或损坏的 bundle，以及生效的精确版本豁免。

## CLI

```bash
npx dsh-host-doctor                     # 自动探测 profile（desktop 或唯一的 profile）
npx dsh-host-doctor --profile desktop   # 指定 profile
npx dsh-host-doctor --json              # 在 stdout 输出单个 JSON 文档
npx dsh-host-doctor --strict            # 有警告时退出码为 1
npx dsh-host-doctor --sections host,profile,compatibility
npx dsh-host-doctor --brief             # 只显示警告和失败项及汇总
npx dsh-host-doctor --markdown --redact # 生成可粘贴到 issue 的安全报告
npx dsh-host-doctor --json > before.json
npx dsh-host-doctor --baseline before.json --brief
```

| 选项 | 含义 |
|---|---|
| `--profile <name\|path>` | `<home>/profiles` 下的 profile 名，或 profile 目录 |
| `--home <dir>` | DSH 主目录（默认 `$DSH_HOME` 或 `~/.dsh`） |
| `--workspace <dir>` | 要检查的工作区（默认当前目录） |
| `--install-dir <dir>` | DSH 安装目录（默认 `$DSH_INSTALL_DIR`） |
| `--runtime-version <ver>` | 手动指定 DSH 运行时版本 |
| `--sections <list>` | 逗号分隔：`host`, `profile`, `compatibility`, `live`, `filesystem`, `sessions` |
| `--format <fmt>` | 输出格式：`text`（默认）、`json` 或 `markdown` |
| `--json` | `--format json` 的别名——输出单个 JSON 文档 |
| `--markdown` | `--format markdown` 的别名——GitHub 风格 Markdown，适合粘贴到 issue / discussion |
| `--brief` | 只显示警告和失败项（text 与 Markdown）；汇总仍统计全部检查 |
| `--redact` | 将 DSH home / profile / workspace / 安装目录路径和用户名替换为占位符 |
| `--baseline <file>` | 与此前的 `--json` 报告比较，列出已修复、新增、状态变化、新增和消失的检查 |
| `--strict` | 有警告时退出码为 1（JSON 的 `exitCode` 字段同样反映） |
| `--no-color` | 关闭 ANSI 颜色 |
| `--version`, `--help` | 版本 / 用法 |

**退出码：** `0` — 没有失败（`--strict` 下警告也算失败）；`1` — 至少一个 FAIL（或 `--strict` 下存在 WARN）；`2` — 参数错误或内部错误。

**ASAR 说明。** 当 DSH Desktop 安装在 `app.asar` 内时，普通 Node 无法读取安装目录。CLI 会通过随附的 Electron 以 `ELECTRON_RUN_AS_NODE=1` 重新执行自身：它仍然是 Node 进程，但可以读取安装清单并调用官方的 `evaluatePluginCompatibility`。安装目录取自 `--install-dir`、`DSH_INSTALL_DIR`，或（Windows）默认用户目录 `%LOCALAPPDATA%\Programs\DeepSeek Harness`。若都不可用，则使用内置的范围求值器作为回退，并在报告中标注（`environment.evaluator: "fallback"`）。

### JSON 结构

完整结构和示例见 [README.md](README.md#json-shape)。关键字段：`schemaVersion`（1）、`generator`、`generatedAt`、`ok`、`exitCode`、`summary {pass, warn, fail, info}`、`sections`、`environment`、`checks[] {section, id, status, title, message, hint?}`。`status` 为 `PASS | WARN | FAIL | INFO`；`ok === true` 当且仅当 `summary.fail === 0`。

使用对应选项时会追加两个可选字段，`schemaVersion` 仍为 `1`：

- 启用 `--redact` 时 `redacted: true`——`environment` 及所有检查消息中的本地路径被替换为 `<home>`、`<profile>`、`<workspace>`、`<install>` 或 `<user>`；
- 启用 `--baseline` 时 `changes: { baseline, counts, fixed[], newProblems[], statusChanged[], added[], removed[] }`——变为问题的检查进入 `newProblems`，不再是问题的进入 `fixed`，仍是问题但严重程度变化（例如 `WARN → FAIL`）的进入 `statusChanged`。比较只使用检查 id 与状态，因此可跨机器、也可基于脱敏报告使用。

## 检查内容

| 分区 | 检查项 |
|---|---|
| `host` | DSH 运行时及版本来源；Node 版本与安装包的 `engines.node` 对比；DSH home 可写性；DSH home 所在卷的剩余空间 |
| `profile` | profile 的 `package.json`；所有依赖是否存在于 `node_modules`，已安装版本是否满足声明的 semver 范围；`link:`/`file:` 目标是否存在；bundle 清单（`dsh.bundle.patch` 文件是否存在；启用的 bundle 是否声明 `dsh.bundle`）；profile 与 DSH 安装都不认识的启用 bundle（重复、缺失的包、非字符串项）；`cordis.patch.yml`（缺失、为空、Tab 缩进）；`pnpm-lock.yaml`；`compatibility.json` 豁免（匹配、过期、格式错误）；发现但未检查的其他 profile |
| `compatibility` | 每个已安装包与当前 DSH 版本的兼容性，优先使用 DSH 自己的 `evaluatePluginCompatibility`（与 Plugin Manager 相同的规则，包括精确版本豁免）；不满足时列出未达成的需求 |
| `live` | 仅在 DSH Host 内：处于 `failed` 或 `pending` 的已启用插件行（附诊断信息）、缺失或损坏的 bundle、生效的版本豁免 |
| `filesystem` | 工作区存在且可读；Windows 上还会检查实际读写权限、AppContainer 包 ACE（`S-1-15-2-*`，两个众所周知的组除外）、DSH 沙箱授权（`S-1-4-*`）与 `(DENY)` 数量的参考计数，以及非 ASCII 路径陷阱 |
| `sessions` | `sessions/` 的组成与大小、无法读取的存储或子目录（报 WARN 而非空的 PASS）、零字节的 `*.jsonl.zstd` 文件、遗留的 `*.tmp`、`storages/` 是否存在 |

常见问题的解读与下一步见 [docs/EXAMPLE-REPORT.md](docs/EXAMPLE-REPORT.md)。

### 它刻意不做的事

- 不修复、不删除、不重命名、不重置、不改写任何东西——不改 profile、不改 ACL、不回滚检查点。
- 不调用模型、不做启动探测、不开放端口。
- 不读取 `.env`、`.credentials.yaml`、token 或会话内容。只读取 `package.json`、`compatibility.json`、`cordis.patch.yml`、lockfile 文件名，以及目录项与大小；Windows 上执行 `icacls <目录>` 读取权限。
- 不发起任何网络请求。

需要恢复（回滚检查点、重装依赖、隔离损坏的会话）时，请使用恢复工具（如 `dsh-doctor`）或 DSH 自带的插件管理器。

## 已验证的组合

| | 已验证 | 说明 |
|---|---|---|
| DSH | `0.4.0-rc.1`（Desktop，Windows 11） | `engines.dsh: ^0.4.0-rc.1`；更旧的版本会被安装器拒绝，CLI 仍可作为独立诊断工具使用 |
| Node（CLI） | 24.22.3（Electron 44.11.5）与 26.14.0 | `>=24.9.0` |
| 操作系统 | Windows 11（ACL 检查生效） | Linux/macOS：除 Windows 专属检查外的全部检查 |

## 发布

发布由 GitHub Actions 完成：

- 推送 `v*` 标签会运行 [`.github/workflows/publish.yml`](.github/workflows/publish.yml)：先跑测试，再执行 `npm publish --access public`；
- npm 认证使用仓库密钥 `NPM_TOKEN`——限定到此包的 granular npm token 并启用 **Bypass 2FA**（在仓库的 **Settings → Secrets and variables → Actions** 配置）；
- `npm publish --provenance`（配合 `id-token: write`）会为发布的包附加 provenance 证明；
- 仓库文件中不保存任何 npm token。

Trusted Publishing（OIDC，无长期 token）是下一步计划，需要先在 npm 账号上启用双因素认证。

## 开发

没有构建步骤，没有运行时依赖；测试使用内置的 `node:test`。

```bash
node --test            # 或 npm test
npm pack --dry-run     # 查看发布文件列表
node bin/dsh-host-doctor.mjs --profile desktop --json
```

核心是 `src/core` 下的纯 ESM：`semver.js`、`compatibility.js`、`state.js`、`evaluator.js`、`checks/*.js`、`report.js`（文本、JSON、Markdown）、`redact.js`（路径脱敏）、`compare.js`（基线比较）、`run.js`。插件入口 `index.js` 把 `dsh_doctor` 与 `/doctor` 接到同一引擎；`bin/dsh-host-doctor.mjs` 是 CLI。

参见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 隐私与安全

报告包含本地路径与包名。`--redact`（或 `/doctor redact`）会把 DSH home、profile、workspace、安装目录路径替换为占位符，并遮盖其他用户主目录路径中的用户名；分享前仍请检查输出。详见 [SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE)
