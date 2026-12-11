import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog.js';

export const logAudit = async (req, action, entity, entityId, meta = {}, extras = {}) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return;
    }

    const ip =
      req?.headers?.['x-forwarded-for']?.split(',')[0] ||
      req?.socket?.remoteAddress ||
      req?.ip ||
      '';

    const actor = req?.user?._id || null;

    await AuditLog.create({
      actor,
      action,
      entity,
      entityId,
      meta,
      agentSuggestion: extras.agentSuggestion ?? meta?.agentSuggestion ?? null,
      citedClause: extras.citedClause ?? meta?.citedClause ?? '',
      humanDecision: extras.humanDecision ?? meta?.humanDecision ?? '',
      overrideReason: extras.overrideReason ?? meta?.overrideReason ?? '',
      ip,
    });
  } catch (error) {
    console.error('[AuditLog Error]:', error.message);
  }
};
