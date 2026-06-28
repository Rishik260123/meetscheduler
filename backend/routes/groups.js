const express = require('express');
const router = express.Router();
const Group = require('../models/Group');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect, adminOnly } = require('../middleware/auth');

const pushNotif = async (io, userId, type, title, message, meta = {}) => {
  const notif = await Notification.create({ user: userId, type, title, message, meta });
  if (io) io.to(String(userId)).emit('notification', { ...notif.toObject() });
};

// GET /api/groups — my groups
router.get('/', protect, async (req, res) => {
  try {
    const groups = await Group.find({ 'members.user': req.user._id })
      .populate('admin', 'name email')
      .populate('members.user', 'name email timezone role');
    res.json(groups);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/groups — admin creates group
router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const { name, description, joinMode } = req.body;
    if (!name) return res.status(400).json({ message: 'Group name required' });
    const group = await Group.create({
      name, description, joinMode: joinMode || 'manual',
      admin: req.user._id,
      members: [{ user: req.user._id, role: 'admin', status: 'approved' }],
    });
    await group.populate('admin', 'name email');
    res.status(201).json(group);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// GET /api/groups/join/:code — get group info from join code (public)
router.get('/join/:code', async (req, res) => {
  try {
    const group = await Group.findOne({ joinCode: req.params.code })
      .populate('admin', 'name email');
    if (!group) return res.status(404).json({ message: 'Invalid join link' });
    res.json({ name: group.name, description: group.description, admin: group.admin, joinMode: group.joinMode, memberCount: group.members.filter(m => m.status === 'approved').length });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/groups/join/:code — participant requests to join
router.post('/join/:code', protect, async (req, res) => {
  try {
    const group = await Group.findOne({ joinCode: req.params.code });
    if (!group) return res.status(404).json({ message: 'Invalid join link' });

    const already = group.members.find(m => m.user.toString() === req.user._id.toString());
    if (already) {
      if (already.status === 'approved') return res.status(400).json({ message: 'Already a member' });
      if (already.status === 'pending') return res.status(400).json({ message: 'Join request already pending' });
    }

    const status = group.joinMode === 'auto' ? 'approved' : 'pending';
    group.members.push({ user: req.user._id, role: 'member', status });
    await group.save();

    if (status === 'pending') {
      // Notify admin and co-admins
      const admins = group.members.filter(m => ['admin', 'co-admin'].includes(m.role) && m.status === 'approved');
      for (const a of admins) {
        await pushNotif(req.io, a.user, 'join_request', '👋 New Join Request',
          `${req.user.name} wants to join "${group.name}"`,
          { groupId: group._id, userId: req.user._id }
        );
      }
      return res.json({ message: 'Join request sent. Waiting for approval.' });
    }

    await pushNotif(req.io, req.user._id, 'join_approved', '✅ Joined Group',
      `You have joined "${group.name}"`, { groupId: group._id });
    res.json({ message: 'Joined group successfully!', status: 'approved' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PUT /api/groups/:id/approve/:userId — approve/reject join request
router.put('/:id/approve/:userId', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.isAdminOrCoAdmin(req.user._id)) return res.status(403).json({ message: 'Not authorized' });

    const member = group.members.find(m => m.user.toString() === req.params.userId);
    if (!member) return res.status(404).json({ message: 'Member not found' });

    const { action } = req.body; // 'approve' or 'reject'
    member.status = action === 'approve' ? 'approved' : 'rejected';
    await group.save();

    const type = action === 'approve' ? 'join_approved' : 'join_rejected';
    const title = action === 'approve' ? '✅ Request Approved' : '❌ Request Rejected';
    const message = action === 'approve'
      ? `Your request to join "${group.name}" was approved!`
      : `Your request to join "${group.name}" was rejected.`;

    await pushNotif(req.io, req.params.userId, type, title, message, { groupId: group._id });
    res.json({ message: `Request ${action}d`, group });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PUT /api/groups/:id/role/:userId — change member role
router.put('/:id/role/:userId', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (group.admin.toString() !== req.user._id.toString()) return res.status(403).json({ message: 'Only admin can change roles' });

    const { role } = req.body;
    if (!['co-admin', 'member'].includes(role)) return res.status(400).json({ message: 'Invalid role' });

    const member = group.members.find(m => m.user.toString() === req.params.userId);
    if (!member) return res.status(404).json({ message: 'Member not found' });
    if (member.role === 'admin') return res.status(400).json({ message: 'Cannot change admin role' });

    member.role = role;
    await group.save();

    await pushNotif(req.io, req.params.userId, 'role_changed',
      role === 'co-admin' ? '⭐ You are now Co-Admin' : 'Role Changed',
      `Your role in "${group.name}" changed to ${role}`,
      { groupId: group._id }
    );

    res.json({ message: 'Role updated', group });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /api/groups/:id/member/:userId — remove member
router.delete('/:id/member/:userId', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.isAdminOrCoAdmin(req.user._id)) return res.status(403).json({ message: 'Not authorized' });
    if (group.admin.toString() === req.params.userId) return res.status(400).json({ message: 'Cannot remove group admin' });

    group.members = group.members.filter(m => m.user.toString() !== req.params.userId);
    await group.save();
    res.json({ message: 'Member removed' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PUT /api/groups/:id — update group settings
// PUT /api/groups/:id/bulk-action — approve all, reject all, or delete all pending
router.put('/:id/bulk-action', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.isAdminOrCoAdmin(req.user._id)) return res.status(403).json({ message: 'Not authorized' });

    const { action } = req.body; // 'approve-all' | 'reject-all' | 'delete-all'
    const pending = group.members.filter(m => m.status === 'pending');

    if (action === 'approve-all') {
      group.members.forEach(m => { if (m.status === 'pending') m.status = 'approved'; });
      await group.save();
      // Send notifications to all newly approved members
      for (const m of pending) {
        await pushNotif(req.io, m.user, 'join_approved', '✅ Request Approved',
          `Your request to join "${group.name}" was approved!`, { groupId: group._id });
      }
      return res.json({ message: `${pending.length} request(s) approved`, group });
    }

    if (action === 'reject-all') {
      group.members.forEach(m => { if (m.status === 'pending') m.status = 'rejected'; });
      await group.save();
      for (const m of pending) {
        await pushNotif(req.io, m.user, 'join_rejected', '❌ Request Rejected',
          `Your request to join "${group.name}" was rejected.`, { groupId: group._id });
      }
      return res.json({ message: `${pending.length} request(s) rejected`, group });
    }

    if (action === 'delete-all') {
      // Remove ALL pending requests from the group entirely
      group.members = group.members.filter(m => m.status !== 'pending');
      await group.save();
      return res.json({ message: `${pending.length} pending request(s) deleted`, group });
    }

    return res.status(400).json({ message: 'Invalid action. Use approve-all, reject-all, or delete-all' });
  } catch (err) {
    console.error('Bulk action error:', err.message);
    res.status(500).json({ message: err.message });
  }
});


// POST /api/groups/:id/add-member — manually add a member by name+email+timezone
router.post('/:id/add-member', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.isAdminOrCoAdmin(req.user._id))
      return res.status(403).json({ message: 'Not authorized' });

    const { name, email, timezone } = req.body;
    if (!name || !email) return res.status(400).json({ message: 'Name and email required' });

    const User = require('../models/User');
    const bcrypt = require('bcryptjs');

    // Find or create user
    let user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      const tempPass = await bcrypt.hash(Math.random().toString(36) + Date.now(), 10);
      user = await User.create({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password: tempPass,
        role: 'participant',
        timezone: timezone || 'Asia/Kolkata',
        isFirstLogin: true,
        mustChangePassword: true,
      });
    }

    // Check if already a member
    const already = group.members.find(m => String(m.user) === String(user._id));
    if (already) {
      if (already.status === 'approved')
        return res.status(400).json({ message: `${user.name} is already a member of this group` });
      if (already.status === 'pending') {
        already.status = 'approved';
        await group.save();
        await group.populate('members.user', 'name email timezone role');
        return res.json({ message: 'Existing request approved', group });
      }
    }

    // Add as approved member
    group.members.push({ user: user._id, role: 'member', status: 'approved' });
    await group.save();
    await group.populate('admin', 'name email');
    await group.populate('members.user', 'name email timezone role');

    // Send join notification to the new member
    const Notification = require('../models/Notification');
    const notif = await Notification.create({
      user: user._id, type: 'join_approved',
      title: '✅ Added to Group',
      message: `${req.user.name} added you to "${group.name}"`,
      meta: { groupId: group._id },
    });
    if (req.io) req.io.to(String(user._id)).emit('notification', notif.toObject());

    res.json({ message: `${user.name} added successfully`, group });
  } catch (err) {
    console.error('Add group member error:', err.message);
    res.status(500).json({ message: err.message });
  }
});


// DELETE /api/groups/:id — admin only can delete their own group
router.delete('/:id', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });

    // Only the group admin (creator) can delete it
    if (String(group.admin) !== String(req.user._id))
      return res.status(403).json({ message: 'Only the group admin can delete this group' });

    await Group.findByIdAndDelete(req.params.id);
    res.json({ message: `Group "${group.name}" deleted successfully` });
  } catch (err) {
    console.error('Delete group error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── GENERIC UPDATE/GET — must be LAST to avoid swallowing sub-routes ──────────
router.put('/:id', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.isAdminOrCoAdmin(req.user._id)) return res.status(403).json({ message: 'Not authorized' });
    const { name, description, joinMode } = req.body;
    if (name) group.name = name;
    if (description !== undefined) group.description = description;
    if (joinMode) group.joinMode = joinMode;
    await group.save();
    res.json(group);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

router.get('/:id', protect, async (req, res) => {
  try {
    const group = await Group.findById(req.params.id)
      .populate('admin', 'name email')
      .populate('members.user', 'name email timezone role');
    if (!group) return res.status(404).json({ message: 'Group not found' });
    if (!group.isMember(req.user._id) && group.admin.toString() !== req.user._id.toString())
      return res.status(403).json({ message: 'Not a member' });
    res.json(group);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
