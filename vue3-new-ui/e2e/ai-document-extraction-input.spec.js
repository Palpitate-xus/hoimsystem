const {test,expect}=require('@playwright/test');
const {startDocumentExtractionInputHarness}=require('./fixtures/document-extraction-input-harness.cjs');
const {setupDocumentExtractionInput,fixture:f}=require('./fixtures/document-extraction-input-ui.cjs');
let harness;
test.beforeAll(async()=>{harness=await startDocumentExtractionInputHarness();});
test.afterAll(async()=>{await harness?.close();});
test.afterEach(async({page})=>{expect(page.__documentInputContext?.errors||[]).toEqual([]);expect(page.__documentInputContext?.unexpected||[]).toEqual([]);});
const oid=f.original_published.snapshot.original_id;
async function open(page,config={},initial={}){const ctx=await setupDocumentExtractionInput(page,config);await page.addInitScript(value=>{window.__documentInputInitial=value;},initial);await page.goto(harness.origin);await page.waitForFunction(()=>!!window.__documentInputProbe);return ctx;}
async function ready(page,config={},initial={}){const ctx=await open(page,config,initial);await expect(page.getByRole('button',{name:'刷新原文目录并清除选择',exact:true})).toBeEnabled();await expect(page.getByRole('row').filter({hasText:f.original_published.snapshot.metadata.title})).toBeVisible();return ctx;}
async function select(page){await page.getByRole('row').filter({hasText:f.original_published.snapshot.metadata.title}).getByRole('button',{name:'选择并核对完整原件',exact:true}).click();await expect(page.getByLabel('已核对抽取原件')).toBeVisible();}
async function selection(page){return page.evaluate(()=>window.__documentInputProbe.scope.selection);}
async function flush(page){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function holdCrypto(page){await page.evaluate(()=>{const actual=crypto.subtle.digest.bind(crypto.subtle);let once=true;window.__documentInputHash={started:0,settled:0,held:false};crypto.subtle.digest=async(...args)=>{window.__documentInputHash.started++;if(once){once=false;window.__documentInputHash.held=true;await new Promise(resolve=>{window.__documentInputHash.release=resolve;});}const result=await actual(...args);window.__documentInputHash.settled++;return result;};});}
test('explicit fresh full proof emits only ID reference and unchanged original; no first-row selection',async({page})=>{
 const ctx=await ready(page);expect(await selection(page)).toBe(null);expect(ctx.calls.filter(c=>c.path==='/originals/'+oid)).toHaveLength(0);await select(page);
 expect(await selection(page)).toEqual({ready:true,references:{document_original_id:oid},original:f.original_published});await page.getByRole('button',{name:'展开已核对完整原文',exact:true}).click();expect(await page.getByLabel('抽取所选完整原文').textContent()).toBe(f.original_published.snapshot.text);expect(ctx.calls.filter(c=>c.path==='/originals/'+oid)).toHaveLength(1);expect(ctx.calls.every(c=>c.method==='GET')).toBe(true);
 const details=page.getByLabel('已核对抽取原件').locator('details').filter({hasText:'原件核验详情'});
 await details.locator('summary').click();
 await expect(details.locator('p')).toBeVisible();
 await expect(details).toContainText(f.original_published.snapshot.recorded_at);
 await expect(details).toContainText(f.original_published.governance.reviewed_at);
});
test('valid preset remains unselected until explicit fresh check',async({page})=>{
 const ctx=await ready(page,{}, {references:{document_original_id:oid}});expect(await selection(page)).toBe(null);expect(ctx.calls.filter(c=>c.path==='/originals/'+oid)).toHaveLength(0);await page.getByRole('button',{name:'核对预置原件',exact:true}).click();await expect(page.getByLabel('已核对抽取原件')).toBeVisible();expect((await selection(page)).references).toEqual({document_original_id:oid});
});
test('two actual metadata pages never silently select an original',async({page})=>{
 const ctx=await open(page,{pagination:true});await expect(page.getByText(f.pages[0].items[0].title,{exact:true})).toBeVisible();await page.getByRole('button',{name:'Go to next page',exact:true}).click();await expect(page.getByText(f.pages[1].items[0].title,{exact:true})).toBeVisible();expect(ctx.calls.filter(c=>c.path==='/originals').map(c=>c.query)).toEqual([{page:'1',page_size:'20'},{page:'2',page_size:'20'}]);expect(await selection(page)).toBe(null);expect(ctx.calls.every(c=>c.path==='/originals')).toBe(true);
});
test('actual reviewed 68000-byte original remains whole and does not promise task capacity',async({page})=>{
 const lid=f.large_original.snapshot.original_id,ctx=await ready(page,{}, {references:{document_original_id:lid}});await page.getByRole('button',{name:'核对预置原件',exact:true}).click();await expect(page.getByLabel('已核对抽取原件')).toBeVisible();await expect(page.getByText('原文较长，可能超出任务容量',{exact:true})).toBeVisible();const chosen=await selection(page);expect(chosen.original).toEqual(f.large_original);expect(Buffer.byteLength(chosen.original.snapshot.text)).toBe(68000);expect(ctx.calls.every(c=>c.method==='GET')).toBe(true);
});
test('explicit close clears full original and retracts the emitted selection',async({page})=>{
 await ready(page);await select(page);await page.getByRole('button',{name:'展开已核对完整原文',exact:true}).click();await page.getByRole('button',{name:'清除并关闭原件核对',exact:true}).click();expect(await selection(page)).toBe(null);await expect(page.getByLabel('抽取所选完整原文')).toHaveCount(0);await expect(page.getByLabel('已核对抽取原件')).toHaveCount(0);expect(await page.evaluate(()=>window.__documentInputProbe.events.at(-1))).toBe(null);
});
for(const change of ['token','role','username','initialref','active','keepalive','unmount'])test('verified original is cleared on '+change,async({page})=>{
 await ready(page);await select(page);await page.getByRole('button',{name:'展开已核对完整原文',exact:true}).click();await page.evaluate(({change,lid})=>{const p=window.__documentInputProbe;if(change==='token')p.store.commit('user/token','new-session');if(change==='role')p.store.commit('user/permissions',['admin']);if(change==='username')p.store.commit('user/username','different-user');if(change==='initialref')p.scope.initialReferences={document_original_id:lid};if(change==='active')p.scope.active=false;if(change==='keepalive')p.scope.mounted=false;if(change==='unmount')p.scope.destroyed=true;},{change,lid:f.large_original.snapshot.original_id});expect(await selection(page)).toBe(null);await expect(page.getByLabel('抽取所选完整原文')).toHaveCount(0);if(['active','keepalive'].includes(change)){await page.evaluate(change=>{window.__documentInputProbe.scope[change==='active'?'active':'mounted']=true;},change);await expect(page.getByRole('button',{name:'刷新原文目录并清除选择',exact:true})).toBeEnabled();expect(await selection(page)).toBe(null);await expect(page.getByLabel('已核对抽取原件')).toHaveCount(0);}
});
for(const references of [{document_original_id:oid,patient_id:1},{home_id:1},{document_original_id:oid,question:'not source-side question'},{document_original_id:'1'}])test('invalid reference scope '+Object.keys(references).join('+'),async({page})=>{
 const ctx=await open(page,{}, {references});await expect(page.getByText('原文引用范围无效',{exact:true})).toBeVisible();expect(ctx.calls).toHaveLength(0);expect(await selection(page)).toBe(null);
});
for(const initial of [{roles:['admin']},{roles:'super_admin'},{token:false}])test('current Super and real token required '+JSON.stringify(initial),async({page})=>{
 const ctx=await open(page,{},initial);await expect(page.getByText('仅当前超级管理员可核对抽取原文',{exact:true})).toBeVisible();expect(ctx.calls).toHaveLength(0);expect(await selection(page)).toBe(null);
});
for(const change of ['close','token'])test('held GET cannot restore after '+change,async({page})=>{
 let release,enter;const gate=new Promise(resolve=>{release=resolve;}),held=new Promise(resolve=>{enter=resolve;});await ready(page,{beforeResponse:async({path})=>{if(path==='/originals/'+oid){enter();await gate;}}});await page.getByRole('row').filter({hasText:f.original_published.snapshot.metadata.title}).getByRole('button',{name:'选择并核对完整原件',exact:true}).click();await held;const completed=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/originals/'+oid));if(change==='close')await page.getByRole('button',{name:'清除并关闭原件核对',exact:true}).click();else await page.evaluate(()=>window.__documentInputProbe.store.commit('user/token','new-session'));release();await(await completed).finished();await flush(page);expect(await selection(page)).toBe(null);await expect(page.getByLabel('已核对抽取原件')).toHaveCount(0);
});
for(const change of ['close','initialref'])test('held actual SHA cannot restore after '+change,async({page})=>{
 await ready(page);await holdCrypto(page);await page.getByRole('row').filter({hasText:f.original_published.snapshot.metadata.title}).getByRole('button',{name:'选择并核对完整原件',exact:true}).click();await page.waitForFunction(()=>window.__documentInputHash.held);if(change==='close')await page.getByRole('button',{name:'清除并关闭原件核对',exact:true}).click();else await page.evaluate(lid=>{window.__documentInputProbe.scope.initialReferences={document_original_id:lid};},f.large_original.snapshot.original_id);await page.evaluate(()=>window.__documentInputHash.release());await page.waitForFunction(()=>window.__documentInputHash.settled===3);await flush(page);expect(await selection(page)).toBe(null);await expect(page.getByLabel('已核对抽取原件')).toHaveCount(0);
});
for(const mutation of ['wrong_id','corrupt','revoked','forbidden'])test('fresh detail '+mutation+' cannot establish a source selection',async({page})=>{
 await ready(page,{currentOriginal:mutation==='revoked'?'revoked':undefined,status:({path})=>mutation==='forbidden'&&path==='/originals/'+oid?403:null,mutate:async(value,{path})=>{if(path==='/originals/'+oid){if(mutation==='wrong_id')value.snapshot.original_id=f.large_original.snapshot.original_id;if(mutation==='corrupt')value.snapshot.text+='UNVERIFIED_PRIVATE_SENTINEL';}return value;}});await page.getByRole('row').filter({hasText:f.original_published.snapshot.metadata.title}).getByRole('button',{name:'选择并核对完整原件',exact:true}).click();await expect(page.getByText(mutation==='forbidden'?'当前登录或权限已失效':'本次没有建立选择',{exact:false})).toBeVisible();expect(await selection(page)).toBe(null);await expect(page.getByText('UNVERIFIED_PRIVATE_SENTINEL',{exact:false})).toHaveCount(0);
});

