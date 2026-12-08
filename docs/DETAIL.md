# LLM 指令兜底

给 Responses API 请求补一个默认的 `instructions` 字段。

## 它解决什么问题

OpenAI 的 Responses 协议里，系统提示词有两条合法路径：顶层 `instructions` 字段，或者 `input` 数组里一条 `role: "system"` 的消息。两种写法官方都接受。

但一些 OpenAI 兼容网关把 `instructions` 当成**唯一**入口：请求里没有这个字段时，就自动补上自己的系统提示词，而且**不检查 `input` 里是否已经有 system 消息**。结果客户端自己的系统提示词和网关补的那份同时存在，模型面对两套身份和行为规范。

本插件在请求出站前补一段中性的 `instructions`，网关随即走"用户已提供"的分支，不再注入自己的那份。

## 拦截范围

只改同时满足以下三条的请求：

- 主机名在 `hosts` 配置里
- 路径以 `/responses` 结尾
- HTTP 方法为 `POST`

请求体不是字符串、不是合法 JSON、或者已经带有非空 `instructions` 时，一律原样放行。任何内部异常都会被捕获并退回原样转发，不会挡掉请求。

**响应、流式分片、错误全部透传**，插件只读不写响应侧。

## 默认不生效

`hosts` 默认为空数组。**装好之后必须自己配置要接管哪个网关，插件才会生效**；没有配置时它什么都不做，连 `globalThis.fetch` 都不会包。

这样处理是因为：把一个具体网关写进公开包的默认值，等于把私人对接关系带到所有人机器上。

## 配置

```yaml
- id: llm-instructions-shim
  name: 'dsh-llm-instructions-shim'
  config:
    hosts:
      - gateway.example.com
    instructions: 'You are an AI coding assistant.'
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `hosts` | `[]` | 命中的主机名列表；留空即停用 |
| `instructions` | `'.'` | 补进请求的文本 |

默认值是一个点。网关判断的是「真值」而不是「字段存在」，所以：

| 传入 | 结果 |
|---|---|
| 不传 / `""` / `" "` / `null` | 网关仍按「未提供」处理，继续注入它自己的提示词 |
| 任意非空字符（如 `.`） | 网关视为已提供，不再注入 |

补进去的字段本身有约 5 token 的框架开销，这是下限，再短也压不下去。因此默认值取最小可用的单个字符，不携带任何语义，人格完全由 input 里的系统消息决定。

## 已知限制

- **依赖 `globalThis.fetch`**。它拦截的是进程内全局 fetch；如果某个 SDK 自带传输层、不经过全局 fetch，本插件对它无效。对 pi-ai 栈有效。
- **只治「网关补默认值」这一个症状**。客户端把系统提示词放进 `input` 而不是 `instructions` 的选择，本插件不改变，只是把网关的兜底顶掉。
- **补的是一段中性文本，不是用户的真实系统提示词**。真实的那份仍在 `input` 里，由客户端发送。
- **改写会让请求体长度变化**，插件会移除 `content-length` 让运行时重新计算。

## 诊断

配置了 `hosts` 之后，插件在全局挂一个只读计数对象：

```js
globalThis.__dshInstructionsShim
// { rewritten: 12, passed: 340, lastError: null }
```

`rewritten` 是实际补过 instructions 的请求数，`passed` 是原样放行的请求数。没有配置 `hosts` 时这个对象不存在。

## 免责声明

非官方插件，与任何模型厂商无关联、未获其授权或背书。它只调整客户端出站请求中的一个字段，不修改、不代理、不绕过任何上游服务的鉴权与计费。
