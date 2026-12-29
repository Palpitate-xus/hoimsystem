# FastAPI 后端全量测试

主跑版本 `d4021f22b822`，迁移修复复测版本 `623c18d95f15`。主跑时间为 2026-12-29 01:20:36 至 01:52:25（UTC）。[逐例结果](backend.csv)按 pytest 节点编号去重，覆盖 `fastapi_be/tests` 的 727 个文件。

| 执行范围 | 收集 | 通过 | 跳过 | 失败或错误 |
| --- | ---: | ---: | ---: | ---: |
| 主跑，默认 SQLite 内存库 | 15,109 | 15,029 | 80 | 0 |
| PostgreSQL 专项，复跑主跑中跳过的数据库用例 | 75 | 75 | 0 | 0 |
| 迁移修复复测，1,028 项重跑、3 项新增 | 1,031 | 1,031 | 0 | 0 |
| 合并后 | **15,112** | **15,107** | **5** | **0** |

主跑从启动至退出共 31 分 49 秒，pytest 计时 1,889.48 秒、汇总 1,565 条警告。PostgreSQL 专项与主跑并行，pytest 计时 77.75 秒。迁移修复整组复测用时 779.94 秒，pytest 汇总 17 条警告。CSV 保留所属提交、主跑和最终结果，毫秒数来自 JUnit 的单项耗时，包含测试夹具的准备和清理。

## 覆盖与跳过

主跑和复测分别使用对应提交的独立源码副本。测试覆盖业务接口、权限、数据库迁移、工作站、AI 任务、模拟模型交互和 MCP 契约。MCP 契约测试逐条核对目录与 1,098 个路由的映射、请求参数、模型引用和文件类型。Agent 调用与审批链路见 [HIS 工作流 MCP 验证](mcp.md)。

PostgreSQL 16.16 专项包括 SQL JSON 和文本表达式 37 条、行计数与锁 6 条、写入互斥 6 条、手术事务 5 条、原生任务标记 15 条、窗口挂号并发 4 条、库存锁超时 2 条。测试在回环地址使用一次性实例、独立账号和合成数据，结束后已停库。

| 未执行的真实模型测试 | 数量 | 需要提供 |
| --- | ---: | --- |
| 影像模型和预处理推理 | 2 | `HOIM_IMAGING_REAL_MODEL` 对应的模型文件 |
| 影像、心电、语音注册到真实 CPU 推理 | 3 | `HOIM_IMAGING_REAL_MODEL_DIR`、`HOIM_ECG_REAL_MODEL_DIR`、`HOIM_SPEECH_REAL_MODEL_DIR` 对应的模型目录 |

本次已安装模型运行时，未配置上述本地权重。配置后可按[专用模型测试说明](../../testing.md#专用模型与可选运行时)补跑。

## 耗时分析

耗时最长的 3 项均需构造多条业务记录并复核队列或数据一致性。以下秒数表示整条自动化用例的执行时间，接口响应时延见[本轮性能报告](performance.md)。

| 测试文件与用例 | 秒 |
| --- | ---: |
| `tests/test_ai_native_damaged_phase_queue.py::test_129_actual_claimed_variable_tasks_with_damaged_queued_status_cannot_starve_later_work` | 800.02 |
| `tests/test_ai_supply_pipeline.py::test_real_336_originals_both_horizons_queue_native_results_and_frozen_audit` | 584.44 |
| `tests/test_ai_research_cohort_queue_progress.py::test_actual_128_erased_research_artifacts_do_not_starve_two_later_valid_jobs` | 259.07 |

## 执行记录

- 第一次以 727 个文件名逐项传参，收集阶段持续占用 CPU，未开始执行用例。改为收集 `tests` 目录，用 8 个 worker 按文件调度，历史耗时高的文件优先执行。
- 第一次 PostgreSQL 专项的 75 项断言通过，5 次清理临时 schema 时返回锁槽耗尽。临时实例的 `max_connections` 为 32，将 `max_locks_per_transaction` 从 64 调至 512 后，在全新实例上重新执行全部 75 项，断言和清理均通过。
- 新建库与升级库的 AI 并发控制表初始化方式存在差异。修复后重新收集全部 15,112 项，复测引用 Alembic、迁移版本、建表、默认账号初始化和应用生命周期的测试文件，并复核 MCP 契约。新增 3 项分别验证新库初始化、旧库空表修复、补齐缺失记录且保留原有修订号。
- 迁移复测首次执行在 455 项通过后收到 SIGTERM，未生成完整 JUnit。已使用相同源代码和用例清单重新执行整组 1,031 项，首次进度未计入结果。
- 逐条比对收集清单、主跑 JUnit、两组复测 JUnit 和 CSV，最终无遗漏、无额外节点、无重复。

## 复现

使用 Python 3.12.13、pytest 9.2.0 和 pytest-xdist 3.8.0。按[测试指南](../../testing.md)准备后端与可选模型运行时，进入 `fastapi_be`。下列命令使用内置文件调度，测试范围相同，执行顺序可不同。

```bash
export ENVIRONMENT=development DATABASE_URL='sqlite:///:memory:'
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1
export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_DATASETS_OFFLINE=1
unset HOIM_TEST_POSTGRES_URL HOIM_TEST_POSTGRES_DDL_URL
python -m pytest tests --collect-only -q
python -m pytest tests -n 8 --dist loadfile --no-loadscope-reorder \
  -v --tb=short --disable-warnings --durations=30 --maxfail=0 --junitxml=backend.xml
```

在迁移修复版本运行以下命令，可从 CSV 选择同一组 78 个文件单独复测。

```bash
python - <<'PY'
import csv
import subprocess
import sys

with open("../doc/validation/2026-12-29-full/backend.csv", encoding="utf-8-sig") as source:
    files = {row["文件"] for row in csv.DictReader(source) if row["结果版本"] == "623c18d95f15"}
assert len(files) == 78
subprocess.run([sys.executable, "-m", "pytest", "-n", "0", "--junitxml=recheck.xml", *sorted(files)], check=True)
PY
```

另建本机专用空库 `hoimsystem_benchmark`，测试账号拥有该库建表和创建 schema 的权限。将 `HOIM_TEST_POSTGRES_URL` 设为该库的 SQLAlchemy 连接串。以下命令先建立 6 张写入锁表，再从本次 CSV 取出 PostgreSQL 节点逐一运行。

```bash
export HOIM_TEST_POSTGRES_DDL_URL="$HOIM_TEST_POSTGRES_URL"
python - <<'PY'
import csv
import os
from pathlib import Path
import subprocess
import sys

from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url
from app.ai.charge_reconciliation_models import AIChargeWriteGate
from app.ai.coding_evidence_models import AICodingWriteGate
from app.ai.infection_cluster_models import AIInfectionWriteGate
from app.ai.inventory_native_source_models import AIInventoryWriteGate
from app.ai.research_cohort_models import AIResearchWriteGate
from app.ai.satisfaction_models import AISatisfactionWriteGate

url = make_url(os.environ["HOIM_TEST_POSTGRES_URL"])
if url.get_backend_name() != "postgresql" or url.host != "127.0.0.1" or url.database != "hoimsystem_benchmark":
    raise SystemExit("请指定本机专用测试库")
engine = create_engine(url)
if inspect(engine).get_table_names():
    raise SystemExit("请使用新建空库")
for model in (AIChargeWriteGate, AICodingWriteGate, AIInfectionWriteGate,
              AIInventoryWriteGate, AIResearchWriteGate, AISatisfactionWriteGate):
    model.__table__.create(engine)
engine.dispose()
report = Path("../doc/validation/2026-12-29-full/backend.csv")
with report.open(encoding="utf-8-sig") as stream:
    nodes = [row["文件"] + "::" + row["用例"] for row in csv.DictReader(stream)
             if row["运行环境"].startswith("PostgreSQL")]
assert len(set(nodes)) == len(nodes) == 75
subprocess.run([sys.executable, "-m", "pytest", "-n", "0", "--junitxml=postgres.xml", *nodes], check=True)
PY
```

### 结果校验

| 对象 | SHA-256 |
| --- | --- |
| 排序后的节点编号，UTF-8，每行一个并以 LF 结束 | `60d1003794b1d313f5d77a1eac4d382bb899c1251e162886092145eec47a12ea` |
| [backend.csv](backend.csv) | `ff0bc88e76061f8ac0d55187dd8b4070751303d11f6550acbd44c4b263b38249` |
