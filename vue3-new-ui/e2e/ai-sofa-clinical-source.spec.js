const {test,expect}=require('@playwright/test');
const {startSofaHarness}=require('./fixtures/sofa-source-harness.cjs');
const candidates=require('./fixtures/sofa-synthetic/seven-candidates.json'),daily=require('./fixtures/sofa-synthetic/seven-daily.json'),createBody=require('./fixtures/sofa-synthetic/seven-create.json');
const pagedCandidates=require('./fixtures/sofa-synthetic/paged-candidates.json'),pagedDaily=require('./fixtures/sofa-synthetic/paged-daily.json'),pagedCreate=require('./fixtures/sofa-synthetic/paged-create.json');
const native=require('./fixtures/sofa-native-fixtures.cjs');
let harness;test.beforeAll(async()=>harness=await startSofaHarness());test.afterAll(async()=>harness?.close());
const clone=value=>JSON.parse(JSON.stringify(value));
async function open(page,options={}){const state={writes:[],reads:[],releases:{},completed:[],items:[],candidate:candidates,daily,...options};await page.context().route('**/*',route=>new URL(route.request().url()).origin===harness.origin?route.continue():route.abort('blockedbyclient'));await page.route('**/api/**',async route=>{const req=route.request(),url=new URL(req.url()),path=url.pathname;let data;if(req.method()==='POST'){const body=req.postDataJSON();if(path.endsWith('/candidates'))data={...clone(state.candidate),can_sign:state.canSign!==false};else{state.writes.push({path,body});data=clone(state.daily);state.items=[data];}}else{state.reads.push(path);data=path.endsWith('/sofa-assessments')?{items:state.items.map(({snapshot,specialist_source,...row})=>({...row,snapshot:null,specialist_source:null})),total:state.items.length,page:1,page_size:50}:clone(state.daily);}const hold=state.hold?.(req.method(),path);if(hold)await new Promise(resolve=>state.releases[hold]=resolve);await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({code:200,data})});if(hold)state.completed.push(hold);});await page.goto(harness.origin);await page.waitForFunction(()=>!!window.__sofaProbe);await page.evaluate(row=>Object.assign(window.__sofaProbe.scope,{mode:'input',patientId:row.patient_id,admissionId:row.admission_id}),state.daily);return state;}
async function choose(page, label, text, within = page) {
  const input = within.getByRole('combobox', { name: label, exact: true });
  await input.press('ArrowDown');
  const list = page.locator(`#${await input.getAttribute('aria-controls')}`);
  const option = list.getByRole('option', { name: text, exact: true });
  await expect(option).toBeVisible();

  // Moving the pointer between popovers during dialog transitions can dismiss the list.
  const options = list.getByRole('option', { disabled: false });
  const index = (await options.allTextContents()).findIndex(item => item.trim() === text);
  expect(index, `可选项 ${label} / ${text}`).toBeGreaterThanOrEqual(0);
  await input.press('Home');
  for (let step = 0; step < index; step++) await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', await option.getAttribute('id'));
  await input.press('Enter');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
}
const labels={status:'逐源用途判读',basis_note:'核实依据',exclusion_reason:'明确排除原因',qualifying_respiratory_support:'原采样时符合本版呼吸支持定义',support_qualification_basis_note:'原采样支持定义核实依据',continuous_iv:'实际连续静脉给药',rate_scope:'原给入速率口径',weight_use_confirmed:'本段原体重使用已核实',weight_basis_note:'原体重使用核实依据',mass_basis_compatible_confirmed:'原药物质量口径可计分已核实',mass_basis_note:'药物质量口径核实依据',interpretable:'同次实际GCS可判读性',sedation_confounding_status:'镇静干扰状态',other_confounding_status:'其他意识干扰状态',confounding_basis_note:'GCS干扰因素核实依据',source_inventory:'原记录清单核查完整性',clinical_protocol:'实际临床记录协议充分性',drug_exposure:'本日血管活性药暴露核实',no_other_unrepresented_exposure_confirmed:'无其他未表示药物暴露已核实',relation:'同药物全部原流的关系',relation_confirmed:'原流关系已核实',dose_basis_consistency_confirmed:'全部原流剂量基准一致已核实'};
const values={confirmed:'已明确核实',excluded:'已明确排除',unknown:'未知',yes:'明确是',no:'明确否',stream_rate:'每条物理流速率',agent_total:'同药物患者总给入速率',limited:'原检查受限',present:'存在干扰',complete:'清单完整',adequate:'记录协议充分',reviewed_intervals:'已核查原给入区间',single_stream:'同药物单一物理流',not_applicable:'该原件不适用',duplicate_record:'重复登记原件'};
async function fields(page,prefix,data,within=page){for(const [key,value]of Object.entries(data)){if(['kind','member_key','expected_content_hash','drug_key'].includes(key)||value===null)continue;const label=prefix+labels[key];if(key.endsWith('note'))await within.getByRole('textbox',{name:label,exact:true}).fill(value);else await choose(page,label,typeof value==='boolean'?(value?'明确确认（true）':'明确未确认（false）'):values[value]||value,within);}}
async function preflight(page,body=createBody,count=13){await page.getByRole('button',{name:'登记SOFA独立日评估',exact:true}).click();for(const [key,label]of [['period_start','SOFA24小时原开始UTC'],['period_end','SOFA24小时原结束UTC'],['as_of','SOFA原资料可用截止UTC']])await page.getByRole('textbox',{name:label,exact:true}).fill(body[key]);await page.getByRole('button',{name:'读取SOFA完整24小时来源清单',exact:true}).click();await expect(page.getByText(new RegExp(`完整清单 .*共 ${count} 个原成员`))).toBeVisible();}
async function reviewMember(page, member, review) {
  const row = page.getByRole('row').filter({ hasText: member.identifier });
  await expect(row).toContainText('未判读');
  await row.getByRole('button', { name: '核对并判读本条原件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'SOFA原件逐源用途判读', exact: true });
  const editor = dialog.getByRole('region', { name: `SOFA逐源判读 ${review.member_key}`, exact: true });
  await expect(editor).toContainText(review.expected_content_hash);
  await fields(page, 'SOFA逐源', review, editor);
  await expect(editor.getByRole('textbox', { name: 'SOFA逐源核实依据', exact: true })).toHaveValue(review.basis_note);
  const save = dialog.getByRole('button', { name: '保存本条完整判读', exact: true });
  await expect(save, `等待原件 ${review.member_key} 的全部判读项生效`).toBeEnabled();
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText(review.status);
}
async function fullDraft(page,body=createBody,source=candidates,skipLast=false){await preflight(page,body,source.manifest.members.length);await choose(page,'SOFA独立审核规则',`${source.profiles[0].name} · v2`);await choose(page,'SOFA原年龄核实','已核实原年龄');await page.getByRole('textbox',{name:'SOFA本日原年龄',exact:true}).fill(String(body.age_at_period_years));await page.getByRole('textbox',{name:'SOFA年龄核实依据',exact:true}).fill(body.age_basis_note);await choose(page,'SOFA原护理场景','ICU');await page.getByRole('textbox',{name:'SOFA原场景依据',exact:true}).fill(body.care_setting_basis_note);await choose(page,'SOFA本版适用性已核实','明确确认（true）');
  let visiblePage = 1;
  for (const review of body.member_reviews.slice(0, skipLast ? -1 : undefined)) {
    const member = source.manifest.members.find(row => row.member_key === review.member_key);
    const expectedPage = Math.floor(source.manifest.members.indexOf(member) / 20) + 1;
    if (expectedPage !== visiblePage) {
      await page.locator(expectedPage > visiblePage ? '.el-pagination .btn-next' : '.el-pagination .btn-prev').click();
      visiblePage = expectedPage;
    }
    await reviewMember(page, member, review);
  }
 const axes={respiratory:'呼吸',coagulation:'凝血',liver:'肝脏',cardiovascular:'心血管',cns:'中枢神经',renal:'肾脏'};for(const [axis,label]of Object.entries(axes)){await page.getByText(`${label}：独立核实原清单与实际记录协议`,{exact:true}).click();await fields(page,`SOFA${label}覆盖`,body.coverage[axis]);}
 for(const group of body.vasoactive_group_reviews){await page.getByText(`${group.drug_key}：全部物理流关系与剂量基准`,{exact:true}).click();await fields(page,`SOFA${group.drug_key}`,group);}
 for(const group of body.conflict_reviews){const area=page.getByRole('region',{name:`SOFA冲突裁决 ${group.group_id}`,exact:true});await choose(page,'SOFA冲突解决状态','已逐条明确裁决',area);for(const id of group.accepted_source_ids)await choose(page,`SOFA冲突成员 ${id}`,'接受本原件',area);for(const id of group.excluded_source_ids)await choose(page,`SOFA冲突成员 ${id}`,'排除此冲突替代原件',area);await area.getByRole('textbox',{name:'SOFA完整冲突裁决依据',exact:true}).fill(group.basis_note);}
 await page.getByRole('textbox',{name:'SOFA日评估备注',exact:true}).fill(body.note);}
test('SOFA日评估无默认临床确认；全部13原根含前缀、NT、零泵速和冲突逐件签署原请求',async({page})=>{test.setTimeout(90000);const state=await open(page);await fullDraft(page);await page.getByRole('button',{name:'仅登记SOFA当前回顾日评估',exact:true}).click();await expect(page.getByText('SOFA当前回顾日评估已登记；请明确选择并重核，尚未调用规则模型。',{exact:true})).toBeVisible();expect(state.writes).toEqual([{path:'/api/ai/sofa-assessments',body:createBody}]);expect(await page.evaluate(()=>window.__sofaProbe.events.filter(row=>row.type==='selection'&&row.value))).toEqual([]);});
test('Super缺少实际Doctor签署回执时不得以管理权代签SOFA',async({page})=>{const state=await open(page,{canSign:false});await page.evaluate(()=>window.__sofaProbe.store.commit('user/permissions',['super_admin']));await preflight(page);await expect(page.getByText('服务端未确认当前实际医生及原住院签署资格，可核对已有来源。',{exact:true})).toBeVisible();await expect(page.getByRole('combobox',{name:'SOFA原年龄核实',exact:true})).toHaveValue('');await expect(page.getByRole('combobox',{name:'SOFA本版适用性已核实',exact:true})).toHaveValue('');await expect(page.getByRole('button',{name:'仅登记SOFA当前回顾日评估',exact:true})).toBeDisabled();expect(state.writes).toEqual([]);});
for(const action of ['patient','admission','token','role','inactive','deactivate'])test(`SOFA日详情迟到不跨${action}恢复旧清单选择`,async({page})=>{const state=await open(page,{items:[daily],hold:(method,path)=>method==='GET'&&path.endsWith('/'+daily.assessment_id)?'detail':null});await choose(page,'待计算SOFA日评估',`${daily.period_start} 至 ${daily.period_end} · ${daily.assessment_id}`);await expect.poll(()=>!!state.releases.detail).toBe(true);await page.evaluate(action=>{const {scope,store}=window.__sofaProbe;if(action==='patient')scope.patientId=22;if(action==='admission')scope.admissionId='77777777-7777-4777-8777-777777777777';if(action==='token')store.commit('user/token','new-synthetic-session');if(action==='role')store.commit('user/permissions',['patient']);if(action==='inactive')scope.active=false;if(action==='deactivate')scope.mounted=false;},action);state.releases.detail();await expect.poll(()=>state.completed).toContain('detail');expect(await page.evaluate(()=>window.__sofaProbe.events.filter(row=>row.type==='selection'&&row.value))).toEqual([]);});
test('SOFA真实结果原量与0泵速显示，当前原住院变化立即移除旧结果',async({page})=>{await open(page);const item=native['seven-daily'];await page.evaluate(item=>Object.assign(window.__sofaProbe.scope,{mode:'findings',source:item.source,analysis:item.analysis,sourceScope:item.scope}),item);const view=page.getByRole('region',{name:'SOFA完整原资料与数值协议核对',exact:true});await expect(view.getByLabel('SOFA完整协议总分',{exact:true})).toBeVisible();await view.getByText('核对全部公开原量、原单位和不同时刻',{exact:true}).click();await expect(view.getByRole('table').last()).toContainText('80.12000000');await page.evaluate(()=>window.__sofaProbe.scope.admissionId='77777777-7777-4777-8777-777777777777');await expect(view.getByRole('alert')).toContainText('已拒绝展示结果');await expect(view.getByLabel('SOFA完整协议总分',{exact:true})).toHaveCount(0);});

test('SOFA 38原根跨页不自动判读；末页缺一阻止签署，完整请求仍含全38根', async ({ page }) => {
  test.setTimeout(150000);
  const state = await open(page, { candidate: pagedCandidates, daily: pagedDaily });
  await fullDraft(page, pagedCreate, pagedCandidates, true);
  const submit = page.getByRole('button', { name: '仅登记SOFA当前回顾日评估', exact: true });
  await expect(submit).toBeDisabled();
  await expect(page.getByText('已完成逐源判读 37/38。没有判读的源不会因为翻页而自动确认或排除。', { exact: true })).toBeVisible();
  const review = pagedCreate.member_reviews.at(-1);
  const member = pagedCandidates.manifest.members.find(row => row.member_key === review.member_key);
  await reviewMember(page, member, review);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText('SOFA当前回顾日评估已登记；请明确选择并重核，尚未调用规则模型。', { exact: true })).toBeVisible();
  expect(state.writes).toEqual([{ path: '/api/ai/sofa-assessments', body: pagedCreate }]);
});
for(const name of ['complete_zero','numeric_exact_protocol_partial','subtotal_below_lower_bound','all_tied_witnesses'])test(`SOFA实际纯模型视图${name}分别保留小计、下界、完整0与全部并列证明`,async({page})=>{await open(page);const item=native[name];await page.evaluate(item=>Object.assign(window.__sofaProbe.scope,{mode:'dailyview',source:item.source,analysis:item.analysis}),item);const view=page.getByRole('region',{name:'本日SOFA六轴结果',exact:true});await expect(view.getByLabel('SOFA已知观测小计',{exact:true})).toContainText(String(item.analysis.known_subtotal));await expect(view.getByLabel('SOFA总分上下界',{exact:true})).toContainText(`${item.analysis.lower_bound} 至 ${item.analysis.upper_bound}`);await expect(view.getByLabel('SOFA完整协议总分',{exact:true})).toContainText(item.analysis.complete_total_score===null?'未满足':`${item.analysis.complete_total_score}/24`);if(name==='numeric_exact_protocol_partial'){expect(item.analysis.exact_numeric_total).not.toBeNull();expect(item.analysis.complete_total_score).toBeNull();}if(name==='subtotal_below_lower_bound')expect(item.analysis.known_subtotal).toBeLessThan(item.analysis.lower_bound);if(name==='all_tied_witnesses'){const domain=item.analysis.domains.find(row=>row.axis==='cardiovascular');await view.getByRole('button',{name:'核对心血管全部候选与证明',exact:true}).click();const proof=page.getByRole('dialog',{name:'本日心血管全部原候选与精确证明',exact:true});for(const id of domain.deciding_source_ids)await expect(proof.getByLabel('SOFA全部并列决定来源',{exact:true})).toContainText(id);const exact=domain.candidates.flatMap(row=>row.calculations).find(row=>row.exact)?.exact;if(exact)await expect(proof).toContainText(`${exact.numerator}/${exact.denominator}`);}});
for(const action of ['token','deactivate'])test(`SOFA结果完整SHA核对迟到在${action}后不能恢复旧原量或总分`,async({page})=>{await open(page);const item=native['seven-daily'];await page.evaluate(item=>{const original=crypto.subtle.digest.bind(crypto.subtle);let held=false;crypto.subtle.digest=async(...args)=>{const result=await original(...args);if(!held){held=true;await new Promise(resolve=>window.__sofaShaRelease=resolve);}return result;};Object.assign(window.__sofaProbe.scope,{mode:'findings',source:item.source,analysis:item.analysis,sourceScope:item.scope});},item);await page.waitForFunction(()=>!!window.__sofaShaRelease);await page.evaluate(action=>{const {scope,store}=window.__sofaProbe;if(action==='token')store.commit('user/token','changed-during-original-sha');if(action==='deactivate')scope.mounted=false;window.__sofaShaRelease();},action);await expect(page.getByLabel('SOFA完整协议总分',{exact:true})).toHaveCount(0);if(action==='deactivate'){await page.evaluate(()=>window.__sofaProbe.scope.mounted=true);await expect(page.getByRole('alert')).toContainText('请重新读取完整原评估');}await expect(page.getByLabel('SOFA完整协议总分',{exact:true})).toHaveCount(0);});
