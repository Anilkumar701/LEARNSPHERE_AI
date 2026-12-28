/**
 * One-time idempotent sync of AWS Cognito User Pool users into Amplify Gen 3
 * PostgreSQL (`auth."user"` + `public.profiles`) using AWS SigV4 `service_role`.
 *
 * Usage:
 *   $env:AMPLIFY_BACKEND_URL="https://source-upload-678ae2--learnsphere-ai.backend.amplify.app"
 *   $env:AWS_REGION="ap-south-1"
 *   node server/syncCognitoUsers.mjs
 */

import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

const POOL_ID = process.env.COGNITO_USER_POOL_ID?.trim() || 'ap-south-1_3ECsnHKnw'
const REGION = process.env.AWS_REGION?.trim() || process.env.COGNITO_REGION?.trim() || 'ap-south-1'
const BACKEND_URL =
  process.env.AMPLIFY_BACKEND_URL?.trim()?.replace(/\/+$/, '') ||
  'https://source-upload-678ae2--learnsphere-ai.backend.amplify.app'

process.env.AWS_REGION = REGION

function loadCognitoUsers() {
  const raw = execFileSync(
    'aws',
    ['--no-cli-pager', 'cognito-idp', 'list-users', '--user-pool-id', POOL_ID, '--region', REGION, '--output', 'json'],
    { encoding: 'utf8' },
  )
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed?.Users) ? parsed.Users : []
}

function getAttr(user, name) {
  const found = (user.Attributes || []).find((a) => a.Name === name)
  return found?.Value?.trim() || ''
}

async function main() {
  const users = loadCognitoUsers()
  console.log(`Found ${users.length} users in Cognito pool ${POOL_ID}`)

  const adminAuth = createServerAdmin({ baseUrl: `${BACKEND_URL}/auth` })
  const db = createClient(BACKEND_URL, { awsCredentialsProvider: fromNodeProviderChain() })

  let synced = 0
  let skipped = 0

  for (const cu of users) {
    const email = getAttr(cu, 'email').toLowerCase()
    if (!email) {
      skipped++
      continue
    }
    const fullName = getAttr(cu, 'name') || email.split('@')[0]
    const rawRole = getAttr(cu, 'custom:requested_role').toLowerCase()
    const role = ['student', 'teacher', 'admin'].includes(rawRole) ? rawRole : 'student'
    const rawInst = getAttr(cu, 'custom:institution_id')
    const confirmed = cu.UserStatus === 'CONFIRMED'
    const institutionId = rawInst || (role === 'student' ? null : `COGNITO-${String(cu.Username).slice(0, 8)}`)
    // Existing confirmed Cognito admins/students become active; unconfirmed wait as pending_approval.
    const status = confirmed ? 'active' : 'pending_approval'

    // 1. Ensure row exists in Amplify `auth."user"`
    const found = await adminAuth.listUsers({ search: { field: 'email', value: email }, limit: 10 })
    let authUser = found?.data?.users?.find((u) => String(u.email || '').toLowerCase() === email)
    if (!authUser) {
      const randomPwd = `Ls!${crypto.randomBytes(16).toString('base64url')}9a`
      const created = await adminAuth.createUser({ email, password: randomPwd, name: fullName })
      if (created?.error) {
        console.error(`  [ERR auth] ${email}:`, created.error.message || created.error)
        skipped++
        continue
      }
      authUser = created?.data?.user || created?.data
    }

    const userId = authUser?.id
    if (!userId) {
      console.error(`  [ERR id] ${email}: no auth user id returned`)
      skipped++
      continue
    }

    // 2. Upsert row into `public.profiles`
    const profile = {
      user_id: userId,
      full_name: fullName,
      email,
      branch: 'CSE',
      role,
      institution_id: institutionId,
      status,
      xp: 0,
      streak_days: 0,
    }
    const { error: upsertErr } = await db.from('profiles').upsert(profile, { onConflict: 'email' })
    if (upsertErr) {
      console.error(`  [ERR profile] ${email}:`, upsertErr.message)
      skipped++
      continue
    }
    console.log(`  [OK] ${email} (${role}, ${status}) -> ${userId}`)
    synced++
  }

  console.log(`\nSync complete: ${synced} synced, ${skipped} skipped.`)
}

main().catch((err) => {
  console.error('Sync failed:', err)
  process.exit(1)
})
