import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle
} from 'discord.js';
import { MongoClient } from 'mongodb';
import { inventoryDB } from '../../database/inventoryDB.js';
import { territoryDB } from '../../database/territoryDB.js'; // ✅ 引入內政領地資料庫工具

// 連接 MongoDB 讀取五大加護圖鑑與同步紀錄
const mongoUri = process.env.MONGO_URI;
const client = new MongoClient(mongoUri);
let cachedDb = null;

async function getCardBotDb() {
  if (!cachedDb) {
    await client.connect();
    cachedDb = client.db('card_bot_db');
  }
  return cachedDb;
}

// 🧙‍♂️ 賢者之家：五大加護種類與混合定價設定
const BLESSING_CATALOG = {
  background: {
    label: '背圖加護',
    emoji: '🖼️',
    collection: 'backgrounds',
    goldCost: 80000,
    ticketKey: 'sss_ticket',
    ticketName: 'SSS 招募券',
    ticketCost: 1,
    desc: '改變卡牌背後的時空結界與背景畫卷'
  },
  frame: {
    label: '邊框加護',
    emoji: '💠',
    collection: 'frames',
    goldCost: 65000,
    ticketKey: 'ssr_ticket',
    ticketName: 'SSR 招募券',
    ticketCost: 4,
    desc: '賦予卡牌主體精緻的魔導邊框'
  },
  effect: {
    label: '特效加護',
    emoji: '✨',
    collection: 'effects',
    goldCost: 50000,
    ticketKey: 'ssr_ticket',
    ticketName: 'SSR 招募券',
    ticketCost: 3,
    desc: '在卡面上凝聚流動的元素粒子與光輝'
  },
  outside_frame: {
    label: '外框加護',
    emoji: '⚜️',
    collection: 'outside_frames',
    goldCost: 40000,
    ticketKey: 'ssr_ticket',
    ticketName: 'SSR 招募券',
    ticketCost: 2,
    desc: '超越卡界之外的輪廓裝飾'
  },
  wing: {
    label: '翅膀加護',
    emoji: '🕊️',
    collection: 'wings',
    goldCost: 30000,
    ticketKey: 'sr_ticket',
    ticketName: 'SR 招募券',
    ticketCost: 5,
    desc: '張開象徵神聖與力量的榮耀之翼'
  }
};


export const command = new SlashCommandBuilder()
  .setName('一處不起眼的角落裡的老房子')
  .setDescription('造訪卡梅洛賢者之家，消耗金幣與招募券求取加護');
// 🔍 精準讀取玩家內政金幣、招募券與已擁有加護
function getPlayerAssets(userId) {
  const inv = inventoryDB.get(userId);
  const tData = territoryDB.get(userId);

  return {
    inv,
    tData,
    gold: tData.gold || 0,
    sr_ticket: inv.sr_ticket || 0,
    ssr_ticket: inv.ssr_ticket || 0,
    sss_ticket: inv.sss_ticket || 0,
    ownedBlessings: inv.ownedBlessings || []
  };
}

export const action = async (interaction) => {
  await interaction.deferReply();

  const db = await getCardBotDb();
  const userId = interaction.user.id;
  const memberName = interaction.member ? interaction.member.displayName : interaction.user.username;

  let assets = getPlayerAssets(userId);

  const createWelcomeEmbed = (data) => {
    return new EmbedBuilder()
      .setColor('#9B59B6')
      .setTitle('🔮 賢者梅林之家 — 秘法加護')
            .setDescription(
        `「年輕人 **${memberName}**，\n` +
        `特地跑來這偏僻地方找我這個老頭子，所為何事啊。」\n\n` +
        `> *「原來是來要加護的啊，這麼說你就是小亞瑟的接班人之一囉。你可知曉，索要加護可是需要支付老頭子些代價的，畢竟老頭子可不是做慈善的，霍霍霍~。」*\n\n` +
        `**💰 領主目前持有資源：**\n` +
        `> 🪙 領地金幣：**${data.gold.toLocaleString()}**\n` +
        `> 🎟️ 招募券庫存：SR \`${data.sr_ticket}\` 張 ｜ SSR \`${data.ssr_ticket}\` 張 ｜ SSS \`${data.sss_ticket}\` 張`
      )

      .addFields(
        { name: '🖼️ 背圖加護', value: '80,000 金幣 + 1 張 SSS 券', inline: true },
        { name: '💠 邊框加護', value: '65,000 金幣 + 4 張 SSR 券', inline: true },
        { name: '✨ 特效加護', value: '50,000 金幣 + 3 張 SSR 券', inline: true },
        { name: '⚜️ 外框加護', value: '40,000 金幣 + 2 張 SSR 券', inline: true },
        { name: '🕊️ 翅膀加護', value: '30,000 金幣 + 5 張 SR 券', inline: true }
      )
            .setFooter({ text: '請從下方選單選擇欲瀏覽的加護種類' })
            .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1796194992/%E6%A2%85%E6%9E%97.jpg');

  };

  const categorySelect = new StringSelectMenuBuilder()
    .setCustomId('merlin_select_category')
    .setPlaceholder('選擇要查看的加護種類...')
    .addOptions(
      Object.entries(BLESSING_CATALOG).map(([key, info]) => ({
        label: `${info.label} (${info.goldCost.toLocaleString()}金 + ${info.ticketCost}張${info.ticketName})`,
        description: info.desc,
        value: key,
        emoji: info.emoji
      }))
    );

  const row1 = new ActionRowBuilder().addComponents(categorySelect);

  const response = await interaction.editReply({
    embeds: [createWelcomeEmbed(assets)],
    components: [row1]
  });

  const collector = response.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    time: 180000
  });

  let currentCategoryKey = null;
  let currentItems = [];
    let selectedItemCode = null;
  let currentPage = 0;
  const ITEMS_PER_PAGE = 10; // ✅ 每頁固定顯示 10 個

  // 📄 產生「加護清單 + 當頁選單 + 上下頁按鈕」的輔助函式
  const buildCategoryPagePayload = (catKey, items, page, userAssets) => {
    const catInfo = BLESSING_CATALOG[catKey];
    const totalPages = Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE));
    const safePage = Math.min(Math.max(0, page), totalPages - 1);

    const startIdx = safePage * ITEMS_PER_PAGE;
    const pageItems = items.slice(startIdx, startIdx + ITEMS_PER_PAGE);

    const listText = pageItems.map((item, idx) => {
      const isOwned = userAssets.ownedBlessings.includes(item.code);
      const statusTag = isOwned ? '✅ `已擁有`' : '🛒 `可兌換`';
      return `**${startIdx + idx + 1}.** ${item.name} \`[${item.code}]\` — ${statusTag}`;
    }).join('\n');

    const listEmbed = new EmbedBuilder()
      .setColor('#3498DB')
      .setTitle(`${catInfo.emoji} 賢者清單 — ${catInfo.label}`)
      .setDescription(
        `**單件兌換價格：** 🪙 **${catInfo.goldCost.toLocaleString()}** 金幣 ＋ 🎟️ **${catInfo.ticketCost}** 張 **${catInfo.ticketName}**\n` +
        `**你的目前資產：** 🪙 ${userAssets.gold.toLocaleString()} 金幣 ｜ 🎟️ ${userAssets[catInfo.ticketKey]} 張 ${catInfo.ticketName}\n\n` +
        `📜 **可購買清單（共 ${items.length} 款｜第 ${safePage + 1} / ${totalPages} 頁）：**\n${listText}`
      )
      .setFooter({ text: '請在下方選單挑選款式預覽，或點擊按鈕切換頁數' });

    const itemSelect = new StringSelectMenuBuilder()
      .setCustomId('merlin_select_item')
      .setPlaceholder(`挑選第 ${safePage + 1} 頁的 ${catInfo.label} 進行預覽...`)
      .addOptions(
        pageItems.map((item) => {
          const isOwned = userAssets.ownedBlessings.includes(item.code);
          return {
            label: `${item.name} [${item.code}]`,
            description: isOwned ? '已擁有此加護' : `花費 ${catInfo.goldCost.toLocaleString()} 金幣 + ${catInfo.ticketCost} 張 ${catInfo.ticketName}`,
            value: item.code,
            emoji: isOwned ? '✅' : catInfo.emoji
          };
        })
      );

    const row2 = new ActionRowBuilder().addComponents(itemSelect);

    const prevBtn = new ButtonBuilder()
      .setCustomId('merlin_page_prev')
      .setLabel('◀ 上一頁')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage === 0);

    const pageIndicator = new ButtonBuilder()
      .setCustomId('merlin_page_info')
      .setLabel(`第 ${safePage + 1} / ${totalPages} 頁`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true);

    const nextBtn = new ButtonBuilder()
      .setCustomId('merlin_page_next')
      .setLabel('下一頁 ▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= totalPages - 1);

    const row3 = new ActionRowBuilder().addComponents(prevBtn, pageIndicator, nextBtn);

    return {
      content: null,
      embeds: [listEmbed],
      components: [row1, row2, row3],
      safePage
    };
  };

  collector.on('collect', async (i) => {
    // 每次互動即時同步最新金幣與招募券數量
    assets = getPlayerAssets(userId);

    // 1️⃣ 選擇加護種類 -> 重置為第 1 頁並顯示前 10 項
    if (i.customId === 'merlin_select_category') {
      currentCategoryKey = i.values[0];
      const catInfo = BLESSING_CATALOG[currentCategoryKey];
      selectedItemCode = null;
      currentPage = 0;

      currentItems = await db.collection(catInfo.collection).find({}).toArray();

      if (currentItems.length === 0) {
        return i.update({
          content: `⚠️ 目前賢者之家尚未收錄任何【${catInfo.label}】素材！`,
          embeds: [],
          components: [row1]
        });
      }

      const payload = buildCategoryPagePayload(currentCategoryKey, currentItems, currentPage, assets);
      currentPage = payload.safePage;
      await i.update({ content: payload.content, embeds: payload.embeds, components: payload.components });
    }

    // 🔄 點擊上一頁 / 下一頁按鈕
    else if (i.customId === 'merlin_page_prev' || i.customId === 'merlin_page_next') {
      if (!currentCategoryKey || currentItems.length === 0) return;

      if (i.customId === 'merlin_page_prev') currentPage--;
      if (i.customId === 'merlin_page_next') currentPage++;

      selectedItemCode = null;
      const payload = buildCategoryPagePayload(currentCategoryKey, currentItems, currentPage, assets);
      currentPage = payload.safePage;
      await i.update({ content: payload.content, embeds: payload.embeds, components: payload.components });
    }
    // 2️⃣ 選擇具體款式 -> 預覽圖片與顯示購買按鈕
    else if (i.customId === 'merlin_select_item') {
      selectedItemCode = i.values[0];
      const catInfo = BLESSING_CATALOG[currentCategoryKey];
      const targetItem = currentItems.find((item) => item.code === selectedItemCode);

      if (!targetItem) return;

      const isOwned = assets.ownedBlessings.includes(targetItem.code);
      const userTickets = assets[catInfo.ticketKey];
      const canAfford = assets.gold >= catInfo.goldCost && userTickets >= catInfo.ticketCost;

      const previewEmbed = new EmbedBuilder()
        .setColor(isOwned ? '#2ECC71' : '#F1C40F')
        .setTitle(`${catInfo.emoji} 加護預覽：${targetItem.name}`)
        .setDescription(
          `> **專屬代碼：** \`${targetItem.code}\`\n` +
          `> **加護類型：** ${catInfo.label}\n` +
          `> **所需代價：** 🪙 **${catInfo.goldCost.toLocaleString()}** 金幣 ＋ 🎟️ **${catInfo.ticketCost}** 張 **${catInfo.ticketName}**\n` +
          `> **持有狀態：** ${isOwned ? '✅ 您已擁有此加護' : (canAfford ? '🟢 資源充足，可立即祈願兌換' : '🔴 金幣或招募券不足')}`
        )
        .setImage(targetItem.imageUrl)
        .setFooter({ text: '確認款式無誤後，點擊下方按鈕即可完成加護儀式' });

      const buyButton = new ButtonBuilder()
        .setCustomId('merlin_confirm_buy')
        .setLabel(isOwned ? '已擁有此加護' : (canAfford ? '確認支付並取得加護' : '金幣或招募券不足'))
        .setStyle(isOwned ? ButtonStyle.Secondary : (canAfford ? ButtonStyle.Success : ButtonStyle.Danger))
        .setDisabled(isOwned || !canAfford);

      const backButton = new ButtonBuilder()
        .setCustomId('merlin_back_to_list')
        .setLabel('↩ 返回當頁清單')
        .setStyle(ButtonStyle.Secondary);

      const row2 = i.message.components[1]; // 保留當頁款式選單
      const row3 = new ActionRowBuilder().addComponents(buyButton, backButton);

      await i.update({ embeds: [previewEmbed], components: [row1, row2, row3] });
    }

    // ↩ 點擊返回當頁清單
    else if (i.customId === 'merlin_back_to_list') {
      if (!currentCategoryKey || currentItems.length === 0) return;
      const payload = buildCategoryPagePayload(currentCategoryKey, currentItems, currentPage, assets);
      await i.update({ content: payload.content, embeds: payload.embeds, components: payload.components });
    }

    // 3️⃣ 確認購買 -> 精準扣除內政金幣與背包招募券，並寫入加護清單
    // （⬇️ 這裡直接接著你原本的 else if (i.customId === 'merlin_confirm_buy') 即可！）


    // 3️⃣ 確認購買 -> 精準扣除內政金幣與背包招募券，並寫入加護清單
    else if (i.customId === 'merlin_confirm_buy') {
      const catInfo = BLESSING_CATALOG[currentCategoryKey];
      const targetItem = currentItems.find((item) => item.code === selectedItemCode);

      if (!targetItem) return;

      if (assets.ownedBlessings.includes(targetItem.code)) {
        return i.reply({ content: '⚠️ 你已經擁有這個加護囉！', ephemeral: true });
      }

      const userTickets = assets[catInfo.ticketKey];
      if (assets.gold < catInfo.goldCost || userTickets < catInfo.ticketCost) {
        return i.reply({ content: '❌ 你的金幣或招募券數量不足，無法完成儀式！', ephemeral: true });
      }

      // ✅ 1. 使用 inventoryDB.addTicket 扣除對應招募券
      inventoryDB.addTicket(userId, catInfo.ticketKey, -catInfo.ticketCost);

      // ✅ 2. 扣除內政系統領地金幣（支援 territoryDB.update 或直接寫入 tData.gold）
      const newGold = assets.gold - catInfo.goldCost;
      if (typeof territoryDB.update === 'function') {
        territoryDB.update(userId, { gold: newGold });
      } else if (typeof territoryDB.save === 'function') {
        assets.tData.gold = newGold;
        territoryDB.save(userId, assets.tData);
      } else {
        // 若 territoryDB 僅有 get 且直接回傳參照或需手動更新，嘗試呼叫 addGold 或備援寫入
        if (typeof territoryDB.addGold === 'function') {
          territoryDB.addGold(userId, -catInfo.goldCost);
        } else {
          assets.tData.gold = newGold;
        }
      }

      // ✅ 3. 將購買的加護寫入玩家背包 JSON（方便後續裝備指令直接讀取）
      const updatedOwnedCodes = [...assets.ownedBlessings, targetItem.code];
      const currentBlessingsMap = assets.inv.blessings || {
        background: [],
        frame: [],
        effect: [],
        outside_frame: [],
        wing: []
      };
      currentBlessingsMap[currentCategoryKey] = [
        ...(currentBlessingsMap[currentCategoryKey] || []),
        {
          code: targetItem.code,
          name: targetItem.name,
          imageUrl: targetItem.imageUrl,
          acquiredAt: new Date().toISOString()
        }
      ];

      inventoryDB.update(userId, {
        ownedBlessings: updatedOwnedCodes,
        blessings: currentBlessingsMap
      });

      // ✅ 4. 同步備份一份到 MongoDB users 集合
      await db.collection('users').updateOne(
        { userId },
        {
          $addToSet: {
            ownedBlessings: targetItem.code,
            [`blessings.${currentCategoryKey}`]: {
              code: targetItem.code,
              name: targetItem.name,
              imageUrl: targetItem.imageUrl,
              acquiredAt: new Date()
            }
          }
        },
        { upsert: true }
      );

      const successEmbed = new EmbedBuilder()
        .setColor('#2ECC71')
        .setTitle('✨ 賢者加護儀式完成！')
        .setDescription(
          `梅林揮動法杖，將 **【${targetItem.name}】**（\`${targetItem.code}\`）的秘法印記烙印在你的領主徽章上！\n\n` +
          `**💸 本次消耗：** 🪙 ${catInfo.goldCost.toLocaleString()} 金幣、🎟️ ${catInfo.ticketCost} 張 ${catInfo.ticketName}\n` +
          `**📦 剩餘資產：** 🪙 ${newGold.toLocaleString()} 金幣、🎟️ ${userTickets - catInfo.ticketCost} 張 ${catInfo.ticketName}`
        )
        .setThumbnail(targetItem.imageUrl);

      await i.update({ embeds: [successEmbed], components: [row1] });
    }
  });

  collector.on('end', () => {
    interaction.editReply({ components: [] }).catch(() => {});
  });
};
