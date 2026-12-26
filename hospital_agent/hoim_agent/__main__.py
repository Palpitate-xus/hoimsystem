import asyncio
import logging
import sys

from .gateway import Settings
from .server import DESCRIPTIONS, serve


def main() -> int:
    # The transport may log malformed client payloads. Only our minimal audit is needed here.
    logging.disable(logging.CRITICAL)
    try:
        settings = Settings.load(set(DESCRIPTIONS))
    except (KeyError, ValueError):
        print("HOIM host configuration is incomplete or invalid.", file=sys.stderr)
        return 2
    asyncio.run(serve(settings))
    return 0


if __name__ == "__main__":
    sys.exit(main())
