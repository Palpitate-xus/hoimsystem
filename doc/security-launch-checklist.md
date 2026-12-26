# 上线核查单

按目标医院的环境逐项记录版本、执行人、时间与验证结果。使用专用测试账号和合成病例核对业务流程。

## 部署前

- [ ] 在干净检出上安装锁定依赖，运行[发布检查](release-process.md)和[依赖审计](dependencies.md)。
- [ ] 按[部署手册](installation-guide.md)配置生产 PostgreSQL、Redis、独立密钥和允许访问的浏览器来源。确认多进程间登录密钥配置一致。
- [ ] 核对 HTTPS、反向代理与 `/api` 路径。仅运维网络可以访问指标、数据库和内部服务。
- [ ] 备份数据库、上传文件、AI 私有文件和解密所需的配置。在隔离环境完成一次恢复，核对迁移版本、数量和关联关系。
- [ ] 确认生产构建未启用演示预填、演示账号、模拟模型及测试支付回调。

## 服务和岗位

- [ ] `migrate` 成功退出。核对 `alembic current`、`alembic heads` 与[就绪探针](monitoring.md)。
- [ ] 通过 `bootstrap_admin.py` 初始化首位管理员，按[权限管理](permission-management.md)分配岗位、可见字段与患者范围。
- [ ] 测试主站和[六个工作站](hospital-apps.md)直达、退出、换号、撤权、跨患者访问和跟进交班。对比授权账号与未授权账号的接口结果。
- [ ] 检查日志脱敏、备份位置、告警接收人和恢复步骤。记录一次请求 ID，确认能定位到具体服务。

## 选配服务

- [ ] AI 服务核对主机、模型标识、凭据、授权、Prompt 版本、任务上限与失败恢复。按[管理手册](ai-admin-quickstart.md)逐项启用。
- [ ] 院内 Agent 使用独立账号和明确的工具范围。验证撤权后无法继续读取原记录，值班输出只进入授权位置。
- [ ] LIS、PACS、医保和支付逐一验证集成密钥、单号绑定、重复投递与失败处理。按[厂商联调清单](integration-guide.md#厂商联调前检查)留存结果。

[安全基线](security-baseline-checklist.md) · [问题上报](../SECURITY.md) · [系统用例](validation/2026-12-26-full/cases.md)
