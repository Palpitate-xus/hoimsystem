# HOIM 医院信息系统 API 文档

> **范围说明**：本文档覆盖核心模块接口的入参/响应/错误码详解。全量 **1,100** 个路由方法及角色权限矩阵见 [api-rbac-matrix.md](api-rbac-matrix.md)（由 `fastapi_be/scripts/generate_rbac_matrix.py` 自动生成）。两文档冲突时以 RBAC 矩阵与代码为准。

[工作站看板和跟进](#工作站看板与协作) · [模型与任务](ai-guide.md) · [HIS 工作流 MCP](../hospital_agent/HIS.md) · [接口与工具对应表](../hospital_agent/OPERATIONS.csv) · [值班工具](../hospital_agent/README.md) · [外部回调](integration-guide.md)

基础路径为 `/api`。开发环境可从 [Swagger](http://127.0.0.1:8000/docs) 查看请求结构。

通用响应格式：

```json
{
  "code": 200,
  "msg": "success",
  "data": {}
}
```

- `code = 200` 表示业务成功；历史接口中的 `code = 500` 表示可预期的参数/状态错误
- `msg` 为提示信息
- `data` 为具体返回数据（可能为空或省略）

传输层不再把业务失败伪装成 HTTP 200：认证/授权/未找到/冲突分别返回 401/403/404/409，历史 `code = 500` 默认映射为 HTTP 400；未处理异常才返回 HTTP 500。客户端必须同时检查 HTTP 状态与响应体 `code`，写请求不得因超时自动重试，除非接口明确支持 `Idempotency-Key`。

---

## 一、公共模块

### 1.1 登录认证

浏览器向同源 `POST /api/login` 发送 `X-Requested-With: HOIM-Web` 和浏览器自动生成的 Origin。成功响应设置 `hoim_session` Cookie，`data.accesstoken` 返回 `web_` 开头的配套标识。后续请求携带同源 Cookie 及 `accesstoken` 请求头。`/userInfo` 请求体也传同一个标识。原生客户端不设置该登录标头，继续把返回的 JWT 用于 API 和 MCP。两种方式均受账号状态与会话撤销控制。见[单点登录](identity.md)。

| 状态 | url | method | payload | response |
|:----:|:----------:|:------:|:-------:| -------- |
| ✅ | /test | POST | `{ data?: string }` | `{ code, msg, data }` |
| ✅ | /publicKey | GET | - | `{ code, msg, data: { publicKey, mockServer } }` |
| ✅ | /login | POST | `{ username, password }` | `{ code, msg, data: { accesstoken } }` |
| ✅ | /register | POST | `{ username, password, identity, address, sex, phone, birthday }` | `{ code, msg }` |
| ✅ | /userInfo | POST | `{ accesstoken }` | `{ code, msg, data: { permissions, username, avatar, authorization } }` |
| ✅ | /logout | POST | - | `{ code, msg }` |

**字段说明：**

- `register` payload
  - `username`: 用户名
  - `password`: 密码
  - `identity`: 身份证号
  - `address`: 地址
  - `sex`: 性别（0=女，1=男）
  - `phone`: 手机号
  - `birthday`: 生日（字符串）

- `userInfo` response `data`
  - `permissions`: 权限数组，如 `["admin"]` / `["doctor"]` / `["patient"]` / `["director", "doctor"]`
  - `username`: 用户名
  - `avatar`: 头像 URL

---

### 1.2 首页驾驶舱

`GET /dashboard/overview?days=7`，需登录。`days` 支持 `7` 或 `30`，其他值返回 HTTP 422。响应禁止缓存（`Cache-Control: private, no-store`）。

| 字段 | 内容 |
| --- | --- |
| `generated_at` / `today` / `days` | 生成时间、统计日与趋势区间；日期遵循部署环境中业务记录的本地日历 |
| `scope` | 当前账号的数据范围和名称 |
| `metrics` | 关键指标，包含 `key`、`label`、`value`、`previous`、`unit` 和 `period` |
| `trend` | 连续日期与挂号、预约序列，缺少记录的日期补零 |
| `departments` | 区间内业务量最高的 5 个科室，分别列出挂号、预约及合计单数 |
| `payments` | 今日实收、今日退款、净额与当前待缴金额，使用两位小数字符串 |
| `beds` | 在用病区的实际床位数、占用、可用、预订/禁用及占用比例 |
| `todos` | 当前岗位已授权的工作队列计数 |
| `notices` | 当前角色可见且有效的公告总数和前 5 条公告 |

各项统计先核对来源接口权限，再应用记录归属。未授权的指标不返回，对应独立模块为 `null`。医生仅统计本人接诊，患者的预约、挂号可包含已绑定家属，处方和缴费只统计本人。预约、挂号分别以有效业务记录计“单”；在院患者按患者编号去重。实收与退款按 `Payment.paid_time` / `refunded_time` 统计，待缴为当前未缴费用。

---

## 二、管理员模块

### 2.1 医生管理

| 状态 | url | method | payload | response |
|:----:|:------------------------------:|:------:|:-------:|:--------:|
| ✅ | /doctorManagement/getList | GET | - | `{ code, msg, data: Doctor[] }` |
| ✅ | /doctorManagement/register | POST | `{ username, password, name, title, sex, phone, department, permission, education }` | `{ code, msg }` |
| ✅ | /doctorManagement/update | POST | `{ doctor_id, name, title, sex, phone, department, permission, education }` | `{ code, msg }` |
| ✅ | /doctorManagement/delete | POST | `{ doctor_id }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 医生 ID
  - `name`: 姓名
  - `sex`: 性别
  - `education`: 学历
  - `phone`: 手机号
  - `permission`: 权限
  - `title`: 职称

- `register` payload
  - `username`: 登录用户名
  - `password`: 密码
  - `name`: 姓名
  - `title`: 职称
  - `sex`: 性别（"男"/"女"）
  - `phone`: 手机号
  - `department`: 科室 ID
  - `permission`: 权限（"director" 或其他）
  - `education`: 学历

### 2.2 病人管理

| 状态 | url | method | payload | response |
|:----:|:-------------------------------:|:------:|:-------:|:--------:|
| ✅ | /patientManagement/getList | GET | - | `{ code, msg, data: Patient[] }` |
| ✅ | /patientManagement/update | POST | `{ patient_id, name, sex, phone, address }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 病人 ID
  - `name`: 姓名
  - `sex`: 性别（"男"/"女"）
  - `birthday`: 生日
  - `phone`: 手机号
  - `permission`: 权限
  - `address`: 地址
  - `identity`: 身份证号

### 2.3 科室管理

| 状态 | url | method | payload | response |
|:----:|:-------------------------------:|:------:|:-------:|:--------:|
| ✅ | /departmentManagement/getList | GET | `campus_id?` | `{ code, msg, data: Department[] }` |
| ✅ | /departmentManagement/create | POST | `{ name, phone, director?, location, campus_id? }` | `{ code, msg }` |
| ✅ | /departmentManagement/update | POST | `{ department_id, name, phone, director?, location, campus_id? }` | `{ code, msg }` |
| ✅ | /departmentManagement/delete | POST | `{ department_id }` | `{ code, msg }` |

### 2.3.1 院区管理

| 状态 | url | method | payload | response |
|:----:|:-------------------------------:|:------:|:-------:|:-------:|
| ✅ | /campusManagement/getList | GET | `keyword?` | `{ code, msg, data: Campus[] }` |
| ✅ | /campusManagement/create | POST | `{ code, name, address?, phone?, status?, sort_order? }` | `{ code, msg, data }` |
| ✅ | /campusManagement/update | POST | `{ campus_id, code, name, address?, phone?, status?, sort_order? }` | `{ code, msg, data }` |
| ✅ | /campusManagement/delete | POST | `{ campus_id }` | `{ code, msg }`（有所属科室时拒绝删除） |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 科室 ID
  - `name`: 科室名称
  - `phone`: 电话
  - `location`: 位置
  - `director`: 主任姓名
  - `campus_id`: 所属院区 ID
  - `campus_name`: 所属院区名称

**院区字段：** `id`、`code`、`name`、`address`、`phone`、`status`、`sort_order`、`department_count`。

- `create` payload
  - `name`: 科室名称
  - `phone`: 电话
  - `director`: 主任医生 ID
  - `location`: 位置

### 2.4 通知公告管理

| 状态 | url | method | payload | response |
|:----:|:----------------------:|:------:|:-------:|:--------:|
| ✅ | /notice/getList | GET | - | `{ code, msg, data: Notice[] }` |
| ✅ | /notice/create | POST | `{ title, content, isemergency, towho, expiredtime }` | `{ code, msg }` |
| ✅ | /notice/update | POST | `{ notice_id, title, content, isemergency, towho, expiredtime }` | `{ code, msg }` |
| ✅ | /notice/delete | POST | `{ notice_id }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `uuid`: 通知 ID
  - `title`: 标题
  - `content`: 内容
  - `isemergency`: 是否紧急（0/1）
  - `towho`: 目标人群（如 "医生,病人"）
  - `sendtime`: 发送时间
  - `expiredtime`: 过期时间
  - `readnum`: 阅读数
  - `writer`: 发布人

- `create` payload
  - `title`: 标题
  - `content`: 内容
  - `isemergency`: 是否紧急
  - `towho`: 目标人群数组（如 `["医生", "病人"]`）
  - `expiredtime`: 过期时间（字符串）

### 2.5 收费记录查询

| 状态 | url | method | payload | response |
|:----:|:------------------------:|:------:|:-------:|:--------:|
| ✅ | /chargeManagement/getList | GET | - | `{ code, msg, data: Charge[] }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 收费 ID
  - `charge_time`: 收费创建时间
  - `time`: 实际缴费时间
  - `pre_id`: 处方 ID
  - `amount`: 金额
  - `status`: 状态（0=未缴费，1=已缴费）

> 收费、支付、预交金和医保金额统一按两位小数定点精度处理；客户端应传入金额数值，服务端按分进行存储和计算。

---

## 三、病人模块

### 3.1 预约挂号

| 状态 | url | method | payload | response |
|:----:|:--------------------------------------:|:------:|:-------:|:--------:|
| ✅ | /appointmentManagement/getList | GET | - | `{ code, msg, data: Appointment[] }` |
| ✅ | /appointmentManagement/appointmentList | GET | - | `{ code, msg, data: Schedule[] }` |
| ✅ | /appointmentManagement/create | POST | `{ id, date, department_id, doctor_id, time, specialist }` | `{ code, msg }` |
| ✅ | /appointmentManagement/cancel | POST | `{ uuid }` | `{ code, msg }` |

预约创建会校验排班存在，且医生、科室、号类必须与排班一致；号源不足时不会创建预约。预约记录会保存来源排班，取消预约时精确返还原时段号源。

**字段说明：**

- `getList` response `data` 数组项
  - `uuid`: 预约 ID
  - `doctor`: 医生姓名
  - `specialist`: 是否专家号（0/1）
  - `department`: 科室名称
  - `time`: 预约日期
  - `prefer_time`: 偏好时段
  - `appointment_time`: 预约提交时间
  - `status`: 状态（"未就诊"/"已就诊"/"已取消"）

- `appointmentList` response `data` 数组项
  - `id`: 排班 ID
  - `time`: 时段
  - `specialist`: 是否专家号
  - `date`: 日期
  - `doctor`: 医生姓名
  - `doctor_id`: 医生 ID
  - `department_id`: 科室 ID
  - `stock`: 剩余号源

- `create` payload
  - `id`: 排班 ID
  - `date`: 预约日期
  - `department_id`: 科室 ID
  - `doctor_id`: 医生 ID
  - `time`: 时段
  - `specialist`: 是否专家号

- `cancel` payload
  - `uuid`: 预约 ID

### 3.2 现场挂号

| 状态 | url | method | payload | response |
|:----:|:---------------------------------------:|:------:|:-------:|:--------:|
| ✅ | /registrationManagement/getList | GET | - | `{ code, msg, data: Registration[] }` |
| ✅ | /registrationManagement/registrationList | GET | - | `{ code, msg, data: Schedule[] \| string }` |
| ✅ | /registrationManagement/create | POST | `{ id, doctor_id, department_id, specialist }` | `{ code, msg, data: { registration_uuid, registration_id } }` |
| ✅ | /registrationManagement/cancel | POST | `{ uuid }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `uuid`: 挂号 ID
  - `order`: 序号
  - `doctor`: 医生姓名
  - `specialist`: 是否专家号
  - `department`: 科室名称
  - `time`: 挂号时间
  - `status`: 状态（"未就诊"/"已就诊"/"已取消"）

- `registrationList` response `data` 数组项
  - `id`: 排班 ID
  - `time`: 时段
  - `specialist`: 是否专家号

> `registration_id` 为当天门诊挂号序号，按自然日从 1 开始递增；`registration_uuid` 为挂号记录唯一标识。
  - `doctor`: 医生姓名
  - `doctor_id`: 医生 ID
  - `department_id`: 科室 ID
  - `stock`: 剩余号源
  - `status`: 挂号状态（0=可挂，1=已挂）

- `create` payload
  - `id`: 排班 ID
  - `doctor_id`: 医生 ID
  - `department_id`: 科室 ID
  - `specialist`: 是否专家号

- `cancel` payload
  - `uuid`: 挂号 ID

`create` 会校验排班存在，且医生、科室、号类必须与排班一致；号源使用条件更新扣减，避免无效排班挂号和并发超卖。挂号记录会保存来源排班，退号时精确返还原时段号源。

### 3.3 缴费管理

| 状态 | url | method | payload | response |
|:----:|:-------------------------:|:------:|:-------:|:--------:|
| ✅ | /chargeManagement/getList | GET | - | `{ code, msg, data: Charge[] }` |
| ✅ | /chargeManagement/charge | POST | `{ id }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 收费 ID
  - `charge_time`: 收费创建时间
  - `time`: 实际缴费时间
  - `pre_id`: 处方 ID
  - `amount`: 金额
  - `status`: 状态（0=未缴费，1=已缴费）

- `charge` payload
  - `id`: 收费 ID

### 3.4 病历查询

| 状态 | url | method | payload | response |
|:----:|:------------------------------:|:------:|:-------:|:--------:|
| ✅ | /medicalRecord/getList | GET | - | `{ code, msg, data: MedicalRecord[] }` |
| ✅ | /medicalRecord/detail | POST | `{ medical_record_id }` | `{ code, msg, data: MedicalRecord }` |

**字段说明：**

- `getList` response `data` 数组项
  - `uuid`: 病历 ID
  - `consultation_time`: 就诊时间
  - `doctor_name`: 医生姓名
  - `symptom`: 症状描述
  - `result`: 诊断结果

- `detail` response `data`
  - `uuid`: 病历 ID
  - `consultation_time`: 就诊时间
  - `doctor_id`: 医生 ID
  - `doctor_name`: 医生姓名
  - `patient_id`: 病人 ID
  - `patient_name`: 病人姓名
  - `symptom`: 症状描述
  - `result`: 诊断结果

### 3.5 处方查询

| 状态 | url | method | payload | response |
|:----:|:-----------------------------:|:------:|:-------:|:--------:|
| ✅ | /prescriptionManagement/getList | GET | - | `{ code, msg, data: Prescription[] }` |

**字段说明：**

- `getList` response `data` 数组项
  - `uuid`: 处方 ID
  - `doctor_id`: 医生 ID
  - `doctor_name`: 医生姓名
  - `patient_id`: 病人 ID
  - `patient_name`: 病人姓名
  - `phas`: 药品数组 `{ name, number }`

### 3.6 检查检验结果查询

| 状态 | url | method | payload | response |
|:----:|:------------------------:|:------:|:-------:|:--------:|
| ✅ | /labResult/getList | GET | - | `{ code, msg, data: LabResult[] }` |
| ✅ | /labResult/detail | POST | `{ lab_result_id }` | `{ code, msg, data: LabResult }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 检查结果 ID
  - `check_name`: 检查名称
  - `check_time`: 检查时间
  - `result`: 结果
  - `abnormal_flag`: 是否异常（0/1）
  - `technician_name`: 技师姓名

### 3.7 健康档案

| 状态 | url | method | payload | response |
|:----:|:--------------------------:|:------:|:-------:|:--------:|
| ✅ | /healthRecord/getProfile | GET | - | `{ code, msg, data: HealthProfile }` |
| ✅ | /healthRecord/getVisits | GET | - | `{ code, msg, data: VisitRecord[] }` |

**字段说明：**

- `getProfile` response `data`
  - `patient_id`: 病人 ID
  - `name`: 姓名
  - `sex`: 性别
  - `identity`: 身份证号
  - `birthday`: 生日
  - `phone`: 手机号
  - `address`: 地址
  - `allergy_history`: 过敏史

- `getVisits` response `data` 数组项
  - `visit_time`: 就诊时间
  - `doctor_name`: 医生姓名
  - `department`: 科室
  - `diagnosis`: 诊断结果
  - `prescription_id`: 处方 ID

结构化过敏史接口：`/allergy/create`、`/allergy/update`、`/allergy/disable`、`/allergy/list`。有效过敏记录会同步到患者档案，并在处方开立时按逗号、分号和中英文冒号解析过敏原，命中药品名称或备注时禁止开方。

### 3.8 就诊评价

| 状态 | url | method | payload | response |
|:----:|:--------------------------:|:------:|:-------:|:--------:|
| ✅ | /review/create | POST | `{ doctor_id, visit_id, score, comment }` | `{ code, msg }` |

**字段说明：**

- `create` payload
  - `doctor_id`: 医生 ID
  - `visit_id`: 就诊记录 ID
  - `score`: 评分（1-5）
  - `comment`: 评价内容（可选）

---

## 四、医生模块

### 4.1 医生排班

| 状态 | url | method | payload | response |
|:----:|:-----------------------------------:|:------:|:-------:|:--------:|
| ✅ | /doctorScheduleManagement/register | POST | `{ schedule, specialist, number, doctor }` | `{ code, msg }` |
| ✅ | /doctorScheduleManagement/getList | GET | - | `{ code, msg, data: DoctorSchedule[] }` |

**字段说明：**

- `register` payload
  - `schedule`: 排班数组（如 `["星期一01", "星期二02"]`）
  - `specialist`: 是否专家号
  - `number`: 号源数量
  - `doctor`: 医生 ID

- `getList` response `data` 数组项
  - `id`: 医生 ID
  - `name`: 医生姓名
  - `schedule`: 排班数组
  - `number`: 号源数
  - `specialist`: 是否专家号

### 4.2 病历管理

| 状态 | url | method | payload | response |
|:----:|:-----------------------------:|:------:|:-------:|:--------:|
| ✅ | /medicalRecord/create | POST | `{ patient_id, symptom, result }` | `{ code, msg }` |
| ✅ | /medicalRecord/getList | GET | - | `{ code, msg, data: MedicalRecord[] }` |
| ✅ | /medicalRecord/detail | POST | `{ medical_record_id }` | `{ code, msg, data: MedicalRecord }` |
| ✅ | /medicalRecord/update | POST | `{ medical_record_id, symptom, result }` | `{ code, msg }` |
| ✅ | /medicalRecord/sign | POST | `{ medical_record_id }` | `{ code, msg }` |

**字段说明：**

- `create` payload
  - `patient_id`: 病人 ID
  - `symptom`: 症状描述
  - `result`: 诊断结果

- `getList` response `data` 数组项
  - `uuid`: 病历 ID
  - `consultation_time`: 就诊时间
  - `patient_id`: 病人 ID
  - `patient_name`: 病人姓名
  - `symptom`: 症状描述
  - `result`: 诊断结果
  - `status`: 病历状态，`0` 草稿、`1` 已签名
  - `status_text`: 病历状态文本

- `detail` response `data`
  - `uuid`: 病历 ID
  - `consultation_time`: 就诊时间
  - `doctor_id`: 医生 ID
  - `doctor_name`: 医生姓名
  - `patient_id`: 病人 ID
  - `patient_name`: 病人姓名
  - `symptom`: 症状描述
  - `result`: 诊断结果
  - `status`: 病历状态，`0` 草稿、`1` 已签名
  - `status_text`: 病历状态文本
  - `sign_time`: 签名时间，未签名时为空

- `sign` payload
  - `medical_record_id`: 病历 ID

`/medicalRecord/update` 仅允许修改本人创建且状态为草稿的病历；`/medicalRecord/sign` 仅允许本人对草稿病历签名，重复签名会被拒绝。

患者查询病历时仅返回已签名记录；患者请求未签名病历详情会被拒绝。

### 4.3 处方管理

| 状态 | url | method | payload | response |
|:----:|:---------------------------------:|:------:|:-------:|:--------:|
| ✅ | /prescriptionManagement/getList | GET | - | `{ code, msg, data: Prescription[] }` |
| ✅ | /prescriptionManagement/create | POST | `{ patient, phas }` | `{ code, msg }` |
| ✅ | /prescriptionManagement/cancel | POST | `{ prescription_id }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `uuid`: 处方 ID
  - `doctor_id`: 医生 ID
  - `doctor_name`: 医生姓名
  - `patient_id`: 病人 ID
  - `patient_name`: 病人姓名
  - `phas`: 药品数组 `{ name, number }`

- `create` payload
  - `patient`: 病人 ID
  - `phas`: 药品数组 `{ id: number, number: number }[]`

### 4.4 检查检验申请

| 状态 | url | method | payload | response |
|:----:|:------------------------:|:------:|:-------:|:--------:|
| ✅ | /labOrder/create | POST | `{ patient_id, check_type, check_items, urgent }` | `{ code, msg, data: { lab_order_id } }` |
| ✅ | /labOrder/getList | GET | - | `{ code, msg, data: LabOrder[] }` |

**字段说明：**

- `create` payload
  - `patient_id`: 病人 ID
  - `check_type`: 检查类型
  - `check_items`: 检查项目数组
  - `urgent`: 是否紧急（0/1）

- `getList` response `data` 数组项
  - `id`: 申请单 ID
  - `patient_name`: 病人姓名
  - `check_type`: 检查类型
  - `status`: 状态（0=待缴费，1=待检查，2=已完成）
  - `create_time`: 申请时间

---

## 五、药房模块

### 5.1 药品管理

| 状态 | url | method | payload | response |
|:----:|:------------------------------------:|:------:|:-------:|:--------:|
| ✅ | /pharmaceuticalManagement/getList | GET | - | `{ code, msg, data: Pharmaceutical[] }` |
| ✅ | /pharmaceuticalManagement/create | POST | `{ name, stock, price, expireddate, supplier, remark }` | `{ code, msg }` |
| ✅ | /pharmaceuticalManagement/update | POST | `{ pharmaceutical_id, name, stock, price, expireddate, supplier, remark }` | `{ code, msg }` |
| ✅ | /pharmaceuticalManagement/delete | POST | `{ pharmaceutical_id }` | `{ code, msg }` |
| ✅ | /pharmaceuticalManagement/stock_query | POST | `{ id }` | `{ code, msg, data: { stock } }` |
| ✅ | /pharmaceuticalManagement/nearExpiry | GET | `?days=30&keyword=` | `{ code, msg, data: Pharmaceutical[] }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 药品 ID
  - `name`: 药品名称
  - `stock`: 库存
  - `price`: 单价
  - `expireddate`: 过期日期
  - `purchasing_time`: 采购时间
  - `supplier`: 供应商
  - `remark`: 备注

- `create` payload
  - `name`: 药品名称
  - `stock`: 库存
  - `price`: 单价（字符串）
  - `expireddate`: 过期日期
  - `supplier`: 供应商
  - `remark`: 备注

- `stock_query` payload
  - `id`: 药品 ID

- `nearExpiry` 只返回有有效期且在查询截止日期前的药品；已过期药品会被标记为负数剩余天数。`days` 必须为 `0` 至 `3650`，缺少有效期的药品不会参与效期预警。

处方开立只允许 `status=0` 的启用药品；停用或已过期药品会被拒绝，避免失效药品进入收费和发药流程。

### 5.2 处方审核与发药

| 状态 | url | method | payload | response |
|:----:|:-------------------------------:|:------:|:-------:|:--------:|
| ✅ | /pharmacy/dispenseList | GET | - | `{ code, msg, data: Prescription[] }` |
| ✅ | /pharmacy/audit | POST | `{ prescription_id }` | `{ code, msg }` |
| ✅ | /pharmacy/dispense | POST | `{ prescription_id }` | `{ code, msg }` |
| ✅ | /pharmacy/return | POST | `{ prescription_id, pha_id, number, reason }` | `{ code, msg }` |

**字段说明：**

- `dispenseList` response `data` 数组项
  - `uuid`: 处方 ID
  - `patient_name`: 病人姓名
  - `doctor_name`: 医生姓名
  - `phas`: 药品明细
  - `status`: 处方状态（0=待审核，1=已审核，2=已发药）

- `audit` payload
  - `prescription_id`: 处方 ID

- `dispense` payload
  - `prescription_id`: 处方 ID

- `return` payload
  - `prescription_id`: 处方 ID
  - `pha_id`: 药品 ID
  - `number`: 退药数量
  - `reason`: 退药原因

---

## 六、收费模块

### 6.1 费用查询与缴纳

| 状态 | url | method | payload | response |
|:----:|:-------------------------:|:------:|:-------:|:--------:|
| ✅ | /chargeManagement/getList | GET | - | `{ code, msg, data: Charge[] }` |
| ✅ | /chargeManagement/charge | POST | `{ id }` | `{ code, msg }` |

### 6.2 退费处理

| 状态 | url | method | payload | response |
|:----:|:--------------------------:|:------:|:-------:|:--------:|
| ✅ | /chargeManagement/refund | POST | `{ charge_id, reason }` | `{ code, msg }` |

**字段说明：**

- `refund` payload
  - `charge_id`: 收费记录 ID
  - `reason`: 退费原因

### 6.3 发票管理

| 状态 | url | method | payload | response |
|:----:|:------------------------:|:------:|:-------:|:--------:|
| ✅ | /invoice/getList | GET | - | `{ code, msg, data: Invoice[] }` |
| ✅ | /invoice/create | POST | `{ charge_id }` | `{ code, msg, data: { invoice_no } }` |
| ✅ | /invoice/print | POST | `{ invoice_id }` | `{ code, msg, data: { pdf_url } }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 发票 ID
  - `invoice_no`: 发票号码
  - `charge_id`: 收费记录 ID
  - `amount`: 金额
  - `invoice_time`: 开票时间

### 6.4 窗口挂号

| 状态 | url | method | payload | response |
|:----:|:----------------------------:|:------:|:------------------------------------------------------------------:|:-------------------------------------------------------------:|
| ✅ | /windowRegistration/create | POST | `{ identity, schedule_id, doctor_id, department_id, specialist }` | `{ code, msg, data: { registration_uuid, registration_id } }` |
| ✅ | /windowRegistration/cancel | POST | `{ uuid }` | `{ code, msg }` |

窗口挂号成功后扣减对应号源，并返回当天门诊挂号序号；取消挂号会按现有业务规则返还号源。

窗口取消预约优先按预约记录保存的来源排班返还号源；历史无来源排班的记录继续按医生和号类兼容处理。
取消预约采用状态条件更新，重复取消不会重复返还号源。

---

## 七、排队叫号模块

### 7.1 候诊队列

| 状态 | url | method | payload | response |
|:----:|:--------------------------:|:------:|:-------:|:--------:|
| ✅ | /queue/getList | GET | - | `{ code, msg, data: QueueItem[] }` |
| ✅ | /queue/callNext | POST | `{ doctor_id }` | `{ code, msg, data: QueueItem }` |
| ✅ | /queue/pass | POST | `{ queue_id }` | `{ code, msg }` |
| ✅ | /queue/skip | POST | `{ queue_id }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `queue_id`: 队列 ID
  - `queue_number`: 排队序号
  - `patient_name`: 病人姓名
  - `doctor_name`: 医生姓名
  - `status`: 状态（0=候诊，1=叫号中，2=已过号，3=已就诊）
  - `type`: 类型（0=现场挂号，1=预约）

- `callNext` response `data`
  - `queue_id`: 队列 ID
  - `queue_number`: 排队序号
  - `patient_name`: 病人姓名
  - `registration_uuid`: 关联挂号/预约 ID

---

## 八、报到签到模块

### 8.1 预约报到

| 状态 | url | method | payload | response |
|:----:|:----------------------:|:------:|:-------:|:--------:|
| ✅ | /checkIn/checkIn | POST | `{ appointment_uuid, identity }` | `{ code, msg, data: { queue_number } }` |

**字段说明：**

- `checkIn` payload
  - `appointment_uuid`: 预约 UUID
  - `identity`: 身份证号

- `checkIn` response `data`
  - `queue_number`: 排队序号

---

## 九、护士预检模块

### 9.1 生命体征录入

| 状态 | url | method | payload | response |
|:----:|:----------------------:|:------:|:-------:|:--------:|
| ✅ | /vitalSign/create | POST | `{ patient_id, temperature, blood_pressure_systolic, blood_pressure_diastolic, pulse, weight }` | `{ code, msg }` |
| ✅ | /vitalSign/getList | GET | - | `{ code, msg, data: VitalSign[] }` |

**字段说明：**

- `create` payload
  - `patient_id`: 病人 ID
  - `temperature`: 体温
  - `blood_pressure_systolic`: 收缩压
  - `blood_pressure_diastolic`: 舒张压
  - `pulse`: 脉搏
  - `weight`: 体重

- `getList` response `data` 数组项
  - `id`: 记录 ID
  - `patient_name`: 病人姓名
  - `temperature`: 体温
  - `blood_pressure`: 血压
  - `pulse`: 脉搏
  - `weight`: 体重
  - `check_time`: 测量时间

---

## 十、检验科模块

### 10.1 检查检验结果录入

| 状态 | url | method | payload | response |
|:----:|:-------------------------:|:------:|:-------:|:--------:|
| ✅ | /labResult/create | POST | `{ lab_order_id, sample_id, result, abnormal_flag }` | `{ code, msg }` |
| ✅ | /labResult/audit | POST | `{ lab_result_id }` | `{ code, msg }` |
| ✅ | /labResult/getPending | GET | - | `{ code, msg, data: LabOrder[] }` |

**字段说明：**

- `create` payload
  - `lab_order_id`: 检查申请单 ID
  - `sample_id`: 样本编号
  - `result`: 检查结果
  - `abnormal_flag`: 是否异常（0/1）

---

## 十一、复诊与随访模块

### 11.1 复诊预约

| 状态 | url | method | payload | response |
|:----:|:---------------------------:|:------:|:-------:|:--------:|
| ✅ | /followUpAppointment/create | POST | `{ patient_id, doctor_id, date, time }` | `{ code, msg }` |

**字段说明：**

- `create` payload
  - `patient_id`: 病人 ID
  - `doctor_id`: 医生 ID
  - `date`: 复诊日期
  - `time`: 复诊时段

### 11.2 随访管理

| 状态 | url | method | payload | response |
|:----:|:--------------------------:|:------:|:-------:|:--------:|
| ✅ | /followUp/createPlan | POST | `{ patient_id, plan_date, content }` | `{ code, msg }` |
| ✅ | /followUp/getList | GET | - | `{ code, msg, data: FollowUp[] }` |
| ✅ | /followUp/record | POST | `{ follow_up_id, result, patient_feedback }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `id`: 随访 ID
  - `patient_name`: 病人姓名
  - `plan_date`: 计划日期
  - `content`: 随访内容
  - `status`: 状态（0=待随访，1=已完成）

---

## 十二、报表统计模块

### 12.1 门诊量统计

| 状态 | url | method | payload | response |
|:----:|:------------------------:|:------:|:-------:|:--------:|
| ✅ | /report/outpatientVolume | POST | `{ start_date, end_date, group_by }` | `{ code, msg, data: ReportData }` |

**字段说明：**

- `group_by`: 分组方式（"day" / "week" / "month" / "department" / "doctor"）

- `response` `data`
  - `total_visits`: 总就诊人次
  - `details`: 分组明细数组

### 12.2 财务统计

| 状态 | url | method | payload | response |
|:----:|:----------------------:|:------:|:-------:|:--------:|
| ✅ | /report/finance | POST | `{ start_date, end_date }` | `{ code, msg, data: FinanceReport }` |

**字段说明：**

- `response` `data`
  - `total_income`: 总收入
  - `total_refund`: 总退费
  - `prescription_income`: 处方收入
  - `lab_income`: 检查收入

### 12.3 药品消耗统计

| 状态 | url | method | payload | response |
|:----:|:-------------------------:|:------:|:-------:|:--------:|
| ✅ | /report/pharmaceutical | POST | `{ start_date, end_date }` | `{ code, msg, data: PharmaReport[] }` |

### 12.4 医生工作量统计

| 状态 | url | method | payload | response |
|:----:|:----------------------:|:------:|:-------:|:--------:|
| ✅ | /report/doctorWorkload | POST | `{ start_date, end_date, doctor_id? }` | `{ code, msg, data: WorkloadReport[] }` |

**字段说明：**

- `response` `data` 数组项
  - `doctor_id`: 医生 ID
  - `doctor_name`: 医生姓名
  - `visit_count`: 接诊人数
  - `prescription_count`: 处方数
  - `lab_order_count`: 检查申请数

---

## 十三、系统管理模块

### 13.1 操作日志

| 状态 | url | method | payload | response |
|:----:|:------------------:|:------:|:-------:|:--------:|
| ✅ | /log/getList | POST | `{ user_id?, action?, start_time?, end_time?, page, page_size }` | `{ code, msg, data: { list, total } }` |

**字段说明：**

- `getList` response `data.list` 数组项
  - `log_id`: 日志 ID
  - `user_name`: 操作用户
  - `action`: 操作类型
  - `target`: 操作对象
  - `result`: 操作结果
  - `ip`: IP 地址
  - `create_time`: 操作时间

### 13.2 数据字典

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /dict/getList | POST | `{ dict_type }` | `{ code, msg, data: DictItem[] }` |
| ✅ | /dict/create | POST | `{ dict_type, dict_code, dict_value, sort_order }` | `{ code, msg }` |
| ✅ | /dict/update | POST | `{ dict_id, dict_code, dict_value, sort_order }` | `{ code, msg }` |
| ✅ | /dict/delete | POST | `{ dict_id }` | `{ code, msg }` |

### 13.3 系统参数

| 状态 | url | method | payload | response |
|:----:|:-------------------:|:------:|:-------:|:--------:|
| ✅ | /config/getList | GET | - | `{ code, msg, data: ConfigItem[] }` |
| ✅ | /config/update | POST | `{ config_key, config_value }` | `{ code, msg }` |

**字段说明：**

- `getList` response `data` 数组项
  - `config_key`: 参数键
  - `config_value`: 参数值
  - `description`: 参数说明

### 13.4 消息中心

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /message/getList | GET | - | `{ code, msg, data: Message[] }` |
| ✅ | /message/send | POST | `{ recipient_id, title, content, msg_type }` | `{ code, msg }` |
| ✅ | /message/read | POST | `{ message_id }` | `{ code, msg }` |

### 13.5 数据备份恢复

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /backup/create | POST | - | `{ code, msg, data: { filename } }` |
| ✅ | /backup/getList | GET | - | `{ code, msg, data: Backup[] }` |
| ✅ | /backup/restore | POST | `{ filename }` | `{ code, msg }` |
| ✅ | /backup/delete | POST | `{ filename }` | `{ code, msg }` |
| ✅ | /backup/download/{filename} | GET | - | file |

### 13.6 权限分配

[用户中心](identity.md)按账号和操作授权。新增职工密码、重置密码与网页登录使用同一套传输加密。设置 `include_status=true` 时，用户行包含 `enabled`、`disabled`、`role_disabled` 和 `is_self`。

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /user/getList | GET | `keyword, role, enabled, include_status, page, page_size` | `{ code, msg, data: User[], total? }` |
| ✅ | /user/create | POST | `{ username, password, user_role }` | `{ code, msg, data: { user_id, username, user_role } }` |
| ✅ | /user/revokeSessions | POST | `{ user_id }` | `{ code, msg }` |
| ✅ | /user/updateRole | POST | `{ user_id, user_role }` | `{ code, msg }` |
| ✅ | /user/resetPassword | POST | `{ user_id, new_password }` | `{ code, msg }` |
| ✅ | /user/delete | POST | `{ user_id }` | `{ code, msg }` |

---

## 十四、新增扩展模块

### 14.1 支付接口

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /payment/create | POST | `{ charge_id, channel, amount }` | `{ code, msg, data: { payment_no, qr_code_data } }` |
| ✅ | /payment/query/{payment_no} | GET | - | `{ code, msg, data: Payment }`，`status`: 0待支付/1成功/2失败/3已退款 |
| ✅ | /payment/mockNotify | POST | `{ payment_no }` | `{ code, msg }` |
| ✅ | /payment/getList | GET | - | `{ code, msg, data: Payment[] }` |
| ✅ | /integration/payment/notify | POST | `{ payment_no, external_payment_id?, status, amount, failure_reason? }` | `{ code, msg, data: { payment_no, idempotent, status } }` |

支付创建时 `amount` 必须为正数且最多保留两位小数，并与收费单金额按分严格一致；少于或多于收费金额 1 分都不会被接受。

`/chargeManagement/refund` 完成收费退款时，会同步关联的成功支付流水为 `status=3`（已退款）。

`/integration/payment/notify` 用于微信/支付宝等支付平台的异步回调。接口不使用患者 JWT，必须通过部署环境变量 `PAYMENT_INTEGRATION_KEY` 配置的 `X-Integration-Key` 鉴权；未配置密钥返回 `503`，密钥错误返回 `401`。服务端会校验回调金额与本地支付单金额一致，金额不一致返回 `400`；外部支付单号重新绑定或本地支付状态已变化返回 `409`。成功回调会原子更新支付单和收费单，重复回调返回 `idempotent: true`。`status` 为 `1` 表示支付成功，`2` 表示支付失败；失败回调的 `failure_reason` 会保存到支付流水，便于对账和排查。

### 14.2 智能导诊

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /triage/suggest | POST | `{ symptom }` | `{ code, msg, data: { suggestions, mode, disclaimer, emergency, emergency_keywords, emergency_message } }` |
| ✅ | /triage/keywords | GET | - | `{ code, msg, data: string[] }` |

### 14.3 分诊台管理

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /triageDesk/create | POST | `{ identity, symptom, level, department_id, ... }` | `{ code, msg }` |
| ✅ | /triageDesk/getList | GET | `?level=&status=` | `{ code, msg, data: TriageRecord[] }` |
| ✅ | /triageDesk/updateStatus | POST | `{ triage_record_id, status }` | `{ code, msg }` |

### 14.4 耗材管理

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /consumable/getList | GET | - | `{ code, msg, data: Consumable[] }` |
| ✅ | /consumable/create | POST | `{ name, category, stock, unit, price, supplier }` | `{ code, msg }` |
| ✅ | /consumable/update | POST | `{ consumable_id, ... }` | `{ code, msg }` |
| ✅ | /consumable/delete | POST | `{ consumable_id }` | `{ code, msg }` |

### 14.5 药品采购管理

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /purchase/create | POST | `{ supplier, items[] }` | `{ code, msg, data: { order_no } }` |
| ✅ | /purchase/getList | GET | `?status=` | `{ code, msg, data: PurchaseOrder[] }` |
| ✅ | /purchase/approve | POST | `{ purchase_id }` | `{ code, msg }` |
| ✅ | /purchase/storage | POST | `{ purchase_id }` | `{ code, msg }` |
| ✅ | /purchase/cancel | POST | `{ purchase_id }` | `{ code, msg }` |

### 14.6 药品不良反应监测

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /adverseReaction/create | POST | `{ patient_id, pharmaceutical_id, symptom, severity }` | `{ code, msg }` |
| ✅ | /adverseReaction/getList | GET | - | `{ code, msg, data: AdverseReaction[] }` |
| ✅ | /adverseReaction/updateStatus | POST | `{ reaction_id, status }` | `{ code, msg }` |

### 14.7 不良事件上报

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /adverseEvent/create | POST | `{ event_type, patient_id, description, severity }` | `{ code, msg }` |
| ✅ | /adverseEvent/getList | GET | - | `{ code, msg, data: AdverseEvent[] }` |
| ✅ | /adverseEvent/updateStatus | POST | `{ event_id, status, handle_result }` | `{ code, msg }` |

### 14.8 CA数字签名

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /digitalSignature/sign | POST | `{ content }` | `{ code, msg, data: { signer, sign_time, sign_hash, cert_sn } }` |
| ✅ | /digitalSignature/verify | POST | `{ content, sign_hash }` | `{ code, msg, data: { valid } }` |

### 14.9 预交金管理

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /prepaid/getBalance | GET | `?identity=` | `{ code, msg, data: { balance } }` |
| ✅ | /prepaid/recharge | POST | `{ identity, amount }` | `{ code, msg, data: { balance } }` |
| ✅ | /prepaid/deduct | POST | `{ identity, amount }` | `{ code, msg, data: { balance } }` |
| ✅ | /prepaid/refund | POST | `{ identity, amount, reason? }` | `{ code, msg, data: { balance } }` |
| ✅ | /prepaid/getTransactions | GET | `?identity=` | `{ code, msg, data: PrepaidTransaction[] }` |

`amount` 和 `balance` 使用两位小数定点金额，服务端以 Decimal 按“分”进行计算；超过两位小数的输入按四舍五入处理，舍入后不大于 0 的金额会被拒绝。患者只能查询本人账户，充值和扣款仅限收费员及管理员角色。

### 14.10 双向转诊

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /referral/create | POST | `{ patient_id, from_department_id, to_department_id, referral_type, reason }` | `{ code, msg }` |
| ✅ | /referral/getList | GET | - | `{ code, msg, data: Referral[] }` |
| ✅ | /referral/updateStatus | POST | `{ referral_id, status }` | `{ code, msg }` |

### 14.11 多学科会诊MDT

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /mdt/create | POST | `{ patient_id, diagnosis, department_ids }` | `{ code, msg }` |
| ✅ | /mdt/getList | GET | - | `{ code, msg, data: MdtCase[] }` |
| ✅ | /mdt/update | POST | `{ mdt_id, status, result }` | `{ code, msg }` |

### 14.12 临床路径

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /clinicalPathway/create | POST | `{ name, disease_code, disease_name, steps, expected_days }` | `{ code, msg }` |
| ✅ | /clinicalPathway/getList | GET | - | `{ code, msg, data: ClinicalPathway[] }` |
| ✅ | /clinicalPathway/update | POST | `{ pathway_id, ... }` | `{ code, msg }` |
| ✅ | /clinicalPathway/delete | POST | `{ pathway_id }` | `{ code, msg }` |

### 14.13 号源池管理

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /slotPool/getList | GET | - | `{ code, msg, data: SlotPool[] }` |
| ✅ | /slotPool/adjust | POST | `{ schedule_id, number }` | `{ code, msg }` |

### 14.14 医生考勤

| 状态 | url | method | payload | response |
|:----:|:--------------------:|:------:|:-------:|:--------:|
| ✅ | /attendance/checkIn | POST | - | `{ code, msg, data: { status } }` |
| ✅ | /attendance/checkOut | POST | - | `{ code, msg, data: { status } }` |
| ✅ | /attendance/getList | GET | `?doctor_id=&start_date=&end_date=` | `{ code, msg, data: Attendance[] }` |

### 14.15 LIS/PACS 入站对接桥接

对接接口不使用患者 JWT，必须通过部署环境变量配置的专用密钥鉴权，并使用 `X-Integration-Key` 请求头。接口按本地申请单 ID 幂等处理，接收结果/报告后仍保留院内审核流程。

| 状态 | url | method | payload | response |
|:----:|:--------------------------:|:------:|:-------:|:--------:|
| ✅ | /integration/lis/result | POST | `{ lab_order_id, external_order_id?, sample_id, result, abnormal_flag }` | `{ code, msg, data: { lab_result_id, idempotent } }` |
| ✅ | /integration/pacs/report | POST | `{ imaging_order_id, external_order_id?, findings, impression, viewer_url? }` | `{ code, msg, data: { report_id, idempotent } }` |
| ✅ | /integration/insurance/settlement | POST | `{ settlement_id, external_settlement_id?, status, total_amount, covered_amount, self_amount? }` | `{ code, msg, data: { settlement_id, idempotent, status } }` |

**环境变量：** `LIS_INTEGRATION_KEY`、`PACS_INTEGRATION_KEY`、`MEDICAL_INSURANCE_INTEGRATION_KEY`。未配置密钥时接口返回 `503`；密钥错误返回 `401`；已进入院内审核的报告不会被外部回调覆盖，医保金额必须满足报销额不超过总额。

### 14.16 院内导航路线图

| 状态 | url | method | payload | response |
|:----:|:-------------------------------:|:------:|:-------:|:--------:|
| ✅ | /navigation/nodes | GET | `campus_id?` | `{ code, msg, data: NavigationNode[] }` |
| ✅ | /navigation/route | GET | `start_node_id, end_node_id` | `{ code, msg, data: { total_distance, nodes, steps } }` |
| ✅ | /navigation/route/departments | GET | `start_department_id, end_department_id` | `{ code, msg, data: Route }` |
| ✅ | /navigation/admin/nodes | GET/POST/PUT/DELETE | 管理员节点数据 | 节点列表或操作结果 |
| ✅ | /navigation/admin/edges | GET/POST/PUT/DELETE | 管理员路线数据 | 路线列表或操作结果 |

路线使用同一院区的启用节点和路线连线，通过 Dijkstra 算法返回最短距离及逐段指引；未配置路线时返回明确错误，患者端提示联系导诊台，不会显示虚构路线。

---

### 14.17 手术护理记录

管理员和护士使用下列接口。路径以 `/api` 为前缀，护士可选本人参与或器械、巡回护士均未指派的排台。已取消的排台不进入选项。

| 方法与路径 | 输入 | 成功时的 data |
| --- | --- | --- |
| GET `/surgeryNursingRecord/schedules` | 必填查询参数 `surgery_date`，格式 `YYYY-MM-DD` | 按时间、手术间、排台编号排序的列表，每项包含 `schedule_id`、`patient_id`、`patient_name`、`surgery_name`、`operating_room` 和 `start_time` |
| POST `/surgeryNursingRecord/create` | 必填 `schedule_id`、`patient_id`、`phase`、`checklist` | 新建的手术护理记录 |
| GET `/surgeryNursingRecord/list` | 可选查询参数 `schedule_id` | 按记录时间倒序排列的护理记录 |

`phase` 为 0、1、2，分别表示术前、术中、术后。服务端保存时重新核对排台、患者和指派关系。字段长度和选填项见 [SurgeryNursingRecordCreateRequest](../fastapi_be/app/schemas.py)。[护士操作步骤](user-manual.md#810-手术护理记录)包含日期选择与改派处理。

---

## 十五、接口状态汇总

[自动生成的权限矩阵](api-rbac-matrix.md)收录 137 个模块的 1,100 个路由方法，其中 18 个标记为 PUBLIC，1,082 个要求登录。按请求方法和路径查找岗位权限，当前账号的可用操作还受具体授权及数据范围限制。

[本地 API 文档入口](local-preview.md) · [真实 HTTP 测试场景](validation/2026-12-29-full/http.md) · [系统回归报告](validation/2026-12-29-full/README.md)


## 工作站看板与协作

沿用 `accesstoken` 请求头。站点名取值为 `outpatient`、`inpatient`、`nursing`、`imaging`、`laboratory`、`pharmacy`。后端检查 `APP <站点名>` 和工作站来源列表权限。管理员在「工作站协作」分别配置以下四项权限。

| 方法和路径 | 请求参数 | 返回数据 |
| --- | --- | --- |
| GET `/api/station/board` | station，lane 默认 auto，page 从 1 开始 | lanes、lane、page、items、as_of。每页 8 条 |
| POST `/api/station/context` | station、record_id、patient_id | kinds 为可新增事项，tasks 为未结束事项及本人可执行操作，events 为最近 20 次操作，history 为授权的相关记录 |
| POST `/api/station/task/create` | 同上，另传 kind、priority、minutes、可选 note | id、version |
| POST `/api/station/task/transition` | 同上三个来源字段，另传 task_id、version、action、note | id、更新后的 version |

看板用返回的 lanes[].id 切换分组，open、mine、late 分别筛选跟进中、本人认领、已超时。岗位分组按原记录统计，跟进分组按事项统计。同一条记录可能有多个不同的跟进事项。

写操作使用 JSON。priority 取 0 或 1，minutes 可选 15、30、60、120、240、480、1440、4320、10080。action 可选 claim、release、finish、cancel，后两项要求填写结果或原因。note 最多 300 字。无权限返回 403，记录与患者不匹配返回 404，重复创建或状态已变化返回 409，参数不符合要求返回 422。遇到版本冲突应重新读取当前事项和允许的操作。
