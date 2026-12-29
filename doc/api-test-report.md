# PostgreSQL HTTP 回归 · 2026-12-26

190 项中通过 190 项，失败 0 项。耗时单位为毫秒。

使用本地 PostgreSQL 16.16、FastAPI 和 11 个合成岗位账号。病例与处方由[测试数据脚本](../tests/api/seed_cases.py)初始化。脚本在开处方、写病历和开检验单时使用医生会话，注销后重新登录。每项检查 HTTP 状态或响应业务码，部分项目同时检查两者。返回 400、401、403、422、501 的负例需与预期一致才计为通过。

[请求体与断言](../tests/api/test_all_endpoints.py) · [逐条结果](../tests/api/test_results.json) · [12 月 29 日接口和并发复测](validation/2026-12-29-full/http.md)

## 复跑

在仓库根目录使用安装了后端依赖的 Python。创建本机空库 `hoim_api_cases`，将 `DATABASE_URL` 指向该库，配置开发环境的 `SECRET_KEY`，关闭调度器。数据库必须为空，测试会写入合成记录。

```bash
export PYTHONPATH="$PWD/fastapi_be"
export ENVIRONMENT=development SCHEDULER_ENABLED=false AUTO_CREATE_SCHEMA=false
python tests/api/seed_cases.py
python -m uvicorn app.main:app --app-dir fastapi_be --host 127.0.0.1 --port 56375
```

在另一个终端运行 `HOIM_API_BASE=http://127.0.0.1:56375 python tests/api/test_all_endpoints.py`。结果写在 `.local-preview/api-cases/`。本次将 `HOIM_API_REPORT` 指向独立证据目录，归档时移除响应摘要。

## 明细

|编号|请求|场景|前提与操作|预期|实际 HTTP|业务码|耗时|结果|
|---|---|---|---|---|---|---|---|---|
|HTTP-001|`POST /api/login`|正常登录|admin账号登录|biz=200|200|200|548|通过|
|HTTP-002|`POST /api/login`|错误密码|密码错误|biz=500|400|500|774|通过|
|HTTP-003|`POST /api/login`|不存在用户|用户名不存在|biz=500|400|500|34|通过|
|HTTP-004|`POST /api/login`|缺少密码字段|缺少必填字段|http=422|422|—|17|通过|
|HTTP-005|`POST /api/register`|正常注册|新患者注册|biz=200|200|200|672|通过|
|HTTP-006|`POST /api/register`|重复证件号|同一证件已注册|biz=500|400|500|19|通过|
|HTTP-007|`POST /api/register`|无效手机号|手机号格式不对|http=422|422|—|19|通过|
|HTTP-008|`POST /api/userInfo`|获取用户信息|已登录用户|biz=200|200|200|78|通过|
|HTTP-009|`POST /api/userInfo`|无效token|accesstoken无效|http=401|401|—|13|通过|
|HTTP-010|`POST /api/logout`|登出|退出登录|biz=200|200|200|95|通过|
|HTTP-011|`GET /api/publicKey`|获取公钥|RSA公钥|biz=200|200|200|17|通过|
|HTTP-012|`GET /api/user/getList`|用户列表-默认|管理员查看所有用户|biz=200|200|200|51|通过|
|HTTP-013|`GET /api/user/getList`|用户列表-按角色|按角色过滤|biz=200|200|200|32|通过|
|HTTP-014|`GET /api/user/getList`|用户列表-关键字|按关键字搜索|biz=200|200|200|29|通过|
|HTTP-015|`POST /api/user/updateRole`|修改用户角色|将合成用户 9 的角色改为 patient|biz=200|200|200|37|通过|
|HTTP-016|`POST /api/user/updateRole`|修改角色-不存在|不存在的user_id|biz=500|400|500|28|通过|
|HTTP-017|`POST /api/user/resetPassword`|重置密码|重置合成用户 9 的密码|biz=200|200|200|687|通过|
|HTTP-018|`POST /api/user/resetPassword`|重置密码-不存在|不存在的user_id|biz=500|400|500|37|通过|
|HTTP-019|`GET /api/patientManagement/getList`|患者列表-默认|默认查询|biz=200|200|200|110|通过|
|HTTP-020|`GET /api/patientManagement/getList`|患者列表-分页|page=1&page_size=10|biz=200|200|200|20|通过|
|HTTP-021|`GET /api/patientManagement/getList`|患者列表-关键字|按姓名模糊搜索|biz=200|200|200|26|通过|
|HTTP-022|`POST /api/patientManagement/update`|更新患者|更新已存在患者|biz=200|200|200|38|通过|
|HTTP-023|`POST /api/patientManagement/update`|更新患者-不存在|patient_id不存在|biz=500|400|500|34|通过|
|HTTP-024|`POST /api/patientManagement/update`|更新患者-缺字段|缺少必填字段|http=422|422|—|30|通过|
|HTTP-025|`GET /api/healthRecord/getProfile`|健康档案|admin访问返回500（需患者登录）|biz=500|400|500|27|通过|
|HTTP-026|`GET /api/healthRecord/getVisits`|就诊记录|按patient_id查询|biz=200|200|200|15|通过|
|HTTP-027|`GET /api/prepaid/getBalance`|查余额|按身份证号查询|biz=200|200|200|26|通过|
|HTTP-028|`POST /api/prepaid/recharge`|充值500|正常充值|biz=200|200|200|57|通过|
|HTTP-029|`POST /api/prepaid/recharge`|充值负数|负数金额应失败|biz=500|400|500|20|通过|
|HTTP-030|`POST /api/prepaid/deduct`|扣费|正常扣费|biz=200|200|200|71|通过|
|HTTP-031|`GET /api/appointmentManagement/getList`|预约列表(管理)|管理员查看|biz=200|200|200|44|通过|
|HTTP-032|`GET /api/appointmentManagement/appointmentList`|我的预约|默认查询|biz=200|200|200|51|通过|
|HTTP-033|`POST /api/appointmentManagement/create`|创建预约|admin非患者返回500|biz=500|400|500|19|通过|
|HTTP-034|`POST /api/appointmentManagement/create`|创建预约-缺字段|缺少必填字段|http=422|422|—|18|通过|
|HTTP-035|`POST /api/appointmentManagement/cancel`|取消预约-不存在|记录不存在|http=400, biz=500|400|500|26|通过|
|HTTP-036|`GET /api/registrationManagement/getList`|挂号列表|默认查询|biz=200|200|200|15|通过|
|HTTP-037|`GET /api/registrationManagement/registrationList`|我的挂号|患者查看|biz=200|200|200|15|通过|
|HTTP-038|`POST /api/registrationManagement/create`|创建挂号|admin非患者返回500|biz=500|400|500|16|通过|
|HTTP-039|`POST /api/registrationManagement/cancel`|取消挂号-不存在|uuid不存在|http=400, biz=500|400|500|23|通过|
|HTTP-040|`POST /api/windowRegistration/create`|窗口挂号|前台代挂号|biz=200|200|200|260|通过|
|HTTP-041|`GET /api/doctorManagement/getList`|医生列表|默认查询|biz=200|200|200|26|通过|
|HTTP-042|`GET /api/doctorManagement/getList`|医生列表-按科室|按科室过滤|biz=200|200|200|28|通过|
|HTTP-043|`POST /api/doctorManagement/register`|新增医生|管理员新增|biz=200|200|200|429|通过|
|HTTP-044|`POST /api/doctorManagement/update`|更新医生|修改医生信息|biz=200|200|200|46|通过|
|HTTP-045|`POST /api/doctorManagement/delete`|删除医生-不存在|doctor_id不存在|biz=500|400|500|39|通过|
|HTTP-046|`GET /api/doctorScheduleManagement/getList`|医生排班|按医生查询|biz=200|200|200|40|通过|
|HTTP-047|`POST /api/doctorScheduleManagement/register`|新增排班|创建排班|biz=200|200|200|36|通过|
|HTTP-048|`GET /api/departmentManagement/getList`|科室列表|默认查询|biz=200|200|200|37|通过|
|HTTP-049|`POST /api/departmentManagement/create`|新增科室|创建测试科室|biz=200|200|200|34|通过|
|HTTP-050|`POST /api/departmentManagement/update`|更新科室|更新已有科室|biz=200|200|200|31|通过|
|HTTP-051|`POST /api/departmentManagement/delete`|删除科室-不存在|department_id不存在|biz=500|400|500|15|通过|
|HTTP-052|`GET /api/notice/getList`|公告列表|默认查询|biz=200|200|200|50|通过|
|HTTP-053|`POST /api/notice/create`|新增公告|管理员发公告|biz=200|200|200|26|通过|
|HTTP-054|`POST /api/notice/delete`|删除公告-不存在|notice_id不存在|biz=500|400|500|25|通过|
|HTTP-055|`GET /api/pharmaceuticalManagement/getList`|药品列表|默认查询|biz=200|200|200|26|通过|
|HTTP-056|`GET /api/pharmaceuticalManagement/getList`|药品-按名称|按名称搜索|biz=200|200|200|16|通过|
|HTTP-057|`POST /api/pharmaceuticalManagement/create`|新增药品|正常新增|biz=200|200|200|41|通过|
|HTTP-058|`POST /api/pharmaceuticalManagement/create`|新增药品-负库存|负数校验|http=422|422|—|20|通过|
|HTTP-059|`POST /api/pharmaceuticalManagement/update`|更新药品|修改库存|biz=200|200|200|30|通过|
|HTTP-060|`POST /api/pharmaceuticalManagement/stock_query`|查库存|按id查询|biz=200|200|200|18|通过|
|HTTP-061|`GET /api/pharmaceuticalManagement/lowStock`|低库存|默认阈值|biz=200|200|200|22|通过|
|HTTP-062|`GET /api/pharmaceuticalManagement/nearExpiry`|近效期|默认30天|biz=200|200|200|15|通过|
|HTTP-063|`POST /api/pharmaceuticalManagement/delete`|删除药品-不存在|pharmaceutical_id不存在|biz=500|400|500|18|通过|
|HTTP-064|`GET /api/prescriptionManagement/getList`|处方列表|默认查询|biz=200|200|200|41|通过|
|HTTP-065|`POST /api/prescriptionManagement/create`|创建处方|医生开处方|biz=200|200|200|75|通过|
|HTTP-066|`POST /api/prescriptionManagement/cancel`|取消处方-不存在|prescription_id不存在|biz=500|400|500|24|通过|
|HTTP-067|`GET /api/medicalRecord/getList`|病历列表|默认查询|biz=200|200|200|27|通过|
|HTTP-068|`POST /api/medicalRecord/create`|创建病历|医生写病历|biz=200|200|200|37|通过|
|HTTP-069|`POST /api/medicalRecord/update`|更新病历|修改病历内容|biz=200|200|200|48|通过|
|HTTP-070|`POST /api/medicalRecord/detail`|病历详情|查看已存在病历|biz=200|200|200|25|通过|
|HTTP-071|`POST /api/medicalRecord/detail`|病历详情-不存在|medical_record_id不存在|biz=500|400|500|21|通过|
|HTTP-072|`GET /api/labOrder/getList`|检验申请列表|默认查询|biz=200|200|200|18|通过|
|HTTP-073|`POST /api/labOrder/create`|创建检验申请|医生开检查单|biz=200|200|200|113|通过|
|HTTP-074|`GET /api/labResult/getPending`|待录入结果|默认查询|biz=200|200|200|194|通过|
|HTTP-075|`GET /api/labResult/getList`|结果列表|默认查询|biz=200|200|200|60|通过|
|HTTP-076|`GET /api/lab/sampleTracking`|样本追踪|lab_order_id不存在|biz=500|400|500|20|通过|
|HTTP-077|`GET /api/attendance/getList`|考勤列表|默认查询|biz=200|200|200|21|通过|
|HTTP-078|`POST /api/attendance/checkIn`|签到|admin非医生返回500|biz=500|400|500|24|通过|
|HTTP-079|`POST /api/attendance/checkOut`|签退|admin非医生返回500|biz=500|400|500|28|通过|
|HTTP-080|`GET /api/slotPool/getList`|号源池|默认查询|biz=200|200|200|51|通过|
|HTTP-081|`POST /api/slotPool/adjust`|号源调整-空参数|空参数返回500|biz=500|400|500|17|通过|
|HTTP-082|`GET /api/pharmacy/dispenseList`|待发药列表|默认查询|biz=200|200|200|73|通过|
|HTTP-083|`GET /api/pharmacy/reviewList`|处方点评列表|默认查询|biz=200|200|200|33|通过|
|HTTP-084|`POST /api/pharmacy/audit`|审核处方-不存在|prescription_id不存在|biz=500|400|500|32|通过|
|HTTP-085|`POST /api/pharmacy/dispense`|发药-不存在|prescription_id不存在|biz=500|400|500|42|通过|
|HTTP-086|`POST /api/pharmacy/stockCheck`|库存盘点|正常盘点|biz=200|200|200|60|通过|
|HTTP-087|`POST /api/pharmacy/review`|处方点评|对处方评分|biz=200|200|200|39|通过|
|HTTP-088|`GET /api/chargeManagement/getList`|收费列表|默认查询|biz=200|200|200|42|通过|
|HTTP-089|`POST /api/chargeManagement/charge`|缴费-不存在|记录不存在|http=400, biz=500|400|500|23|通过|
|HTTP-090|`POST /api/chargeManagement/refund`|退费-不存在|charge_id不存在|biz=500|400|500|38|通过|
|HTTP-091|`GET /api/invoice/getList`|发票列表|默认查询|biz=200|200|200|60|通过|
|HTTP-092|`POST /api/invoice/create`|创建发票-缺字段|缺少必填字段|http=422|422|—|34|通过|
|HTTP-093|`POST /api/dailySettlement/report`|日结|按日期结算|biz=200|200|200|69|通过|
|HTTP-094|`GET /api/payment/getList`|支付记录|默认查询|biz=200|200|200|55|通过|
|HTTP-095|`POST /api/payment/create`|创建支付-不存在|charge_id不存在|biz=500|400|500|31|通过|
|HTTP-096|`GET /api/payment/query/test_pay_xxx`|查询支付-不存在|payment_no不存在|biz=500|400|500|19|通过|
|HTTP-097|`GET /api/queue/getList`|排队列表|默认查询|biz=200|200|200|18|通过|
|HTTP-098|`POST /api/queue/callNext`|叫号-空队列|doctor_id不存在|biz=500|400|500|21|通过|
|HTTP-099|`POST /api/queue/emergency`|标记急诊-不存在|queue_id不存在|biz=500|400|500|22|通过|
|HTTP-100|`GET /api/patrol/getList`|巡视记录|默认查询|biz=200|200|200|21|通过|
|HTTP-101|`GET /api/checkIn/getAppointments`|可签到预约|证件与预留手机尾号一致|biz=200|200|200|20|通过|
|HTTP-102|`GET /api/checkIn/getAppointments`|签到缺少手机尾号|单独证件不能读取预约|http=400, biz=500|400|500|12|通过|
|HTTP-103|`POST /api/checkIn/checkIn`|签到-不存在|appointment_uuid不存在|biz=500|400|500|15|通过|
|HTTP-104|`GET /api/breach/getList`|违约记录|默认查询|biz=200|200|200|25|通过|
|HTTP-105|`GET /api/breach/checkSuspend`|暂停状态|按patient_id查询|biz=200|200|200|21|通过|
|HTTP-106|`GET /api/vitalSign/getList`|体征列表|按patient_id查询|biz=200|200|200|26|通过|
|HTTP-107|`POST /api/vitalSign/create`|录入体征|护士录入|biz=200|200|200|26|通过|
|HTTP-108|`POST /api/vitalSign/create`|录入体征-异常温度|温度超出范围|http=422|422|—|35|通过|
|HTTP-109|`GET /api/followUp/getList`|随访列表|默认查询|biz=200|200|200|38|通过|
|HTTP-110|`POST /api/followUp/createPlan`|创建随访|医生创建随访|biz=200|200|200|23|通过|
|HTTP-111|`POST /api/followUp/record`|随访记录-不存在|follow_up_id不存在|biz=500|400|500|20|通过|
|HTTP-112|`POST /api/followUpAppointment/create`|随访预约|创建预约|biz=200|200|200|27|通过|
|HTTP-113|`POST /api/report/outpatientVolume`|门诊量|按日统计|biz=200|200|200|36|通过|
|HTTP-114|`POST /api/report/finance`|财务报表|按日统计|biz=200|200|200|39|通过|
|HTTP-115|`POST /api/report/pharmaceutical`|药品报表|按日统计|biz=200|200|200|23|通过|
|HTTP-116|`POST /api/report/doctorWorkload`|医生工作量|按日统计|biz=200|200|200|27|通过|
|HTTP-117|`POST /api/log/getList`|操作日志|查询日志列表|biz=200|200|200|47|通过|
|HTTP-118|`POST /api/dict/getList`|字典列表|按类型查询|biz=200|200|200|35|通过|
|HTTP-119|`POST /api/dict/create`|新增字典|创建字典项|biz=200|200|200|717|通过|
|HTTP-120|`POST /api/dict/delete`|删除字典-不存在|dict_id不存在|biz=500|400|500|28|通过|
|HTTP-121|`GET /api/config/getList`|配置列表|默认查询|biz=200|200|200|51|通过|
|HTTP-122|`POST /api/config/update`|更新配置|配置表为空返回500|biz=500|400|500|30|通过|
|HTTP-123|`GET /api/message/getList`|消息列表|查询消息|biz=200|200|200|35|通过|
|HTTP-124|`POST /api/message/send`|发送消息|给用户发站内信|biz=200|200|200|23|通过|
|HTTP-125|`POST /api/message/read`|标记已读-不存在|未找到消息也返回幂等成功|biz=200|200|200|19|通过|
|HTTP-126|`GET /api/triage/keywords`|导诊关键词|获取关键词列表|biz=200|200|200|29|通过|
|HTTP-127|`POST /api/triage/suggest`|智能导诊|症状推荐科室|biz=200|200|200|17|通过|
|HTTP-128|`POST /api/triage/suggest`|智能导诊-空症状|空字符串应失败|biz=500|400|500|14|通过|
|HTTP-129|`GET /api/backup/getList`|备份列表|默认查询|biz=200|200|200|21|通过|
|HTTP-130|`POST /api/backup/create`|创建备份|PostgreSQL 拒绝 SQLite 备份|http=501, biz=501|501|501|15|通过|
|HTTP-131|`POST /api/backup/delete`|删除备份-不存在|filename不存在|biz=500|400|500|19|通过|
|HTTP-132|`POST /api/backup/restore`|还原-不支持|PostgreSQL 拒绝 SQLite 文件恢复|http=501, biz=501|501|501|18|通过|
|HTTP-133|`GET /api/triageDesk/getList`|分诊台列表|默认查询|biz=200|200|200|54|通过|
|HTTP-134|`POST /api/triageDesk/create`|创建分诊|护士分诊|biz=200|200|200|32|通过|
|HTTP-135|`GET /api/consumable/getList`|耗材列表|默认查询|biz=200|200|200|42|通过|
|HTTP-136|`POST /api/consumable/create`|新增耗材|正常新增|biz=200|200|200|57|通过|
|HTTP-137|`POST /api/consumable/delete`|删除耗材-不存在|consumable_id不存在|biz=500|400|500|26|通过|
|HTTP-138|`GET /api/purchase/getList`|采购单列表|默认查询|biz=200|200|200|31|通过|
|HTTP-139|`POST /api/purchase/create`|创建采购单|正常新增|biz=200|200|200|32|通过|
|HTTP-140|`POST /api/purchase/approve`|审批-不存在|purchase_id不存在|http=400, biz=500|400|500|22|通过|
|HTTP-141|`POST /api/purchase/approve`|审批-非法编号|错误类型不会提交 SQL|http=422|422|—|21|通过|
|HTTP-142|`GET /api/adverseReaction/getList`|ADR列表|默认查询|biz=200|200|200|30|通过|
|HTTP-143|`POST /api/adverseReaction/create`|上报ADR|新增不良反应|biz=200|200|200|26|通过|
|HTTP-144|`GET /api/adverseEvent/getList`|不良事件列表|默认查询|biz=200|200|200|42|通过|
|HTTP-145|`POST /api/adverseEvent/create`|上报不良事件|新增事件|biz=200|200|200|39|通过|
|HTTP-146|`GET /api/referral/getList`|转诊列表|默认查询|biz=200|200|200|92|通过|
|HTTP-147|`POST /api/referral/create`|发起转诊|门诊转诊|biz=200|200|200|29|通过|
|HTTP-148|`GET /api/mdt/getList`|MDT列表|默认查询|biz=200|200|200|56|通过|
|HTTP-149|`POST /api/mdt/create`|创建MDT|多学科会诊|biz=200|200|200|32|通过|
|HTTP-150|`GET /api/clinicalPathway/getList`|临床路径列表|默认查询|biz=200|200|200|64|通过|
|HTTP-151|`POST /api/clinicalPathway/create`|新增临床路径|正常新增|biz=200|200|200|26|通过|
|HTTP-152|`GET /api/ward/getList`|病区列表|默认查询|biz=200|200|200|55|通过|
|HTTP-153|`POST /api/ward/create`|新增病区|正常新增|biz=200|200|200|39|通过|
|HTTP-154|`GET /api/bed/getList`|床位列表|默认查询|biz=200|200|200|29|通过|
|HTTP-155|`POST /api/bed/create`|新增床位|正常新增|biz=200|200|200|23|通过|
|HTTP-156|`GET /api/admission/getList`|入院记录|默认查询|biz=200|200|200|79|通过|
|HTTP-157|`GET /api/admission/getInpatientList`|在院患者|默认查询|biz=200|200|200|38|通过|
|HTTP-158|`GET /api/admission/getAvailableBeds`|可用床位|按病区查询|biz=200|200|200|40|通过|
|HTTP-159|`GET /api/admission/detail`|入院详情-存在|查看已有入院|biz=200|200|200|89|通过|
|HTTP-160|`GET /api/admission/detail`|入院详情-不存在|admission_id不存在|biz=500|400|500|54|通过|
|HTTP-161|`GET /api/inpatientOrder/getList`|住院医嘱列表|默认查询|biz=200|200|200|139|通过|
|HTTP-162|`POST /api/inpatientOrder/audit`|审核医嘱-不存在|order_id不存在|biz=500|400|500|63|通过|
|HTTP-163|`GET /api/inpatientOrder/getExecutionList`|医嘱执行列表|默认查询|biz=200|200|200|89|通过|
|HTTP-164|`GET /api/nursingRecord/getList`|护理记录|默认查询|biz=200|200|200|448|通过|
|HTTP-165|`GET /api/temperatureRecord/getList`|体温记录|默认查询|biz=200|200|200|45|通过|
|HTTP-166|`GET /api/inpatientCharge/getList`|住院费用列表|默认查询|biz=200|200|200|123|通过|
|HTTP-167|`GET /api/inpatientCharge/getDailyBill`|每日清单|查看已有入院|biz=200|200|200|60|通过|
|HTTP-168|`GET /api/inpatientCharge/getSummary`|费用汇总|查看已有入院|biz=200|200|200|61|通过|
|HTTP-169|`GET /api/discharge/getDischargedList`|出院列表|默认查询|biz=200|200|200|65|通过|
|HTTP-170|`POST /api/discharge/doDischarge`|办理出院-不存在|admission_id不存在|biz=500|400|500|44|通过|
|HTTP-171|`GET /api/discharge/getSummary`|出院摘要-不存在|admission_id不存在|biz=500|400|500|33|通过|
|HTTP-172|`GET /api/emrTemplate/getList`|病历模板|默认查询|biz=200|200|200|70|通过|
|HTTP-173|`GET /api/structuredMedicalRecord/getList`|结构化病历|默认查询|biz=200|200|200|23|通过|
|HTTP-174|`GET /api/progressNote/getList`|病程记录|按admission_id查询|biz=200|200|200|25|通过|
|HTTP-175|`GET /api/wardRound/getList`|查房记录|按admission_id查询|biz=200|200|200|44|通过|
|HTTP-176|`GET /api/medicalRecordQuality/getList`|质控列表|默认查询|biz=200|200|200|44|通过|
|HTTP-177|`GET /api/medicalRecordQuality/summary`|质控统计|默认查询|biz=200|200|200|52|通过|
|HTTP-178|`GET /api/surgeryApplication/getList`|手术申请列表|默认查询|biz=200|200|200|103|通过|
|HTTP-179|`GET /api/surgerySchedule/getList`|手术排程|默认查询|biz=200|200|200|23|通过|
|HTTP-180|`GET /api/anesthesiaRecord/getList`|麻醉记录|默认查询|biz=200|200|200|30|通过|
|HTTP-181|`GET /api/examPackage/getList`|体检套餐|默认查询|biz=200|200|200|61|通过|
|HTTP-182|`GET /api/examItem/getList`|体检项目|默认查询|biz=200|200|200|23|通过|
|HTTP-183|`GET /api/examAppointment/getList`|体检预约|默认查询|biz=200|200|200|19|通过|
|HTTP-184|`GET /api/examRecord/getList`|体检记录|默认查询|biz=200|200|200|21|通过|
|HTTP-185|`GET /api/examResult/getList`|体检结果|按record_id查询|biz=200|200|200|20|通过|
|HTTP-186|`GET /api/examReport/getDetail`|体检报告-不存在|record_id不存在|biz=500|400|500|30|通过|
|HTTP-187|`POST /api/digitalSignature/sign`|数字签名|对内容签名|biz=200|200|200|29|通过|
|HTTP-188|`POST /api/digitalSignature/verify`|验签-缺字段|未提供签名编号|http=400, biz=400|400|400|40|通过|
|HTTP-189|`POST /api/notice/create`|未授权-发公告|无token发公告|http=401|401|—|12|通过|
|HTTP-190|`POST /api/login`|无token访问登录|登录不需要token|biz=200|200|200|865|通过|
