const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

router.get('/', protect, async (req, res) => {
  try {
    const notifs = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50);
    res.json(notifs);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get('/unseen-count', protect, async (req, res) => {
  try {
    const count = await Notification.countDocuments({ user: req.user._id, seen: false });
    res.json({ count });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/:id/seen', protect, async (req, res) => {
  try {
    await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { seen: true });
    res.json({ message: 'Marked seen' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.put('/mark-all-seen', protect, async (req, res) => {
  try {
    await Notification.updateMany({ user: req.user._id, seen: false }, { seen: true });
    res.json({ message: 'All marked seen' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
