# CoreBank PL/SQL — University Banking Practical

A simple, portable full-stack banking web application built with **React + Express + Oracle Database & PL/SQL**.

## Database Architecture (`oracle/init/`)
- `01_schema.sql` — Relational tables (`CUSTOMERS`, `ACCOUNTS`, `TRANSACTIONS`, `LOANS`, `AUDIT_LOGS`), foreign keys, check constraints, and indexes.
- `02_plsql_pkg.sql` — `BANKING_PKG` stored package (`create_customer`, `open_account`, `toggle_account_status`, `deposit`, `withdraw`, `transfer_funds`, `apply_loan`, `repay_loan`, `get_total_bank_balance`) plus triggers (`trg_audit_account_change`, `trg_fraud_large_txn`).
- `03_seed_data.sql` — Initial university demo data inserted via `BANKING_PKG` procedures.

## Run with Docker (Recommended & Portable)
Make sure Docker Desktop (or Docker Engine + Compose) is installed, then run:

```bash
docker compose up --build
```

- First boot initializes Oracle Database Free (`gvenzl/oracle-free:slim-faststart`) and runs all SQL/PL/SQL scripts in `oracle/init/`.
- Once healthy, open **http://localhost:3000** in your browser.
- To stop: `docker compose down` (add `-v` to reset database data and re-run init scripts).

## Run Locally Without Docker
```bash
npm install
npm run dev
```
If `ORACLE_CONNECTION_STRING` is not set in `.env`, the backend runs in local preview mode using an in-process transactional engine that mirrors the PL/SQL package and triggers. To point at an external Oracle DB, copy `.env.example` to `.env` and fill in `ORACLE_USER`, `ORACLE_PASSWORD`, and `ORACLE_CONNECTION_STRING`.
