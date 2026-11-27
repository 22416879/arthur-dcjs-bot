// src/commands/Mercenary Association/index.js（第 1 / 3 部分）
import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder
} from 'discord.js';
import { createCanvas, loadImage, registerFont } from 'canvas';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import { Card } from '../../database/Card.js';
import { inventoryDB } from '../../database/inventoryDB.js';
import { generateCardTalent } from '../../core/battleEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fontPath = path.join(__dirname, '../../fonts/MicrosoftJhengHeiBold-01.ttf');
registerFont(fontPath, { family: 'MicrosoftJhengHeiBold' });

// 寶珠對應的稀有度設定（完全對齊 drop 的漸層與光暈特效）
const ORB_CONFIG = {
  sr_orb: {
    orbName: 'SR 寶珠',
    code: 'SR',
    rarityNum: 3,
    colors: Array.of('#8e44ad', '#9b59b6'),
    borderColors: Array.of('#d28eff', '#dfa8ff'),
    strokeColor: '#4b0082',
    glowColor: null,
    fontSize: 90
  },
  ssr_orb: {
    orbName: 'SSR 寶珠',
    code: 'SSR',
    rarityNum: 4,
    colors: Array.of('#ff9f43', '#ee5253'),
    borderColors: Array.of('#ffca85', '#ff9293'),
    strokeColor: '#ffea79',
    glowColor: '#ff9f43',
    fontSize: 90
  },
  sss_orb: {
    orbName: 'SSS 寶珠',
    code: 'SSS',
    rarityNum: 5,
    colors: Array.of('#f1c40f', '#f39c12'),
    borderColors: Array.of('#ffe675', '#ffd254'),
    strokeColor: '#ff7f50',
    glowColor: '#f1c40f',
    fontSize: 90
  }
};

// 生成 6 位數短代碼
function generateShortCode() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// 生成卡片流水號
async function generateUniqueNumber(cardsCollection, cloudinaryPublicId) {
  try {
    const issuedNumbers = await cardsCollection
      .find({ cloudinaryPublicId: cloudinaryPublicId })
      .project({ cardNumber: 1 })
      .toArray();
    const usedSet = new Set(issuedNumbers.map((c) => c.cardNumber).filter((n) => n !== undefined));
    if (usedSet.size >= 100000) usedSet.clear();
    while (true) {
      const randNum = Math.floor(Math.random() * 100000) + 1;
      if (!usedSet.has(randNum)) return randNum;
    }
  } catch {
    return Math.floor(Math.random() * 100000) + 1;
  }
}

export const command = new SlashCommandBuilder()
  .setName('傭兵協會')
  .setDescription('前往傭兵協會使用魔物寶珠兌換地下城卡片獎勵');
export const action = async (interaction) => {
  const userId = interaction.user.id;
  const lordName = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

  const dbInv = inventoryDB.get(userId);
  const srCount = dbInv.sr_orb || 0;
  const ssrCount = dbInv.ssr_orb || 0;
  const sssCount = dbInv.sss_orb || 0;

  // 傭兵協會主畫面
  const guildEmbed = new EmbedBuilder()
    .setColor(0x2c3e50)
    .setTitle('🗡️ 卡梅洛傭兵協會')
    .setDescription(
      `「呦!，領主大人 **${lordName}**。我是傭兵協會會長馬可，事先說好，傭兵協會可不收國家印的那些招募券，只認地下城魔物身上的**寶珠**！」\n\n` +
      `🔮 **目前持有寶珠**：SR 寶珠 \`${srCount}\` 顆 ｜ SSR 寶珠 \`${ssrCount}\` 顆 ｜ SSS 寶珠 \`${sssCount}\` 顆\n` +
      `*（提示：選定卡片領取的瞬間才會扣除寶珠，超時未選不會損失寶珠）*`
    )
    .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1795783355/%E5%82%AD%E5%85%B5%E5%8D%94%E6%9C%83.jpg');

  const orbRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('merc_orb_sr_orb')
      .setLabel(`使用 SR 寶珠 (${srCount})`)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(srCount <= 0),
    new ButtonBuilder()
      .setCustomId('merc_orb_ssr_orb')
      .setLabel(`使用 SSR 寶珠 (${ssrCount})`)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(ssrCount <= 0),
    new ButtonBuilder()
      .setCustomId('merc_orb_sss_orb')
      .setLabel(`使用 SSS 寶珠 (${sssCount})`)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(sssCount <= 0)
  );

  const res = await interaction.reply({
    embeds: Array.of(guildEmbed),
    components: Array.of(orbRow),
    withResponse: true
  });
  const response = res.resource.message;

  const collector = response.createMessageComponentCollector({
    filter: (i) => {
      if (i.user.id !== userId) {
        i.reply({ content: '❌ 這是別人的傭兵委託，請自行輸入 `/mercenary` 辦理！', ephemeral: true });
        return false;
      }
      return true;
    },
    time: 120_000
  });

  let selectedOrbKey = null;
  let droppedCards = Array.of();
  let isClaimed = false;

  collector.on('collect', async (i) => {
    // ==========================================
    // 階段 1：玩家選擇要使用的寶珠類型（先不扣寶珠，先抽 3 張卡畫圖）
    // ==========================================
    if (i.customId.startsWith('merc_orb_')) {
      selectedOrbKey = i.customId.replace('merc_orb_', ''); // 'sr_orb' | 'ssr_orb' | 'sss_orb'
      const orbCfg = ORB_CONFIG[selectedOrbKey];

      // 再次確認背包寶珠數量
      const latestInv = inventoryDB.get(userId);
      if ((latestInv[selectedOrbKey] || 0) <= 0) {
        return i.reply({ content: `❌ 你的 **${orbCfg.orbName}** 數量不足！`, ephemeral: true });
      }

      await i.deferUpdate();
      await interaction.editReply({
        content: `⏳ 傭兵協會正在鑑定 **${orbCfg.orbName}** 並召集 3 位傭兵，請稍候...`,
        embeds: Array.of(),
        components: Array.of()
      });

      try {
        const currentDb = mongoose.connection.client.db('card_bot_db');
        const cardsCollection = currentDb.collection('cards');
        const baseCards = await cardsCollection
          .aggregate([
            {
              $match: {
                ownerId: { $exists: false },
                ownerid: { $exists: false }
              }
            },
            { $sample: { size: 3 } }
          ])
          .toArray();

        if (!baseCards || baseCards.length < 3) {
          return interaction.editReply({ content: '❌ 資料庫中的卡池數量不足 3 張，請聯繫管理員。' });
        }

        droppedCards = Array.of();
        for (const base of baseCards) {
          const uniqueNum = await generateUniqueNumber(cardsCollection, base.cloudinaryPublicId);
          droppedCards.push({
            ...base,
            rarityCode: orbCfg.code,
            rarityNum: orbCfg.rarityNum,
            rarityColors: orbCfg.colors,
            borderColors: orbCfg.borderColors,
            rarityStroke: orbCfg.strokeColor,
            rarityGlow: orbCfg.glowColor,
            raritySize: orbCfg.fontSize,
            cardNumber: uniqueNum
          });
        }

        // --- 使用與 drop 完全一致的 Canvas 畫圖邏輯 ---
        const canvas = createCanvas(1250, 600);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#111214';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const cardWidth = 380;
        const cardHeight = 560;
        const gap = 30;
        const borderRadius = 16;
        const topPadding = 56;
        const imgHeight = 459;
        const FONT_STYLE = '"Source Han Serif TW", serif';

        for (let idx = 0; idx < 3; idx++) {
          const card = droppedCards.at(idx);
          const startX = gap + idx * (cardWidth + gap);
          const startY = 20;

          ctx.shadowBlur = 0;
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = '#1c1d21';
          ctx.beginPath();
          ctx.roundRect(startX, startY, cardWidth, cardHeight, borderRadius);
          ctx.fill();

          ctx.save();
          ctx.beginPath();
          ctx.roundRect(startX + 12, startY + topPadding, cardWidth - 24, imgHeight, 8);
          ctx.closePath();
          ctx.clip();
          try {
            const charImage = await loadImage(card.imageUrl);
            ctx.drawImage(charImage, startX + 12, startY + topPadding, cardWidth - 24, imgHeight);
          } catch {
            ctx.fillStyle = '#2c2f33';
            ctx.fillRect(startX + 12, startY + topPadding, cardWidth - 24, imgHeight);
          }
          ctx.restore();

          ctx.font = "24px 'Mantousans Regular', sans-serif";
          ctx.textAlign = 'left';
          const numberText = `NO . ${String(card.cardNumber).padStart(5, '0')}`;
          const currentNum = card.cardNumber;

          ctx.save();
          ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
          ctx.fillText(numberText, startX + 25, startY + cardHeight - 17);
          ctx.restore();

          ctx.save();
          const isRepeatedFiveDigits = currentNum > 0 && currentNum < 100000 && currentNum % 11111 === 0;
          if (currentNum < 10 || currentNum === 87123) {
            ctx.strokeStyle = '#f1c40f';
            ctx.lineWidth = 3;
            ctx.strokeText(numberText, startX + 24, startY + cardHeight - 18);
            ctx.fillStyle = '#ee5253';
            ctx.fillText(numberText, startX + 24, startY + cardHeight - 18);
          } else if (isRepeatedFiveDigits) {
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
          if (card.rarityGlow) {
            ctx.shadowColor = card.rarityGlow;
            ctx.shadowBlur = 22;
          }
          const borderGradient = ctx.createLinearGradient(startX, startY, startX + cardWidth, startY + cardHeight);
          borderGradient.addColorStop(0, card.borderColors.at(0));
          borderGradient.addColorStop(1, card.borderColors.at(1));
          ctx.strokeStyle = borderGradient;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.roundRect(startX + 5, startY + 5, cardWidth - 10, cardHeight - 10, borderRadius - 2);
          ctx.stroke();
          ctx.restore();

          ctx.save();
          ctx.font = "28px 'MicrosoftJhengHeiBold', serif";
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const displayName = card.characterName || card.name || '未知角色';
          ctx.strokeStyle = card.rarityStroke;
          ctx.lineWidth = 1.5;
          ctx.strokeText(displayName.substring(0, 16), startX + cardWidth / 2, startY + 28);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(displayName.substring(0, 16), startX + cardWidth / 2, startY + 28);
          ctx.restore();

          ctx.save();
          if (card.rarityGlow) {
            ctx.shadowColor = card.rarityGlow;
            ctx.shadowBlur = 15;
          } else {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
            ctx.shadowBlur = 8;
          }
          const textGradient = ctx.createLinearGradient(startX, startY + 400, startX, startY + 540);
          textGradient.addColorStop(0, card.rarityColors.at(0));
          textGradient.addColorStop(1, card.rarityColors.at(1));
          ctx.font = `italic bold ${card.raritySize}px ${FONT_STYLE}`;
          ctx.textAlign = 'right';
          ctx.strokeStyle = card.rarityStroke;
          ctx.lineWidth = 2.5;
          ctx.strokeText(card.rarityCode, startX + cardWidth - 35, startY + cardHeight - 25);
          ctx.fillStyle = textGradient;
          ctx.fillText(card.rarityCode, startX + cardWidth - 35, startY + cardHeight - 25);
          ctx.restore();
        }
        const attachment = new AttachmentBuilder(canvas.toBuffer(), { name: 'mercenary-cards.png' });

        const pickRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('merc_pick_0').setLabel('選擇第 1 張').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('merc_pick_1').setLabel('選擇第 2 張').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId('merc_pick_2').setLabel('選擇第 3 張').setStyle(ButtonStyle.Primary)
        );

        await interaction.editReply({
          content: `🗡️ 傭兵協會已為領主 **${lordName}** 召集 3 位 **${orbCfg.code}** 級英靈！請在 2 分鐘內挑選 1 張（選定後才會扣除 **${orbCfg.orbName}**）：`,
          files: Array.of(attachment),
          components: Array.of(pickRow)
        });
      } catch (err) {
        console.error('傭兵協會繪製卡片失敗:', err);
        return interaction.editReply({ content: '⚠️ 召喚卡片時發生系統錯誤，你的寶珠未被扣除。' });
      }
    }

    // ==========================================
    // 階段 2：玩家選定其中 1 張卡（此時才扣除寶珠並發卡）
    // ==========================================
    if (i.customId.startsWith('merc_pick_')) {
      if (isClaimed) {
        return i.reply({ content: '⚠️ 你已經領取過這次的傭兵委託卡片了！', ephemeral: true });
      }

      const cardIndex = parseInt(i.customId.replace('merc_pick_', ''), 10);
      if (isNaN(cardIndex) || cardIndex < 0 || cardIndex > 2) return;

      const orbCfg = ORB_CONFIG[selectedOrbKey];
      const latestInv = inventoryDB.get(userId);

      // 再次檢查背包是否有足夠寶珠（防止多開視窗重複領取）
      if ((latestInv[selectedOrbKey] || 0) <= 0) {
        return i.reply({ content: `❌ 你的 **${orbCfg.orbName}** 數量不足，無法完成兌換！`, ephemeral: true });
      }

      try {
        isClaimed = true;
        await i.deferUpdate();

        // 1. 正式扣除 1 顆寶珠
        const afterInv = inventoryDB.addTicket(userId, selectedOrbKey, -1);

        // 2. 生成全服唯一的 6 碼短代碼
        const targetCard = droppedCards.at(cardIndex);
        const realCharacterName = targetCard.characterName || targetCard.name || '未知角色';
        const cardsCol = mongoose.connection.db.collection('cards');

        let uniquePlayerCode = generateShortCode();
        let isCodeDup = await cardsCol.findOne({ code: uniquePlayerCode });
        while (isCodeDup) {
          uniquePlayerCode = generateShortCode();
          isCodeDup = await cardsCol.findOne({ code: uniquePlayerCode });
        }

        // 3. 寫入 Card 資料庫（完全對齊 drop 的欄位格式，SSS 卡自動賦予天賦）
        const newOwnedCard = new Card({
          name: realCharacterName,
          series: targetCard.series || '經典動漫',
          version: '1',
          imageUrl: targetCard.imageUrl,
          cardId: `${targetCard.cloudinaryPublicId}_${targetCard.cardNumber}`,
          rarity: orbCfg.rarityNum,
          quality: 4,
          ownerId: userId,
          code: uniquePlayerCode,
          battleData: generateCardTalent(orbCfg.code)
        });

        await newOwnedCard.save();
        collector.stop('claimed');

        // 更新按鈕狀態（標示已領取哪一張，其餘反灰）
        const doneRow = new ActionRowBuilder();
        for (let idx = 0; idx < 3; idx++) {
          doneRow.addComponents(
            new ButtonBuilder()
              .setCustomId(`merc_done_${idx}`)
              .setLabel(idx === cardIndex ? `✅ 已選擇第 ${idx + 1} 張` : `未選擇 ${idx + 1}`)
              .setStyle(idx === cardIndex ? ButtonStyle.Success : ButtonStyle.Secondary)
              .setDisabled(true)
          );
        }

        await interaction.editReply({
          content:
            `🎉 交易完成！已消耗 **${orbCfg.orbName} x1**（剩餘 \`${afterInv[selectedOrbKey] || 0}\` 顆）\n` +
            `領主 **${lordName}** 獲得了 **${realCharacterName}**（\`${orbCfg.code}\` / NO.${String(targetCard.cardNumber).padStart(5, '0')} / 編號：\`${uniquePlayerCode}\`）！`,
          components: Array.of(doneRow)
        });
      } catch (err) {
        console.error('傭兵協會發卡失敗:', err);
        isClaimed = false;
        return interaction.followUp({ content: '⚠️ 發放卡片時發生錯誤，請稍後再試。', ephemeral: true });
      }
    }
  });

  // 超時未選卡：因為還沒扣寶珠，直接關閉按鈕並安心提示玩家
  collector.on('end', async (_, reason) => {
    if (!isClaimed && reason === 'time') {
      try {
        await interaction.editReply({
          content: '⌛ 委託操作已超時，本次未選擇任何卡片，**你的魔物寶珠並未被扣除**。',
          components: Array.of()
        });
      } catch {}
    }
  });
};
