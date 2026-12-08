import { initAudioExtras } from "./audio.js";
import { initTheme } from "./theme.js";
import { initAuth } from "./auth.js";
import { initFriends, startFriends, stopFriends } from "./friends.js";
import { initChat, openChat, closeChat } from "./chat.js";
import { initCalls, startCalls, stopCalls, hangup } from "./call.js";
import { initSocial, startSocial, stopSocial, goOffline } from "./social.js";
import { initNotify } from "./notify.js";
import { initFx } from "./fx.js";
import { initNav, setTab } from "./nav.js";
import { initSound, stopLoop } from "./sound.js";
import { initVoice } from "./voice.js";
import { initSoundboard, stopSoundboard } from "./soundboard.js";
import { initGroups, startGroups, stopGroups } from "./groups.js";
import { initServers, startServers, stopServers } from "./servers.js";
import { initProfileView } from "./profile-view.js";
import { initStats, startStats, stopStats, flush as flushStats } from "./stats.js";
import { initActivities, startActivities, stopActivities } from "./activity.js";
import { initInbox, startInbox, stopInbox } from "./inbox.js";
import { initWorkspace } from "./workspace.js";
import { initCalendar, startCalendar, stopCalendar } from "./calendar.js";
import { initDiscover } from "./discover.js";
import { initPalette } from "./palette.js";
import { initDesktop } from "./desktop-bridge.js";
import { initPremium } from "./premium.js";
import { initLangSettings } from "./lang.js";
import { initCaptions } from "./captions.js";
import { initRecording } from "./record.js";
import { initIdiomas, startIdiomas, stopIdiomas } from "./idiomas.js";

initTheme();
initFx();
initSound();
initNav();
initNotify();
initSocial();
initStats();
initFriends({ onOpen: openChat, onGone: () => closeChat(), onHome: () => closeChat() });
initChat();
initCalls();
initVoice();
initSoundboard();
initGroups();
initServers();
initProfileView();
initActivities();
initAudioExtras();
initInbox();
initWorkspace();
initCalendar();
initDiscover();
initPalette();
initDesktop();
initPremium();
initLangSettings();
initCaptions();
initRecording();
initIdiomas();
closeChat();

initAuth({
  onLogin() { setTab("online"); startSocial(); startFriends(); startCalls(); startGroups(); startServers(); startActivities(); startStats(); startInbox(); startCalendar(); startIdiomas().catch(e => console.warn("Idiomas", e)); },
  onLogout() { stopIdiomas(); stopCalendar(); stopInbox(); stopStats(); stopActivities(); stopSoundboard(); stopServers(); stopGroups(); stopCalls(); stopLoop("ring"); stopLoop("wait"); closeChat(true); stopFriends(); stopSocial(); },
  beforeLogout: async () => { await hangup(); await flushStats(); await goOffline(); }
});
