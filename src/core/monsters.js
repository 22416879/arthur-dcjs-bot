// src/core/monsters.js
const MONSTERS = {
  Wolf: {
    rankName: '狼級',
    hp: 800,
    atk: 120,
    def: 80,
    names: ['暗影野狼', '荒野哥布林', '腐蝕史萊姆'],
    images: [
      'https://你的雲端圖床網址/wolf_1.png',
      'https://你的雲端圖床網址/wolf_2.png',
      'https://你的雲端圖床網址/wolf_3.png'
    ]
  },
  Tiger: {
    rankName: '虎級',
    hp: 1100,
    atk: 150,
    def: 110,
    names: ['狂暴劍齒虎', '重裝半獸人', '雙頭食人魔'],
    images: [
      'https://你的雲端圖床網址/tiger_1.png',
      'https://你的雲端圖床網址/tiger_2.png'
    ]
  },
  Demon: {
    rankName: '鬼級',
    hp: 1450,
    atk: 185,
    def: 140,
    names: ['深淵石像鬼', '地獄三頭犬', '骸骨騎士長'],
    images: [
      'https://你的雲端圖床網址/demon_1.png',
      'https://你的雲端圖床網址/demon_2.png'
    ]
  },
  Dragon: {
    rankName: '龍級',
    hp: 1850,
    atk: 220,
    def: 175,
    names: ['災厄紅龍', '遠古冰霜巨龍', '混沌九頭蛇'],
    images: [
      'https://你的雲端圖床網址/dragon_1.png',
      'https://你的雲端圖床網址/dragon_2.png'
    ]
  },
  God: {
    rankName: '神級',
    hp: 2300,
    atk: 260,
    def: 210,
    names: ['終焉墮天使', '虛空支配者', '滅世古神'],
    images: [
      'https://你的雲端圖床網址/god_1.png',
      'https://你的雲端圖床網址/god_2.png'
    ]
  }
};

// 根據玩家等級抽出一隻隨機外貌的怪獸
function spawnMonster(rank) {
  const template = MONSTERS[rank] || MONSTERS.Wolf;
  const randomName = template.names[Math.floor(Math.random() * template.names.length)];
  const randomImage = template.images[Math.floor(Math.random() * template.images.length)];

  return {
    rank: template.rankName,
    name: randomName,
    image: randomImage,
    maxHp: template.hp,
    hp: template.hp,
    atk: template.atk,
    def: template.def
  };
}

module.exports = { MONSTERS, spawnMonster };
