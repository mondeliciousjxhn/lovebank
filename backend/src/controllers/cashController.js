const asyncHandler = require('../utils/asyncHandler');
const cashService = require('../services/cashService');

exports.summary = asyncHandler(async (req, res) => {
  res.json(await cashService.getSummary());
});

exports.listEntries = asyncHandler(async (req, res) => {
  res.json(await cashService.listEntries(req.query));
});

exports.createEntry = asyncHandler(async (req, res) => {
  res.status(201).json(await cashService.createEntry(req.body, req.user, req.ip));
});

exports.voidEntry = asyncHandler(async (req, res) => {
  res.json(await cashService.voidEntry(req.params.id, req.body.reason, req.user, req.ip));
});
