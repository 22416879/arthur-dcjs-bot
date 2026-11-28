// src/core/battleEngine.js
import mongoose from 'mongoose'; // 🔥 1. 新增：引入 mongoose
import { getFavorabilityInfo } from './favorabilityConfig.js';
import { territoryDB } from '../database/territoryDB.js';

// 🔥 新增：取得玩家目前在 /魔寵農場 設定的地下城助戰魔寵
export function getActiveCombatPet(userId) {
  const tData = territoryDB.get(userId);
  if (!tData.activeCombatPetId) return null;
  return tData.pets.find(p => p.id === tData.activeCombatPetId) || null;
}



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
// 玩家單回合攻擊計算（整合羈絆必殺 + SSS 魔寵偷襲）
export function executePlayerTurn(lordName, cardStats, monster, battleState = { bondTriggered: false }) {
  const variance = 0.9 + Math.random() * 0.2;
  let totalDmg = 0;
  let turnLog = '';

  // 💖 1. 優先判定：羈絆必殺技（每場限觸發 1 次、無視防禦、必定暴擊 1.5 倍）
  const favorLevel = cardStats.favorLevel || 1;
  const { bondChance } = getFavorabilityInfo(favorLevel);

  if (!battleState.bondTriggered && Math.random() < bondChance) {
    battleState.bondTriggered = true;
    totalDmg = Math.max(1, Math.round(cardStats.atk * 1.5 * variance));
    turnLog = `💖 咚！咚！咚！是羈絆共鳴！領主 **${lordName}** 與夥伴竟使出了**羈絆必殺技 EXCALIBUR PLOSION！**，無視防禦並觸發暴擊，轟出了 **${totalDmg}** 點爆炸傷害！`;
  } else {
    // --- 普通攻擊、幸運必殺與暴擊邏輯 ---
    const baseDamage = cardStats.atk * (100 / (100 + monster.def));

    if (Math.random() < 0.15) {
      const skill = ULTIMATE_SKILLS[Math.floor(Math.random() * ULTIMATE_SKILLS.length)];
      totalDmg = Math.max(1, Math.round(baseDamage * skill.multiplier * variance));
      turnLog = `✨ 領主 **${lordName}** 幸運觸發必殺技【**${skill.name}**】！${skill.desc}，造成 **${totalDmg}** 點傷害！`;
    } else {
      const isCrit = Math.random() < 0.20;
      totalDmg = Math.max(1, Math.round(baseDamage * (isCrit ? 1.5 : 1.0) * variance));
      turnLog = isCrit
        ? `💥 領主 **${lordName}** 攻擊了 ${monster.name}，**觸發暴擊**，給予 **${totalDmg}** 點傷害！`
        : `⚔️ 領主 **${lordName}** 攻擊了 ${monster.name}，造成 **${totalDmg}** 點傷害。`;
    }
  }

  // 🐾 2. SSS 魔寵助戰：25% 機率發動「偷襲」造成額外少量傷害（每場限 1 次）
  const pet = battleState.activePet;
  if (pet && pet.rarity === 'SSS' && !battleState.petSneakTriggered && Math.random() < 0.25) {
    battleState.petSneakTriggered = true;
    const sneakDmg = Math.floor(Math.random() * 51) + 100; // 造成 100 ~ 150 點偷襲傷害
    totalDmg += sneakDmg;
    turnLog += `\n🐾 隨行魔寵 **${pet.name}** 趁隙發動【**偷襲**】，額外攻擊對手造成 **${sneakDmg}** 點傷害！`;
  }

  return {
    damage: totalDmg,
    log: turnLog
  };
}

// 怪獸單回合反擊計算
// 怪獸單回合反擊計算（整合神祕戰鬥型 SSS 抵擋致命傷）
export function executeMonsterTurn(lordName, cardStats, monster, battleState = {}, playerCurrentHp = null) {
  const baseDamage = monster.atk * (100 / (100 + cardStats.def));
  const variance = 0.9 + Math.random() * 0.2;
  const isCrit = Math.random() < 0.10;
  let dmg = Math.max(1, Math.round(baseDamage * (isCrit ? 1.4 : 1.0) * variance));

  // 🛡️ 神祕稀有 SSS 魔寵（戰鬥型）：戰鬥中替主人抵擋 1 次致命傷害（HP 保留 1 點不歸零）
  const pet = battleState.activePet;
  if (
    playerCurrentHp !== null &&
    playerCurrentHp - dmg <= 0 &&
    pet?.petType === 'mystic_combat' &&
    !battleState.petShieldTriggered
  ) {
    battleState.petShieldTriggered = true;
    dmg = Math.max(0, playerCurrentHp - 1); // 精準控制扣血後剩餘 1 點 HP
    return {
      damage: dmg,
      log: `👹 **${monster.name}** 發動致命猛擊！千鈞一髮之際，**${pet.name}** 展開神聖結界替領主 **${lordName}** 擋下了致命傷害（HP 保留 **1** 點）！`
    };
  }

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
