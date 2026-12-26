const {test,expect}=require('@playwright/test');
const {startSupportHarness}=require('./fixtures/support-source-harness.cjs');
const F=require('./fixtures/support-fixtures.cjs');
let harness;test.beforeAll(async()=>{harness=await startSupportHarness();});test.afterAll(async()=>{await harness?.close();});
async function choose(page,label,option){const input=page.getByRole('combobox',{name:label,exact:true});await input.press('ArrowDown');await page.locator(`#${await input.getAttribute('aria-controls')}`).getByRole('option',{name:option,exact:true}).click();}
async function setup(page,config={}){const s={items:[],writes:[],queries:[],releases:{},completed:[],modelCalls:[],...config};await page.context().route('**/*',r=>new URL(r.request().url()).origin===harness.origin?r.continue():r.abort('blockedbyclient'));await page.route('**/api/**',async route=>{const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();let data;if(/\/ai\/(runs|context)/.test(path))s.modelCalls.push(path);if(method==='GET'){s.queries.push({path,query:Object.fromEntries(url.searchParams)});if(path.endsWith('/options'))data={clinical_mapping_seeded:false,pharmaceuticals:{items:[{...F.pharmaceutical,original_drug_identity_hash:F.hash(F.pharmaceutical)}],total:1,page:1,page_size:20}};else if(/\/[a-f0-9-]{36}$/.test(path))data=F.clone(s.items.find(r=>path.endsWith(r.mapping_id)));else data={items:F.clone(s.items),total:s.items.length,page:1,page_size:20};}else{const body=req.postDataJSON();s.writes.push({path,body});if(path.endsWith('/publish'))data=F.mapping('published',{...s.items[0],status:'published',revision:s.items[0].revision+1,published_at:F.end,published_by:10,review_note:body.review_note,eligible:true,exclusion_reasons:[]});else if(path.endsWith('/revoke'))data=F.sealMapping({...s.items[0],status:'revoked',revision:s.items[0].revision+1,revoked_at:F.recorded,revoked_by:10,revoke_reason:body.reason,eligible:false,exclusion_reasons:['mapping_not_published']});else data=F.mapping('draft',body);s.items=[data];s.mutateWrite?.(data);}const hold=s.hold?.(method,path);if(hold)await new Promise(resolve=>s.releases[hold]=resolve);await route.fulfill({json:{code:200,data}});if(hold)s.completed.push(hold);});await page.goto(harness.origin);await page.waitForFunction(()=>!!window.__supportProbe);await page.evaluate(()=>{window.__supportProbe.store.commit('user/permissions',['super_admin']);window.__supportProbe.scope.mode='mapping';});return s;}
async function draft(page){await page.getByRole('button',{name:'新建原药物映射草稿',exact:true}).click();await expect(page.getByRole('combobox',{name:'明确实际原药品',exact:true})).toHaveValue('');await page.getByRole('button',{name:'查询实际原药品身份',exact:true}).click();await choose(page,'明确实际原药品',`${F.pharmaceutical.name} · ${F.pharmaceutical.barcode} · #${F.pharmaceutical.pharmaceutical_id}`);for(const[label,value]of [['原药物映射审核名称','明确独立原药物审核'],['原药物来源命名空间','synthetic-actual-drug'],['原药物映射证据出处','独立合成原药品说明文件'],['原药物映射审核理由',F.note]])await page.getByRole('textbox',{name:label,exact:true}).fill(value);await choose(page,'明确药物语义','去甲肾上腺素');await choose(page,'活性成分原口径','原盐口径');await page.getByText('ug/kg/min',{exact:true}).click();}
test('原药物草稿必须实际身份明确选和独立原语义/单位，保存后不自动发布',async({page})=>{const s=await setup(page);expect(s.queries.some(q=>q.path.endsWith('/options'))).toBe(false);await draft(page);await page.getByRole('button',{name:'仅保存原药物映射草稿',exact:true}).click();await expect.poll(()=>s.writes.length).toBe(1);expect(s.writes[0].body).toMatchObject({pharmaceutical_id:71,expected_original_drug_identity_hash:F.hash(F.pharmaceutical),drug_key:'norepinephrine',active_moiety_basis:'salt',allowed_rate_units:['ug/kg/min']});await expect(page.getByLabel('原药物映射目录',{exact:true})).toContainText('draft · v1');expect(s.modelCalls).toEqual([]);});
test('原药物发布单独3确认与原审核文字，CAS变更保持完整正文摘要',async({page})=>{const original=F.mapping('draft'),s=await setup(page,{items:[original]});await page.getByRole('button',{name:'核对原药物映射',exact:true}).click();const publish=page.getByRole('button',{name:'发布明确原药物映射',exact:true});await expect(publish).toBeDisabled();for(const label of ['已核实原药品身份与条码','已核实药物与活性成分语义','已核实允许的原速率单位'])await page.getByText(label,{exact:true}).click();await expect(publish).toBeDisabled();await page.getByRole('textbox',{name:'原药物映射发布审核依据',exact:true}).fill(F.note);await publish.click();await expect.poll(()=>s.writes.length).toBe(1);expect(s.writes[0].body).toEqual({expected_revision:1,original_identity_confirmed:true,drug_semantics_confirmed:true,rate_units_confirmed:true,review_note:F.note});expect(s.items[0].content_hash).toBe(original.content_hash);await expect(page.getByLabel('原药物映射目录',{exact:true})).toContainText('published · v2');expect(s.modelCalls).toEqual([]);});
test('原药物映射撤销带预期版本且原正文不改写',async({page})=>{const original=F.mapping(),s=await setup(page,{items:[original]});await page.getByRole('button',{name:'核对原药物映射',exact:true}).click();await page.getByRole('textbox',{name:'原药物映射撤销依据',exact:true}).fill('合成原药品语义核实需撤销');await page.getByRole('button',{name:'撤销原药物映射',exact:true}).click();await expect.poll(()=>s.writes.length).toBe(1);expect(s.writes[0].body).toEqual({expected_revision:2,reason:'合成原药品语义核实需撤销'});expect(s.items[0].content_hash).toBe(original.content_hash);await expect(page.getByLabel('原药物映射目录',{exact:true})).toContainText('revoked · v3');expect(s.modelCalls).toEqual([]);});
for(const change of ['session','role','inactive'])test(`原药物草稿保存迟到不跨${change}恢复`,async({page})=>{const s=await setup(page,{hold:method=>method==='POST'?'save':null});await draft(page);await page.getByRole('button',{name:'仅保存原药物映射草稿',exact:true}).click();await expect.poll(()=>!!s.releases.save).toBe(true);await page.evaluate(change=>{const p=window.__supportProbe;if(change==='session')p.store.commit('user/token','changed-synthetic');if(change==='role')p.store.commit('user/permissions',['doctor']);if(change==='inactive')p.scope.active=false;},change);s.releases.save();await expect.poll(()=>s.completed).toContain('save');await expect(page.getByText('原药物映射草稿已保存；须独立审核发布，未启用AI或临床验证。',{exact:true})).toHaveCount(0);expect(s.modelCalls).toEqual([]);});
test('原药物目录对旧摘要篡改原身份或原单位封闭拒绝',async({page})=>{const row=F.mapping();row.allowed_rate_units=['mL/h'];await setup(page,{items:[row]});await expect(page.getByRole('alert')).toContainText('原药物映射目录身份、正文或治理摘要不一致');await expect(page.getByRole('button',{name:'核对原药物映射',exact:true})).toHaveCount(0);});
test('actual内存ORM全原eMAR链与药品draft/published完整SHA guards通过，原链不加UTC或计算剂量',async({page})=>{await setup(page);const rows={vaso:require('./fixtures/support-synthetic/vasoactive.json'),mapping:require('./fixtures/support-synthetic/mapping.json'),draft:require('./fixtures/support-synthetic/mapping-draft.json')};const result=await page.evaluate(async rows=>{const p=window.__supportProbe;return {vaso:await p.api.verifySupportSource(rows.vaso,'vasoactive',rows.vaso.patient_id,rows.vaso.admission_id),mapping:await p.mappingApi.verifyVasoactiveMapping(rows.mapping),draft:await p.mappingApi.verifyVasoactiveMapping(rows.draft)};},rows);expect(result).toEqual({vaso:true,mapping:true,draft:true});expect(rows.vaso.reference_snapshots.origin.time_basis).toBe('legacy_naive_unknown_not_continuous_utc_evidence');expect(rows.vaso.reference_snapshots.origin.administration.administration_time).not.toMatch(/Z$/);expect(rows.vaso.payload.dose_input.pump_rate.value).toBe('0.00000000');});
test("关闭后重新核对原映射时，旧发布迟到回执不关闭新详情或代替当前核对", async ({ page }) => {
  const s = await setup(page, {
    items: [F.mapping("draft")],
    hold: (_m, path) => (path.endsWith("/publish") ? "publish" : null),
  });
  await page.getByRole("button", { name: "核对原药物映射", exact: true }).click();
  for (const label of [
    "已核实原药品身份与条码",
    "已核实药物与活性成分语义",
    "已核实允许的原速率单位",
  ])
    await page.getByText(label, { exact: true }).click();
  await page.getByRole("textbox", { name: "原药物映射发布审核依据", exact: true }).fill(F.note);
  await page.getByRole("button", { name: "发布明确原药物映射", exact: true }).click();
  await expect.poll(() => !!s.releases.publish).toBe(true);
  await page
    .getByRole("dialog", { name: "原药物映射独立审核", exact: true })
    .locator(".el-dialog__headerbtn")
    .click();
  await page.getByRole("button", { name: "核对原药物映射", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "原药物映射独立审核", exact: true })).toContainText(
    "published v2"
  );
  const before = s.queries.length;
  const pending = page.waitForResponse((response) => response.url().endsWith("/publish"));
  s.releases.publish();
  await (await pending).finished();
  await expect.poll(() => s.completed).toContain("publish");
  const current = page.getByRole("dialog", { name: "原药物映射独立审核", exact: true });
  await expect(current).toBeVisible();
  await expect(current).toContainText("published v2");
  await expect(
    current.getByRole("button", { name: "发布明确原药物映射", exact: true })
  ).toHaveCount(0);
  await expect(page.getByText("请审核并发布药物映射。", { exact: true })).toHaveCount(0);
  expect(s.queries).toHaveLength(before);
  expect(s.writes).toHaveLength(1);
  expect(s.modelCalls).toEqual([]);
});
