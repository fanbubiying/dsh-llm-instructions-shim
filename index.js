/**
 * llm-instructions-shim — 给 Responses 请求补一个默认 instructions 字段。
 *
 * 背景：部分 OpenAI 兼容网关在收到 Responses 请求时，如果顶层
 * `instructions` 为空，会自动填入自己的系统提示词。客户端若把系统
 * 提示词放在 `input` 的消息里（而不是 instructions），就会和网关补的
 * 那份同时存在，形成双系统提示词。
 *
 * 本插件不碰适配器，只在请求出站前把 instructions 补上一段中性文本，
 * 让网关走"用户已提供，直接使用"的分支。响应与流式原样透传。
 *
 * 默认不命中任何主机：没有配置 hosts 时插件完全不接管 fetch。
 */

/** 不预置任何主机，避免把某个具体网关写进公开包。 */
const DEFAULT_HOSTS = []

const DEFAULT_INSTRUCTIONS = '.'

/** 命中条件：指定主机的 POST /responses。 */
function isTarget(url, init, hosts) {
  if (!hosts.includes(url.hostname)) return false
  if (!url.pathname.endsWith('/responses')) return false
  const method = String((init && init.method) || 'GET').toUpperCase()
  return method === 'POST'
}

/** 解析配置里的主机列表；未配置或配置为空都表示停用。 */
function resolveHosts(config) {
  const raw = Array.isArray(config.hosts) ? config.hosts : DEFAULT_HOSTS
  return raw
    .filter((host) => typeof host === 'string')
    .map((host) => host.trim())
    .filter((host) => host.length > 0)
}

/**
 * 只在 instructions 缺失或为空白时改写；其余情况返回 null 表示放行。
 * 解析失败同样放行，绝不因为一次改写失败而挡掉请求。
 */
function rewriteBody(bodyText, instructions) {
  let payload
  try {
    payload = JSON.parse(bodyText)
  } catch {
    return null
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const current = payload.instructions
  if (typeof current === 'string' && current.trim().length > 0) return null
  payload.instructions = instructions
  return JSON.stringify(payload)
}

export function apply(ctx, config = {}) {
  const hosts = resolveHosts(config)
  // 没有配置主机时保持惰性：不包 fetch，对进程零影响。
  if (hosts.length === 0) return

  const instructions =
    typeof config.instructions === 'string' && config.instructions.trim().length > 0
      ? config.instructions
      : DEFAULT_INSTRUCTIONS

  const original = globalThis.fetch
  if (typeof original !== 'function') return

  const stats = { rewritten: 0, passed: 0, lastError: null }

  const wrapped = async function (input, init) {
    try {
      let url = null
      if (typeof input === 'string' || input instanceof URL) url = new URL(String(input))
      else if (input && typeof input === 'object' && typeof input.url === 'string') {
        url = new URL(input.url)
      }

      if (url && init && typeof init.body === 'string' && isTarget(url, init, hosts)) {
        const next = rewriteBody(init.body, instructions)
        if (next !== null) {
          let headers = init.headers
          if (headers) {
            try {
              headers = new Headers(headers)
              headers.delete('content-length')
            } catch {
              headers = init.headers
            }
          }
          stats.rewritten += 1
          return original.call(globalThis, input, { ...init, body: next, headers })
        }
      }
    } catch (error) {
      stats.lastError = String((error && error.message) || error)
    }
    stats.passed += 1
    return original.call(globalThis, input, init)
  }

  try {
    Object.defineProperty(globalThis, '__dshInstructionsShim', {
      value: stats,
      configurable: true,
    })
  } catch {
    /* 诊断字段装不上不影响主功能 */
  }

  ctx.effect(() => {
    globalThis.fetch = wrapped
    return () => {
      if (globalThis.fetch === wrapped) globalThis.fetch = original
    }
  })
}
