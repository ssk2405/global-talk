import mongoose from 'mongoose';

const MessageSchema = new mongoose.Schema({
  room: String,
  from: String,
  originalText: String,
  sourceLang: String,
  translations: { type: Object, default: {} },
  createdAt: { type: Number, default: Date.now }
});

export default mongoose.models.Message || mongoose.model('Message', MessageSchema);
