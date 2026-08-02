# 小宝 · 记忆星系 (Starmap)

把 LMC-5 记忆库渲染成可漫游星系的前端 + 部署包。基于开源组件库
[Eridanus-Multiverse/Observatory-Ridge](https://github.com/Eridanus-Multiverse/Observatory-Ridge) (MIT)。

## 组成

| 文件 | 说明 |
| --- | --- |
| `starmap-dist.tgz` | `npm run build:demo` 产物 (静态站, base=./), 解压即可伺服 |
| `demo-src/main.tsx` | 对 Observatory-Ridge `demo/src/main.tsx` 的改造: fetch `/api/starmap?t=<token>` 真数据 + 中文化 + TokenGate |
| `demo-src/index.html` | 标题/图标/viewport 改造 |

## 线上架构 (VPS)

- **数据适配器**: `/opt/memory-v2/starmap.py` — memory.db (lmc5_memory 577 条 + lmc5_relation 312 条边) → RidgeSnapshot / RidgeGraph / EchoSea 三份 JSON。10 个手工概念行星 (关键词映射表 `PLANETS`, 改概念直接改表, reload 免重启), 未归属记忆漂小行星带。
- **API**: memory-web (5180) `GET /api/starmap?t=<token>`, token 同 mcp-server 门牌, 无 token 403。server.py 备份 `.bak.starmap`。
- **静态站**: `/var/www/starmap` ← 本包解压。Caddy `handle_path /starmap/*` file_server。
- **入口**: `https://coolmbaby.top/starmap/` (首次带 `?t=<token>`, 之后存 localStorage)。

## 重建产物

```bash
git clone https://github.com/Eridanus-Multiverse/Observatory-Ridge && cd Observatory-Ridge
cp <此目录>/demo-src/main.tsx demo/src/main.tsx
cp <此目录>/demo-src/index.html demo/index.html
npm install && npm run build:demo    # Node 20.19+
tar czf starmap-dist.tgz -C demo/dist .
```

## 五个视图 → 数据来源

| 视图 | 吃什么 |
| --- | --- |
| 星系 3D / 星图 2D | snapshot: 概念行星 + 记忆卫星 + 小行星带 |
| 记忆图谱 | graph: 577 节点 + lmc5_relation 边 (kind 加权) |
| 情绪月空 / 情绪星云 | sea: e_valence / e_arousal / x_time / importance |
