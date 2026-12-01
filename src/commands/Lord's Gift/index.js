import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { inventoryDB } from '../../database/inventoryDB.js';
import { territoryDB } from '../../database/territoryDB.js';

export const command = new SlashCommandBuilder()
    .setName('領主賀禮')
    .setDescription('領取新手專屬禮包（限領一次）');

export const action = async (interaction) => {
    const userId = interaction.user.id;

    // 1. 取得玩家資料（territoryDB.get 若無資料會自動幫新玩家初始化）
    const userTerritory = territoryDB.get(userId);
    const dbInventory = inventoryDB.get(userId);

    // 2. 檢查是否已經領取過新手禮包
    if (userTerritory.hasClaimedStarterPack) {
        return interaction.reply({
            content: '⚠️ 你已經領取過「領主賀禮」了，每位領主限領一次喔！',
            ephemeral: true
        });
    }

    // 3. 發放獎勵：1,000,000 金幣、50 SSS寶珠、50 SSR寶珠
    // 使用 territoryDB.update 更新金幣與領取狀態
    territoryDB.update(userId, {
        gold: (userTerritory.gold || 0) + 1000000,
        hasClaimedStarterPack: true
    });

    // 更新背包寶珠數量（⚠️ 若 inventoryDB 也是用 .update 寫法如下；若是 .addItem 請替換）
    inventoryDB.update(userId, {
        ssr_orb: (dbInventory.ssr_orb || 0) + 50,
        sss_orb: (dbInventory.sss_orb || 0) + 50
    });

    // 4. 建立回覆卡片 (Embed)
    const memberName = interaction.member ? interaction.member.displayName : interaction.user.username;
    const giftEmbed = new EmbedBuilder()
        .setColor('#FFD700')
        .setTitle('🎁 領主賀禮 — 新手專屬禮包')
        .setDescription(`恭喜 **${memberName}** 成功領取新手賀禮！祝你在領地發展順利！`)
        .addFields(
            { name: '💰 金幣', value: `+ 1,000,000`, inline: true },
            { name: '🔮 SSS 寶珠', value: `+ 50`, inline: true },
            { name: '🔮 SSR 寶珠', value: `+ 50`, inline: true }
        )
        .setFooter({ text: '此禮包每位玩家限領一次' })
        .setTimestamp();

    await interaction.reply({ embeds: [giftEmbed] });
};
