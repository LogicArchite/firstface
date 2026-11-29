# SQL Server 排障记录（2026-11-12）

> 用途：下次继续排查时直接看这份，不用重来。

## 一、当前状态（收工时的状态）

| 项目 | 状态 |
|---|---|
| 作业提交网站 | ✅ 正常，跑在 SQLite 上（`/api/health` → `driver=sqlite`） |
| 数据 | ✅ `storage\dev.sqlite`（18 表 / 91 行，另有快照与导出文件） |
| SQL Server 2019（默认实例 MSSQLSERVER） | ❌ 无法启动，且缺安装介质无法修复 |
| SQL Server 2025 Express（实例 SQLEXPRESS） | ❌ 全新安装也无法启动，同样错误 |
| SQL Browser | ✅ 已设为自动并运行中（排查时开启，可保留） |

## 二、现象（两个实例一模一样）

```
Error: 17182, Severity: 16, State: 1.
TDSSNIClient initialization failed with error 0x2, status code 0x1.
Reason: Initialization failed with an infrastructure error. The system cannot find the file specified.
Error: 17826 Could not start the network library ...
Error: 17120 SQL Server could not spawn FRunCommunicationsManager thread.
```

系统事件：

```
7024  SQL Server (xxx) 服务由于下列服务特定错误而终止: The system cannot find the file specified.
net start 结果: 发生服务特定错误: 2
```

错误发生在：证书加载成功 → 监听端口成功 → 命名管道就绪 → **在 DAC（1434）监听之前** 失败。

## 三、已查明并已修复的问题

1. **`Lsa\Security Packages` 被清空**（原值为空）
   - 已恢复为：`kerberos, msv1_0, schannel, wdigest, tspkg, pku2u, cloudap`
   - 修复后系统 TLS 恢复正常（HTTPS 请求 200）
2. **`SecurityProviders` 缺 `schannel.dll`**
   - 已恢复为：`msapsspc.dll, schannel.dll, digest.dll, msnsspc.dll`
3. **SQL Server 2019 的 Binn 目录缺组件**（`sni.dll`、`SniSsl.dll` 等）
   - 该实例无法修复：`setup.exe /ACTION=REPAIR` 报 `InstallMediaPath` 为空（介质已不在本机）

## 四、已排除的原因

- ❌ 证书问题（`Certificate` 值为空 = 使用自签名，正常）
- ❌ TCP 端口/防火墙（本机 127.0.0.1，且日志显示端口监听成功）
- ❌ SQL Browser / DAC 依赖（启用 SQL Browser 后仍失败）
- ❌ 产品密钥/授权（装的是 Developer 版，天生免密钥；2025 Express 免费）
- ❌ 系统安全 DLL 缺失（security/secur32/sspicli/schannel/crypt32/ncrypt/bcrypt 等全部存在）
- ❌ 磁盘空间（C 盘 200GB+，D 盘 61GB）

## 五、下次继续的候选方向（按推荐顺序）

1. **系统组件修复**（最可能有效，20–40 分钟 + 重启）
   ```powershell
   sfc /scannow
   DISM /Online /Cleanup-Image /RestoreHealth
   ```
2. **重置 Winsock 目录**（若怀疑网络协议栈被清理工具破坏）
   ```powershell
   netsh winsock reset
   netsh int ip reset
   ```
   然后重启，再试启动 SQLEXPRESS。
3. **在另一台电脑上装 SQL Server**，把本机数据迁过去（`scripts\migrate-sqlite-to-mssql.mjs` 现成）。
4. **放弃 SQL Server，继续用 SQLite**：功能完全够课程作业，且已有查看器
   （`查看数据库.bat`）与备份机制（`scripts\db-snapshot.mjs`、`scripts\db-export.mjs`）。

## 六、恢复 SQL Server 之后要做的（半小时内可完成）

1. 确认实例服务 Running 且端口监听（2025 实例规划用 **14330**）
2. 管理员运行配置：
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\post-install-sqlserver.ps1 -Instance SQLEXPRESS
   ```
   它会：开 TCP 静态端口 → 开混合验证 → 建库 `renzihao` → 建登录 `hw_app` → 建 18 张表 → 改 `.env` → 重启网站 → 打印 `driver=mssql`
3. 迁移现有数据：
   ```powershell
   schtasks /end /tn HomeworkSubmitSystem
   node scripts\migrate-sqlite-to-mssql.mjs --force
   schtasks /run /tn HomeworkSubmitSystem
   ```
4. 回归测试：`node scripts\smoke.mjs`

## 七、重要提醒

这台机器上有**东西在删除系统组件**（`schannel.dll` 被移出安全提供程序、LSA 安全包列表被清空、SQL Server Binn 里的 DLL 被删）。极可能是某个"系统优化/精简/加速"工具或安全软件。

**在找到并停用那个工具之前，即使重装 SQL Server 也可能再次被破坏。**

## 八、证据文件

| 文件 | 内容 |
|---|---|
| `scripts\diagnostics\ERRORLOG.txt` | 2019 实例 ERRORLOG 副本 |
| `scripts\start-sqlserver.log` | 2019 启动诊断 |
| `scripts\diagnose-sql-startup.log` | 深入诊断（证书存储、权限、协议） |
| `scripts\diagnose-sqlexpress.log` | 2025 实例诊断 + ERRORLOG |
| `scripts\repair-2025.log` | 修复尝试记录（MEDIAPATH 报错） |
| `scripts\test-browser-dac.log` | SQL Browser / DAC 实验 |
| `scripts\probe-binn.log` | Binn 组件检查 |
| `scripts\fix-lsa-packages.log` | LSA 安全包修复记录 |

---

## 九、最终决定（2026-11-26）

**不再折腾 SQL Server，系统使用 SQLite 正式运行。**

- 网站：正常（`/api/health` → `driver=sqlite`）
- 数据：18 张表 / 128 行，位于 `storage\dev.sqlite`
- 两个 SQL Server 实例（MSSQLSERVER 2019 / SQLEXPRESS 2025）保持 Stopped，未做进一步处理
- 已尝试：修复 TLS（LSA 安全包、SecurityProviders）→ 修复组件（SFC 完成、DISM 在 63.4% 手动中断）→ 仅命名管道启动 → 全部无效
- 结论：这台机器的 SQL Server 网络库初始化被系统级损坏阻断，重装无效；如将来确实需要 SSMS，建议换机器或在 WSL2 中运行 Linux 版 SQL Server

日常使用：
- 看数据：双击 `查看数据库.bat`（选 2 看快照最安全）
- 备份：复制 `storage` 整个文件夹，或 `node scripts\db-export.mjs`
- 启动网站：`启动系统.bat`（或开机自启）
