const { beforeSourceHarness } = require('./fixtures/source-harness-setup.cjs');
const { expectManagementEntry, selectManagementTab } = require('./fixtures/ai-management-navigation.cjs');
const{test,expect}=require('@playwright/test'),crypto=require('node:crypto');
const B=require('./fixtures/research-cohort-sources/admin-bootstrap-actual.json'),F=require('./fixtures/research-cohort-sources/registry-ui-actual.json');
const{startResearchManagementHarness}=require('./fixtures/research-cohort-management-harness.cjs');
// Main/JWT bootstrap bodies are replayed unchanged; Source has separate V4
// SQL router-function provenance. Isolated component, not production or model.
for(const r of B.packets){if(Buffer.byteLength(r.raw_body)!==r.body_utf8_bytes||crypto.createHash('sha256').update(r.raw_body).digest('hex')!==r.body_sha256)throw Error('Actual bootstrap fixture changed');}
let harness;beforeSourceHarness(test,async()=>{harness=await startResearchManagementHarness();});test.afterAll(async()=>{await harness?.close();});
test.afterEach(async({page})=>{const p=page.__researchManagement;if(p){expect(p.errors).toEqual([]);expect(p.unexpected).toEqual([]);for(const done of p.releases)done();}});
async function open(page,{roles=['super_admin'],token='synthetic-research-registry-session',holdScope=false}={}){
 const p={errors:[],unexpected:[],calls:[],releases:[],holding:holdScope,release:null};page.__researchManagement=p;page.on('pageerror',e=>p.errors.push(e.message));
 await page.context().route('**/*',r=>new URL(r.request().url()).origin===harness.origin?r.continue():r.abort());
 await page.addInitScript(v=>{window.__researchManagementInitial=v;},{roles,token});
 await page.route('**/api/**',async route=>{const req=route.request(),u=new URL(req.url()),path=u.pathname,query=Object.fromEntries(u.searchParams);p.calls.push({method:req.method(),path,query});
  const bootstrap=B.packets.find(v=>v.path===path);if(req.method()==='GET'&&bootstrap)return route.fulfill({status:bootstrap.status,contentType:'application/json',body:bootstrap.raw_body});
  let data;if(req.method()==='GET'&&path==='/api/ai/research-cohort/scopes'){expect(query).toEqual({page:'1',size:'100'});data=F.scope_directory_super;}
  else if(req.method()==='GET'&&path==='/api/ai/research-cohort/scopes/'+F.scope_published.scope_id){if(p.holding){await new Promise(resolve=>{p.release=resolve;p.releases.push(resolve);});p.holding=false;}data=F.registry_current_views.scope.published[query.audit_only==='true'?'audit':'current'];}
  else if(req.method()==='GET'&&path==='/api/ai/research-cohort/cases'){expect(query).toEqual({scope_id:F.scope_published.scope_id,page:'1',size:'20'});data=F.case_directory;}
  else if(req.method()==='GET'&&path==='/api/ai/research-cohort/cases/'+F.case_published.case_id){expect(query).toEqual({audit_only:'true'});data=F.case_super_technical_published;}
  else{p.unexpected.push({method:req.method(),path,query});return route.fulfill({status:503,json:{detail:'unexpected research management request'}});}
  await route.fulfill({status:200,json:{code:200,msg:'synthetic replay',data}});
 });
 await page.goto(harness.origin);await page.waitForFunction(()=>!!window.__researchManagementProbe?.component);
 const expected=[];
 if (token.trim() && Array.isArray(roles) && roles.length===1 && roles[0]==='super_admin') {
  expected.push('/api/ai/admin/features','/api/ai/admin/providers','/api/ai/admin/audit','/api/ai/admin/knowledge','/api/ai/admin/grants');
 }
 const bootstrap=()=>p.calls.filter(v=>B.packets.some(b=>b.path===v.path)).map(v=>v.path).sort();
 await expect.poll(bootstrap).toEqual(expected.sort());
 expect(p.calls.some(v=>v.path==='/api/ai/admin/usage')).toBe(false);
 return p;
}
async function enter(page){await selectManagementTab(page, '科研来源治理');await expect(page.getByRole('button',{name:'明确选择本项目',exact:true})).toBeVisible();}
const sourceReads=p=>p.calls.filter(v=>v.path.startsWith('/api/ai/research-cohort/'));
test('real Management lazily opens dedicated Source without reading any patient or calling AI',async({page})=>{const p=await open(page);expect(sourceReads(p)).toEqual([]);await enter(page);expect(sourceReads(p).map(v=>v.path)).toEqual(['/api/ai/research-cohort/scopes']);await expect(page.getByRole('checkbox',{name:'只读核对冻结科研来源',exact:true})).not.toBeChecked();
 const sources=page.getByRole('region',{name:'科研队列明确来源与治理'});
 for(const name of ['明确项目','项目成员权限','逐患者研究授权','完整病例来源'])await expect(sources.getByRole('tab',{name,exact:true})).toBeVisible();});
test('explicit frozen mode permits metadata navigation but no Source selection, capture, publication or raw clinical body',async({page})=>{const p=await open(page);await enter(page);await page.getByText('只读核对冻结科研来源',{exact:true}).click();await page.getByRole('button',{name:'明确选择本项目',exact:true}).click();await page.getByRole('button',{name:'按当前授权读取本件',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('仅有技术元数据');for(const name of ['明确条件并捕获完整病例来源','提交病例技术审核','撤销本件病例来源','明确选用当前完整病例来源','显式展开完整原始记录'])await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);expect(p.calls.every(v=>v.method==='GET')).toBe(true);});
for(const [name,options] of [['ordinary admin',{roles:['admin']}],['string roles',{roles:'super_admin'}],['duplicate roles',{roles:['super_admin','super_admin']}],['empty token',{token:''}]])test('Research tab rejects '+name,async({page})=>{const p=await open(page,options);await expectManagementEntry(page, '科研来源治理', false);expect(p.calls).toEqual([]);});
for(const change of ['token','username','roles'])test('held full registry original cannot restore Research tab after '+change,async({page})=>{const p=await open(page,{holdScope:true});await enter(page);await page.getByRole('button',{name:'读取本件完整依据',exact:true}).click();await expect.poll(()=>!!p.release).toBe(true);await page.evaluate(change=>{const s=window.__researchManagementProbe.store;if(change==='token')s.commit('user/token','changed-session');if(change==='username')s.commit('user/username','changed-author');if(change==='roles')s.commit('user/permissions',['doctor']);},change);const done=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/ai/research-cohort/scopes/'+F.scope_published.scope_id);p.release();await(await done).finished();await expect(page.getByLabel('完整登记原文',{exact:true})).toHaveCount(0);await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByLabel('科研队列明确来源与治理',{exact:true})).toHaveCount(0);});
test('KeepAlive exit resets explicit frozen choice before next Research entry',async({page})=>{await open(page);await enter(page);await page.getByText('只读核对冻结科研来源',{exact:true}).click();await page.evaluate(()=>{window.__researchManagementProbe.scope.mounted=false;});await expect(page.getByText('已暂离',{exact:true})).toBeVisible();await page.evaluate(()=>{window.__researchManagementProbe.scope.mounted=true;});await enter(page);await expect(page.getByRole('checkbox',{name:'只读核对冻结科研来源',exact:true})).not.toBeChecked();});
