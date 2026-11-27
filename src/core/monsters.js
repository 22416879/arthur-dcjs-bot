// src/core/monsters.js
import mongoose from 'mongoose';

// 直接連接資料庫裡的 monster_cards 集合
const monsterCardSchema = new mongoose.Schema({
  name: String,
  imageUrl: String
}, { collection: 'monster_cards' });

const MonsterCard = mongoose.models.MonsterCard || mongoose.model('MonsterCard', monsterCardSchema);

const MONSTERS = {
  Wolf: {
    rankName: '狼級',
    hp: 800,
    atk: 120,
    def: 80,
    names: ['暗影野狼', '荒野哥布林', '腐蝕史萊姆', '血腥兔蛙']
  },
  Tiger: {
    rankName: '虎級',
    hp: 1100,
    atk: 150,
    def: 110,
    names: ['狂暴劍齒虎', '重裝半獸人', '雙頭食人魔', '十足鬼王蛛']
  },
  Demon: {
    rankName: '鬼級',
    hp: 1450,
    atk: 185,
    def: 140,
    names: ['深淵石像鬼', '地獄三頭犬', '骸骨騎士長']
  },
  Dragon: {
    rankName: '龍級',
    hp: 1850,
    atk: 220,
    def: 175,
    names: ['災厄紅龍', '遠古冰霜巨龍', '混沌九頭龍'] // 注意：資料庫裡叫「混沌九頭龍」
  },
  God: {
    rankName: '神級',
    hp: 2300,
    atk: 260,
    def: 210,
    names: ['終焉墮天使', '虛空支配者', '滅世古神']
  }
};

// 根據玩家等級抽出一隻怪獸，並自動從資料庫匹配對應圖片
async function spawnMonster(rank) {
  const template = MONSTERS[rank] || MONSTERS.Wolf;
  const randomName = template.names[Math.floor(Math.random() * template.names.length)];

  // 🔥 去 monster_cards 找同名怪獸的 imageUrl
  const monsterDoc = await MonsterCard.findOne({ name: randomName }).lean();
  const matchedImage = monsterDoc?.imageUrl || null;

  return {
    rank: template.rankName,
    name: randomName,
    image: matchedImage,
    maxHp: template.hp,
    hp: template.hp,
    atk: template.atk,
    def: template.def
  };
}

export { MONSTERS, spawnMonster };
