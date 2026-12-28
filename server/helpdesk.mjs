/**
 * Help Desk Agent, Feedback & Query Status Portal backend logic.
 *
 * Uses:
 *   - PostgreSQL `public.support_tickets` & `public.ticket_messages` via Amplify `service_role`
 *     (always called strictly after verifying caller's Cognito JWT + RBAC in `server/index.mjs`).
 *   - Low-token FreeModel AI (`max_tokens: 200` for user help, `180` for staff reply drafts)
 *     with built-in instant FAQ matching + response caching so common questions consume 0 tokens.
 */

import crypto from 'node:crypto'
import { createNotification, getAdminDbClient } from './amplifyApi.mjs'
import { getFreeModelConfig } from './freemodelTutor.mjs'

export const TICKET_CATEGORIES = [
  'Technical Issue',
  'Account & Role Verification',
  'Course / PDF Material',
  'AI Tutor / Quiz',
  'Feature Feedback',
  'Other',
]

export const TICKET_PRIORITIES = ['Low', 'Medium', 'High']
export const TICKET_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed']

const PLATFORM_GUIDE = [
  'Teacher/Admin approval: After Email OTP verification, Teacher/Admin accounts stay pending_approval until an active Admin approves them under Admin -> Role Approvals.',
  '10-mark exam answers: Open AI Tutor (/student/tutor), select a PDF, choose "10-Mark Exam" mode, and ask your question to get structured headings, bullets, compact ASCII diagrams, and [Page X] citations.',
  'Install mobile app (PWA): On Android/Chrome click "Install App" in the sidebar or header (or browser menu -> Install app). On iOS Safari tap Share -> Add to Home Screen.',
  'PDF uploads & verification: Upload PDF/DOC/DOCX/PPT/PPTX under Course Materials or Digital Library. Files are archived permanently in AWS S3 by Academic Year/Batch. Student uploads start as "Student Shared" until a Teacher or Admin clicks Verify.',
  'Quiz generation: Open Quizzes (/student/quizzes), click "Generate from PDF", choose any Course Material, Library PDF, or curated track, pick 5-20 MCQs and difficulty. If FreeModel is busy, LearnSphere generates grounded fallback MCQs from the PDF chunks.',
  'Free courses & roadmaps: Visit Free Courses (/student/discover) or Courses -> Free Courses & Roadmaps for 22 curated W3Schools, GeeksforGeeks, roadmap.sh, and Coursera tracks with YouTube lectures and downloadable PDF notes.',
  'Leaderboard & XP: Complete topics (+XP), watch course videos (+20 XP), complete partner modules (+25 XP), read/download library PDFs, share notes, and submit quizzes to climb the branch & overall leaderboard.',
].join('\n')

const INSTANT_FAQ = [
  {
    match: /(teacher|admin).*(approv|verif|pending)|approv.*(teacher|admin|account)/i,
    answer:
      'After verifying your 6-digit email OTP, **Teacher** and **Admin** accounts remain in `pending_approval` status for security. An active Administrator reviews your Employee/Faculty ID in **Admin → Role Approvals** and clicks **Approve** — you will receive a notification as soon as your account is activated.',
  },
  {
    match: /10[\s-]*mark|five[\s-]*mark|5[\s-]*mark|exam answer/i,
    answer:
      'Open **AI Tutor** (`/student/tutor`), select any uploaded or pre-seeded study PDF, then switch **Answer Mode** to **10-Mark Exam** (or **5-Mark Answer**). Every key fact includes `[Page X]` citations, and repeated questions return instantly from cache using **0 AI tokens**.',
  },
  {
    match: /install|pwa|phone|mobile|home screen|android|ios|iphone/i,
    answer:
      'LearnSphere AI is an installable mobile app (PWA):\n- **Android / Chrome / Edge:** Tap **Install App** in the sidebar/header (or browser menu `⋮` → **Install app**).\n- **iOS Safari:** Tap the **Share** icon → **Add to Home Screen** → **Add**.',
  },
  {
    match: /pdf.*(upload|pending|verif)|student shared|faculty verified/i,
    answer:
      'All uploaded PDFs are stored permanently in **AWS S3** and tagged with their **Academic Year / Batch** (e.g., `2025-26`). **Student uploads** appear immediately with a **Student Shared** badge and notify Teachers/Admins to review and click **Verify** to upgrade them to **Faculty Verified**.',
  },
  {
    match: /quiz|mcq|503|generate.*quiz/i,
    answer:
      'Go to **Quizzes** → **Generate from PDF**, pick any Course Material, Digital Library PDF, or curated roadmap PDF, choose **5 / 10 / 15 / 20 MCQs** and difficulty. Every attempt awards **Leaderboard XP**, and if the external AI service is temporarily busy, LearnSphere automatically generates grounded MCQs directly from the PDF text chunks.',
  },
  {
    match: /xp|streak|leaderboard|badge|point/i,
    answer:
      'You earn XP automatically by completing course topics, watching curated YouTube lectures (**+20 XP**), completing partner course modules (**+25 XP**), reading/downloading/sharing library PDFs, and finishing quizzes. View your rank, streak, charts, and unlocked badges on **Leaderboard**.',
  },
]

const _helpCache = new Map()
const HELP_CACHE_MAX = 200

function normalizeKey(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s]/g, '')
    .trim()
}

export async function answerHelpdeskQuestion({ question }) {
  const cleanQ = String(question || '').trim()
  if (!cleanQ) {
    return { answer: 'Ask any question about LearnSphere AI accounts, courses, PDFs, AI Tutor, quizzes, or installing the mobile app.', cached: true, tokens_used: 0, source: 'faq' }
  }

  const key = normalizeKey(cleanQ)
  if (_helpCache.has(key)) {
    return { ..._helpCache.get(key), cached: true, tokens_used: 0 }
  }

  // Instant 0-token FAQ match for common platform questions
  for (const faq of INSTANT_FAQ) {
    if (faq.match.test(cleanQ)) {
      const payload = { answer: faq.answer, cached: true, tokens_used: 0, source: 'faq' }
      _helpCache.set(key, payload)
      return payload
    }
  }

  // Low-token FreeModel call (max_tokens: 200)
  const cfg = getFreeModelConfig()
  if (cfg.configured) {
    try {
      const resp = await fetch(cfg.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          max_tokens: 200,
          messages: [
            {
              role: 'system',
              content:
                `You are the concise LearnSphere AI Help Desk Agent. Answer in 2-4 crisp bullet points using ONLY this platform guide. If unsure, suggest clicking "Raise a Support Ticket".\nGUIDE:\n${PLATFORM_GUIDE}`,
            },
            { role: 'user', content: cleanQ.slice(0, 400) },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      })
      if (resp.ok) {
        const data = await resp.json()
        const text = data?.choices?.[0]?.message?.content?.trim()
        if (text) {
          const payload = {
            answer: text,
            cached: false,
            tokens_used: data?.usage?.total_tokens ?? null,
            source: 'freemodel',
          }
          if (_helpCache.size >= HELP_CACHE_MAX) {
            const oldest = _helpCache.keys().next().value
            if (oldest) _helpCache.delete(oldest)
          }
          _helpCache.set(key, payload)
          return payload
        }
      }
    } catch (err) {
      console.warn('[helpdesk/ask] FreeModel fallback:', err?.message || err)
    }
  }

  return {
    answer:
      'I couldn’t find an exact instant answer for that question. Try checking:\n- **Role approvals:** Admin → Role Approvals\n- **Study PDFs & Archive:** Digital Library (filter by Academic Year/Branch)\n- **Mobile app:** Click **Install App** in the sidebar\n\nOr click **Still need human help? Raise a Support Ticket** below and an Admin/Teacher will respond directly.',
    cached: true,
    tokens_used: 0,
    source: 'guide-fallback',
  }
}

export async function draftAdminTicketReply({ ticket, messages = [] }) {
  const recent = messages
    .slice(-4)
    .map((m) => `${m.sender_role}: ${String(m.message || '').slice(0, 220)}`)
    .join('\n')

  const cfg = getFreeModelConfig()
  if (cfg.configured) {
    try {
      const resp = await fetch(cfg.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.3,
          max_tokens: 180,
          messages: [
            {
              role: 'system',
              content:
                'Draft a polite, concise, actionable official support reply (3-4 sentences max) for a LearnSphere AI support ticket. Do not include placeholder brackets unless essential.',
            },
            {
              role: 'user',
              content: `Ticket ${ticket.ticket_code} | Category: ${ticket.category} | Status: ${ticket.status}\nSubject: ${ticket.subject}\nDescription: ${ticket.description}\n${recent ? `Recent thread:\n${recent}` : ''}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      })
      if (resp.ok) {
        const data = await resp.json()
        const draft = data?.choices?.[0]?.message?.content?.trim()
        if (draft) return { draft, source: 'freemodel' }
      }
    } catch (err) {
      console.warn('[helpdesk/draft] FreeModel fallback:', err?.message || err)
    }
  }

  return {
    draft: `Hi ${ticket.user_name},\n\nThank you for reaching out regarding "${ticket.subject}" (${ticket.ticket_code}). Our team has reviewed your ${ticket.category.toLowerCase()} request and updated its status accordingly. Please reply here if you need any further assistance.\n\nBest regards,\nLearnSphere AI Support Team`,
    source: 'template-fallback',
  }
}

function generateTicketCode() {
  const num = 1000 + (crypto.randomInt(0, 8999))
  return `TKT-${num}`
}

export async function createSupportTicket(user, body) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: false, status: 503, error: 'Database unavailable.' }

  const category = TICKET_CATEGORIES.includes(body.category) ? body.category : 'Other'
  const priority = TICKET_PRIORITIES.includes(body.priority) ? body.priority : 'Medium'
  const subject = String(body.subject || '').trim()
  const description = String(body.description || '').trim()
  const attachmentUrl = body.attachment_url && String(body.attachment_url).trim()
    ? String(body.attachment_url).trim().slice(0, 500)
    : null

  if (!subject || !description) {
    return { ok: false, status: 400, error: 'Subject and detailed description are required.' }
  }

  const assignedRole = category === 'Course / PDF Material' ? 'teacher' : 'admin'

  // Retry once on rare ticket_code collision
  let ticket = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = generateTicketCode()
    const { data, error } = await db
      .from('support_tickets')
      .insert({
        ticket_code: code,
        user_id: user.user_id,
        user_name: user.full_name,
        user_email: user.email,
        user_role: user.role,
        category,
        subject: subject.slice(0, 180),
        description: description.slice(0, 3000),
        attachment_url: attachmentUrl,
        priority,
        status: 'Open',
        assigned_role: assignedRole,
      })
      .select()
    if (!error && data) {
      ticket = Array.isArray(data) ? data[0] : data
      break
    }
    if (error && !/duplicate|unique/i.test(error.message)) {
      return { ok: false, status: 400, error: error.message }
    }
  }
  if (!ticket) return { ok: false, status: 500, error: 'Could not allocate a unique ticket code.' }

  // Store opening message in thread
  await db.from('ticket_messages').insert({
    ticket_id: ticket.id,
    sender_id: user.user_id,
    sender_name: user.full_name,
    sender_role: user.role,
    message: description.slice(0, 3000),
    is_ai_reply: false,
  })

  // Notify Admins always, and Teachers too for Course / PDF Material tickets
  void createNotification({
    recipientRole: 'admin',
    senderName: user.full_name,
    senderRole: user.role,
    title: `New Ticket ${ticket.ticket_code} (${priority})`,
    message: `${category}: ${ticket.subject}`,
    link: '/admin/helpdesk',
  })
  if (category === 'Course / PDF Material') {
    void createNotification({
      recipientRole: 'teacher',
      senderName: user.full_name,
      senderRole: user.role,
      title: `Course/PDF Query ${ticket.ticket_code}`,
      message: `${user.full_name}: ${ticket.subject}`,
      link: '/teacher/helpdesk',
    })
  }

  return { ok: true, status: 201, data: ticket }
}

export async function listSupportTickets(user, { scope = 'mine', status = '', category = '', priority = '', role = '', q = '' } = {}) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: true, tickets: [] }
  let query = db.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(200)

  if (scope === 'all' && user.role === 'admin' && user.status === 'active') {
    // Admin sees every ticket
  } else if (scope === 'assigned' && user.role === 'teacher' && user.status === 'active') {
    query = query.or(`assigned_role.eq.teacher,user_id.eq.${user.user_id}`)
  } else {
    query = query.eq('user_id', user.user_id)
  }

  if (status && TICKET_STATUSES.includes(status)) query = query.eq('status', status)
  if (category && TICKET_CATEGORIES.includes(category)) query = query.eq('category', category)
  if (priority && TICKET_PRIORITIES.includes(priority)) query = query.eq('priority', priority)
  if (role && ['student', 'teacher', 'admin'].includes(role)) query = query.eq('user_role', role)

  const { data, error } = await query
  if (error) {
    console.warn('[helpdesk] list error:', error.message)
    return { ok: true, tickets: [] }
  }
  let tickets = Array.isArray(data) ? data : []
  const needle = String(q || '').trim().toLowerCase()
  if (needle) {
    tickets = tickets.filter(
      (t) =>
        String(t.ticket_code || '').toLowerCase().includes(needle) ||
        String(t.subject || '').toLowerCase().includes(needle) ||
        String(t.user_name || '').toLowerCase().includes(needle) ||
        String(t.user_email || '').toLowerCase().includes(needle),
    )
  }
  return { ok: true, tickets }
}

export async function getSupportTicketDetail(user, ticketId) {
  const db = getAdminDbClient()
  if (!db || !user || !ticketId) return { ok: false, status: 400, error: 'Missing ticket id.' }
  const { data: ticketRows, error } = await db.from('support_tickets').select('*').eq('id', ticketId).limit(1)
  if (error || !ticketRows?.[0]) return { ok: false, status: 404, error: 'Ticket not found.' }
  const ticket = ticketRows[0]
  const canView =
    ticket.user_id === user.user_id ||
    (user.role === 'admin' && user.status === 'active') ||
    (user.role === 'teacher' && user.status === 'active' && ticket.assigned_role === 'teacher')
  if (!canView) return { ok: false, status: 403, error: 'Access denied.' }

  const { data: messages } = await db
    .from('ticket_messages')
    .select('*')
    .eq('ticket_id', ticket.id)
    .order('created_at', { ascending: true })
  return { ok: true, ticket, messages: Array.isArray(messages) ? messages : [] }
}

export async function updateSupportTicket(user, ticketId, body) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: false, status: 503, error: 'Database unavailable.' }
  const detail = await getSupportTicketDetail(user, ticketId)
  if (!detail.ok) return detail
  const isStaff = (user.role === 'admin' || user.role === 'teacher') && user.status === 'active'
  if (!isStaff) return { ok: false, status: 403, error: 'Only admins or assigned teachers can update ticket status.' }

  const patch = { updated_at: new Date().toISOString() }
  if (TICKET_STATUSES.includes(body.status)) patch.status = body.status
  if (TICKET_PRIORITIES.includes(body.priority)) patch.priority = body.priority

  const { data, error } = await db.from('support_tickets').update(patch).eq('id', ticketId).select()
  if (error) return { ok: false, status: 400, error: error.message }
  const updated = Array.isArray(data) ? data[0] : data

  if (patch.status && updated?.user_id && updated.user_id !== user.user_id) {
    void createNotification({
      recipientId: updated.user_id,
      recipientRole: updated.user_role,
      senderName: user.full_name,
      senderRole: user.role,
      title: `Ticket ${updated.ticket_code} → ${updated.status}`,
      message: `${user.full_name} updated "${updated.subject}" status to ${updated.status}.`,
      link: `/${updated.user_role}/helpdesk`,
    })
  }
  return { ok: true, ticket: updated }
}

export async function addSupportTicketMessage(user, ticketId, body) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: false, status: 503, error: 'Database unavailable.' }
  const detail = await getSupportTicketDetail(user, ticketId)
  if (!detail.ok) return detail
  const text = String(body.message || '').trim()
  if (!text) return { ok: false, status: 400, error: 'Message text is required.' }

  const { data, error } = await db
    .from('ticket_messages')
    .insert({
      ticket_id: ticketId,
      sender_id: user.user_id,
      sender_name: user.full_name,
      sender_role: user.role,
      message: text.slice(0, 3000),
      is_ai_reply: Boolean(body.is_ai_reply),
    })
    .select()
  if (error) return { ok: false, status: 400, error: error.message }
  const msg = Array.isArray(data) ? data[0] : data

  const ticket = detail.ticket
  await db.from('support_tickets').update({ updated_at: new Date().toISOString() }).eq('id', ticketId)

  // Notify the other party immediately
  if (user.user_id !== ticket.user_id) {
    void createNotification({
      recipientId: ticket.user_id,
      recipientRole: ticket.user_role,
      senderName: user.full_name,
      senderRole: user.role,
      title: `Reply on ${ticket.ticket_code}`,
      message: `${user.full_name}: ${text.slice(0, 120)}`,
      link: `/${ticket.user_role}/helpdesk`,
    })
  } else {
    void createNotification({
      recipientRole: ticket.assigned_role || 'admin',
      senderName: user.full_name,
      senderRole: user.role,
      title: `Follow-up on ${ticket.ticket_code}`,
      message: `${user.full_name}: ${text.slice(0, 120)}`,
      link: `/${ticket.assigned_role || 'admin'}/helpdesk`,
    })
  }

  return { ok: true, status: 201, message: msg }
}
