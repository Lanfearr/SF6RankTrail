// Stage 0 discovery: probe Buckler profile / battlelog mode / play data / replay entry points
// using the saved Electron login session. Raw samples are written to spike/out (gitignored).
const { app, session } = require('electron')
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const SESSION_PATH =
  process.argv.find((arg) => arg.startsWith('--session='))?.slice('--session='.length) ||
  join(process.env.APPDATA || '', 'sf6scorer', 'session.json')
const SHORT_ID =
  process.argv.find((arg) => arg.startsWith('--short-id='))?.slice('--short-id='.length) ||
  '1713108118'
const OUT_DIR =
  process.argv.find((arg) => arg.startsWith('--out='))?.slice('--out='.length) ||
  join(__dirname, 'out')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const cookieUrl = (cookie) => {
  const host = cookie.domain.replace(/^\./, '')
  return `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`
}

const buildHeaders = (state) => {
  const headers = {
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'accept-language': state.language || 'zh-CN,zh;q=0.9,en;q=0.8',
    'cache-control': 'no-cache',
    pragma: 'no-cache',
    referer: 'https://www.streetfighter.com/6/buckler/',
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'none',
    'sec-fetch-user': '?1',
    'upgrade-insecure-requests': '1'
  }
  const uaData = state.uaData
  if (uaData?.brands?.length) {
    const full = uaData.fullVersionList?.length ? uaData.fullVersionList : uaData.brands
    headers['sec-ch-ua'] = full.map((entry) => `"${entry.brand}";v="${entry.version}"`).join(', ')
    headers['sec-ch-ua-mobile'] = uaData.mobile ? '?1' : '?0'
    headers['sec-ch-ua-platform'] = `"${uaData.platform}"`
    if (uaData.fullVersionList?.length) {
      headers['sec-ch-ua-full-version-list'] = uaData.fullVersionList
        .map((entry) => `"${entry.brand}";v="${entry.version}"`)
        .join(', ')
    }
  }
  return headers
}

const extractNextData = (html) => {
  const match = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html)
  if (!match) return null
  try {
    return JSON.parse(match[1] ?? '')
  } catch {
    return null
  }
}

const collectKeys = (value, out = new Set(), depth = 0, maxDepth = 6) => {
  if (depth > maxDepth || value === null || typeof value !== 'object') return out
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out, depth + 1, maxDepth)
    return out
  }
  for (const [key, child] of Object.entries(value)) {
    out.add(key)
    collectKeys(child, out, depth + 1, maxDepth)
  }
  return out
}

const collectUrls = (value, out = new Set(), depth = 0) => {
  if (depth > 12 || value === null || value === undefined) return out
  if (typeof value === 'string') {
    if (/battlelog|replay|ranking|profile\/\d+\/play/i.test(value) && value.length < 300) {
      out.add(value)
    }
    return out
  }
  if (typeof value !== 'object') return out
  if (Array.isArray(value)) {
    for (const item of value) collectUrls(item, out, depth + 1)
    return out
  }
  for (const child of Object.values(value)) collectUrls(child, out, depth + 1)
  return out
}

const summarize = (data) => {
  if (!data) return { nextData: false }
  const pageProps = data?.props?.pageProps
  return {
    nextData: true,
    page: data?.page,
    buildId: data?.buildId,
    pagePropsKeys: pageProps && typeof pageProps === 'object' ? Object.keys(pageProps) : [],
    topKeys: data && typeof data === 'object' ? Object.keys(data) : []
  }
}

const main = async () => {
  mkdirSync(OUT_DIR, { recursive: true })
  if (!existsSync(SESSION_PATH)) {
    throw new Error(`session.json not found: ${SESSION_PATH}`)
  }
  const state = JSON.parse(readFileSync(SESSION_PATH, 'utf8'))
  const ses = session.fromPartition('persist:sf6-buckler-discovery')

  await ses.clearStorageData({ storages: ['cookies'] })
  for (const cookie of state.cookies) {
    try {
      await ses.cookies.set({
        url: cookieUrl(cookie),
        name: cookie.name,
        value: cookie.value,
        domain: cookie.domain,
        path: cookie.path,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        expirationDate: cookie.expires > 0 ? cookie.expires : undefined,
        sameSite:
          cookie.sameSite === 'Strict'
            ? 'strict'
            : cookie.sameSite === 'Lax'
              ? 'lax'
              : cookie.sameSite === 'None'
                ? 'no_restriction'
                : 'lax'
      })
    } catch {
      // ignore unrestorable partitioned cookies
    }
  }
  ses.setUserAgent(state.userAgent, state.language || 'zh-CN,zh;q=0.9')

  let requestCount = 0
  const fetchPage = async (label, url, save) => {
    if (requestCount > 0) await sleep(900)
    requestCount += 1
    const response = await ses.fetch(url, { headers: buildHeaders(state), redirect: 'follow' })
    const html = await response.text()
    const nextData = extractNextData(html)
    const summary = summarize(nextData)
    const result = {
      label,
      url,
      status: response.status,
      finalUrl: response.url,
      htmlLength: html.length,
      hasNextData: Boolean(nextData),
      summary
    }
    console.log(`\n[probe] ${label} status=${response.status} url=${response.url}`)
    console.log(`  nextData=${Boolean(nextData)} page=${summary.page || '-'} html=${html.length}`)
    if (nextData) {
      const pageProps = nextData?.props?.pageProps ?? {}
      console.log(`  pageProps keys: ${Object.keys(pageProps).join(', ')}`)
      if (pageProps.play && typeof pageProps.play === 'object') {
        console.log(`  play keys: ${Object.keys(pageProps.play).join(', ')}`)
      }
      const replayList = pageProps.replay_list
      if (Array.isArray(replayList)) {
        console.log(`  replay_list length=${replayList.length}`)
        if (replayList[0] && typeof replayList[0] === 'object') {
          console.log(`  match[0] keys: ${Object.keys(replayList[0]).join(', ')}`)
          const subKeys = [...collectKeys(replayList[0])]
          console.log(`  match[0] nested keys: ${subKeys.join(', ')}`)
        }
      }
      const urls = [...collectUrls(nextData)]
      if (urls.length) {
        console.log(`  urls found (${urls.length}):`)
        urls.slice(0, 30).forEach((entry) => console.log(`    - ${entry}`))
      }
    }
    const anchorHrefs = [...html.matchAll(/href="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((href) => /battlelog|replay|\/play\/?$|profile\/\d+/.test(href))
    if (anchorHrefs.length) {
      console.log(`  anchor hrefs (${anchorHrefs.length}):`)
      ;[...new Set(anchorHrefs)].slice(0, 30).forEach((href) => console.log(`    - ${href}`))
    }
    if (save) {
      const outFile = join(OUT_DIR, `${save}.json`)
      writeFileSync(outFile, JSON.stringify(nextData ?? { rawHtml: html }, null, 2), 'utf8')
      console.log(`  saved: ${outFile}`)
    }
    return { response, html, nextData, result }
  }

  const base = `https://www.streetfighter.com/6/buckler/profile/${SHORT_ID}`
  const results = []

  const profile = await fetchPage('profile', `${base}/`, 'profile')
  results.push(profile.result)

  const play = await fetchPage('profile/play', `${base}/play`, 'profile-play')
  results.push(play.result)

  const rank = await fetchPage('battlelog/rank', `${base}/battlelog/rank?page=1`, 'battlelog-rank')
  results.push(rank.result)

  const replayInputs = [...rank.html.matchAll(/<input[^>]*(?:replay|name|id|placeholder)[^>]*>/gi)]
    .map((match) => match[0])
    .filter((tag) => /replay/i.test(tag))
  const replaySnippets = [...rank.html.matchAll(/.{0,80}replay.{0,120}/gi)]
    .map((match) => match[0].replace(/\s+/g, ' '))
    .filter((snippet, index, list) => list.indexOf(snippet) === index)
    .slice(0, 12)
  console.log(`\n[probe] replay inputs on rank page: ${replayInputs.length}`)
  replayInputs.slice(0, 5).forEach((tag) => console.log(`  ${tag.slice(0, 240)}`))
  console.log(`[probe] replay html snippets: ${replaySnippets.length}`)
  replaySnippets.forEach((snippet) => console.log(`  ${snippet.slice(0, 220)}`))

  // Routes confirmed from Next.js _buildManifest.js under /profile/[sid]/battlelog/*
  const modeCandidates = [
    ['battlelog-root', ''],
    ['casual', 'casual'],
    ['custom', 'custom'],
    ['hub', 'hub'],
    ['tounament', 'tounament'],
    ['avatar', 'avatar']
  ]
  for (const [label, path] of modeCandidates) {
    try {
      const suffix = path ? `/${path}` : ''
      const fetched = await fetchPage(
        `battlelog/${label}`,
        `${base}/battlelog${suffix}?page=1`,
        `battlelog-${label}`
      )
      results.push(fetched.result)
    } catch (error) {
      console.log(`\n[probe] battlelog/${label} failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // Inspect replay links from rank page payload for candidate replay URLs
  const replayIds = []
  const rankReplayList = rank.nextData?.props?.pageProps?.replay_list
  if (Array.isArray(rankReplayList)) {
    for (const entry of rankReplayList) {
      if (entry && typeof entry === 'object' && typeof entry.replay_id === 'string') {
        replayIds.push(entry.replay_id)
      }
      if (replayIds.length >= 2) break
    }
  }
  console.log(`\n[probe] sample replay ids: ${replayIds.length}`)
  if (replayIds[0]) {
    const candidates = [
      `https://www.streetfighter.com/6/buckler/replay/${replayIds[0]}`,
      `${base}/replay/${replayIds[0]}`,
      `${base}/battlelog/rank/${replayIds[0]}`,
      `https://www.streetfighter.com/6/buckler/profile/${SHORT_ID}/replay?replay_id=${replayIds[0]}`
    ]
    for (let index = 0; index < candidates.length; index += 1) {
      try {
        const fetched = await fetchPage(`replay-candidate-${index + 1}`, candidates[index], `replay-candidate-${index + 1}`)
        results.push(fetched.result)
      } catch (error) {
        console.log(`\n[probe] replay candidate ${index + 1} failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  writeFileSync(join(OUT_DIR, 'mode-discovery-summary.json'), JSON.stringify(results, null, 2), 'utf8')
  console.log(`\n[probe] samples saved under ${OUT_DIR}`)
}

app.whenReady().then(async () => {
  try {
    await main()
  } catch (error) {
    console.error('[probe] failed:', error)
    process.exitCode = 1
  } finally {
    app.quit()
  }
})
