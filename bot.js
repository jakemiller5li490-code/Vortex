require('dotenv').config();
const {
  Client, GatewayIntentBits, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  PermissionFlagsBits, ChannelType
} = require('discord.js');
const https = require('https');
const http = require('http');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
});

const CONFIG = {
  SITE_NAME: 'Site',
  SITE_URL: 'https://www.logged.tg/auth/vortexbeam',
  EMBED_GIF: 'https://media2.giphy.com/media/v1.Y2lkPTc5MGI3NjExaXR2aWx2ejgyMnNudnp2OGRzcHZzYzhwejFubDhia3BybmJnZnVtOCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/QUKqSLmE7vmZP2PkZk/giphy.gif',
  VERIFY_ROLE: 'Verified',
  STAFF_ROLES: ['Support', 'Mod', 'Staff', 'Founder'],
  TICKET_CATEGORY: 'Tickets',
};

// ─── SITE CHECK ───────────────────────────────────────────────────────────────
function checkSite(url) {
  return new Promise((resolve) => {
    const start = Date.now();
    const lib = url.startsWith('https') ? https : http;
    try {
      const req = lib.get(url, { timeout: 8000 }, (res) => {
        resolve({ up: res.statusCode < 500, statusCode: res.statusCode, ping: Date.now() - start });
        res.resume();
      });
      req.on('timeout', () => { req.destroy(); resolve({ up: false, statusCode: null, ping: null }); });
      req.on('error', () => resolve({ up: false, statusCode: null, ping: null }));
    } catch { resolve({ up: false, statusCode: null, ping: null }); }
  });
}

// ─── VERIFY ───────────────────────────────────────────────────────────────────
async function getOrCreateVerifyRole(guild) {
  // Try to find existing role
  let role = guild.roles.cache.find(r => r.name === CONFIG.VERIFY_ROLE);
  if (!role) {
    role = await guild.roles.create({
      name: CONFIG.VERIFY_ROLE,
      color: 0x57f287,
      reason: 'Auto-created by Vortex Bot',
      permissions: [],
    });
  }

  // Make sure bot role is above Verified role
  const botMember = guild.members.cache.get(client.user.id);
  const botHighestRole = botMember.roles.highest;
  if (botHighestRole.position <= role.position) {
    console.warn('⚠️  Bot role is not above Verified role! Go to Server Settings → Roles and drag the bot role above Verified.');
  }

  return role;
}

function verifyEmbed() {
  return new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ Verification Required')
    .setDescription('Welcome to **Vortex**!\n\nClick the **Verify** button below to get access to the server.\nYou will receive the **Verified** role instantly.')
    .setFooter({ text: 'Vortex • Verification' });
}

function verifyRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('verify_btn').setLabel('✅ Verify').setStyle(ButtonStyle.Success)
  );
}

async function setupVerify(guild) {
  const ch = guild.channels.cache.find(c => c.name === 'verify');
  if (!ch) return console.log('⚠️  No #verify channel found — create one and run !setupverify');
  try {
    const msgs = await ch.messages.fetch({ limit: 20 });
    for (const m of msgs.filter(m => m.author.id === client.user.id).values()) await m.delete().catch(() => {});
  } catch {}
  await ch.send({ embeds: [verifyEmbed()], components: [verifyRow()] });
  console.log(`✅ Verify posted in "${guild.name}"`);
}

// ─── SITE EMBED ───────────────────────────────────────────────────────────────
function siteEmbed() {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🌐 Vortex | Site')
    .setDescription('Click the button below to visit the site!')
    .setImage(CONFIG.EMBED_GIF)
    .setFooter({ text: 'Made By Vortex' });
}

function siteRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('🌐 Site')
      .setURL(CONFIG.SITE_URL)
      .setStyle(ButtonStyle.Link)
  );
}

// ─── TICKET EMBED ─────────────────────────────────────────────────────────────
function ticketEmbed() {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('Vortex | Support 🎫')
    .setDescription(
      'Need help? We\'ve got you covered.\n' +
      '→ Watch the tutorials before making a ticket! 💧\n' +
      '│ **TUTORIALS**\n\n' +
      '→ Open a ticket and clearly explain your issue\n' +
      '→ Include screenshots or error messages if possible\n\n' +
      '🕐 Response time: up to 24 hours\n' +
      '⚠️ Abuse of support may result in punishment\n\n' +
      'Thanks for your patience ❤️'
    )
    .setImage(CONFIG.EMBED_GIF)
    .setFooter({ text: 'Made By Vortex' });
}

function ticketRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_support').setLabel('Support Ticket').setEmoji('🎫').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ticket_staff').setLabel('Staff Application').setEmoji('📋').setStyle(ButtonStyle.Primary),
  );
}

// ─── TICKET HELPERS ───────────────────────────────────────────────────────────
function hasStaff(member) {
  return member.permissions.has(PermissionFlagsBits.Administrator) ||
    CONFIG.STAFF_ROLES.some(r => member.roles.cache.some(role => role.name.toLowerCase() === r.toLowerCase()));
}

async function createTicket(guild, member, type, reason) {
  let cat = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === CONFIG.TICKET_CATEGORY);
  if (!cat) cat = await guild.channels.create({ name: CONFIG.TICKET_CATEGORY, type: ChannelType.GuildCategory });

  const name = `${type === 'support' ? 'support' : 'application'}-${member.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`;

  const overwrites = [
    { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
    { id: member.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
  ];
  for (const rn of CONFIG.STAFF_ROLES) {
    const role = guild.roles.cache.find(r => r.name.toLowerCase() === rn.toLowerCase());
    if (role) overwrites.push({ id: role.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] });
  }

  const ch = await guild.channels.create({ name, type: ChannelType.GuildText, parent: cat.id, permissionOverwrites: overwrites });
  const isSupport = type === 'support';

  const embed = new EmbedBuilder()
    .setColor(isSupport ? 0x5865f2 : 0xffa500)
    .setTitle(isSupport ? '🎫 Support Ticket' : '📋 Staff Application')
    .setDescription(
      `Hello ${member}, thanks for opening a ticket!\n\n**Reason:**\n${reason}\n\n` +
      (isSupport
        ? '⏳ A staff member will be with you shortly.\n⚠️ Please do not ping staff repeatedly.'
        : '⏳ Your application has been received.\n📋 Staff will review it soon.')
    )
    .addFields(
      { name: '👤 Opened by', value: `${member}`, inline: true },
      { name: '📅 Opened at', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true },
      { name: '🏷️ Type', value: isSupport ? 'Support Ticket' : 'Staff Application', inline: true }
    )
    .setFooter({ text: 'Vortex Ticket System' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_claim').setLabel('Claim').setEmoji('🙋').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Close Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );

  await ch.send({ content: `${member}`, embeds: [embed], components: [row] });
  return ch;
}

// ─── COMMANDS ─────────────────────────────────────────────────────────────────
client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;
  const content = message.content.trim().toLowerCase();

  // !site
  if (content === '!site') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return message.reply('❌ Admins only.');
    await message.channel.send({ embeds: [siteEmbed()], components: [siteRow()] });
    message.delete().catch(() => {});
  }

  // !ticket
  else if (content === '!ticket') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return message.reply('❌ Admins only.');
    await message.channel.send({ embeds: [ticketEmbed()], components: [ticketRow()] });
    message.delete().catch(() => {});
  }

  // !check
  else if (content === '!check') {
    const msg = await message.reply('🔍 Checking site...');
    const r = await checkSite(CONFIG.SITE_URL);
    await msg.edit({ content: '', embeds: [new EmbedBuilder()
      .setTitle('🌐 Site Status Check')
      .setColor(r.up ? 0x57f287 : 0xed4245)
      .addFields(
        { name: 'Site', value: CONFIG.SITE_URL },
        { name: 'Status', value: r.up ? '✅ **ONLINE**' : '❌ **OFFLINE**', inline: true },
        { name: 'Response Code', value: r.statusCode ? `\`${r.statusCode}\`` : '`N/A`', inline: true },
        { name: 'Ping', value: r.ping ? `\`${r.ping}ms\`` : '`Timeout`', inline: true }
      ).setTimestamp()
    ]});
  }

  // !setupverify
  else if (content === '!setupverify') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) return message.reply('❌ Admins only.');
    await setupVerify(message.guild);
    const r = await message.reply('✅ Verify message posted in #verify!');
    setTimeout(() => r.delete().catch(() => {}), 4000);
    message.delete().catch(() => {});
  }

  // !help
  else if (content === '!help') {
    message.reply({ embeds: [new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('📋 Vortex Bot Commands')
      .addFields(
        { name: '!site', value: 'Post the site embed with GIF and blue Site button (Admin)' },
        { name: '!ticket', value: 'Post the support embed with ticket buttons (Admin)' },
        { name: '!check', value: 'Check if the site is online or offline' },
        { name: '!setupverify', value: 'Post verify message in #verify (Admin)' },
        { name: '!help', value: 'Show this help message' },
      )
      .setFooter({ text: 'Vortex Bot' })
    ]});
  }
});

// ─── INTERACTIONS ─────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {

  // ── VERIFY ────────────────────────────────────────────────────────────────
  if (interaction.isButton() && interaction.customId === 'verify_btn') {
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const member = interaction.member;

    try {
      // Fetch member fresh to get latest roles
      const freshMember = await guild.members.fetch(member.id);

      const role = await getOrCreateVerifyRole(guild);

      if (freshMember.roles.cache.has(role.id)) {
        return interaction.editReply({ content: '✅ You are already verified!' });
      }

      await freshMember.roles.add(role);
      await interaction.editReply({ content: '✅ **You have been verified! Welcome to Vortex.** You now have full access to the server.' });
      console.log(`✅ Verified: ${freshMember.user.tag}`);
    } catch (err) {
      console.error('Verify error:', err);
      await interaction.editReply({
        content: '❌ Could not give you the Verified role.\n\n**Admin fix:** Go to **Server Settings → Roles** and drag the **Vortex bot role** above the **Verified** role, then try again.'
      });
    }
  }

  // ── TICKET MODAL ──────────────────────────────────────────────────────────
  if (interaction.isButton() && (interaction.customId === 'ticket_support' || interaction.customId === 'ticket_staff')) {
    const isSupport = interaction.customId === 'ticket_support';
    const modal = new ModalBuilder()
      .setCustomId(isSupport ? 'modal_support' : 'modal_staff')
      .setTitle('Open Ticket');
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('reason')
        .setLabel('Why are you opening this ticket?')
        .setPlaceholder('Clearly explain your issue or application...')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true).setMinLength(10).setMaxLength(1000)
    ));
    await interaction.showModal(modal);
  }

  // ── MODAL SUBMIT ──────────────────────────────────────────────────────────
  if (interaction.isModalSubmit() && (interaction.customId === 'modal_support' || interaction.customId === 'modal_staff')) {
    await interaction.deferReply({ ephemeral: true });
    const type = interaction.customId === 'modal_support' ? 'support' : 'staff';
    const reason = interaction.fields.getTextInputValue('reason');
    try {
      const ch = await createTicket(interaction.guild, interaction.member, type, reason);
      await interaction.editReply({ content: `✅ Your ticket has been created: ${ch}` });
    } catch (err) {
      console.error(err);
      await interaction.editReply({ content: '❌ Failed to create ticket. Make sure I have Administrator permission!' });
    }
  }

  // ── CLAIM ─────────────────────────────────────────────────────────────────
  if (interaction.isButton() && interaction.customId === 'ticket_claim') {
    if (!hasStaff(interaction.member)) return interaction.reply({ content: '❌ Only staff can claim tickets.', ephemeral: true });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_claim').setLabel(`Claimed by ${interaction.member.user.username}`).setEmoji('🙋').setStyle(ButtonStyle.Success).setDisabled(true),
      new ButtonBuilder().setCustomId('ticket_close').setLabel('Close Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
    );
    await interaction.update({ components: [row] });
    await interaction.channel.send({ embeds: [new EmbedBuilder().setColor(0xffa500).setDescription(`🙋 Ticket claimed by ${interaction.member}`)] });
  }

  // ── CLOSE ─────────────────────────────────────────────────────────────────
  if (interaction.isButton() && interaction.customId === 'ticket_close') {
    if (!hasStaff(interaction.member)) return interaction.reply({ content: '❌ Only staff can close tickets.', ephemeral: true });
    await interaction.reply({ embeds: [new EmbedBuilder().setColor(0xed4245).setDescription(`🔒 Ticket closed by ${interaction.member}\nThis channel will be deleted in 5 seconds.`)] });
    setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
  }
});

// ─── READY ────────────────────────────────────────────────────────────────────
client.once('ready', async () => {
  console.log(`✅ Vortex Bot logged in as ${client.user.tag}`);
  console.log(`📋 Commands: !site | !ticket | !check | !setupverify | !help`);
  for (const guild of client.guilds.cache.values()) await setupVerify(guild);
});

client.login(process.env.DISCORD_TOKEN);
