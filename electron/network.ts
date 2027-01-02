import { session } from 'electron'
import {
  BUCKLER_SESSION_PARTITION,
  toSessionProxyOptions,
  type AppProxyConfig
} from '../shared/proxySettings'
import type { NetworkTestResult } from '../shared/types'

export const BUCKLER_TEST_URL = 'https://www.streetfighter.com/6/buckler/'
export const NETWORK_TEST_TIMEOUT_MS = 8000

export async function applyAppProxy(config: AppProxyConfig): Promise<void> {
  const options = toSessionProxyOptions(config)
  const targets = [session.fromPartition(BUCKLER_SESSION_PARTITION), session.defaultSession]
  await Promise.all(targets.map((target) => target.setProxy(options)))
}

export async function testBucklerConnection(
  config: AppProxyConfig,
  timeoutMs = NETWORK_TEST_TIMEOUT_MS
): Promise<NetworkTestResult> {
  const startedAt = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await session
      .fromPartition(BUCKLER_SESSION_PARTITION)
      .fetch(BUCKLER_TEST_URL, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      })
    const latencyMs = Date.now() - startedAt
    const ok = response.status >= 200 && response.status < 400
    try {
      await response.arrayBuffer()
    } catch {
      // Response body reading is best-effort for the connectivity test.
    }
    return {
      ok,
      status: response.status,
      latencyMs,
      message: ok ? '连接正常' : `Buckler 返回 HTTP ${response.status}`,
      testedAt: Date.now(),
      usedProxy: config
    }
  } catch (error) {
    const timedOut = controller.signal.aborted
    return {
      ok: false,
      status: null,
      latencyMs: null,
      message: timedOut
        ? `请求超时（${Math.round(timeoutMs / 1000)} 秒）`
        : error instanceof Error
          ? error.message
          : String(error),
      testedAt: Date.now(),
      usedProxy: config
    }
  } finally {
    clearTimeout(timer)
  }
}
