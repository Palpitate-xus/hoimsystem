"""Check every role against a private browser build and fresh local database."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))

from isolated_his import isolated_his  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--identity", action="store_true", help="Run the real multi-tab SSO and IAM workflow")
    args = parser.parse_args()
    script = "test-identity.js" if args.identity else "test-pages.js"
    frontend = ROOT / "vue3-new-ui/dist"
    output = Path(
        os.environ.get("PAGE_REPORT", ROOT / ".local-preview/roles")
    ).resolve()
    if not (frontend / "index.html").is_file():
        raise SystemExit("Run npm run build in vue3-new-ui before checking routes.")
    with isolated_his(frontend=frontend) as (base, _):
        from seed_default_accounts import seed_default_accounts

        seed_default_accounts()
        subprocess.run(
            ["node", str(HERE / script)],
            cwd=ROOT,
            env={
                **os.environ,
                "E2E_BASE_URL": base.removesuffix("/api"),
                "PAGE_REPORT": str(output),
            },
            check=True,
        )


if __name__ == "__main__":
    main()
