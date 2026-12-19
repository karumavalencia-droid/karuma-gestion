# KARUMA PLAY · 独立分支与 Vercel Preview 部署方案

> 目标：在不碰生产数据库、不合并主分支、不正式上线的前提下，让老板用手机在餐厅里验收 KARUMA PLAY。
> 以下每一步涉及推送、建库、改环境变量的操作，都需要老板明确同意后才执行。

## 1. 分支

- 开发分支：`feature/karuma-play`（基于 `main` 的 `4e1a180`，共 4 个提交）。
- 只推送这个分支，并开一个 **Draft Pull Request**，不合并。
- Vercel 会为这个分支自动生成 Preview 网址，形如
  `https://karuma-gestion-git-feature-karuma-play-<账号>.vercel.app`。
- 先在 Vercel → Settings → Git 确认 **Production Branch = main**，这样这个分支永远只会生成预览，不会上线。

## 2. 独立测试数据库（必须）

Preview 绝不能连接生产 Supabase，否则测试时的注册、游戏数据都会写进真实数据库。

1. 在 Supabase 新建一个免费项目，例如 `karuma-preview`（建议区域选欧盟）。
2. 在新项目里按文件名顺序执行 `supabase/migrations/` 下的**全部**迁移文件。Preview 会用到系统的其他页面（登录、预订等），所以这些旧表也要建。
3. 只放测试数据：一个测试管理员账号，不导入真实客人、员工或发票。

本次新增的迁移文件 `20261219010000_club_karuma.sql` **只新建 6 张表**（club_miembros、club_acciones、club_intentos、play_eventos、play_feedback、play_errores），不修改任何现有表。

## 3. Vercel 环境变量（只作用于这个 Preview 分支）

在 Vercel → Settings → Environment Variables 添加变量时，环境选择 **Preview**，并指定分支 `feature/karuma-play`。

**需要设置（全部用测试值）：**

| 变量 | 值 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 测试项目的 URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 测试项目的 anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | 测试项目的 service role key |
| `KARUMA_AUTH_SECRET` | 新生成的随机字符串（不要和生产相同） |
| `CLUB_HASH_SALT` | 新生成的随机字符串 |
| `KARUMA_CLUB_REGISTRO` | `on`（只在预览里打开，用来测试会员注册） |
| `KARUMA_ADMIN_USERNAME` 等登录相关变量 | 测试账号 |

**Preview 里不能有这些变量（防止测试时联系到真实客人或产生费用）：**

`RESEND_API_KEY`、`RESERVAS_GMAIL_USER`、`RESERVAS_GMAIL_APP_PASSWORD`、`TWILIO_*`、`SMS_PROVIDER`、
`RESTOSUITE_*`、`OPENAI_API_KEY`、`BLOB_READ_WRITE_TOKEN`、`CRON_SECRET`、`KARUMA_SYNC_SECRET`、
`PUBLIC_API_KEY`、`INBOX_TOKEN_KEY`

⚠️ **最重要的一步**：逐个检查现有环境变量的作用范围。如果某个生产变量（尤其是 Supabase 的三个）勾选了「Preview」或「All Environments」，Preview 就会继承生产值。必须为这个分支设置测试值覆盖它，或者取消该变量的 Preview 勾选。

## 4. 访问与安全

- 保持 Vercel 的 **Deployment Protection**（预览需要登录 Vercel 才能打开）。在餐厅用手机测试时，可以在 Deployment 页面生成一个 **Shareable Link** 给测试手机使用，测试结束后撤销。
- Vercel 的定时任务（crons）只在生产环境运行，Preview 不会触发 RestoSuite 同步或预订提醒。
- `/play` 已设置 `noindex`，Vercel 的预览网址默认也不会被搜索引擎收录。

## 5. 验收清单（老板用两台手机测试）

1. 打开 `<预览网址>/play?mesa=7`：首页显示「MESA 7」。
2. 打开 `?mesa=40` 和 `?mesa=abc`：不显示桌号，游戏照常可玩。
3. 三个场景各点一次，第一推荐游戏都能开始。
4. 筷子大战：两个人同时用手指点，看双方是否各自得分，有没有误触或页面滚动。
5. 寿司对决：双人模式、对战电脑各玩一局；锁屏再解锁后能继续。
6. 两款双人游戏：音效默认关闭，点 🔇 打开，点 🔊 关闭；退出游戏后不再有声音。
7. 切换到中文、English、Français、العربية，检查显示是否正常。
8. 注册会员（测试手机号），再用同一个号码注册一次：两次提示相同，后台只有一条记录。
9. 后台 `/dashboard/club`：查看统计、标签页筛选、退订、注销、删除。
10. 把 `KARUMA_CLUB_REGISTRO` 改为 `off` 并重新部署：会员入口全部消失，游戏照常可玩。

## 6. 正式上线（需要老板单独批准，本阶段不做）

1. 在**生产** Supabase 执行 `20261219010000_club_karuma.sql`（只新建表）。
2. 生产环境先**不设置** `KARUMA_CLUB_REGISTRO`（会员注册保持关闭），等隐私资料完善后再设为 `on`。
3. 合并 Pull Request → Vercel 自动部署 → 检查 `https://www.karuma.es/play?mesa=1`。
4. 打印 21 张二维码：`https://www.karuma.es/play?mesa=1` 到 `…?mesa=21`。

**回滚方法**：在 GitHub 上 revert 这次合并即可，新建的表不影响现有功能；也可以只把会员注册开关关掉。
