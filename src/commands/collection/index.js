const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { Card } = require('../../database/Card.js');
const mongoose = require('mongoose');

const rarityMap = { 1: 'C', 2: 'R', 3: 'SR', 4: 'SSR', 5: 'SSS', 6: 'UR' };
const rarityWeight = { UR: 6, '6': 6, SSS: 5, '5': 5, SSR: 4, '4': 4, SR: 3, '3': 3, R: 2, '2': 2, C: 1, '1': 1 };

// 解析卡片純數字編號（支援 1 ~ 100000）
function parseCardNumber(uc) {
    let finalNum = '';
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
    return numMatch ? Number(numMatch) : 999999;
}

module.exports = {
    command: new SlashCommandBuilder()
        .setName('收藏')
        .setDescription('查看收藏的卡牌（支援分頁與多種排序功能）')
        .addStringOption(option =>
            option
                .setName('排序')
                .setDescription('選擇卡牌排列方式（不選則預設從新到舊）')
                .setRequired(false)
                .addChoices(
                    { name: '🕒 最新獲得（預設從新到舊）', value: 'newest' },
                    { name: '⭐ 等級由高到低（UR / SSS → C）', value: 'rarity' },
                    { name: '🔢 編號由小到大（#00001 → #100000）', value: 'number' },
                    { name: '✨ 天賦由大到小（同天賦並列）', value: 'talent' }
                )
        ),

    async action(interaction) {
        await interaction.deferReply();

        try {
            const userId = interaction.user.id;
            const sortMode = interaction.options.getString('排序') || 'newest';

            const userCards = await Card.find({
                $or: [
                    { ownerId: userId },
                    { ownerid: userId },
                    { ownerId: String(userId) },
                    { ownerid: String(userId) }
                ]
            }).sort({ createdAt: -1 }).lean();

            if (!userCards || userCards.length === 0) {
                return await interaction.editReply('你目前還沒有收藏任何卡片喔！快去掉卡吧！');
            }

            const sortLabels = {
                newest: '最新獲得',
                rarity: '等級高低',
                number: '編號小到大',
                talent: '天賦大到小'
            };

            if (sortMode === 'rarity') {
                userCards.sort((a, b) => {
                    const rA = rarityWeight[String(a.rarity).toUpperCase()] || 0;
                    const rB = rarityWeight[String(b.rarity).toUpperCase()] || 0;
                    if (rB !== rA) return rB - rA;
                    return parseCardNumber(a) - parseCardNumber(b);
                });
            } else if (sortMode === 'number') {
                userCards.sort((a, b) => {
                    const numA = parseCardNumber(a);
                    const numB = parseCardNumber(b);
                    if (numA !== numB) return numA - numB;
                    const rA = rarityWeight[String(a.rarity).toUpperCase()] || 0;
                    const rB = rarityWeight[String(b.rarity).toUpperCase()] || 0;
                    return rB - rA;
                });
            } else if (sortMode === 'talent') {
                userCards.sort((a, b) => {
                    const tA = a.battleData?.maxEnhance || a.talent?.maxEnhance || a.maxEnhance || 0;
                    const tB = b.battleData?.maxEnhance || b.talent?.maxEnhance || b.maxEnhance || 0;
                    if (tB !== tA) return tB - tA;
                    const rA = rarityWeight[String(a.rarity).toUpperCase()] || 0;
                    const rB = rarityWeight[String(b.rarity).toUpperCase()] || 0;
                    if (rB !== rA) return rB - rA;
                    return parseCardNumber(a) - parseCardNumber(b);
                });
            }
            const cardsCollection = mongoose.connection.useDb('card_bot_db').collection('cards');
            const globalCards = await cardsCollection.find({}).toArray();

            const ITEMS_PER_PAGE = 10;
            const totalPages = Math.ceil(userCards.length / ITEMS_PER_PAGE);
            let currentPage = 1;

            const generatePageMessage = (page) => {
                const embed = new EmbedBuilder()
                    .setTitle(`📂 ${interaction.member.displayName} 的卡片收藏`)
                    .setColor('#f1c40f')
                    .setFooter({ text: `第 ${page} / ${totalPages} 頁 ｜ 共 ${userCards.length} 張 ｜ 排序：${sortLabels[sortMode]}` })
                    .setTimestamp();

                const startIndex = (page - 1) * ITEMS_PER_PAGE;
                const pageCards = userCards.slice(startIndex, startIndex + ITEMS_PER_PAGE);

                const cardList = pageCards.map((uc, index) => {
                    const globalIndex = startIndex + index + 1;
                    const rawNum = parseCardNumber(uc);
                    const formattedNum = rawNum !== 999999 ? String(rawNum).padStart(5, '0') : '00000';

                    let currentPublicId = '';
                    const rawId = uc.cardid || uc.cardId || '';
                    if (String(rawId).includes('_')) {
                        currentPublicId = String(rawId).split('_').at(0);
                    } else if (String(rawId).includes('/')) {
                        currentPublicId = String(rawId).split('/').slice(0, -1).join('/');
                    }

                    const rarityString = rarityMap[uc.rarity] || uc.rarity || 'C';
                    const seriesText = uc.series && uc.series !== '未知作品' ? uc.series : '經典動漫';

                    const matchedGlobalCard = globalCards.find(gc =>
                        gc.cloudinaryPublicId === currentPublicId ||
                        gc.imageUrl === uc.imageUrl ||
                        gc.imageLink === uc.imageUrl
                    );

                    const shortCode = String(uc.code || matchedGlobalCard?.code || '######').toLowerCase();

                    return `**${globalIndex}.** \`[${shortCode}]\` \`#${formattedNum}\` **${uc.name || uc.characterName || '未知角色'}** [${rarityString}] - *${seriesText}*`;
                }).join('\n');

                embed.setDescription(cardList);

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`prev_${interaction.id}`)
                        .setLabel('◀️ 上一頁')
                        .setStyle(ButtonStyle.Primary)
                        .setDisabled(page === 1),
                    new ButtonBuilder()
                        .setCustomId(`next_${interaction.id}`)
                        .setLabel('下一頁 ▶️')
                        .setStyle(ButtonStyle.Primary)
                        .setDisabled(page === totalPages)
                );

                return { embeds: [embed], components: [row] };
            };

            const mainMessage = await interaction.editReply(generatePageMessage(currentPage));

            const collector = mainMessage.createMessageComponentCollector({
                filter: (i) => i.customId.endsWith(`_${interaction.id}`),
                time: 3 * 60 * 1000
            });

            collector.on('collect', async (btnInteraction) => {
                if (btnInteraction.user.id !== userId) {
                    return btnInteraction.reply({ content: '❌ 這不是你的背包，請自己輸入 `/收藏` 查看喔！', ephemeral: true });
                }

                if (btnInteraction.customId.startsWith('prev_')) {
                    currentPage--;
                } else if (btnInteraction.customId.startsWith('next_')) {
                    currentPage++;
                }

                await btnInteraction.deferUpdate();
                await interaction.editReply(generatePageMessage(currentPage));
            });

            collector.on('end', async () => {
                try {
                    const disabledRow = new ActionRowBuilder().addComponents(
                        new ButtonBuilder().setCustomId('prev_disabled').setLabel('◀️ 上一頁').setStyle(ButtonStyle.Secondary).setDisabled(true),
                        new ButtonBuilder().setCustomId('next_disabled').setLabel('下一頁 ▶️').setStyle(ButtonStyle.Secondary).setDisabled(true)
                    );
                    await interaction.editReply({ components: [disabledRow] });
                } catch (err) {}
            });

        } catch (error) {
            console.error('讀取或處理分頁收藏清單失敗:', error);
            await interaction.editReply('❌ 讀取收藏清單時發生系統錯誤。');
        }
    }
};
