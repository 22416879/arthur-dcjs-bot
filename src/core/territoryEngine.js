// src/core/territoryEngine.js
import mongoose from 'mongoose';

// 內政等級升級所需分數門檻
export const LEVEL_UP_EXP = {
    1: 100,   // LV.1 -> LV.2 需 100 分
    2: 300,   // LV.2 -> LV.3 需 300 分
    3: 600,   // LV.3 -> LV.4 需 600 分
    4: 1000,  // LV.4 -> LV.5 需 1000 分
    5: 999999 // 滿級
};

// 20% 機率觸發的「領地突發事件」題庫
export const RANDOM_EVENTS = [
    {
        title: '🌾 豐收祭典的籌辦請示',
        desc: '總管大臣洛克呈上奏摺：「領主大人，今年秋收極佳，商會提議舉辦豐收祭典，或是直接加徵一筆臨時商稅，您意下如何？」',
        optA: { label: '舉辦祭典（治安 +15、內政 +25）', rewardType: 'security_exp', val1: 15, val2: 25 },
        optB: { label: '加徵商稅（獲得 1500 金幣）', rewardType: 'gold', val1: 1500, val2: 0 }
    },
    {
        title: '🐺 邊境魔物騷動報告',
        desc: '崗哨塔傳來急報：「北境森林發現魔物群聚，若不趁早驅離恐影響商隊通行！」',
        optA: { label: '親自帶隊清剿（內政 +35、治安 +10）', rewardType: 'security_exp', val1: 10, val2: 35 },
        optB: { label: '懸賞傭兵處理（金幣 +800、內政 +15）', rewardType: 'gold_exp', val1: 800, val2: 15 }
    },
    {
        title: '🥚 商隊獻上的神祕溫玉',
        desc: '遠方行商為感謝領地治安良好，獻上一顆散發暖意的魔力溫玉。',
        optA: { label: '送入魔寵農場（縮短孵化 2 小時）', rewardType: 'hatch', val1: 120, val2: 0 },
        optB: { label: '充入國庫拍賣（獲得 1200 金幣）', rewardType: 'gold', val1: 1200, val2: 0 }
    }
];

// 檢查並處理內政廳自動升級
export function addTerritoryExp(tData, gainedExp) {
    let { level, exp } = tData;
    exp += gainedExp;
    let leveledUp = false;

    while (level < 5 && exp >= LEVEL_UP_EXP[level]) {
        exp -= LEVEL_UP_EXP[level];
        level += 1;
        leveledUp = true;
    }

    return { level, exp, leveledUp };
}
// ==========================================
// 戀愛系統五階段專屬動作與語境台詞 (加在 territoryEngine.js 最下方)
// ==========================================
export const LOVE_LEVEL_CONFIG = {
    1: {
        title: '問候',
        nextExp: 30,
        actions: [
            { id: 'greet_morning', label: '☀️ 晨間問候', flavor: '你在城堡長廊遇見了她，禮貌地向她道了聲早安，她微微頷首並報以矜持的微笑。' },
            { id: 'greet_tea', label: '🍵 奉上花茶', flavor: '你請侍女送去一壺剛沏好的伯爵花茶，她對你的細心關照感到有些驚喜。' }
        ]
    },
    2: {
        title: '聊天',
        nextExp: 60,
        actions: [
            { id: 'chat_daily', label: '💬 閒話家常', flavor: '你們坐在露台聊起各自的喜好與童年趣事，話題源源不絕，笑聲在微風中迴盪。' },
            { id: 'chat_future', label: '📖 暢談理想', flavor: '她向你傾訴著對未來的憧憬，而你專注聆聽的模樣讓她覺得十分可靠。' }
        ]
    },
    3: {
        title: '逛街',
        nextExp: 120,
        actions: [
            { id: 'walk_market', label: '🛍️ 逛商店街', flavor: '你們並肩穿梭在熱鬧的卡梅洛特商店街，她開心地挑選著飾品，回頭問你哪一件比較好看。' },
            { id: 'walk_garden', label: '🌸 漫步花園', flavor: '午後陽光灑落在薔薇花園裡，你們沿著噴泉小徑悠閒散步，氣氛既輕鬆又甜蜜。' }
        ]
    },
    4: {
        title: '牽手',
        nextExp: 240,
        actions: [
            { id: 'hold_walk', label: '🤝 十指緊扣', flavor: '在黃昏的城牆邊，你自然地牽起她的手，她臉頰微紅卻沒有掙脫，反而輕輕回握了你的掌心。' },
            { id: 'hold_star', label: '✨ 星空並肩', flavor: '夜幕降臨，你們在觀星台並肩而坐，手心傳來的溫度讓彼此的心跳清晰可聞。' }
        ]
    },
    5: {
        title: '依偎（夫人）',
        nextExp: 999999,
        actions: [
            { id: 'snuggle_sofa', label: '💞 溫柔依偎', flavor: '在溫暖的壁爐旁，她卸下所有防備，安心地將頭靠在你的胸膛上，享受只屬於兩人的靜謐時光。' },
            { id: 'snuggle_whisper', label: '🕯️ 耳畔低語', flavor: '她緊緊依偎在你懷裡，輕聲訴說著對你的愛意，承諾無論領地未來如何都會永遠陪伴在你身旁。' }
        ]
    }
};

// 計算好感度增加與自動進位升級（保留溢出經驗）
export function addCardAffection(affData, gainedExp) {
    let level = affData?.level || 1;
    let exp = (affData?.exp || 0) + gainedExp;
    const visitDays = affData?.visitDays || 0;
    let leveledUp = false;

    while (level < 5 && exp >= LOVE_LEVEL_CONFIG[level].nextExp) {
        exp -= LOVE_LEVEL_CONFIG[level].nextExp;
        level += 1;
        leveledUp = true;
    }
    if (level === 5) exp = 0;

    return { level, exp, visitDays, leveledUp };
}
// ==========================================
// 魔寵農場：孵化池與尋寶獎勵池 (加在 territoryEngine.js 最下方)
// ==========================================
// ==========================================
// 魔寵農場：孵化池與尋寶獎勵池 (加在 territoryEngine.js 最下方)
// ==========================================
export async function rollNewPet(eggRarity) {
    let petData = null;
    const id = `PET-${Date.now().toString().slice(-5)}`;

    if (eggRarity === 'SSR') {
        const ssrPool = ['蜥蜴', '麝香龜', '星光貓頭鷹'];
        const name = ssrPool[Math.floor(Math.random() * ssrPool.length)];
        petData = { id, name, rarity: 'SSR', petType: 'normal', dailyHunts: 0, lastHuntDate: '', lastProdDate: '' };
    } else {
        // SSS 魔寵蛋：90% 一般 SSS、10% 神祕稀有 SSS（戰鬥型 5% + 生產型 5%）
        const roll = Math.random();
        if (roll < 0.05) {
            petData = { id, name: '神聖守護麒麟（神祕戰鬥型）', rarity: 'SSS', petType: 'mystic_combat', dailyHunts: 0, lastHuntDate: '', lastProdDate: '' };
        } else if (roll < 0.10) {
            petData = { id, name: '黃金聚寶神龍（神祕生產型）', rarity: 'SSS', petType: 'mystic_prod', dailyHunts: 0, lastHuntDate: '', lastProdDate: '' };
        } else {
            const sssPool = ['神力超級拉姆', '齊天大聖', '九尾天狐'];
            const name = sssPool[Math.floor(Math.random() * sssPool.length)];
            petData = { id, name, rarity: 'SSS', petType: 'normal', dailyHunts: 0, lastHuntDate: '', lastProdDate: '' };
        }
    }

    // 🔥 自動去 MongoDB 的 pet_cards 集合抓對應圖片網址（同時比對完整名稱與去掉括號的純名稱）
    const cleanName = petData.name.split('（').at(0);
    const petCardsCol = mongoose.connection.useDb('card_bot_db').collection('pet_cards');
    const doc = await petCardsCol.findOne({ name: { $in: [petData.name, cleanName] } });
    petData.imageUrl = doc?.imageUrl || null;

    return petData;
}


// 戰場尋寶獎勵計算（SSR 給 SSR 寶珠、SSS 給 SSS 寶珠）
// 戰場尋寶獎勵計算（SSS寶珠 5%、SSR寶珠 10%）
export function rollTreasureReward(rarity) {
    const r = Math.random();
    if (rarity === 'SSS') {
        if (r < 0.55) return { type: 'gold', amount: 1200, text: '💰 **1,200 領地金幣**' };
        if (r < 0.95) return { type: 'ticket', item: 'sss_ticket', amount: 1, text: '🎫 **SSS 招募券 × 1**' };
        return { type: 'ticket', item: 'sss_orb', amount: 1, text: '🔮✨ **【大獎】SSS 寶珠 × 1**' }; // 5%
    } else {
        if (r < 0.55) return { type: 'gold', amount: 600, text: '💰 **600 領地金幣**' };
        if (r < 0.90) return { type: 'ticket', item: 'ssr_ticket', amount: 1, text: '🎫 **SSR 招募券 × 1**' };
        return { type: 'ticket', item: 'ssr_orb', amount: 1, text: '🔮✨ **【大獎】SSR 寶珠 × 1**' }; // 10%
    }
}
