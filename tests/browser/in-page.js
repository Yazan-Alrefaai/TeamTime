// Only for tests: the browser runs this in the page before TeamTime's own code. It lets a test set the time, keeps
// files, copied text and notifications away from the computer the tests run on, and remembers anything that went wrong.

const test = { errors: [], files: [], notes: [], copied: null, chosenFile: null, allowNotifications: true };

// The time. It moves on by itself from wherever a test sets it, and stays set when the page reloads.

const RealDate = Date;
let shift = Number(sessionStorage.getItem('test:shift'));

globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [RealDate.now() + shift]));
  }

  static now() { return RealDate.now() + shift; }
};

/** Set the time from its local parts, so a test means the same in every time zone. */
test.setTime = (day, time) => {
  const [y, m, d] = day.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  shift = new RealDate(y, m - 1, d, hour, minute).getTime() - RealDate.now();
  sessionStorage.setItem('test:shift', shift);
};

/** Let some minutes pass, as if the computer had slept: the app looks at the time again at once. */
test.pass = (minutes) => {
  shift += minutes * 60_000;
  sessionStorage.setItem('test:shift', shift);
  document.dispatchEvent(new Event('visibilitychange'));
};

// The languages a person chose in their browser, when a test says which.

const languages = localStorage.getItem('test:languages');
if (languages) Object.defineProperty(navigator, 'languages', { value: JSON.parse(languages) });

// Files and the clipboard

const { createObjectURL } = URL;
URL.createObjectURL = (file) => {
  test.files.push(file);
  return createObjectURL.call(URL, file);
};
const { click: clickLink } = HTMLAnchorElement.prototype;
HTMLAnchorElement.prototype.click = function click() {
  if (!this.download) clickLink.call(this);
};
const { click: clickInput } = HTMLInputElement.prototype;
HTMLInputElement.prototype.click = function click() {
  if (this.type !== 'file') {
    clickInput.call(this);
    return;
  }
  const list = new DataTransfer();
  list.items.add(new File([test.chosenFile], 'chosen.json'));
  this.files = list.files;
  this.dispatchEvent(new Event('change'));
};
Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { test.copied = text; } } });

// Browsers offer to install an app whenever they like. Here a test does that.

addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); });
test.canInstall = () => {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = async () => {};
  dispatchEvent(event);
};

// Notifications. Asking for permission gets the answer a test chose, which stays when the page reloads.

let permission = sessionStorage.getItem('test:permission') ?? 'default';
globalThis.Notification = class {
  constructor(title, options) {
    test.notes.push({ title, ...options });
  }

  static get permission() { return permission; }

  static async requestPermission() {
    permission = test.allowNotifications ? 'granted' : 'denied';
    sessionStorage.setItem('test:permission', permission);
    return permission;
  }

  close() {}
};

// A computer where the browser's storage is full, or where reading from it fails. It stays so when the page reloads,
// until a test opens TeamTime again.

const { getItem, setItem } = Storage.prototype;
test.breakStorage = (how) => {
  sessionStorage.setItem('test:storage', how);
  const fail = () => { throw new DOMException(`The storage is ${how}.`, 'QuotaExceededError'); };
  if (how === 'full') Storage.prototype.setItem = function full(...args) { return this === localStorage ? fail() : setItem.apply(this, args); };
  else Storage.prototype.getItem = function unreadable(...args) { return this === localStorage ? fail() : getItem.apply(this, args); };
};
const broken = sessionStorage.getItem('test:storage');
if (broken && !location.pathname.endsWith('/blank.html')) test.breakStorage(broken);

// Anything that went wrong

addEventListener('error', (e) => test.errors.push(`error: ${e.message}`));
addEventListener('unhandledrejection', (e) => test.errors.push(`rejection: ${e.reason?.stack ?? e.reason}`));
addEventListener('securitypolicyviolation', (e) => test.errors.push(`blocked: ${e.violatedDirective} ${e.blockedURI}`));
const { error: logError } = console;
console.error = (...args) => {
  test.errors.push(`console: ${args.map((a) => a?.stack ?? a).join(' ')}`);
  logError.apply(console, args);
};

globalThis.test = test;
