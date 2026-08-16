"""Assemble `marketplace_churn_report.xlsx` with formatting and validations."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils.dataframe import dataframe_to_rows
from openpyxl.worksheet.datavalidation import DataValidation

from src.utils.config import load_rules


def _autosize_columns(ws: Any, max_width: float = 45.0) -> None:
    if ws.max_row < 1:
        return
    for col in ws.columns:
        letter = col[0].column_letter
        length = max(len(str(c.value or "")) for c in col)
        ws.column_dimensions[letter].width = min(max_width, max(12, length + 2))


def write_workbook(
    path: Path,
    *,
    seller_reference: pd.DataFrame,
    churn_risk: pd.DataFrame,
    churned_log: pd.DataFrame,
    rules_text: str,
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    wb = Workbook()
    # Order: Churn Risk, Churned Log, Seller Reference, Rules
    ws_risk = wb.active
    ws_risk.title = "Churn Risk"
    ws_churned = wb.create_sheet("Churned Log")
    ws_ref = wb.create_sheet("Seller Reference")
    ws_rules = wb.create_sheet("Rules & Definitions")

    def write_df(ws: Any, df: pd.DataFrame) -> None:
        for r in dataframe_to_rows(df, index=False, header=True):
            ws.append(r)
        ws.freeze_panes = "A2"
        hdr = Font(bold=True)
        for cell in ws[1]:
            cell.font = hdr
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        _autosize_columns(ws)

    write_df(ws_risk, churn_risk)
    write_df(ws_churned, churned_log)
    write_df(ws_ref, seller_reference)

    ws_rules.cell(row=1, column=1, value=rules_text)
    ws_rules.cell(row=1, column=1).alignment = Alignment(wrap_text=True, vertical="top")
    ws_rules.column_dimensions["A"].width = 110

    rules = load_rules()
    action_opts = (
        rules.get("manual_columns", {})
        .get("churn_risk", {})
        .get("action_taken_dropdown", [])
    )
    if action_opts and "Action Taken" in churn_risk.columns:
        col_idx = list(churn_risk.columns).index("Action Taken") + 1
        letter = ws_risk.cell(row=1, column=col_idx).column_letter
        dv = DataValidation(
            type="list",
            formula1=f'"{",".join(action_opts)}"',
            allow_blank=True,
        )
        dv.error = "Choose an action from the list."
        ws_risk.add_data_validation(dv)
        dv.add(f"{letter}2:{letter}1048576")

    cause_codes = rules.get("cause_codes", [])
    if cause_codes and "Cause Code" in churned_log.columns:
        cidx = list(churned_log.columns).index("Cause Code") + 1
        letter = ws_churned.cell(row=1, column=cidx).column_letter
        dv2 = DataValidation(
            type="list",
            formula1=f'"{",".join(cause_codes)}"',
            allow_blank=True,
        )
        ws_churned.add_data_validation(dv2)
        dv2.add(f"{letter}2:{letter}1048576")

    wb.save(path)
