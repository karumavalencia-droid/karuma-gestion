# KARUMA PLAY · 第四版测试报告（预览验收前）

分支 `feature/karuma-play`，共 4 个提交，基于 `main` 的 `4e1a180`。所有工作只在本地完成：没有改动生产数据库、仓库权限、主分支或线上网站。

## 一、本版修改

| # | 要求 | 结果 |
|---|---|---|
| 1 | 桌号只接受 1–21 | `lib/club/config.ts` 定义 `MESAS_TOTAL = 21`。0、22、40、负数、小数、`12abc`、空值都按「未知桌号」处理：游戏照常可玩，统计里记为无桌号。 |
| 2 | 统计写入失败 | 会员注册成功后，如果统计事件写入失败，会先自动重试一次；仍失败就记录到 `play_errores` 表，并写入 Vercel 日志。游戏事件和顾客调查的写入也一样处理。后台新增「数据核对」：按天比较「来自游戏的新会员数」和「注册事件数」，不一致时会提示，同时显示写入错误数量。后台的会员数一律以会员表为准。 |
| 3 | 双人游戏音效 | 用 Web Audio 实时生成音效，不需要额外的声音文件。**每次进入游戏都是静音**，顾客点 🔇 才会打开，而且只对当前这局有效。音量很低。切到后台会暂停，退出游戏会彻底关闭。 |
| 4 | 扩展语言回退英语 | 保留不变。 |
| 5 | 后台统计 | 见第三节。 |
| 6 | 会员注册开关 | 由环境变量 `KARUMA_CLUB_REGISTRO=on` 控制，**默认关闭**。关闭时，页面上所有会员入口都会隐藏，注册接口返回 403「已关闭」，游戏、顾客调查和统计都照常运行。后台会显示开关当前的状态。 |
| 7 | 暂不开发 | 预订时勾选会员、积分、优惠券、福利核销、短信验证都没有开发。 |
| 8 | 分支和预览方案 | 见 `docs/KARUMA_PLAY_PREVIEW.md`。 |

## 二、测试结果

| 测试项 | 结果 |
|---|---|
| 单元测试 `npm run test:club` | **16/16 通过**：手机号、条款同意、注册来源、生日、防机器人、事件白名单、桌号范围、多语言完整性、指标计算、数据核对、营业时段（包括冬令时和夏令时） |
| TypeScript 类型检查（本次改动的文件） | 无错误 |
| ESLint（本次改动的文件） | 无错误、无警告 |
| `next build` 生产构建 | **成功**。构建时有一条 Supabase 库的 Edge Runtime 警告，但原来的 `main` 分支构建时也有，和本次改动无关 |
| 手机浏览器（390×844）· 注册开关关闭 | `?mesa=7` 显示「MESA 7」；`?mesa=40` 和 `?mesa=abc` 不显示桌号；页面上没有会员入口；注册接口返回 403；没有页面报错 |
| 手机浏览器 · 注册开关打开 | 会员入口出现；没有页面报错 |
| 寿司对决 · 音效 | 默认关闭，点击后打开；退出游戏后没有残留声音 |
| 第三版的回归测试 | 三个场景、寿司对决打满5分、筷子大战双指同时得分、中途退出、阿拉伯语从右往左显示、会员表单都正常；统计事件按预期只记一次 |

**还没测试的：** iPhone Safari 和 Android Chrome 真机；需要连接测试数据库的部分（真实写入、后台页面截图、数据核对的实际显示）。这些要等 Preview 部署后用验收清单逐项检查。

## 三、后台统计核对

| 指标 | 状态 | 计算方式 |
|---|---|---|
| 扫码人数 | ✅ | 打开游戏页面的会话数（不是人数：刷新页面算一次新会话） |
| 游戏参与率 | ✅ | 开始游戏的会话 ÷ 全部会话 |
| 完成率 | ✅ | 至少完成一局的会话 ÷ 开始游戏的会话；另外按游戏分别统计 |
| 重玩率 | ✅ 新增 | 开始 2 局及以上的会话 ÷ 开始游戏的会话 |
| 语言分布 | ✅ | 8 种语言 |
| 会员转化率 | ✅ | 来自游戏的新会员 ÷ 看过会员页的会话；以及 ÷ 全部会话 |
| 首次到店比例 | ✅ 改为百分比 | 只统计回答了调查的人 |
| 顾客来源 | ✅ | 7 个选项的分布 |
| 分时段统计 | ✅ 新增 | 按瓦伦西亚时间：24 小时分布、午市/晚市/非营业时段、星期几 |
| 中途退出 | ✅ 新增 | 按游戏统计 |
| 数据核对 | ✅ 新增 | 会员表和注册事件按天对比，以及写入错误数量 |

**还缺的部分和开发方案：**

1. **按「桌次」统计的参与率**（每桌每批客人算一次）
   - 现在的分母是浏览器会话，没有「这桌来了几批客人」的数据。
   - 方案：用预订系统「已入座」（Sentado）的记录作为桌次分母。没预订直接来的客人，需要员工在 Sala 页面记录开台。这要改动现有的预订流程，需要老板批准。
2. **开放日和关闭日的对比**（14天对照实验）
   - 方案：后台加一个「实验日历」，标记每天开放还是关闭，统计按这两组分开显示。工作量小，可以在试运行前做。
3. **消费类指标**（人均饮料、额外消费、用餐时长）
   - 需要 RestoSuite 每张单的明细（桌号、开单/结账时间、商品）。
   - 方案：先确认 RestoSuite 后台能导出什么，再做 CSV 导入，按桌号和时间段跟游戏数据匹配。
4. **按桌号统计**
   - 数据已经在记录，只是后台还没显示。工作量很小。

## 四、上线前仍需老板确认的事项（最少）

1. 同意推送 `feature/karuma-play` 分支，并开 Draft PR（不合并）。
2. 新建一个 Supabase 测试项目，并在 Vercel 为这个分支设置 Preview 环境变量（按 PREVIEW 文档）。
3. 用两台手机按验收清单测试。
4. 正式上线之前：在生产 Supabase 运行建表文件、合并 PR。这两项需要另外单独批准。
5. 打开会员注册之前：提供公司全称（razón social）、CIF 和受理数据请求的邮箱。
6. GitHub 仓库改为私有（老板自己操作）。


## Sushi Blaster (añadido después de v4)

Juego de disparos neón para dos en un solo móvil (o contra el móvil), 45 s.
Id de estadística: `blaster` (añadido a la lista blanca del servidor y al panel).

Comprobado en navegador (Chromium, 390×844, es-ES):
- Escena «Somos dos» → Sushi Blaster recomendado → intro → «Contra la máquina» → cuenta atrás → partida → pantalla de resultado con Revancha/Terminar. Sin errores de JavaScript.
- Dificultad del móvil: sin jugar, el móvil hace ~50 puntos por partida (antes de ajustar hacía 98–155). El móvil no tiene multiplicador de combo; el cliente sí (hasta ×3).
- `npm run test:club`: 17/17 (nuevo test: textos de Blaster en los 5 idiomas extendidos).
- `npx eslint app/play lib/club app/dashboard/club`: sin errores.

Pendiente de probar en móviles reales: dos dedos a la vez (uno en cada mitad), fluidez en un Android antiguo (debe activarse solo el modo ligero), bloqueo de pantalla a mitad de partida y Revancha.
