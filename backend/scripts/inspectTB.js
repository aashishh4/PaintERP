import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db';

async function getTB() {
  await mongoose.connect(MONGODB_URI);

  const companySellerId = new mongoose.Types.ObjectId('6af81e8f22b4c96bc676e0af');
  const ledgers = await mongoose.connection.db.collection('accountledgers').find({
    sellerId: companySellerId,
    currentBalance: { $ne: 0 }
  }).toArray();

  const groups = await mongoose.connection.db.collection('accountgroups').find({
    sellerId: companySellerId
  }).toArray();
  const groupMap = new Map(groups.map(g => [g._id.toString(), g]));

  console.log(`\n--- Company Non-Zero Ledgers (${ledgers.length}) ---`);
  let totDr = 0, totCr = 0;
  for (const l of ledgers) {
    const grp = groupMap.get(l.groupId?.toString());
    const nature = grp?.nature || 'ASSET';
    const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
    const bal = l.currentBalance || 0;
    let dr = 0, cr = 0;
    if (isDebitNormal) {
      if (bal >= 0) dr = bal; else cr = Math.abs(bal);
    } else {
      if (bal >= 0) cr = bal; else dr = Math.abs(bal);
    }
    console.log(String(l.code || '').padEnd(12), l.name.padEnd(35), nature.padEnd(10), 'DR:', dr, 'CR:', cr, 'rawBal:', bal);
    totDr += dr;
    totCr += cr;
  }
  console.log('Company Total DR:', totDr, 'Total CR:', totCr, 'Diff:', Math.round((totDr - totCr) * 100) / 100);

  const distSellerId = new mongoose.Types.ObjectId('6afacf7024b2b98ffdaeac0f');
  const distLedgers = await mongoose.connection.db.collection('accountledgers').find({
    sellerId: distSellerId,
    currentBalance: { $ne: 0 }
  }).toArray();
  const distGroups = await mongoose.connection.db.collection('accountgroups').find({
    sellerId: distSellerId
  }).toArray();
  const distGroupMap = new Map(distGroups.map(g => [g._id.toString(), g]));

  console.log(`\n--- Distributor Non-Zero Ledgers (${distLedgers.length}) ---`);
  let dDr = 0, dCr = 0;
  for (const l of distLedgers) {
    const grp = distGroupMap.get(l.groupId?.toString());
    const nature = grp?.nature || 'ASSET';
    const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';
    const bal = l.currentBalance || 0;
    let dr = 0, cr = 0;
    if (isDebitNormal) {
      if (bal >= 0) dr = bal; else cr = Math.abs(bal);
    } else {
      if (bal >= 0) cr = bal; else dr = Math.abs(bal);
    }
    console.log(String(l.code || '').padEnd(12), l.name.padEnd(35), nature.padEnd(10), 'DR:', dr, 'CR:', cr, 'rawBal:', bal);
    dDr += dr;
    dCr += cr;
  }
  console.log('Distributor DR:', dDr, 'Distributor CR:', dCr, 'Offset:', Math.round((dDr - dCr) * 100) / 100);

  await mongoose.disconnect();
}

getTB().catch(console.error);
