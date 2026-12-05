import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Lead } from '../src/models/Lead.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { USER_ROLES, ALL_PERMISSIONS } from '../src/constants/roles.js';
import { seedDefaultChartOfAccounts } from '../src/services/chartOfAccountsService.js';

const TEST_EMAIL = `phase11-test-${Date.now()}@painterp.test`;

async function run() {
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Test Seller & User
    const testSeller = await Seller.create({
      businessName: 'Phase 11 CRM Distribution Enterprise',
      tradeName: 'Phase 11 Paints',
      sellerType: 'DISTRIBUTOR',
      stateCode: '27',
      stateName: 'Maharashtra',
      gstin: '27AABCU9603R1ZS'
    });

    await seedDefaultChartOfAccounts(testSeller._id);

    const testUser = await User.create({
      name: 'Senior Sales Director',
      email: TEST_EMAIL,
      passwordHash: 'password123',
      role: USER_ROLES.DISTRIBUTOR,
      sellerId: testSeller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true
    });

    const token = testUser.generateAuthToken();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };

    console.log('--- TEST 1: POST Create Lead ---');
    const createLeadRes = await fetch(`${baseUrl}/api/v1/crm/leads`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Vikas Sharma',
        businessName: 'Sharma Painting Services',
        phone: `98200${Date.now().toString().slice(-5)}`,
        email: 'vikas@sharmapaints.com',
        estimatedValue: 75000,
        address: { city: 'Pune', state: 'Maharashtra' }
      })
    });
    const createLeadBody = await createLeadRes.json();
    assert.equal(createLeadRes.status, 201);
    assert.equal(createLeadBody.success, true);
    assert.equal(createLeadBody.data.stage, 'NEW');
    assert.equal(createLeadBody.data.estimatedValue, 75000);
    const leadId = createLeadBody.data._id;
    console.log('✓ Lead created:', createLeadBody.data.name, 'Est Value: ₹75,000');

    console.log('--- TEST 2: POST Site Visit Report ---');
    const siteVisitRes = await fetch(`${baseUrl}/api/v1/crm/leads/${leadId}/site-visit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        siteAddress: 'Green Valley Villas, Bunglow 4B, Baner',
        carpetAreaSqFt: 3200,
        paintTypeNeeded: 'Apex Exterior WeatherShield + Royale Luxury Silk Emulsion',
        recommendedShades: ['Morning Mist', 'Ivory Silk', 'Terracotta Red'],
        visitNotes: 'Client approved shade card swatch 3B on exterior wall'
      })
    });
    const siteVisitBody = await siteVisitRes.json();
    assert.equal(siteVisitRes.status, 200);
    assert.equal(siteVisitBody.data.stage, 'SITE_VISIT');
    assert.equal(siteVisitBody.data.siteVisitDetails.carpetAreaSqFt, 3200);
    console.log('✓ Site visit recorded and stage moved to SITE_VISIT');

    console.log('--- TEST 3: POST Log Follow-up Interaction ---');
    const followUpRes = await fetch(`${baseUrl}/api/v1/crm/leads/${leadId}/follow-ups`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        type: 'WHATSAPP',
        notes: 'Sent PDF Quotation and color digital mockup via WhatsApp',
        nextFollowUpDate: new Date(Date.now() + 2 * 86400000).toISOString()
      })
    });
    const followUpBody = await followUpRes.json();
    assert.equal(followUpRes.status, 200);
    assert.equal(followUpBody.data.followUps.length, 1);
    assert.equal(followUpBody.data.followUps[0].type, 'WHATSAPP');
    console.log('✓ Follow-up interaction logged successfully');

    console.log('--- TEST 4: GET Pipeline Metrics ---');
    const metricsRes = await fetch(`${baseUrl}/api/v1/crm/metrics`, { headers });
    const metricsBody = await metricsRes.json();
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsBody.data.totalPipelineValue >= 75000);
    console.log('✓ Pipeline metrics calculated: Total Value: ₹', metricsBody.data.totalPipelineValue);

    console.log('--- TEST 5: POST Convert Lead to Customer Party ---');
    const convertRes = await fetch(`${baseUrl}/api/v1/crm/leads/${leadId}/convert`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        creditLimit: 100000
      })
    });
    const convertBody = await convertRes.json();
    assert.equal(convertRes.status, 200);
    assert.equal(convertBody.data.lead.stage, 'WON');
    const createdParty = convertBody.data.party;
    assert.ok(createdParty._id, 'Party record must be created');
    assert.equal(createdParty.creditLimit, 100000);
    console.log('✓ Lead converted to Customer Party:', createdParty.name, 'ID:', createdParty._id);

    // Verify PartyLedger was auto-created
    const partyLedger = await AccountLedger.findOne({
      sellerId: testSeller._id,
      partyId: createdParty._id
    });
    assert.ok(partyLedger, 'Sundry Debtors ledger must exist for customer');
    console.log('✓ Party ledger verified:', partyLedger.name);

    // Cleanup
    await Promise.all([
      Seller.deleteOne({ _id: testSeller._id }),
      User.deleteOne({ _id: testUser._id }),
      Lead.deleteMany({ sellerId: testSeller._id }),
      Party.deleteMany({ sellerId: testSeller._id }),
      AccountLedger.deleteMany({ sellerId: testSeller._id })
    ]);

    console.log('\n========================================');
    console.log('✅ ALL PHASE 11 CRM & SALES PIPELINE TESTS PASSED!');
    console.log('========================================');
  } finally {
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('❌ Phase 11 Verification Failed:', err);
  process.exit(1);
});
