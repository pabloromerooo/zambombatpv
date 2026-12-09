# Solera TPV · servidor local (hub)

Conexión **fija** entre barra y cocina: los móviles se reconectan solos al abrir la app, aunque la cierren o estén mucho tiempo fuera. Sin internet y sin escanear QR.
Si el servidor no está, la app sigue funcionando como siempre con el emparejamiento por QR.

## Instalación (una sola vez, con internet, en la tablet de cocina)

1. Instala **Termux** desde F‑Droid (no la versión de Play Store).
2. En Termux:
   ```sh
   pkg update && pkg install nodejs git
   git clone https://github.com/pabloromerooo/zambombatpv.git
   cd zambombatpv/hub
   node pull.js admin@voldenstudio.com TU_CONTRASEÑA   # baja la carta, el objetivo y el código del evento
   ```
3. Cada vez que cambies la carta o el código en `/admin`, repite `node pull.js …` (con internet) y `git pull`.

## El día del evento

1. Activa el **Wi‑Fi del evento** (hotspot del móvil Android o router de viaje) y conecta la tablet y los móviles.
2. En Termux: `sh start.sh` (o `node hub.js`). Muestra el código del evento y las direcciones.
3. En la tablet, abre **http://localhost:8787** en Chrome → *Cocina* → entra con nombre y código.
   Menú → **Enlace para los móviles** muestra un QR con la dirección.
4. Los camareros escanean ese QR con la cámara del móvil (o escriben la dirección), entran con su nombre y el código, y listo.
   Para tenerla a mano: *Añadir a pantalla de inicio*.

## Caja (efectivo)

- Las 2 personas de caja entran con su nombre y el código, eligiendo **Caja** (o con una cuenta de rol Caja creada en `/admin` → Equipo).
- Cada pedido en efectivo les aparece solo, con lo que hay que cobrar, lo que dan y **la vuelta a preparar**. Solo caja puede cerrarlo (**COBRADO**); la tarjeta se da por cobrada al momento.
- La caja necesita el servidor local: sin él no recibe los pedidos.

## Dos servidores a la vez (por si uno falla)

Puedes tener dos (o más) ordenadores con el servidor encendido. Se reenvían los mensajes entre ellos y, si uno se cae, los móviles, cocina y caja saltan solos al otro.

1. Prepara los dos igual (`node pull.js ...`) y conéctalos al mismo Wi-Fi.
2. Al arrancar cada uno te muestra su dirección (`192.168.x.x:8787`). Arranca cada uno diciéndole la dirección del otro:
   ```
   node hub.js --peers IP_DEL_OTRO:8787
   ```
   (en Termux: `sh start.sh --peers IP_DEL_OTRO:8787`). Verás "enlazado con el servidor ...".
3. Cada dispositivo entra por cualquiera de los dos. Al cargar la app aprende la dirección del otro y, si el suyo falla, cambia solo en unos segundos.
4. Si recargas la app con su servidor caído, tienes que abrir la dirección del que siga vivo.
5. Hace falta Node 22 o superior en los dos. Con un router, reserva una IP fija para cada ordenador para que las direcciones no cambien.

## Compartir el informe

En el panel (`/admin`), el botón **Compartir informe** crea un archivo HTML con el resumen (ventas, forma de cobro, por camarero, más vendido, por hora). Va sin PIN ni controles: se puede mandar por WhatsApp o correo y se abre en cualquier móvil u ordenador, sin internet del evento. Es una foto del momento en que lo generas.

## Varias cocinas y varias cajas

Puedes tener todas las que quieras: el servidor numera los pedidos (misma numeración en todas), reenvía lo que marca cada cocina (platos hechos, marchando, listo, anulado) y lo que cobra cada caja, y al conectarse o reconectarse una cocina o caja le reenvía lo ocurrido. Si dos cocinas tocan el mismo pedido a la vez, gana el último cambio. El fondo de caja es de cada dispositivo.

## Notas

- La tablet debe estar enchufada y con Termux abierto (`start.sh` usa `termux-wake-lock`). Desactiva el ahorro de batería de Termux.
- En este modo no hay cuentas de la nube: se entra con nombre + código del evento. La carta sale de `data/config.json` (la que bajó `pull.js`).
- La copia de seguridad en la nube y las ventas en `/admin` solo cubren los móviles que usen la versión normal (https://solera.voldenstudio.com). Los pedidos del modo servidor se guardan en cada móvil y en la tablet; el cierre de caja sigue funcionando igual.
- Si cambia la IP de la tablet, el enlace cambia: usa de nuevo *Enlace para los móviles*.

## Panel de administrador local (funciona sin internet)

Al arrancar el servidor sale una línea `Panel de administrador → http://localhost:8787/admin (PIN: …)`.
Ábrelo en el Mac (o en cualquier dispositivo de la red con `http://IP:8787/admin`) y escribe el PIN.
El PIN se guarda en `hub/data/local.json`; para fijarlo: `node hub.js --admin-pin 1234`.

Muestra en vivo: ventas totales, ticket medio, donativos, efectivo por cobrar/cobrado en caja, forma de cobro, ventas por camarero, lo más vendido, ventas por hora, dispositivos conectados, y exporta CSV.
**Bizum por camarero**: marca/desmarca a cada uno (o añade un nombre); el móvil lo recibe en menos de 45 s.

Limitaciones: el resumen solo incluye lo que el servidor ha visto desde que arrancó (se guarda en `data/ledger.json`); con dos servidores, los permisos de Bizum se cambian en cada uno.

### Editar la carta desde el panel local
En `/admin` → **Carta y precios** puedes cambiar nombres, precios, barra/cocina, añadir o borrar productos y categorías, y el objetivo. Se guarda en `hub/data/local.json` y **manda sobre** lo que baje `pull.js`. Los móviles la reciben en ~30 s. "Volver a la carta de la nube" descarta lo editado. Con dos servidores, edita la carta en los dos.

Para **traer la carta de la nube** (la que editas en https://solera.voldenstudio.com/admin) al servidor: con internet, en `hub/`, `node pull.js correo contraseña`. Sustituye la carta editada en el panel local (con `--conservar` al final se mantiene). No hace falta reiniciar el servidor.

## Enlace para camareros de prueba (sin cuenta)
`https://solera.voldenstudio.com/?camarero` → pide solo el nombre y entra como camarero (solo barra; no puede abrir cocina, caja ni admin). Los pedidos no llegan a cocina/caja ni a la nube: es para probar el manejo. La carta sale de `menu.json` del repositorio; `node pull.js` la actualiza (luego `git add menu.json && git commit && git push`).

## Agotados, retirados y tiempo de espera en cocina

El hub apunta (en `hub/data/events.json`) la hora a la que cocina marca un producto como **agotado** (y cuándo vuelve), y cuándo lo quitas o añades desde el editor de carta del panel. También guarda cuándo cocina pone "marchando" y cuándo termina cada pedido.

En el panel y en el informe compartido salen dos secciones nuevas:

- **Agotados y retirados de la carta**: hora en que se gastó/retiró cada producto, último pedido servido que lo llevaba (nº, hora, camarero) y unidades vendidas.
- **Tiempo de espera en cocina**: media, mediana, 90%, la más larga, tiempo hasta "marchando", espera por hora, por camarero y por producto.

Solo se registra desde que arrancas el hub con esta versión; "Borrar datos de la noche" también limpia estos eventos.

### Con los datos de una noche ya hecha

Al abrir el panel, el hub recupera solo los tiempos de cocina (cuándo se puso "marchando" y cuándo se terminó) de los pedidos antiguos a partir de `hub/data/sync.json`, y estima cuándo se gastó cada producto con su última venta. Para que salga, abre el panel con la misma carpeta `hub/data` de esa noche y no pulses "Borrar datos de la noche".

Si una hora exacta de agotado no se guardó, en el panel (sección "Agotados y retirados") puedes apuntarla a mano: eliges el producto, la hora y "Guardar hora". Esa parte no sale en el informe compartido, pero la hora apuntada sí.

## Tiempo de espera: exacto y aproximado

- **Exacto (a partir de ahora):** el hub guarda cuándo cocina termina cada pedido; la espera es hora de terminado − hora del pedido.
- **Aproximado (noches anteriores):** el camarero marca en su móvil que ha entregado el pedido, y esa hora se usa como aproximación. Los móviles de camarero ahora la mandan al hub en cuanto la marcan. Para las noches ya hechas: en cada móvil de camarero, menú → **Enviar entregas al servidor (tiempos de espera)** con el hub conectado. Solo vale si no se ha pulsado "Nueva noche (borrar datos)" en ese móvil. El panel indica cuántos tiempos son aproximados.

## Pedido por QR (el cliente pide en su móvil)

1. El cliente abre `http://IP-DEL-HUB:8787/pedir` (también `pedir.html` en la web: `https://solera.voldenstudio.com/pedir.html`), elige lo que quiere y pulsa **Terminar**. Le sale un QR con su pedido (sin precios) y, si quiere, su mesa o nombre.
2. El camarero abre el menú → **Escanear pedido de cliente**, apunta al QR y se abre directamente la pantalla de cobro con el pedido cargado. Elige el método de pago como siempre; el pedido llega a cocina y caja.
3. Los precios los pone el móvil del camarero con su propia carta (el QR no los lleva, no se pueden manipular). Los productos agotados o que ya no existen se quitan y se avisa.
4. Un QR solo se cobra una vez: si se vuelve a escanear sale "Este QR ya está cobrado" (en esta barra y, si hay hub, en cualquiera).

Con el hub, los agotados que marca cocina salen ya como "Agotado" en la página del cliente. Si el cliente la abre desde la web (con datos móviles) ve la carta completa. Para que los clientes abran la dirección del hub tienen que estar en el WiFi del hub; imprime un QR con ese enlace para las mesas.

## Dos zambombas distintas en la misma red

Cada zambomba corre como su propio servidor, con su **puerto**, su **código** y su **carpeta de datos** (`--evento`). No comparten pedidos, caja ni estadísticas, y no hay que borrar nada entre una y otra.

```
# Zambomba A (puerto 8787, datos en hub/data-sanmarcos)
node hub.js --evento sanmarcos --port 8787 --code solera-1670

# Zambomba B (puerto 8788, datos en hub/data-otra)
node hub.js --evento otra --port 8788 --code otra-2026
```

- La primera vez, baja la carta de cada una con `node pull.js EMAIL CONTRASEÑA --evento sanmarcos` (y lo mismo con `otra`). Sin `--evento` se usa la carpeta `hub/data` de siempre, así que tus datos de la noche anterior no se tocan.
- Los móviles entran con la dirección de **su** zambomba: `http://IP:8787/?c=solera-1670` para una y `http://IP:8788/?c=otra-2026` para la otra. Al ser puertos distintos, cada móvil guarda sus datos por separado y no se mezclan.
- El panel de cada una está en su puerto: `http://localhost:8787/admin` y `http://localhost:8788/admin` (puedes darles PIN distintos con `--admin-pin`).
- Usa **códigos y puertos distintos** para cada zambomba. Un móvil con el código de una no puede entrar en la otra.
- Pueden ir en el mismo ordenador (dos terminales) o en ordenadores distintos.
- Para el pedido por QR de clientes, el enlace es el de su puerto: `http://IP:8788/pedir`.
