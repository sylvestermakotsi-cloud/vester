export async function sendEmail({ to, subject, html }) {
  if (!process.env.RESEND_API_KEY) throw new Error('Email delivery is not configured. Set RESEND_API_KEY.')
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || 'Vester Tutor AI <onboarding@resend.dev>', to: [to], subject, html }),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`)
  return response.json()
}
