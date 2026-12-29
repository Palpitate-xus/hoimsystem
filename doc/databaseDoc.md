# HOIM 医院信息系统 · 数据库文档

[完整字段清单](schema.md)列出 271 张表的 3,661 个字段、主键、外键和可空性。新建数据库与升级均使用 `python -m app.db_migrate`，详见[安装部署](installation-guide.md)。

## 登录会话与账号权限

当前迁移头 [20261229_session_precision](../fastapi_be/alembic/versions/20261229_session_precision.py) 保留 PostgreSQL 和 SQLite 的时间精度，在 MySQL 与 MariaDB 上将 `hoimsystem_users.token_invalid_before` 调整为 `DATETIME(6)`，以区分同秒内的登录和强制退出。工作站入口沿用现有角色及个人策略，策略中的 `APP <站点名>` 记录单站授权。开户、调岗、强制退出、重置密码和删除与权限变更共用审计表。详见[统一用户管理](identity.md)。

## AI 模块初始化

[20261229_ai_gate_seed](../fastapi_be/alembic/versions/20261229_ai_gate_seed.py) 补齐收费核对、编码、库存、运维、满意度、手术和临床教学的并发控制记录。新建数据库时，建表流程同步写入这些记录。已按旧版本建库的站点执行 `python -m app.db_migrate`，升级只补空表，保留已存在的版本值。

如果教学或运维的多个查询同时返回 409，先检查数据库迁移头，再执行以下只读查询。两张表应各有一条 `gate_id=1`、`revision=1` 的记录。已经迁移到最新版本但记录异常时，检查迁移日志和数据库恢复记录。

```sql
SELECT 'training' AS module, gate_id, revision FROM hoimsystem_ai_training_write_gate
UNION ALL
SELECT 'operations', gate_id, revision FROM hoimsystem_ai_operations_write_gate;
```

## 临床工作站协作

迁移 [20261226_station_tasks](../fastapi_be/alembic/versions/20261226_station_tasks.py) 新增两张表。六站看板从原业务表实时汇总。全库共 271 个 ORM 表定义。

| 工作站 | 业务来源 | 每条看板记录的标识 |
| --- | --- | --- |
| 门诊 | MedicalRecord、Doctor | medical_record_id，限定接诊医生 |
| 住院 | Admission、InpatientOrder | admission_id，按住院与患者匹配有效医嘱 |
| 护理 | Admission、InpatientOrder、OrderExecution | admission_id，按最近待执行计划分组 |
| 影像 | ImagingOrder、ImagingReport | imaging_order_id |
| 检验 | LabOrder、LabResult、LabObservation | lab_result_id，通过申请单核对患者 |
| 药房 | Prescription、PrePha、DispenseVerification | prescription_id |

### hoimsystem_station_task

| 字段 | 用途 |
| --- | --- |
| id | 32 位事项主键 |
| station、record_id、patient_id | 岗位、原记录 ID、患者外键。多种来源共用 record_id，接口每次重新校验原记录和患者 |
| kind、priority、note | 岗位事项类型、优先级、创建备注 |
| creator、owner、owner_name | 创建人和认领人保存账号唯一标识 auth_subject，认领人名称用于展示 |
| created_at、due_at、closed_at | 创建、截止、结束时间，由服务端计算 |
| active、version | 未结束为 1，结束后为 NULL。版本从 1 起，每次变更递增 |

唯一约束 `uq_station_open_kind` 限制同站、同记录、同类型只能有一条未结束事项。结束后释放该位置，历史继续保留。两个索引分别支持按站点、按认领人查找待办和期限。

### hoimsystem_station_event

每次新建、认领、交回、完成、取消都追加事件。字段包括自增主键 id、事项外键 task_id、版本 version、操作 action、操作者唯一标识 actor、名称快照 actor_name、备注 note 和发生时间 happened_at。唯一约束 `uq_station_event_version` 防止重复记同一个版本。

状态更新以版本号为条件，同一事务写入对应事件。重复创建或版本冲突返回 409。申请、病历、医嘱、处方等原业务状态保持独立。操作历史不写入浏览器存储。

升级前备份数据库，在 `fastapi_be/` 运行 `python -m app.db_migrate`。降级到 `20261029_session_binding` 会先删事件表再删事项表，需要保留协作记录时先导出这两张表。

## 概述

本系统使用 PostgreSQL / SQLite 数据库，通过 SQLAlchemy ORM 进行数据建模。所有表名均以 `hoimsystem_` 为前缀。

## 常用业务表索引

| 序号 | 表名 | 中文名 | 状态 | 说明 |
|:----:|:-----|:------:|:----:|:----:|
| 1 | [hoimsystem_users](schema.md#hoimsystem_users) | 用户表 | ✅ | |
| 2 | [hoimsystem_patient](schema.md#hoimsystem_patient) | 病人表 | ✅ | 新增 allergy_history |
| 3 | [hoimsystem_doctor](schema.md#hoimsystem_doctor) | 医生表 | ✅ | |
| 4 | [hoimsystem_department](schema.md#hoimsystem_department) | 科室表 | ✅ | |
| 4.1 | [hoimsystem_hospital_campus](schema.md#hoimsystem_hospital_campus) | 院区表 | ✅ | 多院区主数据 |
| 5 | [hoimsystem_timeslot](schema.md#hoimsystem_timeslot) | 时段表 | ✅ | |
| 6 | [hoimsystem_notice](schema.md#hoimsystem_notice) | 通知公告表 | ✅ | |
| 7 | [hoimsystem_doctor_schedule](schema.md#hoimsystem_doctor_schedule) | 医生排班表 | ✅ | |
| 8 | [hoimsystem_registration](schema.md#hoimsystem_registration) | 挂号表 | ✅ | |
| 9 | [hoimsystem_appointment](schema.md#hoimsystem_appointment) | 预约表 | ✅ | |
| 10 | [hoimsystem_breach_record](schema.md#hoimsystem_breach_record) | 违约记录表 | ✅ | |
| 11 | [hoimsystem_charge](schema.md#hoimsystem_charge) | 收费表 | ✅ | 扩展 status |
| 12 | [hoimsystem_prescription](schema.md#hoimsystem_prescription) | 处方表 | ✅ | 新增 status、create_time |
| 13 | [hoimsystem_pre_pha](schema.md#hoimsystem_pre_pha) | 处方药品关联表 | ✅ | |
| 14 | [hoimsystem_medical_record](schema.md#hoimsystem_medical_record) | 病历表 | ✅ | 新增 registration_uuid |
| 15 | [hoimsystem_pharmaceutical](schema.md#hoimsystem_pharmaceutical) | 药品表 | ✅ | 新增 status |
| 16 | [hoimsystem_queue](schema.md#hoimsystem_queue) | 候诊队列表 | ✅ | 新增 |
| 17 | [hoimsystem_vital_sign](schema.md#hoimsystem_vital_sign) | 生命体征表 | ✅ | 新增 |
| 18 | [hoimsystem_lab_order](schema.md#hoimsystem_lab_order) | 检查申请单表 | ✅ | 新增 |
| 19 | [hoimsystem_lab_result](schema.md#hoimsystem_lab_result) | 检查结果表 | ✅ | 新增 |
| 20 | [hoimsystem_invoice](schema.md#hoimsystem_invoice) | 发票记录表 | ✅ | 新增 |
| 21 | [hoimsystem_follow_up](schema.md#hoimsystem_follow_up) | 随访计划表 | ✅ | 新增 |
| 22 | [hoimsystem_review](schema.md#hoimsystem_review) | 满意度评价表 | ✅ | 新增 |
| 23 | [hoimsystem_operation_log](schema.md#hoimsystem_operation_log) | 操作日志表 | ✅ | 新增 |
| 24 | [hoimsystem_dict](schema.md#hoimsystem_dict) | 数据字典表 | ✅ | 新增 |
| 25 | [hoimsystem_config](schema.md#hoimsystem_config) | 系统参数表 | ✅ | 新增 |
| 26 | [hoimsystem_attendance](schema.md#hoimsystem_attendance) | 考勤记录表 | ✅ | 新增 |
| 27 | [hoimsystem_patrol_record](schema.md#hoimsystem_patrol_record) | 巡视记录表 | ✅ | 新增 |
| 28 | [hoimsystem_message](schema.md#hoimsystem_message) | 消息记录表 | ✅ | 新增 |
| 29 | [hoimsystem_payment](schema.md#hoimsystem_payment) | 支付流水表 | ✅ | 新增 |
| 30 | [hoimsystem_triage_record](schema.md#hoimsystem_triage_record) | 分诊记录表 | ✅ | 新增 |
| 31 | [hoimsystem_consumable](schema.md#hoimsystem_consumable) | 耗材表 | ✅ | 新增 |
| 32 | [hoimsystem_purchase_order](schema.md#hoimsystem_purchase_order) | 采购订单表 | ✅ | 新增 |
| 33 | [hoimsystem_purchase_order_item](schema.md#hoimsystem_purchase_order_item) | 采购明细表 | ✅ | 新增 |
| 34 | [hoimsystem_adverse_reaction](schema.md#hoimsystem_adverse_reaction) | 不良反应表 | ✅ | 新增 |
| 35 | [hoimsystem_adverse_event](schema.md#hoimsystem_adverse_event) | 不良事件表 | ✅ | 新增 |
| 36 | [hoimsystem_referral](schema.md#hoimsystem_referral) | 转诊记录表 | ✅ | 新增 |
| 37 | [hoimsystem_mdt_case](schema.md#hoimsystem_mdt_case) | MDT会诊表 | ✅ | 新增 |
| 38 | [hoimsystem_clinical_pathway](schema.md#hoimsystem_clinical_pathway) | 临床路径表 | ✅ | 新增 |
| 39 | [hoimsystem_rx_review_rule](schema.md#hoimsystem_rx_review_rule) | 审方规则表 | ✅ | （5 类规则×3 级严重度） |
| 40 | [hoimsystem_insurance_catalog_mapping](schema.md#hoimsystem_insurance_catalog_mapping) | 医保目录对照表 | ✅ | （本院项目↔医保目录） |
| 41 | [hoimsystem_mdro_isolation](schema.md#hoimsystem_mdro_isolation) | MDRO 隔离表 | ✅ | （耐药菌隔离闭环） |
| 42 | [hoimsystem_hand_hygiene_observation](schema.md#hoimsystem_hand_hygiene_observation) | 手卫生观察表 | ✅ | （五时刻依从性） |
| 43 | [hoimsystem_notifiable_disease_report](schema.md#hoimsystem_notifiable_disease_report) | 传染病报告卡表 | ✅ | （网直上报状态机） |
| 44 | [hoimsystem_adverse_event_rca](schema.md#hoimsystem_adverse_event_rca) | 不良事件 RCA 表 | ✅ | （PDCA 闭环） |
| 45 | [hoimsystem_hqms_indicator](schema.md#hoimsystem_hqms_indicator) | HQMS 指标表 | ✅ | （质量指标上报） |
| 46 | [hoimsystem_cssd_instrument](schema.md#hoimsystem_cssd_instrument) | CSSD 器械包表 | ✅ | （消毒供应状态机） |
| 47 | [hoimsystem_pivas_batch](schema.md#hoimsystem_pivas_batch) | PIVAS 批次表 | ✅ | （静配双人复核） |
| 48 | [hoimsystem_icu_score](schema.md#hoimsystem_icu_score) | ICU/PACU 评分表 | ✅ | （APACHE2/SOFA/GCS/Aldrete/Steward） |
| 49 | [hoimsystem_pathway_enrollment](schema.md#hoimsystem_pathway_enrollment) | 临床路径入组表 | ✅ | （入组/变异/出径） |
| 50 | [hoimsystem_department_performance](schema.md#hoimsystem_department_performance) | 科室绩效核算表 | ✅ | （工作量×系数−成本，0草稿/1已提交/2已发放） |
| 51 | [hoimsystem_home_icd_binding](schema.md#hoimsystem_home_icd_binding) | 病案首页 ICD 编码绑定表 | ✅ | （诊断/手术编码，主诊断唯一） |

## 修改与复核

1. 修改业务模型，在 [Alembic 版本目录](../fastapi_be/alembic/versions/) 编写既有库升级路径。空库初始化和增量升级分别验证。
2. 仓库根目录运行 `python fastapi_be/scripts/export_schema_docs.py`。脚本读取建库使用的 ORM 元数据，无需查询业务库。
3. 用 `python fastapi_be/scripts/export_schema_docs.py --check` 核对生成结果。涉及状态变更时同步[业务数据字典](data-dictionary.md)和[流程图](flowcharts/README.md)。
