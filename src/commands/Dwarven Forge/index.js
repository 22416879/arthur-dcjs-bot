// src/commands/Dwarven Forge/index.js
import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} from 'discord.js';
import { inventoryDB } from '../../database/inventoryDB.js'; // 1. 引入真實背包資料庫

const DWARF_RUMORS = [
  '「聽說圓桌騎士蘭斯洛特最近常在深夜去酒館買醉，好像是為了某位貴族小姐……」',
  '「前陣子有人在虎級地下城深處發現了古代龍族留下的秘銀礦脈，可惜沒人活著帶出來。」',
  '「偷偷告訴你，亞瑟王的聖劍其實每隔半年都要送來我這兒保養一次，不然也會生鏽的！」',
  '「公會櫃檯那位小姐看似溫柔，其實年輕時曾單槍匹馬討伐過鬼級魔物呢！」',
  '「最近黑市裡流傳著一批假冒的 SSR 招募券，老闆你換東西時可要睜大眼睛啊！」'
];

// 修正：加上 [0] 才會正確取得 "2026-11-26" 字串
function getTodayString() {
  return new Date().toISOString().split('T')[0];
}

export const command = new SlashCommandBuilder()
  .setName('德瓦夫鐵匠鋪')
  .setDescription('前往德瓦夫鐵匠鋪購買武器或打聽消息');

export const action = async (interaction) => {
  const userId = interaction.user.id;
  const lordName = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

  // 2. 從真實的 JSON 資料庫讀取玩家數據（若無欄位則給予預設值）
  const dbInventory = inventoryDB.get(userId);
  if (dbInventory.weapon === undefined) dbInventory.weapon = 0;
  if (!dbInventory.forgeBuff) {
    dbInventory.forgeBuff = { remainingBattles: 0, bonus: { hp: 100, atk: 20, def: 20 } };
  }

  const mainEmbed = new EmbedBuilder()
    .setColor(0xd35400)
    .setTitle('🔨 德瓦夫鐵匠鋪')
    .setDescription('「本店乃卡梅洛最好的鐵匠舖子，由我德瓦夫出馬，包老闆滿意！敢問老闆今日是來？」')
    .setFooter({ text: '鍛造武器可用於公會強化卡片 ｜ 打聽消息每日限一次' })
    .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1795783875/%E5%BE%B7%E7%93%A6%E5%A4%AB.jpg');

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('forge_buy_weapon')
      .setLabel('1. 憑券購買武器')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('forge_rumor')
      .setLabel('2. 打聽小道消息')
      .setStyle(ButtonStyle.Success)
  );

  const response = await interaction.reply({
    embeds: [mainEmbed],
    components: [row],
    fetchReply: true
  });

  const collector = response.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    idle: 60_000
  });

  collector.on('collect', async (i) => {
    // 每次點擊時重新抓取最新背包數據，避免連點或跨指令不同步
    const currentInv = inventoryDB.get(userId);
    const currentCTickets = currentInv.c_ticket || 0;

    // ==========================================
    // 選項 1：憑券購買武器（10 張 C 級招募券 = 1 把武器）
    // ==========================================
    if (i.customId === 'forge_buy_weapon') {
      const cost = 50;
      if (currentCTickets < cost) {
        return i.update({
          content: `❌ 德瓦夫搖了搖頭：「老闆，打造一把好武器需要 **${cost} 張 C 級招募券**，你目前只有 **${currentCTickets}** 張啊！」`,
          embeds: [],
          components: []
        });
      }

      // 扣除 C 券並增加武器，寫回 JSON 資料庫
            // 扣除 C 券並增加武器，寫回 JSON 資料庫
      inventoryDB.addTicket(userId, 'c_ticket', -cost);
      const updatedInv = inventoryDB.addTicket(userId, 'weapon', 1);

      const buyEmbed = new EmbedBuilder()
        .setColor(0x2ecc71)
        .setTitle('⚔️ 武器鍛造完成！')
        .setDescription(`德瓦夫擦了擦汗：「拿去吧老闆！這是剛出爐的精鋼武器！」\n\n消耗：**C 級招募券 x${cost}**（剩餘 ${updatedInv.c_ticket} 張）\n目前持有武器：**${updatedInv.weapon}** 把（可前往 \`/guild\` 強化卡片）`);

      return i.update({ embeds: [buyEmbed], components: [] });
    }

    // ==========================================
    // 選項 2：打聽小道消息（每日限一次，全卡片暫時加成 3 場）
    // ==========================================
    if (i.customId === 'forge_rumor') {
      const today = getTodayString();
const IS_TESTING = true; // 🔥 測試時設為 true（無限次），正式上線改回 false（一日一次）
      if (currentInv.lastRumorDate === today) {
        return i.update({
          content: '🍺 德瓦夫喝了一口麥酒：「老闆，今天的消息都跟你說光啦！明天再來找我聊聊吧！」',
          embeds: [],
          components: []
        });
      }

         const randomRumor = DWARF_RUMORS[Math.floor(Math.random() * DWARF_RUMORS.length)];
      inventoryDB.update(userId, {
        lastRumorDate: today,
        forgeBuff: {
          remainingBattles: 3,
          bonus: { hp: 100, atk: 20, def: 20 }
        }
      });


      const rumorEmbed = new EmbedBuilder()
        .setColor(0xf1c40f)
        .setTitle('🍺 鐵匠鋪的秘聞')
        .setDescription(`德瓦夫湊近壓低聲音說道：\n> ${randomRumor}\n\n✨ **領主 ${lordName} 增廣了見聞，領導力提升！**\n🛡️ **增益效果**：接下來 **3 場** 地下城戰鬥，全出戰卡片 **HP +100 / ATK +20 / DEF +20**！`);

      return i.update({ embeds: [rumorEmbed], components: [] });
    }
  });

  collector.on('end', (_, reason) => {
    if (reason === 'idle') {
      interaction.editReply({ content: '🔨 德瓦夫轉身繼續打鐵去了（操作逾時）。', components: [] }).catch(() => {});
    }
  });
};
