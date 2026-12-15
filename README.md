# Mis Actividades — versión compartida

Aplicación web tipo TickTick, sin límites de listas, actividades ni personas.
Diseño black, pensada para teléfono y computadora. Cada persona entra con su
correo y un código de acceso (sin contraseña), ve las actividades que le
asignaron y recibe avisos en el centro de notificaciones.

## Probarla en local

```bash
cd actividades-compartida
node server.js
```

Abre http://localhost:3000 — en modo local el código de acceso se muestra en
la pantalla y en la consola (todavía no se envía por correo). Los datos se
guardan en `data.json` junto al servidor. No requiere instalar nada: solo
Node 18 o superior, sin dependencias.

En el teléfono: abre el enlace en Chrome/Safari → menú → «Agregar a pantalla
de inicio». Queda como app (PWA) con su icono.

## Qué incluye

- Listas, actividades y personas ilimitadas; asignar actividades a personas.
- Prioridades por color, fecha/hora, recordatorios, repetición
  diaria/semanal/mensual/anual (al completar, avanza sola), notas, pasos y
  etiquetas.
- Vistas Hoy, Próximas, Todas, Calendario, Listas y «Asignadas a mí», con
  buscador y agregado rápido.
- Notificaciones: al invitar, asignar, completar o vencer un recordatorio se
  crea un aviso en el centro de notificaciones de la app y se envía por
  correo con Resend (igual que el código de acceso), si están definidas las
  variables `RESEND_API_KEY` y `MAIL_FROM`. Sin esas variables, los correos
  solo se registran en la consola del servidor.

## Publicarla gratis en Render (para probar)

> **Aviso importante:** en el plan gratis de Render el disco es efímero:
> `data.json` (usuarios, listas y actividades) **se borra cada vez que el
> servicio se redespliega o reinicia**. Sirve para probar con tu auxiliar,
> no para datos definitivos. Cuando quieran usarla en serio, se pasa al plan
> con disco persistente (~1 USD/mes el disco) o a un VPS, y los datos ya no
> se pierden. Además, el servicio gratis se duerme cuando nadie lo usa y
> tarda unos segundos en despertar al abrir el enlace.

Pasos exactos:

1. **GitHub:** crea cuenta gratis en github.com. Crea un repositorio nuevo
   (botón «New», nombre `mis-actividades`, puede ser privado) y sube el
   contenido de esta carpeta: en el repo, «uploading an existing file» y
   arrastra los archivos (o descomprime `actividades-compartida.zip` y sube
   su contenido). Deben quedar `server.js`, `render.yaml`, `package.json` y
   la carpeta `public/` en la raíz del repo.
2. **Resend (correo):** crea cuenta gratis en resend.com. En «API Keys» crea
   una clave y cópiala. Para probar sin dominio propio, Resend permite enviar
   desde `onboarding@resend.dev`, pero solo a tu propio correo; para enviarle
   códigos a tu auxiliar necesitas verificar un dominio en Resend (Domains →
   Add Domain) o usar un remitente de un dominio que ya tengas. El remitente
   va en la variable `MAIL_FROM`, ej. `Mis Actividades <avisos@tudominio.com>`.
3. **Render:** crea cuenta gratis en render.com entrando con GitHub
   («Sign in with GitHub») y autoriza el acceso al repositorio.
4. En Render: **New → Web Service**, elige el repo `mis-actividades`.
   Render lee `render.yaml` solo: plan Free, inicio `node server.js`.
   Si te pide datos a mano: Runtime Node, Build Command vacío o
   `echo ok`, Start Command `node server.js`, plan Free.
5. En **Environment** agrega las variables: `NODE_ENV=production`,
   `RESEND_API_KEY=` tu clave de Resend y `MAIL_FROM=` tu remitente.
   `PORT` no se captura: Render lo asigna solo.
6. **Create Web Service** y espera el despliegue. Te dará un enlace tipo
   `https://mis-actividades.onrender.com`. Ábrelo, entra con tu correo,
   revisa que te llegue el código, e invita a tu auxiliar por su correo.

Sin `RESEND_API_KEY`/`MAIL_FROM` nadie recibe el código y no se puede entrar
en producción; esos dos datos son indispensables.

## Otras opciones cuando deje de ser prueba

### Opción A — Render con disco (siempre encendida)
El mismo despliegue de arriba, subiendo a plan básico (~7 USD/mes) más un
«Disk» persistente (~1 USD/mes) montado en la carpeta de la app para que
`data.json` sobreviva reinicios.

### Opción B — VPS propio (control total, ~5 USD/mes)
1. Renta un VPS chico (Hetzner, DigitalOcean, Contabo): 1–2 GB de RAM basta.
2. Instala Node, copia esta carpeta, corre con `NODE_ENV=production node server.js`
   detrás de un proxy con HTTPS gratuito (Caddy lo hace automático).
3. Apunta tu dominio o subdominio (ej. `actividades.universoautomotriz.com`).
   El dominio cuesta ~200–300 MXN/año si no tienes uno.
4. Respalda `data.json` de vez en cuando (copiar el archivo basta).

### Opción C — Cloudflare Workers + D1 (gratis, requiere adaptación)
Cloudflare no corre este servidor tal cual: habría que reescribir la API como
Worker y pasar los datos de `data.json` a D1 (su base SQLite). Es viable y el
plan gratuito alcanza de sobra para un equipo chico, pero es trabajo de
adaptación; las opciones A y B funcionan con el código tal como está.

## Cuentas que necesita crear Tiiago

1. **GitHub** (gratis) si se usa la opción A, para guardar el código.
2. **Render/Railway o el VPS** (gratis para probar; ~1–7 USD/mes en serio).
3. **Resend** para enviar códigos y avisos: plan gratis suficiente para un
   equipo chico. Ya está integrado en `server.js`; solo faltan las variables
   `RESEND_API_KEY` y `MAIL_FROM` en Render, nunca en el código.
4. Opcional: **WhatsApp Business Platform** si los avisos deben llegar por
   WhatsApp (es el mismo trámite del número de Universo Automotriz).
5. Opcional: **dominio propio** para un enlace bonito.

## Notas de seguridad

- En producción (`NODE_ENV=production`) el código de acceso ya no se muestra
  en pantalla: solo llega por el canal conectado (correo/WhatsApp). No
  publiques sin conectar ese envío, o nadie podrá entrar.
- Todos los usuarios comparten el mismo espacio de trabajo (como un equipo):
  cualquiera con acceso ve todas las listas. Si se necesita separar equipos,
  es el siguiente paso.
- Haz respaldo de `data.json`; ahí vive todo.
