# 双页（shuangye）

双页是一组放在同一处的个人记录工具：一面记录自己的节奏，一面整理每月的收入与到期应还。打开根入口后，可以通过滚轮、拖动或方向键，在左右排列的 3D 堆叠卡片之间切换。

## 入口与页面

- 根入口 `index.html`：内置 10 张卡片按左右方向的 3D 堆叠排列、首尾相连循环，奇数位是“节奏记录”，偶数位是“记账”（1 节奏记录、2 记账、3 节奏记录……10 记账）。当前卡片在正中前方，其余卡片向左右两侧退后堆叠并带透视倾斜，第 10 张之后接回第 1 张。页面不显示底部“进入”按钮和上下切换按钮，轮播区自动放大并铺满剩余屏幕；整页固定在一屏内、不产生页面滚动条；支持鼠标滚轮上下滚动、左右拖动卡片和方向键，滚轮或拖动每格切换一张，点击最前面的卡片即可打开对应功能。
- `lulema.html`：节奏记录页（沿用原文件名）。
- `ledger.html`：手动记账页。
- 三个页面共用同一个站点范围和离线缓存，但各自使用独立的数据模型和本机状态。

## 节奏记录

页面提供两种手动状态：记录一次（`reset`）与克制（`restrained`）。

- 两种状态都可以在同一天添加多条记录；每条记录保留独立的发生时间，支持修改分类、修改时间、删除和补记，不接受未来日期或发生时间。
- 平稳日仍是自动状态：从首次记录起，某天没有“记录一次”就算平稳日，也可以主动记录“克制”。
- “克制”是独立、显式保存的记录。统计时它按平稳日处理：计入统计天数和未记录日占比，在日历中保留单独标记，但不会增加记录次数，不进入次数图表，也不会重置连续平稳天数或蓄能计时。
- 如果同一天同时有“记录一次”和“克制”，当天仍归为“记录一次”，不会同时算作平稳日。
- 统计从第一次手动记录（任一种状态）的日期开始，到今天为止，包含今天；首次记录之前的日期不纳入统计。
- 统计支持年份 → 12 个月 → 月内 4 个周段 → 每天逐层下钻。周段固定为 1–7 日、8–14 日、15–21 日、22 日至月底；次数只统计“记录一次”（`reset`）。
- “节奏蓄能站”只跟随最近一次“记录一次”或手动起点计时；“克制”不会重新开始计时。蓄能比例不是身体健康评估。
- 本机自动保存、JSON 导出和导入、手机和电脑布局、PWA 安装及离线使用。

## 记账：手动录入与月度分析

- 分类完全手动创建，分为两类：收入分类（例如工资、奖金）和到期应还分类（例如花呗、美团月付、信用卡）。分类可以改名；已经记过账的分类不能删除，未使用的分类可以删除。
- 每个月、每个分类维护一条金额记录；金额按元填写，最多两位小数，在内部按分保存。可以随时修改或删除，删除会保留同步删除标记。
- 月度汇总显示本月收入、本月到期应还、收入减应还，并按分类展示金额和占比。
- 可以选择任意分类查看环比（对比上月）和同比（对比去年同月），同时显示该分类近 12 个月的趋势。
- 没有录入和录入 0 元会分开显示；上期没有数据时显示“暂无可比较数据”；上期为 0 且本期大于 0 时显示“新增”；上期为 0 且本期也为 0 时显示“持平”。
- 不包含还款日历、提醒、自动读取账单或账单 App 对接。
- 记账也有自己的 JSON 导出、导入合并和可选云端同步。

## 同步：一把密钥，两份独立数据

- 节奏记录和记账使用同一把用户密钥（`lu_` 开头）和同一个 Worker 地址。
- 在节奏记录的同步设置中连接后，打开记账的同步设置会带入同一把密钥，点击连接即可；也可以在记账中直接填写相同的密钥。
- 记账接口不会收到原始密钥：前端用 WebCrypto HMAC-SHA256 按固定标签派生出一把 `lf_` 开头的记账专用凭证。服务端只接受派生凭证访问记账接口；原始密钥无法访问账本，派生凭证也无法访问节奏记录接口。
- 两边在 D1 中使用完全独立的数据表、校验规则、合并逻辑和本机存储键。记账的云端连接单独保存，断开记账连接不会影响节奏记录。
- 这里做的是访问权限与数据空间隔离，不是端到端加密。Cloudflare 账户的管理者仍可读取 D1 数据；同一源站的脚本若被攻破，也不在隔离范围内。

## 本机存储与隔离

- 节奏记录状态：`shuangye:state:v1`
- 节奏记录云端连接：`shuangye:cloud:v1`
- 记账状态：`shuangye:ledger:state:v1`
- 记账云端连接：`shuangye:ledger:cloud:v1`（只保存派生凭证）
- 离线缓存前缀：`shuangye-shell-`
- Worker 名称：`shuangye-api`，D1 名称：`shuangye`。`worker/wrangler.jsonc` 已填入本项目的 D1 UUID；如果复制本项目另建实例，请换成你自己新建的 D1 的 UUID。
- 旧的 `lulema-v2:*` 本机存储键会在首次读取时自动迁移到新键，已录入的记录不会丢失；旧键保留作只读备份。

如果沿用更早版本的数据，请先在旧项目中导出 JSON，再到节奏记录的“同步与备份”中导入。旧项目不要与双页连接同一份 D1 数据；备份格式为 v3，旧版页面无法识别“克制”（`restrained`）状态。

## 本机预览

安装 Node.js 22 或更高版本，在项目目录执行：

```powershell
npm ci
npm run dev
```

打开 `http://127.0.0.1:4174/shuangye/`，先看到左右 3D 堆叠卡片入口；也可以直接访问 `lulema.html` 或 `ledger.html`。旧本地路径 `/lulema-v2/` 会重定向到这里。测试：

```powershell
npm test
```

没有配置云端地址时，所有记录只保存在当前浏览器。清除浏览器网站数据会删除本机记录，请导出备份或连接云端。

## 发布到 GitHub Pages

1. 新建独立仓库，例如 `shuangye`，把项目提交到该仓库的 `main` 分支。不要与其他项目共用仓库。
2. 在新仓库的 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 在 **Actions** 中运行 `Deploy website to GitHub Pages`，或向 `main` 推送一次变更。
4. 部署后网址通常为 `https://你的用户名.github.io/shuangye/`。如果用户名或仓库名不同，请同步调整 Cloudflare 的 `ALLOWED_ORIGINS`。

部署流程会先测试，再生成静态站点；Worker 源代码和测试不会上传到 Pages。

## 配置新的 Cloudflare Worker + D1

如果要另行部署一份实例，需要你自己的 Cloudflare 账号。请为这个项目创建独立的 D1，不要填其他项目的数据库 UUID。

```powershell
npm ci
npx wrangler login
npx wrangler d1 create shuangye
```

将返回的数据库 UUID 填进 `worker/wrangler.jsonc` 的 `database_id`，保持 `binding` 为 `DB`、`database_name` 为 `shuangye`。`ALLOWED_ORIGINS` 已包含 `https://dl-xuyongqing.github.io` 和本地预览来源；域名变化时按实际域名修改，多个来源用英文逗号分隔。

先建表和升级 Worker，再发布网页：

```powershell
npm run db:migrate
npm run worker:deploy
```

数据库迁移依次为：

- `0001_initial.sql`、`0002_multiple_records.sql`：旧版记录基础和独立记录表。
- `0003_restrained_records.sql`：允许 `restrained`（克制）状态，并保留已有记录。
- `0004_ledger.sql`：新增记账分类和月度金额记录表，与节奏记录表完全分离。

发布后访问 Worker 地址的 `/api/health`，应返回 `{"ok":true,"service":"shuangye"}`。打开任意页面的同步设置，填写 Worker 根地址；生成或填入密钥后连接并同步。节奏记录使用原始密钥，记账使用同一把密钥派生出的独立凭证。

同步密钥是随机访问凭证，仅经 HTTPS 请求的 `Authorization` 头发送；数据库存的是实际收到凭证的 SHA-256 摘要作为空间标识。不要把个人密钥写入 `config.js` 或提交到仓库。没有邮箱或找回机制，遗失密钥后无法找回对应云端空间。

记录会在修改后、联网后、回到页面时及页面打开期间每分钟尝试同步。记账页会把短时间内的连续修改合并发送（停止修改约 2 秒后），并让自动同步距上一次尝试至少间隔 30 秒；修改仍会立即保存在本机，界面会显示“待同步”，手动“立即同步”不受该间隔限制。

## 本机调试云端

填好你自己的 D1 UUID 后，在独立终端执行：

```powershell
npx wrangler d1 migrations apply shuangye --local --config worker/wrangler.jsonc
npm run worker:dev
```

网页填入 Wrangler 输出的本机地址（通常为 `http://localhost:8787`）。只有 localhost / 127.0.0.1 允许 HTTP，正式服务必须使用 HTTPS。

## 文件结构

```text
index.html                  左右 3D 堆叠卡片功能入口
entry.css / src/entry.js    入口样式与切换交互
lulema.html                 节奏记录页（沿用原文件名）
src/app.js                  记录交互、本机状态和同步
src/model.js                记录模型、统计、备份与合并
src/charts.js               记录次数图表
ledger.html                 记账页面
ledger.css / src/ledger.js  记账界面、交互、汇总和同步
src/ledger-model.js         记账分类、金额、汇总、同比环比与合并
src/ledger-storage.js       记账本机存储与连接配置
src/ledger-cloud.js         同密钥派生记账凭证和账本同步请求
src/sync-scheduler.js       记账自动同步的防抖与最小间隔调度
src/storage.js              节奏记录本机存储与共用连接配置
src/cloud.js                节奏记录云端请求
styles.css                  节奏记录页样式
assets/                     自绘图标
sw.js                       三页共用的离线缓存
worker/index.js             Worker 入口
worker/api.js               记录与记账接口、访问校验和数据库读写
worker/wrangler.jsonc       Cloudflare 配置
worker/migrations/          D1 数据表与升级
scripts/                    本机静态服务和构建脚本
tests/                      模型、图表规则、密钥派生和真实 SQLite 接口测试
.github/workflows/pages.yml 自动测试及 Pages 部署
```

更新离线缓存时同时修改 `sw.js` 中的 `VERSION`。前端不引用第三方字体、统计脚本或作者服务。
