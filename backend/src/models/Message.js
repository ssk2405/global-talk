import mongoose from 'mongoose';

const MessageSchema = new mongoose.Schema({
  room: String,
  from: String,
  originalText: String,
  sourceLang: String,
  translations: { type: Object, default: {} },
  createdAt: { type: Number, default: Date.now },
  // reactions: { [emoji]: [userName, ...] }
  // Using Map so Mongoose handles nested-object updates correctly and
  // $addToSet / $pull work atomically per emoji key.
  reactions: { type: Map, of: [String], default: {} }
});

export default mongoose.models.Message || mongoose.model('Message', MessageSchema);
