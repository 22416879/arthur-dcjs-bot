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

async function syncBackgroundsCloudinaryToMongo() {
  try {
    // 連線到 MongoDB
    await client.connect();
    console.log("成功連線至 MongoDB！");

    const database = client.db('card_bot_db');
    const backgroundsCollection = database.collection('backgrounds'); // 🔥 指向背景專屬的資料庫集合

    console.log("正在從 Cloudinary 撈取 BACKGROUNDS 資料夾的圖片清單...");

    // 3. 使用 Cloudinary Search API 鎖定 BACKGROUNDS 資料夾
    // 注意：若執行時顯示 0 張圖片，請將下方 folder:BACKGROUNDS 改為 asset_folder:BACKGROUNDS
    const cloudinaryResult = await cloudinary.search
      .expression('folder:BACKGROUNDS AND resource_type:image') // 🔥 鎖定你的 BACKGROUNDS 雲端資料夾路徑
      .with_field('context')
      .with_field('metadata')
      .sort_by('public_id', 'desc')
      .max_results(500)
      .execute();

    const images = cloudinaryResult.resources;
    console.log(`成功從 Cloudinary 的 BACKGROUNDS 資料夾找到 ${images.length} 張圖片。`);

    if (images.length === 0) {
      console.log("該資料夾內沒有找到任何圖片，結束執行。（若確認有圖，請嘗試將 expression 改為 asset_folder:BACKGROUNDS）");
      return;
    }

    // 4. 將 Cloudinary 的資料轉換為 MongoDB 格式
    const backgroundDocuments = images.map(img => {
      const displayName = img.display_name || img.context?.custom?.caption || img.context?.caption || img.filename;

      return {
        name: displayName,
        type: 'background', // 標記類型為背景，方便機器人區分
        imageUrl: img.secure_url,
        cloudinaryPublicId: img.public_id,
        series: img.context?.custom?.series || img.context?.series || '專屬背景',
        rarity: img.context?.custom?.rarity || img.context?.rarity || 'SSR',
        syncedAt: new Date()
      };
    });

    console.log("正在為背景進行智慧比對，並指派 6 位數唯一的專屬短代碼...");

    let insertedCount = 0;
    let updatedCount = 0;
    let codeAssignedCount = 0;

    // 5. 智慧遍歷並處理代碼
    for (const bg of backgroundDocuments) {
      // 先去 backgrounds 集合翻看這個背景以前同步過沒
      const existingBg = await backgroundsCollection.findOne({ cloudinaryPublicId: bg.cloudinaryPublicId });

      let finalCode = existingBg?.code;

      // 如果是新背景，或者舊背景身上沒有 code，在記憶體幫它算一組唯一的隨機序號
      if (!finalCode) {
        let uniqueCode = generateShortCode();
        // 防撞安全機制：確保算出來的這組 6 位數在目前的 backgrounds 中沒有被別的背景撞過
        let isDup = await backgroundsCollection.findOne({ code: uniqueCode });
        while (isDup) {
          uniqueCode = generateShortCode();
          isDup = await backgroundsCollection.findOne({ code: uniqueCode });
        }
        finalCode = uniqueCode;
        codeAssignedCount++;
      }

      // 執行智慧更新與覆蓋到 backgrounds 集合
      const result = await backgroundsCollection.updateOne(
        { cloudinaryPublicId: bg.cloudinaryPublicId },
        {
          $set: {
            name: bg.name,
            type: bg.type,
            imageUrl: bg.imageUrl,
            series: bg.series,
            rarity: bg.rarity,
            code: finalCode
          },
          $setOnInsert: {
            syncedAt: bg.syncedAt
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

    console.log(`\n🎉 背景庫同步暨序號指派大功告成！`);
    console.log(`✨ 成功幫 ${codeAssignedCount} 個背景生成並綁定了全新的 6 位數獨立短代碼！`);
    console.log(`📦 背景資料庫維護統計：新增 ${insertedCount} 個背景，覆蓋更新 ${updatedCount} 個背景。`);

  } catch (error) {
    console.error("同步背景過程中發生錯誤:", error);
  } finally {
    await client.close();
  }
}

syncBackgroundsCloudinaryToMongo();
