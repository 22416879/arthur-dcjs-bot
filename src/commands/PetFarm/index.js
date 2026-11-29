// src/commands/PetFarm/index.js
import {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    AttachmentBuilder
} from 'discord.js';
import { createCanvas, loadImage } from 'canvas'; // 🔥 新增：用來繪製三隻並排縮小圖
import { territoryDB, getTodayStr } from '../../database/territoryDB.js';
import { inventoryDB } from '../../database/inventoryDB.js';
import { rollNewPet, rollTreasureReward } from '../../core/territoryEngine.js';
import mongoose from 'mongoose';


export const command = new SlashCommandBuilder()
    .setName('魔寵農場')
    .setDescription('管理魔寵孵化、擴充農場空位、戰場尋寶與地下城助戰設定');
    // 🔥 繪製最多 3 隻魔寵橫向並排縮小圖
// 🔥 繪製最多 3 隻魔寵橫向並排大圖 (1200 x 520)
// 🔥 繪製最多 8 隻魔寵展示牆 (4欄 x 2排，畫布 1200 x 760)
async function createPetShowcaseImage(pets) {
    const rows = Math.max(1, Math.ceil(pets.length / 4)); // 1~4隻只畫1排，5~8隻畫2排
    const canvasHeight = rows * 380;
    const canvas = createCanvas(1200, canvasHeight);
    const ctx = canvas.getContext('2d');

    // 深色質感底圖
    ctx.fillStyle = '#1e2124';
    ctx.fillRect(0, 0, 1200, canvasHeight);
   const loadedImages = await Promise.all(
        pets.map(p => (p.imageUrl ? loadImage(p.imageUrl).catch(() => null) : Promise.resolve(null)))
    );
    for (let idx = 0; idx < pets.length; idx++) {
        const pet = pets[idx];
        const col = idx % 4;              // 第幾欄 (0~3)
        const row = Math.floor(idx / 4);  // 第幾排 (0~1)
        const boxX = col * 300 + 12;
        const boxY = row * 380 + 12;

        // 單張魔寵小卡外框 (276 x 356)
        ctx.fillStyle = '#2b2f36';
        ctx.fillRect(boxX, boxY, 276, 356);

        // 繪製魔寵圖片 (250 x 270)
        const img = loadedImages[idx];
     if (img) {
         ctx.drawImage(img, boxX + 13, boxY + 12, 250, 270);
     } else {
         ctx.fillStyle = '#555';
         ctx.fillRect(boxX + 13, boxY + 12, 250, 270);
     }


        // 底下標示魔寵名稱與稀有度
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px "Mantousans Regular", sans-serif';
        ctx.textAlign = 'center';
        const shortName = pet.name.replace(/^✨/, '').split('（').at(0);
        ctx.fillText(`${shortName} (${pet.rarity})`, boxX + 138, boxY + 312);

        // 標示魔寵代碼
        ctx.fillStyle = '#aaaaaa';
        ctx.font = '15px sans-serif';
        ctx.fillText(pet.id, boxX + 138, boxY + 340);
    }

    return new AttachmentBuilder(canvas.toBuffer(), { name: 'pet_showcase.png' });
}




export const action = async (interaction) => {
    await interaction.deferReply();
    const userId = interaction.user.id;
    
    const IS_TESTING = true; // 🔥 測試開關：true = 蛋可瞬間孵化、尋寶不限次數，正式上線改為 false

    // 🔥 自動幫改版前孵化的舊魔寵補上圖片網址（補完一次後就會永久存檔）
    // 🔥 自動幫改版前孵化的舊魔寵補上圖片網址
    const initData = territoryDB.get(userId);
    if (initData.pets.some(p => !p.imageUrl)) {
        const petCardsCol = mongoose.connection.useDb('card_bot_db').collection('pet_cards');
        const allPetDocs = await petCardsCol.find({}).toArray();
        let updated = false;

        initData.pets.forEach(p => {
            if (!p.imageUrl) {
                // 去掉開頭的 ✨ 以及括號稱號，還原純粹的魔寵名稱
                const pureName = p.name.replace(/^✨/, '').split('（').at(0).trim();
                const matched = allPetDocs.find(doc =>
                    doc.name === p.name ||
                    doc.name === pureName ||
                    pureName.includes(doc.name)
                );
                if (matched?.imageUrl) {
                    p.imageUrl = matched.imageUrl;
                    updated = true;
                }
            }
        });

        if (updated) {
            territoryDB.update(userId, { pets: initData.pets });
        }
    }



        let petPage = 0; // 🔥 每頁 3 隻的頁碼 (0 = 第1頁)

    const buildFarmView = async (notice = '') => {
        const tData = territoryDB.get(userId);
        const today = getTodayStr();
        const maxSlots = Math.min(8, tData.farmLevel || 1);
        const upgradeCost = maxSlots * 2500;
        const activePetId = tData.activeCombatPetId || null;
        const huntedPetsToday = tData.lastHuntReset === today ? (tData.dailyHuntPetIds || []) : [];

        const eggListText = tData.eggs.length > 0
            ? tData.eggs.map((e, idx) => {
                const ready = Date.now() >= e.hatchAt || IS_TESTING;
                const leftMin = Math.max(1, Math.ceil((e.hatchAt - Date.now()) / 60000));
                return `\`#${idx + 1}\` 【${e.rarity} 魔寵蛋】－ ${ready ? '✅ **已可孵化！**' : `⏳ 剩餘 ${leftMin} 分鐘`}`;
            }).join('\n')
            : '目前沒有孵化中的魔寵蛋（可透過 `/戀愛系統` 夫人寢室共度召喚）';

        const petListText = tData.pets.length > 0
            ? tData.pets.map(p => {
                const isCombat = p.id === activePetId ? ' ⚔️**[出戰助戰中]**' : '';
                const hunts = p.lastHuntDate === today ? (p.dailyHunts || 0) : 0;
                const roleTag = p.petType === 'mystic_combat' ? '🛡️抵擋致命傷' : p.petType === 'mystic_prod' ? '💰每日產金幣' : p.rarity === 'SSS' ? '🗡️機率偷襲' : '🍀尋寶夥伴';
                return `• \`${p.id}\` **${p.name}** (${p.rarity}｜${roleTag})｜今日尋寶 \`${hunts}/3\`${isCombat}`;
            }).join('\n')
            : '農場目前空蕩蕩的，快去孵化第一隻魔寵吧！';

        // 上方主面板 Embed
        const mainEmbed = new EmbedBuilder()
            .setColor(0x2ecc71)
            .setTitle(`🐾 卡梅洛．魔寵農場 (馴獸 LV.${maxSlots})`)
            .setDescription(
                `💰 **領地金幣**：\`${tData.gold.toLocaleString()}\` ｜ 🏡 **農場空位**：\`${tData.pets.length} / ${maxSlots}\` 位\n` +
                `🧭 **今日已派出尋寶魔寵數**：\`${huntedPetsToday.length} / 3\` 隻（每隻每日限 3 次）` +
                (notice ? `\n──────────────\n### ${notice.split('\n').at(0)}\n${notice.split('\n').slice(1).join('\n')}` : '')
            )
            .addFields(
                { name: `🥚 孵化槽 (${tData.eggs.length} 顆)`, value: eggListText },
                { name: `🦊 已孵化魔寵名單`, value: petListText }
            );

               const embeds = [mainEmbed];
        const files = [];

        // 🔥 下方第二塊獨立展示牆（一次列出全部最多 8 隻魔寵，4欄 x 2排）
        if (tData.pets.length > 0) {
            const attachment = await createPetShowcaseImage(tData.pets.slice(0, 8));
            files.push(attachment);

            const galleryEmbed = new EmbedBuilder()
                .setColor(0x3498db)
                .setTitle(`🐾魔寵（${tData.pets.length} / ${maxSlots} 隻）`)
                .setImage('attachment://pet_showcase.png');

            embeds.push(galleryEmbed);
        }

        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('farm_hatch').setLabel('🐣 孵化魔寵蛋').setStyle(ButtonStyle.Success).setDisabled(tData.eggs.length === 0),
            new ButtonBuilder().setCustomId('farm_hunt').setLabel('🧭 戰場尋寶').setStyle(ButtonStyle.Primary).setDisabled(tData.pets.length === 0),
            new ButtonBuilder().setCustomId('farm_equip').setLabel('⚔️ 設定地下城助戰').setStyle(ButtonStyle.Primary).setDisabled(tData.pets.length === 0),
            new ButtonBuilder().setCustomId('farm_prod').setLabel('💰 領取生產型金幣').setStyle(ButtonStyle.Secondary).setDisabled(tData.pets.length === 0)
        );
        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('farm_upgrade')
                .setLabel(maxSlots >= 8 ? '🏡 農場空位已滿 (MAX)' : `⬆️ 擴建空位 (${upgradeCost}金)`)
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(maxSlots >= 8 || tData.gold < upgradeCost),
            new ButtonBuilder().setCustomId('farm_release').setLabel('🍃 解除契約 (放生)').setStyle(ButtonStyle.Danger).setDisabled(tData.pets.length === 0)
        );

        return { embeds, components: [row1, row2], files };
    };

        // 把原本的 const msg = await interaction.reply({ ...(await buildFarmView()), fetchReply: true }); 改成：
    const msg = await interaction.editReply(await buildFarmView());

    const collector = msg.createMessageComponentCollector({ time: 180000 });

    collector.on('collect', async (i) => {
        if (i.user.id !== userId) {
            return i.reply({ content: '⚠️ 這不是你的魔寵農場！請自行輸入 `/魔寵農場`。', ephemeral: true });
        }

        // 1. 孵化魔寵蛋（需有空位）
        if (i.customId === 'farm_hatch') {
            const tData = territoryDB.get(userId);
            const maxSlots = Math.min(8, tData.farmLevel || 1);
            if (tData.pets.length >= maxSlots) {
                return i.reply({ content: '⚠️ 農場空位已滿！請先擴建馴獸等級或解除契約騰出空位。', ephemeral: true });
            }

            const readyIdx = tData.eggs.findIndex(e => Date.now() >= e.hatchAt || IS_TESTING);
            if (readyIdx === -1) {
                return i.reply({ content: '⏳ 目前沒有已到達孵化時間的魔寵蛋喔！', ephemeral: true });
            }

            const egg = tData.eggs.splice(readyIdx, 1).at(0);
            const newPet = await rollNewPet(egg.rarity);
            tData.pets.push(newPet);

            territoryDB.update(userId, { eggs: tData.eggs, pets: tData.pets });
            return i.update(await buildFarmView(
                `🐣 蛋殼裂開了！成功孵化出 **${newPet.name}**（${newPet.rarity}｜代碼 \`${newPet.id}\`）！`
            ));
        }


        // 2. 戰場尋寶
        if (i.customId === 'farm_hunt') {
            const modal = new ModalBuilder().setCustomId(`modal_hunt_${Date.now()}`).setTitle('派遣魔寵戰場尋寶');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('pet_id').setLabel('輸入魔寵代碼 (例如 PET-12345)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputId = sub.fields.getTextInputValue('pet_id').trim().toUpperCase();
                const tData = territoryDB.get(userId);
                const today = getTodayStr();

                const pet = tData.pets.find(p => p.id.toUpperCase() === inputId);
                if (!pet) return sub.reply({ content: `❌ 農場裡找不到代碼為 \`${inputId}\` 的魔寵！`, ephemeral: true });

                let dailyHuntPetIds = tData.lastHuntReset === today ? (tData.dailyHuntPetIds || []) : [];
                if (pet.lastHuntDate !== today) {
                    pet.dailyHunts = 0;
                    pet.lastHuntDate = today;
                }

                if (!IS_TESTING) {
                    if (!dailyHuntPetIds.includes(pet.id) && dailyHuntPetIds.length >= 3) {
                        return sub.reply({ content: '⚠️ 今日已派出 3 隻不同魔寵尋寶，已達每日派遣上限！', ephemeral: true });
                    }
                    if (pet.dailyHunts >= 3) {
                        return sub.reply({ content: `⚠️ **${pet.name}** 今天已經尋寶滿 3 次囉，讓牠休息一下吧！`, ephemeral: true });
                    }
                }

                if (!dailyHuntPetIds.includes(pet.id)) dailyHuntPetIds.push(pet.id);
                pet.dailyHunts += 1;

                const reward = rollTreasureReward(pet.rarity);
                let newGold = tData.gold;
                if (reward.type === 'gold') {
                    newGold += reward.amount;
                } else {
                    inventoryDB.addTicket(userId, reward.item, reward.amount);
                }

                territoryDB.update(userId, {
                    gold: newGold,
                    pets: tData.pets,
                    dailyHuntPetIds,
                    lastHuntReset: today
                });

                await sub.deferUpdate();
                return interaction.editReply(await buildFarmView(
                    `🧭 **${pet.name}** 興高采烈地從戰場帶回了戰利品：${reward.text}！`
                ));
            } catch { return; }
        }

        // 3. 神祕稀有 SSS 魔寵（生產型）每日自動產出金幣
        if (i.customId === 'farm_prod') {
            const tData = territoryDB.get(userId);
            const today = getTodayStr();
            const prodPets = tData.pets.filter(p => p.petType === 'mystic_prod');

            if (prodPets.length === 0) {
                return i.reply({ content: '⚠️ 你目前尚未擁有「神祕稀有 SSS（生產型）」魔寵！', ephemeral: true });
            }

            let totalProduced = 0;
            prodPets.forEach(p => {
                if (IS_TESTING || p.lastProdDate !== today) {
                    totalProduced += 2500;
                    p.lastProdDate = today;
                }
            });

            if (totalProduced === 0) {
                return i.reply({ content: '💰 今日生產型魔寵產出的金幣已經全數領取過囉！', ephemeral: true });
            }

            territoryDB.update(userId, { gold: tData.gold + totalProduced, pets: tData.pets });
            return i.update(await buildFarmView(
                `✨ 神祕生產型魔寵施展了聚寶神通，為領地產出了 **+${totalProduced.toLocaleString()}** 金幣！`
            ));
        }

        // 4. 設定地下城出戰助戰魔寵（每次僅可攜帶 1 隻）
        if (i.customId === 'farm_equip') {
            const modal = new ModalBuilder().setCustomId(`modal_equip_${Date.now()}`).setTitle('設定地下城助戰魔寵');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('pet_id').setLabel('輸入要出戰的魔寵代碼 (例如 PET-12345)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputId = sub.fields.getTextInputValue('pet_id').trim().toUpperCase();
                const tData = territoryDB.get(userId);
                const pet = tData.pets.find(p => p.id.toUpperCase() === inputId);

                if (!pet) return sub.reply({ content: `❌ 找不到代碼為 \`${inputId}\` 的魔寵！`, ephemeral: true });

                territoryDB.update(userId, { activeCombatPetId: pet.id });
                await sub.deferUpdate();
                return interaction.editReply(await buildFarmView(
                    `⚔️ 已設定 **${pet.name}** (\`${pet.id}\`) 為地下城隨行助戰魔寵！`
                ));
            } catch { return; }
        }

        // 5. 擴建農場馴獸等級（最高 5 空位）
        if (i.customId === 'farm_upgrade') {
            const tData = territoryDB.get(userId);
            const maxSlots = Math.min(8, tData.farmLevel || 1);
            const upgradeCost = maxSlots * 2500;
            if (maxSlots >= 5 || tData.gold < upgradeCost) {
                return i.reply({ content: '⚠️ 無法擴建（已達上限或金幣不足）。', ephemeral: true });
            }

            territoryDB.update(userId, {
                gold: tData.gold - upgradeCost,
                farmLevel: maxSlots + 1
            });
            return i.update(await buildFarmView(
                `🏡 消耗 ${upgradeCost.toLocaleString()} 金幣擴建成功！馴獸等級提升至 **LV.${maxSlots + 1}**（空位上限增加為 ${maxSlots + 1} 隻）！`
            ));
        }

        // 6. 解除契約（放生騰出空位，無資源返還）
        if (i.customId === 'farm_release') {
            const modal = new ModalBuilder().setCustomId(`modal_rel_${Date.now()}`).setTitle('解除魔寵契約 (無資源返還)');
            modal.addComponents(new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('pet_id').setLabel('輸入要放生的魔寵代碼 (確定後不可復原)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            await i.showModal(modal);

            try {
                const sub = await i.awaitModalSubmit({ filter: m => m.customId === modal.data.custom_id && m.user.id === userId, time: 60000 });
                const inputId = sub.fields.getTextInputValue('pet_id').trim().toUpperCase();
                const tData = territoryDB.get(userId);
                const pet = tData.pets.find(p => p.id.toUpperCase() === inputId);

                if (!pet) return sub.reply({ content: `❌ 找不到代碼為 \`${inputId}\` 的魔寵！`, ephemeral: true });

                const updatedPets = tData.pets.filter(p => p.id !== pet.id);
                const newActiveId = tData.activeCombatPetId === pet.id ? null : tData.activeCombatPetId;

                territoryDB.update(userId, { pets: updatedPets, activeCombatPetId: newActiveId });
                await sub.deferUpdate();
                return interaction.editReply(await buildFarmView(
                    `🍃 已與 **${pet.name}** (\`${pet.id}\`) 解除契約並放歸自然（空位已騰出）。`
                ));
            } catch { return; }
        }
    });
};
