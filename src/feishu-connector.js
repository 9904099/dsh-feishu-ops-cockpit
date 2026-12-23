import { randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import * as LarkNs from '@larksuiteoapi/node-sdk'
import * as QRCodeNs from 'qrcode'
import { getFeishuTenantToken, handleFeishuTrustedEvent } from './feishu.js'

const Lark = LarkNs?.EventDispatcher ? LarkNs : (LarkNs?.default || LarkNs)
const QRCode = QRCodeNs?.toString ? QRCodeNs : (QRCodeNs?.default || QRCodeNs)

function resolveApiOrigin(tenantBrand = 'feishu') {
  return tenantBrand === 'lark' ? 'https://open.larksuite.com' : 'https://open.feishu.cn'
}

function resolveAccountsOrigin(tenantBrand = 'feishu') {
  return tenantBrand === 'lark' ? 'https://accounts.larksuite.com' : 'https://accounts.feishu.cn'
}

/**
 * Manages:
 * 1. One-Click Feishu/Lark Bot QR-Code Binding & In-Place Scope Upgrade (`registerApp` + inline SVG QR Data URI);
 * 2. Personal Account User-Directory OAuth Device Flow (`oauth/v1/device_authorization` -> `user_access_token`) & Remote User Search;
 * 3. Outbound WebSocket Long Connection (`WSClient` + `EventDispatcher` for `im.message.receive_v1` & `card.action.trigger`);
 * 4. 4-Engine Full Private-Chat User (`p2p`) & Group Chat (`group`) Discovery for Checkbox Monitoring Scope:
 *    - Engine A: All human members across every joined group (`GET /im/v1/chats/:chat_id/members`) — works immediately with basic IM scope!
 *    - Engine B: Tenant Organization Address Book (`GET /contact/v3/scopes` + `/contact/v3/departments` + `/contact/v3/users/find_by_department`);
 *    - Engine C: Personal Account Visible Directory (`user_access_token` `/contact/v3/users` + `/search/v1/user`);
 *    - Engine D: Historical & Inbound Message Senders + Scanning Admin Owner.
 */
export class FeishuConnectorManager {
  constructor({ store, service, logger = console, registerAppFn = null, wsClientFactory = null }) {
    this.store = store
    this.service = service
    this.logger = logger
    this._registerAppFn = registerAppFn || Lark.registerApp
    this._wsClientFactory = wsClientFactory || ((cfg) => new Lark.WSClient(cfg))

    this.qrSession = null // Bot registration / scope-upgrade QR session
    this.userAuthSession = null // Personal account `user_access_token` OAuth Device Flow QR session
    this.lastSyncStats = null
    this.wsClient = null
    this.wsKey = ''
    this.wsState = 'idle'
    this.wsLastError = ''
    this._userCache = new Map()
    this._chatCache = new Map()
  }

  stop() {
    this.cancelQrBinding()
    this.cancelUserDirectoryAuth()
    this.stopWsConnection()
  }

  // ── 1. Bot QR-Code One-Click Binding & In-Place Scope Upgrade ──────────────

  getQrBindingStatus() {
    const settings = this.store.getSettings({ maskSecrets: true })
    const rawFeishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    const isBound = Boolean(rawFeishu.appId && rawFeishu.appSecret)
    const hasUserDirectoryToken = Boolean(rawFeishu.userAccessToken || rawFeishu.userRefreshToken)
    const wsLive = this.wsClient?.getConnectionStatus?.()?.state || this.wsState

    return {
      bound: isBound,
      appId: settings.feishu?.appId || '',
      botName: settings.feishu?.botName || (rawFeishu.appId ? `飞书机器人 (${rawFeishu.appId})` : ''),
      tenantBrand: settings.feishu?.tenantBrand || 'feishu',
      boundOwnerOpenId: settings.feishu?.boundOwnerOpenId || '',
      hasUserDirectoryToken,
      wsEnabled: Boolean(rawFeishu.wsEnabled),
      wsState: isBound && rawFeishu.wsEnabled ? wsLive : 'idle',
      wsLastError: this.wsLastError,
      lastSyncStats: this.lastSyncStats,
      qrSession: this.qrSession ? {
        sessionId: this.qrSession.sessionId,
        mode: this.qrSession.mode || 'bind_bot',
        status: this.qrSession.status,
        qrUrl: this.qrSession.qrUrl,
        qrSvgDataUrl: this.qrSession.qrSvgDataUrl,
        expireIn: this.qrSession.expireIn,
        startedAt: this.qrSession.startedAt,
        expiresAt: this.qrSession.expiresAt,
        error: this.qrSession.error,
        result: this.qrSession.result,
      } : null,
      userAuthSession: this.userAuthSession ? {
        sessionId: this.userAuthSession.sessionId,
        status: this.userAuthSession.status,
        qrUrl: this.userAuthSession.qrUrl,
        qrSvgDataUrl: this.userAuthSession.qrSvgDataUrl,
        userCode: this.userAuthSession.userCode,
        expireIn: this.userAuthSession.expireIn,
        error: this.userAuthSession.error,
      } : null,
    }
  }

  cancelQrBinding() {
    if (this.qrSession?.abortController) {
      try { this.qrSession.abortController.abort() } catch { /* ignore */ }
    }
    if (this.qrSession && ['starting', 'qr_ready', 'polling'].includes(this.qrSession.status)) {
      this.qrSession.status = 'cancelled'
      this.qrSession.abortController = null
    }
    return this.getQrBindingStatus()
  }

  async _renderQrSvgDataUrl(url) {
    const svg = await QRCode.toString(url, {
      type: 'svg',
      margin: 1,
      width: 216,
      color: { dark: '#111827', light: '#ffffff' },
    })
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }

  async startQrBinding({ botName = 'DSH 运维工单智能体', existingAppId = '' } = {}) {
    this.cancelQrBinding()

    const sessionId = `qr-${randomUUID().slice(0, 8)}`
    const abortController = new AbortController()
    const cleanExistingAppId = String(existingAppId || '').trim()
    const session = {
      sessionId,
      mode: cleanExistingAppId ? 'upgrade_scopes' : 'bind_bot',
      status: 'starting',
      qrUrl: '',
      qrSvgDataUrl: '',
      expireIn: 600,
      startedAt: new Date().toISOString(),
      expiresAt: '',
      error: '',
      result: null,
      abortController,
    }
    this.qrSession = session

    let resolveReady
    const readyPromise = new Promise((resolve) => { resolveReady = resolve })
    const readyTimeout = setTimeout(() => resolveReady(), 6000)
    readyTimeout.unref?.()

    const runPromise = (async () => {
      try {
        const regResult = await this._registerAppFn({
          source: 'dsh-feishu-ops-cockpit',
          signal: abortController.signal,
          ...(cleanExistingAppId ? { appId: cleanExistingAppId } : {}),
          appPreset: {
            name: String(botName || 'DSH 运维工单智能体').slice(0, 40),
            desc: 'DeepSeek Harness 飞书主动运维工单识别、人机协同方案确认与自动回执智能体',
          },
          addons: {
            scopes: {
              tenant: [
                'im:chat:readonly',
                'im:chat.members:read_only',
                'im:message',
                'im:message.group_msg',
                'im:message.p2p_msg:readonly',
                'im:message:send_as_bot',
                'im:message:update',
                'im:resource',
                'contact:user.base:readonly',
                'contact:contact:readonly_as_app',
                'contact:department.base:readonly',
                'contact:department.organize:readonly',
              ],
              user: [
                'contact:user.base:readonly',
                'contact:contact:readonly',
                'search:user',
              ],
            },
            events: {
              items: {
                tenant: ['im.message.receive_v1'],
              },
            },
            callbacks: {
              items: ['card.action.trigger'],
            },
          },
          onQRCodeReady: async (info) => {
            session.qrUrl = info.url
            session.expireIn = Number(info.expireIn || 600)
            session.expiresAt = new Date(Date.now() + session.expireIn * 1000).toISOString()
            try {
              session.qrSvgDataUrl = await this._renderQrSvgDataUrl(info.url)
            } catch (qrErr) {
              this.logger.warn?.(`[feishu-ops-cockpit] SVG QR generation warning: ${String(qrErr)}`)
            }
            session.status = 'qr_ready'
            clearTimeout(readyTimeout)
            resolveReady()
          },
          onStatusChange: (st) => {
            if (session.status === 'qr_ready' || session.status === 'polling') {
              session.status = 'polling'
              if (st?.status === 'domain_switched') {
                session.tenantBrand = 'lark'
              }
            }
          },
        })

        if (this.qrSession?.sessionId !== sessionId) return

        const appId = regResult.client_id
        const appSecret = regResult.client_secret
        const ownerOpenId = regResult.user_info?.open_id || ''
        const tenantBrand = regResult.user_info?.tenant_brand || session.tenantBrand || 'feishu'

        const botMeta = await this._fetchBotInfo({ appId, appSecret, tenantBrand }).catch(() => null)
        const currentFeishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
        const nextAllowedOpenIds = Array.from(new Set([
          ...(Array.isArray(currentFeishu.allowedOpenIds) ? currentFeishu.allowedOpenIds : []),
          ...(ownerOpenId ? [ownerOpenId] : []),
        ]))

        this.store.updateSettings({
          feishu: {
            ...currentFeishu,
            appId,
            appSecret,
            botName: botMeta?.appName || currentFeishu.botName || botName || `飞书机器人 (${appId})`,
            botOpenId: botMeta?.openId || currentFeishu.botOpenId || '',
            tenantBrand,
            boundOwnerOpenId: ownerOpenId || currentFeishu.boundOwnerOpenId || '',
            wsEnabled: true,
            scopeConfigured: true,
            allowedOpenIds: nextAllowedOpenIds,
          },
        }, 'feishu-qr-bind')

        if (ownerOpenId) {
          const ownerName = await this.resolveUserName(ownerOpenId).catch(() => '')
          this.store.upsertFeishuChatTarget({
            targetKey: `p2p_user:${ownerOpenId}`,
            chatType: 'p2p',
            userOpenId: ownerOpenId,
            name: ownerName || `管理员 (${ownerOpenId.slice(0, 10)}…)`,
            subtitle: '扫码绑定管理员',
            monitored: true,
            source: 'qr_owner',
          })
        }

        // Start WebSocket Long Connection immediately & enumerate all private-chat users + groups!
        await this.reconcileWsConnection().catch(() => {})
        await this.syncDiscoverableChats().catch(() => {})

        session.status = 'bound'
        session.abortController = null
        session.result = {
          appId,
          botName: botMeta?.appName || botName,
          ownerOpenId,
          tenantBrand,
        }
        this.store.appendAudit('feishu', ownerOpenId || 'qr-bind', 'feishu_qr_bound', {
          appId,
          mode: session.mode,
          botName: botMeta?.appName || botName,
          tenantBrand,
        })
      } catch (err) {
        clearTimeout(readyTimeout)
        resolveReady()
        if (this.qrSession?.sessionId !== sessionId) return
        if (abortController.signal.aborted) {
          session.status = 'cancelled'
        } else {
          session.status = String(err?.code || err?.message || '').includes('expired') ? 'expired' : 'error'
          session.error = String(err?.message ?? err)
        }
        session.abortController = null
      }
    })()

    void runPromise.catch(() => {})
    await readyPromise
    return this.getQrBindingStatus()
  }

  // ── 2. Personal Account User-Directory OAuth Device Flow (`user_access_token`) ──

  cancelUserDirectoryAuth() {
    if (this.userAuthSession?.timer) {
      clearTimeout(this.userAuthSession.timer)
    }
    if (this.userAuthSession && ['starting', 'qr_ready', 'polling'].includes(this.userAuthSession.status)) {
      this.userAuthSession.status = 'cancelled'
      this.userAuthSession.timer = null
    }
    return this.getQrBindingStatus()
  }

  async startUserDirectoryAuth() {
    this.cancelUserDirectoryAuth()
    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    if (!feishu.appId || !feishu.appSecret) {
      throw new Error('请先扫码绑定飞书机器人，再授权读取当前账号下的全部联系人')
    }

    const accountsOrigin = resolveAccountsOrigin(feishu.tenantBrand)
    const apiOrigin = resolveApiOrigin(feishu.tenantBrand)
    const basicAuth = Buffer.from(`${feishu.appId}:${feishu.appSecret}`).toString('base64')
    const scope = 'contact:user.base:readonly contact:contact:readonly search:user offline_access'

    const body = new URLSearchParams({
      client_id: feishu.appId,
      scope,
    })
    const res = await fetch(`${accountsOrigin}/oauth/v1/device_authorization`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: `Basic ${basicAuth}`,
      },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.device_code) {
      throw new Error(data.error_description || data.msg || `飞书账号设备授权申请失败 (HTTP ${res.status})`)
    }

    const verifyUrl = data.verification_uri_complete || data.verification_uri
    const qrSvgDataUrl = await this._renderQrSvgDataUrl(verifyUrl)
    const sessionId = `uauth-${randomUUID().slice(0, 8)}`
    const intervalMs = Math.max(3, Number(data.interval || 5)) * 1000
    const expiresAtMs = Date.now() + Number(data.expires_in || 300) * 1000

    const session = {
      sessionId,
      status: 'qr_ready',
      qrUrl: verifyUrl,
      qrSvgDataUrl,
      userCode: data.user_code || '',
      expireIn: Number(data.expires_in || 300),
      error: '',
      timer: null,
    }
    this.userAuthSession = session

    const pollOnce = async () => {
      if (this.userAuthSession?.sessionId !== sessionId) return
      if (Date.now() > expiresAtMs) {
        session.status = 'expired'
        session.error = '授权二维码已过期，请重新点击生成'
        return
      }
      try {
        const pollBody = new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          device_code: data.device_code,
          client_id: feishu.appId,
        })
        const tokenRes = await fetch(`${apiOrigin}/open-apis/authen/v2/oauth/token`, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            authorization: `Basic ${basicAuth}`,
          },
          body: pollBody.toString(),
          signal: AbortSignal.timeout(7000),
        })
        const tok = await tokenRes.json().catch(() => ({}))
        const accessToken = tok.access_token || tok.data?.access_token
        if (accessToken) {
          const refreshToken = tok.refresh_token || tok.data?.refresh_token || ''
          const expiresInSec = Number(tok.expires_in || tok.data?.expires_in || 7200)
          const cur = this.store.getSettings({ maskSecrets: false }).feishu || {}
          this.store.updateSettings({
            feishu: {
              ...cur,
              userAccessToken: accessToken,
              userRefreshToken: refreshToken || cur.userRefreshToken || '',
              userTokenExpiresAt: Date.now() + expiresInSec * 1000,
            },
          }, 'feishu-user-oauth')
          await this.syncDiscoverableChats().catch(() => {})
          session.status = 'authorized'
          session.timer = null
          return
        }
        const errCode = tok.error || ''
        if (errCode === 'access_denied' || errCode === 'expired_token') {
          session.status = 'error'
          session.error = tok.error_description || '授权被取消或已过期'
          return
        }
        session.status = 'polling'
      } catch {
        // transient error, retry
      }
      session.timer = setTimeout(pollOnce, intervalMs)
      session.timer.unref?.()
    }

    session.timer = setTimeout(pollOnce, intervalMs)
    session.timer.unref?.()
    return this.getQrBindingStatus()
  }

  async _getValidUserAccessToken() {
    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    if (!feishu.userAccessToken && !feishu.userRefreshToken) return null
    if (feishu.userAccessToken && (!feishu.userTokenExpiresAt || feishu.userTokenExpiresAt > Date.now() + 60_000)) {
      return feishu.userAccessToken
    }
    if (!feishu.userRefreshToken || !feishu.appId || !feishu.appSecret) {
      return feishu.userAccessToken || null
    }
    try {
      const apiOrigin = resolveApiOrigin(feishu.tenantBrand)
      const basicAuth = Buffer.from(`${feishu.appId}:${feishu.appSecret}`).toString('base64')
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: feishu.userRefreshToken,
      })
      const res = await fetch(`${apiOrigin}/open-apis/authen/v2/oauth/token`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${basicAuth}`,
        },
        body: body.toString(),
        signal: AbortSignal.timeout(7000),
      })
      const tok = await res.json().catch(() => ({}))
      const accessToken = tok.access_token || tok.data?.access_token
      if (!accessToken) return null
      const nextRefresh = tok.refresh_token || tok.data?.refresh_token || feishu.userRefreshToken
      const expiresIn = Number(tok.expires_in || tok.data?.expires_in || 7200)
      this.store.updateSettings({
        feishu: {
          ...feishu,
          userAccessToken: accessToken,
          userRefreshToken: nextRefresh,
          userTokenExpiresAt: Date.now() + expiresIn * 1000,
        },
      }, 'system-token-refresh')
      return accessToken
    } catch {
      return null
    }
  }

  // ── 3. Outbound WebSocket Long Connection (`WSClient`) ─────────────────────

  stopWsConnection() {
    if (this.wsClient) {
      try { this.wsClient.close({ force: true }) } catch { /* ignore */ }
      this.wsClient = null
    }
    this.wsKey = ''
    this.wsState = 'idle'
  }

  async reconcileWsConnection() {
    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    if (!feishu.wsEnabled || !feishu.appId || !feishu.appSecret) {
      this.stopWsConnection()
      return this.getQrBindingStatus()
    }

    const desiredKey = `${feishu.tenantBrand || 'feishu'}|${feishu.appId}|${feishu.appSecret}`
    if (this.wsClient && this.wsKey === desiredKey) {
      return this.getQrBindingStatus()
    }

    this.stopWsConnection()
    this.wsKey = desiredKey
    this.wsState = 'connecting'
    this.wsLastError = ''

    try {
      const dispatcher = new Lark.EventDispatcher({
        loggerLevel: Lark.LoggerLevel.error,
      }).register({
        'im.message.receive_v1': async (eventData) => {
          await handleFeishuTrustedEvent(this.service, {
            header: { event_type: 'im.message.receive_v1' },
            event: eventData,
          }, { transport: 'ws' })
        },
        'card.action.trigger': async (cardData) => {
          const out = await handleFeishuTrustedEvent(this.service, {
            header: { event_type: 'card.action.trigger' },
            event: cardData,
          }, { transport: 'ws' })
          return out?.payload || {}
        },
      })

      const client = this._wsClientFactory({
        appId: feishu.appId,
        appSecret: feishu.appSecret,
        domain: feishu.tenantBrand === 'lark' ? Lark.Domain.Lark : Lark.Domain.Feishu,
        loggerLevel: Lark.LoggerLevel.error,
        handshakeTimeoutMs: 10000,
        onReady: () => {
          this.wsState = 'connected'
          this.wsLastError = ''
        },
        onReconnecting: () => {
          this.wsState = 'reconnecting'
        },
        onReconnected: () => {
          this.wsState = 'connected'
          this.wsLastError = ''
        },
        onError: (err) => {
          this.wsState = 'failed'
          this.wsLastError = String(err?.message ?? err)
        },
      })

      this.wsClient = client
      await client.start({ eventDispatcher: dispatcher })
    } catch (err) {
      this.wsState = 'failed'
      this.wsLastError = String(err?.message ?? err)
      this.logger.warn?.(`[feishu-ops-cockpit] Feishu WSClient start failed: ${this.wsLastError}`)
    }

    return this.getQrBindingStatus()
  }

  // ── 4. 4-Engine Full Private-Chat User (`p2p`) & Group Chat Discovery ──────

  async _fetchBotInfo({ appId, appSecret, tenantBrand = 'feishu' }) {
    const token = await getFeishuTenantToken(appId, appSecret, tenantBrand)
    if (!token) return null
    const origin = resolveApiOrigin(tenantBrand)
    const res = await fetch(`${origin}/open-apis/bot/v3/info`, {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) return null
    const data = await res.json().catch(() => ({}))
    const bot = data?.bot || data?.data?.bot
    if (!bot) return null
    return {
      appName: bot.app_name || '',
      openId: bot.open_id || '',
      avatarUrl: bot.avatar_url || '',
    }
  }

  async resolveUserName(openId) {
    const profile = await this.resolveUserProfile(openId)
    return profile?.name || ''
  }

  async resolveUserProfile(openId) {
    if (!openId) return null
    const cached = this._userCache.get(openId)
    if (cached && cached.expiresAt > Date.now()) return cached

    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    if (!feishu.appId || !feishu.appSecret) return null
    try {
      const userTok = await this._getValidUserAccessToken()
      const tenantTok = await getFeishuTenantToken(feishu.appId, feishu.appSecret, feishu.tenantBrand)
      const token = userTok || tenantTok
      if (!token) return null
      const origin = resolveApiOrigin(feishu.tenantBrand)
      const res = await fetch(`${origin}/open-apis/contact/v3/users/${encodeURIComponent(openId)}?user_id_type=open_id`, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      })
      if (!res.ok) return null
      const data = await res.json().catch(() => ({}))
      const u = data?.data?.user
      if (!u?.name) return null
      const profile = {
        name: u.name,
        avatarUrl: u.avatar?.avatar_72 || '',
        jobTitle: u.job_title || '',
        expiresAt: Date.now() + 30 * 60 * 1000,
      }
      this._userCache.set(openId, profile)
      return profile
    } catch {
      return null
    }
  }

  async resolveChatMeta(chatId) {
    if (!chatId) return null
    const cached = this._chatCache.get(chatId)
    if (cached && cached.expiresAt > Date.now()) return cached

    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    if (!feishu.appId || !feishu.appSecret) return null
    try {
      const token = await getFeishuTenantToken(feishu.appId, feishu.appSecret, feishu.tenantBrand)
      if (!token) return null
      const origin = resolveApiOrigin(feishu.tenantBrand)
      const res = await fetch(`${origin}/open-apis/im/v1/chats/${encodeURIComponent(chatId)}`, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      })
      if (!res.ok) return null
      const data = await res.json().catch(() => ({}))
      const info = data?.data
      if (!info) return null
      const meta = {
        name: info.name || '',
        avatarUrl: info.avatar || '',
        chatMode: info.chat_mode || '',
        expiresAt: Date.now() + 15 * 60 * 1000,
      }
      this._chatCache.set(chatId, meta)
      return meta
    } catch {
      return null
    }
  }

  /**
   * Enumerate all active users across accessible departments via Feishu Contact v3 API.
   * Works with either `tenant_access_token` (App contact scope) OR `user_access_token` (User visibility scope).
   */
  async _enumerateContactDirectoryUsers({ token, origin, sourceTag = 'org_directory', botOpenId = '', useScopesEndpoint = true }) {
    let addedCount = 0
    let permissionRestricted = false
    const seenUsers = new Set()
    const deptQueue = ['0']
    const visitedDepts = new Set()

    const upsertPerson = (u, fallbackSubtitle = '通讯录成员') => {
      const uid = u?.open_id
      if (!uid || uid === botOpenId || seenUsers.has(uid)) return
      if (u?.status?.is_resigned === true) return
      seenUsers.add(uid)
      const subtitle = u.job_title
        ? `${fallbackSubtitle} · ${u.job_title}`
        : (u.email ? `${fallbackSubtitle} · ${u.email}` : fallbackSubtitle)
      this.store.upsertFeishuChatTarget({
        targetKey: `p2p_user:${uid}`,
        chatType: 'p2p',
        userOpenId: uid,
        name: u.name || u.en_name || uid,
        subtitle,
        avatarUrl: u.avatar?.avatar_72 || '',
        source: sourceTag,
      })
      addedCount++
    }

    // 1. Check authorized app contact scopes (`/contact/v3/scopes`) for explicit department_ids & user_ids
    if (useScopesEndpoint) {
      try {
        const scRes = await fetch(`${origin}/open-apis/contact/v3/scopes?user_id_type=open_id&department_id_type=open_department_id&page_size=100`, {
          method: 'GET',
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(6000),
        })
        const scData = await scRes.json().catch(() => ({}))
        if (scRes.status === 403 || (typeof scData.code === 'number' && scData.code !== 0)) {
          permissionRestricted = true
        } else {
          const deptIds = Array.isArray(scData?.data?.department_ids) ? scData.data.department_ids : []
          for (const d of deptIds) {
            if (d && !deptQueue.includes(String(d))) deptQueue.push(String(d))
          }
          const directUserIds = Array.isArray(scData?.data?.user_ids) ? scData.data.user_ids : []
          for (const uid of directUserIds.slice(0, 80)) {
            if (!uid || uid === botOpenId || seenUsers.has(uid)) continue
            try {
              const uRes = await fetch(`${origin}/open-apis/contact/v3/users/${encodeURIComponent(uid)}?user_id_type=open_id`, {
                method: 'GET',
                headers: { authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(5000),
              })
              const uData = await uRes.json().catch(() => ({}))
              if (uData?.data?.user) {
                upsertPerson(uData.data.user, '授权可见成员')
              }
            } catch { /* ignore individual user error */ }
          }
        }
      } catch {
        // non-fatal
      }
    }

    // 2. Expand child departments & list users in each department
    while (deptQueue.length > 0 && visitedDepts.size < 35) {
      const deptId = deptQueue.shift()
      if (!deptId || visitedDepts.has(deptId)) continue
      visitedDepts.add(deptId)

      // Expand sub-departments (`fetch_child=true`)
      try {
        const childRes = await fetch(
          `${origin}/open-apis/contact/v3/departments/${encodeURIComponent(deptId)}/children?department_id_type=open_department_id&fetch_child=true&page_size=50`,
          {
            method: 'GET',
            headers: { authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(6000),
          },
        )
        const childData = await childRes.json().catch(() => ({}))
        if (childRes.ok && (!childData.code || childData.code === 0)) {
          for (const dep of (childData?.data?.items || [])) {
            const cid = dep?.open_department_id || dep?.department_id
            if (cid && !visitedDepts.has(String(cid)) && deptQueue.length < 40) {
              deptQueue.push(String(cid))
            }
          }
        }
      } catch { /* ignore */ }

      // List users under this department (`find_by_department` with fallback to `/contact/v3/users`)
      let pageToken = ''
      for (let page = 0; page < 4; page++) {
        const qs = new URLSearchParams({
          department_id: deptId,
          user_id_type: 'open_id',
          department_id_type: 'open_department_id',
          page_size: '50',
        })
        if (pageToken) qs.set('page_token', pageToken)

        let uRes = await fetch(`${origin}/open-apis/contact/v3/users/find_by_department?${qs.toString()}`, {
          method: 'GET',
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(6000),
        }).catch(() => null)
        let uData = uRes ? await uRes.json().catch(() => ({})) : {}

        if (!uRes || !uRes.ok || (typeof uData.code === 'number' && uData.code !== 0)) {
          // Try `/contact/v3/users` endpoint fallback
          uRes = await fetch(`${origin}/open-apis/contact/v3/users?${qs.toString()}`, {
            method: 'GET',
            headers: { authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(6000),
          }).catch(() => null)
          uData = uRes ? await uRes.json().catch(() => ({})) : {}
        }

        if (!uRes || !uRes.ok || (typeof uData.code === 'number' && uData.code !== 0)) {
          if (deptId === '0') permissionRestricted = true
          break
        }

        for (const item of (uData?.data?.items || [])) {
          upsertPerson(item, sourceTag === 'user_directory' ? '账号可见同事' : '企业通讯录')
        }
        if (!uData?.data?.has_more || !uData?.data?.page_token) break
        pageToken = uData.data.page_token
      }
    }

    return { addedCount, permissionRestricted }
  }

  /**
   * Enumerate every human member inside a group chat (`GET /open-apis/im/v1/chats/:chat_id/members`)
   * so all colleagues sharing ANY group with the bot immediately appear as selectable Private-Chat (`👤 私聊`) users!
   */
  async _enumerateGroupMembersAsP2pUsers({ token, origin, chatId, groupName, botOpenId = '' }) {
    let added = 0
    let pageToken = ''
    for (let page = 0; page < 5; page++) {
      const qs = new URLSearchParams({
        member_id_type: 'open_id',
        page_size: '100',
      })
      if (pageToken) qs.set('page_token', pageToken)
      const res = await fetch(`${origin}/open-apis/im/v1/chats/${encodeURIComponent(chatId)}/members?${qs.toString()}`, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(6000),
      }).catch(() => null)
      if (!res || !res.ok) break
      const data = await res.json().catch(() => ({}))
      if (typeof data.code === 'number' && data.code !== 0) break

      const items = Array.isArray(data?.data?.items) ? data.data.items : []
      for (const m of items) {
        const openId = m?.member_id
        if (!openId || openId === botOpenId || !String(openId).startsWith('ou_')) continue
        this.store.upsertFeishuChatTarget({
          targetKey: `p2p_user:${openId}`,
          chatType: 'p2p',
          userOpenId: openId,
          name: m.name || `飞书用户 (${openId.slice(0, 10)})`,
          subtitle: groupName ? `同群成员 · ${groupName}` : '同群成员',
          source: 'group_member',
        })
        added++
      }
      if (!data?.data?.has_more || !data?.data?.page_token) break
      pageToken = data.data.page_token
    }
    return added
  }

  /**
   * Remote search for Feishu users by name/keyword (`GET /open-apis/search/v1/user` when `user_access_token` is present,
   * plus local fuzzy filtering over all synced contacts).
   */
  async searchFeishuUsers(keyword = '') {
    const q = String(keyword || '').trim()
    if (!q) return { remoteSearched: false, targets: this.store.listFeishuChatTargets() }

    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    const userTok = await this._getValidUserAccessToken()
    let remoteFound = 0

    if (userTok) {
      try {
        const origin = resolveApiOrigin(feishu.tenantBrand)
        const qs = new URLSearchParams({ query: q, page_size: '20' })
        const res = await fetch(`${origin}/open-apis/search/v1/user?${qs.toString()}`, {
          method: 'GET',
          headers: { authorization: `Bearer ${userTok}` },
          signal: AbortSignal.timeout(6000),
        })
        const data = await res.json().catch(() => ({}))
        const users = data?.data?.users || []
        for (const u of users) {
          if (!u?.open_id || u.open_id === feishu.botOpenId) continue
          this.store.upsertFeishuChatTarget({
            targetKey: `p2p_user:${u.open_id}`,
            chatType: 'p2p',
            userOpenId: u.open_id,
            name: u.name || u.open_id,
            subtitle: '飞书账号搜索结果',
            avatarUrl: u.avatar?.avatar_72 || '',
            source: 'user_directory',
          })
          remoteFound++
        }
      } catch {
        // non-fatal
      }
    }

    return {
      remoteSearched: Boolean(userTok),
      remoteFound,
      targets: this.store.listFeishuChatTargets(),
    }
  }

  /**
   * Master Sync: Enumerates ALL Joined Group Chats AND ALL Private-Chat Users under this account/tenant!
   */
  async syncDiscoverableChats() {
    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    const origin = resolveApiOrigin(feishu.tenantBrand)
    const botOpenId = feishu.botOpenId || ''
    let syncedGroups = 0
    let groupMemberUsers = 0
    let directoryUsers = 0
    let contactScopeRestricted = false

    // Engine D: Seed bound owner, allowedOpenIds & historical inbound senders from SQLite
    const historicalSenders = this.store.db.prepare(`
      SELECT DISTINCT sender_id, sender_name FROM feishu_messages
      WHERE direction = 'inbound' AND sender_id LIKE 'ou_%'
    `).all()
    const seedOpenIds = new Map()
    if (feishu.boundOwnerOpenId) seedOpenIds.set(feishu.boundOwnerOpenId, '')
    for (const id of (Array.isArray(feishu.allowedOpenIds) ? feishu.allowedOpenIds : [])) {
      if (id && !seedOpenIds.has(id)) seedOpenIds.set(id, '')
    }
    for (const row of historicalSenders) {
      if (row.sender_id && row.sender_id !== botOpenId && !seedOpenIds.has(row.sender_id)) {
        seedOpenIds.set(row.sender_id, row.sender_name || '')
      }
    }

    for (const [openId, cachedName] of seedOpenIds.entries()) {
      const profile = await this.resolveUserProfile(openId).catch(() => null)
      const displayName = profile?.name || (cachedName && !cachedName.startsWith('ou_') ? cachedName : `飞书用户 (${openId.slice(0, 10)})`)
      const isOwner = openId === feishu.boundOwnerOpenId
      this.store.upsertFeishuChatTarget({
        targetKey: `p2p_user:${openId}`,
        chatType: 'p2p',
        userOpenId: openId,
        name: displayName,
        subtitle: isOwner ? '扫码绑定管理员' : (profile?.jobTitle || '历史交互用户'),
        avatarUrl: profile?.avatarUrl || '',
        source: isOwner ? 'qr_owner' : 'config_seed',
      })
    }

    if (feishu.appId && feishu.appSecret) {
      const tenantToken = await getFeishuTenantToken(feishu.appId, feishu.appSecret, feishu.tenantBrand).catch(() => null)
      if (tenantToken) {
        // Engine A: Fetch all joined group chats AND extract every human member inside each group as selectable P2P users!
        const discoveredGroups = []
        let pageToken = ''
        for (let page = 0; page < 4; page++) {
          const qs = new URLSearchParams({ page_size: '50' })
          if (pageToken) qs.set('page_token', pageToken)
          const res = await fetch(`${origin}/open-apis/im/v1/chats?${qs.toString()}`, {
            method: 'GET',
            headers: { authorization: `Bearer ${tenantToken}` },
            signal: AbortSignal.timeout(7000),
          }).catch(() => null)
          if (!res || !res.ok) break
          const data = await res.json().catch(() => ({}))
          if (typeof data.code === 'number' && data.code !== 0) break
          const items = Array.isArray(data?.data?.items) ? data.data.items : []
          for (const item of items) {
            if (!item?.chat_id) continue
            const gName = item.name || `飞书群 (${item.chat_id.slice(0, 12)})`
            this.store.upsertFeishuChatTarget({
              targetKey: `chat:${item.chat_id}`,
              chatId: item.chat_id,
              chatType: 'group',
              name: gName,
              subtitle: item.description ? String(item.description).slice(0, 60) : `群 ID: ${item.chat_id}`,
              avatarUrl: item.avatar || '',
              source: 'api_sync',
            })
            discoveredGroups.push({ chatId: item.chat_id, name: gName })
            syncedGroups++
          }
          if (!data?.data?.has_more || !data?.data?.page_token) break
          pageToken = data.data.page_token
        }

        // Pull human members from joined groups (up to first 25 groups to keep sync snappy)
        for (const grp of discoveredGroups.slice(0, 25)) {
          groupMemberUsers += await this._enumerateGroupMembersAsP2pUsers({
            token: tenantToken,
            origin,
            chatId: grp.chatId,
            groupName: grp.name,
            botOpenId,
          }).catch(() => 0)
        }

        // Engine B: Enumerate Tenant Contact Directory (`tenant_access_token`)
        const appDirRes = await this._enumerateContactDirectoryUsers({
          token: tenantToken,
          origin,
          sourceTag: 'org_directory',
          botOpenId,
          useScopesEndpoint: true,
        }).catch(() => ({ addedCount: 0, permissionRestricted: true }))
        directoryUsers += appDirRes.addedCount
        contactScopeRestricted = appDirRes.permissionRestricted
      }

      // Engine C: Enumerate Personal Account Visible Contacts (`user_access_token`) if authorized!
      const userToken = await this._getValidUserAccessToken()
      if (userToken) {
        const userDirRes = await this._enumerateContactDirectoryUsers({
          token: userToken,
          origin,
          sourceTag: 'user_directory',
          botOpenId,
          useScopesEndpoint: false,
        }).catch(() => ({ addedCount: 0, permissionRestricted: false }))
        directoryUsers += userDirRes.addedCount
        if (userDirRes.addedCount > 0) {
          contactScopeRestricted = false
        }
      }
    }

    const allTargets = this.store.listFeishuChatTargets()
    const p2pCount = allTargets.filter(t => t.chatType === 'p2p').length
    const groupCount = allTargets.filter(t => t.chatType !== 'p2p').length

    this.lastSyncStats = {
      syncedAt: new Date().toISOString(),
      syncedGroups,
      p2pCount,
      groupCount,
      groupMemberUsers,
      directoryUsers,
      contactScopeRestricted,
      hasUserDirectoryToken: Boolean(feishu.userAccessToken || feishu.userRefreshToken),
    }

    return {
      ...this.lastSyncStats,
      targets: allTargets,
    }
  }
}
