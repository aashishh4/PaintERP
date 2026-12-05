import { Lead } from '../models/Lead.js';
import { Party } from '../models/Party.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { getOrCreatePartyLedger } from '../services/chartOfAccountsService.js';

export const getLeads = async (req, res, next) => {
  try {
    const { stage, assignedTo, search } = req.query;
    const filter = { sellerId: req.sellerId };

    if (stage) filter.stage = stage;
    if (assignedTo) filter.assignedTo = assignedTo;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { businessName: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }

    const leads = await Lead.find(filter)
      .populate('assignedTo', 'name email phone')
      .populate('convertedPartyId', 'name currentBalance')
      .sort({ updatedAt: -1 });

    return ApiResponse.success(res, leads, 'CRM leads retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createLead = async (req, res, next) => {
  try {
    const {
      name,
      businessName,
      phone,
      email,
      address,
      estimatedValue = 0,
      assignedTo,
      siteVisitDetails
    } = req.body;

    if (!name || !phone) {
      throw ApiError.badRequest('Contact person name and phone number are required');
    }

    const lead = await Lead.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      name: name.trim(),
      businessName: businessName?.trim() || '',
      phone: phone.trim(),
      email: email?.trim().toLowerCase() || '',
      address: address || {},
      stage: 'NEW',
      estimatedValue: Number(estimatedValue) || 0,
      assignedTo: assignedTo || req.user?._id || null,
      siteVisitDetails: siteVisitDetails || {},
      createdBy: req.user?._id || null
    });

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'CRM',
      targetId: lead._id,
      description: `Created CRM Lead ${lead.name} (${lead.phone}) with potential value ₹${lead.estimatedValue}`
    });

    return ApiResponse.created(res, lead, 'Lead created successfully');
  } catch (error) {
    next(error);
  }
};

export const updateLeadStage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { stage, lostReason, estimatedValue } = req.body;

    const lead = await Lead.findOne({ _id: id, sellerId: req.sellerId });
    if (!lead) {
      throw ApiError.notFound('Lead record not found');
    }

    if (stage) lead.stage = stage;
    if (lostReason) lead.lostReason = lostReason;
    if (estimatedValue !== undefined) lead.estimatedValue = Number(estimatedValue);

    await lead.save();

    return ApiResponse.success(res, lead, `Lead moved to ${lead.stage}`);
  } catch (error) {
    next(error);
  }
};

export const addFollowUp = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { type = 'CALL', notes, nextFollowUpDate } = req.body;

    if (!notes) {
      throw ApiError.badRequest('Follow-up interaction notes are required');
    }

    const lead = await Lead.findOne({ _id: id, sellerId: req.sellerId });
    if (!lead) {
      throw ApiError.notFound('Lead record not found');
    }

    lead.followUps.push({
      date: new Date(),
      type,
      notes,
      nextFollowUpDate: nextFollowUpDate ? new Date(nextFollowUpDate) : null,
      performedBy: req.user?.name || 'Sales Rep'
    });

    if (lead.stage === 'NEW') {
      lead.stage = 'CONTACTED';
    }

    await lead.save();

    return ApiResponse.success(res, lead, 'Follow-up interaction logged successfully');
  } catch (error) {
    next(error);
  }
};

export const saveSiteVisitReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      siteAddress,
      carpetAreaSqFt,
      paintTypeNeeded,
      recommendedShades,
      visitNotes
    } = req.body;

    const lead = await Lead.findOne({ _id: id, sellerId: req.sellerId });
    if (!lead) {
      throw ApiError.notFound('Lead record not found');
    }

    lead.siteVisitDetails = {
      siteAddress: siteAddress || lead.siteVisitDetails?.siteAddress || '',
      carpetAreaSqFt: Number(carpetAreaSqFt) || 0,
      paintTypeNeeded: paintTypeNeeded || 'Interior & Exterior Emulsion',
      recommendedShades: Array.isArray(recommendedShades) ? recommendedShades : [],
      visitNotes: visitNotes || '',
      visitedAt: new Date()
    };

    lead.stage = 'SITE_VISIT';
    await lead.save();

    return ApiResponse.success(res, lead, 'Site visit & shade consultation report saved');
  } catch (error) {
    next(error);
  }
};

export const convertLeadToCustomer = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { creditLimit = 50000, gstin } = req.body;

    const lead = await Lead.findOne({ _id: id, sellerId: req.sellerId });
    if (!lead) {
      throw ApiError.notFound('Lead not found');
    }
    if (lead.convertedPartyId) {
      throw ApiError.badRequest('This lead has already been converted to a Customer');
    }

    // Check if Party already exists by phone
    let party = await Party.findOne({ sellerId: req.sellerId, phone: lead.phone });
    if (!party) {
      party = await Party.create({
        sellerId: req.sellerId,
        name: lead.businessName ? `${lead.businessName} (${lead.name})` : lead.name,
        partyType: 'CUSTOMER',
        phone: lead.phone,
        email: lead.email || undefined,
        address: lead.address || {},
        creditLimit: Number(creditLimit) || 50000,
        gstin: gstin || undefined,
        stateCode: req.seller?.stateCode || '27',
        stateName: req.seller?.stateName || 'Maharashtra',
        currentBalance: 0
      });

      // Auto-create Ledger
      await getOrCreatePartyLedger(req.sellerId, party);
    }

    lead.stage = 'WON';
    lead.convertedPartyId = party._id;
    await lead.save();

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'UPDATE',
      module: 'CRM',
      targetId: lead._id,
      description: `Converted Lead ${lead.name} to Customer Party ${party.name}`
    });

    return ApiResponse.success(res, { lead, party }, 'Lead successfully converted to Customer Party!');
  } catch (error) {
    next(error);
  }
};

export const getSalesPipelineMetrics = async (req, res, next) => {
  try {
    const stages = ['NEW', 'CONTACTED', 'SITE_VISIT', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];
    const leads = await Lead.find({ sellerId: req.sellerId });

    const pipelineByStage = {};
    stages.forEach((st) => {
      pipelineByStage[st] = { count: 0, totalValue: 0 };
    });

    let totalPipelineValue = 0;
    let totalWonValue = 0;

    leads.forEach((l) => {
      if (pipelineByStage[l.stage]) {
        pipelineByStage[l.stage].count += 1;
        pipelineByStage[l.stage].totalValue += (l.estimatedValue || 0);
      }
      if (l.stage !== 'LOST') {
        totalPipelineValue += (l.estimatedValue || 0);
      }
      if (l.stage === 'WON') {
        totalWonValue += (l.estimatedValue || 0);
      }
    });

    return ApiResponse.success(
      res,
      {
        totalLeads: leads.length,
        totalPipelineValue,
        totalWonValue,
        pipelineByStage
      },
      'Sales pipeline metrics retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};
