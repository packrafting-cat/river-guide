/**
 * Emails automáticos con Mailjet. Solo los imprescindibles: confirmar una dirección, recuperar una cuenta
 * avisar a alguien de que lo han apuntado en un descenso (_lib/companeros-avisos.js) o añadido a una quedada (_lib/quedadas-avisos.js), preguntarle los lunes si tiene fotos de los que no tienen ninguna (_lib/fotos-pedir.js), avisarle una vez al día de las fotos nuevas en las que sale (_lib/fotos-tuyas.js), recordar una sola vez una cuenta a medias (_lib/estuve.js), preguntar a alguien si quiere salir en «Juega en casa» (_lib/home-invites.js), invitar a un socio, darle la bienvenida a su cuenta de @packrafting.cat (los dos los envía a mano una persona responsable
 * desde /admin/socios/), recordarle cuál es, cuando lo pide, y decirle a quien lo pidió que su propuesta está aprobada.
 * Los envíos a mucha gente no van por aquí: se hacen desde info@packrafting.cat.
 *
 * El plan gratis da 200 emails al día y 6.000 al mes. Lo que se pasa de 200 queda en una cola de Mailjet y un enlace
 * que llega al día siguiente ya no sirve: por eso el tope propio es más bajo y, al llegar, se dice en pantalla.
 *
 * Variables: MAILJET_API_KEY, MAILJET_SECRET_KEY, MAIL_FROM (dirección) y EMAIL_SECRET (ver _lib/emails.js).
 */
export const CAPS = {
  day: 150, month: 4500,
  /** Confirmar direcciones e invitar, juntos, no pueden gastar lo reservado para recuperar cuentas. */
  verifyDay: 100,
  /** Por dirección en 24 horas, cada tipo por su lado: confirmar no puede dejar a nadie sin recuperar su cuenta. */
  address: { verify: 5, recover: 3, code: 8, invite: 3, gwelcome: 3, gremind: 3, approved: 5, companion: 2, meetadd: 4, askphotos: 1, yourphotos: 1, alta: 1, home: 2 },
  /** Por conexión. */
  ipHour: 10,
  /** Códigos para entrar: en un encuentro mucha gente comparte la misma wifi. */
  ipCodes: 40,
};
const WARN = 0.8;
/** Los que hacen falta para entrar: tienen sitio reservado. */
const ACCESS = ['recover', 'code'];

export const mailReady = (env) => !!(env.MAILJET_API_KEY && env.MAILJET_SECRET_KEY && env.MAIL_FROM && /(^|,)\s*\d+:[^,]{32,}/.test(env.EMAIL_SECRET || ''));

/** El registro no guarda direcciones: solo su huella, para los topes. Se borra a los 32 días. */
export const MAIL_TABLES = [
  'CREATE TABLE IF NOT EXISTS mail_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, who TEXT NOT NULL, failed INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS mail_log_at ON mail_log(at)',
  'CREATE TABLE IF NOT EXISTS mail_tries (at INTEGER NOT NULL, ip TEXT NOT NULL)',
];

/** Intentos por conexión, haya o no haya envío. */
export async function tryAllowed(db, ip, t, max = CAPS.ipHour) {
  if (!ip) return true;
  await db.prepare('DELETE FROM mail_tries WHERE at <= ?').bind(t - 3600).run();
  return !!await db.prepare('INSERT INTO mail_tries (at, ip) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM mail_tries WHERE ip = ?2) < ?3 RETURNING at').bind(t, ip, max).first();
}

const dayStart = (t) => t - (t % 86400);
/** ¿Queda sitio hoy para este tipo de email? */
export async function roomFor(db, kind, t) {
  const n = await db.prepare("SELECT COUNT(*) AS month, SUM(at >= ?1) AS day, SUM(at >= ?1 AND kind NOT IN ('recover', 'code')) AS verify FROM mail_log WHERE at > ?2").bind(dayStart(t), t - 31 * 86400).first();
  return n.month < CAPS.month && (n.day || 0) < CAPS.day && (ACCESS.includes(kind) || (n.verify || 0) < CAPS.verifyDay);
}
/** Aparta un envío en una sola instrucción, para que dos a la vez no se pasen del tope. → id, o null si no cabe. */
async function reserve(db, kind, who, t) {
  await db.prepare('DELETE FROM mail_log WHERE at < ?').bind(t - 32 * 86400).run();
  const r = await db.prepare(`INSERT INTO mail_log (at, kind, who) SELECT ?1, ?2, ?3
    WHERE (SELECT COUNT(*) FROM mail_log WHERE at > ?1 - 2678400) < ?5
      AND (SELECT COUNT(*) FROM mail_log WHERE at >= ?4) < ?6
      AND (?2 IN ('recover', 'code') OR (SELECT COUNT(*) FROM mail_log WHERE at >= ?4 AND kind NOT IN ('recover', 'code')) < ?7)
      AND (SELECT COUNT(*) FROM mail_log WHERE at > ?1 - 86400 AND who = ?3 AND kind = ?2 AND failed = 0) < ?8
    RETURNING id`).bind(t, kind, who, dayStart(t), CAPS.month, CAPS.day, CAPS.verifyDay, CAPS.address[kind]).first();
  return r?.id || null;
}

const TEXT = {
  verify: {
    es: ['Confirma tu email', 'Pulsa el botón para poder recuperar tu cuenta de The River Guide con este email. El enlace vale 24 horas.', 'Confirmar mi email'],
    en: ['Confirm your email', 'Press the button so you can recover your The River Guide account with this email. The link works for 24 hours.', 'Confirm my email'],
    ca: ['Confirma el teu correu', 'Prem el botó per poder recuperar el teu compte de The River Guide amb aquest correu. L’enllaç val 24 hores.', 'Confirmar el meu correu'],
    fr: ['Confirmez votre e-mail', 'Appuyez sur le bouton pour pouvoir récupérer votre compte The River Guide avec cet e-mail. Le lien est valable 24 heures.', 'Confirmer mon e-mail'],
    it: ['Conferma la tua email', 'Premi il pulsante per poter recuperare il tuo account di The River Guide con questa email. Il link vale 24 ore.', 'Conferma la mia email'],
    pl: ['Potwierdź swój e-mail', 'Naciśnij przycisk, aby móc odzyskać swoje konto The River Guide za pomocą tego e-maila. Link jest ważny 24 godziny.', 'Potwierdź mój e-mail'],
  },
  recover: {
    es: ['Recupera tu cuenta', 'Abre este enlace en el dispositivo con el que quieras entrar en The River Guide. Vale 30 minutos y una sola vez. Al terminar, los dispositivos anteriores dejarán de tener acceso.', 'Recuperar mi cuenta'],
    en: ['Recover your account', 'Open this link on the device you want to use to sign in to The River Guide. It works once, for 30 minutes. When you finish, your previous devices will lose access.', 'Recover my account'],
    ca: ['Recupera el teu compte', 'Obre aquest enllaç al dispositiu amb què vulguis entrar a The River Guide. Val 30 minuts i un sol cop. En acabar, els dispositius anteriors deixaran de tenir accés.', 'Recuperar el meu compte'],
    fr: ['Récupérez votre compte', 'Ouvrez ce lien sur l’appareil avec lequel vous voulez vous connecter à The River Guide. Il est valable 30 minutes et une seule fois. Ensuite, vos anciens appareils n’auront plus accès.', 'Récupérer mon compte'],
    it: ['Recupera il tuo account', 'Apri questo link sul dispositivo con cui vuoi accedere a The River Guide. Vale 30 minuti e una sola volta. Al termine, i dispositivi precedenti non avranno più accesso.', 'Recupera il mio account'],
    pl: ['Odzyskaj swoje konto', 'Otwórz ten link na urządzeniu, na którym chcesz logować się do The River Guide. Działa przez 30 minut i tylko raz. Potem poprzednie urządzenia stracą dostęp.', 'Odzyskaj moje konto'],
  },
};
/** Código para entrar: [asunto, frase, cuánto vale, no lo compartas]. */
const CODE = {
  es: ['{c} es tu código', 'Escribe este código en The River Guide para entrar:', 'Vale 10 minutos y una sola vez.', 'No se lo des a nadie: quien lo tenga puede entrar en tu cuenta. Nunca te lo pediremos.'],
  en: ['{c} is your code', 'Type this code in The River Guide to sign in:', 'It works once, for 10 minutes.', 'Do not share it: anyone who has it can sign in to your account. We will never ask you for it.'],
  ca: ['{c} és el teu codi', 'Escriu aquest codi a The River Guide per entrar:', 'Val 10 minuts i un sol cop.', 'No el donis a ningú: qui el tingui pot entrar al teu compte. Mai no te’l demanarem.'],
  fr: ['{c} est votre code', 'Saisissez ce code dans The River Guide pour vous connecter :', 'Il est valable 10 minutes et une seule fois.', 'Ne le donnez à personne : il permet d’entrer dans votre compte. Nous ne vous le demanderons jamais.'],
  it: ['{c} è il tuo codice', 'Scrivi questo codice in The River Guide per accedere:', 'Vale 10 minuti e una sola volta.', 'Non darlo a nessuno: chi lo ha può entrare nel tuo account. Non te lo chiederemo mai.'],
  pl: ['{c} to Twój kod', 'Wpisz ten kod w The River Guide, aby się zalogować:', 'Działa przez 10 minut i tylko raz.', 'Nie podawaj go nikomu: kto go ma, może wejść na Twoje konto. Nigdy o niego nie poprosimy.'],
};
const IGNORE = {
  es: 'Si no lo has pedido tú, ignora este email: no pasará nada.', en: 'If you did not ask for this, ignore this email: nothing will happen.',
  ca: 'Si no ho has demanat tu, ignora aquest correu: no passarà res.', fr: 'Si vous n’avez rien demandé, ignorez cet e-mail : il ne se passera rien.', it: 'Se non l’hai chiesto tu, ignora questa email: non succederà nulla.',
  pl: 'Jeśli to nie Ty o to prosisz, zignoruj tego e-maila: nic się nie stanie.',
};
export const mailLang = (l) => (Object.hasOwn(IGNORE, l) ? l : 'es');

/** Invitación a un socio: [asunto, saludo, párrafos, botón, pie]. */
const INVITE = {
  es: ['Tu cuenta de socio en The River Guide', 'Hola, {n}:', ['Como socio de Packrafting.cat ya tienes preparada tu cuenta en The River Guide, nuestra guía de ríos. Con ella puedes guardar tus descensos, seguir los niveles de tus ríos y participar en la guía.', 'Solo tienes que aceptar. Tu móvil te pedirá la huella, la cara o el PIN, y no hay contraseña que recordar.'], 'Aceptar la invitación', 'El enlace es personal y caduca en 14 días. Si no quieres la cuenta, no hagas nada: borraremos la invitación.'],
  en: ['Your member account on The River Guide', 'Hi {n},', ['As a member of Packrafting.cat, your account on The River Guide, our river guide, is ready. With it you can save your descents, follow the levels of your rivers and contribute to the guide.', 'You only need to accept. Your phone will ask for your fingerprint, face or PIN, and there is no password to remember.'], 'Accept the invitation', 'The link is personal and expires in 14 days. If you do not want the account, do nothing: we will delete the invitation.'],
  ca: ['El teu compte de soci a The River Guide', 'Hola, {n}:', ['Com a soci de Packrafting.cat ja tens a punt el teu compte a The River Guide, la nostra guia de rius. Hi pots guardar els teus descensos, seguir els nivells dels teus rius i participar en la guia.', 'Només has d’acceptar. El mòbil et demanarà l’empremta, la cara o el PIN, i no hi ha cap contrasenya per recordar.'], 'Acceptar la invitació', 'L’enllaç és personal i caduca en 14 dies. Si no vols el compte, no facis res: esborrarem la invitació.'],
  fr: ['Votre compte de membre sur The River Guide', 'Bonjour {n},', ['En tant que membre de Packrafting.cat, votre compte sur The River Guide, notre guide des rivières, est prêt. Il vous permet d’enregistrer vos descentes, de suivre les niveaux de vos rivières et de participer au guide.', 'Il suffit d’accepter. Votre téléphone vous demandera votre empreinte, votre visage ou votre code, et il n’y a aucun mot de passe à retenir.'], 'Accepter l’invitation', 'Le lien est personnel et expire dans 14 jours. Si vous ne voulez pas de compte, ne faites rien : nous supprimerons l’invitation.'],
  it: ['Il tuo account da socio su The River Guide', 'Ciao {n},', ['Come socio di Packrafting.cat hai già pronto il tuo account su The River Guide, la nostra guida dei fiumi. Puoi salvare le tue discese, seguire i livelli dei tuoi fiumi e partecipare alla guida.', 'Devi solo accettare. Il telefono ti chiederà l’impronta, il volto o il PIN, e non c’è nessuna password da ricordare.'], 'Accetta l’invito', 'Il link è personale e scade tra 14 giorni. Se non vuoi l’account, non fare nulla: cancelleremo l’invito.'],
  pl: ['Twoje konto członka w The River Guide', 'Cześć, {n}!', ['Należysz do Packrafting.cat, więc Twoje konto w The River Guide, naszym przewodniku po rzekach, jest już gotowe. Możesz zapisywać swoje spływy, obserwować stany swoich rzek i współtworzyć przewodnik.', 'Wystarczy zaakceptować. Telefon poprosi o odcisk palca, twarz lub PIN i nie trzeba pamiętać żadnego hasła.'], 'Przyjmij zaproszenie', 'Link jest osobisty i wygasa za 14 dni. Jeśli nie chcesz konta, nic nie rób: usuniemy zaproszenie.'],
};
/** Al volver a invitar: [asunto, frase tras el saludo]. */
const AGAIN = {
  es: ['Recordatorio: {s}', 'Te lo recordamos por si se te pasó. Usa este enlace: sustituye al de los emails anteriores.'],
  en: ['Reminder: {s}', 'This is a reminder in case you missed it. Please use this link: it replaces the one in earlier emails.'],
  ca: ['Recordatori: {s}', 'T’ho recordem per si se’t va passar. Fes servir aquest enllaç: substitueix el dels correus anteriors.'],
  fr: ['Rappel : {s}', 'Petit rappel, au cas où vous ne l’auriez pas vu. Utilisez ce lien : il remplace celui des e-mails précédents.'],
  it: ['Promemoria: {s}', 'Te lo ricordiamo nel caso ti fosse sfuggito. Usa questo link: sostituisce quello delle email precedenti.'],
  pl: ['Przypomnienie: {s}', 'Przypominamy na wypadek, gdyby wiadomość Ci umknęła. Użyj tego linku: zastępuje on link z poprzednich e-maili.'],
};
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** La misma invitación, corta, para que una persona responsable la copie y la envíe por WhatsApp. */
const SHARE = {
  es: ['¡Hola, {n}!', 'Ya tienes lista tu cuenta de socio en The River Guide, la guía de ríos de Packrafting.cat. Para activarla, abre este enlace en tu móvil y acepta con la huella, la cara o el PIN. No hay contraseña:', 'Es personal, así que no lo reenvíes. Caduca en 14 días.'],
  en: ['Hi {n}!', 'Your member account on The River Guide, the Packrafting.cat river guide, is ready. To activate it, open this link on your phone and accept with your fingerprint, face or PIN. There is no password:', 'It is personal, so please do not forward it. It expires in 14 days.'],
  ca: ['Hola, {n}!', 'Ja tens a punt el teu compte de soci a The River Guide, la guia de rius de Packrafting.cat. Per activar-lo, obre aquest enllaç al mòbil i accepta amb l’empremta, la cara o el PIN. No hi ha contrasenya:', 'És personal, així que no el reenviïs. Caduca en 14 dies.'],
  fr: ['Bonjour {n} !', 'Votre compte de membre sur The River Guide, le guide des rivières de Packrafting.cat, est prêt. Pour l’activer, ouvrez ce lien sur votre téléphone et acceptez avec votre empreinte, votre visage ou votre code. Il n’y a pas de mot de passe :', 'Il est personnel, ne le transférez pas. Il expire dans 14 jours.'],
  it: ['Ciao {n}!', 'Il tuo account da socio su The River Guide, la guida dei fiumi di Packrafting.cat, è pronto. Per attivarlo, apri questo link sul telefono e accetta con l’impronta, il volto o il PIN. Non c’è nessuna password:', 'È personale, quindi non inoltrarlo. Scade tra 14 giorni.'],
  pl: ['Cześć, {n}!', 'Twoje konto członka w The River Guide, przewodniku po rzekach Packrafting.cat, jest gotowe. Aby je aktywować, otwórz ten link w telefonie i zaakceptuj odciskiem palca, twarzą lub PIN-em. Nie ma hasła:', 'Link jest osobisty, więc nie przesyłaj go dalej. Wygasa za 14 dni.'],
};
export function inviteText(lang, url, name) {
  const [hello, text, foot] = SHARE[mailLang(lang)];
  return `${hello.replace('{n}', () => name)} ${text}\n\n${url}\n\n${foot}`;
}

/** Cuenta de Google de la asociación. Bienvenida (por email o WhatsApp) y recordatorio (por email): [asunto, saludo, texto con {a}, párrafos, botón]. */
const GOOGLE = {
  gwelcome: {
    es: ['Tu cuenta de Packrafting.cat', '¡Hola, {n}!', 'Ya tienes tu cuenta de socio: {a}', ['Es una cuenta de Google con correo y espacio en Drive para tus fotos del río.', 'Para subir fotos no necesitas contraseña: entra en «Mi guía», abre la ficha de un tramo y pulsa «Añadir fotos».', 'Los demás ven una copia sin la ubicación. Los originales se quedan en tu Drive, sin compartir. Y si marcas «Solo para mí», la foto no sale en la guía.', 'Si quieres usar también el correo o abrir tu Drive, busca en tu correo de siempre el mensaje de Google con el enlace para poner tu contraseña. Mira también en el correo no deseado.', 'La cuenta es de la asociación: quien la administra puede restablecer el acceso si lo pierdes.', 'Si no puedes entrar, pide ayuda en «Mi guía».'], 'Abrir Mi guía'],
    en: ['Your Packrafting.cat account', 'Hi {n}!', 'Your member account is ready: {a}', ['It is a Google account with email and Drive space for your river photos.', 'You do not need a password to upload photos: go to “My guide”, open a section’s page and press “Add photos”.', 'Others see a copy without the location. The originals stay in your Drive, unshared. And if you tick “Only for me”, the photo is not shown in the guide.', 'If you also want to use the email or open your Drive, look in your usual inbox for the message from Google with the link to set your password. Check your spam folder too.', 'The account belongs to the association: its administrators can reset access if you lose it.', 'If you cannot sign in, ask for help in “My guide”.'], 'Open My guide'],
    ca: ['El teu compte de Packrafting.cat', 'Hola, {n}!', 'Ja tens el teu compte de soci: {a}', ['És un compte de Google amb correu i espai al Drive per a les teves fotos del riu.', 'Per pujar fotos no et cal contrasenya: entra a «La meva guia», obre la fitxa d’un tram i prem «Afegir fotos».', 'Els altres veuen una còpia sense la ubicació. Els originals es queden al teu Drive, sense compartir. I si marques «Només per a mi», la foto no surt a la guia.', 'Si també vols fer servir el correu o obrir el teu Drive, busca al teu correu de sempre el missatge de Google amb l’enllaç per posar la contrasenya. Mira també al correu brossa.', 'El compte és de l’associació: qui l’administra pot restablir l’accés si el perds.', 'Si no pots entrar, demana ajuda a «La meva guia».'], 'Obrir La meva guia'],
    fr: ['Votre compte Packrafting.cat', 'Bonjour {n} !', 'Votre compte de membre est prêt : {a}', ['C’est un compte Google avec une messagerie et de l’espace sur Drive pour vos photos de rivière.', 'Pas besoin de mot de passe pour envoyer des photos : allez dans « Mon guide », ouvrez la page d’un tronçon et appuyez sur « Ajouter des photos ».', 'Les autres voient une copie sans la position. Les originaux restent dans votre Drive, sans partage. Et si vous cochez « Seulement pour moi », la photo n’apparaît pas dans le guide.', 'Si vous voulez aussi utiliser la messagerie ou ouvrir votre Drive, cherchez dans votre messagerie habituelle le message de Google avec le lien pour choisir votre mot de passe. Regardez aussi dans les indésirables.', 'Le compte appartient à l’association : ses administrateurs peuvent rétablir l’accès si vous le perdez.', 'Si vous ne pouvez pas vous connecter, demandez de l’aide dans « Mon guide ».'], 'Ouvrir Mon guide'],
    it: ['Il tuo account di Packrafting.cat', 'Ciao {n}!', 'Il tuo account da socio è pronto: {a}', ['È un account Google con posta e spazio su Drive per le tue foto del fiume.', 'Per caricare foto non serve la password: entra in «La mia guida», apri la scheda di un tratto e premi «Aggiungi foto».', 'Gli altri vedono una copia senza la posizione. Gli originali restano nel tuo Drive, senza condividerli. E se segni «Solo per me», la foto non appare nella guida.', 'Se vuoi usare anche la posta o aprire il tuo Drive, cerca nella tua posta abituale il messaggio di Google con il link per scegliere la password. Controlla anche nello spam.', 'L’account è dell’associazione: chi lo amministra può ripristinare l’accesso se lo perdi.', 'Se non riesci a entrare, chiedi aiuto in «La mia guida».'], 'Apri La mia guida'],
    pl: ['Twoje konto Packrafting.cat', 'Cześć, {n}!', 'Twoje konto członka jest gotowe: {a}', ['To konto Google z pocztą i miejscem na Dysku na Twoje zdjęcia z rzeki.', 'Do przesyłania zdjęć nie potrzebujesz hasła: wejdź w „Mój przewodnik”, otwórz kartę odcinka i naciśnij „Dodaj zdjęcia”.', 'Inni widzą kopię bez lokalizacji. Oryginały zostają na Twoim Dysku, bez udostępniania. A jeśli zaznaczysz „Tylko dla mnie”, zdjęcie nie pojawi się w przewodniku.', 'Jeśli chcesz też korzystać z poczty lub otworzyć swój Dysk, poszukaj w swojej zwykłej skrzynce wiadomości od Google z linkiem do ustawienia hasła. Zajrzyj też do spamu.', 'Konto należy do stowarzyszenia: jego administratorzy mogą przywrócić dostęp, jeśli go stracisz.', 'Jeśli nie możesz się zalogować, poproś o pomoc w „Mój przewodnik”.'], 'Otwórz Mój przewodnik'],
  },
  gremind: {
    es: ['Cuál es tu cuenta de Packrafting.cat', '', 'Tu cuenta de socio es: {a}', ['Si recuerdas la contraseña, ya puedes entrar en Gmail o en Google Drive con ella.', 'Si no, espera un poco: hemos avisado a quien administra las cuentas para que te ayude a entrar.', 'Si no lo has pedido tú, ignora este email.'], 'Abrir Mi guía'],
    en: ['Which is your Packrafting.cat account', '', 'Your member account is: {a}', ['If you remember the password, you can already use it to sign in to Gmail or Google Drive.', 'If not, wait a little: we have told the people who manage the accounts so they can help you sign in.', 'If you did not ask for this, ignore this email.'], 'Open My guide'],
    ca: ['Quin és el teu compte de Packrafting.cat', '', 'El teu compte de soci és: {a}', ['Si recordes la contrasenya, ja pots entrar a Gmail o a Google Drive amb ell.', 'Si no, espera una mica: hem avisat qui administra els comptes perquè t’ajudi a entrar.', 'Si no ho has demanat tu, ignora aquest correu.'], 'Obrir La meva guia'],
    fr: ['Quel est votre compte Packrafting.cat', '', 'Votre compte de membre est : {a}', ['Si vous vous souvenez du mot de passe, vous pouvez déjà vous connecter à Gmail ou à Google Drive avec ce compte.', 'Sinon, patientez un peu : nous avons prévenu les personnes qui gèrent les comptes pour qu’elles vous aident.', 'Si vous n’avez rien demandé, ignorez cet e-mail.'], 'Ouvrir Mon guide'],
    it: ['Qual è il tuo account di Packrafting.cat', '', 'Il tuo account da socio è: {a}', ['Se ricordi la password, puoi già entrare in Gmail o in Google Drive con questo account.', 'Altrimenti aspetta un po’: abbiamo avvisato chi amministra gli account perché ti aiuti a entrare.', 'Se non l’hai chiesto tu, ignora questa email.'], 'Apri La mia guida'],
    pl: ['Jakie jest Twoje konto Packrafting.cat', '', 'Twoje konto członka to: {a}', ['Jeśli pamiętasz hasło, możesz już zalogować się nim do Gmaila lub Dysku Google.', 'Jeśli nie, poczekaj chwilę: powiadomiliśmy osoby zarządzające kontami, żeby pomogły Ci się zalogować.', 'Jeśli to nie Ty o to prosisz, zignoruj tego e-maila.'], 'Otwórz Mój przewodnik'],
  },
};
/** El mismo texto para copiar, WhatsApp o el correo de quien lo envía. → { subject, text } */
export function googleText(kind, lang, url, { name = '', google = '' } = {}) {
  const [subject, hello, line, text] = GOOGLE[kind][mailLang(lang)];
  return { subject, text: [hello.replace('{n}', () => name), line.replace('{a}', () => google), ...text].filter(Boolean).join('\n\n') + `\n${url}` };
}

/** Propuesta aprobada: [asunto, saludo, saludo sin nombre, ruta nueva, mejora, qué pasa ahora, botón, por qué llega]. {r}: la ruta. */
const APPROVED = {
  es: ['Hemos aprobado tu propuesta', 'Hola, {n}:', 'Hola:', 'Hemos revisado la ruta que nos enviaste, {r}, y está aprobada. Gracias por compartirla.', 'Hemos revisado los cambios que propusiste para {r} y están aprobados. Gracias por tomarte el tiempo.', 'Ahora la pasamos a la guía. Puede tardar unos días en verse.', 'Ver mis aportaciones', 'Te escribimos porque pediste que te avisáramos al enviar la propuesta. No habrá más emails sobre ella.'],
  en: ['We have approved your proposal', 'Hi {n},', 'Hi,', 'We have reviewed the route you sent us, {r}, and it is approved. Thank you for sharing it.', 'We have reviewed the changes you suggested for {r} and they are approved. Thank you for taking the time.', 'We are now adding it to the guide. It may take a few days to appear.', 'See my contributions', 'We are writing because you asked to be told when you sent the proposal. There will be no more emails about it.'],
  ca: ['Hem aprovat la teva proposta', 'Hola, {n}:', 'Hola:', 'Hem revisat la ruta que ens vas enviar, {r}, i està aprovada. Gràcies per compartir-la.', 'Hem revisat els canvis que vas proposar per a {r} i estan aprovats. Gràcies per dedicar-hi temps.', 'Ara la passem a la guia. Pot trigar uns dies a veure’s.', 'Veure les meves aportacions', 'T’escrivim perquè vas demanar que t’aviséssim en enviar la proposta. No hi haurà més correus sobre ella.'],
  fr: ['Nous avons approuvé votre proposition', 'Bonjour {n},', 'Bonjour,', 'Nous avons vérifié l’itinéraire que vous nous avez envoyé, {r}, et il est approuvé. Merci de l’avoir partagé.', 'Nous avons vérifié les modifications proposées pour {r} et elles sont approuvées. Merci d’avoir pris le temps.', 'Nous l’ajoutons maintenant au guide. L’affichage peut prendre quelques jours.', 'Voir mes contributions', 'Nous vous écrivons parce que vous avez demandé à être prévenu en envoyant la proposition. Il n’y aura pas d’autre e-mail à ce sujet.'],
  it: ['Abbiamo approvato la tua proposta', 'Ciao {n},', 'Ciao,', 'Abbiamo controllato il percorso che ci hai inviato, {r}, ed è approvato. Grazie per averlo condiviso.', 'Abbiamo controllato le modifiche che hai proposto per {r} e sono approvate. Grazie per il tempo dedicato.', 'Ora la aggiungiamo alla guida. Potrebbero volerci alcuni giorni prima che si veda.', 'Vedi i miei contributi', 'Ti scriviamo perché hai chiesto di essere avvisato quando hai inviato la proposta. Non ci saranno altre email al riguardo.'],
  pl: ['Zatwierdziliśmy Twoją propozycję', 'Cześć, {n}!', 'Cześć!', 'Sprawdziliśmy trasę, którą nam przysłano: {r}. Jest zatwierdzona. Dziękujemy za podzielenie się nią.', 'Sprawdziliśmy zmiany zaproponowane dla: {r}. Są zatwierdzone. Dziękujemy za poświęcony czas.', 'Teraz dodajemy ją do przewodnika. Może pojawić się dopiero za kilka dni.', 'Zobacz mój wkład', 'Piszemy, bo przy wysyłaniu propozycji poproszono nas o powiadomienie. Nie wyślemy więcej e-maili w tej sprawie.'],
};

/** Un día (o un mes, o un año) escrito en su idioma. */
export function dayText(d, lang) {
  if (!d) return '';
  const o = { timeZone: 'UTC', year: 'numeric', ...(d.length > 4 && { month: 'long' }), ...(d.length > 7 && { day: 'numeric' }) };
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, o).format(new Date(`${d}${d.length < 5 ? '-01-01' : d.length < 8 ? '-01' : ''}T00:00:00Z`));
}
/** Apuntado en un descenso: [asunto, asunto de una ruta nueva, asunto de varios, saludo, frase, «lo ha añadido», botón, si no fuiste, por qué llega, cambio de uso del email]. */
const COMPANION = {
  es: ['Te han apuntado en un descenso', 'Te han apuntado en un tramo nuevo', 'Te han apuntado en {n} descensos', 'Hola, {n}:', 'Sales como compañero en The River Guide:', 'Lo ha añadido {w}.', 'Verlo en la guía', '¿No estabas? Escríbenos a info@packrafting.cat y lo corregimos.', 'Te llega porque tienes activado este aviso en tu cuenta. Puedes quitarlo en «Mi guía»:', 'Hasta ahora usábamos tu email solo para recuperar la cuenta. Desde ahora también te avisamos de esto, y puedes quitarlo cuando quieras.'],
  en: ['You have been added to a descent', 'You have been added to a new section', 'You have been added to {n} descents', 'Hi {n},', 'You are listed as a paddling partner on The River Guide:', 'Added by {w}.', 'See it in the guide', 'Were you not there? Write to info@packrafting.cat and we will fix it.', 'You receive this because this notice is turned on in your account. You can turn it off in “My guide”:', 'Until now we only used your email to recover your account. From now on we also use it for this notice, and you can turn it off at any time.'],
  ca: ['T’han apuntat en un descens', 'T’han apuntat en un tram nou', 'T’han apuntat en {n} descensos', 'Hola, {n}:', 'Surts com a company a The River Guide:', 'Ho ha afegit {w}.', 'Veure-ho a la guia', 'No hi eres? Escriu-nos a info@packrafting.cat i ho corregim.', 'T’arriba perquè tens activat aquest avís al teu compte. El pots treure a «La meva guia»:', 'Fins ara fèiem servir el teu correu només per recuperar el compte. A partir d’ara també t’avisem d’això, i ho pots treure quan vulguis.'],
  fr: ['On vous a ajouté à une descente', 'On vous a ajouté à un nouveau tronçon', 'On vous a ajouté à {n} descentes', 'Bonjour {n},', 'Vous figurez parmi les équipiers sur The River Guide :', 'Ajouté par {w}.', 'Voir dans le guide', 'Vous n’y étiez pas ? Écrivez-nous à info@packrafting.cat et nous corrigerons.', 'Vous recevez cet e-mail parce que cet avis est activé dans votre compte. Vous pouvez le désactiver dans « Mon guide » :', 'Jusqu’ici, votre e-mail ne servait qu’à récupérer votre compte. Désormais, il sert aussi à cet avis, que vous pouvez désactiver à tout moment.'],
  it: ['Ti hanno aggiunto a una discesa', 'Ti hanno aggiunto a un nuovo tratto', 'Ti hanno aggiunto a {n} discese', 'Ciao {n},', 'Compari come compagno di discesa su The River Guide:', 'Aggiunto da {w}.', 'Vedi nella guida', 'Non c’eri? Scrivici a info@packrafting.cat e lo correggiamo.', 'Ricevi questa email perché questo avviso è attivo nel tuo account. Puoi disattivarlo in «La mia guida»:', 'Finora usavamo la tua email solo per recuperare l’account. Da adesso la usiamo anche per questo avviso, che puoi disattivare quando vuoi.'],
  pl: ['Dodano Cię do spływu', 'Dodano Cię do nowego odcinka', 'Liczba spływów, do których Cię dodano: {n}', 'Cześć, {n}!', 'Widniejesz wśród uczestników w The River Guide:', 'Dodane przez: {w}.', 'Zobacz w przewodniku', 'To pomyłka? Napisz na info@packrafting.cat, a poprawimy.', 'Dostajesz tę wiadomość, bo to powiadomienie jest włączone na Twoim koncie. Możesz je wyłączyć w „Mój przewodnik”:', 'Do tej pory używaliśmy Twojego e-maila tylko do odzyskiwania konta. Od teraz wysyłamy też takie powiadomienia; możesz je wyłączyć w każdej chwili.'],
};
/** Añadido a una quedada: [asunto, frase con {w}, nivel con {g}, botón, qué hacer]. El saludo y el pie, los de COMPANION. */
const MEET = {
  es: ['Te han añadido a una quedada', '{w} te ha añadido a esta quedada:', 'Nivel mínimo: grado {g}', 'Ver la quedada', 'Mira el punto de encuentro y lo que hay que llevar. Si no puedes ir, pulsa «No voy» en la quedada.'],
  en: ['You have been added to a meetup', '{w} has added you to this meetup:', 'Minimum level: grade {g}', 'See the meetup', 'Check the meeting point and what to bring. If you can’t make it, press “Not going” in the meetup.'],
  ca: ['T’han afegit a una quedada', '{w} t’ha afegit a aquesta quedada:', 'Nivell mínim: grau {g}', 'Veure la quedada', 'Mira el punt de trobada i què cal portar. Si no hi pots anar, prem «No hi vaig» a la quedada.'],
  fr: ['On vous a ajouté à une sortie', '{w} vous a ajouté à cette sortie :', 'Niveau minimum : classe {g}', 'Voir la sortie', 'Regardez le rendez-vous et le matériel à prévoir. Si vous ne pouvez pas venir, appuyez sur « Je ne viens pas » dans la sortie.'],
  it: ['Ti hanno aggiunto a un’uscita', '{w} ti ha aggiunto a questa uscita:', 'Livello minimo: grado {g}', 'Vedi l’uscita', 'Guarda il punto d’incontro e cosa portare. Se non puoi venire, premi «Non vengo» nell’uscita.'],
  pl: ['Dodano Cię do wspólnego wypadu', '{w} dodaje Cię do tego wypadu:', 'Minimalny poziom: stopień {g}', 'Zobacz wypad', 'Sprawdź miejsce zbiórki i co zabrać. Jeśli nie możesz płynąć, naciśnij „Nie płynę” na stronie wypadu.'],
};
/** Descensos sin fotos: [asunto, saludo, frase, botón, si no tienes, por qué llega]. */
const ASK = {
  es: ['¿Tienes fotos de tus descensos?', 'Hola, {n}:', 'Estos descensos en los que sales aún no tienen fotos en The River Guide. Si tienes alguna, súbela desde el móvil:', 'Añadir fotos', 'Si no tienes, no hagas nada: por cada descenso preguntamos tres veces como mucho.', 'Te llega porque sales en estos descensos. Puedes quitar este email en «Mi guía»:'],
  en: ['Do you have photos of your descents?', 'Hi {n},', 'These descents you took part in have no photos on The River Guide yet. If you have any, add them from your phone:', 'Add photos', 'If you have none, do nothing: we ask three times at most about each descent.', 'You receive this because you are listed in these descents. You can turn this email off in “My guide”:'],
  ca: ['Tens fotos dels teus descensos?', 'Hola, {n}:', 'Aquests descensos on surts encara no tenen fotos a The River Guide. Si en tens alguna, puja-la des del mòbil:', 'Afegir fotos', 'Si no en tens, no facis res: per cada descens preguntem tres cops com a màxim.', 'T’arriba perquè surts en aquests descensos. Pots treure aquest correu a «La meva guia»:'],
  fr: ['Avez-vous des photos de vos descentes ?', 'Bonjour {n},', 'Ces descentes auxquelles vous avez participé n’ont pas encore de photos sur The River Guide. Si vous en avez, ajoutez-les depuis votre téléphone :', 'Ajouter des photos', 'Si vous n’en avez pas, ne faites rien : nous demandons trois fois au maximum par descente.', 'Vous recevez cet e-mail parce que vous figurez dans ces descentes. Vous pouvez le désactiver dans « Mon guide » :'],
  it: ['Hai foto delle tue discese?', 'Ciao {n},', 'Queste discese in cui compari non hanno ancora foto su The River Guide. Se ne hai, caricale dal telefono:', 'Aggiungi foto', 'Se non ne hai, non fare nulla: per ogni discesa lo chiediamo al massimo tre volte.', 'Ricevi questa email perché compari in queste discese. Puoi disattivarla in «La mia guida»:'],
  pl: ['Masz zdjęcia ze swoich spływów?', 'Cześć, {n}!', 'Te spływy z Twoim udziałem nie mają jeszcze zdjęć w The River Guide. Jeśli masz jakieś, dodaj je z telefonu:', 'Dodaj zdjęcia', 'Jeśli nie masz, nic nie rób: o każdy spływ pytamy najwyżej trzy razy.', 'Dostajesz tę wiadomość, bo widniejesz w tych spływach. Możesz ją wyłączyć w „Mój przewodnik”:'],
};
/** Fotos nuevas en las que sale: [asunto de una, asunto de varias, saludo, frase, botón, si no eres tú, por qué llega]. */
const YOURS = {
  es: ['Hay una foto nueva tuya', 'Hay {n} fotos nuevas tuyas', 'Hola, {n}:', 'El equipo de The River Guide te ha marcado en fotos de estos descensos:', 'Ver mis fotos', '¿No eres tú? Dilo ahí mismo con «No soy yo» y quitamos tu nombre.', 'Te llega como mucho una vez al día, solo si hay fotos nuevas. Puedes quitar este email en «Mi guía»:'],
  en: ['There is a new photo of you', 'There are {n} new photos of you', 'Hi {n},', 'The River Guide team has tagged you in photos from these descents:', 'See my photos', 'Is it not you? Say so there with “That’s not me” and we will remove your name.', 'You receive this once a day at most, and only if there are new photos. You can turn this email off in “My guide”:'],
  ca: ['Hi ha una foto nova teva', 'Hi ha {n} fotos noves teves', 'Hola, {n}:', 'L’equip de The River Guide t’ha marcat en fotos d’aquests descensos:', 'Veure les meves fotos', 'No ets tu? Digues-ho allà mateix amb «No soc jo» i traiem el teu nom.', 'T’arriba com a màxim un cop al dia, només si hi ha fotos noves. Pots treure aquest correu a «La meva guia»:'],
  fr: ['Il y a une nouvelle photo de vous', 'Il y a {n} nouvelles photos de vous', 'Bonjour {n},', 'L’équipe de The River Guide vous a identifié sur des photos de ces descentes :', 'Voir mes photos', 'Ce n’est pas vous ? Indiquez-le sur place avec « Ce n’est pas moi » et nous retirerons votre nom.', 'Vous recevez cet e-mail une fois par jour au maximum, seulement s’il y a de nouvelles photos. Vous pouvez le désactiver dans « Mon guide » :'],
  it: ['C’è una nuova foto di te', 'Ci sono {n} nuove foto di te', 'Ciao {n},', 'Il team di The River Guide ti ha indicato in foto di queste discese:', 'Vedi le mie foto', 'Non sei tu? Dillo lì con «Non sono io» e togliamo il tuo nome.', 'Ricevi questa email al massimo una volta al giorno, solo se ci sono foto nuove. Puoi disattivarla in «La mia guida»:'],
  pl: ['Jest nowe zdjęcie z Tobą', 'Nowe zdjęcia z Tobą: {n}', 'Cześć, {n}!', 'Zespół The River Guide oznaczył Cię na zdjęciach z tych spływów:', 'Zobacz moje zdjęcia', 'To nie Ty? Zaznacz tam „To nie ja”, a usuniemy Twoje imię.', 'Dostajesz tę wiadomość najwyżej raz dziennie i tylko wtedy, gdy są nowe zdjęcia. Możesz ją wyłączyć w „Mój przewodnik”:'],
};
/** Cuenta a medias tras «Yo también estuve»: [asunto, saludo, frase con {r}, qué falta, botón, por qué llega, borrar]. Es el único email que recibe. */
const ALTA = {
  es: ['Te falta un paso para tu cuenta', 'Hola, {n}:', 'Gracias por decirnos que estuviste en {r}.', 'Para guardar esa salida en tu cuenta solo te falta crearla. No hay contraseña: se entra con la huella, la cara o el PIN del móvil.', 'Acabar mi cuenta', 'Te escribimos porque dejaste tu email en The River Guide. Es el único recordatorio. El enlace vale 14 días y después borramos tu dirección.', 'Borrar mi email ahora'],
  en: ['One step left for your account', 'Hi {n},', 'Thank you for telling us you were on {r}.', 'To keep that outing in your account, you only need to create it. There is no password: you sign in with your fingerprint, face or phone PIN.', 'Finish my account', 'We are writing because you left your email on The River Guide. This is the only reminder. The link works for 14 days and then we delete your address.', 'Delete my email now'],
  ca: ['Et falta un pas per al teu compte', 'Hola, {n}:', 'Gràcies per dir-nos que vas ser a {r}.', 'Per guardar aquesta sortida al teu compte només et falta crear-lo. No hi ha contrasenya: s’hi entra amb l’empremta, la cara o el PIN del mòbil.', 'Acabar el meu compte', 'T’escrivim perquè vas deixar el teu correu a The River Guide. És l’únic recordatori. L’enllaç val 14 dies i després esborrem la teva adreça.', 'Esborrar el meu correu ara'],
  fr: ['Plus qu’une étape pour votre compte', 'Bonjour {n},', 'Merci de nous avoir dit que vous étiez sur {r}.', 'Pour garder cette sortie dans votre compte, il ne reste qu’à le créer. Pas de mot de passe : on se connecte avec l’empreinte, le visage ou le code du téléphone.', 'Terminer mon compte', 'Nous vous écrivons parce que vous avez laissé votre e-mail sur The River Guide. C’est le seul rappel. Le lien est valable 14 jours, puis nous supprimons votre adresse.', 'Supprimer mon e-mail maintenant'],
  it: ['Manca un passo per il tuo account', 'Ciao {n},', 'Grazie per averci detto che eri su {r}.', 'Per salvare quell’uscita nel tuo account devi solo crearlo. Non c’è password: si entra con l’impronta, il volto o il PIN del telefono.', 'Completa il mio account', 'Ti scriviamo perché hai lasciato la tua email su The River Guide. È l’unico promemoria. Il link vale 14 giorni e poi cancelliamo il tuo indirizzo.', 'Cancella ora la mia email'],
  pl: ['Został jeden krok do Twojego konta', 'Cześć, {n}!', 'Dziękujemy za informację o udziale w spływie: {r}.', 'Aby zachować ten spływ na swoim koncie, wystarczy je utworzyć. Bez hasła: logujesz się odciskiem palca, twarzą lub PIN-em telefonu.', 'Dokończ zakładanie konta', 'Piszemy, bo podano ten e-mail w The River Guide. To jedyne przypomnienie. Link działa 14 dni, potem usuwamy adres.', 'Usuń teraz mój e-mail'],
};
/** «Juega en casa»: [asunto, saludo, qué es, por qué tú, cómo, botón, ya sale, pie]. {r}: el río. */
const HOME = {
  es: ['¿Juegas en casa en el río {r}?', 'Hola, {n}:', 'Hemos estrenado «Juega en casa» en The River Guide, nuestra guía de ríos. En la ficha de cada tramo sale alguien que lo conoce bien, para que otras personas puedan preguntarle antes de ir.', 'He pensado en ti para el río {r}. ¿Te apetece salir? No hace falta ser experto ni hacer de guía: es orientación entre compañeros.', 'Tú eliges cómo te preguntan: por tus redes o tu web, por WhatsApp, por teléfono o a través de Packrafting.cat. El teléfono solo lo ve quien entra con su cuenta, y tu email no se publica.', 'Decir que sí o que no', 'Ya te hemos puesto en la ficha para enseñártelo. Si prefieres no salir, dímelo en ese enlace y te quito.', 'El enlace es personal, no lo reenvíes. Guárdalo: con él puedes cambiar tu respuesta cuando quieras.'],
  ca: ['Jugues a casa al riu {r}?', 'Hola, {n}:', 'Hem estrenat «Juga a casa» a The River Guide, la nostra guia de rius. A la fitxa de cada tram hi surt algú que el coneix bé, perquè altres persones li puguin preguntar abans d’anar-hi.', 'He pensat en tu per al riu {r}. Et ve de gust sortir-hi? No cal ser expert ni fer de guia: és orientació entre companys.', 'Tu tries com et pregunten: per les teves xarxes o la teva web, per WhatsApp, per telèfon o a través de Packrafting.cat. El telèfon només el veu qui entra amb el seu compte, i el teu correu no es publica.', 'Dir que sí o que no', 'Ja t’hem posat a la fitxa per ensenyar-t’ho. Si prefereixes no sortir-hi, digues-m’ho en aquest enllaç i et trec.', 'L’enllaç és personal, no el reenviïs. Guarda’l: amb ell pots canviar la resposta quan vulguis.'],
  en: ['Is the {r} your home river?', 'Hi {n},', 'We have launched “Home river” on The River Guide, our river guide. Each section’s page shows someone who knows it well, so other people can ask them before they go.', 'I thought of you for the {r}. Would you like to be listed? You do not need to be an expert or act as a guide: it is just advice between paddlers.', 'You choose how people reach you: your social profiles or website, WhatsApp, phone or through Packrafting.cat. Only people signed in to their account see your phone number, and your email is never published.', 'Say yes or no', 'We have already put you on the page to show you how it looks. If you would rather not appear, tell me through that link and I will remove you.', 'The link is personal, please do not forward it. Keep it: you can use it to change your answer at any time.'],
};
const SHOWN = 10; // descensos en un mismo email

export function compose(kind, lang, url, { name = '', google = '', again = false, route = '', edit = false, trips = [], prefs = '', first = false, live = false, code = '' } = {}) {
  if (kind === 'home') {
    const l = Object.hasOwn(HOME, lang) ? lang : mailLang(lang) === 'es' ? 'es' : 'en', [subject, hello, what, why, how, button, shown, foot] = HOME[l], hi = hello.replace('{n}', () => name), text = [what, why.replace('{r}', () => route), how, ...(live ? [shown] : [])];
    return {
      Subject: subject.replace('{r}', () => route),
      TextPart: `${hi}\n\n${text.join('\n\n')}\n\n${button}: ${url}\n\n${foot}\n\nSergi, Packrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p>${text.map((p) => `<p>${esc(p)}</p>`).join('')}<p><a href="${esc(url)}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p style="font-size:14px;color:#52626c">${foot}</p><p>Sergi, Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'code') {
    const l = mailLang(lang), [subject, line, time, warn] = CODE[l], small = 'font-size:14px;color:#52626c';
    return {
      Subject: `${subject.replace('{c}', () => code)} · The River Guide`,
      TextPart: `${line}\n\n${code}\n\n${time}\n\n${warn}\n\n${IGNORE[l]}\n\nThe River Guide · Packrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${line}</p><p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</p><p>${time}</p><p style="${small}">${warn}</p><p style="${small}">${IGNORE[l]}</p><p style="${small}">The River Guide · Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'companion') {
    const l = mailLang(lang), [one, fresh, many, hello, line, by, button, wrong, foot, change] = COMPANION[l], n = trips.length, hi = hello.replace('{n}', () => name);
    const subject = n > 1 ? many.replace('{n}', n) : trips[0]?.fresh ? fresh : one, small = 'font-size:14px;color:#52626c';
    const list = trips.slice(0, SHOWN).map((x) => ({ place: x.place, rest: [dayText(x.day, l), x.who && by.replace('{w}', () => x.who)].filter(Boolean).join('. ') })), more = n > SHOWN ? `+ ${n - SHOWN}` : '';
    return {
      Subject: `${subject} · The River Guide`,
      TextPart: `${hi}\n\n${line}\n\n${list.map((x) => `- ${x.place}${x.rest ? `. ${x.rest}` : ''}`).join('\n')}${more && `\n${more}`}\n\n${button}: ${url}\n\n${wrong}\n\n${first ? `${change}\n\n` : ''}${foot} ${prefs}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p><p>${line}</p>${list.map((x) => `<p><b>${esc(x.place)}</b>${x.rest ? `<br>${esc(x.rest)}` : ''}</p>`).join('')}${more && `<p>${more}</p>`}<p><a href="${esc(url)}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p>${wrong}</p>${first ? `<p>${change}</p>` : ''}<p style="${small}">${foot} <a href="${esc(prefs)}">${esc(prefs)}</a></p><p>Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'meetadd') {
    const l = mailLang(lang), [subject, line, level, button, tip] = MEET[l], hello = COMPANION[l][3], foot = COMPANION[l][8], change = first ? COMPANION[l][9] : '', x = trips[0], hi = hello.replace('{n}', () => name), by = line.replace('{w}', () => x.who), small = 'font-size:14px;color:#52626c';
    const rest = [`${dayText(x.day, l)}${x.time ? `, ${x.time}` : ''}`, x.level && level.replace('{g}', x.level)].filter(Boolean);
    return {
      Subject: `${subject} · The River Guide`,
      TextPart: `${hi}\n\n${by}\n\n${[x.place, ...rest].join('\n')}\n\n${button}: ${url}\n\n${tip}\n\n${change && `${change}\n\n`}${foot} ${prefs}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p><p>${esc(by)}</p><p><b>${esc(x.place)}</b>${rest.map((r) => `<br>${esc(r)}`).join('')}</p><p><a href="${esc(url)}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p>${tip}</p>${change && `<p>${change}</p>`}<p style="${small}">${foot} <a href="${esc(prefs)}">${esc(prefs)}</a></p><p>Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'askphotos') {
    const l = mailLang(lang), [subject, hello, line, button, none, foot] = ASK[l], hi = hello.replace('{n}', () => name), small = 'font-size:14px;color:#52626c';
    return {
      Subject: `${subject} · The River Guide`,
      TextPart: `${hi}\n\n${line}\n\n${trips.map((x) => `- ${x.place}, ${dayText(x.day, l)}\n  ${x.url}`).join('\n')}\n\n${none}\n\n${foot} ${prefs}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p><p>${line}</p>${trips.map((x) => `<p style="margin:20px 0"><b>${esc(x.place)}</b><br>${esc(dayText(x.day, l))}<br><a href="${esc(x.url)}" style="display:inline-block;margin-top:8px;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p>`).join('')}<p>${none}</p><p style="${small}">${foot} <a href="${esc(prefs)}">${esc(prefs)}</a></p><p>Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'yourphotos') {
    const l = mailLang(lang), [one, many, hello, line, button, wrong, foot] = YOURS[l], total = trips.reduce((s, x) => s + x.n, 0), hi = hello.replace('{n}', () => name), small = 'font-size:14px;color:#52626c', change = first ? COMPANION[l][9] : '';
    const list = trips.filter((x) => x.place || x.day).slice(0, SHOWN).map((x) => [[x.place, dayText(x.day, l)].filter(Boolean).join(', '), x.n]);
    return {
      Subject: `${total > 1 ? many.replace('{n}', total) : one} · The River Guide`,
      TextPart: `${hi}\n\n${line}\n\n${list.map(([t, n]) => `- ${t} (${n})`).join('\n')}${trips.length > SHOWN ? '\n…' : ''}\n\n${button}: ${url}\n\n${wrong}\n\n${change && `${change}\n\n`}${foot} ${prefs}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p><p>${line}</p>${list.map(([t, n]) => `<p><b>${esc(t)}</b> (${n})</p>`).join('')}${trips.length > SHOWN ? '<p>…</p>' : ''}<p><a href="${esc(url)}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p>${wrong}</p>${change && `<p>${change}</p>`}<p style="${small}">${foot} <a href="${esc(prefs)}">${esc(prefs)}</a></p><p>Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'alta') {
    const l = mailLang(lang), [subject, hello, thanks, text, button, foot, drop] = ALTA[l], hi = hello.replace('{n}', () => name), small = 'font-size:14px;color:#52626c', line = (wrap) => thanks.replace('{r}', () => wrap(route || 'The River Guide'));
    return {
      Subject: `${subject} · The River Guide`,
      TextPart: `${hi}\n\n${line((r) => r)}\n\n${text}\n\n${button}: ${url}\n\n${foot}\n\n${drop}: ${prefs}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p><p>${line((r) => `<b>${esc(r)}</b>`)}</p><p>${text}</p><p><a href="${esc(url)}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p style="${small}">${foot} <a href="${esc(prefs)}">${drop}</a></p><p>Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'approved') {
    const l = mailLang(lang), [subject, hello, plain, fresh, better, next, button, foot] = APPROVED[l], hi = name ? hello.replace('{n}', () => name) : plain;
    const line = (wrap) => (edit ? better : fresh).replace('{r}', () => wrap(route || 'The River Guide'));
    return {
      Subject: `${subject} · The River Guide`,
      TextPart: `${hi}\n\n${line((r) => `«${r}»`)}\n\n${next}\n\n${button}: ${url}\n\n${foot}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p><p>${line((r) => `<b>${esc(r)}</b>`)}</p><p>${next}</p><p><a href="${url}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p style="font-size:14px;color:#52626c">${foot}</p><p>Packrafting.cat</p></div>`,
    };
  }
  if (GOOGLE[kind]) {
    const l = mailLang(lang), [subject, hello, line, text, button] = GOOGLE[kind][l], t = googleText(kind, l, url, { name, google });
    return {
      Subject: subject, TextPart: `${t.text}\n\nPackrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px">${hello ? `<p>${esc(hello.replace('{n}', () => name))}</p>` : ''}<p>${line.replace('{a}', () => `<b>${esc(google)}</b>`)}</p>${text.map((p) => `<p>${p}</p>`).join('')}<p><a href="${url}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p>Packrafting.cat</p></div>`,
    };
  }
  if (kind === 'invite') {
    const l = mailLang(lang), [title, hello, body, button, foot] = INVITE[l], subject = again ? AGAIN[l][0].replace('{s}', () => title) : title, text = again ? [AGAIN[l][1], ...body] : body, hi = hello.replace('{n}', () => name), small = 'font-size:14px;color:#52626c';
    return {
      Subject: subject,
      TextPart: `${hi}\n\n${text.join('\n\n')}\n\n${button}: ${url}\n\n${foot}\n\nSergi, Packrafting.cat`,
      HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><p>${esc(hi)}</p>${text.map((p) => `<p>${p}</p>`).join('')}<p><a href="${url}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p style="${small}">${foot}</p><p>Sergi, Packrafting.cat</p></div>`,
    };
  }
  const l = mailLang(lang), [subject, text, button] = TEXT[kind][l];
  return {
    Subject: `${subject} · The River Guide`,
    TextPart: `${text}\n\n${url}\n\n${IGNORE[l]}\n\nThe River Guide · Packrafting.cat`,
    HTMLPart: `<div lang="${l}" style="font:16px/1.5 sans-serif;color:#1d2b33;max-width:520px"><h1 style="font-size:20px">${subject}</h1><p>${text}</p><p><a href="${url}" style="display:inline-block;background:#0d5f82;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p><p style="font-size:14px;color:#52626c">${IGNORE[l]}</p><p style="font-size:14px;color:#52626c">The River Guide · Packrafting.cat</p></div>`,
  };
}

/**
 * Envía uno. to: dirección; who: su huella. notify(m): aviso al equipo cuando se gasta el 80 % del día.
 * → 'sent' · 'address' (demasiados a esa dirección) · 'full' (sin sitio para nadie) · 'failed'
 */
export async function sendMail(db, env, { kind, to, who, lang, url, data, t, notify }) {
  const id = await reserve(db, kind, who, t);
  if (!id) return await roomFor(db, kind, t) ? 'address' : 'full';
  if (notify) {
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM mail_log WHERE at >= ?').bind(dayStart(t)).first();
    if (n === Math.ceil(CAPS.day * WARN)) await notify({ title: 'Emails automáticos', body: `Hoy se han enviado ${n} de ${CAPS.day}. Al llegar al tope se paran hasta mañana.`, url: '/admin/accesos/' }).catch(() => {});
  }
  let ok = false;
  try {
    const r = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json', authorization: `Basic ${btoa(`${env.MAILJET_API_KEY}:${env.MAILJET_SECRET_KEY}`)}` },
      // Sin seguimiento: reescribiría el enlace, que da acceso a la cuenta, y contaría aperturas sin permiso.
      body: JSON.stringify({ Messages: [{ From: { Email: env.MAIL_FROM, Name: 'The River Guide' }, To: [{ Email: to }], ...compose(kind, lang, url, data), TrackOpens: 'disabled', TrackClicks: 'disabled' }] }),
    });
    const j = await r.json().catch(() => null);
    ok = r.ok && j?.Messages?.[0]?.Status === 'success';
    if (!ok) console.error('mailjet:', r.status); // nunca la respuesta: lleva la dirección
  } catch (e) { console.error('mailjet:', e?.name); }
  if (!ok) await db.prepare('UPDATE mail_log SET failed = 1 WHERE id = ?').bind(id).run();
  return ok ? 'sent' : 'failed';
}
