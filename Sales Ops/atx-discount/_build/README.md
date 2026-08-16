# Build scripts for atx-discount-tracking.xlsx

These scripts rebuild the live workbook from scratch. They use the `xlsx` (SheetJS) module
that is already installed in `Sales Ops/marketplace-churn-report/node_modules/`.

## Scripts

| script | purpose |
|---|---|
| `build.js` | Reads `../atx-discount-tracking.OLD.xlsx`, writes `../atx-discount-tracking.xlsx` with the new 4-sheet structure (Config, Locations, MonthlyData, WideView). |
| `inspect.js` | Dumps the live `../atx-discount-tracking.xlsx` to stdout — useful for spot-checking. |
| `verify.js` | Reads the live workbook and prints sheet dimensions + sample rows + a few formula cells. |
| `verify2.js` | Reads MonthlyData, prints all Orlando rows, and reconciles ACH math against expected. |

## Running

From this folder, with no extra setup needed:

```powershell
node build.js
node inspect.js
node verify.js
node verify2.js
```

## Rebuild loop

1. Close the workbook in Excel.
2. `Move-Item ..\atx-discount-tracking.xlsx ..\atx-discount-tracking.OLD.xlsx` (overwriting the prior OLD if needed).
3. `node build.js`
4. Open the new `..\atx-discount-tracking.xlsx` in Excel; values populate on first calc.

The build script does NOT modify `atx-discount-tracking.OLD.xlsx`. It only reads it.
