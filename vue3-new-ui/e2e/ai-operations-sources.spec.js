// isolated_mock: complete original same-case stage HTTP bytes, real Vue,
// request, SHA guards, source transformation and ElementPlus; no backend/model.
const{test,expect}=require('@playwright/test');const{startOperationsHarness}=require('./fixtures/operations-support-harness.cjs');
const{installOperationsSources,openOperations,holdOperation,directory,inspectFirst,actualOperationsSource:actual}=require('./fixtures/operations-support-ui.cjs');let harness;
test.beforeAll(async()=>{harness=await startOperationsHarness({mode:'sources'});});test.afterAll(async()=>{await harness?.close();});
async function choose(page,label,option){await page.getByRole('combobox',{name:label,exact:true}).press('ArrowDown');await page.getByRole('option',{name:option,exact:true}).click();}
async function check(page,label){await page.getByText(label,{exact:true}).click();await expect(page.getByRole('checkbox',{name:label,exact:true})).toBeChecked();}
async function submit(page){const b=page.getByRole('button',{name:'提交明确登记或治理',exact:true});await expect(b).toBeEnabled();await b.click();await expect(page.getByRole('dialog',{name:'明确运维来源登记与治理',exact:true})).toBeHidden();}
test('ordinary explicitly verifies complete published Source and emits only its canonical Case reference',async({page})=>{
 const state=await installOperationsSources(page);await openOperations(page,harness);await directory(page,'材料集目录');expect(await page.evaluate(()=>window.__operationsProbe.events.filter(x=>x.type==='select'))).toEqual([]);await inspectFirst(page);await expect(page.getByText(actual.caseRow.case_id,{exact:true})).toHaveCount(1);await expect(page.getByRole('button',{name:'选择本条当前材料集'})).toBeEnabled();await page.getByRole('button',{name:'选择本条当前材料集'}).click();expect(await page.evaluate(()=>window.__operationsProbe.events.filter(x=>x.type==='select').at(-1).value)).toEqual({operations_case_id:actual.caseRow.case_id});expect(state.seen.some(x=>x.path.endsWith('/private')||x.path.includes('/originals'))).toBe(false);expect(state.unknown).toEqual([]);
});
test('actual full manual original→redaction→independent publication→ordinary finite Case lifecycle',async({page})=>{
 const state=await installOperationsSources(page,{published:false,role:'super_admin'});await openOperations(page,harness,{role:'super_admin',governance:true,username:'actual-registrar'});const original=actual.request('/originals'),proposal=actual.request('/releases'),review=actual.request(`/releases/${actual.release.release_id}/review`);
 await page.getByRole('button',{name:'登记完整原件',exact:true}).click();await choose(page,'原件类别','诊断日志');for(const [label,key]of [['原件标题','title'],['来源说明','origin_note']])await page.getByRole('textbox',{name:label,exact:true}).fill(original[key]);
 const chooser = page.waitForEvent('filechooser');
 await page.getByRole('button', {name:'导入原文', exact:true}).click();
 const bytes = Buffer.from(original.content_text, 'utf8');
 expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
 expect(bytes.includes('\r\n') && bytes.includes(0)).toBe(true);
 await (await chooser).setFiles({name:'diagnostic.log', mimeType:'text/plain', buffer:bytes});
 await expect(page.getByRole('textbox',{name:'完整原文',exact:true})).toHaveValue(original.content_text.replaceAll('\r\n','\n'));
 expect(state.seen.filter(call=>call.method==='POST')).toHaveLength(0);
 await page.getByRole('textbox',{name:'声明版本',exact:true}).fill('x');await page.getByRole('textbox',{name:'声明版本',exact:true}).fill('');await submit(page);await expect(page.getByText('受控原件，尚未自动遮盖',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.__operationsProbe.store.commit('user/username','actual-draft-creator'));await expect(page.getByRole('dialog',{name:'完整受审运维来源',exact:true})).toBeHidden();await directory(page,'受控原件目录');await inspectFirst(page);await page.getByRole('button',{name:'建立人工遮盖草稿',exact:true}).click();await page.getByRole('textbox',{name:'发布标题',exact:true}).fill(proposal.released_title);await page.getByRole('textbox',{name:'发布声明组件',exact:true}).fill(proposal.released_component);await check(page,'发布版本未知');await page.getByRole('button',{name:'添加明确遮盖范围'}).click();const span=proposal.redactions[0];await page.getByRole('spinbutton',{name:'起始码点0',exact:true}).fill(String(span.start_codepoint));await page.getByRole('spinbutton',{name:'结束码点0',exact:true}).fill(String(span.end_codepoint));await page.getByRole('spinbutton',{name:'结束码点0',exact:true}).press('Tab');await submit(page);await expect(page.getByRole('button',{name:'独立人工核查与发布',exact:true})).toBeVisible();
 await page.evaluate(()=>window.__operationsProbe.store.commit('user/username','actual-independent-reviewer'));await directory(page,'审核版本目录');await inspectFirst(page);await page.getByRole('button',{name:'独立人工核查与发布',exact:true}).click();await choose(page,'核查决定','发布');await expect(page.getByRole('button',{name:'提交明确登记或治理',exact:true})).toBeDisabled();for(const label of ['已人工核查隐私','已核查变换忠实性','已核查适用性声明','明确允许本版本模型处理'])await check(page,label);await page.getByRole('textbox',{name:'核查依据',exact:true}).fill(review.basis);await submit(page);
 state.role='admin';await page.evaluate(()=>{const p=window.__operationsProbe;p.store.commit('user/permissions',['admin']);p.store.commit('user/username','actual-ordinary-case-creator');p.scope.governance=false;});await directory(page,'审核版本目录');await check(page,'纳入材料集');await page.getByRole('button',{name:'以明确选中的1个发布版本建立材料集',exact:true}).click();await expect(page.getByRole('button',{name:'选择本条当前材料集'})).toBeEnabled();expect(state.seen.filter(x=>x.method==='POST').map(x=>x.body)).toEqual([original,proposal,review,{release_ids:[actual.release.release_id]}]);expect(state.unknown).toEqual([]);
});
test('Super explicitly verifies private complete transform and technical withdrawal clears full text',async({page})=>{
 const state=await installOperationsSources(page,{role:'super_admin'});await openOperations(page,harness,{role:'super_admin',governance:true});await directory(page,'材料集目录');await inspectFirst(page);await page.getByRole('button',{name:'核对受控原件与完整投影',exact:true}).click();await expect(page.locator('pre').filter({hasText:'secret=合成令牌'})).toBeVisible();await page.getByRole('button',{name:'撤回本条来源',exact:true}).click();await page.getByRole('textbox',{name:'本次撤回理由',exact:true}).fill(actual.request(`/cases/${actual.caseRow.case_id}/revoke`).reason);await submit(page);await expect(page.getByText('当前来源已失效，仅显示技术元数据，不读取原件或公开文本。',{exact:true})).toBeVisible();await expect(page.locator('pre')).toHaveCount(0);expect(state.unknown).toEqual([]);
});
for(const change of ['token','username','role','active','keepalive'])test(change+' loss clears protected originals and all pending forms',async({page})=>{
 await installOperationsSources(page,{role:'super_admin'});await openOperations(page,harness,{role:'super_admin',governance:true});await directory(page,'受控原件目录');await inspectFirst(page);await expect(page.locator('pre').filter({hasText:'secret=合成令牌'})).toBeVisible();await page.evaluate(change=>{const p=window.__operationsProbe;if(change==='token')p.store.commit('user/token','changed-token');if(change==='username')p.store.commit('user/username','changed-name');if(change==='role')p.store.commit('user/permissions',['admin']);if(change==='active')p.scope.active=false;if(change==='keepalive')p.scope.mounted=false;},change);await expect(page.locator('pre')).toHaveCount(0);await expect(page.getByRole('dialog',{name:'完整受审运维来源',exact:true})).toBeHidden();
});
test('late original network reply after deactivation cannot restore sensitive text',async({page})=>{
 const state=await installOperationsSources(page,{role:'super_admin'});await openOperations(page,harness,{role:'super_admin',governance:true});await directory(page,'受控原件目录');const release=holdOperation(state,x=>x.path.endsWith('/body'));await inspectFirst(page);await expect.poll(()=>state.seen.some(x=>x.path.endsWith('/body'))).toBe(true);await page.evaluate(()=>window.__operationsProbe.scope.active=false);release();await page.waitForTimeout(100);await expect(page.locator('pre')).toHaveCount(0);expect(await page.evaluate(()=>window.__operationsProbe.events.filter(x=>x.type==='select'))).toEqual([]);
});
test('ordinary cannot enter governance or request a private original',async({page})=>{
 const state=await installOperationsSources(page);await openOperations(page,harness,{role:'admin',governance:true});await expect(page.getByText('当前身份或会话不可读取运维来源。',{exact:true})).toBeVisible();expect(state.seen).toEqual([]);await expect(page.getByRole('button',{name:'登记完整原件'})).toHaveCount(0);
});

async function openOriginal(page) {
  const options = { published: false, role: 'super_admin' };
  const state = await installOperationsSources(page, options);
  await openOperations(page, harness, { ...options, governance: true, username: 'actual-registrar' });
  await page.getByRole('button', { name: '登记完整原件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '明确运维来源登记与治理' });
  const text = dialog.getByRole('textbox', { name: '完整原文', exact: true });
  const picker = dialog.locator('input[type="file"][aria-label="导入原文文件"]');
  return { state, dialog, text, picker };
}

test('拒绝空文件、无效 UTF-8 和超限文件，保留已有原文且不提交', async ({ page }) => {
  const { state, dialog, text, picker } = await openOriginal(page);
  await text.fill('手工录入的原文');
  for (const [buffer, error] of [
    [Buffer.alloc(0), '文件为空'],
    [Buffer.from([0xc3, 0x28]), 'UTF-8'],
    [Buffer.alloc(4 * 1024 * 1024 + 1), '超过 4194304 字节']
  ]) {
    await picker.setInputFiles({ name: 'text.log', mimeType: 'text/plain', buffer });
    await expect(dialog.getByRole('alert')).toContainText(error);
    await expect(text).toHaveValue('手工录入的原文');
    await expect(picker).toHaveValue('');
  }
  expect(state.seen).toEqual([]);
});

test('取消导入、编辑或关闭原件后，迟到的文件读取不能覆盖新草稿', async ({ page }) => {
  const { state, dialog, text, picker } = await openOriginal(page);
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      const value = await read.call(this);
      await new Promise(resolve => { window.finishOriginal = resolve; });
      return value;
    };
  });
  const chooseFile = async () => {
    await picker.setInputFiles({ name: 'text.log', mimeType: 'text/plain', buffer: Buffer.from('旧文件') });
    await page.waitForFunction(() => Boolean(window.finishOriginal));
  };
  const release = () => page.evaluate(async () => {
    window.finishOriginal();
    delete window.finishOriginal;
    await new Promise(requestAnimationFrame);
  });

  await text.fill('新草稿');
  await chooseFile();
  await dialog.getByRole('button', { name: '取消导入', exact: true }).click();
  await release();
  await expect(text).toHaveValue('新草稿');
  await chooseFile();
  await text.fill('');
  await release();
  await expect(text).toHaveValue('');
  await chooseFile();
  await dialog.getByRole('button', { name: '关闭并清除本次草稿', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '登记完整原件', exact: true }).click();
  await text.fill('另一个草稿');
  await release();
  await expect(text).toHaveValue('另一个草稿');
  expect(state.seen).toEqual([]);
});
