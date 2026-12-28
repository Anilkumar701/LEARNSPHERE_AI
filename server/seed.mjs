/**
 * Idempotent seed script for LearnSphere AI.
 *
 * Generates real downloadable 6-page PDFs for all 5 core Faculty Verified study
 * notes into `frontend/public/study-notes/` so they are available immediately on
 * first launch (locally and when deployed to AWS Amplify).
 *
 * Run with:
 *   node server/seed.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildMultiPagePdf } from './pdfBuilder.mjs'
import { SEEDED_MATERIALS } from './seedData.mjs'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT_DIR, 'frontend', 'public', 'study-notes')

fs.mkdirSync(OUT_DIR, { recursive: true })

let totalPages = 0
for (const mat of SEEDED_MATERIALS) {
  const pdfBuffer = buildMultiPagePdf({
    title: mat.title,
    subtitle: `${mat.branch} · Semester ${mat.semester} · ${mat.subject} · Faculty Verified`,
    pages: mat.pages,
  })
  const outPath = path.join(OUT_DIR, mat.filename)
  fs.writeFileSync(outPath, pdfBuffer)
  totalPages += mat.pages.length
  console.log(
    `[seed] Wrote ${mat.filename} (${mat.pages.length} pages, ${(pdfBuffer.length / 1024).toFixed(1)} KB) -> ${mat.branch} / ${mat.subject}`,
  )
}

console.log(`[seed] Done! ${SEEDED_MATERIALS.length} Faculty Verified PDFs (${totalPages} indexed pages) ready in frontend/public/study-notes/`)
