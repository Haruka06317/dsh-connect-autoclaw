import test from 'node:test'
import assert from 'node:assert/strict'
import {AutoClawRuntime} from '../index.js'
import {parseWallet} from '../src/wallet.js'
const model = {id:'one',name:'One',contextWindow:65536,maxTokens:1024}
const fixture = extra => new AutoClawRuntime({
  scanner:async()=>['a','b'].map(k=>({accountKey:k,token:'test-'+k,hasCredential:true,active:k==='a'})),
  localCatalog:()=>[model],fetchCatalog:async()=>[model],
  fetchWallet:async token=>parseWallet({total_balance:token.endsWith('a')?1:2,wallets:[]}),
  persist:async()=>{},...extra
})

test('switching accounts immediately loads the new identity metadata and timestamps',async()=>{
  let now=100000
  const r=fixture({now:()=>now})
  await r.refresh();assert.equal(r.snapshot().wallet.total,1)
  now+=1000
  const next=await r.selectAccount('b')
  assert.equal(next.account.accountKey,'b')
  assert.equal(next.wallet.total,2)
  assert.equal(next.updatedAt,now)
  assert.equal(next.catalog.source,'remote')
  r.dispose()
})

test('a changed catalog notifies model consumers while identical refreshes do not',async()=>{
  let notifications=0
  const r=fixture({onModelsChanged:()=>notifications++})
  await r.refresh();assert.equal(notifications,2)
  await r.refresh();assert.equal(notifications,2)
  r.fetchCatalog=async()=>[{...model,id:'two'}]
  await r.refresh();assert.equal(notifications,3)
  assert.equal(r.snapshot().models[0].id,'two')
  r.dispose()
})

test('simultaneous model tests produce only one inference and one TEST_BUSY',async()=>{
  let calls=0
  const r=fixture({chat:async function*(){calls++;yield {type:'text-delta',index:0,text:'你好'};yield {type:'finish',reason:{kind:'stop'}}}})
  const results=await Promise.allSettled([r.test('one'),r.test('one')])
  assert.equal(calls,1)
  assert.equal(results.filter(v=>v.status==='fulfilled'&&v.value.ok).length,1)
  assert.equal(results.find(v=>v.status==='rejected').reason.code,'TEST_BUSY')
  r.dispose()
})

test('first status advertises in-flight hydration so the client polls promptly',async()=>{
  let release
  const gate=new Promise(resolve=>{release=resolve})
  const r=fixture({fetchWallet:async()=>{await gate;return parseWallet({total_balance:1})}})
  try {const snap=await r.status();assert.equal(snap.refreshing,true)}
  finally {release();if(r.refreshTask)await r.refreshTask;r.dispose()}
})

test('missing individual wallet balance is unknown instead of zero',()=>{
  assert.equal(parseWallet({wallets:[{display:true,public_wallet_type:'reward'}]}).visible[0].balance,undefined)
})

test('configuration save can finish correctly when ConfigEditor reloads its owning fiber',async()=>{
  const r=fixture()
  await r.scan()
  r.persist=async()=>r.dispose()
  const saved=await r.saveSettings({showComposerCredits:false})
  assert.equal(saved.settings.showComposerCredits,false)
  assert.equal(saved.accounts.length,2)
})
