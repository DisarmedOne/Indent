const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('indent', {
  boot: () => call('boot'),
  skipSignIn: () => call('account:skip'),
  sendCode: (email) => call('account:send', email),
  verifyCode: (email, code) => call('account:verify', email, code),
  signInWithGoogle: () => call('account:google'),
  cancelGoogle: () => call('account:google-cancel'),
  onGoogleReturn: (cb) => {
    ipcRenderer.removeAllListeners('google-return');
    ipcRenderer.once('google-return', () => cb());
  },
  signOut: () => call('account:signout'),
  sync: () => call('account:sync'),
  saveName: (name) => call('account:name', name),
  toggleFullScreen: () => call('window:fullscreen'),
  onFullScreen: (cb) => {
    ipcRenderer.on('fullscreen', (_e, on) => cb(on));
  },
  deleteAccount: () => call('account:delete'),

  recommend: (goals, experience) => call('onboarding:recommend', goals, experience),
  saveOnboarding: (patch) => call('onboarding:save', patch),
  firstWin: () => call('onboarding:first-win'),

  courses: () => call('courses:list'),
  setCourse: (id) => call('course:set', id),
  lesson: (id) => call('lesson:get', id),
  stepDone: (lessonId, index, outcome) => call('step:done', lessonId, index, outcome),
  lessonDone: (lessonId) => call('lesson:done', lessonId),
  savePosition: (lessonId, index) => call('lesson:position', lessonId, index),
  saveDraft: (key, code) => call('draft:save', key, code),
  run: (lang, code, stdin) => call('code:run', lang, code, stdin),
  check: (lessonId, index, code) => call('code:check', lessonId, index, code),
  warm: (lang) => call('code:warm', lang),

  placement: (courseId) => call('placement:get', courseId),
  placementNext: (courseId, answers) => call('placement:next', courseId, answers),
  placementFinish: (courseId, answers) => call('placement:finish', courseId, answers),

  home: () => call('home:get'),
  review: () => call('review:get'),
  rateCard: (id, rating) => call('review:rate', id, rating),
  drillDone: (lessonId, index, right) => call('review:drill', lessonId, index, right),
  challengeDone: () => call('challenge:done'),
  progress: () => call('progress:get'),
  profile: () => call('profile:get'),

  playground: (courseId) => call('playground:get', courseId),
  savePlayground: (courseId, data) => call('playground:save', courseId, data),

  setSettings: (patch) => call('settings:set', patch),
  resetProgress: () => call('data:reset-progress'),
  reload: () => call('app:reload'),
  checkUpdate: () => call('update:check'),
  installUpdate: () => call('update:install'),
  onUpdate: (cb) => {
    ipcRenderer.on('update-ready', (_e, update) => cb(update));
    call('update:pending').then((r) => r.ok && r.data && cb(r.data));
  },
  openData: () => call('open:data'),
  openPricing: () => call('open:pricing'),
  proCheck: (route) => call('pro:check', route),
  openWebsite: () => call('open:website'),
  openSupport: () => call('open:support'),
  openTerms: () => call('open:terms'),
  openPrivacy: () => call('open:privacy'),
});
