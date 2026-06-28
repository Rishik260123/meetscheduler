const mongoose = require('mongoose');

const agendaItemSchema = new mongoose.Schema({
  meeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting', required: true },
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  item: { type: String, required: true, trim: true },
  duration: { type: Number, default: 10 },
  owner: { type: String, default: '' },
  order: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('AgendaItem', agendaItemSchema);
