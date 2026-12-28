/**
 * Minimal zero-dependency PDF 1.4 generator producing valid multi-page PDFs
 * with standard Helvetica fonts that render natively in browsers and parse
 * cleanly with `pdfjs-dist`.
 */

function escapePdfText(text) {
  return String(text)
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '–' || ch === '—') return '-'
      if (ch === '•') return '*'
      if (ch === '→') return '->'
      if (ch === '≥') return '>='
      if (ch === '≤') return '<='
      if (ch === '×') return 'x'
      if (ch === '’' || ch === '‘') return "'"
      if (ch === '“' || ch === '”') return '"'
      return ' '
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function wrapLine(text, maxChars = 84) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const w of words) {
    if (!current) {
      current = w
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`
    } else {
      lines.push(current)
      current = w
    }
  }
  if (current) lines.push(current)
  return lines.length > 0 ? lines : ['']
}

/**
 * Generates a real multi-page PDF Buffer from `{ title, subtitle, pages: [{ page, heading, text }] }`.
 */
export function buildMultiPagePdf({ title, subtitle, pages }) {
  const objects = []
  const addObj = (body) => {
    objects.push(body)
    return objects.length
  }

  const catalogId = addObj('') // placeholder #1
  const pagesId = addObj('') // placeholder #2
  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>')

  const pageIds = []

  for (const pg of pages) {
    const cmds = []
    // Header bar
    cmds.push('0.14 0.19 0.47 rg')
    cmds.push('36 742 540 34 re f')
    cmds.push('1 1 1 rg')
    cmds.push('BT /F2 11 Tf 48 756 Td (' + escapePdfText(title) + ') Tj ET')
    cmds.push('BT /F1 9 Tf 500 756 Td (Page ' + pg.page + ' / ' + pages.length + ') Tj ET')

    // Subtitle on page 1
    let y = 716
    if (pg.page === 1 && subtitle) {
      cmds.push('0.35 0.40 0.48 rg')
      cmds.push('BT /F1 9 Tf 44 ' + y + ' Td (' + escapePdfText(subtitle) + ') Tj ET')
      y -= 22
    }

    // Page heading
    cmds.push('0.08 0.11 0.20 rg')
    cmds.push('BT /F2 15 Tf 44 ' + y + ' Td (' + escapePdfText(`Page ${pg.page}: ${pg.heading}`) + ') Tj ET')
    y -= 24

    // Subtle divider line
    cmds.push('0.85 0.88 0.93 RG 1 w 44 ' + (y + 10) + ' m 568 ' + (y + 10) + ' l S')

    // Body text
    cmds.push('0.15 0.18 0.24 rg')
    const paragraphs = String(pg.text).split('\n')
    for (const para of paragraphs) {
      const trimmed = para.trim()
      if (!trimmed) {
        y -= 10
        continue
      }
      const isHeading = /^(#|\d+\.)\s/.test(trimmed) || (trimmed.endsWith(':') && trimmed.length < 70)
      const wrapped = wrapLine(trimmed.replace(/^#+\s*/, ''), isHeading ? 72 : 84)
      for (const line of wrapped) {
        if (y < 54) break
        const font = isHeading ? '/F2 10.5 Tf' : '/F1 10 Tf'
        cmds.push('BT ' + font + ' 44 ' + y + ' Td (' + escapePdfText(line) + ') Tj ET')
        y -= isHeading ? 16 : 14
      }
    }

    // Footer
    cmds.push('0.50 0.55 0.62 rg')
    cmds.push('BT /F1 8 Tf 44 28 Td (LearnSphere AI - Faculty Verified Study Notes) Tj ET')
    cmds.push('BT /F1 8 Tf 510 28 Td (Page ' + pg.page + ') Tj ET')

    const stream = cmds.join('\n')
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`,
    )
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    )
    pageIds.push(pageId)
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, 'utf8')
}
