# Handoff

[English](README.md) | 中文

一个 Paseo 插件：把当前会话分叉成一个**新的可见会话**，完整对话已经预填在输入框里。

摘要把你真正需要的东西弄丢了：只提过一次的约束、你贴过的报错、你否掉第一个方案的理由。Handoff 带的是 transcript，所以下一个 agent 从上一个真正停下的地方开始，而不是从摘要说它停下的地方开始。

## 它做什么

- 在 composer 里一键从当前会话创建新会话。
- 继承 **provider、model、thinking level、permission mode**。
- 把完整的 user/assistant transcript 预填成可编辑输入。
- 丢掉上一张 handoff 卡，避免 handoff 像传话游戏一样叠起来。

## 为什么不直接摘要

摘要是模型做的有损再编码，而模型不知道你下一步需要什么。短会话摘要够用。真正需要交接的会话，长、乱、半失败，transcript 是唯一还保留原始约束的载体。

卡片故意很无聊：按顺序放 user 和 assistant 文本，别的都不放。工具调用被丢掉，因为它们的输出最先过期，也最让 transcript 没法读。

## 安装

需要 Paseo `>= 0.20.2`（桌面应用，已自带 `paseo` CLI）。

```sh
paseo plugin install https://github.com/fly8848/paseo-handoff
```

然后重启 Paseo，在 composer 里启用 **Handoff**。

本地 checkout 也可以用 `paseo plugin install <path-to-this-directory>`。

## 用法

1. 打开任意一个有历史、你在意的会话。
2. 点 composer 里的 **Handoff** 胶囊。
3. 新会话打开，transcript 已预填，模型设置相同。
4. 想改方向就编辑最后一条消息，然后发送。

## 带过去什么

| 带过去 | 不带 |
|---|---|
| Provider、model、thinking level、permission mode | 工具调用输出和文件 diff |
| 完整 user/assistant transcript | 上一张 handoff 卡 |
| — | 扩展持有的会话级状态 |

## 怎么构建

一个客户端 Paseo 插件。`paseo-plugin.json` 声明它，`index.client.tsx` 注册 composer 胶囊，`client/card.ts` 构建卡片。没有 server 组件，没有网络请求。

```text
paseo-plugin.json   插件清单（id、requirements、zh-CN 文案）
index.client.tsx    composer 胶囊：刷新、取 timeline、创建会话
client/card.ts      纯函数：分页 timeline、渲染卡片
tests/              client/card.ts 的 node:test 覆盖
```

`client/card.ts` 不依赖 React，也不 import Paseo，所以可以离线测试。需要 Node 20 或更新版本，先装一次依赖：

```sh
npm ci          # 安装 devDependencies：TypeScript、React 类型
npm test        # 编译 card.ts，然后 8 个测试
npm run typecheck
```

## 限制

- 卡片最多 40 页 × 200 条。更长的会话保留最新部分，并在卡片里说明。
- 工具调用不带过去。下一个 agent 如果需要上一个写过的文件，会重新读。
- 每个插件实例同时只支持一个 handoff。

## 兼容性

Paseo `>= 0.20.2`，在 `0.20.2` 上测过。其他版本可能能用；manifest 的 requirement 是唯一护栏。

## License

MIT
