# Inpatient Bed-Hanging Detector

Uses multi-source data cross-validation (nursing records, infusion records, meal records, access control system) to detect "bed-hanging" behavior where patients are registered as inpatients but actually not staying in the hospital, helping the medical department and insurance office identify fraudulent hospitalizations.

## Features

- **Multi-source Data Cross-Validation**: Integrates nursing records, infusion records, meal records, and access control swipe records
- **Intelligent Detection Algorithm**: Identifies consecutive absence periods and calculates confidence scores
- **Visual Reports**: Generates HTML reports with department distribution charts and suspicion details
- **CLI Tool**: Command-line operations, supports batch detection and export

## Tech Stack

- TypeScript + Node.js
- Data Parsing: papaparse (CSV), exceljs (Excel)
- Report Generation: Handlebars templates + Chart.js visualization
- CLI: Commander.js

## Input Data Format

Supports CSV and Excel formats, main fields:

| Data Type | Required Column Names |
|-----------|----------------------|
| Admission Records | patientId, admissionDate, dischargeDate |
| Nursing Records | patientId, recordTime |
| Infusion Records | patientId, executionTime |
| Meal Records | patientId, mealTime |
| Access Records | patientId, accessTime |

The system automatically recognizes column name variants and supports both Chinese and English column names.

## Installation

```bash
npm install
```

## Usage

### Detect Bed-Hanging Suspicion

```bash
node dist/cli.js detect --data-dir ./data --output-dir ./output --format html
```

### Output Summary Statistics

```bash
node dist/cli.js summary --data-dir ./data
```

### Export JSON Report

```bash
node dist/cli.js detect --data-dir ./data --format json
```

## Configuration

Can be set in `.env` file:

| Config Item | Description | Default Value |
|-------------|-------------|---------------|
| DATA_DIR | Data directory path | ./data |
| OUTPUT_DIR | Output directory | ./output |
| CONFIDENCE_THRESHOLD_HIGH | High risk threshold | 0.7 |
| CONSECUTIVE_HOURS_ABSENT | Consecutive absent hours to判定 bed-hanging | 6 |

## Output Reports

HTML report contains:
- Report summary (high/medium/low risk patient counts)
- Department distribution charts (Chart.js pie + bar charts)
- Bed-hanging suspicion detail table (pagination, 10 items per page)
- Detailed information and evidence summary for each suspected case

### Sample Output (Text Version)

```
============================================================
           Inpatient Bed-Hanging Detection Report
============================================================
Generated: 2024-03-15 14:30:00
Data Range: 2024-01-01 to 2024-03-15
------------------------------------------------------------
                        Summary Statistics
------------------------------------------------------------
  Total Patients:  6
  High Risk:    0 (consecutive absence ≥24h, multi-source confirmed)
  Medium Risk:  4 (consecutive absence 6-24h)
  Low Risk:     2 (occasional absence)
------------------------------------------------------------
  Estimated Abnormal Costs: ¥17,551
------------------------------------------------------------
  Department Distribution:
    Internal Medicine    2 (medium-high risk)
    Surgery              1 (medium risk)
    Pediatrics           1 (medium risk)
    Obstetrics/Gynecology 1 (low risk)
    Emergency            1 (low risk)
------------------------------------------------------------
  High Risk Patients (consecutive absence ≥24h):
    [No high risk patients detected]
------------------------------------------------------------
  Medium Risk Patients (consecutive absence 6-24h):
    P002 | Internal Medicine | 72h absence | Confidence 0.85 | Evidence: Nursing✓ Infusion✓ Access✗ Meal✗
    P003 | Surgery | 48h absence | Confidence 0.78 | Evidence: Nursing✓ Infusion✗ Access✗ Meal✓
    ...
------------------------------------------------------------
Report saved to: ./output/suspicion-report.html
============================================================
```

CLI summary output example:
```
$ node dist/cli.js summary --data-dir ./data
Total Patients: 6
High Risk: 0 | Medium Risk: 4 | Low Risk: 2
Estimated Abnormal Costs: ¥17,551
Most Affected Department: Internal Medicine (2 medium risk cases)
```

## Project Structure

```
inpatient-bed-hanging-detector/
├── src/
│   ├── loaders/          # Data loaders
│   ├── engine/           # Detection engine
│   └── report/           # Report generator
├── data/                 # Sample data
├── tests/                # Unit tests
├── README.md
└── package.json
```

## License

MIT

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
