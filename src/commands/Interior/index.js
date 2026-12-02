// src/commands/Interior/index.js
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
import Card from '../../database/Card.js'; // 🔥 引入你的卡片資料庫（請確認路徑與 Adventurer Guild 相同）

import { territoryDB, getTodayStr } from '../../database/territoryDB.js';
import { inventoryDB } from '../../database/inventoryDB.js';
import { LEVEL_UP_EXP, RANDOM_EVENTS, addTerritoryExp, LOVE_LEVEL_CONFIG, addCardAffection } from '../../core/territoryEngine.js';


export const command = new SlashCommandBuilder()
    .setName('內政廳')
    .setDescription('進入卡梅洛特城堡內政廳，管理領地建築、收稅與日常事務');

export const action = async (interaction) => {
    const userId = interaction.user.id;
    const lordName = interaction.member?.displayName || interaction.user.username;

    // 產生內政廳主畫面
      // 產生內政廳主畫面
        // 產生內政廳主畫面
        // 產生內政廳主畫面
    const buildMainView = () => {
        const tData = territoryDB.get(userId);
        const { shopBonus, taxBonus } = territoryDB.calcBonuses(tData);
        const nextExp = tData.level < 5 ? LEVEL_UP_EXP[tData.level] : 'MAX';

        // 計算距離第 7 天 (SSS招募券) 與第 14 天 (SSS寶珠) 還剩幾天
        const streak = tData.signInStreak || 0;
        const daysToTicket = streak < 7 ? (7 - streak) : (21 - streak);
        const daysToOrb = 14 - streak;

        const embed = new EmbedBuilder()
            .setColor(0xd4af37)
            .setTitle('🏛️ 卡梅洛城堡．內政廳')
            .setDescription(
                `總管大臣－洛克躬身行禮：「領主 **${lordName}** 大人，今日領地運作一切井然有序。」\n\n` +
                `📊 **內政等級**：\`LV.${tData.level}\`（分數：\`${tData.exp} / ${nextExp}\`）\n` +
                `💰 **領地金幣**：\`${tData.gold.toLocaleString()}\` 枚\n` +
                `🛡️ **領地治安**：\`${tData.security}\` ｜ 🏪 **商店街等級**：\`LV.${tData.shopLevel}\`\n` +
                `📈 **建築總加成**：稅收 **+${taxBonus}%** ｜ 商店街營業額 **+${shopBonus}%**\n` +
                `📅 **簽到進度**：第 \`${streak}/14\` 天（再 **${daysToTicket}** 天領 **SSS招募券** ｜ 再 **${daysToOrb}** 天領 **SSS寶珠**）`
            )



            .addFields(
                {
                    name: '🛏️ 領地城堡房間入住狀況',
                    value:
                        `• 外院客房：\`${tData.rooms.outerGuest.length}/5\` ｜ 外院雅房：\`${tData.rooms.outerElegant.length}/3\`\n` +
                        `• 宅邸客房：\`${tData.rooms.manorGuest.length}/5\` ｜ 宅邸雅房：\`${tData.rooms.manorElegant.length}/3\`\n` +
                        `• 夫人寢室：\`${tData.rooms.queenChamber.length}\` 位夫人入住`
                }
            )
            .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1796194996/%E5%85%A7%E6%94%BF%E5%BB%B3.jpg');

        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('int_hall').setLabel('👑 領主大廳(簽到/收稅)').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('int_rooms').setLabel('🛏️ 安排客房入住').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('int_patrol').setLabel('🗼 崗哨塔巡邏').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('int_shop').setLabel('🏪 商店街經營').setStyle(ButtonStyle.Secondary)
        );


        return { embeds: [embed], components: [row1] };
    };

    const msg = await interaction.reply({ ...buildMainView(), fetchReply: true });
    const collector = msg.createMessageComponentCollector({ time: 180000 });
    let currentEvent = null; // 暫存觸發的突發事件

    collector.on('collect', async (i) => {
        if (i.user.id !== userId) {
            return i.reply({ content: '⚠️ 這不是你的內政廳！請自行輸入 `/內政廳`。', ephemeral: true });
        }

        // 返回主選單
        if (i.customId === 'int_back_main') {
            return i.update(buildMainView());
        }

        // 1. 領主大廳：7/14日簽到 + 收稅 + 20% 突發事件
        if (i.customId === 'int_hall') {
            const tData = territoryDB.get(userId);
            const today = getTodayStr();

            if (tData.lastSignInDate === today) {
                return i.reply({ content: '📜 洛克提醒：「領主大人，今日的稅收與簽到獎勵已經領取過囉！」', ephemeral: true });
            }

            // 計算簽到天數 (1~14 循環)
               // 計算簽到天數 (1~14 循環)
            const newStreak = (tData.signInStreak % 14) + 1;
            let specialRewardText = '';

            if (newStreak === 7) {
                inventoryDB.addTicket(userId, 'sss_ticket', 1);
                specialRewardText = '\n🎁 **第 7 日簽到特典**：獲得 **SSS 招募券 × 1**（已存入背包）！';
            } else if (newStreak === 14) {
                inventoryDB.addTicket(userId, 'sss_orb', 1); // 🔥 直接發進你原本背包的 sss_orb！
                specialRewardText = '\n🔮 **第 14 日滿簽特典**：獲得 **SSS 寶珠 × 1**（已存入背包，循環將於明日重置）！';
            }

            // 計算稅收（基礎 500 + 治安加成 + 房間稅收%）
            const { taxBonus } = territoryDB.calcBonuses(tData);
            const baseTax = 500 + Math.floor(tData.security * 2);
            const finalTax = Math.round(baseTax * (1 + taxBonus / 100));

            // 每日簽到固定給 +15 內政分數
            const expRes = addTerritoryExp(tData, 15);

            territoryDB.update(userId, {
                gold: tData.gold + finalTax,
                signInStreak: newStreak,
                lastSignInDate: today,
                level: expRes.level,
                exp: expRes.exp
            });


            let resultDesc =
                `✅ 完成第 **${newStreak} / 14** 日簽到！\n` +
                `💰 徵收領地稅收：**+${finalTax.toLocaleString()}** 金幣（含房間加成 +${taxBonus}%）\n` +
                `📊 內政分數：**+15**${expRes.leveledUp ? `\n🎉 **內政廳升級至 LV.${expRes.level}！**` : ''}` +
                specialRewardText;

            // 20% 機率觸發突發事件
            if (Math.random() < 0.20) {
                currentEvent = RANDOM_EVENTS[Math.floor(Math.random() * RANDOM_EVENTS.length)];
                const eventEmbed = new EmbedBuilder()
                    .setColor(0xe67e22)
                    .setTitle(`⚡ 領地突發事件：${currentEvent.title}`)
                    .setDescription(`${resultDesc}\n\n──────────────\n${currentEvent.desc}`);

                const eventRow = new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('evt_opt_a').setLabel(currentEvent.optA.label).setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId('evt_opt_b').setLabel(currentEvent.optB.label).setStyle(ButtonStyle.Success)
                );
                return i.update({ embeds: [eventEmbed], components: [eventRow] });
            }

            const hallEmbed = new EmbedBuilder()
                .setColor(0x2ecc71)
                .setTitle('👑 領主大廳．每日政務結算')
                .setDescription(resultDesc);

            const backRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('int_back_main').setLabel('🔙 返回內政廳').setStyle(ButtonStyle.Secondary)
            );
            return i.update({ embeds: [hallEmbed], components: [backRow] });
        }

        // 處理突發事件選項
        if ((i.customId === 'evt_opt_a' || i.customId === 'evt_opt_b') && currentEvent) {
            const chosen = i.customId === 'evt_opt_a' ? currentEvent.optA : currentEvent.optB;
            const tData = territoryDB.get(userId);
            let updates = {};
            let outcomeMsg = '';

            if (chosen.rewardType === 'gold') {
                updates.gold = tData.gold + chosen.val1;
                outcomeMsg = `獲得 **+${chosen.val1}** 金幣！`;
            } else if (chosen.rewardType === 'security_exp') {
                const expRes = addTerritoryExp(tData, chosen.val2);
                updates = { security: tData.security + chosen.val1, level: expRes.level, exp: expRes.exp };
                outcomeMsg = `治安度 **+${chosen.val1}**、內政分數 **+${chosen.val2}**！`;
            } else if (chosen.rewardType === 'gold_exp') {
                const expRes = addTerritoryExp(tData, chosen.val2);
                updates = { gold: tData.gold + chosen.val1, level: expRes.level, exp: expRes.exp };
                outcomeMsg = `獲得 **+${chosen.val1}** 金幣、內政分數 **+${chosen.val2}**！`;
            } else if (chosen.rewardType === 'hatch') {
                // 縮短所有孵化中魔寵蛋的時間（毫秒）
                const updatedEggs = tData.eggs.map(egg => ({
                    ...egg,
                    hatchAt: egg.hatchAt - (chosen.val1 * 60 * 1000)
                }));
                updates.eggs = updatedEggs;
                outcomeMsg = `農場所有魔寵蛋孵化時間縮短 **${chosen.val1} 分鐘**！`;
            }

            territoryDB.update(userId, updates);
            currentEvent = null;

            const doneEmbed = new EmbedBuilder()
                .setColor(0x3498db)
                .setTitle('📜 突發事件處理完畢')
                .setDescription(`洛克：「已遵照您的指示執行！${outcomeMsg}」`);

            const backRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('int_back_main').setLabel('🔙 返回內政廳').setStyle(ButtonStyle.Secondary)
            );
            return i.update({ embeds: [doneEmbed], components: [backRow] });
        }

        // 其他子系統預留提示（下一步我們接著寫）
                // ==========================================
                // ==========================================
        // 2. 安排客房入住 (限定 SSR/SSS 且好感達標可向下入住)
        // ==========================================
        const buildRoomsView = (notice = '') => {
            const tData = territoryDB.get(userId);
            const r = tData.rooms;
            const { shopBonus, taxBonus } = territoryDB.calcBonuses(tData);

            const embed = new EmbedBuilder()
                .setColor(0x9b59b6)
                .setTitle('🛏️ 城堡客房入住管理')
                .setDescription(
                    `洛克：「領主大人，僅限戀愛系統的 **SSR / SSS** 角色入住。」\n` +
                    `📌 **入住規則**：內政等級解鎖房間；角色好感達標即可入住（**高等級角色可向下入住低等房間**）。\n` +
                    `目前總加成：商店街 **+${shopBonus}%** ｜ 稅收 **+${taxBonus}%**` +
                    (notice ? `\n\n${notice}` : '')
                )
                .addFields(
                    { name: `🏠 LV.1 外院客房 (${r.outerGuest.length}/5) [單間+1%商業]`, value: r.outerGuest.length ? r.outerGuest.map(c => `\`${c}\``).join('、') : '空置中' },
                    { name: `🏡 LV.2 外院雅房 (${r.outerElegant.length}/3) [單間+3%商業] ${tData.level < 2 ? '🔒(需LV.2)' : ''}`, value: r.outerElegant.length ? r.outerElegant.map(c => `\`${c}\``).join('、') : '空置中' },
                    { name: `🏰 LV.3 宅邸客房 (${r.manorGuest.length}/5) [單間+1%稅收] ${tData.level < 3 ? '🔒(需LV.3)' : ''}`, value: r.manorGuest.length ? r.manorGuest.map(c => `\`${c}\``).join('、') : '空置中' },
                    { name: `👑 LV.4 宅邸雅房 (${r.manorElegant.length}/3) [單間+3%稅收] ${tData.level < 4 ? '🔒(需LV.4)' : ''}`, value: r.manorElegant.length ? r.manorElegant.map(c => `\`${c}\``).join('、') : '空置中' },
                    { name: `💖 LV.5 領主夫人寢室 (${r.queenChamber.length}位) [固定+10%稅收] ${tData.level < 5 ? '🔒(需LV.5)' : ''}`, value: r.queenChamber.length ? r.queenChamber.map(c => `\`${c}\``).join('、') : '空置中' }
                )
                .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1796194992/%E5%AE%A2%E6%88%BF%E9%9B%85%E6%88%BF%E5%A4%AB%E4%BA%BA%E5%AF%A2%E5%AE%A4.jpg');

            const row1 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('room_add_outerGuest').setLabel('+外院客房(LV1)').setStyle(ButtonStyle.Primary),
                new ButtonBuilder().setCustomId('room_add_outerElegant').setLabel('+外院雅房(LV2)').setStyle(ButtonStyle.Primary).setDisabled(tData.level < 2),
                new ButtonBuilder().setCustomId('room_add_manorGuest').setLabel('+宅邸客房(LV3)').setStyle(ButtonStyle.Primary).setDisabled(tData.level < 3),
                new ButtonBuilder().setCustomId('room_add_manorElegant').setLabel('+宅邸雅房(LV4)').setStyle(ButtonStyle.Primary).setDisabled(tData.level < 4)
            );
            const row2 = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('room_add_queenChamber').setLabel('+夫人寢室(LV5)').setStyle(ButtonStyle.Success).setDisabled(tData.level < 5),
                new ButtonBuilder().setCustomId('room_remove').setLabel('🚪 辦理退房').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId('int_back_main').setLabel('🔙 返回內政廳').setStyle(ButtonStyle.Secondary)
            );
            return { embeds: [embed], components: [row1, row2] };
        };

        if (i.customId === 'int_rooms') return i.update(buildRoomsView());

        if (i.customId.startsWith('room_add_') || i.customId === 'room_remove') {
            const isRemove = i.customId === 'room_remove';
            const roomKey = isRemove ? 'remove' : i.customId.replace('room_add_', '');

            const modal = new ModalBuilder()
                .setCustomId(`modal_room_${roomKey}_${Date.now()}`)
                .setTitle(isRemove ? '辦理角色退房' : '安排 SSR/SSS 角色入住');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('card_code').setLabel('請輸入卡片短代碼 (限定 SSR / SSS)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
                const tData = territoryDB.get(userId);
                const r = tData.rooms;

                if (isRemove) {
                    let found = false;
                    for (const k of ['outerGuest', 'outerElegant', 'manorGuest', 'manorElegant', 'queenChamber']) {
                        if (r[k].includes(inputCode)) { r[k] = r[k].filter(c => c !== inputCode); found = true; }
                    }
                    if (!found) return sub.reply({ content: `❌ 找不到 \`${inputCode}\` 的入住紀錄！`, ephemeral: true });
                    territoryDB.update(userId, { rooms: r });
                    await sub.deferUpdate();
                    return interaction.editReply(buildRoomsView(`✅ 已為 \`${inputCode}\` 辦理退房！`));
                }

                const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();
                if (!card) return sub.reply({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡片！`, ephemeral: true });

                const rarity = String(card.rarity).toUpperCase();
                if (rarity !== 'SSR' && rarity !== 'SSS' && rarity !== '4' && rarity !== '5') {
                    return sub.reply({ content: '🚫 **UR 與一般卡片不可入住**！僅限戀愛系統的 **SSR / SSS** 角色可入住。', ephemeral: true });
                }

                const reqLevelMap = { outerGuest: 1, outerElegant: 2, manorGuest: 3, manorElegant: 4, queenChamber: 5 };
                const requiredLv = reqLevelMap[roomKey];
                const charLoveLv = tData.affection[inputCode]?.level || 1;
                if (charLoveLv < requiredLv) {
                    return sub.reply({ content: `💔 **${card.name || card.characterName}** 目前好感為 **LV.${charLoveLv}**，尚未達到 **LV.${requiredLv}**！`, ephemeral: true });
                }

                const allOccupied = [...r.outerGuest, ...r.outerElegant, ...r.manorGuest, ...r.manorElegant, ...r.queenChamber];
                if (allOccupied.includes(inputCode)) return sub.reply({ content: '⚠️ 該角色已經入住在城堡其他房間了！', ephemeral: true });

                const limits = { outerGuest: 5, outerElegant: 3, manorGuest: 5, manorElegant: 3, queenChamber: Infinity };
                if (r[roomKey].length >= limits[roomKey]) return sub.reply({ content: '⚠️ 該房型已達入住人數上限！', ephemeral: true });

                                // 🔥 防呆：正在崗哨巡邏或商店街打工的角色，須先結束執勤才能入住
                if (tData.patrol?.cardCode === inputCode || tData.shopWork?.cardCode === inputCode) {
                    return sub.reply({ content: `⚠️ **${card.name || card.characterName}** 目前正在崗哨塔或商店街執勤中，請先領取回報結束工作後再安排入住！`, ephemeral: true });
                }

                r[roomKey].push(inputCode);
                territoryDB.update(userId, { rooms: r });
                await sub.deferUpdate();
                return interaction.editReply(buildRoomsView(`🎉 已安排 **${card.name || card.characterName}** (\`${inputCode}\`) 成功入住！`));
            } catch { return; }
        }
                // ==========================================
        // 3. 崗哨塔巡邏 (不可派 UR，提升治安與內政)
        // ==========================================
        const IS_TESTING = false; // 🔥 測試開關：true = 瞬間完成，正式上線改為 false

        const buildPatrolView = (notice = '') => {
            const tData = territoryDB.get(userId);
            const p = tData.patrol;
            let statusText = '目前無人執勤（**UR 不可派遣**，所有稀有度經驗相同）。';
            let canClaim = false;

            if (p) {
                if (Date.now() >= p.finishAt || IS_TESTING) {
                    statusText = `✅ **${p.cardName}** (\`${p.cardCode}\`) 已完成巡邏，可領取回報！`;
                    canClaim = true;
                } else {
                    const leftMin = Math.ceil((p.finishAt - Date.now()) / 60000);
                    statusText = `⏳ **${p.cardName}** (\`${p.cardCode}\`) 正在放哨中，剩餘 **${leftMin} 分鐘**。`;
                }
            }

            const embed = new EmbedBuilder()
                .setColor(0x3498db)
                .setTitle('🗼 卡梅洛特．崗哨塔')
                .setDescription(
                    `當前領地治安度：**${tData.security}**\n📋 **執勤狀態**：${statusText}\n🎁 **單次獎勵**：治安度 **+15**、內政分數 **+10**` +
                    (notice ? `\n\n${notice}` : '')
                )
                .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1796194991/%E5%B4%97%E5%93%A8%E5%A1%94.jpg');

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('patrol_dispatch').setLabel('🛡️ 派遣巡邏').setStyle(ButtonStyle.Primary).setDisabled(Boolean(p)),
                new ButtonBuilder().setCustomId('patrol_claim').setLabel('📥 領取回報').setStyle(ButtonStyle.Success).setDisabled(!canClaim),
                new ButtonBuilder().setCustomId('int_back_main').setLabel('🔙 返回內政廳').setStyle(ButtonStyle.Secondary)
            );
            return { embeds: [embed], components: [row] };
        };

        if (i.customId === 'int_patrol') return i.update(buildPatrolView());

        if (i.customId === 'patrol_dispatch') {
            const modal = new ModalBuilder().setCustomId(`modal_patrol_${Date.now()}`).setTitle('崗哨塔巡邏派遣');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('card_code').setLabel('輸入卡片短代碼 (C~SSS，UR不可派遣)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
                const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();

                if (!card) return sub.reply({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡片！`, ephemeral: true });
                const r = String(card.rarity).toUpperCase();
                if (r === 'UR' || r === '6') return sub.reply({ content: '🚫 **UR **不可派遣執行巡邏！', ephemeral: true });
                 const curData = territoryDB.get(userId);
                const rm = curData.rooms;
                const allResidents = [...rm.outerGuest, ...rm.outerElegant, ...rm.manorGuest, ...rm.manorElegant, ...rm.queenChamber];
                if (allResidents.includes(inputCode)) {
                    return sub.reply({ content: `🏰 **${card.name || card.characterName}** 目前已入住城堡休養，不可派遣執行崗哨塔巡邏！`, ephemeral: true });
                }
                // 🔥 貼在第 367 行這裡：檢查是否正在商店街打工
                if (curData.shopWork?.cardCode === inputCode) {
                    return sub.reply({
                        content: `🏪 **${card.name || card.characterName}** (\`${inputCode}\`) 目前正在卡梅洛商店街打工中，無法分身執行崗哨塔巡邏！`,
                        ephemeral: true
                    });
                }

                const cName = card.name || card.characterName || '未知角色';
                territoryDB.update(userId, { patrol: { cardCode: inputCode, cardName: cName, finishAt: Date.now() + 7200000 } });
                await sub.deferUpdate();
                return interaction.editReply(buildPatrolView(`🚩 已派出 **${cName}** (\`${inputCode}\`) 前往巡邏！`));
            } catch { return; }
        }

        if (i.customId === 'patrol_claim') {
            const tData = territoryDB.get(userId);
            if (!tData.patrol) return i.reply({ content: '⚠️ 目前沒有可領取的巡邏回報。', ephemeral: true });

            const expRes = addTerritoryExp(tData, 10);
            territoryDB.update(userId, { patrol: null, security: tData.security + 15, level: expRes.level, exp: expRes.exp });
            return i.update(buildPatrolView(`🎉 巡邏結束！治安 **+15**、內政 **+10**！${expRes.leveledUp ? `\n🎊 **內政廳升級至 LV.${expRes.level}！**` : ''}`));
        }
                // ==========================================
        // 4. 卡梅洛商店街 (不可派 UR，賺取金幣與升級)
        // ==========================================
       // 1. 取得台灣時間今日字串 (YYYY-MM-DD)，用於判斷每日重置
const getTodayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });

// 2. 統一計算商店街收益 (基礎上限 1500，房間加成照算)
const calcShopGold = (tData) => {
  const { shopBonus } = territoryDB.calcBonuses(tData);
  const baseGold = Math.min(1500, 300 + tData.shopLevel * 150 + (tData.security || 0));
  return Math.round(baseGold * (1 + shopBonus / 100));
};

// 3. 自動結算檢查函式 (開啟介面時觸發，也可放到你的定時排程中呼叫)
const checkAndAutoClaimShop = (userId) => {
  const tData = territoryDB.get(userId);
  const s = tData.shopWork;
  if (s && (Date.now() >= s.finishAt || IS_TESTING)) {
    const earnedGold = calcShopGold(tData);
    const expRes = addTerritoryExp(tData, 5);
    territoryDB.update(userId, {
      shopWork: null,
      gold: tData.gold + earnedGold,
      level: expRes.level,
      exp: expRes.exp
    });
    return `💰 **${s.cardName}** (\`${s.cardCode}\`) 的 8 小時打工已完成，營業額 **+${earnedGold.toLocaleString()}** 金幣、內政 **+5** 已自動存入領地！`;
  }
  return '';
};

const MAX_SHOP_LEVEL = 8; // 等級上限設為 8 (300 + 8*150 = 1500)

const buildShopView = (notice = '') => {
  // 每次渲染介面時，先檢查是否有到期的打工並自動結算
  const autoClaimNotice = checkAndAutoClaimShop(userId);
  const combinedNotice = [autoClaimNotice, notice].filter(Boolean).join('\n');

  const tData = territoryDB.get(userId);
  const s = tData.shopWork;
  const { shopBonus } = territoryDB.calcBonuses(tData);
  const estGold = calcShopGold(tData);

  const isMaxLevel = tData.shopLevel >= MAX_SHOP_LEVEL;
  const upgradeCost = tData.shopLevel * 1500;

  const today = getTodayStr();
  const hasWorkedToday = tData.lastShopDate === today;

  let statusText = '目前無人看店（**UR 不可派遣**，所有稀有度工資相同）。';
  if (s) {
    const leftMin = Math.ceil((s.finishAt - Date.now()) / 60000);
    const hrs = Math.floor(leftMin / 60);
    const mins = leftMin % 60;
    const timeStr = hrs > 0 ? `${hrs} 小時 ${mins} 分鐘` : `${mins} 分鐘`;
    statusText = `⏳ **${s.cardName}** (\`${s.cardCode}\`) 正在商店街打工中，剩餘 **${timeStr}**（時間到將自動存入金幣）。`;
  } else if (hasWorkedToday) {
    statusText = '✅ 今日已完成商店街打工，請於明日 00:00 後再派遣。';
  }

  const embed = new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle(`🏪 卡梅洛商店街 (LV.${tData.shopLevel}${isMaxLevel ? ' MAX' : ''})`)
    .setDescription(
      `💰 領地金幣：**${tData.gold.toLocaleString()}** | 房間加成：**+${shopBonus}%**\n` +
      `💵 預估單次打工收益：**${estGold.toLocaleString()}** 金幣 *(基礎上限 1,500)*\n` +
      `📋 **營業狀態**：${statusText}` +
      (combinedNotice ? `\n\n${combinedNotice}` : '')
    )
    .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1796194991/%E5%95%86%E5%BA%97%E8%A1%97.jpg');

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('shop_dispatch')
      .setLabel(hasWorkedToday && !s ? '✅ 今日已打工' : '🧑‍🍳 派遣打工 (8H)')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(Boolean(s) || hasWorkedToday),
    new ButtonBuilder()
      .setCustomId('shop_upgrade')
      .setLabel(isMaxLevel ? '🔝 商店街已滿級' : `⬆️ 擴建 (${upgradeCost.toLocaleString()}金)`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isMaxLevel || tData.gold < upgradeCost),
    new ButtonBuilder()
      .setCustomId('int_back_main')
      .setLabel('🔙 返回內政廳')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
};

// --- 互動事件監聽 ---

if (i.customId === 'int_shop') {
  return i.update(buildShopView());
}

if (i.customId === 'shop_dispatch') {
  const preCheckData = territoryDB.get(userId);
  if (preCheckData.shopWork || preCheckData.lastShopDate === getTodayStr()) {
    return i.reply({ content: '⚠️ 今日已經派遣過商店街打工，或目前正在營業中！', ephemeral: true });
  }

  const modal = new ModalBuilder().setCustomId(`modal_shop_${Date.now()}`).setTitle('商店街打工派遣');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('card_code')
        .setLabel('輸入卡片短代碼 (C~SSS，UR不可派遣)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
    )
  );
  await i.showModal(modal);

  try {
    const sub = await i.awaitModalSubmit({
      filter: m => m.customId === modal.data.custom_id && m.user.id === userId,
      time: 60000
    });

    const inputCode = sub.fields.getTextInputValue('card_code').trim().toLowerCase();
    const card = await Card.findOne({ ownerId: userId, code: inputCode }).lean();
    if (!card) return sub.reply({ content: `❌ 找不到代碼為 \`${inputCode}\` 的卡片！`, ephemeral: true });

    const r = String(card.rarity).toUpperCase();
    if (r === 'UR' || r === '6') return sub.reply({ content: '🚫 **UR 傳說英雄**不可派遣至商店街打工！', ephemeral: true });

    const curData = territoryDB.get(userId);
    // 二次防呆檢查
    if (curData.shopWork || curData.lastShopDate === getTodayStr()) {
      return sub.reply({ content: '⚠️ 今日已經派遣過商店街打工！', ephemeral: true });
    }

    const rm = curData.rooms;
    const allResidents = [...rm.outerGuest, ...rm.outerElegant, ...rm.manorGuest, ...rm.manorElegant, ...rm.queenChamber];
    if (allResidents.includes(inputCode)) {
      return sub.reply({ content: `🏰 **${card.name || card.characterName}** 目前已入住城堡休養，不可派遣至商店街打工！`, ephemeral: true });
    }

    if (curData.patrol?.cardCode === inputCode) {
      return sub.reply({ content: `🗼 **${card.name || card.characterName}** (\`${inputCode}\`) 目前正在崗哨塔執行巡邏中，無法前往商店街打工！`, ephemeral: true });
    }

    const cName = card.name || card.characterName || '未知角色';
    const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000; // 28800000 ms

    territoryDB.update(userId, {
      lastShopDate: getTodayStr(),
      shopWork: {
        cardCode: inputCode,
        cardName: cName,
        finishAt: Date.now() + EIGHT_HOURS_MS
      }
    });

    await sub.deferUpdate();
    return interaction.editReply(buildShopView(`🛎️ 已安排 **${cName}** (\`${inputCode}\`) 前往商店街打工 8 小時！`));
  } catch {
    return;
  }
}

if (i.customId === 'shop_upgrade') {
  const tData = territoryDB.get(userId);
  if (tData.shopLevel >= MAX_SHOP_LEVEL) {
    return i.reply({ content: '⚠️ 商店街已經達到最高等級 (LV.8)！', ephemeral: true });
  }

  const upgradeCost = tData.shopLevel * 1500;
  if (tData.gold < upgradeCost) {
    return i.reply({ content: '⚠️ 領地金幣不足！', ephemeral: true });
  }

  const expRes = addTerritoryExp(tData, 20);
  territoryDB.update(userId, {
    gold: tData.gold - upgradeCost,
    shopLevel: tData.shopLevel + 1,
    level: expRes.level,
    exp: expRes.exp
  });

  return i.update(buildShopView(`🎉 商店街擴建至 **LV.${tData.shopLevel + 1}**！內政分數 **+20**！`));
}
}); // ⬅️ 補上這行：結束 collector.on('collect', ...)
}; 