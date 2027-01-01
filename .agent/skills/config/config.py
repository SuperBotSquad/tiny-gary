"""
config.py - lets skills that `import config` use the config skill.

Several skills find their settings by walking up the folder tree until they
see a `config.py`, then calling `config.get(name)` / `config.set(name, value)`.
This file is that `config.py`. It adds nothing of its own: every call goes to
`get_config.py` beside it, which reads and writes files in `<root>/config/`.

One difference from `get_config.get`: a missing config raises FileNotFoundError
here, because the skills that import this file report a missing config that way.
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

import get_config  # noqa: E402

exists = get_config.exists
set = get_config.set


def get(name):
    """Return the contents of config `name`. Raises FileNotFoundError if it does not exist."""
    if not get_config.exists(name):
        raise FileNotFoundError(f"Config {name!r} not found in {get_config.CONFIG_DIR}")
    return get_config.get(name)
