const fs = require("node:fs/promises"),
  http = require("node:http"),
  os = require("node:os"),
  path = require("node:path");
const { rspack } = require("@rspack/core"),
  { VueLoaderPlugin } = require("vue-loader");
async function startInfectionHarness({ mode = "api" } = {}) {
  if (!["api", "sources", "findings", "input", "assistant"].includes(mode))
    throw new Error("Closed infection harness mode");
  const root = path.resolve(__dirname, "../.."),
    dependencies = path.dirname(path.dirname(require.resolve("vue/package.json"))),
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "hoim-infection-ui-")),
    unhandled = [];
  let compiler, server;
  try {
    await fs.writeFile(
      path.join(directory, "store.js"),
      `import{createStore}from'vuex';export default createStore({modules:{user:{namespaced:true,state:()=>({accessToken:'synthetic-infection-token',username:'synthetic-infection-super',permissions:['super_admin']}),getters:{permissions:s=>s.permissions},mutations:{permissions(s,v){s.permissions=v;},token(s,v){s.accessToken=v;},username(s,v){s.username=v;}},actions:{resetAccessToken({state}){state.accessToken='';state.permissions=[];}}}}});`
    );
    await fs.writeFile(
      path.join(directory, "router.js"),
      `export default{push(){return Promise.resolve();}};`
    );
    await fs.writeFile(
      path.join(directory, "entry.js"),
      `
import{createApp,h,reactive,KeepAlive}from'vue';import ElementPlus from'element-plus';import'element-plus/dist/index.css';import store from'@/store';
import * as api from ${JSON.stringify(path.join(root, "src/api/ai/infectionClusterSources.js"))};
import * as proofs from ${JSON.stringify(path.join(root, "src/api/ai/infectionClusterProofs.js"))};
import * as governance from ${JSON.stringify(path.join(root, "src/api/ai/infectionClusterGovernance.js"))};
import * as tasks from ${JSON.stringify(path.join(root, "src/api/ai/infectionClusterTasks.js"))};
import * as statistics from ${JSON.stringify(path.join(root, "src/api/ai/infectionClusterStatistics.js"))};
import{supportCanonical,supportDigest}from ${JSON.stringify(path.join(root, "src/api/inpatientSupport.js"))};
${mode === "api" ? "" : `import Panel from ${JSON.stringify(path.join(root, "src/components", mode === "findings" ? "ai/InfectionFindings.vue" : mode === "input" ? "ai/InfectionInput.vue" : mode === "assistant" ? "ai/InfectionAssistant.vue" : "ai/InfectionSources.vue"))};`}
const scope=reactive({governance:true,active:true,mounted:true,destroyed:false,value:null,initialReferences:null,initialInput:null,feature:null,featureKey:'infection_cluster',patientId:null,encounterRef:null}),events=[];
window.__infectionProbe={scope,events,store,api:{...api,...proofs,...statistics,...governance,...tasks},supportCanonical,supportDigest};
createApp({render:()=>scope.destroyed?h('p','已卸载'):h(KeepAlive,null,{default:()=>!scope.mounted?h('p','已暂离'):${mode === "api" ? `h('p','有限病例来源与精确统计契约核对')` : `h(Panel,{governance:scope.governance,active:scope.active,value:scope.value,initialReferences:scope.initialReferences,initialInput:scope.initialInput,feature:scope.feature,featureKey:scope.featureKey,patientId:scope.patientId,encounterRef:scope.encounterRef,onScopeChange:value=>events.push({type:'scope-change',value}),onSelection:value=>events.push({type:'selection',value}),onAvailability:value=>events.push({type:'availability',value}),onSelect:value=>events.push({type:'select',value}),onTaskCreated:value=>events.push({type:'task-created',value}),onTaskChanged:value=>events.push({type:'task-changed',value}),onSourceChanged:()=>events.push({type:'source-changed'}),onInvalidate:()=>events.push({type:'invalidate'})})`}})}).use(store).use(ElementPlus).mount('#app');`
    );
    const babel = require(path.join(root, "rspack.config.js")).module.rules.find(
      (r) => r.use?.loader === "babel-loader"
    );
    compiler = rspack({
      context: root,
      mode: "development",
      target: "web",
      devtool: false,
      entry: path.join(directory, "entry.js"),
      output: { path: directory, filename: "probe.js" },
      resolve: {
        modules: [path.join(root, "node_modules"), dependencies, "node_modules"],
        alias: {
          "@/store$": path.join(directory, "store.js"),
          "@/router$": path.join(directory, "router.js"),
          "@": path.join(root, "src"),
        },
      },
      resolveLoader: { modules: [dependencies, "node_modules"] },
      module: {
        rules: [
          { ...babel, use: { ...babel.use, loader: require.resolve("babel-loader") } },
          { test: /\.vue$/, loader: require.resolve("vue-loader") },
          {
            test: /\.s[ac]ss$/,
            use: [
              require.resolve("style-loader"),
              require.resolve("css-loader"),
              require.resolve("sass-loader"),
            ],
          },
          { test: /\.css$/, use: [require.resolve("style-loader"), require.resolve("css-loader")] },
        ],
      },
      plugins: [
        new VueLoaderPlugin(),
        new rspack.DefinePlugin({
          __VUE_OPTIONS_API__: "true",
          __VUE_PROD_DEVTOOLS__: "false",
          __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
        }),
      ],
      optimization: { minimize: false },
    });
    await new Promise((resolve, reject) =>
      compiler.run((e, s) =>
        e
          ? reject(e)
          : s.hasErrors()
            ? reject(new Error(s.toString({ all: false, errors: true })))
            : resolve()
      )
    );
    await new Promise((resolve, reject) => compiler.close((e) => (e ? reject(e) : resolve())));
    compiler = null;
    const emitted = new Map(
      await Promise.all(
        (await fs.readdir(directory))
          .filter((n) => n.endsWith(".js") && !["entry.js", "store.js", "router.js"].includes(n))
          .map(async (n) => ["/" + n, await fs.readFile(path.join(directory, n))])
      )
    );
    server = http.createServer((req, res) => {
      if (req.url === "/") {
        res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
        res.end(
          '<!doctype html><meta charset="utf-8"><div id="app"></div><script src="/probe.js"></script>'
        );
      } else if (emitted.has(req.url)) {
        res.writeHead(200, { "Content-Type": "text/javascript" });
        res.end(emitted.get(req.url));
      } else {
        if (req.url.startsWith("/api/")) unhandled.push({ method: req.method, path: req.url });
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    return {
      origin: `http://127.0.0.1:${server.address().port}`,
      unhandled,
      async close() {
        await new Promise((resolve) => {
          server.close(resolve);
          server.closeAllConnections();
        });
        await fs.rm(directory, { recursive: true, force: true });
      },
    };
  } catch (e) {
    if (compiler) await new Promise((r) => compiler.close(r));
    if (server?.listening)
      await new Promise((r) => {
        server.close(r);
        server.closeAllConnections();
      });
    await fs.rm(directory, { recursive: true, force: true });
    throw e;
  }
}
module.exports = { startInfectionHarness };
