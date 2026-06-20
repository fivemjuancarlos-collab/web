 const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField, ChannelType, ActivityType, REST, Routes } = require('discord.js');
const { joinVoiceChannel, createAudioPlayer, createAudioResource, VoiceConnectionStatus, getVoiceConnection } = require('@discordjs/voice');
const play = require('play-dl');
require('dotenv').config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const GUILD_ID = process.env.GUILD_ID;
const WELCOME_CHANNEL_ID = '1515757977385177189';
const RULES_CHANNEL_ID = '1516908959548575925';
const VERIFY_CHANNEL_ID = '1515757986948186153';
const TICKET_CHANNEL_ID = '1515758016639664288';
const TRANSCRIPT_CHANNEL_ID = '1515758060155572326';
const STAFF_ROLE_ID = '1516918423924375722';
const VERIFIED_ROLE_ID = '1515778796480102613';
const SUGGESTION_CHANNEL_ID = '1515758245287952464';
const ANTI_RAID_CHANNEL_ID = '1516934907979497663';
const ANTI_RAID_ADMINS = ['1362070892011589766', '1463152975483502747', '1331770501139529842'];
const TICKET_CATEGORY_ID = '1516932148081332424';
const MESSAGE_LOGS_CHANNEL_ID = '1515758040601858309';
const SANCTION_LOGS_CHANNEL_ID = '1515758045521641593';
const ERROR_LOGS_CHANNEL_ID = '1515758050441560237';
const GIVEAWAY_LOGS_CHANNEL_ID = '1517665853225697340'; // Canal para logs de sorteos
const ANTI_RAID_BYPASS_ROLE = '1517009495920738406'; // Rol que puede usar .ant sin estar en la lista

// Contador de tickets por usuario y tickets cerrados
const userTickets = new Map();
const closedTickets = new Set();

// Sistema de música: cola por servidor
const musicQueues = new Map();
// Variable para controlar si los listeners ya están añadidos
const listenersAdded = new Set();

// Sistema de sorteos
const giveaways = new Map(); // Almacena sorteos activos
const giveawayParticipants = new Map(); // Almacena participantes por sorteo

// Estado del antirraid
let antiRaidEnabled = {
  links: false,
  discordInvite: false,
  bots: false
};
let antiRaidInfractions = new Map(); // id del usuario -> numero de infracciones

client.once('ready', async () => {
  console.log(`Bot conectado como ${client.user.tag}!`);
  
  // Eliminar comandos slash del servidor
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  try {
    console.log('Eliminando comandos slash...');
    await rest.put(
      Routes.applicationGuildCommands(client.user.id, GUILD_ID),
      { body: [] }
    );
    console.log('Comandos slash eliminados correctamente!');
  } catch (err) {
    console.error('Error al eliminar comandos:', err);
    logError(err);
  }
  
  // ------------------------------
  // ESTADO PERSONALIZADO DEL BOT (ROTA CADA 3 SEGUNDOS)
  // ------------------------------
  const customStatuses = ['Join', 'My', 'Community', 'https://discord.gg/R5Rs2MajrK'];
  let currentStatusIndex = 0;
  
  // Establecer el primer estado inmediatamente
  client.user.setPresence({
    activities: [{
      type: ActivityType.Custom,
      name: 'custom',
      state: customStatuses[currentStatusIndex]
    }],
    status: 'online'
  });
  
  // Rotar cada 3 segundos
  setInterval(() => {
    currentStatusIndex = (currentStatusIndex + 1) % customStatuses.length;
    client.user.setPresence({
      activities: [{
        type: ActivityType.Custom,
        name: 'custom',
        state: customStatuses[currentStatusIndex]
      }],
      status: 'online'
    });
  }, 3000);
  
  // 1. Enviar embed de verificación automáticamente (solo si no hay uno ya)
  try {
    const verifyChannel = client.channels.cache.get(VERIFY_CHANNEL_ID);
    if (verifyChannel) {
      const messages = await verifyChannel.messages.fetch({ limit: 50 });
      const existingVerifyEmbed = messages.find(m => 
        m.author.id === client.user.id && 
        m.embeds.length > 0 && 
        m.embeds[0].title && 
        m.embeds[0].title.includes('¡ALTO AHÍ!')
      );
      
      if (!existingVerifyEmbed) {
        const verifyEmbed = new EmbedBuilder()
          .setColor('#8B00FF')
          .setTitle('# ¡ALTO AHÍ! LEE ANTES DE ENTRAR ❌')
          .setDescription(`
Bienvenid@ a **CHETOS** 😊

Antes de acceder al resto de canales, necesitas completar este pequeño paso de verificación.

# 📋 ¿Qué tienes que hacer?

Pulsa el botón de abajo para confirmar que eres una persona real y aceptar las normas del servidor.

# ⚠️ IMPORTANTE:

• Si no te verificas, no podrás ver ni participar en el servidor.

• Asegúrate de haber leído las reglas 📋

• El incumplimiento puede resultar en sanciones ❌

Una vez verificado/a, ¡ya podrás disfrutar de todo el contenido y formar parte de la comunidad!

# ¡Gracias por unirte y pásalo increíble! 👏
          `);
        
        const verifyMsg = await verifyChannel.send({ embeds: [verifyEmbed] });
        await verifyMsg.react('🔫');
        global.verifyMessageId = verifyMsg.id;
      } else {
        global.verifyMessageId = existingVerifyEmbed.id;
      }
    }
  } catch (err) {
    console.error('Error al enviar embed de verificación:', err);
    logError(err);
  }
  
  // 2. Enviar embed de reglas en el canal 1516934907979497663 (solo si no hay uno ya)
  try {
    const reglasChannel = client.channels.cache.get(ANTI_RAID_CHANNEL_ID);
    if (reglasChannel) {
      const messages = await reglasChannel.messages.fetch({ limit: 50 });
      const existingReglasEmbed = messages.find(m => 
        m.author.id === client.user.id && 
        m.embeds.length > 0 && 
        m.embeds[0].title && 
        m.embeds[0].title.includes('NO MANDES MENSAJE')
      );
      
      if (!existingReglasEmbed) {
        const reglasEmbed = new EmbedBuilder()
          .setColor('#FF0000')
          .setTitle('🚫 NO MANDES MENSAJE EN ESTE CANAL 🚫')
          .setDescription(`
• Eliminación inmediata
• Mute de 10 minutos
• Eliminacion de tu message y si vuelve a escribi (ban)
• Sistema siempre activo

⚠️ Los administradores también serán sancionados.
          `);
        
        await reglasChannel.send({ embeds: [reglasEmbed] });
      }
    }
  } catch (err) {
    console.error('Error al enviar embed de reglas:', err);
    logError(err);
  }
});

// Listener para reacciones (incluye reacciones parciales)
client.on('messageReactionAdd', async (reaction, user) => {
  // Si la reacción es parcial, hacer fetch
  if (reaction.partial) {
    try {
      await reaction.fetch();
    } catch (err) {
      console.error('❌ Error al fetch reacción parcial:', err);
      return;
    }
  }

  if (user.bot) return;
  if (reaction.message.channel.id !== VERIFY_CHANNEL_ID) return;
  if (reaction.emoji.name !== '🔫') return;
  
  try {
    // Obtener el miembro con fetch si no está en cache
    const guild = reaction.message.guild;
    let member = guild.members.cache.get(user.id);
    if (!member) {
      member = await guild.members.fetch(user.id);
    }
    
    if (member) {
      // Dar el rol de verificado
      await member.roles.add(VERIFIED_ROLE_ID);
      console.log(`✅ Verificado: ${user.tag}`);
    }
  } catch (err) {
    console.error('❌ Error al dar rol de verificado:', err);
  }
});

// Listener para quitar reacción
client.on('messageReactionRemove', async (reaction, user) => {
  // Si la reacción es parcial, hacer fetch
  if (reaction.partial) {
    try {
      await reaction.fetch();
    } catch (err) {
      console.error('❌ Error al fetch reacción parcial:', err);
      return;
    }
  }

  if (user.bot) return;
  if (reaction.message.channel.id !== VERIFY_CHANNEL_ID) return;
  if (reaction.emoji.name !== '🔫') return;
  
  try {
    // Obtener el miembro con fetch si no está en cache
    const guild = reaction.message.guild;
    let member = guild.members.cache.get(user.id);
    if (!member) {
      member = await guild.members.fetch(user.id);
    }
    
    if (member) {
      // Quitar el rol de verificado
      await member.roles.remove(VERIFIED_ROLE_ID);
      console.log(`❌ Desverificado: ${user.tag}`);
    }
  } catch (err) {
    console.error('❌ Error al quitar rol de verificado:', err);
  }
});

// Comandos y manejo de mensajes
client.on('messageCreate', async (message) => {
  // ------------------------------
  // LOG DE MENSAJE ENVIADO (primero lo guardamos, incluso si lo borramos)
  // ------------------------------
  let shouldLogMessage = true;
  if (message.author.bot) shouldLogMessage = false;
  if (message.channel.id === MESSAGE_LOGS_CHANNEL_ID) shouldLogMessage = false;
  if (message.channel.id === SANCTION_LOGS_CHANNEL_ID) shouldLogMessage = false;
  if (message.channel.id === ERROR_LOGS_CHANNEL_ID) shouldLogMessage = false;
  
  if (shouldLogMessage) {
    try {
      const logChannel = client.channels.cache.get(MESSAGE_LOGS_CHANNEL_ID);
      if (logChannel) {
        const logEmbed = new EmbedBuilder()
          .setColor('#00FF00')
          .setTitle('📤 Mensaje Enviado')
          .setAuthor({ name: message.author.tag, iconURL: message.author.displayAvatarURL() })
          .addFields(
            { name: 'Canal', value: `<#${message.channel.id}>`, inline: true },
            { name: 'Usuario ID', value: message.author.id, inline: true },
            { name: 'Contenido', value: message.content.length > 1024 ? message.content.substring(0, 1021) + '...' : message.content || 'Sin contenido' }
          )
          .setTimestamp();
        
        await logChannel.send({ embeds: [logEmbed] });
      }
    } catch (err) {
      console.error('Error al loggear mensaje enviado:', err);
      logError(err);
    }
  }
  
  if (message.author.bot) return;
  
  // ------------------------------
  // Manejo del canal de sugerencias
  // ------------------------------
  if (message.channel.id === SUGGESTION_CHANNEL_ID) {
    // Primero procesamos el comando para no borrarlo antes de tiempo
    const msgLower = message.content.toLowerCase();
    if (msgLower.startsWith('.sugerencia ') || msgLower.startsWith('.sugerencias ')) {
      // Determinar el tamaño del slice según el comando usado
      const sliceLength = msgLower.startsWith('.sugerencia ') ? 11 : 12;
      const suggestionText = message.content.slice(sliceLength).trim();
      console.log(`📋 Nueva sugerencia de ${message.author.tag}: ${suggestionText}`);
      
      if (suggestionText) {
        const suggestionEmbed = new EmbedBuilder()
          .setColor('#FFFF00')
          .setAuthor({ name: message.author.username, iconURL: message.author.displayAvatarURL() })
          .setTitle('NUEVA SUGERENCIA')
          .setDescription(`
${suggestionText}

Vota usando las reacciones
          `)
          .setTimestamp();
        
        const suggestionMsg = await message.channel.send({ embeds: [suggestionEmbed] });
        await suggestionMsg.react('👍');
        await suggestionMsg.react('👎');
      }
      await message.delete().catch(() => {});
      return;
    }
    
    // Si no es un comando válido y no es un embed del bot, borrarlo
    if (!message.embeds.length && message.author.id !== client.user.id) {
      await message.delete().catch(() => {});
    }
  }
  
  // ------------------------------
  // Manejo del canal de "NO MANDES MENSAJES" (1516934907979497663)
  // ------------------------------
  if (message.channel.id === ANTI_RAID_CHANNEL_ID) {
    // Si es el embed del bot, no borrar
    if (message.author.id === client.user.id && message.embeds.length) {
      return;
    }
    
    // Borrar cualquier otro mensaje y sancionar
    await message.delete().catch(() => {});
    
    let infractions = antiRaidInfractions.get(message.author.id) || 0;
    infractions += 1;
    antiRaidInfractions.set(message.author.id, infractions);
    
    if (infractions === 1) {
      // Mute 10 minutos
      try {
        const member = message.guild.members.cache.get(message.author.id);
        if (member) {
          await member.timeout(10 * 60 * 1000, 'SCAM / HACKING ACCOUNT');
        }
      } catch (err) {
        console.error('Error al mute:', err);
        logError(err);
      }
    } else if (infractions >= 2) {
      // Banear
      try {
        const member = message.guild.members.cache.get(message.author.id);
        if (member) {
          await member.ban({ reason: 'SCAM / HACKING ACCOUNT' });
        }
      } catch (err) {
        console.error('Error al banear:', err);
        logError(err);
      }
    }
  }
  
  // ------------------------------
  // Comando !panelticket y !open
  // ------------------------------
  
  if (message.content.toLowerCase() === '!panelticket') {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return;
    }

    await message.delete().catch(() => {}); // Borra el mensaje del comando

    const panelEmbed = new EmbedBuilder()
      .setColor('#FF0000')
      .setTitle('📌 Sistema de Tickets')
      .setDescription(
        `📋 **| Categorías Disponibles:**\n\n` +
        `👥 **Staff** - Solicitar ayuda del staff\n` +
        `🤝 **Partner** - Información sobre alianzas y colaboraciones\n` +
        `🎁 **Sorteo** - Información sobre sorteos y giveaways\n` +
        `🆘 **Soporte General** - Ayuda técnica y soporte general\n\n\n` +
        `📅 **| Horario de Soporte:**\n\n` +
        `Nuestro equipo está disponible todos los días para ayudarte!`
      );

    // Botones de categoría
    const row1 = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('ticket_staff')
          .setLabel('👥 Staff')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('ticket_partner')
          .setLabel('🤝 Partner')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('ticket_sorteo')
          .setLabel('🎁 Sorteo')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('ticket_soporte')
          .setLabel('🆘 Soporte General')
          .setStyle(ButtonStyle.Danger)
      );

    await message.channel.send({ embeds: [panelEmbed], components: [row1] });
  }
  
  // Comando !open para reabrir tickets (solo admins)
  else if (message.content.toLowerCase().startsWith('!open')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return;
    }
    
    if (!message.channel.name.startsWith('ticket-')) {
      return message.reply({ content: 'Este comando solo se puede usar en canales de ticket.', ephemeral: true });
    }
    
    if (!closedTickets.has(message.channel.id)) {
      return message.reply({ content: 'Este ticket no está cerrado.', ephemeral: true });
    }
    
    // Reabrir el ticket: restaurar permisos del usuario
    const messages = await message.channel.messages.fetch({ limit: 10 });
    const firstMessage = messages.last();
    let ticketUser = null;
    if (firstMessage && firstMessage.mentions.users.size > 0) {
      ticketUser = firstMessage.mentions.users.first();
    }
    
    if (ticketUser) {
      await message.channel.permissionOverwrites.edit(ticketUser.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true
      });
      
      // Incrementar contador de nuevo
      let currentCount = userTickets.get(ticketUser.id) || 0;
      userTickets.set(ticketUser.id, currentCount + 1);
    }
    
    closedTickets.delete(message.channel.id);
    
    await message.reply({ content: '✅ Ticket reabierto!', ephemeral: false });
  }
  
  // Comando !close para eliminar ticket permanentemente
  else if (message.content.toLowerCase() === '!close') {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
      return;
    }
    
    if (!message.channel.name.startsWith('ticket-')) {
      return message.reply({ content: 'Este comando solo se puede usar en canales de ticket.', ephemeral: true });
    }
    
    // Obtener el usuario del ticket para decrementar el contador
    const messages = await message.channel.messages.fetch({ limit: 10 });
    const firstMessage = messages.last();
    let ticketUser = null;
    if (firstMessage && firstMessage.mentions.users.size > 0) {
      ticketUser = firstMessage.mentions.users.first();
    }
    
    if (ticketUser) {
      let currentCount = userTickets.get(ticketUser.id) || 0;
      if (currentCount > 0) {
        userTickets.set(ticketUser.id, currentCount - 1);
      }
    }
    
    // Eliminar el canal
    await message.reply({ content: '🔒 Eliminando ticket en 3 segundos...', ephemeral: false });
    setTimeout(async () => {
      await message.channel.delete();
    }, 3000);
  }
  
  // Comando !announceall para enviar anuncio a todos los DM (solo admins)
  else if (message.content.toLowerCase().startsWith('!announceall')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return;
    }
    
    // Obtener el texto del anuncio
    const announcementText = message.content.slice(12).trim();
    if (!announcementText) {
      return message.reply({ content: '❌ Por favor, escribe el texto del anuncio: `!announceall Tu texto aquí`', ephemeral: true });
    }
    
    await message.delete().catch(() => {});
    
    // Confirmación de que se está enviando
    const loadingMsg = await message.channel.send('📢 Enviando anuncios a todos los miembros del servidor...');
    
    try {
      const announcementEmbed = new EmbedBuilder()
        .setColor('#0099ff')
        .setTitle('📢 NUEVO ANUNCIO')
        .setDescription(announcementText)
        .setTimestamp();
      
      let sentCount = 0;
      let failedCount = 0;
      
      // Obtener todos los miembros
      const members = await message.guild.members.fetch();
      
      for (const [memberId, member] of members) {
        if (member.user.bot) continue; // Saltarse a los bots
        
        try {
          await member.send({ embeds: [announcementEmbed] });
          sentCount++;
        } catch (err) {
          failedCount++;
        }
      }
      
      // Actualizar mensaje de confirmación
      await loadingMsg.edit(`✅ Anuncios enviados correctamente!\n📤 Enviados: ${sentCount}\n❌ Fallidos: ${failedCount}`);
    } catch (err) {
      console.error('Error al enviar anuncios:', err);
      logError(err);
      await loadingMsg.edit('❌ Error al enviar los anuncios.');
    }
  }
  
  // ------------------------------
  // Comando .ant (antirraid)
  // ------------------------------
  else if (message.content.toLowerCase() === '.ant') {
    await message.delete().catch(() => {});
    
    const isAuthorized = ANTI_RAID_ADMINS.includes(message.author.id) || message.member.roles.cache.has(ANTI_RAID_BYPASS_ROLE);
    
    if (!isAuthorized) {
      // Embed de DENIED
      const deniedEmbed = new EmbedBuilder()
        .setColor('#FF0000')
        .setTitle('❌ ACCESS DENIED')
        .setDescription('You do not have permission to use this command.');
      return await message.channel.send({ embeds: [deniedEmbed] }).then(m => setTimeout(() => m.delete(), 5000));
    }
    
    // Embed de VERIFYING (Foto 2)
    const verifyingEmbed = new EmbedBuilder()
      .setColor('#000000')
      .setTitle('🔐 VERIFYING ACCESS')
      .setDescription('Verifying your administrator permissions...\n\n' +
        '⏳ **Status**\nChecking permissions...\n\n' +
        '👤 **User**\n' + message.author.username + '\n\n' +
        '🆔 **ID**\n' + message.author.id + '\n\n' +
        '✅ **Authorization**\nID verified in list ✅\n\n' +
        'This process will take 10 seconds | hoy a las ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
    
    const verifyBtn = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('antirraid_verify')
          .setLabel('✅ Confirm')
          .setStyle(ButtonStyle.Danger)
      );
    
    const verifyMsg = await message.channel.send({ embeds: [verifyingEmbed], components: [verifyBtn] });
    
    // Contador 10s para quitar el botón
    setTimeout(async () => {
      try {
        await verifyMsg.edit({ components: [] });
      } catch (err) {}
    }, 10000);
  }
  
  // ------------------------------
  // Comando .247 (quedarse en voz)
  // ------------------------------
  else if (message.content.toLowerCase() === '.247') {
    const voiceChannel = message.member.voice.channel;
    if (!voiceChannel) {
      return message.reply('❌ Tienes que estar en un canal de voz!');
    }
    
    // Unirse al canal de voz
    const connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: message.guild.id,
      adapterCreator: message.guild.voiceAdapterCreator,
      selfDeaf: false,
      selfMute: false,
    });
    
    // Guardar la conexión para usarla después
    const player = createAudioPlayer();
    connection.subscribe(player);
    
    await message.reply('✅ Conectado al canal de voz! Me quedo aquí.');
  }
  
  // ------------------------------
  // Comando .stop (salir de voz)
  // ------------------------------
  else if (message.content.toLowerCase() === '.stop') {
    const connection = getVoiceConnection(message.guild.id);
    if (!connection) {
      return message.reply('❌ No estoy en ningún canal de voz!');
    }
    
    connection.destroy();
    await message.reply('👋 Salí del canal de voz!');
  }
  
  // ------------------------------
  // Comando .giveaway (crear sorteo)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.giveaway')) {
    if (!message.member.roles.cache.has('1515757897341075477')) {
      return message.reply('❌ No tienes permiso para usar este comando!');
    }
    
    const filter = m => m.author.id === message.author.id;
    const messagesToDelete = [];
    
    const msg1 = await message.reply('📝 Por favor, envía el nombre del sorteo:');
    messagesToDelete.push(msg1);
    const nombreMsg = await message.channel.awaitMessages({ filter, max: 1, time: 60000 });
    if (!nombreMsg.size) return message.reply('❌ Tiempo agotado!');
    const nombre = nombreMsg.first().content;
    messagesToDelete.push(nombreMsg.first());
    
    const msg2 = await message.reply('🎁 Por favor, envía el premio del sorteo:');
    messagesToDelete.push(msg2);
    const premioMsg = await message.channel.awaitMessages({ filter, max: 1, time: 60000 });
    if (!premioMsg.size) return message.reply('❌ Tiempo agotado!');
    const premio = premioMsg.first().content;
    messagesToDelete.push(premioMsg.first());
    
    const msg3 = await message.reply('👥 Por favor, envía el número de ganadores:');
    messagesToDelete.push(msg3);
    const ganadoresMsg = await message.channel.awaitMessages({ filter, max: 1, time: 60000 });
    if (!ganadoresMsg.size) return message.reply('❌ Tiempo agotado!');
    const numGanadores = parseInt(ganadoresMsg.first().content);
    if (isNaN(numGanadores) || numGanadores < 1) return message.reply('❌ Número de ganadores inválido!');
    messagesToDelete.push(ganadoresMsg.first());
    
    const msg4 = await message.reply('🔗 Por favor, envía el número de invites necesarias:');
    messagesToDelete.push(msg4);
    const invitesMsg = await message.channel.awaitMessages({ filter, max: 1, time: 60000 });
    if (!invitesMsg.size) return message.reply('❌ Tiempo agotado!');
    const numInvites = parseInt(invitesMsg.first().content);
    if (isNaN(numInvites) || numInvites < 0) return message.reply('❌ Número de invites inválido!');
    messagesToDelete.push(invitesMsg.first());
    
    const msg5 = await message.reply('⏰ Por favor, envía el tiempo del sorteo (ej: 1h, 30m, 1d):');
    messagesToDelete.push(msg5);
    const tiempoMsg = await message.channel.awaitMessages({ filter, max: 1, time: 60000 });
    if (!tiempoMsg.size) return message.reply('❌ Tiempo agotado!');
    const tiempoStr = tiempoMsg.first().content.toLowerCase();
    let tiempoMs;
    if (tiempoStr.endsWith('h')) tiempoMs = parseInt(tiempoStr) * 60 * 60 * 1000;
    else if (tiempoStr.endsWith('m')) tiempoMs = parseInt(tiempoStr) * 60 * 1000;
    else if (tiempoStr.endsWith('d')) tiempoMs = parseInt(tiempoStr) * 24 * 60 * 60 * 1000;
    else return message.reply('❌ Formato de tiempo inválido! Usa h, m o d!');
    messagesToDelete.push(tiempoMsg.first());
    
    // Eliminar los mensajes del proceso
    for (const msg of messagesToDelete) {
      await msg.delete().catch(() => {});
    }
    
    // Generar ID del sorteo
    const giveawayId = Math.random().toString(36).substring(2, 10);
    
    // Crear embed de sorteo
    const giveawayEmbed = new EmbedBuilder()
      .setColor('#FF69B4')
      .setTitle(`🎉 ${nombre}`)
      .setDescription(`
🎁 Premio: ${premio}
👥 Ganadores: ${numGanadores}
🔗 Invites necesarias: ${numInvites}
⏰ Termina: <t:${Math.floor((Date.now() + tiempoMs) / 1000)}:R>
ID del sorteo: \`${giveawayId}\`

👥 Participantes (0):
Nadie aún!
      `)
      .setFooter({ text: 'Haz clic en el botón para participar!' })
      .setTimestamp();
    
    // Botón de participar
    const participateBtn = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`giveaway_participate_${giveawayId}`)
          .setLabel('🎉 Participar')
          .setStyle(ButtonStyle.Primary)
      );
    
    const giveawayMessage = await message.channel.send({
      embeds: [giveawayEmbed],
      components: [participateBtn]
    });
    
    // Almacenar el sorteo
    const giveawayData = {
      id: giveawayId,
      messageId: giveawayMessage.id,
      channelId: message.channel.id,
      guildId: message.guild.id,
      nombre,
      premio,
      numGanadores,
      numInvites,
      endTime: Date.now() + tiempoMs,
      winners: []
    };
    giveaways.set(giveawayId, giveawayData);
    giveawayParticipants.set(giveawayId, []);
    
    // Eliminar el mensaje del comando
    await message.delete().catch(() => {});
    
    const confirmMsg = await message.channel.send(`✅ Sorteo creado con ID: \`${giveawayId}\``);
    // Eliminar la confirmación después de 5 segundos
    setTimeout(async () => {
      await confirmMsg.delete().catch(() => {});
    }, 5000);
    
    // Log del sorteo
    const logChannel = client.channels.cache.get(GIVEAWAY_LOGS_CHANNEL_ID);
    if (logChannel) {
      const logEmbed = new EmbedBuilder()
        .setColor('#00FF00')
        .setTitle('🎉 Sorteo Creado')
        .setDescription(`
ID del sorteo: \`${giveawayId}\`
Nombre: ${nombre}
Premio: ${premio}
Ganadores: ${numGanadores}
Invites necesarias: ${numInvites}
Termina: <t:${Math.floor((Date.now() + tiempoMs) / 1000)}:R>
Creado por: <@${message.author.id}>
        `)
        .setTimestamp();
      await logChannel.send({ embeds: [logEmbed] });
    }
    
    // Temporizador para terminar el sorteo
    setTimeout(async () => {
      await endGiveaway(giveawayId);
    }, tiempoMs);
  }
  
  // ------------------------------
  // Comando .greroll (reroll ganador)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.greroll')) {
    if (!message.member.roles.cache.has('1515757897341075477')) {
      return message.reply('❌ No tienes permiso para usar este comando!');
    }
    
    const args = message.content.split(' ');
    if (args.length < 2) {
      return message.reply('❌ Por favor, envía el ID del sorteo! Ej: .greroll abc123');
    }
    
    const giveawayId = args[1];
    const giveawayData = giveaways.get(giveawayId);
    if (!giveawayData) {
      return message.reply('❌ Sorteo no encontrado!');
    }
    
    await rerollGiveaway(giveawayId, message.channel);
  }
  
  // ------------------------------
  // Comando .clear (borrar mensajes)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.clear')) {
    if (!message.member.roles.cache.has('1515757897341075477')) {
      return message.reply('❌ No tienes permiso para usar este comando!');
    }
    
    const args = message.content.split(' ');
    const amount = parseInt(args[1]);
    
    if (isNaN(amount) || amount < 1 || amount > 100) {
      return message.reply('❌ Por favor, ingresa un número entre 1 y 100!');
    }
    
    try {
      // Borrar el mensaje del comando primero
      await message.delete().catch(() => {});
      
      // Borrar los mensajes
      const deleted = await message.channel.bulkDelete(amount, true).catch(() => {});
      
      if (deleted) {
        const confirm = await message.channel.send(`✅ Se borraron ${deleted.size} mensajes!`);
        setTimeout(async () => {
          await confirm.delete().catch(() => {});
        }, 3000);
      }
    } catch (err) {
      // No hacer nada para que no salga en la consola
    }
  }
  
  // ------------------------------
  // Comando .ban (banear usuario)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.ban')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return message.reply('❌ No tienes permiso para banear!');
    }
    
    const args = message.content.split(' ');
    const userId = args[1];
    const reason = args.slice(2).join(' ') || 'SPAM/CUENTA HACKEADA';
    
    if (!userId) {
      return message.reply('❌ Por favor, ingresa el ID del usuario!');
    }
    
    try {
      // Intentar obtener el usuario para enviar DM primero
      let userToBan;
      try {
        userToBan = await client.users.fetch(userId);
      } catch (e) {
        // Si no podemos encontrar el usuario, continuamos
      }
      
      // Enviar un solo embed de DM al usuario antes de banear
      if (userToBan) {
        try {
          const dmEmbed = new EmbedBuilder()
            .setColor('#ff0000')
            .setTitle('🔨 Has sido baneado')
            .setDescription(`
**Servidor:** ${message.guild.name}
**Moderador:** ${message.author.tag}
**Razón:** ${reason}
            `)
            .setTimestamp();
          await userToBan.send({ embeds: [dmEmbed] });
        } catch (e) {
          // Si no podemos enviar DM, continuamos
        }
      }
      
      const member = await message.guild.members.ban(userId, { deleteMessageDays: 0, reason: reason }).catch(() => {});
      
      // Enviar log
      const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
      if (logChannel) {
        const logEmbed = new EmbedBuilder()
          .setColor('#ff4444')
          .setTitle('🔨 BANEO')
          .setDescription(`
**Usuario:** <@${userId}> (${userId})
**Moderador:** <@${message.author.id}>
**Razón:** ${reason}
          `)
          .setTimestamp();
        await logChannel.send({ embeds: [logEmbed] });
      }
      
      if (member) {
        await message.reply(`✅ Usuario <@${userId}> (${userId}) baneado correctamente!`);
      } else {
        await message.reply(`✅ Usuario ${userId} baneado correctamente!`);
      }
    } catch (err) {
      await message.reply('❌ No se pudo banear al usuario!');
    }
  }
  
  // ------------------------------
  // Comando .unban (desbanear usuario)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.unban')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return message.reply('❌ No tienes permiso para desbanear!');
    }
    
    const args = message.content.split(' ');
    const userId = args[1];
    const reason = args.slice(2).join(' ') || 'Sin razón';
    
    if (!userId) {
      return message.reply('❌ Por favor, ingresa el ID del usuario!');
    }
    
    try {
      await message.guild.members.unban(userId, reason).catch(() => {});
      
      // Enviar log
      const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
      if (logChannel) {
        const logEmbed = new EmbedBuilder()
          .setColor('#44ff44')
          .setTitle('✅ DESBANEO')
          .setDescription(`
**Usuario:** ${userId}
**Moderador:** <@${message.author.id}>
**Razón:** ${reason}
          `)
          .setTimestamp();
        await logChannel.send({ embeds: [logEmbed] });
      }
      
      await message.reply(`✅ Usuario ${userId} desbaneado correctamente!`);
    } catch (err) {
      await message.reply('❌ No se pudo desbanear al usuario!');
    }
  }
  
  // ------------------------------
  // Comando .timeout (timeout usuario)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.timeout')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.MuteMembers)) {
      return message.reply('❌ No tienes permiso para timeout!');
    }
    
    const args = message.content.split(' ');
    const userId = args[1];
    const timeInput = args[2];
    const reason = args.slice(3).join(' ') || 'Sin razón';
    
    if (!userId) {
      return message.reply('❌ Por favor, ingresa el ID del usuario y el tiempo (ej: .timeout 123456 10m)!');
    }
    
    let timeMs = 0;
    if (timeInput) {
      const timeMatch = timeInput.match(/^(\d+)([smhd])$/);
      if (timeMatch) {
        const amount = parseInt(timeMatch[1]);
        const unit = timeMatch[2];
        
        if (unit === 's') timeMs = amount * 1000;
        else if (unit === 'm') timeMs = amount * 60 * 1000;
        else if (unit === 'h') timeMs = amount * 60 * 60 * 1000;
        else if (unit === 'd') timeMs = amount * 24 * 60 * 60 * 1000;
      }
    }
    
    if (timeMs <= 0 || timeMs > 28 * 24 * 60 * 60 * 1000) {
      return message.reply('❌ Por favor, ingresa un tiempo válido (ej: 10m, 1h, 2d, máximo 28d)!');
    }
    
    try {
      const member = await message.guild.members.fetch(userId).catch(() => {});
      if (member) {
        // Enviar un solo embed de DM al usuario antes de timeout
        try {
          const dmEmbed = new EmbedBuilder()
            .setColor('#ffff00')
            .setTitle('⏱️ Has sido muteado')
            .setDescription(`
**Servidor:** ${message.guild.name}
**Moderador:** ${message.author.tag}
**Tiempo:** ${timeInput}
**Razón:** ${reason}
            `)
            .setTimestamp();
          await member.send({ embeds: [dmEmbed] });
        } catch (e) {
          // Si no podemos enviar DM, continuamos
        }
        
        await member.timeout(timeMs, { reason: reason });
        
        // Enviar log
        const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
        if (logChannel) {
          const logEmbed = new EmbedBuilder()
            .setColor('#ffff44')
            .setTitle('⏱️ TIMEOUT')
            .setDescription(`
**Usuario:** <@${userId}> (${userId})
**Moderador:** <@${message.author.id}>
**Tiempo:** ${timeInput}
**Razón:** ${reason}
            `)
            .setTimestamp();
          await logChannel.send({ embeds: [logEmbed] });
        }
        
        await message.reply(`✅ Usuario <@${userId}> timeout por ${timeInput} (${reason})!`);
      } else {
        await message.reply('❌ No se encontró al usuario!');
      }
    } catch (err) {
      await message.reply('❌ No se pudo timeout al usuario!');
    }
  }
  
  // ------------------------------
  // Comando .untimeout (quitar timeout)
  // ------------------------------
  else if (message.content.toLowerCase().startsWith('.untimeout')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.MuteMembers)) {
      return message.reply('❌ No tienes permiso para quitar timeout!');
    }
    
    const args = message.content.split(' ');
    const userId = args[1];
    const reason = args.slice(2).join(' ') || 'Sin razón';
    
    if (!userId) {
      return message.reply('❌ Por favor, ingresa el ID del usuario!');
    }
    
    try {
      const member = await message.guild.members.fetch(userId).catch(() => {});
      if (member) {
        await member.timeout(null, reason);
        
        // Enviar log
        const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
        if (logChannel) {
          const logEmbed = new EmbedBuilder()
            .setColor('#44ffff')
            .setTitle('✅ UNTIMEOUT')
            .setDescription(`
**Usuario:** <@${userId}> (${userId})
**Moderador:** <@${message.author.id}>
**Razón:** ${reason}
            `)
            .setTimestamp();
          await logChannel.send({ embeds: [logEmbed] });
        }
        
        await message.reply(`✅ Usuario <@${userId}> sin timeout!`);
      } else {
        await message.reply('❌ No se encontró al usuario!');
      }
    } catch (err) {
      await message.reply('❌ No se pudo quitar el timeout!');
    }
  }
  
  // ------------------------------
  // Anti links y anti discord.gg/
  // ------------------------------
  if (message.author.bot) return;
  // Si tiene el rol de bypass, no aplicar anti-link
  const hasBypassRole = message.member.roles.cache.has(ANTI_RAID_BYPASS_ROLE);
  if (!hasBypassRole && (antiRaidEnabled.links || antiRaidEnabled.discordInvite)) {
    const hasLink = /(https?:\/\/[^\s]+)/g.test(message.content);
    const hasDiscordInvite = /discord\.gg\/[^\s]+|discord\.com\/invite\/[^\s]+/g.test(message.content);
    
    if (antiRaidEnabled.links && hasLink) {
      await message.delete().catch(() => {});
      // Mute 10 minutos
      try {
        const member = message.guild.members.cache.get(message.author.id);
        if (member) {
          await member.timeout(10 * 60 * 1000, { reason: 'SPAM/CUENTA HACKEADA - Enlaces prohibidos' });
        }
      } catch (err) {
        console.error('Error al mute por links:', err);
      }
    }
    
    if (antiRaidEnabled.discordInvite && hasDiscordInvite) {
      await message.delete().catch(() => {});
      // Mute 7 días
      try {
        const member = message.guild.members.cache.get(message.author.id);
        if (member) {
          await member.timeout(7 * 24 * 60 * 60 * 1000, { reason: 'SPAM/CUENTA HACKEADA - Invitaciones prohibidas' });
        }
      } catch (err) {
        console.error('Error al mute por discord invite:', err);
      }
    }
  }
});

// Anti bots al unirse
client.on('guildMemberAdd', async (member) => {
  if (member.user.bot && antiRaidEnabled.bots) {
    try {
      await member.kick('SPAM/CUENTA HACKEADA');
    } catch (err) {
      console.error('Error al kickear bot:', err);
    }
  }
});

// Manejar interacciones de botones y modales
client.on('interactionCreate', async (interaction) => {
  console.log('Interacción recibida:', interaction.type, interaction.customId || interaction.commandName, 'de:', interaction.user.tag);

  try {

    // ------------------------------
    // Botón de verificación del antirraid
    // ------------------------------
    if (interaction.isButton() && interaction.customId === 'antirraid_verify') {
      if (!ANTI_RAID_ADMINS.includes(interaction.user.id)) {
        return interaction.reply({
          content: 'No tienes permiso para usar esto.',
          ephemeral: true
        });
      }
      
      // Editar el mensaje original para quitar el botón de verificación
      await interaction.update({ components: [] });
      
      // Embed de ACCESS GRANTED (Foto 3)
      const grantedEmbed = new EmbedBuilder()
        .setColor('#00FF00')
        .setTitle('✅ ACCESS GRANTED')
        .setDescription('Welcome <@' + interaction.user.id + '>, you have been verified and authorized.\n\n' +
          '🟢 **Status**\nAuthorized\n\n' +
          '👤 **User**\n' + interaction.user.username + '\n\n' +
          '🆔 **ID**\n' + interaction.user.id + '\n\n' +
          '⚡ **Permissions**\nAdministrator ✅\n\n' +
          'hoy a las ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
      
      await interaction.channel.send({ embeds: [grantedEmbed] });
      
      // Panel de botones (Foto4) - varias filas
      const row1 = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId('antirraid_links')
            .setLabel('🌐 Improved Links')
            .setStyle(antiRaidEnabled.links ? ButtonStyle.Success : ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId('antirraid_discord')
            .setLabel('🔗 Discord Links')
            .setStyle(antiRaidEnabled.discordInvite ? ButtonStyle.Success : ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId('antirraid_bots')
            .setLabel('🤖 Anti-Bots')
            .setStyle(antiRaidEnabled.bots ? ButtonStyle.Success : ButtonStyle.Danger)
        );
      
      // Esperar un poquito y enviar el panel
      setTimeout(async () => {
        await interaction.channel.send({ components: [row1] });
      }, 1000);
      
      // También enviar el embed de reglas en el canal 1516934907979497663 (si no existe)
      const reglasChannel = interaction.guild.channels.cache.get(ANTI_RAID_CHANNEL_ID);
      if (reglasChannel) {
        const msgs = await reglasChannel.messages.fetch({ limit: 50 });
        const existingReglasEmbed = msgs.find(m => 
          m.author.id === client.user.id && 
          m.embeds.length > 0 && 
          m.embeds[0].title && 
          m.embeds[0].title.includes('NO MANDES MENSAJE')
        );
        
        if (!existingReglasEmbed) {
          const reglasEmbed = new EmbedBuilder()
            .setColor('#FF0000')
            .setTitle('🚫 NO MANDES MENSAJE EN ESTE CANAL 🚫')
            .setDescription(`
• Eliminación inmediata
• Mute de 10 minutos
• Eliminacion de tu message y si vuelve a escribi (ban)
• Sistema siempre activo

⚠️ Los administradores también serán sancionados.
            `);
          
          await reglasChannel.send({ embeds: [reglasEmbed] });
        }
      }
    }
    
    // ------------------------------
    // Botones de toggle del antirraid
    // ------------------------------
    else if (interaction.isButton() && interaction.customId.startsWith('antirraid_')) {
      if (!ANTI_RAID_ADMINS.includes(interaction.user.id)) {
        return interaction.reply({
          content: 'No tienes permiso para usar esto.',
          ephemeral: true
        });
      }
      
      const option = interaction.customId.replace('antirraid_', '');
      if (option === 'links') {
        antiRaidEnabled.links = !antiRaidEnabled.links;
      } else if (option === 'discord') {
        antiRaidEnabled.discordInvite = !antiRaidEnabled.discordInvite;
      } else if (option === 'bots') {
        antiRaidEnabled.bots = !antiRaidEnabled.bots;
      }
      
      // Actualizar los botones
      const row1 = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId('antirraid_links')
            .setLabel('🌐 Improved Links')
            .setStyle(antiRaidEnabled.links ? ButtonStyle.Success : ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId('antirraid_discord')
            .setLabel('🔗 Discord Links')
            .setStyle(antiRaidEnabled.discordInvite ? ButtonStyle.Success : ButtonStyle.Danger),
          new ButtonBuilder()
            .setCustomId('antirraid_bots')
            .setLabel('🤖 Anti-Bots')
            .setStyle(antiRaidEnabled.bots ? ButtonStyle.Success : ButtonStyle.Danger)
        );
      
      await interaction.update({ components: [row1] });
    }
    
    // ------------------------------
    // Botones de sorteo
    // ------------------------------
    else if (interaction.isButton() && interaction.customId.startsWith('giveaway_participate_')) {
      const giveawayId = interaction.customId.replace('giveaway_participate_', '');
      const giveawayData = giveaways.get(giveawayId);
      
      if (!giveawayData) {
        return interaction.reply({ content: '❌ Este sorteo ya terminó o no existe!', ephemeral: true });
      }
      
      // Verificar si ya está participando
      let participants = giveawayParticipants.get(giveawayId) || [];
      if (participants.includes(interaction.user.id)) {
        return interaction.reply({ content: '❌ Ya estás participando en este sorteo!', ephemeral: true });
      }
      
      // Verificar invites necesarias
      if (giveawayData.numInvites > 0) {
        const invites = await interaction.guild.invites.fetch();
        let userInvites = 0;
        for (const invite of invites.values()) {
          if (invite.inviterId === interaction.user.id) {
            userInvites += invite.uses;
          }
        }
        if (userInvites < giveawayData.numInvites) {
          return interaction.reply({ 
            content: `❌ Necesitas ${giveawayData.numInvites} invites para participar! Tienes ${userInvites}!`, 
            ephemeral: true 
          });
        }
      }
      
      // Agregar al participante
      participants.push(interaction.user.id);
      giveawayParticipants.set(giveawayId, participants);
      
      // Actualizar el embed con el nuevo participante
      await updateGiveawayEmbed(giveawayId);
      
      await interaction.reply({ content: '✅ Te has registrado en el sorteo!', ephemeral: true });
    }

    // ------------------------------
    // Botones de categoría (crear ticket)
    // ------------------------------
    else if (interaction.isButton() && ['ticket_staff', 'ticket_partner', 'ticket_sorteo', 'ticket_soporte'].includes(interaction.customId)) {
      const category = interaction.customId.replace('ticket_', '');
      const categories = {
        staff: { name: 'Staff', emoji: '👥' },
        partner: { name: 'Partner', emoji: '🤝' },
        sorteo: { name: 'Sorteo', emoji: '🎁' },
        soporte: { name: 'Soporte General', emoji: '🆘' }
      };

      const catInfo = categories[category];
      if (!catInfo) return;

      // Verificar si el usuario ya tiene un ticket
      let userTicketCount = userTickets.get(interaction.user.id) || 0;
      if (userTicketCount >= 1) {
        return interaction.reply({
          content: '¡Ya tienes un ticket abierto! Por favor, cierra el anterior antes de abrir uno nuevo.',
          ephemeral: true
        });
      }

      // Crear el canal de ticket
      const guild = interaction.guild;
      const ticketChannel = await guild.channels.create({
        name: `ticket-${category}-${interaction.user.username}`,
        type: ChannelType.GuildText,
        parent: TICKET_CATEGORY_ID,
        permissionOverwrites: [
          {
            id: guild.id,
            deny: [PermissionsBitField.Flags.ViewChannel]
          },
          {
            id: interaction.user.id,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory
            ]
          },
          {
            id: STAFF_ROLE_ID,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.SendMessages,
              PermissionsBitField.Flags.ReadMessageHistory,
              PermissionsBitField.Flags.ManageChannels
            ]
          }
        ]
      });

      // Incrementar contador de tickets del usuario
      userTickets.set(interaction.user.id, userTicketCount + 1);

      // Embed de ticket
      const ticketEmbed = new EmbedBuilder()
        .setColor('#2B2D31')
        .setTitle('🎫 Información del Ticket')
        .setDescription(
          `**Tipo de Ticket:** ${catInfo.emoji} ${catInfo.name}\n` +
          `**Creado por:** <@${interaction.user.id}>\n\n` +
          `🇪🇸 Espera respuesta del staff. No hagas spam de menciones.\n` +
          `🇺🇸 Please wait for staff response. No spam mention.\n` +
          `🇧🇷 Aguarde resposta da equipe. Não faça spam menção.\n\n` +
          `Ticket ${userTicketCount + 1}/1 para este usuario | <t:${Math.floor(Date.now() / 1000)}:R>`
        );

      // Botones de control de ticket
      const row2 = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId('ticket_rename')
            .setLabel('✏️ Renombrar')
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId('ticket_take')
            .setLabel('✅ Tomar Ticket')
            .setStyle(ButtonStyle.Secondary)
        );

      const row3 = new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
            .setCustomId('ticket_close')
            .setLabel('🔒 Cerrar Ticket')
            .setStyle(ButtonStyle.Danger)
        );

      await ticketChannel.send({
        content: `<@${interaction.user.id}> <@&${STAFF_ROLE_ID}>`,
        embeds: [ticketEmbed],
        components: [row2, row3]
      });

      await interaction.reply({
        content: `¡Ticket creado! <#${ticketChannel.id}>`,
        ephemeral: true
      });
    }

    // Botón Tomar Ticket
    else if (interaction.isButton() && interaction.customId === 'ticket_take') {
      if (!interaction.member.roles.cache.has(STAFF_ROLE_ID)) {
        return interaction.reply({
          content: 'No tienes permiso para usar este botón.',
          ephemeral: true
        });
      }

      // Embed rojo para tomar ticket
      const takeEmbed = new EmbedBuilder()
        .setColor('#FF0000')
        .setTitle('✅ Ticket Reclamado')
        .setDescription(`<@${interaction.user.id}> ha tomado este ticket.`);

      await interaction.reply({
        embeds: [takeEmbed],
        ephemeral: false
      });
    }

    // Botón Cerrar Ticket
    else if (interaction.isButton() && interaction.customId === 'ticket_close') {
      if (!interaction.member.roles.cache.has(STAFF_ROLE_ID)) {
        return interaction.reply({
          content: 'No tienes permiso para usar este botón.',
          ephemeral: true
        });
      }

      // Encontrar el usuario que creó el ticket
      let ticketUser = null;
      const messages = await interaction.channel.messages.fetch({ limit: 10 });
      const firstMessage = messages.last();
      if (firstMessage && firstMessage.mentions.users.size > 0) {
        ticketUser = firstMessage.mentions.users.first();
      }

      // Generar transcript/registro del ticket
      const allMessages = await interaction.channel.messages.fetch({ limit: 100 });
      const transcriptText = allMessages.reverse().map(msg => {
        const date = new Date(msg.createdTimestamp).toLocaleString('es-ES');
        return `[${date}] ${msg.author.tag}: ${msg.content}`;
      }).join('\n\n');

      // Guardar transcript como archivo
      const fs = require('fs');
      const transcriptPath = `./transcript-${interaction.channel.id}.txt`;
      fs.writeFileSync(transcriptPath, transcriptText);

      // Enviar transcript al canal
      const transcriptChannel = interaction.guild.channels.cache.get(TRANSCRIPT_CHANNEL_ID);
      if (transcriptChannel) {
        const transcriptEmbed = new EmbedBuilder()
          .setColor('#2B2D31')
          .setTitle('📄 Ticket Cerrado')
          .setDescription(
            `**Canal:** ${interaction.channel.name}\n` +
            `**Cerrado por:** <@${interaction.user.id}>\n` +
            `**Creado por:** ${ticketUser ? `<@${ticketUser.id}>` : 'Desconocido'}`
          )
          .setTimestamp();

        await transcriptChannel.send({
          embeds: [transcriptEmbed],
          files: [transcriptPath]
        });
      }

      // Borrar el archivo temporal
      fs.unlinkSync(transcriptPath);

      // Resetear contador de tickets
      if (ticketUser) {
        let count = userTickets.get(ticketUser.id) || 0;
        if (count > 0) {
          userTickets.set(ticketUser.id, count - 1);
        }
        // Quitar permisos al usuario (solo admins/staff pueden ver)
        await interaction.channel.permissionOverwrites.edit(ticketUser.id, {
          ViewChannel: false,
          SendMessages: false,
          ReadMessageHistory: false
        });
      }
      
      // Marcar ticket como cerrado
      closedTickets.add(interaction.channel.id);

      // Embed de cierre en 10s
      const closeEmbed = new EmbedBuilder()
        .setColor('#FF0000')
        .setTitle('🔒 Cerrando Ticket')
        .setDescription('Este ticket se cerrará en 10 segundos. El canal quedará visible solo para administradores. Usa `!open` para reabrirlo.');

      await interaction.reply({
        embeds: [closeEmbed],
        ephemeral: false
      });
    }

    // Botón Renombrar (abre modal)
    else if (interaction.isButton() && interaction.customId === 'ticket_rename') {
      if (!interaction.member.roles.cache.has(STAFF_ROLE_ID)) {
        return interaction.reply({
          content: 'No tienes permiso para usar este botón.',
          ephemeral: true
        });
      }

      // Crear modal para renombrar
      const { ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
      const modal = new ModalBuilder()
        .setCustomId('rename_modal')
        .setTitle('Renombrar Ticket');

      const newNameInput = new TextInputBuilder()
        .setCustomId('new_ticket_name')
        .setLabel('Nuevo nombre del ticket')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('ticket-staff-nombre')
        .setRequired(true);

      const firstActionRow = new ActionRowBuilder().addComponents(newNameInput);
      modal.addComponents(firstActionRow);

      await interaction.showModal(modal);
    }

    // Manejar envío del modal de renombrar
    else if (interaction.isModalSubmit() && interaction.customId === 'rename_modal') {
      if (!interaction.member.roles.cache.has(STAFF_ROLE_ID)) {
        return interaction.reply({
          content: 'No tienes permiso para usar esta función.',
          ephemeral: true
        });
      }

      const newName = interaction.fields.getTextInputValue('new_ticket_name');
      await interaction.channel.setName(newName);
      
      // No enviar mensaje al renombrar
      await interaction.deferUpdate();
    }

  } catch (error) {
    console.error('Error en interacción:', error);
    if (!interaction.replied && !interaction.deferred) {
      try {
        await interaction.reply({ content: 'Ocurrió un error. Revisa la consola para más detalles.', ephemeral: true });
      } catch (e) {
        console.error('No se pudo responder a la interacción:', e);
      }
    }
  }
});

// Sistema de bienvenidas
client.on('guildMemberAdd', async (member) => {
  try {
    if (member.guild.id !== GUILD_ID) {
      return;
    }

    const welcomeChannel = member.guild.channels.cache.get(WELCOME_CHANNEL_ID);
    
    if (!welcomeChannel) {
      console.log('Canal de bienvenidas no encontrado');
      return;
    }

    const memberCount = member.guild.memberCount;

    const welcomeEmbed = new EmbedBuilder()
      .setColor('#FF69B4')
      .setTitle('👋 ¡BIENVENIDO/A A CHETOS !')
      .setDescription(`<@${member.id}>`)
      .addFields(
        { name: '✨ Bienvenido/a al paraiso de CHETOS', value: '\u200B' },
        { name: '🛍️ Comunidad: CHETOS', value: `\nSomos **${memberCount}** miembros en el servidor` },
        { name: '📜 Normativa', value: `Asegúrate de leer la normativa en el canal:\n<#${RULES_CHANNEL_ID}>` },
        { name: '✅ Verificate', value: `Para poder acceder a todos los canales verificate en\n<#${VERIFY_CHANNEL_ID}>` },
        { name: '💡 Ayuda', value: `Si necesitas ayuda, no dudes en abrir ticket en <#${TICKET_CHANNEL_ID}>` }
      )
      .setThumbnail(member.user.displayAvatarURL({ dynamic: true, size: 512 }))
      .setTimestamp();

    await welcomeChannel.send({ embeds: [welcomeEmbed] });
  } catch (error) {
    console.error('Error al enviar mensaje de bienvenida:', error);
    logError(error);
  }
});

// ------------------------------
// LOGS DE MENSAJES ELIMINADOS
// ------------------------------
client.on('messageDelete', async (message) => {
  if (message.author.bot) return;
  
  try {
    const logChannel = client.channels.cache.get(MESSAGE_LOGS_CHANNEL_ID);
    if (!logChannel) return;
    
    const logEmbed = new EmbedBuilder()
      .setColor('#FF0000')
      .setTitle('🗑️ Mensaje Eliminado')
      .setAuthor({ name: message.author?.tag || 'Desconocido', iconURL: message.author?.displayAvatarURL() || '' })
      .addFields(
        { name: 'Canal', value: `<#${message.channel.id}>`, inline: true },
        { name: 'Usuario ID', value: message.author?.id || 'Desconocido', inline: true },
        { name: 'Contenido', value: message.content.length > 1024 ? message.content.substring(0, 1021) + '...' : message.content || 'Sin contenido' }
      )
      .setTimestamp();
    
    await logChannel.send({ embeds: [logEmbed] });
  } catch (err) {
    console.error('Error al loggear mensaje eliminado:', err);
    logError(err);
  }
});

// ------------------------------
// LOGS DE SANCIONES (MUTE/BAN)
// ------------------------------
// Log de timeout (mute)
client.on('guildMemberUpdate', async (oldMember, newMember) => {
  try {
    const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
    if (!logChannel) return;
    
    // Mute añadido
    if (!oldMember.communicationDisabledUntilTimestamp && newMember.communicationDisabledUntilTimestamp) {
      const duration = Math.round((newMember.communicationDisabledUntilTimestamp - Date.now()) / 1000);
      const durationText = duration < 60 ? `${duration} segundos` : duration < 3600 ? `${Math.round(duration / 60)} minutos` : duration < 86400 ? `${Math.round(duration / 3600)} horas` : `${Math.round(duration / 86400)} días`;
      const reason = newMember.communicationDisabledReason || 'Sin motivo especificado';
      
      // Enviar DM al usuario
      try {
        const dmEmbed = new EmbedBuilder()
          .setColor('#FFA500')
          .setTitle('🔇 Has sido muteado/a')
          .addFields(
            { name: 'Duración', value: durationText, inline: false },
            { name: 'Motivo', value: reason, inline: false }
          )
          .setTimestamp();
        await newMember.user.send({ embeds: [dmEmbed] });
      } catch (err) {
        console.error('Error al enviar DM de muteo:', err);
      }
      
      const logEmbed = new EmbedBuilder()
        .setColor('#FFA500')
        .setTitle('🔇 Muteo')
        .setAuthor({ name: newMember.user.tag, iconURL: newMember.user.displayAvatarURL() })
        .addFields(
          { name: 'Usuario', value: `<@${newMember.user.id}>`, inline: true },
          { name: 'ID', value: newMember.user.id, inline: true },
          { name: 'Duración', value: durationText, inline: false },
          { name: 'Motivo', value: reason }
        )
        .setTimestamp();
      
      await logChannel.send({ embeds: [logEmbed] });
    }
    
    // Mute quitado
    if (oldMember.communicationDisabledUntilTimestamp && !newMember.communicationDisabledUntilTimestamp) {
      const logEmbed = new EmbedBuilder()
        .setColor('#00FF00')
        .setTitle('🔊 Desmuteado')
        .setAuthor({ name: newMember.user.tag, iconURL: newMember.user.displayAvatarURL() })
        .addFields(
          { name: 'Usuario', value: `<@${newMember.user.id}>`, inline: true },
          { name: 'ID', value: newMember.user.id, inline: true }
        )
        .setTimestamp();
      
      await logChannel.send({ embeds: [logEmbed] });
    }
  } catch (err) {
    console.error('Error al loggear mute:', err);
    logError(err);
  }
});

// Log de ban
client.on('guildBanAdd', async (ban) => {
  try {
    const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
    if (!logChannel) return;
    
    const reason = ban.reason || 'Sin motivo especificado';
    
    // Enviar DM al usuario
    try {
      const dmEmbed = new EmbedBuilder()
        .setColor('#FF0000')
        .setTitle('⛔ Has sido baneado/a')
        .addFields(
          { name: 'Motivo', value: reason, inline: false }
        )
        .setTimestamp();
      await ban.user.send({ embeds: [dmEmbed] });
    } catch (err) {
      console.error('Error al enviar DM de baneo:', err);
    }
    
    const logEmbed = new EmbedBuilder()
      .setColor('#FF0000')
      .setTitle('⛔ Baneo')
      .setAuthor({ name: ban.user.tag, iconURL: ban.user.displayAvatarURL() })
      .addFields(
        { name: 'Usuario', value: `<@${ban.user.id}>`, inline: true },
        { name: 'ID', value: ban.user.id, inline: true },
        { name: 'Motivo', value: reason }
      )
      .setTimestamp();
    
    await logChannel.send({ embeds: [logEmbed] });
  } catch (err) {
    console.error('Error al loggear ban:', err);
    logError(err);
  }
});

// Log de desban
client.on('guildBanRemove', async (ban) => {
  try {
    const logChannel = client.channels.cache.get(SANCTION_LOGS_CHANNEL_ID);
    if (!logChannel) return;
    
    const logEmbed = new EmbedBuilder()
      .setColor('#00FF00')
      .setTitle('✅ Desbaneado')
      .setAuthor({ name: ban.user.tag, iconURL: ban.user.displayAvatarURL() })
      .addFields(
        { name: 'Usuario', value: `<@${ban.user.id}>`, inline: true },
        { name: 'ID', value: ban.user.id, inline: true }
      )
      .setTimestamp();
    
    await logChannel.send({ embeds: [logEmbed] });
  } catch (err) {
    console.error('Error al loggear desban:', err);
    logError(err);
  }
});

// ------------------------------
// FUNCION PARA REPRODUCIR CANCIONES
// ------------------------------
async function playSong(guildId, song) {
  const queue = musicQueues.get(guildId);
  if (!song) {
    queue.connection.destroy();
    musicQueues.delete(guildId);
    listenersAdded.delete(guildId);
    return;
  }

  try {
    console.log('Iniciando reproducción de:', song.title);
    console.log('URL:', song.url);
    
    // Crear stream de audio con play-dl (usando FFmpeg)
    const stream = await play.stream(song.url, {
      quality: 2,
      discordPlayerCompatibility: true
    });
    console.log('Stream creado, tipo:', stream.type);
    
    const resource = createAudioResource(stream.stream, {
      inputType: stream.type,
      inlineVolume: true,
    });
    console.log('Audio resource creado');

    // Suscribir el player a la conexión
    queue.connection.subscribe(queue.player);
    console.log('Player suscrito a la conexión');
    
    queue.player.play(resource);
    console.log('Play iniciado');

    // Añadir listeners solo una vez
    if (!listenersAdded.has(guildId)) {
      console.log('Añadiendo listeners por primera vez');
      
      // Cuando la canción termine, reproducir la siguiente
      queue.player.on('idle', () => {
        console.log('Player en idle, siguiente canción');
        const q = musicQueues.get(guildId);
        if (q) {
          q.songs.shift();
          playSong(guildId, q.songs[0]);
        }
      });

      // Cuando empiece a reproducir
      queue.player.on('playing', () => {
        console.log('Reproducción iniciada');
      });

      // Manejar errores
      queue.player.on('error', (error) => {
        console.error('Error en el reproductor:', error);
        logError(error);
      });

      listenersAdded.add(guildId);
    }
  } catch (error) {
    console.error('Error al reproducir canción:', error);
    logError(error);
  }
}

// ------------------------------
// FUNCIONES DE SORTEOS
// ------------------------------
// Función para mezclar un array (Fisher-Yates Shuffle)
function shuffleArray(array) {
  const shuffledArray = [...array];
  for (let i = shuffledArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledArray[i], shuffledArray[j]] = [shuffledArray[j], shuffledArray[i]];
  }
  return shuffledArray;
}

async function endGiveaway(giveawayId) {
  const giveawayData = giveaways.get(giveawayId);
  if (!giveawayData) return;
  
  const channel = client.channels.cache.get(giveawayData.channelId);
  if (!channel) return;
  
  // Obtener participantes válidos
  let participants = giveawayParticipants.get(giveawayId) || [];
  let validParticipants = [];
  
  // Verificar invites de los participantes
  if (giveawayData.numInvites > 0) {
    const invites = await channel.guild.invites.fetch();
    for (const userId of participants) {
      let userInvites = 0;
      for (const invite of invites.values()) {
        if (invite.inviterId === userId) {
          userInvites += invite.uses;
        }
      }
      if (userInvites >= giveawayData.numInvites) {
        validParticipants.push(userId);
      }
    }
  } else {
    validParticipants = participants;
  }
  
  // Mezclar la lista de participantes para mayor aleatoriedad
  validParticipants = shuffleArray(validParticipants);
  
  // Escoger ganadores
  let winners = [];
  if (validParticipants.length > 0) {
    for (let i = 0; i < giveawayData.numGanadores && validParticipants.length > 0; i++) {
      const randomIndex = Math.floor(Math.random() * validParticipants.length);
      winners.push(validParticipants[randomIndex]);
      validParticipants.splice(randomIndex, 1);
    }
  }
  
  giveawayData.winners = winners;
  
  // Actualizar el embed del sorteo
  try {
    const giveawayMessage = await channel.messages.fetch(giveawayData.messageId);
    const updatedEmbed = EmbedBuilder.from(giveawayMessage.embeds[0])
      .setTitle(`🎉 ${giveawayData.nombre} - TERMINADO`)
      .setColor('#00FF00')
      .setDescription(`
🎁 Premio: ${giveawayData.premio}
👥 Ganadores: ${winners.length > 0 ? winners.map(id => `<@${id}>`).join(', ') : 'Nadie'}
🔗 Invites necesarias: ${giveawayData.numInvites}
ID del sorteo: \`${giveawayId}\`
      `);
    await giveawayMessage.edit({ embeds: [updatedEmbed], components: [] });
  } catch (err) {
    console.error('Error al actualizar mensaje de sorteo:', err);
  }
  
  // Anunciar ganadores
  if (winners.length > 0) {
    await channel.send(`🎉 Felicidades a ${winners.map(id => `<@${id}>`).join(', ')} por ganar **${giveawayData.premio}**!`);
  } else {
    await channel.send('😢 No hubo ganadores en este sorteo!');
  }
  
  // Log del sorteo terminado
  const logChannel = client.channels.cache.get(GIVEAWAY_LOGS_CHANNEL_ID);
  if (logChannel) {
    const logEmbed = new EmbedBuilder()
      .setColor('#FFA500')
      .setTitle('🎉 Sorteo Terminado')
      .setDescription(`
ID del sorteo: \`${giveawayId}\`
Nombre: ${giveawayData.nombre}
Premio: ${giveawayData.premio}
Ganadores: ${winners.length > 0 ? winners.map(id => `<@${id}>`).join(', ') : 'Nadie'}
Participantes: ${participants.length}
      `)
      .setTimestamp();
    await logChannel.send({ embeds: [logEmbed] });
  }
}

async function updateGiveawayEmbed(giveawayId) {
  const giveawayData = giveaways.get(giveawayId);
  if (!giveawayData) return;
  
  const channel = client.channels.cache.get(giveawayData.channelId);
  if (!channel) return;
  
  try {
    const giveawayMessage = await channel.messages.fetch(giveawayData.messageId);
    const participants = giveawayParticipants.get(giveawayId) || [];
    
    // Crear la lista de participantes
    let participantsList = '';
    if (participants.length > 0) {
      participantsList = participants.map(id => `<@${id}>`).join('\n');
    } else {
      participantsList = 'Nadie aún!';
    }
    
    const updatedEmbed = new EmbedBuilder()
      .setColor('#FF69B4')
      .setTitle(`🎉 ${giveawayData.nombre}`)
      .setDescription(`
🎁 Premio: ${giveawayData.premio}
👥 Ganadores: ${giveawayData.numGanadores}
🔗 Invites necesarias: ${giveawayData.numInvites}
⏰ Termina: <t:${Math.floor(giveawayData.endTime / 1000)}:R>
ID del sorteo: \`${giveawayId}\`

👥 Participantes (${participants.length}):
${participantsList}
      `)
      .setFooter({ text: 'Haz clic en el botón para participar!' })
      .setTimestamp();
    
    await giveawayMessage.edit({ embeds: [updatedEmbed] });
  } catch (err) {
    console.error('Error al actualizar embed de sorteo:', err);
  }
}

async function rerollGiveaway(giveawayId, channel) {
  const giveawayData = giveaways.get(giveawayId);
  if (!giveawayData) {
    return channel.send('❌ Sorteo no encontrado!');
  }
  
  // Obtener participantes válidos
  let participants = giveawayParticipants.get(giveawayId) || [];
  let validParticipants = [];
  
  // Verificar invites de los participantes
  if (giveawayData.numInvites > 0) {
    const invites = await channel.guild.invites.fetch();
    for (const userId of participants) {
      let userInvites = 0;
      for (const invite of invites.values()) {
        if (invite.inviterId === userId) {
          userInvites += invite.uses;
        }
      }
      if (userInvites >= giveawayData.numInvites) {
        validParticipants.push(userId);
      }
    }
  } else {
    validParticipants = participants;
  }
  
  // Mezclar la lista de participantes para mayor aleatoriedad
  validParticipants = shuffleArray(validParticipants);
  
  // Escoger nuevos ganadores
  let newWinners = [];
  if (validParticipants.length > 0) {
    for (let i = 0; i < giveawayData.numGanadores && validParticipants.length > 0; i++) {
      const randomIndex = Math.floor(Math.random() * validParticipants.length);
      newWinners.push(validParticipants[randomIndex]);
      validParticipants.splice(randomIndex, 1);
    }
  }
  
  giveawayData.winners = newWinners;
  
  // Anunciar nuevos ganadores
  if (newWinners.length > 0) {
    await channel.send(`🔄 Reroll! Felicidades a los nuevos ganadores: ${newWinners.map(id => `<@${id}>`).join(', ')} por ganar **${giveawayData.premio}**!`);
  } else {
    await channel.send('😢 No hubo ganadores en este reroll!');
  }
  
  // Log del reroll
  const logChannel = client.channels.cache.get(GIVEAWAY_LOGS_CHANNEL_ID);
  if (logChannel) {
    const logEmbed = new EmbedBuilder()
      .setColor('#FFFF00')
      .setTitle('🔄 Reroll de Sorteo')
      .setDescription(`
ID del sorteo: \`${giveawayId}\`
Nombre: ${giveawayData.nombre}
Premio: ${giveawayData.premio}
Nuevos ganadores: ${newWinners.length > 0 ? newWinners.map(id => `<@${id}>`).join(', ') : 'Nadie'}
      `)
      .setTimestamp();
    await logChannel.send({ embeds: [logEmbed] });
  }
}

// ------------------------------
// FUNCION PARA LOGGEAR ERRORES
// ------------------------------
async function logError(error) {
  try {
    const errorChannel = client.channels.cache.get(ERROR_LOGS_CHANNEL_ID);
    if (!errorChannel) return;
    
    const errorEmbed = new EmbedBuilder()
      .setColor('#FF0000')
      .setTitle('⚠️ Error en el Bot')
      .setDescription(`\`\`\`${error.stack ? error.stack.substring(0, 1800) : error.message || 'Error sin información'}\`\`\``)
      .setTimestamp();
    
    await errorChannel.send({ embeds: [errorEmbed] });
  } catch (err) {
    console.error('Error al enviar log de error:', err);
  }
}

// ------------------------------
// CAPTURAR ERRORES NO MANEJADOS
// ------------------------------
process.on('uncaughtException', async (error) => {
  console.error('Uncaught Exception:', error);
  await logError(error);
});

process.on('unhandledRejection', async (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  await logError(new Error(`Unhandled Rejection: ${reason}`));
});

client.login(process.env.DISCORD_TOKEN);
