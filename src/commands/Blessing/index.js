import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder
} from 'discord.js';
import { createCanvas, loadImage } from 'canvas';
import { MongoClient } from 'mongodb';
import { Card } from '../../database/Card.js';
import { inventoryDB } from '../../database/inventoryDB.js';

// 連接 MongoDB 讀取五大加護圖鑑
const mongoUri = process.env.MONGO_URI;
const client = new MongoClient(mongoUri);
let cachedDb = null;

async function getCardBotDb() {
  if (!cachedDb) {
    await client.connect();
    cachedDb = client.db('card_bot_db');
  }
  return cachedDb;
}

// 🧙‍♂️ 五大加護分類設定（完全獨立）
const BLESSING_CATEGORIES = {
  background: { label: '背圖加護', emoji: '🖼️', collection: 'backgrounds' },
  frame: { label: '邊框加護', emoji: '💠', collection: 'frames' },
  effect: { label: '特效加護', emoji: '✨', collection: 'effects' },
  outside_frame: { label: '外框加護', emoji: '⚜️', collection: 'outside_frames' },
  wing: { label: '翅膀加護', emoji: '🕊️', collection: 'wings' }
};

import { registerFont } from 'canvas';
import path from 'path';
import fs from 'fs';

// 🔤 自動掃描專案內的 fonts 資料夾並註冊字型（讓預覽圖字體與 /查看卡牌 100% 一致）
const fontDirs = [
  path.resolve(process.cwd(), 'fonts'),
  path.resolve(process.cwd(), 'src/fonts'),
  path.resolve(process.cwd(), 'assets/fonts')
];
for (const dir of fontDirs) {
  if (fs.existsSync(dir)) {
    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file);
      if (file.toLowerCase().includes('mantou') || file.toLowerCase().includes('font2')) {
        registerFont(fullPath, { family: 'MantouSans-Regular' });
      } else if (file.endsWith('.ttf') || file.endsWith('.otf')) {
        registerFont(fullPath, { family: 'MyLevelFont' });
      }
    }
  }
}

const FONT_STYLE = '"Source Han Serif TW", serif';
const NUMBER_FONT_STYLE = '"MantouSans-Regular", "MantouSans", "饅頭黑體", sans-serif';

const RARITIES = [
  { code: 'C', colors: ['#2ecc71', '#27ae60'], borderColors: ['#a3e4d7', '#a9dfbf'], strokeColor: '#0e6251', glowColor: null, fontSize: 90 },
  { code: 'R', colors: ['#00a8ff', '#00d2d3'], borderColors: ['#5cd1ff', '#64f3f4'], strokeColor: '#ffffff', glowColor: null, fontSize: 90 },
  { code: 'SR', colors: ['#8e44ad', '#9b59b6'], borderColors: ['#d28eff', '#dfa8ff'], strokeColor: '#4b0082', glowColor: null, fontSize: 90 },
  { code: 'SSR', colors: ['#ff9f43', '#ee5253'], borderColors: ['#ffca85', '#ff9293'], strokeColor: '#ffea79', glowColor: '#ff9f43', fontSize: 90 },
  { code: 'SSS', colors: ['#f1c40f', '#f39c12'], borderColors: ['#ffe675', '#ffd254'], strokeColor: '#ff7f50', glowColor: '#f1c40f', fontSize: 90 },
  { code: 'UR', colors: ['#ff003c', '#ff4766'], borderColors: ['#ff6b8b', '#ff8a75'], strokeColor: '#6e0017', glowColor: '#ff003c', fontSize: 90 }
];
const rarityMap = { 1: 'C', 2: 'R', 3: 'SR', 4: 'SSR', 5: 'SSS', 6: 'UR', 'UR': 'UR' };

// 🖼️ 圖片記憶體快取
const imageCache = new Map();
async function getCachedImage(url) {
  if (!imageCache.has(url)) {
    if (imageCache.size > 60) {
      const firstKey = imageCache.keys().next().value;
      imageCache.delete(firstKey);
    }
    const img = await loadImage(url);
    imageCache.set(url, img);
  }
  return imageCache.get(url);
}
// 🎯 自動偵測邊框圖片的「實體內框視窗」並快取（解決不同邊框留白大小不一的問題）

  // 🎯 專為「開放式角飾外框」設計：自動裁切透明白邊，取得真正有圖案的實體範圍
// 🎯 升級版：整排像素密度偵測（自動忽略漂浮星塵/花瓣，精準鎖定邊框的實體主線）
// 🎯 精準邊框內緣偵測（避開角落花朵與外層白框，精準鎖定第一道實體金框內緣）
const frameMetricsCache = new Map();

async function getFrameWithMetrics(url) {
  const img = await getCachedImage(url);
  if (frameMetricsCache.has(url)) {
    return { img, metrics: frameMetricsCache.get(url) };
  }

  const tempCanvas = createCanvas(img.width, img.height);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.drawImage(img, 0, 0);
  const { data } = tempCtx.getImageData(0, 0, img.width, img.height);

  const w = img.width;
  const h = img.height;
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const ALPHA_THRESHOLD = 210;
  const DENSITY_RATIO = 0.50; // 提高單排實心比例至 50%，避開半透明白底，精準撞擊實體金框內緣

  const getAlpha = (x, y) => data[(y * w + x) * 4 + 3];

  // ✅ 只取正中央 20% 最乾淨的直線段（0.40 ~ 0.60），完全避開左上雙環與右下大玫瑰的干擾！
  const yStart = Math.floor(h * 0.40);
  const yEnd = Math.floor(h * 0.60);
  const ySamples = Math.floor((yEnd - yStart) / 2) + 1;

  const xStart = Math.floor(w * 0.40);
  const xEnd = Math.floor(w * 0.60);
  const xSamples = Math.floor((xEnd - xStart) / 2) + 1;

  let holeLeft = 0, holeRight = w, holeTop = 0, holeBottom = h;

  for (let x = cx; x >= 0; x--) {
    let solid = 0;
    for (let y = yStart; y <= yEnd; y += 2) if (getAlpha(x, y) >= ALPHA_THRESHOLD) solid++;
    if (solid / ySamples >= DENSITY_RATIO) { holeLeft = x; break; }
  }
  for (let x = cx; x < w; x++) {
    let solid = 0;
    for (let y = yStart; y <= yEnd; y += 2) if (getAlpha(x, y) >= ALPHA_THRESHOLD) solid++;
    if (solid / ySamples >= DENSITY_RATIO) { holeRight = x; break; }
  }
  for (let y = cy; y >= 0; y--) {
    let solid = 0;
    for (let x = xStart; x <= xEnd; x += 2) if (getAlpha(x, y) >= ALPHA_THRESHOLD) solid++;
    if (solid / xSamples >= DENSITY_RATIO) { holeTop = y; break; }
  }
  for (let y = cy; y < h; y++) {
    let solid = 0;
    for (let x = xStart; x <= xEnd; x += 2) if (getAlpha(x, y) >= ALPHA_THRESHOLD) solid++;
    if (solid / xSamples >= DENSITY_RATIO) { holeBottom = y; break; }
  }

  const holeW = holeRight - holeLeft;
  const holeH = holeBottom - holeTop;
  const metrics = (holeW > w * 0.2 && holeH > h * 0.2)
    ? { holeLeft, holeTop, holeW, holeH }
    : { holeLeft: 0, holeTop: 0, holeW: w, holeH: h };

  if (frameMetricsCache.size > 60) frameMetricsCache.delete(frameMetricsCache.keys().next().value);
  frameMetricsCache.set(url, metrics);
  return { img, metrics };
}

// 🎯 全自動外框分析器：自動偵測單角、對角或四角圖片，並裁切透明留白
// 🎯 專為 outside_frame 設計：偵測四個角落區域（避開中線重疊誤判）
// 🎯 專為 outside_frame 設計：偵測四個角落區域（避開中線重疊誤判）
// 🎯 專為「單角」與「對角」外框設計：只偵測四個最頂角 18% 區域（長尾巴絲帶絕不誤判）
// 🎯 精準外框分析器：先裁切透明白邊取得實體 box，再直接比對 box 內四角密度（方向 100% 朝外不翻反）
const outsideFrameCache = new Map();

async function analyzeOutsideFrame(url) {
  const img = await getCachedImage(url);
  if (outsideFrameCache.has(url)) {
    return { img, info: outsideFrameCache.get(url) };
  }

  const tempCanvas = createCanvas(img.width, img.height);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.drawImage(img, 0, 0);
  const { data } = tempCtx.getImageData(0, 0, img.width, img.height);

  const w = img.width;
  const h = img.height;
  let minX = w, minY = h, maxX = 0, maxY = 0;

  // 1. 先找出所有實體像素的精準包圍盒 box（完全忽略外圍透明留白）
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (data[(y * w + x) * 4 + 3] >= 35) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const box = (maxX > minX && maxY > minY)
    ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
    : { x: 0, y: 0, w, h };

  // 2. 直接在 box 內部的四個角落（各取 35% 區域）統計像素，精準找出 L 型轉折頂點！
  const subW = box.w * 0.35;
  const subH = box.h * 0.35;
  const qCount = { TL: 0, TR: 0, BL: 0, BR: 0 };

  for (let y = box.y; y <= box.y + box.h; y += 2) {
    for (let x = box.x; x <= box.x + box.w; x += 2) {
      if (data[(y * w + x) * 4 + 3] >= 35) {
        const inLeft = x <= box.x + subW;
        const inRight = x >= box.x + box.w - subW;
        const inTop = y <= box.y + subH;
        const inBottom = y >= box.y + box.h - subH;

        if (inTop && inLeft) qCount.TL++;
        else if (inTop && inRight) qCount.TR++;
        else if (inBottom && inLeft) qCount.BL++;
        else if (inBottom && inRight) qCount.BR++;
      }
    }
  }

  const entries = Object.entries(qCount).sort((a, b) => b[1] - a[1]);
  const nativeCorner = entries[0] ? entries[0][0] : 'TL';
  const maxVal = entries[0] ? entries[0][1] : 1;

  // 只有對角也超過最高角 50% 密度（如幻彩藍鑽）才算對角圖，其餘一律判定為單角圖
  const activeCorners = entries
    .filter((item) => item[1] > 0 && item[1] >= maxVal * 0.50)
    .map((item) => item[0]);

  const mode = activeCorners.length <= 1 ? 'single' : 'diagonal';

  const info = { box, mode, nativeCorner };
  if (outsideFrameCache.size > 60) {
    outsideFrameCache.delete(outsideFrameCache.keys().next().value);
  }
  outsideFrameCache.set(url, info);

  return { img, info };
}


// 🎨 修正版：100% 還原原版卡面座標、編號切割、字體與五大加護圖層
async function renderBlessingPreviewBuffer(targetCard, previewBlessings) {
  const displayName = targetCard.name || targetCard.characterName || '未知角色';
  const rawImage = targetCard.imagelink || targetCard.imageLink || targetCard.imageUrl;

  let rarityCode = String(targetCard.rarity || '1').trim();
  if (rarityMap[rarityCode]) rarityCode = rarityMap[rarityCode];
  const rarity = RARITIES.find((r) => r.code === rarityCode) || RARITIES[0];

  // ✅ 修正 1：先用 _ 或 / 切割再取最後一截數字（還原正確的 87123，不再變成 00003）
  let finalNum = '00000';
  const rawCardId = String(targetCard.cardid || targetCard.cardId || '');
  if (rawCardId.includes('_')) {
    const arr = rawCardId.split('_');
    finalNum = arr[arr.length - 1];
  } else if (rawCardId.includes('/')) {
    const arr = rawCardId.split('/');
    finalNum = arr[arr.length - 1];
  } else {
    finalNum = rawCardId.replace('#', '');
  }
  const numMatch = String(finalNum).match(/\d+/);
  const displayId = numMatch ? (String(numMatch[0]) === '100000' ? '100000' : String(numMatch[0]).padStart(5, '0')) : '00000';
  const currentNum = parseInt(displayId, 10);

  const bgConfig = previewBlessings.background || null;
  const wingConfig = previewBlessings.wing || null;
  const frameConfig = previewBlessings.frame || null;
  const outsideFrameConfig = previewBlessings.outside_frame || null;
  const effectConfig = previewBlessings.effect || null;

  const hasOuterLayer = Boolean(wingConfig || bgConfig || outsideFrameConfig);
  const padX = hasOuterLayer ? 290 : 0;
  const padY = hasOuterLayer ? 85 : 0;

  const canvasWidth = 380 + padX * 2;
  const canvasHeight = 600 + padY * 2;
  const canvas = createCanvas(canvasWidth, canvasHeight);
  const ctx = canvas.getContext('2d');

  const startX = padX;
  const startY = 20 + padY;
  const cardWidth = 380;
  const cardHeight = 560;
  const borderRadius = 16;
  const topPadding = 56;
  const imgHeight = 459;

  // 第 0 層：背圖（減輕暗角遮罩，保留原圖鮮豔度）
  if (bgConfig?.imageUrl) {
    const bgImg = await getCachedImage(bgConfig.imageUrl);
    const scale = Math.max(canvasWidth / bgImg.width, canvasHeight / bgImg.height);
    const drawW = bgImg.width * scale;
    const drawH = bgImg.height * scale;
    ctx.drawImage(bgImg, (canvasWidth - drawW) / 2, (canvasHeight - drawH) / 2, drawW, drawH);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }

  // 第 1 層：翅膀
  // 第 1 層：翅膀／側邊守護加護
  // 第 1 層：翅膀／側邊守護加護（自動裁切透明留白，確保蜘蛛人等單體圖完整露出不砍半！）
  if (wingConfig?.imageUrl) {
    const wingImg = await getCachedImage(wingConfig.imageUrl);
    const drawWingW = 310;
    const drawWingH = 680;
    const wingY = startY + (cardHeight - drawWingH) / 2;
    const overlap = 30;

    if (wingConfig.type === 'wing_split') {
      // 🪽 標記為 "wing_split" 的雙翼圖：從正中央切一半放兩邊
      const leftX = startX - drawWingW + overlap;
      const rightX = startX + cardWidth - overlap;
      const halfW = wingImg.width / 2;
      ctx.drawImage(wingImg, 0, 0, halfW, wingImg.height, leftX, wingY, drawWingW, drawWingH);
      ctx.drawImage(wingImg, halfW, 0, halfW, wingImg.height, rightX, wingY, drawWingW, drawWingH);
    } else {
      // ✨ 其他所有款式：先利用 analyzeOutsideFrame 取得裁切透明白邊後的實體範圍 box，再貼齊卡片兩側！
      const { info } = await analyzeOutsideFrame(wingConfig.imageUrl);
      const { box } = info;

      const scale = Math.min(drawWingW / box.w, drawWingH / box.h);
      const fitW = box.w * scale;
      const fitH = box.h * scale;
      const fitY = startY + (cardHeight - fitH) / 2;
      const sideOverlap = 15; // 微微靠進卡片邊緣 15px 即可，整隻人物完整露出！
      const fitLeftX = startX - fitW + sideOverlap;
      const fitRightX = startX + cardWidth - sideOverlap;

      // 右側完整繪製（僅畫實體 box 範圍）
      ctx.drawImage(wingImg, box.x, box.y, box.w, box.h, fitRightX, fitY, fitW, fitH);

      // 左側水平鏡像完整繪製
      ctx.save();
      ctx.translate(fitLeftX + fitW, fitY);
      ctx.scale(-1, 1);
      ctx.drawImage(wingImg, box.x, box.y, box.w, box.h, 0, 0, fitW, fitH);
      ctx.restore();
    }
  }


  // 第 2 層：卡片深色底板 ＋ 角色原圖
  ctx.fillStyle = '#1c1d21';
  ctx.beginPath();
  ctx.roundRect(startX, startY, cardWidth, cardHeight, borderRadius);
  ctx.fill();

  const charImg = await getCachedImage(rawImage);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(startX + 12, startY + topPadding, cardWidth - 24, imgHeight, 8);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(charImg, startX + 12, startY + topPadding, cardWidth - 24, imgHeight);
  ctx.restore();

  // ✅ 修正 2：還原完整的編號顏色與 87123 紅字金邊特效
  const numberText = `NO . ${displayId}`;
  ctx.save();
  ctx.font = `24px ${NUMBER_FONT_STYLE}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  ctx.restore();

  ctx.save();
  ctx.font = `24px ${NUMBER_FONT_STYLE}`;
  ctx.textAlign = 'left';
  if (currentNum < 10 || currentNum === 87123) {
    ctx.strokeStyle = '#f1c40f';
    ctx.lineWidth = 3;
    ctx.strokeText(numberText, startX + 24, startY + cardHeight - 18);
    ctx.fillStyle = '#ee5253';
    ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  } else if (currentNum > 0 && currentNum <= 100000 && currentNum % 11111 === 0) {
    ctx.fillStyle = '#ff9ff3';
    ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  } else if (currentNum < 100) {
    ctx.fillStyle = '#ee5253';
    ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  } else if (currentNum < 1000) {
    ctx.fillStyle = '#ff9f43';
    ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  } else if (currentNum < 10000) {
    ctx.fillStyle = '#f1c40f';
    ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
  }
  ctx.restore();

  // 預設稀有度框線
  ctx.save();
  if (rarityCode === 'UR') {
    ctx.shadowColor = '#ff003c';
    ctx.shadowBlur = 22;
  } else if (rarity.glowColor) {
    ctx.shadowColor = rarity.glowColor;
    ctx.shadowBlur = 22;
  }
  const borderGradient = ctx.createLinearGradient(startX, startY, startX + cardWidth, startY + cardHeight);
  borderGradient.addColorStop(0, rarity.borderColors[0]);
  borderGradient.addColorStop(1, rarity.borderColors[1]);
  ctx.strokeStyle = borderGradient;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(startX + 5, startY + 5, cardWidth - 10, cardHeight - 10, borderRadius - 2);
  ctx.stroke();
  ctx.restore();

  // ✅ 修正 3：獨立隔離角色名稱的畫布狀態（避免 textBaseline = 'middle' 污染後面的 SSS）
  ctx.save();
  ctx.font = "28px 'MyLevelFont', serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = (rarityCode === 'UR') ? '#6e0017' : (rarity.strokeColor || '#ffffff');
  ctx.lineWidth = 1.5;
  ctx.strokeText(displayName.substring(0, 16), startX + cardWidth / 2, startY + 28);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(displayName.substring(0, 16), startX + cardWidth / 2, startY + 28);
  ctx.restore();

  // 稀有度等級文字（恢復獨立狀態，對齊右下角）
  ctx.save();
  if (rarityCode === 'UR') {
    ctx.shadowColor = '#ff003c';
    ctx.shadowBlur = 15;
  } else if (rarity.glowColor) {
    ctx.shadowColor = rarity.glowColor;
    ctx.shadowBlur = 15;
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 8;
  }
  const textGradient = ctx.createLinearGradient(startX, startY + 400, startX, startY + 540);
  textGradient.addColorStop(0, rarity.colors[0]);
  textGradient.addColorStop(1, rarity.colors[1]);
  ctx.font = `italic bold ${rarity.fontSize || 90}px ${FONT_STYLE}`;
  ctx.textAlign = 'right';
  ctx.strokeStyle = (rarityCode === 'UR') ? '#d4af37' : (rarity.strokeColor || '#ffffff');
  ctx.lineWidth = 2.5;
  ctx.strokeText(rarity.code, startX + cardWidth - 35, startY + cardHeight - 25);
  ctx.fillStyle = textGradient;
  ctx.fillText(rarity.code, startX + cardWidth - 35, startY + cardHeight - 25);
  ctx.restore();

  // 第 3 層：邊框加護
  // 第 3 層：邊框加護（套用你原本調好的聖光結界精準座標！）
   // 第 3 層：邊框加護（全自動偵測內框並貼合卡片！）
  if (frameConfig?.imageUrl) {
    const { img: frameImg, metrics } = await getFrameWithMetrics(frameConfig.imageUrl);
    const bleed = -6; // 讓邊框稍微壓住卡片金邊 6px，視覺無縫貼合（想更往外擴可調成負數如 -4）
    const targetW = cardWidth + bleed * 2;
    const targetH = cardHeight + bleed * 2;

    const scaleX = targetW / metrics.holeW;
    const scaleY = targetH / metrics.holeH;

    const drawX = (startX - bleed) - metrics.holeLeft * scaleX;
    const drawY = (startY - bleed) - metrics.holeTop * scaleY;
    const drawW = frameImg.width * scaleX;
    const drawH = frameImg.height * scaleY;

    ctx.drawImage(frameImg, drawX, drawY, drawW, drawH);
  }

  // 第 4 層：外框加護（同樣支援全自動偵測對齊，且可比邊框再往外擴一圈）
   // 第 4 層：外框加護（無論單角、對角或四角原圖，全部自動鏡像補齊成四角都有！）
  if (outsideFrameConfig?.imageUrl) {
    const { img: outImg, info } = await analyzeOutsideFrame(outsideFrameConfig.imageUrl);
    const { box, mode, nativeCorner } = info;
    const bleed = 22; // 外框往卡片外側延伸的距離（數字越大越往外擴）

    if (mode === 'single') {
      // 🌸 情況 1：單角原圖（如左下薔薇流光）-> 自動翻轉複製到四個角落
      const maxCornerSize = 180; // 單個角飾的最大邊長（覺得太大或太小可微調此數字）
      const scale = Math.min(maxCornerSize / box.w, maxCornerSize / box.h);
      const drawW = box.w * scale;
      const drawH = box.h * scale;

      const cardLeft = startX - bleed;
      const cardRight = startX + cardWidth + bleed;
      const cardTop = startY - bleed;
      const cardBottom = startY + cardHeight + bleed;

      const nativeX = nativeCorner.includes('L') ? 'left' : 'right';
      const nativeY = nativeCorner.includes('T') ? 'top' : 'bottom';

      const targets = [
        { tx: 'left', ty: 'top' },
        { tx: 'right', ty: 'top' },
        { tx: 'left', ty: 'bottom' },
        { tx: 'right', ty: 'bottom' }
      ];

      for (const { tx, ty } of targets) {
        const flipX = nativeX !== tx;
        const flipY = nativeY !== ty;
        const dx = tx === 'left' ? cardLeft : cardRight - drawW;
        const dy = ty === 'top' ? cardTop : cardBottom - drawH;

        ctx.save();
        ctx.translate(dx + (flipX ? drawW : 0), dy + (flipY ? drawH : 0));
        ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
        ctx.drawImage(outImg, box.x, box.y, box.w, box.h, 0, 0, drawW, drawH);
        ctx.restore();
      }
    } else if (mode === 'diagonal') {
      // ✨ 情況 2：對角原圖（如左下＋右上幻彩藍鑽）-> 原圖＋水平鏡像，補滿四個角
      const targetX = startX - bleed;
      const targetY = startY - bleed;
      const targetW = cardWidth + bleed * 2;
      const targetH = cardHeight + bleed * 2;

      ctx.drawImage(outImg, box.x, box.y, box.w, box.h, targetX, targetY, targetW, targetH);

      ctx.save();
      ctx.translate(targetX + targetW, targetY);
      ctx.scale(-1, 1);
      ctx.drawImage(outImg, box.x, box.y, box.w, box.h, 0, 0, targetW, targetH);
      ctx.restore();
        } else {
      // ⚜️ 情況 3：全卡型外框（如薔薇流光）-> 獨立外擴 48px 包覆卡片，不干擾邊框偵測
      const fullBleed = -6;
      const targetX = startX - fullBleed;
      const targetY = startY - fullBleed;
      const targetW = cardWidth + fullBleed * 2;
      const targetH = cardHeight + fullBleed * 2;
      ctx.drawImage(outImg, box.x, box.y, box.w, box.h, targetX, targetY, targetW, targetH);
    }

  }

  // 第 5 層：特效加護（最頂層光影粒子）
  if (effectConfig?.imageUrl) {
    const effectImg = await getCachedImage(effectConfig.imageUrl);
    ctx.drawImage(effectImg, startX, startY, cardWidth, cardHeight);
  }


  return canvas.toBuffer('image/png');
}
export const command = new SlashCommandBuilder()
  .setName('加護')
  .setDescription('查看加護，並為你的角色卡牌進行穿戴或拆卸加護');

export const action = async (interaction) => {
  await interaction.deferReply();

  const db = await getCardBotDb();
  const userId = interaction.user.id;
  const memberName = interaction.member ? interaction.member.displayName : interaction.user.username;

  // 讀取玩家已擁有的加護代碼清單（同時合併本機 JSON 與 MongoDB）
  const getOwnedCodes = async () => {
    const inv = inventoryDB.get(userId);
    const userDoc = await db.collection('users').findOne({ userId });
    const set = new Set([...(inv.ownedBlessings || []), ...(userDoc?.ownedBlessings || [])]);
    return Array.from(set);
  };

  let ownedCodes = await getOwnedCodes();
  let currentCategoryKey = null;
  let currentItems = [];
  let currentPage = 0;
  let selectedItem = null;
  let activeCard = null; // 記憶玩家輸入過的卡片，支援連續換裝免重複輸入！
  const ITEMS_PER_PAGE = 10;

  const categorySelect = new StringSelectMenuBuilder()
    .setCustomId('bless_select_category')
    .setPlaceholder('請選擇要查看的加護種類（五大分類獨立）...')
    .addOptions(
      Object.entries(BLESSING_CATEGORIES).map(([key, info]) => ({
        label: info.label,
        description: `瀏覽所有${info.label}圖鑑並進行穿戴或拆卸`,
        value: key,
        emoji: info.emoji
      }))
    );

  const row1 = new ActionRowBuilder().addComponents(categorySelect);

  const buildHomeEmbed = () => {
    return new EmbedBuilder()
      .setColor('#9B59B6')
      .setTitle('✨ 秘法刻印與圖鑑')
      .setDescription(
        `領主 **${memberName}**，你可以先在下方選擇加護種類瀏覽所有款式，\n` +
        `挑中已解鎖的加護後，再輸入卡牌代碼進行**實裝預覽**。\n\n` +
        `> 📦 **已解鎖加護總數：** \`${ownedCodes.length}\` 款\n` +
        `> 🃏 **當前鎖定操作卡牌：** ${activeCard ? `**${activeCard.name}** \`[${activeCard.code}]\`` : '`尚未指定（套用時輸入一次即可連續換裝）`'}`
      )
      .setFooter({ text: '加護為永久非消耗品，可隨時自由拆卸或更換至其他卡牌' })
      .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1796194991/%E5%8A%A0%E8%AD%B7.jpg');
  };

  // 📄 產生「一頁 10 個加護清單」的畫面
  const buildListPayload = (catKey, items, page) => {
    const catInfo = BLESSING_CATEGORIES[catKey];
    const totalPages = Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE));
    const safePage = Math.min(Math.max(0, page), totalPages - 1);
    const startIdx = safePage * ITEMS_PER_PAGE;
    const pageItems = items.slice(startIdx, startIdx + ITEMS_PER_PAGE);

    const listText = pageItems.map((item, idx) => {
      const isOwned = ownedCodes.includes(item.code);
      const isEquippedOnActive = activeCard?.blessings?.[catKey]?.code === item.code;
      const tag = isEquippedOnActive ? '🌟 `目前穿戴中`' : (isOwned ? '✅ `已擁有`' : '🔒 `未解鎖`');
      return `**${startIdx + idx + 1}.** ${item.name} \`[${item.code}]\` — ${tag}`;
    }).join('\n');

    const equippedNow = activeCard?.blessings?.[catKey];
    const listEmbed = new EmbedBuilder()
      .setColor('#3498DB')
      .setTitle(`${catInfo.emoji} ${catInfo.label}圖鑑（第 ${safePage + 1} / ${totalPages} 頁）`)
      .setDescription(
        `**當前操作卡牌：** ${activeCard ? `**${activeCard.name}** \`[${activeCard.code}]\`（目前${catInfo.label}：${equippedNow ? `\`${equippedNow.name}\`` : '`無`'}）` : '`尚未輸入卡牌（點選款式後可輸入）`'}\n\n` +
        `${listText}`
      )
      .setFooter({ text: '從下方選單點選任一款式可查看大圖與實裝操作' });

    const itemSelect = new StringSelectMenuBuilder()
      .setCustomId('bless_select_item')
      .setPlaceholder(`挑選第 ${safePage + 1} 頁的${catInfo.label}...`)
      .addOptions(
        pageItems.map((item) => {
          const isOwned = ownedCodes.includes(item.code);
          return {
            label: `${item.name} [${item.code}]`,
            description: isOwned ? '已擁有 — 點擊查看並實裝到卡片' : '尚未解鎖 — 點擊預覽單品圖鑑',
            value: item.code,
            emoji: isOwned ? '✅' : '🔒'
          };
        })
      );

    const row2 = new ActionRowBuilder().addComponents(itemSelect);

    const navButtons = [
      new ButtonBuilder().setCustomId('bless_prev').setLabel('◀ 上一頁').setStyle(ButtonStyle.Secondary).setDisabled(safePage === 0),
      new ButtonBuilder().setCustomId('bless_info').setLabel(`${safePage + 1} / ${totalPages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId('bless_next').setLabel('下一頁 ▶').setStyle(ButtonStyle.Secondary).setDisabled(safePage >= totalPages - 1)
    ];

    // 若已綁定卡片且該槽位有裝加護，額外顯示「一鍵拆卸」按鈕
    if (activeCard && equippedNow) {
      navButtons.push(
        new ButtonBuilder()
          .setCustomId('bless_unequip_preview')
          .setLabel(`❌ 卸除「${equippedNow.name}」`)
          .setStyle(ButtonStyle.Danger)
      );
    }

    const row3 = new ActionRowBuilder().addComponents(navButtons);
    return { embeds: [listEmbed], components: [row1, row2, row3], files: [], safePage };
  };

  const response = await interaction.editReply({
    embeds: [buildHomeEmbed()],
    components: [row1]
  });

  const collector = response.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    time: 240000
  });
  // 🔍 透過代碼尋找玩家擁有的卡片
  const findPlayerCard = async (inputCode) => {
    const clean = inputCode.trim();
    return await Card.findOne({
      ownerId: userId,
      $or: [
        { code: { $regex: new RegExp(`^${clean}$`, 'i') } },
        { cardId: clean }
      ]
    });
  };

  // 🖼️ 產生「實裝／拆卸預覽圖 + 確定保存按鈕」的共用函式
  const sendCardPreview = async (i, targetCard, catKey, blessingItemOrNull) => {
    const catInfo = BLESSING_CATEGORIES[catKey];
    const currentBlessings = targetCard.blessings || {};
    const previewBlessings = {
      ...currentBlessings,
      [catKey]: blessingItemOrNull
    };

    const buffer = await renderBlessingPreviewBuffer(targetCard, previewBlessings);
    const fileName = `preview_${targetCard.code}_${Date.now()}.png`;
    const attachment = new AttachmentBuilder(buffer, { name: fileName });

    const actionText = blessingItemOrNull
      ? `將為 **${targetCard.name}** \`[${targetCard.code}]\` 實裝 **【${blessingItemOrNull.name}】**`
      : `將卸除 **${targetCard.name}** \`[${targetCard.code}]\` 的 **【${catInfo.label}】**`;

    const previewEmbed = new EmbedBuilder()
      .setColor(blessingItemOrNull ? '#2ECC71' : '#E67E22')
      .setTitle(`🔮 加護實裝預覽 — ${catInfo.label}`)
      .setDescription(
        `${actionText}\n` +
        `> 確認效果滿意後，請點擊下方 **「確定套用並保存」**（加護為非消耗品，隨時可再拆卸或更換）。`
      )
      .setImage(`attachment://${fileName}`);

    const confirmBtn = new ButtonBuilder()
      .setCustomId(blessingItemOrNull ? 'bless_confirm_apply' : 'bless_confirm_unequip')
      .setLabel('確定套用並保存')
      .setStyle(ButtonStyle.Success);

    const cancelBtn = new ButtonBuilder()
      .setCustomId('bless_back_list')
      .setLabel('↩ 取消并返回圖鑑')
      .setStyle(ButtonStyle.Secondary);

        const rowAction = new ActionRowBuilder().addComponents(confirmBtn, cancelBtn);
    await interaction.editReply({ content: null, embeds: [previewEmbed], files: [attachment], components: [row1, rowAction] });

  };

  collector.on('collect', async (i) => {
    ownedCodes = await getOwnedCodes();

    // 1️⃣ 選擇加護分類
    if (i.customId === 'bless_select_category') {
      currentCategoryKey = i.values[0];
      currentPage = 0;
      selectedItem = null;

      const catInfo = BLESSING_CATEGORIES[currentCategoryKey];
      currentItems = await db.collection(catInfo.collection).find({}).toArray();

      if (currentItems.length === 0) {
        return i.update({ content: `⚠️ 目前尚未收錄任何【${catInfo.label}】素材！`, embeds: [], files: [], components: [row1] });
      }

      const payload = buildListPayload(currentCategoryKey, currentItems, currentPage);
      currentPage = payload.safePage;
      await i.update({ content: null, embeds: payload.embeds, files: [], components: payload.components });
    }

    // 2️⃣ 上下頁切換
    else if (i.customId === 'bless_prev' || i.customId === 'bless_next') {
      if (!currentCategoryKey) return;
      if (i.customId === 'bless_prev') currentPage--;
      if (i.customId === 'bless_next') currentPage++;

      const payload = buildListPayload(currentCategoryKey, currentItems, currentPage);
      currentPage = payload.safePage;
      await i.update({ content: null, embeds: payload.embeds, files: [], components: payload.components });
    }

    // 3️⃣ 點選某一款加護查看詳情
    else if (i.customId === 'bless_select_item') {
      const code = i.values[0];
      selectedItem = currentItems.find((item) => item.code === code);
      if (!selectedItem) return;

      const catInfo = BLESSING_CATEGORIES[currentCategoryKey];
      const isOwned = ownedCodes.includes(selectedItem.code);

      const itemEmbed = new EmbedBuilder()
        .setColor(isOwned ? '#F1C40F' : '#95A5A6')
        .setTitle(`${catInfo.emoji} ${catInfo.label}：${selectedItem.name}`)
        .setDescription(
          `> **加護代碼：** \`${selectedItem.code}\`\n` +
          `> **持有狀態：** ${isOwned ? '✅ **已擁有（可無限次穿戴／拆卸）**' : '🔒 **尚未解鎖**（卡梅洛發布公告暨亞瑟王口諭:非要事不可打擾舊城區的老房子！）'}`
        )
        .setImage(selectedItem.imageUrl);

      const buttons = [];
      if (isOwned) {
        if (activeCard) {
          // 已記住上次輸入的卡片：一鍵直接實裝預覽，也提供更換卡片按鈕！
          buttons.push(
            new ButtonBuilder()
              .setCustomId('bless_preview_current_card')
              .setLabel(`🔮 實裝至「${activeCard.name}」預覽`)
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId('bless_open_card_modal')
              .setLabel('🔄 更換其他卡片')
              .setStyle(ButtonStyle.Primary)
          );
        } else {
          buttons.push(
            new ButtonBuilder()
              .setCustomId('bless_open_card_modal')
              .setLabel('🃏 輸入卡片代碼進行實裝預覽')
              .setStyle(ButtonStyle.Success)
          );
        }
      }

      buttons.push(
        new ButtonBuilder().setCustomId('bless_back_list').setLabel('↩ 返回圖鑑清單').setStyle(ButtonStyle.Secondary)
      );

      const row2 = new ActionRowBuilder().addComponents(buttons);
      await i.update({ content: null, embeds: [itemEmbed], files: [], components: [row1, row2] });
    }

    // 4️⃣ 彈出輸入框讓玩家填寫卡片代碼
    else if (i.customId === 'bless_open_card_modal') {
      if (!selectedItem || !currentCategoryKey) return;

      const modal = new ModalBuilder()
        .setCustomId(`bless_modal_${Date.now()}`)
        .setTitle('輸入要實裝加護的卡牌代碼');

      const codeInput = new TextInputBuilder()
        .setCustomId('target_card_code')
        .setLabel('請輸入你的卡牌 6 位數短代碼（例如 xvstg9）')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('請輸入卡牌代碼...')
        .setRequired(true);

      modal.addComponents(new ActionRowBuilder().addComponents(codeInput));
      await i.showModal(modal);

      try {
        const submitted = await i.awaitModalSubmit({
          time: 60000,
          filter: (m) => m.user.id === userId && m.customId === modal.data.custom_id
        });

        await submitted.deferUpdate();
        const inputCode = submitted.fields.getTextInputValue('target_card_code');
        const foundCard = await findPlayerCard(inputCode);

        if (!foundCard) {
          return submitted.followUp({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡牌，或該卡牌不屬於你！`, ephemeral: true });
        }

        // 記住這張卡，後續切換其他種類加護免重複輸入！
        activeCard = foundCard;
        await sendCardPreview(submitted, activeCard, currentCategoryKey, selectedItem);
            } catch (err) {
        if (err.code !== 'InteractionCollectorError') {
          console.error('❌ 卡片預覽執行失敗:', err);
        }
      }
}

    // 5️⃣ 連續換裝：直接用已記住的卡片產生預覽
    else if (i.customId === 'bless_preview_current_card') {
      if (!activeCard || !selectedItem || !currentCategoryKey) return;
      await i.deferUpdate();
      activeCard = await findPlayerCard(activeCard.code); // 確保讀取最新槽位狀態
      await sendCardPreview(i, activeCard, currentCategoryKey, selectedItem);
    }

    // 6️⃣ 預覽「卸除」當前分類加護
    else if (i.customId === 'bless_unequip_preview') {
      if (!activeCard || !currentCategoryKey) return;
      await i.deferUpdate();
      activeCard = await findPlayerCard(activeCard.code);
      await sendCardPreview(i, activeCard, currentCategoryKey, null);
    }

    // 7️⃣ 確定套用並保存（或確定卸除）
    else if (i.customId === 'bless_confirm_apply' || i.customId === 'bless_confirm_unequip') {
      if (!activeCard || !currentCategoryKey) return;
      await i.deferUpdate();

      const isUnequip = i.customId === 'bless_confirm_unequip';
      const newValue = isUnequip ? null : {
        code: selectedItem.code,
        name: selectedItem.name,
        imageUrl: selectedItem.imageUrl,
        type: selectedItem.type || null
      };

      await Card.updateOne(
        { _id: activeCard._id },
        { $set: { [`blessings.${currentCategoryKey}`]: newValue } }
      );

      // 同步更新記憶體中的 activeCard，方便玩家直接切去下一類加護繼續連裝！
      activeCard = await findPlayerCard(activeCard.code);
      const catInfo = BLESSING_CATEGORIES[currentCategoryKey];

      const doneEmbed = new EmbedBuilder()
        .setColor('#2ECC71')
        .setTitle(isUnequip ? '🔓 加護已卸除！' : '✨ 加護刻印完成！')
        .setDescription(
          isUnequip
            ? `已將 **${activeCard.name}** \`[${activeCard.code}]\` 的 **【${catInfo.label}】** 卸除（加護仍保留在你的圖鑑中）。\n\n` +
              `👉 **連續換裝提示：** 系統已記住這張卡牌！你可以直接從上方選單切換其他加護種類繼續穿戴，無需重新輸入卡牌代碼。`
            : `已成功將 **【${selectedItem.name}】** 實裝至 **${activeCard.name}** \`[${activeCard.code}]\`！\n\n` +
              `👉 **連續換裝提示：** 系統已記住這張卡牌！你可以直接從上方選單切換其他加護種類（背圖、邊框、特效、外框、翅膀）繼續穿戴，無需重新輸入卡牌代碼。`
        );

      await i.editReply({ content: null, embeds: [doneEmbed], files: [], components: [row1] });
    }

    // 8️⃣ 返回圖鑑清單
    else if (i.customId === 'bless_back_list') {
      if (!currentCategoryKey) return;
      const payload = buildListPayload(currentCategoryKey, currentItems, currentPage);
      await i.update({ content: null, embeds: payload.embeds, files: [], components: payload.components });
    }
  });

  collector.on('end', () => {
    interaction.editReply({ components: [] }).catch(() => {});
  });
};
