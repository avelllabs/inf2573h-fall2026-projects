# 手机 ↔ 网页同步：所有要做的事

**目标：** 手机 app 和网页用同一个 Google 账号登录后，看到同一个花园和同一个 Materials 书架。在一边加的照片、PDF、语音、笔记，另一边也能看到。

**分工：**

| 谁 | 管什么 | 要做的 |
| --- | --- | --- |
| **同学** | Supabase 后台 | 第 1 节 |
| **Sylvia** | Google Cloud、手机 app 配置 | 第 2、3 节 |
| **一起** | 测试 | 第 4 节 |
| **Claude** | 代码 | 第 5 节（基本做完了） |

> **这些东西不要发给任何人，也不要贴给 Claude：**
> - Supabase 的 secret key（`sb_secret_…`）、`service_role` key、数据库密码
> - Google 的 client secret
>
> 唯一可以私聊转发的是 Supabase 的 **publishable key**（`sb_publishable_…`）。它本来就打包在网站里，任何人都看得到。

---

## 已经确认好的（11 月 19 日核对，不用再动）

- ✅ Supabase 里有表 `bloom_gardens`、函数 `save_bloom_garden`、私有桶 `bloom-materials`，读、上传、更新、删除四条权限规则都在。
- ✅ 手机登录的跳转地址 `bloom://auth-callback` 已经加过了。
- ✅ 项目是 Supabase 免费版，单个文件最多 50 MB。决定：**留在免费版**。网页和手机的视频上限都改成 50 MB，代码已经改好。
- ✅ MCP 要用的 OAuth Server 现在是关着的。保持关闭，等以后做 MCP 再开（见 1.4）。

---

## 1. 同学：Supabase 后台

项目：`yvznqujfxhaxdgpyuowz`。菜单名都按后台的英文写。

### 1.1 改 Site URL ✅ 已完成（11 月 19 日）

- [ ] 打开 **Authentication → URL Configuration**。
- [ ] 把 **Site URL** 从 `https://inf2573-group-two-inf2573-group-two.vercel.app/` 改成 `https://inf2573-group-two.vercel.app`，然后点 **Save**。
- [ ] **Redirect URLs** 列表不用动。

**为什么改：** 现在这个地址被 Vercel 的登录墙挡着，普通用户打不开。`inf2573-group-two.vercel.app` 才是对所有人开放的正式网址。以后做 MCP 时，授权页地址就是 Site URL 加路径，所以早晚要改。

**为什么不会出问题：** 网页、手机 app 和旧的 Capacitor 版登录时，都自己指定了回来的地址，不会用到 Site URL。

### 1.2 把 publishable key 私聊发给 Sylvia ✅ 已完成（11 月 19 日）

- [ ] 打开 **Project Settings → API Keys**，复制 `sb_publishable_…` 开头的那个，私聊发给 Sylvia（微信或 Slack）。
- [ ] **只发这一个。** 同一页上的 secret key 不要发。

### 1.3 测试时帮忙看一眼（第 4 节测删除那一步）

- [ ] Sylvia 在手机上删掉一张照片以后，打开 **Storage → bloom-materials →（Sylvia 的 user id 文件夹）**，确认那个文件也没了。
- [ ] 全部测完后，在同一个桶里看看有没有上传到一半断掉、留下来没人用的文件。有的话手动删掉。

### 1.4 打开 MCP 连接 ✅ 已完成（11 月 19 日，Claude 从外面核对过：已开启，带动态注册）

MCP 连接的意思是：用户可以在自己的 AI（比如 Claude、ChatGPT）里读写自己的 Bloom 花园。代码已经写好了，说明在 [mcp.md](mcp.md)。

**一定要等网站上的授权页 `/oauth/consent` 上线以后再打开。** 先打开的话，用户会跳到一个不存在的页面。上线后 Sylvia 会通知你。

- [ ] **Authentication → OAuth Server**：打开 OAuth 2.1 server。目前是 beta 版，免费版也能用，不另外收费。
- [ ] 同一页的 **Authorization Path** 填 `/oauth/consent`。
- [ ] 同一页打开 **dynamic client registration**（动态注册客户端），这样 AI 可以自己来注册。
- [ ] 看一眼 JWT 签名密钥是不是 RS256 或 ES256。**先别自己切换**，切换会影响已经登录的人，到时和 Sylvia 一起看。

---

## 2. Sylvia：Google Cloud

### 2.1 测试用户（现在做）

- [ ] 打开 Google Cloud Console → **Google Auth Platform → Audience**。
- [ ] 看 **Publishing status**：
  - 如果是 **Testing**，只有 **Test users** 名单里的 Google 账号能登录。点 **+ Add users**，把这些人加进去：
    - 自己的 Gmail
    - 管 Supabase 的同学（如果他也要登录测试）
    - 参加用户测试的人
  - 名单最多 100 人。人多，或者想让任何人都能登录的话，可以考虑改成 **In production**。我们只用了邮箱和名字这种基本权限，但改之前先看清页面上关于审核的提示。
  - 如果已经是 **In production**，这一步就不用做了。

**怎么知道没加对：** 登录时 Google 显示 "Access blocked" 或 "app has not completed verification"，就是这个账号不在名单里。

### 2.2 确认 Google 回调地址（现在做，只是看一眼）

- [ ] 打开 **Google Auth Platform → Clients**，点网页用的那个 OAuth client。
- [ ] 确认 **Authorized redirect URIs** 里有 `https://yvznqujfxhaxdgpyuowz.supabase.co/auth/v1/callback`。
- 网页的 Google 登录已经能用，所以应该已经在了。**不要改别的，也不要把 client secret 发给任何人。**

### 2.3 以后做 MCP

Google Cloud **不需要改**。用户还是通过 Supabase 用 Google 登录，走的是同一个回调地址。

---

## 3. Sylvia：手机 app 配置 ✅ 已完成（11 月 19 日，Claude 填好了 Sylvia 电脑上的文件）

`native/Config.xcconfig` 只在你自己电脑上，不会进 git。

- [ ] 在终端复制一份模板：

  ```bash
  cp ~/Desktop/UofT/Fall2026/INF2573_AI/Group/native/Config.example.xcconfig ~/Desktop/UofT/Fall2026/INF2573_AI/Group/native/Config.xcconfig
  ```

- [ ] 用文本编辑打开它：

  ```bash
  open -e ~/Desktop/UofT/Fall2026/INF2573_AI/Group/native/Config.xcconfig
  ```

- [ ] 把最后两行改成下面这样，然后保存：

  ```
  SUPABASE_HOST = yvznqujfxhaxdgpyuowz.supabase.co
  SUPABASE_KEY = （粘贴同学发来的 sb_publishable_ 开头的 key）
  ```

  注意 `SUPABASE_HOST` **不带** `https://`。

- [ ] 告诉 Claude "填好了"。Claude 会重新编译，在模拟器里打开 app。

---

## 4. 一起测（第 1、2、3 节都做完以后）

手机和网页都用**同一个 Google 账号**。手机可以是模拟器，也可以是真手机。

| # | 做什么 | 应该看到 | 谁 |
| --- | --- | --- | --- |
| 1 | 手机点 **Continue with Google** 登录 | 看到和网页一样的花园 | Sylvia 登录（密码自己输） |
| 2 | 手机：Today → **Materials** → 加一张照片，等出现 "Garden saved" | 网页刷新 Materials 页后，照片出现，能打开 | Sylvia |
| 3 | 网页：Materials 传一个 PDF | 手机在 Materials 页下拉刷新后，PDF 出现，能打开 | Sylvia |
| 4 | 手机：录一段语音备忘 | 网页上能播放，也能看到文字稿 | Sylvia |
| 5 | 手机：传一段 1 到 2 分钟的视频 | 手机会自动压小，网页上能播放 | Sylvia |
| 6 | 手机：删掉第 2 步那张照片 | 网页上也没了；Supabase 存储里也没了 | Sylvia 删，同学看存储（1.3） |
| 7 | 网页：传一个超过 50 MB 的视频 | 显示出错提示，不会假装成功 | Sylvia |
| 8 | 换另一个 Google 账号登录 | 看不到 Sylvia 的任何东西 | 同学（或另一个测试用户） |

哪一步不对，截图发给 Claude，并说明是第几步。

---

## 5. Claude：代码

- ✅ 手机 app 加了 Materials 书架，和网页共用同一个书架（已经推到 main）。
- ✅ 网页和手机的视频上限从 200 MB 改成 50 MB，配合 Supabase 免费版。**还没推。**
- ✅ 手机传视频时自动压缩（还没推）：
  - 30 秒以内用 1080p，1 分钟以内用 720p，更长的用 540p。
  - 压完还超过 50 MB 就再降一档，最后还是太大才提示。
- ✅ 测试通过：手机逻辑 29 个，网页 58 个；app 能编译。
- ⏳ 第 4 节测完以后再推到 main。推上去以后，正式网站的视频上限会马上变成 50 MB。
- ✅ MCP 连接的代码写好了（还没推）：
  - 网站的 `/api/mcp`、授权页 `/oauth/consent`、设置里的 "Use Bloom from your AI"、隐私政策补充。
  - AI 可以读今天的步骤和想法，种想法，加、改、勾选步骤；不能删除任何东西，也打不开照片和文件。
  - 10 个新测试通过。说明在 [mcp.md](mcp.md)。
- ⏳ 推上线以后，通知同学做 1.4；然后 Sylvia 在 Claude 里加上这个连接试一次。
