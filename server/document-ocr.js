import { randomUUID } from 'node:crypto'

const parsePages = (payload) => {
  if (!Array.isArray(payload?.pages)) throw new Error('OCR provider returned no pages.')
  return payload.pages.map((page, index) => {
    if (!page || typeof page.text !== 'string' || page.text.length > 200000) {
      throw new Error(`OCR provider returned an invalid page at index ${index}.`)
    }
    return {
      pageNumber: Number.isInteger(page.pageNumber) && page.pageNumber > 0 ? page.pageNumber : index + 1,
      text: page.text.trim(),
    }
  }).filter((page) => page.text)
}

export async function requestOcr(buffer, document) {
  const endpoint = process.env.OCR_API_URL
  if (!endpoint) throw new Error('OCR is not configured. Set OCR_API_URL on the server.')
  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: process.env.OCR_API_KEY ? `Bearer ${process.env.OCR_API_KEY}` : '',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: document.original_name,
        mediaType: document.media_type,
        contentBase64: buffer.toString('base64'),
      }),
      signal: AbortSignal.timeout(Number(process.env.OCR_TIMEOUT_MS || 120000)),
    })
  } catch {
    throw new Error('The OCR provider could not be reached.')
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`The OCR provider returned HTTP ${response.status}.`)
  }
  return parsePages(await response.json())
}

export const ocrJobId = () => randomUUID()
