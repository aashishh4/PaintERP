import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { RegistrationRequest } from '../src/models/RegistrationRequest.js';
import { User } from '../src/models/User.js';
import { STORAGE_DIRECTORY } from '../src/middleware/registrationDocumentUpload.js';

const TEST_EMAIL = `mobile-registration-${Date.now()}@painterp.test`;

function createForm({ email = TEST_EMAIL, sellerType = 'DEALER', gumasta = true } = {}) {
  const form = new FormData();
  form.append('sellerType', sellerType);
  form.append('ownerName', 'Mobile Registration Test');
  form.append('mobile', '9876543210');
  form.append('email', email);
  form.append('businessName', 'Mobile Registration Test Firm');
  form.append('address', '1 Test Road');
  form.append('city', 'Mumbai');
  form.append('state', 'Maharashtra');
  form.append('pincode', '400001');
  form.append('gstRegistered', 'false');
  form.append('gstin', '');
  form.append('declarationAccepted', 'true');

  if (gumasta) {
    form.append(
      'gumastaCertificate',
      new Blob([Buffer.from('%PDF-1.4\nPaintERP onboarding test\n')], {
        type: 'application/pdf',
      }),
      'gumasta.pdf',
    );
  }
  return form;
}

async function postForm(baseUrl, form) {
  const response = await fetch(`${baseUrl}/api/v1/auth/registration-requests`, {
    method: 'POST',
    body: form,
  });
  return { status: response.status, body: await response.json() };
}

async function removeTestRecords() {
  const requests = await RegistrationRequest.find({ email: TEST_EMAIL }).lean();
  for (const request of requests) {
    for (const document of request.documents) {
      try {
        await fs.unlink(path.join(STORAGE_DIRECTORY, document.storageName));
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      }
    }
  }
  await RegistrationRequest.deleteMany({ email: TEST_EMAIL });
}

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await removeTestRecords();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const policyResponse = await fetch(
      `${baseUrl}/api/v1/auth/registration-policy`,
    );
    const policyBody = await policyResponse.json();
    assert.equal(policyResponse.status, 200);
    assert.equal(typeof policyBody.data.gumastaRequired, 'boolean');

    const submission = await postForm(baseUrl, createForm());
    assert.equal(submission.status, 201);
    assert.match(submission.body.data.reference, /^PER-\d{8}-[A-F0-9]{8}$/);
    assert.equal(submission.body.data.status, 'PENDING');
    assert.equal(submission.body.data.token, undefined);
    const storedRequest = await RegistrationRequest.findOne({
      reference: submission.body.data.reference,
    }).lean();
    assert.equal(storedRequest.status, 'PENDING');
    assert.equal(storedRequest.sellerType, 'DEALER');
    assert.equal(storedRequest.documents[0].type, 'GUMASTA_CERTIFICATE');
    assert.equal(await User.findOne({ email: TEST_EMAIL }), null);

    const duplicate = await postForm(baseUrl, createForm());
    assert.equal(duplicate.status, 409);

    const manufacturer = await postForm(
      baseUrl,
      createForm({ email: `manufacturer-${TEST_EMAIL}`, sellerType: 'MANUFACTURER' }),
    );
    assert.equal(manufacturer.status, 400);

    const unauthenticatedDocument = await fetch(
      `${baseUrl}/api/v1/auth/registration-requests/${storedRequest._id}/documents/GUMASTA_CERTIFICATE`,
    );
    assert.equal(unauthenticatedDocument.status, 401);

    console.log('Registration request verification passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await removeTestRecords();
    await mongoose.connection.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
