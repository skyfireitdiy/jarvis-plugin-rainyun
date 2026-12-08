# rainyun — 雨云助手

雨云（RainYun）云服务器（RCS）管理插件——查看云服务器列表与详情，执行启动 / 关闭 / 重启，查询历史监控与机器登录密码。

> Jarvis 外部插件：从插件市场按需安装，可独立升级/卸载。

## 功能

- **云服务器列表 / 详情**：浏览雨云 RCS 实例（ID、状态、配置、IP、系统、到期时间等）
- **启停控制**：一键启动 / 关闭 / 重启实例（写操作前需确认目标实例 ID）
- **监控查询**：查看实例历史监控（默认最近 1 小时，最长 30 天）
- **机器密码**：查看实例登录密码（需相应 API 权限）
- **前端侧边栏**：编辑器活动栏 → 雨云图标，直接浏览实例、执行操作、查看监控与密码
- **CLI 脚本**：`plugin/rainyun_cli.py` 提供 list/show/start/stop/reboot/monitor/password 子命令

## 安装

### 从插件市场安装（推荐）

在 Jarvis 插件管理面板的「市场」页签搜索 `rainyun`，一键安装。

### 命令行安装

```bash
# 从源码仓库安装
jarvis --install-plugin https://github.com/skyfireitdiy/jarvis-plugin-rainyun
# 或从本地目录安装
jarvis --install-plugin /path/to/jarvis-plugin-rainyun
```

安装后重启 Jarvis 使插件注册生效：

```bash
jarvis --list-plugins   # 确认 rainyun 插件已注册
```

## 配置 API Key

雨云 API key 从环境变量 `RAINYUN_API_KEY` 读取（gateway 进程环境）：

```bash
export RAINYUN_API_KEY="<你的雨云 API Key>"
```

API key 在雨云控制台「用户 / API 密钥」处创建，需具备 `rcs:read`（读）、
`rcs:control`（启停）、`rcs:monitor:read`（监控）、`rcs:credentials:read`（密码）
等相应权限。

## CLI 用法

```bash
python plugin/rainyun_cli.py list                    # 列出云服务器（表格）
python plugin/rainyun_cli.py list --json             # 列表（JSON）
python plugin/rainyun_cli.py list --rgpu             # 列出 GPU 云服务器
python plugin/rainyun_cli.py show <id>               # 实例详情
python plugin/rainyun_cli.py start <id>              # 启动
python plugin/rainyun_cli.py stop <id>               # 关闭
python plugin/rainyun_cli.py reboot <id>             # 重启
python plugin/rainyun_cli.py monitor <id> --minutes 60   # 最近 60 分钟监控
python plugin/rainyun_cli.py password <id>           # 查看机器登录密码
```

## 目录结构

```
config.yaml              # 插件清单（id/name/version/rules/frontend/capabilities）
rules/rainyun.md         # Agent 使用规则
plugin/api.py            # 插件私有功能层（前端 function-call 白名单）
plugin/rainyun_client.py # 雨云 API 客户端（标准库 urllib，零第三方依赖）
plugin/rainyun_cli.py    # CLI 脚本
frontend/sidebar_view.js # 前端侧边栏视图
frontend/icon.svg        # 图标
```

## 安全说明

- API key 仅由 gateway 进程从环境变量读取，前端不接触 key。
- 写操作（启动 / 关闭 / 重启）在前端有二次确认，Agent 规则要求先确认实例 ID。
- 插件不会把 `RAINYUN_API_KEY` 的值打印到对话或日志。

## 许可

MIT
