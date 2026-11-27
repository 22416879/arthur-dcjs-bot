import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType
} from 'discord.js';
import Card from '../../database/Card.js';
import { FAVOR_TEST_MODE, getFavorabilityInfo } from '../../core/favorabilityConfig.js';

export const command = new SlashCommandBuilder()
  .setName('好感度')
  .setDescription('與持有的角色進行每日互動，培養好感度並提升羈絆必殺技機率')
  .addStringOption(option =>
    option.setName('card')
      .setDescription('請輸入卡片代碼 (如 2r87yy)、編號 (如 06817) 或角色名稱')
      .setRequired(true)
  );

const INTERACTION_SCRIPTS = {
  chat: {
    lines: [
      (name) => `💬 **${name}** 聽了你說的笑話，感到非常開心，對你更有好感了！`,
      (name) => `💬 你和 **${name}** 聊起了過往的趣事，兩人似乎更有默契了。`,
      (name) => `💬 **${name}** 托著下巴認真傾聽你的煩惱，並給了你一個淺淺的微笑，認真回應了你。`,
      (name) => `💬 聊到彼此喜歡的話題時，**${name}** 的眼睛亮了起來，話匣子完全停不下來！`
    ]
  },
  exercise: {
    lines: [
      (name) => `🏃 你與 **${name}** 一起在操場揮灑汗水，彼此的默契又更深了一層！`,
      (name) => `🏃 運動結束後，**${name}** 笑著遞給你一條毛巾，稱讚你的體能比想像中要更厲害呢！`,
      (name) => `🏃 你和 **${name}** 來了一場友誼賽跑，盡情揮灑汗水。`,
      (name) => `🏃 一起做完伸展操後，**${name}** 精神飽滿。`
    ]
  },
  game: {
    lines: [
      (name) => `🎮 你與 **${name}** 組隊通關了超高難度關卡，兩人興奮地擊掌慶祝！`,
      (name) => `🎮 **${name}** 在對戰中輸給了你，不服氣地喊著「再來一局！」`,
      (name) => `🎮 你故意讓了 **${name}** 一招，**${name}** 贏得勝利後十分開心。`,
      (name) => `🎮 兩人並肩坐在沙發上打電動，**${name}** 表情十分認真。`
    ]
  },
  walk: {
    lines: [
      (name) => `🚶 你帶著 **${name}** 逛遍了領地商店街，並一同品嘗了各項美食。`,
      (name) => `🚶 微風徐徐吹過，**${name}** 走在你的身旁。`,
      (name) => `🚶 你們在街角發現了一間隱藏版咖啡店，你和 **${name}** 決定進去嘗鮮！`,
      (name) => `🚶 夕陽西下時，**${name}** 停下腳步與你並肩看著晚霞，氣氛格外融洽。`
    ]
  },
  accompany: {
    lines: [
      (name) => `☕ 你泡了兩杯熱茶靜靜坐在 **${name}** 旁邊。`,
      (name) => `☕ 你們什麼話都沒說，只是安靜地待在一起。`,
      (name) => `☕ 你注意到 **${name}** 似乎有點想睡覺。`,
      (name) => `☕ 在寧靜的午後時光裡，**${name}** 和你就像是多年老友，無須言語卻自由自在。`
    ]
  }
};

function buildActionRows(disabled = false) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('favor_chat').setLabel('閒聊').setEmoji('💬').setStyle(ButtonStyle.Primary).setDisabled(disabled),
    new ButtonBuilder().setCustomId('favor_exercise').setLabel('運動').setEmoji('🏃').setStyle(ButtonStyle.Primary).setDisabled(disabled),
    new ButtonBuilder().setCustomId('favor_game').setLabel('打遊戲').setEmoji('🎮').setStyle(ButtonStyle.Primary).setDisabled(disabled),
    new ButtonBuilder().setCustomId('favor_walk').setLabel('四處逛逛').setEmoji('🚶').setStyle(ButtonStyle.Primary).setDisabled(disabled),
    new ButtonBuilder().setCustomId('favor_accompany').setLabel('陪伴').setEmoji('☕').setStyle(ButtonStyle.Primary).setDisabled(disabled)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('favor_end').setLabel('結束互動').setEmoji('👋').setStyle(ButtonStyle.Secondary).setDisabled(disabled)
  );

  if (FAVOR_TEST_MODE) {
    row2.addComponents(
      new ButtonBuilder().setCustomId('favor_test_max').setLabel('測試：一鍵滿級').setEmoji('🧪').setStyle(ButtonStyle.Success).setDisabled(disabled),
      new ButtonBuilder().setCustomId('favor_test_reset').setLabel('測試：重置為LV.1').setEmoji('🔄').setStyle(ButtonStyle.Danger).setDisabled(disabled)
    );
  }

  return [row1, row2];
}
async function startInteractionSession(interaction, targetCard, todayStr, isFollowUp = false) {
  const userId = interaction.user.id;
  const displayTag = targetCard.code ? `[${targetCard.code}]` : `#${targetCard.cardId}`;
  const MAX_CLICKS = 7;

  const todayInteractedCount = await Card.countDocuments({
    ownerId: userId,
    lastFavorDate: todayStr
  });

  if (!FAVOR_TEST_MODE) {
    if (targetCard.lastFavorDate === todayStr) {
      const msg = `⏳ 你今天已經與 **${targetCard.name}** \`${displayTag}\` 互動過了，請明天再來培養感情吧！`;
      return isFollowUp
        ? interaction.followUp({ content: msg, ephemeral: true })
        : interaction.reply({ content: msg, ephemeral: true });
    }

    if (todayInteractedCount >= 10) {
      const msg = `😴 領主今天已經陪伴了 **10 / 10 位**夥伴，精力耗盡啦！請明天午夜 12:00 後再繼續培養感情吧！`;
      return isFollowUp
        ? interaction.followUp({ content: msg, ephemeral: true })
        : interaction.reply({ content: msg, ephemeral: true });
    }
  }

  const initLevel = targetCard.favorLevel || 1;
  const initInfo = getFavorabilityInfo(initLevel);
  const modeTag = FAVOR_TEST_MODE ? ' 🧪【測試模式】' : '';

  const welcomeEmbed = new EmbedBuilder()
    .setColor(0xFFA500)
    .setTitle(`💕 準備與 ${targetCard.name} 互動${modeTag}`)
    .setThumbnail(targetCard.imageUrl)
    .setDescription(
      `你來到了 **${targetCard.name}** \`${displayTag}\` 的身邊。\n` +
      `請選擇想要進行的互動方式（**第 1 次互動**將計入今日好感度升級進度）：\n\n` +
      `• **當前關係**：LV.${initLevel}【${initInfo.name}】\n` +
      `• **今日已互動夥伴**：${todayInteractedCount} / 10 位\n` +
      `• **本次可互動次數**：${MAX_CLICKS} 次`
    )
    .setFooter({ text: '每位角色每日限升 1 次好感 • 每日最多互動 10 位角色' });

  const replyPayload = {
    embeds: [welcomeEmbed],
    components: buildActionRows(false)
  };

  // 🔥 修正 1：移除 deprecated 的 fetchReply: true，改用標準 fetchReply() 消除警告
  let sessionMsg;
  if (isFollowUp) {
    sessionMsg = await interaction.followUp(replyPayload);
  } else {
    await interaction.reply(replyPayload);
    sessionMsg = await interaction.fetchReply();
  }

  let clickCount = 0;
  let hasGrantedExp = false;
  let leveledUpThisSession = false;

  const collector = sessionMsg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    filter: (i) => i.user.id === userId,
    time: 90_000
  });

  collector.on('collect', async (btnInt) => {
    if (btnInt.customId === 'favor_end') {
      collector.stop('user_ended');
      const endEmbed = EmbedBuilder.from(btnInt.message.embeds[0])
        .setColor(0x95A5A6)
        .setFooter({ text: `本次互動已結束（共互動 ${clickCount} 次）` });

      return btnInt.update({
        content: `👋 你結束了與 **${targetCard.name}** 的互動，期待下次再見！`,
        embeds: [endEmbed],
        components: []
      });
    }

    if (FAVOR_TEST_MODE && (btnInt.customId === 'favor_test_max' || btnInt.customId === 'favor_test_reset')) {
      const freshCard = await Card.findById(targetCard._id);
      if (!freshCard) return;

      if (btnInt.customId === 'favor_test_max') {
        freshCard.favorLevel = 5;
        freshCard.favorExp = 0;
      } else {
        freshCard.favorLevel = 1;
        freshCard.favorExp = 0;
        freshCard.lastFavorDate = null;
        hasGrantedExp = false;
        clickCount = 0;
      }

      await freshCard.save();
      targetCard.favorLevel = freshCard.favorLevel;
      targetCard.favorExp = freshCard.favorExp;

      const info = getFavorabilityInfo(freshCard.favorLevel);
      const testEmbed = new EmbedBuilder()
        .setColor(0x2ECC71)
        .setTitle(`🧪 測試數值已套用：${targetCard.name}`)
        .setThumbnail(targetCard.imageUrl)
        .setDescription(
          `已將 **${targetCard.name}** \`${displayTag}\` 調整為：\n\n` +
          `• **當前關係**：LV.${freshCard.favorLevel}【${info.name}】\n` +
          `• **羈絆必殺機率**：**${Math.round(info.bondChance * 100)}%**`
        );

      return btnInt.update({
        content: btnInt.customId === 'favor_test_max'
          ? '✅ 已一鍵升至滿級！現在可以去冒險者公會測試 50% 羈絆必殺技了！'
          : '🔄 已重置為 LV.1 且清除今日冷卻！',
        embeds: [testEmbed],
        components: buildActionRows(false)
      });
    }

    const actionKey = btnInt.customId.replace('favor_', '');
    const script = INTERACTION_SCRIPTS[actionKey];
    if (!script) return;

    if (!hasGrantedExp) {
      const freshCard = await Card.findById(targetCard._id);
      const latestCount = await Card.countDocuments({ ownerId: userId, lastFavorDate: todayStr });

      if (!FAVOR_TEST_MODE && (!freshCard || freshCard.lastFavorDate === todayStr || latestCount >= 10)) {
        collector.stop('limit_reached');
        return btnInt.update({
          content: `⚠️ 無法完成互動：該角色今日已互動過，或你已達到今日 **10 位角色**上限！`,
          embeds: [],
          components: []
        });
      }

      if (freshCard) {
        const curLvl = freshCard.favorLevel || 1;
        freshCard.lastFavorDate = todayStr;

        if (curLvl < 5) {
          freshCard.favorLevel = curLvl;
          freshCard.favorExp = (freshCard.favorExp || 0) + 1;
          const cfg = getFavorabilityInfo(freshCard.favorLevel);

          if (freshCard.favorExp >= cfg.reqCount) {
            freshCard.favorLevel += 1;
            freshCard.favorExp = 0;
            leveledUpThisSession = true;
          }
        }

        await freshCard.save();
        targetCard.favorLevel = freshCard.favorLevel;
        targetCard.favorExp = freshCard.favorExp;
      }
      hasGrantedExp = true;
    }

    clickCount += 1;
    const randomLine = script.lines[Math.floor(Math.random() * script.lines.length)](targetCard.name);

    const curLvl = targetCard.favorLevel || 1;
    const newConfig = getFavorabilityInfo(curLvl);
    const progressText = curLvl >= 5
      ? 'MAX（已達最高羈絆）'
      : `${targetCard.favorExp || 0} / ${newConfig.reqCount} 次`;

    const updatedTodayCount = Math.min(10, todayInteractedCount + 1);
    const isMaxClicks = clickCount >= MAX_CLICKS;

    const statusEmbed = new EmbedBuilder()
      .setColor(leveledUpThisSession ? 0xFF69B4 : 0xFFA500)
      .setTitle(
        leveledUpThisSession
          ? `🎉 羈絆突破！與 ${targetCard.name} 邁向【${newConfig.name}】！`
          : `💕 與 ${targetCard.name} 的互動時光${modeTag}`
      )
      .setThumbnail(targetCard.imageUrl)
      .setDescription(
        `${randomLine}\n\n` +
        `• **當前關係**：LV.${curLvl}【${newConfig.name}】\n` +
        `• **升級進度**：${progressText}（今日已計入 ✅）\n` +
        `• **羈絆必殺機率**：**${Math.round(newConfig.bondChance * 100)}%**（無視防禦＋必定暴擊，每場限 1 次）\n` +
        `• **今日已互動角色**：${updatedTodayCount} / 10 位`
      );

    if (isMaxClicks) {
      collector.stop('max_clicks');
      statusEmbed.setFooter({ text: `已達單次互動上限（7 / 7 次）` });

      return btnInt.update({
        content: `💤 **${targetCard.name}** 需要休息了，領主先去處理公務吧！`,
        embeds: [statusEmbed],
        components: []
      });
    }

    statusEmbed.setFooter({ text: `本輪互動次數：${clickCount} / ${MAX_CLICKS} 次 • 可繼續互動或點擊結束` });

    return btnInt.update({
      content: null,
      embeds: [statusEmbed],
      components: buildActionRows(false)
    });
  });

  collector.on('end', async (_, reason) => {
    if (reason === 'time') {
      try {
        await sessionMsg.edit({
          content: `⌛ 與 **${targetCard.name}** 的互動時間已結束。`,
          components: []
        });
      } catch (e) {}
    }
  });
}

export const action = async (interaction) => {
  const userId = interaction.user.id;
  const query = interaction.options.getString('card').trim();
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });

  const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cleanCode = query.replace(/^\[|\]$/g, '');
  const cleanId = query.replace(/^#/, '');

  const matchedCards = await Card.find({
    ownerId: userId,
    $or: [
      { code: new RegExp(`^${escapeRegex(cleanCode)}$`, 'i') },
      { cardId: new RegExp(`^#?${escapeRegex(cleanId)}$`, 'i') },
      { name: new RegExp(escapeRegex(query), 'i') }
    ]
  });

  if (!matchedCards || matchedCards.length === 0) {
    return interaction.reply({
      content: `❌ 你的倉庫中找不到代碼、編號或名稱為 **${query}** 的角色卡片！`,
      ephemeral: true
    });
  }

  // 🔥 修正 2：取出陣列的第一張卡片 matchedCards[0]
  if (matchedCards.length === 1) {
    return startInteractionSession(interaction, matchedCards[0], todayStr, false);
  }

  const options = matchedCards.slice(0, 25).map((c) => {
    const lvl = c.favorLevel || 1;
    const info = getFavorabilityInfo(lvl);
    const tag = c.code ? `[${c.code}] ` : '';
    const status = c.lastFavorDate === todayStr
      ? '⏳ 今日已互動'
      : (lvl >= 5 ? '💖 已滿級（可純互動）' : '✨ 今日可升級');

    return {
      label: `${tag}#${c.cardId} ${c.name} [${c.rarity}]`.slice(0, 100),
      description: `LV.${lvl}【${info.name}】• ${status}`.slice(0, 100),
      value: c.cardId
    };
  });

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('select_favor_card')
    .setPlaceholder('請選擇要互動的角色卡片...')
    .addOptions(options);

  const row = new ActionRowBuilder().addComponents(selectMenu);

  await interaction.reply({
    content: `🔍 找到 **${matchedCards.length}** 張符合「**${query}**」的卡片，請選擇要培養好感度的對象：`,
    components: [row],
    ephemeral: true
  });
  const replyMsg = await interaction.fetchReply();

  try {
    const selectInteraction = await replyMsg.awaitMessageComponent({
      componentType: ComponentType.StringSelect,
      filter: (i) => i.user.id === userId && i.customId === 'select_favor_card',
      time: 30_000
    });

    // 🔥 修正 3：取出選單陣列的第一個值 values[0]
    const chosenCardId = selectInteraction.values[0];
    const targetCard = matchedCards.find((c) => c.cardId === chosenCardId);

    await selectInteraction.update({
      content: `✅ 已選擇 **${targetCard.name}**！`,
      components: []
    });

    return startInteractionSession(interaction, targetCard, todayStr, true);

  } catch (err) {
    return interaction.editReply({
      content: '⌛ 選擇已逾時，請重新輸入 `/favorability` 指令。',
      components: []
    });
  }
};
