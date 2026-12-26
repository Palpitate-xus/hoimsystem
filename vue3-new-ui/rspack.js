#!/usr/bin/env node

// 禁用弃用警告
process.noDeprecation = true;

const { rspack } = require("@rspack/core");
const path = require("path");
const { printProjectInfo } = require("./layouts");

printProjectInfo();

const mode = process.argv[2] === "build" ? "production" : "development";

// 增强环境变量设置，确保所有编译阶段都使用相同的NODE_ENV值
process.env.NODE_ENV = mode;
// 设置webpack特定的环境变量，以避免冲突
process.env.WEBPACK_ENV = mode;
process.env.BABEL_ENV = mode;
const configPath = path.resolve(__dirname, "rspack.config.js");
const config = require(configPath);

// 读取配置
config.mode = mode;

if (mode === "production") {
  // 生产环境配置
  console.log("正在构建生产资源...");

  // 生产环境下增加额外配置
  config.optimization = {
    ...config.optimization,
    moduleIds: "deterministic", // 稳定的模块ID以优化长期缓存
    chunkIds: "deterministic", // 稳定的chunk ID以优化长期缓存
    removeEmptyChunks: true, // 移除空的chunks
  };

  rspack(config).run((err, stats) => {
    if (err) {
      console.error(err.stack || err);
      if (err.details) {
        console.error(err.details);
      }
      process.exit(1);
      return;
    }

    const info = stats.toJson();

    if (stats.hasErrors()) {
      console.error(info.errors);
      process.exitCode = 1;
    }

    if (stats.hasWarnings()) {
      console.warn(info.warnings);
    }

    console.log(
      stats.toString({
        colors: true,
        modules: false,
        children: false,
        chunks: false,
        chunkModules: false,
      })
    );
  });
} else {
  const { RspackDevServer } = require("@rspack/dev-server");
  const server = new RspackDevServer(config.devServer, rspack(config));
  server.start().catch((error) => {
    console.error("启动 Rspack 开发服务失败", error);
    process.exitCode = 1;
  });
}
