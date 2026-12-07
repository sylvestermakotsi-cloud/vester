import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

async function availablePort() {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolve)
  })
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()))
  return port
}

test('verified reward deposits, student award requests, and finance-approved payouts reconcile once', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-reward-money-'))
  const appPort = await availablePort()
  let providerPort = await availablePort()
  while (providerPort === appPort) providerPort = await availablePort()
  const baseUrl = `http://127.0.0.1:${appPort}`
  const providerUrl = `http://127.0.0.1:${providerPort}`
  const callbackSecret = 'reward-test-callback-secret'
  let stkRequestCount = 0
  let stkPayload = null
  let b2cPayload = null
  const provider = createHttpServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    res.setHeader('Content-Type', 'application/json')
    if (req.url.startsWith('/oauth/')) {
      res.end(JSON.stringify({ access_token: 'test-daraja-token' }))
    } else if (req.url.startsWith('/mpesa/stkpush/')) {
      stkPayload = JSON.parse(body)
      stkRequestCount += 1
      res.end(JSON.stringify({ ResponseCode: '0', CheckoutRequestID: `STK-${stkRequestCount}` }))
    } else if (req.url.startsWith('/mpesa/b2c/')) {
      b2cPayload = JSON.parse(body)
      res.end(JSON.stringify({ ResponseCode: '0', ConversationID: 'B2C-CONVERSATION', OriginatorConversationID: 'B2C-ORIGINATOR' }))
    } else {
      res.statusCode = 404
      res.end(JSON.stringify({ error: 'Not found' }))
    }
  })
  await new Promise((resolve) => provider.listen(providerPort, '127.0.0.1', resolve))
  const server = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(appPort),
      JWT_SECRET: 'isolated-reward-money-test-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      OPENAI_API_KEY: '',
      RESEND_API_KEY: '',
      DARAJA_BASE_URL: providerUrl,
      DARAJA_CONSUMER_KEY: 'test-consumer-key',
      DARAJA_CONSUMER_SECRET: 'test-consumer-secret',
      DARAJA_SHORTCODE: '123456',
      DARAJA_PASSKEY: 'test-passkey',
      DARAJA_CALLBACK_URL: `https://example.test/api/payments/daraja/callback?secret=${callbackSecret}`,
      DARAJA_CALLBACK_SECRET: callbackSecret,
      DARAJA_B2C_INITIATOR_NAME: 'test-initiator',
      DARAJA_B2C_SECURITY_CREDENTIAL: 'test-security-credential',
      DARAJA_B2C_RESULT_URL: 'https://example.test/api/payments/daraja/b2c/result',
      DARAJA_B2C_TIMEOUT_URL: 'https://example.test/api/payments/daraja/b2c/timeout',
      DARAJA_B2C_CALLBACK_SECRET: callbackSecret,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  server.stdout.on('data', (chunk) => { serverOutput += chunk })
  server.stderr.on('data', (chunk) => { serverOutput += chunk })
  let database
  try {
    let ready = false
    for (let attempt = 0; attempt < 160; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) { ready = true; break }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)
    database = new DatabaseSync(join(directory, 'data', 'test.sqlite'))

    const apiRequest = async (path, cookie, method = 'GET', body) => {
      try {
        return await fetch(`${baseUrl}/api${path}`, {
          method,
          headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(15000),
        })
      } catch (error) {
        throw new Error(`${method} /api${path} failed: ${error.message}`)
      }
    }
    const registerUser = async (email) => {
      const response = await apiRequest('/auth/register', '', 'POST', { email, password: 'secure-test-password', displayName: email })
      assert.equal(response.status, 201)
      const payload = await response.json()
      return { id: payload.user.id, cookie: response.headers.get('set-cookie').split(';', 1)[0] }
    }
    const teacher = await registerUser('reward-teacher@example.test')
    const subjectTeacher = await registerUser('reward-subject-teacher@example.test')
    const finance = await registerUser('reward-finance@example.test')
    const student = await registerUser('reward-student@example.test')
    const institutionId = 'default-tutor-community'
    database.prepare("UPDATE institution_memberships SET role = 'teacher' WHERE institution_id = ? AND user_id = ?").run(institutionId, teacher.id)
    database.prepare("UPDATE institution_memberships SET role = 'teacher' WHERE institution_id = ? AND user_id = ?").run(institutionId, subjectTeacher.id)
    database.prepare("UPDATE institution_memberships SET role = 'finance_officer' WHERE institution_id = ? AND user_id = ?").run(institutionId, finance.id)
    database.prepare('UPDATE users SET email_verified = 1, account_status = ? WHERE id = ?').run('active', student.id)
    const subscriptionCheckout = await apiRequest('/subscription/checkout', student.cookie, 'POST', {
      planId: 'plan-basic', phoneNumber: '0712345678', idempotencyKey: randomUUID(),
    })
    assert.equal(subscriptionCheckout.status, 201)
    const subscriptionCheckoutPayload = await subscriptionCheckout.json()
    const subscriptionPayment = database.prepare('SELECT * FROM payments WHERE id = ?').get(subscriptionCheckoutPayload.payment.id)
    const subscriptionCallback = {
      Body: { stkCallback: { CheckoutRequestID: subscriptionPayment.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 100 }, { Name: 'PhoneNumber', Value: 254712345678 }, { Name: 'MpesaReceiptNumber', Value: 'SUB-RECEIPT-1' }] } } },
    }
    const confirmSubscriptionPayment = () => fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(subscriptionCallback),
    })
    assert.equal((await confirmSubscriptionPayment()).status, 200)
    assert.equal((await confirmSubscriptionPayment()).status, 200)
    assert.equal(database.prepare('SELECT status FROM payments WHERE id = ?').get(subscriptionPayment.id).status, 'succeeded')
    assert.equal(database.prepare('SELECT state FROM subscription_entitlements WHERE user_id = ?').get(student.id).state, 'ACTIVE')
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM invoices WHERE subscription_id = ?').get(subscriptionPayment.subscription_id).count, 1)
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM payment_callback_events WHERE payment_id = ?').get(subscriptionPayment.id).count, 1)
    const callbackEvent = database.prepare('SELECT * FROM payment_callback_events WHERE payment_id = ?').get(subscriptionPayment.id)
    assert.equal(callbackEvent.event_type, 'payment.succeeded')
    assert.throws(() => database.prepare('UPDATE payment_callback_events SET event_type = ? WHERE id = ?').run('changed', callbackEvent.id), /append-only/i)
    assert.throws(() => database.prepare('DELETE FROM payment_callback_events WHERE id = ?').run(callbackEvent.id), /append-only/i)
    const mismatchedSubscriptionCheckout = await apiRequest('/subscription/checkout', student.cookie, 'POST', {
      planId: 'plan-pro', phoneNumber: '0712345678', idempotencyKey: randomUUID(),
    })
    assert.equal(mismatchedSubscriptionCheckout.status, 201)
    const mismatchedSubscriptionCheckoutPayload = await mismatchedSubscriptionCheckout.json()
    const mismatchedSubscriptionPayment = database.prepare('SELECT * FROM payments WHERE id = ?').get(mismatchedSubscriptionCheckoutPayload.payment.id)
    const mismatchedSubscriptionCallback = {
      Body: { stkCallback: { CheckoutRequestID: mismatchedSubscriptionPayment.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 149 }, { Name: 'PhoneNumber', Value: 254712345678 }, { Name: 'MpesaReceiptNumber', Value: 'SUB-RECEIPT-2' }] } } },
    }
    const mismatchedSubscriptionConfirmation = await fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mismatchedSubscriptionCallback),
    })
    assert.equal(mismatchedSubscriptionConfirmation.status, 200)
    assert.equal(database.prepare('SELECT status FROM payments WHERE id = ?').get(mismatchedSubscriptionPayment.id).status, 'failed')
    assert.equal(database.prepare('SELECT state FROM subscription_entitlements WHERE user_id = ?').get(student.id).state, 'PAYMENT_FAILED')
    assert.equal(database.prepare('SELECT event_type FROM payment_callback_events WHERE payment_id = ?').get(mismatchedSubscriptionPayment.id).event_type, 'payment.mismatch')

    const feeCategoryId = randomUUID()
    const feeAccountId = randomUUID()
    const monthlyBillId = randomUUID()
    database.prepare(`INSERT INTO fee_categories
      (id, institution_id, name, amount_minor, minimum_payment_minor, maximum_payment_minor)
      VALUES (?, ?, 'Posted tuition', 1000, 1, 1000)`).run(feeCategoryId, institutionId)
    database.prepare(`INSERT INTO student_fee_accounts
      (id, institution_id, student_id, fee_category_id, assessed_minor, currency)
      VALUES (?, ?, ?, ?, 1000, 'KES')`).run(feeAccountId, institutionId, student.id, feeCategoryId)
    database.prepare(`INSERT INTO monthly_bills
      (id, institution_id, billing_month, title, amount_minor, currency, due_at, status, created_by, audience_type)
      VALUES (?, ?, '2026-11', 'Posted tuition', 1000, 'KES', '2026-11-30', 'posted', ?, 'school')`)
      .run(monthlyBillId, institutionId, finance.id)
    database.prepare(`INSERT INTO monthly_bill_students (monthly_bill_id, student_user_id, fee_account_id)
      VALUES (?, ?, ?)`).run(monthlyBillId, student.id, feeAccountId)
    const billingPaymentResponse = await apiRequest('/billing/payments', student.cookie, 'POST', {
      feeAccountId,
      feeCategoryId,
      amountMinor: 1000,
      phoneNumber: '0112345678',
      idempotencyKey: randomUUID(),
    })
    assert.equal(billingPaymentResponse.status, 201, await billingPaymentResponse.text())
    assert.equal(stkPayload.PhoneNumber, '254112345678')
    const billingPayment = database.prepare('SELECT * FROM billing_payments WHERE fee_account_id = ?').get(feeAccountId)
    const billingCallback = {
      Body: { stkCallback: { CheckoutRequestID: billingPayment.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 10 }, { Name: 'PhoneNumber', Value: 254112345678 }, { Name: 'MpesaReceiptNumber', Value: 'FEE-RECEIPT-1' }] } } },
    }
    const confirmBillingPayment = () => fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(billingCallback),
    })
    assert.equal((await confirmBillingPayment()).status, 200)
    const paidStatement = await apiRequest(`/billing/overview?institutionId=${institutionId}`, student.cookie)
    assert.equal(paidStatement.status, 200)
    const paidStatementPayload = await paidStatement.json()
    assert.equal(paidStatementPayload.accounts[0].paid_minor, 1000)
    assert.equal(paidStatementPayload.totalOutstandingMinor, 0)
    assert.equal(paidStatementPayload.payments[0].status, 'successful')

    const classId = randomUUID()
    const programId = randomUUID()
    const periodId = randomUUID()
    const now = Date.now()
    database.prepare(`INSERT INTO institution_classes (id, institution_id, name, teacher_user_id, created_by)
      VALUES (?, ?, 'Reward Test Class', ?, ?)`).run(classId, institutionId, teacher.id, teacher.id)
    database.prepare(`INSERT INTO institution_class_students (class_id, student_user_id, assigned_by)
      VALUES (?, ?, ?)`).run(classId, student.id, finance.id)
    const subjectAssignmentResponse = await apiRequest(
      `/institutions/${institutionId}/classes/${classId}/subject-teachers`,
      finance.cookie,
      'POST',
      { subjectName: 'Biology', teacherUserId: subjectTeacher.id },
    )
    assert.equal(subjectAssignmentResponse.status, 201, await subjectAssignmentResponse.text())
    const ordinarySubjectTeacherClasses = await apiRequest('/teacher/classes', subjectTeacher.cookie)
    assert.equal((await ordinarySubjectTeacherClasses.json()).classes.length, 0)
    const assignedSubjectTeacherClasses = await apiRequest('/teacher/classes?includeSubjectAssignments=1', subjectTeacher.cookie)
    const subjectTeacherClass = (await assignedSubjectTeacherClasses.json()).classes[0]
    assert.equal(subjectTeacherClass.id, classId)
    assert.deepEqual(subjectTeacherClass.subjects, ['Biology'])
    assert.equal(subjectTeacherClass.is_class_teacher, false)
    assert.equal(subjectTeacherClass.students[0].email, '')
    assert.equal((await apiRequest(`/rewards/classes/${classId}/program`, subjectTeacher.cookie)).status, 403)
    assert.equal((await apiRequest(`/rewards/classes/${classId}/program`, teacher.cookie)).status, 200)

    database.prepare("INSERT INTO platform_settings (setting_key, setting_value) VALUES ('ai_access_mode', 'hosted') ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value").run()
    assert.equal((await apiRequest('/assessments', subjectTeacher.cookie)).status, 402)
    const seatPaymentKey = randomUUID()
    const failedSeatCheckout = await apiRequest(
      `/institutions/${institutionId}/teacher-subscriptions/checkout`,
      finance.cookie,
      'POST',
      { planId: 'plan-basic', teacherUserIds: [subjectTeacher.id], phoneNumber: '0712345678', idempotencyKey: seatPaymentKey },
    )
    const failedSeatCheckoutPayload = await failedSeatCheckout.json()
    assert.equal(failedSeatCheckout.status, 201, JSON.stringify(failedSeatCheckoutPayload))
    const failedSeatPayment = database.prepare('SELECT * FROM payments WHERE id = ?').get(failedSeatCheckoutPayload.payment.id)
    const failedSeatCallback = {
      Body: { stkCallback: { CheckoutRequestID: failedSeatPayment.provider_reference, ResultCode: 1, ResultDesc: 'Payment cancelled' } },
    }
    const sendFailedSeatCallback = () => fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(failedSeatCallback),
      signal: AbortSignal.timeout(15000),
    })
    assert.equal((await sendFailedSeatCallback()).status, 200)
    assert.equal(database.prepare('SELECT status FROM subscriptions WHERE id = ?').get(failedSeatPayment.subscription_id).status, 'expired')
    assert.equal((await apiRequest('/assessments', subjectTeacher.cookie)).status, 402)

    const paidSeatCheckout = await apiRequest(
      `/institutions/${institutionId}/teacher-subscriptions/checkout`,
      finance.cookie,
      'POST',
      { planId: 'plan-basic', teacherUserIds: [teacher.id, subjectTeacher.id], phoneNumber: '0712345678', idempotencyKey: randomUUID() },
    )
    const paidSeatCheckoutPayload = await paidSeatCheckout.json()
    assert.equal(paidSeatCheckout.status, 201, JSON.stringify(paidSeatCheckoutPayload))
    assert.equal(paidSeatCheckoutPayload.seatCount, 2)
    assert.equal(paidSeatCheckoutPayload.totalAmountMinor, 20000)
    assert.equal(stkPayload.Amount, 200)
    const duplicateSeatCheckout = await apiRequest(
      `/institutions/${institutionId}/teacher-subscriptions/checkout`,
      finance.cookie,
      'POST',
      { planId: 'plan-basic', teacherUserIds: [subjectTeacher.id, teacher.id], phoneNumber: '0712345678', idempotencyKey: paidSeatCheckoutPayload.payment.idempotency_key },
    )
    assert.equal(duplicateSeatCheckout.status, 200)
    assert.equal((await duplicateSeatCheckout.json()).duplicate, true)
    const paidSeatPayment = database.prepare('SELECT * FROM payments WHERE id = ?').get(paidSeatCheckoutPayload.payment.id)
    const paidSeatCallback = {
      Body: { stkCallback: { CheckoutRequestID: paidSeatPayment.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 200 }, { Name: 'PhoneNumber', Value: 254712345678 }, { Name: 'MpesaReceiptNumber', Value: 'SCHOOL-SEATS-1' }] } } },
    }
    const sendPaidSeatCallback = () => fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(paidSeatCallback),
      signal: AbortSignal.timeout(15000),
    })
    assert.equal((await sendPaidSeatCallback()).status, 200)
    assert.equal((await sendPaidSeatCallback()).status, 200)
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM invoices WHERE subscription_id = ?').get(paidSeatPayment.subscription_id).count, 1)
    const teacherSubscription = await apiRequest('/subscription', subjectTeacher.cookie)
    assert.equal((await teacherSubscription.json()).institutionCoverage.length, 1)
    assert.equal((await apiRequest('/assessments', subjectTeacher.cookie)).status, 200)
    database.prepare("UPDATE institution_memberships SET role = 'student' WHERE institution_id = ? AND user_id = ?").run(institutionId, subjectTeacher.id)
    const revokedTeacherSubscription = await apiRequest('/subscription', subjectTeacher.cookie)
    assert.equal((await revokedTeacherSubscription.json()).institutionCoverage.length, 0)
    assert.equal((await apiRequest('/assessments', subjectTeacher.cookie)).status, 402)
    database.prepare("UPDATE platform_settings SET setting_value = 'testing' WHERE setting_key = 'ai_access_mode'").run()

    database.prepare(`INSERT INTO institution_reward_settings (institution_id, ksh_per_coin_minor, updated_by)
      VALUES (?, 100, ?)`).run(institutionId, finance.id)
    database.prepare(`INSERT INTO class_reward_programs (id, class_id, institution_id, created_by, targets_json)
      VALUES (?, ?, ?, ?, '{}')`).run(programId, classId, institutionId, teacher.id)
    database.prepare(`INSERT INTO reward_periods (id, program_id, class_id, institution_id, period_start, period_end)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .run(periodId, programId, classId, institutionId, new Date(now - 86400000).toISOString(), new Date(now + 86400000).toISOString())
    database.prepare(`INSERT INTO class_reward_accounts (class_id, institution_id, available_coins, reserved_coins)
      VALUES (?, ?, 0, 10)`).run(classId, institutionId)
    const allocationId = randomUUID()
    database.prepare(`INSERT INTO reward_allocations (id, period_id, class_id, student_user_id, award_type, coin_units, status)
      VALUES (?, ?, ?, ?, 'recognition', 10, 'payable')`).run(allocationId, periodId, classId, student.id)

    const depositResponse = await apiRequest(`/rewards/classes/${classId}/deposits`, finance.cookie, 'POST', {
      amountKsh: 10, phoneNumber: '0712345678', idempotencyKey: randomUUID(),
    })
    assert.equal(depositResponse.status, 201, await depositResponse.text())
    assert.equal(stkPayload.Amount, 10)
    assert.equal(database.prepare('SELECT available_coins FROM class_reward_accounts WHERE class_id = ?').get(classId).available_coins, 0)
    const deposit = database.prepare('SELECT * FROM class_reward_deposits ORDER BY created_at DESC LIMIT 1').get()
    const depositCallback = {
      Body: { stkCallback: { CheckoutRequestID: deposit.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 10 }, { Name: 'PhoneNumber', Value: 254712345678 }, { Name: 'MpesaReceiptNumber', Value: 'STK-RECEIPT-1' }] } } },
    }
    const sendStkCallback = () => fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(depositCallback),
    })
    assert.equal((await sendStkCallback()).status, 200)
    assert.equal((await sendStkCallback()).status, 200)
    assert.equal(database.prepare('SELECT available_coins FROM class_reward_accounts WHERE class_id = ?').get(classId).available_coins, 10)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM reward_ledger_entries WHERE idempotency_key = ?").get(`reward-deposit:${deposit.id}`).count, 1)
    const financeActivity = await apiRequest('/rewards/payouts/review', finance.cookie)
    const financeActivityPayload = await financeActivity.json()
    assert.equal(financeActivity.status, 200, `${JSON.stringify(financeActivityPayload)}\n${serverOutput}`)
    assert.ok(financeActivityPayload.fundActivity.some((item) => item.id === deposit.id))

    const mismatchResponse = await apiRequest(`/rewards/classes/${classId}/deposits`, finance.cookie, 'POST', {
      amountKsh: 5, phoneNumber: '0712345678', idempotencyKey: randomUUID(),
    })
    assert.equal(mismatchResponse.status, 201)
    const mismatchPayload = await mismatchResponse.json()
    const mismatchDeposit = database.prepare('SELECT * FROM class_reward_deposits WHERE id = ?').get(mismatchPayload.deposit.id)
    const mismatchCallback = {
      Body: { stkCallback: { CheckoutRequestID: mismatchDeposit.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 5 }, { Name: 'PhoneNumber', Value: 254799999999 }] } } },
    }
    const mismatchConfirmation = await fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mismatchCallback),
    })
    assert.equal(mismatchConfirmation.status, 200)
    assert.equal(database.prepare('SELECT status FROM class_reward_deposits WHERE id = ?').get(mismatchDeposit.id).status, 'failed')
    assert.equal(database.prepare('SELECT available_coins FROM class_reward_accounts WHERE class_id = ?').get(classId).available_coins, 10)

    database.prepare('UPDATE users SET email_verified = 0 WHERE id = ?').run(student.id)
    const unverifiedContribution = await apiRequest(`/rewards/classes/${classId}/contributions`, student.cookie, 'POST', {
      amountKsh: 2, phoneNumber: '0712345678', idempotencyKey: randomUUID(),
    })
    assert.equal(unverifiedContribution.status, 403)
    database.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(student.id)
    const contributionResponse = await apiRequest(`/rewards/classes/${classId}/contributions`, student.cookie, 'POST', {
      amountKsh: 2, phoneNumber: '0112345678', idempotencyKey: randomUUID(),
    })
    assert.equal(contributionResponse.status, 201, await contributionResponse.text())
    assert.equal(stkPayload.PhoneNumber, '254112345678')
    const contribution = database.prepare('SELECT * FROM reward_contributions ORDER BY created_at DESC LIMIT 1').get()
    const contributionCallback = {
      Body: { stkCallback: { CheckoutRequestID: contribution.provider_reference, ResultCode: 0, ResultDesc: 'Success',
        CallbackMetadata: { Item: [{ Name: 'Amount', Value: 2 }, { Name: 'PhoneNumber', Value: 254112345678 }, { Name: 'MpesaReceiptNumber', Value: 'CONTRIBUTION-RECEIPT-1' }] } } },
    }
    const contributionConfirmation = await fetch(`${baseUrl}/api/payments/daraja/callback?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(contributionCallback),
    })
    assert.equal(contributionConfirmation.status, 200)
    assert.equal(database.prepare('SELECT status FROM reward_contributions WHERE id = ?').get(contribution.id).status, 'confirmed')
    assert.equal(database.prepare('SELECT available_coins FROM class_reward_accounts WHERE class_id = ?').get(classId).available_coins, 12)
    const studentRewards = await apiRequest('/rewards/student', student.cookie)
    assert.equal(studentRewards.status, 200)
    assert.ok((await studentRewards.json()).contributions.some((item) => item.id === contribution.id))

    database.prepare(`UPDATE reward_periods SET status = 'approved' WHERE id = ?`).run(periodId)
    const unauthorizedReview = await apiRequest('/rewards/payouts/review', student.cookie)
    assert.equal(unauthorizedReview.status, 403)
    const withdrawalResponse = await apiRequest(`/rewards/classes/${classId}/withdrawals`, student.cookie, 'POST', {
      phoneNumber: '0712345678', idempotencyKey: randomUUID(),
    })
    assert.equal(withdrawalResponse.status, 201, await withdrawalResponse.text())
    const withdrawal = database.prepare('SELECT * FROM reward_payout_requests ORDER BY created_at DESC LIMIT 1').get()
    assert.equal(withdrawal.status, 'pending_review')
    assert.equal(database.prepare('SELECT status FROM reward_allocations WHERE id = ?').get(allocationId).status, 'pending_payment')
    const selfReview = await apiRequest(`/rewards/payouts/${withdrawal.id}/approve`, student.cookie, 'POST', {})
    assert.equal(selfReview.status, 403)
    const approveResponse = await apiRequest(`/rewards/payouts/${withdrawal.id}/approve`, finance.cookie, 'POST', {})
    assert.equal(approveResponse.status, 202, await approveResponse.text())
    assert.equal(b2cPayload.Amount, 10)
    assert.match(b2cPayload.ResultURL, new RegExp(`secret=${callbackSecret}`))
    const submitted = database.prepare('SELECT * FROM reward_payout_requests WHERE id = ?').get(withdrawal.id)
    const b2cCallback = {
      Result: { ConversationID: submitted.conversation_id, OriginatorConversationID: submitted.originator_conversation_id,
        ResultCode: 0, ResultDesc: 'Success', ResultParameters: { ResultParameter: [{ Key: 'TransactionReceipt', Value: 'B2C-RECEIPT-1' }] } },
    }
    const sendB2cCallback = () => fetch(`${baseUrl}/api/payments/daraja/b2c/result?secret=${callbackSecret}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b2cCallback),
    })
    const payoutCallbacks = await Promise.all([sendB2cCallback(), sendB2cCallback()])
    assert.deepEqual(payoutCallbacks.map((response) => response.status), [200, 200])
    assert.equal(database.prepare('SELECT status FROM reward_payout_requests WHERE id = ?').get(withdrawal.id).status, 'paid')
    assert.equal(database.prepare('SELECT status FROM reward_allocations WHERE id = ?').get(allocationId).status, 'paid')
    assert.equal(database.prepare('SELECT reserved_coins FROM class_reward_accounts WHERE class_id = ?').get(classId).reserved_coins, 0)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM reward_ledger_entries WHERE idempotency_key = ?").get(`reward-payout:${withdrawal.id}`).count, 1)
  } finally {
    database?.close()
    server.kill()
    if (server.exitCode === null) await new Promise((resolve) => server.once('exit', resolve))
    await new Promise((resolve) => provider.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
