# standalone —— 三个独立插件的源码

这里放的是从五合一工具箱里拆出来的三个**独立扩展**，每个文件夹就是一个完整的 SillyTavern 扩展仓库根目录（`manifest.json` + `index.js` + `style.css` + `README.md`）。

| 文件夹 | 模块 | 对应仓库 |
| --- | --- | --- |
| `xiaoyi-worldbook/` | 🌍 角色世界书绑定 | https://github.com/xiaoyiw274-creator/xiaoyi-worldbook |
| `xiaoyi-char-updater/` | 🔄 角色卡更新器 | https://github.com/xiaoyiw274-creator/xiaoyi-char-updater |
| `xiaoyi-backup/` | 📦 一键备份 / 搬家 | https://github.com/xiaoyiw274-creator/xiaoyi-backup |

## 为什么必须是三个仓库

SillyTavern 装扩展时是 `git clone` 整个仓库，装到 `extensions/third-party/<仓库名>/`，并且只读**仓库根目录**的 `manifest.json`。所以：

- 一个仓库 = 一个扩展，没法用子目录或分支拆成三个；
- 三个安装链接 → 必须是三个独立仓库。

## 改了代码怎么同步

这三个文件夹是"源"，改完之后把对应文件夹的内容原样复制到各自仓库的根目录再提交即可（注意 `standalone/xiaoyi-*/README.md` 是给独立仓库用的，不是这一份）。
