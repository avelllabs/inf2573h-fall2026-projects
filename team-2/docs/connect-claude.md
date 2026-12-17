# 用 Claude 连上你的 Bloom 花园

连好以后，你可以直接在 Claude 里说"我今天在 Bloom 里要做什么""把这个想法种进 Bloom，拆成几个小步骤""把买面粉那一步勾掉"。Claude 会去读、去改你自己的 Bloom 花园，网页和手机 app 上马上就能看到。

**大约 3 分钟。**

> ✅ 11 月 19 日起可以连了：网站已经上线，Supabase 的 OAuth Server 也打开了。

---

## 0. 先准备好

- [ ] **有 Bloom 账号：** 在 https://inf2573-group-two.vercel.app 用 Google 登录过一次。如果 Google 提示 "Access blocked"，把你的 Gmail 发给 Sylvia，她会加进测试名单。
- [ ] **你的 Claude 账号能加自定义连接器：**
  - 个人账号（Free、Pro、Max）都可以。Free 最多只能加 1 个自定义连接器。
  - 如果你用的是学校或团队的 Claude（Team / Enterprise），只有管理员能加，要请管理员加。

---

## 1. 在 Claude 里加上 Bloom（选一种）

### 方式 A：Claude 网页版或桌面 app 的聊天（推荐）

1. 打开 **Customize → Connectors**，也可以直接打开 https://claude.ai/customize/connectors 。
   - 注意：不在 Settings 里。
2. 点 **+ Add**，选 **Add custom connector**。
3. 填写后点 **Continue**：
   - **名字：** `Bloom`
   - **URL：** `https://inf2573-group-two.vercel.app/api/mcp`
4. 确认它识别出的登录设置，再点 **Continue**。
5. **Authentication** 选 **Sign in now**，然后点 **Add**。
6. 浏览器会打开 Bloom 的授权页，接第 2 步。

### 方式 B：Claude Code

1. 在终端运行：

   ```bash
   claude mcp add --transport http bloom https://inf2573-group-two.vercel.app/api/mcp -s user
   ```

2. 打开 Claude Code，输入 `/mcp`，选 **bloom**，选登录（Authenticate）。

---

## 2. 在 Bloom 的页面上点 "Allow"

1. 浏览器会打开一个 Bloom 页面，标题是 **Connect Claude to your garden?**
2. 如果还没登录，点 **Continue with Google**。登录后会自动回到这个页面。
3. 看一眼上面写的 **Signed in as** 是不是你自己的账号。不是的话，点 **Use another account** 换一个。
4. 点 **Allow**，会自动回到 Claude。

页面上会写清楚 Claude 能做什么：

| Claude 能做 | Claude 不能做 |
| --- | --- |
| 看你的想法、步骤和今天的清单 | 删除任何东西 |
| 读 Materials 里的笔记和语音转的文字 | 打开你的照片和文件 |
| 种新想法、加步骤、改提醒、勾选完成 | |

---

## 3. 试一下

在 Claude 里新开一个对话。点对话框左下角的 **+** → **Connectors**，确认 Bloom 的开关是开着的。然后说：

1. "用 Bloom 看看我今天要做哪些步骤。"
2. "把'给奶奶的生日做一本相册'种到 Bloom 里，拆成 3 到 5 个小步骤，第一步明天早上 9 点提醒我。"
3. "把'买相册'那一步标成完成。"

每一步之后，打开 Bloom 网页或手机 app 刷新一下，看变化有没有出现：
- 新想法在花园里；
- 步骤在想法页面里；
- 勾掉的步骤会给花浇水。

Claude 每次要动你的花园之前会先问你，看清楚再点允许。

**小提示：**
- Bloom 默认按**多伦多时间**算"今天"。你不在多伦多的话，跟 Claude 说一句"我在某某时区"。
- 提醒时间要说清楚日期和几点，比如"明天早上 9 点"。

---

## 4. 断开连接

- **在 Bloom 里：** **Settings → Use Bloom from your AI**，在 Connected 里点 **Disconnect**。
- **在 Claude 里：** **Customize → Connectors** 里，在 Bloom 旁边点 **⋯ → Remove**。Claude Code 用 `claude mcp remove bloom -s user`。

---

## 5. 出问题了怎么办

| 看到什么 | 原因 / 怎么办 |
| --- | --- |
| 点 Connect 后出现错误，或者写着 "OAuth server is disabled" | 截图发给 Sylvia，可能是 Supabase 的设置被改动了 |
| Google 显示 "Access blocked" | 你的 Gmail 不在测试名单里，发给 Sylvia |
| Bloom 页面写 "This request has expired or was already answered" | 回到 Claude，重新点一次 Connect |
| 点了 Allow，Claude 还是连不上 | 截图发给 Sylvia（可能是 Supabase 的签名设置问题） |
| Claude 说 "Bloom couldn't finish that" 之类 | 等几秒再说一次；一直不行就截图 |

**帮忙测试的话，请记下：**
1. 你对 Claude 说了什么；
2. Claude 做了什么、回了什么；
3. Bloom 里实际变成了什么样。

有截图最好。

---

**隐私：** 只连你**自己**的 Bloom 账号。Claude 读到的内容（想法、步骤、笔记）按你的 Claude 账号条款由 Anthropic 处理。不想让 Claude 看到的内容，就不要连，或者随时断开。
