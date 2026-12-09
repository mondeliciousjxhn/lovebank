# LoveBank security review (Phases 7 and 8)

Date: December 9, 2026. Scope: the whole backend and frontend as of Phase 7.
Every item marked **Tested** has an automated test in `backend/tests/` or the UI tests.

## Fixed in Phase 7

| # | Problem found | Risk | Fix |
|---|---|---|---|
| 1 | Logging out did not end the session: a copied token kept working for up to 8 hours. The same was true after a password change, a password reset or a deactivation. | High | Every token now carries a version number (`users.token_version`, migration 009). Logging out, changing or resetting a password, and deactivating an account raise it, so all older tokens stop working at once. **Tested** |
| 2 | Admins could not reset passwords, deactivate or reactivate staff accounts, so a leaked staff password could not be stopped from inside the app. | High | Added on the User Accounts page, Admin only. You can't do this to your own account or to a member login. The last active Admin can never be deactivated, even when two Admins try at the same moment. **Tested** |
| 3 | A failed login stored whatever was typed as the username. People sometimes type their password into that box, so a password could end up in the audit log. | Medium | The typed name is stored only when it is a real account. **Tested** |
| 4 | The token check accepted any signing method the library allows by default. | Low (defence in depth) | Tokens are now signed and checked with HS256 only. A forged token with no signature is refused. **Tested** |
| 5 | Exports are heavy work, and nothing stopped one account from requesting hundreds of them. | Medium (server overload on the free tier) | Each user can export at most 30 files per 10 minutes. Each report or export is capped at 10,000 rows. **Tested** |
| 6 | API answers with financial data could be kept in the browser cache. | Low | Every `/api` response now has `Cache-Control: no-store`. **Tested** |
| 7 | A session left open on a shared computer stayed signed in. | Medium | The app signs out after 30 minutes without activity, and the login page says why. **Tested** |

## Added in Phase 8 (deployment)

| # | Item | Fix |
|---|---|---|
| 8 | The API could start online with a weak or example `JWT_SECRET`, a localhost database, SSL off, or a wrong `FRONTEND_URL`. | In production it now refuses to start and lists what to fix. **Tested** |
| 9 | The website had no security headers. | Netlify now sends a Content-Security-Policy (only this site and the LoveBank API), `X-Frame-Options: DENY`, `nosniff`, `no-referrer` and HSTS. These were checked in a real browser: the app works, and requests to other sites are blocked. **Tested** |
| 10 | Supabase publishes database tables through its "Data API". | Every table has row level security with no rules, so the Data API can read nothing. `npm run migrate` warns if a table misses it. **Tested** |
| 11 | Running a command against the live database by mistake. | The live address is only in `backend/.env.production` (git-ignored, never zipped). Every `prod:` command shows the target and needs `YES`. A restore only goes into an empty database, all or nothing. **Tested** |
| 12 | Secrets or backups committed to GitHub. | `.gitignore` covers `.env`, `.env.*`, backups. The guide has a secret check to run before the first push. |

## Checked and OK

- **Who can see what.**
  - Every permission is checked on the server.
  - Members only get their own data, taken from the login token; a `member_id` in the URL is ignored.
  - Members can't open staff reports or audit logs.
  - Moderators can't manage accounts or the cash ledger. **Tested**
- **SQL injection.**
  - All queries use parameters.
  - Sort columns come from a fixed list.
  - Search text is escaped for LIKE.
  - Report and audit filters are checked: dates must be real dates, ids must be numbers, and module or action names may only contain letters and underscores. **Tested**
- **Audit log.**
  - It can't be edited or deleted: there is no route for it, and a database trigger blocks it. **Tested**
  - It never stores passwords or password hashes. **Tested**
  - Every export is logged with the report name and filters.
- **Money.**
  - Amounts are whole centavos, so there are no rounding errors.
  - Every write runs in a transaction with row locks.
  - The financial summary's reconciliation checks that the cash ledger equals the records it was made from.
- **Passwords.**
  - Passwords are hashed with bcrypt.
  - Login attempts are limited to 10 failures per 15 minutes per IP address.
  - The response time is the same whether or not the username exists.
- **Errors.** Error messages don't reveal internal details. Unknown errors are logged on the server and shown as a general message.
- **Download file names** are built only from the report name and checked dates, so they can't be used to inject headers.
- **Frontend.** React escapes all text, and nothing uses `dangerouslySetInnerHTML` or `eval`.

## Known items (accepted, with reasons)

1. **`npm audit` shows 8 warnings (2 high) in the backend.** All of them come from packages that
   `exceljs` uses internally:
   - `unzipper`, for reading zip files;
   - `glob`, for searching folders;
   - `uuid`, for making ids from a buffer.

   LoveBank only *creates* Excel files. It never opens an uploaded file and never uses those features, so the
   problems can't be reached. `exceljs` 4.4.0 is the newest version. Forcing newer versions of its helper
   packages would break it, and the alternative library has similar warnings. **Re-check when `exceljs`
   releases an update.**
2. **The login token is kept in the browser's localStorage.** If a harmful script ever ran on the page, it could read the token.
   - React escaping makes that unlikely.
   - The 8-hour token expiry, the 30-minute idle sign-out and real logout limit the damage.
   - The Content-Security-Policy added in Phase 8 stops a harmful script from sending the token to another site.
3. **Logging out signs you out on all your devices,** because one version number covers every token of that user.
   This is the safer behaviour for a money app.
4. **The database connection is encrypted (SSL), but the server's certificate is not checked against Supabase's
   own certificate authority.** The connection goes from Render to Supabase over the internet, inside data
   centres. Checking the certificate would need Supabase's certificate file in the project, and it would
   break whenever Supabase changes that file. This is accepted for now; the password still never travels
   unencrypted.
5. **Backups** contain members' personal data and password hashes. Keep them off shared computers.
6. **Old tokens made before migration 009** keep working until they expire (8 hours at most) or until that user logs out once.

## Before going live

See the go-live checklist in `docs/DEPLOYMENT.md`.
