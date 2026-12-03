// ─────────────────────────────────────────────────────────────
//  Увесь контент сайту — тут. Змінюйте тексти, дати й посилання
//  в цьому файлі, код компонентів чіпати не потрібно.
//  Фото: покладіть файл у src/assets/images, імпортуйте його
//  вгорі цього файлу (import myImg from './assets/images/my.jpg')
//  і впишіть у потрібне поле: image: myImg. Якщо image: null —
//  показується акуратна заглушка.
// ─────────────────────────────────────────────────────────────

import hallImg from './assets/images/hall.jpg';
import streamImg from './assets/images/stream.jpg';
import record1Img from './assets/images/record-1.jpg';
import record2Img from './assets/images/record-2.jpg';
import record3Img from './assets/images/record-3.jpg';
import schoolImg from './assets/images/sunday-school.jpg';
import harvestImg from './assets/images/harvest.jpg';
import youthImg from './assets/images/youth.jpg';
import baptismImg from './assets/images/baptism.jpg';
// Справжні фото церкви
import hallPortrait from './assets/images/real/hall-portrait.jpg';
import hallWide from './assets/images/real/hall-wide.jpg';
import youthReal from './assets/images/real/youth.jpg';
import pastorEaster from './assets/images/real/pastor-easter.jpg';
import pastorImg from './assets/images/real/pastor.jpg';
import sermonWide from './assets/images/real/sermon-wide.jpg';
import youthFriends from './assets/images/real/youth-friends.jpg';
import hallEmpty from './assets/images/real/hall-empty.jpg';
import hallSermon from './assets/images/real/hall-sermon.jpg';
import pastorWhite from './assets/images/real/pastor-white.jpg';
import pastorJacket from './assets/images/real/pastor-jacket.jpg';
import kidsCrafts from './assets/images/real/kids-crafts.jpg';
import pastorEaster2 from './assets/images/real/pastor-easter-2.jpg';
import hallSpeaker from './assets/images/real/hall-speaker.jpg';
import worshipStanding from './assets/images/real/worship-standing.jpg';

// Де яке фото показується на сайті
export const photos = {
  hero: hallPortrait,      // перший екран
  heroThumb: youthFriends, // маленьке фото праворуч угорі (якщо слайдів немає)
  about: hallEmpty,         // блок «Хто ми»
  prayer: pastorEaster2,    // біля молитовної форми
  footer: hallSpeaker,      // футер, велике
  footerSmall: worshipStanding,  // футер, мале
};

export const church = {
  name: 'Світанкова Зоря',
  full: 'Церква християн віри євангельської',
  union: 'УЦХВЄ',
  city: 'Рівне',
  address: 'вул. Євгена Плужника, 3',
  postal: '33017',
  mapUrl: 'https://www.google.com/maps/search/?api=1&query=%D0%B2%D1%83%D0%BB.+%D0%84%D0%B2%D0%B3%D0%B5%D0%BD%D0%B0+%D0%9F%D0%BB%D1%83%D0%B6%D0%BD%D0%B8%D0%BA%D0%B0%2C+3%2C+%D0%A0%D1%96%D0%B2%D0%BD%D0%B5',
  // ⚠ телефон взято з довідника 2pos.in.ua — перевірте перед публікацією
  phone: '+380 68 046 2971',
  email: 'svitankovazorya@gmail.com',
  // Недільні богослужіння: від них рахується таймер і стан «Наживо»
  services: [
    { weekday: 0, hour: 10, minute: 0, durationMin: 120 },
    { weekday: 0, hour: 18, minute: 0, durationMin: 120 },
  ],
  youtube: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg',
  facebook: 'https://www.facebook.com/profile.php?id=2016910998588915',
  instagramYouth: 'https://www.instagram.com/svitankova_youth/',
  iban: 'UA00 0000 0000 0000 0000 0000 000',
};

export const nav = [
  { id: 'top', label: 'Головна' },
  { id: 'stream', label: 'Трансляції' },
  { id: 'schedule', label: 'Розклад' },
  { id: 'first-visit', label: 'Вперше у нас' },
  { id: 'pastor', label: 'Пастор' },
  { id: 'sunday-school', label: 'Недільна школа' },
  { id: 'holidays', label: 'Свята' },
  { id: 'prayer', label: 'Молитовні потреби' },
  { id: 'donate', label: 'Пожертви' },
  { id: 'contacts', label: 'Контакти' },
];

export const hero = {
  image: hallSermon,
  lead: 'Приходьте такими, якими ви є. Тут прославляють Бога, відкривають Його Слово і моляться одне за одного — як одна родина.',
};

// Замініть на реальні записи з YouTube-каналу (url — посилання на відео)
export const stream = { image: pastorWhite };

export const recordings = [
  { date: '20 вересня 2026', title: 'Недільне ранкове богослужіння', image: hallSpeaker, url: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg' },
  { date: '13 вересня 2026', title: 'Недільне ранкове богослужіння', image: pastorJacket, url: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg' },
  { date: '6 вересня 2026', title: 'Недільне вечірнє богослужіння', image: worshipStanding, url: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg' },
  { date: '30 серпня 2026', title: 'Недільне ранкове богослужіння', image: hallEmpty, url: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg' },
  { date: '23 серпня 2026', title: 'Недільне вечірнє богослужіння', image: pastorEaster2, url: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg' },
];

export const schedule = [
  { day: 'Неділя', time: '10:00', title: 'Ранкове богослужіння', text: 'Загальноцерковне служіння: прославлення, проповідь Слова Божого, молитва. Паралельно — недільна школа.' },
  { day: 'Неділя', time: '18:00', title: 'Вечірнє богослужіння', text: 'Загальноцерковне служіння для всіх, кому зручніше ввечері.' },
  { day: 'Середа', time: '18:30', title: 'Молитовне служіння', text: 'Загальноцерковна молитва за церкву, місто, Україну та ваші потреби.' },
];

export const firstVisit = {
  steps: [
    { title: 'Приходьте в неділю', text: 'На 10:00 або 18:00. Біля входу вас зустрінуть і підкажуть, де сісти.' },
    { title: 'Богослужіння', text: 'Близько двох годин: пісні прославлення, проповідь і спільна молитва. Одяг — звичайний.' },
    { title: 'Розмова зі служителями', text: 'Після служіння підійдіть до пастора чи служителів: поставте питання з Біблії, попросіть молитви чи допомоги. Вас вислухають без поспіху.' },
  ],
  faq: [
    { q: 'Чи потрібно якось готуватися до першого візиту?', a: 'Ні. Просто приходьте. Якщо маєте Біблію — візьміть, якщо ні — дамо на місці.' },
    { q: 'Чи можна прийти, якщо я не член церкви?', a: 'Звісно. Більшість людей колись прийшли вперше саме так. Двері відкриті для всіх.' },
    { q: 'Як стати членом церкви?', a: 'Поговоріть із пастором після будь-якого служіння — він розповість про наступні кроки: навчання, водне хрещення і членство.' },
  ],
};

export const sundaySchool = {
  image: kidsCrafts,
  points: ['Біблійні історії та уроки', 'Пісні та молитва', 'Творчість і свята', 'Дружба та підтримка'],
};

export const events = [
  { day: '04', month: 'жовтня', title: 'Свято Жнив', meta: 'Неділя, 10:00 · Дім молитви', tag: 'Для всіх', image: harvestImg },
  { day: '17', month: 'жовтня', title: 'Молодіжна конференція «Світло»', meta: 'Субота, 16:00 · Дім молитви', tag: 'Молодь', image: youthImg },
  { day: '25', month: 'жовтня', title: 'Водне хрещення', meta: 'Неділя, 12:00 · Місце уточнюється', tag: 'Хрещення', image: baptismImg },
];

export const pastor = {
  name: 'Володимир Прит',
  role: 'Пастор церкви',
  phone: '+380 68 046 2971',   // контакти для розмови з пастором (за замовчуванням — церковні)
  email: 'svitankovazorya@gmail.com',
  talk: 'Після будь-якого богослужіння або за попереднім записом',
  // Цитату пастора впишіть його власними словами; поки що — запрошення від церкви
  quote: null,
  bio: 'Пастор церкви «Світанкова Зоря». Пасторська розмова, молитва чи порада — після будь-якого богослужіння або за попереднім записом.',
  image: pastorJacket,
};

// Диякони церкви
export const deacons = Array.from({ length: 8 }, () => ({ name: 'Брат Ім’я Прізвище', role: 'Диякон', image: null }));

// Дати свят. Рухомі свята (Вербна неділя, Пасха, Вознесіння, Трійця,
// День Братерства) щороку інші — перевіряйте з календарем УЦХВЄ.
export const holidays = {
  year: 2026,
  items: [
    { date: '2026-01-06', name: 'Хрещення Ісуса Христа' },
    { date: '2026-02-02', name: 'Стрітення Господнє' },
    { date: '2026-03-25', name: 'Благовіщення' },
    { date: '2026-04-05', name: 'В’їзд Господній в Єрусалим' },
    { date: '2026-04-12', name: 'Пасха' },
    { date: '2026-05-21', name: 'Вознесіння' },
    { date: '2026-05-31', name: 'День Святої Трійці' },
    { date: '2026-06-07', name: 'День Братерства УЦХВЄ' },
    { date: '2026-08-06', name: 'Преображення' },
    { date: '2026-12-25', name: 'Різдво Христове' },
  ],
};

export const donate = {
  amounts: [100, 200, 500, 1000],
  purposes: ['Загальні потреби церкви', 'Недільна школа і табори', 'Допомога нужденним', 'Місія та євангелізація'],
  // Посилання на платіжну сторінку (LiqPay / WayForPay / monobank)
  paymentUrl: '#',
};

export const socials = [
  { short: 'YT', name: 'YouTube', text: 'Трансляції і записи богослужінь', url: 'https://www.youtube.com/channel/UCFhEhiIQp2THnSjOVhTYRUg', handle: 'Світанкова Зоря' },
  { short: 'FB', name: 'Facebook', text: 'Новини та анонси церкви', url: 'https://www.facebook.com/profile.php?id=2016910998588915', handle: 'Світанкова ЗОРЯ' },
  { short: 'IG', name: 'Instagram', text: 'Молодь церкви', url: 'https://www.instagram.com/svitankova_youth/', handle: '@svitankova_youth' },
];

// Стрічка «Instagram» у блоці соцмереж. Замініть на справжні пости молоді.
export const instagram = [youthFriends, worshipStanding, hallSermon, pastorEaster2, hallSpeaker, youthReal];

// ─────────────────────────────────────────────────────────────
//  Тексти блоків. Усе це можна змінювати в адмін-панелі (admin.html).
//  {union} у тексті замінюється на назву союзу.
// ─────────────────────────────────────────────────────────────
export const texts = {
  heroTitle: 'Церква, де віра, надія і любов оживають щодня',
  aboutTitle: 'Хто ми',
  aboutText: 'Ми — церква християн віри євангельської в Рівному, що входить в {union}. Тут прославляють Бога, відкривають Його Слово і моляться одне за одного — як одна родина. Приходьте такими, якими ви є.',
  scheduleTitle: 'Щотижня в церкві',
  scheduleText: 'Двері відкриті для всіх. Приходьте на будь-яке служіння — вас щиро чекають.',
  streamTitle: 'Прямий ефір щонеділі',
  streamText: 'Богослужіння транслюємо на YouTube щонеділі о 10:00 і 18:00. Дивіться наживо або пізніше в записі.',
  firstVisitTitle: 'Вперше у нас?',
  schoolTitle: 'Недільна школа',
  schoolText: 'Поки дорослі на богослужінні, діти в безпечному й радісному місці вивчають Біблію, співають, моляться і знаходять друзів.',
  schoolWhen: 'Щонеділі',
  schoolTime: '10:00',
  schoolButton: 'Записати дитину',
  schoolVerse: '«Пустіть дітей, щоб до Мене приходили»',
  schoolVerseRef: 'Марка 10:14',
  holidaysTitle: 'Свята церкви',
  prayerTitle: 'Ми помолимося за вас',
  prayerText: 'Напишіть, за що помолитися. Щосереди о 18:30 ми згадуємо кожне прохання. Якщо побажаєте, його прочитає лише пастор.',
  prayerInPerson: 'Записка в скриньку біля входу або розмова з пастором',
  donateTitle: 'Підтримати служіння',
  donateVerse: '«Кожен як серце йому призволяє, не в смутку й не з примусу, бо Бог любить того, хто з охотою дає!»',
  donateVerseRef: '2 Коринтян 9:7',
  socialTitle: 'Ми в соцмережах',
  newsTitle: 'Новини церкви',
  newsText: 'Анонси подій і трансляцій — раз на тиждень на вашу пошту. Дізнавайтесь першими про свята, конференції та служіння.',
};

// Короткі факти під фото в блоці «Хто ми»
export const facts = [
  { label: 'Неділя', value: '10:00 і 18:00' },
  { label: 'Середа', value: '18:30 · молитва' },
  { label: 'Адреса', value: 'вул. Плужника, 3' },
  { label: 'Телефон', value: '+380 68 046 2971' },
];

// Які блоки показувати на сайті (вимикаються в адмін-панелі)
export const sections = {
  about: true, schedule: true, stream: true, firstVisit: true, sundaySchool: true,
  holidays: true, prayer: true, donate: true, social: true, news: true, pastor: true,
};
