// src/commands/Adventurer Guild/index.js（第 1 / 3 部分）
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
import Card from '../../database/Card.js';
import { inventoryDB } from '../../database/inventoryDB.js';
import { spawnMonster, executePlayerTurn, executeMonsterTurn, createHpBar, getActiveCombatPet } from '../../core/battleEngine.js';


const RANK_LABEL = {
  Wolf: '狼級',
  Tiger: '虎級',
  Demon: '鬼級',
  Dragon: '龍級',
  God: '神級'
};

// 每次強化增加的數值（聖遺物隨機跳動區間）
const ENHANCE_ROLLS = {
  hp: Array.of(80, 100, 120, 150),
  atk: Array.of(10, 15,20, 25),
  def: Array.of(10, 15, 20, 30)
};

function getTodayString() {
  return new Date().toISOString().split('T').at(0);
}

// 建立「輸入卡片編號」的彈出視窗
function createCardCodeModal(customId, title) {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(title);
  const input = new TextInputBuilder()
    .setCustomId('input_card_code')
    .setLabel('請輸入 SSS 或 UR 卡片編號')
    .setPlaceholder('例如：5wm5dt（不用加 # 也可以）')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(input));
  return modal;
}

export const command = new SlashCommandBuilder()
  .setName('冒險家公會')
  .setDescription('前往卡梅洛冒險家公會');

export const action = async (interaction) => {
  const userId = interaction.user.id;
  // 優先取得伺服器自訂暱稱（例如：清水無漪），若無則退回全域名稱
const lordName = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

  const today = getTodayString();

  // 1. 讀取領主戰績、武器與鐵匠鋪祝福
  const dbInv = inventoryDB.get(userId);
  if (!dbInv.battleRank) {
    inventoryDB.update(userId, {
      battleRank: 'Wolf',
      totalWins: 0,
      daysParticipated: 0,
      lastParticipateDate: '',
      dailyAttempts: 0,
      lastAttemptDate: ''
    });
  }
  if (dbInv.lastAttemptDate !== today) {
    inventoryDB.update(userId, { dailyAttempts: 0, lastAttemptDate: today });
  }

  // 2. 使用原生查詢撈出該玩家所有卡片，並篩選出 SSS (5) 與 UR (6)
  const allMyCards = await Card.collection
    .find({
      $or: [
        { ownerid: userId },
        { ownerid: String(userId) },
        { ownerId: userId },
        { ownerId: String(userId) }
      ]
    })
    .toArray();

  const userCards = allMyCards.filter((c) => {
    const r = String(c.rarity ?? c.rarityCode ?? '').toUpperCase();
    return r === '5' || r === '6' || r === 'SSS' || r === 'UR';
  });

  // 自動補發缺失天賦與跨日重置戰鬥次數（每日3次）
  for (const card of userCards) {
    let needSave = false;
    if (!card.battleData) {
      card.battleData = generateCardTalent(card.rarity ?? card.rarityCode);
      needSave = true;
    }
    if (card.battleData.lastBattleDate !== today) {
      card.battleData.dailyBattles = 0;
      card.battleData.lastBattleDate = today;
      needSave = true;
    }
    if (needSave) {
      await Card.collection.updateOne(
        { _id: card._id },
        { $set: { battleData: card.battleData } }
      );
    }
  }
  // 公會主選單（統一藍色按鈕）
  const getGuildMainMenu = () => {
    const embed = new EmbedBuilder()
      .setColor(0xf1c40f)
      .setTitle('🏰 卡梅洛冒險家公會')
      .setDescription('歡迎您來到卡梅洛冒險家公會，我是接待人員愛爾莎，請問您今日辦理事項為：')
       .setImage('https://res.cloudinary.com/npx1vymm/image/upload/v1795774586/%E5%86%92%E9%9A%AA%E5%AE%B6%E5%85%AC%E6%9C%83.jpg');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('guild_check_rank')
        .setLabel('1. 查詢戰鬥等級')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('guild_dungeon_quest')
        .setLabel('2. 依您的等級接取地下城討伐委託')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('guild_card_status')
        .setLabel('3. 查看與強化出戰卡片')
        .setStyle(ButtonStyle.Primary)
    );

    return { embeds: Array.of(embed), components: Array.of(row) };
  };

  const res = await interaction.reply({
    ...getGuildMainMenu(),
    withResponse: true
  });
  const response = res.resource.message;

  const collector = response.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    idle: 60_000
  });

  let currentCard = null;
  let battleCardStats = null;
  let battleState = {
  bondTriggered: false,
  petSneakTriggered: false,
  petShieldTriggered: false,
  activePet: getActiveCombatPet(userId)
};

  let monster = null;

  let playerCurrentHp = 0;
  let turnCount = 0;
  let battleLogs = Array.of();
  let isAttacking = false; // 防止連點攻擊造成衝突

  collector.on('collect', async (i) => {
    try {
      const latestInv = inventoryDB.get(userId);
      // ...你原本裡面所有的 if 判斷保持不變...
       


    // 返回公會主選單
    if (i.customId === 'guild_back_main') {
      return i.update(getGuildMainMenu());
    }

    // ==========================================
    // 功能 1：查詢戰鬥等級
    // ==========================================
    if (i.customId === 'guild_check_rank') {
      const rankEmbed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle(`📜 領主 ${lordName} 的戰鬥檔案`)
        .addFields(
          { name: '當前冒險等級', value: `**${RANK_LABEL[latestInv.battleRank || 'Wolf']}**`, inline: true },
          { name: '累計勝場', value: `${latestInv.totalWins || 0} 場`, inline: true },
          { name: '本期地下城出戰', value: `${latestInv.daysParticipated || 0} / 7 日`, inline: true }
        );

      const backRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('guild_back_main')
          .setLabel('返回公會大廳')
          .setStyle(ButtonStyle.Secondary)
      );

      return i.update({ embeds: Array.of(rankEmbed), components: Array.of(backRow) });
    }

    // ==========================================
    // 功能 3：彈出輸入框查詢卡片能力與強化
    // ==========================================
    if (i.customId === 'guild_card_status') {
      await i.showModal(createCardCodeModal('modal_status_card', '查詢卡片戰鬥能力'));

      try {
        const modalSubmit = await i.awaitModalSubmit({
          filter: (m) => m.user.id === userId && m.customId === 'modal_status_card',
          time: 60_000
        });

        const inputCode = modalSubmit.fields.getTextInputValue('input_card_code').replace(/^#/, '').trim().toLowerCase();
        const found = userCards.find((c) => String(c.code || '').replace(/^#/, '').trim().toLowerCase() === inputCode);

        if (!found) {
          return modalSubmit.reply({
            content: `❌ 找不到編號為 \`${inputCode}\` 的 **SSS** 或 **UR** 級卡片，請確認編號是否正確！`,
            ephemeral: true
          });
        }

        currentCard = found;
        await modalSubmit.deferUpdate();
return modalSubmit.editReply(buildCardStatusView(currentCard, latestInv.weapon || 0));

      } catch {
        return;
      }
    }

    // 點擊強化按鈕（消耗真實武器並寫入 MongoDB）
      // 點擊強化按鈕（支援連續點擊強化，不需重開指令）
    if (i.customId.startsWith('enhance_')) {
      const statType = i.customId.replace('enhance_', '');
      const weaponCount = latestInv.weapon || 0;
      const bData = currentCard.battleData;

      if (weaponCount <= 0) {
        return i.reply({ content: '❌ 背包內的武器不足，請先前往 `/forge` 鐵匠鋪購買武器！', ephemeral: true });
      }
      if (bData.usedEnhance >= bData.maxEnhance) {
        return i.reply({ content: '⚠️ 這張卡片的天賦強化次數已達上限！', ephemeral: true });
      }

      // 先立刻向 Discord 確認收到點擊，防止資料庫存檔超過 3 秒顯示「未及時回應」
      await i.deferUpdate();

      const afterInv = inventoryDB.addTicket(userId, 'weapon', -1);
      const pool = ENHANCE_ROLLS[statType];
      const gain = pool[Math.floor(Math.random() * pool.length)];
      bData[statType] += gain;
      bData.usedEnhance += 1;

      await Card.collection.updateOne(
        { _id: currentCard._id },
        { $set: { battleData: bData } }
      );

      // 直接更新原訊息，玩家可以繼續連點下一發強化
      return interaction.editReply(
        buildCardStatusView(
          currentCard,
          afterInv.weapon || 0,
          `✨ 強化成功！**${statType.toUpperCase()} +${gain}**`
        )
      );
    }


    // ==========================================
    // 功能 2：接取地下城討伐委託（彈出輸入卡片編號）
    // ==========================================
    if (i.customId === 'guild_dungeon_quest') {
      // 正式上線時可改為：const isOpen = new Date().getDate() <= 15;
      const isOpen = true;
      if (!isOpen) {
        return i.update({
          content: '⚠️ 地下城僅於每月 1 號至 15 號開放，目前已關閉！',
          embeds: Array.of(),
          components: Array.of()
        });
      }

      if ((latestInv.dailyAttempts || 0) >= 5) {
        return i.update({
          content: '⚠️ 今日地下城挑戰失敗次數已達上限（5次），請明天再來！',
          embeds: Array.of(),
          components: Array.of()
        });
      }

      await i.showModal(createCardCodeModal('modal_battle_card', '輸入出戰卡片編號'));

      try {
        const modalSubmit = await i.awaitModalSubmit({
          filter: (m) => m.user.id === userId && m.customId === 'modal_battle_card',
          time: 60_000
        });

        const inputCode = modalSubmit.fields.getTextInputValue('input_card_code').replace(/^#/, '').trim().toLowerCase();
        const found = userCards.find((c) => String(c.code || '').replace(/^#/, '').trim().toLowerCase() === inputCode);

        if (!found) {
          return modalSubmit.reply({
            content: `❌ 找不到編號為 \`${inputCode}\` 的 **SSS** 或 **UR** 級卡片，請確認編號是否正確！`,
            ephemeral: true
          });
        }

        if ((found.battleData?.dailyBattles || 0) >= 3) {
          return modalSubmit.reply({
            content: `⚠️ **${found.name || found.characterName}**（\`${found.code}\`）今日的 3 次戰鬥次數已用盡，請改派其他卡片！`,
            ephemeral: true
          });
        }

        currentCard = found;
        const rankKey = latestInv.battleRank || 'Wolf';
        const cardTitle = currentCard.name || currentCard.characterName || '未知角色';

        const confirmEmbed = new EmbedBuilder()
          .setColor(0xe67e22)
          .setTitle('⚔️ 地下城討伐委託')
          .setDescription(
            `領主當前等級為 **${RANK_LABEL[rankKey]}**，可進入**${RANK_LABEL[rankKey]}地下城**，是否進入？\n\n` +
            `出戰卡片：**${cardTitle}** [\`${currentCard.code}\`]\n` +
            `能力值：❤️ HP \`${currentCard.battleData.hp}\` ｜ ⚔️ ATK \`${currentCard.battleData.atk}\` ｜ 🛡️ DEF \`${currentCard.battleData.def}\`\n` +
            `今日剩餘出戰次數：**${3 - (currentCard.battleData.dailyBattles || 0)} / 3** 次`
          );

        const confirmRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('dungeon_enter')
            .setLabel('進入地下城')
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId('guild_dungeon_quest')
            .setLabel('更換卡片編號')
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId('guild_back_main')
            .setLabel('返回大廳')
            .setStyle(ButtonStyle.Secondary)
        );

        await modalSubmit.deferUpdate();
return modalSubmit.editReply({ embeds: Array.of(confirmEmbed), components: Array.of(confirmRow) });

      } catch {
        return;
      }
    }
    // 進入地下城開戰
    if (i.customId === 'dungeon_enter') {
      const rankKey = latestInv.battleRank || 'Wolf';
      monster = await spawnMonster(rankKey);

      // 複製這場戰鬥專用的卡片數值（避免鐵匠鋪 Buff 變成永久）
      battleCardStats = { 
  ...currentCard.battleData,
  favorLevel: currentCard.favorLevel || 1 
};
battleState = {
  bondTriggered: false,
  petSneakTriggered: false,
  petShieldTriggered: false,
  activePet: getActiveCombatPet(userId)
};
monster.activePet = battleState.activePet;

      let buffNotice = '';

      // 檢查是否有鐵匠鋪小道消息祝福
      if (latestInv.forgeBuff?.remainingBattles > 0) {
        battleCardStats.hp += latestInv.forgeBuff.bonus.hp;
        battleCardStats.atk += latestInv.forgeBuff.bonus.atk;
        battleCardStats.def += latestInv.forgeBuff.bonus.def;

        const leftBattles = latestInv.forgeBuff.remainingBattles - 1;
        inventoryDB.update(userId, {
          forgeBuff: { ...latestInv.forgeBuff, remainingBattles: leftBattles }
        });
        buffNotice = `\n✨ **鐵匠鋪祝福生效**（HP+${latestInv.forgeBuff.bonus.hp} / ATK+${latestInv.forgeBuff.bonus.atk} / DEF+${latestInv.forgeBuff.bonus.def}，剩餘 ${leftBattles} 場）`;
      }

      playerCurrentHp = battleCardStats.hp;
      turnCount = 1;
      battleLogs = Array.of(`⚠️ 遭遇了 **${monster.rank}怪獸【${monster.name}】**！${buffNotice}`);

      const battleRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('battle_attack').setLabel('⚔️ 攻擊').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('guild_back_main').setLabel('🏳️ 撤退').setStyle(ButtonStyle.Secondary)
      );

      return i.update({
        embeds: Array.of(buildBattleEmbed(lordName, currentCard, battleCardStats, playerCurrentHp, monster, turnCount, battleLogs)),
        components: Array.of(battleRow)
      });
    }

    // 點擊【攻擊】執行一回合
    if (i.customId === 'battle_attack') {
      const pTurn = executePlayerTurn(lordName, battleCardStats, monster, battleState);
      monster.hp = Math.max(0, monster.hp - pTurn.damage);
      battleLogs.push(`**【第 ${turnCount} 回合】**`);
      battleLogs.push(pTurn.log);

      // --- 判定勝利 ---
      if (monster.hp <= 0) {
        currentCard.battleData.dailyBattles = (currentCard.battleData.dailyBattles || 0) + 1;
        await Card.collection.updateOne(
          { _id: currentCard._id },
          { $set: { battleData: currentCard.battleData } }
        );

        const rewardText = processDungeonVictory(userId, latestInv);
        battleLogs.push(`🎉 **討伐成功！擊敗了 ${monster.name}！**`);
        battleLogs.push(rewardText);

        collector.stop('win');
        return i.update({
          embeds: Array.of(buildBattleEmbed(lordName, currentCard, battleCardStats, playerCurrentHp, monster, turnCount, battleLogs, 0x2ecc71)),
          components: Array.of()
        });
      }

      // --- 怪獸反擊 ---
      const mTurn = executeMonsterTurn(lordName, battleCardStats, monster, battleState, playerCurrentHp);

      playerCurrentHp = Math.max(0, playerCurrentHp - mTurn.damage);
      battleLogs.push(mTurn.log);

      // --- 判定戰敗 ---
      if (playerCurrentHp <= 0) {
        currentCard.battleData.dailyBattles = (currentCard.battleData.dailyBattles || 0) + 1;
        await Card.collection.updateOne(
          { _id: currentCard._id },
          { $set: { battleData: currentCard.battleData } }
        );

        const newAttempts = (latestInv.dailyAttempts || 0) + 1;
        inventoryDB.update(userId, { dailyAttempts: newAttempts });

        battleLogs.push(`💀 **領主體力耗盡，討伐失敗！**（今日剩餘重試機會：${Math.max(0, 5 - newAttempts)} 次）`);
        collector.stop('lose');
        return i.update({
          embeds: Array.of(buildBattleEmbed(lordName, currentCard, battleCardStats, playerCurrentHp, monster, turnCount, battleLogs, 0x95a5a6)),
          components: Array.of()
        });
      }

      turnCount += 1;
      return i.update({
        embeds: Array.of(buildBattleEmbed(lordName, currentCard, battleCardStats, playerCurrentHp, monster, turnCount, battleLogs))
      });
    }

   } catch (err) {
      if (err.code !== 10062) console.error('公會互動發生錯誤:', err);
    }
 });
  collector.on('end', (_, reason) => {
    if (reason === 'idle') {
      interaction.editReply({ content: '⌛ 操作逾時，已離開公會。', components: Array.of() }).catch(() => {});
    }
  });
};
// ==========================================
// 勝利結算：發放招募券、累計出戰日數與晉升等級
// ==========================================
function processDungeonVictory(userId, inv) {
  const rank = inv.battleRank || 'Wolf';
  const newWins = (inv.totalWins || 0) + 1;
  const today = getTodayString();

  let days = inv.daysParticipated || 0;
  if (inv.lastParticipateDate !== today) {
    days += 1;
  }

  let rewardMsg = '';
  if (rank === 'Wolf') {
    inventoryDB.addTicket(userId, 'c_ticket', 10);
    rewardMsg = '🎁 獲得戰利品：**C 級招募券 x10**';
  } else if (rank === 'Tiger') {
    inventoryDB.addTicket(userId, 'r_ticket', 5);
    rewardMsg = '🎁 獲得戰利品：**R 級招募券 x5**';
  } else if (rank === 'Demon') {
    inventoryDB.addTicket(userId, 'sr_orb', 1);
    rewardMsg = '🎁 獲得戰利品：**SR 級寶珠 x1**';
  } else if (rank === 'Dragon') {
    inventoryDB.addTicket(userId, 'ssr_orb', 1);
    rewardMsg = '🎁 獲得戰利品：**SSR 級寶珠 x1**';
  } else {
    inventoryDB.addTicket(userId, 'sss_orb', 1);
    rewardMsg = '🎁 獲得戰利品：**SSS 級寶珠 x1**';
  }

  let nextRank = rank;
  if (rank === 'Wolf' && newWins >= 10) nextRank = 'Tiger';
  else if (rank === 'Tiger' && newWins >= 20) nextRank = 'Demon';
  else if (rank === 'Demon' && newWins >= 30) nextRank = 'Dragon';
  else if (rank === 'Dragon' && newWins >= 40) nextRank = 'God';

  if (nextRank !== rank) {
    rewardMsg += `\n🎊 **恭喜領主冒險等級晉升為【${RANK_LABEL[nextRank]}】！**`;
  }

  inventoryDB.update(userId, {
    battleRank: nextRank,
    totalWins: newWins,
    daysParticipated: days,
    lastParticipateDate: today
  });

  return rewardMsg;
}

// ==========================================
// 輔助函式：組裝真實卡片能力值與強化介面（全部藍色按鈕）
// ==========================================
function buildCardStatusView(card, weaponCount, notice = '') {
  const bData = card.battleData;
  const remainingEnhance = Math.max(0, bData.maxEnhance - bData.usedEnhance);
  const cardTitle = card.name || card.characterName || '未知角色';

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setTitle(`📊 卡片戰鬥能力 — ${cardTitle} [${card.code}]`)
    .setDescription(
      `天賦序號：**\`${bData.talentId}\`** ｜ 剩餘可強化次數：**${remainingEnhance} / ${bData.maxEnhance}**\n` +
      `🎒 背包剩餘武器：**${weaponCount}** 把 ｜ 今日剩餘出戰：**${3 - (bData.dailyBattles || 0)} / 3** 次` +
      (notice ? `\n\n${notice}` : '')
    )
    .addFields(
      { name: '❤️ 血量 (HP)', value: `**${bData.hp}**`, inline: true },
      { name: '⚔️ 攻擊力 (ATK)', value: `**${bData.atk}**`, inline: true },
      { name: '🛡️ 防禦力 (DEF)', value: `**${bData.def}**`, inline: true }
    );


  const disableEnhance = weaponCount <= 0 || remainingEnhance <= 0;

    const enhanceRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('enhance_hp')
      .setLabel('強化血量')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disableEnhance),
    new ButtonBuilder()
      .setCustomId('enhance_atk')
      .setLabel('強化攻擊')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disableEnhance),
    new ButtonBuilder()
      .setCustomId('enhance_def')
      .setLabel('強化防禦')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disableEnhance)
  );


  return { embeds: Array.of(embed), components: Array.of(enhanceRow) };
}

// ==========================================
// 輔助函式：組裝戰鬥畫面 Embed
// ==========================================
function buildBattleEmbed(lordName, card, stats, playerHp, monster, turn, logs, color = 0xe74c3c) {
  const cardTitle = card.name || card.characterName || '未知角色';
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`⚔️ ${monster.rank}地下城討伐戰 - 第 ${turn} 回合`)
    .addFields(
      { name: `👹 ${monster.name}`, value: createHpBar(monster.hp, monster.maxHp), inline: false },
      { name: `🛡️ 領主 ${lordName} (${cardTitle})`, value: createHpBar(playerHp, stats.hp), inline: false }
    );

  // 🔥 新增：若有攜帶助戰魔寵，自動顯示在戰鬥面板上
  if (monster.activePet) {
    embed.addFields({
      name: '🐾 隨行助戰魔寵',
      value: `**${monster.activePet.name}**（${monster.activePet.rarity}）`,
      inline: false
    });
     if (monster.activePet.imageUrl) {
      embed.setThumbnail(monster.activePet.imageUrl);
    }
  }

  embed.addFields({ name: '📜 戰鬥實況', value: logs.slice(-6).join('\n') });

  if (monster.image) {
    embed.setImage(monster.image);
  }

  return embed;
}

