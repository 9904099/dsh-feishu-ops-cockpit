import { randomUUID } from 'node:crypto'
import * as LarkNs from '@larksuiteoapi/node-sdk'
import * as QRCodeNs from 'qrcode'
import { getFeishuTenantToken, handleFeishuTrustedEvent } from './feishu.js'

const Lark = LarkNs?.EventDispatcher ? LarkNs : (LarkNs?.default || LarkNs)
const QRCode = QRCodeNs?.toString ? QRCodeNs : (QRCodeNs?.default || QRCodeNs)

function resolveApiOrigin(tenantBrand = 'feishu') {
  return tenantBrand === 'lark' ? 'https://open.larksuite.com' : 'https://open.feishu.cn'
}

/**
 * Manages:
 * 1. One-Click Feishu/Lark Bot QR-Code Binding (`@larksuiteoapi/node-sdk` `registerApp` + inline SVG QR Data URI);
 * 2. Outbound WebSocket Long Connection (`WSClient` + `EventDispatcher` for `im.message.receive_v1` & `card.action.trigger`);
 * 3. Discovery & Metadata Resolution of Group Chats (`GET /im/v1/chats`) and Private DMs (`p2p`) for Checkbox Monitoring Scope.
 */
export class FeishuConnectorManager {
  constructor({ store, service, logger = console, registerAppFn = null, wsClientFactory = null }) {
    this.store = store
    this.service = service
    this.logger = logger
    this._registerAppFn = registerAppFn || Lark.registerApp
    this._wsClientFactory = wsClientFactory || ((cfg) => new Lark.WSClient(cfg))

    this.qrSession = null // { sessionId, status, qrUrl, qrSvgDataUrl, expireIn, startedAt, expiresAt, error, result, abortController }
    this.wsClient = null
    this.wsKey = ''
    this.wsState = 'idle' // 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'
    this.wsLastError = ''
    this._userCache = new Map() // openId -> { name, expiresAt }
    this._chatCache = new Map() // chatId -> { name, avatarUrl, expiresAt }
  }

  stop() {
    this.cancelQrBinding()
    this.stopWsConnection()
  }

  // ── 1. QR-Code One-Click Bot Binding ───────────────────────────────────────

  getQrBindingStatus() {
    const settings = this.store.getSettings({ maskSecrets: true })
    const rawFeishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    const isBound = Boolean(rawFeishu.appId && rawFeishu.appSecret)
    const wsLive = this.wsClient?.getConnectionStatus?.()?.state || this.wsState

    return {
      bound: isBound,
      appId: settings.feishu?.appId || '',
      botName: settings.feishu?.botName || (rawFeishu.appId ? `飞书机器人 (${rawFeishu.appId})` : ''),
      tenantBrand: settings.feishu?.tenantBrand || 'feishu',
      boundOwnerOpenId: settings.feishu?.boundOwnerOpenId || '',
      wsEnabled: Boolean(rawFeishu.wsEnabled),
      wsState: isBound && rawFeishu.wsEnabled ? wsLive : 'idle',
      wsLastError: this.wsLastError,
      qrSession: this.qrSession ? {
        sessionId: this.qrSession.sessionId,
        status: this.qrSession.status,
        qrUrl: this.qrSession.qrUrl,
        qrSvgDataUrl: this.qrSession.qrSvgDataUrl,
        expireIn: this.qrSession.expireIn,
        startedAt: this.qrSession.startedAt,
        expiresAt: this.qrSession.expiresAt,
        error: this.qrSession.error,
        result: this.qrSession.result,
      } : null,
    }
  }

  cancelQrBinding() {
    if (this.qrSession?.abortController) {
      try {
        this.qrSession.abortController.abort()
      } catch {
        // ignore
      }
    }
    if (this.qrSession && (this.qrSession.status === 'starting' || this.qrSession.status === 'qr_ready' || this.qrSession.status === 'polling')) {
      this.qrSession.status = 'cancelled'
      this.qrSession.abortController = null
    }
    return this.getQrBindingStatus()
  }

  async startQrBinding({ botName = 'DSH 运维工单智能体', existingAppId = '' } = {}) {
    this.cancelQrBinding()

    const sessionId = `qr-${randomUUID().slice(0, 8)}`
    const abortController = new AbortController()
    const session = {
      sessionId,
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
    const readyPromise = new Promise((resolve) => {
      resolveReady = resolve
    })
    const readyTimeout = setTimeout(() => resolveReady(), 6000)
    readyTimeout.unref?.()

    const runPromise = (async () => {
      try {
        const regResult = await this._registerAppFn({
          source: 'dsh-feishu-ops-cockpit',
          signal: abortController.signal,
          ...(existingAppId ? { appId: String(existingAppId).trim() } : {}),
          appPreset: {
            name: String(botName || 'DSH 运维工单智能体').slice(0, 40),
            desc: 'DeepSeek Harness 飞书主动运维工单识别、人机协同方案审核与自动回执智能体',
          },
          addons: {
            scopes: {
              tenant: [
                'im:chat:readonly',
                'im:message',
                'im:message.group_msg',
                'im:message.p2p_msg:readonly',
                'im:message:send_as_bot',
                'im:message:update',
                'im:resource',
                'contact:user.base:readonly',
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
              const svg = await QRCode.toString(info.url, {
                type: 'svg',
                margin: 1,
                width: 216,
                color: { dark: '#111827', light: '#ffffff' },
              })
              session.qrSvgDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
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

        // Fetch bot info & owner profile if available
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
            botName: botMeta?.appName || botName || `飞书机器人 (${appId})`,
            botOpenId: botMeta?.openId || '',
            tenantBrand,
            boundOwnerOpenId: ownerOpenId,
            wsEnabled: true,
            scopeConfigured: true,
            allowedOpenIds: nextAllowedOpenIds,
          },
        }, 'feishu-qr-bind')

        // Auto-register the scanning owner's private DM (`p2p`) as monitored by default!
        if (ownerOpenId) {
          const ownerName = await this.resolveUserName(ownerOpenId).catch(() => '')
          this.store.upsertFeishuChatTarget({
            targetKey: `p2p_user:${ownerOpenId}`,
            chatType: 'p2p',
            userOpenId: ownerOpenId,
            name: ownerName ? `${ownerName}（扫码管理员私聊）` : `扫码管理员私聊 (${ownerOpenId.slice(0, 10)}…)`,
            monitored: true,
            source: 'qr_owner',
          })
        }

        // Start WebSocket Long Connection immediately & sync joined group chats into the checkbox list!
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

    // Swallow detached promise errors (already recorded on `session`)
    void runPromise.catch(() => {})

    await readyPromise
    return this.getQrBindingStatus()
  }

  // ── 2. Outbound WebSocket Long Connection (`WSClient`) ─────────────────────

  stopWsConnection() {
    if (this.wsClient) {
      try {
        this.wsClient.close({ force: true })
      } catch {
        // ignore teardown errors
      }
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

  // ── 3. Group Chat & Private DM Discovery for Checkbox Scope ────────────────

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
    if (!openId) return ''
    const cached = this._userCache.get(openId)
    if (cached && cached.expiresAt > Date.now()) return cached.name

    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    if (!feishu.appId || !feishu.appSecret) return ''
    try {
      const token = await getFeishuTenantToken(feishu.appId, feishu.appSecret, feishu.tenantBrand)
      if (!token) return ''
      const origin = resolveApiOrigin(feishu.tenantBrand)
      const res = await fetch(`${origin}/open-apis/contact/v3/users/${encodeURIComponent(openId)}?user_id_type=open_id`, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      })
      if (!res.ok) return ''
      const data = await res.json().catch(() => ({}))
      const name = data?.data?.user?.name || ''
      if (name) {
        this._userCache.set(openId, { name, expiresAt: Date.now() + 30 * 60 * 1000 })
      }
      return name
    } catch {
      return ''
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
   * Actively sync all Feishu Group Chats the bot has joined (`GET /open-apis/im/v1/chats`),
   * plus seed any configured `allowedOpenIds` / `boundOwnerOpenId` as selectable P2P targets.
   */
  async syncDiscoverableChats() {
    const feishu = this.store.getSettings({ maskSecrets: false }).feishu || {}
    let syncedGroups = 0

    // Ensure known P2P users (bound owner + allowedOpenIds) exist as selectable private-chat rows
    const knownUsers = Array.from(new Set([
      ...(feishu.boundOwnerOpenId ? [feishu.boundOwnerOpenId] : []),
      ...(Array.isArray(feishu.allowedOpenIds) ? feishu.allowedOpenIds : []),
    ])).filter(Boolean)

    for (const openId of knownUsers) {
      const uName = await this.resolveUserName(openId).catch(() => '')
      this.store.upsertFeishuChatTarget({
        targetKey: `p2p_user:${openId}`,
        chatType: 'p2p',
        userOpenId: openId,
        name: uName ? `${uName}` : `飞书用户 (${openId.slice(0, 12)})`,
        source: openId === feishu.boundOwnerOpenId ? 'qr_owner' : 'config_seed',
      })
    }

    if (feishu.appId && feishu.appSecret) {
      const token = await getFeishuTenantToken(feishu.appId, feishu.appSecret, feishu.tenantBrand)
      if (token) {
        const origin = resolveApiOrigin(feishu.tenantBrand)
        let pageToken = ''
        for (let page = 0; page < 4; page++) {
          const qs = new URLSearchParams({ page_size: '50' })
          if (pageToken) qs.set('page_token', pageToken)
          const res = await fetch(`${origin}/open-apis/im/v1/chats?${qs.toString()}`, {
            method: 'GET',
            headers: { authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(7000),
          })
          if (!res.ok) break
          const data = await res.json().catch(() => ({}))
          if (typeof data.code === 'number' && data.code !== 0) break
          const items = Array.isArray(data?.data?.items) ? data.data.items : []
          for (const item of items) {
            if (!item?.chat_id) continue
            this.store.upsertFeishuChatTarget({
              targetKey: `chat:${item.chat_id}`,
              chatId: item.chat_id,
              chatType: 'group',
              name: item.name || `飞书群 (${item.chat_id.slice(0, 12)})`,
              avatarUrl: item.avatar || '',
              source: 'api_sync',
            })
            syncedGroups++
          }
          if (!data?.data?.has_more || !data?.data?.page_token) break
          pageToken = data.data.page_token
        }
      }
    }

    return {
      syncedGroups,
      targets: this.store.listFeishuChatTargets(),
    }
  }
}
