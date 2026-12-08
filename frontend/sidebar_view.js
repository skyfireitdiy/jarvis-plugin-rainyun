// rainyun 插件前端侧边栏视图。
// 约定：纯浏览器 ES module，用 window.Vue 渲染，导出 default 组件，不 import 'vue'。
// 功能：浏览雨云云服务器列表与详情，一键启动/关闭/重启，查看监控与机器密码。
// 数据：经 gateway 插件功能代理端点（/api/plugins/{node}/function-call）调用
//       plugin/api.py 白名单函数；API key 存于浏览器 localStorage，保存时
//       注入 gateway 进程环境变量 RAINYUN_API_KEY（仅内存），业务请求不携带 key。
const PLUGIN = "rainyun";
// API key 仅保存在浏览器本地存储（localStorage），不落盘到后端。
// 用户保存时通过一次请求把 key 注入 gateway 进程环境变量（仅内存），
// 之后后端发雨云请求从环境变量读取；业务请求本身不携带 key。
const KEY_STORAGE = "rainyun_api_key";

// 复刻 App.vue 的 gateway 地址解析（侧边栏组件无 props 注入，需自行解析）
function parseGatewayAddress(address) {
  address = (address || "").trim();
  if (!address) return null;
  if (address.includes("://")) {
    try {
      const url = new URL(address);
      return {
        protocol: url.protocol.replace(":", ""),
        host: url.hostname,
        port:
          url.port ||
          (url.protocol === "https:" || url.protocol === "wss:" ? "443" : "80"),
        path: url.pathname,
      };
    } catch {
      return null;
    }
  }
  if (address.includes(":")) {
    const parts = address.split(":");
    if (parts.length === 2) {
      return { protocol: null, host: parts[0], port: parts[1], path: "" };
    }
  }
  return { protocol: null, host: address, port: "8000", path: "" };
}

function getHttpProtocol() {
  return window.location.protocol === "https:" ? "https" : "http";
}

function gatewayBase() {
  const parsed = parseGatewayAddress(
    localStorage.getItem("jarvis_gateway_url") || "",
  );
  const host = (parsed && parsed.host) || "127.0.0.1";
  const port = (parsed && parsed.port) || "8000";
  const protocol =
    parsed && parsed.protocol === "https" ? "https" : getHttpProtocol();
  return `${protocol}://${host}:${port}`;
}

// 通过 gateway 插件功能代理端点调用插件私有功能
async function callFunction(functionName, args, nodeId) {
  const authedFetch =
    (typeof window !== "undefined" && window.__jarvisFetch) || fetch;
  const targetNodeId = String(nodeId || "master").trim() || "master";
  const resp = await authedFetch(
    `${gatewayBase()}/api/plugins/${encodeURIComponent(targetNodeId)}/function-call`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plugin: PLUGIN,
        function: functionName,
        arguments: args || {},
      }),
    },
  );
  let result;
  try {
    result = await resp.json();
  } catch (e) {
    throw new Error("网关响应异常", { cause: e });
  }
  if (!result.success) {
    const err = result.error || {};
    throw new Error(err.message || err.code || "调用失败");
  }
  const payload = result.result || {};
  if (payload.success === false) {
    const err = payload.error || {};
    throw new Error(err.message || err.code || "操作失败");
  }
  return payload.data;
}

function fmtTime(ts) {
  if (!ts) return "-";
  try {
    const d = new Date(Number(ts) * 1000);
    if (Number.isNaN(d.getTime())) return String(ts);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(
      d.getHours(),
    )}:${p(d.getMinutes())}`;
  } catch {
    return String(ts);
  }
}

// 状态色：running 绿、stopped 红、其它（启动中/关闭中等）橙
function statusColor(status) {
  const s = String(status || "").toLowerCase();
  if (s.includes("run") || s.includes("on") || s === "running") return "#3fb950";
  if (s.includes("stop") || s.includes("off") || s.includes("shut"))
    return "#f85149";
  return "#d29922";
}

export default {
  name: "RainyunSidebarView",
  props: {
    nodes: { type: Array, default: () => [] },
  },
  data() {
    return {
      nodeId: "master",
      loading: false,
      busy: false,
      error: "",
      message: "",
      servers: [],
      total: 0,
      selected: null, // 当前查看详情的实例
      monitor: null, // 当前实例监控数据
      password: "", // 当前实例密码（点击后加载）
      keyStatus: { configured: false, source: "none" }, // API key 状态
      showKeyForm: false, // 是否展开 key 设置表单
      keyInput: "", // 输入框中的 key（不回显已保存的 key）
      keySaving: false,
      keyLocal: "", // 浏览器本地存储中的 key（仅前端持有，不回显）
      activeTab: "rcs", // 当前资源 Tab
      resLoading: false, // 非 RCS 资源列表加载中
      resError: "", // 非 RCS 资源列表错误
      resources: {
        // 各资源列表缓存（RCS 用 servers 单独管理）
        domains: [],
        ssl: [],
        rgs: [],
        ros: [],
        rbm: [],
        rca: [],
        account: null,
      },
    };
  },
  computed: {
    nodeLabel() {
      return (n) => n.node_name || n.node_id || "节点";
    },
  },
  mounted() {
    if (this.nodes && this.nodes.length > 0) {
      this.nodeId = this.nodes[0].node_id || "master";
    }
    this.keyLocal = (localStorage.getItem(KEY_STORAGE) || "").trim();
    this.loadKeyStatus();
  },
  methods: {
    fmtTime,
    statusColor,
    async loadKeyStatus() {
      try {
        const st = await callFunction("api_key_status", {}, this.nodeId);
        this.keyStatus = st || { configured: false, source: "none" };
      } catch (e) {
        this.keyStatus = { configured: false, source: "none" };
      }
      // 后端进程未配置但浏览器本地有 key：自动注入一次（gateway 重启后需重新注入）
      if (!this.keyStatus.configured && this.keyLocal) {
        try {
          const st = await callFunction(
            "set_api_key",
            { api_key: this.keyLocal },
            this.nodeId,
          );
          this.keyStatus = st || { configured: true, source: "env" };
        } catch (e) {
          /* 注入失败则按未配置处理 */
        }
      }
      // 未配置则自动展开设置表单；已配置则加载列表
      if (!this.keyStatus.configured) {
        this.showKeyForm = true;
      } else {
        this.refresh();
      }
    },
    async saveKey() {
      const key = (this.keyInput || "").trim();
      if (!key) {
        this.error = "请输入 API Key";
        return;
      }
      this.keySaving = true;
      this.error = "";
      this.message = "";
      try {
        // 先注入后端进程环境变量（仅内存），成功后再写入浏览器本地存储
        const st = await callFunction(
          "set_api_key",
          { api_key: key },
          this.nodeId,
        );
        this.keyStatus = st || { configured: true, source: "env" };
        this.keyLocal = key;
        localStorage.setItem(KEY_STORAGE, key);
        this.keyInput = "";
        this.showKeyForm = false;
        this.message = "API Key 已保存";
        this.refresh();
      } catch (e) {
        this.error = e.message || String(e);
      } finally {
        this.keySaving = false;
      }
    },
    async clearKey() {
      if (!window.confirm("确认清除已保存的 API Key？")) return;
      this.error = "";
      this.message = "";
      try {
        const st = await callFunction("clear_api_key", {}, this.nodeId);
        this.keyStatus = st || { configured: false, source: "none" };
        this.keyLocal = "";
        localStorage.removeItem(KEY_STORAGE);
        this.servers = [];
        this.total = 0;
        this.selected = null;
        this.showKeyForm = true;
        this.message = "API Key 已清除";
      } catch (e) {
        this.error = e.message || String(e);
      }
    },
    async refresh() {
      this.loading = true;
      this.error = "";
      this.message = "";
      try {
        const data = await callFunction(
          "list_servers",
          { page: 1, per_page: 100 },
          this.nodeId,
        );
        this.servers = (data && data.records) || [];
        this.total = (data && data.total) || this.servers.length;
      } catch (e) {
        this.error = e.message || String(e);
      } finally {
        this.loading = false;
      }
    },
    async openServer(s) {
      this.selected = s;
      this.monitor = null;
      this.password = "";
      this.error = "";
      this.message = "";
      try {
        const data = await callFunction(
          "get_server",
          { server_id: s.ID },
          this.nodeId,
        );
        if (data && data.ID) this.selected = data;
      } catch (e) {
        this.error = e.message || String(e);
      }
    },
    backToList() {
      this.selected = null;
      this.monitor = null;
      this.password = "";
      this.error = "";
      this.message = "";
    },
    async doAction(action) {
      if (!this.selected) return;
      const id = this.selected.ID;
      const label = { start: "启动", stop: "关闭", reboot: "重启" }[action];
      if (!window.confirm(`确认${label}实例 ${id}？`)) return;
      this.busy = true;
      this.error = "";
      this.message = "";
      try {
        await callFunction(`${action}_server`, { server_id: id }, this.nodeId);
        this.message = `已提交${label}操作`;
        // 稍等后刷新详情与列表
        setTimeout(() => {
          this.openServer({ ID: id });
          this.refresh();
        }, 1500);
      } catch (e) {
        this.error = e.message || String(e);
      } finally {
        this.busy = false;
      }
    },
    async loadMonitor() {
      if (!this.selected) return;
      this.error = "";
      try {
        const end = Math.floor(Date.now() / 1000);
        const start = end - 3600;
        this.monitor = await callFunction(
          "get_monitor",
          { server_id: this.selected.ID, start_date: start, end_date: end },
          this.nodeId,
        );
        if (!this.monitor || !(this.monitor.Columns || []).length) {
          this.message = "暂无监控数据";
        }
      } catch (e) {
        this.error = e.message || String(e);
      }
    },
    async loadPassword() {
      if (!this.selected) return;
      this.error = "";
      try {
        const data = await callFunction(
          "get_password",
          { server_id: this.selected.ID },
          this.nodeId,
        );
        this.password = (data && data.password) || "（未设置密码）";
      } catch (e) {
        this.error = e.message || String(e);
      }
    },
    monitorRows() {
      if (!this.monitor) return [];
      const cols = this.monitor.Columns || [];
      const values = this.monitor.Values || [];
      return values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => {
          obj[c] = c === "time" ? fmtTime(row[i]) : row[i];
        });
        return obj;
      });
    },
    // 切换资源 Tab 并按需加载
    switchTab(tab) {
      this.activeTab = tab;
      this.selected = null;
      this.error = "";
      this.message = "";
      if (tab === "rcs") {
        if (this.servers.length === 0) this.refresh();
      } else {
        this.loadResource(tab);
      }
    },
    // 各资源类型对应的后端函数
    resourceFn(tab) {
      return {
        domains: "list_domains",
        ssl: "list_ssl",
        rgs: "list_rgs",
        ros: "list_ros",
        rbm: "list_rbm",
        rca: "list_rca_projects",
        account: "user_profile",
      }[tab];
    },
    async loadResource(tab) {
      const fn = this.resourceFn(tab);
      if (!fn) return;
      this.resLoading = true;
      this.resError = "";
      try {
        const data = await callFunction(fn, {}, this.nodeId);
        if (tab === "account") {
          this.resources.account = data || null;
        } else {
          this.resources[tab] = (data && data.Records) || [];
        }
      } catch (e) {
        this.resError = e.message || String(e);
        if (tab === "account") this.resources.account = null;
        else this.resources[tab] = [];
      } finally {
        this.resLoading = false;
      }
    },
  },
  template: `
  <div style="padding:12px;font-size:13px;color:#ddd;overflow:auto;height:100%;box-sizing:border-box;">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
      <strong style="font-size:14px;">雨云</strong>
      <div style="display:flex;gap:6px;">
        <button @click="showKeyForm = !showKeyForm" title="设置 API Key"
          style="padding:4px 8px;background:#333;color:#ddd;border:none;border-radius:4px;cursor:pointer;">⚙</button>
        <button @click="refresh()" :disabled="loading"
          style="padding:4px 8px;background:#333;color:#ddd;border:none;border-radius:4px;cursor:pointer;">🔄</button>
      </div>
    </div>

    <!-- API Key 设置区 -->
    <div v-if="showKeyForm" style="margin-bottom:10px;padding:8px;background:#252526;border-radius:6px;">
      <div style="font-size:12px;margin-bottom:6px;color:#888;">
        API Key 状态：
        <span v-if="keyStatus.configured" style="color:#3fb950;">已配置</span>
        <span v-else style="color:#d29922;">未配置</span>
      </div>
      <div style="display:flex;gap:6px;">
        <input v-model="keyInput" type="password" placeholder="粘贴雨云 API Key"
          style="flex:1;min-width:0;padding:5px 6px;background:#1e1e1e;color:#ddd;border:1px solid #444;border-radius:4px;font-size:12px;" />
        <button @click="saveKey()" :disabled="keySaving"
          style="padding:5px 10px;background:#238636;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;">保存</button>
        <button v-if="keyStatus.configured" @click="clearKey()"
          style="padding:5px 10px;background:#da3633;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;">清除</button>
      </div>
      <div style="font-size:11px;color:#888;margin-top:6px;">
        在雨云控制台「用户 / API 密钥」创建，需具备相应产品线权限。Key 仅保存在本浏览器，不写入后端磁盘。
      </div>
    </div>
    <div v-if="nodes && nodes.length > 0" style="display:flex;align-items:center;gap:6px;margin-bottom:10px;">
      <span style="font-size:11px;color:#888;">节点</span>
      <select v-model="nodeId" @change="refresh()"
        style="flex:1;min-width:0;padding:4px 6px;background:#1e1e1e;color:#ddd;border:1px solid #444;border-radius:4px;font-size:12px;">
        <option v-for="n in nodes" :key="n.node_id" :value="n.node_id">{{ nodeLabel(n) }}</option>
      </select>
    </div>

    <div v-if="message" style="margin-bottom:8px;padding:6px;background:#1f6feb33;border-radius:4px;font-size:12px;">{{ message }}</div>
    <div v-if="error" style="margin-bottom:8px;padding:6px;background:#f8514933;border-radius:4px;font-size:12px;color:#f85149;">{{ error }}</div>

    <!-- 资源 Tab 栏 -->
    <div v-if="keyStatus.configured && !selected" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px;">
      <button v-for="t in [
          {k:'rcs',n:'云服务器'},{k:'domains',n:'域名'},{k:'ssl',n:'SSL'},
          {k:'rgs',n:'游戏云'},{k:'ros',n:'对象存储'},{k:'rbm',n:'裸金属'},
          {k:'rca',n:'云应用'},{k:'account',n:'账户'}
        ]" :key="t.k" @click="switchTab(t.k)"
        :style="{padding:'4px 8px',border:'none',borderRadius:'4px',cursor:'pointer',fontSize:'12px',
          background: activeTab===t.k ? '#1f6feb' : '#333',
          color: activeTab===t.k ? '#fff' : '#ddd'}">{{ t.n }}</button>
    </div>

    <!-- 列表视图 -->
    <div v-if="!selected">
      <div v-if="!keyStatus.configured" style="color:#d29922;padding:20px;text-align:center;font-size:12px;">
        请先在上方设置雨云 API Key
      </div>

      <!-- 云服务器 -->
      <template v-else-if="activeTab === 'rcs'">
        <div v-if="loading" style="color:#888;padding:20px;text-align:center;">加载中…</div>
        <div v-else-if="servers.length === 0" style="color:#888;padding:20px;text-align:center;">暂无云服务器</div>
        <div v-for="s in servers" :key="s.ID" @click="openServer(s)"
          style="padding:8px;margin-bottom:6px;background:#252526;border-radius:6px;cursor:pointer;border-left:3px solid #58a6ff;">
          <div style="display:flex;justify-content:space-between;">
            <span style="color:#888;">#{{ s.ID }} {{ s.Tag || '' }}</span>
            <span :style="{color: statusColor(s.Status), fontSize:'11px'}">{{ s.Status }}</span>
          </div>
          <div style="margin-top:2px;font-weight:600;">{{ s.OsName || '未知系统' }}</div>
          <div style="font-size:11px;color:#888;margin-top:2px;">
            {{ s.CPU }}核 / {{ s.Memory }}MB / {{ s.Disk }}GB · {{ s.MainIPv4 || '无公网IP' }}
          </div>
          <div style="font-size:11px;color:#888;margin-top:2px;">到期 {{ fmtTime(s.ExpDate) }}</div>
        </div>
        <div v-if="servers.length > 0" style="text-align:center;font-size:11px;color:#888;margin-top:10px;">
          共 {{ total }} 台
        </div>
      </template>

      <!-- 非 RCS 资源 -->
      <template v-else>
        <div v-if="resLoading" style="color:#888;padding:20px;text-align:center;">加载中…</div>
        <div v-else-if="resError" style="color:#f85149;padding:12px;font-size:12px;">{{ resError }}</div>

        <!-- 域名 -->
        <template v-else-if="activeTab === 'domains'">
          <div v-if="resources.domains.length === 0" style="color:#888;padding:20px;text-align:center;">暂无域名</div>
          <div v-for="d in resources.domains" :key="d.id"
            style="padding:8px;margin-bottom:6px;background:#252526;border-radius:6px;border-left:3px solid #58a6ff;">
            <div style="display:flex;justify-content:space-between;">
              <strong>{{ d.domain }}</strong>
              <span style="font-size:11px;color:#888;">{{ d.status }}</span>
            </div>
            <div style="font-size:11px;color:#888;margin-top:2px;">到期 {{ fmtTime(d.exp_date) }}</div>
          </div>
        </template>

        <!-- SSL -->
        <template v-else-if="activeTab === 'ssl'">
          <div v-if="resources.ssl.length === 0" style="color:#888;padding:20px;text-align:center;">暂无证书</div>
          <div v-for="c in resources.ssl" :key="c.ID"
            style="padding:8px;margin-bottom:6px;background:#252526;border-radius:6px;border-left:3px solid #3fb950;">
            <div style="font-weight:600;">{{ c.Domain }}</div>
            <div style="font-size:11px;color:#888;margin-top:2px;">签发：{{ c.Issuer }}</div>
            <div style="font-size:11px;color:#888;">到期 {{ fmtTime(c.ExpDate) }}</div>
          </div>
        </template>

        <!-- 游戏云 / 对象存储 / 裸金属 / 云应用：通用列表 -->
        <template v-else-if="['rgs','ros','rbm','rca'].includes(activeTab)">
          <div v-if="resources[activeTab].length === 0" style="color:#888;padding:20px;text-align:center;">暂无资源</div>
          <div v-for="(r, i) in resources[activeTab]" :key="i"
            style="padding:8px;margin-bottom:6px;background:#252526;border-radius:6px;border-left:3px solid #58a6ff;">
            <div style="font-size:12px;word-break:break-all;">{{ JSON.stringify(r) }}</div>
          </div>
        </template>

        <!-- 账户 -->
        <template v-else-if="activeTab === 'account'">
          <div v-if="!resources.account" style="color:#888;padding:20px;text-align:center;">暂无数据</div>
          <div v-else style="padding:10px;background:#252526;border-radius:6px;font-size:12px;line-height:1.9;">
            <div>用户：{{ resources.account.Name }}</div>
            <div>邮箱：{{ resources.account.Email }}</div>
            <div>手机：{{ resources.account.Phone }}</div>
            <div>余额：<span style="color:#3fb950;">¥{{ resources.account.Money }}</span></div>
            <div>积分：{{ resources.account.Points }}</div>
            <div>注册：{{ fmtTime(resources.account.RegisterTime) }}</div>
          </div>
        </template>
      </template>
    </div>

    <!-- 详情视图 -->
    <div v-else>
      <button @click="backToList"
        style="margin-bottom:10px;padding:4px 10px;background:#333;color:#ddd;border:none;border-radius:4px;cursor:pointer;font-size:12px;">← 返回列表</button>
      <div style="padding:10px;background:#252526;border-radius:6px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
          <strong>#{{ selected.ID }} {{ selected.Tag || '' }}</strong>
          <span :style="{color: statusColor(selected.Status), fontSize:'12px'}">{{ selected.Status }}</span>
        </div>
        <div style="font-size:12px;line-height:1.8;">
          <div>系统：{{ selected.OsName || '-' }}</div>
          <div>配置：{{ selected.CPU }} 核 / {{ selected.Memory }} MB / {{ selected.Disk }} GB</div>
          <div>主IPv4：{{ selected.MainIPv4 || '-' }}</div>
          <div>内网IPv4：{{ selected.IntIPv4 || '-' }}</div>
          <div>创建：{{ fmtTime(selected.CreateDate) }}</div>
          <div>到期：{{ fmtTime(selected.ExpDate) }}</div>
          <div>自动续费：{{ selected.AutoRenew ? '是' : '否' }}</div>
        </div>
      </div>

      <div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">
        <button @click="doAction('start')" :disabled="busy"
          style="padding:5px 12px;background:#238636;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;">启动</button>
        <button @click="doAction('stop')" :disabled="busy"
          style="padding:5px 12px;background:#da3633;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;">关闭</button>
        <button @click="doAction('reboot')" :disabled="busy"
          style="padding:5px 12px;background:#9e6a03;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;">重启</button>
      </div>

      <div style="display:flex;gap:6px;margin-bottom:10px;">
        <button @click="loadMonitor"
          style="padding:5px 12px;background:#333;color:#ddd;border:none;border-radius:4px;cursor:pointer;font-size:12px;">查看监控（近1小时）</button>
        <button @click="loadPassword"
          style="padding:5px 12px;background:#333;color:#ddd;border:none;border-radius:4px;cursor:pointer;font-size:12px;">查看密码</button>
      </div>

      <div v-if="password" style="margin-bottom:10px;padding:8px;background:#252526;border-radius:6px;font-size:12px;">
        机器密码：<code style="color:#58a6ff;">{{ password }}</code>
      </div>

      <div v-if="monitor" style="padding:8px;background:#252526;border-radius:6px;font-size:11px;overflow:auto;">
        <div style="margin-bottom:6px;color:#888;">监控（{{ (monitor.Columns || []).join(' / ') }}）</div>
        <div v-for="(row, i) in monitorRows()" :key="i" style="white-space:nowrap;line-height:1.6;">
          {{ Object.values(row).join('  ') }}
        </div>
      </div>
    </div>
  </div>
  `,
};
