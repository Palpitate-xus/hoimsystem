const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse: parseVue } = require("@vue/compiler-sfc");
const { parse } = require("@babel/parser");
const vue = require("vue");
const directory = require("../src/composables/useDirectory.js");

const root = path.resolve(__dirname, "..");
function withoutImports(source) {
  const imports = parse(source, { sourceType: "module" }).program.body.filter(
    (node) => node.type === "ImportDeclaration"
  );
  let body = source;
  for (const item of [...imports].reverse())
    body = body.slice(0, item.start) + body.slice(item.end);
  return { imports, body };
}
function setup(page, request, permission_codes = []) {
  const apiSource = withoutImports(fs.readFileSync(path.join(root, "src/api/admin.js"), "utf8"));
  const api = new Function(
    "request",
    "encryptPassword",
    apiSource.body.replace(/^export /gm, "") +
      "\nreturn {getPatientList,updatePatient,getNoticeList,createNotice,updateNotice,deleteNotice,getDoctorList,getDepartmentList,getCampusList,registerDoctor,updateDoctor,deleteDoctor,createDepartment,updateDepartment,deleteDepartment};"
  )(request, async (value) => value);
  const { descriptor } = parseVue(
    fs.readFileSync(path.join(root, `src/views/admin/${page}.vue`), "utf8")
  );
  const { imports, body } = withoutImports(descriptor.scriptSetup.content);
  const scope = {};
  for (const item of imports) {
    for (const spec of item.specifiers) {
      const name = spec.local.name;
      if (item.source.value === "@/composables/useDirectory") {
        scope[name] = directory[name];
        continue;
      }
      if (name === "useStore") {
        scope[name] = () => ({ getters: { "user/authorization": { permission_codes } } });
        continue;
      }
      scope[name] =
        item.source.value === "vue"
          ? name === "onMounted"
            ? () => {}
            : vue[name]
          : item.source.value === "@/api/admin"
            ? api[name]
            : name === "ElMessageBox"
              ? { confirm: async () => {} }
              : { error() {}, success() {} };
    }
  }
  const controls =
    page === "patientManagement" || page === "noticeManagement"
      ? "search: " + (page === "patientManagement" ? "searchPatients" : "searchNotices")
      : "searchDoctors,searchDepartments,remoteError:typeof doctorError === 'undefined' ? departmentError:doctorError,remoteOptions:typeof selectableDoctors === 'undefined' ? selectableDepartments:selectableDoctors";
  return new Function(
    ...Object.keys(scope),
    body +
      `\nreturn {list,searchQuery,currentPage,total,form,fetchList,changePage,handleAdd:typeof handleAdd === "function" ? handleAdd : null,handleEdit,submit,listError,${controls}};`
  )(...Object.values(scope));
}

for (const scenario of [
  {
    page: "doctorManagement",
    main: "doctorManagement/getList",
    related: "departmentManagement/getList",
    search: "searchDoctors",
    remote: "searchDepartments",
    row: { id: 31, name: "医生甲", department: 42, department_name: "眼科", sex: 1 },
    selectedField: "department",
    selectedId: 42,
    updateId: "doctor_id",
  },
  {
    page: "departmentManagement",
    main: "departmentManagement/getList",
    related: "doctorManagement/getList",
    search: "searchDepartments",
    remote: "searchDoctors",
    row: { id: 42, name: "眼科", director_id: 31, director: "医生甲" },
    selectedField: "director",
    selectedId: 31,
    updateId: "department_id",
  },
]) {
  test(`${scenario.page}: server paging and independent remote search preserve edit IDs`, async () => {
    const calls = [];
    const state = setup(scenario.page, async (config) => {
      calls.push(config);
      return { data: config.url === scenario.main ? [scenario.row] : [], total: 45 };
    });
    await state.changePage(3);
    assert.deepEqual(calls.at(-1).params, {
      keyword: "",
      ...(scenario.page === "departmentManagement" ? { campus_id: null } : {}),
      page: 3,
      page_size: 10,
    });
    assert.equal(state.total.value, 45);
    assert.equal(state.list.value[0].id, scenario.row.id);
    state.searchQuery.value = "主列表关键词";
    await state[scenario.search]();
    assert.equal(state.currentPage.value, 1);
    assert.equal(calls.at(-1).params.keyword, "主列表关键词");
    state.handleEdit(scenario.row);
    await Promise.resolve();
    assert.equal(calls.at(-1).url, scenario.related);
    assert.equal(calls.at(-1).params.keyword, "");
    assert.equal(state.form.value[scenario.selectedField], scenario.selectedId);
    await state[scenario.remote]("关联目录关键词");
    assert.equal(calls.at(-1).params.keyword, "关联目录关键词");
    assert.equal(calls.at(-1).params.page_size, 20);
    assert.equal(state.form.value[scenario.selectedField], scenario.selectedId);
    await state.submit();
    const write = calls.find((config) => config.method === "post");
    assert.equal(write.data[scenario.updateId], scenario.row.id);
    assert.equal(write.data[scenario.selectedField], scenario.selectedId);
  });

  test(`${scenario.page}: late previous search cannot replace current rows or total`, async () => {
    let resolveOld;
    const state = setup(scenario.page, (config) =>
      config.params?.keyword === "旧查询"
        ? new Promise((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve({ data: [{ id: 99, name: "当前结果" }], total: 1 })
    );
    state.searchQuery.value = "旧查询";
    const previous = state[scenario.search]();
    state.searchQuery.value = "新查询";
    await state[scenario.search]();
    resolveOld({ data: [{ id: 1, name: "迟到结果" }], total: 100 });
    await previous;
    assert.equal(state.list.value[0].id, 99);
    assert.equal(state.total.value, 1);
  });
  test(`${scenario.page}: current failures clear stale results and old failures cannot clear newer results`, async () => {
    let rejectOld;
    const state = setup(scenario.page, (config) => {
      if (config.params?.keyword === "旧查询")
        return new Promise((_, reject) => {
          rejectOld = reject;
        });
      if (config.params?.keyword === "失败") return Promise.reject(new Error("network failure"));
      return Promise.resolve({ data: [{ id: 99, name: "当前结果" }], total: 1 });
    });
    await state.fetchList();
    state.searchQuery.value = "失败";
    await assert.doesNotReject(state[scenario.search]());
    assert.deepEqual(state.list.value, []);
    assert.equal(state.total.value, 0);
    assert.match(state.listError.value, /失败/);
    state.searchQuery.value = "旧查询";
    const old = state[scenario.search]();
    state.searchQuery.value = "当前查询";
    await state[scenario.search]();
    rejectOld(new Error("late network failure"));
    await assert.doesNotReject(old);
    assert.equal(state.list.value[0].id, 99);
    assert.equal(state.listError.value, "");
    await state[scenario.remote]("当前查询");
    await assert.doesNotReject(state[scenario.remote]("失败"));
    assert.deepEqual(state.remoteOptions.value, []);
    assert.match(state.remoteError.value, /失败/);
    const oldRemote = state[scenario.remote]("旧查询");
    await state[scenario.remote]("当前查询");
    rejectOld(new Error("late remote failure"));
    await assert.doesNotReject(oldRemote);
    assert.equal(state.remoteOptions.value[0].id, 99);
    assert.equal(state.remoteError.value, "");
  });
}

for (const page of ["patientManagement", "noticeManagement"]) {
  test(page + " uses the server total and resets the page on search", async () => {
    const requests = [];
    const state = setup(page, async (config) => {
      requests.push(config.params);
      return { data: [{ id: 23 }], total: 23 };
    });
    await state.changePage(3);
    assert.equal(state.total.value, 23);
    assert.equal(requests[0].page, 3);
    state.searchQuery.value = "新查询";
    await state.search();
    assert.deepEqual(requests[1], { keyword: "新查询", page: 1, page_size: 10 });
  });
}

test("patient edits send numeric sex and omit hidden or unrelated fields", async () => {
  const writes = [];
  const state = setup(
    "patientManagement",
    async (config) => {
      if (config.method === "post") writes.push(config.data);
      return { data: [] };
    },
    ["POST /api/patientManagement/update"]
  );
  state.handleEdit({
    id: 5,
    sex: "女",
    name: "甲",
    phone: "139****0000",
    address: "",
    allergy_history: "",
  });
  await state.submit();
  assert.deepEqual(writes, [{ patient_id: 5, name: "甲", sex: 0 }]);
});

test("notice edits preserve recipient arrays and exclude directory-only fields", async () => {
  const writes = [];
  const page = setup("noticeManagement", async (request) => {
    if (request.method === "post") writes.push(request);
    return { data: [], total: 0 };
  });
  const values = { title: "交班", content: "交班记录", isemergency: 0 };
  for (const stored of ["['医生', '护士']", '["医生","护士"]', "医生,护士", ["医生", "护士"]]) {
    page.handleEdit({
      ...values,
      uuid: "n1",
      towho: stored,
      writer: "用户",
      expiredtime: "2027-01-02 12:00:00",
    });
    assert.deepEqual([...page.form.value.towho], ["医生", "护士"]);
    page.form.value.expiredtime = null;
    await page.submit();
    assert.deepEqual(writes.at(-1), {
      method: "post",
      url: "notice/update",
      data: { ...values, notice_id: "n1", towho: ["医生", "护士"], expiredtime: "" },
    });
  }
  page.handleAdd();
  await page.submit();
  assert.equal(writes.length, 4);
  Object.assign(page.form.value, values, { towho: ["all"] });
  await page.submit();
  assert.deepEqual(writes.at(-1), {
    method: "post",
    url: "notice/create",
    data: { ...values, towho: ["all"], expiredtime: "" },
  });
});
