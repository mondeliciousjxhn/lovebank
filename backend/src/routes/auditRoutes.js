const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const auditLogService = require('../services/auditLogService');

const router = express.Router();

// View only. There is deliberately no route to edit or delete an audit log.
router.use(authenticate, requireRole('admin', 'moderator'));
router.get('/options', asyncHandler(async (req, res) => res.json(await auditLogService.options())));
router.get('/', asyncHandler(async (req, res) => res.json(await auditLogService.list(req.query))));

module.exports = router;
