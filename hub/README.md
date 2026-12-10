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

## Varias zambombas desde el mismo programa

En el panel (`/admin`), arriba, sección **Zambombas en este servidor**: escribe el nombre y un código, pulsa **Crear zambomba** y listo. El programa la arranca solo, con sus propios pedidos, caja y estadísticas, así que no hay que borrar nada entre una y otra (la carta se copia de la actual y la editas en su propio panel).

- **Copiar enlace móviles** te da la dirección de esa zambomba (cada una tiene su puerto) para repartirla o convertirla en QR. Los móviles que entren por ella quedan separados de los de las demás.
- **Abrir panel** abre el panel de esa zambomba; usa el mismo PIN.
- **Apagar / Encender / Quitar**: se apagan sin perder datos; "Quitar" solo la saca de la lista y deja sus datos guardados en `hub/data-NOMBRE`.
- Al arrancar `node hub.js` se encienden solas las zambombas que estén encendidas.
- Cada zambomba necesita un código distinto. Para el pedido por QR de clientes usa el enlace de su puerto: `http://IP:PUERTO/pedir`.
- Opción manual (sin panel): `node hub.js --evento nombre --port 8788 --code otro-codigo`.

## QR para los clientes (desde el panel)

En `/admin`, sección **QR para los clientes**: sale el QR de la página de pedidos. Elige **Con datos móviles (web)** (los clientes usan su cobertura, la dirección se puede cambiar) o **Con el WiFi del servidor** (solo si los clientes están en ese WiFi; ven los agotados al momento). **Imprimir cartel** abre un A4 listo para imprimir con el QR y las tres instrucciones; **Descargar QR** guarda la imagen.

### Código de clientes (una carta y un QR por zambomba)

Cada zambomba tiene su **código de clientes** (por defecto sale del nombre, p. ej. `san-marcos`; es distinto del código de camareros, así un cliente no puede entrar como camarero). En `/admin` → *QR para los clientes* (modo web) puedes cambiarlo y **Publicar carta para clientes** (necesita internet y la cuenta de administrador): sube la carta de esa zambomba a la nube.

- El QR lleva el código: el cliente ve la carta de su zambomba. Si entra en la web sin QR, la página le pide el código (el del cartel).
- El pedido del cliente lleva ese código y el camarero rechaza los de otra zambomba ("Este QR es de otra zambomba").
- Si cambias precios o productos, vuelve a publicar la carta. Sin internet en el servidor, el cliente verá la última publicada (o la carta general de la web).
- En el modo WiFi del servidor no hace falta código: la página usa la carta del propio servidor.

## Agotados y aspecto de la carta desde el panel
- **Agotados ahora**: en el panel, toca un producto para marcarlo agotado (o disponible). Llega al momento a camareros, cocina y carta de clientes, y queda en el historial de agotados.
- **Aspecto de la carta para clientes**: estilos listos o colores propios, título, mensaje, lista/tarjetas y tamaño del texto, con vista previa. Con datos móviles, publica la carta una vez (correo y contraseña de admin): después aspecto, carta y agotados se actualizan solos mientras el servidor siga encendido.

## Abrir cocina, caja y barra desde el panel
En el panel, bloque **Abrir pantallas**: botones para abrir Cocina, Caja o Barra sin escribir nombre ni código, y para copiar el enlace (por ejemplo para la tablet de cocina). En un mismo navegador solo puede haber una pantalla a la vez; para tener varias, usa otro navegador, ventana privada u otro dispositivo.

## Cámara en directo en los móviles (https)
Los navegadores solo dejan usar la cámara en directo en páginas **https** (o localhost). El servidor atiende http y https **por el mismo puerto** con un certificado propio que se crea solo (usa `openssl`, que ya viene en el Mac; se guarda en `hub/cert/`). Al arrancar salen dos líneas: la de siempre (`http://…`) y **Móviles CON CÁMARA** (`https://…`). Los camareros deben abrir la de https; la primera vez el móvil avisa de que no es una conexión privada (iPhone: «Mostrar detalles» → «visitar este sitio web»; Android: «Avanzado» → «Continuar»). Si se abre por http y la cámara falla, el escáner ofrece el botón «Abrir con cámara en directo (https)» (entra solo con el mismo nombre) o «Hacer foto al QR».

## Editar el pedido de un cliente
Al escanear su QR se abre «Pedido del cliente» con − y + para cambiar cantidades (o «Cerrar» para añadir más productos desde la carta) y «Cobrar». El pedido conserva el identificador del QR aunque lo edites, así que ese QR no se puede cobrar dos veces.

## Avisos
Los avisos (pedido listo, parte del pedido listo, anulado por cocina, mensaje de cocina y, en cocina, pedido nuevo) salen como un cuadro grande que se cierra tocándolo, quedan guardados en **Menú → Avisos** y, si el móvil los tiene activados, también como **notificación del sistema** cuando la app está en segundo plano. Se activan una vez desde el aviso que sale al entrar (o en Menú → Avisos). Necesitan abrir la app por https (ver «Cámara en directo»); en iPhone, además, añadir la app a la pantalla de inicio. Sin internet no hay notificaciones «push» reales: llegan mientras el móvil tenga la app abierta o recién minimizada, no con el móvil bloqueado mucho rato.

## Confirmar la entrega al cliente
En los pedidos nuevos, aunque cocina marque el pedido como listo, el pedido **sigue pendiente en el móvil del camarero** hasta que él confirma la entrega: en Menú → **Por servir** (aviso «Pedido #… LISTO · toca para entregar» o botón «Todo ✔»), o en el ticket tocando el número de cada producto. Hasta entonces cuenta en el globo rojo del historial. La hora de confirmación se manda al servidor, y el panel muestra en **Entrega al cliente**: entregas confirmadas, pedidos listos sin entregar (con camarero y minutos de espera) y el tiempo de listo a entregado. Los pedidos hechos antes de esta versión siguen como antes.

## Notificaciones que no llegan: instalar el certificado (una vez por móvil)
Android e iPhone no registran el *service worker* —y sin él no hay notificaciones del sistema ni modo sin conexión— si el certificado https del servidor no es de confianza. Por eso el servidor crea una entidad certificadora propia (`hub/cert/ca.pem`, se crea una vez y no cambia) y firma con ella el certificado del servidor (se rehace solo si cambia la IP, sin tocar nada en los móviles). En el panel, bloque **Instalar el certificado en los móviles**: QR / enlace `http://IP:8787/ca.crt` y los pasos de iPhone y Android. Después de instalarlo: desaparece el aviso de «conexión no privada» y, en **Menú → Avisos**, el diagnóstico marca ✔ en «Certificado de confianza». En iPhone, además, hay que abrir la app desde el icono de la pantalla de inicio. **Menú → Avisos → Probar aviso** comprueba si llega la notificación. No subas la carpeta `hub/cert/` (ya está en .gitignore): contiene la clave privada.
