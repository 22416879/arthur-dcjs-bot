const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, StringSelectMenuBuilder, ComponentType } = require('discord.js');
const { createCanvas, loadImage } = require('canvas');
const mongoose = require('mongoose');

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

async function renderDexCard(interaction, targetCard, options = {}) {
    const { isMock = false, isFromSelect = false } = options;

    const displayName = targetCard.characterName || targetCard.name || "未知角色";
    const seriesName = targetCard.series || "未知作品";
    const rawImage = targetCard.imageUrl || targetCard.imagelink || targetCard.imageLink;

    // 判斷稀有度（若為 ur_cards 集合或無稀有度欄位，給予預設值）
    let rawRarity = targetCard.rarity || (targetCard._isUR ? 'UR' : '1');
    let rarityCode = String(rawRarity).trim().toUpperCase();
    if (rarityMap[rarityCode]) {
        rarityCode = rarityMap[rarityCode];
    }
    const rarity = RARITIES.find(r => r.code === rarityCode) || RARITIES.at(0);

    // 處理左下角編號或短代碼顯示（圖鑑原卡若無 5 位數卡號，改顯示 CODE）
    let bottomLeftText = '';
    let currentNum = 99999;
    const rawCardId = targetCard.cardId || targetCard.cardid || '';

    if (rawCardId) {
        let finalNum = '00000';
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
        currentNum = parseInt(displayId, 10);
        bottomLeftText = `NO . ${displayId}`;
    } else if (targetCard.code) {
        bottomLeftText = `CODE . ${String(targetCard.code).toUpperCase()}`;
    } else {
        bottomLeftText = `DEX`;
    }

    if (!rawImage || rawImage.includes('undefined')) {
        const errMsg = `⚠️ 圖鑑卡牌 **${displayName}** 的原圖網址不存在或已損毀。`;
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

    ctx.clearRect(0, 0, 380, 600);

    // 卡片底色
    ctx.fillStyle = '#1c1d21';
    ctx.beginPath();
    ctx.roundRect(startX, startY, cardWidth, cardHeight, borderRadius);
    ctx.fill();

    // 繪製角色立繪
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(startX + 12, startY + topPadding, cardWidth - 24, imgHeight, 8);
    ctx.closePath();
    ctx.clip();
    const charImage = await loadImage(rawImage);
    ctx.drawImage(charImage, startX + 12, startY + topPadding, cardWidth - 24, imgHeight);
    ctx.restore();

    // 左下角文字陰影
    ctx.save();
    ctx.font = `24px ${NUMBER_FONT_STYLE}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    ctx.restore();

    // 左下角文字（支援特殊編號變色，圖鑑短代碼則為亮白色）
    ctx.save();
    ctx.font = `24px ${NUMBER_FONT_STYLE}`;
    ctx.textAlign = 'left';

    if (rawCardId && (currentNum < 10 || currentNum === 87123)) {
        ctx.strokeStyle = '#f1c40f';
        ctx.lineWidth = 3;
        ctx.strokeText(bottomLeftText, startX + 24, startY + cardHeight - 18);
        ctx.fillStyle = '#ee5253';
        ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    } else if (rawCardId && currentNum > 0 && currentNum <= 100000 && currentNum % 11111 === 0) {
        ctx.fillStyle = '#ff9ff3';
        ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    } else if (rawCardId && currentNum < 100) {
        ctx.fillStyle = '#ee5253';
        ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    } else if (rawCardId && currentNum < 1000) {
        ctx.fillStyle = '#ff9f43';
        ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    } else if (rawCardId && currentNum < 10000) {
        ctx.fillStyle = '#f1c40f';
        ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillText(bottomLeftText, startX + 24, startY + cardHeight - 18);
    }
    ctx.restore();

    // 邊框發光與漸層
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

    // 頂部角色名稱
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

    // 右下角稀有度（只有當卡片具備稀有度時才繪製，避免圖鑑原卡強制顯示 C）
    if (targetCard.rarity || targetCard._isUR) {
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

        const finalFontSize = rarity.fontSize || 90;
        ctx.font = `italic bold ${finalFontSize}px ${FONT_STYLE}`;
        ctx.textAlign = 'right';
        ctx.strokeStyle = (rarityCode === 'UR') ? '#d4af37' : (rarity.strokeColor || '#ffffff');
        ctx.lineWidth = 2.5;

        ctx.strokeText(rarity.code, startX + cardWidth - 35, startY + cardHeight - 25);
        ctx.fillStyle = textGradient;
        ctx.fillText(rarity.code, startX + cardWidth - 35, startY + cardHeight - 25);
        ctx.restore();
    }

    const buffer = canvas.toBuffer('image/png');
    const attachment = new AttachmentBuilder(buffer, { name: 'dex_card.png' });

    const cardEmbed = new EmbedBuilder()
        .setTitle(`📖 圖鑑資料：${displayName}`)
        .setDescription(`**作品系列**：${seriesName}\n**圖鑑代碼**：\`${targetCard.code || '無'}\``)
        .setImage('attachment://dex_card.png')
        .setColor(rarityCode === 'UR' ? '#ff003c' : '#2b2d31');

    if (isFromSelect) {
        return await interaction.followUp({ embeds: [cardEmbed], files: [attachment] });
    } else if (isMock) {
        return await interaction.followUp({ embeds: [cardEmbed], files: [attachment] });
    } else {
        return await interaction.editReply({ content: ' ', embeds: [cardEmbed], files: [attachment] });
    }
}
// 跳脫正則表達式特殊字元，避免玩家輸入括號或符號導致查詢報錯
function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
    command: new SlashCommandBuilder()
        .setName("dex")
        .setDescription("搜尋角色圖鑑（支援角色名稱、作品或 6 位數圖鑑代碼）")
        .addStringOption(option =>
            option.setName("query")
                .setDescription("請輸入角色名稱（如：唐三、星野愛）或圖鑑短代碼（如：e4mg3h）")
                .setRequired(true)
        ),

    async action(interaction) {
        let queryInput = null;

        if (interaction.options && typeof interaction.options.getString === 'function') {
            queryInput = interaction.options.getString('query');
        } else if (interaction.query || interaction.id) {
            queryInput = interaction.query || interaction.id;
        }

        if (!queryInput || !queryInput.trim()) {
            return await interaction.reply({ content: '❌ 請輸入要查詢的角色名稱或短代碼！', ephemeral: true });
        }

        const userId = interaction.user ? interaction.user.id : (interaction.author ? interaction.author.id : null);
        const rawSearch = queryInput.replace('#', '').trim();
        const lowerSearch = rawSearch.toLowerCase();
        const safeRegex = new RegExp(escapeRegex(rawSearch), 'i');

        try {
            const db = mongoose.connection.db;
            if (!db) {
                return await interaction.reply({ content: '❌ 系統錯誤：資料庫尚未連線。', ephemeral: true });
            }

            const cardsCol = db.collection('cards');
            const urCardsCol = db.collection('ur_cards');

            let matchedCards = [];

            // 🎯 第一順位：精準比對 6 位數短代碼 (code)（同時支援圖鑑原卡與玩家背包卡的專屬 code）
            const exactCodeCondition = { code: { $regex: new RegExp(`^${escapeRegex(lowerSearch)}$`, 'i') } };
            const [codeInCards, codeInUr] = await Promise.all([
                cardsCol.find(exactCodeCondition).toArray(),
                urCardsCol.find(exactCodeCondition).toArray()
            ]);

            codeInUr.forEach(c => c._isUR = true);
            matchedCards = [...codeInCards, ...codeInUr];

            // 🎯 第二順位：若不是精準 code，則用 characterName / name 模糊搜尋「圖鑑原卡」(無 ownerId)
            if (matchedCards.length === 0) {
                const catalogCondition = {
                    ownerId: { $exists: false },
                    ownerid: { $exists: false },
                    $or: [
                        { characterName: safeRegex },
                        { name: safeRegex }
                    ]
                };

                const [catInCards, catInUr] = await Promise.all([
                    cardsCol.find(catalogCondition).limit(25).toArray(),
                    urCardsCol.find(catalogCondition).limit(25).toArray()
                ]);

                catInUr.forEach(c => c._isUR = true);
                matchedCards = [...catInCards, ...catInUr];
            }

            // 🎯 第三順位：若圖鑑原卡找不到（例如較舊未同步的卡片），改從所有卡片中依 name / characterName 搜尋並以圖檔去重
            if (matchedCards.length === 0) {
                const fallbackCondition = {
                    $or: [
                        { characterName: safeRegex },
                        { name: safeRegex }
                    ]
                };
                const fallbackDocs = await cardsCol.find(fallbackCondition).limit(50).toArray();
                const seenKeys = new Set();

                for (const doc of fallbackDocs) {
                    const uniqueKey = doc.imageUrl || doc.imagelink || doc.name || doc.characterName;
                    if (!seenKeys.has(uniqueKey)) {
                        seenKeys.add(uniqueKey);
                        matchedCards.push(doc);
                    }
                    if (matchedCards.length >= 25) break;
                }
            }

            if (matchedCards.length === 0) {
                return await interaction.reply(`❌ 在圖鑑中找不到與 **${rawSearch}** 相關的角色或代碼！`);
            }

            const isMock = interaction.followUp && !interaction.applicationId;

            // 只有 1 筆符合結果時，直接繪圖並發送
            if (matchedCards.length === 1) {
                if (isMock) {
                    await interaction.reply('⏳ 正在從圖鑑調用角色卡面...');
                } else {
                    await interaction.deferReply();
                }
                return await renderDexCard(interaction, matchedCards.at(0), { isMock, isFromSelect: false });
            }

            // 多筆符合結果時（例如同名角色有 ed1、ed2 或不同版本），提供下拉選單
            const sliceCards = matchedCards.slice(0, 25);
            const options = sliceCards.map((card, index) => {
                const cName = card.characterName || card.name || "未知角色";
                const cSeries = card.series ? `《${card.series}》` : '';
                const cCode = card.code ? `代碼: ${card.code}` : '';
                const tag = card._isUR ? '[UR] ' : '';

                return {
                    label: `${tag}${cName}`.substring(0, 100),
                    description: `${cSeries} ${cCode} (#${index + 1})`.trim().substring(0, 100) || `符合結果 #${index + 1}`,
                    value: String(index)
                };
            });

            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId(`select_dex_card_${userId}`)
                .setPlaceholder(`找到 ${matchedCards.length} 筆圖鑑資料，請選擇要查看的角色...`)
                .addOptions(options);

            const row = new ActionRowBuilder().addComponents(selectMenu);

            const replyPayload = {
                content: `📖 搜尋 **${rawSearch}** 共找到 **${matchedCards.length}** 筆圖鑑資料，請從下方選單選擇：`,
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
                    content: `⏳ 正在生成 **${chosenCard.characterName || chosenCard.name}** 的圖鑑卡片...`,
                    components: []
                });

                await renderDexCard(selectInteraction, chosenCard, { isMock: false, isFromSelect: true });
                collector.stop();
            });

            collector.on('end', async (collected, reason) => {
                if (reason === 'time' && collected.size === 0) {
                    if (!isMock) {
                        await interaction.editReply({
                            content: '⌛ 選擇已逾時，請重新輸入 `/dex` 指令。',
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
            console.error('❌ Dex 查詢或渲染失敗：', error);
            const errMsg = `❌ 執行時發生錯誤：${error.message}`;
            if (interaction.replied || interaction.deferred) {
                return await interaction.followUp(errMsg);
            } else {
                return await interaction.reply(errMsg);
            }
        }
    }
};
