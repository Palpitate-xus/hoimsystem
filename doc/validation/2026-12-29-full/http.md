# HTTP 业务回归与并发写入 · 2026-12-29

[业务用例明细](http-cases.csv) · [并发响应及数据库终态](http-writes.csv) · [压测工具用例](benchmark-tests.csv)

| 复测范围 | 通过 | 失败 | 跳过 | 耗时 |
|---|---:|---:|---:|---:|
| HTTP 业务场景 | 190 | 0 | 0 | 26.13 秒 |
| 20 并发写入 | 13 | 0 | 0 | 31.60 秒 |
| 50 并发写入 | 13 | 0 | 0 | 30.07 秒 |
| 压测工具单测 | 69 | 0 | 0 | 53.53 秒 |

测试使用提交 `d4021f22` 的独立副本、临时 PostgreSQL 16.16 和合成数据。两个 API 服务依次启动，只监听本机回环地址，分别使用独立空库。HTTP 使用 Python 3.12.13、FastAPI 0.162.0、Uvicorn 0.54.0、SQLAlchemy 2.1.6。测试结束后已停止 API 和临时数据库。

## HTTP 业务场景

[用例脚本](../../../tests/api/test_all_endpoints.py) 通过单进程 API 串行请求 **163 个不同的方法与路径组合**。其中 172 项只断言业务码，10 项只断言 HTTP 状态，8 项同时断言两者。190 项均有显式断言。启动、建库与初始化合成数据的时间未计入上表。

| HTTP | 业务码 | 次数 | 核对内容 |
|---:|---:|---:|---|
| 200 | 200 | 133 | 正常请求 |
| 400 | 500 | 44 | 按预期拒绝的业务请求 |
| 400 | 400 | 1 | 验签缺少字段 |
| 401 | — | 2 | 未登录或令牌无效 |
| 422 | — | 8 | 参数校验未通过 |
| 501 | 501 | 2 | PostgreSQL 拒绝 SQLite 文件备份、恢复 |

逐项耗时以毫秒计，采用最近秩计算，P50 为 78，P95 为 263，P99 为 560。最慢一项是分诊台列表 `GET /api/triageDesk/getList`，耗时 1,225 毫秒。本轮与其他回归任务共用主机，每个场景只跑一次，分位数描述本组样本。

## 并发写入

[并发脚本](../../../fastapi_benchmark/concurrency_acceptance.py) 通过 4 个 API 工作进程和真实 HTTP 登录验证事务。每档创建新账号和独立业务对象，按场景同时放行 N 个写请求。验收逐项比较数据库终态及业务成功数，并检查有无 HTTP 5xx。上表计时取脚本的 `elapsed_seconds`，含合成数据准备、登录和数据库核对。

| 同时放行 | 竞争请求总数 | HTTP 200 | HTTP 400 | HTTP 409 | HTTP 5xx |
|---:|---:|---:|---:|---:|---:|
| 20 | 260 | 51 | 190 | 19 | 0 |
| 50 | 650 | 111 | 490 | 49 | 0 |
| 合计 | 910 | 162 | 680 | 68 | 0 |

11 组争用同一资源，每组仅 1 次成功。重复给药遭拒的请求返回 409，其余竞争失败的请求返回 400。另两组为并行退号和不同患者独立入院，每档所有请求均成功。下表的编号对应 [CSV](http-writes.csv) 中的场景编号，末尾的 20 或 50 表示并发档位。

| 编号 | 场景 | 两档均实测满足的终态 |
|---|---|---|
| C-01 | 抢最后一个号源 | 1 条预约，剩余 0 |
| C-02 | 同一患者重复预约 | 1 条预约，剩余 N−1 |
| C-03 | N 名患者并行取消 | N 条取消，恢复 N 个号源 |
| C-04 / C-05 | 线上和窗口分别重复挂号 | 各 1 条挂号，各剩余 N−1 |
| C-06 | 同一收费单重复下单 | 仅 1 条待支付订单 |
| C-07 / C-08 | 同一单据重复收款、退款 | 1 条支付转为已退，收费状态先为 1、后为 2 |
| C-09 | 多名患者争用一床 | 1 条在院记录，该床占用 |
| C-10 | N 名患者独立入院 | N 条在院记录，N 个不同住院号 |
| C-11 | 一名患者申请多床 | 仅 1 条在院记录、占用 1 床 |
| C-12 | 同一处方重复发药 | 总库存和批次均从 10 降至 9，出库和核验各 1 条 |
| C-13 | 同一记录扫码后重复给药 | 1 条给药完成、1 条执行完成 |

## 压测工具与重跑记录

[压测工具单测](../../../fastapi_benchmark/tests) 另用 Python 3.13.12、pytest 9.0.3、Locust 2.44.4、gevent 25.9.1 和该环境的 FastAPI 0.136.1，仅在隔离副本下运行工具测试。69 项通过，出现 5 条 gevent 多线程进程调用 fork 的弃用警告。

首次 HTTP 运行误用了 FastAPI 0.136.1，缺少权限检查依赖的 `iter_route_contexts`，17 项通过、173 项失败。切换到项目要求的版本后，重建空库并重跑全部 190 项。压测工具首次在副本中缺少 `doc/ai-prompts.json`，68 项通过、1 项失败。补齐同一提交中的提示词目录后重跑全部 69 项。表格与 CSV 均取完整复跑结果。

## AI 并发控制记录迁移后复测

提交 `9656f45d` 包含[迁移 `20261229_ai_gate_seed`](../../../fastapi_be/alembic/versions/20261229_ai_gate_seed.py)。本轮重新创建独立 PostgreSQL 16.16 实例，沿用[迁移测试](../../../fastapi_be/tests/test_db_migrate.py)的检查逻辑。两个旧库由 `45bda4e2` 的 `python -m app.db_migrate` 实际初始化到 `20261226_station_tasks`，各有七张空表。切换新版后逐库执行迁移，再执行一次。

| 临时库 | 初始条件 | 直接查询数据库的结果 |
|---|---|---|
| fresh | 新版初始化空库 | 七张表各有一条 `(gate_id, revision) = (1, 1)` |
| empty | 旧版七张表全空 | 普通 `create_schema` 后仍为空，迁移补齐七条 |
| old | 旧版仅手术表有 `(1, 7)` | 补齐六条，手术记录仍为 `(1, 7)`，行版本 `xmin` 保持 834 |
| adopt | 无 Alembic 版本，运维表缺行，手术版本设为 7 | 默认拒绝接管，明确设置 `MIGRATION_ADOPT_EXISTING=1` 后只补运维记录，保留手术版本 |

四个数据库最终均为 `20261229_ai_gate_seed`。重复执行后每张表仍只有一条记录，各行 `xmin` 保持不变。[17 次逐表查询](postgres-gates.csv)记录每次检查的 Alembic 版本以及各表的 `[gate_id, revision, xmin]`，`[]` 表示空表。另测院感和科研两张按需建行的表，第一次调用各自的加锁函数后均得到 `(1, 1)`，第二次仍只有一条。

新版业务复测使用另外两个临时空库。复现时将下方命令中的归档版本换为 `9656f45d`。HTTP 190 项全部通过，耗时 28.77 秒。20 和 50 并发各 13 组全部通过，分别耗时 25.66 秒和 24.63 秒。失败 0，跳过 0。逐条比较后，HTTP 状态和业务码、910 次竞争请求的状态分布及数据库终态均与首轮正式结果一致。两个业务库的七张表也各有一条 `(1, 1)`。本节数据未计入页首汇总。

## 复现

在仓库根目录用 Bash 执行。准备非 root 用户、PostgreSQL 16 命令行工具和两个 Python 环境。将 `API_PY` 指向安装了[后端依赖](../../../fastapi_be/requirements.lock)的 Python，`BENCH_PY` 指向另装了上述压测工具依赖的 Python。两者均使用绝对路径。端口 57849、57963、57964 须空闲。

```bash
set -euo pipefail
umask 077
: "${API_PY:?}" "${BENCH_PY:?}"
out=$(mktemp -d)
echo "$out"
git archive d4021f22 fastapi_be fastapi_benchmark tests/api docker-compose.yml doc/ai-prompts.json | tar -x -C "$out"
cd "$out"
export PGDATA="$out/pg" PGHOST=127.0.0.1 PGPORT=57849 PGUSER=http_runner
export PGPASSWORD=$("$API_PY" -c 'import secrets; print(secrets.token_hex(20))')
export SECRET_KEY=$("$API_PY" -c 'import secrets; print(secrets.token_urlsafe(48))')
export ENVIRONMENT=development SCHEDULER_ENABLED=false AUTO_CREATE_SCHEMA=false REDIS_URL=
export NO_PROXY=127.0.0.1,localhost
export PYTHONPATH="$out/fastapi_be"
initdb -D "$PGDATA" -U "$PGUSER" -A scram-sha-256 --pwfile=<(printf '%s\n' "$PGPASSWORD") --encoding=UTF8 --locale=C
echo "unix_socket_directories = ''" >> "$PGDATA/postgresql.conf"
pg_ctl -D "$PGDATA" -l "$out/db.log" -o "-h $PGHOST -p $PGPORT -c shared_buffers=64MB -c max_connections=110" -w start
stop_api() {
  if [[ -n ${api_pid:-} ]]; then
    kill "$api_pid" 2>/dev/null || true
    wait "$api_pid" || true
    unset api_pid
  fi
}
trap 'stop_api; pg_ctl -D "$PGDATA" -m fast -w stop' EXIT
start_api() {
  base="http://127.0.0.1:$1"
  "$API_PY" -m uvicorn app.main:app --host 127.0.0.1 --port "$1" --workers "$2" --no-access-log > "$out/api-$1.log" 2>&1 &
  api_pid=$!
  for attempt in {1..180}; do
    kill -0 "$api_pid"
    if [[ $(grep -c 'Application startup complete' "$out/api-$1.log") -ge $2 ]] && curl -fsS "$base/health/live"; then
      return 0
    fi
    sleep 1
  done
  return 1
}
createdb hoim_api_cases
createdb hoimsystem_benchmark
prefix="postgresql+psycopg2://$PGUSER:$PGPASSWORD@$PGHOST:$PGPORT"
export DATABASE_URL="$prefix/hoim_api_cases"
"$API_PY" tests/api/seed_cases.py
start_api 57963 1
HOIM_API_BASE="$base" HOIM_API_REPORT="$out/api-report" "$API_PY" tests/api/test_all_endpoints.py
stop_api
export DATABASE_URL="$prefix/hoimsystem_benchmark"
export BENCHMARK_DATABASE_URL="$DATABASE_URL" BENCHMARK_MODE=load
"$API_PY" fastapi_be/seed_default_accounts.py
start_api 57964 4
for n in 20 50; do
  "$API_PY" fastapi_benchmark/concurrency_acceptance.py --host "$base" --concurrency "$n" --output "$out/concurrent-$n.json"
done
stop_api
unset DATABASE_URL BENCHMARK_DATABASE_URL BENCHMARK_MODE PGHOST PGPORT PGUSER PGPASSWORD
cd fastapi_benchmark
PYTHONPATH="$out/fastapi_be:$PWD" "$BENCH_PY" -m pytest -q tests --junitxml="$out/bench-tests.xml"
```
