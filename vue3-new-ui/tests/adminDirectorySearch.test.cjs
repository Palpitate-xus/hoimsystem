const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse: parseVue } = require("@vue/compiler-sfc");
const { parse } = require("@babel/parser");
const vue = require("vue");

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
function setup(page, request) {
  const apiSource = withoutImports(fs.readFileSync(path.join(root, "src/api/admin.js"), "utf8"));
  const api = new Function(
    "request",
    "encryptPassword",
    apiSource.body.replace(/^export /gm, "") +
      "\nreturn {getDoctorList,getDepartmentList,getCampusList,registerDoctor,updateDoctor,deleteDoctor,createDepartment,updateDepartment,deleteDepartment};"
  )(request, async (value) => value);
  const { descriptor } = parseVue(
    fs.readFileSync(path.join(root, `src/views/admin/${page}.vue`), "utf8")
  );
  const { imports, body } = withoutImports(descriptor.scriptSetup.content);
  const scope = {};
  for (const item of imports) {
    for (const spec of item.specifiers) {
      const name = spec.local.name;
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
  return new Function(
    ...Object.keys(scope),
    body +
      "\nreturn {list,searchQuery,currentPage,total,form,fetchList,searchDoctors,searchDepartments,changePage,handleEdit,submit};"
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
}
