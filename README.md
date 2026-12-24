# TeamTime

Press **Start work** when you arrive and **Stop work** when you leave. TeamTime adds up your hours for the week and the month. It knows how many hours you plan for each day, the holidays your office takes, and your vacation days and free hours.

Each person installs their own copy. Your hours stay on your computer and are never sent to anyone.

![TeamTime on a laptop: the clock on the left, the week on the right](docs/week.png)

**[Open TeamTime](https://yazan-alrefaai.github.io/TeamTime/)** · [بالعربية](#بالعربية)

## Install TeamTime

TeamTime is a web app: you install it from your browser in a few seconds. After that it works like any other app:

- it opens in its own window, from the Start menu, the taskbar or the Dock
- it works without internet
- it updates itself

There is no installer file to download, so Windows and macOS don't show "unknown developer" warnings.

The TeamTime link is **https://yazan-alrefaai.github.io/TeamTime/**.

### Windows or Mac: Microsoft Edge or Google Chrome (recommended)

1. Open the TeamTime link in Edge or Chrome.
2. Set up your week. It's one screen, and most of it is filled in already.
3. Click **Install** in the **Install TeamTime** box at the bottom of the Week page, or the install icon at the right end of the address bar. If you chose **Not now**, the box is still in **Settings**.
4. Keep TeamTime where you can find it:
   - **Windows:** while TeamTime is open, right-click its icon in the taskbar and choose **Pin to taskbar**.
   - **Mac:** while TeamTime is open, right-click its icon in the Dock and choose **Options > Keep in Dock**.
5. Optional: for an icon on the Windows desktop, find TeamTime in the Start menu's list of all apps and drag it onto the desktop. Edge also offers **Create desktop shortcut** right after you install.

### Mac: Safari

You need macOS Sonoma (14) or later.

1. Open the TeamTime link in Safari.
2. Choose **File > Add to Dock**, then click **Add**.
3. Open TeamTime from the Dock and set it up there.

Install first, then set up. The Dock app shares nothing with Safari, so anything you entered in a Safari tab won't be there. If that already happened, save a backup in the Safari tab and restore it in the Dock app.

Don't use TeamTime in an ordinary Safari tab. If you use Safari for 7 days without opening TeamTime, for example during a holiday, Safari can delete everything TeamTime saved.

TeamTime is tested in Edge and Chrome on Windows, and in Chrome on a Mac. Safari and Firefox should work too, but they haven't been tested yet.

### Firefox

TeamTime works in a Firefox tab. To have it in its own window, use Edge or Chrome.

### Start TeamTime when you turn on your computer (optional)

- **Edge:** go to `edge://apps`, click **⋯** on TeamTime and turn on **Auto-start on device login**.
- **Chrome:** go to `chrome://apps`, right-click TeamTime and choose **Start app when you sign in**. If your Chrome doesn't have this, use one of the ways below.
- **Windows, any browser:** press **Windows + R**, type `shell:startup` and press **Enter**. Copy the TeamTime shortcut into the folder that opens. To find the shortcut, right-click TeamTime in the Start menu and choose **More > Open file location**.
- **Mac, any browser:** open **System Settings > General > Login Items** and add TeamTime with the **+** button. It's in the **Applications** folder in your home folder (for Chrome and Edge, inside **Chrome Apps** or **Edge Apps**).

## Using TeamTime

- **Start work / Stop work** is the big button. You can close TeamTime while you work: the clock keeps counting.
- **Week** shows each day's hours next to its plan. **Month** shows what you've worked, what's still to work and about how much that is a day, your free hours, and a calendar with a total for each week.
- **Fix a day:** click a day to change its times, add hours you forgot, or mark it as a day off (holiday, vacation or sick). For today, click **Edit today's hours** under the big button.
- **Forgot to start?** Press **Start work**, click **Edit today's hours** and change the start time to when you arrived. If you've already left, use **Add hours** there instead.
- **Forgot a whole day?** Click it. Once TeamTime knows your hours from three days, it offers your usual start and that day's planned hours, for example **Use 9:00 AM – 5:00 PM, your usual hours**.
- **Forgot to stop?** Click **Edit today's hours** and type the time you left in the empty box after the start time. The clock stops at that time. TeamTime also asks what time you left when the clock has run for 12 hours, or 3 hours past the day's plan if that's later, and can suggest the time TeamTime was last open. A clock left running for days counts as 24 hours at most until you answer.
- **Made a mistake?** When you start, stop, change a day or change a day off, a message offers **Undo** for a few seconds. **Ctrl + Z** (on a Mac, **Cmd + Z**) does the same.
- **Days off:** the holidays your office takes are filled in for you, and their dates are worked out every year, including Eid and Easter. Add your vacations there too, including days you took earlier in the year, before you started counting: the page shows how many vacation days you've taken this year, how many are coming up and how many are left. If your office takes a holiday on other days, move it. To work through it one year, skip it for that year.
- **Your rules:** your planned hours, vacation days a year, free hours a month and the holidays your office takes are in **Settings**.
- **Reminders:** tick **Remind me to start and stop** in **Settings**. You get a notification when your usual start was 15 minutes ago and the clock isn't running, and when the day's planned hours are done. In your first week, the Week page has a link there. See [If a reminder doesn't come](#if-a-reminder-doesnt-come).
- **Export for Excel:** on the Month page, this saves a spreadsheet with every start and end time, the hours for each day, and the totals.
- **Language:** English or Arabic, in Settings.
- **This guide:** **How TeamTime works**, at the bottom of **Settings**, opens it.

Eid dates come from the Umm al-Qura calendar. The announced date can be a day earlier or later. When it is, choose the holiday in **Days off** and correct its dates.

![The month page: hours for each day and a total for each week](docs/month.png)

### If a reminder doesn't come

- TeamTime has to be open. Its window can be minimized or behind others.
- Windows or macOS may be hiding notifications: check that they're on for your browser or TeamTime, and that **Do not disturb** or a **Focus** is off.
- Browsers put pages to sleep that you haven't used for a while. Edge and Chrome try not to do that to pages that send notifications. If it still happens, open the browser's performance settings and add TeamTime to the sites that always stay active.
- On phones there are no reminders, because a phone stops apps that aren't on the screen.

## How hours are counted

- Time is counted in whole minutes.
- Work that goes past midnight counts for the day you started.
- Each weekday has planned hours, for example 10 hours on Sunday and 5 on Saturday. A day off removes that day's planned hours, so a week with a holiday needs fewer hours.
- **Ahead of plan** and **behind plan** compare your hours with the plan for the days that are over. Today only counts once you've worked more than today's plan, so you're never "behind" just because the day isn't over yet.
- If you change your planned hours, the change starts at the beginning of this week. Earlier weeks keep the old plan.
- **Vacation days:** a vacation uses one of your vacation days only on a day with planned hours. Holidays, sick days and days you don't work cost nothing. Vacation planned for later in the year counts as soon as you add it, so you always see what's left. Each calendar year starts again from the full number. If your company lets you carry days over, raise the number in **Settings** for that year.
- **Free hours:** each month you can be short by your free hours, for example by leaving early, and still be on plan. They only cover being behind, so being ahead doesn't use them, and they don't carry over to the next month. They count for the whole month, so a week can show you behind while the month is on plan.

## Your hours stay on your computer

- TeamTime saves everything in your browser, on your computer. There are no accounts, and nothing is sent to your team lead or anyone else. TeamTime only downloads the app itself and the team settings.
- Nothing syncs between computers or browsers. Use TeamTime on one computer, in one browser.
- **Save a backup** (**Settings > Save backup**) every few weeks. Always save one before you change computers or browsers, or clear your browser's data, because clearing it deletes TeamTime's hours too. Once you have hours on 10 days, the Week page reminds you when your last backup is 30 days old. If you never saved one, it counts from the first day you recorded.
- **To move to another computer:** save a backup on the old one, install TeamTime on the new one, then choose **Restore backup**. It's on the first screen and in Settings.

## Using TeamTime at another company

TeamTime works for any company. Everything that differs between companies is set by each person, on the first screen and later in **Settings**:

- the hours planned for each weekday, and the day the week starts
- vacation days a year, or **Don't count**
- free hours a month, or **None**
- the holidays your office takes, and for how many days

Add your country's or company's own holidays, such as a national day, in **Days off**: choose **Holiday** and tick **Repeats every year**. You only do this once.

### Share your rules with your team

One person sets up TeamTime with the company's rules, opens **Settings > Share your rules** and clicks **Copy link**. Then they send the link to the others, by email or in a chat.

- **Someone new** who opens the link starts setup with the rules filled in: planned hours, the day the week starts, vacation days, free hours, the holidays your office takes, and the ones added in **Days off**. They can still change anything.
- **Someone who already uses TeamTime** sees the rules first and chooses **Use these rules**. Their hours, vacations and sick days stay as they are, and the new planned hours start this week.
- The link has no names, hours, vacations or sick days in it. The rules are in the part after `#`, which browsers never send to a server.
- Open the link in the browser where you use TeamTime. Links from email and chats open in your default browser, so if TeamTime is in another one, copy the link there. With Safari on a Mac, links open in Safari rather than in the Dock app, so enter the rules by hand there.

### Your own copy of TeamTime

So that people who set up without the link also start with the right choices, a team lead can publish their own copy. Download this repository (**Code > Download ZIP**) and unzip it. Then follow [Publish TeamTime on GitHub](#publish-teamtime-on-github-once) and change `app/team.json`.

## For the team lead

### Publish TeamTime on GitHub (once)

1. On GitHub, create a new **public** repository named `TeamTime`.
   GitHub Pages is free for public repositories. Only the app is public. Nobody's hours are ever in the repository.
2. Upload the files. On the new repository's page, click **uploading an existing file**. Open the TeamTime folder on your computer, select everything *inside* it, including the `.github` folder, and drag it onto the page. Then click **Commit changes**.
   - Don't drag the TeamTime folder itself, or nothing will run.
   - On a Mac, press **Cmd + Shift + .** in Finder to show the `.github` folder.
   - If you use Git, you can push the folder instead.
3. In the repository, open **Settings > Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. The first **Test and publish** run probably failed, because Pages wasn't on yet when you uploaded. If so, click **Test and publish**, then **Run workflow**. When it shows a green check mark, TeamTime is online at `https://<your-github-name>.github.io/TeamTime/`.
5. Send that link to your team.

Every change to the `main` branch is tested, then published the same way. Copies of TeamTime that are already installed update themselves: people see **A new version is ready** with a **Reload** button.

### Change the team settings: `app/team.json`

```json
{
  "weekStartsOn": "sunday",
  "hoursPerDay": {
    "sunday": 10, "monday": 7, "tuesday": 6, "wednesday": 6,
    "thursday": 6, "friday": 0, "saturday": 5
  },
  "vacationDaysPerYear": 10,
  "freeHoursPerMonth": 4,
  "festivals": {
    "new-year": 1, "eid-al-fitr": 3, "mothers-day": 1, "easter-western": 1,
    "easter-orthodox": 1, "labour-day": 1, "eid-al-adha": 4,
    "islamic-new-year": 1, "prophets-birthday": 1, "christmas": 1
  },
  "holidays": []
}
```

| Setting | What it does |
|---|---|
| `weekStartsOn` | The first day of the week: `"sunday"`, `"monday"`, and so on. |
| `hoursPerDay` | The planned hours for each weekday, from 0 to 24, in steps of 0.25 (15 minutes). |
| `vacationDaysPerYear` | Vacation days each person gets a year, from 0 to 60. 0 means they aren't counted. |
| `freeHoursPerMonth` | Hours each person can be short in a month and still be on plan, from 0 to 40, in steps of 0.25. 0 means none. |
| `festivals` | The festivals your office takes off, and how many days each. Remove a line to work through that festival. |
| `holidays` | Other days off for everyone, such as national days or days the office is closed. |

`weekStartsOn`, `hoursPerDay`, `vacationDaysPerYear`, `freeHoursPerMonth` and `festivals` only set the starting choices when someone sets up TeamTime. After that, each person changes their own in Settings, and your later changes don't affect them. `holidays` apply to everyone who uses your link, and each person can still move or skip one in **Days off**. If people from other companies use your link, leave `holidays` empty and let each person add their own.

Festival names for `festivals`: `new-year`, `eid-al-fitr`, `nowruz`, `mothers-day`, `easter-western`, `easter-orthodox`, `labour-day`, `eid-al-adha`, `islamic-new-year`, `prophets-birthday`, `christmas`.

National days aren't included. Add them to `holidays`:

```json
"holidays": [
  { "name": "Independence Day", "everyYear": "04-17" },
  { "name": "Office closed", "from": "2027-08-02", "to": "2027-08-04" }
]
```

`everyYear` takes a month and a day, and `"days": 2` makes it longer than one day. `from` and `to` are for dates that happen once. For a single day, leave out `to`.

**To edit it on github.com:** open `app/team.json`, click the pencil icon, make your change and click **Commit changes**. The tests check the file first. If there's a mistake, the **Actions** tab shows a red ✗ with the problem, and nothing is published until you fix it. People get the new settings the next time they open TeamTime with internet.

## Development

TeamTime is plain HTML, CSS and JavaScript, with no packages to install. You need [Node.js](https://nodejs.org/) 22 or later.

| Command | What it does |
|---|---|
| `npm start` | Runs the app from `app/` at http://localhost:4173. There's no offline copy, so changes show at once. |
| `npm test` | Tests the calculations, in about a second. |
| `npm run test:browser` | Tests the app in a real browser, in a few minutes. It needs Edge or Chrome on the computer and nothing else. |
| `npm run build` | Builds the published version into `dist/`. |
| `npm run preview` | Builds, then serves `dist/` at http://localhost:4174/TeamTime/, the way GitHub Pages does. |

- `app/js/hours.js` counts the hours. `app/js/daysoff.js` works out festivals and days off. `app/js/xlsx.js` writes the Excel file. `app/js/strings.js` has all the English and Arabic text.
- `scripts/build.mjs` gives each build a version number and a checksum for every file. The app keeps a full copy for offline use, and switches to a new version only after all of it has downloaded and matched its checksums.

The browser tests are in `tests/browser/`. They start a hidden browser with an empty profile, so your own hours and settings aren't touched.

- `flows.spec.js` does what people do: start, stop, correct, undo, plan days off, export, back up, share.
- `layout.spec.js` looks at every page and dialog at window sizes from a phone to a large screen, and in windows enlarged up to 400%, in both languages. It fails if anything is cut off, covered or out of view.
- `accessibility.spec.js` checks names for screen readers, contrast in light and dark, the keyboard, sizes of controls, reduced motion and Windows' High Contrast mode.
- `offline.spec.js` tests the built app without a connection, and how it updates.

Two settings help: `BROWSER` (`edge` or `chrome`) chooses the browser, and `SLOW` (for example `6`) makes pages that many times slower. A test that fails leaves a picture of the page in `tests/browser/failed/`. On GitHub the tests run on Linux before anything is published, and also on Windows and a Mac.

## بالعربية

يحسب **TeamTime** ساعات دوامك: اضغط «ابدأ الدوام» عندما تصل و«أنهِ الدوام» عندما تغادر، فيجمع ساعات الأسبوع والشهر، ويحسب العطل والأعياد وإجازاتك.

![TeamTime بالعربية](docs/week-ar.png)

**التثبيت على ويندوز أو ماك مع Edge أو Chrome (الطريقة المفضّلة):**

1. افتح رابط TeamTime: https://yazan-alrefaai.github.io/TeamTime/
2. جهّز أسبوعك في الشاشة الأولى، ومعظمها معبّأ مسبقًا.
3. اضغط «تثبيت» في مربع «ثبّت TeamTime» أسفل صفحة «الأسبوع»، أو أيقونة التثبيت في آخر شريط العنوان. وإذا اخترت «ليس الآن»، فستجد المربع أيضًا في «الإعدادات».
4. ثبّت أيقونته في شريط المهام على ويندوز، أو في الـDock على ماك.

**على ماك مع Safari:** تحتاج macOS Sonoma أو أحدث. اختر File > Add to Dock، ثم افتح TeamTime من الـDock وأكمل الإعداد هناك. لا تستخدمه في تبويب Safari عادي: إذا استخدمت Safari سبعة أيام دون أن تفتح TeamTime، فقد يحذف Safari كل ما حفظه.

**أيقونة على سطح المكتب في ويندوز:** ابحث عن TeamTime في قائمة «ابدأ» ضمن كل التطبيقات، واسحبه إلى سطح المكتب.

**نسيت أن تبدأ الدوام أو تنهيه؟** اضغط «تعديل ساعات اليوم» تحت الزر الكبير. إذا نسيت البدء، فاضغط «ابدأ الدوام» ثم غيّر وقت البداية إلى وقت وصولك. وإذا نسيت الإنهاء، فاكتب وقت مغادرتك في الخانة الفارغة بعد وقت البداية، وسيتوقف العدّاد عنده. وإذا نسيت يومًا كاملًا، فاختره من صفحة «الأسبوع» أو «الشهر»، وسيقترح عليك TeamTime ساعاتك المعتادة بعد أن يعرفها من ثلاثة أيام. وإذا ظل العدّاد يعمل 12 ساعة، أو تجاوز خطة اليوم بثلاث ساعات إن كان ذلك أبعد، يسألك TeamTime متى غادرت.

**أخطأت؟** بعد كل بدء أو إنهاء أو تعديل ليوم أو عطلة تظهر رسالة فيها زر «تراجع» لبضع ثوانٍ. ويمكنك أيضًا الضغط على Ctrl + Z، أو Cmd + Z على ماك.

**التذكير:** فعّل «ذكّرني ببدء الدوام وإنهائه» من «الإعدادات»، فيصلك إشعار إذا مضى ربع ساعة على وقت بدايتك المعتاد والعدّاد لا يعمل، وإشعار آخر عندما تكتمل ساعات اليوم المخططة. يجب أن يبقى TeamTime مفتوحًا، ولو في الخلفية. ولا يعمل التذكير على الهواتف. وفي أسبوعك الأول تجد رابطًا إليه في صفحة «الأسبوع».

**الإجازات والساعات الحرة:** حدّد من «الإعدادات» عدد أيام إجازتك في السنة وساعاتك الحرة في الشهر. تُحسب الإجازة في أيام عملك فقط، ولا تُحسب العطل والإجازات المرضية، وتعرض صفحة «العطل» ما أخذته وما هو قادم وما تبقى لك. أما الساعات الحرة فتغطي ما ينقصك من ساعات الشهر، كالمغادرة المبكرة، ولا تنتقل إلى الشهر التالي.

**تواريخ الأعياد:** تُحسب كل عام، والعيدان حسب تقويم أم القرى. وقد يتقدم التاريخ المعلن يومًا أو يتأخر، وعندها اختر العيد من صفحة «العطل» وصحّح تاريخه.

**التصدير واللغة:** في صفحة «الشهر» زر «تصدير إلى Excel»، وهو يحفظ جدولًا فيه أوقات البداية والنهاية وساعات كل يوم والمجاميع. ويمكنك اختيار العربية أو الإنجليزية من «اللغة» في «الإعدادات».

**لأي شركة:** يضبط كل شخص ساعاته وإجازاته والعطل التي يأخذها مكتبه من «الإعدادات». وأضف العطل الوطنية أو عطل شركتك من صفحة «العطل»: اختر «عطلة رسمية» وفعّل «تتكرر كل عام».

**شارك قواعد عملك:** من «الإعدادات» اضغط «نسخ الرابط» في قسم «شارك قواعد عملك»، وأرسل الرابط إلى زملائك. من يفتحه لأول مرة يبدأ بقواعدك جاهزة، ومن يستخدم TeamTime من قبل يُسأل أولًا وتبقى ساعاته كما هي. لا يحتوي الرابط على أسماء أو ساعات أو إجازات.

**بياناتك:** تبقى ساعاتك على جهازك وفي هذا المتصفح فقط، ولا تُرسل إلى أحد. لا تنتقل بياناتك بين الأجهزة أو المتصفحات من تلقاء نفسها، فاستخدم TeamTime على جهاز واحد وفي متصفح واحد. من «الإعدادات» اضغط «حفظ نسخة» كل بضعة أسابيع، وقبل الانتقال إلى جهاز أو متصفح آخر. وعلى الجهاز الجديد اضغط «استعادة نسخة». وبعد أن تسجّل ساعات عشرة أيام، تذكّرك صفحة «الأسبوع» إذا مرّ 30 يومًا دون نسخة جديدة.

**هذا الدليل:** يفتحه رابط «كيف يعمل TeamTime» في أسفل «الإعدادات».
