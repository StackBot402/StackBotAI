from __future__ import annotations

from pathlib import Path


def project_root() -> Path:
    """`marketplace-churn-report/` directory (parent of `src/`)."""
    return Path(__file__).resolve().parents[2]


def config_dir() -> Path:
    return project_root() / "config"
