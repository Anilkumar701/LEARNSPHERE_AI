# AWS Amplify Gen 3 — Database, RLS & S3 Storage Setup

## What Is Included

| File | Purpose |
| --- | --- |
| `../../amplify.jsonc` | Amplify Gen 3 app config (`learnsphere-ai`), Vite build (`frontend/dist`), `backend.auth` (`emailAndPassword` enabled, localhost kept out of `production`) |
| `../../migrations/20261227215447_create_platform_schema_and_rls.sql` | Full PostgreSQL schema (`profiles`, `course_materials`, `library_resources`, `student_xp_logs`, `achievements`), `private` non-recursive RBAC helpers, guard triggers, explicit grants, and RLS policies |
| `bucket-policy.json` | Enforces TLS (`aws:SecureTransport`) and SSE encryption (`AES256`/`aws:kms`) on the S3 bucket |
| `bucket-cors.json` | Allows presigned browser `PUT`/`GET`/`HEAD` uploads directly to S3 (Amplify compute caps request bodies at 6 MB) |
| `iam-cognito-prefix-policies.json` | Least-privilege IAM templates scoped to `materials/*` and `student-uploads/*/${sub}/*` |
| `s3-access-policy.ts` | Server-side authorization and S3 key builders matching DB `CHECK` constraints |

## Note on Amplify Gen 3 Storage

`aws amplifygen3` has **no built-in `storage` / bucket creation commands** (unlike Gen 2's `defineStorage`). Use the **`s3` integration** to attach an existing encrypted S3 bucket (variables `BUCKET_NAME` and `BUCKET_REGION` stay server-side only):

```bash
# 1. Create a bucket (if you do not already have one) — replace <bucket> and <region>
aws s3api create-bucket \
  --bucket <bucket> \
  --region ap-south-1 \
  --create-bucket-configuration LocationConstraint=ap-south-1

# 2. Block all public access
aws s3api put-public-access-block --bucket <bucket> --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

# 3. Verify default encryption is enabled (SSE-S3 or SSE-KMS)
aws s3api get-bucket-encryption --bucket <bucket>

# 4. Apply bucket policy (TLS + SSE enforcement) and CORS (replace placeholders first)
aws s3api put-bucket-policy --bucket <bucket> --policy file://infra/amplify-storage/bucket-policy.json
aws s3api put-bucket-cors --bucket <bucket> --cors-configuration file://infra/amplify-storage/bucket-cors.json

# 5. Connect the bucket to Amplify Gen 3 preview environment
aws amplifygen3 integration connect s3 --name platform_storage --id <bucket> --env preview
```

## Applying the Database Migration

### Option A — Local Stack (requires Docker Desktop or Finch)

```bash
aws amplifygen3 local run
aws amplifygen3 local migration apply
aws amplifygen3 local db lint --schema public,private --level error --fail-on error
```

### Option B — Cloud `preview` Backend (no Docker required)

```bash
aws amplifygen3 app list
aws amplifygen3 deploy                 # deploys to preview and applies migrations/
aws amplifygen3 db lint --env preview --schema public,private --level error --fail-on error
```

## Verify RLS Policies

Never test RLS with `db query` alone (it connects as `amplify_admin`, which bypasses RLS). Test through the Data API (`/rest/...`) with:
1. No JWT (`apikey` only → `anon`): every table must return `401` / `42501`.
2. Pending teacher/admin JWT: `profiles` returns only their own row; `course_materials`, `library_resources`, `student_xp_logs`, `achievements` return `[]`, and inserts fail with `409 WRITE_CONFLICT`.
3. Active student JWT: can read `course_materials`/`library_resources`, can insert only own `student-uploads/{branch}/{userId}/...` library resource with `is_verified = false`, cannot update `role`/`status`/`xp`/`streak_days`, cannot write `course_materials`, `student_xp_logs`, or `achievements`.
4. Active teacher JWT: can upload/update/delete own `course_materials` and verify `library_resources`.
5. Active admin JWT: can read all profiles and approve/reject pending teachers/admins.

Confirm RLS is enabled on all 5 tables:

```bash
aws amplifygen3 db query --env preview \
  "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname"
```
