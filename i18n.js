// English interface (default) with a Ukrainian switch. English is the source text; this file maps it
// to Ukrainian and keeps the page translated as the app creates new text (a MutationObserver).
// The language is kept in localStorage ("tsike-lang": "uk" | "en").
(function () {
  let lang = 'en';
  try { lang = localStorage.getItem('tsike-lang') || 'en'; } catch { /* storage unavailable */ }

  const DICT = {
    'Click me!': 'Натисни мене!',
    'CSV': 'CSV', 'Export the shown servers as CSV (Excel)': 'Експорт показаних серверів у CSV (Excel)', 'Min version': 'Мін. версія', 'Software': 'ПЗ', 'Any': 'Будь-яке', 'Vanilla': 'Ванільне',
    'Plugins (Paper, Spigot)': 'Плагіни (Paper, Spigot)', 'Mods (Forge, Fabric)': 'Моди (Forge, Fabric)', 'Order': 'Порядок', 'Table order': 'Як у таблиці', 'Best score': 'Найкращий скор',
    'Bone shop (Alt+S)': 'Магазин кісточок (Alt+S)', 'Album of all Tsikes (Alt+B)': 'Альбом усіх цикє (Alt+B)', 'Bone catch mini-game (Alt+G)': 'Міні-гра «Лови кісточки» (Alt+G)', 'Quiet mode (Alt+Q)': 'Тихий режим (Alt+Q)',
    'Watching, fun and updates': 'Стеження, розваги та оновлення',
    'Re-check ALL saved servers and tell me when one goes online or offline': 'Перевіряти ВСІ збережені сервери і казати, коли котрийсь стає онлайн чи офлайн',
    'Also post those changes to Discord': 'Також писати ці зміни в Discord', 'Player nicknames to watch (comma separated)': 'Ніки гравців для стеження (через кому)',
    "Tsike's birthday (MM-DD, optional)": 'День народження цикє (ММ-ДД, необов’язково)', 'Quiet mode: no sounds, no animations, no scare': 'Тихий режим: без звуків, анімацій і переляку',
    'GitHub repo for updates (owner/name)': 'GitHub-репозиторій для оновлень (власник/назва)', 'Check for a new version at startup': 'Перевіряти нову версію при запуску',
    'Check for updates': 'Перевірити оновлення', 'Export backup': 'Експорт бекапу', 'Restore backup': 'Відновити бекап',
    'Hotkeys: Ctrl+F filter · Ctrl+Enter start/pause · Alt+R radio · Alt+A achievements · Alt+W wheel · Alt+S shop · Alt+B album · Alt+G game · Alt+Q quiet · Esc closes windows': 'Хоткеї: Ctrl+F фільтр · Ctrl+Enter старт/пауза · Alt+R радіо · Alt+A досягнення · Alt+W колесо · Alt+S магазин · Alt+B альбом · Alt+G гра · Alt+Q тиша · Esc закриває вікна',
    'flower wreath': 'вінок із квітів', 'bunny ears': 'вушка зайчика',
    'Daily gift': 'Щоденний подарунок', 'Claim': 'Забрати', 'Bone shop': 'Магазин кісточок', 'Album': 'Альбом', 'Bone catch': 'Лови кісточки',
    'Catch bones with Tsike (mouse or arrow keys). Avoid the chilli!': 'Лови кісточки цикє (мишка або стрілки). Обминай перець!', 'Open': 'Відкрити', 'Day streak': 'Днів поспіль',
    'Panel background': 'Фон панелі', 'Accent colour': 'Колір акценту', 'Bark voice': 'Голос гавкання', 'Equipped': 'Одягнено', 'Owned': 'Куплено', 'Take off': 'Зняти', 'Equip': 'Вибрати', 'Buy': 'Купити',
    'Sunset panel': 'Захід сонця', 'Neon night': 'Неонова ніч', 'Forest': 'Ліс', 'Deep space': 'Глибокий космос', 'Pink accent': 'Рожевий акцент', 'Green accent': 'Зелений акцент',
    'Orange accent': 'Помаранчевий акцент', 'Violet accent': 'Фіолетовий акцент', 'Deep woof': 'Басовитий гав', 'Squeaky bark': 'Писклявий гав', 'Robo bark': 'Робо-гав',
    'Tsikes': 'Цике', 'Secret Tsikes': 'Секретні цикє', 'Moods and events': 'Настрої та події', 'Santa Tsikes': 'Новорічні цикє', 'Angry Tsike': 'Злий цикє', 'Radio Tsike': 'Радіо цикє',
    'Score': 'Рахунок', 'Best': 'Рекорд', 'New record!': 'Новий рекорд!', 'Saved': 'Збережено', 'Backup saved': 'Бекап збережено', 'the bot token is not included': 'токен бота не входить',
    'Could not save the backup.': 'Не вдалося зберегти бекап.',
    'Restore a backup? Your current saved servers, tags, history and progress will be replaced. The bot token stays as it is. The app will restart.': 'Відновити бекап? Поточні збережені сервери, теги, історію та прогрес буде замінено. Токен бота лишиться як є. Програма перезапуститься.',
    'New version': 'Нова версія', 'Update now': 'Оновити', 'Welcome to Tsike!': 'Вітаємо в Tsike!', 'Before you start': 'Перед початком',
 'Tsike! sends only ordinary server-status pings, the same as the Minecraft multiplayer menu. It never logs in to a server.': 'Tsike! надсилає лише звичайні статус-пінги, як меню мультиплеєра Minecraft. Він ніколи не заходить на сервери.',
 'Scan responsibly: keep the speed reasonable, respect servers that ask not to be scanned, and do not use the results to bother anyone.': 'Скануй відповідально: не став надмірну швидкість, поважай сервери, які просять їх не сканувати, і не використовуй результати, щоб комусь заважати.',
 'There are no whitelist-bypass or login-testing features, and none will be added.': 'Тут немає обходу вайтлістів чи перевірки входу, і їх не буде.',
 'Everything stays on your computer. No account is needed.': 'Усе лишається на твоєму комп\'ютері. Акаунт не потрібен.',
 'Anonymous statistics (optional).': 'Анонімна статистика (за бажанням).',
 'Once a day Tsike! can send the app version, the language, your system type and a random ID. It does not send your IP address, scan results, server names or anything personal. You can change this any time in Settings.': 'Раз на день Tsike! може надсилати версію програми, мову, тип системи та випадковий ID. IP-адреса, результати сканів, назви серверів чи будь-що особисте не надсилаються. Це можна змінити будь-коли в Налаштуваннях.',
 'I agree': 'Погоджуюсь', 'Agree, no statistics': 'Погоджуюсь, без статистики', 'Agree and share statistics': 'Погоджуюсь і ділюсь статистикою',
 'Clear mode: no secret Tsikes, falling paws, pop-up dog, pranks, snow or companion': 'Чистий режим: без секретних цикє, падаючих лапок, спливаючого песика, жартів, снігу та напарника',
 'Share anonymous usage statistics (app version, language, system, random ID)': 'Ділитися анонімною статистикою (версія, мова, система, випадковий ID)', 'Scanner features': 'Функції сканера', 'Recommended': 'Рекомендовані', 'All off': 'Усе вимкнути', 'Forget block memory': 'Забути пам\'ять блоків', 'Block memory cleared.': 'Пам\'ять блоків очищено.', 'with 2+ servers': 'з 2+ серверами', 'densest': 'найщільніші', 'skipped': 'пропущено', 'Top servers of the day': 'Топ серверів дня', 'Rejected by version': 'Відхилено за версією', 'Check neighbouring ports of every server found': 'Перевіряти сусідні порти кожного знайденого сервера', 'Smart random: show how many /16 blocks are done and which are dense': 'Розумний рандом: показувати, скільки /16 пройдено і які щільні', 'Smart random: remember dead /16 blocks and skip them for': 'Розумний рандом: пам\'ятати «мертві» /16 і пропускати їх', 'Smart random: rotate over regions': 'Розумний рандом: чергувати регіони', 'Count servers rejected by the version filter': 'Рахувати сервери, відхилені фільтром версій', 'Top 5 servers of the day on the recap card': 'Топ-5 серверів дня на картці підсумку', 'Smart random (hit → its /16 → repeat)': 'Розумний рандом (знайшов → його /16 → по колу)', 'Rounds (0 = endless)': 'Кіл (0 = безкінечно)', 'Round': 'Коло', 'scanning': 'скан', 'blocks done': 'блоків пройдено', 'looking for a random server…': 'шукаю випадковий сервер…', 'Day recap': 'Підсумок дня', 'Bones earned': 'Зароблено кісточок', 'Best server': 'Найкращий сервер', 'score': 'скор', 'Nothing found yet': 'Поки нічого не знайдено', 'Copied!': 'Скопійовано!', 'Copy text': 'Копіювати текст', 'Download image': 'Завантажити картинку', 'Today': 'Сьогодні', 'Yesterday': 'Вчора', 'Screen companion: a little Tsike wanders along the bottom edge': 'Цикє-напарник: маленький Цикє гуляє по нижньому краю вікна', 'Day recap (Alt+D)': 'Підсумок дня (Alt+D)', 'Downloading update…': 'Качаю оновлення…', 'Restarting to install…': 'Перезапускаюсь, щоб встановити…', 'Update failed': 'Не вдалося оновити', 'you have': 'у тебе', 'Checking…': 'Перевіряю…', 'You have the latest version': 'У тебе остання версія', 'Server score (0-100)': 'Скор сервера (0-100)',
    'Quiet mode is on: no scare this time 😿': 'Тихий режим увімкнено: цього разу без переляку 😿', 'Tsike forgave you! +100 bones': 'Цикє пробачив тебе! +100 кісточок',
    'Happy birthday, Tsike! +100 bones': 'З днем народження, цикє! +100 кісточок',
    'Shopper': 'Покупець', 'Buy something in the bone shop': 'Купи щось у магазині кісточок', 'Regular': 'Постійний клієнт', 'Claim the daily gift 7 days in a row': 'Забери щоденний подарунок 7 днів поспіль',
    'Bone catcher': 'Ловець кісточок', 'Score 30 in the bone game': 'Набери 30 у грі з кісточками',
    'Bone catch game': 'Гра «Лови кісточки»', 'Update banner': 'Банер оновлення', 'Make streak 6': 'Серія 6 днів',
    'Glory to Ukraine!': 'Слава Україні!', 'Click to close': 'Натисни, щоб закрити', 'Salute Tsike': 'Цике-салют',
    'Wheel of Fortune': 'Колесо фортуни', '🎡 Wheel of Fortune': '🎡 Колесо фортуни', 'One spin for every 100 servers found': 'Один прокрут за кожні 100 знайдених серверів',
    'Spin': 'Крутити', 'Nothing': 'Нічого', 'Nothing this time…': 'Цього разу нічого…', 'Pity +100': 'Pity +100', 'Party!': 'Вечірка!', 'JACKPOT': 'ДЖЕКПОТ',
    '+1 spin of the Wheel of Fortune!': '+1 прокрут колеса фортуни!',
    'Lucky spin': 'Щасливий прокрут', 'Spin the Wheel of Fortune': 'Прокрути колесо фортуни', 'Jackpot!': 'Джекпот!', 'Hit the jackpot on the wheel': 'Вибий джекпот на колесі',
    'Developer menu': 'Дев-меню', 'Spawn a Tsike': 'Викликати цикє', 'Where': 'Де', 'Mascot (side panel)': 'Талісман (бокова панель)', 'Popup (centre)': 'Поп-ап (по центру)',
    'Events': 'Події', 'Cheats': 'Чити',
    'Servers found': 'Знайдено серверів', 'Spins left / used': 'Прокрутів лишилось / використано', 'Bones': 'Кісточки', 'Mood': 'Настрій', 'Pity (Crown)': 'Pity (Корона)',
    'Secrets': 'Секрети', 'Secret chance': 'Шанс секретного', 'Ultra-secret chance': 'Шанс ультра-секретного', 'Stinky chance': 'Шанс смердючого', 'Jackpot chance': 'Шанс джекпоту',
    'Sad Tsike': 'Сумний цикє', 'Happy Tsike': 'Щасливий цикє', 'Normal pose': 'Звичайна поза', 'Stinky Tsike': 'Смердючий цикє', 'Salute + anthem': 'Салют + гімн',
    'Koch sound': 'Звук Koch', 'Rating window': 'Вікно оцінки', '1★ glitch + scream': '1★ глітч + скрімер', '3★ sad': '3★ сумний', '5★ happy': '5★ щасливий',
    'Force JACKPOT': 'Примусовий ДЖЕКПОТ', 'Achievement toast': 'Тост досягнення', '+100 servers': '+100 серверів', '+1 free spin': '+1 прокрут', '+1000 bones': '+1000 кісточок',
    'Pity → 1499': 'Pity → 1499', 'Make Tsike hungry': 'Зробити голодним', 'Make Tsike lonely': 'Зробити самотнім', 'Cheer Tsike up': 'Порадувати цикє',
    'Unlock all achievements': 'Розблокувати всі досягнення', 'Reset ALL progress': 'Скинути ВЕСЬ прогрес',
    'Reset all progress (counters, achievements, secrets)?': 'Скинути весь прогрес (лічильники, досягнення, секрети)?',
    'Achievements': 'Досягнення', '🏆 Achievements': '🏆 Досягнення', 'Achievement unlocked': 'Досягнення розблоковано',
    'Select all shown': 'Вибрати всі показані', 'Clear selection': 'Зняти вибір', '❌ Delete selected': '❌ Видалити вибрані', 'Selected': 'Вибрано',
    'Feed': 'Погодувати', 'Feed Tsike with bones': 'Погодувати цикє кісточками', 'Fullness': 'ситість',
    'Hungry! Feed me a bone': 'Голодний! Дай кісточку', 'Lonely: it has been a while since the last scan': 'Сумує: давно не було сканів',
    'Happy: servers are being found!': 'Радіє: знаходяться сервери!', 'Content': 'Задоволений',
    "I'm hungry... feed me a bone!": 'Я голодний... дай кісточку!', 'I am hungry... find some servers, I want bones!': 'Я голодний... знайди серверів, я хочу кісточок!',
    'You have not scanned for ages... I miss you': 'Ти так давно не сканував... я сумую', 'Yay! Thank you!': 'Ура! Дякую!',
    'Yay, a server!': 'Ура, сервер!', 'Woof! Found one!': 'Гав! Знайшов!', 'Good scan!': 'Гарний скан!',
    'Nom nom nom!': 'Ням-ням-ням!', 'Yummy bones!': 'Смачні кісточки!', 'Thank you, human!': 'Дякую, людино!',
    'Bye-bye, servers!': 'Бувайте, сервери!', 'Clean as a whistle!': 'Чистенько!',
    'Phew, what a smell!': 'Фу, який сморід!',
    'Pity counter (Crown Tsike is guaranteed at 1500)': 'Лічильник pity (Корончатий цикє гарантований на 1500)',
    'Hunter': 'Мисливець', 'Find 100 servers': 'Знайди 100 серверів',
    'Thousand club': 'Клуб тисячників', 'Find 1,000 servers': 'Знайди 1 000 серверів',
    'Scanner legend': 'Легенда сканера', 'Find 10,000 servers': 'Знайди 10 000 серверів',
    'Music lover': 'Меломан', 'Listen to the whole radio': 'Прослухай усе радіо',
    'Collector': 'Колекціонер', 'Find all secret Tsikes': 'Знайди всіх секретних цикє',
    'First star': 'Перша зірка', 'Mark a server with ⭐': 'Познач сервер ⭐',
    'Janitor': 'Двірник', 'Block a server with ❌': 'Заблокуй сервер через ❌',
    'Big clean-up': 'Генеральне прибирання', 'Delete 10+ servers at once': 'Видали 10+ серверів за раз',
    'Well fed': 'Ситий пес', 'Feed Tsike': 'Погодуй цикє',
    'What a smell!': 'Ну і запах!', 'Meet the stinky Tsike': 'Зустрінь смердючого цикє',
    "Tsike's friend": 'Друг цикє', 'Give the app 5 stars': 'Постав застосунку 5 зірок',
    'Platinum Tsike': 'Платиновий цикє', 'Unlock every achievement': 'Розблокуй усі досягнення',
    // title bar
    'scanner': 'сканер', 'Minecraft server finder': 'Пошук серверів Minecraft', 'Pet me!': 'Погладь мене!',
    'Dark / light theme': 'Темна / світла тема', 'Status': 'Статус', 'Found': 'Знайдено', 'Idle': 'Очікує', 'Scanning': 'Сканує',
    // scan form
    'IP / range(s) — e.g. 1.2.3.4:25565, 10.0.0.0/24': 'IP / діапазон(и) — напр. 1.2.3.4:25565, 10.0.0.0/24',
    'Random IPs': 'Випадкові IP', 'How many': 'Скільки', 'Default port': 'Порт за замовчуванням', 'Concurrency': 'Одночасних з’єднань',
    'Timeout (s)': 'Таймаут (с)', 'Only versions': 'Лише версії', 'Start': 'Старт', 'Pause': 'Пауза', 'Resume': 'Продовжити', '+ Queue': '+ У чергу',
    'Pause: the scan is remembered and can be resumed, even after closing the app': 'Пауза: скан запам’ятовується і його можна продовжити, навіть після закриття програми',
    'Add the current settings to the scan queue': 'Додати поточні налаштування в чергу сканів',
    'Tag': 'Тег', 'All': 'Усі', 'Filter': 'Фільтр', 'motd / version / ip': 'motd / версія / ip',
    'Export shown (': 'Експорт показаних (', 'Import JSON': 'Імпорт JSON', 'Load servers from a minecraft-servers.json file': 'Завантажити сервери з файлу minecraft-servers.json',
    'Save session': 'Зберегти сесію', 'The list is also saved automatically and restored on the next start': 'Список також зберігається автоматично і відновлюється при наступному запуску',
    'Clear list': 'Очистити список', 'Empty the Results list (saved servers are kept)': 'Очистити список результатів (збережені сервери лишаються)',
    '⚙ Settings': '⚙ Налаштування', 'Settings': 'Налаштування',
    'Scanned': 'Проскановано', 'Open': 'Відкриті', 'Servers': 'Серверів', 'Rate': 'Швидкість', '/s': '/с',
    'Queue': 'Черга', 'Run queue': 'Запустити чергу', 'Clear': 'Очистити', 'Remove from the queue': 'Прибрати з черги',
    // tabs / tables
    'Results (': 'Результати (', '♥ Saved (': '♥ Збережені (', '⭐ Saved on Discord (': '⭐ Збережені в Discord (', '📊 Stats': '📊 Статистика', '❌ Blocked (': '❌ Заблоковані (',
    'Address (IP:port)': 'Адреса (IP:порт)', 'MC version': 'Версія MC', 'Server software': 'ПЗ сервера', 'Players': 'Гравці', 'Ping': 'Пінг',
    'Subnet': 'Підмережа', 'Software': 'ПЗ', 'Blocked': 'Заблоковано', 'Group by': 'Групувати за', '/24 subnet': 'підмережа /24', '/16 subnet': 'підмережа /16',
    '♥ favorites. Servers you track (🔔) are re-checked in the background and also live here.': '♥ улюблені. Сервери, які ви відстежуєте (🔔), перевіряються у фоні й теж лежать тут.',
    'Servers marked ⭐ (in Discord or with the ⭐ button here). They stay after restarts. ❌ removes the Discord message and blocks the server.': 'Сервери з позначкою ⭐ (в Discord або кнопкою ⭐ тут). Зберігаються після перезапуску. ❌ видаляє повідомлення в Discord і блокує сервер.',
    'Blocked servers never show up in scans, imports or the saved session again, and the scanner never connects to them. Use Unblock to allow one again.': 'Заблоковані сервери більше не з’являються в скані, імпорті чи збереженій сесії, і сканер до них не підключається. «Розблокувати» повертає сервер.',
    'Unblock': 'Розблокувати', 'Ungrouped': 'Без групи',
    // row buttons
    'Recheck': 'Перевірити', '🔔 Track': '🔔 Стежити', '🔔 Tracking': '🔔 Стежу', 'Stop tracking': 'Перестати стежити',
    'Save as favorite and alert (sound + Discord, pings the role) when the online count rises': 'Зберегти в улюблені й сповіщати (звук + Discord, пінг ролі), коли онлайн зростає',
    'Tags, note, group and online history': 'Теги, нотатка, група та історія онлайну',
    'Verified, works: pin it in Discord and keep it in "Saved on Discord"': 'Перевірено, працює: закріпити в Discord і тримати у «Збережені в Discord»',
    'Delete the Discord message and block this server for good': 'Видалити повідомлення в Discord і заблокувати сервер назавжди',
    'Discord': 'Discord', 'Post this server to the Discord channel': 'Надіслати цей сервер у канал Discord', 'Sent ✓': 'Надіслано ✓',
    'Add to MC': 'Додати в MC', 'Added ✓': 'Додано ✓', 'Click to copy': 'Натисни, щоб скопіювати',
    'Add to favorites': 'Додати в улюблені', 'Remove from favorites': 'Прибрати з улюблених', 'offline': 'офлайн',
    // stats
    'Scan': 'Скан', 'Scan its /16': 'Скан його /16', 'No servers in the list yet. Run a scan first.': 'У списку ще немає серверів. Спочатку запусти скан.',
    'A scan is already running. Use + Queue.': 'Скан уже йде. Використай «+ У чергу».', 'Enter an IP / range first.': 'Спочатку введи IP / діапазон.',
    'Queue finished ✓': 'Черга завершена ✓',
    // details dialog
    'Server': 'Сервер', 'Tags (comma separated, e.g. survival, creative, waiting for mod)': 'Теги (через кому, напр. виживач, креатив, чекав модера)',
    'Group / folder (used in the ♥ Saved tab)': 'Група / папка (для вкладки ♥ Збережені)', 'Note': 'Нотатка',
    'Players online, last 24 h': 'Гравці онлайн за останні 24 год', 'Cancel': 'Скасувати', 'Save': 'Зберегти',
    'survival, creative': 'виживач, креатив', 'e.g. Good servers': 'напр. Хороші сервери', 'anything you want to remember': 'будь-що, що хочеш запам’ятати',
    'Loading…': 'Завантаження…', 'No history.': 'Історії немає.',
    'Not enough data yet. Track the server (🔔) or press Recheck a few times, and the graph fills in.': 'Даних ще замало. Стеж за сервером (🔔) або кілька разів натисни «Перевірити», і графік заповниться.',
    // settings
    'Discord bot token': 'Токен Discord-бота', '(saved ✓)': '(збережено ✓)', '(not set)': '(не задано)',
    'paste the bot token (leave empty to keep the saved one)': 'встав токен бота (залиш порожнім, щоб лишити збережений)',
    'Channel ID': 'ID каналу', 'Role ID to ping (tracking alerts)': 'ID ролі для пінга (сповіщення відстеження)',
    'Who may use ⭐ / ❌ in Discord (user IDs, comma separated; empty = anyone who can react in the channel)': 'Хто може ставити ⭐ / ❌ в Discord (ID користувачів через кому; порожньо = будь-хто, хто може реагувати в каналі)',
    'Auto-send every newly found server to the Discord channel': 'Автоматично надсилати кожен новий сервер у канал Discord',
    'The “Discord” button on a row sends just that server. The token is stored only on this computer and is never shown again.': 'Кнопка «Discord» у рядку надсилає лише цей сервер. Токен зберігається лише на цьому комп’ютері й більше не показується.',
    'Test bot': 'Перевірити бота', 'Track: check every (s)': 'Стеження: перевіряти кожні (с)', 'Alert if online rises by': 'Сповіщати, якщо онлайн зріс на',
    'Cooldown per server (min)': 'Пауза між сповіщеннями сервера (хв)',
    'Tsike pops up…': 'Цике з’являється…', 'at the first server of every scan': 'на першому сервері кожного скану', 'only the very first time ever': 'лише найперший раз',
    'never': 'ніколи', 'Preview Tsike': 'Показати Цике',
    'Tsike\'s hat': 'Шапка Цике', 'automatic (holidays)': 'автоматично (за святами)', 'no hat': 'без шапки', 'Santa hat': 'новорічна шапка', 'party hat': 'святковий ковпак', 'witch hat': 'відьомський капелюх', 'crown': 'корона',
    'The X button hides the app to the system tray (keeps scanning and tracking; Quit is in the tray menu)': 'Хрестик ховає програму в трей (скан і відстеження тривають; «Вийти» є в меню трею)',
    'Show the big Tsike panel on the right': 'Показувати велику панель із Цике справа',
    'Minecraft folder (for “Add to MC”; leave empty to auto-detect)': 'Папка Minecraft (для «Додати в MC»; порожньо = визначити автоматично)', 'Browse…': 'Обрати…',
    'Language': 'Мова', 'Ask me to rate the app every 30 minutes': 'Просити оцінити застосунок кожні 30 хвилин', 'Show the rating window now': 'Показати вікно оцінки зараз',
    'Secrets found': 'Знайдено секретів', 'Could not save settings.': 'Не вдалося зберегти налаштування.', 'Testing…': 'Перевіряю…',
    // quips, chatter
    'Tsike sniffs the ports…': 'Цике винюхує порти…', 'Chasing packets…': 'Ганяється за пакетами…', 'Wagging tail at 1000 connections…': 'Виляє хвостом на 1000 з’єднань…',
    'Digging for servers…': 'Риє в пошуках серверів…', 'Following the scent of MOTDs…': 'Іде по сліду MOTD…', 'Fetching… still fetching…': 'Приносить… все ще несе…',
    'Woof!': 'Гав!', 'Pet me again!': 'Погладь ще раз!', 'I smell open ports…': 'Чую відкриті порти…', 'Is it treat time?': 'Час смаколиків?',
    'Haircut check: perfect.': 'Перевірка стрижки: ідеально.', 'Nobody is whitelisted from my nose!': 'Мого носа вайтліст не обдурить!', 'Scan more, nap later.': 'Скануй ще, спатимемо потім.',
    'Bork bork!': 'Гав-гав!', 'My bangs are my antenna.': 'Моя чубчик — це антена.',
    'Tsike! Found a server!': 'Цике! Знайшов сервер!', 'Woof! A server!': 'Гав! Сервер!', 'Sniffed one out!': 'Винюхав!', 'Good boy found it!': 'Молодець знайшов!', 'Ooh, a server!': 'О, сервер!',
    'Crown Tsike': 'Цике-король', 'Gold Tsike': 'Золотий Цике', 'Panther Tsike': 'Цике-пантера', 'Koch Tsike': 'Цике «Коч»', 'Pizza Tsike': 'Цике з піцою',
    'Secret Tsike!': 'Секретний Цике!', 'Best human ever!': 'Найкраща людина!',
    'No servers yet. Press Start!': 'Серверів ще немає. Натисни «Старт»!', 'No favorites yet. Tap the ♡': 'Улюблених ще немає. Натисни ♡', 'Nothing starred yet. Hit ⭐ on a good one': 'Нічого не відмічено. Постав ⭐ на хорошому',
    'Nothing blocked. Clean list!': 'Нічого не заблоковано. Чистий список!',
    'Good find! ⭐': 'Гарна знахідка! ⭐', 'Verified, good boy!': 'Перевірено, молодець!', 'Saved! Woof!': 'Збережено! Гав!',
    'Bye-bye, server!': 'Бувай, сервере!', 'Blocked. Grrr!': 'Заблоковано. Гррр!', 'Never again!': 'Більше ніколи!',
    'Pizza time!': 'Час піци!', 'Stand-off!': 'Стендофф!',
    // radio
    'Tsike Radio': 'Радіо Цике', 'Previous': 'Назад', 'Play / pause': 'Грати / пауза', 'Next': 'Далі', 'Volume': 'Гучність', 'Close': 'Закрити',
    // rating
    'Rate our app': 'Оцініть наш застосунок', 'How do you like Tsike! scanner?': 'Як вам Tsike! scanner?', 'Maybe later': 'Може, пізніше',
    'Thank you! Woohoo!': 'Дякуємо! Ура!', 'Oh… we will try harder': 'Ой… ми постараємось краще', 'Click anywhere to close': 'Натисни будь-де, щоб закрити',
    // main-process messages that reach the screen
    'Set the bot token and channel in Settings first.': 'Спочатку задай токен бота й канал у налаштуваннях.',
    'Could not save to Discord.': 'Не вдалося зберегти в Discord.', 'Could not block the server.': 'Не вдалося заблокувати сервер.',
    'Could not send to Discord.': 'Не вдалося надіслати в Discord.', 'Could not add server.': 'Не вдалося додати сервер.',
    'Could not save the session.': 'Не вдалося зберегти сесію.', 'Import failed.': 'Імпорт не вдався.',
    'Enter the bot token and channel ID, save, then test.': 'Введи токен бота та ID каналу, збережи, потім перевір.',
  };

  const n = (s) => String(s);
  // [regex over the English text, function building the Ukrainian text]
  const PATTERNS = [
    [/^Resume \((\d+)%\)$/, (m) => `Продовжити (${m[1]}%)`],
    [/^([\d,.\s ]+) \/ ([\d,.\s ]+) already scanned: (.*)$/, (m) => `${m[1]} / ${m[2]} вже проскановано: ${m[3]}`],
    [/^(.*) random IPs$/, (m) => `${m[1]} випадкових IP`],
    [/^Queued: (.*) \((\d+) in the queue\)$/, (m) => `У черзі: ${m[1]} (всього в черзі: ${m[2]})`],
    [/^Queue: (.*) \((\d+) more after this\)$/, (m) => `Черга: ${m[1]} (ще після цього: ${m[2]})`],
    [/^Track (\d+) \/ (\d+)$/, (m) => `Трек ${m[1]} / ${m[2]}`],
    [/^DB: (.*)$/, (m) => `База: ${m[1]}`],
    [/^Discord queue: (.*) left$/, (m) => `Черга Discord: залишилось ${m[1]}`],
    [/^Players: (.*)$/, (m) => `Гравці: ${m[1]}`],
    [/^protocol (.*)$/, (m) => `протокол ${m[1]}`],
    [/^([\d,.\s ]+) ms$/, (m) => `${m[1]} мс`],
    [/^⭐ (.+) saved \(locally; no bot set\)$/, (m) => `⭐ ${m[1]} збережено (лише локально; бот не налаштований)`],
    [/^⭐ (.+) saved and pinned in Discord$/, (m) => `⭐ ${m[1]} збережено й закріплено в Discord`],
    [/^⭐ (.+) saved \(could not pin: (.*)\)$/, (m) => `⭐ ${m[1]} збережено (не вдалося закріпити: ${m[2]})`],
    [/^⭐ (.+) saved from Discord \(pinned\)$/, (m) => `⭐ ${m[1]} збережено з Discord (закріплено)`],
    [/^⭐ (.+) saved from Discord \(could not pin\)$/, (m) => `⭐ ${m[1]} збережено з Discord (не вдалося закріпити)`],
    [/^❌ (.+) blocked and removed$/, (m) => `❌ ${m[1]} заблоковано й видалено`],
    [/^❌ (.+) removed \(deleted from Discord, now blocked\)$/, (m) => `❌ ${m[1]} прибрано (видалено з Discord, тепер заблоковано)`],
    [/^(.+) unblocked$/, (m) => `${m[1]} розблоковано`],
    [/^📈 (.+) online (\d+) → (\d+)$/, (m) => `📈 ${m[1]}: онлайн ${m[2]} → ${m[3]}`],
    [/^Auto-send failed: (.*)$/, (m) => `Автовідправка не вдалася: ${m[1]}`],
    [/^Session saved ✓ \((\d+) servers\)$/, (m) => `Сесію збережено ✓ (серверів: ${m[1]})`],
    [/^Restored (\d+) servers from your last session$/, (m) => `Відновлено серверів з минулої сесії: ${m[1]}`],
    [/^Imported (\d+) from (.*?)(?:, (\d+) already in the list)?(?:, (\d+) invalid skipped)?$/, (m) => `Імпортовано ${m[1]} з ${m[2]}` + (m[3] ? `, ${m[3]} вже були в списку` : '') + (m[4] ? `, ${m[4]} некоректних пропущено` : '')],
    [/^Busiest (\/\d+): (.*) with (\d+) servers?\. ?(Hosts keep.*)?$/, (m) => `Найзаселеніша ${m[1]}: ${m[2]}, серверів: ${m[3]}. ` + (m[4] ? 'Хостинги тримають сервери поруч, тож скан усієї /16 навколо гарячої точки часто знаходить більше.' : '')],
    [/^Block (.+) for good\?\nIts Discord message will be deleted \(this cannot be undone\) and the scanner will never show it again\.$/, (m) => `Заблокувати ${m[1]} назавжди?\nПовідомлення в Discord буде видалено (це не можна скасувати), а сканер більше ніколи його не покаже.`],
    [/^Remove all (\d+) servers from the Results list\? \(Saved servers are kept\.\)$/, (m) => `Прибрати всі сервери (${m[1]}) зі списку результатів? (Збережені сервери лишаються.)`],
    [/^Secret found: (.*) \((\d+)\/(\d+)\)$/, (m) => `Секрет знайдено: ${tr(m[1])} (${m[2]}/${m[3]})`],
    [/^Connected as (.*), channel #(.*)\.$/, (m) => `Підключено як ${m[1]}, канал #${m[2]}.`],
    [/^Discord (\d+): (.*)$/, (m) => `Discord ${m[1]}: ${m[2]}`],
    [/^Delete (\d+) servers\?\nTheir Discord messages will be deleted \(this cannot be undone\) and the scanner will never show them again\.$/, (m) => `Видалити сервери (${m[1]})?\nЇхні повідомлення в Discord буде видалено (це не можна скасувати), а сканер більше ніколи їх не покаже.`],
    [/^❌ (\d+) servers deleted(?:, (\d+) failed)?$/, (m) => `❌ Видалено серверів: ${m[1]}` + (m[2] ? `, не вдалося: ${m[2]}` : '')],
    [/^👀 (.+) is on (.+)$/, (m) => `👀 ${m[1]} зараз на ${m[2]}`],
    [/^🟢 (.+) is back online$/, (m) => `🟢 ${m[1]} знову онлайн`],
    [/^🔴 (.+) went offline$/, (m) => `🔴 ${m[1]} пішов в офлайн`],
    [/^Tsike #(\d+)$/, (m) => `Цике №${m[1]}`],
    [/^Santa #(\d+)$/, (m) => `Санта №${m[1]}`],
    [/^(.+) (\d+)\/(\d+)$/, (m) => `${tr(m[1])} ${m[2]}/${m[3]}`],
    [/^Python 3 not found.*$/, () => 'Python 3 не знайдено (встанови його й додай у PATH) — або використовуй зібраний .exe, йому Python не потрібен.'],
  ];

  function tr(s) {
    if (lang === 'en' || !s) return s;
    const key = n(s).replace(/\s+/g, ' ').trim();
    if (!key) return s;
    if (Object.prototype.hasOwnProperty.call(DICT, key)) return n(s).match(/^\s*/)[0] + DICT[key] + n(s).match(/\s*$/)[0];
    const raw = n(s).trim();
    for (const [re, f] of PATTERNS) {
      const m = re.exec(raw);
      if (m) return f(m);
    }
    return s;
  }

  // translate the text and the title/placeholder of everything under `root`
  function walk(root) {
    if (lang === 'en') return;
    if (root.nodeType === 3) { fixText(root); return; }
    if (root.nodeType !== 1) return;
    fixAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node;
    while ((node = w.nextNode())) {
      if (node.nodeType === 3) fixText(node); else fixAttrs(node);
    }
  }
  function fixText(node) {
    const v = node.nodeValue;
    if (node.__tr === v) return;
    const p = node.parentNode;
    if (p && /^(SCRIPT|STYLE)$/.test(p.nodeName)) return;
    const out = tr(v);
    if (out !== v) { node.__tr = out; node.nodeValue = out; }
  }
  function fixAttrs(el) {
    for (const a of ['title', 'placeholder']) {
      const v = el.getAttribute && el.getAttribute(a);
      if (!v) continue;
      el.__tra = el.__tra || {};
      if (el.__tra[a] === v) continue;
      const out = tr(v);
      if (out !== v) { el.__tra[a] = out; el.setAttribute(a, out); }
    }
  }

  function start() {
    document.documentElement.lang = lang;
    walk(document.body);
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixAttrs(m.target);
        else m.addedNodes.forEach((x) => walk(x));
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
    const pageTitle = document.querySelector('title');
    if (pageTitle) pageTitle.textContent = 'Tsike!';
  }

  window.I18N = {
    lang, tr, DICT,
    set(l) { try { localStorage.setItem('tsike-lang', l); } catch { /* ignore */ } location.reload(); },
  };
  window.T = tr;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
