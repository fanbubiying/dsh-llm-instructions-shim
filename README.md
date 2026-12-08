# LLM 指令兜底 · dsh-llm-instructions-shim

给 Responses API 请求补一个默认的 `instructions` 字段，让 OpenAI 兼容网关不再把自己那套系统提示词塞进上下文。

A DeepSeek Harness plugin that fills a neutral `instructions` field into Responses API requests that omit it, so an OpenAI-compatible gateway stops injecting its own system prompt.

## 安装

在 DSH 的 **Plugins** 面板里按包名安装 `dsh-llm-instructions-shim`，或让会话里的 agent 用 `plugin_manager` 安装。

## 安装后必须配置一次

`hosts` 默认是空数组，**不配置就不生效**。在 profile 的 `cordis.patch.yml` 里加：

```yaml
- id: llm-instructions-shim
  config:
    hosts:
      - gateway.example.com
```

把 `gateway.example.com` 换成你自己的网关域名（只要主机名，不带协议和路径）。`instructions` 默认是一个 `.`，通常不用改。

改完重启 DSH，或者在 Plugins 页里让这个插件重新加载。

## 它怎么工作

只拦截同时满足三条的请求：主机名命中 `hosts`、路径以 `/responses` 结尾、方法是 `POST`。

- 请求体不是字符串、不是合法 JSON、或已经有非空 `instructions`：原样放行。
- 任何内部异常：原样放行，绝不挡请求。
- 响应、流式分片、错误：全部透传，插件不碰响应侧。

诊断计数在 `globalThis.__dshInstructionsShim`（`{ rewritten, passed, lastError }`）。

## 已知限制

- 依赖进程内全局 `fetch`。自带传输层、不走全局 fetch 的 SDK 不受影响也不受惠。
- 只解决「网关补默认值」这一个症状，不改客户端的系统提示词策略。
- 改写会改变请求体长度，插件会移除 `content-length` 让运行时重算。

## 免责声明

非官方插件，与任何模型厂商无关联、未获其授权或背书。它只调整客户端出站请求中的一个字段，不修改、不代理、不绕过任何上游服务的鉴权与计费。

## License

MIT
