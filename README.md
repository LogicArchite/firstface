# 作业提交系统

一套面向课程作业「收集 → 提交 → 查阅 → 批改 → 展示」全流程的网站系统，支持管理员 / 老师 / 学生三种角色，以及微信扫码 H5 提交。

- 界面：黑白灰极简风格（React + Tailwind），无花哨配色
- 后端：Node.js + Express，所有权限在接口层二次校验
- 数据库：SQL Server（首选）／ SQLite（零配置回退），同一套业务代码
- 大文件：分片上传 + 断点续传 + 秒传（SHA-256）+ 文件头魔数校验

## 一、快速启动

```bash
# 1) 安装依赖（首次）
npm install

# 2) 构建前端（首次必须执行，仓库不包含 web/dist）
npm run build

# 3) 启动（构建好的前端由后端一起托管）
npm start
```

> Windows 用户也可以直接双击 `启动系统.bat`：它会自动检查并补上 `npm install` 与 `npm run build`，
> 等服务起来后再打开浏览器。

打开 http://localhost:4000 即可。首次启动会自动建表并写入演示数据。

开发模式（前端热更新，需另开一个终端）：

```bash
npm run dev        # 同时启动 API(4000) 与 Vite(5173)，访问 http://localhost:5173
```

### 演示账号

| 角色 | 账号 | 密码 |
|---|---|---|
| 管理员 | `admin@hw.local` | `Admin@123456` |
| 老师 | `zhang@hw.local`（张启明） | `Teacher@123` |
| 老师 | `li@hw.local`（李慧） | `Teacher@123` |
| 学生 | `stu2023001@hw.local`（王小明，学号 2023001） | `Student@123` |
| 学生 | `stu2023002@hw.local` … `stu2023008@hw.local` | `Student@123` |

演示数据里还包含 2 门课程、3 个班级、3 个任务和若干条提交（已提交 / 已阅 / 已打回 / 已批改 / 优秀展示），登录后即可看到完整状态。

## 二、数据库

`.env` 中的 `DB_CLIENT` 控制数据库：

| 取值 | 行为 |
|---|---|
| `auto`（默认） | 优先连本机 SQL Server；连不上自动回退 SQLite，并在启动日志里说明原因 |
| `mssql` | 只用 SQL Server，连不上直接报错退出 |
| `sqlite` | 只用本地文件数据库（`storage/dev.sqlite`） |

库名由 `.env` 的 `DB_NAME` 决定（示例值 `homework_system`，可自行修改）。

### 首次建表与账号

- **建表**：`powershell -ExecutionPolicy Bypass -File scripts\apply-schema.ps1 -Database <库名>`
  （幂等，可重复执行）
- **应用账号**：同一个脚本用 `-LoginPass` 创建 / 更新 SQL 登录 `hw_app`，并授予该库的 `db_owner`。
  **这个密码必须与 `.env` 里的 `DB_PASSWORD` 一致**，否则应用连不上。
- **实例要求**：Node 的 `mssql` 驱动只支持 **TCP + SQL 账号**，所以实例必须
  ① 启用 TCP/IP 并监听 1433；② 身份验证模式为「SQL Server 和 Windows 身份验证」。
  这两项由 `scripts\setup-sqlserver.bat` 自动完成（需管理员权限，期间会重启服务）。

### 切到本机 SQL Server（一次配置）

**右键 `scripts\setup-sqlserver.bat` → 以管理员身份运行**（脚本自身不再需要传参，默认操作 `renzihao`）。

脚本会：
1. 开启 TCP/IP 与 1433 端口
2. 打开「SQL Server 和 Windows 身份验证模式」
3. 重启 SQL Server 服务（期间短暂不可用）
4. 确保目标库中有应用登录 `hw_app`（密码与 `.env` 的 `DB_PASSWORD` 一致）
5. 用该 SQL 账号自测连接，日志写到 `scripts/setup-sqlserver.log`

完成后重启应用（双击 `启动系统.bat` 或 `npm start`），启动日志显示
`数据库 mssql → 127.0.0.1:1433/renzihao` 即成功；首次连接会自动写入演示数据。

> 如果想换成别的库名，改 `.env` 的 `DB_NAME`，再执行一次
> `powershell -ExecutionPolicy Bypass -File scripts\apply-schema.ps1 -Database 库名`。

> SQL Server 结构见 `server/src/db/schema.mssql.sql`，SQLite 结构见 `schema.sqlite.sql`，两者字段一致；建表语句幂等，可重复执行。

## 三、功能清单

### 登录与账户
- 首屏左右分栏选择身份（老师 / 学生），管理员独立入口
- **角色与账号类型强校验**：学生账号从老师入口登录会被明确拒绝
- 邮箱或手机号登录 + SVG 图形验证码（一次性、10 分钟有效）
- 连续输错 5 次锁定 15 分钟；同 IP 登录频率限制
- 自助注册（老师/学生，学生需学号）→ 待审核 → 管理员通过后方可登录
- 登录日志：账号、角色、IP、设备、成败、失败原因，可筛选、可导出 CSV
- 预留 `wechat_openid` 字段，后续接微信只新增一种登录凭据

### 学生端
- 课程卡片：课程名、编号、老师（头像）、进行中任务数、待交数量
- 右键老师头像 → 私信老师（同时提供「私信」按钮，兼顾触屏）
- 任务详情：说明、允许类型、大小上限、截止时间倒计时、备注是否必填
- 上传：多文件、进度条、分片续传；备注
- 状态机：未提交 → 已提交 →（老师查阅）已阅 →（打回）已打回 →（批改）已批改 / 优秀展示
- 截止前可更新重交，**每次生成新版本 v1/v2…**，历史版本可查
- 被打回自动解锁、必须重交；已阅 / 已批改 / 逾期（且不允许补交）锁定
- 只能看到自己的提交，接口层校验
- 我的提交：全部历史 + 版本记录
- 私信：会话列表 + 消息流，可附截图，8 秒轮询刷新

### 教师端
- 概览：课程数、进行中任务、待批阅、累计提交、近 14 天提交量、状态分布
- 发起收集：课程 / 班级（可全课程）、名称、说明、允许类型（文件/图片/视频）、单文件上限、截止时间、备注必填、允许逾期补交
- **二维码收集**：任务 ID + 一次性令牌 + 有效期，可选 10 分钟 / 2 小时 / 1 天 / 7 天，可限制单码提交上限（防外传）；支持全屏投屏；可作废旧码、重新生成
- 进度：「已收 2 / 应交 8」「6 人未交」，未交名单逐人列出
- 查阅：点开提交即标记「已阅」；已阅 ≠ 已批改
- 批改面板：在线预览图片、下载文件、写批改意见 / 分数；打回（必填原因）、完成批改、设为优秀 / 撤销展示
- 批量打包下载：zip 内按「学号-姓名-v版本」重命名，并附 `作业汇总.csv`
- 状态与操作全程写审计日志

### 管理员端
- 数据看板：用户 / 课程 / 任务 / 提交、按时率、每日提交量、每日新增用户、状态分布、最近登录
- 用户管理：按角色 / 状态 / 关键词筛选，审核通过 / 驳回（附原因）、新建账号、编辑资料、重置密码、停用 / 启用、解绑微信、删除
- 课程管理：建课、编辑、归档；分配 / 移除老师；建班级；学生加入、转班、移出课程
- 日志审计：登录日志（筛选 + CSV 导出）、关键操作日志（批改、打回、展示、审核、课程变更）

### 扫码 H5（核心）
- 微信扫码 → `/h5/submit/:token` 移动端页面，无需 PC 登录态
- 身份确认：学号 + 姓名与应交名单比对（未接微信 OAuth 的降级方案），通过后签发短期票据
- 上传文件 / 图片 / 视频（分片、断点续传、进度），备注，提交
- 重复提交转版本更新，不产生重复记录；实时成功 / 失败反馈
- 二维码安全：有效期、可作废、单码提交上限、白名单（仅本班学生）、服务端判定截止时间

## 四、关键实现说明

| 主题 | 做法 |
|---|---|
| 绝不信前端时间 | 截止时间、逾期标记全部由服务端判定 |
| 一人一任务一份 | `submissions` 上 `(task_id, student_id)` 唯一约束，重交只加版本 |
| 文件可靠性 | 前端类型/大小提示 + 服务端魔数校验（防改后缀）+ SHA-256 校验和比对 + 秒传 |
| 视频上传 | 2MB 分片、3 并发、断点续传（按已上传分片续传） |
| 原件留档 | 内容寻址存储（`storage/files/<sha256>.<ext>`），学生更新走版本不覆盖 |
| 权限 | `middleware/auth.js` + 各路由 `requireRole`，教师 / 学生接口都校验课程或班级归属 |
| 私信边界 | 学生只能与任课老师会话，老师只能与本课程学生会话 |
| 密码 | bcrypt 哈希，登录失败计数 + 锁定 |
| 数据库无关 | 业务 SQL 只用 `?` 占位与通用语法；MySQL 风格的 `LIMIT` 一律不用，避免方言差异 |

## 五、让别人的电脑 / 手机访问

### 场景 A：同一局域网（答辩、交作业演示最常用，推荐）

1. 本机先启动系统（双击 `启动系统.bat`），**黑窗口不要关**，关掉服务就没了。
2. 第一次需要放行防火墙：**右键 `开放局域网访问.bat` → 以管理员身份运行**。
   它会创建一条 TCP 4000 入站允许规则，并打印本机可用的访问地址。
3. 对方电脑用浏览器打开 `http://<本机IP>:4000`（例如 `http://10.202.14.59:4000`）。
4. 手机扫码：手机必须连**同一个 WiFi**；二维码地址取的是本机局域网 IP，
   如果二维码里是 `127.0.0.1` 或别的地址，改 `.env` 的 `PUBLIC_URL` 后重启系统。
5. 学校 / 公司网络常见坑：无线 AP 隔离（设备之间互相访问被禁）、需要网页认证、IP 会变。
   换网络后重启系统会自动重新探测 IP；也可以在 `.env` 里把 `PUBLIC_URL` 固定下来。

### 场景 B：不在同一网络（公网访问）

- **内网穿透（最快）**：cloudflared / frp / cpolar / natapp 任选一个，把本机 4000 映射出去，
  得到形如 `https://xxx.example.com` 的地址；改 `.env`：
  `PUBLIC_URL=https://xxx.example.com`，重启系统，二维码就会指向这个域名。
- **有云服务器**：把打包产物传上去，装 Node.js 18+，用 pm2 或 systemd 守护，
  Nginx 反向代理 + HTTPS 证书，`PUBLIC_URL=https://你的域名`。
- **Windows Server + IIS**：IIS 当反向代理（装 ARR + URL Rewrite），请求转到
  `127.0.0.1:4000`；配置样例与步骤见 `deploy/iis/`（`web.config` + `部署说明.md`）。
  注意 FTP 只能传文件，不能承载系统。
- ⚠️ 公开到公网前务必：换掉 `.env` 里的 `JWT_SECRET`、改管理员密码、
  删掉 / 停用演示账号，敏感数据不要裸奔在 HTTP 上。

### 场景 C：整份拷到别人电脑上跑

双击 `打包给别人.bat`，按提示选：

| 选项 | 大小 | 对方需要什么 |
|---|---|---|
| 1 免安装完整包 | 约 250MB | 解压双击即可（已带 Node 运行时和依赖） |
| 2 带依赖包 | 约 160MB | 先装 Node.js 18+，解压双击 |
| 3 精简包 | 约 1MB | 装 Node.js 18+，再 `npm install` |

产物在 `dist-package\作业提交系统-<时间>.zip`。包里会自动生成新的 `.env`
（随机 `JWT_SECRET`），并且默认用 SQLite —— 因为对方电脑上没有你的 SQL Server，
首次启动会自动建库并写入演示数据，开箱即用。

### 数据带走 / 迁移

- **SQLite**：复制整个 `storage\` 目录（`dev.sqlite` + `files\` 上传文件）。
- **SQL Server**：在 SSMS 里对 `renzihao` 做「任务 → 备份」，到目标机器还原；
  再执行 `scripts\apply-schema.ps1 -Database renzihao` 之外的步骤不需要，表结构随备份一起走。

### 常见问题

| 现象 | 原因 / 处理 |
|---|---|
| 别人打不开，本机正常 | 防火墙没放行 → 跑 `开放局域网访问.bat`；或对方不在同一网段 |
| 手机能开页面但提交失败 | 二维码地址（`PUBLIC_URL`）与实际访问地址不一致，或手机切到了移动数据 |
| 二维码扫出来是 127.0.0.1 | 自动探测失败，手动在 `.env` 设置 `PUBLIC_URL=http://本机IP:4000` |
| 端口被占用 | 改 `.env` 的 `PORT`，并用 `开放局域网访问.bat` 换端口（或改脚本里的 `-Port`） |
| 关机重启后打不开 | 系统没有做成开机自启，需要重新双击 `启动系统.bat` |

> 这是一套面向课程作业的部署方式（单机 + 局域网）。若要当正式生产环境用，
> 建议：独立数据库账号、HTTPS、定期备份 `storage` 与数据库、限制上传目录可执行权限。

## 六、目录结构

```
homework-system/
├─ server/                     # 后端
│  └─ src/
│     ├─ index.js              # 入口（静态托管 + 路由挂载 + 错误处理）
│     ├─ config.js             # 环境配置、局域网地址探测、上传限制
│     ├─ db/                   # 双驱动数据库层（mssql / sqlite）+ 两套建表脚本
│     ├─ middleware/auth.js    # JWT 登录态、角色校验、IP / UA
│     ├─ services/             # 认证、验证码、权限、提交、存储、日志、通知
│     └─ routes/               # auth / admin / teacher / student / uploads / files / h5 / messages / notifications
├─ web/                        # 前端（Vite + React + Tailwind）
│  └─ src/
│     ├─ components/           # 黑白灰设计系统、布局、图表、上传器、二维码弹窗、聊天
│     ├─ lib/                  # api 客户端（含分片上传）、登录态
│     └─ pages/                # 登录/注册、管理员、老师、学生、H5
├─ scripts/
│  ├─ setup-sqlserver.bat/.ps1 # 一键配置本机 SQL Server（需管理员）
│  ├─ smoke.mjs                # 接口自测（62 项，覆盖全流程）
│  ├─ shot.mjs / flow.mjs      # 页面截图与交互验证（CDP）
│  └─ login-flow.mjs           # 真实登录流程验证（含验证码识别）
├─ storage/                    # 上传文件与 SQLite（运行时生成）
└─ .env                        # 环境配置
```

## 七、常用命令

```bash
npm start          # 生产模式：构建产物 + API 一起跑在 4000
npm run dev        # 开发模式：API 4000 + Vite 5173
npm run build      # 重新构建前端到 web/dist
npm run db:init    # 只建表
npm run seed       # 写入演示数据（已有数据会跳过，加 --force 重建）
node scripts/smoke.mjs   # 接口自测（需服务已启动）
```

## 八、注意事项与后续可扩展

- 微信扫码登录：换 `login` 的凭据类型即可，数据表已预留 `wechat_openid`；H5 身份确认可替换为微信静默授权取 OpenID 自动绑定。
- 微信内 H5 上传：目前用学号 + 姓名校验；接入 OAuth 后仅替换 `routes/h5.js` 的 `verify` 逻辑。
- 视频转码 / 封面：当前保留原文件，未做异步转码（文档中标注为后期）。
- 通知：站内通知已实现；邮件 / 微信模板消息可在 `services/logs.js#notify` 处扩展。
- 上传目录默认在 `storage/`，备份时连同数据库一起备份即可。
- 生产部署建议：反代到 443、`PUBLIC_URL` 设为正式域名（二维码要用这个地址）、`JWT_SECRET` 换随机值。


---

## 九、开源说明

本项目以 **MIT** 许可证开源，详见 [LICENSE](LICENSE)。

### 仓库里没有的东西（也请不要提交）

`.gitignore` 已排除以下内容，它们要么是密钥，要么是真实数据，要么体积过大：

| 路径 | 原因 |
|---|---|
| `.env` | 数据库密码、`JWT_SECRET` |
| `storage/`、`数据库导出/`、`*.sqlite` | 真实提交记录与学生上传的作业 |
| `.edge-profile/` | 浏览器配置，含 Cookie / 登录态 |
| `tools/` | cloudflared、Procmon、DB Browser 等第三方二进制（约 124 MB） |
| `node_modules/`、`web/dist/`、`dist-package/` | 依赖与构建 / 打包产物 |

> 千万不要用 `git add -f` 强行加入这些路径。一旦提交过，即使后来删除，历史记录里仍然能翻出来。

### 用演示数据起步

```bash
cp .env.example .env        # Windows: copy .env.example .env
npm install
npm run build               # 构建前端
npm start                   # http://localhost:4000
```

首次启动会自动建表并写入演示数据（账号见上文「演示账号」）。

### 上公网前务必修改

- `.env` 的 `JWT_SECRET` 换成随机值：
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- 管理员密码、演示账号（`admin@hw.local` / `Student@123` 等）全部删改
- SQL 账号改用独立强密码，不要沿用示例值
- 走 HTTPS，`storage/` 目录禁止脚本执行

### 欢迎贡献

Issue、PR 都欢迎。提交前建议先启动服务，跑一遍接口自测：

```bash
node scripts/smoke.mjs
```