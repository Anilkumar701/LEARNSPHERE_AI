# LearnSphere AI

An AI-powered learning platform with a production-ready, dual-mode authentication
and role-based access control (RBAC) system.

- **Auth, OTP and password reset** run natively on **AWS Cognito** in production.
- **User profiles** live in a **FastAPI + SQL** store (SQLite locally, PostgreSQL
  in production) that the API and the Cognito Lambda triggers read and write.
- **Strict role verification** is enforced by a Cognito **Pre-Sign-Up** Lambda, a
  **Post-Confirmation** Lambda, Cognito **User Groups**, and server-side route
  guards — so a `Teacher`/`Admin` cannot reach confidential data until an
  administrator approves the account.

The app also runs **fully offline** in a self-contained "local" mode (FastAPI
JWT + database-stored OTP) with no AWS account required.

---

## Table of contents

1. [Architecture](#architecture)
2. [Repository layout](#repository-layout)
3. [Prerequisites](#prerequisites)
4. [Run locally (no AWS)](#run-locally-no-aws)
5. [Authentication & RBAC flows](#authentication--rbac-flows)
6. [AWS Cognito setup](#aws-cognito-setup)
7. [Deploy the backend](#deploy-the-backend)
8. [Deploy the frontend on AWS Amplify](#deploy-the-frontend-on-aws-amplify)
9. [Cloudflare Turnstile (CAPTCHA)](#cloudflare-turnstile-captcha)
10. [Bootstrap the first administrator](#bootstrap-the-first-administrator)
11. [Security model](#security-model)
12. [API reference](#api-reference)

---

## Architecture

```
                         ┌──────────────────────────────────────┐
                         │            AWS Amplify Hosting        │
                         │   React + Vite + Tailwind SPA         │
                         │   • custom Sign In / Sign Up / OTP    │
                         │   • Cloudflare Turnstile widget       │
                         │   • route guards (RequireAuth/Role)   │
                         └───────────────┬──────────────────────┘
                                         │  HTTPS (Bearer ID token)
                                         ▼
                         ┌──────────────────────────────────────┐
                         │     LearnSphere API (FastAPI)         │
                         │  • validates Cognito ID token (JWKS)  │
                         │  • enforces approval status + groups  │
                         │  • owns the profile store (SQL)       │
                         └───────────────┬──────────────────────┘
                                         │  boto3 (admin ops)
                                         ▼
   ┌───────────────────────── AWS Cognito User Pool ──────────────────────────┐
   │  User Groups: Students · Teachers · Admins                                │
   │  Triggers:  PreSignUp (CAPTCHA gate) → PostConfirmation (role + sync)     │
   └──────────────────────────────────────────────────────────────────────────┘
```

**Dual auth mode.** `AUTH_PROVIDER` selects the runtime:

| `AUTH_PROVIDER` | Token validation | OTP / reset | Groups | When to use |
| --- | --- | --- | --- | --- |
| `local` | HS256 JWT signed by the API | stored + returned in DB | DB `role` column | offline dev / demos |
| `cognito` | Cognito ID token via JWKS | Cognito native email OTP | `cognito:groups` claim | production |

Both modes expose the **same REST contract**, so the frontend never changes.

---

## Repository layout

```
backend/                 FastAPI app (auth, courses, RAG, quizzes, analytics, admin)
  routers/auth.py        sign-up / OTP / sign-in / reset / sync endpoints
  auth.py                dual-mode token validation + route guards
  cognito.py             boto3 wrapper for every Cognito call
  captcha.py             Cloudflare Turnstile + HMAC-signed CAPTCHA tickets
  config.py              all settings (read from .env)
  .env.example           copy to .env and fill in
  seed.py                creates demo accounts + curriculum (python seed.py)
infra/
  template.yaml          AWS SAM/CloudFormation: User Pool, Groups, Lambda triggers
  lambda/preSignUp/      CAPTCHA + attribute validation trigger
  lambda/postConfirmation/ role assignment + profile sync trigger
frontend/                React + Vite + Tailwind SPA (AWS Amplify Hosting)
```

---

## Prerequisites

- **Python 3.11–3.13** (3.14 lacks prebuilt wheels for `faiss-cpu`/PyTorch).
- **Node.js 18+**.
- *(Production)* An AWS account, the **AWS SAM CLI**, and a **Cloudflare** account.

---

## Run locally (no AWS)

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env        # macOS/Linux: cp .env.example .env
python seed.py                # creates demo accounts + sample curriculum
uvicorn main:app --reload --port 8000
```

With the default `.env` (`AUTH_PROVIDER=local`, `CAPTCHA_REQUIRED=true` with
Cloudflare's always-pass test keys), the app works offline. Because
`LOCAL_OTP_ECHO=true`, the 6-digit OTP is shown in the UI so you can complete
sign-up and password reset without an email provider.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (proxies /api -> :8000)
```

The `seed.py` output prints the bootstrap accounts. In production these demo
accounts do **not** exist — see [Bootstrap the first administrator](#bootstrap-the-first-administrator).

---

## Authentication & RBAC flows

### Sign-up (with CAPTCHA and email OTP)

1. The user fills in **Full Name, Email, Password, Confirm Password, Role**
   (`Student`/`Teacher`/`Admin`) and an **Institutional / Employee ID**.
   The ID field is **required for Teacher and Admin**.
2. The user solves the **Cloudflare Turnstile** challenge. The browser posts the
   Turnstile token to `POST /api/auth/captcha/verify`, which returns a
   short-lived **HMAC-signed CAPTCHA ticket**.
3. The SPA calls `POST /api/auth/signup` with the ticket. The API forwards the
   ticket to Cognito `SignUp` as `ClientMetadata` and stores
   `custom:requested_role` and `custom:institution_id` as user attributes.
4. The **Pre-Sign-Up Lambda** re-verifies the ticket against the shared
   `CAPTCHA_SECRET` and validates the role/institution rules. A bad ticket makes
   Cognito reject the sign-up — the CAPTCHA cannot be bypassed by calling the
   Cognito API directly.
5. Cognito emails a **6-digit verification code**. The SPA shows the OTP screen
   wired to `POST /api/auth/confirm-signup` (with a **Resend code** button and a
   60-second cooldown).
6. On confirmation the **Post-Confirmation Lambda** runs (see below).

### Post-confirmation role gate

| `custom:requested_role` | Cognito group | Profile `status` | Access |
| --- | --- | --- | --- |
| `student` | added to **Students** | `active` | immediate |
| `teacher` | *not added* | `pending_approval` | locked until approved |
| `admin` | *not added* | `pending_approval` | locked until approved |

A privileged user who signs in while `pending_approval` (or without the matching
`cognito:groups` claim) sees a dedicated **Verification Pending** screen and
cannot reach any dashboard. The API returns `403` for the same request, so the
lockout holds even for direct API calls.

### Admin approval

Administrators open **Role Approvals** in the dashboard. The queue lists every
`pending_approval` account (Name, Email, Requested role, Institution/Employee
ID, Signup date).

- **Approve** → `POST /api/admin/approvals/{id}/approve` calls Cognito
  `AdminAddUserToGroup` (adding the user to **Teachers** or **Admins**) and sets
  the profile `status` to `active`.
- **Reject** → `POST /api/admin/approvals/{id}/reject` sets `status` to
  `rejected` and disables the Cognito user.

### Sign-in

1. CAPTCHA ticket is obtained as above.
2. `POST /api/auth/login` → Cognito `InitiateAuth` (`USER_PASSWORD_AUTH`).
3. The API inspects `cognito:groups` in the ID token **and** the profile status,
   then routes the user strictly to their authorized dashboard.

### Forgot password

1. Email + CAPTCHA → `POST /api/auth/forgot-password` → Cognito `ForgotPassword`.
2. Cognito emails a **6-digit reset code**.
3. OTP + new password → `POST /api/auth/confirm-forgot-password` →
   Cognito `ConfirmForgotPassword` → redirect to Sign In.

---

## AWS Cognito setup

### Option A — one-command deploy (recommended)

[infra/template.yaml](infra/template.yaml) provisions the User Pool, the three
User Groups, both Lambda triggers, the app client, and all IAM permissions.

```bash
cd infra
sam build
sam deploy --guided
```

Answer the prompts:

| Prompt | Value |
| --- | --- |
| `StageName` | `prod` |
| `CaptchaSecret` | a long random string (**same value** as the API's `CAPTCHA_SECRET`) |
| `CaptchaRequired` | `true` |
| `SyncUrl` | the public base URL of your API, e.g. `https://api.yourdomain.com` |
| `InternalSyncSecret` | a long random string (**same value** as the API's `INTERNAL_SYNC_SECRET`) |
| `CallbackUrls` / `LogoutUrls` | your frontend origin(s), e.g. `https://app.yourdomain.com` |

The stack **Outputs** give you `UserPoolId`, `UserPoolClientId`, `Region`, and
`Issuer` — paste them into the backend `.env` (below).

### Option B — manual AWS Console steps

1. **Create the User Pool** (Cognito → *Create user pool*):
   - Sign-in options: **Email**.
   - Password policy: min length **8**, require **uppercase, lowercase, numbers**.
   - Under *Sign-up experience* the pool is created with the default attributes;
     you will add the two custom attributes next.
2. **Add custom attributes** (User Pool → *Sign-up experience* → *Attributes* →
   *Add custom attribute*):
   - `requested_role` (String, mutable, max 32)
   - `institution_id` (String, mutable, max 120)
   In the API and Lambda these are referenced as `custom:requested_role` and
   `custom:institution_id`.
3. **Create the three groups** (User Pool → *Groups*):
   `Students`, `Teachers`, `Admins`.
4. **Create an app client** (no client secret) with auth flows
   `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`, `ALLOW_REFRESH_TOKEN_AUTH`.
5. **Add the Lambda triggers** (User Pool → *Extensions* → *Lambda triggers*):
   - *Pre sign-up* → `learnsphere-prod-pre-sign-up`
   - *Post confirmation* → `learnsphere-prod-post-confirmation`
6. **Grant Cognito permission to invoke each Lambda** — add a resource-based
   policy (or the equivalent `AWS::Lambda::Permission`):

   ```bash
   aws lambda add-permission \
     --function-name learnsphere-prod-post-confirmation \
     --statement-id cognito-post-confirmation \
     --action lambda:InvokeFunction \
     --principal cognito-idp.amazonaws.com \
     --source-arn arn:aws:cognito-idp:<REGION>:<ACCOUNT_ID>:userpool/<USER_POOL_ID>
   ```

   Repeat for `learnsphere-prod-pre-sign-up`.
7. **Attach the group-assignment policy** to the Post-Confirmation Lambda's
   execution role:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": ["cognito-idp:AdminAddUserToGroup", "cognito-idp:AdminGetUser"],
       "Resource": "arn:aws:cognito-idp:<REGION>:<ACCOUNT_ID>:userpool/<USER_POOL_ID>"
     }]
   }
   ```

#### Lambda environment variables

| Lambda | Variable | Value |
| --- | --- | --- |
| Pre-Sign-Up | `CAPTCHA_SECRET` | same as API `CAPTCHA_SECRET` |
| Pre-Sign-Up | `CAPTCHA_REQUIRED` | `true` |
| Pre-Sign-Up | `ALLOWED_ROLES` | `student,teacher,admin` |
| Pre-Sign-Up | `PRIVILEGED_ROLES` | `teacher,admin` |
| Post-Confirmation | `SYNC_URL` | your API base URL |
| Post-Confirmation | `INTERNAL_SYNC_SECRET` | same as API `INTERNAL_SYNC_SECRET` |
| Post-Confirmation | `GROUP_STUDENTS` | `Students` |
| Post-Confirmation | `PRIVILEGED_ROLES` | `teacher,admin` |

---

## Deploy the backend

The API can run on any container host (ECS, App Runner, Elastic Beanstalk, a VM,
Render, etc.). Set the production environment variables:

```ini
AUTH_PROVIDER=cognito
COGNITO_REGION=us-east-1
COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
COGNITO_GROUPS=Students,Teachers,Admins
DATABASE_URL=postgresql+psycopg://user:pass@host:5432/learnsphere
CAPTCHA_REQUIRED=true
TURNSTILE_SITE_KEY=<your site key>
TURNSTILE_SECRET_KEY=<your secret key>
CAPTCHA_SECRET=<same value as the Pre-Sign-Up Lambda>
INTERNAL_SYNC_SECRET=<same value as the Post-Confirmation Lambda>
LOCAL_OTP_ECHO=false
CORS_ORIGINS=https://app.yourdomain.com
```

Notes:

- `AUTH_PROVIDER=cognito` requires `boto3` (already in `requirements.txt`).
- `boto3` must be able to call `cognito-idp:AdminAddUserToGroup` and
  `cognito-idp:AdminDisableUser` on this User Pool (attach the same policy as
  the Post-Confirmation Lambda to the task/instance role).
- CORS must allow your Amplify domain.

---

## Deploy the frontend on AWS Amplify

1. **Amplify Console → New app → Host web app**, connect your Git repository.
2. Set the **app root** to `frontend`.
3. Build settings:

   ```yaml
   version: 1
   applications:
     - appRoot: frontend
       frontend:
         phases:
           preBuild:
             commands:
               - npm ci
           build:
             commands:
               - npm run build
         artifacts:
           baseDirectory: dist
           files:
             - '**/*'
         cache:
           paths:
             - node_modules/**/*
   ```

4. **Environment variables** (Amplify Console → *Environment variables*):
   - `VITE_API_BASE` = the public URL of your API (leave empty if the SPA and
     API share a domain and you proxy `/api`).

   The SPA reads Cognito/Turnstile configuration at runtime from
   `GET /api/auth/config`, so no Cognito keys are hard-coded into the build.

5. **Rewrite/redirect rule** so client-side routes resolve to `index.html`:

   | Source | Target | Type |
   | --- | --- | --- |
   | `/<*>` | `/index.html` | `404 (Rewrite)` |

---

## Cloudflare Turnstile (CAPTCHA)

1. In the **Cloudflare dashboard → Turnstile**, add a widget for your domain and
   copy the **Site Key** and **Secret Key**.
2. Put the **site key** in the backend `.env` as `TURNSTILE_SITE_KEY` (the SPA
   receives it from `/api/auth/config`) and the **secret key** in the backend
   `.env` as `TURNSTILE_SECRET_KEY`. Never expose the secret key to the browser.
3. Keep `CAPTCHA_REQUIRED=true` in production.

For local development you may keep Cloudflare's public test keys, or set
`CAPTCHA_REQUIRED=false` to skip the challenge entirely.

---

## Bootstrap the first administrator

In `local` mode, `python seed.py` creates an admin account.

In `cognito` mode no privileged account can self-activate, so create the first
administrator with the AWS CLI:

```bash
# 1. Create the user (verified, no email required)
aws cognito-idp admin-create-user \
  --user-pool-id <USER_POOL_ID> \
  --username admin@yourdomain.com \
  --user-attributes Name=email,Value=admin@yourdomain.com \
                    Name=name,Value="Platform Admin" \
                    Name=custom:requested_role,Value=admin \
                    Name=custom:institution_id,Value=STAFF-0001 \
  --message-action SUPPRESS

# 2. Set a permanent password
aws cognito-idp admin-set-user-password \
  --user-pool-id <USER_POOL_ID> \
  --username admin@yourdomain.com \
  --password '<StrongPassword1>' --permanent

# 3. Add to the Admins group (bypasses the approval queue for the bootstrap user)
aws cognito-idp admin-add-user-to-group \
  --user-pool-id <USER_POOL_ID> \
  --username admin@yourdomain.com \
  --group-name Admins

# 4. Create the matching profile row (status stays pending until synced)
curl -X POST https://api.yourdomain.com/api/auth/sync \
  -H 'Content-Type: application/json' \
  -H "X-Internal-Secret: $INTERNAL_SYNC_SECRET" \
  -d '{"sub":"<SUB>","email":"admin@yourdomain.com","full_name":"Platform Admin",
       "requested_role":"admin","institution_id":"STAFF-0001","email_verified":true}'
```

Then approve the account from the **Role Approvals** queue (or set its status to
`active`) so it is no longer blocked. Every subsequent Teacher/Admin goes through
the normal sign-up → approval flow.

---

## Security model

Access is enforced at **three layers**; a user must pass all of them.

1. **Frontend route guards** — `RequireAuth` blocks non-`active` accounts with
   the Verification Pending screen; `RequireRole` restricts each dashboard.
2. **Cognito group claims** — the ID token carries `cognito:groups`. In Cognito
   mode the API rejects a `Teacher`/`Admin` request unless the token carries the
   matching `Teachers`/`Admins` group claim, so a forged profile cannot grant
   privileged access.
3. **Server-side API guards** — every protected endpoint depends on
   `require_roles(...)` / `get_current_user`, which validate the token signature
   (JWKS), re-check the profile `status` (`active` vs `pending_approval` /
   `rejected`), and verify the group claim. Direct API calls are therefore
   blocked exactly like the UI.

> If you later expose data through **AWS AppSync / Amplify Data** instead of the
> REST API, mirror these rules in the GraphQL schema with owner/group
> authorization, e.g.
> `@auth(rules: [{ allow: groups, groups: ["Admins"] }, { allow: groups, groups: ["Teachers"] }, { allow: groups, groups: ["Students"], operations: [read] }])`.

Additional hardening already in place:

- CAPTCHA is required (and re-verified by a Lambda) before `signUp`, `signIn`,
  and `resetPassword`.
- Passwords are hashed with bcrypt in local mode; Cognito manages them in
  Cognito mode.
- Cognito user-existence errors are suppressed
  (`PreventUserExistenceErrors=ENABLED`) and password-reset responses are generic.
- Rejected accounts are disabled in Cognito and blocked in the API.

---

## API reference

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/auth/config` | — | Auth provider + CAPTCHA/Cognito public config |
| `POST` | `/api/auth/captcha/verify` | — | Exchange a Turnstile token for a signed ticket |
| `POST` | `/api/auth/signup` | ticket | Create the Cognito user (attributes + metadata) |
| `POST` | `/api/auth/confirm-signup` | — | Verify the 6-digit email OTP |
| `POST` | `/api/auth/resend-code` | — | Resend the email OTP |
| `POST` | `/api/auth/login` | ticket | Sign in, return the ID token + profile |
| `POST` | `/api/auth/forgot-password` | ticket | Trigger the Cognito reset code |
| `POST` | `/api/auth/confirm-forgot-password` | — | Set a new password with the reset code |
| `GET` | `/api/auth/me` | user | Current profile (allowed while pending) |
| `POST` | `/api/auth/sync` | secret | Lambda → API profile upsert |
| `GET` | `/api/admin/approvals` | admin | List `pending_approval` accounts |
| `POST` | `/api/admin/approvals/{id}/approve` | admin | Add group + set `active` |
| `POST` | `/api/admin/approvals/{id}/reject` | admin | Set `rejected` + disable |
| `GET` | `/api/admin/users` | admin | List all accounts |
