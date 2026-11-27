import { createHash } from 'node:crypto'

const baseUrl = () => (process.env.DARAJA_BASE_URL || 'https://sandbox.safaricom.co.ke').replace(/\/+$/, '')
const credentialsConfigured = () => Boolean(process.env.DARAJA_CONSUMER_KEY && process.env.DARAJA_CONSUMER_SECRET)

export async function darajaAccessToken() {
  if (!credentialsConfigured()) throw new Error('Daraja credentials are not configured.')
  const credentials = Buffer.from(`${process.env.DARAJA_CONSUMER_KEY}:${process.env.DARAJA_CONSUMER_SECRET}`).toString('base64')
  const response = await fetch(`${baseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` },
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`Daraja OAuth returned HTTP ${response.status}.`)
  const payload = await response.json()
  if (typeof payload.access_token !== 'string') throw new Error('Daraja OAuth returned no access token.')
  return payload.access_token
}

export async function initiateDarajaStk({ token, amountMinor, phoneNumber, accountReference, transactionDescription }) {
  for (const [name, value] of Object.entries({ amountMinor, phoneNumber, accountReference, transactionDescription })) {
    if (!value) throw new Error(`Missing Daraja payment value: ${name}.`)
  }
  if (!process.env.DARAJA_SHORTCODE || !process.env.DARAJA_PASSKEY || !process.env.DARAJA_CALLBACK_URL) {
    throw new Error('Daraja shortcode, passkey and callback URL are required.')
  }
  const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const password = Buffer.from(`${process.env.DARAJA_SHORTCODE}${process.env.DARAJA_PASSKEY}${timestamp}`).toString('base64')
  const response = await fetch(`${baseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: process.env.DARAJA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.max(1, Math.round(Number(amountMinor) / 100)),
      PartyA: String(phoneNumber),
      PartyB: process.env.DARAJA_SHORTCODE,
      PhoneNumber: String(phoneNumber),
      CallBackURL: process.env.DARAJA_CALLBACK_URL,
      AccountReference: String(accountReference).slice(0, 12),
      TransactionDesc: String(transactionDescription).slice(0, 13),
    }),
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error(`Daraja STK request returned HTTP ${response.status}.`)
  const payload = await response.json()
  if (payload.ResponseCode !== '0') throw new Error(payload.ResponseDescription || 'Daraja rejected the payment request.')
  return payload
}

export async function initiateDarajaB2c({ token, amountMinor, phoneNumber, occasion }) {
  const required = {
    amountMinor,
    phoneNumber,
    occasion,
    initiatorName: process.env.DARAJA_B2C_INITIATOR_NAME,
    securityCredential: process.env.DARAJA_B2C_SECURITY_CREDENTIAL,
    shortcode: process.env.DARAJA_SHORTCODE,
    resultUrl: process.env.DARAJA_B2C_RESULT_URL,
    timeoutUrl: process.env.DARAJA_B2C_TIMEOUT_URL,
    callbackSecret: process.env.DARAJA_B2C_CALLBACK_SECRET,
  }
  for (const [name, value] of Object.entries(required)) {
    if (!value) throw new Error(`Missing Daraja B2C payment value: ${name}.`)
  }
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1000 || amountMinor % 100 !== 0) {
    throw new Error('M-PESA B2C payouts must be a positive whole-KSh amount.')
  }
  const callbackUrl = (value) => {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new Error('Daraja B2C callback URLs must use HTTPS.')
    }
    url.searchParams.set('secret', process.env.DARAJA_B2C_CALLBACK_SECRET)
    return url.toString()
  }
  const response = await fetch(`${baseUrl()}/mpesa/b2c/v1/paymentrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      InitiatorName: process.env.DARAJA_B2C_INITIATOR_NAME,
      SecurityCredential: process.env.DARAJA_B2C_SECURITY_CREDENTIAL,
      CommandID: process.env.DARAJA_B2C_COMMAND_ID || 'BusinessPayment',
      Amount: amountMinor / 100,
      PartyA: process.env.DARAJA_SHORTCODE,
      PartyB: String(phoneNumber),
      Remarks: 'Student academic award',
      QueueTimeOutURL: callbackUrl(process.env.DARAJA_B2C_TIMEOUT_URL),
      ResultURL: callbackUrl(process.env.DARAJA_B2C_RESULT_URL),
      Occasion: String(occasion).slice(0, 100),
    }),
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error(`Daraja B2C request returned HTTP ${response.status}.`)
  const payload = await response.json()
  if (payload.ResponseCode !== '0') throw new Error(payload.ResponseDescription || 'Daraja rejected the payout request.')
  return payload
}

export const callbackDigest = (payload) => createHash('sha256').update(JSON.stringify(payload)).digest('hex')
