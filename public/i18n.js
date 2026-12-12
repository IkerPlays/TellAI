// Traducciones. Idiomas: es, en, fr, de, pt, it.
export const LANGS = { es: "Español", en: "English", fr: "Français", de: "Deutsch", pt: "Português", it: "Italiano" };

const en = {
  newChat: "New chat", chats: "Chats", noChats: "No chats yet", placeholder: "Type a message...",
  hint: "Ask anything about code. Type or use the microphone to speak.",
  send: "Send", stop: "Stop", mic: "Record voice", micStop: "Stop recording", transcribing: "Transcribing...",
  micError: "Could not access the microphone. Check your browser permissions.",
  login: "Sign in", register: "Create account", email: "Email", password: "Password", name: "Name (optional)",
  passwordHint: "At least 8 characters", logout: "Sign out", authIntro: "Sign in to chat and manage your API keys.",
  apiKeys: "API keys", keysIntro: "Use API keys to call TellAI from your own code or external programs.",
  keyName: "Key name", createKey: "Create key", keyCreated: "Copy your new key now. It will not be shown again.",
  copy: "Copy", copied: "Copied", revoke: "Revoke", noKeys: "No API keys yet", created: "Created", lastUsed: "Last used",
  never: "never", uses: "calls", usage: "Example", close: "Close", language: "Language", deleteChat: "Delete chat",
  confirmDeleteChat: "Delete this chat?", confirmRevoke: "Revoke this key? Programs using it will stop working.",
  menu: "Menu", rename: "Rename", you: "You", loading: "Loading...",
  regenerate: "Regenerate", recording: "Recording", scrollDown: "Scroll to bottom",
  google: "Continue with Google", or: "or",
    err_google_failed: "Google sign-in failed. Try again.", err_email_unverified: "Your Google email is not verified.", err_forbidden: "Access denied.",
  err_google_not_enabled: "Google sign-in is not enabled in Firebase yet.", err_google_domain: "This domain is not authorized in Firebase.",
  err_upstream_auth: "The AI provider rejected the server key (check OPENROUTER_API_KEY).", err_upstream_credits: "The AI provider has no credits left or needs billing.", details: "Details",
  model: "Model", speak: "Read aloud", speaking: "Playing... tap to stop", err_upstream_rate: "The free request limit of the AI provider was reached. Try again later.", err_upstream_policy: "Free models are blocked by your OpenRouter privacy settings (data policy).", err_invalid_model: "That model is not available.",
    err_generic: "Something went wrong. Try again.", err_network: "Network error. Check your connection.",
  err_unauthorized: "Your session expired. Sign in again.", err_invalid_credentials: "Wrong email or password.",
  err_email_taken: "That email is already registered.", err_invalid_email: "Enter a valid email.",
  err_weak_password: "The password must have at least 8 characters.", err_rate_limited: "Too many requests. Wait a moment.",
  err_too_large: "That is too large.", err_upstream: "The AI model is unavailable right now. Try again.",
  err_chat_full: "This chat is full. Start a new one.", err_too_many_keys: "You reached the key limit (10). Revoke one first.",
  err_server_config: "The server is not configured yet.", err_database: "Database error. Try again.",
};

const dict = {
  en,
  es: {
    newChat: "Nuevo chat", chats: "Chats", noChats: "Todavía no hay chats", placeholder: "Escribe un mensaje...",
    hint: "Pregunta lo que quieras sobre código. Escribe o usa el micrófono para hablar.",
    send: "Enviar", stop: "Parar", mic: "Grabar voz", micStop: "Detener grabación", transcribing: "Transcribiendo...",
    micError: "No pude acceder al micrófono. Revisa los permisos del navegador.",
    login: "Iniciar sesión", register: "Crear cuenta", email: "Correo", password: "Contraseña", name: "Nombre (opcional)",
    passwordHint: "Mínimo 8 caracteres", logout: "Cerrar sesión", authIntro: "Inicia sesión para chatear y gestionar tus API keys.",
    apiKeys: "API keys", keysIntro: "Usa API keys para llamar a TellAI desde tu código o programas externos.",
    keyName: "Nombre de la clave", createKey: "Crear clave", keyCreated: "Copia tu nueva clave ahora. No se volverá a mostrar.",
    copy: "Copiar", copied: "Copiado", revoke: "Revocar", noKeys: "Todavía no hay API keys", created: "Creada", lastUsed: "Último uso",
    never: "nunca", uses: "llamadas", usage: "Ejemplo", close: "Cerrar", language: "Idioma", deleteChat: "Borrar chat",
    confirmDeleteChat: "¿Borrar este chat?", confirmRevoke: "¿Revocar esta clave? Los programas que la usen dejarán de funcionar.",
    menu: "Menú", rename: "Renombrar", you: "Tú", loading: "Cargando...",
    regenerate: "Regenerar", recording: "Grabando", scrollDown: "Ir al final",
    google: "Continuar con Google", or: "o",
    err_google_failed: "Falló el inicio de sesión con Google. Inténtalo de nuevo.", err_email_unverified: "Tu correo de Google no está verificado.", err_forbidden: "Acceso denegado.",
    err_google_not_enabled: "El acceso con Google aún no está activado en Firebase.", err_google_domain: "Este dominio no está autorizado en Firebase.",
    err_upstream_auth: "El proveedor de IA rechazó la clave del servidor (revisa OPENROUTER_API_KEY).", err_upstream_credits: "El proveedor de IA se ha quedado sin créditos o necesita facturación.", details: "Detalles",
    model: "Modelo", speak: "Leer en voz alta", speaking: "Reproduciendo... pulsa para parar", err_upstream_rate: "Se alcanzó el límite de peticiones gratuitas del proveedor de IA. Inténtalo más tarde.", err_upstream_policy: "Los modelos gratuitos están bloqueados por los ajustes de privacidad de OpenRouter (política de datos).", err_invalid_model: "Ese modelo no está disponible.",
    err_generic: "Algo salió mal. Inténtalo de nuevo.", err_network: "Error de red. Revisa tu conexión.",
    err_unauthorized: "Tu sesión ha caducado. Inicia sesión de nuevo.", err_invalid_credentials: "Correo o contraseña incorrectos.",
    err_email_taken: "Ese correo ya está registrado.", err_invalid_email: "Escribe un correo válido.",
    err_weak_password: "La contraseña debe tener al menos 8 caracteres.", err_rate_limited: "Demasiadas peticiones. Espera un momento.",
    err_too_large: "Es demasiado grande.", err_upstream: "El modelo de IA no está disponible ahora. Inténtalo de nuevo.",
    err_chat_full: "Este chat está lleno. Empieza uno nuevo.", err_too_many_keys: "Llegaste al límite de claves (10). Revoca una primero.",
    err_server_config: "El servidor aún no está configurado.", err_database: "Error de base de datos. Inténtalo de nuevo.",
  },
  fr: {
    newChat: "Nouveau chat", chats: "Discussions", noChats: "Aucune discussion", placeholder: "Écrivez un message...",
    hint: "Posez vos questions sur le code. Écrivez ou utilisez le micro pour parler.",
    send: "Envoyer", stop: "Arrêter", mic: "Enregistrer la voix", micStop: "Arrêter l'enregistrement", transcribing: "Transcription...",
    micError: "Impossible d'accéder au micro. Vérifiez les autorisations du navigateur.",
    login: "Se connecter", register: "Créer un compte", email: "E-mail", password: "Mot de passe", name: "Nom (facultatif)",
    passwordHint: "8 caractères minimum", logout: "Se déconnecter", authIntro: "Connectez-vous pour discuter et gérer vos clés API.",
    apiKeys: "Clés API", keysIntro: "Utilisez des clés API pour appeler TellAI depuis votre code ou des programmes externes.",
    keyName: "Nom de la clé", createKey: "Créer la clé", keyCreated: "Copiez votre nouvelle clé maintenant. Elle ne sera plus affichée.",
    copy: "Copier", copied: "Copié", revoke: "Révoquer", noKeys: "Aucune clé API", created: "Créée", lastUsed: "Dernière utilisation",
    never: "jamais", uses: "appels", usage: "Exemple", close: "Fermer", language: "Langue", deleteChat: "Supprimer la discussion",
    confirmDeleteChat: "Supprimer cette discussion ?", confirmRevoke: "Révoquer cette clé ? Les programmes qui l'utilisent cesseront de fonctionner.",
    menu: "Menu", rename: "Renommer", you: "Vous", loading: "Chargement...",
    regenerate: "Régénérer", recording: "Enregistrement", scrollDown: "Aller en bas",
    google: "Continuer avec Google", or: "ou",
    err_google_failed: "Échec de la connexion avec Google. Réessayez.", err_email_unverified: "Votre e-mail Google n'est pas vérifié.", err_forbidden: "Accès refusé.",
    err_google_not_enabled: "La connexion Google n'est pas encore activée dans Firebase.", err_google_domain: "Ce domaine n'est pas autorisé dans Firebase.",
    err_upstream_auth: "Le fournisseur d'IA a refusé la clé du serveur (vérifiez OPENROUTER_API_KEY).", err_upstream_credits: "Le fournisseur d'IA n'a plus de crédits ou nécessite une facturation.", details: "Détails",
    model: "Modèle", speak: "Lire à voix haute", speaking: "Lecture... touchez pour arrêter", err_upstream_rate: "La limite de requêtes gratuites du fournisseur d'IA est atteinte. Réessayez plus tard.", err_upstream_policy: "Les modèles gratuits sont bloqués par vos paramètres de confidentialité OpenRouter (politique de données).", err_invalid_model: "Ce modèle n'est pas disponible.",
    err_generic: "Une erreur est survenue. Réessayez.", err_network: "Erreur réseau. Vérifiez votre connexion.",
    err_unauthorized: "Session expirée. Reconnectez-vous.", err_invalid_credentials: "E-mail ou mot de passe incorrect.",
    err_email_taken: "Cet e-mail est déjà utilise.", err_invalid_email: "Saisissez un e-mail valide.",
    err_weak_password: "Le mot de passe doit contenir au moins 8 caractères.", err_rate_limited: "Trop de requêtes. Patientez un instant.",
    err_too_large: "C'est trop volumineux.", err_upstream: "Le modèle d'IA est indisponible. Réessayez.",
    err_chat_full: "Cette discussion est pleine. Commencez-en une nouvelle.", err_too_many_keys: "Limite de clés atteinte (10). Révoquez-en une.",
    err_server_config: "Le serveur n'est pas encore configuré.", err_database: "Erreur de base de données. Réessayez.",
  },
  de: {
    newChat: "Neuer Chat", chats: "Chats", noChats: "Noch keine Chats", placeholder: "Nachricht schreiben...",
    hint: "Frag alles zum Thema Code. Tippe oder nutze das Mikrofon zum Sprechen.",
    send: "Senden", stop: "Stopp", mic: "Sprache aufnehmen", micStop: "Aufnahme beenden", transcribing: "Transkribiere...",
    micError: "Kein Zugriff auf das Mikrofon. Prüfe die Browser-Berechtigungen.",
    login: "Anmelden", register: "Konto erstellen", email: "E-Mail", password: "Passwort", name: "Name (optional)",
    passwordHint: "Mindestens 8 Zeichen", logout: "Abmelden", authIntro: "Melde dich an, um zu chatten und API-Schlüssel zu verwalten.",
    apiKeys: "API-Schlüssel", keysIntro: "Mit API-Schlüsseln rufst du TellAI aus eigenem Code oder externen Programmen auf.",
    keyName: "Schlüsselname", createKey: "Schlüssel erstellen", keyCreated: "Kopiere den neuen Schlüssel jetzt. Er wird nicht erneut angezeigt.",
    copy: "Kopieren", copied: "Kopiert", revoke: "Widerrufen", noKeys: "Noch keine API-Schlüssel", created: "Erstellt", lastUsed: "Zuletzt genutzt",
    never: "nie", uses: "Aufrufe", usage: "Beispiel", close: "Schließen", language: "Sprache", deleteChat: "Chat löschen",
    confirmDeleteChat: "Diesen Chat löschen?", confirmRevoke: "Diesen Schlüssel widerrufen? Programme, die ihn nutzen, funktionieren nicht mehr.",
    menu: "Menü", rename: "Umbenennen", you: "Du", loading: "Lädt...",
    regenerate: "Neu generieren", recording: "Aufnahme", scrollDown: "Nach unten",
    google: "Mit Google fortfahren", or: "oder",
    err_google_failed: "Google-Anmeldung fehlgeschlagen. Versuche es erneut.", err_email_unverified: "Deine Google-E-Mail ist nicht bestätigt.", err_forbidden: "Zugriff verweigert.",
    err_google_not_enabled: "Die Google-Anmeldung ist in Firebase noch nicht aktiviert.", err_google_domain: "Diese Domain ist in Firebase nicht autorisiert.",
    err_upstream_auth: "Der KI-Anbieter hat den Server-Schlüssel abgelehnt (OPENROUTER_API_KEY prüfen).", err_upstream_credits: "Beim KI-Anbieter ist kein Guthaben mehr vorhanden oder eine Abrechnung nötig.", details: "Details",
    model: "Modell", speak: "Vorlesen", speaking: "Wiedergabe... zum Stoppen tippen", err_upstream_rate: "Das Gratis-Anfragelimit des KI-Anbieters ist erreicht. Versuche es später erneut.", err_upstream_policy: "Gratis-Modelle sind durch deine OpenRouter-Datenschutzeinstellungen blockiert (Datenrichtlinie).", err_invalid_model: "Dieses Modell ist nicht verfügbar.",
    err_generic: "Etwas ist schiefgelaufen. Versuche es erneut.", err_network: "Netzwerkfehler. Prüfe deine Verbindung.",
    err_unauthorized: "Sitzung abgelaufen. Bitte neu anmelden.", err_invalid_credentials: "E-Mail oder Passwort falsch.",
    err_email_taken: "Diese E-Mail ist bereits registriert.", err_invalid_email: "Gib eine gültige E-Mail ein.",
    err_weak_password: "Das Passwort muss mindestens 8 Zeichen haben.", err_rate_limited: "Zu viele Anfragen. Warte einen Moment.",
    err_too_large: "Das ist zu groß.", err_upstream: "Das KI-Modell ist gerade nicht verfügbar. Versuche es erneut.",
    err_chat_full: "Dieser Chat ist voll. Starte einen neuen.", err_too_many_keys: "Schlüssellimit erreicht (10). Widerrufe zuerst einen.",
    err_server_config: "Der Server ist noch nicht konfiguriert.", err_database: "Datenbankfehler. Versuche es erneut.",
  },
  pt: {
    newChat: "Novo chat", chats: "Conversas", noChats: "Ainda não há conversas", placeholder: "Escreva uma mensagem...",
    hint: "Pergunte o que quiser sobre código. Escreva ou use o microfone para falar.",
    send: "Enviar", stop: "Parar", mic: "Gravar voz", micStop: "Parar gravação", transcribing: "Transcrevendo...",
    micError: "Não foi possível acessar o microfone. Verifique as permissões do navegador.",
    login: "Entrar", register: "Criar conta", email: "E-mail", password: "Senha", name: "Nome (opcional)",
    passwordHint: "Mínimo de 8 caracteres", logout: "Sair", authIntro: "Entre para conversar e gerenciar suas chaves de API.",
    apiKeys: "Chaves de API", keysIntro: "Use chaves de API para chamar o TellAI do seu código ou de programas externos.",
    keyName: "Nome da chave", createKey: "Criar chave", keyCreated: "Copie sua nova chave agora. Ela não será exibida novamente.",
    copy: "Copiar", copied: "Copiado", revoke: "Revogar", noKeys: "Ainda não há chaves de API", created: "Criada", lastUsed: "Último uso",
    never: "nunca", uses: "chamadas", usage: "Exemplo", close: "Fechar", language: "Idioma", deleteChat: "Excluir conversa",
    confirmDeleteChat: "Excluir esta conversa?", confirmRevoke: "Revogar esta chave? Programas que a usam vão parar de funcionar.",
    menu: "Menu", rename: "Renomear", you: "Você", loading: "Carregando...",
    regenerate: "Gerar novamente", recording: "Gravando", scrollDown: "Ir para o fim",
    google: "Continuar com o Google", or: "ou",
    err_google_failed: "Falha ao entrar com o Google. Tente novamente.", err_email_unverified: "Seu e-mail do Google não foi verificado.", err_forbidden: "Acesso negado.",
    err_google_not_enabled: "O login com o Google ainda não está ativado no Firebase.", err_google_domain: "Este domínio não está autorizado no Firebase.",
    err_upstream_auth: "O provedor de IA recusou a chave do servidor (verifique OPENROUTER_API_KEY).", err_upstream_credits: "O provedor de IA ficou sem créditos ou precisa de cobrança.", details: "Detalhes",
    model: "Modelo", speak: "Ler em voz alta", speaking: "Reproduzindo... toque para parar", err_upstream_rate: "O limite de solicitações gratuitas do provedor de IA foi atingido. Tente mais tarde.", err_upstream_policy: "Os modelos gratuitos estão bloqueados pelas configurações de privacidade do OpenRouter (política de dados).", err_invalid_model: "Esse modelo não está disponível.",
    err_generic: "Algo deu errado. Tente novamente.", err_network: "Erro de rede. Verifique sua conexão.",
    err_unauthorized: "Sua sessão expirou. Entre novamente.", err_invalid_credentials: "E-mail ou senha incorretos.",
    err_email_taken: "Esse e-mail já está cadastrado.", err_invalid_email: "Digite um e-mail válido.",
    err_weak_password: "A senha deve ter pelo menos 8 caracteres.", err_rate_limited: "Muitas requisições. Aguarde um momento.",
    err_too_large: "Isso é grande demais.", err_upstream: "O modelo de IA está indisponível agora. Tente novamente.",
    err_chat_full: "Esta conversa está cheia. Comece uma nova.", err_too_many_keys: "Limite de chaves atingido (10). Revogue uma antes.",
    err_server_config: "O servidor ainda não foi configurado.", err_database: "Erro no banco de dados. Tente novamente.",
  },
  it: {
    newChat: "Nuova chat", chats: "Chat", noChats: "Nessuna chat", placeholder: "Scrivi un messaggio...",
    hint: "Chiedi qualsiasi cosa sul codice. Scrivi oppure usa il microfono per parlare.",
    send: "Invia", stop: "Ferma", mic: "Registra voce", micStop: "Ferma registrazione", transcribing: "Trascrizione...",
    micError: "Impossibile accedere al microfono. Controlla i permessi del browser.",
    login: "Accedi", register: "Crea account", email: "Email", password: "Password", name: "Nome (facoltativo)",
    passwordHint: "Almeno 8 caratteri", logout: "Esci", authIntro: "Accedi per chattare e gestire le tue chiavi API.",
    apiKeys: "Chiavi API", keysIntro: "Usa le chiavi API per chiamare TellAI dal tuo codice o da programmi esterni.",
    keyName: "Nome della chiave", createKey: "Crea chiave", keyCreated: "Copia ora la nuova chiave. Non verrà mostrata di nuovo.",
    copy: "Copia", copied: "Copiato", revoke: "Revoca", noKeys: "Nessuna chiave API", created: "Creata", lastUsed: "Ultimo utilizzo",
    never: "mai", uses: "chiamate", usage: "Esempio", close: "Chiudi", language: "Lingua", deleteChat: "Elimina chat",
    confirmDeleteChat: "Eliminare questa chat?", confirmRevoke: "Revocare questa chiave? I programmi che la usano smetteranno di funzionare.",
    menu: "Menu", rename: "Rinomina", you: "Tu", loading: "Caricamento...",
    regenerate: "Rigenera", recording: "Registrazione", scrollDown: "Vai in fondo",
    google: "Continua con Google", or: "oppure",
    err_google_failed: "Accesso con Google non riuscito. Riprova.", err_email_unverified: "La tua email Google non è verificata.", err_forbidden: "Accesso negato.",
    err_google_not_enabled: "L'accesso con Google non è ancora attivo in Firebase.", err_google_domain: "Questo dominio non è autorizzato in Firebase.",
    err_upstream_auth: "Il provider AI ha rifiutato la chiave del server (controlla OPENROUTER_API_KEY).", err_upstream_credits: "Il provider AI ha esaurito i crediti o richiede la fatturazione.", details: "Dettagli",
    model: "Modello", speak: "Leggi ad alta voce", speaking: "Riproduzione... tocca per fermare", err_upstream_rate: "Il limite di richieste gratuite del provider AI è stato raggiunto. Riprova più tardi.", err_upstream_policy: "I modelli gratuiti sono bloccati dalle impostazioni di privacy di OpenRouter (politica dei dati).", err_invalid_model: "Questo modello non è disponibile.",
    err_generic: "Qualcosa è andato storto. Riprova.", err_network: "Errore di rete. Controlla la connessione.",
    err_unauthorized: "Sessione scaduta. Accedi di nuovo.", err_invalid_credentials: "Email o password errate.",
    err_email_taken: "Questa email è già registrata.", err_invalid_email: "Inserisci un'email valida.",
    err_weak_password: "La password deve avere almeno 8 caratteri.", err_rate_limited: "Troppe richieste. Attendi un momento.",
    err_too_large: "È troppo grande.", err_upstream: "Il modello AI non è disponibile ora. Riprova.",
    err_chat_full: "Questa chat è piena. Iniziane una nuova.", err_too_many_keys: "Limite di chiavi raggiunto (10). Revocane una.",
    err_server_config: "Il server non è ancora configurato.", err_database: "Errore del database. Riprova.",
  },
};

const saved = localStorage.getItem("lang");
const guess = (navigator.language || "en").slice(0, 2);
let lang = dict[saved] ? saved : dict[guess] ? guess : "en";

export const getLang = () => lang;
export const t = (key, fallback) => dict[lang]?.[key] ?? en[key] ?? fallback ?? key;

export function setLang(l) {
  if (!dict[l]) return;
  lang = l;
  localStorage.setItem("lang", l);
  applyI18n();
}

/** Aplica traducciones a [data-i18n], [data-i18n-ph] y [data-i18n-title]. */
export function applyI18n(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  root.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
    el.setAttribute("aria-label", el.title);
  });
}
