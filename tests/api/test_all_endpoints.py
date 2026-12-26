"""Run the PostgreSQL HTTP cases against the disposable seed in seed_cases.py."""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit
from dataclasses import asdict, dataclass
from typing import Any

import requests

BASE_URL = os.getenv("HOIM_API_BASE", "").rstrip("/")
ADMIN_USER = "admin"
ADMIN_PASS = "admin123"

# Synthetic identifiers created in a fresh test database by seed_cases.py.
P_ID = 2
D_ID = 1
DEPT_ID = 1
W_ID = 1
B_ID = 1
PH_ID = 1
ADM_ID = "2f79ae7c-35b3-4731-8bd8-23f2004bc8ca"
PR_ID = "52c8fb09-c503-4ca3-883b-498950db368f"
MR_ID = "b2f1a903-0002-4504-b15b-613c73b5027d"
IDENTITY = "000000199001010001"


@dataclass
class TC:
    m: str  # method
    p: str  # path
    s: str  # scenario
    d: str  # description
    body: Any = None
    q: dict | None = None
    tok: bool = True
    exp_h: int | None = None
    exp_b: int | None = None


@dataclass
class TR:
    m: str
    p: str
    s: str
    d: str
    status: int = 0
    biz: int | None = None
    excerpt: str = ""
    ok: bool = False
    ms: int = 0
    err: str = ""
    expected: str = ""


def T(m, p, s, d, body=None, q=None, tok=True, exp_h=None, exp_b=None):
    return TC(m, p, s, d, body, q, tok, exp_h, exp_b)


# ============================================================
# 测试用例定义
# ============================================================

def get_cases():
    ts = int(time.time())
    identity = f"370101{ts % 10**12:012d}"
    return [
        # --- 认证 ---
        T("POST", "/api/login", "正常登录", "admin账号登录",
          body={"username": "admin", "password": "admin123"}, tok=False, exp_b=200),
        T("POST", "/api/login", "错误密码", "密码错误",
          body={"username": "admin", "password": "wrong"}, tok=False, exp_b=500),
        T("POST", "/api/login", "不存在用户", "用户名不存在",
          body={"username": "no_user_xyz", "password": "any"}, tok=False, exp_b=500),
        T("POST", "/api/login", "缺少密码字段", "缺少必填字段",
          body={"username": "admin"}, tok=False, exp_h=422),
        T("POST", "/api/register", "正常注册", "新患者注册",
          body={"username": f"u{ts % 10**10}", "password": "test123",
                "identity": identity, "address": "测试地址",
                "sex": 1, "phone": "13800138000", "birthday": "1990-01-01"},
          tok=False, exp_b=200),
        T("POST", "/api/register", "重复证件号", "同一证件已注册",
          body={"username": "同一证件", "password": "test123", "identity": identity,
                "address": "addr", "sex": 1, "phone": "13800138000", "birthday": "1990-01-01"},
          tok=False, exp_b=500),
        T("POST", "/api/register", "无效手机号", "手机号格式不对",
          body={"username": f"u{ts}", "password": "test123", "identity": "370101199001011235",
                "address": "addr", "sex": 1, "phone": "123", "birthday": "1990-01-01"},
          tok=False, exp_h=422),
        T("POST", "/api/userInfo", "获取用户信息", "已登录用户",
          body={"accesstoken": "PLACEHOLDER"}, tok=False, exp_b=200),
        T("POST", "/api/userInfo", "无效token", "accesstoken无效",
          body={"accesstoken": "invalid"}, tok=False, exp_h=401),
        T("POST", "/api/logout", "登出", "退出登录", body={}, exp_b=200),
        T("GET", "/api/publicKey", "获取公钥", "RSA公钥", tok=False, exp_b=200),

        # --- 用户管理 ---
        T("GET", "/api/user/getList", "用户列表-默认", "管理员查看所有用户", exp_b=200),
        T("GET", "/api/user/getList", "用户列表-按角色", "按角色过滤",
          q={"role": "doctor"}, exp_b=200),
        T("GET", "/api/user/getList", "用户列表-关键字", "按关键字搜索",
          q={"keyword": "admin"}, exp_b=200),
        T("POST", "/api/user/updateRole", "修改用户角色", "将合成用户 9 的角色改为 patient",
          body={"user_id": 9, "user_role": "patient"}, exp_b=200),
        T("POST", "/api/user/updateRole", "修改角色-不存在", "不存在的user_id",
          body={"user_id": 999999, "role": "doctor"}, exp_b=500),
        T("POST", "/api/user/resetPassword", "重置密码", "重置合成用户 9 的密码",
          body={"user_id": 9, "new_password": "newpass123"}, exp_b=200),
        T("POST", "/api/user/resetPassword", "重置密码-不存在", "不存在的user_id",
          body={"user_id": 999999, "new_password": "any"}, exp_b=500),

        # --- 患者管理 ---
        T("GET", "/api/patientManagement/getList", "患者列表-默认", "默认查询", exp_b=200),
        T("GET", "/api/patientManagement/getList", "患者列表-分页", "page=1&page_size=10",
          q={"page": 1, "page_size": 10}, exp_b=200),
        T("GET", "/api/patientManagement/getList", "患者列表-关键字", "按姓名模糊搜索",
          q={"keyword": "510"}, exp_b=200),
        T("POST", "/api/patientManagement/update", "更新患者", "更新已存在患者",
          body={"patient_id": P_ID, "name": "patient1", "sex": 1,
                "phone": "13800138000", "address": "更新地址", "allergy_history": "无"},
          exp_b=200),
        T("POST", "/api/patientManagement/update", "更新患者-不存在", "patient_id不存在",
          body={"patient_id": 999999, "name": "x", "sex": 1,
                "phone": "13800138000", "address": "x"}, exp_b=500),
        T("POST", "/api/patientManagement/update", "更新患者-缺字段", "缺少必填字段",
          body={"patient_id": P_ID}, exp_h=422),
        T("GET", "/api/healthRecord/getProfile", "健康档案", "admin访问返回500（需患者登录）",
          q={"id": P_ID}, exp_b=500),
        T("GET", "/api/healthRecord/getVisits", "就诊记录", "按patient_id查询",
          q={"id": P_ID}, exp_b=200),

        # --- 预交金 ---
        T("GET", "/api/prepaid/getBalance", "查余额", "按身份证号查询",
          q={"identity": IDENTITY}, exp_b=200),
        T("POST", "/api/prepaid/recharge", "充值500", "正常充值",
          body={"identity": IDENTITY, "amount": 500.0}, exp_b=200),
        T("POST", "/api/prepaid/recharge", "充值负数", "负数金额应失败",
          body={"identity": IDENTITY, "amount": -100}, exp_b=500),
        T("POST", "/api/prepaid/deduct", "扣费", "正常扣费",
          body={"identity": IDENTITY, "amount": 10.0}, exp_b=200),

        # --- 预约 ---
        T("GET", "/api/appointmentManagement/getList", "预约列表(管理)", "管理员查看", exp_b=200),
        T("GET", "/api/appointmentManagement/appointmentList", "我的预约", "默认查询",
          exp_b=200),
        T("POST", "/api/appointmentManagement/create", "创建预约", "admin非患者返回500",
          body={"id": 1, "date": "2026-12-01", "department_id": DEPT_ID,
                "doctor_id": D_ID, "time": "09:00", "specialist": 0}, exp_b=500),
        T("POST", "/api/appointmentManagement/create", "创建预约-缺字段", "缺少必填字段",
          body={"id": P_ID}, exp_h=422),
        T("POST", "/api/appointmentManagement/cancel", "取消预约-不存在", "记录不存在",
          body={"uuid": "non-existent"}, exp_h=400, exp_b=500),

        # --- 挂号 ---
        T("GET", "/api/registrationManagement/getList", "挂号列表", "默认查询", exp_b=200),
        T("GET", "/api/registrationManagement/registrationList", "我的挂号", "患者查看",
          q={"id": P_ID}, exp_b=200),
        T("POST", "/api/registrationManagement/create", "创建挂号", "admin非患者返回500",
          body={"id": P_ID, "doctor_id": D_ID, "department_id": DEPT_ID, "specialist": 0}, exp_b=500),
        T("POST", "/api/registrationManagement/cancel", "取消挂号-不存在", "uuid不存在",
          body={"uuid": "non-existent"}, exp_h=400, exp_b=500),
        T("POST", "/api/windowRegistration/create", "窗口挂号", "前台代挂号",
          body={"identity": IDENTITY, "schedule_id": 1, "doctor_id": D_ID, "department_id": DEPT_ID, "specialist": 0},
          exp_b=200),

        # --- 医生 ---
        T("GET", "/api/doctorManagement/getList", "医生列表", "默认查询", exp_b=200),
        T("GET", "/api/doctorManagement/getList", "医生列表-按科室", "按科室过滤",
          q={"department_id": DEPT_ID}, exp_b=200),
        T("POST", "/api/doctorManagement/register", "新增医生", "管理员新增",
          body={"username": f"doc_test_{ts}", "password": "doctor123",
                "name": f"测试医生{ts%10000}", "title": "主治医师", "sex": "1",
                "phone": "13800138001", "department": DEPT_ID, "permission": "doctor",
                "education": "本科"}, exp_b=200),
        T("POST", "/api/doctorManagement/update", "更新医生", "修改医生信息",
          body={"doctor_id": D_ID, "name": "张伟", "title": "副主任医师", "sex": "1",
                "phone": "14783617386", "department": DEPT_ID, "permission": "doctor",
                "education": "本科"}, exp_b=200),
        T("POST", "/api/doctorManagement/delete", "删除医生-不存在", "doctor_id不存在",
          body={"doctor_id": 999999}, exp_b=500),
        T("GET", "/api/doctorScheduleManagement/getList", "医生排班", "按医生查询",
          q={"doctor": D_ID}, exp_b=200),
        T("POST", "/api/doctorScheduleManagement/register", "新增排班", "创建排班",
          body={"schedule": ["2026-12-01"], "specialist": 0, "number": 20, "doctor": D_ID},
          exp_b=200),

        # --- 科室 ---
        T("GET", "/api/departmentManagement/getList", "科室列表", "默认查询", exp_b=200),
        T("POST", "/api/departmentManagement/create", "新增科室", "创建测试科室",
          body={"name": f"测试科室{ts%10000}", "phone": "13800138003",
                "director": 0, "location": "测试楼1层"}, exp_b=200),
        T("POST", "/api/departmentManagement/update", "更新科室", "更新已有科室",
          body={"department_id": DEPT_ID, "name": "内科", "phone": "19966536342",
                "director": 0, "location": "门诊楼5层"}, exp_b=200),
        T("POST", "/api/departmentManagement/delete", "删除科室-不存在", "department_id不存在",
          body={"department_id": 999999}, exp_b=500),

        # --- 公告 ---
        T("GET", "/api/notice/getList", "公告列表", "默认查询", exp_b=200),
        T("POST", "/api/notice/create", "新增公告", "管理员发公告",
          body={"title": "测试公告", "content": "测试内容", "isemergency": 0,
                "towho": ["all"], "expiredtime": "2027-01-01"}, exp_b=200),
        T("POST", "/api/notice/delete", "删除公告-不存在", "notice_id不存在",
          body={"notice_id": "non-existent"}, exp_b=500),

        # --- 药品 ---
        T("GET", "/api/pharmaceuticalManagement/getList", "药品列表", "默认查询", exp_b=200),
        T("GET", "/api/pharmaceuticalManagement/getList", "药品-按名称", "按名称搜索",
          q={"keyword": "阿莫"}, exp_b=200),
        T("POST", "/api/pharmaceuticalManagement/create", "新增药品", "正常新增",
          body={"name": f"测试药{ts%10000}", "stock": 100, "price": "19.9",
                "expireddate": "2027-12-31", "supplier": "测试供应商", "remark": "测试"},
          exp_b=200),
        T("POST", "/api/pharmaceuticalManagement/create", "新增药品-负库存", "负数校验",
          body={"name": f"测试药x{ts}", "stock": -1, "price": "10",
                "expireddate": "2027-12-31", "supplier": "测试", "remark": ""},
          exp_h=422),
        T("POST", "/api/pharmaceuticalManagement/update", "更新药品", "修改库存",
          body={"pharmaceutical_id": PH_ID, "name": "阿莫西林胶囊", "stock": 500,
                "price": "19.9", "expireddate": "2027-12-31",
                "supplier": "上海医药", "remark": ""}, exp_b=200),
        T("POST", "/api/pharmaceuticalManagement/stock_query", "查库存", "按id查询",
          body={"id": PH_ID}, exp_b=200),
        T("GET", "/api/pharmaceuticalManagement/lowStock", "低库存", "默认阈值", exp_b=200),
        T("GET", "/api/pharmaceuticalManagement/nearExpiry", "近效期", "默认30天", exp_b=200),
        T("POST", "/api/pharmaceuticalManagement/delete", "删除药品-不存在", "pharmaceutical_id不存在",
          body={"pharmaceutical_id": 999999}, exp_b=500),

        # --- 处方 ---
        T("GET", "/api/prescriptionManagement/getList", "处方列表", "默认查询", exp_b=200),
        T("POST", "/api/prescriptionManagement/create", "创建处方", "医生开处方",
          body={"patient": P_ID, "phas": [{"id": PH_ID, "number": 2, "route": "口服",
                                              "frequency": "tid", "dosage": 1, "dose_unit": "片"}]},
          exp_b=200),
        T("POST", "/api/prescriptionManagement/cancel", "取消处方-不存在", "prescription_id不存在",
          body={"prescription_id": "non-existent"}, exp_b=500),

        # --- 病历 ---
        T("GET", "/api/medicalRecord/getList", "病历列表", "默认查询", exp_b=200),
        T("POST", "/api/medicalRecord/create", "创建病历", "医生写病历",
          body={"patient_id": P_ID, "symptom": "测试症状", "result": "测试诊断"}, exp_b=200),
        T("POST", "/api/medicalRecord/update", "更新病历", "修改病历内容",
          body={"medical_record_id": MR_ID, "symptom": "更新症状", "result": "更新诊断"},
          exp_b=200),
        T("POST", "/api/medicalRecord/detail", "病历详情", "查看已存在病历",
          body={"medical_record_id": MR_ID}, exp_b=200),
        T("POST", "/api/medicalRecord/detail", "病历详情-不存在", "medical_record_id不存在",
          body={"medical_record_id": "non-existent"}, exp_b=500),

        # --- 检验 ---
        T("GET", "/api/labOrder/getList", "检验申请列表", "默认查询", exp_b=200),
        T("POST", "/api/labOrder/create", "创建检验申请", "医生开检查单",
          body={"patient_id": P_ID, "check_type": "血常规",
                "check_items": ["白细胞", "红细胞"], "urgent": 0}, exp_b=200),
        T("GET", "/api/labResult/getPending", "待录入结果", "默认查询", exp_b=200),
        T("GET", "/api/labResult/getList", "结果列表", "默认查询", exp_b=200),
        T("GET", "/api/lab/sampleTracking", "样本追踪", "lab_order_id不存在",
          q={"lab_order_id": "test"}, exp_b=500),

        # --- 考勤 ---
        T("GET", "/api/attendance/getList", "考勤列表", "默认查询", exp_b=200),
        T("POST", "/api/attendance/checkIn", "签到", "admin非医生返回500",
          body={}, exp_b=500),
        T("POST", "/api/attendance/checkOut", "签退", "admin非医生返回500",
          body={}, exp_b=500),

        # --- 号源 ---
        T("GET", "/api/slotPool/getList", "号源池", "默认查询", exp_b=200),
        T("POST", "/api/slotPool/adjust", "号源调整-空参数", "空参数返回500",
          body={}, exp_b=500),

        # --- 药房 ---
        T("GET", "/api/pharmacy/dispenseList", "待发药列表", "默认查询", exp_b=200),
        T("GET", "/api/pharmacy/reviewList", "处方点评列表", "默认查询", exp_b=200),
        T("POST", "/api/pharmacy/audit", "审核处方-不存在", "prescription_id不存在",
          body={"prescription_id": "non-existent"}, exp_b=500),
        T("POST", "/api/pharmacy/dispense", "发药-不存在", "prescription_id不存在",
          body={"prescription_id": "non-existent"}, exp_b=500),
        T("POST", "/api/pharmacy/stockCheck", "库存盘点", "正常盘点",
          body={"pharmaceutical_id": PH_ID, "actual_stock": 100, "remark": "测试"},
          exp_b=200),
        T("POST", "/api/pharmacy/review", "处方点评", "对处方评分",
          body={"prescription_id": PR_ID, "score": 5, "comment": "测试点评"},
          exp_b=200),

        # --- 收费 ---
        T("GET", "/api/chargeManagement/getList", "收费列表", "默认查询", exp_b=200),
        T("POST", "/api/chargeManagement/charge", "缴费-不存在", "记录不存在",
          body={"id": "non-existent"}, exp_h=400, exp_b=500),
        T("POST", "/api/chargeManagement/refund", "退费-不存在", "charge_id不存在",
          body={"charge_id": "non-existent", "reason": "测试"}, exp_b=500),
        T("GET", "/api/invoice/getList", "发票列表", "默认查询", exp_b=200),
        T("POST", "/api/invoice/create", "创建发票-缺字段", "缺少必填字段",
          body={}, exp_h=422),
        T("POST", "/api/dailySettlement/report", "日结", "按日期结算",
          body={"report_date": "2026-05-18"}, exp_b=200),

        # --- 支付 ---
        T("GET", "/api/payment/getList", "支付记录", "默认查询", exp_b=200),
        T("POST", "/api/payment/create", "创建支付-不存在", "charge_id不存在",
          body={"charge_id": "non-existent", "channel": "wechat", "amount": 100.0},
          exp_b=500),
        T("GET", "/api/payment/query/test_pay_xxx", "查询支付-不存在", "payment_no不存在",
          exp_b=500),

        # --- 排队 ---
        T("GET", "/api/queue/getList", "排队列表", "默认查询", exp_b=200),
        T("POST", "/api/queue/callNext", "叫号-空队列", "doctor_id不存在",
          body={"doctor_id": 999999}, exp_b=500),
        T("POST", "/api/queue/emergency", "标记急诊-不存在", "queue_id不存在",
          body={"queue_id": 999999}, exp_b=500),
        T("GET", "/api/patrol/getList", "巡视记录", "默认查询", exp_b=200),

        # --- 签到 ---
        T("GET", "/api/checkIn/getAppointments", "可签到预约", "证件与预留手机尾号一致",
          q={"identity": IDENTITY, "phone": "8000"}, exp_b=200),
        T("GET", "/api/checkIn/getAppointments", "签到缺少手机尾号", "单独证件不能读取预约",
          q={"identity": IDENTITY}, exp_h=400, exp_b=500),
        T("POST", "/api/checkIn/checkIn", "签到-不存在", "appointment_uuid不存在",
          body={"appointment_uuid": "non-existent", "identity": IDENTITY}, exp_b=500),
        T("GET", "/api/breach/getList", "违约记录", "默认查询", exp_b=200),
        T("GET", "/api/breach/checkSuspend", "暂停状态", "按patient_id查询",
          q={"patient_id": P_ID}, exp_b=200),

        # --- 生命体征 ---
        T("GET", "/api/vitalSign/getList", "体征列表", "按patient_id查询",
          q={"patient_id": P_ID}, exp_b=200),
        T("POST", "/api/vitalSign/create", "录入体征", "护士录入",
          body={"patient_id": P_ID, "temperature": 36.5, "blood_pressure_systolic": 120,
                "blood_pressure_diastolic": 80, "pulse": 75, "weight": 65.0},
          exp_b=200),
        T("POST", "/api/vitalSign/create", "录入体征-异常温度", "温度超出范围",
          body={"patient_id": P_ID, "temperature": 100, "blood_pressure_systolic": 120,
                "blood_pressure_diastolic": 80, "pulse": 75, "weight": 65.0},
          exp_h=422),

        # --- 随访 ---
        T("GET", "/api/followUp/getList", "随访列表", "默认查询", exp_b=200),
        T("POST", "/api/followUp/createPlan", "创建随访", "医生创建随访",
          body={"patient_id": P_ID, "plan_date": "2026-12-01", "content": "测试随访计划"},
          exp_b=200),
        T("POST", "/api/followUp/record", "随访记录-不存在", "follow_up_id不存在",
          body={"follow_up_id": 999999, "result": "测试", "patient_feedback": "良好"},
          exp_b=500),
        T("POST", "/api/followUpAppointment/create", "随访预约", "创建预约",
          body={"patient_id": P_ID, "doctor_id": D_ID, "date": "2026-12-15", "time": "10:00"},
          exp_b=200),

        # --- 报表 ---
        T("POST", "/api/report/outpatientVolume", "门诊量", "按日统计",
          body={"start_date": "2026-05-01", "end_date": "2026-05-31", "group_by": "day"},
          exp_b=200),
        T("POST", "/api/report/finance", "财务报表", "按日统计",
          body={"start_date": "2026-05-01", "end_date": "2026-05-31"}, exp_b=200),
        T("POST", "/api/report/pharmaceutical", "药品报表", "按日统计",
          body={"start_date": "2026-05-01", "end_date": "2026-05-31"}, exp_b=200),
        T("POST", "/api/report/doctorWorkload", "医生工作量", "按日统计",
          body={"start_date": "2026-05-01", "end_date": "2026-05-31"}, exp_b=200),

        # --- 系统 ---
        T("POST", "/api/log/getList", "操作日志", "查询日志列表",
          body={"page": 1, "page_size": 20}, exp_b=200),
        T("POST", "/api/dict/getList", "字典列表", "按类型查询",
          body={"dict_type": "test"}, exp_b=200),
        T("POST", "/api/dict/create", "新增字典", "创建字典项",
          body={"dict_type": "test_dict", "dict_code": f"k_{ts}",
                "dict_value": "测试", "sort_order": 1}, exp_b=200),
        T("POST", "/api/dict/delete", "删除字典-不存在", "dict_id不存在",
          body={"dict_id": 999999}, exp_b=500),
        T("GET", "/api/config/getList", "配置列表", "默认查询", exp_b=200),
        T("POST", "/api/config/update", "更新配置", "配置表为空返回500",
          body={"config_key": "hospital_name", "config_value": "示范医院"}, exp_b=500),

        # --- 消息 ---
        T("GET", "/api/message/getList", "消息列表", "查询消息",
          q={"to_user_id": 1}, exp_b=200),
        T("POST", "/api/message/send", "发送消息", "给用户发站内信",
          body={"to_user_id": 9, "title": "测试", "content": "测试内容", "msg_type": "app"},
          exp_b=200),
        T("POST", "/api/message/read", "标记已读-不存在", "未找到消息也返回幂等成功",
          body={"message_id": 999999}, exp_b=200),

        # --- 导诊 ---
        T("GET", "/api/triage/keywords", "导诊关键词", "获取关键词列表", exp_b=200),
        T("POST", "/api/triage/suggest", "智能导诊", "症状推荐科室",
          body={"symptom": "头痛"}, exp_b=200),
        T("POST", "/api/triage/suggest", "智能导诊-空症状", "空字符串应失败",
          body={"symptom": ""}, exp_b=500),

        # --- 备份 ---
        T("GET", "/api/backup/getList", "备份列表", "默认查询", exp_b=200),
        T("POST", "/api/backup/create", "创建备份", "PostgreSQL 拒绝 SQLite 备份",
          body={}, exp_h=501, exp_b=501),
        T("POST", "/api/backup/delete", "删除备份-不存在", "filename不存在",
          body={"filename": "non_existent.db"}, exp_b=500),
        T("POST", "/api/backup/restore", "还原-不支持", "PostgreSQL 拒绝 SQLite 文件恢复",
          body={"filename": "non_existent.db"}, exp_h=501, exp_b=501),

        # --- 分诊台 ---
        T("GET", "/api/triageDesk/getList", "分诊台列表", "默认查询", exp_b=200),
        T("POST", "/api/triageDesk/create", "创建分诊", "护士分诊",
          body={"identity": IDENTITY, "triage_level": 3, "department_id": DEPT_ID,
                "symptom": "测试主诉"}, exp_b=200),

        # --- 耗材 ---
        T("GET", "/api/consumable/getList", "耗材列表", "默认查询", exp_b=200),
        T("POST", "/api/consumable/create", "新增耗材", "正常新增",
          body={"name": f"测试耗材{ts%10000}", "stock": 100, "unit": "个",
                "price": 10.0, "supplier": "测试供应商"}, exp_b=200),
        T("POST", "/api/consumable/delete", "删除耗材-不存在", "consumable_id不存在",
          body={"consumable_id": 999999}, exp_b=500),

        # --- 采购 ---
        T("GET", "/api/purchase/getList", "采购单列表", "默认查询", exp_b=200),
        T("POST", "/api/purchase/create", "创建采购单", "正常新增",
          body={"supplier": "测试供应商", "remark": "测试",
                "items": [{"pharmaceutical_id": PH_ID, "quantity": 100, "price": 10.0}]},
          exp_b=200),
        T("POST", "/api/purchase/approve", "审批-不存在", "purchase_id不存在",
          body={"purchase_id": 999999}, exp_h=400, exp_b=500),
        T("POST", "/api/purchase/approve", "审批-非法编号", "错误类型不会提交 SQL",
          body={"purchase_id": "non-existent"}, exp_h=422),

        # --- 不良反应/事件 ---
        T("GET", "/api/adverseReaction/getList", "ADR列表", "默认查询", exp_b=200),
        T("POST", "/api/adverseReaction/create", "上报ADR", "新增不良反应",
          body={"patient_id": P_ID, "pharmaceutical_id": PH_ID,
                "severity": 1, "symptom": "皮疹"}, exp_b=200),
        T("GET", "/api/adverseEvent/getList", "不良事件列表", "默认查询", exp_b=200),
        T("POST", "/api/adverseEvent/create", "上报不良事件", "新增事件",
          body={"patient_id": P_ID, "category": "跌倒", "event_desc": "测试"}, exp_b=200),

        # --- 转诊/MDT ---
        T("GET", "/api/referral/getList", "转诊列表", "默认查询", exp_b=200),
        T("POST", "/api/referral/create", "发起转诊", "门诊转诊",
          body={"patient_id": P_ID, "from_doctor_id": D_ID,
                "to_department_id": DEPT_ID, "referral_type": "outpatient",
                "reason": "测试转诊"}, exp_b=200),
        T("GET", "/api/mdt/getList", "MDT列表", "默认查询", exp_b=200),
        T("POST", "/api/mdt/create", "创建MDT", "多学科会诊",
          body={"patient_id": P_ID, "doctor_id": D_ID, "mdt_time": "2026-12-01 14:00:00",
                "diagnosis": "测试", "participants": "内科,外科"}, exp_b=200),

        # --- 临床路径 ---
        T("GET", "/api/clinicalPathway/getList", "临床路径列表", "默认查询", exp_b=200),
        T("POST", "/api/clinicalPathway/create", "新增临床路径", "正常新增",
          body={"disease_name": f"测试病{ts%10000}", "department_id": DEPT_ID,
                "standard_days": 7, "content": "测试内容"}, exp_b=200),

        # --- 病区/床位 ---
        T("GET", "/api/ward/getList", "病区列表", "默认查询", exp_b=200),
        T("POST", "/api/ward/create", "新增病区", "正常新增",
          body={"name": f"测试病区{ts%10000}", "department_id": DEPT_ID,
                "bed_count": 10, "nurse_station_phone": "13800138004",
                "location": "测试楼1层"}, exp_b=200),
        T("GET", "/api/bed/getList", "床位列表", "默认查询", exp_b=200),
        T("POST", "/api/bed/create", "新增床位", "正常新增",
          body={"ward_id": W_ID, "bed_no": f"99-{ts%100:02d}", "room_no": "999",
                "bed_type": "单人间", "price_per_day": 50.0}, exp_b=200),

        # --- 入院 ---
        T("GET", "/api/admission/getList", "入院记录", "默认查询", exp_b=200),
        T("GET", "/api/admission/getInpatientList", "在院患者", "默认查询", exp_b=200),
        T("GET", "/api/admission/getAvailableBeds", "可用床位", "按病区查询",
          q={"ward_id": W_ID}, exp_b=200),
        T("GET", "/api/admission/detail", "入院详情-存在", "查看已有入院",
          q={"admission_id": ADM_ID}, exp_b=200),
        T("GET", "/api/admission/detail", "入院详情-不存在", "admission_id不存在",
          q={"admission_id": "non-existent"}, exp_b=500),

        # --- 住院医嘱 ---
        T("GET", "/api/inpatientOrder/getList", "住院医嘱列表", "默认查询", exp_b=200),
        T("POST", "/api/inpatientOrder/audit", "审核医嘱-不存在", "order_id不存在",
          body={"order_id": "non-existent"}, exp_b=500),
        T("GET", "/api/inpatientOrder/getExecutionList", "医嘱执行列表", "默认查询", exp_b=200),

        # --- 护理 ---
        T("GET", "/api/nursingRecord/getList", "护理记录", "默认查询",
          q={"admission_id": ADM_ID}, exp_b=200),
        T("GET", "/api/temperatureRecord/getList", "体温记录", "默认查询",
          q={"admission_id": ADM_ID}, exp_b=200),

        # --- 住院费用 ---
        T("GET", "/api/inpatientCharge/getList", "住院费用列表", "默认查询", exp_b=200),
        T("GET", "/api/inpatientCharge/getDailyBill", "每日清单", "查看已有入院",
          q={"admission_id": ADM_ID}, exp_b=200),
        T("GET", "/api/inpatientCharge/getSummary", "费用汇总", "查看已有入院",
          q={"admission_id": ADM_ID}, exp_b=200),

        # --- 出院 ---
        T("GET", "/api/discharge/getDischargedList", "出院列表", "默认查询", exp_b=200),
        T("POST", "/api/discharge/doDischarge", "办理出院-不存在", "admission_id不存在",
          body={"admission_id": "non-existent", "discharge_status": 0}, exp_b=500),
        T("GET", "/api/discharge/getSummary", "出院摘要-不存在", "admission_id不存在",
          q={"admission_id": "non-existent"}, exp_b=500),

        # --- 电子病历 ---
        T("GET", "/api/emrTemplate/getList", "病历模板", "默认查询", exp_b=200),
        T("GET", "/api/structuredMedicalRecord/getList", "结构化病历", "默认查询", exp_b=200),
        T("GET", "/api/progressNote/getList", "病程记录", "按admission_id查询",
          q={"admission_id": ADM_ID}, exp_b=200),
        T("GET", "/api/wardRound/getList", "查房记录", "按admission_id查询",
          q={"admission_id": ADM_ID}, exp_b=200),
        T("GET", "/api/medicalRecordQuality/getList", "质控列表", "默认查询", exp_b=200),
        T("GET", "/api/medicalRecordQuality/summary", "质控统计", "默认查询", exp_b=200),

        # --- 手术 ---
        T("GET", "/api/surgeryApplication/getList", "手术申请列表", "默认查询", exp_b=200),
        T("GET", "/api/surgerySchedule/getList", "手术排程", "默认查询", exp_b=200),
        T("GET", "/api/anesthesiaRecord/getList", "麻醉记录", "默认查询", exp_b=200),

        # --- 体检 ---
        T("GET", "/api/examPackage/getList", "体检套餐", "默认查询", exp_b=200),
        T("GET", "/api/examItem/getList", "体检项目", "默认查询", exp_b=200),
        T("GET", "/api/examAppointment/getList", "体检预约", "默认查询", exp_b=200),
        T("GET", "/api/examRecord/getList", "体检记录", "默认查询", exp_b=200),
        T("GET", "/api/examResult/getList", "体检结果", "按record_id查询",
          q={"record_id": "test"}, exp_b=200),
        T("GET", "/api/examReport/getDetail", "体检报告-不存在", "record_id不存在",
          q={"record_id": "non-existent"}, exp_b=500),

        # --- 数字签名 ---
        T("POST", "/api/digitalSignature/sign", "数字签名", "对内容签名",
          body={"content": "测试内容"}, exp_b=200),
        T("POST", "/api/digitalSignature/verify", "验签-缺字段", "未提供签名编号",
          body={"content": "测试", "signature": "invalid"}, exp_h=400, exp_b=400),

        # --- 未授权访问 ---
        T("POST", "/api/notice/create", "未授权-发公告", "无token发公告",
          body={"title": "x", "content": "x", "isemergency": 0,
                "towho": ["all"], "expiredtime": "2027-01-01"},
          tok=False, exp_h=401),
        T("POST", "/api/login", "无token访问登录", "登录不需要token",
          body={"username": "admin", "password": "admin123"}, tok=False, exp_b=200),
    ]


# ============================================================
# 测试执行器
# ============================================================

class APITester:
    def __init__(self, base_url: str):
        self.base_url = base_url
        self.session = requests.Session()
        self.token: str | None = None
        self.results: list[TR] = []
        self.doctor_token = None

    def login(self) -> bool:
        try:
            r = self.session.post(
                f"{self.base_url}/api/login",
                json={"username": ADMIN_USER, "password": ADMIN_PASS},
                timeout=10,
            )
            data = r.json()
            if data.get("code") == 200:
                self.token = data["data"]["accesstoken"]
                print("[OK] Login succeeded")
                return True
            print(f"[FAIL] Login HTTP {r.status_code}")
            return False
        except Exception as e:
            print(f"[FAIL] Login error: {e}")
            return False

    def run(self, tc: TC) -> TR:
        r = TR(m=tc.m, p=tc.p, s=tc.s, d=tc.d)
        parts = []
        if tc.exp_h is not None:
            parts.append(f"http={tc.exp_h}")
        if tc.exp_b is not None:
            parts.append(f"biz={tc.exp_b}")
        r.expected = ", ".join(parts) if parts else "biz=200"

        headers = {"Content-Type": "application/json"}
        if tc.tok and self.token:
            headers["accesstoken"] = self.token

        if tc.p in {"/api/medicalRecord/create", "/api/medicalRecord/update",
                    "/api/prescriptionManagement/create", "/api/labOrder/create"}:
            if not self.doctor_token:
                response = self.session.post(
                    f"{self.base_url}/api/login",
                    json={"username": "doctor1", "password": "doctor123"},
                    timeout=15,
                )
                response.raise_for_status()
                self.doctor_token = response.json()["data"]["accesstoken"]
            headers["accesstoken"] = self.doctor_token

        body = tc.body
        if isinstance(body, dict) and body.get("accesstoken") == "PLACEHOLDER":
            body = {**body, "accesstoken": self.token}

        url = f"{self.base_url}{tc.p}"
        t0 = time.monotonic()
        try:
            if tc.m == "GET":
                resp = self.session.get(url, headers=headers, params=tc.q, timeout=15)
            elif tc.m == "POST":
                resp = self.session.post(url, headers=headers, json=body,
                                         params=tc.q, timeout=15)
            else:
                r.err = f"Unsupported: {tc.m}"
                return r

            r.ms = int((time.monotonic() - t0) * 1000)
            r.status = resp.status_code
            try:
                data = resp.json()
                r.biz = data.get("code") if isinstance(data, dict) else None
                r.excerpt = str(data.get("msg", ""))[:120] if isinstance(data, dict) else ""
            except Exception:
                r.excerpt = "Non-JSON response"

            ok = True
            if tc.exp_h is not None and resp.status_code != tc.exp_h:
                ok = False
            elif tc.exp_b is not None and r.biz != tc.exp_b:
                ok = False
            r.ok = ok
        except Exception as e:
            r.ms = int((time.monotonic() - t0) * 1000)
            r.err = str(e)
            r.ok = False
        return r

    def run_all(self, cases: list[TC]):
        for tc in cases:
            result = self.run(tc)
            self.results.append(result)
            if tc.p == "/api/logout" and not self.login():
                raise RuntimeError("Cannot start a new session after logout")
            st = "PASS" if result.ok else "FAIL"
            print(f"  [{st}] {tc.m} {tc.p} | {tc.s} "
                  f"(http={result.status}, biz={result.biz}, {result.ms}ms)")

    def report(self, json_path: str, md_path: str):
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump([asdict(r) for r in self.results], f,
                      ensure_ascii=False, indent=2)

        total = len(self.results)
        passed = sum(result.ok for result in self.results)
        lines = [
            "# PostgreSQL HTTP 回归",
            "",
            f"{total} 项中通过 {passed} 项，失败 {total - passed} 项。耗时单位为毫秒。",
            "",
            "|编号|请求|场景|前提与操作|预期|实际 HTTP|业务码|耗时|结果|",
            "|---|---|---|---|---|---|---|---|---|",
        ]
        for index, item in enumerate(self.results, start=1):
            outcome = "通过" if item.ok else "失败"
            lines.append(
                f"|HTTP-{index:03d}|`{item.m} {item.p}`|{item.s}|{item.d}|"
                f"{item.expected}|{item.status}|{item.biz if item.biz is not None else '—'}|{item.ms}|{outcome}|"
            )
        Path(md_path).write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"{passed}/{total} passed")


def main():
    if urlsplit(BASE_URL).hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise SystemExit("Select the disposable loopback fixture via HOIM_API_BASE")
    tester = APITester(BASE_URL)
    if not tester.login():
        print("Cannot login, abort.")
        sys.exit(1)

    cases = get_cases()
    print(f"\nRunning {len(cases)} test cases...")
    tester.run_all(cases)

    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    output = os.getenv("HOIM_API_REPORT", os.path.join(root, ".local-preview", "api-cases"))
    os.makedirs(output, exist_ok=True)
    tester.report(os.path.join(output, "test_results.json"), os.path.join(output, "api-test-report.md"))
    if not all(r.ok for r in tester.results):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
