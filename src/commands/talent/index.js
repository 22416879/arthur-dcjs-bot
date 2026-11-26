// src/commands/talent/index.js
import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import Card from '../../database/Card.js'; // 若你原本是用命名匯出，請改為 import { Card } from '../../database/Card.js';

export const command = new SlashCommandBuilder()
  .setName('查看天賦')
  .setDescription('查看指定 SSS 或 UR 卡片的隱藏戰鬥天賦與能力值')
  .addStringOption((option) =>
    option
      .setName('卡片編號')
      .setDescription('請輸入卡片的專屬編號（例如：A1B2C）')
      .setRequired(true)
  );

export const action = async (interaction) => {
  // 設定為僅自己可見，保護卡片天賦隱私
  await interaction.deferReply();

  const userId = interaction.user.id;
  const rawInput = interaction.options.getString('卡片編號').trim();
  // 自動相容玩家輸入時有沒有加 '#' 或大小寫差異
  const cleanCode = rawInput.replace(/^#/, '');
  const upperCode = cleanCode.toUpperCase();

  try {
    // 查詢屬於該玩家的指定卡片
    const card = await Card.findOne({
      ownerId: userId,
      code: { $in: [cleanCode, upperCode, `#${cleanCode}`, `#${upperCode}`] }
    });

    if (!card) {
      return interaction.editReply('❌ 找不到這張卡片，請確認編號是否輸入正確，或該卡片是否在你背包中。');
    }

    // 判斷是否為 SSS / UR 且已生成天賦資料
    if (!card.battleData) {
      return interaction.editReply(`ℹ️ **${card.name}**（\`${card.code}\`）並未覺醒戰鬥天賦（僅 **SSS** 與 **UR** 級卡片擁有天賦）。`);
    }

    const { talentId, maxEnhance, usedEnhance, hp, atk, def } = card.battleData;
    const remaining = Math.max(0, maxEnhance - usedEnhance);

    const embed = new EmbedBuilder()
      .setColor(0x9b59b6)
      .setTitle(`🔮 隱藏天賦鑑定 — ${card.name}`)
      .setDescription(`卡片編號：\`${card.code}\` ｜ 天賦序號：**\`${talentId}\`**`)
      .addFields(
        {
          name: '✨ 天賦強化潛力',
          value: `已強化 **${usedEnhance}** 次 ／ 上限 **${maxEnhance}** 次（剩餘可強化 **${remaining}** 次）`,
          inline: false
        },
        { name: '❤️ 當前血量', value: `**${hp}**`, inline: true },
        { name: '⚔️ 當前攻擊', value: `**${atk}**`, inline: true },
        { name: '🛡️ 當前防禦', value: `**${def}**`, inline: true }
      )
      .setFooter({ text: '提示：可前往 /guild「卡梅洛冒險者公會」消耗武器進行強化' });

    return interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error('查詢天賦發生錯誤:', error);
    return interaction.editReply('⚠️ 查詢天賦時發生系統錯誤，請稍後再試。');
  }
};
