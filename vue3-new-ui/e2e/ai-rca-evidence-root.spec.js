const { beforeSourceHarness } = require('./fixtures/source-harness-setup.cjs');
const {test,expect}=require('@playwright/test'),{startRcaRootHarness}=require('./fixtures/rca-evidence-root-harness.cjs'),{openRcaTask}=require('./fixtures/rca-evidence-task-ui.cjs'),{load}=require('./fixtures/load-rca-evidence.cjs');let harness;beforeSourceHarness(test,async()=>harness=await startRcaRootHarness());test.afterAll(async()=>harness?.close());
async function choose(page,label,value){const input=page.getByRole('combobox',{name:label,exact:true});await input.locator('xpath=ancestor::div[contains(@class,"el-select__wrapper")][1]').click();const controls=await input.getAttribute('aria-controls');await page.locator('[id="'+controls+'"]').getByRole('option',{name:value,exact:true}).click();}
for(const kind of ['chat','responses'])test(`${kind} 真实SharedParent只走Case专用入口并保留原问题`,async({page})=>{
 const p=await openRcaTask(page,harness,{kind,scope:{mode:'parent'}});
 const input=p.packet.states.succeeded.detail.data.rca_evidence_findings.input;
 const question=page.getByRole('textbox',{name:'RCA原样可选问题',exact:true});
 await expect(question).toHaveValue(input.question.replace(/\r\n?/g,'\n'));
 expect(p.writes).toEqual([]);
 await page.getByRole('button',{name:'明确重读所选RCA Case',exact:true}).click();
 await expect(page.getByLabel('RCA已核对Case锚')).toBeVisible();
 await page.getByText('明确以Super试运行RCA',{exact:true}).click();
 await page.getByRole('button',{name:'提交未核实RCA假设任务',exact:true}).click();
 await expect(page.getByLabel('RCA未核实假设列表')).toContainText('合成模型意见仍待核实');
 expect(p.writes.map(x=>x.body)).toEqual([{feature_key:'incident_rca',input,preview:true}]);
 expect(p.reads.some(x=>/context|adverseEvent|getPatients/.test(x))).toBe(false);
 await expect(page.getByRole('button',{name:'生成辅助建议',exact:true})).toHaveCount(0);
 await page.evaluate(()=>window.__rcaRootProbe.store.commit('user/username','another-authorized-user'));
 await expect(question).toHaveValue('');
 await expect(page.getByLabel('RCA未核实假设列表')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'提交未核实RCA假设任务',exact:true})).toBeDisabled();
});
test('明确NULL Case和旧event/patient输入不能回通用77',async({page})=>{const p=await openRcaTask(page,harness,{scope:{mode:'parent',patientId:3,initialInput:{adverse_event_id:'1',rca_evidence_case_id:null}}});await expect(page.getByRole('alert')).toContainText('事件引用无效，请重新选择。');expect(p.reads).toEqual(['/api/ai/features']);expect(p.writes).toEqual([]);await expect(page.getByRole('button',{name:'生成辅助建议',exact:true})).toHaveCount(0);});
test('top null初参安全关闭范围且不崩溃，原raw值交给专用guard',async({page})=>{const errors=[];page.on('pageerror',e=>errors.push(e.message));const p=await openRcaTask(page,harness,{scope:{mode:'parent',initialInput:null}});await expect(page.getByText('请从事件资料目录选择一项，或核对传入的资料。',{exact:true})).toBeVisible();expect(errors).toEqual([]);expect(p.writes).toEqual([]);});
test('曾绑定RCA后feature mode变generic仍不恢复旧RCA表单',async({page})=>{await openRcaTask(page,harness,{scope:{mode:'parent'}});await page.evaluate(()=>{const state=window.__rcaRootProbe.parent.$.setupState;state.features=state.features.map(v=>v.key==='incident_rca'?{...v,input_mode:'input'}:v);});await expect(page.getByRole('alert')).toContainText('不退回旧截断资料');await expect(page.getByRole('button',{name:'生成辅助建议',exact:true})).toHaveCount(0);});
