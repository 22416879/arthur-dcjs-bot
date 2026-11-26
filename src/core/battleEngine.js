// src/core/battleEngine.js

// 五大災害等級怪獸設定（圖片網址之後隨時補進 images 陣列即可）
const MONSTERS = {
  Wolf: {
    rankName: '狼級',
    hp: 800,
    atk: 120,
    def: 80,
    names: ['暗影野狼', '荒野哥布林', '腐蝕史萊姆'],
    images: []
  },
  Tiger: {
    rankName: '虎級',
    hp: 1100,
    atk: 150,
    def: 110,
    names: ['狂暴劍齒虎', '重裝半獸人', '雙頭食人魔'],
    images: []
  },
  Demon: {
    rankName: '鬼級',
    hp: 1450,
    atk: 185,
    def: 140,
    names: ['深淵石像鬼', '地獄三頭犬', '骸骨騎士長'],
    images: []
  },
  Dragon: {
    rankName: '龍級',
    hp: 1850,
    atk: 220,
    def: 175,
    names: ['災厄紅龍', '遠古冰霜巨龍', '混沌九頭蛇'],
    images: []
  },
  God: {
    rankName: '神級',
    hp: 2300,
    atk: 260,
    def: 210,
    names: ['終焉墮天使', '虛空支配者', '滅世古神'],
    images: []
  }
};

// 可放在 src/core/battleEngine.js 裡
export function generateCardTalent(rarity) {
  const r = String(rarity).toUpperCase();
  // 只有 SSS (5) 和 UR (6) 才有戰鬥屬性與天賦
  if (r !== '5' && r !== '6' && r !== 'SSS' && r !== 'UR') {
    return null;
  }

  // UR (6) 保底 10 ~ 20 次，SSS (5) 則是 5 ~ 15 次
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



// 幸運必殺技池
const ULTIMATE_SKILLS = [
  { name: '正義之光', multiplier: 1.8, desc: '聖光貫穿了黑暗' },
  { name: '破滅斬擊', multiplier: 2.0, desc: '凝聚全身魔力揮出致命一擊' },
  { name: '神聖審判', multiplier: 1.6, desc: '天降雷霆轟擊對手' }
];

// 依等級生成一隻怪獸
export function spawnMonster(rank) {
  const template = MONSTERS[rank] || MONSTERS.Wolf;
  const name = template.names[Math.floor(Math.random() * template.names.length)];
  const image = template.images.length > 0
    ? template.images[Math.floor(Math.random() * template.images.length)]
    : null;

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
export function executePlayerTurn(lordName, cardStats, monster) {
  const baseDamage = cardStats.atk * (100 / (100 + monster.def));
  const variance = 0.9 + Math.random() * 0.2;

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
