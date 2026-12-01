import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { inventoryDB } from '../../database/inventoryDB.js';
import { territoryDB } from '../../database/territoryDB.js';

// 🛠️ 測試開關：true = 無視領取限制，可無限次重複測試；false = 正式版（限領一次）
const TEST_MODE = false;

export const command = new SlashCommandBuilder()
    .setName('領主賀禮')
    .setDescription('領取新手專屬禮包（限領一次）');

export const action = async (interaction) => {
    const userId = interaction.user.id;

    // 1. 取得玩家資料
    const userTerritory = territoryDB.get(userId);
    const dbInventory = inventoryDB.get(userId);

    // 2. 檢查是否已經領取過（測試模式開啟時會自動跳過此檢查）
    if (!TEST_MODE && userTerritory.hasClaimedStarterPack) {
        return interaction.reply({
            content: '⚠️ 你已經領取過「領主賀禮」了，每位領主限領一次喔！',
            ephemeral: true
        });
    }

    // 3. 發放獎勵：1,000,000 金幣、50 SSS寶珠、50 SSR寶珠
    // 更新金幣與領取狀態（若為測試模式，不把狀態鎖死為 true，方便後續測試正式流程）
    territoryDB.update(userId, {
        gold: (userTerritory.gold || 0) + 1000000,
        hasClaimedStarterPack: TEST_MODE ? false : true
    });

    // 更新背包寶珠數量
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
        .setFooter({ 
            text: TEST_MODE ? '🛠️ 目前為測試模式（可重複領取）' : '此禮包每位玩家限領一次' 
        })
        .setTimestamp();

    await interaction.reply({ embeds: [giftEmbed] });
};
