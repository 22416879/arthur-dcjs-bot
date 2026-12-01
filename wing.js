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

async function syncWingCloudinaryToMongo() {
  try {
    // 連線到 MongoDB
    await client.connect();
    console.log("成功連線至 MongoDB！");

    const database = client.db('card_bot_db');
    const wingsCollection = database.collection('wings'); // 🔥 指向翅膀專屬的資料庫集合

    console.log("正在從 Cloudinary 撈取 wing 資料夾的圖片清單...");

    // 3. 使用 Cloudinary Search API 鎖定 wing 資料夾
    const cloudinaryResult = await cloudinary.search
      .expression('folder:wing AND resource_type:image') // 🔥 鎖定你的 wing 雲端資料夾路徑
      .with_field('context')
      .with_field('metadata')
      .sort_by('public_id', 'desc')
      .max_results(500)
      .execute();

    const images = cloudinaryResult.resources;
    console.log(`成功從 Cloudinary 的 wing 資料夾找到 ${images.length} 張圖片。`);

    if (images.length === 0) {
      console.log("該資料夾內沒有找到任何圖片，結束執行。（若確認有圖，請嘗試將 expression 改為 asset_folder:wing）");
      return;
    }

    // 4. 將 Cloudinary 的資料轉換為 MongoDB 格式
    const wingDocuments = images.map(img => {
      const displayName = img.display_name || img.context?.custom?.caption || img.context?.caption || img.filename;

      return {
        name: displayName,
        type: 'wing', // 新圖片預設為鏡像複製類型（若需對半切，請手動在資料庫改為 wing_split）
        imageUrl: img.secure_url,
        cloudinaryPublicId: img.public_id,
        series: img.context?.custom?.series || img.context?.series || '專屬翅膀',
        rarity: img.context?.custom?.rarity || img.context?.rarity || 'SSR',
        syncedAt: new Date()
      };
    });

    console.log("正在為翅膀進行智慧比對，並指派 6 位數唯一的專屬短代碼...");

    let insertedCount = 0;
    let updatedCount = 0;
    let codeAssignedCount = 0;

    // 5. 智慧遍歷並處理代碼
    for (const wing of wingDocuments) {
      // 先去 wings 集合翻看這個翅膀以前同步過沒
      const existingWing = await wingsCollection.findOne({ cloudinaryPublicId: wing.cloudinaryPublicId });

      let finalCode = existingWing?.code;

      // 如果是新翅膀，或者舊翅膀身上沒有 code，在記憶體幫它算一組唯一的隨機序號
      if (!finalCode) {
        let uniqueCode = generateShortCode();
        // 防撞安全機制：確保算出來的這組 6 位數在目前的 wings 中沒有被別的翅膀撞過
        let isDup = await wingsCollection.findOne({ code: uniqueCode });
        while (isDup) {
          uniqueCode = generateShortCode();
          isDup = await wingsCollection.findOne({ code: uniqueCode });
        }
        finalCode = uniqueCode;
        codeAssignedCount++;
      }

      // 執行智慧更新與覆蓋到 wings 集合
      const result = await wingsCollection.updateOne(
        { cloudinaryPublicId: wing.cloudinaryPublicId },
        {
          $set: {
            name: wing.name,
            imageUrl: wing.imageUrl,
            series: wing.series,
            rarity: wing.rarity,
            code: finalCode
          },
          $setOnInsert: {
            type: wing.type, // ✅ 僅在新增圖片時寫入預設 'wing'，保護已修改的 'wing_split' 不被覆蓋
            syncedAt: wing.syncedAt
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

    console.log(`\n🎉 翅膀庫同步暨序號指派大功告成！`);
    console.log(`✨ 成功幫 ${codeAssignedCount} 個翅膀生成並綁定了全新的 6 位數獨立短代碼！`);
    console.log(`📦 翅膀資料庫維護統計：新增 ${insertedCount} 個翅膀，覆蓋更新 ${updatedCount} 個翅膀。`);

  } catch (error) {
    console.error("同步翅膀過程中發生錯誤:", error);
  } finally {
    await client.close();
  }
}

syncWingCloudinaryToMongo();
