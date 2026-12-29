# Emails automáticos (Mailjet)

Se envían los que siguen y, además, el de «te han apuntado en un descenso» (`functions/_lib/companeros-avisos.js`), a quien no lo ha quitado en su cuenta y con un tope propio de 40 al día, el de los lunes «¿tienes fotos de tus descensos?» (`functions/_lib/fotos-pedir.js`), con las mismas condiciones y tope: **confirmar la dirección**, **recuperar la cuenta**, dos sobre la cuenta `@packrafting.cat` de un socio (**bienvenida**, que se envía a mano, y **recordatorio**, cuando lo pide) y **la invitación a un socio**, que solo sale cuando una persona responsable la envía desde `/admin/socios/`, donde antes se ve en pantalla. En esa misma página, «Copiar para WhatsApp» prepara la invitación como mensaje, sin enviar ningún email: ese enlace no confirma el email del socio, así que no se guarda en su cuenta. Los envíos a mucha gente se hacen aparte, desde info@packrafting.cat.

## Ponerlo en marcha

1. Crear una cuenta gratuita en Mailjet a nombre de la asociación, sin añadir tarjeta.
2. Dar de alta el subdominio `cuentas.packrafting.cat` como remitente. Un subdominio propio no toca el correo de info@packrafting.cat.
3. Copiar en el DNS de `packrafting.cat` los registros que dé Mailjet (comprobación del dominio, SPF y DKIM), siempre en el subdominio.
4. En Cloudflare → Workers & Pages → el proyecto de la guía → Settings → Variables and Secrets → Production, añadir:

| Nombre | Tipo | Valor |
| --- | --- | --- |
| `MAILJET_API_KEY` | Secret | API key de Mailjet |
| `MAILJET_SECRET_KEY` | Secret | Secret key de Mailjet |
| `MAIL_FROM` | Texto | `no-responder@cuentas.packrafting.cat` |
| `EMAIL_SECRET` | Secret | `1:` seguido de una contraseña de 40 caracteres o más, sin comas, creada con el gestor de contraseñas |

5. Volver a publicar la web para que lea las variables.

Guarda una copia de `EMAIL_SECRET` en el gestor de contraseñas. Si se pierde, los emails guardados no se pueden leer y cada persona tendría que volver a poner el suyo.

Las claves no se ponen en el repositorio (es público), ni en un chat, ni en una captura.

## Topes

Están en `functions/_lib/mail.js` y quedan por debajo del plan gratis (200 al día, 6.000 al mes):

- 150 al día y 4.500 al mes. De los 150, como mucho 100 son para confirmar direcciones e invitar: 50 quedan siempre para recuperar cuentas.
- Por dirección, en 24 horas: 5 para confirmar, 3 para recuperar, 3 invitaciones, 3 bienvenidas y 3 recordatorios, contados por separado y sin los que fallan. Además, 10 intentos por hora y conexión.
- Al llegar al 80 % del día se avisa a los dispositivos de administración. Al llegar al tope no se envía nada más, y se dice en pantalla.

## Cambiar la clave de cifrado

Poner `EMAIL_SECRET` como `1:la-vieja,2:la-nueva`. Lo nuevo se cifra con la última y lo anterior se sigue leyendo. No quitar la vieja mientras haya emails guardados con ella.
