// src/core/battleEngine.js
import mongoose from 'mongoose'; // 🔥 1. 新增：引入 mongoose
import { getFavorabilityInfo } from './favorabilityConfig.js';


// 🔥 2. 新增：連接資料庫裡的 monster_cards 集合
const monsterCardSchema = new mongoose.Schema({
  name: String,
  imageUrl: String
}, { collection: 'monster_cards' });

const MonsterCard = mongoose.models.MonsterCard || mongoose.model('MonsterCard', monsterCardSchema);

// 五大災害等級怪獸設定（🔥 3. 修改：刪掉原本的 images 陣列）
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
    names: ['災厄紅龍', '遠古冰霜巨龍', '混沌九頭龍']
  },
  God: {
    rankName: '神級',
    hp: 2300,
    atk: 260,
    def: 210,
    names: ['終焉墮天使', '虛空支配者', '滅世古神']
  }
};

// 可放在 src/core/battleEngine.js 裡（這段保持原樣不動）
export function generateCardTalent(rarity) {
  const r = String(rarity).toUpperCase();
  if (r !== '5' && r !== '6' && r !== 'SSS' && r !== 'UR') {
    return null;
  }

  const isUR = r === '6' || r === 'UR';
  const min = isUR ? 1 : 1;
  const max = isUR ? 20 : 20;
  const maxEnhance = Math.floor(Math.random() * (max - min + 1)) + min;

  const talentId = `T-${Math.floor(1000 + Math.random() * 9000)}`;

  return {
    talentId,
    maxEnhance,
    usedEnhance: 0,
    hp: 1000,
    atk: 150,
    def: 100
  };
}

// 幸運必殺技池（這段保持原樣不動）
const ULTIMATE_SKILLS = [
  { name: '正義之光', multiplier: 1.8, desc: '聖光貫穿了黑暗' },
  { name: '破滅斬擊', multiplier: 2.0, desc: '凝聚全身魔力揮出致命一擊' },
  { name: '神聖審判', multiplier: 1.6, desc: '天降雷霆轟擊對手' }
];

// 🔥 4. 修改：加上 async，自動去 monster_cards 撈同名怪獸的圖片
export async function spawnMonster(rank) {
  const template = MONSTERS[rank] || MONSTERS.Wolf;
  const name = template.names[Math.floor(Math.random() * template.names.length)];

  // 去資料庫找這隻怪獸的圖片網址
  const monsterDoc = await MonsterCard.findOne({ name: name }).lean();
  const image = monsterDoc?.imageUrl || null;

  return {
    rank: template.rankName,
    name,
    image,
    maxHp: template.hp,
    hp: template.hp,
    atk: template.atk,
    def: template.def
  };
}

// 玩家單回合攻擊計算
// 玩家單回合攻擊計算
export function executePlayerTurn(lordName, cardStats, monster, battleState = { bondTriggered: false }) {
  const variance = 0.9 + Math.random() * 0.2;

  // 💖 1. 優先判定：羈絆必殺技（每場限觸發 1 次、無視防禦、必定暴擊 1.5 倍）
  const favorLevel = cardStats.favorLevel || 1;
  const { name: favorTitle, bondChance } = getFavorabilityInfo(favorLevel);

  if (!battleState.bondTriggered && Math.random() < bondChance) {
    battleState.bondTriggered = true; // 鎖定本場戰鬥，不會再觸發第二次
    const bondDmg = Math.max(1, Math.round(cardStats.atk * 1.5 * variance));

    return {
      damage: bondDmg,
      log: `💖 咚！咚！咚！是羈絆共鳴！領主 **${lordName}** 與夥伴竟使出了**羈絆必殺技EXCALIBUR PLOSION ！ **，無視防禦並觸發暴擊，轟出了 **${bondDmg}** 點爆炸傷害！`
    };
  }

  // --- 以下為原本的普通攻擊與幸運必殺邏輯 ---
  const baseDamage = cardStats.atk * (100 / (100 + monster.def));

  // 15% 機率觸發幸運必殺技
  if (Math.random() < 0.15) {
    const skill = ULTIMATE_SKILLS[Math.floor(Math.random() * ULTIMATE_SKILLS.length)];
    const dmg = Math.max(1, Math.round(baseDamage * skill.multiplier * variance));
    return {
      damage: dmg,
      log: `✨ 領主 **${lordName}** 幸運觸發必殺技【**${skill.name}**】！${skill.desc}，造成 **${dmg}** 點傷害！`
    };
  }

  // 20% 機率觸發普通暴擊
  const isCrit = Math.random() < 0.20;
  const dmg = Math.max(1, Math.round(baseDamage * (isCrit ? 1.5 : 1.0) * variance));

  if (isCrit) {
    return {
      damage: dmg,
      log: `💥 領主 **${lordName}** 攻擊了 ${monster.name}，**觸發暴擊**，給予 **${dmg}** 點傷害！`
    };
  }

  return {
    damage: dmg,
    log: `⚔️ 領主 **${lordName}** 攻擊了 ${monster.name}，造成 **${dmg}** 點傷害。`
  };
}
// 怪獸單回合反擊計算
export function executeMonsterTurn(lordName, cardStats, monster) {
  const baseDamage = monster.atk * (100 / (100 + cardStats.def));
  const variance = 0.9 + Math.random() * 0.2;
  const isCrit = Math.random() < 0.10;
  const dmg = Math.max(1, Math.round(baseDamage * (isCrit ? 1.4 : 1.0) * variance));

  return {
    damage: dmg,
    log: `👹 **${monster.name}** 反擊${isCrit ? '（痛擊！）' : ''}，領主 **${lordName}** 防禦後扣血 **${dmg}** 點。`
  };
}

// 文字血條產生器
export function createHpBar(current, max, length = 10) {
  const ratio = Math.max(0, Math.min(1, current / max));
  const filled = Math.round(ratio * length);
  return '🟩'.repeat(filled) + '⬜'.repeat(length - filled) + ` (${current}/${max})`;
}
