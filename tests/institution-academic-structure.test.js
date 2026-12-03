import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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

test('institutions manage academic hierarchy and student course enrolments within tenant scope', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-academic-structure-'))
  const port = await availablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const api = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'isolated-academic-structure-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      DOCUMENT_WORKER_INTERVAL_MS: '50',
      TIMED_CAT_MAINTENANCE_INTERVAL_MS: '300000',
      PERSONAL_ASSESSMENT_MAINTENANCE_INTERVAL_MS: '300000',
      ACTIVITY_ANALYSIS_WORKER_INTERVAL_MS: '300000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  api.stdout.on('data', (chunk) => { serverOutput += chunk })
  api.stderr.on('data', (chunk) => { serverOutput += chunk })
  const request = async (path, cookie, method = 'GET', body) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const register = async (email, displayName) => {
    const response = await request('/auth/register', '', 'POST', {
      email,
      password: 'secure-test-password',
      displayName,
    })
    assert.equal(response.status, 201, await response.clone().text())
    return {
      user: (await response.json()).user,
      cookie: response.headers.get('set-cookie').split(';', 1)[0],
    }
  }

  try {
    let ready = false
    for (let attempt = 0; attempt < 160; attempt += 1) {
      if (api.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) { ready = true; break }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)

    const admin = await register('academic-admin@example.test', 'Academic Admin')
    const student = await register('academic-student@example.test', 'Academic Student')
    const teacher = await register('academic-teacher@example.test', 'Academic Teacher')
    const outsider = await register('academic-outsider@example.test', 'Academic Outsider')
    const createInstitution = async (name) => {
      const response = await request('/institutions', admin.cookie, 'POST', { name })
      assert.equal(response.status, 201, await response.clone().text())
      return (await response.json()).institution.id
    }
    const institutionId = await createInstitution('Academic Test Institution')
    const otherInstitutionId = await createInstitution('Other Academic Institution')

    const teacherMembership = await request(`/institutions/${institutionId}/members`, admin.cookie, 'POST', {
      email: teacher.user.email,
      role: 'teacher',
    })
    assert.equal(teacherMembership.status, 201, await teacherMembership.clone().text())
    const memberResponse = await request(`/institutions/${institutionId}/members`, admin.cookie, 'POST', {
      email: student.user.email,
      role: 'student',
    })
    assert.equal(memberResponse.status, 201, await memberResponse.clone().text())

    const createStructure = async (body, targetInstitutionId = institutionId) => {
      const response = await request(`/institutions/${targetInstitutionId}/academic-structure`, admin.cookie, 'POST', body)
      return { response, payload: await response.json() }
    }
    const otherCampus = await createStructure({ type: 'campus', name: 'Other Campus', code: 'OTHER' }, otherInstitutionId)
    assert.equal(otherCampus.response.status, 201)
    const mismatchedFaculty = await createStructure({
      type: 'faculty',
      name: 'Invalid Faculty',
      code: 'INVALID',
      campusId: otherCampus.payload.item.id,
    })
    assert.equal(mismatchedFaculty.response.status, 400)

    const campus = await createStructure({ type: 'campus', name: 'Main Campus', code: 'MAIN' })
    assert.equal(campus.response.status, 201)
    const faculty = await createStructure({
      type: 'faculty',
      name: 'Faculty of Science',
      code: 'SCI',
      campusId: campus.payload.item.id,
    })
    assert.equal(faculty.response.status, 201)
    const department = await createStructure({
      type: 'department',
      name: 'Department of Biology',
      code: 'BIO',
      facultyId: faculty.payload.item.id,
    })
    assert.equal(department.response.status, 201)
    const course = await createStructure({
      type: 'course',
      name: 'Introduction to Biology',
      code: 'BIO101',
      departmentId: department.payload.item.id,
      credits: 3,
    })
    assert.equal(course.response.status, 201)
    const period = await createStructure({
      type: 'period',
      name: 'Semester One',
      code: '2026-S1',
      periodType: 'semester',
      startsOn: '2026-01-01',
      endsOn: '2026-06-30',
      status: 'active',
    })
    assert.equal(period.response.status, 201)
    const offering = await createStructure({
      type: 'offering',
      name: 'Introduction to Biology · Semester One',
      code: 'BIO101-2026-S1',
      courseId: course.payload.item.id,
      periodId: period.payload.item.id,
      status: 'open',
    })
    assert.equal(offering.response.status, 201)
    const offeringId = offering.payload.item.id
    const staffAssignment = await request(`/institutions/${institutionId}/course-offerings/${offeringId}/staff`, admin.cookie, 'POST', {
      staffUserId: teacher.user.id,
    })
    assert.equal(staffAssignment.status, 201, await staffAssignment.clone().text())

    const studentStructure = await request(`/institutions/${institutionId}/academic-structure`, student.cookie)
    assert.equal(studentStructure.status, 200, await studentStructure.clone().text())
    const structure = await studentStructure.json()
    assert.equal(structure.campuses.length, 1)
    assert.equal(structure.faculties.length, 1)
    assert.equal(structure.departments.length, 1)
    assert.equal(structure.courses[0].department_name, 'Department of Biology')
    assert.equal(structure.offerings[0].period_name, 'Semester One')

    const studentCreate = await request(`/institutions/${institutionId}/academic-structure`, student.cookie, 'POST', {
      type: 'campus',
      name: 'Unauthorized Campus',
      code: 'NOPE',
    })
    assert.equal(studentCreate.status, 403)
    const outsiderStructure = await request(`/institutions/${institutionId}/academic-structure`, outsider.cookie)
    assert.equal(outsiderStructure.status, 403)

    const enrolmentResponse = await request(`/institutions/${institutionId}/course-enrolments`, admin.cookie, 'POST', {
      studentUserId: student.user.id,
      courseOfferingId: offering.payload.item.id,
    })
    assert.equal(enrolmentResponse.status, 201, await enrolmentResponse.clone().text())
    assert.equal((await enrolmentResponse.json()).enrolment.status, 'registered')
    const duplicateEnrolment = await request(`/institutions/${institutionId}/course-enrolments`, admin.cookie, 'POST', {
      studentUserId: student.user.id,
      courseOfferingId: offering.payload.item.id,
    })
    assert.equal(duplicateEnrolment.status, 409)

    const enrolmentsResponse = await request(`/institutions/${institutionId}/course-enrolments`, admin.cookie)
    assert.equal(enrolmentsResponse.status, 200)
    const enrolments = await enrolmentsResponse.json()
    assert.equal(enrolments.enrolments.length, 1)
    assert.equal(enrolments.enrolments[0].student_email, student.user.email)
    assert.equal(enrolments.enrolments[0].course_name, 'Introduction to Biology')

    const uploadCourseDocument = (cookie, body, extraHeaders = {}) => fetch(`${baseUrl}/api/documents`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'text/plain',
        'X-File-Name': 'biology-notes.txt',
        ...extraHeaders,
      },
      body,
    })
    const firstUpload = await uploadCourseDocument(teacher.cookie,
      'Photosynthesis converts light energy into chemical energy.',
      { 'X-Course-Offering-Id': offeringId })
    assert.equal(firstUpload.status, 201, await firstUpload.clone().text())
    const firstDocument = (await firstUpload.json()).document
    assert.equal(firstDocument.version_number, 1)
    const secondUpload = await uploadCourseDocument(teacher.cookie,
      'Photosynthesis converts light energy into chemical energy in plants.',
      {
        'X-Document-Series-Id': firstDocument.series_id,
        'X-Document-Change-Note': 'Added the organism context.',
      })
    assert.equal(secondUpload.status, 201, await secondUpload.clone().text())
    const secondDocument = (await secondUpload.json()).document
    assert.equal(secondDocument.version_number, 2)

    let studentDocument
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const response = await request(`/documents/${secondDocument.id}/passages`, student.cookie)
      assert.equal(response.status, 200, await response.clone().text())
      studentDocument = await response.json()
      if (studentDocument.document.status === 'ready') break
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.equal(studentDocument.document.status, 'ready')
    assert.equal(Object.prototype.hasOwnProperty.call(studentDocument.document, 'storage_key'), false)
    assert.ok(studentDocument.passages.length > 0)
    const currentSearch = await request(`/documents/search?q=photosynthesis`, student.cookie)
    assert.equal(currentSearch.status, 200)
    const currentResults = await currentSearch.json()
    assert.ok(currentResults.results.length > 0)
    assert.ok(currentResults.results.every((passage) => passage.document_id === secondDocument.id))
    const oldVersionSearch = await request(`/documents/search?q=photosynthesis&documentId=${firstDocument.id}`, student.cookie)
    assert.equal(oldVersionSearch.status, 200)
    assert.ok((await oldVersionSearch.json()).results.some((passage) => passage.document_id === firstDocument.id))
    const outsiderDocument = await request(`/documents/${secondDocument.id}/passages`, outsider.cookie)
    assert.equal(outsiderDocument.status, 404)

    const demoteTeacher = await request(`/institutions/${institutionId}/members`, admin.cookie, 'POST', {
      email: teacher.user.email,
      role: 'student',
    })
    assert.equal(demoteTeacher.status, 201, await demoteTeacher.clone().text())
    const promoteTeacher = await request(`/institutions/${institutionId}/members`, admin.cookie, 'POST', {
      email: teacher.user.email,
      role: 'teacher',
    })
    assert.equal(promoteTeacher.status, 201, await promoteTeacher.clone().text())
    const staleStaffAccess = await request(`/documents/${secondDocument.id}/passages`, teacher.cookie)
    assert.equal(staleStaffAccess.status, 404)
    const staleStaffDelete = await request(`/documents/${secondDocument.id}`, teacher.cookie, 'DELETE')
    assert.equal(staleStaffDelete.status, 404)
    const staleStaffUpload = await uploadCourseDocument(teacher.cookie,
      'A new shared note that must not be added.',
      { 'X-Course-Offering-Id': offeringId })
    assert.equal(staleStaffUpload.status, 403)
  } finally {
    api.kill()
    if (api.exitCode === null) await new Promise((resolve) => api.once('exit', resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
