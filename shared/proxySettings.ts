export const PROXY_MODE_SETTING_KEY = 'proxyMode'
export const PROXY_URL_SETTING_KEY = 'proxyUrl'
export const BUCKLER_SESSION_PARTITION = 'persist:sf6-buckler'

export const PROXY_MODES = ['system', 'direct', 'custom'] as const
export type ProxyMode = (typeof PROXY_MODES)[number]

export interface AppProxyConfig {
  mode: ProxyMode
  proxyUrl: string
}

export interface SessionProxyOptions {
  mode: 'system' | 'direct' | 'fixed_servers'
  proxyRules?: string
  proxyBypassRules?: string
}

export const DEFAULT_PROXY_CONFIG: AppProxyConfig = { mode: 'system', proxyUrl: '' }

export function parseProxyMode(raw: string | null | undefined): ProxyMode {
  if (raw === 'direct' || raw === 'custom') return raw
  return 'system'
}

export function normalizeProxyUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null
  const candidate = trimmed.includes('://') ? trimmed : `http://${trimmed}`
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'socks4:' && url.protocol !== 'socks5:') {
    return null
  }
  if (!url.hostname || url.username || url.password) return null
  if (!url.port) return null
  const port = Number(url.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) return null
  return `${url.protocol}//${url.hostname.toLowerCase()}:${port}`
}

export function parseProxyConfig(
  getSetting: (key: string) => string | null | undefined
): AppProxyConfig {
  const mode = parseProxyMode(getSetting(PROXY_MODE_SETTING_KEY))
  if (mode === 'custom') {
    const proxyUrl = normalizeProxyUrl(getSetting(PROXY_URL_SETTING_KEY))
    return proxyUrl ? { mode, proxyUrl } : { ...DEFAULT_PROXY_CONFIG }
  }
  return { mode, proxyUrl: '' }
}

export function toSessionProxyOptions(config: AppProxyConfig): SessionProxyOptions {
  if (config.mode === 'direct') return { mode: 'direct' }
  if (config.mode === 'custom') {
    return {
      mode: 'fixed_servers',
      proxyRules: config.proxyUrl,
      proxyBypassRules: '<local>'
    }
  }
  return { mode: 'system' }
}

export function proxyConfigEquals(a: AppProxyConfig, b: AppProxyConfig): boolean {
  return a.mode === b.mode && a.proxyUrl === b.proxyUrl
}

export function describeProxyConfig(config: AppProxyConfig): string {
  if (config.mode === 'direct') return '不使用代理'
  if (config.mode === 'custom') return `自定义代理（${config.proxyUrl}）`
  return '跟随系统代理'
}
