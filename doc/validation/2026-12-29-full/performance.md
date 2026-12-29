# 混合读写负载复测 · 2026-12-29

两档各测 75 秒，共完成 **8,617 次请求**，其中写入 301 次，失败 0 次。[逐接口数据](latency.csv) · [并发写入终态](http.md)

## 正式窗口

[压测脚本](../../../fastapi_benchmark/run_load.py) 用请求总数除以测量和收尾的总秒数计算吞吐。延迟单位为毫秒，分位数取 Locust 直方图。仅统计正式窗口内发起的请求。HTTP 为 2xx 且响应 JSON 的业务码为 200 才计成功。

|用户数|请求|失败|失败率|请求/秒|均值|P50|P95|P99|最大值|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|20|2678|0|0.00%|35.65|56.87|46|130|200|314.66|
|50|5939|0|0.00%|79.00|114.91|88|250|420|1677.20|

|用户数|正式开始 UTC|准备秒|预热请求|预热失败|测量秒|收尾秒|预约目标余量|
|---|---:|---:|---:|---:|---:|---:|---:|
|20|01:39:25|49.50|26|0|75.001|0.115|2244|
|50|01:42:00|52.98|46|0|75.001|0.178|2153|

准备时间包括实际登录、查找写入目标和预热。两轮每秒记录的用户数均符合设定，所有在途请求已收尾，运行异常 0，预约目标未耗尽。

## 接口耗时

按 50 用户档的 P95 降序排列。六个业务列表均取首屏 20 条，分页参数见 CSV。

|方法与接口|20 用户请求|20 用户 P95|50 用户请求|50 用户 P95|50 用户 P99|
|---|---:|---:|---:|---:|---:|
|`POST /api/prescriptionManagement/create`|24|240|68|420|480|
|`POST /api/appointmentManagement/create`|59|190|150|350|480|
|`GET /api/prescriptionManagement/getList`|325|140|764|280|1200|
|`POST /api/log/getList`|105|130|227|260|420|
|`GET /api/log/stats`|80|130|143|260|350|
|`GET /api/chargeManagement/getList`|268|130|617|250|340|
|`GET /api/doctorManagement/getList`|508|120|1155|230|360|
|`GET /api/patientManagement/getList`|403|120|933|230|340|
|`GET /api/departmentManagement/getList`|715|100|1532|220|340|
|`GET /api/medicalRecord/getList`|191|110|350|220|340|

50 用户档中，**开处方的 P95 最高，为 420 毫秒**。处方列表的 P95 为 280 毫秒，P99 达 1,200 毫秒，明显高于同档其他接口。下一步可为处方列表分别记录连接池等待时间和 SQL 执行时间，再单独复测开方写入。

## 写入核对

每档均从同一份合成快照开始，新增记录在 API 停止后按表计数。写入请求取正式窗口，数据库增量还包含预热期间的写入。

|用户数|预约请求|开方请求|新增预约|新增处方|新增费用|
|---|---:|---:|---:|---:|---:|
|20|59|24|60|26|26|
|50|150|68|151|68|68|

## 环境与范围

- 提交 `7edc4401`，PostgreSQL 16.16，Python 3.12.13，FastAPI 0.162.0，Uvicorn 0.54.0。每次启动 4 个工作进程，单进程连接池最多保留 10 个连接，繁忙时可额外建立 10 个连接。临时库禁用单查询并行，最大连接数 110，共享缓冲区 64 MiB。
- [small 数据集](../../../fastapi_benchmark/benchmark_profiles.py)含 3 个科室、2 名医生、12 个排班、1,000 名患者、100 种药品，处方、收费、病历各 5,000 条。每轮登录 64 个合成患者账号，以及管理员和医生账号。
- [任务权重](../../../fastapi_benchmark/locust_final.py)为科室 20、医生 15、患者 12、处方 10、收费 8、病历 5、日志列表 3、日志统计 2、预约写入 2、处方写入 1。用户每次完成请求后等待 0.2 至 0.8 秒，实际同时在途的请求数随响应时间变化。
- 共用 48 逻辑 CPU、约 126 GiB 内存的 Linux 主机，数据库、API 和 Locust 同机，走回环网络。其他回归任务同期运行。每档只有一次短时测量，比较时需考虑主机负载、实际抽到的接口比例和写入样本量。持续负载稳定性、院内网络及模型推理延迟需另外测量。

### 资源采样

每隔约 3 秒从本次 API 工作进程和基准库的 `pg_stat_activity` 采样，按正式窗口过滤。平均 CPU 核数用四个工作进程累计 CPU 时间差除以采样时长计算。RSS 相加会重复计算共享页。除 CPU 和样本数外均为采样峰值，瞬时峰值可能落在相邻采样点之间。

|用户数|采样点|平均 CPU 核|API RSS MiB|连接|活跃连接|等锁连接|事务秒|主机一分钟负载|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|20|25|0.92|1296.0|22|5|1|1.39|63.6|
|50|25|1.97|1313.7|47|20|0|2.33|55.9|

## 复跑

在仓库根目录使用 Bash 和非 root 用户。安装 PostgreSQL 16 工具，准备带[后端依赖](../../../fastapi_be/requirements.lock)的 Python 3.12 和带 Locust 2.44.4、gevent 25.9.1、PyJWT 2.12.1、Requests 2.33.1、SQLAlchemy 2.0.49 的 Python 3.13，分别把绝对路径设为 `API_PY` 和 `LOCUST_PY`。确认端口 57869 和 57984 空闲后运行。以下命令创建独立临时数据库，各档之间从相同的初始快照复制新库。

```bash
set -euo pipefail
umask 077
: "${API_PY:?}" "${LOCUST_PY:?}"
out=$(mktemp -d)
echo "$out"
git archive 7edc4401 fastapi_be fastapi_benchmark | tar -x -C "$out"
cd "$out"
export PGDATA="$out/pg" PGHOST=127.0.0.1 PGPORT=57869 PGUSER=http_runner
export PGPASSWORD=$("$API_PY" -c 'import secrets; print(secrets.token_hex(20))')
export SECRET_KEY=$("$API_PY" -c 'import secrets; print(secrets.token_urlsafe(48))')
export ENVIRONMENT=development AUTO_CREATE_SCHEMA=false SCHEDULER_ENABLED=false REDIS_URL=
export NO_PROXY=127.0.0.1,localhost DB_POOL_SIZE=10 DB_MAX_OVERFLOW=10
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1
initdb -D "$PGDATA" -U "$PGUSER" -A scram-sha-256 --pwfile=<(printf '%s\n' "$PGPASSWORD") --encoding=UTF8 --locale=C
echo "unix_socket_directories = ''" >> "$PGDATA/postgresql.conf"
pg_ctl -D "$PGDATA" -l "$out/db.log" -o "-h $PGHOST -p $PGPORT -c shared_buffers=64MB -c max_connections=110 -c max_parallel_workers_per_gather=0" -w start
stop_api() {
  if [[ -n ${api_pid:-} ]]; then
    kill "$api_pid" 2>/dev/null || true
    wait "$api_pid" || true
    unset api_pid
  fi
}
trap 'stop_api; pg_ctl -D "$PGDATA" -m fast -w stop' EXIT
createdb hoimsystem_benchmark
export BENCHMARK_DATABASE_URL="postgresql+psycopg2://$PGUSER:$PGPASSWORD@$PGHOST:$PGPORT/hoimsystem_benchmark"
export DATABASE_URL="$BENCHMARK_DATABASE_URL" BENCHMARK_MODE=load BENCHMARK_PROFILE=small
BENCHMARK_RESET_CONFIRM=hoimsystem_benchmark nice -n 7 "$API_PY" fastapi_benchmark/init_benchmark_data.py --profile small
(cd fastapi_be && MIGRATION_ADOPT_EXISTING=1 nice -n 7 "$API_PY" -m app.db_migrate)
psql -v ON_ERROR_STOP=1 -d hoimsystem_benchmark -c 'ANALYZE'
createdb -T hoimsystem_benchmark hoim_load_template
cd fastapi_benchmark
for n in 20 50; do
  if [[ $n == 50 ]]; then
    psql -v ON_ERROR_STOP=1 -d postgres -c 'ALTER DATABASE hoimsystem_benchmark RENAME TO after20'
    createdb -T hoim_load_template hoimsystem_benchmark
  fi
  log="$out/api-$n.log"
  nice -n 7 "$API_PY" -m uvicorn run_benchmark:app --host 127.0.0.1 --port 57984 --workers 4 --no-access-log > "$log" 2>&1 &
  api_pid=$!
  for attempt in {1..150}; do
    kill -0 "$api_pid"
    if [[ $(grep -c 'Application startup complete' "$log") -eq 4 ]]; then break; fi
    sleep 1
  done
  [[ $(grep -c 'Application startup complete' "$log") -eq 4 ]]
  nice -n 7 "$LOCUST_PY" run_load.py --host http://127.0.0.1:57984 --users "$n" --seconds 75 --output "$out/small-$n"
  stop_api
done
```

[初始化脚本](../../../fastapi_benchmark/init_benchmark_data.py) 会重建测试表。上方的接管开关只对刚创建的合成基准库生效。核对各档 `setup.json` 的预热结果、`history.csv` 的用户数、`result.json` 的时长和未结请求，以及 `failure-details.json` 的失败明细。
