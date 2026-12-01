import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { v2 as cloudinary } from 'cloudinary';

// 1. 設定 Cloudinary 配置
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || '你的_CLOUD_NAME',
  api_key: process.env.CLOUDINARY_API_KEY || '你的_API_KEY',
  api_secret: process.env.CLOUDINARY_API_SECRET || '你的_API_SECRET'
});

// 2. 設定 MongoDB 連線
const mongoUri = process.env.MONGO_URI || "你的_MONGODB_ATLAS_連線字串";
const client = new MongoClient(mongoUri);

// 🎯 建立 6 位數隨機短代碼產生器（排除容易混淆的 l, 1, o, 0）
function generateShortCode() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

async function syncEffectCloudinaryToMongo() {
  try {
    // 連線到 MongoDB
    await client.connect();
    console.log("成功連線至 MongoDB！");

    const database = client.db('card_bot_db');
    const effectsCollection = database.collection('effects'); // 🔥 指向特效專屬的資料庫集合

    console.log("正在從 Cloudinary 撈取 effect 資料夾的圖片清單...");

    // 3. 使用 Cloudinary Search API 鎖定 effect 資料夾
    // 注意：若執行時顯示 0 張圖片，請將下方 folder:effect 改為 asset_folder:effect
    const cloudinaryResult = await cloudinary.search
      .expression('folder:effect AND resource_type:image') // 🔥 鎖定你的 effect 雲端資料夾路徑
      .with_field('context')
      .with_field('metadata')
      .sort_by('public_id', 'desc')
      .max_results(500)
      .execute();

    const images = cloudinaryResult.resources;
    console.log(`成功從 Cloudinary 的 effect 資料夾找到 ${images.length} 張圖片。`);

    if (images.length === 0) {
      console.log("該資料夾內沒有找到任何圖片，結束執行。（若確認有圖，請嘗試將 expression 改為 asset_folder:effect）");
      return;
    }

    // 4. 將 Cloudinary 的資料轉換為 MongoDB 格式
    const effectDocuments = images.map(img => {
      // 優先讀取 display_name（如截圖中的「琉璃水滴」、「夏夜螢火」等）
      const displayName = img.display_name || img.context?.custom?.caption || img.context?.caption || img.filename;

      return {
        name: displayName,
        type: 'effect', // 標記類型為特效，方便機器人區分
        imageUrl: img.secure_url,
        cloudinaryPublicId: img.public_id,
        series: img.context?.custom?.series || img.context?.series || '專屬特效',
        rarity: img.context?.custom?.rarity || img.context?.rarity || 'SSR',
        syncedAt: new Date()
      };
    });

    console.log("正在為特效進行智慧比對，並指派 6 位數唯一的專屬短代碼...");

    let insertedCount = 0;
    let updatedCount = 0;
    let codeAssignedCount = 0;

    // 5. 智慧遍歷並處理代碼
    for (const effect of effectDocuments) {
      // 先去 effects 集合翻看這個特效以前同步過沒
      const existingEffect = await effectsCollection.findOne({ cloudinaryPublicId: effect.cloudinaryPublicId });

      let finalCode = existingEffect?.code;

      // 如果是新特效，或者舊特效身上沒有 code，在記憶體幫它算一組唯一的隨機序號
      if (!finalCode) {
        let uniqueCode = generateShortCode();
        // 防撞安全機制：確保算出來的這組 6 位數在目前的 effects 中沒有被別的特效撞過
        let isDup = await effectsCollection.findOne({ code: uniqueCode });
        while (isDup) {
          uniqueCode = generateShortCode();
          isDup = await effectsCollection.findOne({ code: uniqueCode });
        }
        finalCode = uniqueCode;
        codeAssignedCount++;
      }

      // 執行智慧更新與覆蓋到 effects 集合
      const result = await effectsCollection.updateOne(
        { cloudinaryPublicId: effect.cloudinaryPublicId },
        {
          $set: {
            name: effect.name,
            type: effect.type,
            imageUrl: effect.imageUrl,
            series: effect.series,
            rarity: effect.rarity,
            code: finalCode
          },
          $setOnInsert: {
            syncedAt: effect.syncedAt
          }
        },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        insertedCount++;
      } else if (result.modifiedCount > 0) {
        updatedCount++;
      }
    }

    console.log(`\n🎉 特效庫同步暨序號指派大功告成！`);
    console.log(`✨ 成功幫 ${codeAssignedCount} 個特效生成並綁定了全新的 6 位數獨立短代碼！`);
    console.log(`📦 特效資料庫維護統計：新增 ${insertedCount} 個特效，覆蓋更新 ${updatedCount} 個特效。`);

  } catch (error) {
    console.error("同步特效過程中發生錯誤:", error);
  } finally {
    await client.close();
  }
}

syncEffectCloudinaryToMongo();
