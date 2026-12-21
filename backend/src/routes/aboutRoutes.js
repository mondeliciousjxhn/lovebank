const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const settingsModel = require('../models/settingsModel');

// Public (no login): only what the About page shows. Never member or money records.
const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  const headValue = await settingsModel.getValue('head_value');
  res.json({ head_value: Number(headValue || 0).toFixed(2) });
}));

module.exports = router;
