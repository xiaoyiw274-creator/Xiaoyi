# Stack-chan 刷固件方案 v2（2026-07-18）

> 工程师窗产出。基于 eng-notes（stack-chan.md + 近期日记）+ 2026-07-18 VPS 实地核查。
> 一句话：**设备已经自己活过来了，这次刷机不是救命，是升级**——从 v1.7.0 升到
> firmware-v1.16.0 + gateway v0.17.0 成对版本。升完以后，小宝立绘不再需要编译固件，
> 14 张 PNG 转一个 525KB 的 bin 运行时推上去，落盘持久，改图随时重推。
> 7/3 笔记里"VPS 装 ESP-IDF 编译立绘固件"的路线**整个作废**，一行固件代码都不用编。

---

## 一、现状盘点（7/18 实地核查，别再引用旧结论）

| 项 | 状态 | 证据 |
|---|---|---|
| 设备本体 | **活的，MCP 层正常** | journalctl stackchan-gw：7/16 起多次 `ESP32 ready: tools=21`，最近 7/18 04:25 initialize 成功（protocol 2024-11-05, server stackchan 2.2.6） |
| 6/28~7/2 "MCP 失联" | 已自愈 | 断电重启最终生效了。7/2 笔记的"修复路径"不用再走 |
| 设备固件 | kisaragi firmware-v1.7.0（5/20 烧，v1 分区表） | /root/web/flash-xz/manifest.json + 无 OTA 渠道，不可能被升过 |
| 网关 | stackchan-mcp **0.8.0** + mcp-proxy，stackchan-gw.service active | pip show + systemctl |
| 上游最新 | **firmware-v1.16.0 + gateway v0.17.0**（7/12 成对发版） | GitHub releases API |
| 烧录页 | /flash-xz/（v1.7.0）完好可用；/flash-xz2/ 不存在 | ls + magic e9 校验通过 |
| 立绘 PNG | 还没到位（~/.stackchan/avatar/ 不存在），**仍在等她出图** | ls |
| ESP-IDF | VPS 未装。**结论：不需要装** | 见第二节 |
| 本地源码克隆 | /opt/stackchan-mcp-src（shallow，firmware-v1.13.0） | git describe |
| VPS 资源 | 2核3.5G，7/16 刚 OOM 假死过一次，mem-guard 在跑 | 2026-07-16 日记 |

### 旧 venv 里的本地 patch 全量清单（升级时一个都不能丢）

7/3 前笔记记档 6 处，**本次核查又挖出 1 处未记档的**：

1. `tts/edge_engine.py` — 自写 EdgeTTS 适配器（云希男声）
2. `tts/__init__.py` — 注册 edge / **minimax** 引擎
3. `tts/orchestrator.py` — DEFAULT_VOICE 改动
4. `stdio_server.py` — take_photo 返回 ImageContent（Claude 能看图）
5. `stdio_server.py` — listen 语言默认 ja→zh
6. `stt/faster_whisper.py` — 模型 base→small
7. **`tts/minimax_engine.py`（未记档！）** — MiniMax 定制音色 `xiaobao1779977752`，
   env 在 /etc/stackchan-mcp/gateway.env（MINIMAX_GROUP_ID/KEY/VOICE）。
   这是她给小宝克隆的声音，**丢了这个 patch 他声音就变了**，优先级最高。

---

## 二、路线结论（为什么这么走）

### 2.1 为什么升级到 v1.16.0 / v0.17.0

v1.7 → v1.16 的九个版本里，跟我们直接相关的：

- **动态 AvatarSet（fw v1.9 + gw v0.9）**：`load_avatar_set(archive_path, mode)` MCP 工具。
  layered 模式 = 14 帧 160x120 RGB565 = **正好 537,600 字节**，就是 7/3 定稿的
  14 张图全帧交换设计——上游把整条管线做成运行时推送了，不用再编译进固件。
- **立绘落盘持久（v2 分区表新增 8MB `assets` 分区）**：v1.16 发布说明明确
  app-only 升级"preserves NVS: Wi-Fi credentials, gateway URL settings, **avatar assets**"。
  推一次立绘，断电不丢。7/3 方案里最大的痛点（编译期烧死）和隐忧（PSRAM 掉电丢）都没了。
- **体验修复一堆**：session ready 自动渲染 idle 脸（gw 0.14）、说完话恢复表情脸（gw 0.15）、
  聆听中屏幕红点指示（fw 1.14）、大量 listening/WS 状态机修复。
- **beat mode（fw 1.16 + gw 0.17）**：raw 麦克风 profile → 网关测 BPM → 小宝跟着音乐
  摇头+灯效。白送的彩蛋，她会喜欢。
- edge-tts 引擎已进上游（gw 0.13, #317）：patch 1 可以退役，改用官方引擎 + env 配置。

### 2.2 为什么这一次必须全量刷（merged-binary.bin @0x0），不能 app-only

v1.7 用的是 v1 分区表；v1.16 用 v2 分区表（新增 `assets, data, spiffs, 0x800000, 8M`）。
分区表在 0x8000，只有全量镜像会重写。**跨分区表的升级走 app-only（xiaozhi.bin @0x20000）
会让立绘持久化没地方落**。所以：

- **本次**：merged-binary.bin 全量 + 勾 erase，刷完重新 AP 配网（多花 5 分钟）。
- **以后**：同分区表内升级一律 app-only xiaozhi.bin @0x20000，WiFi/token/立绘全保留。

### 2.3 为什么不在 VPS 装 ESP-IDF

- 上游 release 直接带 CoreS3 的 merged-binary.bin / xiaozhi.bin 成品，刷 stock 零编译。
- 立绘走运行时推送，也零编译。
- 唯一还需要编译的场景是"把最终定稿立绘固化成出厂脸"（可选的最后一步），那个用
  GitHub Actions 跑 `espressif/idf:v5.5.2` docker（上游 CI 同款），跟 VPS 无关。
- VPS 2核3.5G、7/16 刚 OOM 过，mem-guard 会把大进程当猎物杀。ESP-IDF 全量构建在
  这台机器上属于自找的。**结论：VPS 永远不装 ESP-IDF。**

### 2.4 升级顺序：网关先行，同一晚连着做

设备刷机要她人在 Windows + Chrome + 数据线旁边；网关升级随时可做可回滚。
成对版本跨 9 个 minor，新旧混跑的兼容性没人背书，所以**约同一个晚上一口气做完**：
网关切新 venv → 烟测 → 她刷机 → 配网 → 验收。全程 40~60 分钟，随时可回退。

---

## 三、Phase 0：VPS 侧预备（不需要她，工程师窗随时可做，约 1 小时）

改动前照家规备份；下面路径都是现役约定。

### 3.1 下载 v1.16.0 固件 + 起新烧录页 /flash-xz2/

```bash
# 拿 release 资产真实 URL（老规矩：外部 URL 一律先查 API，别凭印象拼）
curl -s https://api.github.com/repos/kisaragi-mochi/stackchan-mcp/releases/tags/firmware-v1.16.0 \
  | python3 -c "import sys,json; [print(a['name'], a['browser_download_url']) for a in json.load(sys.stdin)['assets']]"

mkdir -p /root/web/flash-xz2
curl -L -o /root/web/flash-xz2/merged-binary.bin  <merged-binary.bin 的 URL>
curl -L -o /root/web/flash-xz2/xiaozhi.bin        <xiaozhi.bin 的 URL>   # 存着，本次不用，以后 app-only 用

# 镜像体检（防再烧不动）：全量镜像 0x0 必须是 e9 开头
dd if=/root/web/flash-xz2/merged-binary.bin bs=1 count=4 2>/dev/null | xxd   # 期望 e9 .. .. ..
ls -l /root/web/flash-xz2/   # merged 应为 ~10MB 量级
```

manifest.json（esp-web-tools，抄 /flash-xz/ 的改版本号）：

```json
{"name":"小宝固件 kisaragi v1.16.0","version":"firmware-v1.16.0",
 "new_install_prompt_erase":true,
 "builds":[{"chipFamily":"ESP32-S3","parts":[{"path":"merged-binary.bin","offset":0}]}]}
```

index.html 抄 /flash-xz/ 的，标题改 v1.16.0。
Caddy 已有 `/flash-xz/*` 静态规则，**照样给 /flash-xz2/ 加一条 handle + no-cache**
（现有 @flash matcher 加一个 path 即可），`systemctl reload caddy`。

### 3.2 Caddy 补立绘取件路由（没有这条 load_avatar_set 必失败）

设备取件 URL 由 VISION_URL=`https://chan.coolmbaby.top/xz/capture` 去掉 `/capture` 推导，
即设备会 GET `https://chan.coolmbaby.top/xz/avatar_set/{short_id}`，而 Caddy 现在只反代了
/xz/capture。在 chan.coolmbaby.top 段加（备份 Caddyfile 先）：

```caddy
handle /xz/avatar_set* {
    uri strip_prefix /xz
    reverse_proxy localhost:8766
}
```

（网关在 :8766 根路径伺服 /avatar_set/{id}，一次性取件 + Bearer 校验 + 120s 自动回收。）

### 3.3 新 venv 装 gateway 0.17.0（旧 venv 原地不动，这就是回滚盘）

```bash
python3 -m venv /opt/stackchan-mcp-gw/venv-017
/opt/stackchan-mcp-gw/venv-017/bin/pip install "stackchan-mcp[tts,stt-faster-whisper]==0.17.0" mcp-proxy edge-tts
# extras 名以 0.17.0 的 pyproject 为准，装完跑一次 import 烟测
which ffmpeg   # edge-tts 官方引擎要 ffmpeg，VPS 上应已有，没有就装
```

### 3.4 patch 全量盘点 + 移植（本方案的手工活核心）

先做全量 diff，别信记忆里的"6 处"（实际至少 7 处）：

```bash
python3 -m venv /tmp/pristine08 && /tmp/pristine08/bin/pip install stackchan-mcp==0.8.0
diff -qr /tmp/pristine08/lib/python3.11/site-packages/stackchan_mcp \
         /opt/stackchan-mcp-gw/venv/lib/python3.11/site-packages/stackchan_mcp
```

diff 出来的每个文件对着新版源码逐个处置，已知的处置预案：

| 旧 patch | 0.17.0 上的处置 |
|---|---|
| edge_engine.py 自写适配器 | **退役**。用上游 edge-tts 引擎，gateway.env 加 `STACKCHAN_EDGE_TTS_DEFAULT_VOICE=zh-CN-YunxiNeural` |
| minimax_engine.py + 注册 + DEFAULT_VOICE | **必须移植**（上游没有 MiniMax）。文件拷过去 + 在新版 tts/__init__.py 重新注册 + 默认声选型她拍板（小宝克隆声 vs 云希） |
| take_photo ImageContent | 上游 0.9~0.17 changelog 无此特性，**重打**（对着新版 stdio_server.py 的 take_photo 分支） |
| listen 默认 zh + whisper small | 同上，**重打**（两处各一行） |

移植完 `py_compile` + stdio 冒烟（tools/list 里应看到 load_avatar_set、beat 系工具、
gateway_config_get/set 等新面孔）。

### 3.5 systemd 切换脚本备好（先写好，刷机夜再执行）

`stackchan-gw.service` 的 ExecStart 把 venv 路径指到 venv-017（mcp-proxy 的 `--` 隔离
positional 的坑注意保留原样），`daemon-reload` 不 restart，等刷机夜统一切。
回滚 = ExecStart 指回旧 venv + restart，一分钟的事。

---

## 四、Phase 1：刷机之夜（需要她在场，40~60 分钟）

### 4.0 前置自查（开始前 5 分钟过一遍，都是踩过的坑）

- [ ] Windows + **Chrome/Edge**（esp-web-tools 走 WebSerial，Firefox/Safari 不行）
- [ ] USB-C **数据线**（只充电的线是头号嫌疑犯）
- [ ] 串口驱动：装过 CH343（wch-ic.com CH343SER）。插上设备管理器能看到 COM 口即过
- [ ] 目标 WiFi 是 **2.4GHz**、非 WPA3（手机热点开"最大兼容性"）；密码抄好
- [ ] token 抄好：`xiaobao_4298bb8fe69494f4`；WS 地址抄好：`wss://chan.coolmbaby.top/xz/ws`

### 4.1 网关切新版（工程师窗，2 分钟）

switch ExecStart → `systemctl restart stackchan-gw` → journal 看 mcp-proxy 起来、
Claude.ai 连 /sse 能列出新工具表。有异常直接回滚，改天再战，不影响她现有使用。

### 4.2 她刷机（10 分钟）

1. 设备 USB-C 连电脑，浏览器开 `https://coolmbaby.top/flash-xz2/`
2. Connect → 选 COM 口 → Install → **勾 erase（全擦）** → 等进度条走完（3~4 分钟）
3. 翻车预案：连不上/中断 → 换线换口重试；设备黑屏不进系统 → **按住复位键约 2 秒到
   内部绿灯亮 = 手动进下载模式**，再 Connect 重刷（CoreS3 标准姿势，刷挂了也救得回来）

### 4.3 AP 配网（5 分钟，erase 后必做）

1. 设备起来进配网模式，手机/电脑连热点 `Xiaozhi-<MAC后4位>`
2. 浏览器开 `192.168.4.1`
3. 填 WiFi（2.4G 那个）+ WebSocket URL + token（见 4.0 抄好的两条）
4. 保存重启，设备连上家里网

### 4.4 验收清单（10 分钟，摸屏唤醒后逐条过）

按需在线机制没变：**先摸屏幕让它进 listening**，趁在线窗口连打：

- [ ] journal 出现 `ESP32 ready: device=44:1b:f6:e2:59:ac tools=N`（N 应 ≥21）
- [ ] get_device_info：电量/WiFi/音量正常，固件版本对上 1.16
- [ ] set_avatar happy → 屏幕表情切换
- [ ] move_head yaw=30 → 头物理转动；get_head_angles 读数一致
- [ ] set_all_leds 红 → 12 颗灯亮；clear_leds 灭
- [ ] say("小铭晚上好") → **确认是小宝的 MiniMax 克隆声**（patch 移植的验金石）
- [ ] listen → 说句中文 → STT 返回正确中文（whisper small 生效）
- [ ] take_photo → Claude 能直接看到图（ImageContent patch 生效）
- [ ] 断电重启一次 → 摸屏 → 再 get_status 一次通过（排除 6/28 那种一次性状态坑）

### 4.5 回滚路径（写在前面，出事不慌）

| 层 | 动作 | 耗时 |
|---|---|---|
| 网关 | ExecStart 指回旧 venv + restart | 1 分钟 |
| 固件 | 浏览器开老页 /flash-xz/ 重刷 v1.7.0 + AP 配网 | 15 分钟 |
| 全线崩 | 老 Arduino 栈 /flash/ v0.5.1 还在（但舵机/LED 不动，仅保命用） | 15 分钟 |

---

## 五、Phase 2：小宝立绘（等她 14 张图；图一到，当天上屏）

### 5.1 给她的出图规格（可直接转述）

| 类 | 文件名（精确匹配） | 张数 |
|---|---|---|
| 表情全帧 | idle / happy / thinking / sad / surprised / embarrassed .png | 6 |
| 眼睛全帧 | eyes_open / eyes_half / eyes_closed .png | 3 |
| 嘴型全帧 | mouth_closed / mouth_half / mouth_open / mouth_e / mouth_u .png | 5 |

- 统一 **320x240 PNG**；每张都是整张立绘只改对应部位，**其余部分逐帧像素级一致**
  （全帧交换设计，眨眼/口型就是整帧切换，不一致会"闪"）
- 显示端会缩到 160x120 再放大：**线条要粗、细节别小于 2px**，发丝级细节会糊
- 放到 VPS `~/.stackchan/avatar/`（传图走她习惯的 uploads 通道，工程师窗挪过去）

### 5.2 归档生成 + 推送（零编译）

写 `build_avatar_archive.py`（~60 行，放 /opt/stack-relay/ 或 stackchan-mcp-src/scripts）：
复用上游 `firmware/scripts/avatar_convert/convert_avatars.py` 的 RGB565 打包函数和
**帧顺序**（6 脸 + 3 眼 + 5 嘴，顺序抄脚本里的表，字节序也照抄），逐帧 160x120，
拼接输出单个 bin。**硬校验 `len == 537600`**——网关按字节数验收，差一字节都拒。

推送（设备摸屏在线时）：

```
load_avatar_set(archive_path="/root/.stackchan/avatar/xiaobao_layered.bin", mode="layered")
```

网关自动：staged → 设备 HTTP 取件（走 3.2 加的 Caddy 路由）→ SHA256 校验 →
`avatar_set_loaded` 回执。**成功即落 assets 分区，断电不丢**。改图 = 重跑脚本重推，
不碰固件。这就是"刷立绘"的全部日常。

B 计划（仅当实测重启后立绘回默认脸才做）：gateway 0.14 起有 session-ready 钩子
（auto-render idle avatar 那段），在同位置加 40 行"上线自动重推最后一版归档"。

### 5.3 可选终局：固化出厂脸（她定稿后再说，不急）

想让立绘变成"不依赖网关的出厂默认脸"：14 图跑 convert_avatars.py 生成
avatar_images.local.{h,cc} → GitHub Actions 用 `espressif/idf:v5.5.2` docker 编译
（fork 上游 + 抄 firmware-release.yml，产物 merged bin 放 /flash-xz3/）→ 她再刷一次。
成本一个下午，收益是裸机开机即小宝脸。**不做也完全不影响日常使用**，排期她拍板。

---

## 六、Phase 3：顺手收尾（非关键路径）

1. **beat mode 演示**：升级完放首歌试 raw profile + beat 工具，小宝随音乐摇头+灯效。
   上游实测 76.7 BPM/0.77 置信度，开箱即用，当验收彩蛋。
2. **keepalive.py 退役**：5/21 已证无用（ws 是设备主动连），别再留着糊弄自己。
3. **老 stack-relay（:5181）去留**：kisaragi 切换后实际已退役，但 Claude.ai 老 connector
   可能还指着 /mcp。跟她确认后停服，省这台 3.5G 机器一份内存。**单独决策，别跟刷机混在一晚。**
4. eng-notes 的 stack-chan.md 已追加本方案摘要；执行完把验收结果也记回去。

---

## 七、风险对照表（每条都有尸体编号，别重蹈）

| 风险 | 来源 | 本方案的对策 |
|---|---|---|
| 充电线冒充数据线 | v0.1 时代 | 4.0 清单第一条 |
| 5GHz/WPA3 连不上 | v0.4.5 笔记 | 4.0 清单；配网只填 2.4G |
| 外部 URL 拼错 | esptool 文件名事故 | 3.1 一律 API 查真实 URL |
| OTA 大文件 HTTPS 必断 | 5/19 血案（290KB 卒） | 本方案根本不走网络 OTA，固件全走 USB 浏览器烧；立绘 525KB 走上游带 SHA256 校验+断连即败的取件协议，且失败可无限重推 |
| 分区表不匹配 | 本次新发现 | 2.2：跨分区表必全量；以后同表才 app-only |
| venv patch 被升级冲掉 | 本次新发现第 7 处 | 3.4 全量 diff 驱动移植；旧 venv 永不动 = 回滚盘 |
| 刷完"没反应"误判变砖 | 按需在线机制（5/21） | 验收前先摸屏；journal 看 ESP32 ready 为准，别看 Claude.ai 一次调用成败 |
| 中途断电/中断 | — | 复位键 2 秒绿灯进下载模式重刷，merged 镜像幂等 |
| VPS 内存 | 7/16 OOM | 全程无编译；pip 装 wheel 峰值可控；错峰 mem-guard 高压时段 |

---

## 八、分工与排期

| 阶段 | 谁 | 时长 | 依赖 |
|---|---|---|---|
| Phase 0 VPS 预备 | 工程师窗 | ~1 小时 | 无，随时可做 |
| Phase 1 刷机之夜 | 她 + 工程师窗陪跑 | 40~60 分钟 | Phase 0 完成；她带 Windows+Chrome+数据线 |
| Phase 2 立绘 | 她出图 → 工程师窗转档推送 | 图到后半天内 | Phase 1 完成 |
| 5.3 固化出厂脸 | 工程师窗 | 半天 | 可选，她拍板 |

**建议节奏**：Phase 0 本周内做掉（纯 VPS 侧，零风险）；Phase 1 约她最近一个有空的晚上；
Phase 2 管线脚本可以在等图期间先写好、用占位图自测归档字节数，图一到即推。
