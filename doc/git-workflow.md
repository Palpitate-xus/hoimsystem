# Git 工作流

日常变更以 `master` 为基准。多人并行时使用短期分支，同一项变更的实现、回归用例与使用说明一起提交。改动较大时按可独立验证的功能拆分。

## 提交

1. 用 `git status --short --branch` 确认所在分支和已有改动。按[开发指南](dev-setup.md)准备环境。
2. 按文件或区块暂存。用 `git diff --cached` 检查内容，用 `git diff --cached --check` 查空白错误。排除本机配置、密钥、真实患者资料和构建输出。
3. 运行对应[测试](testing.md)。文档变更运行 `python scripts/check_docs.py`，数据库变更核对迁移和[完整字段清单](schema.md)。
4. 提交标题说明变更目的。常用前缀有 `feat`、`fix`、`refactor`、`test`、`docs` 和 `chore`。

```bash
git add -- doc/hospital-apps.md
git diff --cached --check
git commit -m "docs: 补充工作站认领与交班步骤"
```

## 评审和发布

合并前核对受影响的岗位、API、数据库升级路径与回滚方法。界面改动附合成数据截图，测试结果说明环境与范围。按[贡献指南](../CONTRIBUTING.md)提交评审。合并后检查目标分支已包含所需提交，再清理对应的临时分支。

版本升级按[发布流程](release-process.md)处理。已共享的改动优先使用 `git revert` 创建回退提交。涉及数据库时先核对目标版本能否读取现有数据，并按[部署手册](installation-guide.md)安排恢复。
