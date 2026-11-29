const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, StringSelectMenuBuilder, ComponentType } = require('discord.js');
const { createCanvas, loadImage } = require('canvas');
const { parseGIF, decompressFrames } = require('gifuct-js');
const GIFEncoder = require('gif-encoder-2');
const { Card } = require('../../database/Card.js');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

// ✨ 裝飾特效庫（未來商店上架新特效直接往這裡加）
const DECORATIONS = {
    sparkle: 'https://res.cloudinary.com/npx1vymm/image/upload/v1795968884/%E6%98%9F%E5%A1%B5.gif'
};

// 🧪 單卡測試開關：填入想測試的 6 位數短代碼（測試完畢改為 '' 空字串即可）
const TEST_CARD_CODE = 'ernvbf';

const FONT_STYLE = '"Source Han Serif TW", serif'; 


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

    const displayName = targetCard.name || targetCard.characterName || "未知角色";
    const rawImage = targetCard.imagelink || targetCard.imageLink || targetCard.imageUrl;
    
    let rarityCode = String(targetCard.rarity || '1').trim();
    if (rarityMap[rarityCode]) {
        rarityCode = rarityMap[rarityCode]; 
    }
    const rarity = RARITIES.find(r => r.code === rarityCode) || RARITIES.at(0);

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

    const canvas = createCanvas(380, 600); 
    const ctx = canvas.getContext('2d');
    const startX = 0;
    const startY = 20; 
    const cardWidth = 380;
    const cardHeight = 560;
    const borderRadius = 16;
    const topPadding = 56;
    const imgHeight = 459; 
    const NUMBER_FONT_STYLE = '"MantouSans-Regular", "MantouSans", "饅頭黑體", sans-serif';

    const numberText = `NO . ${displayId}`;

    ctx.clearRect(0, 0, 380, 600);

    ctx.fillStyle = '#1c1d21';
    ctx.beginPath();
    ctx.roundRect(startX, startY, cardWidth, cardHeight, borderRadius);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(startX + 12, startY + topPadding, cardWidth - 24, imgHeight, 8); 
    ctx.closePath();
    ctx.clip();
    const charImage = await loadImage(rawImage);
    ctx.drawImage(charImage, startX + 12, startY + topPadding, cardWidth - 24, imgHeight);
    ctx.restore();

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

    ctx.save();
    if (rarityCode === 'UR') {
        ctx.shadowColor = '#ff003c';
        ctx.shadowBlur = 22;
    } else if (rarity.glowColor) {
        ctx.shadowColor = rarity.glowColor;
        ctx.shadowBlur = 22;
    }
    const borderGradient = ctx.createLinearGradient(startX, startY, startX + cardWidth, startY + cardHeight);
    borderGradient.addColorStop(0, rarity.borderColors.at(0));
borderGradient.addColorStop(1, rarity.borderColors.at(1));
    ctx.strokeStyle = borderGradient;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(startX + 5, startY + 5, cardWidth - 10, cardHeight - 10, borderRadius - 2);
    ctx.stroke();
    ctx.restore();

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
    textGradient.addColorStop(0, rarity.colors.at(0));
textGradient.addColorStop(1, rarity.colors.at(1));
    
    const activeRarity = Array.isArray(rarity) ? rarity[0] : rarity;
    const finalFontSize = (activeRarity && activeRarity.fontSize) ? activeRarity.fontSize : 90;
    ctx.font = `italic bold ${finalFontSize}px ${FONT_STYLE}`;

    ctx.textAlign = 'right';
    ctx.strokeStyle = (rarityCode === 'UR') ? '#d4af37' : (rarity.strokeColor || '#ffffff');
    ctx.lineWidth = 2.5;
    
    ctx.strokeText(rarity.code, startX + cardWidth - 35, startY + cardHeight - 25);
    ctx.fillStyle = textGradient;
    ctx.fillText(rarity.code, startX + cardWidth - 35, startY + cardHeight - 25);
    ctx.restore();

    // 🔍 判斷這張卡是否符合「測試短代碼」或「已裝備裝飾」
    const cardCode = String(targetCard.code || targetCard.shortCode || '').trim().toLowerCase();
    const activeDecoKey = (TEST_CARD_CODE && cardCode === TEST_CARD_CODE.trim().toLowerCase())
        ? 'sparkle'
        : targetCard.decoration;
    const decoUrl = DECORATIONS[activeDecoKey];

    let attachment;
    let imageAttachmentName = 'view_card.png';

        if (decoUrl && decoUrl.startsWith('http')) {
        try {
            // 1. 將畫好的靜態卡片轉為底圖
            const staticCardImg = await loadImage(canvas.toBuffer('image/png'));

            // 2. 下載並解析雲端透明 GIF
            const gifRes = await fetch(decoUrl);
            const gifBuffer = await gifRes.arrayBuffer();
            const gif = parseGIF(gifBuffer);
            const frames = decompressFrames(gif, true);

            // 3. 初始化 GIF 編碼器 (380x600)
            const encoder = new GIFEncoder(380, 600);
            encoder.start();
            encoder.setRepeat(0);   // 無限循環
            encoder.setDelay(100);  // 100ms = 10 FPS
            encoder.setQuality(10); // 調高畫質減少色塊（預設 10，依然很省資源）

            // 準備兩個臨時畫布：frameCanvas 負責保留連續畫面，patchCanvas 負責繪製局部變動
            const frameCanvas = createCanvas(cardWidth, cardHeight);
            const frameCtx = frameCanvas.getContext('2d');
            const patchCanvas = createCanvas(cardWidth, cardHeight);
            const patchCtx = patchCanvas.getContext('2d');

            for (const frame of frames) {
                // A. 把當前幀的局部變動像素放入 patchCanvas
                patchCanvas.width = frame.dims.width;
                patchCanvas.height = frame.dims.height;
                const imgData = patchCtx.createImageData(frame.dims.width, frame.dims.height);
                imgData.data.set(frame.patch);
                patchCtx.putImageData(imgData, 0, 0);

                // B. 疊加到累積畫布上（保留上一幀未變動的光點，徹底消除馬賽克閃爍）
                frameCtx.drawImage(patchCanvas, frame.dims.left, frame.dims.top);

                // C. 回到主畫布畫靜態卡片
                ctx.clearRect(0, 0, 380, 600);
                ctx.drawImage(staticCardImg, 0, 0);

                // D. 加上圓角遮罩 + 濾色模式（消除光斑邊緣的灰黑雜點，讓光效變柔和）
                ctx.save();
                ctx.beginPath();
                ctx.roundRect(startX, startY, cardWidth, cardHeight, borderRadius);
                ctx.clip();
                ctx.globalCompositeOperation = 'screen'; 
                ctx.drawImage(frameCanvas, startX, startY);
                ctx.restore();

                encoder.addFrame(ctx);

                // E. 依照 GIF 幀處置規範，只有標記為 2 時才清除該區域
                if (frame.disposalType === 2) {
                    frameCtx.clearRect(frame.dims.left, frame.dims.top, frame.dims.width, frame.dims.height);
                }
            }

            encoder.finish();
            const gifOutBuffer = encoder.out.getData();
            imageAttachmentName = 'view_card.gif';
            attachment = new AttachmentBuilder(gifOutBuffer, { name: imageAttachmentName });
        } catch (err) {
            console.error('動態裝飾合成失敗，自動降級為靜態圖:', err);
            attachment = new AttachmentBuilder(canvas.toBuffer('image/png'), { name: imageAttachmentName });
        }
    }

    } else {
        // 一般未裝備裝飾的卡片，維持超省資源的靜態 PNG 輸出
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
        .setDescription("查看自己收藏的卡牌（還原為獲得時的卡面樣子）")
        .addStringOption(option => 
            option.setName("id")
                .setDescription("請輸入卡牌 5 位數編號（如 89569）或 6 位數背包短代碼（如 wi9ewi）")
                .setRequired(false)
        ),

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
                    await interaction.reply('⏳ 正在從畫布調用您的實體卡片樣式...');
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
