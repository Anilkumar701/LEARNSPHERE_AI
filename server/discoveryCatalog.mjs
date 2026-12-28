/**
 * Unified Free Courses & Roadmaps Discovery Catalog (`GET /api/discovery/*`).
 *
 * Serves all 18 curated tracks (6 W3Schools, 6 GeeksforGeeks, 6 roadmap.sh) plus
 * 4 Coursera Free Audit tracks — every track includes verified YouTube embeds
 * (`youtube-nocookie.com/embed/...`), chapter breakdowns, and structured study
 * material blocks so `/student/discover` ALWAYS loads cleanly with HTTP 200.
 */

import { CURATED_TRACKS, getTrackS3Key } from './catalogSeedData.mjs'

const COURSERA_TRACKS = [
  {
    id: 'coursera-ml-spec',
    slug: 'coursera-ml-specialization',
    platform: 'Coursera',
    title: 'Machine Learning Specialization (Free Audit)',
    external_url: 'https://www.coursera.org/specializations/machine-learning-introduction',
    primary_branch: 'AIML',
    branches: ['AIML', 'CSE', 'ISE'],
    semester: 5,
    subject: 'Machine Learning',
    level: 'Intermediate',
    description: 'Supervised learning, regression, classification, neural networks, decision trees, and clustering.',
    filename: 'GFG_DataScience_ML_DL_Notes.pdf',
    videos: [
      { id: 'NWONeJKn6kc', title: 'Machine Learning Course for Beginners', channel: 'freeCodeCamp.org', duration: '9h 52m', timestamps: ['00:00 Supervised Learning', '02:00 kNN & SVM', '05:30 Regression'] },
      { id: 'aircAruvnKk', title: 'But what is a neural network? | Deep learning chapter 1', channel: '3Blue1Brown', duration: '19m', timestamps: ['00:00 Neurons', '00:09 Gradient Descent'] },
    ],
    pages: [
      { page: 1, heading: 'Supervised Learning Foundations', text: 'Supervised models learn a mapping from labeled inputs X to outputs y: regression predicts continuous values (MSE loss) while classification predicts discrete classes (Cross-Entropy loss). Always split data into train, validation, and test sets.' },
      { page: 2, heading: 'Gradient Descent & Regularization', text: 'Gradient descent updates parameters iteratively opposite the cost gradient scaled by learning rate alpha. Prevent overfitting with L2 regularization, feature scaling, and cross-validation.' },
      { page: 3, heading: 'Neural Networks & Decision Trees', text: 'Neural networks compose linear layers and non-linear activations (ReLU, sigmoid, softmax). Tree ensembles (Random Forest, XGBoost) excel on structured tabular datasets.' },
      { page: 4, heading: 'Unsupervised Learning & Evaluation', text: 'Clustering (K-Means) groups unlabeled points by similarity; PCA reduces dimensionality. Evaluate imbalanced classifiers with Precision, Recall, F1-score, and ROC-AUC.' },
    ],
  },
  {
    id: 'coursera-it-python',
    slug: 'coursera-google-it-python',
    platform: 'Coursera',
    title: 'Google IT Automation with Python (Free Audit)',
    external_url: 'https://www.coursera.org/professional-certificates/google-it-automation',
    primary_branch: 'Common',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 3,
    subject: 'Python Automation',
    level: 'Beginner',
    description: 'Automate everyday system tasks with Python scripting, regex, OS modules, Git, and debugging.',
    filename: 'W3_Python_Data_Backend_Notes.pdf',
    videos: [
      { id: 'rfscVS0vtbw', title: 'Learn Python - Full Course for Beginners [Tutorial]', channel: 'freeCodeCamp.org', duration: '4h 26m', timestamps: ['00:00 Basics', '02:40 Functions & Files', '03:45 OOP'] },
    ],
    pages: [
      { page: 1, heading: 'Automation Scripting with Python', text: 'Use pathlib, os, shutil, and subprocess (argument lists, never raw shell interpolation) to automate file management, backups, and log parsing safely.' },
      { page: 2, heading: 'Regular Expressions & Log Parsing', text: 'Python re module extracts structured IPs, timestamps, and error codes from server logs. Prefer compiled raw regex strings r"..." and handle missing matches cleanly.' },
      { page: 3, heading: 'Testing & Debugging', text: 'Write automated unit tests with pytest/unittest covering edge cases and failure paths. Reproduce bugs with minimal fixtures before patching.' },
      { page: 4, heading: 'Git & Production Hygiene', text: 'Version automation scripts in Git with clear commits, pin dependencies, read credentials from environment variables, and run cron jobs with structured logging.' },
    ],
  },
  {
    id: 'coursera-cloud-basics',
    slug: 'coursera-cloud-computing-basics',
    platform: 'Coursera',
    title: 'Cloud Computing Basics (Free Audit)',
    external_url: 'https://www.coursera.org/learn/cloud-computing-basics',
    primary_branch: 'Common',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 6,
    subject: 'Cloud Computing',
    level: 'Beginner',
    description: 'Core cloud service models (IaaS/PaaS/SaaS), virtualization, cloud storage, security, and cost fundamentals.',
    filename: 'W3_AWS_Cloud_Essentials_Notes.pdf',
    videos: [
      { id: '3hLmDS179YE', title: 'AWS Certified Cloud Practitioner Training Full Course', channel: 'freeCodeCamp.org', duration: '4h', timestamps: ['00:00 Regions & AZs', '01:15 Compute & Storage'] },
    ],
    pages: [
      { page: 1, heading: 'Cloud Service & Deployment Models', text: 'IaaS provides virtual compute/networks; PaaS manages runtimes & deployment; SaaS delivers complete apps. Deploy across public, private, or hybrid models.' },
      { page: 2, heading: 'Elasticity & High Availability', text: 'Horizontal auto-scaling spreads traffic across multiple Availability Zones behind load balancers so single hardware failures do not drop user traffic.' },
      { page: 3, heading: 'Cloud Security Essentials', text: 'Follow the shared responsibility model, least-privilege IAM roles, encryption in transit (TLS) and at rest (SSE-S3/KMS), and strict secret management.' },
      { page: 4, heading: 'FinOps & Cost Monitoring', text: 'Right-size compute instances, use serverless/object storage tiers, shut down unused preview environments, and enable budget alerts.' },
    ],
  },
  {
    id: 'coursera-algorithms-1',
    slug: 'coursera-algorithms-part-1',
    platform: 'Coursera',
    title: 'Algorithms, Part I (Free Audit)',
    external_url: 'https://www.coursera.org/learn/algorithms-part1',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'AIML'],
    semester: 4,
    subject: 'Algorithms',
    level: 'Intermediate',
    description: 'Union-Find, stacks/queues, mergesort, quicksort, priority queues, balanced BSTs, and hash tables.',
    filename: 'W3_DSA_Basics_Notes.pdf',
    videos: [
      { id: 'RBSGKlAvoiM', title: 'Data Structures Easy to Advanced Course', channel: 'freeCodeCamp.org', duration: '8h 03m', timestamps: ['00:00 Linear Structures', '03:20 Union-Find', '04:40 Hash Tables'] },
    ],
    pages: [
      { page: 1, heading: 'Union-Find & Dynamic Connectivity', text: 'Weighted Quick-Union with path compression solves dynamic connectivity in near-constant amortized O(alpha(n)) time per union/find operation.' },
      { page: 2, heading: 'Elementary & Efficient Sorting', text: 'Mergesort guarantees O(n log n) stability using O(n) buffer. Quicksort averages O(n log n) in-place with randomized shuffle and 3-way partitioning for duplicates.' },
      { page: 3, heading: 'Priority Queues & Balanced BSTs', text: 'Binary heaps support O(log n) insert and delete-max. Red-Black BSTs guarantee O(log n) worst-case search, insert, and ordered iteration.' },
      { page: 4, heading: 'Hash Tables & Complexity', text: 'Separate chaining and linear probing provide O(1) expected lookup given good hash dispersion and load factor management.' },
    ],
  },
]

const ALL_RAW_TRACKS = [...CURATED_TRACKS, ...COURSERA_TRACKS]

function toCatalogVideo(v) {
  if (!v) return null
  return {
    video_id: v.id,
    title: v.title,
    channel: v.channel || null,
    url: `https://www.youtube.com/watch?v=${v.id}`,
    embed_url: `https://www.youtube-nocookie.com/embed/${v.id}`,
    thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
  }
}

function toCatalogTrack(raw) {
  const firstVideo = toCatalogVideo(raw.videos?.[0])
  const chapters = (raw.pages || []).map((page, idx) => {
    const matchedVideo = raw.videos?.[idx] || raw.videos?.[idx % Math.max(1, raw.videos?.length || 1)] || null
    const s3Key = raw.slug && CURATED_TRACKS.some((t) => t.id === raw.id) ? getTrackS3Key(raw) : ''
    return {
      id: `${raw.id}-ch-${page.page}`,
      title: `Module ${page.page}: ${page.heading}`,
      url: raw.external_url,
      video: toCatalogVideo(matchedVideo),
      pdf_url: s3Key ? `/course-notes/${raw.filename}` : `/course-notes/${raw.filename}`,
      page_number: page.page,
    }
  })

  return {
    id: raw.id,
    title: raw.title,
    provider: raw.platform,
    category: raw.subject,
    level: raw.level || 'Beginner',
    description: raw.description,
    url: raw.external_url,
    chapter_count: chapters.length,
    video: firstVideo,
    chapters,
  }
}

export function getDiscoveryCatalog({ q = '', category = '', provider = '' } = {}) {
  const allTracks = ALL_RAW_TRACKS.map(toCatalogTrack)
  const providers = [...new Set(allTracks.map((t) => t.provider))]
  const categories = [...new Set(allTracks.map((t) => t.category))]

  const needle = String(q || '').trim().toLowerCase()
  const catFilter = String(category || '').trim().toLowerCase()
  const provFilter = String(provider || '').trim().toLowerCase()

  const tracks = allTracks.filter((t) => {
    if (catFilter && catFilter !== 'all' && t.category.toLowerCase() !== catFilter) return false
    if (provFilter && provFilter !== 'all' && t.provider.toLowerCase() !== provFilter) return false
    if (!needle) return true
    return (
      t.title.toLowerCase().includes(needle) ||
      t.description.toLowerCase().includes(needle) ||
      t.category.toLowerCase().includes(needle) ||
      t.provider.toLowerCase().includes(needle)
    )
  })

  return {
    fetched_at: new Date().toISOString(),
    count: tracks.length,
    providers,
    categories,
    tracks,
  }
}

export function getDiscoveryTrackById(id) {
  const needle = String(id || '').trim().toLowerCase()
  const raw = ALL_RAW_TRACKS.find((t) => t.id.toLowerCase() === needle || t.slug.toLowerCase() === needle)
  return raw ? toCatalogTrack(raw) : null
}

export function searchDiscoveryVideo(q = '') {
  const needle = String(q || '').trim().toLowerCase()
  if (needle) {
    for (const raw of ALL_RAW_TRACKS) {
      const text = `${raw.title} ${raw.subject} ${raw.platform} ${(raw.pages || []).map((p) => p.heading).join(' ')}`.toLowerCase()
      if (text.includes(needle) || needle.split(/\s+/).some((w) => w.length > 3 && text.includes(w))) {
        const matchVid = (raw.videos || []).find((v) => v.title.toLowerCase().includes(needle)) || raw.videos?.[0]
        if (matchVid) return toCatalogVideo(matchVid)
      }
    }
  }
  return toCatalogVideo(ALL_RAW_TRACKS[0]?.videos?.[0])
}

export function getDiscoveryMaterial({ url = '', title = '' } = {}) {
  const needleTitle = String(title || '').trim().toLowerCase()
  const needleUrl = String(url || '').trim().toLowerCase()

  const raw =
    ALL_RAW_TRACKS.find(
      (t) =>
        (needleTitle && t.title.toLowerCase() === needleTitle) ||
        (needleTitle && (t.pages || []).some((p) => needleTitle.includes(p.heading.toLowerCase()))),
    ) ||
    ALL_RAW_TRACKS.find((t) => needleUrl && t.external_url.toLowerCase() === needleUrl) ||
    ALL_RAW_TRACKS[0]

  const blocks = []
  if (raw) {
    blocks.push({ type: 'heading', level: 2, text: raw.title })
    blocks.push({ type: 'paragraph', level: null, text: raw.description })
    for (const page of raw.pages || []) {
      blocks.push({ type: 'heading', level: 3, text: `Page ${page.page}: ${page.heading}` })
      blocks.push({ type: 'paragraph', level: null, text: page.text })
    }
    if (Array.isArray(raw.videos) && raw.videos.length > 0) {
      blocks.push({ type: 'heading', level: 3, text: 'Recommended Video Lectures' })
      for (const v of raw.videos) {
        blocks.push({ type: 'list', level: null, text: `${v.title} — ${v.channel} (${v.duration})` })
      }
    }
  }

  return {
    url: url || raw?.external_url || 'https://www.w3schools.com/',
    title: title || raw?.title || 'Study Material',
    provider: raw?.platform || null,
    pdf_url: raw?.filename ? `/course-notes/${raw.filename}` : null,
    pdf_filename: raw?.filename || null,
    blocks,
  }
}

export async function autoSeedCatalogOnBoot(getAdminDbClient) {
  try {
    const db = getAdminDbClient?.()
    if (!db) return
    const { data: admins } = await db
      .from('profiles')
      .select('user_id')
      .eq('role', 'admin')
      .eq('status', 'active')
      .limit(1)
    const ownerId = Array.isArray(admins) && admins[0]?.user_id ? admins[0].user_id : null
    if (!ownerId) return

    // Quick existence check so subsequent warm boots skip redundant writes.
    const { data: existing } = await db.from('pdf_chunks').select('id').limit(72)
    if (Array.isArray(existing) && existing.length >= 72) {
      return
    }

    let count = 0
    for (const track of CURATED_TRACKS) {
      const s3Key = getTrackS3Key(track)
      const rows = track.pages.map((p) => ({
        source_key: s3Key,
        source_type: 'course',
        document_title: track.title,
        branch: track.primary_branch,
        semester: track.semester,
        subject: track.subject,
        page_number: p.page,
        chunk_text: `${p.heading}: ${p.text}`,
        owner_id: ownerId,
      }))
      const { error } = await db.from('pdf_chunks').upsert(rows, { onConflict: 'source_key,page_number' })
      if (!error) count += rows.length
    }
    if (count > 0) console.log(`[LearnSphere AI] Auto-seeded ${count} pdf_chunks rows on boot.`)
  } catch (err) {
    console.warn('[LearnSphere AI] Boot auto-seed skipped:', err?.message || err)
  }
}
