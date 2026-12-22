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

## Testing from another device (phone, tablet, another PC)

The app can also be opened at this computer's network address (IP) instead of `localhost`,
for example `http://10.132.1.178:5173`. The IP is kept only in the two `.env` files, never in the code.

1. Put this computer's current IP into `backend/.env` and `frontend/.env` (run in `C:Projectslovebank`):
   ```powershell
   npm run set-ip
   ```
   It shows the two lines it changed. To choose an address yourself: `npm run set-ip -- 192.168.1.20`.
   Run it again whenever your IP changes (another network, or a new address from the router).
2. Restart the app: Ctrl+C, then `npm run dev`. Vite prints a "Network:" line with the address to open.
3. On the other device (same network), open `http://<IP>:5173`. On this computer, `http://localhost:5173`
   keeps working too.
4. If other devices cannot connect, Windows Firewall is blocking ports 5173 (website) and 2000 (API).
   See PHASE10.1-CHANGES.txt for the one-time firewall command.

Only do this on a network you trust: anyone on it can open your local test site.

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

## Receipts and statements (Phase 11)

- Every contribution payment and loan payment gets a **receipt number** such as `AV-2026-000123`
  (one series for both, starting again at 000001 each year, Philippine time). The database creates
  it together with the payment, so numbers are never skipped or reused. Payments recorded before
  Phase 11 were numbered in the order they were recorded.
- Click a receipt number in any payment list to download the **Payment Receipt** (A5 PDF, Amity
  Velora name). A voided payment keeps its number and its receipt prints **VOID** with the reason.
  Every print is recorded in the Audit Logs (`print_receipt`).
- **Statement of account** (PDF or Excel, any date range): staff on **Member details**, members on
  **My Transactions** (their own only). Statements count towards the same export limit as reports.
- These are acknowledgements for cooperative records, not BIR official receipts or invoices.
- Migration `010_receipts.sql`: run `npm run migrate` locally, and `npm run prod:migrate` for the
  live site. No new npm packages.

## Loan approval (Phase 12)

- An Admin turns **"Loans need approval before release"** on or off in **Loan Settings** (it starts off).
- While it is on, a loan registered by staff stays **Pending** until an Admin or Moderator approves it
  on the **Loan Approvals** page or the loan page. Only then can it be released. Rejecting needs a
  reason and cancels the loan. The person who registered a loan may approve it; the Audit Logs note
  this (`self_approved`).
- Approving a member's application also approves its loan.
- Migration `011_loan_approval.sql`. No new npm packages.

## Yearly cycle and year-end payout (Phase 13)

- A cycle runs from **1 January to 15 December**. The first cycle is **2027** (setting `cycle_start_year`):
  no contribution records are created for earlier cutoffs.
- December's two cutoffs open on 16 November and are due on **30 November**. Each member may pay them
  earlier, in the month they choose (Phase 18, below). Late and "No Contribution" follow the due date.
- Loans released from 16 December belong to the next cycle. The first cycle also counts loans released
  before it.
- The staff dashboard shows **This cycle**: total loans of the members, total income interest, total loans &
  interest, balance, paid total loan, cash on hand, total contributions and **dividend per head**
  = total income interest ÷ total heads.
- **Year-end Payout** page (Reports section): from 15 December an Admin closes the cycle. Each member gets
  contributed + dividend (dividend per head × their heads) − what they still owe on loans.
  The loan balance is settled from the payout (loan payment "Deducted from payout"), the net payout leaves
  the cash ledger, and each member gets a **Payout Voucher** (`PV-YYYY-NNNNNN`). The cycle's
  contributions are then locked. A wrong voucher can be voided (the cash goes back; the loan settlement stays).
- Members do not see year-end payouts (Phase 13.1): only their contributions and loans.
- Migration `012_cycles.sql`. No new npm packages.

## Backups page (Phase 17)

- **Administration > Backups** (Admin only, asks for your password): downloads a full copy of the database as
  one ZIP file, the same contents as `npm run prod:backup`. Each download is in the audit log; the server
  keeps no copy. The ZIP holds personal data and password hashes: keep it private.
- To restore: extract the ZIP, then `npm run prod:restore -- <extracted folder>` into an **empty** database.
- New npm package on the server: `archiver` (it was already installed as part of `exceljs`). No migration.

## Pay by QR (Phase 23)

- **Pay by QR** (menu, everyone signed in): a card for each GCash, MariBank or bank account, with the QR code, account
  name, number, note, and whether it is for contributions, loans or both. Members can enlarge or save the QR code.
- Only an **Admin** can add, edit, hide or delete cards, with their password each time. Every change is in the audit log
  (the image as a fingerprint). Images are PNG or JPG, at most 1 MB, and are kept in the database.
- It does not take payments: an officer still records each payment after seeing the proof.
- Backups include the cards, and Fresh Start keeps them.
- Migration `017_payment_accounts.sql`: run `npm run migrate` locally and `npm run prod:migrate` for the live
  database **before** pushing. Make a new backup afterwards.

## One receipt per advance payment (Phase 20)

- An advance payment gets **one receipt with one number**, on one A5 page, that lists every cutoff it covers
  (up to 24). A cutoff that is not fully paid says "Partly paid". Download it right after saving, or by
  clicking the receipt number on any of its cutoffs.
- If one of the cutoff payments is voided, its line prints VOID and the receipt shows the amount still valid. If all are
  voided, the whole receipt prints **VOID**.
- Advances recorded before this phase keep their separate receipts, because issued numbers are permanent.
- Migration `016_advance_receipts.sql`: run `npm run migrate` locally and `npm run prod:migrate` for the live
  database **before** pushing. Make a new backup afterwards: a backup restores only into the same migrations.

## Payment methods and dashboard (Phase 19)

- New payments can only be **Cash, GCash, MariBank or Bank Transfer** (the backend refuses anything else).
  Older records that say Maya or Other keep that label.
- Staff dashboard, from the top: quick links; **Total Balance** with money received this month (compared with
  last month); **Needs attention** (one list, only what is waiting); **Money received by payment method**
  (this month, last month and all time per method, and a chart per month); trends; this cycle; members who
  are behind; recent activity in tabs.
- "Money received" is contributions and loan repayments. Loan releases, payouts and Cash Ledger entries
  have no payment method, so they are not split by method.
- No migration. No new npm packages.

## Paying December early (Phase 18)

- **Members > (member) > Advance payment > This payment is for: December contribution**: pays only December's
  two cutoffs, in full or in part, from January to 30 November. Each member chooses their own month.
- "Next cutoffs" works as before (earliest first) and skips a December that is already paid.
- This replaces the single month for everyone from Phase 16. Migration `015_december_per_member.sql` removes
  that setting and puts December's due date back on 30 November. No new npm packages.

## Fresh Start (Phase 13.1)

- **Administration > Fresh Start** (Admin only) deletes all money records: contributions, cutoffs, loans
  (with payments, adjustments, instalments, applications), the cash ledger, receipt records, payouts and
  closed cycles. Logins, members (with heads), settings and all numbering are kept.
- Type `FRESH START` and your password. Optional tick-box: also clear the audit logs. The Fresh Start
  itself is always written to the audit log. Everything happens in one step: if anything fails, nothing is deleted.
- **Download a backup first (Administration > Backups).** Backups now include receipts, closed cycles
  and payouts, and a restore keeps the original receipt numbers.

## Advance payments, Heads lock and trends (Phase 14)

- **Members > (member) > Advance payment** (Admin or Moderator): a member pays ahead for the current
  cycle. The amount pays the next cutoffs that are not yet due, earliest first; each cutoff gets its own
  payment, receipt and cash-ledger row, so it shows as Paid straight away.
- The most a member can ever pay for a cycle is Heads x head value x the cycle's cutoffs
  (2 cutoffs x 12 months = 24). Example: 2 Heads x P500 x 24 = P24,000.
- Cutoffs already past due are not paid from an advance: record those with the normal payment.
- **Heads can be changed from 16 December to 30 January** (Phase 22). From 31 January they are locked until the
  cycle is closed. The new number applies to the whole cycle: cutoffs that already exist, also those paid in
  advance, get the new expected amount, so the year-end dividend uses the same Heads the member pays for. A paid cutoff
  may become Partial. Fewer Heads are refused while a cutoff has more paid than its new amount: void those
  payments first, change the Heads, then record them again. Closed cycles never change.
- Members see a progress bar on their dashboard: how much of this cycle they have paid.
- Staff dashboard: **Cash on hand** per month, and **Members who are behind** (missed cutoffs and
  overdue loans, most owed first).

## About page (Phase 15)

- **About** (bottom of the menu, and "About Amity Velora" on the sign-in page) explains what the system is,
  lists the Moderators and links to the developer. It is public: it shows no member or money records,
  only the current value per Head (from `GET /api/about`).
- To change the names or the link: `frontend/src/pages/about/AboutPage.jsx` (MODERATORS and DEVELOPER_URL at the top).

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
