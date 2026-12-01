import mongoose from 'mongoose';

const cardSchema = new mongoose.Schema({
    name: { type: String, required: true },       
    series: { type: String, required: true },     
    version: { type: String, required: true },   // 記錄這張卡片抽到的隨機版本名稱
    imageUrl: { type: String, required: true },  // 記錄這張卡片抽到的特定版本圖片網址
    cardId: { type: String, required: true, unique: true }, 
    rarity: { type: String, required: true },    // 完美對齊 String 型態
    quality: { type: Number, required: true },   
    ownerId: { type: String, default: null },     
    createdAt: { type: Date, default: Date.now },
    code: { type: String, default: "" },
    battleData: {
      type: Object,
      default: null
    },
    // 💖 新增：好感度系統欄位
    favorLevel: { type: Number, default: 1 },       // 當前好感等級 (1~5)
    favorExp: { type: Number, default: 0 },         // 當前階段累積互動次數

    lastFavorDate: { type: String, default: null }, // 上次互動日期 (YYYY-MM-DD)
    // ✨ 新增：五大加護裝備槽位（可隨時拆卸與替換，非消耗品）
    blessings: {
      type: Object,
      default: () => ({
        background: null,
        frame: null,
        effect: null,
        outside_frame: null,
        wing: null
      })
    }
});

const CardModel = mongoose.models.Card || mongoose.model('Card', cardSchema);

export const Card = CardModel;
export default CardModel;
