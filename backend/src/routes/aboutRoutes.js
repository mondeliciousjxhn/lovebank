const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const settingsModel = require('../models/settingsModel');
const { getDecember } = require('../services/decemberService');

// Public (no login): only what the About page shows. Never member or money records.
const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const [headValue, december] = await Promise.all([settingsModel.getValue('head_value'), getDecember()]);
  res.json({ head_value: Number(headValue || 0).toFixed(2), december_month: december.month });
}));

module.exports = router;
