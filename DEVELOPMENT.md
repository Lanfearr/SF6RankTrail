# SF6RankTrail 开发文档

> 实时显示《街头霸王6》LP/MR 分数变化趋势的桌面应用
> 版本：v1.10.6（技术栈已锁定）
> 状态：开发文档

---

## 1. 项目概述

### 1.1 目标

做一个 Windows 桌面应用，准实时追踪《街霸6》玩家（自己或任意 CFN ID）的排位分数变化，并提供：

- 主窗口：概览、对战记录/详情、角色统计、对手分析、赛季报告、报告中心、Play Data、导出/备份、同步诊断、设置
- 图表弹窗：Mini 分数悬浮窗 / Pro 趋势图（最近 20 场，分数趋势/胜率/连胜连败视图与配色预设），按需打开
- OBS 直播叠加：透明置顶窗或浏览器源 overlay
- 多账号追踪：自己 + 任意 CFN ID

### 1.2 非目标（本期不做）

- 不做游戏内存读取 / 反作弊绕过
- 不做录像下载、回放分析
- 不做云端账号体系与跨设备同步
- 不做移动端

### 1.3 定位说明

数据源是 Capcom 官方 Buckler's Boot Camp 的页面数据，**非官方 REST API**，存在更新延迟与改版风险。产品定位为「准实时」（轮询间隔 15–30s），UI 必须标注数据时间。

---

## 2. 技术栈（锁定）

| 层              | 选型                       | 版本基线                            | 说明                                      |
| --------------- | -------------------------- | ----------------------------------- | ----------------------------------------- |
| 运行时          | Node.js                    | 26.x（本机）/ 24.x（Electron 内置） | 主进程与构建                              |
| 语言            | TypeScript                 | 5.9.x                               | 全栈统一，`strict: true`                  |
| 桌面壳          | Electron                   | 45.x                                | 悬浮窗/透明/置顶/OBS                      |
| 构建            | Vite                       | 8.x                                 | 渲染进程                                  |
| Electron 集成   | electron-vite              | 6.x                                 | main/preload/renderer 三端构建            |
| UI              | React                      | 19.x                                | 函数组件 + Hooks                          |
| 状态            | Zustand                    | 5.x                                 | 轻量全局状态                              |
| 采集            | Playwright                 | 1.65.x                              | Chromium / 系统 Chrome / Edge，复用登录态 |
| 存储            | `node:sqlite`（Node 内置） | SQLite 3.53                         | 单文件、零原生依赖、免编译                |
| 实时通信        | ws                         | 8.x                                 | 主进程 → 渲染进程 / overlay 页            |
| HTTP（overlay） | Express                    | 4.x                                 | 仅提供本地 overlay 静态页与数据接口       |
| 图表            | ECharts                    | 5.x                                 | 按场次序列、缩放、标记点                  |
| 打包            | electron-builder           | 26.x                                | NSIS 安装包 + 自动更新                    |
| 包管理          | npm                        | 11.x                                | `package-lock.json` 入库                  |
| 代码规范        | ESLint + Prettier          | 最新稳定                            | 提交前检查                                |

### 2.1 关键约束

- **单语言 TypeScript**：采集、后端、前端同一语言，降低切换成本。
- **Playwright 运行在主进程**：不要把浏览器实例放到渲染进程。
- **SQLite 只在主进程访问**：渲染进程通过 IPC 获取数据。
- **overlay 页面的数据通过本地 WS/HTTP 提供**，不直接读 DB。
- **存储使用 Node 内置 `node:sqlite`**：Electron 45 内置 Node 24，自带 SQLite，避免 better-sqlite3 的原生编译与 ABI 重建（本机无 Python/VS 构建链）。

### 2.2 备选方案（不采用，仅记录）

| 方案                        | 不采用原因                                        |
| --------------------------- | ------------------------------------------------- |
| Python FastAPI + pywebview  | 双语言维护，打包体积与更新链路更复杂              |
| Tauri                       | Playwright 集成与透明悬浮窗生态不如 Electron 成熟 |
| 游戏内存读取（REFramework） | 真实时但有封号风险，且仅 PC，违背合规要求         |

---

## 3. 系统架构

```
┌───────────────────────────── Electron 主进程 ─────────────────────────────┐
│                                                                            │
│  AuthManager ──> Collector(Polling) ──> Parser ──> Repository ──> SQLite   │
│        │                │                              │                    │
│        │                └──> RateLimiter/Backoff       │                    │
│        │                                               │                    │
│        └── session.json + chrome-profile               │                    │
│                                                        ▼                    │
│                                              RealtimeHub (ws)               │
│                                                        │                    │
│  OverlayServer (Express) <─────────────────────────────┘                    │
└───────────────────────────────┬────────────────────────────────────────────┘
                                │ IPC / WebSocket
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
  主窗口 React 渲染进程                          图表弹窗 React 渲染进程
  (概览/记录/统计/设置等)                        (Mini / Pro 最近 20 场)
        │                                               │
        └───────────────────────┬───────────────────────┘
                                ▼
                         OBS 浏览器源 (/overlay)
```

### 3.1 数据流

1. 用户点击登录 → 启动普通 Chrome（独立 `chrome-profile`）→ 用户手动完成 CAPCOM ID 登录/人机验证 → CDP 读取 Cookie 并保存 `session.json`
2. Collector 用 Electron `session.fetch`（静默、无可见窗口）定时拉取 `battlelog/rank` 页
3. Parser 解析 `__NEXT_DATA__` → 标准化 Match
4. Repository 以 `replay_id` 去重入库
5. 计算增量（本场 ±LP/MR、会话累计）
6. RealtimeHub 广播 `match:new` / `rating:update` / `session:update`
7. 渲染进程与 overlay 页更新 UI

---

## 4. 目录结构

```
SF6scorer/
├─ electron/                    # 主进程
│  ├─ main.ts                   # 应用入口、窗口管理
│  ├─ preload.ts                # IPC 白名单桥
│  ├─ ipc/                      # IPC handler
│  ├─ collector/
│  │  ├─ auth.ts                # 普通 Chrome + CDP 登录 / session.json
│  │  ├─ electron-fetcher.ts    # Electron session.fetch 静默抓取
│  │  ├─ fetcher.ts             # MatchSource 接口
│  │  ├─ poller.ts              # 轮询调度、会话识别
│  │  ├─ parser.ts              # __NEXT_DATA__ 解析
│  │  └─ rate-limiter.ts
│  ├─ db/
│  │  ├─ schema.sql
│  │  ├─ migrate.ts
│  │  └─ repository.ts
│  ├─ server/
│  │  ├─ overlay-server.ts
│  │  └─ realtime-hub.ts
│  └─ windows/
├─ src/                         # 渲染进程
│  ├─ main.tsx                  # 主窗口入口
│  ├─ App.tsx                   # 主窗口壳与页面导航
│  ├─ chart.tsx                 # 图表弹窗入口
│  ├─ ChartApp.tsx              # 图表弹窗 Mini/Pro
│  ├─ pages/                    # 概览/对战/角色/赛季/导出/诊断/设置
│  ├─ views/                    # 图表专用 MiniView / ProView
│  ├─ lib/                      # 实时连接、分数增量
│  ├─ components/
│  ├─ store/                    # zustand
│  └─ styles.css
├─ shared/
│  ├─ types.ts                  # 主/渲染共享类型与协议
│  └─ env.d.ts                  # ?raw 与 vite 类型声明
├─ spike/                       # 可行性验证脚本（不进主程序）
│  ├─ m0.ts                     # 登录/抓取/解析 + self-test + probe
│  ├─ discover.ts               # 探查公开排行页结构
│  ├─ db-selftest.ts            # Repository 冒烟测试
│  ├─ m1-selftest.ts            # SyncService 去重/会话测试
│  ├─ m1-fetch-check.ts         # BattleLogSource 抓取路径检查
│  └─ out/                      # 原始抓取产物（gitignore）
├─ resources/                   # 图标、静态资源
├─ docs/
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ package.json
├─ package-lock.json
├─ tsconfig.json
├─ .eslintrc.cjs
├─ .prettierrc
└─ DEVELOPMENT.md
```

---

## 5. 数据模型

### 5.1 SQLite Schema

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS players (
  short_id      TEXT PRIMARY KEY,          -- Buckler 唯一 ID，不可改
  cfn           TEXT,
  display_name  TEXT,
  is_self       INTEGER NOT NULL DEFAULT 0,
  last_synced   INTEGER,                    -- epoch ms
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  replay_id     TEXT NOT NULL,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  opponent_id   TEXT,
  opponent_name TEXT,
  my_char       TEXT,
  opp_char      TEXT,
  result        TEXT NOT NULL CHECK (result IN ('win','loss','draw')),
  my_mr         INTEGER,
  opp_mr        INTEGER,
  my_lp         INTEGER,
  opp_lp        INTEGER,
  played_at     INTEGER NOT NULL,
  season        TEXT,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (short_id, replay_id)
);
CREATE INDEX IF NOT EXISTS idx_matches_short_time
  ON matches(short_id, played_at DESC);

CREATE TABLE IF NOT EXISTS rating_points (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  character     TEXT,
  kind          TEXT NOT NULL CHECK (kind IN ('LP','MR')),
  value         INTEGER NOT NULL,
  source        TEXT NOT NULL,              -- battlelog | snapshot | manual
  estimated     INTEGER NOT NULL DEFAULT 0,
  observed_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rating_short_kind_time
  ON rating_points(short_id, kind, observed_at);

CREATE TABLE IF NOT EXISTS sessions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  short_id      TEXT NOT NULL REFERENCES players(short_id),
  started_at    INTEGER NOT NULL,
  ended_at      INTEGER,
  character     TEXT,
  start_rating  INTEGER,
  end_rating    INTEGER,
  start_lp      INTEGER,
  end_lp        INTEGER
);

CREATE TABLE IF NOT EXISTS session_marks (
  short_id      TEXT PRIMARY KEY REFERENCES players(short_id),
  started_at    INTEGER NOT NULL,
  character     TEXT,
  start_mr      INTEGER,
  start_lp      INTEGER,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key           TEXT PRIMARY KEY,
  value         TEXT NOT NULL
);
```

### 5.2 去重与会话规则

- 主键：`(short_id, replay_id)`，`INSERT OR IGNORE`；不同账号可以使用相同 Replay ID。
- 会话边界：相邻对局时间差 ≥ 3 小时，或 `my_char` 发生变化（前后角色均非空且不同）→ 新 session；空角色沿用相邻会话角色，不主动触发切分。
- 手动会话：用户在 UI 点击刷新时写入 `session_marks`，记录点击时的最新 MR/LP 基线和角色；统计 `played_at >= started_at` 的对局，并优先于自动会话展示；期间更换角色时自动以新角色首场为起点重置会话并重算起止分。
- 会话角色：每个会话只包含一个角色，取该会话最后一场非空 `my_char`；结束分数只取该角色在 `ended_at` 之后的第一条评分（下一场赛前分或后续快照），没有观测则显示 `—`，不再用最后一场赛前分冒充结束分。
- 对战记录中的 `my_mr` / `my_lp` 是**比赛开始前分数**，不是赛后分数；历史评分点仍按该值入库。
- 当前分数从个人资料页 `character_league_infos[*].league_info` 获取，写入 `source = 'snapshot'`；未变化且最新比赛后已有快照时不重复写入，新比赛后同值也会补快照。
- 增量计算：同角色按时间排序后，用“下一场赛前分数 - 本场赛前分数”作为本场增减；最新一场使用“当前快照 - 最新赛前分数”。缺失时用 Elo 估算并置 `estimated = 1`。
- 写入原子性：`matches`、`rating_points` 当前评分和同步事件在同一事务内提交；事件只在事务成功后广播。
- LP 与 MR 独立，不做互相换算。
- 迁移：当前 `PRAGMA user_version = 2`；旧库先备份到 `userData/backups/pre-migration-v2-*.db`，再重建 `matches` 复合主键并补充会话角色字段；`needsWork` 同时覆盖版本升级，启动后重建全部自动会话（v2 起按空闲时间与角色重新切分）。

---

## 6. 采集层规范

### 6.1 目标接口

```
登录：https://www.streetfighter.com/6/buckler/  (CAPCOM ID)
资料：https://www.streetfighter.com/6/buckler/profile/{short_id}
战绩：https://www.streetfighter.com/6/buckler/profile/{short_id}/battlelog/rank?page={n}
```

解析页面内 `__NEXT_DATA__` / Next.js data route JSON，**不做 DOM 文本抓取**。

### 6.2 必取字段

| 字段      | 来源                                 |
| --------- | ------------------------------------ |
| replay_id | `replay_id`                          |
| 我方 MR   | `player*_info.master_rating`         |
| 角色      | `player*_info.playing_character_name`（回退 `character_name`；随机选人时为实际出战角色） |
| 胜负      | `round_results` 中 `0` 计数 ≥ 2 判负 |
| 时间戳    | 对局时间字段                         |
| LP        | 页面提供则取，否则用 MR              |
| 当前 MR   | 资料页 `character_league_infos[*].league_info.master_rating` |
| 当前 LP   | 资料页 `character_league_infos[*].league_info.league_point`  |

### 6.3 运行规则

- 轮询间隔：默认 20s，可在设置中 15–60s 调整。
- 速率限制：单账号串行，令牌桶；429/异常指数退避（上限 5 分钟）。
- 全部字段按 nullable 处理，解析失败单条跳过并记录。
- `buildId` 变更检测：解析失败率超阈值 → 告警「数据源可能改版」。
- 登录失效检测：HTTP 状态 + 内嵌 status 双校验。
- 登录态：`app.getPath('userData')/session.json`（Cookie + 真实 UA/UA-CH + 语言）；浏览器配置在 `userData/chrome-profile`，权限仅当前用户。
- **登录方式**：使用**普通 Chrome 窗口**打开 Buckler，用户手动完成 CAPCOM ID 登录与 Cloudflare 人机验证；验证完成后应用通过 CDP 读取登录态。避免 Playwright 在验证前注入自动化指纹。
- **Chrome 136+ 限制**：默认配置目录会忽略 `--remote-debugging-port` / `--remote-debugging-pipe`，必须使用非默认 `--user-data-dir`；非默认目录使用不同加密密钥，复制日常 profile 也无法恢复登录态。因此应用使用独立 `chrome-profile`。
- **同步方式**：Electron `session.fromPartition('persist:sf6-buckler').fetch()` 使用 Chromium 网络栈静默请求，不打开任何可见窗口；Cookie/UA/UA-CH 与登录时保持一致。

### 6.4 合规

- 仅访问用户本人可访问的公开页面。
- 不绕过鉴权、不伪造请求、不高频抓取。
- 首次使用需用户确认「非官方工具 / 风险提示」。

### 6.5 采集实现说明

- 登录：`loginWithChrome()` 启动普通 Chrome（独立 profile + 动态调试端口），等待用户手动登录；通过 `__NEXT_DATA__` 的 `loginUser.flg`、退出文案与 `/profile/{id}/` 链接识别登录成功，随后通过 `connectOverCDP` 读取 Cookie、UA 与 UA-CH，保存 `session.json` 并关闭 Chrome。
- 采集：`ElectronBucklerSource` 把 `session.json` 的 Cookie 导入 Electron session，使用 `session.fetch` 打开 `battlelog/rank`，解析 `__NEXT_DATA__`；全程无可见窗口。
- 分页：首次同步按页抓取全部可查询场次（读取 `total_page`，遇到空页/重复页停止，上限 200 页），完成后记录 `lastFullScanAt:<shortId>` 与 `backfill:<shortId>`；后续轮询从第 1 页增量抓取，只有在整页都没有新增场次时才停止，并继续多扫描一页作为边界缓冲。启动时及运行中每 1 小时执行一次全量核对，补齐分页边界或延迟上传的遗漏；全量失败时回退增量同步，5 分钟后重试。手动重扫强制全量检查当前账号，返回 `fullScanError`、`oldestFetchedAt`、`newestFetchedAt`；诊断页用右下角浮动提示展示扫描中/成功/无新增/失败状态，最终结果 10 秒后自动关闭，也可手动关闭。Buckler 只公开最近约 100 场（10 页），超出窗口的历史无法重新抓取。批量回填只推送最新一条评分事件，避免 UI 抖动。对局时间取自 `uploaded_at`（Unix 秒）；角色取自 `playing_character_name`，缺失时回退 `character_name`，因此随机选人记录会保存实际出战角色；同步时对已有对局执行 `repairMatchCharacters`，用近期可抓取数据回填历史上的 `Random` 对局及其 battlelog 评分点角色，超出 Buckler 最近约 100 场窗口的旧记录保留 `Random` 并使用 `characters/random.png` 占位图标；昵称取自 `fighter_banner_info.personal_info.fighter_id`，仅在 `display_name` 为空时自动补全；对手名取自 battlelog 的 `player1_info.player.fighter_id` / `player2_info.player.fighter_id`，用于宿敌列表，并在同步时补全已有场次的名字；单个账号抓取失败只发 `sync:warning`，不阻塞其他账号。
- 同步：`SyncService` 每 20s 拉取一次，按 `(short_id, replay_id)` 去重；新对局、评分和当前评分在同一事务内写入 `matches` 与 `rating_points`，提交后广播事件并重建 `sessions`。手动重扫只创建同步服务、不启动全账号轮询；停止同步时等待在途队列结束。
- 当前分数：每轮同步比赛后额外抓取资料页，解析 `character_league_infos` 的 MR/LP，写入 `rating_points(source='snapshot')`；抓取失败只发一次 `当前分数获取失败` 告警，不阻塞对局同步。
- 推送：新对局/评分/会话通过 `RealtimeHub` 广播；同步状态同时写入快照。
- 账号：`auth:login` 异步执行登录并在成功后自动启动同步；`players:add` 可附带昵称，`players:remove` 删除账号及其对局/评分/会话数据，增删后自动重启同步。
- 失败处理：403/401/登录跳转/Cloudflare 挑战页会返回明确错误，提示重新登录；408/425/429/5xx 与网络异常最多重试 3 次并指数退避；连续 3 次 0 对局触发 `sync:warning`。

---

## 7. 实时通信协议

### 7.1 IPC（渲染进程 ↔ 主进程）

| 通道                            | 方向   | 载荷                          |
| ------------------------------- | ------ | ----------------------------- |
| `auth:login`                    | invoke | `{ shortId }`                 |
| `auth:status`                   | invoke | → `{ loggedIn, shortId? }`    |
| `players:list`                  | invoke | → `Player[]`                  |
| `players:add`                   | invoke | `{ cfn, displayName? }`       |
| `players:remove`                | invoke | `shortId`                     |
| `matches:list`                  | invoke | `MatchQuery`                  |
| `matches:page`                  | invoke | `MatchQuery` → `MatchPage`    |
| `ratings:series`                | invoke | `{ shortId, kind, from, to }` |
| `stats:characters`              | invoke | `shortId` → `CharacterStat[]` |
| `stats:seasons`                 | invoke | `shortId` → `SeasonStat[]`    |
| `sessions:history`              | invoke | `shortId, limit?` → `SessionHistoryEntry[]` |
| `stats:matchups`                | invoke | `shortId` → `MatchupStat[]`    |
| `stats:rivals`                  | invoke | `shortId, limit?` → `RivalStat[]` |
| `reports:winRate` / `reports:period` | invoke | `ReportFilter` → 报告 / 周期报告 |
| `reports:buckets` / `reports:characterMatrix` | invoke | `ReportFilter`（+维度）→ 分差/段位分布、角色矩阵 |
| `reports:kline`                 | invoke | `ReportFilter, kind, character, bucket` → `KlineSeries` |
| `opponents:seasons` / `opponents:leagueInfo` | invoke | 对手赛季、段位（10 分钟缓存） |
| `playdata:get`                  | invoke | `shortId, force?` → `PlayerPlayDataResult`（10 分钟缓存） |
| `diagnostics:get`               | invoke | `shortId` → `Diagnostics`     |
| `session:refresh`               | invoke | `shortId` → `SessionSummary`  |
| `settings:get` / `settings:set` | invoke | `{ key, value }`              |
| `export:matchesCsv`             | invoke | `shortId` → `ExportResult`    |
| `export:dataJson`               | invoke | `shortId` → `ExportResult`    |
| `import:dataJson`               | invoke | → `ImportResult`              |
| `export:database`               | invoke | → `ExportResult`              |
| `backup:autoNow`                | invoke | → `ExportResult`              |
| `backup:autoStatus`             | invoke | → `AutoBackupStatus`          |
| `active:get` / `active:set`     | invoke | → `shortId` / `shortId`       |
| `active:changed`                | event  | `shortId`                     |
| `chart:open` / `chart:close`    | send   | —                             |
| `chart:setMode`                 | send   | `mini \| pro`                 |
| `chart:setAlwaysOnTop`          | send   | `boolean`                     |
| `chart:setOpacity`              | send   | `number`                      |

### 7.2 WebSocket 事件（主 → 渲染 / overlay）

```ts
type ServerEvent =
  | { type: 'match:new'; payload: Match }
  | { type: 'rating:update'; payload: RatingPoint }
  | { type: 'session:update'; payload: SessionSummary }
  | {
      type: 'sync:status'
      payload: { state: 'idle' | 'syncing' | 'error'; at: number; message?: string }
    }
  | { type: 'snapshot'; payload: AppSnapshot }
```

连接建立时先推送一次 `snapshot` 做全量对齐，之后增量推送。断线重连 1s/2s/4s/… 上限 30s。

---

## 8. UI 规格

### 8.1 主窗口

- 启动只打开主窗口（标准不透明窗口，约 1080×720），关闭主窗口退出应用
- 顶栏：当前账号选择、同步状态、打开图表弹窗
- 页面顺序：概览、会话历史、目标与趋势、对战记录、对战详情、角色统计、对手分析、赛季报告、报告、Play Data、数据导出/备份、数据同步、设置（最后一项）
- 概览：当前 MR/LP、本会话净上分、胜率、同步状态、最近对局
- 会话历史：按空闲时间与角色会话切分展示开始时间、角色（头像 + 名称 + 固定角色色）、时长、对局、胜负、MR/LP 净分和 MR/LP 范围
- 目标与趋势：按账号保存目标 MR/LP、显示目标进度、近期场均、预计场次、连胜/连败和近 12 周热力图
- 对战记录：按 MR/LP、结果、角色、日期筛选并分页；点击进入对战详情
- 对战详情：双方角色、赛前分数、单场变化、对手分数、时间/赛季/replay_id
- 角色统计：各角色对局数、胜负、胜率、当前 MR/LP、最后对局
- 对手分析：按对手角色汇总 matchup，按对手名/opponent_id 追踪宿敌与最近结果，点击宿敌进入对手详情
- 赛季报告：按 season 或月份汇总对局、胜率、MR/LP 范围
- 报告：时间范围（7/30 天或自定义 ≤30 天）、模式、角色筛选；胜率报告（KPI、连胜连败、最新分数、文字总结）、周期环比与角色净分、分差/段位分布、角色对位矩阵、K 线图（MR/LP、按天/按周/按场次，全部角色时自动使用最近使用角色）
- Play Data：手动按需查询当前账号的游玩时长、角色段位、玩法点数、角色胜率、角色对位胜率与格斗成就，结果缓存 10 分钟；支持等概率随机角色推荐；对手详情页嵌入对手 Play Data（仅数字玩家 ID 可查）
- 数据导出/备份：CSV、完整 JSON、JSON 恢复导入、SQLite 数据库备份
- 数据同步：登录状态、数据量、最近同步/对局、状态历史；当前账号手动重扫与浮动结果提示
- 设置：账号增删、登录、同步间隔、自动备份、图表默认模式/置顶/透明度、OBS 地址

### 8.2 图表弹窗

- 与主窗口独立，按需打开；关闭图表窗口仅隐藏，不影响主窗口
- Mini：当前 LP/MR、本会话累计 ±、胜负、胜率；MR/LP 手动切换并记忆在 `settings.miniKind`；刷新按钮重置手动会话
- Pro：顶部大字本次会话净上分，ECharts 图表仅展示**最近 20 场比赛**；支持 MR/LP 切换、角色过滤、缩放/拖拽
- Pro 视图模式：分数趋势（默认）/ 胜率 / 连胜连败，设置键 `proViewMode`；配色预设：琥珀（默认）/ 海洋 / 霓虹，设置键 `proTheme`
- Pro 横轴为场次，日期标签只在每天首场显示一次；默认选中最近使用的角色；全部角色时每个角色一条折线
- 图表图标位于对应赛后数据点（同角色下一场赛前分数或当前快照），图标显示对手角色与单场 ± 分；胜绿、负红、平黄
- 同步/刷新导致数据更新时保留当前 dataZoom 缩放范围
- 图表窗口不包含账号切换、登录/同步控制、设置或对战列表

### 8.3 OBS

- 方式 A（推荐）：`http://127.0.0.1:{port}/overlay?player={shortId}&mode=mini`
- 方式 B：窗口捕获透明 Electron 窗
- 背景透明度 0–100% 可调

### 8.4 窗口能力

- 主窗口：标准边框、不透明，启动默认打开
- 图表窗口：无边框、透明、可拖拽；Mini 默认置顶，Pro 默认不置顶；位置/尺寸/置顶/透明度可记忆
- 主窗口与图表窗口共享当前账号；主窗口切换账号后图表自动跟随
- 单实例锁；关闭主窗口退出，关闭图表窗口仅隐藏

---

## 9. 开发流程与里程碑

| 阶段           | 目标               | 交付物                                      | 验收标准                                   |
| -------------- | ------------------ | ------------------------------------------- | ------------------------------------------ |
| M0 可行性      | 证明数据可得       | Playwright 登录 + 抓取一页 battlelog 并解析 | 能稳定解析出 ≥1 场对局的 replay_id/MR/胜负 |
| M1 采集存储    | 轮询 + 去重 + 入库 | Collector + Repository + schema             | 重复轮询不产生重复记录；会话正确切分       |
| M2 Mini 面板   | 实时悬浮窗         | 主进程 WS + Mini UI                         | 新对局 30s 内 UI 更新，数字动画正常        |
| M3 Pro 趋势图  | 趋势可视化         | ECharts Pro 面板                            | 图表与 DB 数据一致，过滤/缩放可用          |
| M4 OBS overlay | 直播叠加           | overlay 页 + 透明置顶                       | OBS 浏览器源可透明叠加，无闪烁             |
| M5 多账号+打包 | 可分发             | 多账号 UI + exe + 自动更新                  | 安装包在干净 Win10/11 可运行               |
| M6 加固        | 稳定性             | 限速/告警/恢复                              | 断网、登出、改版模拟均不崩溃               |

### 9.1 每阶段工作流

1. 在 `docs/` 更新对应设计（如需要）
2. 编码 → 本地运行 → 手动验证
3. `npm run lint` + `npm run typecheck` + `npm run build` 通过
4. 提交（分阶段小提交，按需）
5. 更新本文件「进度」章节

### 9.2 脚本约定（package.json）

```jsonc
{
  "scripts": {
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "typecheck": "tsc --noEmit",
    "lint": "eslint . --ext .ts,.tsx",
    "format": "prettier --write .",
    "dist": "electron-vite build && electron-builder --config.electronDist=node_modules/electron/dist",
    "spike:m0": "tsx spike/m0.ts",
    "spike:selftest": "tsx spike/m0.ts --self-test",
    "spike:dbtest": "tsx spike/db-selftest.ts",
    "spike:migtest": "tsx spike/migration-selftest.ts",
    "spike:m1test": "tsx spike/m1-selftest.ts",
    "spike:uitest": "tsx spike/ui-selftest.ts",
    "spike:discoverytest": "tsx spike/discovery-selftest.ts",
    "spike:phase1test": "tsx spike/phase1-selftest.ts",
    "spike:antitilt": "tsx spike/anti-tilt-selftest.ts",
    "spike:reporttest": "tsx spike/report-selftest.ts",
    "spike:playdatatest": "tsx spike/playdata-selftest.ts",
    "spike:netcheck": "electron spike/electron-fetch-check.cjs"
  }
}
```

### 9.3 M0 打样使用说明

```bash
# 1) 解析器 / 数据库 / 同步逻辑自检（无需网络）
npm run spike:selftest
npm run spike:dbtest
npm run spike:migtest
npm run spike:m1test
npm run spike:discoverytest   # 校验模式/回合结果与 Play Data 字段解析（使用脱敏样例）
npm run spike:reporttest      # 校验报告统计纯函数（胜率、周期、分布、角色矩阵、K 线、文字总结）
npm run spike:playdatatest   # 校验 Play Data TTL 缓存、时长/胜率格式化与随机角色抽取
npm run spike:uitest   # 校验主窗口页面、报告/K 线/Play Data、Pro 视图与配色、最近 20 场、账号联动与 overlay

# 2) 环境连通性自检（Electron 网络栈，无窗口）
npm run spike:netcheck

# 3) 登录并抓取真实战绩（首次会打开普通 Chrome 等待手动登录）
npm run spike:m0 -- --short-id <Buckler_ID> --channel chrome

# 4) 抓取并导出原始数据，便于排查页面结构
npm run spike:m0 -- --short-id <Buckler_ID> --channel chrome --dump
```

- `--channel chrome|msedge`：使用系统中的普通浏览器；默认 `chrome`。
- 登录：`spike:m0` 会先调用 `loginWithChrome()`，打开独立 `chrome-profile`；完成 CAPCOM ID 登录与人机验证后，保存 `spike/out/session.json` 并关闭 Chrome。
- 抓取：登录后使用 `chromium.launchPersistentContext(profileDir)` 复用同一配置目录；`--headless` 仅在已登录时可用。
- 登录态默认保存于 `spike/out/session.json`，浏览器配置在 `spike/out/chrome-profile`。
- 若解析为 0 场：查看 `spike/out/page.html` 与 `spike/out/candidate-*/payload.json`，据此调整 `electron/collector/parser.ts`。

---

## 10. 编码规范

- TypeScript `strict: true`，禁用 `any`（必要时 `unknown` + 收窄）
- 共享类型集中在 `shared/types.ts`，主/渲染不得重复定义
- IPC/WS 通道名用常量，禁止裸字符串
- 主进程不做 UI 逻辑；渲染进程不直接访问 Node/DB
- 所有外部数据视为不可信，先校验再入库
- 提交信息：`<type>(<scope>): <subject>`（feat/fix/chore/docs）
- 不提交 `session.json`、`chrome-profile/`、`*.db`、密钥、`node_modules`

---

## 11. 风险登记

| 风险                                  | 影响 | 对策                                                                       |
| ------------------------------------- | ---- | -------------------------------------------------------------------------- |
| 违反 Capcom ToS / 封号                | 高   | 低频只读、风险提示、不绕过鉴权                                             |
| CloudFront 反自动化（403）            | 高   | 登录用普通 Chrome + 手动人机验证；同步用 Electron 网络栈；不再伪造 UA/时区 |
| Chrome 136+ 禁止默认 profile 远程调试 | 高   | 使用独立 `chrome-profile`；不读取/复制日常 Chrome 配置                     |
| Buckler 改版 / buildId 变更           | 高   | 解析层隔离、schema 校验、失败告警、快速热修                                |
| 数据更新延迟                          | 中   | 定位准实时、UI 标注时间                                                    |
| 速率限制 / 风控                       | 中   | 令牌桶、串行、指数退避；分页回填页间延迟 600ms                             |
| 全量回填请求过多                      | 中   | 仅首次/缺失标记时回填，上限 200 页；后续只拉第 1 页及必要增量页            |
| 赛季重置 / 数据缺失                   | 中   | 记录 season、增量标记 estimated                                            |
| 多账号并发                            | 低   | 队列隔离 + 全局并发上限                                                    |

---

## 12. 验收标准（v1.0）

- [ ] 首次登录流程可用，登录态可持久化
- [ ] 自己账号与任意 CFN ID 均可追踪
- [ ] 新对局 30s 内反映到 Mini 与 Pro
- [ ] 趋势图数据与 SQLite 一致，无重复
- [ ] OBS 浏览器源可透明叠加
- [ ] 打包后干净 Windows 环境可运行
- [x] `lint` / `typecheck` 无错误

---

## 13. 进度

| 日期       | 阶段           | 说明                                                                                                                                                                                                           |
| ---------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-08 | 文档           | 技术栈与开发流程锁定                                                                                                                                                                                           |
| 2026-11-08 | M0 打样        | 解析器自检通过；Playwright + 系统 Chrome 访问 Buckler 返回 200；登录/抓取/导出脚本就绪。真实战绩解析待使用本人账号执行                                                                                         |
| 2026-11-08 | 工程骨架       | Electron 45 + Vite 8 + React 19 + node:sqlite 骨架可构建、类型检查/lint 通过、应用可启动并建库                                                                                                                 |
| 2026-11-08 | M1 采集存储    | 登录/抓取/同步接入主进程；去重、评分点、会话切分完成；`spike:m1test` 通过；overlay 服务 health/overlay 返回 200；真实登录抓取待账号验证                                                                        |
| 2026-11-08 | M2 Mini 面板   | zustand store + WS 增量更新；MR→LP 自动切换、会话 ±、胜率、数字动画、账号切换、登录/开始/停止                                                                                                                  |
| 2026-11-08 | M3 Pro 趋势图  | ECharts 折线（按场次/缩放/角色过滤）、当前/最高/最低统计、最近对局、轮询间隔与窗口透明度设置                                                                                                                   |
| 2026-11-08 | M4 OBS overlay | `/overlay?player=&mode=&opacity=`，快照+增量渲染、断线 2s 重连、透明卡片                                                                                                                                       |
| 2026-11-08 | M5 多账号+打包 | 多账号仪表盘与切换；`electron-builder --dir` 与 NSIS 均构建成功（`dist/SF6-Scorer-0.1.0-x64.exe`），`win-unpacked` 启动后 `/health` 返回 200                                                                   |
| 2026-11-08 | M6 加固        | 连续 3 次零对局触发 `sync:warning`；限速/退避沿用；`spike:uitest` 校验 Mini/Pro 尺寸切换与 overlay                                                                                                             |
| 2026-11-08 | 登录/采集重构  | 登录改为普通 Chrome（独立 profile + CDP）手动完成人机验证；保存 `session.json`；同步改为 Electron `session.fetch` 静默抓取，无可见 Chrome 窗口；`spike:netcheck` 返回 200；真实账号登录与 battlelog 抓取待验证 |
| 2026-11-08 | 全量场次/图表  | 首次同步分页回填全部可查询场次，后续增量；Pro 横轴按场次，日期标签每天一次；`spike:m1test` 覆盖回填批量事件                                                                                                    |
| 2026-11-08 | 账号标签       | 账号显示昵称/shortId；添加时可选昵称；Pro 标签右上角删除并级联清理；采集自动补全昵称；`spike:uitest` 使用临时 userData 验证增删标签                                                                          |
| 2026-11-08 | 手动会话/图标  | Mini MR/LP 手动切换与刷新；Pro 大字本次会话净上分；32 个角色图标与单场 ± badge；`session_marks` 手动会话基线；`spike:uitest` 覆盖 LP、图标、刷新  |
| 2026-11-09 | 分数系统修正   | 对战记录明确为赛前分数；资料页当前 MR/LP 写入 snapshot；单场增减归属上一场，最新场用当前快照；最新自动/手动会话使用当前分数；图表图标后移至赛后数据点并显示单场 ±；同步刷新保留图表缩放；自测覆盖当前快照、UI badge 与缩放保持 |
| 2026-11-09 | 主窗口/图表拆分 | 启动只开主窗口；图表改为独立 Mini/Pro 弹窗，Pro 固定最近 20 场；主窗口新增概览、对战记录/详情、角色统计、赛季报告、导出/备份、同步诊断、设置；账号在两窗联动；`spike:uitest` 覆盖页面、双窗口、最近 20 场与缩放保持 |
| 2026-11-09 | A 组增强       | 新增会话历史、目标与趋势（目标 MR/LP、连胜、12 周热力图）、对手分析（角色 matchup + 宿敌）；JSON 备份恢复；自动备份（每 6 小时、保留 14 份）；Repository/IPC/UI 自测同步更新 |
| 2026-11-11 | 概览图表/排序  | 概览页新增全量趋势图，横轴为日期，支持 MR/LP、角色、预设/自定义日期筛选与缩放，图表下方新增缩放条；对手分析表头可排序；新增公共图表点构建函数；自动备份默认间隔改为 24 小时；版本升至 0.1.3，自测覆盖图表与排序 |
| 2026-11-12 | 重扫反馈       | 手动重扫仅针对当前账号；诊断页新增浮动提示，展示扫描中/成功/无新增/失败、扫描场次与时间范围，最终结果 10 秒自动关闭并可手动关闭；同步结果新增完整扫描错误与时间范围；补充分页/失败回退/重扫测试及 Buckler 100 场窗口说明 |
| 2026-11-12 | 数据正确性     | 版本升至 0.1.5；`matches` 改为 `(short_id, replay_id)` 复合主键并新增 v1 迁移备份；会话按最后一场角色计算，结束分仅用赛后观测，缺失显示 `—`；对局/评分/当前分数事务化；单账号重扫不再启动全账号轮询，停止同步等待队列；新增迁移/复合主键/事务回滚测试 |
| 2026-11-18 | 对手信息/跳转  | 版本升至 1.0.0；对战详情新增对手信息卡，按赛季/角色汇总本地交手记录并显示交手时对手 MR/LP；按需查询 Buckler 赛季列表与段位（含历史最高），主进程缓存 10 分钟；概览与 Pro 图表对手头像可跳转对应详情；补齐缺失的 `buildCharacterRatingDeltas` |
| 2026-11-18 | 宿敌追踪       | 版本升至 1.1.0；宿敌列表显示对手玩家名与 ID，点击或键盘选择进入对手详情页；从 battlelog `player.fighter_id` 采集对手名并写入 `matches.opponent_name`，同步/导入时补全已有场次；CSV 导出追加对手 ID 与名字；新增迁移、Repository、同步与 UI 自测 |
| 2026-11-18 | 问题修复       | 版本升至 1.1.1；会话事件不再覆盖左下角最近事件；会话历史新增 LP 范围；补齐 `Edmond Honda` 头像映射；UI 自测覆盖会话列、头像映射与会话事件回归 |
| 2026-11-28 | 品牌/对手详情  | 版本升至 1.2.0；界面名称统一为 SF6 RankTrail；对手详情新增「跳转 Buckler」按钮；新增「格斗成就」区块，展示最近 100 场战斗趋势、累计次数与 V对手数据 |
| 2026-11-28 | 检查更新       | 版本升至 1.3.0；新增 GitHub Releases 更新检查，启动后自动检查并在主界面提示；设置页支持手动检查、查看更新说明、下载安装包并校验 SHA-256、启动安装向导；新增版本比较自测 `spike:updatetest` |
| 2026-11-29 | 最近事件范围   | 版本升至 1.3.1；`SessionSummary` 增加会话起止 MR/LP，左下角“最近事件”在新对局时追加当前会话范围（优先 MR，无 MR 时用 LP），会话事件本身仍不覆盖最近事件 |
| 2026-12-20 | 当前账号 Buckler / 随机角色修复 | 版本升至 1.4.0；概览页新增当前账号 Buckler 段位查询卡片（复用赛季/段位接口，支持赛季切换、历史最高、「跳转 Buckler」按钮）；解析器优先读取 `playing_character_name`，同步时回填已有 `Random` 对局及对应 battlelog 评分点角色，新增 `characters/random.png` 占位图标；补充解析与同步回填自测 |
| 2026-12-20 | Buckler 结果排序 | 版本升至 1.5.0；当前账号与对手 Buckler 段位查询结果共用 `BucklerLeagueTable` 可排序表格，支持按角色、MR、LP 升降序排序（默认 MR 降序，空值置后，同值按角色名排序）；新增 `spike:bucklersorttest` 排序逻辑自测 |
| 2026-12-28 | 概览筛选胜率 | 版本升至 1.6.0；概览页分数变化卡片筛选栏下方显示所选时间范围与角色下的胜率、对局数及胜负平场次（平局计入总场次但不计为胜场）；加载中、对局加载失败、日期范围无效或无对局时显示占位 |
| 2026-12-28 | 赛季报告按角色拆分 | 版本升至 1.6.1；赛季报告按「赛季/月份 + 角色」拆分为独立卡片，每张卡片只统计该角色的胜率、对局数与 MR/LP 起止范围，修复多角色分数范围混用问题；顶部当前周期统计汇总该周期全部角色，累计说明区分周期数与角色卡数；新增 `spike:seasontest` 回归测试并更新 UI 自测 |
| 2026-12-28 | 列表与时间窗口修复 | 版本升至 1.6.2；对战记录 LP 模式显示对手 LP；切换账号时重置对战记录筛选；概览页相对时间范围每分钟及收到新事件时重新计算，避免“最近一天/一周/一月”窗口停滞；UI 自测覆盖对手 LP 显示与切换账号筛选重置 |
| 2026-12-31 | 会话角色区分 | 版本升至 1.7.0；会话按空闲时间与角色切换切分，手动会话换角色时重置；会话历史新增角色列（头像 + 名称 + 固定角色色与左侧色条）；数据库版本升至 2 并备份后重建全部会话；自测覆盖角色切换切分与手动会话重置 |
| 2026-12-31 | 空战报误报修复 | 版本升至 1.7.1；拆分 `parseBattleLogPage` 识别 `replay_list` 明确为空数的合法空战报页，抓取结果携带 `legitimateEmpty` 元信息；完整扫描和增量同步对合法空页不再计零对局、不再触发数据源改版警告，缺失 `replay_list` 或非空但解析为 0 时仍按异常处理；自测覆盖合法空页与异常空页 |
| 2027-01-02 | 历史最高段位口径修复 | 版本升至 1.7.2；`历史最高` 模式 LP 继续使用 `leagueinfo(-1, peak:true)`，MR 改为遍历玩家全部赛季调用 `highest/master_rating_info` 逐角色取峰值后合并，丢弃 `leagueinfo(-1)` 返回的当前赛季 MR；逐赛季请求限制 2 并发并间隔节流，容忍个别赛季失败并在结果中提示不完整；主进程沿用 10 分钟缓存，当前账号与对手详情表格标明历史最高 MR/LP 口径并更新解析与合并自测 |
| 2027-01-02 | 阶段 0：数据源确认与解析基线 | 版本升至 1.7.3；新增 `spike/discover-modes.cjs` 只读探测脚本（保存在 `spike/out/`，不提交敏感样本），确认排位/休闲/自定义/战斗大堂/锦标赛路由与 Play Data 字段；新增 `parseBattleLogModeEntries`、`parsePlayData`、`battleModeFromType` 及 `spike:discoverytest` 脱敏解析测试；修复 `spike/ui-selftest.ts` 旧断言（会话行数 1→5、列数 8→9，以及按角色拆分会话后的会话净上分 +35 MR/+100 LP → +20 MR/+50 LP）；确认 Buckler 网页无 Replay 详情/帧数据接口，路线文档更新阶段 0 结论与 Replay 5A/5B 决策 |
| 2027-01-02 | 阶段 1：战绩管理与防连败 | 版本升至 1.8.7（1.8.0–1.8.7 分步提交）：数据库 schema v3 新增 `mode`、`round_results`、`my_rank`、`opp_rank` 列与 `match_favorites`、`match_tags` 表，迁移前备份并兼容旧数据；解析写入模式与回合原始结果；多模式采集（排位始终同步，休闲/自定义按需开启并限流）；仓储与 IPC 支持模式/收藏/标签/对手/分数范围筛选、标签统计与收藏切换；战绩页新增固定筛选栏与表头、双行对局信息、手动同步、右键菜单、收藏视图与标签筛选；详情页展示回合结果、收藏与 Top 5 复盘标签；`electron/anti-tilt.ts` 防连败检测与 `showInactive()` 提醒小窗（阈值/窗口/冷却可配置）；最近 5 个追踪目标快捷选项；设置页复盘标签管理与防连败设置；CSV 追加模式/玩家名/rank/回合/收藏/标签列，JSON 导出导入收藏与标签；新增 `spike:phase1test`、`spike:antitilt` 并扩展 UI 自测 |
| 2027-01-02 | 阶段 2 S1 报告数据层 | 版本升至 1.9.0；新增报告类型与 `shared/report.ts` 纯函数（胜率/连胜连败、周期环比与净分、段位/分差桶、角色矩阵、K 线分桶）；Repository 新增 5 类报告查询与 IPC `reports:*`；新增 `spike:reporttest` 自测 |
| 2027-01-02 | 阶段 2 S2 报告页与基础 UI | 版本升至 1.9.1；新增「报告」导航页与公共筛选栏（7/30 天、自定义≤30 天、模式默认排位、角色），实现周期报告对比与角色净分、胜率报告 KPI/连胜连败/最新分数、加载/错误/空态；UI 自测覆盖筛选、周期与胜率断言 |
| 2027-01-02 | 阶段 2 S3 分差/段位/矩阵/文字总结 | 版本升至 1.9.2；新增 `buildReportSummary` 纯函数（胜率、连胜连败、最新分数文字总结）与自测；胜率报告页新增文字总结卡、分差/段位分布（MR/LP 分差、我方/对手段位）与角色对位矩阵；UI 自测覆盖分布切换、矩阵与总结断言 |
| 2027-01-02 | 阶段 2 S4 K 线图 | 版本升至 1.9.3；新增 `KLineChart`（ECharts 蜡烛图 + 成交量、双网格、缩放保持）与 `KLineSection`（角色必需、全部时自动取最近使用角色并提示，MR/LP 与按天/按周/按场次切换）；报告页 K 线标签接入并补充 UI 自测 |
| 2027-01-02 | 阶段 2 S5 Pro 视图增强与配色 | 版本升至 1.9.4；Pro 窗口新增视图切换（分数趋势/胜率/连胜连败，默认分数趋势）与配色预设（琥珀/海洋/霓虹，默认琥珀），设置持久化 `proViewMode`/`proTheme`；趋势图支持主题配色，新增胜率折线与连胜连败视图；保持最近 20 场约束；补充 UI 自测 |
| 2027-01-02 | 阶段 2 S6 Play Data 全链路 | 版本升至 1.9.5；新增 `electron/ttl-cache.ts`（10 分钟 TTL 缓存）与 `spike:playdatatest`；`ElectronBucklerSource.fetchPlayData` 抓取 `profile/{sid}/play` 并复用 `parsePlayData`；新增 `playdata:get(shortId, force?)` IPC 与 `PlayerPlayDataResult`；新增 `PlayDataContent`/`PlayDataPanel` 与 `PlayDataPage`（手动按需查询、刷新、缓存提示、随机角色推荐等概率）并在对手详情页嵌入；补充 UI 自测 |
| 2027-01-02 | 阶段 2 S7 文档与全量验证 | 版本升至 1.9.6；README 与 DEVELOPMENT 更新报告中心、Pro 视图/配色、Play Data、IPC 与自测脚本说明；更新阶段 2 进度表；执行 typecheck、lint、全部本地 spike 自测、build 与 UI 自测通过 |
| 2027-01-02 | 段位名称规范化 | 版本升至 1.9.7；新增 `shared/rank.ts` 将 Buckler 数字 `league_rank` 映射为官方英文段位名（Rookie 1–Diamond 5、Master，Master 以上按 MR 区分 High Master / Grand Master / Ultimate Master）；报告页段位分布与 Play Data 角色段位改用官方名称，修复未游玩角色占位值 39 被显示为“段位 #39”的问题；更新 report/UI 自测 |
| 2027-01-02 | 历史段位推断修复 | 版本升至 1.9.8；`shared/rank.ts` 新增 `leagueRankFromLp`、`rankBucket`，历史对局缺少 `league_rank` 时按当时 LP 映射段位、`MR > 0` 判定 Master 子段位、占位 39 与 `LP = -1` 归为未定级，只有完全无 LP/MR 的记录保留未知段位；报告页我方/对手段位分布合并新旧桶并按官方名称排列，不修改数据库原始字段；更新 report/UI 自测与文档 |
| 2027-01-02 | 对战详情显示修正 | 版本升至 1.9.9；修复 `MatchDetailPage` 将 `myMr = 0` 误判为 MR 的问题，新增 `ratingKindForMatch` 统一按 `myMr > 0` 选择 MR 否则 LP；新增 `src/lib/roundResults.ts` 将回合代码转为可读回合结果（含特殊终结方式与未知代码兜底），详情页隐藏原始代码并保留悬停提示；补充 phase1/UI 自测与文档 |
| 2027-01-02 | 开发路线确认 | 版本升至 1.9.10；确认阶段 0/1/2 已完成（基线 1.9.9），下一步暂停新功能、修复打磨现有版本；记录后续决策：OCR 默认关闭需手动开启、Replay 5B 暂缓仅保留可配置外部接口、阶段 6 只做站内帧数查询页不做 Bot、界面保持仅中文；同步 `LOCAL_ROADMAP.md`（本地未跟踪） |
| 2027-01-02 | 阶段 3 S1：Pro 布局自定义 | 版本升至 1.10.0；新增 `shared/proLayout.ts`（布局配置解析/校验/预设/排序纯函数）与 `spike:phase3test`；Pro 侧栏模块支持显示/隐藏与上移下移、小/中/大尺寸预设（同步调整密度与窗口尺寸）、布局持久化与重置；新增可选「段位/排名」「最近对手」模块；重构 `ProView` 按配置渲染，默认布局保持原有视图与选择器；新增 `chartApplySizePreset` IPC 与 preload 白名单；补充 UI 自测与文档 |
| 2027-01-02 | 阶段 3 S2：分享战绩图片 | 版本升至 1.10.1；新增 `src/lib/shareCard.ts`（对局/会话分享卡片数据模型纯函数）、`shareCardCanvas.ts`（Canvas 2D 1200×675 卡片渲染与角色头像）、`ShareCardModal` 预览弹窗；新增 `shared/shareImage.ts`（PNG 校验与文件名规范化）与 `share:copyImage`/`share:saveImage` IPC（Electron 45 async Clipboard `ClipboardItem` 复制图片、保存 PNG）；入口覆盖对战详情、战绩右键菜单、Mini/Pro 会话分享按钮；补充纯函数与 UI 剪贴板自测、文档 |
| 2027-01-02 | 阶段 3 S3：系统托盘与开机启动 | 版本升至 1.10.2；新增内联托盘图标与系统托盘菜单（打开主窗口、Mini 图表、Pro 图表、退出）；新增 `shared/systemSettings.ts`（布尔设置解析、启动隐藏/关闭隐藏/托盘保活/自启动参数纯函数）；关闭到托盘默认关闭，开启后关闭主窗口仅隐藏并保持同步，托盘菜单退出可正常结束；开机自启使用 `app.setLoginItemSettings` 并可启动时隐藏到托盘，隐藏启动依赖托盘可用；设置页新增“系统集成”卡片；补充纯函数与 UI 设置自测、文档 |
| 2027-01-02 | 阶段 3 S4：游戏进程联动 | 版本升至 1.10.3；新增 `electron/game-process.ts`（tasklist CSV 输出解析、可注入检测器与周期监控类）；`shared/systemSettings.ts` 新增游戏联动设置解析与启动/退出状态转移纯函数；设置项包括检测开关（默认关闭）、游戏启动自动显示图表、退出自动隐藏、退出后保持悬浮窗可见（覆盖隐藏）；自动显示使用 `createChartWindow({ showInactive })` 避免抢占游戏焦点，图表隐藏时保留窗口与位置数据；设置页新增“游戏联动”卡片；补充进程解析/监控 mock/状态转移与 UI 设置自测、文档 |
| 2027-01-02 | 阶段 3 S5：应用代理与网络测试 | 版本升至 1.10.4；新增 `shared/proxySettings.ts`（代理模式、URL 校验规范化、Electron 会话代理选项与配置比较纯函数）与 `electron/network.ts`（对 `persist:sf6-buckler` 与 `defaultSession` 应用 `setProxy`，通过 Buckler 会话测试连通性与延迟，8 秒超时）；新增 `network:status`、`network:test` 与 `app:relaunch` IPC；设置页新增“网络与代理”卡片，支持跟随系统/直连/自定义 HTTP/SOCKS 代理、保存后“立即重启/下次启动生效”提示、当前生效配置与 Buckler 连接测试结果；明确外部 Chrome 登录窗口与软件更新下载不受应用代理影响；补充纯函数与 UI 自测、文档 |
| 2027-01-02 | 阶段 3 S6：显示体验与空闲内存优化 | 版本升至 1.10.5；新增 `shared/displaySettings.ts`（独立设置窗口模式、界面缩放 80%–150% 限制/步进/持久化、DPI 百分比、工作区居中与窗口边界适配纯函数）与 `electron/idle-memory.ts`（可注入空闲检测/冷却/优化回调的周期调度类）；主进程新增独立设置窗口入口 `settings.html`/`SettingsWindowApp`、`settings:open`/`settings:close` IPC 与位置尺寸持久化，默认仍嵌入主窗口，导航进入“设置”时按配置打开独立窗口；主窗口/图表/设置窗口统一接入 Ctrl+滚轮缩放（阻止默认并同步所有窗口，`display:*` IPC 与 `ui:zoom` 广播）、Windows 高 DPI 启动参数与 `display-metrics-changed` 工作区重适配；空闲 5 分钟后清理对手段位/Play Data 缓存、30 分钟冷却并广播 `system:memoryOptimized`，设置页新增“独立窗口/缩放/DPI”和“空闲内存优化/立即优化”卡片，支持 `SF6_SCORER_DISABLE_IDLE_MEMORY=1` 测试开关；补充 `spike:phase3test` 与 UI 跨窗口缩放/设置窗口开关/内存优化自测、文档 |
| 2027-01-02 | Pro 左侧信息栏滚动修复 | 版本升至 1.10.6；修复 Pro 图表左侧信息栏在启用额外模块或窗口较矮时内容被外层 `overflow: hidden` 裁切且无法滚动的问题：为 `.pro-chart .chart-sidebar` 增加垂直自动滚动、隐藏横向溢出并限制滚动链，子模块禁止 Flex 压缩，底部状态与“刷新/分享/布局”按钮可随内容滚入视野；UI 自测覆盖小尺寸窗口下普通滚轮滚动与底部按钮可见性 |

---

## 14. 待决事项

- [ ] 是否需要开机自启 / 托盘常驻
- [x] 是否接入自动更新服务器（GitHub Releases 或自建）
- [ ] 语言：仅中文，还是中英双语
- [ ] 是否需要分享图 / 赛季长图
