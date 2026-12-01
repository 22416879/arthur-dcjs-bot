const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, StringSelectMenuBuilder, ComponentType } = require('discord.js');
const { createCanvas, loadImage } = require('canvas');
const { parseGIF, decompressFrames } = require('gifuct-js');
const GIFEncoder = require('gif-encoder-2');
const { Card } = require('../../database/Card.js');

// 🖼️ 圖片記憶體快取（限制最多 60 張，避免長期運行佔用過多記憶體）
const imageCache = new Map();
async function getCachedImage(url) {
    if (!imageCache.has(url)) {
        if (imageCache.size >= 60) {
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
// 🎯 全自動外框分析器：自動偵測單角、對角或四角圖片，並裁切透明留白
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


async function renderAndSendCard(interaction, targetCard, options = {}) {
    const { isMock = false, isFromSelect = false } = options;

    const displayName = targetCard.name || targetCard.characterName || '未知角色';
    const rawImage = targetCard.imagelink || targetCard.imageLink || targetCard.imageUrl;

    let rarityCode = String(targetCard.rarity || '1').trim();
    if (rarityMap[rarityCode]) {
        rarityCode = rarityMap[rarityCode];
    }
    const rarity = RARITIES.find(r => r.code === rarityCode) || RARITIES[0];

    // 解析 5 位數卡牌編號
    let finalNum = '00000';
    const rawCardId = targetCard.cardid || targetCard.cardId || '';
    if (String(rawCardId).includes('_')) {
        const arr = String(rawCardId).split('_');
        finalNum = arr[arr.length - 1];
    } else if (String(rawCardId).includes('/')) {
        const arr = String(rawCardId).split('/');
        finalNum = arr[arr.length - 1];
    } else {
        finalNum = String(rawCardId).replace('#', '');
    }
    const numMatch = String(finalNum).match(/\d+/);
    const displayId = numMatch ? (String(numMatch[0]) === '100000' ? '100000' : String(numMatch[0]).padStart(5, '0')) : '00000';
    const currentNum = parseInt(displayId, 10);

    if (!rawImage || rawImage.includes('undefined')) {
        const errMsg = `⚠️ 卡牌 **${displayName}** 的原圖網址不存在或已損毀。`;
        if (isFromSelect || isMock) {
            return await interaction.followUp({ content: errMsg, ephemeral: true });
        }
        return await interaction.editReply({ content: errMsg });
    }

    // ✨ 讀取卡片身上裝備的五大加護
    const blessings = targetCard.blessings || {};
    const bgConfig = blessings.background || null;
    const wingConfig = blessings.wing || null;
    const frameConfig = blessings.frame || null;
    const outsideFrameConfig = blessings.outside_frame || null;
    const effectConfig = blessings.effect || null;

    // 動態計算畫布留白：有翅膀、背圖或外框時左右留出展示空間；否則維持 380x600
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
    const numberText = `NO . ${displayId}`;

    // 🎨 單幀完整卡面繪製函式（靜態卡與動態 GIF 共用）
    async function renderFullCardFrame(charSource) {
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);

        // ==========================================
        // 🌌 第 0 層：背圖加護（填滿整張畫布）
        // ==========================================
        if (bgConfig?.imageUrl) {
            const bgImg = await getCachedImage(bgConfig.imageUrl);
            const scale = Math.max(canvasWidth / bgImg.width, canvasHeight / bgImg.height);
            const drawW = bgImg.width * scale;
            const drawH = bgImg.height * scale;
            ctx.drawImage(bgImg, (canvasWidth - drawW) / 2, (canvasHeight - drawH) / 2, drawW, drawH);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
            ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        }

        // ==========================================
        // 🪽 第 1 層：翅膀加護（卡片背後左右雙翼）
        // ==========================================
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


        // ==========================================
        // 🃏 第 2 層：卡片深色底板 ＋ 角色原圖 ＋ 文字框線
        // ==========================================
        ctx.fillStyle = '#1c1d21';
        ctx.beginPath();
        ctx.roundRect(startX, startY, cardWidth, cardHeight, borderRadius);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(startX + 12, startY + topPadding, cardWidth - 24, imgHeight, 8);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(charSource, startX + 12, startY + topPadding, cardWidth - 24, imgHeight);
        ctx.restore();

        // 編號文字
        ctx.save();
        ctx.font = `24px ${NUMBER_FONT_STYLE}`;
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);

        if (currentNum < 10 || currentNum === 87123) {
            ctx.strokeStyle = '#f1c40f';
            ctx.lineWidth = 3;
            ctx.strokeText(numberText, startX + 24, startY + cardHeight - 18);
            ctx.fillStyle = '#ee5253';
        } else if (currentNum > 0 && currentNum <= 100000 && currentNum % 11111 === 0) {
            ctx.fillStyle = '#ff9ff3';
        } else if (currentNum < 100) {
            ctx.fillStyle = '#ee5253';
        } else if (currentNum < 1000) {
            ctx.fillStyle = '#ff9f43';
        } else if (currentNum < 10000) {
            ctx.fillStyle = '#f1c40f';
        } else {
            ctx.fillStyle = '#ffffff';
        }
        ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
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

        // 角色名稱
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

        // 稀有度等級文字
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

        // ==========================================
        // 💠 第 3 層：邊框加護（貼合卡面邊緣）
        // ==========================================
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
    }  else {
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
  }}

    let attachment;
    let imageAttachmentName = 'view_card.png';
    const isAnimatedChar = String(rawImage).toLowerCase().includes('.gif');

    // 🎬 動態角色 GIF 合成
    if (isAnimatedChar) {
        try {
            const charRes = await fetch(rawImage);
            const charBuffer = await charRes.arrayBuffer();
            const gif = parseGIF(charBuffer);
            const frames = decompressFrames(gif, true);

            const encoder = new GIFEncoder(canvasWidth, canvasHeight);
            encoder.start();
            encoder.setRepeat(0);
            encoder.setQuality(10);

            const gifW = gif.lsd.width;
            const gifH = gif.lsd.height;
            const frameCanvas = createCanvas(gifW, gifH);
            const frameCtx = frameCanvas.getContext('2d');
            const patchCanvas = createCanvas(gifW, gifH);
            const patchCtx = patchCanvas.getContext('2d');

            const step = frames.length > 45 ? 2 : 1;

            for (let i = 0; i < frames.length; i += step) {
                const frame = frames[i];
                const delayMs = Math.max((frame.delay || 50) * step, 40);
                encoder.setDelay(delayMs);

                if (frame.disposalType === 2) {
                    frameCtx.clearRect(0, 0, gifW, gifH);
                }

                patchCanvas.width = frame.dims.width;
                patchCanvas.height = frame.dims.height;
                const imgData = patchCtx.createImageData(frame.dims.width, frame.dims.height);
                imgData.data.set(frame.patch);
                patchCtx.putImageData(imgData, 0, 0);

                frameCtx.drawImage(patchCanvas, frame.dims.left, frame.dims.top);
                await renderFullCardFrame(frameCanvas);
                encoder.addFrame(ctx);
            }

            encoder.finish();
            const finalGifBuffer = encoder.out.getData();
            imageAttachmentName = `card_${displayId}.gif`;
            attachment = new AttachmentBuilder(finalGifBuffer, { name: imageAttachmentName });
        } catch (err) {
            console.error('❌ 動態角色 GIF 渲染失敗，降級為靜態圖：', err);
            const fallbackImg = await getCachedImage(rawImage);
            await renderFullCardFrame(fallbackImg);
            attachment = new AttachmentBuilder(canvas.toBuffer('image/png'), { name: imageAttachmentName });
        }
    } else {
        // 🖼️ 一般靜態角色卡
        const charImage = await getCachedImage(rawImage);
        await renderFullCardFrame(charImage);
        attachment = new AttachmentBuilder(canvas.toBuffer('image/png'), { name: imageAttachmentName });
    }

    const cardEmbed = new EmbedBuilder()
        .setImage(`attachment://${imageAttachmentName}`)
        .setColor(rarityCode === 'UR' ? '#ff003c' : '#2b2d31');

    if (isFromSelect) {
        return await interaction.followUp({ content: `<@${interaction.user.id}> 展示了收藏卡牌：`, embeds: [cardEmbed], files: [attachment] });
    } else if (isMock) {
        return await interaction.followUp({ embeds: [cardEmbed], files: [attachment] });
    } else {
        return await interaction.editReply({ content: ' ', embeds: [cardEmbed], files: [attachment] });
    }
}

module.exports = {
    command: new SlashCommandBuilder()
        .setName("查看卡牌")
        .setDescription("查看自己收藏的卡牌（含穿戴的加護外觀）")
        .addStringOption(option =>
            option.setName("id")
                .setDescription("請輸入卡牌 5 位數編號（如 89569）或 6 位數背包短代碼（如 wi9ewi）")
                .setRequired(false)
        ),
    // ⬇️ 這裡緊接著保留你原本的 action: async (interaction) => { ... } 即可！


    async action(interaction) {
        let cardIdInput = null;

        if (interaction.options && typeof interaction.options.getString === 'function') {
            cardIdInput = interaction.options.getString('id');
        } else if (interaction.id) {
            const cleanId = interaction.id.replace('#', '').trim();
            if (cleanId.length < 10) {
                cardIdInput = interaction.id;
            }
        }

        const userId = interaction.user ? interaction.user.id : (interaction.author ? interaction.author.id : null);
        if (!userId) return console.error('無法辨識使用者 ID');

        try {
            if (!Card) return await interaction.reply({ content: '❌ 系統錯誤：無法載入卡牌資料庫模型。' });

            const userCards = await Card.find({
                $or: [
                    { ownerId: userId }, { ownerid: userId }, { ownerId: String(userId) }, { ownerid: String(userId) }
                ]
            }).sort({ createdAt: -1 }).lean();

            if (!userCards || userCards.length === 0) {
                return await interaction.reply('😢 你目前還沒有收藏任何卡片喔！快去掉卡吧！');
            }

            let matchedCards = [];

       if (cardIdInput) {
    const searchKey = cardIdInput.replace('#', '').trim().toLowerCase();

    // 🎯 第一順位：直接比對玩家背包卡片本身的「專屬短代碼」（例如 ub8ncp、lznju2q）
    matchedCards = userCards.filter(uc => {
        const cardCode = String(uc.code || uc.shortCode || uc.shortId || uc.serial || uc.uniqueCode || '').trim().toLowerCase();
        return cardCode !== '' && cardCode === searchKey;
    });

    // 🎯 第二順位：如果玩家卡片本身沒存短代碼，才去全域卡池比對
    if (matchedCards.length === 0) {
        const testDb = mongoose.connection.db;
        const cardsCollection = testDb.collection('cards');
        let matchedGlobalCard = await cardsCollection.findOne({ code: searchKey });

        if (!matchedGlobalCard) {
            const urCollection = testDb.collection('ur_cards');
            matchedGlobalCard = await urCollection.findOne({ code: searchKey });
        }

        if (matchedGlobalCard) {
            matchedCards = userCards.filter(uc => {
                const rawId = String(uc.cardid || uc.cardId || '');
                const ucImg = uc.imagelink || uc.imageLink || uc.imageUrl || '';
                const globalImg = matchedGlobalCard.imagelink || matchedGlobalCard.imageLink || matchedGlobalCard.imageUrl || '';
                const pubId = matchedGlobalCard.cloudinaryPublicId;

                const matchPubId = pubId ? rawId.includes(String(pubId)) : false;
                const matchImg = (ucImg && globalImg) ? (ucImg === globalImg) : false;

                return matchPubId || matchImg;
            });
        }
    }

    // 🎯 第三順位：如果短代碼都沒對中，改走 5-6 位數純卡號查詢（如 82747、00958）
    if (matchedCards.length === 0) {
        let pureNumber = searchKey.padStart(5, '0');
        matchedCards = userCards.filter(uc => {
            let finalNum = '00000';
            const rawId = uc.cardid || uc.cardId || '';
            if (String(rawId).includes('_')) {
                const arr = String(rawId).split('_');
                finalNum = arr[arr.length - 1]; 
            } else if (String(rawId).includes('/')) {
                const arr = String(rawId).split('/');
                finalNum = arr[arr.length - 1];
            } else {
                finalNum = String(rawId).replace('#', '');
            }
            const numMatch = String(finalNum).match(/\d+/);
            const formattedNum = numMatch ? (String(numMatch) === '100000' ? '100000' : String(numMatch).padStart(5, '0')) : '00000';
            return formattedNum === pureNumber;
        });
    }

    if (matchedCards.length === 0) {
        return await interaction.reply(`❌ 在您的收藏中找不到編號或短代碼為 **${cardIdInput}** 的卡牌！`);
    }
            } else {
                const latestCard = userCards.find(c => c.imagelink || c.imageLink || c.imageUrl) || userCards.at(0);
                matchedCards = [latestCard];
            }

            const isMock = interaction.followUp && !interaction.applicationId;

            if (matchedCards.length === 1) {
                if (isMock) {
                    await interaction.reply('⏳...');
                } else {
                    await interaction.deferReply();
                }
                return await renderAndSendCard(interaction, matchedCards.at(0), { isMock, isFromSelect: false });
            }

            const sliceCards = matchedCards.slice(0, 25);
            const options = sliceCards.map((card, index) => {
                const name = card.name || card.characterName || "未知角色";
                let rCode = String(card.rarity || '1').trim();
                if (rarityMap[rCode]) rCode = rarityMap[rCode];

                let dateStr = '未知時間';
                if (card.createdAt) {
                    const d = new Date(card.createdAt);
                    dateStr = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                }

                return {
                    label: `[${rCode}] ${name}`.substring(0, 100),
                    description: `獲得時間：${dateStr} (符合結果 #${index + 1})`.substring(0, 100),
                    value: String(index)
                };
            });

            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId(`select_duplicate_card_${userId}`)
                .setPlaceholder(`找到 ${matchedCards.length} 張相關卡片，請選擇要查看哪一張...`)
                .addOptions(options);

            const row = new ActionRowBuilder().addComponents(selectMenu);

            const replyPayload = {
                content: `🔍 搜尋 **${cardIdInput}** 共找到 **${matchedCards.length}** 張卡片，請從下方選單選擇要展示的卡片：`,
                components: [row]
            };
            if (!isMock) {
                replyPayload.ephemeral = true;
            }

            const replyMsg = await interaction.reply(replyPayload);

            const collector = replyMsg.createMessageComponentCollector({
                componentType: ComponentType.StringSelect,
                time: 60000
            });

            collector.on('collect', async (selectInteraction) => {
                if (selectInteraction.user.id !== userId) {
                    return await selectInteraction.reply({ content: '❌ 這不是你的選單喔！', ephemeral: true });
                }

                const selectedIndex = parseInt(selectInteraction.values.at(0), 10);
                const chosenCard = sliceCards[selectedIndex];

                await selectInteraction.update({
                    content: `⏳ 正在為您生成 **${chosenCard.name || chosenCard.characterName}** 的實體卡片...`,
                    components: []
                });

                await renderAndSendCard(selectInteraction, chosenCard, { isMock: false, isFromSelect: true });
                collector.stop();
            });

            collector.on('end', async (collected, reason) => {
                if (reason === 'time' && collected.size === 0) {
                    if (!isMock) {
                        await interaction.editReply({
                            content: '⌛ 選擇已逾時，請重新輸入 `/view` 指令。',
                            components: []
                        }).catch(() => {});
                    } else if (replyMsg && replyMsg.edit) {
                        await replyMsg.edit({
                            content: '⌛ 選擇已逾時，請重新輸入指令。',
                            components: []
                        }).catch(() => {});
                    }
                }
            });

        } catch (error) {
            console.error('❌ View 渲染 Canvas 實體卡失敗：', error);
            const errMsg = `❌ 執行時發生錯誤：${error.message}`;
            if (interaction.replied || interaction.deferred) {
                return await interaction.followUp(errMsg);
            } else {
                return await interaction.reply(errMsg);
            }
        }
    }
};
