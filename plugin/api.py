# -*- coding: utf-8 -*-
"""rainyun 插件私有功能层（运行于 gateway，供前端 function-call 代理调用）。

本模块是 ``rainyun_client`` 的薄封装：前端侧边栏经
``POST /api/plugins/{node_id}/function-call`` 调用本模块白名单内的函数，
由 gateway 在本地（master 节点）执行雨云 API 请求。

API key 从环境变量 ``RAINYUN_API_KEY`` 读取（gateway 进程环境）。
每个函数返回 ``{"success": bool, "data": ...}`` 或
``{"success": False, "error": {"code": ..., "message": ...}}``。
"""
import os
import sys

# 确保能 import 同目录的 rainyun_client（gateway 动态加载本文件时 plugin/ 不在 sys.path）
_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)
import rainyun_client as client  # noqa: E402


def list_servers(page: int = 1, per_page: int = 20, is_rgpu: bool = False, **_kwargs):
    """列出云服务器。"""
    return client.list_servers(page=page, per_page=per_page, is_rgpu=is_rgpu)


def get_server(server_id: int = 0, **_kwargs):
    """查询实例详情。"""
    return client.get_server(server_id)


def start_server(server_id: int = 0, **_kwargs):
    """启动实例。"""
    return client.start_server(server_id)


def stop_server(server_id: int = 0, **_kwargs):
    """关闭实例。"""
    return client.stop_server(server_id)


def reboot_server(server_id: int = 0, **_kwargs):
    """重启实例。"""
    return client.reboot_server(server_id)


def get_monitor(server_id: int = 0, start_date=None, end_date=None, **_kwargs):
    """查询历史监控。"""
    return client.get_monitor(server_id, start_date=start_date, end_date=end_date)


def get_password(server_id: int = 0, **_kwargs):
    """查询机器登录密码。"""
    return client.get_password(server_id)


def api_key_status(**_kwargs):
    """返回 API key 是否已配置（不返回 key 本身）。"""
    configured = bool(client.get_api_key())
    return {
        "success": True,
        "data": {
            "configured": configured,
            "env": client.API_KEY_ENV,
        },
    }


# 可被 gateway 前端代理调用的白名单（function-call 端点只允许这些函数）
PUBLIC_FUNCTIONS = [
    "list_servers",
    "get_server",
    "start_server",
    "stop_server",
    "reboot_server",
    "get_monitor",
    "get_password",
    "api_key_status",
]
