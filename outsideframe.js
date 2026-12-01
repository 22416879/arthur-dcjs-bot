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

async function syncOutsideFrameCloudinaryToMongo() {
  try {
    // 連線到 MongoDB
    await client.connect();
    console.log("成功連線至 MongoDB！");

    const database = client.db('card_bot_db');
    const outsideFramesCollection = database.collection('outside_frames'); // 🔥 指向外框專屬的資料庫集合

    console.log("正在從 Cloudinary 撈取 outside frame 資料夾的圖片清單...");

    // 3. 使用 Cloudinary Search API 鎖定 outside frame 資料夾
    // ⚠️ 注意：資料夾名稱有空白鍵，必須用雙引號包起來
    // 若執行時顯示 0 張圖片，請將下方 folder:"outside frame" 改為 asset_folder:"outside frame"
    const cloudinaryResult = await cloudinary.search
      .expression('folder:"outside frame" AND resource_type:image') // 🔥 鎖定你的 outside frame 雲端資料夾路徑
      .with_field('context')
      .with_field('metadata')
      .sort_by('public_id', 'desc')
      .max_results(500)
      .execute();

    const images = cloudinaryResult.resources;
    console.log(`成功從 Cloudinary 的 outside frame 資料夾找到 ${images.length} 張圖片。`);

    if (images.length === 0) {
      console.log('該資料夾內沒有找到任何圖片，結束執行。（若確認有圖，請嘗試將 expression 改為 asset_folder:"outside frame"）');
      return;
    }

    // 4. 將 Cloudinary 的資料轉換為 MongoDB 格式
    const outsideFrameDocuments = images.map(img => {
      const displayName = img.display_name || img.context?.custom?.caption || img.context?.caption || img.filename;

      return {
        name: displayName,
        type: 'outside_frame', // 標記類型為外框，方便機器人區分
        imageUrl: img.secure_url,
        cloudinaryPublicId: img.public_id,
        series: img.context?.custom?.series || img.context?.series || '專屬外框',
        rarity: img.context?.custom?.rarity || img.context?.rarity || 'SSR',
        syncedAt: new Date()
      };
    });

    console.log("正在為外框進行智慧比對，並指派 6 位數唯一的專屬短代碼...");

    let insertedCount = 0;
    let updatedCount = 0;
    let codeAssignedCount = 0;

    // 5. 智慧遍歷並處理代碼
    for (const item of outsideFrameDocuments) {
      // 先去 outside_frames 集合翻看這個外框以前同步過沒
      const existingItem = await outsideFramesCollection.findOne({ cloudinaryPublicId: item.cloudinaryPublicId });

      let finalCode = existingItem?.code;

      // 如果是新外框，或者舊外框身上沒有 code，在記憶體幫它算一組唯一的隨機序號
      if (!finalCode) {
        let uniqueCode = generateShortCode();
        // 防撞安全機制：確保算出來的這組 6 位數在目前的 outside_frames 中沒有被別的外框撞過
        let isDup = await outsideFramesCollection.findOne({ code: uniqueCode });
        while (isDup) {
          uniqueCode = generateShortCode();
          isDup = await outsideFramesCollection.findOne({ code: uniqueCode });
        }
        finalCode = uniqueCode;
        codeAssignedCount++;
      }

      // 執行智慧更新與覆蓋到 outside_frames 集合
      const result = await outsideFramesCollection.updateOne(
        { cloudinaryPublicId: item.cloudinaryPublicId },
        {
          $set: {
            name: item.name,
            type: item.type,
            imageUrl: item.imageUrl,
            series: item.series,
            rarity: item.rarity,
            code: finalCode
          },
          $setOnInsert: {
            syncedAt: item.syncedAt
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

    console.log(`\n🎉 外框庫同步暨序號指派大功告成！`);
    console.log(`✨ 成功幫 ${codeAssignedCount} 個外框生成並綁定了全新的 6 位數獨立短代碼！`);
    console.log(`📦 外框資料庫維護統計：新增 ${insertedCount} 個外框，覆蓋更新 ${updatedCount} 個外框。`);

  } catch (error) {
    console.error("同步外框過程中發生錯誤:", error);
  } finally {
    await client.close();
  }
}

syncOutsideFrameCloudinaryToMongo();
