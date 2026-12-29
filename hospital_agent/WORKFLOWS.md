# HIS 工作流速查

[接入手册](HIS.md) · [工具目录 CSV](OPERATIONS.csv) · [权限管理](../doc/permission-management.md) · [流程定义](hoim_agent/workflows.py)

共 48 条流程、277 步。将流程标识传给 `his_guide`，查看本次登录账号的可用操作和交接安排。调用 `his_call` 时传入流程标识、步骤号和操作。条件列为空的步骤按顺序核对，条件列有值时先判断是否适用。

| 流程 | 标识 | 步骤数 |
| --- | --- | ---: |
| [预约挂号](#appointment) | `appointment` | 4 |
| [取消预约](#cancel_appointment) | `cancel_appointment` | 3 |
| [窗口接待](#registration) | `registration` | 5 |
| [门诊叫号](#queue) | `queue` | 4 |
| [门诊接诊与病历签署](#outpatient) | `outpatient` | 6 |
| [门诊处方](#prescription) | `prescription` | 5 |
| [药房审方与发药](#dispensing) | `dispensing` | 6 |
| [窗口收费与开票](#charge) | `charge` | 5 |
| [线上缴费](#payment) | `payment` | 3 |
| [收费退款](#refund) | `refund` | 4 |
| [检验开单与报告审核](#lab) | `lab` | 8 |
| [危急值通知与处理](#critical) | `critical` | 5 |
| [影像申请与阅片](#imaging) | `imaging` | 4 |
| [影像报告与复核](#imaging_report) | `imaging_report` | 5 |
| [办理入院](#admission) | `admission` | 5 |
| [病区查房](#ward_round) | `ward_round` | 5 |
| [住院医嘱开立与执行](#inpatient_order) | `inpatient_order` | 6 |
| [床旁给药核验](#emar) | `emar` | 4 |
| [护理评估与记录](#nursing) | `nursing` | 8 |
| [护理交接班](#shift_handover) | `shift_handover` | 6 |
| [工作站事项交接](#station_handoff) | `station_handoff` | 6 |
| [办理出院](#discharge) | `discharge` | 5 |
| [随访计划与回访](#follow_up) | `follow_up` | 4 |
| [手术申请与排程](#surgery) | `surgery` | 8 |
| [急诊分诊与绿色通道](#emergency) | `emergency` | 7 |
| [药品采购与入库](#procurement) | `procurement` | 7 |
| [患者 AI 辅助与人工复核](#clinical_ai) | `clinical_ai` | 7 |
| [职工账号管理](#staff_account) | `staff_account` | 5 |
| [角色与用户授权](#permissions) | `permissions` | 5 |
| [运营指标核对](#operations) | `operations` | 4 |
| [收费日结核对](#reconciliation) | `reconciliation` | 4 |
| [接口投递与对账](#integration) | `integration` | 4 |
| [AI 提示词版本管理](#ai_prompt) | `ai_prompt` | 6 |
| [设备建档与资产盘点](#asset_inventory) | `asset_inventory` | 4 |
| [设备维修与验收](#equipment_service) | `equipment_service` | 9 |
| [高值耗材追溯](#consumable_trace) | `consumable_trace` | 4 |
| [病案借阅与归还](#archive_loan) | `archive_loan` | 5 |
| [不良事件根因分析与整改](#quality_rca) | `quality_rca` | 5 |
| [医疗质量指标上报](#hqms) | `hqms` | 6 |
| [停诊与加号审批](#schedule_change) | `schedule_change` | 7 |
| [AI 教学练习与反馈](#ai_training) | `ai_training` | 9 |
| [AI 运维材料分析](#ai_operations) | `ai_operations` | 7 |
| [AI 住院收费核对](#ai_charge) | `ai_charge` | 9 |
| [AI 库存补货方案比较](#ai_inventory) | `ai_inventory` | 10 |
| [AI 排班与号源方案](#ai_roster) | `ai_roster` | 10 |
| [AI 知识版本审核](#ai_knowledge) | `ai_knowledge` | 6 |
| [AI 影像资料与辅助分析](#ai_image) | `ai_image` | 8 |
| [AI 患者临时授权](#ai_grants) | `ai_grants` | 5 |

## appointment

**预约挂号**　为本人或已绑定的家庭成员选择号源，取得预约编号。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查已有预约<br>`GET /api/appointmentManagement/getList` | 患者选定就诊人 |  | 按 patient_id 核对未就诊记录，已有相同预约则停下 |  |
| 2 | 查可预约排班<br>`GET /api/appointmentManagement/appointmentList` | 患者指定日期和科室 |  | 核对日期、时段和 stock，保留该行 id、doctor_id、department_id 和 specialist |  |
| 3 | 提交预约<br>`POST /api/appointmentManagement/create` | 患者确认就诊人和排班，沿用同一排班行的编号、日期、时段和号别 |  | 余号不足时回到排班列表重选 | 需要 |
| 4 | 核实预约结果<br>`GET /api/appointmentManagement/getList` | 沿用就诊人和排班信息 |  | 匹配患者、医生、日期和时段，保留未就诊预约的 uuid，结果不明时先查再处理 |  |

## cancel_appointment

**取消预约**　撤销患者指定的一条未就诊预约。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 选定预约<br>`GET /api/appointmentManagement/getList` | 患者指定就诊人和时段 |  | 核对患者、医生和 uuid，已就诊或已取消则停止 |  |
| 2 | 取消指定预约<br>`POST /api/appointmentManagement/cancel` | 患者确认取消该 uuid |  | 失败时保留原预约信息并告知原因 | 需要 |
| 3 | 复查预约<br>`GET /api/appointmentManagement/getList` | 使用原 uuid 匹配 |  | 确认该条状态为已取消 |  |

## registration

**窗口接待**　区分预约确认和现场挂号，避免给同一次就诊重复挂号。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 窗口核实就诊人<br>`GET /api/windowRegistration/patient` | 挂号员已现场核验身份 |  | 未建档或身份不符时暂停 |  |
| 2 | 查到院预约<br>`GET /api/windowRegistration/appointments` | 使用已核验的就诊人 |  | 核对就诊日期、医生、uuid 和确认状态，确定办理分支 |  |
| 3 | 确认预约<br>`POST /api/windowRegistration/appointmentConfirm` | 挂号员确认本次未取消且未确认的预约 uuid | 患者持本次预约到院 | 确认成功后结束本次办理 | 需要 |
| 4 | 查询现场号源<br>`GET /api/windowRegistration/schedules` | 已排除本次有效预约 | 患者要求现场挂号 | 核对科室、医生、时段、号别和剩余号数 |  |
| 5 | 办理现场挂号<br>`POST /api/windowRegistration/create` | 患者与挂号员确认排班和就诊人 | 无本次预约且已选现场号源 | 留存 registration_uuid 和 registration_id，转收费窗口核账 | 需要 |

## queue

**门诊叫号**　从医生的候诊队列叫一位患者，确认实际叫到的挂号单。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核对接诊医生<br>`GET /api/doctorScheduleManagement/getList` | 使用接诊医生本人账号 |  | 核对姓名和排班，取 id 作为 doctor_id |  |
| 2 | 查看候诊队列<br>`GET /api/queue/getList` | 已选接诊医生 |  | 核对医生和待叫号顺序，无候诊者则停止 |  |
| 3 | 叫下一位<br>`POST /api/queue/callNext` | 接诊医生确认可以叫号 |  | 记录返回的 queue_id、queue_number 和 registration_uuid，超时先查队列 | 需要 |
| 4 | 复核叫号结果<br>`GET /api/queue/getList` | 沿用同一医生的队列 |  | 用 queue_id 核对叫号状态和患者，身份不符时暂停接诊 |  |

## outpatient

**门诊接诊与病历签署**　找到本次就诊的病历，由接诊医生核对并签署。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查本次就诊病历<br>`GET /api/medicalRecord/getList` | 接诊医生已核实患者身份和就诊时间 |  | 按 patient_id、就诊时间和可用的挂号单核对，已签署则停止 |  |
| 2 | 保存新病历草稿<br>`POST /api/medicalRecord/create` | 医生提供 patient_id、症状和诊疗记录 | 医生确认本次尚无病历 | 保存返回的 medical_record_id | 需要 |
| 3 | 读取待签病历<br>`POST /api/medicalRecord/detail` | 使用新建编号或列表 uuid 对应的 medical_record_id |  | 核对就诊人、医生、记录内容和草稿状态 | 需要 |
| 4 | 修订草稿<br>`POST /api/medicalRecord/update` | 原医生确认修改项和病历编号 | 医生要求修改本人草稿 | 重新核对修订后的完整内容 | 需要 |
| 5 | 医生签署<br>`POST /api/medicalRecord/sign` | 原医生审阅最终内容并明确确认签署该病历 |  | 签署结果不明时先重查原记录 | 需要 |
| 6 | 复查签名<br>`GET /api/medicalRecord/getList` | 使用原病历编号 |  | 核对状态为已签名 |  |

## prescription

**门诊处方**　由医生核对患者资料、处方明细和预检结果，再提交药房审核。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查看患者临床资料<br>`GET /api/clinicalProfile/{patient_id}` | 医生选定本次就诊患者 |  | 核对过敏史和资料缺项，缺失内容交医生确认 |  |
| 2 | 匹配药品目录<br>`GET /api/pharmaceuticalManagement/getList` | 医生提供拟开药品和规格 |  | 逐项核对药品标识、规格、单位和库存 |  |
| 3 | 预检处方<br>`POST /api/rxReviewRule/check` | 传入同一 patient_id 和医生填写的完整 items |  | 医生逐条核对 findings，blocked 为真时暂停，修改明细后重新预检 | 需要 |
| 4 | 医生提交处方<br>`POST /api/prescriptionManagement/create` | 预检无阻断且医生确认患者和最终明细 |  | 保存返回的 uuid，返回阻断时交医生复核 | 需要 |
| 5 | 核对处方<br>`GET /api/prescriptionManagement/getList` | 按新处方 uuid 匹配 |  | 核对患者、明细、金额和状态，保留 charge_id 供收费岗位核账，交药房审方 |  |

## dispensing

**药房审方与发药**　按处方关联审方、发药和后续核验记录。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查待办处方<br>`GET /api/pharmacy/dispenseList` | 药师已核对患者和处方号 |  | 取 uuid 作为 prescription_id，核对处方明细和状态，已发药时直接查核验记录 |  |
| 2 | 药师审方<br>`POST /api/pharmacy/audit` | 药师本人审阅并确认通过 | 处方仍待审核 | 审核未通过时暂停发药 | 需要 |
| 3 | 复核待发处方<br>`GET /api/pharmacy/dispenseList` | 使用同一 prescription_id | 处方尚未发药 | 核对已审状态 1 和处方明细，另向收费岗位核实缴费情况 |  |
| 4 | 登记发药<br>`POST /api/pharmacy/dispense` | 药师确认已审已缴费，完成实物与患者核对并确认发药 | 已审且未发药，处方费用已结清 | 核对发药结果，库存或处方状态变化时重新核查 | 需要 |
| 5 | 护士查待核验记录<br>`GET /api/pharmacy/verificationList` | 使用已发药处方和患者信息 |  | 核对关联的 verification_id 与核验状态 |  |
| 6 | 登记发药核验<br>`POST /api/pharmacy/verify` | 护士本人完成核对并确认结果 | 存在对应待核验记录 | 确认指定核验记录已处理 | 需要 |

## charge

**窗口收费与开票**　核清一笔待缴费用，按需开具发票。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 匹配待收费单<br>`GET /api/chargeManagement/getList` | 收费员核实患者和业务单据 |  | 核对关联单据、金额和未缴费状态，保留收费单 id |  |
| 2 | 登记收款<br>`POST /api/chargeManagement/charge` | 收费员确认实收金额与原单一致，收款请求的 id 使用收费单 id |  | 若响应中断，先核账，避免二次收款 | 需要 |
| 3 | 核对到账<br>`GET /api/chargeManagement/getList` | 用收费单 id 匹配列表中的原记录 |  | 确认金额一致且已缴费，状态不明交收费员处理 |  |
| 4 | 核对已有发票<br>`GET /api/invoice/getList` | 将已缴费单据的 id 与发票的 charge_id 匹配 | 患者需要发票 | 已开票时沿用原票 |  |
| 5 | 开具发票<br>`POST /api/invoice/create` | 收费员确认开票，charge_id 使用已缴费单据的 id | 患者要求开票且该单尚未开票 | 记录 invoice_no，回查发票列表核对金额 | 需要 |

## payment

**线上缴费**　创建支付单并通过原支付单号核对结果。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 确认待缴费用<br>`GET /api/chargeManagement/getList` | 已核实缴费人和目标费用单 |  | 取 id 作为 charge_id，核对待缴金额 |  |
| 2 | 申请支付单<br>`POST /api/payment/create` | 缴费人确认支付渠道 channel 和金额 amount，charge_id 使用收费单 id |  | 保留 payment_no，交缴费人完成支付 | 需要 |
| 3 | 查询支付结果<br>`GET /api/payment/query/{payment_no}` | 使用原 payment_no |  | 以服务端返回的支付状态为准，待支付时等待用户操作，结果不明转人工对账 |  |

## refund

**收费退款**　对原费用单办理退款并核实支付记录。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查原收费单<br>`GET /api/chargeManagement/getList` | 收费员已核实退款申请 |  | 取 id 作为 charge_id，核对患者、收费金额和已缴费状态 |  |
| 2 | 核对原支付<br>`GET /api/payment/getList` | 用原收费单 id 匹配支付流水中的 charge_id |  | 已退款、金额不符或存在争议时停止办理并核账 |  |
| 3 | 登记退款<br>`POST /api/chargeManagement/refund` | 收费员核实金额，charge_id 使用原收费单 id，reason 填写确认的退款原因 |  | 结果不明确时只回查原单 | 需要 |
| 4 | 核对退款状态<br>`GET /api/chargeManagement/getList` | 用原 charge_id 匹配收费列表中的 id |  | 确认原单已退费，另由收费员核对实际资金退回情况 |  |

## lab

**检验开单与报告审核**　用申请单号交接标本，按检验结果编号完成独立复核。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 医生查已有检验申请<br>`GET /api/labOrder/getList` | 已选患者和检验项目 |  | 核对申请时间、项目和订单状态，重名或重复时先由医生辨认 |  |
| 2 | 医生提交检验申请<br>`POST /api/labOrder/create` | 医生确认患者和检验项目 | 确认需要新开检验 | 记录 lab_order_id 并交检验科 | 需要 |
| 3 | 检验科查待检标本<br>`GET /api/labResult/getPending` | 用申请单号匹配列表 id |  | 核对患者、项目与 sample_status，拒收标本转人工处理 |  |
| 4 | 登记标本接收<br>`POST /api/lab/sampleReceive` | 检验人员现场核对标本与申请并确认接收 | 待检且 sample_status 为 0 | 复查 sample_status 为 1 | 需要 |
| 5 | 录入结果<br>`POST /api/labResult/create` | 检验人员确认已收样、尚未录入，提供实际 sample_id 和结果 |  | 检查 critical 标记，出现危急值立即转危急值流程 | 需要 |
| 6 | 定位待审报告<br>`GET /api/labResult/getList` | 按患者、项目、时间和录入人核对 |  | 唯一匹配后取 id 作为 lab_result_id，核对 audit_status 为 0 |  |
| 7 | 独立审核报告<br>`POST /api/labResult/audit` | 由另一名有审核权的检验人员核对原始结果并明确通过 |  | 记录审核结果，冲突时重读报告 | 需要 |
| 8 | 核实审核状态<br>`POST /api/labResult/detail` | 使用原 lab_result_id |  | 核对 audit_status 和 critical_status，追踪尚未处理的危急值 | 需要 |

## critical

**危急值通知与处理**　将实际通知、接收和处理分别登记到同一份检验结果。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查危急值<br>`GET /api/labResult/getCritical` | 已明确目标患者和报告 |  | 按结果 id 找到 critical_status，直接进入当前待办环节，状态 4 时结束 |  |
| 2 | 检验人员登记通知<br>`POST /api/labResult/critical/notify` | 已实际通知并核实接收对象和通知内容 | 状态 1 待通知 | 复查 critical_status 为 2 | 需要 |
| 3 | 接收医生确认<br>`POST /api/labResult/critical/acknowledge` | 开单医生本人已收到并核对通知和报告 | 状态 2 已通知 | 复查 critical_status 为 3 | 需要 |
| 4 | 医生登记处理结果<br>`POST /api/labResult/critical/handle` | 开单医生确认已实际处理并提供记录 | 状态 3 已确认 | 核对处理记录归属原报告 | 需要 |
| 5 | 复核处理进度<br>`GET /api/labResult/getCritical` | 沿用原结果 id |  | 状态 4 表示已处理，其余状态保留待办并交相应岗位 |  |

## imaging

**影像申请与阅片**　核对检查申请和影像归属后交报告医生阅片。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查既有申请<br>`GET /api/imaging/order/list` | 医生核对目标患者、项目和时间 |  | 已有申请则沿用 imaging_order_id，已取消的申请停止流转 |  |
| 2 | 医生开检查单<br>`POST /api/imaging/order/create` | 医生确认患者、项目和申请内容 | 医生确定需新开检查 | 保存 imaging_order_id 和 accession_no | 需要 |
| 3 | 登记开始检查<br>`POST /api/imaging/order/status` | 影像人员已核对患者和申请单，确认实际开始检查 | 待检查 0 需要开始检查，或退回 2 需要重新检查 | 目标状态为 1，状态冲突先重查申请 | 需要 |
| 4 | 核对影像来源<br>`GET /api/imaging/viewer/{imaging_order_id}` | 使用同一申请编号，影像已采集 |  | 核对 integration_status 和 sync_status，由阅片人确认患者和检查归属，影像缺失时暂停 |  |

## imaging_report

**影像报告与复核**　将阅片医生确认的报告提交独立审核，区分发布和退回。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查报告状态<br>`GET /api/imaging/report/list` | 按检查申请核对患者和报告 |  | 已发布则结束，待审直接交审核人，退回则查看原因 |  |
| 2 | 保存报告<br>`POST /api/imaging/report/save` | 报告医生已阅片并提供所见和结论，确认申请编号 | 需新建或修订草稿、退回报告 | 保存 report_id 并核对最终内容 | 需要 |
| 3 | 提交报告审核<br>`POST /api/imaging/report/submit` | 报告医生核实 report_id 和最终文本，明确提交 | 报告为草稿 0 或退回 3 | 确认报告进入待审状态 1 | 需要 |
| 4 | 独立复核<br>`POST /api/imaging/report/review` | 另一名审核人复核影像和报告并给出审核意见 | 报告处于待审状态 1 | 按本人决定传 2 通过或 3 退回，退回后交报告医生修订 | 需要 |
| 5 | 核对复核结果<br>`GET /api/imaging/report/list` | 沿用同一报告编号 |  | 确认发布状态或退回意见，避免反复提交 |  |

## admission

**办理入院**　核实就诊人和当前床位，办理一次入院并保留住院编号。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 定位患者档案<br>`GET /api/patientManagement/getList` | 入院人员已现场核实患者身份 |  | 唯一匹配 patient_id，同名须另核身份 |  |
| 2 | 查住院记录<br>`GET /api/admission/getList` | 匹配同一 patient_id |  | 已有本次住院记录时沿用 admission_id |  |
| 3 | 查询空床<br>`GET /api/admission/getAvailableBeds` | 确定收治科室和病区 | 需要新办入院 | 核对病区、床号和可用状态 |  |
| 4 | 登记入院<br>`POST /api/admission/create` | 经办人确认患者、科室、医生和床位 | 确认无重复住院记录且床位可用 | 保存 admission_id 和 admission_no，床位冲突时重新选床 | 需要 |
| 5 | 核对入院结果<br>`GET /api/admission/detail` | 使用 admission_id |  | 确认在院状态、患者、住院号和床位后交病区 |  |

## ward_round

**病区查房**　在同一次住院下核对病程和医嘱，登记实际查房结果。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 选择在院患者<br>`GET /api/admission/getInpatientList` | 医生明确病区和患者 |  | 核对 admission_id 与 patient_id，不能只凭床号选人 |  |
| 2 | 查最近病程<br>`GET /api/progressNote/getList` | 使用本次住院编号 |  | 核对上次记录时间和书写人 |  |
| 3 | 核对医嘱<br>`GET /api/inpatientOrder/getList` | 使用同一 admission_id |  | 区分待审核、执行中和已停止项目，交查房医生核对 |  |
| 4 | 记录查房<br>`POST /api/wardRound/create` | 医生确认本次实际查房时间、人员及内容 |  | 核对查房记录所属住院号 | 需要 |
| 5 | 补充病程<br>`POST /api/progressNote/create` | 医生提供并核实独立病程内容 | 医生确认本次还需新增病程记录 | 按住院号回查新病程 | 需要 |

## inpatient_order

**住院医嘱开立与执行**　按住院号开立、审核医嘱，执行时区分药品和非药品项目。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核实本次住院<br>`GET /api/admission/getInpatientList` | 医生已明确 admission_id |  | 核对患者身份和在院状态 |  |
| 2 | 查当前医嘱<br>`GET /api/inpatientOrder/getList` | 使用本次住院编号 |  | 核对医嘱内容、状态及重复项，已有医嘱保留 order_id |  |
| 3 | 医生开立医嘱<br>`POST /api/inpatientOrder/create` | 医生提供并确认明细、频次和时间 | 医生明确要求新增医嘱 | 保存 order_id，核对金额及 deposit_warning | 需要 |
| 4 | 医生审核医嘱<br>`POST /api/inpatientOrder/audit` | 有权审核该医嘱的医生核对患者、项目和执行计划并确认 | 医嘱状态为待审核 0 | 复查医嘱进入可执行状态 | 需要 |
| 5 | 护士查执行单<br>`GET /api/inpatientOrder/getExecutionList` | 医嘱已审核且处于可执行状态 |  | 核对最早一条待执行计划，requires_barcode 为真时转床旁给药流程 |  |
| 6 | 登记执行结果<br>`POST /api/inpatientOrder/execute` | 护士核实 order_id、最早待执行项和实际结果并确认 | requires_barcode 为假，非药品医嘱已有实际执行或跳过结果 | 按实际结果传 1 已执行或 2 已跳过，结果不明时先查执行单 | 需要 |

## emar

**床旁给药核验**　按医嘱执行单匹配护士现场扫码与给药记录。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 护士核对执行计划<br>`GET /api/inpatientOrder/getExecutionList` | 已核实患者与本次住院 |  | 确认 requires_barcode 为真，核对 execution_id、时间和待执行状态 |  |
| 2 | 床旁扫码核验<br>`POST /api/emar/verify` | 护士现场扫描患者腕带和药品条码并确认执行项 |  | 仅核验通过后保留 administration_id，扫码缺失或不匹配时停止 | 需要 |
| 3 | 登记实际给药<br>`POST /api/emar/administer` | 原核验护士确认已经实际给药并核对 administration_id | 扫码核验成功且护士已确认实际完成 | 核对给药时间，状态冲突时先查原记录 | 需要 |
| 4 | 核验给药记录<br>`GET /api/emar/list` | 沿用本次住院和给药编号 |  | 核对执行状态、执行人和时间，防止重复登记 |  |

## nursing

**护理评估与记录**　在患者本次住院下完成评估，按实际护理工作更新计划和记录。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核实护理对象<br>`GET /api/admission/getInpatientList` | 护士已核对患者和病区 |  | 保留对应的 admission_id 和 patient_id |  |
| 2 | 查护理评估<br>`GET /api/nursingAssessment/list` | 使用本次住院编号 |  | 区分已完成评估和本人可修改的草稿 |  |
| 3 | 建立评估草稿<br>`POST /api/nursingAssessment/create` | 护士已实际评估并确认各项数据 | 本次评估尚无记录 | 核对返回的评估编号和患者 | 需要 |
| 4 | 修订评估<br>`PUT /api/nursingAssessment/update` | 原护士核对评估编号和修改内容 | 本人未完成的评估需要修订 | 复查评估数据 | 需要 |
| 5 | 完成评估<br>`POST /api/nursingAssessment/complete` | 护士核实所有评估项并确认定稿 | 评估仍为草稿 | 确认评估已完成 | 需要 |
| 6 | 查护理计划<br>`GET /api/nursingPlan/list` | 使用同一次住院 |  | 核对已有计划和实际需要 |  |
| 7 | 登记护理计划<br>`POST /api/nursingPlan/create` | 护士确认计划目标和措施 | 护士明确要求新增计划 | 核对计划与本次住院关联 | 需要 |
| 8 | 填写护理记录<br>`POST /api/nursingRecord/create` | 护士提供并确认实际观察数据、护理内容和时间 | 已有实际护理或观察结果 | 按本次住院回查护理记录 | 需要 |

## shift_handover

**护理交接班**　核对当班记录和待执行项，由接班护士本人确认交接。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 确认交班范围<br>`GET /api/admission/getInpatientList` | 交班护士选定病区 |  | 逐一核对患者和本次住院编号 |  |
| 2 | 核对本班记录<br>`GET /api/nursingRecord/getList` | 按患者本次住院逐一查看 |  | 核对记录时间，区分本班记录和前班记录 |  |
| 3 | 查未完成事项<br>`GET /api/inpatientOrder/getExecutionList` | 沿用当前患者和住院编号 |  | 核实待执行时间和已跳过项目，交护士复核 |  |
| 4 | 交班护士提交交班单<br>`POST /api/shiftHandover/create` | 交班护士核实班次、交接内容和实际待办 |  | 记录 handover_id，状态应为待接班 | 需要 |
| 5 | 接班护士查交班单<br>`GET /api/shiftHandover/list` | 使用交班单号匹配对应班次 |  | 核实交班人、待办和当前状态，有疑问先当面核实 |  |
| 6 | 接班护士签收<br>`POST /api/shiftHandover/receive` | 由另一名护士实际接班并明确确认 handover_id | 交班单仍为待接班 0 | 重新核对签收人和已确认状态 | 需要 |

## station_handoff

**工作站事项交接**　按工作站、业务记录和患者跟进事项，使用最新版本执行一次当前允许的操作。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 选工作站和待办<br>`GET /api/station/board` | 明确 station 和队列 |  | 从同一行取得 record_id 与 patient_id，核对业务单据和患者 |  |
| 2 | 读取事项和历史<br>`POST /api/station/context` | 沿用 station、record_id 和 patient_id |  | 核对 tasks 和 events，新增只能选 kinds 中的类型 | 需要 |
| 3 | 创建跟进事项<br>`POST /api/station/task/create` | 经办人确认 kind、优先级、时限和备注 | 无同类待办且经办人明确要求新增 | 保存返回的 id，冲突时重读上下文 | 需要 |
| 4 | 刷新可执行动作<br>`POST /api/station/context` | 使用原工作站和记录 |  | 按 tasks 中的 id 选择事项，读取最新 version、owner 和 actions | 需要 |
| 5 | 执行一次事项操作<br>`POST /api/station/task/transition` | 经办人确认 task_id、最新 version 和 actions 中的动作，完成或取消须提供 note | 经办人明确选择了当前允许的动作 | 认领用 claim，释放用 release，完成用 finish，取消用 cancel，冲突时重读并重新确认 | 需要 |
| 6 | 核实交接<br>`POST /api/station/context` | 使用原工作站、记录和患者 |  | 核对待办归属和最新事件，已关闭事项不再出现在 tasks | 需要 |

## discharge

**办理出院**　核对住院状态、医嘱和账单，在确认出院后核查小结和随访。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核对本次住院<br>`GET /api/admission/detail` | 已明确 admission_id |  | 核对患者、床位和住院状态，已出院则直接查小结 |  |
| 2 | 核查在用医嘱<br>`GET /api/inpatientOrder/getList` | 患者仍在院 | 尚未出院 | 将待执行、待审核和在用项目交主管人员核查 |  |
| 3 | 核对住院费用<br>`GET /api/inpatientCharge/getDailyBill` | 沿用同一住院编号 | 尚未出院 | 交经办人核对 deposit_amount、total_amount 和 unsettled_amount |  |
| 4 | 办理出院结算<br>`POST /api/discharge/doDischarge` | 经办人确认出院小结、费用、停止医嘱和释放床位的影响 | 患者在院且已获明确出院确认 | 核对 total_amount、deposit_amount 与 refund_amount，结果不明时重查住院状态 | 需要 |
| 5 | 查出院小结<br>`GET /api/discharge/getSummary` | 使用同一 admission_id |  | 核对患者、出院日期和随访内容，有随访计划时先查自动生成的记录 |  |

## follow_up

**随访计划与回访**　优先使用出院时生成的计划，实际回访后登记结果。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查随访计划<br>`GET /api/followUp/getList` | 负责医生已确认患者和计划日期 |  | 核对患者、日期和内容，有同名或多条相似结果时人工辨认 |  |
| 2 | 新增随访<br>`POST /api/followUp/createPlan` | 医生确认 patient_id、计划日期和随访内容 | 无对应计划且医生明确需要新增 | 回查新计划 | 需要 |
| 3 | 确认待随访记录<br>`GET /api/followUp/getList` | 使用原患者、日期和计划内容 |  | 取唯一匹配的 id 作为 follow_up_id，已完成则停止 |  |
| 4 | 登记随访结果<br>`POST /api/followUp/record` | 负责医生本人确认已实际回访并提供结果及患者反馈 | 计划待随访且回访已完成 | 回查同一计划为已完成 | 需要 |

## surgery

**手术申请与排程**　关联住院、手术申请和排程，由不同人员申请与审批，按现场进度登记。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核对患者和住院号<br>`GET /api/admission/getInpatientList` | 医生选定 admission_id |  | 确认患者在院 |  |
| 2 | 查询已有手术申请<br>`GET /api/surgeryApplication/getList` | 核对本次住院和手术项目 |  | 已有申请沿用 application_id，已取消或已完成则暂停 |  |
| 3 | 医生提交申请<br>`POST /api/surgeryApplication/create` | 申请医生确认患者、术式和申请内容 | 需新建手术申请 | 记录 application_id | 需要 |
| 4 | 独立审批<br>`POST /api/surgeryApplication/approve` | 另一名有审批权的医生核对申请并明确批准 | 申请待审核 0 | 确认申请状态为 1 | 需要 |
| 5 | 核对排程<br>`GET /api/surgerySchedule/getList` | 确认审批通过 |  | 检查手术室、时段和既有排程，已有排程沿用 schedule_id |  |
| 6 | 登记排程<br>`POST /api/surgerySchedule/create` | 排程人员确认已批准的申请、团队、手术室和时段 | 申请已批准且尚未排程 | 保存 schedule_id，冲突时回查排程 | 需要 |
| 7 | 登记手术开始<br>`POST /api/surgerySchedule/start` | 现场人员核对 schedule_id 和患者并确认实际开始 | 排程仍为待开始 0 且手术已实际开始 | 核实排程进入进行中 | 需要 |
| 8 | 登记手术结束<br>`POST /api/surgerySchedule/complete` | 现场人员确认实际结束和完成信息 | 排程进行中且手术已实际结束 | 复查结束时间与排程状态 | 需要 |

## emergency

**急诊分诊与绿色通道**　关联分诊单、绿色通道审批和关闭时的留观费用。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查急诊分诊单<br>`GET /api/emergency/triage/list` | 急诊人员已核对到院患者和时间 |  | 沿用本次分诊单 triage_id |  |
| 2 | 登记分诊<br>`POST /api/emergency/triage/create` | 分诊人员已完成评估并确认分级和记录 | 确认本次尚无分诊单 | 核对分诊单号和患者 | 需要 |
| 3 | 查绿色通道记录<br>`GET /api/emergency/greenChannel/list` | 医务人员明确本次需办理绿色通道 | 需办理绿色通道 | 按 triage_id 核对现有记录和状态 |  |
| 4 | 申请绿色通道<br>`POST /api/emergency/greenChannel/create` | 经办人确认有效分诊单和申请原因 | 医务人员要求申请且无待审批或已批准记录 | 记录 channel_id 并核对新申请为待审批 | 需要 |
| 5 | 审批绿色通道<br>`POST /api/emergency/greenChannel/approve` | 审批人已核对申请单和原因并明确批准 | 存在待审批申请 | 核对通道状态为已批准 | 需要 |
| 6 | 核对留观费用<br>`GET /api/emergency/observation/list` | 已确定通道及分诊单号 | 准备关闭已批准的通道 | 核对尚未结算的正额留观费用 |  |
| 7 | 关闭通道<br>`POST /api/emergency/greenChannel/close` | 经办人确认实际结束及关闭时的留观费用入账 | 通道已批准且经办人明确确认关闭 | 核实已关闭状态和 settled_charges 笔数，差异交收费人员核对 | 需要 |

## procurement

**药品采购与入库**　从低库存清单追踪采购审批、实物验收和批次入账。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查看低库存药品<br>`GET /api/pharmaceuticalManagement/lowStock` | 明确采购范围 |  | 核实药品、库存和待补数量 |  |
| 2 | 核对采购在途数量<br>`GET /api/purchase/getList` | 按药品与供应商匹配 |  | 确认现有待批、已批和已入库单据 |  |
| 3 | 提交采购单<br>`POST /api/purchase/create` | 采购人员确认供应商、明细、数量和价格 | 确认仍需新增采购 | 保存 order_no | 需要 |
| 4 | 定位采购单<br>`GET /api/purchase/getList` | 使用目标 order_no |  | 核对 purchase_id、明细、金额和审批状态 |  |
| 5 | 管理员审批<br>`POST /api/purchase/approve` | 管理员已核实该采购单并确认批准 | 采购单待审批 0 | 复查状态为已审批 | 需要 |
| 6 | 登记入库<br>`POST /api/purchase/storage` | 经办人确认已实物验收，核对数量、批号、效期和库位 | 采购单已审批 1 且货物已验收 | 核对采购单已入库，结果不明时先查流水 | 需要 |
| 7 | 核查批次流水<br>`GET /api/pharmacy/batch/ledger` | 匹配药品和入库批次 | 采购单已入库 | 逐项核对入库数量和批号 |  |

## clinical_ai

**患者 AI 辅助与人工复核**　在授权的患者和就诊范围内运行一次 AI 任务，保留来源和人工反馈。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 选择可用功能<br>`GET /api/ai/features` | 使用当前岗位授权账号 |  | 确认功能可用且适用于患者，记录 feature_key 与所需输入 |  |
| 2 | 选取授权患者<br>`GET /api/ai/patients` | 使用同一 feature_key |  | 核对目标 patient_id，未返回目标时停止 |  |
| 3 | 绑定就诊记录<br>`GET /api/ai/encounters` | 传入 feature_key 和 patient_id | 任务需要关联具体就诊 | 核对门诊或住院类型、时间和 encounter_ref |  |
| 4 | 检查任务资料<br>`POST /api/ai/context` | 沿用功能、患者和已核实的就诊及来源引用 |  | 核对证据、来源和缺失项，患者或记录不符时停止 | 需要 |
| 5 | 提交一次任务<br>`POST /api/ai/runs` | 操作人核准输入和资料范围，已满足该功能的必填项 |  | 保存 run_id，提交结果不明时先查询任务历史 | 需要 |
| 6 | 读取执行状态和结果<br>`GET /api/ai/runs/{run_id}` | 使用同一个 run_id |  | 排队中限次间隔查询，失败时保留原因，成功后由专业人员对照来源复核 |  |
| 7 | 记录复核意见<br>`POST /api/ai/runs/{run_id}/feedback` | 复核人核实任务结果并提供本人意见 | 任务允许反馈且复核人要求记录 | 核对反馈回执，后续业务操作另行确认 | 需要 |

## staff_account

**职工账号管理**　按批准的岗位创建职工账号或强制退出已有账号，复核权限和审计记录。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核对账号<br>`GET /api/user/getList` | 管理员明确账号和处理事项，keyword 填账号，include_status 设为 true |  | 按完整用户名核对编号、岗位和状态，已有同名账号时停止创建 |  |
| 2 | 开通职工账号<br>`POST /api/user/create` | 由宿主私密绑定账号、初始密码和岗位，管理员确认新职工身份和岗位 | 新职工入职且已核准开户 | 保留返回的 user_id，结果不明时先查账号，避免重复提交 | 需要 |
| 3 | 强制退出<br>`POST /api/user/revokeSessions` | 管理员确认目标 user_id 及该账号所有终端将退出 | 管理员要求撤销已有职工的全部会话 | 确认撤销成功，若需持续停用则转入角色与用户授权流程 | 需要 |
| 4 | 检查账号权限<br>`GET /api/access/policies/{kind}/{key}` | kind 用 user，key 用已核对的 user_id |  | 核对生效的工作站、业务操作和数据范围，需要调整时走角色与用户授权流程 |  |
| 5 | 复核办理记录<br>`GET /api/access/audit` | 按目标 user_id 和操作时间核对 |  | 确认操作人、账号及办理事项 |  |

## permissions

**角色与用户授权**　按工作站、业务接口和 MCP 调用权限的依赖关系更新策略并核对审计记录。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查权限目录<br>`GET /api/access/catalog` | 管理员明确变更对象和业务范围 |  | 核对角色、权限标识及业务接口依赖 |  |
| 2 | 核对当前授权<br>`GET /api/access/policies/{kind}/{key}` | 角色用 role 和角色标识，用户用 user 和用户编号 |  | 记录 version、授权范围、数据范围和停用状态，核对变更前后差异 |  |
| 3 | 管理员保存策略<br>`PUT /api/access/policies/{kind}/{key}` | 管理员确认完整授权清单、数据范围和停用状态，expected_version 使用刚读取的版本 | 管理员已核准本次变更 | 遇到版本冲突先重新读取并确认差异，禁止覆盖并发变更 | 需要 |
| 4 | 复核实际权限<br>`GET /api/access/policies/{kind}/{key}` | 沿用原 kind 和 key |  | 核对版本、实际权限和数据范围与批准结果一致 |  |
| 5 | 核对授权审计<br>`GET /api/access/audit` | 匹配变更对象和时间 | 本次已保存授权变更 | 核对操作人、目标和变更内容 |  |

## operations

**运营指标核对**　从仪表盘定位关注指标，按日期核对每日汇总。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查看运营概况<br>`GET /api/dashboard/overview` | 明确关注指标和统计口径 |  | 核对当前数据覆盖范围和时间 |  |
| 2 | 查询每日趋势<br>`GET /api/analytics/operations` | 明确 date_from 与 date_to |  | 按指标日期核对趋势，单列缺失日期 |  |
| 3 | 重算指定日期<br>`POST /api/analytics/refresh` | 管理员已核实源数据并确认 metric_date | 确认某日汇总缺失或过期并要求重算 | 只更新指定日期并核对回执 | 需要 |
| 4 | 复查趋势<br>`GET /api/analytics/operations` | 沿用原日期范围 | 本次已重算 | 核对重算日期与相邻日期，缺失值保留为空 |  |

## reconciliation

**收费日结核对**　分别核对费用发生日和支付日的收入、退款与差异。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查收费日结<br>`POST /api/dailySettlement/report` | 收费员选定 date |  | 核对已收、已退、待收金额和笔数 | 需要 |
| 2 | 查支付日结<br>`POST /api/dailySettlement/byPayDate` | 使用同一 date |  | 按支付渠道核对实收、退款和净收入，区分收费时间与支付时间 | 需要 |
| 3 | 查支付明细<br>`GET /api/payment/getList` | 确定差异涉及的渠道与时段 | 两种口径存在待核实差异 | 匹配原支付单号和退款状态，跨日交易单列 |  |
| 4 | 查原收费明细<br>`GET /api/chargeManagement/getList` | 按对应费用单核对 | 需要逐笔核对费用来源 | 列出仍未匹配的单据交收费员确认 |  |

## integration

**接口投递与对账**　核对外发事件是否送达，只对确认未送达的失败事件安排重试。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查询投递概况<br>`GET /api/integration/reconciliation` | 管理员已明确对账范围 |  | 核对 pending、retry、dead 数量和最早待投递时间 |  |
| 2 | 定位失败事件<br>`GET /api/integration/outbox` | 匹配目标系统和事件状态 |  | 核实 event_id、投递次数、最后错误及目标系统回执，已送达则停止 |  |
| 3 | 安排单次重试<br>`POST /api/integration/outbox/{event_id}/retry` | 管理员已排除重复入账风险，确认目标系统未接收并核准重试 | 故障已处理且事件为 dead，未在自动重试 | 记录已进入重试队列，等待投递结果 | 需要 |
| 4 | 复查投递结果<br>`GET /api/integration/outbox` | 沿用原 event_id | 本次已安排重试或事件仍在自动重试 | 核实 delivered 和送达时间，持续失败交运维人员处理 |  |

## ai_prompt

**AI 提示词版本管理**　为指定功能保存提示词新版本，复核后单独切换并检查验证状态。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 确定目标功能<br>`GET /api/ai/admin/features` | 超级管理员确认功能范围 |  | 核对功能 key、当前版本和 revision，固定配置的功能停止通用变更 |  |
| 2 | 比较历史版本<br>`GET /api/ai/admin/prompts/{key}` | 使用目标功能 key |  | read_only 为真时停止变更，否则核对任务提示词、版本和变更说明，记录原版本以便回退 |  |
| 3 | 保存新版本<br>`POST /api/ai/admin/prompts/{key}` | 超级管理员核对内容和说明，使用当前 expected_revision 并设置 activate 为 false | 需要新增候选版本 | 保存返回的 prompt_id 和最新 revision，版本冲突先重读 | 需要 |
| 4 | 复核候选版本<br>`GET /api/ai/admin/prompts/{key}` | 限定同一功能，选定本次候选或回退版本 |  | 按 prompt_id 核对目标全文，默认版本的 prompt_id 为空 |  |
| 5 | 切换提示词<br>`POST /api/ai/admin/prompts/{key}/activate` | 超级管理员明确确认目标版本及重新验证的影响，使用最新 expected_revision | 已复核并明确要求切换 | 冲突时重读功能配置并重新确认 | 需要 |
| 6 | 复查功能配置<br>`GET /api/ai/admin/features` | 沿用原功能 key |  | 核对生效提示词与 setup_check，将待验证项交超级管理员处理 |  |

## asset_inventory

**设备建档与资产盘点**　按资产编号核对实物与台账，记录盘点差异并交资产管理员处理。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查设备台账<br>`GET /api/equipment/list` | 盘点人员提供资产编号 asset_no |  | 核对型号、存放位置、设备状态和上次盘点时间，编号冲突先核实 |  |
| 2 | 登记新资产<br>`POST /api/equipment/create` | 资产管理员核实采购凭证、资产号、名称和归属 | 确认新资产首次建档，且无同编号设备 | 保留 equipment_id 并回查台账 | 需要 |
| 3 | 登记现场盘点<br>`POST /api/equipment/inventory/check` | 经办人核实 equipment_id，按实物明确填写 normal，异常时在 note 说明差异 | 现场盘点已完成并获确认 | 保留盘点回执，差异交资产管理员复核 | 需要 |
| 4 | 核对盘点结果<br>`GET /api/equipment/list` | 匹配原设备编号 |  | 核对 last_inventory_time 和 inventory_status，1 为已盘点，2 为异常，故障另建维修单 |  |

## equipment_service

**设备维修与验收**　分开跟踪设备状态、维修工单和现场验收结果。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核实设备<br>`GET /api/equipment/list` | 按资产号定位设备 |  | 确认 equipment_id、位置和状态，报废设备交资产管理员 |  |
| 2 | 查维修单<br>`GET /api/equipment/maintenance/list` | 匹配 equipment_id |  | 按故障描述和报修时间查重，已有工单沿用 maintenance_id |  |
| 3 | 登记报修<br>`POST /api/equipment/maintenance/create` | 经办人确认设备、故障描述、维修类型和费用 | 确认此次故障尚无工单 | 回查同设备工单，结果不明时避免重复报修 | 需要 |
| 4 | 核对目标工单<br>`GET /api/equipment/maintenance/list` | 核对设备、故障和报修时间 |  | 取得唯一 maintenance_id，区分报修 0、处理中 1 和完成 2 |  |
| 5 | 登记停用维修<br>`POST /api/equipment/status` | 设备管理员确认设备实际退出使用并进入维修 | 设备仍标为在用且已实际停用维修 | 用 equipment_id 将设备状态设为 1 | 需要 |
| 6 | 记录本次维修进度<br>`POST /api/equipment/maintenance/status` | 管理员核实 maintenance_id 和现场进度，开始处理传 1，完成传 2 | 工单尚未完成且现场进度有变化 | 核对工单状态，处理中等待维修反馈 | 需要 |
| 7 | 查询验收记录<br>`GET /api/equipment/inspection/list` | 维修已实际完成 | 需要确认是否恢复使用 | 核对 equipment_id 和本次维修后的检查结果 |  |
| 8 | 登记实测结果<br>`POST /api/equipment/inspection/create` | 检查人员提供实际 result 并明确填写 pass_flag | 本次已实际检查且未登记 | 未通过则保留维修状态并交经办人跟进 | 需要 |
| 9 | 登记恢复使用<br>`POST /api/equipment/status` | 管理员复核同一设备、工单完成和验收合格记录，明确批准恢复 | 设备仍处于维修状态且已通过验收 | 用 equipment_id 设为 0 并复查台账 | 需要 |

## consumable_trace

**高值耗材追溯**　按品种、批号和序列号追踪实际流转，关联患者时核实使用对象。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核对耗材品种<br>`GET /api/consumable/getList` | 经办人提供耗材名称和单位 |  | 核实 consumable_id、供应商、单位及启用状态 |  |
| 2 | 查批次流转<br>`GET /api/equipment/trace/list` | 按 consumable_id 查询，匹配 batch_no 和可用的 serial_no |  | 核对既往动作、时间与数量，已有本次记录则结束 |  |
| 3 | 登记本次流转<br>`POST /api/equipment/trace/create` | 经办人确认实际 action、批号和正数量，患者使用时另核 patient_id | 确认发生了尚未登记的流转 | 保留追溯回执，库存变动另核库存账 | 需要 |
| 4 | 核对追溯链<br>`GET /api/equipment/trace/list` | 使用原品种和批次 |  | 核对 trace_id、序列号、动作、患者和数量，有重复或断点时交经办人复核 |  |

## archive_loan

**病案借阅与归还**　按归档编号跟踪借阅申请、审批决定和实际归还。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查病案归档状态<br>`GET /api/medicalRecordArchive/list` | 申请人已确定患者及目标病案 |  | 取得 archive_id 和 borrow_status，未归档或封存时停止，已借出时转归还 |  |
| 2 | 提交借阅申请<br>`POST /api/medicalRecordArchive/borrow` | 申请人确认 archive_id 并提供借阅事由 reason | 已归档且没有待审批或在借申请，申请人明确要求借阅 | 核对 borrow_status 为待审批 1 | 需要 |
| 3 | 审核人查看借阅申请<br>`GET /api/medicalRecordArchive/borrowRequests` | 按病案编号匹配 | 存在待审批借阅申请 | 核实申请人、事由和最新审批状态 |  |
| 4 | 登记审批决定<br>`POST /api/medicalRecordArchive/borrowApprove` | 审核人明确指定 approve，驳回时提供 reason | 仍待审批且审核人已作出决定 | 批准后借阅状态为 2，驳回为 3 并结束本次申请 | 需要 |
| 5 | 确认归还<br>`POST /api/medicalRecordArchive/return` | 借阅人本人或管理员核实原病案已实际交回 | 病案为借阅中且已交回 | 核对 status 恢复为 1、borrow_status 重置为 0 和归还时间 | 需要 |

## quality_rca

**不良事件根因分析与整改**　按不良事件跟进整改阶段，逐次记录实际进展和效果评价。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 选择不良事件<br>`GET /api/adverseEvent/getList` | 质控人员已确认事件范围 |  | 核实 event_id、事发时间、描述和处理状态 |  |
| 2 | 查看根因分析<br>`GET /api/rca/getList` | 按 event_id 查询 |  | 沿用已有 rca_id，核对责任科室、期限和 pdca_cycle |  |
| 3 | 登记整改计划<br>`POST /api/rca/create` | 质控人员已核实根因 root_cause 和整改措施 corrective_actions | 该事件尚无分析记录且已确认整改计划 | 保留 rca_id，核实起始阶段 P | 需要 |
| 4 | 推进一个阶段<br>`POST /api/rca/advance` | 责任人核实当前阶段和完成证据，只推进 P→D、D→C 或 C→A 一步，进入 A 须有 effect_evaluation | 责任人明确确认本阶段完成且当前阶段尚未到 A | 状态冲突时重查，等待下一阶段的实际结果 | 需要 |
| 5 | 复核整改进度<br>`GET /api/rca/getList` | 沿用 event_id 和 rca_id |  | 核对阶段、整改期限和效果评价，事件本身的处理状态另行核实 |  |

## hqms

**医疗质量指标上报**　按期间、科室和指标代码核对 HQMS 数据，逐项确认上报范围。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核对已有指标<br>`GET /api/hqms/getList` | 质控人员确认 period 和科室 |  | 按 indicator_code 和科室查重，区分待上报与已上报 |  |
| 2 | 登记单项指标<br>`POST /api/hqms/create` | 经办人核准指标名称、单位、分子分母或直接填报值 | 仅新增一项，且该期间和科室下尚无该项 | 保留 indicator_id，核对百分比与原值口径 | 需要 |
| 3 | 批量登记指标<br>`POST /api/hqms/batchImport` | 经办人确认 rows 中每项的期间、科室、代码和数据来源 | 选择批量导入且已排除重复项 | 核对 imported 和 errors，有错误先对照实际入库项处理，避免整批重传 | 需要 |
| 4 | 复核待上报清单<br>`GET /api/hqms/getList` | 使用同一 period |  | 逐项核对数值和单位，只保留已确认且 report_status 为 0 的编号 |  |
| 5 | 登记上报<br>`POST /api/hqms/submit` | 质控负责人确认最终 ids 清单和条数 | 负责人确认提交且无未解决的导入差异 | 核对 updated 与清单数，数量不一致时先回查 | 需要 |
| 6 | 复查上报状态<br>`GET /api/hqms/getList` | 按原期间、科室和指标编号匹配 | 本次提交过指标 | 核对目标记录的 report_status 为 1，列出未更新项 |  |

## schedule_change

**停诊与加号审批**　核实排班和受影响预约后审批申请，区分新增号源和取消预约的影响。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查排班变更申请<br>`GET /api/scheduleChange/list` | 指定申请医生、日期和变更类型 |  | 核对 request_id、排班号和申请状态，已有相同申请时沿用 |  |
| 2 | 核对可预约排班<br>`GET /api/appointmentManagement/appointmentList` | 匹配目标医生、日期和时段 | 需要定位可预约排班 | 取目标排班 id 作为 schedule_id，排班不明确时先核实 |  |
| 3 | 医生提交申请<br>`POST /api/scheduleChange/create` | 医生确认日期与原因，加号 add 指定本人排班及正数 extra_slots，停诊 stop 填 0 | 无重复申请且医生明确要求新增 | 保留 request_id，核实申请为待审批 0 | 需要 |
| 4 | 审批人核对申请<br>`GET /api/scheduleChange/list` | 使用原 request_id |  | 核对申请人、日期和类型，停诊将取消该医生当日全部待就诊预约，加号须核实目标排班 |  |
| 5 | 批准变更<br>`POST /api/scheduleChange/approve` | 另一名审批人核实影响范围并明确批准，确认停诊取消预约或加号增加号源 | 申请待审批且决定批准 | 停诊核对 affected_appointments，加号复查目标排班余量 | 需要 |
| 6 | 驳回变更<br>`POST /api/scheduleChange/reject` | 另一名审批人明确决定驳回该 request_id | 申请仍待审批且决定驳回 | 核对驳回回执，保留原变更内容供申请人查阅 | 需要 |
| 7 | 复查申请状态<br>`GET /api/scheduleChange/list` | 匹配原申请编号 |  | 核对审批人和决定，已批准为 1，已驳回为 2 |  |

## ai_training

**AI 教学练习与反馈**　从已发布课程选题，由学习者提交本人作答，再对指定答卷获取教学反馈。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查看教学任务选项<br>`GET /api/ai/clinical-training/task-descriptor` | 学习者明确练习目标 |  | 核对可选 objectives 和可读 parts |  |
| 2 | 选择已发布课程<br>`GET /api/ai/clinical-training/published-lessons` | 使用学习者本人账号 |  | 核对课程和版本，保留 review_id |  |
| 3 | 读取练习题<br>`GET /api/ai/clinical-training/published-lessons/{review_id}` | 使用已发布的 review_id |  | 核对题目及学习目标，课程已撤回时重新选课 |  |
| 4 | 提交本人答卷<br>`POST /api/ai/clinical-training/submissions` | 学习者提供并确认完整 submission 和 review_id | 学习者已完成新答卷并确认提交 | 保存 submission_id，响应不明时先查本人答卷 | 需要 |
| 5 | 核对答卷<br>`GET /api/ai/clinical-training/submissions/{submission_id}` | 沿用本人现有或刚提交的答卷编号 |  | 核对答卷、课程版本与服务端评分，确认材料可用于当前任务 |  |
| 6 | 请求练习反馈<br>`POST /api/ai/clinical-training/tasks` | 学习者选定 objective，clinical_training_submission_id 使用已核对的答卷编号 |  | 保留 run_id，提交结果不明时按答卷编号查任务 | 需要 |
| 7 | 查询教学任务<br>`GET /api/ai/clinical-training/tasks/{run_id}` | 沿用原 run_id |  | 等待状态限次间隔回查，失败或材料不可用时停止 |  |
| 8 | 查看教学反馈<br>`GET /api/ai/clinical-training/tasks/{run_id}/parts/{part_name}` | 选择 part_name 为 result | status 为 succeeded 且 parts_state 为 available | 对照原题和答卷阅读反馈，成绩沿用服务端评分 |  |
| 9 | 反馈教学结果质量<br>`POST /api/ai/clinical-training/tasks/{run_id}/feedback` | 学习者提供本人复核结论和意见 | 学习者已查看结果并要求提交评价 | 核对反馈回执 | 需要 |

## ai_operations

**AI 运维材料分析**　限定在已审核运维材料集内分析指定问题，核对分析内容与原始依据。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查看可用分析目标<br>`GET /api/ai/operations-support/task-descriptor` | 运维管理员明确问题范围 |  | 从 objectives 选择对应目标，核对可读 parts |  |
| 2 | 选已审核材料集<br>`GET /api/ai/operations-support/cases` | 明确系统组件和版本 |  | 核对材料范围和 case_id，未找到适用材料时先补齐审核 |  |
| 3 | 确认材料可用<br>`GET /api/ai/operations-support/cases/{case_id}` | 沿用所选 case_id |  | 确认状态 active、source_accessible 为真，逐份核对处理授权 |  |
| 4 | 查已有分析<br>`GET /api/ai/operations-support/tasks` | 按 case_id 查询 |  | 核对目标和状态，有相同运行中任务时沿用其 run_id |  |
| 5 | 提交运维分析<br>`POST /api/ai/operations-support/tasks` | 管理员确认 objective 及 operations_case_id，材料均获准用于本次处理 | 需要新的分析且无相同运行中任务 | 记录 run_id，提交结果不明时先查原材料集任务 | 需要 |
| 6 | 查看处理状态<br>`GET /api/ai/operations-support/tasks/{run_id}` | 使用已有或新建的 run_id |  | 排队中限次回查，失败时记录原因，材料撤回则停止读取 |  |
| 7 | 逐项核对分析依据<br>`GET /api/ai/operations-support/tasks/{run_id}/parts/{part_name}` | 读取 result，需核实时分别选择 source 和 binding | 任务成功且 parts_state 为 available | 由管理员核对组件、版本和引用，实际变更交运维人员审批 |  |

## ai_charge

**AI 住院收费核对**　锁定单次住院的账目版本，审核通过后核对收费依据和差异。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 确认收费核对范围<br>`GET /api/ai/charge-reconciliation/options` | 经办人已核实 patient_id 和 admission_id |  | 确认范围为同一次实际住院，检查 can_record 和 can_review |  |
| 2 | 查可用账目版本<br>`GET /api/ai/charge-reconciliation/cases` | 限定同一患者和住院号 |  | 选择与核对日期和范围匹配的 case_snapshot_id |  |
| 3 | 预览账目来源<br>`POST /api/ai/charge-reconciliation/cases/preview` | 经办人有记录权限，传入同一患者和住院号 | 没有可复用版本或账目已变化 | 核对收费、执行与来源明细，保留 collection_digest | 需要 |
| 4 | 保存账目版本<br>`POST /api/ai/charge-reconciliation/cases` | 经办人确认原 request 和说明，expected_collection_digest 取自本次预览的 collection_digest | 本次预览通过且经办人确认保存 | 保存 case_snapshot_id，来源冲突时重新预览 | 需要 |
| 5 | 复查账目原件<br>`GET /api/ai/charge-reconciliation/cases/{identifier}` | 用 case_snapshot_id 作为 identifier |  | 核对 scope_current 和内容，账目已变化时返回预览 |  |
| 6 | 审核账目版本<br>`POST /api/ai/charge-reconciliation/cases/{identifier}/review` | 超级管理员确认依据和决定，沿用当前 revision、content_hash、governance_hash | can_review 为真且审核人已给出决定 | 驳回则结束，版本变化时重新核对 | 需要 |
| 7 | 确认任务资格<br>`GET /api/ai/charge-reconciliation/cases/{identifier}` | 读取当前业务版本 |  | 仅 eligible 为真时继续，其他情况查看 ineligibility_reasons |  |
| 8 | 提交收费核对任务<br>`POST /api/ai/runs` | 经办人确认 charge_reconciliation、患者、住院号及 input 中的 charge_case_id 和核对问题 | 账目当前有效且已确认执行 | 保留 run_id，确保引用的 charge_case_id 等于已审 case_snapshot_id | 需要 |
| 9 | 核对差异项<br>`GET /api/ai/runs/{run_id}` | 使用本次任务编号 | 已提交本次任务 | 任务成功后逐项核对原账目，现金收退款另向收费窗口核实 |  |

## ai_inventory

**AI 库存补货方案比较**　在同一品种和期间内比较经过审核的采购候选方案。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 选择库存品种<br>`GET /api/ai/inventory-native-sources/options` | 物资人员确认品种与计量单位 |  | 核对 item_kind、item_id 和可选来源 |  |
| 2 | 查询既有场景<br>`GET /api/ai/inventory-scenarios` | 按所选品种筛选 |  | 对照日期和状态，有相符场景时保留 scenario_id |  |
| 3 | 预览库存来源<br>`POST /api/ai/inventory-scenarios/preview` | 确认品种、时区、基准时刻 as_of 及日期范围 | 需要建立新场景 | 核实库存观察、未来数量和候选采购计划，保存 collection_digest | 需要 |
| 4 | 登记候选方案与约束<br>`POST /api/ai/inventory-scenarios` | 经办人核实计量口径、来源版本、候选、预算及逐日约束，expected_collection_digest 来自预览 | 已核实候选集合且明确要求保存 | 保留 scenario_id，来源变化时重新预览 | 需要 |
| 5 | 复核库存场景<br>`GET /api/ai/inventory-scenarios/{scenario_id}` | 使用目标 scenario_id |  | 核对 source_current、约束和候选清单，来源失效时停止 |  |
| 6 | 审核库存场景<br>`POST /api/ai/inventory-scenarios/{scenario_id}/review` | 超级管理员核准审核依据及决定，提交匹配的 expected_revision 和 expected_content_hash | can_review 为真且已有审核决定 | 驳回则停止，版本变化时重读 | 需要 |
| 7 | 核实场景可执行性<br>`GET /api/ai/inventory-scenarios/{scenario_id}` | 读取同一场景当前版本 |  | eligible 为假时核对 exclusion_reasons，先处理原始数据或期间问题 |  |
| 8 | 核对分析输入<br>`POST /api/ai/operational-context` | 选 inventory_optimization，input 中指定 inventory_scenario_id 和问题 | eligible 为真 | 核对候选及约束与已审场景一致 | 需要 |
| 9 | 提交方案比较<br>`POST /api/ai/runs` | 经办人确认沿用核实的功能和 input | 分析输入无误且已确认执行 | 保留 run_id | 需要 |
| 10 | 比较候选结果<br>`GET /api/ai/runs/{run_id}` | 使用原任务编号 | 已提交比较任务 | 任务成功后核对候选、预算和供货约束，需要采购时另办审批 |  |

## ai_roster

**AI 排班与号源方案**　依据指定科室的人员和时段约束比较候选排班，供排班人员复核。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 确认排班范围<br>`GET /api/ai/roster-sources/options` | 负责人指定科室 |  | 确认 department_id、人员及可用排班资料 |  |
| 2 | 查科室排班方案<br>`GET /api/ai/roster-plans` | 沿用 department_id |  | 核对方案期间和状态，有合适方案时保留 plan_id |  |
| 3 | 预览人力和时段<br>`POST /api/ai/roster-plans/preview` | 排班人员确认人员覆盖、时段需求、日期、时区和备选安排 | 需要新建候选排班 | 核对人员清单、规划期间和 collection_digest | 需要 |
| 4 | 保存候选排班<br>`POST /api/ai/roster-plans` | 排班人员确认原 request，expected_collection_digest 沿用本次预览值 | 预览完成且排班人员确认保存 | 保留 plan_id，人员或来源变化则重新预览 | 需要 |
| 5 | 检查排班原件<br>`GET /api/ai/roster-plans/{plan_id}` | 按目标 plan_id 读取 |  | 核对 source_current、人员约束和计划日期，已过期则停止 |  |
| 6 | 审核候选排班<br>`POST /api/ai/roster-plans/{plan_id}/review` | 超级管理员提供审核决定和 review_basis_note，沿用当前版本与内容哈希 | can_review 为真且审核人已确认决定 | 核对发布或驳回状态，驳回则结束 | 需要 |
| 7 | 复核分析资格<br>`GET /api/ai/roster-plans/{plan_id}` | 重读当前方案 |  | 核对 eligible，未通过时查看 exclusion_reasons |  |
| 8 | 检查排班分析输入<br>`POST /api/ai/operational-context` | 选 roster_optimization，input 中传入 roster_plan_id 和问题 | eligible 为真 | 核对场景容量、时段和人员约束 | 需要 |
| 9 | 提交排班比较<br>`POST /api/ai/runs` | 排班人员确认分析范围和输入 | 已核实输入并确认执行 | 保留 run_id | 需要 |
| 10 | 核对排班结果<br>`GET /api/ai/runs/{run_id}` | 使用本次任务编号 | 已提交排班任务 | 任务成功后将人力冲突和候选容量交排班人员核实，实际号源另查门诊排班 |  |

## ai_knowledge

**AI 知识版本审核**　核实知识正文、版本和适用范围后，由超级管理员决定发布或停用。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 查知识版本<br>`GET /api/ai/admin/knowledge` | 超级管理员确定资料标题和来源 |  | 核对版本、科室、生效期和当前状态，同版已存在时沿用 document_id |  |
| 2 | 核对关联功能<br>`GET /api/ai/admin/features` | 已确认知识适用范围 | 需要登记新版本 | 确定需要关联的 feature_keys |  |
| 3 | 保存知识草稿<br>`POST /api/ai/admin/knowledge` | 超级管理员提供审核用全文、来源、版本、适用功能及有效期 | 确认新增版本且未重复登记 | 保存 document_id 和 content_hash，版本冲突时回查 | 需要 |
| 4 | 核实完整正文<br>`GET /api/ai/admin/knowledge/{document_id}` | 使用目标 document_id |  | 对照来源核查正文、适用科室和版本，保存已审阅的 content_hash |  |
| 5 | 登记版本决定<br>`POST /api/ai/admin/knowledge/{document_id}/review` | 超级管理员确认已审阅的 content_hash 和目标状态，发布用 published，停用用 retired | 该文档支持手工审核且已明确批准发布或停用 | 内容或来源冲突时停止，重新核对原文与版本 | 需要 |
| 6 | 复核版本状态<br>`GET /api/ai/admin/knowledge/{document_id}` | 沿用原 document_id | 本次已提交审核决定 | 核对状态、生效期和已审核内容哈希 |  |

## ai_image

**AI 影像资料与辅助分析**　将授权的单帧 DICOM 原图与患者、检查申请逐一匹配，再由阅片人员复核结果。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 核实原图登记要求<br>`GET /api/ai/image-options` | 已获影像功能访问权限 |  | 核对文件规格、像素上限和可用额度 |  |
| 2 | 选择患者的影像申请<br>`GET /api/ai/image-orders` | 经办人已核实 patient_id，涉及具体就诊时另核 encounter_ref |  | 核对申请号、部位、检查方式和 imaging_order_id，不能按日期推定就诊关联 |  |
| 3 | 查已登记原图<br>`GET /api/ai/image-assets` | 限定同一患者和影像申请 |  | 核对原图状态和拍摄时间，找到匹配原图则沿用 asset_id |  |
| 4 | 登记授权原图<br>`POST /api/ai/image-assets` | 经办人已核实患者、申请、原始单帧 DICOM 和处理授权，确认并提供授权依据 | 需要新登记且已有经授权的原图附件 | 保留 asset_id，关联不符或授权不明时停止 | 需要 |
| 5 | 复查原图信息<br>`GET /api/ai/image-assets/{asset_id}` | 使用目标 asset_id |  | 确认原图有效并属于目标患者和申请，已撤回或不可用时停止 |  |
| 6 | 核对分析资料<br>`POST /api/ai/context` | 选 imaging_detection，source_refs 指定 image_asset_id 与 imaging_order_id |  | 核对患者和申请归属，确保使用已选原图 | 需要 |
| 7 | 提交影像分析<br>`POST /api/ai/runs` | 阅片人员确认授权范围和问题，input 沿用两项原图与申请引用 | 影像与授权已核实且阅片人员确认执行 | 记录 run_id，结果不明先查历史 | 需要 |
| 8 | 核对影像分析结果<br>`GET /api/ai/runs/{run_id}` | 沿用原 run_id | 已提交影像分析 | 成功后交阅片人员对照原图复核，报告进入独立书写与审核流程 |  |

## ai_grants

**AI 患者临时授权**　按人员、患者和功能类别核对临时授权，明确生效期限或撤销对象。

| 步骤 | 操作 | 前置条件 | 分支条件 | 结果核对 | 确认 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 确认功能类别<br>`GET /api/ai/admin/features` | 超级管理员已核实申请用途和人员身份 |  | 确定目标 category、所需功能及适用角色 |  |
| 2 | 查询现有授权<br>`GET /api/ai/admin/grants` | 按 user_id、patient_id 和 category 在授权列表中匹配 |  | 核对 grant_id、到期时间与 revoked，已有适用授权时避免重复新增 |  |
| 3 | 授予临时访问<br>`POST /api/ai/admin/grants` | 超级管理员核实岗位、患者、理由和明确的 expires_at，到期时间须在未来 90 天内 | 没有适用的有效授权且本次决定为新增 | 记录返回的 grant_id，授权冲突则回查原记录 | 需要 |
| 4 | 撤销指定授权<br>`DELETE /api/ai/admin/grants/{grant_id}` | 超级管理员复核原 grant_id、人员和患者并明确决定撤销 | 本次决定为撤销且目标记录尚未撤销 | 核对撤销回执，状态不明时只查原记录 | 需要 |
| 5 | 核对授权结果<br>`GET /api/ai/admin/grants` | 按目标 grant_id 匹配 |  | 核对人员、患者、类别、期限和撤销标志，差异交超级管理员核实 |  |
