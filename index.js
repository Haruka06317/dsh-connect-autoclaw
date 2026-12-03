import { AutoClawRuntime } from './src/runtime.js'
import { createHttpAdapter } from './src/provider.js'
import { fetchModelConfig } from './src/adapter.js'
import { asLlmError } from './src/llm-error.js'
import { tryDshLlm } from './src/dsh-peer.js'
import { API_BASE, PROVIDER_ID, PROVIDER_NAME } from './src/product.js'
import { apiBase } from './src/endpoint.js'
export { Config } from './src/settings.js'
export { AutoClawRuntime, createHttpAdapter }
export const name = 'connect-autoclaw'
export const inject = ['llm']

function json(res, status, value, headers = {}) {
  const body = JSON.stringify(value)
  res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers})
  res.end(body)
}

async function readBody(req, signal, limit = 64000) {
  const chunks = []
  let size = 0
  for await (const part of req) {
    signal.throwIfAborted()
    const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part)
    size += chunk.length
    if (size > limit) throw Object.assign(new Error('请求体超过 64 KB'), {status:413})
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  let value
  try {value = JSON.parse(Buffer.concat(chunks).toString('utf8'))} catch {throw Object.assign(new Error('请求体不是有效 JSON'), {status:400})}
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Object.assign(new Error('请求体必须是对象'), {status:400})
  return value
}

/** One route handler and one tool call the same runtime operations. */
export function createApiHandler(runtime, connection) {
  const actions = new Map([['status',['GET','status']],['refresh',['POST','refresh']],['accounts/select',['POST','select']],['settings',['POST','settings']],['test',['POST','test']]])
  return async (req, res) => {
    const rejection = connection?.requestRejection(req) ?? (connection ? undefined : 403)
    if (rejection) return json(res, rejection, {error:'DSH connection authentication required'})
    const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/^\/api\/autoclaw\/?/, '').replace(/\/+$/, '')
    const match = actions.get(path)
    if (!match) return json(res, 404, {error:'未找到该 AutoClaw 接口'})
    if (req.method !== match[0]) return json(res, 405, {error:'请求方法不匹配'}, {allow:match[0]})
    if (req.method === 'POST' && !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] ?? ''))) return json(res, 415, {error:'请使用 application/json'})
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, 55000)
    req.once?.('aborted', abort)
    res.once?.('close', abort)
    try {
      const body = req.method === 'POST' ? await readBody(req, controller.signal) : {}
      const result = await runtime.action(match[1], body, controller.signal)
      if (!res.destroyed && !res.writableEnded) json(res, 200, result)
    } catch (error) {
      const status = error.status ?? (['INVALID_SETTINGS','INVALID_ACTION','INVALID_MODEL'].includes(error.code) || error instanceof TypeError ? 400 : error.code === 'TEST_BUSY' ? 409 : 500)
      if (!res.destroyed && !res.writableEnded) json(res, status, {ok:false,error:runtime.safe(error),code:error.code ?? 'REQUEST_ERROR'})
    } finally {
      clearTimeout(timer)
      req.removeListener?.('aborted', abort)
      res.removeListener?.('close', abort)
    }
  }
}

export function createManagementTool(runtime) {
  return {
    name:'autoclaw_manage',
    description:'Read AutoClaw connection status, refresh local account/catalog/credit metadata, select a local account, save connector settings, or explicitly test ONE model. test spends upstream credits; use only when the user requests it. Never returns tokens or modifies AutoClaw files.',
    parameters:{type:'object', properties:{action:{type:'string',enum:['status','refresh','select','settings','test']},accountKey:{type:'string'},model:{type:'string'},settings:{type:'object',description:'Partial connector settings; see status.settings for current values.'}},required:['action'],additionalProperties:false},
    output:{schema:{type:'object'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value,null,2)}]},
    timeoutMs:60000,
    isConcurrencySafe: args => args?.action === 'status',
    async execute(args, exec) {
      if (!args || typeof args !== 'object') throw new TypeError('参数必须是对象')
      return runtime.action(args.action, args.action === 'settings' ? {settings:args.settings ?? {}} : args, exec.signal)
    }
  }
}

export async function discoverDraftModels(request, signal, { fetcher } = {}) {
  if (!request || typeof request !== 'object') throw asLlmError(new TypeError('模型发现请求必须是对象'), 'INVALID_DISCOVERY')
  if (request.provider && request.provider !== PROVIDER_ID) {
    throw asLlmError(Object.assign(new Error('此模型发现只处理 AutoClaw provider。'), {code:'DISCOVERY_UNSUPPORTED'}))
  }
  if (request.baseURL) {
    let origin
    try { origin = new URL(request.baseURL).origin } catch { throw asLlmError(Object.assign(new Error('AutoClaw 模型发现地址无效。'), {code:'INVALID_DISCOVERY'})) }
    if (origin !== new URL(apiBase(API_BASE)).origin) {
      throw asLlmError(Object.assign(new Error('AutoClaw 模型发现只接受固定服务端点。'), {code:'DISCOVERY_UNSUPPORTED'}))
    }
  }
  if (typeof request.apiKey !== 'string' || request.apiKey.trim() === '') {
    throw asLlmError(Object.assign(new Error('模型发现需要一次性提供 AutoClaw 账号令牌；该值只用于本次目录查询，不会保存。'), {code:'MISSING_CREDENTIAL'}))
  }
  const key = tryDshLlm()?.assertUsableApiKey
    ? tryDshLlm().assertUsableApiKey(request.apiKey, 'dsh-connect-autoclaw', 'AutoClaw draft credential')
    : request.apiKey.trim()
  try {
    const models = await fetchModelConfig(key, {signal, fetcher})
    return models.map(model => ({
      id: model.id,
      name: model.name,
      ...(model.contextWindow ? {contextWindow:model.contextWindow} : {}),
      ...(model.maxTokens ? {maxTokens:Math.min(model.maxTokens, 32768)} : {}),
      inputModalities: model.supportsImage ? ['text','image'] : ['text']
    }))
  } catch (error) {
    throw asLlmError(error, 'DISCOVERY_FAILED')
  }
}

export function apply(ctx, config = {}) {
  const logger = ctx.logger ?? console
  let attachments
  let persist
  const currentConfig = () => (typeof config?.get === 'function' ? config.get() : config) ?? {}
  const runtime = new AutoClawRuntime({config:currentConfig(),onModelsChanged:()=>ctx.emit?.('llm/models-updated',PROVIDER_ID),persist:async next => {
    if (!persist) throw Object.assign(new Error('此 profile 未提供配置保存服务'), {code:'CONFIG_READ_ONLY'})
    await persist(next)
  }})
  // canSave reflects actual availability, not the existence of the above closure.
  runtime.persist = undefined
  const adapter = createHttpAdapter(runtime, {getAttachments:()=>attachments,fileRequestText: ref => ctx.llm.fileRequestText(ref)})
  const settingsNs = ctx.fiber?.entry?.options?.id ?? name
  const registrations = []
  try {
    registrations.push(ctx.llm.registerAdapter([PROVIDER_ID],adapter))
    registrations.push(ctx.llm.registerConfigurableProviders([{
      provider:PROVIDER_ID,
      displayName:PROVIDER_NAME,
      settingsNs,
      settingsPath:[],
      declared:false,
      defaultBaseURL:apiBase(API_BASE)
    }]))
    registrations.push(ctx.llm.registerModelDiscovery(settingsNs, discoverDraftModels))
  } catch (error) {
    for (const release of registrations.reverse()) {
      try { release?.() } catch (cleanupError) { logger.warn?.('[connect-autoclaw] provider registration rollback failed', cleanupError) }
    }
    runtime.dispose()
    throw error
  }
  ctx.effect(() => () => {
    for (const release of registrations.reverse()) {
      try { release?.() } catch (error) { logger.warn?.('[connect-autoclaw] provider cleanup failed', error) }
    }
    runtime.dispose()
  }, 'autoclaw: provider and state')

  ctx.on?.('loader/volatile-update', () => {
    try {
      const result = runtime.updateConfig(currentConfig())
      if (result.pathsChanged) {
        void runtime.scan(true).catch(error => logger.warn?.('[connect-autoclaw] config rescan failed', runtime.safe(error)))
      }
    } catch (error) {
      logger.warn?.('[connect-autoclaw] volatile config update rejected', runtime.safe(error))
    }
  })

  if (typeof ctx.inject === 'function') {
    ctx.inject(['attachments'], scoped => scoped.effect(() => {attachments = scoped.attachments; return () => {attachments=undefined}}))
    ctx.inject(['configEditor'], scoped => scoped.effect(() => {
      const entry = ctx.fiber?.entry
      if (entry !== undefined) {
        persist = next => scoped.configEditor.edit(entry, current => ({...current,...next}))
        runtime.persist = next => persist(next)
      }
      return () => {persist=undefined;runtime.persist=undefined}
    }))
    ctx.inject(['webServer','connection'], scoped => scoped.effect(() => scoped.webServer.register({kind:'prefix',path:'/api/autoclaw',handler:createApiHandler(runtime,scoped.connection)}), 'autoclaw: authenticated API'))
    ctx.inject(['tools'], scoped => scoped.effect(() => scoped.tools.register(createManagementTool(runtime)), 'autoclaw: management tool'))
  }
  logger.info?.('[connect-autoclaw] AutoClaw provider registered')
}
