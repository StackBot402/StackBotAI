from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from src.utils.paths import config_dir


def load_yaml(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as f:
        data = yaml.safe_load(f)
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise ValueError(f"Expected mapping at root of {path}")
    return data


def load_rules(path: Path | None = None) -> dict[str, Any]:
    return load_yaml(path or config_dir() / "rules.yaml")


def load_marketplace_plans(path: Path | None = None) -> dict[str, Any]:
    return load_yaml(path or config_dir() / "marketplace_plans.yaml")


def load_seasonal_sellers(path: Path | None = None) -> dict[str, Any]:
    return load_yaml(path or config_dir() / "seasonal_sellers.yaml")
