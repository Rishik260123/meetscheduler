const express = require('express');
const router = express.Router();
const AgendaItem = require('../models/AgendaItem');
const { protect, adminOnly } = require('../middleware/auth');

router.get('/:meetingId', protect, async (req, res) => {
  try {
    const items = await AgendaItem.find({ meeting: req.params.meetingId }).sort({ order: 1 });
    res.json(items);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const count = await AgendaItem.countDocuments({ meeting: req.body.meeting });
    const item = await AgendaItem.create({ ...req.body, admin: req.user._id, order: count });
    res.status(201).json(item);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    await AgendaItem.findOneAndDelete({ _id: req.params.id, admin: req.user._id });
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
