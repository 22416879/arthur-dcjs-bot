// src/database/territoryDB.js
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.resolve(__dirname, 'userTerritory.json');

function readDB() {
    try {
        if (!fs.existsSync(dbPath)) {
            fs.writeFileSync(dbPath, JSON.stringify({}));
        }
        return JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
    } catch (error) {
        console.error('讀取內政資料庫失敗:', error);
        return {};
    }
}

function writeDB(data) {
    try {
        fs.writeFileSync(dbPath, JSON.stringify(data, null, 4));
    } catch (error) {
        console.error('寫入內政資料庫失敗:', error);
    }
}

// 取得台灣時間今日字串 (YYYY-MM-DD)
export function getTodayStr() {
    return new Date().toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' });
}

export const territoryDB = {
    // 獲取領主內政資料（無則自動初始化）
    get: (userId) => {
        const db = readDB();
        // 在 src/database/territoryDB.js 的 territoryDB.get(userId) 裡面替換這段：
        if (!db[userId]) {
            db[userId] = {
                gold: 1000,
                sssOrb: 0,
                level: 1,
                exp: 0,
                security: 100,
                shopLevel: 1,
                rooms: {
                    outerGuest: [],
                    outerElegant: [],
                    manorGuest: [],
                    manorElegant: [],
                    queenChamber: []
                },
                patrol: null,             // 🔥 新增：崗哨塔派遣紀錄 { cardCode, cardName, finishAt }
                shopWork: null,           // 🔥 新增：商店街打工紀錄 { cardCode, cardName, finishAt }
                signInStreak: 0,
                lastSignInDate: '',
                dailyInteractCount: 0,
                dailyVisitCount: 0,
                lastDailyReset: '',
                affection: {},
                farmLevel: 1,
                eggs: [],
                pets: []
            };
            writeDB(db);
        }

        // 相容舊存檔：若缺少 patrol 或 shopWork 自動補上
        if (db[userId].patrol === undefined) db[userId].patrol = null;
        if (db[userId].shopWork === undefined) db[userId].shopWork = null;


        // 跨日自動重置每日互動上限
        const today = getTodayStr();
        if (db[userId].lastDailyReset !== today) {
            db[userId].dailyInteractCount = 0;
            db[userId].dailyVisitCount = 0;
            db[userId].lastDailyReset = today;
            writeDB(db);
        }

        return db[userId];
    },

    // 更新任意欄位
    update: (userId, newFields) => {
        const db = readDB();
        if (!db[userId]) territoryDB.get(userId);
        db[userId] = { ...db[userId], ...newFields };
        writeDB(db);
        return db[userId];
    },

    // 計算目前房間帶來的稅收與商店街加成百分比
    calcBonuses: (tData) => {
        const r = tData.rooms;
        const shopBonus = (r.outerGuest.length * 1) + (r.outerElegant.length * 3); // 最高 14%
        const taxBonus = (r.manorGuest.length * 1) + (r.manorElegant.length * 3) + (r.queenChamber.length > 0 ? 10 : 0); // 最高 24%
        return { shopBonus, taxBonus };
    }
};
