---
name: rainyun
description: 当用户需要查看/管理雨云（RainYun）云服务器时触发。凡用户言及「雨云」「rainyun」「云服务器」「RCS」「查我的服务器」「重启/关机/开机某实例」「看服务器监控/密码」时触发。不触发：管理其他云厂商（阿里云/腾讯云/AWS 等）；仅讨论云概念不涉及雨云操作。
license: MIT
---
# 雨云（RainYun）规则

## 规则简介

雨云（RainYun）云服务器（RCS）管理能力，通过插件内 CLI 脚本使用。
API key 从环境变量 `RAINYUN_API_KEY` 读取，无需在命令中传 key。

CLI 脚本位于插件目录的 `plugin/rainyun_cli.py`。下文命令中的
`$RAINYUN_CLI` 指该脚本路径（通常为
`~/.jarvis/plugins/rainyun/plugin/rainyun_cli.py`），执行方式为
`python "$RAINYUN_CLI" <子命令>`。

## 何时使用

- 用户要查看自己的云服务器列表 / 某实例详情；
- 用户要对某实例执行启动 / 关闭 / 重启；
- 用户要查看某实例的历史监控或机器登录密码；
- 用户要操作雨云其它产品线（域名 / SSL 证书 / 游戏云 RGS / 对象存储 ROS /
  虚拟主机 RVH / 裸金属 RBM / 云应用 RCA / 账户资料 / 账单等），
  或要调用任意雨云 API 端点。

## 你必须遵守的原则

- **必须**：先用 `rainyun list` 确认实例 ID 与状态，再执行写操作（start/stop/reboot）。
- **必须**：写操作（启动 / 关闭 / 重启）前与用户确认目标实例 ID，
  避免误操作生产服务器。
- **必须**：命令失败时读取 stderr 的错误信息（如未配置 key、权限不足、
  实例不存在），如实反馈，不要臆测成功。
- **必须**：调用通用 `api` 命令执行写操作（POST/PUT/DELETE/PATCH，如购买、
  支付、释放、删除、过户等）前，先向用户说明将要调用的端点与参数并取得明确同意，
  再追加 `--yes` 执行；**禁止**未经用户确认就加 `--yes`。
- **禁止**：在未确认实例 ID 的情况下批量执行写操作。
- **禁止**：把 `RAINYUN_API_KEY` 的值打印到对话或日志中。

## 命令速查

```bash
python "$RAINYUN_CLI" list                    # 列出云服务器（表格）
python "$RAINYUN_CLI" list --json             # 列表（JSON）
python "$RAINYUN_CLI" list --rgpu             # 列出 GPU 云服务器
python "$RAINYUN_CLI" show <id>               # 实例详情
python "$RAINYUN_CLI" start <id>              # 启动
python "$RAINYUN_CLI" stop <id>               # 关闭
python "$RAINYUN_CLI" reboot <id>             # 重启
python "$RAINYUN_CLI" monitor <id> --minutes 60   # 最近 60 分钟监控
python "$RAINYUN_CLI" password <id>           # 查看机器登录密码
```

## 通用命令（覆盖雨云全部 API 端点）

插件已内置雨云 API 全部 **427 个端点**的元数据（`plugin/endpoints.json`），
可用以下命令枚举与调用：

```bash
python "$RAINYUN_CLI" tags                       # 列出所有产品线标签（tag）
python "$RAINYUN_CLI" endpoints                  # 列出全部端点（method + path + 说明）
python "$RAINYUN_CLI" endpoints --tag domain     # 按产品线过滤，如 domain/rcs/ssl
python "$RAINYUN_CLI" endpoints --method GET     # 按 HTTP 方法过滤
python "$RAINYUN_CLI" api <METHOD> <PATH> [参数]  # 通用调用任意端点
```

`api` 命令参数：

- `--path-param K=V`：填充路径占位符，可重复，如 `--path-param id=123`；
- `--query K=V`：查询参数，可重复；值以 `{` 或 `[` 开头时按 JSON 解析，
  如 `--query 'options={"page":1,"perPage":20}'`；
- `--body '<JSON>'`：JSON 请求体；
- `--yes`：写操作（POST/PUT/DELETE/PATCH）确认执行，缺省则拒绝并返回码 2。

示例：

```bash
# 查询域名列表
python "$RAINYUN_CLI" api GET /product/domain/ --query 'options={"page":1,"perPage":20}'
# 查询账户资料
python "$RAINYUN_CLI" api GET /user/
# 重启某云服务器（写操作，需 --yes 且已获用户同意）
python "$RAINYUN_CLI" api POST /product/rcs/285832/reboot --yes
```

> 提示：`api` 命令会在调用前校验端点是否存在、是否缺少必填参数，并给出
> 对应参数写法（如 `--query options=...`）。若返回「输入参数无效」，
> 通常是对应端点缺少必填参数，先用 `endpoints` 查看该端点的参数要求。
> 完整端点清单也可直接查阅 `plugin/endpoints.json`。

## 环境准备

若命令报「未配置雨云 API key」，提示用户设置环境变量：

```bash
export RAINYUN_API_KEY="<你的雨云 API Key>"
```

API key 在雨云控制台「用户 / API 密钥」处创建，需具备相应权限：
RCS 相关为 `rcs:read`（读）、`rcs:control`（启停）、`rcs:monitor:read`（监控）、
`rcs:credentials:read`（密码）；其它产品线（domain/ssl/rgs/ros/rvh/rbm/rca 等）
需各自的读/写 scope。若某端点返回「该接口未对 API Key 开放」或权限不足，
说明该 key 未授予对应 scope，需在控制台补充授权。
