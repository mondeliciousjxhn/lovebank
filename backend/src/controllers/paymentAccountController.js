const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/paymentAccountService');

exports.list = asyncHandler(async (req, res) => res.json({ accounts: await service.list(req.user) }));

exports.create = asyncHandler(async (req, res) => {
  res.status(201).json({ account: await service.save(null, req.body, req.user, req.ip) });
});

exports.update = asyncHandler(async (req, res) => {
  res.json({ account: await service.save(Number(req.params.id), req.body, req.user, req.ip) });
});

exports.remove = asyncHandler(async (req, res) => {
  await service.remove(Number(req.params.id), req.body.password, req.user, req.ip);
  res.json({ message: 'Card deleted.' });
});
