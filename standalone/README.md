# standalone —— 五个独立插件的源码

这里放的是从五合一工具箱里拆出来的五个**独立扩展**，每个文件夹就是一个完整的 SillyTavern 扩展仓库根目录（`manifest.json` + `index.js` + `style.css` + `README.md`）。

| 文件夹 | 模块 | 对应仓库 |
| --- | --- | --- |
| `xiaoyi-worldbook/` | 🌍 角色世界书绑定 | https://github.com/xiaoyiw274-creator/xiaoyi-worldbook |
| `xiaoyi-plot-driver/` | 🎬 剧情推进选择器 | https://github.com/xiaoyiw274-creator/xiaoyi-plot-driver |
| `xiaoyi-char-updater/` | 🔄 角色卡更新器 | https://github.com/xiaoyiw274-creator/xiaoyi-char-updater |
| `xiaoyi-guardian/` | 🛡️ 断线守护 | https://github.com/xiaoyiw274-creator/xiaoyi-guardian |
| `xiaoyi-backup/` | 📦 一键备份 / 搬家 | https://github.com/xiaoyiw274-creator/xiaoyi-backup |

## 为什么必须是五个仓库

SillyTavern 装扩展时是 `git clone` 整个仓库，装到 `extensions/third-party/<仓库名>/`，并且只读**仓库根目录**的 `manifest.json`。所以：

- 一个仓库 = 一个扩展，没法用子目录或分支拆开；
- 五个安装链接 → 必须是五个独立仓库。

## 拆的时候改了什么

模块代码本身零耦合，各自只 import 酒馆自己的 API，所以基本是原样搬。改动只有三处：

1. `xiaoyi-worldbook/index.js`：删掉总入口那四行 `import './plot-driver.js'` 等——独立后这四个文件不在仓库里，不删会 404。
2. `xiaoyi-plot-driver/index.js`：设置面板里的按钮行原本用的是世界书模块的 `.cwb-buttons`，改成自己的 `.xpd-buttons`，样式一起带到本仓库的 `style.css`，否则拆开后掉样式。
3. `xiaoyi-guardian/index.js`：心跳间隔输入框上挂着一个 `.xpd-count` 类，但它的规则限定在 `.xpd-extension-settings` 里面，守护面板是 `#xg-settings`，**这个类从来就没生效过**（五合一里也一样）。拆开后更是无源可依，直接去掉，外观和现在完全一致。

另外每份 `style.css` 只留自己模块用到的规则，`manifest.json` 各自的 `display_name` / `homePage` 指向自己的仓库。

## 改了代码怎么同步

这五个文件夹是"源"，改完之后把对应文件夹的内容原样复制到各自仓库的根目录再提交即可（注意 `standalone/xiaoyi-*/README.md` 是给独立仓库用的，不是这一份）。
