# -*- coding: utf-8 -*-
"""rainyun 插件私有功能层（运行于 gateway，供前端 function-call 代理调用）。

本模块是 ``rainyun_client`` 的薄封装：前端侧边栏经
``POST /api/plugins/{node_id}/function-call`` 调用本模块白名单内的函数，
由 gateway 在本地（master 节点）执行雨云 API 请求。

覆盖雨云 API 全部端点：
- 通用入口 ``call_api``：可调用任意端点（method/path/path_params/query/body）；
- 元数据 ``list_endpoints`` / ``list_tags``：枚举全部端点与产品线；
- 各产品线常用只读函数：domain/ssl/rcs/rgs/ros/rvh/rbm/rca/user/product 汇总。

API key 从环境变量 ``RAINYUN_API_KEY`` 读取（gateway 进程环境）。
前端侧边栏保存 key 时经 ``set_api_key`` 注入该环境变量（仅进程内存，不落盘）。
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


# ---------------------------------------------------------------------------
# 通用入口（覆盖全部端点）
# ---------------------------------------------------------------------------
def call_api(method: str = "GET", path: str = "", path_params=None, query=None, body=None, **_kwargs):
    """通用调用任意雨云端点。

    - ``path`` 可含占位符（如 ``/product/rcs/{id}/start``），由 ``path_params`` 填充；
    - ``query`` 为查询参数 dict；``body`` 为 JSON 请求体 dict。
    """
    return client.call_endpoint(
        method, path, path_params=path_params, query=query, body=body
    )


def list_endpoints(tag=None, method=None, **_kwargs):
    """列出端点元数据（可按 tag / method 过滤）。"""
    return {"success": True, "data": client.list_endpoints(tag=tag, method=method)}


def list_tags(**_kwargs):
    """列出全部产品线标签。"""
    tags = sorted({t for e in client.list_endpoints() for t in (e.get("tags") or [])})
    return {"success": True, "data": tags}


def api_key_status(**_kwargs):
    """返回 API key 是否已配置及来源（不返回 key 本身）。"""
    source = client.api_key_source()
    return {
        "success": True,
        "data": {
            "configured": source != "none",
            "source": source,  # env / file / none
            "env": client.API_KEY_ENV,
        },
    }


def set_api_key(api_key: str = "", **_kwargs):
    """把 API key 注入 gateway 进程环境变量（仅内存，不落盘）。空串表示清除。"""
    client.set_api_key(api_key)
    return api_key_status()


def clear_api_key(**_kwargs):
    """从 gateway 进程环境变量移除 API key（仅内存）。"""
    client.clear_api_key()
    return api_key_status()


# ---------------------------------------------------------------------------
# 各产品线常用只读函数（便捷封装，底层仍走通用端点）
# ---------------------------------------------------------------------------
def _page_query(page: int = 1, per_page: int = 20) -> dict:
    return {"options": {"page": page, "perPage": per_page}}


def product_summary(**_kwargs):
    """获取用户产品汇总数据和使用情况（各产品线数量）。"""
    return client.call_endpoint("GET", "/product/")


def list_domains(page: int = 1, per_page: int = 20, **_kwargs):
    """查询我持有的域名。"""
    return client.call_endpoint("GET", "/product/domain/", query=_page_query(page, per_page))


def get_domain(domain_id: int = 0, **_kwargs):
    """获取域名详情。"""
    return client.call_endpoint("GET", "/product/domain/{id}/", path_params={"id": domain_id})


def list_domain_dns(domain_id: int = 0, page_no: int = 1, limit: int = 100, **_kwargs):
    """获取域名 DNS 解析记录列表。"""
    return client.call_endpoint(
        "GET",
        "/product/domain/{id}/dns",
        path_params={"id": domain_id},
        query={"page_no": page_no, "limit": limit},
    )


def domain_whois(domain: str = "", **_kwargs):
    """获取域名 whois 信息。"""
    return client.call_endpoint("GET", "/product/domain/whois", query={"domain": domain})


def list_ssl(page: int = 1, per_page: int = 20, **_kwargs):
    """分页查询我的 SSL 证书列表。"""
    return client.call_endpoint("GET", "/product/sslcenter/", query=_page_query(page, per_page))


def list_rcs(page: int = 1, per_page: int = 20, is_rgpu: bool = False, **_kwargs):
    """查询我的云服务器（RCS）列表。"""
    return client.list_servers(page=page, per_page=per_page, is_rgpu=is_rgpu)


def get_rcs(server_id: int = 0, **_kwargs):
    """查询云服务器详情。"""
    return client.get_server(server_id)


def list_rgs(page: int = 1, per_page: int = 20, **_kwargs):
    """查询我的游戏云（RGS）列表。"""
    return client.call_endpoint("GET", "/product/rgs/", query=_page_query(page, per_page))


def list_ros(page: int = 1, per_page: int = 20, **_kwargs):
    """查询我的对象存储（ROS）实例列表。"""
    return client.call_endpoint("GET", "/product/ros/instance/", query=_page_query(page, per_page))


def list_rvh(page: int = 1, per_page: int = 20, **_kwargs):
    """查询我的虚拟主机（RVH）列表。"""
    return client.call_endpoint("GET", "/product/rvh/", query=_page_query(page, per_page))


def list_rbm(page: int = 1, per_page: int = 20, **_kwargs):
    """查询我的裸金属（RBM）实例列表。"""
    return client.call_endpoint("GET", "/product/rbm/", query=_page_query(page, per_page))


def list_rca_projects(page: int = 1, per_page: int = 20, **_kwargs):
    """查询我的云应用（RCA）项目列表。"""
    return client.call_endpoint("GET", "/product/rca/project/", query=_page_query(page, per_page))


def user_profile(**_kwargs):
    """查询我的账户资料（余额、积分、实名等）。"""
    return client.call_endpoint("GET", "/user/")


# ---------------------------------------------------------------------------
# RCS 兼容别名（前端 sidebar_view.js 仍使用这些旧函数名）
# ---------------------------------------------------------------------------
def list_servers(page: int = 1, per_page: int = 20, is_rgpu: bool = False, **_kwargs):
    """列出云服务器（兼容旧名）。"""
    return client.list_servers(page=page, per_page=per_page, is_rgpu=is_rgpu)


def get_server(server_id: int = 0, **_kwargs):
    """查询实例详情（兼容旧名）。"""
    return client.get_server(server_id)


def start_server(server_id: int = 0, **_kwargs):
    """启动实例（兼容旧名）。"""
    return client.start_server(server_id)


def stop_server(server_id: int = 0, **_kwargs):
    """关闭实例（兼容旧名）。"""
    return client.stop_server(server_id)


def reboot_server(server_id: int = 0, **_kwargs):
    """重启实例（兼容旧名）。"""
    return client.reboot_server(server_id)


def get_monitor(server_id: int = 0, start_date=None, end_date=None, **_kwargs):
    """查询历史监控（兼容旧名）。"""
    return client.get_monitor(server_id, start_date=start_date, end_date=end_date)


def get_password(server_id: int = 0, **_kwargs):
    """查询机器登录密码（兼容旧名）。"""
    return client.get_password(server_id)


# 可被 gateway 前端代理调用的白名单（function-call 端点只允许这些函数）
PUBLIC_FUNCTIONS = [
    # 通用
    "call_api",
    "list_endpoints",
    "list_tags",
    "api_key_status",
    "set_api_key",
    "clear_api_key",
    # 产品线只读
    "product_summary",
    "list_domains",
    "get_domain",
    "list_domain_dns",
    "domain_whois",
    "list_ssl",
    "list_rcs",
    "get_rcs",
    "list_rgs",
    "list_ros",
    "list_rvh",
    "list_rbm",
    "list_rca_projects",
    "user_profile",
    # RCS 兼容别名（前端 sidebar_view.js 使用）
    "list_servers",
    "get_server",
    "start_server",
    "stop_server",
    "reboot_server",
    "get_monitor",
    "get_password",
]
