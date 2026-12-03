import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { AutoClawRuntime, createApiHandler, createManagementTool, createHttpAdapter, apply, Config } from '../index.js'
import { mergeLocalAccounts } from '../src/accounts.js'
import { createWalletCache, parseWallet } from '../src/wallet.js'
import { parseModelConfig, fetchModelConfig } from '../src/adapter.js'
import { normalizeSettings, validateSettings } from '../src/settings.js'

const MODEL = {id:'test-model',name:'Test model',contextWindow:131072,maxTokens:1024,supportsImage:true,creditCostFactor:0.4}
const account = (key, extra={}) => ({accountKey:key,accountId:key,phone:'13912345678',token:`secret-token-${key}`,hasCredential:true,active:key==='a',...extra})
const make = (options={}) => new AutoClawRuntime({scanner:async()=>[account('a'),account('b')],localCatalog:()=>[MODEL],fetchCatalog:async()=>[MODEL],fetchWallet:async token=>parseWallet({total_balance:token.endsWith('a')?7:9,wallets:[]}),persist:async()=>{},...options})
async function collect(iterable) {const all=[]; for await(const v of iterable) all.push(v);return all}
const stop = {type:'finish',reason:{kind:'stop'}}

test('Config schema and invalid user settings reject without writes', () => {
  const parsed = Config({}).get()
  assert.equal(parsed.autoFailover,true)
  assert.equal(parsed.creditsPosition,'input')
  assert.equal(normalizeSettings().creditsPosition,'input')
  assert.equal(normalizeSettings({creditsPosition:'below'}).creditsPosition,'below')
  assert.equal(normalizeSettings({creditsPosition:'bogus'}).creditsPosition,'input')
  assert.throws(()=>validateSettings(normalizeSettings(),{refreshIntervalSeconds:3}))
  assert.throws(()=>validateSettings(normalizeSettings(),{selectedAccountKey:3}))
  assert.throws(()=>validateSettings(normalizeSettings(),{contextOverrides:{x:10}}))
  assert.throws(()=>validateSettings(normalizeSettings(),{token:'secret'}))
  assert.throws(()=>validateSettings(normalizeSettings(),{creditsPosition:'sidebar'}))
  assert.throws(()=>validateSettings(normalizeSettings(),{creditsPosition:true}))
})

test('inference cache is matched by identity; never applied to another account', () => {
  const jwt = id => `e.${Buffer.from(JSON.stringify({sub:id})).toString('base64url')}.s`
  const rows = mergeLocalAccounts([account('a',{token:jwt('uid-a')}),account('b',{token:jwt('uid-b')})],{token:jwt('uid-b'),expiresAt:Date.now()+1000000})
  assert.equal(rows[0].inferenceToken,jwt('uid-a'))
  assert.equal(rows[1].inferenceToken,jwt('uid-b'))
  const unlinked = mergeLocalAccounts([account('a')],{token:jwt('uid-z')})
  assert.equal(unlinked.length,2)
  assert.equal(unlinked[0].inferenceToken,'secret-token-a')
})

test('wallet cache isolates identities and merges concurrent reads', async () => {
  let calls=0
  const cache=createWalletCache({fetcher:async token=>{calls++;await Promise.resolve();return {total:token==='a'?1:2}}})
  const a=await Promise.all([cache.get('a'),cache.get('a')])
  assert.equal(calls,1)
  assert.equal(a[0].total,1)
  assert.equal((await cache.get('b')).total,2)
  assert.equal(calls,2)
  cache.invalidate('a')
  await cache.get('a')
  assert.equal(calls,3)
})

test('unknown wallet total is undefined rather than zero', () => assert.equal(parseWallet({}).total,undefined))

test('snapshot masks phone and never contains credential material', async () => {
  const r=make();await r.refresh()
  const snap=r.snapshot();assert.equal(snap.account.phone,'139****5678')
  assert.equal(snap.wallet.total,7)
  assert.equal(snap.catalog.source,'remote')
  assert.equal(JSON.stringify(snap).includes('secret-token'),false)
  assert.equal(r.safe(new Error('token=abc Bearer supersecrethere')), 'token=[redacted] Bearer [redacted]')
  r.dispose()
})

test('refresh really rescans account credentials and refreshes selected identity data', async () => {
  let scans=0
  const r=make({scanner:async()=>{scans++;return [account('a'),account('b')]}})
  await r.refresh();assert.equal(scans,1)
  await r.selectAccount('b');await r.refresh()
  assert.equal(scans,2)
  assert.equal(r.snapshot().wallet.total,9)
  r.dispose()
})

test('configuration save is serialized, validated and only success changes state', async () => {
  const saved=[]
  const r=make({persist:async settings=>{await Promise.resolve();saved.push(settings)}})
  await r.scan()
  await Promise.all([r.saveSettings({showComposerCredits:false}),r.saveSettings({autoFailover:false})])
  assert.equal(r.settings.showComposerCredits,false)
  assert.equal(r.settings.autoFailover,false)
  assert.equal(saved.length,2)
  r.persist=async()=>{throw new Error('disk failure')}
  await assert.rejects(r.saveSettings({autoFailover:true}),/disk failure/)
  assert.equal(r.settings.autoFailover,false)
  r.dispose()
})

test('failed rescan discards stale login state and expired accounts are unavailable', async () => {
  const r=make();await r.scan();r.scanner=async()=>{throw new Error('scan failed')}
  await r.scan(true);assert.equal(r.snapshot().signedIn,false)
  assert.equal(r.snapshot().accounts.length,0)
  r.dispose()
  const expired=make({scanner:async()=>[account('a',{expiresAt:Date.now()-100})]})
  await expired.scan();assert.equal(expired.snapshot().accounts[0].expired,true)
  await assert.rejects(collect(expired.stream({model:MODEL.id},[])),/登录态/)
  expired.dispose()
})

test('pre-output AUTH failure switches once; error text and notices are redacted', async () => {
  const calls=[]
  const r=make({chat:async function*({token}){calls.push(token);if(token.endsWith('a'))throw Object.assign(new Error('expired secret-token-a'),{code:'AUTH'});yield stop}})
  const events=await collect(r.stream({model:MODEL.id},[{role:'user',content:'hi'}]))
  assert.equal(events.at(-1),stop)
  assert.equal(calls.length,2)
  assert.equal(r.snapshot().lastFailover.to,'b')
  assert.equal(JSON.stringify(r.snapshot()).includes('secret-token'),false)
  r.dispose()
})

test('busy cooldown is model scoped, not exhausted-credit or whole-account quarantine', async () => {
  const r=make({chat:async function*({token}){if(token.endsWith('a'))throw Object.assign(new Error('busy 810001'),{code:'RATE_LIMIT'});yield stop}})
  await collect(r.stream({model:MODEL.id},[]))
  assert.equal(r.candidates('another-model').some(a=>a.accountKey==='a'),true)
  assert.equal(r.candidates(MODEL.id).some(a=>a.accountKey==='a'),false)
  r.dispose()
})

test('never switches after stream output or when auto failover is disabled', async () => {
  let count=0
  const r=make({chat:async function*(){count++;yield {type:'text-delta',index:0,text:'x'};throw Object.assign(new Error('late error'),{code:'AUTH'})}})
  await assert.rejects(collect(r.stream({model:MODEL.id},[])),/late error/)
  assert.equal(count,1)
  r.dispose()
  const fixed=make({config:{autoFailover:false,selectedAccountKey:'a'},scanner:async()=>[account('a',{expiresAt:1}),account('b')],chat:async function*(){throw new Error('must not call')}})
  await assert.rejects(collect(fixed.stream({model:MODEL.id},[])),/自动切换已关闭/)
  fixed.dispose()
})

test('provider catalog respects model and image switches; context comes from same catalog', async () => {
  const r=make();const adapter=createHttpAdapter(r)
  let info=await adapter.resolveModel('autoclaw',MODEL.id)
  assert.equal(info.context.contextWindow,131072)
  assert.equal(info.badge.text,'×0.4')
  await r.saveSettings({imageDisabledModels:[MODEL.id],contextOverrides:{[MODEL.id]:65536}})
  info=await adapter.resolveModel('autoclaw',MODEL.id)
  assert.deepEqual(info.inputModalities,['text'])
  assert.equal(info.context.contextWindow,65536)
  await assert.rejects(collect(adapter.stream({model:MODEL.id,messages:[{role:'user',content:[{type:'image',data:'AA=='}]}]})),/图片输入/)
  await r.saveSettings({disabledModels:[MODEL.id]})
  assert.deepEqual(await adapter.listModels('autoclaw'),[])
  await assert.rejects(adapter.resolveModel('autoclaw',MODEL.id),/关闭/)
  r.dispose()
})

test('catalog preserves last good data on refresh failure and handles wrapped upstream catalog', async () => {
  assert.equal(parseModelConfig({data:{models:[{...MODEL,input:['text','image']}]}})[0].id,MODEL.id)
  const r=make();await r.refresh();r.fetchCatalog=async()=>{throw new Error('offline')}
  await r.refresh();assert.equal(r.snapshot().catalog.source,'remote');assert.match(r.snapshot().catalog.error,/offline/)
  assert.equal(r.snapshot().models.length,1)
  r.dispose()
})

test('a model test is explicit, bounded and only uses the selected account/model', async () => {
  const calls=[]
  const r=make({chat:async function* (opts){calls.push(opts);yield {type:'text-delta',index:0,text:'你好'};yield stop}})
  await r.scan();await r.selectAccount('b')
  const res=await r.test(MODEL.id)
  assert.equal(res.ok,true);assert.equal(res.reply,'你好')
  assert.equal(calls.length,1);assert.equal(calls[0].token,'secret-token-b')
  assert.equal(calls[0].model,MODEL.id);assert.equal(calls[0].attempts,1)
  await assert.rejects(r.test('fake-model'),/请选择/)
  assert.equal(calls.length,1)
  r.dispose()
})

async function api(handler, path, method='GET', body, headers={}) {
  const req=Readable.from(body===undefined?[]:[Buffer.from(typeof body==='string'?body:JSON.stringify(body))])
  req.url=`/api/autoclaw/${path}`;req.method=method;req.headers={...headers,...(body===undefined?{}:{'content-type':headers['content-type']??'application/json'})}
  const res=new EventEmitter();res.writeHead=(status,h)=>{res.status=status;res.headers=h};res.end=text=>{res.text=text;res.writableEnded=true}
  await handler(req,res)
  return {status:res.status,headers:res.headers,data:JSON.parse(res.text)}
}

test('API rejects unauthenticated calls before reading state/body, with strict HTTP semantics', async () => {
  let called=0
  const r=make({scanner:async()=>{called++;return []}})
  const denied=createApiHandler(r,{requestRejection:()=>401})
  assert.equal((await api(denied,'status')).status,401);assert.equal(called,0)
  const handler=createApiHandler(r,{requestRejection:()=>undefined})
  assert.equal((await api(handler,'refresh','GET')).status,405)
  assert.equal((await api(handler,'missing')).status,404)
  assert.equal((await api(handler,'settings','POST','{bad')).status,400)
  assert.equal((await api(handler,'settings','POST','x'.repeat(65000))).status,413)
  assert.equal((await api(handler,'refresh','POST',{}, {'content-type':'text/plain'})).status,415)
  assert.equal((await api(handler,'settings','POST',{refreshIntervalSeconds:1})).status,400)
  r.dispose()
})

test('API and management tool perform the same operations', async () => {
  const r=make();await r.scan()
  const handler=createApiHandler(r,{requestRejection:()=>undefined})
  const tool=createManagementTool(r)
  await api(handler,'settings','POST',{showComposerCredits:false})
  assert.equal(r.settings.showComposerCredits,false)
  await tool.execute({action:'settings',settings:{showComposerCredits:true}},{signal:new AbortController().signal})
  assert.equal(r.settings.showComposerCredits,true)
  await tool.execute({action:'select',accountKey:'b'},{signal:new AbortController().signal})
  assert.equal(r.snapshot().account.accountKey,'b')
  assert.equal(tool.name,'autoclaw_manage')
  r.dispose()
})

test('registration owns adapter and optional contributions through disposers', () => {
  const cleanups=[];let removed=0
  const ctx={llm:{registerAdapter:()=>()=>removed++,registerConfigurableProviders:()=>()=>removed++,registerModelDiscovery:()=>()=>removed++},effect:setup=>{const cleanup=setup();if(cleanup)cleanups.push(cleanup)},inject:()=>{},logger:{info(){}}}
  apply(ctx,{})
  for(const cleanup of cleanups.reverse())cleanup()
  assert.equal(removed,3)
})
