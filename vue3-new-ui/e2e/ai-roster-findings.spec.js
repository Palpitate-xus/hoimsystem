const {test,expect}=require('@playwright/test'),{startRosterHarness}=require('./fixtures/roster-source-harness.cjs');
const {setupRoster}=require('./fixtures/roster-ui.cjs'),meet=require('./fixtures/roster-synthetic/feasible-meet.json'),slots=require('./fixtures/roster-synthetic/feasible-slots.json'),unknown=require('./fixtures/roster-synthetic/pipeline.json');
let harness;test.beforeAll(async()=>harness=await startRosterHarness());test.afterAll(async()=>harness?.close());
async function show(page,fixture){await setupRoster(page,harness,{mode:'api'});await page.evaluate(fixture=>{const p=window.__rosterProbe;p.scope.departmentId=fixture.plan_detail.department_id;p.scope.findings=fixture.run_detail.roster_findings;p.scope.analysis=fixture.run_detail.result.roster_analysis;p.scope.mode='findings';},fixture);}
for (const [name, fixture, total] of [
  ["meet", meet, 5],
  ["slots", slots, 8],
])
  test(`实际完整${name}原件与固定最优证明展示原候选及两图，不把整班人数当持续在岗`, async ({
    page,
  }) => {
    await show(page, fixture);
    const region = page.getByRole("region", { name: "排班固定优化与证明核对", exact: true });
    await expect(region).toContainText("已证明最优");
    await expect(region).toContainText(`计划净服务量 ${total}`);
    await expect(region).toContainText("惩罚点 2");
    const capacity = region.getByLabel("排班候选逐会话场景容量", { exact: true });
    await expect(capacity.locator("thead th")).toHaveText([
      "原日期会话",
      "整班分配人数",
      "人员场景能力",
      "硬需求",
      "设施净容量上限",
      "候选计划量",
      "场景余裕",
    ]);
    await expect(capacity.locator("tbody td")).toHaveText([
      /08:00:00.*10:00:00/,
      "1",
      "8",
      "5",
      "10",
      String(total),
      "3",
    ]);
    await expect(
      region.getByLabel("排班两图固定搜索证明", { exact: true }).locator("tbody tr")
    ).toHaveText([/确定可行域.*前沿已穷尽/, /显式放宽域.*前沿已穷尽/]);
    await region.getByRole("button", { name: "核对完整受审排班原件", exact: true }).click();
    expect(
      await page.evaluate(
        () => window.__rosterProbe.events.filter((e) => e.type === "inspect").at(-1).value
      )
    ).toBe(fixture.run_detail.roster_findings.roster_source.source_id);
  });
test("实际不完整来源保持input_unknown与原null，不显示放宽域数学值为可行排班", async ({ page }) => {
  await show(page, unknown);
  const region = page.getByRole("region", { name: "排班固定优化与证明核对", exact: true });
  await expect(region).toContainText("资料存在未知项");
  await expect(
    region.getByRole("heading", { name: "明确声明范围内的可行候选", exact: true })
  ).toHaveCount(0);
  await expect(region.getByLabel("排班候选逐会话场景容量", { exact: true })).toHaveCount(0);
  await expect(region).toContainText("已知可行候选目标：无已证明目标值");
  await expect(region).toContainText("显式放宽资料的数学界：无已证明目标值");
  await expect(
    region.getByLabel("排班两图固定搜索证明", { exact: true }).locator("tbody tr")
  ).toHaveText([
    /确定可行域.*原资料未知.*无已证明目标值/,
    /显式放宽域.*原资料未知.*无已证明目标值/,
  ]);
});
test('排班公开量重hash后仍因私有投影不一致拒绝显示，不能混另场景数值',async({page})=>{await show(page,meet);await expect(page.getByRole('region',{name:'排班固定优化与证明核对',exact:true})).toBeVisible();await page.evaluate(async()=>{const p=window.__rosterProbe,row=JSON.parse(JSON.stringify(p.scope.findings));row.roster_source.options[0].slot_capacity.value=999;row.roster_plan.public_source=row.roster_source;row.roster_plan.projection_hash=await p.supportDigest(row.roster_source);p.scope.findings=row;});await expect(page.getByRole('alert')).toContainText('固定结果绑定无法一致核对');await expect(page.getByRole('region',{name:'排班固定优化与证明核对',exact:true})).toHaveCount(0);});
for(const change of ['scope','references','inactive','deactivate'])test(`排班Findings异步SHA尚未完成时${change}变化不能恢复旧结果`,async({page})=>{await setupRoster(page,harness,{mode:'api'});await page.evaluate(fixture=>{const p=window.__rosterProbe,digest=crypto.subtle.digest.bind(crypto.subtle);let held=true;p.pendingDigests=0;p.digestReleases=[];p.releaseDigest=()=>{held=false;p.digestReleases.splice(0).forEach(resolve=>resolve());};crypto.subtle.digest=async(...args)=>{p.pendingDigests++;try{if(held)await new Promise(resolve=>p.digestReleases.push(resolve));return await digest(...args);}finally{p.pendingDigests--;}};p.scope.departmentId=fixture.plan_detail.department_id;p.scope.findings=fixture.run_detail.roster_findings;p.scope.analysis=fixture.run_detail.result.roster_analysis;p.scope.mode='findings';},meet);await page.waitForFunction(()=>window.__rosterProbe.digestReleases?.length>0);await page.evaluate(change=>{const p=window.__rosterProbe;if(change==='scope')p.scope.departmentId=99;if(change==='references')p.scope.references={roster_plan_id:'11111111-1111-4111-8111-111111111111'};if(change==='inactive')p.scope.active=false;if(change==='deactivate')p.scope.mounted=false;p.releaseDigest();},change);await expect.poll(()=>page.evaluate(()=>window.__rosterProbe.pendingDigests)).toBe(0);await expect(page.getByRole('region',{name:'排班固定优化与证明核对',exact:true})).toHaveCount(0);});
