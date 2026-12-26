# 性能优化指南

[2026-12-26 性能实测](validation/2026-12-26-full/performance.md)包含三档混合负载、分位耗时、资源采样和中断分析。[并发写入测试](validation/2026-12-26-full/concurrency.md)覆盖号源、收费、床位、发药与给药。

> 本文档汇总后端、前端、数据库的性能优化方法，按"识别 → 测量 → 优化"流程组织。

2026-10-27 的[完整系统测量](validation/2026-10-27/README.md)覆盖三档数据、17 轮负载及 PostgreSQL CPU 单项对照。API/数据库各 4 核时，大档 100 用户持续 5 分钟完成 44,454 请求、零失败、P95 520ms；200/300 用户分别出现库存锁和连接池超时。逐轮数据见[实测表](validation/2026-10-27/load-original-17-rounds.md)。下文目标需要结合该容量边界及实际部署重新验证。

生产构建另测 5 页、30 次真实导航，本机冷浏览器缓存 FCP 中位数 532–860ms，业务内容可用中位数 650–1,538ms；[原始指标](validation/2026-10-27/production-browser-performance.json)保留暖缓存、LCP、TTFB、长任务和共享环境边界。

---

## 一、性能指标

### 1.1 关键指标

> 下列数值是待部署验证的工程目标，不是当前实测基线，也不构成 SLA。

| 维度 | 指标 | 目标 |
|:----:|:----|:----:|
| 后端 API | P50 响应时间 | < 50ms |
| 后端 API | P95 响应时间 | < 200ms |
| 后端 API | P99 响应时间 | < 500ms |
| 后端 API | 错误率 | < 0.1% |
| 后端 API | 单实例 QPS | ≥ 1000 |
| 数据库 | 慢查询（>100ms） | < 1% |
| 前端 | 首屏加载（FCP） | < 1.5s |
| 前端 | 交互响应（INP） | < 200ms |
| 前端 | bundle 大小 | < 1MB（gzip 后） |

---

## 二、后端性能优化

### 2.1 识别瓶颈

#### 启用 SQL 日志

```python
# 临时打开（仅调试用）
import logging
logging.basicConfig()
logging.getLogger('sqlalchemy.engine').setLevel(logging.INFO)
```

#### 用 cProfile

```python
import cProfile
import pstats

profiler = cProfile.Profile()
profiler.enable()

# ... 业务代码 ...

profiler.disable()
stats = pstats.Stats(profiler).sort_stats('cumulative')
stats.print_stats(30)
```

#### 用 APM 工具

生产环境推荐：
- [py-spy](https://github.com/benfred/py-spy) — 采样式 profiler，无侵入
- [OpenTelemetry](https://opentelemetry.io/) — 分布式追踪
- [Sentry](https://sentry.io/) — 错误 + 性能监控

### 2.2 数据库查询优化

#### N+1 查询问题

❌ **典型反模式**：
```python
patients = db.query(Patient).all()  # 1 次查询
for p in patients:
    print(p.doctor.name)  # 每次都查一次 doctor，共 N 次
```

✅ **修复**：用 `joinedload` 预加载
```python
from sqlalchemy.orm import joinedload

patients = db.query(Patient).options(joinedload(Patient.doctor)).all()
```

#### 加索引

```python
# models.py
class Patient(Base):
    patient_id = Column(Integer, primary_key=True)
    identity = Column(String(18), index=True)        # 单列索引
    phone = Column(String(20), index=True)

    __table_args__ = (
        Index('idx_name_phone', 'name', 'phone'),    # 联合索引
    )
```

**何时加索引：**
- WHERE 子句中频繁出现的字段
- ORDER BY 字段
- JOIN 字段（外键）

**何时不加：**
- 唯一值很少的字段（如 `status`，只有 0-4 几个值）
- 写多读少的表（索引拖慢写入）

#### 避免大表全扫描

```python
# ❌ 不好：可能扫描百万行
patients = db.query(Patient).all()

# ✅ 加分页
page_size = 20
patients = db.query(Patient).offset(0).limit(page_size).all()

# ✅ 用过滤条件
patients = db.query(Patient).filter(Patient.create_time > yesterday).limit(100).all()
```

#### 只查需要的字段

```python
# ❌ 查全部字段
patients = db.query(Patient).all()

# ✅ 只查需要的
from sqlalchemy import select
result = db.execute(
    select(Patient.patient_id, Patient.name).where(...)
).all()
```

### 2.3 接口层优化

#### 分页参数

高增长业务列表应支持服务端分页，低基数主数据可保留全量选择器：
```python
@router.get("/list")
def list_xxx(page: int = 1, page_size: int = 20, db: Session = Depends(get_db)):
    query = db.query(Xxx)
    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    return {"code": 200, "data": {"list": items, "total": total}}
```

#### 避免重复计算

```python
# ❌ 每次请求都重新计算
@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db)):
    today_count = db.query(...).filter(...).count()  # 慢查询
    return {"count": today_count}

# ✅ 加缓存
from functools import lru_cache

@lru_cache(maxsize=1)
def get_today_count_cached():
    # ... 1 分钟缓存
    pass
```

跨实例缓存可复用生产 Compose 中的 Redis，但必须先定义失效策略；当前 Redis 主要承担临床事件广播与短期回放，不缓存患者临床记录。

### 2.4 异步与并发

#### 同步 → 异步

```python
# 同步（阻塞）
@router.get("/data")
def get_data():
    result = requests.get("https://api.example.com").json()  # 阻塞
    return result

# 异步
@router.get("/data")
async def get_data():
    async with httpx.AsyncClient() as client:
        response = await client.get("https://api.example.com")
    return response.json()
```

#### 并发外部调用

```python
import asyncio
import httpx

async def get_combined_data():
    async with httpx.AsyncClient() as client:
        # 并发，而不是串行
        results = await asyncio.gather(
            client.get("https://api1.com"),
            client.get("https://api2.com"),
        )
    return [r.json() for r in results]
```

### 2.5 生产部署优化

#### 使用 Gunicorn + Uvicorn

```bash
# 工作进程数 = (CPU 核数 × 2) + 1
gunicorn app.main:app \
  -w 4 \
  -k uvicorn_worker.UvicornWorker \
  --worker-connections 1000 \
  --bind 0.0.0.0:8000
```

#### 启用 Gzip 压缩

```python
from fastapi.middleware.gzip import GZipMiddleware

app.add_middleware(GZipMiddleware, minimum_size=1000)
```

#### 数据库连接池

```python
# database.py
engine = create_engine(
    DATABASE_URL,
    pool_size=20,           # 连接池大小
    max_overflow=10,        # 超额连接数
    pool_pre_ping=True,     # 自动检测断连
    pool_recycle=3600,      # 1小时后回收连接
)
```

---

## 三、前端性能优化

### 3.1 识别瓶颈

#### Chrome DevTools

- **Lighthouse**：综合评分，找出问题
- **Performance** 面板：分析具体页面加载
- **Network** 面板：看请求耗时和大小
- **Coverage** 面板：找未使用的代码

#### 关键指标

```javascript
// 在浏览器控制台运行
console.log({
  FCP: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
  LCP: performance.getEntriesByType('largest-contentful-paint').slice(-1)[0]?.startTime,
  TTI: performance.timing.domInteractive - performance.timing.navigationStart,
});
```

### 3.2 减小 bundle 体积

#### 路由懒加载（已开启）

```javascript
// router/index.js
{
  path: 'patient',
  component: () => import('@/views/patient/index.vue'),  // 懒加载
}
```

#### 按需引入

```javascript
// ❌ 全量引入
import _ from 'lodash';

// ✅ 按需
import debounce from 'lodash/debounce';

// ✅ 用原生
const debounce = (fn, delay) => { /* 简易实现 */ };
```

#### 分析 bundle

```bash
# 安装分析工具
npm install -D webpack-bundle-analyzer

# 修改 rspack.config.js 添加 analyzer
```

### 3.3 优化首屏

#### 启用 Gzip（Nginx）

```nginx
gzip on;
gzip_types text/plain application/javascript application/json text/css text/xml;
gzip_min_length 1024;
gzip_comp_level 6;
```

#### 静态资源 CDN

```html
<!-- 把 element-plus、vue 等放 CDN -->
<link rel="stylesheet" href="https://unpkg.com/element-plus/dist/index.css" />
<script src="https://unpkg.com/vue@3.4/dist/vue.global.prod.js"></script>
```

#### 预加载关键资源

```html
<link rel="preload" href="/api/login" as="fetch" />
```

### 3.4 列表渲染优化

#### 虚拟滚动（大列表）

```vue
<!-- Element Plus el-table-v2 支持虚拟滚动 -->
<el-table-v2
  :data="hugeList"
  :columns="columns"
  :height="600"
/>
```

#### 分页 + 服务端排序

不要一次性渲染 10000 行，用分页。

#### v-show 而非 v-if（频繁切换）

```vue
<!-- 频繁切换用 v-show -->
<el-dialog v-show="visible" />

<!-- 偶尔显示用 v-if -->
<el-dialog v-if="visible" />
```

### 3.5 图片优化

```vue
<!-- 加 loading="lazy" -->
<img src="..." loading="lazy" />

<!-- 用现代格式 -->
<picture>
  <source srcset="image.webp" type="image/webp" />
  <img src="image.jpg" />
</picture>
```

---

## 四、数据库优化

### 4.1 慢查询定位

#### PostgreSQL

```sql
-- 开启慢查询日志
ALTER SYSTEM SET log_min_duration_statement = 1000;  -- 1秒以上
SELECT pg_reload_conf();

-- 查询当前活跃 SQL
SELECT pid, query, state, age(now(), query_start) AS duration
FROM pg_stat_activity
WHERE state = 'active'
ORDER BY duration DESC;

-- 查询慢 SQL（需要 pg_stat_statements 扩展）
SELECT query, calls, total_exec_time, mean_exec_time
FROM pg_stat_statements
ORDER BY mean_exec_time DESC
LIMIT 10;
```

#### EXPLAIN ANALYZE

```sql
EXPLAIN ANALYZE
SELECT * FROM hoimsystem_patient WHERE name LIKE '%张%';

-- 看输出：
-- Seq Scan = 全表扫描 ⚠️
-- Index Scan = 用了索引 ✅
-- Nested Loop = 嵌套循环（可能很慢）
-- Hash Join = 哈希连接（数据量大时好）
```

### 4.2 索引优化

#### 查找缺失的索引

```sql
-- PostgreSQL: 找出未被索引的外键
SELECT
  tc.table_schema, tc.table_name, kc.column_name
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kc
  ON tc.constraint_name = kc.constraint_name
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND NOT EXISTS (
    SELECT 1 FROM pg_indexes pi
    WHERE pi.tablename = tc.table_name
      AND pi.indexdef LIKE '%' || kc.column_name || '%'
  );
```

#### 删除冗余索引

```sql
-- 找出未使用的索引
SELECT schemaname, tablename, indexname, idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0;
```

### 4.3 表设计优化

#### 分区表（大表）

```sql
-- 按月分区
CREATE TABLE hoimsystem_operation_log (
  log_id BIGSERIAL,
  create_time TIMESTAMP NOT NULL,
  ...
) PARTITION BY RANGE (create_time);

CREATE TABLE hoimsystem_operation_log_202605 PARTITION OF hoimsystem_operation_log
  FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');
```

#### 冷热数据分离

将历史数据归档到独立表：
```sql
CREATE TABLE hoimsystem_appointment_archive AS
SELECT * FROM hoimsystem_appointment WHERE create_time < '2025-01-01';

DELETE FROM hoimsystem_appointment WHERE create_time < '2025-01-01';
```

---

## 五、缓存策略

### 5.1 当前 Redis 使用边界

生产 Compose 已引入 Redis，用于跨 worker/副本的临床事件发布订阅、最近 500 条事件回放和就绪探针。Redis 不是真实业务记录的主存储；服务不可用时事件降级为当前 worker 内存广播，业务事务仍以 PostgreSQL 为准。

以下读缓存场景可在测量后考虑：

- 接口 QPS > 100 但数据变化少（如字典、配置）
- 复杂计算结果（如报表）
- 低敏感度、允许短暂陈旧的参考数据

### 5.2 缓存示例（规划）

```python
import redis
import json

redis_client = redis.Redis(host='localhost', port=6379, db=0)

@router.get("/config/getList")
def get_config_list(db: Session = Depends(get_db)):
    cache_key = "config:list"
    cached = redis_client.get(cache_key)
    if cached:
        return json.loads(cached)

    data = db.query(Config).all()
    result = {"code": 200, "data": [c.to_dict() for c in data]}

    # 缓存 5 分钟
    redis_client.setex(cache_key, 300, json.dumps(result))
    return result
```

### 5.3 缓存失效

更新数据时主动失效：
```python
@router.post("/config/update")
def update_config(req: ConfigUpdateRequest, db: Session = Depends(get_db)):
    # ... 更新数据库
    redis_client.delete("config:list")  # 失效缓存
    return {"code": 200}
```

---

## 六、压力测试

### 6.1 使用 wrk

```bash
# 安装
brew install wrk          # Mac
apt install wrk           # Ubuntu

# 测试
wrk -t12 -c400 -d30s http://localhost:8000/

# -t12: 12 个线程
# -c400: 400 个并发连接
# -d30s: 持续 30 秒
```

### 6.2 使用 Locust

项目基准测试应使用 `fastapi_benchmark/docker-compose.yml` 启动隔离的
PostgreSQL、4 个 Gunicorn worker 和一次性初始化器，再运行
`locust_final.py` 或 `locust_readonly_pool.py`。脚本会在开测前实时登录，
不得使用仓库中的固定 token 文件。混合场景分别使用管理员、医生和患者身份，
所有请求同时校验 HTTP 状态和业务 `code`。

完整初始化、启动和执行命令见
[README 性能测试](../README.md#performance-benchmark)。

---

## 七、当前性能基线

截至 2026-09-03，项目已有可复现的 PostgreSQL 基准环境，但尚无在目标硬件上可发布的容量基线。README 中旧的
`~67 req/s`、延迟和并发建议基于 `StaticPool` 旧配置；本指南此前记录的
`~3000 QPS` 缺少可复现的同版本、硬件和负载证据，现一并撤回。

重新发布基线时必须记录提交 SHA、CPU/内存、Python 与依赖版本、数据库及连接池、
数据规模、用户数、spawn rate、预热和持续时间、角色与任务权重、成功/失败请求数，
以及 P50/P95/P99。PostgreSQL 数值必须来自独立实测，不得由 SQLite 结果外推。

---

## 八、性能优化清单

当前已落地：

- [x] PostgreSQL 有界连接池、连接回收、预检查和语句超时
- [x] 高频临床/收费/审计组合索引与 Alembic 迁移
- [x] 高增长核心列表分页，处方、收费、入院、病案、签到、报表等 N+1 回归测试
- [x] 日运营指标预聚合，避免仪表盘反复扫描交易表
- [x] 路由懒加载、Element Plus 与 ECharts 按需引入、本地 bundle 预算检查
- [x] GZip、流式导出、单次 JSON 序列化和请求时延指标
- [x] 隔离 PostgreSQL 基准、分级数据规模、运行时认证和业务成功断言

持续检查项：

- [ ] 在目标硬件定期记录慢查询、P95/P99、连接池等待和数据库锁竞争
- [ ] 根据真实查询计划调整索引，避免无数据依据地继续加索引
- [ ] 对仍会增长的业务列表补齐前端分页交互
- [ ] 只对可容忍陈旧的数据引入缓存并演练失效

---

## 九、性能基准测试

当前基准配置、有效性说明和复现命令见：

- [中文 README § 性能测试](../README.md#performance-benchmark)
- [English README § Performance Benchmark](../README.en.md#performance-benchmark)

旧基准结果已失效；新的 PostgreSQL 数据需在记录硬件、提交 SHA 和数据配置后再发布。

---

## 十、参考资料

- [FastAPI Performance](https://fastapi.tiangolo.com/deployment/concepts/)
- [SQLAlchemy Performance](https://docs.sqlalchemy.org/en/20/faq/performance.html)
- [Vue 3 Performance](https://vuejs.org/guide/best-practices/performance.html)
- [Web Vitals](https://web.dev/vitals/)

## 2026-10-28 持续负载复验

本轮在已有大档历史数据外增加 50 万条审计日志，并保留数据库 4 CPU / 4 GiB、API 4 CPU / 4 GiB 与 4 个 worker。科室查询改为批量取主任与院区；日志计数合并，排名查询使用覆盖索引。

100 用户 60 秒单轮 SQL 对照中，吞吐从 89.4 增至 110.6 RPS，P95 从 1.5 秒降至 1.2 秒。持续测试另用 `soak` 配置：100 用户 30 分钟完成 164,311 次请求，6 次开方请求因库存写门闩保护返回 503；70 用户 10 分钟完成 45,602 次请求，无失败。所有失败均计入，没有通过扩大锁超时或取消事务保护掩盖压力。

两轮均未发现负库存、重复有效预约、孤立处方明细或孤立费用。较长测试使用不同规模的审计日志和排班，不能直接用短测 RPS 推算生产容量；完整分位数、资源采样与证据摘要见 [优化验证报告](validation/2026-10-28-optimization.md)。
