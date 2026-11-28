// src/commands/Love/index.js
import {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle
} from 'discord.js';
import { territoryDB, getTodayStr } from '../../database/territoryDB.js';
import { LOVE_LEVEL_CONFIG, addCardAffection } from '../../core/territoryEngine.js';
import Card from '../../database/Card.js';

export const command = new SlashCommandBuilder()
    .setName('戀愛')
    .setDescription('與麾下的 SSR/SSS 角色培養好感度、進行特殊約會與夫人寢室共度');

export const action = async (interaction) => {
    const userId = interaction.user.id;
    const IS_TESTING = true; // 🔥 測試開關：true = 無視每日次數限制，正式上線改為 false
    let albumIdx = 0;

    // 把原本的 const buildLoveView = (notice = '') => { 改成：
    const buildLoveView = (notice = '', thumbnailUrl = null) => {
        const tData = territoryDB.get(userId);
        const queensCount = tData.rooms.queenChamber.length;
        const dateDone = tData.lastSpecialDate === getTodayStr();


                const embed = new EmbedBuilder()
            .setColor(0xff69b4)
            .setTitle('💖 戀愛系統')
            .setDescription(
                `僅限 **SSR / SSS** 角色參與。隨好感提升解鎖不同親密互動（問候 → 聊天 → 逛街 → 牽手 → 依偎）！\n\n` +
                `💬 **今日戀愛互動**：\`${tData.dailyInteractCount} / 10\` 次（每次 +10 好感，每人每日限 1 次）\n` +
                `🌹 **今日特殊約會**：${dateDone ? '✅ 已完成' : '🟢 可發起（消耗 3,000 金幣，+30~50 好感）'}\n` +
                `🛏️ **今日寢室共度**：\`${tData.dailyVisitCount} / 10\` 位夫人（入住寢室的夫人每日限 1 次）\n` +
                `👑 **已入住夫人人數**：\`${queensCount}\` 位（夫人相冊上限展示 **9** 位）` +
                (notice ? `\n──────────────\n## ${notice.split('\n')[0]}\n${notice.split('\n').slice(1).join('\n')}` : '')
            );

        if (thumbnailUrl) {
            embed.setThumbnail(thumbnailUrl);
        }


        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('love_interact_start').setLabel('💕 戀愛互動 (+10)').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('love_date').setLabel('🌹 特殊約會 (LV.3解鎖)').setStyle(ButtonStyle.Danger).setDisabled(dateDone && !IS_TESTING),
            new ButtonBuilder().setCustomId('love_visit').setLabel('🛏️ 寢室共度 (召喚魔寵)').setStyle(ButtonStyle.Success).setDisabled(queensCount === 0)
        );
        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('love_album').setLabel('🖼️ 夫人相冊 (上限9位)').setStyle(ButtonStyle.Secondary).setDisabled(queensCount === 0),
            new ButtonBuilder().setCustomId('love_check').setLabel('🔍 查詢角色好感').setStyle(ButtonStyle.Secondary)
        );
        return { embeds: [embed], components: [row1, row2] };
    };

    const msg = await interaction.reply({ ...buildLoveView(), fetchReply: true });
    const collector = msg.createMessageComponentCollector({ time: 180000 });

    collector.on('collect', async (i) => {
        if (i.user.id !== userId) {
            return i.reply({ content: '⚠️ 這不是你的戀愛系統介面！請自行輸入 `/戀愛系統`。', ephemeral: true });
        }

        if (i.customId === 'love_back_main') return i.update(buildLoveView());

        if (i.customId === 'love_interact_start') {
            const tData = territoryDB.get(userId);
            if (!IS_TESTING && tData.dailyInteractCount >= 10) {
                return i.reply({ content: '📜 洛克提醒：「領主大人，今日已互動滿 10 位角色，尚有公務需處理，請明日再來吧！」', ephemeral: true });
            }

            const modal = new ModalBuilder().setCustomId(`modal_love_${Date.now()}`).setTitle('選擇戀愛互動對象');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('card_code').setLabel('輸入 SSR / SSS 卡片短代碼 (code)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
                const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();

                if (!card) return sub.reply({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡片！`, ephemeral: true });
                const r = String(card.rarity).toUpperCase();
                if (r !== 'SSR' && r !== 'SSS' && r !== '4' && r !== '5') {
                    return sub.reply({ content: '🚫 戀愛系統僅限 **SSR / SSS** 角色參與！', ephemeral: true });
                }

                const curData = territoryDB.get(userId);
                const today = getTodayStr();
                if (!IS_TESTING && curData.affection[inputCode]?.lastInteractDate === today) {
                    return sub.reply({ content: `⚠️ **${card.name || card.characterName}** 今天已經互動過囉，請明天再來找她！`, ephemeral: true });
                }

                const aff = curData.affection[inputCode] || { level: 1, exp: 0, visitDays: 0 };
                const lvInfo = LOVE_LEVEL_CONFIG[aff.level];

                const actEmbed = new EmbedBuilder()
                    .setColor(0xff85a2)
                    .setTitle(`💕 與 ${card.name || card.characterName} 的【${lvInfo.title}】時光`)
                    .setDescription(
                        `目前關係：**LV.${aff.level}【${lvInfo.title}】**（好感度：\`${aff.exp} / ${aff.level < 5 ? lvInfo.nextExp : 'MAX'}\`）\n\n` +
                        `請選擇符合當前關係的互動方式：`
                    );

                    if (card?.imageUrl) actEmbed.setThumbnail(card.imageUrl);

                const actRow = new ActionRowBuilder();
                lvInfo.actions.forEach((act, idx) => {
                    actRow.addComponents(
                        new ButtonBuilder()
                            .setCustomId(`lact_${aff.level}_${idx}_${inputCode}`)
                            .setLabel(act.label)
                            .setStyle(idx === 0 ? ButtonStyle.Primary : ButtonStyle.Success)
                    );
                });

                await sub.deferUpdate();
                return interaction.editReply({ embeds: [actEmbed], components: [actRow] });
            } catch { return; }
        }
                if (i.customId.startsWith('lact_')) {
            const [, lvStr, idxStr, targetCode] = i.customId.split('_');
            const chosenAct = LOVE_LEVEL_CONFIG[Number(lvStr)]?.actions[Number(idxStr)];

            const tData = territoryDB.get(userId);
            const card = await Card.findOne({ ownerId: userId, code: targetCode }).lean();
            const cName = card?.name || card?.characterName || targetCode;

            const updatedAff = addCardAffection(tData.affection[targetCode], 10);
            updatedAff.lastInteractDate = getTodayStr();

            tData.affection[targetCode] = updatedAff;
            territoryDB.update(userId, {
                affection: tData.affection,
                dailyInteractCount: tData.dailyInteractCount + 1
            });

            const newTitle = LOVE_LEVEL_CONFIG[updatedAff.level].title;
            const flavor = chosenAct?.flavor || '';
            const upText = updatedAff.leveledUp ? `\n🎊 **關係突破！晉升為 LV.${updatedAff.level}【${newTitle}】！**` : '';

            return i.update(buildLoveView(
                `💞 ${flavor}\n✨ **${cName}** 好感度 **+10**（目前 LV.${updatedAff.level}【${newTitle}】）${upText}`,
                card?.imageUrl
            ));
        }

        if (i.customId === 'love_date') {
            const tData = territoryDB.get(userId);
            if (tData.gold < 3000) {
                return i.reply({ content: '💰 領地金幣不足 **3,000** 枚，無法籌辦豪華特殊約會！', ephemeral: true });
            }

            const modal = new ModalBuilder().setCustomId(`modal_date_${Date.now()}`).setTitle('發起特殊約會 (消耗3000金)');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('card_code').setLabel('輸入好感達 LV.3 的 SSR/SSS 短代碼').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
                const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();
                if (!card) return sub.reply({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡片！`, ephemeral: true });

                const curData = territoryDB.get(userId);
                const curAff = curData.affection[inputCode] || { level: 1, exp: 0, visitDays: 0 };
                if (curAff.level < 3) {
                    return sub.reply({ content: `💔 **${card.name || card.characterName}** 目前僅 LV.${curAff.level}，需達到 **LV.3【逛街】** 才能發起特殊約會！`, ephemeral: true });
                }

                const bonusExp = Math.floor(Math.random() * 21) + 30;
                const updatedAff = addCardAffection(curAff, bonusExp);
                curData.affection[inputCode] = updatedAff;

                territoryDB.update(userId, {
                    gold: curData.gold - 3000,
                    lastSpecialDate: getTodayStr(),
                    affection: curData.affection
                });

                const cName = card.name || card.characterName;
                const newTitle = LOVE_LEVEL_CONFIG[updatedAff.level].title;
                const upText = updatedAff.leveledUp ? `\n🎊 **關係突破！晉升為 LV.${updatedAff.level}【${newTitle}】！**` : '';

                await sub.deferUpdate();
                return interaction.editReply(buildLoveView(
                    `🌹 你包下了卡梅洛最浪漫的湖畔莊園與 **${cName}** 共度特殊約會！\n💖 好感度大幅提升 **+${bonusExp}**（目前 LV.${updatedAff.level}【${newTitle}】）${upText}`,
                    card?.imageUrl
                ));
            } catch { return; }
        }

        if (i.customId === 'love_check') {
            const modal = new ModalBuilder().setCustomId(`modal_lcheck_${Date.now()}`).setTitle('查詢角色好感度');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('card_code').setLabel('輸入卡片短代碼 (code)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
                const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();
                if (!card) return sub.reply({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡片！`, ephemeral: true });

                const tData = territoryDB.get(userId);
                const aff = tData.affection[inputCode] || { level: 1, exp: 0, visitDays: 0 };
                const lvInfo = LOVE_LEVEL_CONFIG[aff.level];
                const isQueen = tData.rooms.queenChamber.includes(inputCode);

                await sub.deferUpdate();
                return interaction.editReply(buildLoveView(
                    `📋 **${card.name || card.characterName}** (\`${inputCode}\`) 好感檔案：\n` +
                    `• 關係等級：**LV.${aff.level}【${lvInfo.title}】**（進度：\`${aff.exp} / ${aff.level < 5 ? lvInfo.nextExp : 'MAX'}\`）\n` +
                    `• 夫人寢室狀態：${isQueen ? `👑 已入住（累積共度 **${aff.visitDays || 0}** 天）` : '尚未入住夫人寢室'}`,
                    card?.imageUrl
                ));
            } catch { return; }
        }
                if (i.customId === 'love_visit') {
            const tData = territoryDB.get(userId);
            if (!IS_TESTING && tData.dailyVisitCount >= 10) {
                return i.reply({ content: '⚠️ 今日已拜訪滿 10 位夫人，請明日再來！', ephemeral: true });
            }

            const modal = new ModalBuilder().setCustomId(`modal_visit_${Date.now()}`).setTitle('夫人寢室共度');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('card_code').setLabel('輸入已入住夫人寢室的卡片 code').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
                const curData = territoryDB.get(userId);

                if (!curData.rooms.queenChamber.includes(inputCode)) {
                    return sub.reply({ content: `❌ 代碼 \`${inputCode}\` 尚未入住「領主夫人寢室」！（需好感 LV.5 且於內政廳安排入住）`, ephemeral: true });
                }

                const today = getTodayStr();
                const aff = curData.affection[inputCode] || { level: 5, exp: 0, visitDays: 0 };
                if (!IS_TESTING && aff.lastVisitDate === today) {
                    return sub.reply({ content: '⚠️ 今天已經與這位夫人共度過了，請明天再來拜訪她吧！', ephemeral: true });
                }

                const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();
                const rarity = String(card?.rarity || 'SSR').toUpperCase();
                const isSSS = rarity === 'SSS' || rarity === '5';
                const reqDays = isSSS ? 5 : 3;
                const cName = card?.name || card?.characterName || inputCode;

                let newDays = (aff.visitDays || 0) + 1;
                let eggMsg = '';

                if (newDays >= reqDays) {
                    newDays = 0;
                    const eggRarity = isSSS ? 'SSS' : 'SSR';
                    curData.eggs.push({
                        id: `EGG-${Date.now()}`,
                        rarity: eggRarity,
                        hatchAt: Date.now() + (isSSS ? 8 : 4) * 60 * 60 * 1000
                    });
                    eggMsg = `\n🥚✨ **奇蹟降臨！** 累積共度滿 ${reqDays} 天，成功召喚出一顆 **【${eggRarity} 魔寵蛋】**（已送入 \`/魔寵農場\` 孵化）！`;
                }

                curData.affection[inputCode] = { ...aff, visitDays: newDays, lastVisitDate: today };
                territoryDB.update(userId, {
                    affection: curData.affection,
                    eggs: curData.eggs,
                    dailyVisitCount: curData.dailyVisitCount + 1
                });

                await sub.deferUpdate();
                return interaction.editReply(buildLoveView(
                    `🕯️ 你在燭光搖曳的夫人寢室與 **${cName}** 共度了溫馨的一夜。\n` +
                    `📅 召喚進度：**${newDays} / ${reqDays}** 天（${isSSS ? 'SSS' : 'SSR'} 魔寵蛋）${eggMsg}`,
                    card?.imageUrl
                ));
            } catch { return; }
        }

        const buildAlbumView = async (idx) => {
            const tData = territoryDB.get(userId);
            const albumQueens = tData.rooms.queenChamber.slice(0, 9);
            const safeIdx = ((idx % albumQueens.length) + albumQueens.length) % albumQueens.length;
            albumIdx = safeIdx;

            const qCode = albumQueens[safeIdx];
            const card = await Card.findOne({ ownerId: userId, code: qCode }).lean();
            const aff = tData.affection[qCode] || { level: 5, visitDays: 0 };

            const embed = new EmbedBuilder()
                .setColor(0xe91e63)
                .setTitle(`👑 領主夫人相冊 (${safeIdx + 1} / ${albumQueens.length}，上限 9 位)`)
                .setDescription(
                    `💖 **夫人芳名**：**${card?.name || card?.characterName || qCode}** (\`${qCode}\`)\n` +
                    `✨ **品階**：\`${card?.rarity || 'SSR'}\` ｜ **系列**：${card?.series || '卡梅洛特'}\n` +
                    `🕯️ **寢室共度累積**：\`${aff.visitDays || 0}\` 天`
                );

            if (card?.imageUrl) embed.setImage(card.imageUrl);

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('album_prev').setLabel('⬅️ 上一位夫人').setStyle(ButtonStyle.Primary).setDisabled(albumQueens.length <= 1),
                new ButtonBuilder().setCustomId('album_next').setLabel('➡️ 下一位夫人').setStyle(ButtonStyle.Primary).setDisabled(albumQueens.length <= 1),
                new ButtonBuilder().setCustomId('love_back_main').setLabel('🔙 返回戀愛系統').setStyle(ButtonStyle.Secondary)
            );
            return { embeds: [embed], components: [row] };
        };

        if (i.customId === 'love_album') return i.update(await buildAlbumView(0));
        if (i.customId === 'album_prev') return i.update(await buildAlbumView(albumIdx - 1));
        if (i.customId === 'album_next') return i.update(await buildAlbumView(albumIdx + 1));
    });
};


