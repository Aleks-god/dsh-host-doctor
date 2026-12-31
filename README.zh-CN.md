# DSH Host Doctor

[![npm version](https://img.shields.io/npm/v/dsh-host-doctor)](https://www.npmjs.com/package/dsh-host-doctor)
[![ci](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/Aleks-god/dsh-host-doctor/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D24.9-339933)](package.json)
[![DSH](https://img.shields.io/badge/DSH-%5E0.4.0--rc.1-4b6bfb)](package.json)

[English](README.md) | [Русский](README.ru.md) | 中文

**DeepSeek Harness（DSH）的主机与环境诊断：默认只读，按显式请求安全修复。** 一份报告回答「DSH 或某个插件为什么不工作」：运行时版本、profile 依赖、插件兼容性、插件行的实时状态、Windows ACL 与路径陷阱、磁盘空间和会话存储。

- **在 DSH 内**：`/doctor` 斜杠命令（`/doctor brief`、`/doctor redact`、`/doctor repair`）、`dsh_doctor` 代理工具、插件页元数据。
- **命令行**：`npx dsh-host-doctor`，同一套引擎，输出文本、`--json` 或 `--markdown`，支持 `--brief`、`--redact`、`--baseline` 与明确的退出码。
- **默认只读，按需修复**：诊断不写文件、不发起网络请求、不读取凭据或会话内容。`--repair` 预览安全自动修复；`--apply`（或 `/doctor apply`）在写入 JSON 备份后执行，并重新检查。

> **名称说明。** npm 上的 [`dsh-doctor`](https://www.npmjs.com/package/dsh-doctor) 是另一个较旧的恢复工具（最后发布于 2026-08-15，只适配 DSH `0.1.0-rc.6`）。`dsh-host-doctor` 是原生支持 DSH 0.4 的诊断搭档：它报告问题并给出具体建议；默认从不改写你的 profile、会话或检查点，只有在你明确请求时才修复（带备份和隔离区）。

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
| `/doctor repair [ids...]` | 预览安全自动修复，不做任何修改（见[修复](#按需修复选择加入)）。 |
| `/doctor apply [ids...]` | 带备份应用修复并重新检查；`ids` 限定修复项。 |
| `dsh_doctor` 工具 | 让代理运行同一份报告；可选参数 `workspace`、`sections`、`brief`、`redact`、`repair`（`"plan"` / `"apply"`）与 `repairIds`。返回报告文本以及 `ok`、`exitCode`、`summary`。代理只能在用户明确要求修复时使用 `apply`。 |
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
npx dsh-host-doctor --repair                              # 预览安全自动修复
npx dsh-host-doctor --apply                               # 执行修复并重新检查
npx dsh-host-doctor --apply --only bundles.dedupe,exemptions.remove-stale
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
| `--repair` | 显示安全自动修复计划（不做任何修改） |
| `--apply` | 带备份应用修复计划，并用新一轮诊断验证（隐含 `--repair`） |
| `--only <ids>` | 与 `--repair`/`--apply` 一起使用：只执行逗号分隔的修复 id |
| `--strict` | 有警告时退出码为 1（JSON 的 `exitCode` 字段同样反映） |
| `--no-color` | 关闭 ANSI 颜色 |
| `--version`, `--help` | 版本 / 用法 |

**退出码：** `0` — 没有失败（`--strict` 下警告也算失败）；`1` — 至少一个 FAIL（或 `--strict` 下存在 WARN）；`2` — 参数错误或内部错误。使用 `--apply` 时，报告、退出码与 `--baseline` 比较都描述修复和验证后的状态。

**ASAR 说明。** 当 DSH Desktop 安装在 `app.asar` 内时，普通 Node 无法读取安装目录。CLI 会通过随附的 Electron 以 `ELECTRON_RUN_AS_NODE=1` 重新执行自身：它仍然是 Node 进程，但可以读取安装清单并调用官方的 `evaluatePluginCompatibility`。安装目录取自 `--install-dir`、`DSH_INSTALL_DIR`，或（Windows）默认用户目录 `%LOCALAPPDATA%\Programs\DeepSeek Harness`。若都不可用，则使用内置的范围求值器作为回退，并在报告中标注（`environment.evaluator: "fallback"`）。

### JSON 结构

完整结构和示例见 [README.md](README.md#json-shape)。关键字段：`schemaVersion`（1）、`generator`、`generatedAt`、`ok`、`exitCode`、`summary {pass, warn, fail, info}`、`sections`、`environment`、`checks[] {section, id, status, title, message, hint?}`。`status` 为 `PASS | WARN | FAIL | INFO`；`ok === true` 当且仅当 `summary.fail === 0`。

使用对应选项时会追加两个可选字段，`schemaVersion` 仍为 `1`：

- 启用 `--redact` 时 `redacted: true`——`environment` 及所有检查消息中的本地路径被替换为 `<home>`、`<profile>`、`<workspace>`、`<install>` 或 `<user>`；
- 启用 `--baseline` 时 `changes: { baseline, counts, fixed[], newProblems[], statusChanged[], added[], removed[] }`——变为问题的检查进入 `newProblems`，不再是问题的进入 `fixed`，仍是问题但严重程度变化（例如 `WARN → FAIL`）的进入 `statusChanged`。比较只使用检查 id 与状态，因此可跨机器、也可基于脱敏报告使用。
- 使用 `--repair` 或 `--apply` 时 `repairs` — `{ mode: "plan" | "apply", requestedOnly, plan[], notApplicable[], execution?, verification? }`。`plan[]` 元素为 `{ id, title, target, reason, items[], count }`；`"apply"` 时 `execution` 列出每项结果（`status: "applied" | "unchanged" | "error"`）、`backupRoot`、`quarantineRoot`、`backups[]`、`quarantined[]`，`verification` 是修复后的汇总与 `remainingProblems[]`。使用 `--apply` 时顶层字段（`ok`、`exitCode`、`summary`、`checks`）描述修复后的状态。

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

## 按需修复（选择加入）

诊断从不修改任何东西。修复是单独且显式的模式：

```bash
npx dsh-host-doctor --repair       # 预览计划；不做任何修改
npx dsh-host-doctor --apply        # 执行所有计划内修复并重新检查
npx dsh-host-doctor --apply --only bundles.dedupe,exemptions.remove-stale
```

在 DSH 内用 `/doctor repair` 预览、`/doctor apply`（可带修复 id）执行；`dsh_doctor` 工具提供 `repair: "plan" | "apply"` 与 `repairIds`。只存在以下经过挑选的修复项：

| 修复 id | 作用 |
|---|---|
| `bundles.dedupe` | 删除 `dsh.profile.bundles` 中的重复项 |
| `bundles.remove-nonstring` | 删除 `dsh.profile.bundles` 中的非字符串项 |
| `bundles.disable-broken` | 从启用 bundle 列表中移除损坏项（包缺失/不可读、没有 `dsh.bundle` 或缺少补丁文件）；`dependencies` 中声明的包保持不变 |
| `bundles.remove-unknown` | 移除既不在 profile 依赖中、也不由 DSH 安装提供的启用 bundle 名称 |
| `exemptions.fix-malformed` | 将 `compatibility.json` 的值规范为运行时版本字符串数组（丢弃非法值，删除没有有效版本的键） |
| `exemptions.remove-stale` | 删除不匹配任何已安装包（`name@version`）的豁免键 |
| `exemptions.reset` | 将无法读取的 `compatibility.json` 重置为 `{}`（原文件先备份） |
| `sessions.quarantine-tmp` | 将残留的 `*.tmp` 文件从会话存储移到 `<home>/doctor-quarantine/<stamp>/` |
| `sessions.quarantine-empty` | 将零字节的 `*.jsonl.zstd` 会话文件移到同一隔离区（可能是写入失败的残留） |

安全规则：

- 任何修改都需要 `--apply`；不带 `--apply` 的 `--repair` 只是预览，普通诊断保持只读。
- 编辑 `package.json` 或 `compatibility.json` 之前，原文件会复制到 `<home>/doctor-backups/<stamp>/<相对 home 的路径>`；报告和 JSON 中列出备份根目录与文件。会话文件绝不删除——它们被移到 `<home>/doctor-quarantine/<stamp>/`（可移回）。不会写入 DSH home 之外的任何位置。
- JSON 采用原子写入（临时文件 + 重命名），每个修复项都重新读取当前文件；`--apply` 结束后会运行一次全新的诊断。报告列出已执行、失败和仍然存在的问题；退出码反映修复后的状态。
- `--only <ids>` 限定动作；没有可执行动作的 id 会列入报告的 `notApplicable`，不会被静默忽略。
- 修复计划在编辑前计算；如果期间文件发生变化，请重新运行命令。对运行中的 DSH，profile 修改需要重新加载插件或重启后生效。
- **不会自动修复，只给提示：** 安装/重装依赖与刷新 lockfile（使用 DSH 插件安装器或 `pnpm install`）、下载兼容的插件版本、Windows ACL 修复、重写 `cordis.patch.yml` 语法、修复损坏的 profile `package.json`，以及任何会话内容。备份和隔离区会积累在 DSH home 下，不再需要时请手动清理旧目录。

### 它刻意不做的事

- 默认不修复任何东西：诊断只读。只有通过 `--apply` / `/doctor apply` 才会修复，且仅限上面列出的安全动作——绝不删除会话数据、安装软件包、修改插件代码、修改 ACL、触碰检查点或写入 DSH home 之外的位置。
- 不调用模型、不做启动探测、不开放端口。
- 不读取 `.env`、`.credentials.yaml`、token 或会话内容。只读取 `package.json`、`compatibility.json`、`cordis.patch.yml`、lockfile 文件名，以及目录项与大小；Windows 上执行 `icacls <目录>` 读取权限。
- 不发起任何网络请求。`--redact` 只遮蔽打印报告中的路径（也包括修复与备份路径）。

需要恢复（回滚检查点、重装依赖、隔离损坏的会话）时，请使用恢复工具（如 `dsh-doctor`）或 DSH 自带的插件管理器。

## 已验证的组合

| | 已验证 | 说明 |
|---|---|---|
| DSH | `0.4.0-rc.1`（Desktop，Windows 11） | `engines.dsh: ^0.4.0-rc.1`；更旧的版本会被安装器拒绝，CLI 仍可作为独立诊断工具使用 |
| Node（CLI） | 24.22.3（Electron 44.11.5）与 26.14.0 | `>=24.9.0` |
| 操作系统 | Windows 11（ACL 检查生效） | Linux/macOS：除 Windows 专属检查外的全部检查 |

## 发布

发布由 GitHub Actions 通过 **npm Trusted Publishing（OIDC）** 完成——仓库中不保存长期 npm token：

- 推送 `v*` 标签会运行 [`.github/workflows/publish.yml`](.github/workflows/publish.yml)：先跑测试，再执行 `npm publish --access public`；
- workflow 申请 `id-token: write`，npm 通过 npmjs.com 上为包 `dsh-host-doctor` 配置的 Trusted Publisher 完成认证：GitHub 仓库 `Aleks-god/dsh-host-doctor`，workflow 文件名 `publish.yml`，允许的动作 `npm publish` 与 `npm stage publish`（不使用 environment）；
- workflow 会检查 npm CLI 版本不低于 `11.5.1`（trusted publishing 的最低要求）；
- 对于来自该公开仓库的 trusted publishing，npm 自动生成 provenance 证明，无需 `--provenance` 标志或 token；
- 新建的 trusted publisher 连接由首次成功发布完成验证；若两天内未发布则过期。

本包已移除基于 token 的发布：npm 发布权限设置为 **Require two-factor authentication and disallow bypass 2fa tokens**，仓库密钥 `NPM_TOKEN` 已删除，npm 账号上也不再保留任何 access token。若使用 fork，请在 npmjs.com 上按相同字段（owner、repository、`publish.yml`、允许 `npm publish`）创建自己的 trusted publisher 连接。

## 开发

没有构建步骤，没有运行时依赖；测试使用内置的 `node:test`。

```bash
node --test            # 或 npm test
npm pack --dry-run     # 查看发布文件列表
node bin/dsh-host-doctor.mjs --profile desktop --json
```

核心是 `src/core` 下的纯 ESM：`semver.js`、`compatibility.js`、`state.js`、`evaluator.js`、`bundles.js` 与 `sessions-scan.js`（共享分析器）、`checks/*.js`、`report.js`（文本、JSON、Markdown）、`redact.js`（路径脱敏）、`compare.js`（基线比较）、`repair.js`（计划、执行、备份、验证）、`run.js`。插件入口 `index.js` 把 `dsh_doctor` 与 `/doctor` 接到同一引擎；`bin/dsh-host-doctor.mjs` 是 CLI。

参见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 隐私与安全

报告包含本地路径与包名。`--redact`（或 `/doctor redact`）会把 DSH home、profile、workspace、安装目录路径替换为占位符，并遮盖其他用户主目录路径中的用户名；分享前仍请检查输出。备份（`<home>/doctor-backups/`）与隔离区（`<home>/doctor-quarantine/`）包含旧 profile 文件和会话残留的副本——它们留在本地，请手动清理不再需要的目录。详见 [SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE)
