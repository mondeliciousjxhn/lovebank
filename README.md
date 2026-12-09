# LoveBank

Personal & Cooperative Contribution and Loan Management System.

## First-time setup (Windows)

1. Install Node.js (LTS), PostgreSQL (with pgAdmin) and Git.
2. In pgAdmin create a database named `lovebank`.
3. Open `backend/.env` and put your PostgreSQL password in `DB_PASSWORD`.
4. In a terminal at the project root run:

       npm run install:all
       npm run migrate
       npm run seed:user --prefix backend -- admin TempPass123 admin
       npm run dev

5. Open http://localhost:5173 and log in as `admin` / `TempPass123`
   (you will be asked to change the password).

Backend health check: http://localhost:5000/api/health

## Environment files

- `backend/.env` (never commit) - see `backend/.env.example`
- `frontend/.env` - see `frontend/.env.example`

## Loans (Phase 5)

- Interest is flat per month: amount × rate × months (default 3% per month).
- A loan is registered as Pending, then released (or "Release now" does both).
  A release is refused if the cash balance is too small.
- Record your opening cash first: Administration → Cash Ledger → Manual cash entry.
- Members can apply for a loan from My Loans → Apply for a Loan. Staff approve or reject it
  under Loans → Loan Applications.

## Automated tests (optional)

The backend tests build their own separate database (default name `lovebank_test`, it must end
with `_test`) and never touch your `lovebank` database. In the `backend` folder:

    npm run test:unit
    npm run test:api

## Dashboards (Phase 6)

- Staff (Admin and Moderator) and Members each get their own dashboard on the home page.
- Totals are worked out by the database from saved records: voided payments and cancelled
  loans are never counted, and "this month" uses Philippine time.
- Every chart has a "Table" button that shows the same numbers as a table.

## Reports, audit logs and security (Phase 7)

- **Reports** (Admin and Moderator): 8 contribution reports, 7 loan reports and a Financial summary
  with a reconciliation check. Each one can be downloaded as PDF or Excel (at most 10,000 rows).
- **Audit Logs** (Admin and Moderator): read-only history of every change and sign-in.
- **My Transactions** (members): their own contributions, loans and loan payments, also as PDF or Excel.
- **User Accounts** (Admin): reset a staff password, deactivate or reactivate a staff account.
- Logging out, changing or resetting a password, or deactivating an account ends that user's sessions
  on every device. The app also signs out after 30 minutes without activity.
- New backend packages: `pdfkit` and `exceljs` (run `npm run install:all`). The PDF font (Noto Sans,
  SIL Open Font License) is in `backend/src/assets/fonts`.
- See `docs/SECURITY-REVIEW.md` for the security review and the go-live checklist.

## Going online (Phase 8)

Step-by-step guide: **`docs/DEPLOYMENT.md`** (GitHub, Supabase, Render, Netlify, backups, go-live checklist).

Commands (run in the project root):

| Command | What it does |
|---|---|
| `npm run backup` | Full backup of your **local** database to `backend/backups/` |
| `npm run prod:migrate` | Apply migrations to the **live** database (asks you to type YES) |
| `npm run prod:seed-admin -- <user> <TempPass1> admin` | Create an Admin in the live database |
| `npm run prod:backup` | Full backup of the **live** database to this computer |
| `npm run prod:restore -- <backup folder>` | Load a backup into an **empty** live database |
| `npm run smoke:live -- <netlify address> <render address>` | Read-only check of the live site |

The `prod:` commands read the live database address only from `backend/.env.production`
(copy `backend/.env.production.example`). That file is never committed or zipped.
In production the API refuses to start with unsafe settings and says which one to fix.
