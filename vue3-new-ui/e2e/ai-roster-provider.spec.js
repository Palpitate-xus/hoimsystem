const {test,expect}=require('@playwright/test'),{startRosterHarness}=require('./fixtures/roster-source-harness.cjs');
const {setupRoster}=require('./fixtures/roster-ui.cjs'),capabilities=require('./fixtures/roster-synthetic/capabilities.json');
let harness;test.beforeAll(async()=>harness=await startRosterHarness());test.afterAll(async()=>harness?.close());
const model='roster:'+'0'.repeat(64);
const receipt=()=>({provider_id:1,provider_revision:2,configured_model:model,compatible:false,capabilities,issues:['登记模型与实际服务模型不同'],scope_note:'仅元数据核对，不执行排班。'});
async function provider(page,config={}){const state=await setupRoster(page,harness,{mode:'provider',role:'super_admin',response:receipt(),...config});await page.evaluate(model=>{const p=window.__rosterProbe;p.scope.providers=[{provider_id:1,revision:2,model,kind:'specialist',supported_features:['roster_optimization']}];p.scope.target={...p.scope.providers[0],name:'合成只读排班服务',session:p.store.state.user.accessToken};},model);return state;}
test("真实Docker元数据核对保留时区/四core声明，仅填入待保存模型，不执行优化或自动验证", async ({
  page,
}) => {
  const state = await provider(page);
  const dialog = page.getByRole("dialog", { name: "本地排班优化服务核对", exact: true });
  await expect(dialog).toContainText(capabilities.runtime_digest);
  await expect(dialog).toContainText(capabilities.timezone_database_digest);
  for (const digest of Object.values(capabilities.core_sha256))
    await expect(dialog).toContainText(digest);
  await expect(dialog).toContainText("not_provided");
  expect(state.writes).toEqual([
    { path: "/api/ai/admin/providers/1/roster-capabilities", body: { expected_revision: 2 } },
  ]);
  await dialog.getByRole("button", { name: "填写实际模型，待保存", exact: true }).click();
  expect(await page.evaluate(() => window.__rosterProbe.events)).toEqual([
    {
      type: "edit-model",
      value: {
        provider_id: 1,
        revision: 2,
        configured_model: model,
        model: capabilities.model_version,
        session: "synthetic-roster-session",
      },
    },
  ]);
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});
test('实际capabilities逐字段SHA严格核对，布尔/未知键/时区摘要篡改均拒绝',async({page})=>{await setupRoster(page,harness,{mode:'api'});const result=await page.evaluate(async cap=>{const api=window.__rosterProbe.plans,out=[await api.verifyRosterCapabilities(cap)];for(const mutate of [v=>v.timezone_database_digest='0'.repeat(64),v=>v.plan_only=false,v=>v.extra='unknown',v=>v.recipe.input_policy.privacy='changed',v=>v.core_sha256.roster_model='0'.repeat(64)]){const v=structuredClone(cap);mutate(v);out.push(await api.verifyRosterCapabilities(v));}return out;},capabilities);expect(result).toEqual([true,false,false,false,false,false]);});
for(const change of ['token','role','revision','model','deactivate'])test(`排班metadata迟到在${change}变化后不能恢复或填模型`,async({page})=>{const state=await provider(page,{hold:(method,path)=>path.endsWith('/roster-capabilities')?'cap':null});await expect.poll(()=>!!state.releases.cap).toBe(true);await page.evaluate(change=>{const p=window.__rosterProbe;if(change==='token')p.store.commit('user/token','later-session');if(change==='role')p.store.commit('user/permissions',['admin']);if(change==='revision')p.scope.providers[0].revision++;if(change==='model')p.scope.providers[0].model='roster:'+'1'.repeat(64);if(change==='deactivate')p.scope.mounted=false;},change);state.releases.cap();await expect.poll(()=>state.completed).toContain('cap');await expect(page.getByRole('button',{name:'填写实际模型，待保存',exact:true})).toHaveCount(0);expect(await page.evaluate(()=>window.__rosterProbe.events)).toEqual([]);if(change==='deactivate'){await page.evaluate(()=>window.__rosterProbe.scope.mounted=true);await expect(page.getByText(capabilities.runtime_digest,{exact:true})).toHaveCount(0);}expect(state.errors).toEqual([]);});
test('普通admin不具有优化器metadata核对权限',async({page})=>{const state=await provider(page,{role:'admin'});await expect(page.getByRole('dialog')).toHaveCount(0);expect(state.writes).toEqual([]);});
test('capability回执的CAS版本不能移接到另一个已保存服务',async({page})=>{const response=receipt();response.provider_revision++;const state=await provider(page,{response});await expect.poll(()=>state.writes.length).toBe(1);await expect(page.getByRole('button',{name:'填写实际模型，待保存',exact:true})).toHaveCount(0);await expect(page.getByText('核对回执与已保存排班服务配置不一致，请刷新后重试',{exact:true})).toBeVisible();expect(state.errors).toEqual([]);});
