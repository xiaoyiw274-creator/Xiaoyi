# 🛡️ 断线守护（SillyTavern 扩展）

专治 iOS 打包版酒馆的"后端错误→黑屏"：自动检测后端假死、自动重连刷新，输入框草稿实时备份、崩溃后找回。

适合场景：iOS 上用打包成 App 的本地酒馆，时不时"后端错误"然后黑屏，重开 App 才能好。

## 安装

打开 SillyTavern → 顶部 **扩展**（积木图标）→ **安装扩展 (Install extension)**，粘贴：

```
https://github.com/xiaoyiw274-creator/xiaoyi-guardian
```

装好后刷新页面，设置在扩展面板里的 **🛡️ 断线守护**。

## 原因

这类 App 是把酒馆的 Node 后端塞进 App 里跑。iOS 会在 App 切后台或内存紧张时**冻结/杀掉后台进程**——后端一死，页面所有请求失败，就出现"后端错误"。这是系统行为，根治要靠 App 作者，但本扩展能把体验从"黑屏干等重开"变成"自动恢复"。

## 它做了什么

- **断线检测**：请求失败时二次确认后端是否真死了；从后台切回 App 时立刻体检一次；前台每 15 秒心跳一次（间隔可调）。
- **自动重连**：检测到后端没响应就弹出悬浮层，每 3 秒重试，后端一恢复自动刷新页面回到聊天。
- **草稿保护**：输入框的字每次修改都实时备份到本地。无论是自动刷新还是你手动重开 App，回到同一个聊天时自动填回输入框（保留 2 小时，消息发出后自动清除）。

## 选项说明

| 选项 | 说明 |
| --- | --- |
| 启用断线检测 | 总开关 |
| 后端恢复后自动刷新页面 | 默认开。关掉则只提示"后端已恢复"，由你自己决定什么时候刷新 |
| 输入框草稿保护 | 默认开。草稿存在浏览器本地，保留 2 小时 |
| 心跳检测间隔 | 默认 15 秒，可调 5-120 秒 |

## 救不了的情况

如果整个页面彻底死掉（纯黑、连守护悬浮层都没弹出来），那是 App 的显示层（WebView）崩了，网页层面的扩展无能为力，只能重开 App——但重开后草稿依然会找回。这种情况请反馈给 App 作者。

## 卸载

扩展管理里删除即可。设置数据存在 SillyTavern 的 `settings.json` 里（`xiaoyi-guardian` 字段），草稿存在浏览器 localStorage 里（`xiaoyi_guardian_draft`）。

## 其他四个独立插件

- 🌍 角色世界书绑定：https://github.com/xiaoyiw274-creator/xiaoyi-worldbook
- 🎬 剧情推进选择器：https://github.com/xiaoyiw274-creator/xiaoyi-plot-driver
- 🔄 角色卡更新器：https://github.com/xiaoyiw274-creator/xiaoyi-char-updater
- 📦 一键备份 / 搬家：https://github.com/xiaoyiw274-creator/xiaoyi-backup

想一次全装可以用五合一工具箱：https://github.com/xiaoyiw274-creator/Xiaoyi

> ⚠️ 独立版和五合一工具箱功能重复，**同一个模块不要装两遍**，否则设置面板会出现两份。
