/* VOID Nav 管理扩展 — popup 逻辑
 * 适配 Chrome / Edge（Chromium MV3）。数据写入 Halo 主题的 ConfigMap。 */

const ext = globalThis.chrome || globalThis.browser;

const DEFAULTS = {
  baseUrl: "",
  pat: "",
  configMap: "theme-void-nav-configmap",
  theme: "theme-void-nav",
  group: "",
};

const $ = (id) => document.getElementById(id);

const views = {
  main: $("view-main"),
  add: $("view-add"),
  settings: $("view-settings"),
};

let cfg = { ...DEFAULTS };
let navCache = null; // { cm, nav }

/* ---------------- 基础工具 ---------------- */

function showView(name) {
  Object.entries(views).forEach(([key, el]) => el.classList.toggle("show", key === name));
}

function setStatus(el, text, kind) {
  el.textContent = text || "";
  el.classList.remove("err", "ok");
  if (kind) el.classList.add(kind);
}

function normalizeBase(url) {
  let v = (url || "").trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) {
    // 本机 / IP:端口 默认按 http 处理，其余默认 https
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\]|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(v);
    v = (isLocal ? "http://" : "https://") + v;
  }
  return v.replace(/\/+$/, "");
}

function getCfg() {
  return new Promise((resolve) => {
    ext.storage.sync.get(DEFAULTS, (res) => resolve({ ...DEFAULTS, ...res }));
  });
}

function saveCfg(patch) {
  return new Promise((resolve) => ext.storage.sync.set(patch, resolve));
}

async function api(path, options = {}) {
  const base = normalizeBase(cfg.baseUrl);
  if (!base) throw new Error("请先在设置里填写站点地址");
  if (!cfg.pat) throw new Error("请先在设置里填写个人令牌");
  const res = await fetch(base + path, {
    method: options.method || "GET",
    headers: {
      Accept: "application/json",
      Authorization: "Bearer " + cfg.pat,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    credentials: "omit",
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = { raw: text };
  }
  if (!res.ok) {
    const detail = (data && (data.detail || data.title || data.message)) || res.statusText;
    const err = new Error(`${res.status} ${detail}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ---------------- 导航数据读写 ---------------- */

async function loadNav() {
  const cm = await api(`/api/v1alpha1/configmaps/${encodeURIComponent(cfg.configMap)}`);
  const raw = cm && cm.data && cm.data.nav;
  if (!raw) throw new Error(`ConfigMap ${cfg.configMap} 里没有 nav 数据`);
  const nav = JSON.parse(raw);
  if (!Array.isArray(nav.groups)) nav.groups = [];
  navCache = { cm, nav };
  return navCache;
}

async function saveNav(nav, version) {
  const cm = {
    apiVersion: "v1alpha1",
    kind: "ConfigMap",
    metadata: { name: cfg.configMap, version },
    data: { nav: JSON.stringify(nav) },
  };
  return api(`/api/v1alpha1/configmaps/${encodeURIComponent(cfg.configMap)}`, {
    method: "PUT",
    body: cm,
  });
}

/* 乐观锁冲突时重读一次再写 */
async function commitNav(mutator) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { cm, nav } = await loadNav();
    const result = mutator(nav);
    if (result === false) return { nav, changed: false };
    try {
      await saveNav(nav, cm.metadata.version);
      return { nav, changed: true };
    } catch (e) {
      if (e.status === 409 && attempt === 0) continue;
      throw e;
    }
  }
  throw new Error("保存失败：导航数据被其他窗口修改，请重试");
}

/* ---------------- 主界面 ---------------- */

async function refreshSiteLabel() {
  const label = $("site-label");
  if (!cfg.baseUrl) {
    label.textContent = "未配置";
    return;
  }
  try {
    label.textContent = new URL(normalizeBase(cfg.baseUrl)).host;
  } catch (e) {
    label.textContent = cfg.baseUrl;
  }
}

async function currentTab() {
  return new Promise((resolve) => {
    ext.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs && tabs[0]));
  });
}

async function openAddView(prefill) {
  const status = $("status-add");
  setStatus(status, "");
  const tab = prefill || (await currentTab());
  const selfUrl = ext.runtime.getURL("");
  const usable = tab && tab.url && !tab.url.startsWith(selfUrl);
  $("f-name").value = (usable && tab.title) || "";
  $("f-url").value = (usable && tab.url) || "";
  $("f-url-lan").value = "";
  $("f-logo").value = (usable && tab.favIconUrl) || "";
  $("f-desc").value = (usable && tab.title) || "";
  $("f-newgroup").value = "";

  const select = $("f-group");
  select.innerHTML = "";
  try {
    const { nav } = await loadNav();
    nav.groups.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g.name;
      opt.textContent = g.name;
      select.appendChild(opt);
    });
    if (cfg.group && nav.groups.some((g) => g.name === cfg.group)) select.value = cfg.group;
    setStatus(status, `${nav.groups.length} 个分组，共 ${nav.groups.reduce((n, g) => n + (g.sites || []).length, 0)} 个站点`);
  } catch (e) {
    setStatus(status, "读取分组失败：" + e.message, "err");
  }
  showView("add");
}

async function handleSave() {
  const status = $("status-add");
  const name = $("f-name").value.trim();
  const url = $("f-url").value.trim();
  const urlLan = $("f-url-lan").value.trim();
  const logo = $("f-logo").value.trim();
  const desc = $("f-desc").value.trim();
  const groupName = $("f-group").value;
  const newGroup = $("f-newgroup").value.trim();

  if (!name || !url) {
    setStatus(status, "名称和网址是必填项", "err");
    return;
  }
  const targetGroup = newGroup || groupName;
  if (!targetGroup) {
    setStatus(status, "请选择一个分组，或新建一个", "err");
    return;
  }

  setStatus(status, "保存中…");
  try {
    const { changed } = await commitNav((nav) => {
      let group = nav.groups.find((g) => g.name === targetGroup);
      if (!group) {
        group = { name: targetGroup, desc: "", sites: [] };
        nav.groups.push(group);
      }
      if (!Array.isArray(group.sites)) group.sites = [];
      if (group.sites.some((s) => s.url === url)) return false;
      group.sites.push({ name, url, url_lan: urlLan, desc, logo, badge: "" });
      return true;
    });
    if (!changed) {
      setStatus(status, "该分组里已经有这个网址了", "err");
      return;
    }
    await saveCfg({ group: targetGroup });
    cfg.group = targetGroup;
    setStatus(status, "已添加：" + name, "ok");
    setTimeout(() => showView("main"), 600);
  } catch (e) {
    setStatus(status, "保存失败：" + e.message, "err");
  }
}

async function handleSettingsSave() {
  const status = $("status-settings");
  const baseUrl = normalizeBase($("s-base").value);
  const pat = $("s-pat").value.trim();
  const configMap = $("s-cm").value.trim() || DEFAULTS.configMap;
  const theme = $("s-theme").value.trim() || DEFAULTS.theme;

  if (!baseUrl || !pat) {
    setStatus(status, "站点地址和个人令牌必填", "err");
    return;
  }
  cfg = { ...cfg, baseUrl, pat, configMap, theme };
  await saveCfg({ baseUrl, pat, configMap, theme });
  await refreshSiteLabel();
  setStatus(status, "已保存", "ok");
}

async function handleTest() {
  const status = $("status-settings");
  const baseUrl = normalizeBase($("s-base").value);
  const pat = $("s-pat").value.trim();
  const configMap = $("s-cm").value.trim() || DEFAULTS.configMap;
  if (!baseUrl || !pat) {
    setStatus(status, "先填写站点地址和令牌", "err");
    return;
  }
  const prev = cfg;
  cfg = { ...cfg, baseUrl, pat, configMap };
  setStatus(status, "测试中…");
  try {
    const { nav } = await loadNav();
    const total = nav.groups.reduce((n, g) => n + (g.sites || []).length, 0);
    setStatus(status, `连接正常：${nav.groups.length} 个分组 / ${total} 个站点`, "ok");
  } catch (e) {
    setStatus(status, "连接失败：" + e.message, "err");
  } finally {
    cfg = prev;
  }
}

function openInTab(url) {
  ext.tabs.query({ currentWindow: true }, (tabs) => {
    const found = (tabs || []).find((t) => (t.url || "").startsWith(url));
    if (found) {
      ext.tabs.update(found.id, { active: true });
    } else {
      ext.tabs.create({ url });
    }
    window.close();
  });
}

function requireConfigured(statusEl) {
  if (!cfg.baseUrl || !cfg.pat) {
    setStatus(statusEl, "请先在设置里填写站点地址和个人令牌", "err");
    return false;
  }
  return true;
}

/* ---------------- 事件绑定 ---------------- */

function bind() {
  $("btn-add").addEventListener("click", () => openAddView());
  $("btn-open").addEventListener("click", () => {
    if (!requireConfigured($("status-main"))) return;
    openInTab(normalizeBase(cfg.baseUrl));
  });
  $("btn-admin").addEventListener("click", () => {
    if (!requireConfigured($("status-main"))) return;
    openInTab(normalizeBase(cfg.baseUrl) + "/console");
  });
  $("btn-settings").addEventListener("click", async () => {
    $("s-base").value = cfg.baseUrl || "";
    $("s-pat").value = cfg.pat || "";
    $("s-cm").value = cfg.configMap || DEFAULTS.configMap;
    $("s-theme").value = cfg.theme || DEFAULTS.theme;
    setStatus($("status-settings"), "");
    showView("settings");
  });
  $("btn-back").addEventListener("click", () => showView("main"));
  $("btn-cancel").addEventListener("click", () => showView("main"));
  $("btn-save").addEventListener("click", handleSave);
  $("btn-save-settings").addEventListener("click", handleSettingsSave);
  $("btn-test").addEventListener("click", handleTest);
}

async function init() {
  cfg = await getCfg();
  await refreshSiteLabel();
  bind();

  // 右键菜单「添加到 VOID 导航」时，读取暂存的标签信息直接进添加页
  const pending = await new Promise((resolve) => {
    ext.storage.local.get(["pendingTab"], (res) => resolve(res && res.pendingTab));
  });
  if (pending) {
    ext.storage.local.remove("pendingTab");
    await openAddView(pending);
    return;
  }
  showView("main");
}

init();
