# dsh-plan-board

给 [DeepSeek Harness](https://github.com/deepseek-ai) 用的会话视图插件：把「任务走到哪个阶段、还剩什么、AI 正在干什么」画成右下角一张**竖向流程图**，你可以在图上改顺序、改措辞、删阶段、加阶段，按「应用」之后 agent 下一轮就直接按你改的走。

<a id="why"></a>
## 它解决什么

一个多阶段任务最容易出问题的地方，不是做不完，是**你想的和 AI 做的不是一回事**，而且中间没有东西让你一眼看出来。这张卡只做三件事：

1. **看清走到哪**——九个阶段里走完几个、现在卡在哪个、下一步是谁；
2. **理清任务逻辑**——每个阶段必须写「做完拿到什么」和「为什么在这个位置」，写不出来就说明这个阶段是虚的；
3. **核对偏差**——计划一旦落到图上，你就能指着某一格说「这一步不对，换成别的」，而不是等到交付了才发现。

<a id="look"></a>
## 长什么样

折叠起来是输入框下方右上角的三行，中间那条小脊线一直可见：

```
● 把「任务走到哪、还剩什么…」            ▾
● 正在做：把细条改成右侧便签
●───●───●──── 2/9 阶段
```

展开就是流程本身，节点之间竖向连线，走完的线是实线：

```
 我 ────────────── 1/3
  │
  ├─ ● frontend   1/2  正在做
  │     改登录重试
  │
  └─ ○ tester     0/1
```

```
 1 ✓ 需求对齐     把「想要什么」说清
 │
 2 ✓ 摸清管线     摸清能挂在哪
 │
 3 ● 造插件       自建宿主半与界面半     0/2
 │   ● 改成浮层
 │      ● 把细条改成右侧便签      ← 运行中的活
 │
 4 ○ 合并任务     任务清单并进同一张卡
```

- 节点颜色即状态：`✓` 成功色、`●` 品牌色且呼吸（正在做）、`○` 中性、`!` 错误色（卡住）；
- 节点右上角的 `0/2` 是这一步做完了几个子步骤；
- 点节点就地展开「做完拿到什么 / 为什么在这个位置 / 每一步」；
- 当前节点下面只列**正在做的那一件 + 接下来几件**，再多就折成一行「还有 N 项待办」——计划在阶段上，活在节点下，不需要单独的任务页；
- 四个页签：进度（流程图）、现状（brief）、**分工**（谁在干什么）、**编辑**（大纲式改计划）；
- **编辑** 页签是大纲式编辑：顶部一条吸顶的改动条：左边 `已改 N 个阶段`（没改动时是 `还没有改动`），右边只有两个动作——`应用`（把改动交给 AI，没改动时是灰的）和 `放弃改动`（只在有改动时出现，丢掉这次的修改回到当前版本）；离开编辑就是点别的页签，所以没有「取消」，而且切页签不会丢掉未应用的草稿。下面每个阶段一行——`⠿` 按住拖动排序、序号、状态点（点一下循环状态）、短名、标题**就地输入**（平时没有边框，悬停才浮出，看着像在读）；右侧 `⌄` 展开这一阶段的细节：做完拿到 / 为什么在这 / 步骤列表（每行 `⠿` 拖动、`1.1` 编号、状态点、标题、悬停出现的 `✕`）/ `+ 步骤`，底部是 `上移 · 下移 · 删掉这个阶段`；一次只展开你在改的那一张卡，所以十个阶段也不会变成一堵墙；删掉的阶段或步骤会在改动条下面留一条 `撤销删除「短名」`，点一下就回来；
- **分工** 页签是一张自上而下的思维导图：最上面是根节点「我 · 主会话」（状态 + `负责 · 正在做 · 几阶段`），往下一条主干，每个智能体一条弧线挂在主干上，每条枝上三片叶子——`负责`（它接的活）、`正在做`（真在跑才高亮）、底部进度条 + `2/5 项`。圆点颜色即状态（蓝=运行中、绿=已完成、灰=待办/待命），根节点下一行汇总「运行中 1 · 待办 3 · 已完成 8」；**没派活的智能体不画**（空分支不是分工），默认只展开 5 条，其余折成「还有 N 个 · 展开」。
- 卡片可以**按住标题栏拖到任意位置**，位置记在浏览器里，刷新后还在；
- 嫌它碍事就点右上角 `▫` **收成一颗小点**（只留状态灯和 `3/10`），点一下又展开；点标题栏则是收成一条安静的横条。

<a id="install"></a>
## 安装

**推荐：交给 agent 装。** 在 DSH 里说一句「安装 `github:Alaraby527/dsh-plan-board` 这个插件」，它会走插件管理器装好并重启。

**手动装**（profile 目录通常是 `~/.dsh/profiles/desktop/`）：

```bash
# 1. 把仓库放进 profile
git clone https://github.com/Alaraby527/dsh-plan-board.git ~/.dsh/profiles/desktop/vendor/dsh-plan-board

# 2. 让 profile 依赖它
#    package.json → dependencies 里加
#    "dsh-plan-board": "link:./vendor/dsh-plan-board"
#    package.json → dsh.profile.bundles 末尾加
#    "dsh-plan-board"

# 3. 建好 node_modules 链接并重启 DSH
ln -s ../vendor/dsh-plan-board ~/.dsh/profiles/desktop/node_modules/dsh-plan-board
```

要求 DSH `>= 0.2.2`：这个版本才支持 `stateSchema + wire` 的会话投影注册，旧版插件接口上不来。

<a id="tools"></a>
## 给 agent 的四个工具

| 工具 | 干什么 |
| --- | --- |
| `plan_board_set` | 发布/更新计划：`oneLine` + `stages[]`（`short` 两个到五个字、`title`、`output` 做完拿到什么、`why` 为什么在这个位置、`steps[]`、`status`）+ `order[]` |
| `plan_board_get` | 读回当前计划（你手改过的版本也算在内） |
| `brief_set` | 写「项目此刻的事实」：一句话 + 分节的事实条目（`ok/warn/risk/info`） |
| `brief_get` | 读回当前 brief |

装上之后会向系统提示注入一小段使用说明，agent 不用被告知就会在多步任务开始前发布计划、在计划移动时更新它。

<a id="how"></a>
## 它怎么做到的

DSH 的会话视图有一个别扭的地方：**右下角浮层插槽 `shell.overlay` 拿不到会话投影**（它的插槽 props 里没有 `useProjection`），而拿得到投影的 `conversation.input.dock`（输入框上方那一行）又必须是常驻的、会占地方。两边都不能单独满足需求，所以分成两半：

```
宿主半 (lib/index.js, lib/model.js)
  plan_board_set/get, brief_set/get  ──┐
  会话投影 planboard + brief ──────────┤
  webServer GET /dsh-plan-board/state ─┘
         │                      │
         │                      └─→ ~/.dsh/plan-board/<sessionId>.json
         │                            （回显磁盘副本，用户手改也能接住）
         ▼
界面半 (lib/client.js)
  conversation.input.dock 里放一个**不渲染像素的探针**
        └→ 订阅会话投影，写进模块级 store
  shell.overlay 里那张卡订阅 store 渲染（浮动、不占流）
```

探针是零像素的（`return null`），dock 那一行照旧由内建 todo 占着；卡片浮在右下角，可以关。**内建 todo 面板默认隐藏**（`section.todos` 被覆写），因为任务已经并进这张卡了。

<a id="data"></a>
## 数据放在哪

- 会话内：两条投影（`planboard`、`brief`），走状态同步，不可序列化；
- 会话外：`~/.dsh/plan-board/<sessionId>.json`，每 4 秒回拉一次，用来接住你在网页上手动改的顺序——下一轮 agent 读到的就是改过的版本；
- 没有数据库、没有网络请求。

<a id="limits"></a>
## 已知限制

- 卡片固定在右下角、宽 330px，没有做拖拽和缩放；
- 一个会话一张卡，不跨会话汇总（多 agent 的总览是另一件事）；
- 改了 `lib/client.js` 需要刷新浏览器才看得到（client-hmr 会推新 bundle，但要刷新页面）。

<a id="dev"></a>
## 开发

```bash
node --check lib/index.js lib/model.js lib/client.js
```

```
dsh-plan-board/
├── package.json          # dsh.bundle → config/cordis.patch.yml；dsh.client.inject → 会话视图
├── config/cordis.patch.yml
└── lib/
    ├── index.js          # 插件入口：配置校验、投影注册、工具、存盘路由、系统提示
    ├── model.js          # zod schema + 投影归约
    └── client.js         # 浏览器半：探针、浮层、流程图、拖动与收点、CSS
```

改完之后如果不重启 DSH，宿主半不会重载；界面半刷新页面即可。

样式表是随模块一起热更新的：`ensureStyles()` 按 `data-plugin` 找到已有的 `<style>` 并覆写
`textContent`，而不是「没有才插入」。否则热更新只换组件不换样式表，界面会半新半旧
（新 DOM 套旧规则，看起来就是「排版全乱」）。编辑页的类名统一用 `pb-e-` 前缀，避免和
进度页共用的 `.pb-line` / `.pb-dot` 等互相污染。

<a id="license"></a>
## License

MIT
