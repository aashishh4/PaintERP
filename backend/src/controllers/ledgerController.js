import { PartyLedger } from '../models/PartyLedger.js';
import { Party } from '../models/Party.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function getBalanceStatus(balance) {
  const rounded = round2(balance);
  if (rounded > 0) return 'RECEIVABLE';
  if (rounded < 0) return 'PAYABLE';
  return 'SETTLED';
}

/**
 * Parses a date string into an IST day boundary UTC Date when formatted as YYYY-MM-DD,
 * or standard ISO Date if full timestamp is provided.
 */
export function parseDateBound(raw, isEndOfDay = false) {
  if (!raw) return null;
  const str = String(raw).trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const check = new Date(Date.UTC(year, month, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    if (isEndOfDay) {
      return new Date(Date.UTC(year, month, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1);
    }
    return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Computes opening balance, period entries with reconciled running balances,
 * period debit/credit totals, and closing balance for a party from canonical PartyLedger entries.
 * Never double-counts transactions.
 */
export function buildPartyStatement(party, allEntriesSorted, startBound, endBound) {
  // Reconcile historical base offset if party.outstandingBalance differs from sum of all ledger deltas
  // (e.g. legacy opening balance or seeded party balance before ledger tracking began).
  let totalAllDebit = 0;
  let totalAllCredit = 0;
  for (const e of allEntriesSorted) {
    totalAllDebit += Number(e.debit) || 0;
    totalAllCredit += Number(e.credit) || 0;
  }

  const netFromAllEntries = round2(totalAllDebit - totalAllCredit);
  const authoritativeCurrentBalance = round2(party.outstandingBalance || 0);
  const baseOpeningOffset = round2(authoritativeCurrentBalance - netFromAllEntries);

  let openingBalance = baseOpeningOffset;
  let periodDebit = 0;
  let periodCredit = 0;
  const periodEntries = [];

  for (const entry of allEntriesSorted) {
    const entryDate = entry.date ? new Date(entry.date) : new Date(entry.createdAt);
    const debit = round2(entry.debit);
    const credit = round2(entry.credit);

    if (startBound && entryDate < startBound) {
      openingBalance = round2(openingBalance + debit - credit);
      continue;
    }

    if (endBound && entryDate > endBound) {
      continue;
    }

    periodDebit = round2(periodDebit + debit);
    periodCredit = round2(periodCredit + credit);
    periodEntries.push(entry);
  }

  let running = openingBalance;
  const formattedEntries = periodEntries.map((entry) => {
    const debit = round2(entry.debit);
    const credit = round2(entry.credit);
    running = round2(running + debit - credit);

    return {
      _id: entry._id,
      date: entry.date || entry.createdAt,
      voucherNumber: entry.referenceNumber,
      referenceNumber: entry.referenceNumber,
      transactionType: entry.entryType,
      entryType: entry.entryType,
      particulars: entry.description,
      description: entry.description,
      debit,
      credit,
      runningBalance: running,
      runningBalanceType: getBalanceStatus(running),
      createdAt: entry.createdAt,
    };
  });

  const closingBalance = running;

  return {
    openingBalance,
    totalDebit: periodDebit,
    totalCredit: periodCredit,
    closingBalance,
    balanceType: getBalanceStatus(closingBalance),
    entryCount: formattedEntries.length,
    entries: formattedEntries,
  };
}

/**
 * GET /api/v1/ledger
 * Returns party-wise ledger summary list for the authenticated seller (tenant-isolated via req.sellerId).
 * Supports search, partyType filter, and IST date range filters (fromDate, toDate).
 */
export const getLedgerList = async (req, res, next) => {
  try {
    const { partyType, search, fromDate, toDate } = req.query;

    const startBound = parseDateBound(fromDate, false);
    const endBound = parseDateBound(toDate, true);

    if (fromDate && !startBound) {
      throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
    }
    if (toDate && !endBound) {
      throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
    }
    if (startBound && endBound && startBound > endBound) {
      throw ApiError.badRequest('fromDate cannot be later than toDate.');
    }

    const partyQuery = { sellerId: req.sellerId, status: 'ACTIVE' };
    if (partyType && partyType !== 'ALL') {
      partyQuery.partyType = String(partyType).toUpperCase();
    }
    if (search && String(search).trim()) {
      const clean = String(search).trim();
      partyQuery.$or = [
        { name: { $regex: clean, $options: 'i' } },
        { tradeName: { $regex: clean, $options: 'i' } },
        { phone: { $regex: clean, $options: 'i' } },
        { gstin: { $regex: clean, $options: 'i' } },
      ];
    }

    const parties = await Party.find(partyQuery).sort({ name: 1 }).lean();
    const partyIds = parties.map((p) => p._id);

    const allLedgerEntries =
      partyIds.length > 0
        ? await PartyLedger.find({
            sellerId: req.sellerId,
            partyId: { $in: partyIds },
          })
            .sort({ date: 1, createdAt: 1 })
            .lean()
        : [];

    const entriesByParty = new Map();
    for (const entry of allLedgerEntries) {
      const key = String(entry.partyId);
      if (!entriesByParty.has(key)) {
        entriesByParty.set(key, []);
      }
      entriesByParty.get(key).push(entry);
    }

    let totalReceivable = 0;
    let totalPayable = 0;
    let grandTotalDebit = 0;
    let grandTotalCredit = 0;

    const ledgers = parties.map((party) => {
      const partyEntries = entriesByParty.get(String(party._id)) || [];
      const stmt = buildPartyStatement(party, partyEntries, startBound, endBound);

      if (stmt.closingBalance > 0) {
        totalReceivable = round2(totalReceivable + stmt.closingBalance);
      } else if (stmt.closingBalance < 0) {
        totalPayable = round2(totalPayable + Math.abs(stmt.closingBalance));
      }
      grandTotalDebit = round2(grandTotalDebit + stmt.totalDebit);
      grandTotalCredit = round2(grandTotalCredit + stmt.totalCredit);

      return {
        partyId: party._id,
        name: party.name,
        tradeName: party.tradeName || '',
        partyType: party.partyType,
        gstin: party.gstin || '',
        phone: party.phone || '',
        stateName: party.stateName || '',
        openingBalance: stmt.openingBalance,
        totalDebit: stmt.totalDebit,
        totalCredit: stmt.totalCredit,
        closingBalance: stmt.closingBalance,
        balanceType: stmt.balanceType,
        entryCount: stmt.entryCount,
        outstandingBalance: round2(party.outstandingBalance || 0),
      };
    });

    return ApiResponse.success(
      res,
      {
        sellerType: req.seller?.sellerType || null,
        filters: {
          partyType: partyType || 'ALL',
          fromDate: fromDate || null,
          toDate: toDate || null,
        },
        summary: {
          partyCount: ledgers.length,
          totalReceivable,
          totalPayable,
          netBalance: round2(totalReceivable - totalPayable),
          totalDebit: grandTotalDebit,
          totalCredit: grandTotalCredit,
        },
        ledgers,
      },
      'Party ledger summary retrieved successfully',
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/ledger/:partyId
 * Returns detailed party ledger statement with Opening Balance, Entries, Running Balances, and Closing Balance.
 */
export const getPartyLedger = async (req, res, next) => {
  try {
    const { partyId } = req.params;
    const { fromDate, toDate } = req.query;

    const startBound = parseDateBound(fromDate, false);
    const endBound = parseDateBound(toDate, true);

    if (fromDate && !startBound) {
      throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
    }
    if (toDate && !endBound) {
      throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
    }
    if (startBound && endBound && startBound > endBound) {
      throw ApiError.badRequest('fromDate cannot be later than toDate.');
    }

    const party = await Party.findOne({
      _id: partyId,
      sellerId: req.sellerId,
    }).lean();

    if (!party) {
      throw ApiError.notFound('Party account not found');
    }

    const allEntries = await PartyLedger.find({
      sellerId: req.sellerId,
      partyId: party._id,
    })
      .sort({ date: 1, createdAt: 1 })
      .lean();

    const statement = buildPartyStatement(party, allEntries, startBound, endBound);

    return ApiResponse.success(
      res,
      {
        party: {
          id: party._id,
          name: party.name,
          tradeName: party.tradeName || '',
          partyType: party.partyType,
          gstin: party.gstin || '',
          stateName: party.stateName || '',
          phone: party.phone || '',
          email: party.email || '',
          creditLimit: party.creditLimit || 0,
          outstandingBalance: round2(party.outstandingBalance || 0),
        },
        summary: {
          openingBalance: statement.openingBalance,
          openingBalanceType: getBalanceStatus(statement.openingBalance),
          totalDebit: statement.totalDebit,
          totalCredit: statement.totalCredit,
          closingBalance: statement.closingBalance,
          closingBalanceType: statement.balanceType,
          entryCount: statement.entryCount,
          fromDate: fromDate || null,
          toDate: toDate || null,
        },
        entries: statement.entries,
      },
      'Party ledger statement retrieved successfully',
    );
  } catch (error) {
    next(error);
  }
};
