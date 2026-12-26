const { selectManagementTab } = require('./fixtures/ai-management-navigation.cjs');
const {test,expect}=require('@playwright/test');
const F=require('./fixtures/roster-synthetic/sources.json'),T=require('./fixtures/roster-synthetic/terminal.json');
function bootstrapChecked(state){expect(state.bootstrap).toEqual([{method:'POST',path:'/api/userInfo',body:{accesstoken:'synthetic-roster-production'}}]);}
async function setup(page){const state={reads:[],writes:[],bootstrap:[],errors:[]};page.on('pageerror',error=>state.errors.push(error.message));await page.addInitScript(()=>localStorage.setItem('hoim-token','synthetic-roster-production'));await page.context().route('**/*',route=>new URL(route.request().url()).origin===new URL(process.env.E2E_BASE_URL||'http://127.0.0.1:4180').origin?route.continue():route.abort('blockedbyclient'));await page.route('**/api/**',async route=>{const req=route.request(),url=new URL(req.url()),path=url.pathname;state.reads.push(path);if(path==='/api/userInfo')state.bootstrap.push({method:req.method(),path,body:req.postDataJSON()});else if(req.method()!=='GET')state.writes.push({path,body:req.postDataJSON()});let data=[];if(path==='/api/userInfo')data={username:'合成排班来源Super审核',permissions:['super_admin'],avatar:''};if(['/api/ai/features','/api/ai/admin/features'].includes(path))data=[{key:'roster_optimization',number:63,name:'排班与号源优化',category:'operations',scope:'hospital',engine:'optimizer',enabled:false,revision:1,inputs:['受控人员原来源'],deliverables:['人工复核候选'],allowed_roles:['admin','director'],default_roles:['admin','director'],validation_status:'unreviewed',validation_note:'',requires_operational_validation:true,prompt_version:1,daily_limit:50}];if(path==='/api/ai/roster-sources/options')data=url.searchParams.has('department_id')?F.personnel_options:F.department_options;if(path==='/api/ai/admin/roster-sources')data={items:[T.rejected_super_draft].map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>!['payload','parent_binding','review_basis_note','revoke_reason'].includes(key)))),total:1,page:1,page_size:20};if(path==='/api/ai/admin/roster-sources/'+T.rejected_super_draft.source_record_id)data=T.rejected_super_draft;await route.fulfill({json:{code:200,data}});});return state;}
test('生产主应用Super排班来源治理懒入口只审计明确原件，不调用优化器或读取旧排班',async({page})=>{const state=await setup(page);await page.goto('/#/ai/manage');expect(state.reads.some(path=>path.includes('roster-sources'))).toBe(false);await selectManagementTab(page, '排班人员来源治理');await page.getByRole('button',{name:'核对排班原来源',exact:true}).click();const dialog=page.getByRole('dialog',{name:'排班人员原来源冻结核对',exact:true});await expect(dialog).toContainText(T.rejected_super_draft.content_hash);await expect(dialog.getByRole('button',{name:'审核并发布此原来源',exact:true})).toBeDisabled();await dialog.getByText('院内核对完整原字段、证照或可用性依据',{exact:true}).click();await expect(dialog.locator('pre')).toContainText(T.rejected_super_draft.payload.evidence_basis_note);expect(state.reads.some(path=>path.includes('doctorSchedule')||path.includes('/ai/context')||path.includes('/ai/runs'))).toBe(false);expect(state.writes).toEqual([]);bootstrapChecked(state);expect(state.errors).toEqual([]);});
test("生产管理运营能力依据实际验证标记显示运营回放要求，未验证不能开启业务", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/#/ai/manage");
  await page.getByRole("button", { name: "配置", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "排班与号源优化：功能配置", exact: true });
  await expect(
    dialog.getByPlaceholder(
      "记录实际科室、输入覆盖、离线回放与边界验证结果、负责人和依据；普通运营执行与启用前须完成验证",
      { exact: true }
    )
  ).toBeVisible();
  const enable = dialog.getByRole("switch");
  await expect(enable).not.toBeChecked();
  await expect(enable).toBeDisabled();
  const select = dialog.getByRole("combobox", { name: "验证状态", exact: true });
  for (const name of ["试点评估", "已验证", "已暂停"]) {
    await select.press("ArrowDown");
    await page
      .locator("#" + (await select.getAttribute("aria-controls")))
      .getByRole("option", { name, exact: true })
      .click();
    await expect(enable).toBeEnabled({ enabled: name === "已验证" });
    await expect(enable).not.toBeChecked();
  }
  expect(state.writes).toEqual([]);
  bootstrapChecked(state);
  expect(state.errors).toEqual([]);
});
