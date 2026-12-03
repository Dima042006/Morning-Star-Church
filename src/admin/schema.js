// Опис форм адмін-панелі: які поля є в кожному розділі.
// path — шлях у content (як у src/data.js), type — вид поля.
const DAYS = [['0', 'Неділя'], ['1', 'Понеділок'], ['2', 'Вівторок'], ['3', 'Середа'], ['4', 'Четвер'], ['5', 'Пʼятниця'], ['6', 'Субота']];

export const GROUPS = [
  { id: 'sections', title: 'Блоки сайту', hint: 'Вимкніть блок — і він зникне з сайту та з меню. Нічого не видаляється: увімкніть знову будь-коли.', fields: [
    { path: 'sections.about', label: 'Хто ми', type: 'toggle' },
    { path: 'sections.schedule', label: 'Розклад', type: 'toggle' },
    { path: 'sections.stream', label: 'Трансляції', type: 'toggle' },
    { path: 'sections.firstVisit', label: 'Вперше у нас', type: 'toggle' },
    { path: 'sections.pastor', label: 'Пастор', type: 'toggle' },
    { path: 'sections.sundaySchool', label: 'Недільна школа', type: 'toggle' },
    { path: 'sections.holidays', label: 'Свята', type: 'toggle' },
    { path: 'sections.prayer', label: 'Молитовні потреби', type: 'toggle' },
    { path: 'sections.donate', label: 'Пожертви', type: 'toggle' },
    { path: 'sections.social', label: 'Соцмережі', type: 'toggle' },
    { path: 'sections.news', label: 'Підписка на новини (у футері)', type: 'toggle' },
  ] },
  { id: 'church', title: 'Церква і контакти', fields: [
    { path: 'church.name', label: 'Назва', type: 'text' },
    { path: 'church.full', label: 'Повна назва', type: 'text' },
    { path: 'church.union', label: 'Союз', type: 'text' },
    { path: 'church.city', label: 'Місто', type: 'text' },
    { path: 'church.address', label: 'Адреса', type: 'text' },
    { path: 'church.postal', label: 'Індекс', type: 'text' },
    { path: 'church.mapUrl', label: 'Посилання на карту', type: 'url' },
    { path: 'church.phone', label: 'Телефон', type: 'text' },
    { path: 'church.email', label: 'Email', type: 'text' },
    { path: 'church.youtube', label: 'YouTube', type: 'url' },
    { path: 'church.facebook', label: 'Facebook', type: 'url' },
    { path: 'church.instagramYouth', label: 'Instagram молоді', type: 'url' },
    { path: 'church.services', label: 'Недільні богослужіння (для відліку і «Наживо»)', type: 'list', add: { weekday: 0, hour: 10, minute: 0, durationMin: 120 }, item: [
      { key: 'weekday', label: 'День', type: 'select', options: DAYS, number: true },
      { key: 'hour', label: 'Година', type: 'number' },
      { key: 'minute', label: 'Хвилина', type: 'number' },
      { key: 'durationMin', label: 'Триває, хв', type: 'number' },
    ] },
  ] },
  { id: 'hero', title: 'Перший екран', fields: [
    { path: 'texts.heroTitle', label: 'Великий заголовок', type: 'textarea' },
    { path: 'hero.image', label: 'Велике фото', type: 'image' },
    { path: 'photos.heroThumb', label: 'Маленьке фото праворуч', type: 'image' },
  ] },
  { id: 'about', title: 'Хто ми', fields: [
    { path: 'texts.aboutTitle', label: 'Заголовок', type: 'text' },
    { path: 'texts.aboutText', label: 'Текст ({union} — назва союзу)', type: 'textarea' },
    { path: 'photos.about', label: 'Широке фото', type: 'image' },
    { path: 'facts', label: 'Факти під фото', type: 'list', add: { label: '', value: '' }, item: [
      { key: 'label', label: 'Підпис', type: 'text' }, { key: 'value', label: 'Значення', type: 'text' }] },
  ] },
  { id: 'schedule', title: 'Розклад', fields: [
    { path: 'texts.scheduleTitle', label: 'Заголовок', type: 'text' },
    { path: 'texts.scheduleText', label: 'Текст', type: 'textarea' },
    { path: 'schedule', label: 'Служіння', type: 'list', add: { day: '', time: '', title: '', text: '' }, item: [
      { key: 'day', label: 'День', type: 'text' }, { key: 'time', label: 'Час', type: 'text' },
      { key: 'title', label: 'Назва', type: 'text' }, { key: 'text', label: 'Опис', type: 'textarea' }] },
  ] },
  { id: 'stream', title: 'Трансляції', fields: [
    { path: 'texts.streamTitle', label: 'Заголовок', type: 'text' },
    { path: 'texts.streamText', label: 'Текст', type: 'textarea' },
    { path: 'stream.image', label: 'Фото плеєра', type: 'image' },
    { path: 'recordings', label: 'Попередні записи', type: 'list', add: { date: '', title: '', url: '', image: null }, item: [
      { key: 'date', label: 'Дата', type: 'text' }, { key: 'title', label: 'Назва', type: 'text' },
      { key: 'url', label: 'Посилання на відео', type: 'url' }, { key: 'image', label: 'Обкладинка', type: 'image' }] },
  ] },
  { id: 'firstVisit', title: 'Вперше у нас', fields: [
    { path: 'texts.firstVisitTitle', label: 'Заголовок', type: 'text' },
    { path: 'firstVisit.steps', label: 'Кроки', type: 'list', add: { title: '', text: '' }, item: [
      { key: 'title', label: 'Назва', type: 'text' }, { key: 'text', label: 'Текст', type: 'textarea' }] },
    { path: 'firstVisit.faq', label: 'Питання й відповіді', type: 'list', add: { q: '', a: '' }, item: [
      { key: 'q', label: 'Питання', type: 'text' }, { key: 'a', label: 'Відповідь', type: 'textarea' }] },
  ] },
  { id: 'pastor', title: 'Пастор', fields: [
    { path: 'pastor.name', label: 'Імʼя', type: 'text' },
    { path: 'pastor.role', label: 'Служіння', type: 'text' },
    { path: 'pastor.bio', label: 'Коротко про пастора', type: 'textarea' },
    { path: 'pastor.phone', label: 'Телефон', type: 'text' },
    { path: 'pastor.email', label: 'Email', type: 'text' },
    { path: 'pastor.talk', label: 'Особиста розмова', type: 'text' },
    { path: 'pastor.image', label: 'Фото', type: 'image' },
  ] },
  { id: 'school', title: 'Недільна школа', fields: [
    { path: 'texts.schoolTitle', label: 'Заголовок', type: 'text' },
    { path: 'texts.schoolText', label: 'Текст', type: 'textarea' },
    { path: 'sundaySchool.points', label: 'Пункти', type: 'strings' },
    { path: 'texts.schoolWhen', label: 'Підпис часу', type: 'text' },
    { path: 'texts.schoolTime', label: 'Час', type: 'text' },
    { path: 'texts.schoolButton', label: 'Кнопка', type: 'text' },
    { path: 'texts.schoolVerse', label: 'Вірш', type: 'textarea' },
    { path: 'texts.schoolVerseRef', label: 'Посилання на вірш', type: 'text' },
    { path: 'sundaySchool.image', label: 'Фото', type: 'image' },
  ] },
  { id: 'holidays', title: 'Свята', fields: [
    { path: 'texts.holidaysTitle', label: 'Заголовок (рік додається сам)', type: 'text' },
    { path: 'holidays.year', label: 'Рік', type: 'number' },
    { path: 'holidays.items', label: 'Свята', type: 'list', add: { date: '', name: '' }, item: [
      { key: 'date', label: 'Дата', type: 'date' }, { key: 'name', label: 'Назва', type: 'text' }] },
  ] },
  { id: 'prayer', title: 'Молитовні потреби', fields: [
    { path: 'texts.prayerTitle', label: 'Заголовок', type: 'text' },
    { path: 'texts.prayerText', label: 'Текст', type: 'textarea' },
    { path: 'texts.prayerInPerson', label: '«Особисто»', type: 'text' },
    { path: 'photos.prayer', label: 'Фото', type: 'image' },
  ] },
  { id: 'donate', title: 'Пожертви', fields: [
    { path: 'texts.donateTitle', label: 'Заголовок', type: 'text' },
    { path: 'texts.donateVerse', label: 'Вірш', type: 'textarea' },
    { path: 'texts.donateVerseRef', label: 'Посилання на вірш', type: 'text' },
    { path: 'church.iban', label: 'IBAN', type: 'text' },
    { path: 'donate.paymentUrl', label: 'Посилання на оплату (monobank, LiqPay…)', type: 'url' },
    { path: 'donate.amounts', label: 'Суми, ₴', type: 'numbers' },
    { path: 'donate.purposes', label: 'Призначення', type: 'strings' },
  ] },
  { id: 'social', title: 'Соцмережі', fields: [
    { path: 'texts.socialTitle', label: 'Заголовок', type: 'text' },
    { path: 'socials', label: 'Мережі (назва: YouTube, Instagram або Facebook)', type: 'list', add: { short: '', name: 'Instagram', text: '', url: '', handle: '' }, item: [
      { key: 'name', label: 'Мережа', type: 'select', options: [['YouTube', 'YouTube'], ['Instagram', 'Instagram'], ['Facebook', 'Facebook']] },
      { key: 'text', label: 'Опис', type: 'text' }, { key: 'url', label: 'Посилання', type: 'url' }, { key: 'handle', label: 'Нікнейм', type: 'text' }] },
    { path: 'instagram', label: 'Фото в біжучій стрічці', type: 'images' },
  ] },
  { id: 'footer', title: 'Футер', fields: [
    { path: 'texts.newsTitle', label: 'Заголовок підписки', type: 'text' },
    { path: 'texts.newsText', label: 'Текст підписки', type: 'textarea' },
    { path: 'photos.footer', label: 'Велике фото', type: 'image' },
    { path: 'photos.footerSmall', label: 'Мале фото', type: 'image' },
  ] },
];
