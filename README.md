# Bot de Discord para CHETOS

Bot con sistema de bienvenidas para el servidor de Discord CHETOS.

## Configuración

1. **Instalar dependencias**:
   ```bash
   npm install
   ```

2. **Configurar credenciales**:
   - Abre el archivo `.env` y reemplaza:
     - `tu-token-aqui` por tu token del bot de Discord.
     - `tu-id-del-servidor-aqui` por el ID de tu servidor Discord.
   - Puedes obtener el token desde el [Portal de Desarrolladores de Discord](https://discord.com/developers/applications).
   - Para obtener el ID del servidor: Activa el modo desarrollador en Discord (Configuración > Avanzado > Modo desarrollador), luego haz clic derecho en tu servidor y selecciona "Copiar ID".

3. **Configurar el bot en Discord**:
   - Ve al Portal de Desarrolladores de Discord, crea una aplicación y un bot.
   - Habilita los "Privileged Gateway Intents" (Presence Intent y Server Members Intent) en la sección "Bot".
   - Invita al bot a tu servidor con el enlace OAuth2 (asegúrate de darle los permisos necesarios: Enviar mensajes, Embed Links, Leer canales).

4. **Ejecutar el bot**:
   ```bash
   npm start
   ```

## Características

- Envía un embed personalizado cuando un nuevo miembro se une al servidor.
- Muestra el contador de miembros en tiempo real.
- Enlaza a los canales de normativa, verificación y tickets.
