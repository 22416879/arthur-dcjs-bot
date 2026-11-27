// 🧪 測試模式開關：true = 無視每日冷卻 + 顯示一鍵滿級按鈕；false = 正式版規則; 補充（直接從資料庫手動改滿級的方法）：如果你平時想直接在 MongoDB Compass / Atlas 網頁後台把某張卡改成滿級，只要找到該卡片文件，將這兩個欄位修改為：• favorLevel: 5• favorExp: 0
export const FAVOR_TEST_MODE = true;

export const FAVORABILITY_LEVELS = {
  1: { name: '相識', reqCount: 3,  bondChance: 0.10 }, // 10% 機率觸發，累積 3 次升 LV.2
  2: { name: '相知', reqCount: 6,  bondChance: 0.20 }, // 20% 機率觸發，再 6 次升 LV.3
  3: { name: '相惜', reqCount: 12, bondChance: 0.30 }, // 30% 機率觸發，再 12 次升 LV.4
  4: { name: '相護', reqCount: 24, bondChance: 0.40 }, // 40% 機率觸發，再 24 次升 LV.5
  5: { name: '相助', reqCount: 0,  bondChance: 0.50 }  // 滿級 50% 機率觸發
};

export function getFavorabilityInfo(level = 1) {
  return FAVORABILITY_LEVELS[level] || FAVORABILITY_LEVELS[1];
}
