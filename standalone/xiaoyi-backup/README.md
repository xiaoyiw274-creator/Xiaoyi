# 📦 一键备份 / 一键搬家（SillyTavern 扩展）

把**所有角色卡 + 每个角色的全部聊天记录 + 所有世界书**导出成一个备份文件，在别的酒馆（比如官方版）一键还原。

适合场景：在用的打包版酒馆已经弃坑不更新，数据锁在 App 沙盒里拿不出来；或者单纯想定期备份防意外。

## 安装

打开 SillyTavern → 顶部 **扩展**（积木图标）→ **安装扩展 (Install extension)**，粘贴：

```
https://github.com/xiaoyiw274-creator/xiaoyi-backup
```

装好后刷新页面，功能在扩展面板里的 **📦 一键搬家（备份 / 还原）**。

## 备份

扩展设置 → 📦 一键搬家 → **「📤 全量备份并下载」**，会打包成一个 `xiaoyi-backup-日期.json` 下载保存。如果壳不支持下载，会弹出文本框让你手动复制保存。

## 还原（搬去新酒馆）

1. 在新酒馆（官方版）上安装本扩展。
2. 扩展设置 → 📦 一键搬家 → **「📥 从备份文件还原」**，选备份文件。
3. 自动重建所有角色、聊天记录、世界书，完成后刷新页面。

## 注意

- 备份**不含**：API 密钥、聊天补全预设、正则脚本、用户人设、酒馆全局设置——这些在新酒馆手动设置一次。
- 头像图片不在备份里（拿不到二进制也没必要），还原后角色是默认头像，卡数据完整；想要原图重新传一张即可。
- 还原时重名角色会自动加序号，不会覆盖新酒馆里已有的数据。
- 如果你也在用「🌍 角色世界书绑定」，那边的绑定记录的是头像文件名，搬家后文件名变了，需要重新绑一次。

## 其他四个独立插件

- 🌍 角色世界书绑定：https://github.com/xiaoyiw274-creator/xiaoyi-worldbook
- 🎬 剧情推进选择器：https://github.com/xiaoyiw274-creator/xiaoyi-plot-driver
- 🔄 角色卡更新器：https://github.com/xiaoyiw274-creator/xiaoyi-char-updater
- 🛡️ 断线守护：https://github.com/xiaoyiw274-creator/xiaoyi-guardian

想一次全装可以用五合一工具箱：https://github.com/xiaoyiw274-creator/Xiaoyi

> ⚠️ 独立版和五合一工具箱功能重复，**同一个模块不要装两遍**，否则设置面板会出现两份。
