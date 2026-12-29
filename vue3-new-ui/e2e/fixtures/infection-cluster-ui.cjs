const{expect}=require('@playwright/test'),{load}=require('./load-infection-cluster.cjs');
const clone=v=>structuredClone(v),body=p=>p.response??JSON.parse(p.raw_utf8),data=p=>body(p).data;
function packets(name){return load(name).packets.filter(p=>(p.status??p.http_status)===200);}
async function openInfection(page,harness,{pack='source',roles=['super_admin'],governance=true}={}){const calls=[],frames=packets(pack);await page.route('**/api/**',async route=>{const req=route.request(),url=new URL(req.url());let p=frames.findLast(p=>(p.method??'GET')===req.method()&&new URL(p.path,'http://fixture').pathname===url.pathname&&(req.method()==='GET'||require('node:util').isDeepStrictEqual(p.request,req.postData()?JSON.parse(req.postData()):null)));calls.push({method:req.method(),path:url.pathname,query:Object.fromEntries(url.searchParams),body:req.postData()?JSON.parse(req.postData()):null});if(!p)return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:404,msg:'synthetic route not supplied',data:null})});await route.fulfill({status:200,contentType:'application/json',body:p.raw_utf8??JSON.stringify(p.response)});});await page.goto(harness.origin);await expect.poll(()=>page.evaluate(()=>!!window.__infectionProbe)).toBe(true);await page.evaluate(({roles,governance})=>{window.__infectionProbe.store.commit('user/permissions',roles);window.__infectionProbe.scope.governance=governance;},{roles,governance});return{calls,frames};}
async function choose(page,aria,label){await page.getByRole('combobox',{name:aria,exact:true}).press('Enter');await page.getByRole('option',{name:label,exact:true}).click();}
const enumLabels={infection_surveillance_processing:'感染监测处理（本地计算用途）',external_model_transfer:'外部模型传输（独立用途）',confirmed:'本次明确审核确认',not_confirmed:'本次未确认',publish:'独立审核发布',reject:'独立审核拒绝',meets_definition:'按该定义人工判定符合',does_not_meet:'按该定义人工判定不符合',undetermined:'人工判定未确定',not_assessed:'尚未人工评估',mapped:'明确映射到已审代码',not_mapped:'明确未映射',null:'原值 null',empty:'原空串',present:'原非空文字',true:'明确是',false:'明确否',unreviewed:'尚未验证',pilot:'明确试点验证',validated:'明确记录已验证',suspended:'已暂停',super_admin:'超级管理员',admin:'管理员',director:'科主任'};
async function fillFields(page,value,path='',{skip=[]}={}){
 if(skip.includes(path))return;const field=page.locator('[data-field='+JSON.stringify(path)+']').first();
 if(value===null){await field.locator(':scope > template').count();await field.locator(':scope > button').filter({hasText:'明确 null'}).click();return;}
 if(Array.isArray(value)){if(!value.length){await field.locator(':scope > fieldset > button').filter({hasText:'为空集合'}).click();return;}for(let i=0;i<value.length;i++){await field.locator(':scope > fieldset > button').filter({hasText:/^添加/}).click();await fillFields(page,value[i],path+'.'+i,{skip});}return;}
 if(value&&typeof value==='object'){for(const[k,v]of Object.entries(value))await fillFields(page,v,path?path+'.'+k:k,{skip});return;}
 const select = field.getByRole('combobox', { name: path, exact: true });
 const textbox = field.getByRole('textbox', { name: path, exact: true });
 // The editor mounts after the configuration request has resolved.
 await select.or(textbox).waitFor({ state: 'visible' });
 if (await select.count()) {
   await select.press('Enter');
   const options = page.getByRole('option');
   const escape = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
   const exact = options.filter({ hasText: new RegExp('^' + escape(enumLabels[String(value)] ?? value) + '$') });
   const withCode = options.filter({ hasText: new RegExp(' · ' + escape(value) + '$') });
   await exact.or(withCode).last().click();
   return;
 }
 const upload = field.getByLabel(path + '原始UTF8文件', { exact: true });
 if (typeof value === 'string' && value.includes('\r') && await upload.count()) {
   await upload.setInputFiles({ name: 'synthetic-original.txt', mimeType: 'text/plain', buffer: Buffer.from(value, 'utf8') });
 } else {
   await textbox.fill(String(value));
 }
}
module.exports={clone,body,data,packets,openInfection,choose,fillFields};
