const path = require("path");
const { Configuration, ContextReplacementPlugin, CopyRspackPlugin, DefinePlugin, CssExtractRspackPlugin, SwcJsMinimizerRspackPlugin, LightningCssMinimizerRspackPlugin } = require("@rspack/core");
const HtmlRspackPlugin = require("html-rspack-plugin");
const { VueLoaderPlugin } = require("vue-loader");
const {PUBLIC_CONTRACTS} = require("./scripts/static-contract-data-loader.cjs");
const { SchemaHtmlDataPlugin } = require("./scripts/schema-html-data-plugin.cjs");
const Components = require("unplugin-vue-components/rspack");
const { ElementPlusResolver } = require("unplugin-vue-components/resolvers");
const {
  publicPath,
  authentication,
  assetsDir,
  outputDir,
  title,
  devPort,
} = require("./src/config");
const { sites } = require("./src/apps/sites.cjs");
const stationPages = Object.keys(sites).map((station) => new HtmlRspackPlugin({
  template: "./public/station.html",
  filename: `apps/${station}/index.html`,
  publicPath: "/",
  chunks: ["platform", "station"],
  inject: "body",
  templateParameters: { station, stationTitle: "临床工作站" },
}));
const dayjs = require("dayjs");
const time = dayjs().format("YYYY-M-D HH:mm:ss");

// 设置环境变量
process.env.VUE_APP_TITLE = title || "HOIM";
process.env.VUE_APP_UPDATE_TIME = time;
process.env.BASE_URL = publicPath;
// 删除这一行，避免覆盖rspack.js中设置的值
// process.env.NODE_ENV = process.env.NODE_ENV || 'development'
process.env.VUE_APP_AUTHOR = "Palpitate-xus";

const resolve = (dir) => path.join(__dirname, dir);
// 定义一个模式变量，避免冲突
const mode = process.argv[2] === "build" ? "production" : "development";
// Production styles load as CSS assets; development keeps live style updates.
const styleLoader = mode === "production"
  ? { loader: CssExtractRspackPlugin.loader, options: { publicPath: "../" } }
  : "style-loader";

/**
 * @type {Configuration}
 */
module.exports = {
  mode: mode,
  context: __dirname,
  entry: {
    // One library stylesheet fixes its order across independently loaded pages.
    platform: mode === "production" ? ["./src/elementPlusUsedStyles.js", "./src/platform.js"] : "./src/platform.js",
    app: { import: "./src/main.js", dependOn: "platform" },
    station: { import: "./src/apps/main.js", dependOn: "platform" },
  },
  output: {
    path: resolve(outputDir),
    publicPath: "",
    filename: "js/[name].[contenthash:8].js",
    chunkFilename: "js/[name].[contenthash:8].js",
    assetModuleFilename: `${assetsDir}/[name].[ext][query]`,
  },
  // 增加性能提示配置
  performance: {
    // 提高阈值以减少警告
    maxEntrypointSize: 3000000, // 3MB
    maxAssetSize: 1000000, // 1MB
    // 只在生产环境显示性能警告
    hints: mode === "production" ? "warning" : false,
  },
  module: {
    rules: [
      ...(mode === "production" ? [{test: /element-plus-icon-gallery\.svg$/,type:"javascript/auto",use:[{loader:resolve("scripts/icon-sprite-data-loader.cjs"),options:{documentData:true}}]}] : []),
      {
        test: resource => PUBLIC_CONTRACTS.some(file => resolve(file) === resource),
        type: "javascript/auto",
        use: [{loader: resolve("scripts/static-contract-data-loader.cjs"), options: {documentData: mode === "production"}}],
      },
      {
        // Lossless storage for complete generated schemas. The loader verifies
        // every original UTF8 byte before emitting data; validators stay intact.
        test: /[\\/]src[\\/]api[\\/](?:ai[\\/])?[A-Za-z]+Schemas\.json$/,
        type: "javascript/auto",
        use: [{ loader: resolve("scripts/schema-data-loader.cjs"), options: {documentData: mode === "production"} }],
      },
      {
        test: /\.vue$/,
        use: [
          {
            loader: "vue-loader",
            options: {
              // Vue 3无需preserveWhitespace选项
              compilerOptions: {
                isCustomElement: (tag) => tag.startsWith("ion-"),
              },
            },
          },
        ],
      },
      {
        test: /\.js$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            presets: ["@babel/preset-env"],
            // Production follows the installed Vue 3 / Element Plus browser floor.
            // Keep existing polyfills; development harnesses retain their own targets.
            ...(mode === "production" ? {targets: {chrome: "85", edge: "85", firefox: "79", safari: "14.1"}} : {}),
            ...(mode === "production" ? {customize: resolve("scripts/public-interface-babel.cjs")} : {}),
            // Reuse Babel helpers while retaining the one-loader contract.
            plugins: [["@babel/plugin-transform-runtime", {version: require("@babel/runtime/package.json").version}]],
          },
        },
      },
      {
        test: /\.css$/,
        use: [styleLoader, "css-loader"],
      },
      {
        test: /\.scss$/,
        use: [
          styleLoader,
          {
            loader: "css-loader",
            options: {
              modules: {
                auto: true,
                localIdentName: "[path][name]__[local]--[hash:base64:5]",
              },
            },
          },
          {
            loader: "sass-loader",
            options: {
              sassOptions: {
                indentedSyntax: false,
                includePaths: [resolve("src/styles")],
                quietDeps: true,
              },
              additionalData: (content, loaderContext) => {
                const { resourcePath, rootContext } = loaderContext;
                const relativePath = path.relative(rootContext, resourcePath);
                if (
                  relativePath.replace(/\\/g, "/") !==
                  "src/styles/variables.scss"
                ) {
                  return `@use "@/styles/variables.scss" as *;\n${content}`;
                }
                return content;
              },
            },
          },
        ],
      },
      {
        test: /\.(png|jpe?g|gif|svg)$/,
        exclude: mode === "production" ? /element-plus-icon-gallery\.svg$/ : undefined,
        type: "asset",
        parser: {
          dataUrlCondition: {
            maxSize: 10 * 1024, // 10KB
          },
        },
      },
      {
        test: /\.(woff2?|eot|ttf|otf)$/,
        type: "asset",
        parser: {
          dataUrlCondition: {
            maxSize: 30 * 1024, // 增加到30KB
          },
        },
      },
      {
        resourceQuery: /raw/,
        type: "asset/source",
      },
    ],
  },
  resolve: {
    extensions: [".js", ".vue", ".json"],
    alias: {
      "@": resolve("src"),
      ...(mode === "production" ? {"@element-plus/icons-vue$": resolve("src/components/sharedIconComponents.js")} : {}),
      // SFC templates are compiled by vue-loader; omit the unused browser compiler.
      vue$: "vue/dist/vue.runtime.esm-bundler.js",
      path: "path-browserify",
      fs: false,
    },
    fallback: {
      path: require.resolve("path-browserify"),
    },
  },
  plugins: [
    // Server-provided menus can resolve the VAB demos only in "all" mode.
    // Static hospital routes (including the editor) keep their explicit imports.
    ...(mode === "production" && authentication === "intelligence" && process.env.VUE_APP_MOCK_ENABLE !== "true"
      ? [new ContextReplacementPlugin(/[\\/]src[\\/]views$/, /^\.\/(?!vab\/)/)]
      : []),
    ...(mode === "production" ? [new SchemaHtmlDataPlugin()] : []),
    ...(mode === "production" ? [new CssExtractRspackPlugin({
      filename: "css/[name].[contenthash:8].css",
      chunkFilename: "css/[name].[contenthash:8].css",
    })] : []),
    new VueLoaderPlugin(),
    Components({
      dts: false,
      // These editors are imported by their feature panels, rather than registered globally.
      globsExclude: [
        "src/components/AIBedSources/SourceForm.vue",
        "src/components/AIRosterSources/SourceForm.vue",
        "src/components/InpatientSupportSourcePanel/SourceForm.vue",
      ],
      resolvers: [ElementPlusResolver({ importStyle: mode === "production" ? false : "css" })],
    }),
    new DefinePlugin({
      // Vue 3需要的全局常量
      __VUE_OPTIONS_API__: JSON.stringify(true),
      __VUE_PROD_DEVTOOLS__: JSON.stringify(mode !== "production"),
      // 直接赋值方式，避免嵌套对象
      "process.env.NODE_ENV": JSON.stringify(mode),
      "process.env.BASE_URL": JSON.stringify(process.env.BASE_URL),
      "process.env.VUE_APP_TITLE": JSON.stringify(process.env.VUE_APP_TITLE),
      "process.env.VUE_APP_MOCK_ENABLE": JSON.stringify(process.env.VUE_APP_MOCK_ENABLE === "true"),
      "process.env.VUE_APP_LOCAL_PREVIEW": JSON.stringify(process.env.VUE_APP_LOCAL_PREVIEW === "true"),
      "process.env.VUE_APP_AUTHOR": JSON.stringify(process.env.VUE_APP_AUTHOR),
      "process.env.VUE_APP_UPDATE_TIME": JSON.stringify(
        process.env.VUE_APP_UPDATE_TIME
      ),
    }),
    new HtmlRspackPlugin({
      template: "./public/index.html",
      filename: "index.html",
      chunks: ["platform", "app"],
      title: title || "HOIM",
      inject: "body",
      templateParameters: {
        BASE_URL: mode === "production" ? "./" : "/",
        VUE_APP_TITLE: process.env.VUE_APP_TITLE,
        VUE_APP_AUTHOR: process.env.VUE_APP_AUTHOR,
      },
      minify:
        mode === "production"
          ? {
              removeComments: true,
              collapseWhitespace: true,
              removeAttributeQuotes: true,
              collapseBooleanAttributes: true,
              removeScriptTypeAttributes: true,
            }
          : false,
    }),
    ...stationPages,
    new CopyRspackPlugin({
      patterns: [
        { from: "public/manifest.webmanifest", to: "manifest.webmanifest" },
        { from: "public/sw.js", to: "sw.js" },
        { from: "public/medical-cross.svg", to: "medical-cross.svg" },
      ],
    }),
  ],
  optimization: {
    // Additional ordinary compression passes retain the installed browser
    // targets and default safety options; CSS keeps its default minimizer.
    ...(mode === "production" ? {minimizer: [
      new SwcJsMinimizerRspackPlugin({minimizerOptions: {compress: {passes: 4}}}),
      new LightningCssMinimizerRspackPlugin(),
    ]} : {}),
    splitChunks: {
      automaticNameDelimiter: "-",
      chunks: "all",
      // 增加maxInitialRequests以允许更多的初始化块
      maxInitialRequests: 6,
      // 减小最小块大小，允许更细粒度的分割
      minSize: 20000,
      cacheGroups: {
        // Reuse the exact scoped style module across lazy screens. The normal
        // CSS filename rule does not match SFC resource queries.
        sharedComponentStyles: {
          name: "shared-component-styles",
          test: module => module.type === "css/mini-extract",
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          enforce: true,
          reuseExistingChunk: true,
          priority: 41,
        },
        // Actual production chunks copied these unchanged small modules across
        // two screens each. Share their code without changing global limits.
        smallEvidenceShared: {
          name: "small-evidence-shared",
          test: /[\\/]src[\\/](?:components[\\/](?:DiagnosisReview[\\/]index|AISurgerySources[\\/]ProtectedEditor|ai[\\/]DocumentChangeFindings)\.vue(?:\?.*)?$|(?:api[\\/]ai[\\/]nativeOriginalJson|components[\\/]ai[\\/]useDocumentExtractionInput)\.js$)/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        // Reuse the same native contract modules across independently lazy
        // Source, Task and management screens, including modules below20kB.
        nativeApiShared: {
          name: "native-api-shared",
          test: /[\\/]src[\\/]api[\\/]ai[\\/][^\\/]+\.js$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          maxSize: 262144,
          reuseExistingChunk: true,
          priority: 16,
        },
        // Share actual repeated native Vue modules across lazy assistants,
        // task history and source governance, retaining their existing state.
        nativeComponentsShared: {
          name: "native-components-shared",
          test: /[\\/]src[\\/]components[\\/]ai[\\/].*\.(?:vue|js)(?:\?.*)?$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          maxSize: 262144,
          reuseExistingChunk: true,
          priority: 17,
        },
        // These exact inert records occurred in multiple production chunks.
        // Share the existing module bytes; keep their decoding and source locks.
        publicRecordsShared: {
          name: "public-records-shared",
          test: /[\\/]src[\\/]api[\\/](?:publicInterface(?:Extension)?TextPool|ai[\\/](?:infectionClusterFixed|clinicalTraining(?:Task|Source)Policy|operationsSupportFixed))\.json$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 17,
        },
        schemaDataDecoderShared: {
          name: "schema-data-decoder-shared",
          test: /[\\/]src[\\/]api[\\/](?:schemaDataCodec|staticDeflate|schemaDataDocument|schemaDataHash|publicInterfaceText|publicInterfaceExtensionText)\.cjs$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        // Reuse actual small business API modules across lazy pages. Without
        // a zero-threshold shared group, the same module is emitted in up to
        // fourteen page chunks; chart registration is similarly shared.
        businessApiShared: {
          name: "business-api-shared",
          test: /[\\/]src[\\/]api[\\/][^\\/]+\.js$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 14,
        },
        chartRegistrationShared: {
          name: "chart-registration-shared",
          test: /[\\/]src[\\/]utils[\\/]echarts\.js$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        // The same CSS data-URI icon occurs in over a hundred async chunks.
        // Share its unchanged inline module instead of copying the SVG text.
        inlineAssetsShared: {
          name: "inline-assets-shared",
          test: module => module.type === "asset/inline",
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        // Keep this API in one small lazy chunk across business screens.
        adminApiShared: {
          name: "admin-api-shared",
          test: /[\\/]src[\\/]api[\\/]admin\.js$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        // List controls, handoffs and search helpers are shared by lazy views.
        listControlsShared: {
          name: "list-controls-shared",
          test: /[\\/]src[\\/](?:components[\\/](?:PageSearch|RecordTable)\.vue(?:\?.*)?|apps[\\/]shared[\\/].+\.(?:js|vue)(?:\?.*)?|composables[\\/]useDirectory\.js|utils[\\/](?:inpatientSearch|search)\.cjs)$/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        // Reuse small admission-source/API modules across lazy AI screens.
        // The global 20 kB threshold otherwise leaves identical async copies.
        // Bed source/series/result contracts also occur in several lazy screens.
        aiShared: {
          name: "ai-shared",
          test: /[\\/]src[\\/](?:api[\\/](?:(?:ai[^\\/]*|inpatient(?:Observations|Gcs|Laboratory|Support)|vasoactiveMappings|roster(?:Sources|Plans)|bed(?:Sources|Series|Forecast|Math)|sofaSchema)\.js|(?:(?:sofa|roster)Schemas|bed(?:SourceSchemas|SeriesSchemas|ResultSchemas|FixedPolicy))\.json)$|components[\\/]AI(?:(?:[A-Za-z]+ProviderCheck|[A-Za-z]+Findings)[\\/]|RosterSources[\\/](?:NullableValue|BreaksEditor)\.vue$|SofaInput[\\/]ReviewFields\.vue$|Action[\\/]index\.vue$))/,
          chunks: "async",
          minChunks: 2,
          minSize: 0,
          minSizeReduction: 0,
          reuseExistingChunk: true,
          priority: 15,
        },
        chunk: {
          name: "vab-chunk",
          test: /[\\/]node_modules[\\/]/,
          minSize: 131072,
          maxSize: 524288,
          chunks: "async",
          minChunks: 2,
          priority: 10,
        },
        vue: {
          name: "vue",
          test: /[\\/]node_modules[\\/](vue(.*)|core-js)[\\/]/,
          chunks: "initial",
          priority: 20,
        },
        elementPlus: {
          name: "element-plus",
          test: /[\\/]node_modules[\\/]element-plus(.*)[\\/]/,
          priority: 30,
        },
        // 单独拆分常用工具库
        vendors: {
          name: "vendors",
          test: /[\\/]node_modules[\\/](lodash|axios|qs|dayjs)[\\/]/,
          chunks: "all",
          priority: 35,
        },
        // 拆分样式资源
        styles: {
          name: "styles",
          test: /\.(css|scss)$/,
          chunks: "all",
          enforce: true,
          priority: 40,
        },
        extra: {
          name: "vab-layouts",
          test: resolve("src/layouts"),
          priority: 40,
        },
      },
    },
    // 添加压缩配置
    minimize: mode === "production",
    // 如果是生产环境，增加tree shaking
    usedExports: mode === "production",
  },
  devServer: {
    hot: true,
    host: "0.0.0.0",
    // 使用配置文件中的端口
    port: devPort || 8091,
    historyApiFallback: true,
    static: {
      directory: path.join(__dirname, "public"),
    },
    client: {
      overlay: {
        errors: (error) => {
          const msg = error?.message || error?.toString() || "";
          // 过滤掉 ResizeObserver 相关的无害警告
          if (msg.includes("ResizeObserver")) return false;
          return true;
        },
        warnings: false,
        runtimeErrors: (error) => {
          const msg = error?.message || error?.toString() || "";
          // 过滤掉 ResizeObserver 相关的无害运行时错误
          if (msg.includes("ResizeObserver")) return false;
          return true;
        },
      },
    },
    open: {
      target: [`http://localhost:${devPort || 8091}`],
    },
    proxy: [
      {
        context: ["/api"],
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    ],
    setupMiddlewares: (middlewares, devServer) => {
      if (!devServer) {
        throw new Error("dev-server is not defined");
      }

      if (process.env.VUE_APP_MOCK_ENABLE === "true") {
        const mockServer = require("./mock/index");
        mockServer(devServer.app);
      }

      return middlewares;
    },
  },
};
