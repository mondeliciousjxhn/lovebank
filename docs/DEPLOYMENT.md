# Putting Amity Velora online (Phases 8 and 10)

Amity Velora (the LoveBank code) runs on three free services:

Chosen names (Phase 10): website `amity-velora`, API `amity-velora-api`, database project `amity-velora`.
The GitHub repository and the code keep the name `lovebank`.

| Part | Service | Address you get |
|---|---|---|
| Database | **Supabase** (PostgreSQL) | (private, only the API uses it) |
| API (backend) | **Render** (web service) | `https://amity-velora-api.onrender.com` |
| Website (frontend) | **Netlify** | `https://amity-velora.netlify.app` |

The code goes to a **private GitHub repository**; Render and Netlify build from it automatically.

> Steps were re-checked against the official Supabase, Render and Netlify docs on 9 December 2026. Websites change their buttons from
> time to time: if a label differs, look for the closest match.

**Before you start:**
- You need Git for Windows (https://git-scm.com/download/win) and a GitHub account.
- Sign up for Supabase, Render and Netlify with that GitHub account.
- Run every command in **PowerShell**, in `C:\Projects\lovebank` unless a step says otherwise.

---

## Free-plan limits (read this first)

- **Render sleeps** after 15 minutes without visitors. The first visit after that takes up to a minute;
  the login page shows "Waking up the server". After that it is fast.
- **Supabase pauses** a free project after about a week **without any database activity**.
  - It sends you an email first.
  - Signing in to Amity Velora counts as activity.
  - If it pauses: Supabase dashboard -> your project -> **Restore**. Your data is kept.
- **Supabase free has no automatic backups.** Run `npm run prod:backup` every week (step 8).

---

## Step 1: Put your code on GitHub (private)

1. On github.com: **New repository**.
   - Name: `lovebank`. Choose **Private**.
   - Do **not** add a README or .gitignore.
2. Run these commands in `C:\Projects\lovebank`. Use your GitHub user name in the last line.
   ```powershell
   git init
   git add .
   git status
   ```
3. **Secret check.** This must print **nothing**:
   ```powershell
   git ls-files | Select-String -Pattern "\.env$|\.env\.production$|node_modules|backups|\.zip$"
   ```
   If it prints anything, stop and ask for help. The `.gitignore` file keeps out `.env`,
   `.env.production`, `node_modules`, backups and the delivery zips.
4. Then:
   ```powershell
   git commit -m "Amity Velora: go live (Phase 10)"
   git branch -M main
   git remote add origin https://github.com/<your-user>/lovebank.git
   git push -u origin main
   ```

---

## Step 2: Create the database (Supabase)

1. supabase.com -> **New project**.
   - Name: `amity-velora`. Region: **Southeast Asia (Singapore)**.
   - **Database password:** click **Generate a password** and save it in a safe place, such as a password
     manager. A password with only letters and numbers avoids problems in the connection address.
2. When the project is ready, click **Connect** at the top. Choose **Session pooler**, not "Direct
   connection" and not "Transaction pooler", and copy the **URI**. It looks like:
   `postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`
   - Why Session pooler: Render can only use IPv4, the direct connection is IPv6-only on the free plan,
     and session mode suits a server that is always running.
3. Make the live settings file for your computer:
   ```powershell
   Copy-Item backend\.env.production.example backend\.env.production
   notepad backend\.env.production
   ```
   - Paste the URI after `DATABASE_URL=`, and replace `[YOUR-PASSWORD]` (including the brackets) with
     your database password. Save and close.
   - This file is git-ignored and never zipped. **Never share it.**
4. Create the tables in the live database. It shows the database it will touch; type `YES`:
   ```powershell
   npm run prod:migrate
   ```
   - It must end with `Done. 9 new migration(s) applied.` and no WARNING.
5. Create the first Admin. Choose your own user name and a temporary password of 8 or more characters,
   with letters and numbers:
   ```powershell
   npm run prod:seed-admin -- <admin-username> <TemporaryPass1> admin
   ```

> **Data API:** every LoveBank table has row level security switched on with no rules. Supabase's
> automatic "Data API" therefore cannot read or change anything; only the LoveBank API can.
> `npm run migrate` warns if a table ever misses this.

---

## Step 3: Start the API (Render)

1. Make a **new** token secret (64 random characters) and copy what it prints:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```
   **Never use the `JWT_SECRET` from your computer's `.env`.**
2. render.com -> **New** -> **Web Service** -> connect GitHub -> choose the `lovebank` repository.
3. Settings:

   | Field | Value |
   |---|---|
   | Name | `amity-velora-api` (this becomes the address; if it is taken, Render adds a few letters: use the address Render shows) |
   | Region | **Singapore** (same as the database) |
   | Branch | `main` |
   | Root Directory | `backend` |
   | Runtime | Node |
   | Build Command | `npm ci` |
   | Start Command | `npm start` |
   | Instance Type | **Free** |

4. **Environment variables.** Add each one:

   | Key | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `22` |
   | `DATABASE_URL` | the same Session pooler address, with your password, as in `backend\.env.production` |
   | `DB_SSL` | `true` |
   | `DB_POOL_MAX` | `5` |
   | `JWT_SECRET` | the new value from step 1 |
   | `JWT_EXPIRES_IN` | `8h` |
   | `BCRYPT_ROUNDS` | `12` |
   | `FRONTEND_URL` | `https://example.netlify.app` **for now**; you replace it in step 5 |

5. **Advanced** -> **Health Check Path**: `/api/health`. Then **Create Web Service**.
6. Wait for **Live**, then copy the address at the top, such as `https://amity-velora-api.onrender.com`.
   Opening `https://amity-velora-api.onrender.com/api/health/db` in your browser must show `"status":"ok"`.
   - If the deploy fails, open **Logs**. LoveBank says exactly which setting is wrong,
     e.g. "LoveBank will not start because of these settings".

(Advanced alternative: the file `render.yaml` describes the same service as a Render "Blueprint".)

---

## Step 4: Publish the website (Netlify)

1. app.netlify.com -> **Add new project** -> **Import an existing project** -> **GitHub** -> choose `lovebank`.
2. Settings:

   | Field | Value |
   |---|---|
   | Base directory | `frontend` |
   | Build command | `npm run build` |
   | Publish directory | `frontend/dist` (Netlify may show it as `dist`) |

3. **Environment variables** -> add `VITE_API_URL` = your Render address **plus `/api`**,
   e.g. `https://amity-velora-api.onrender.com/api`.
   - The build stops with a clear message if this is missing or not `https`.
4. **Deploy**. Netlify gives the project a random name first. Change it to `amity-velora` under
   **Project configuration -> Change project name**, so the address becomes `https://amity-velora.netlify.app`.
   If that name is taken, choose the closest free name and use that address everywhere below.
   - The build also writes the security headers (`_headers`). They only allow the website to talk to
     your Render API.

---

## Step 5: Connect the two

1. Render -> `amity-velora-api` -> **Environment**. Set `FRONTEND_URL` to your exact Netlify address:
   `https`, no `/` at the end. Save; Render restarts the API.
2. Wait for **Live**, then check everything. Run this in `C:\Projects\lovebank`, with your own
   addresses:
   ```powershell
   npm run smoke:live -- https://amity-velora.netlify.app https://amity-velora-api.onrender.com
   ```
   It only reads; it never logs in or changes anything. It must end with **All checks passed**. Each
   FAIL line says what to fix.

---

## Step 6: First sign-in

1. Open your Netlify address. Sign in with the Admin from step 2.5, and change the password when asked.
2. **Settings -> User Accounts**: create a **second Admin** for a trusted person, so you are never locked out.
3. **Contribution Settings** and **Loan Settings**: check the amounts and rates.
4. **Reports -> Financial summary**: it must say **Reconciliation: OK**.

---

## Step 7: Moving your existing data (skipped in Phase 10: the live system starts empty)

If you want to start online with the records from your computer instead of an empty database, do this
**right after step 2.4**. Skip step 2.5, because the Admin accounts come with your data.

1. Run this in `C:\Projects\lovebank` to back up your local database:
   ```powershell
   npm run backup
   ```
   It saves a folder `backend\backups\lovebank-backup-<date>`.
2. Load it into the new, empty live database. Type `YES` when asked:
   ```powershell
   npm run prod:restore -- backend\backups\lovebank-backup-<date>
   ```
   - It refuses if the live database already has data, or a different set of migrations.
   - It checks that the cash balance matches before it saves anything (all or nothing).

---

## Step 8: Backups (every week)

1. Sign in as Admin -> **Administration -> Backups** -> enter your password -> **Download backup**. You get one
   ZIP file. Or use the command, which makes the same backup as a folder (type `YES` when asked):
   ```powershell
   npm run prod:backup
   ```
   It saves a folder in `backend\backups\` and shows the cash balance at that moment.
2. Copy that ZIP or folder somewhere **off your computer**, such as a USB drive or a private cloud folder. It holds
   members' personal data and password hashes (not passwords): keep it private.
3. Keep at least the last 4 weekly backups.
4. **Every month:** run Reports -> Financial summary and check **Reconciliation: OK**. Download the PDF too.

**If the live database is ever lost:**
1. Create a new Supabase project (step 2.1–2.2) and put its address in `backend\.env.production`.
2. Run `npm run prod:migrate`.
3. Run `npm run prod:restore -- <backup folder>` (a ZIP must be extracted first).
4. Update `DATABASE_URL` on Render.

You can also upgrade Supabase to Pro (about US$25 a month) for automatic daily backups and no pausing.

---

## Updating Amity Velora later (new phases)

1. Extract the new overlay zip, then run in `C:\Projects\lovebank`: `npm run install:all`, the tests,
   and `npm run dev` to check it on your computer.
2. **Backup first:** `npm run prod:backup`.
3. If the phase has a new migration, run `npm run prod:migrate`.
4. Publish:
   ```powershell
   git add .
   git commit -m "LoveBank Phase N"
   git push
   ```
   Render and Netlify rebuild automatically, in a few minutes.
5. Run `npm run smoke:live -- <netlify address> <render address>` again.

---

## Go-live checklist

- [ ] The secret check in step 1.3 printed nothing; the repository is **Private**.
- [ ] `JWT_SECRET` on Render is new and random (64 characters), not the one from your computer.
- [ ] `prod:migrate` showed 9 migrations and no WARNING.
- [ ] `smoke:live` says **All checks passed**.
- [ ] The first Admin password was changed, and a second Admin exists.
- [ ] Settings (contribution amounts, loan interest) are correct.
- [ ] Financial summary says **Reconciliation: OK**.
- [ ] The first `prod:backup` is done and copied off this computer.
- [ ] Everyone knows the first visit can take up to a minute (free plan).
- [ ] Optional: a reminder to visit Amity Velora at least weekly, so Supabase never pauses.

## Database certificate

The API only connects to a database whose certificate is signed by Supabase's own authority. That
authority's certificate is `backend/certs/supabase-ca.crt`. It is public, not a secret, so it belongs in Git.
It is valid until **26 April 2031**. To replace it (before that date, or if Supabase changes it):

1. Supabase -> your project's **Database Settings** -> **SSL Configuration** -> download the certificate.
2. Save it as `backend/certs/supabase-ca.crt`.
3. In `backend`, run `npm run prod:migrate`. It must connect without a certificate error.
4. Commit and push, then check that `/api/health/db` on the Render address shows `"status":"ok"`.

---

## Problems and fixes

| What you see | Fix |
|---|---|
| Render log: "LoveBank will not start because of these settings" | Fix the settings listed under it, in Render -> Environment. |
| Render log: "password authentication failed" | Wrong password in `DATABASE_URL`, or `[YOUR-PASSWORD]` was not replaced. |
| Render log: "self-signed certificate in certificate chain" or "database certificate ... is missing or not valid" | See **Database certificate** above. |
| Render log: "ENETUNREACH" or a timeout to the database | You used the Direct connection. Use the **Session pooler** address. |
| Website: "The server cannot be reached" | Render is starting or failed: check its Logs. Check `VITE_API_URL`, which must end in `/api`. |
| Sign-in does nothing; the browser console shows a CORS error | `FRONTEND_URL` on Render must exactly match the Netlify address. |
| Netlify build: "VITE_API_URL is not set" | Add it (step 4.3), then **Deploys -> Trigger deploy**. |
| Reload on a page shows "Page not found" | `frontend/public/_redirects` is missing from the repository. |
| Supabase email: "project will be paused" | Sign in to Amity Velora or open the Supabase dashboard. If already paused: **Restore**. |
