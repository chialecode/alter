# ALTER

**A Lifetime of Thoughts, Experiences & Reflections**
一生的思想、经历与反思。

*Another you. Growing with you.*
另一个你，与你共同成长。

## 为什么做 ALTER

我想有一个能用一辈子的地方，记下我在网上看到了什么，在生活里遇见了什么，以及那一刻我是怎么想的。等我忘了，它还能帮我找到当时的原话，想起一段经历，或者重新拾起一个没想完的问题。

我希望 ALTER 成为我每天最常打开的入口。它可以是一个应用，也可以是一组共享记忆、各有所长的工具。随着我的兴趣、工作和生活发生变化，我可以随时为它增加新的能力。

## 我希望它记住什么

假如今天我看到一篇谈风险的文章，随手写下了自己的投资判断。半年后，我在一本历史书里读到一个反例，开始怀疑原来的想法。几年后，即使我已经忘了文章的标题和那本书的名字，仍然可以问 ALTER：

> 我第一次开始改变对风险的看法，是什么时候？

我希望它能找到那篇文章、我当时的批注、后来读到的书页和我做过的决定。即使这些记录分散在浏览器、书架、账本和日记里，我也能沿着它们看清自己的想法是怎样变化的。如果资料只能证明我在某天写下过不同的观点，它就应该告诉我，真正发生转变的时间还无法确定。

## 它怎样陪我成长

- **随手记录**。从网页、对话、阅读和日常经历中留下片段，保留来源、时间和自己的想法。记录时可以先不分类。
- **跨领域回忆**。把金融思考、阅读批注、账单、睡眠、体检、观影和听歌经历放在同一条人生时间线上。允许一条记录同时属于多个主题。
- **让 AI 参与日常**。在我授权的范围内，帮我寻找旧记忆、比较不同时期的观点、提出值得追问的问题，也能通过工具协助我完成行动。
- **持续扩展**。通过插件、数据连接器和独立应用接入新的领域。未来换掉某个工具或 AI 模型，我仍能带走并继续使用自己的记录。

## 另一个我

ALTER 取意于 *alter ego*（另一个自我）和 *alter*（改变）。我希望这个数字分身能够记得过去的我，也给今天的我留下改变主意的空间。

个人数据由我掌握，优先保存在本地，能够导出和迁移。由我决定采集什么、哪些内容可以交给 AI、哪些可以离开设备。原始记录与 AI 的总结和推断分别保存。每次回顾都能返回原始出处，我也可以纠正或删除 AI 对我的理解。

多年以后，我想打开 ALTER，问它一句：

> 那些后来对我很重要的事，最早是从哪里开始的？

## 从一次对话开始

AI 对话是主要的沟通方式。我也可以直接写下一段话，保存到个人资料库。手写笔记是普通的 Markdown 文件，我可以在文件管理器里找到它，用自己喜欢的编辑器继续写。回到 ALTER 时，我能看到哪些笔记变了，具体改了哪几行。

0.1.0 支持 DeepSeek Flash 和 DeepSeek V4 Pro。点击侧栏底部「设置」，在本机填写 [DeepSeek API Key](https://platform.deepseek.com/api_keys)。在对话输入框左下角选择模型，按 Ctrl + Enter 或点击「发送」提交问题。发送包含本次输入和当前对话路径中已完成的问答。点击「对话历史」可按日期浏览，搜索标题、提问和回答。点击「新对话」从空白上下文开始。

鼠标悬停或用 Tab 聚焦消息下方的图标可查看操作名称。

- 点击对话顶部的标题或历史列表右侧的铅笔图标改名，Enter 保存，Esc 取消。分支可以单独命名。
- 提问下方可「编辑提问」后发送，或点击「重新生成」用当前模型再答一次。两种操作都会创建分支，只沿用所选轮次之前已完成的问答。取消编辑可恢复原来的输入。
- 回答下方可复制回答的 Markdown 原文。点击「分支到新聊天」会保留截至该回答的对话，打开独立输入框，发送追问时才请求模型。点击顶部「原对话」可回到分支起点。
- 回答中的代码块可单独复制。生成结束后，标有常用语言的代码块会显示语法高亮。

使用 Flash 时，点击「联网搜索」允许模型在本次回答中按需检索网页。默认关闭，发送后复位。模型实际搜索时会显示状态，返回的引用可在「查看来源」中展开和复制。请求和搜索由 DeepSeek 按账户用量计费。[联网工具说明](https://api-docs.deepseek.com/zh-cn/guides/web_tools)

随手记、草稿恢复、Markdown 资料库和外部修改比对均可离线使用。在「随手记」按 Ctrl + Enter 保存为记录，点击左下角「本地资料库」打开笔记目录。在其他编辑器中修改文件后，回到「最近变更」查看差异。随手记与对话各自保存草稿，只有在对话页主动发送才会请求模型。

在资料库打开一篇笔记，选中原文，点击标题栏的「边读边记」和「引用选中文字」。摘录与来源文件名会追加到随手记的本机草稿。写下想法后按 Ctrl + Enter，ALTER 会新建一条 Markdown 记录，原文仍在阅读区。

### 备份与恢复对话

在「设置 → 本机数据」选择「导出全部对话」，选用新的文件名。明文 JSONL 文件包含已提交的问答、标题、模型名称、时间、回答状态、分支和搜索引用。笔记、草稿、设置和 API 密钥留在原设备。单个备份最大 64 MiB，导出位置需支持硬链接，例如本机 NTFS 目录。

在目标设备选择「恢复对话」，打开备份并确认新增和跳过的数量。已有对话保留本机标题及后续问答。遇到内容或草稿冲突时整批取消，可使用独立空目录恢复。完成后从「对话历史」打开会话，换机后在设置中配置密钥即可继续提问。

- [产品与开发路线](docs/roadmap.md) 描述桌面和手机上的使用场景，以及每个版本怎样验收。
- [桌面设计](docs/design/DESIGN.md) 记录主题、面板布局和键盘操作。
- [技术决策](docs/architecture.md) 记录技术选型、数据归属、记忆来源和跨端边界。
- [仓库约定](AGENTS.md) 说明如何在新电脑上接手开发、配置项目身份和替换托管或 CI 服务。

## 在本机运行

在 Git 工作副本根目录操作。推荐使用 [.node-version](.node-version) 指定的 Node.js 26.15.1 LTS 和 [package.json](package.json) 指定的 pnpm 11.24.0。可用 `npm install --global pnpm@11.24.0` 安装该版本的 pnpm。首个验证平台为 Windows x64，桌面启动和冒烟测试需要图形会话。

```sh
pnpm install --frozen-lockfile
pnpm setup:desktop
pnpm dev
```

首次安装从 npm 获取依赖，第二步准备当前系统和架构的 Electron 运行包。开发服务器只监听回环地址。Windows 上 `pnpm dev` 与安装版默认共用笔记、对话、草稿和密钥，运行前先退出安装版。主题、模型选择等界面偏好由浏览器按页面来源分别保存。关闭开发窗口后再验证构建，两个命令共用 `apps/desktop/out/` 输出目录。

| 根目录命令 | 用途 |
| --- | --- |
| `pnpm check` | 检查 Git 差异、Biome、严格类型、仓库约定和临时资料库读写。可分别运行 `pnpm lint`、`pnpm typecheck`、`pnpm test`。 |
| `pnpm format` | 写入 Biome 的格式化与安全修复。 |
| `pnpm build` | 构建主进程、预加载脚本和 React 页面。 |
| `pnpm test:desktop` | 使用独立临时配置启动上次构建，检查窗口、进程隔离、草稿恢复、保存、主题和文件变化。 |
| `pnpm verify` | 顺序执行常规检查、构建和桌面冒烟测试。 |
| `pnpm package:win` | 在 Windows x64 重新构建并生成安装包和可直接运行的程序目录。 |
| `pnpm verify:win` | 执行 `pnpm verify`，使用同一份构建打包，再启动打包后的程序验证重复启动、草稿恢复、离线保存、摘录与外部变更。 |

### Windows x64 试用

正常关闭窗口后，再次启动会恢复上次的窗口大小、位置和最大化状态。侧栏的展开或收起偏好随当前用户数据目录保存。

按上面的步骤准备依赖和 Electron。等待回答结束、草稿保存后退出 ALTER。首次打包时 electron-builder 需要下载并缓存 7-Zip、NSIS 及其资源。打包命令在本机生成未签名产物。

- 已安装的电脑从干净的 `local` 分支更新。递增桌面版本并提交后，运行 `python scripts/local_install.py install`。脚本检查已装提交和默认资料库，再运行 `pnpm verify:win` 和静默安装。完成后从开始菜单打开 ALTER，核对侧栏版本号和启动结果。使用自定义 `--user-data-dir` 时另行核对该目录的兼容性。
- 只试用解包版本时，运行 `pnpm verify:win`，再用独立的 `--user-data-dir` 运行 `apps/desktop/dist/win-unpacked/ALTER.exe`。复制到其他电脑时一并带上整个 `win-unpacked` 目录。
- 全新电脑经确认没有旧资料后，从干净的 `local` 执行 `pnpm verify:win`，用 `apps/desktop/dist/ALTER-Setup-<版本>-x64.exe` 安装到当前用户。启动一次，核对版本和资料库，再用 `python scripts/local_install.py init` 建立安装基线。卸载配置保留用户数据。

仅首次安装时可在 PowerShell 中静默执行刚验证的安装包。

```powershell
$version = (Get-Content -Raw -Encoding utf8 apps/desktop/package.json | ConvertFrom-Json).version
$setup = Resolve-Path "apps/desktop/dist/ALTER-Setup-$version-x64.exe"
if (Get-Process -Name ALTER -ErrorAction SilentlyContinue) { throw '请先退出 ALTER' }
$installer = Start-Process -FilePath $setup.Path -ArgumentList '/S','/currentuser' -WindowStyle Hidden -Wait -PassThru
if ($installer.ExitCode -ne 0) { throw "ALTER 安装失败，退出码 $($installer.ExitCode)" }
```

当前用户默认安装路径为 `%LOCALAPPDATA%\Programs\ALTER\ALTER.exe`。安装版、解包版和源码启动共用 `%LOCALAPPDATA%\ALTER`，首次启动创建空白资料库。Markdown 文件在 `Vault\Notes`，随手记草稿与变更快照在 `workspace.sqlite`，对话与对话草稿在 `conversations.sqlite`。数据库以明文保存。密钥经系统加密后保存在本机 `deepseek.key`。首次使用对话时在设置中配置密钥。

需要独立的用户数据目录时，复制一份快捷方式，在「目标」的程序路径后追加空格和 `--user-data-dir="<本机专用目录的绝对路径>"`。该参数优先于默认目录。自动化测试使用临时目录、合成密钥和模拟响应。

### 离线与换机

同一平台和架构已缓存固定版本的 pnpm、依赖及 Electron 压缩包时，可用 `pnpm install --offline --frozen-lockfile` 安装，再运行 `pnpm setup:desktop` 和 `pnpm verify`。pnpm 的离线参数仅控制依赖安装。Electron 单独维护下载缓存，缺失时会尝试下载。新设备首次联网准备依赖后即可本地开发和验证。源码、锁文件和工程配置随 Git 同步，项目提交身份按仓库约定逐机设置。
