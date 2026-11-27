import test from 'node:test'
import assert from 'node:assert/strict'
import { requestOcr } from '../server/document-ocr.js'

test('validates OCR pages and preserves page numbers', async () => {
  const originalFetch = globalThis.fetch
  process.env.OCR_API_URL = 'https://ocr.example.test/extract'
  globalThis.fetch = async () => new Response(JSON.stringify({ pages: [{ pageNumber: 3, text: 'Scanned theorem.' }] }), { status: 200 })
  try {
    const pages = await requestOcr(Buffer.from('pdf'), { original_name: 'scan.pdf', media_type: 'application/pdf' })
    assert.deepEqual(pages, [{ pageNumber: 3, text: 'Scanned theorem.' }])
  } finally {
    globalThis.fetch = originalFetch
    delete process.env.OCR_API_URL
  }
})

test('fails explicitly when OCR is not configured', async () => {
  delete process.env.OCR_API_URL
  await assert.rejects(() => requestOcr(Buffer.from('pdf'), { original_name: 'scan.pdf', media_type: 'application/pdf' }), /OCR is not configured/)
})
