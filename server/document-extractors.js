import pdfParse from 'pdf-parse/lib/pdf-parse.js'
import mammoth from 'mammoth'
import unzipper from 'unzipper'
import { XMLParser } from 'fast-xml-parser'

const xmlParser = new XMLParser({ ignoreAttributes: false, textNodeName: '#text' })
const collectText = (value) => {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  return Object.entries(value)
    .filter(([key]) => key !== 'rPr' && key !== 'a:rPr')
    .map(([, child]) => collectText(child))
    .join(' ')
}

const extractPdf = async (buffer) => {
  const pages = []
  const result = await pdfParse(buffer, {
    pagerender: async (pageData) => {
      const text = await pageData.getTextContent()
      const content = text.items.map((item) => item.str).join(' ').trim()
      pages.push({ pageNumber: pageData.pageIndex + 1, text: content })
      return content
    },
  })
  if (pages.length) return pages
  return result.text.trim() ? [{ pageNumber: null, text: result.text.trim() }] : []
}

const extractDocx = async (buffer) => {
  const result = await mammoth.extractRawText({ buffer })
  return result.value.trim() ? [{ pageNumber: null, text: result.value.trim() }] : []
}

const extractPptx = async (buffer) => {
  const directory = await unzipper.Open.buffer(buffer)
  const slides = directory.files
    .filter((file) => /^ppt\/slides\/slide\d+\.xml$/i.test(file.path))
    .sort((left, right) => left.path.localeCompare(right.path, undefined, { numeric: true }))
  const pages = []
  for (const [index, slide] of slides.entries()) {
    const xml = xmlParser.parse((await slide.buffer()).toString('utf8'))
    const text = collectText(xml['p:sld']).replace(/\s+/g, ' ').trim()
    if (text) pages.push({ pageNumber: index + 1, text })
  }
  return pages
}

export async function extractAcademicDocument(buffer, mediaType) {
  if (mediaType === 'application/pdf') return extractPdf(buffer)
  if (mediaType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return extractDocx(buffer)
  if (mediaType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return extractPptx(buffer)
  if (mediaType === 'text/plain' || mediaType === 'text/markdown') {
    const text = buffer.toString('utf8').trim()
    return text ? [{ pageNumber: null, text }] : []
  }
  throw new Error(`Unsupported academic media type: ${mediaType}`)
}

export const documentNeedsOcr = (pages) => pages.length === 0
