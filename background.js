/* VOID Nav 管理扩展 — 后台 service worker
 * 提供右键菜单「添加到 VOID 导航」，并把当前标签信息交给 popup。 */

const ext = globalThis.chrome || globalThis.browser;
const MENU_ID = "void-nav-add";

function createMenu() {
  try {
    ext.contextMenus.removeAll(() => {
      ext.contextMenus.create({
        id: MENU_ID,
        title: "添加到 VOID 导航",
        contexts: ["page", "link"],
      });
    });
  } catch (e) {
    /* 忽略重复创建 */
  }
}

ext.runtime.onInstalled.addListener(createMenu);
ext.runtime.onStartup.addListener(createMenu);

ext.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  const payload = {
    title: tab && tab.title,
    url: (info.linkUrl || (tab && tab.url) || "").trim(),
    favIconUrl: tab && tab.favIconUrl,
  };
  await new Promise((resolve) => ext.storage.local.set({ pendingTab: payload }, resolve));

  // Chrome 127+ / Edge 支持主动弹窗；不支持时退化为打开一个独立窗口
  if (ext.action && typeof ext.action.openPopup === "function") {
    try {
      await ext.action.openPopup();
      return;
    } catch (e) {
      /* 继续走兜底 */
    }
  }
  ext.windows.create({
    url: ext.runtime.getURL("popup.html"),
    type: "popup",
    width: 372,
    height: 520,
  });
});
