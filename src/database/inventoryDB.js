import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.resolve(__dirname, 'userInventory.json');

// ⚠️ 請確認 MongoDB 的 users 資料表中，存放 Discord ID 的欄位名稱（通常是 'userId' 或 'id'）
const ID_FIELD = 'userId'; 

// 直接綁定你原本的 'users' 資料表（第三個參數 'users' 強制指定正確的 Collection 名稱）
const inventorySchema = new mongoose.Schema({}, { strict: false, minimize: false });
const InventoryModel = mongoose.models.User || mongoose.model('User', inventorySchema, 'users');

let memoryCache = {};
try {
    if (fs.existsSync(dbPath)) {
        const raw = fs.readFileSync(dbPath, 'utf-8');
        if (raw.trim()) {
            memoryCache = JSON.parse(raw);
        }
    }
} catch (error) {
    console.error('預載本地背包資料失敗:', error);
}
async function initSyncFromMongo() {
    try {
        const allDocs = await InventoryModel.find({}).lean();
        const cloudMap = {};
        for (const doc of allDocs) {
            const uid = doc[ID_FIELD] || doc.userId || doc.id;
            if (!uid) continue;
            const { _id, __v, ...rest } = doc;
            cloudMap[uid] = rest;
        }

        const allUserIds = new Set([...Object.keys(memoryCache), ...Object.keys(cloudMap)]);
        let uploadCount = 0;

        for (const uid of allUserIds) {
            const localUser = memoryCache[uid] || {};
            const cloudUser = cloudMap[uid] || {};

            const localTime = localUser.lastUpdated || 0;
            const cloudTime = cloudUser.lastUpdated || 0;

            let mergedUser;
            if (localTime > cloudTime && Object.keys(localUser).length > 0) {
                // 若本地有更新的操作，以本地為主但保留雲端獨有的欄位（如雲端的 5 筆背景）
                mergedUser = { ...cloudUser, ...localUser };
                // 特別保護：如果雲端的背景數量比本地多，優先保留雲端較完整的背景清單
                if (cloudUser.blessings?.background?.length > (localUser.blessings?.background?.length || 0)) {
                    mergedUser.blessings = cloudUser.blessings;
                }
                await InventoryModel.findOneAndUpdate(
                    { [ID_FIELD]: uid },
                    { $set: mergedUser },
                    { upsert: true }
                );
                uploadCount++;
            } else {
                // 雲端資料較新或尚未比對過 -> 以雲端 users 資料為準，保留本地獨有欄位
                mergedUser = { ...localUser, ...cloudUser };
            }

            memoryCache[uid] = mergedUser;
        }

        if (Object.keys(memoryCache).length > 0) {
            fs.writeFileSync(dbPath, JSON.stringify(memoryCache, null, 4));
        }

        console.log(`✅ 已從 MongoDB [users] 同步完成！共 ${Object.keys(memoryCache).length} 筆玩家資料`);
    } catch (error) {
        console.error('❌ 從 MongoDB [users] 同步失敗:', error);
    }
}

if (mongoose.connection.readyState === 1) {
    initSyncFromMongo();
} else {
    mongoose.connection.once('connected', initSyncFromMongo);
}

function syncUserToCloud(userId, userData) {
    try {
        fs.writeFileSync(dbPath, JSON.stringify(memoryCache, null, 4));
    } catch (err) {
        console.error('寫入本地背包備份失敗:', err);
    }

    if (mongoose.connection.readyState === 1) {
        const { _id, __v, ...safeData } = userData;
        InventoryModel.findOneAndUpdate(
            { [ID_FIELD]: userId },
            { $set: { ...safeData, [ID_FIELD]: userId } },
            { upsert: true }
        ).catch(err => console.error(`背景同步玩家 (${userId}) 至 MongoDB [users] 失敗:`, err));
    }
}
export const inventoryDB = {
    get: (userId) => {
        if (!memoryCache[userId]) {
            memoryCache[userId] = {
                'c_ticket': 0,
                'r_ticket': 0,
                'sr_ticket': 0,
                'ssr_ticket': 0,
                'sss_ticket': 0,
                'lastUpdated': Date.now()
            };
            syncUserToCloud(userId, memoryCache[userId]);
        }
        return memoryCache[userId];
    },

    addTicket: (userId, ticketType, amount) => {
        if (!memoryCache[userId]) {
            inventoryDB.get(userId);
        }

        memoryCache[userId][ticketType] = (memoryCache[userId][ticketType] || 0) + amount;
        if (memoryCache[userId][ticketType] < 0) memoryCache[userId][ticketType] = 0;
        memoryCache[userId].lastUpdated = Date.now();

        syncUserToCloud(userId, memoryCache[userId]);
        return memoryCache[userId];
    },

    update: (userId, newFields) => {
        if (!memoryCache[userId]) {
            inventoryDB.get(userId);
        }

        memoryCache[userId] = { 
            ...memoryCache[userId], 
            ...newFields,
            lastUpdated: Date.now() 
        };
        syncUserToCloud(userId, memoryCache[userId]);
        return memoryCache[userId];
    }
};
