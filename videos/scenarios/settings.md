# Видео: Язык и ночной режим
feature: settings · role: teacher · version: 1.4.0 · device: mobile
Длительность: ~35 с

## Шаги
```yaml
- id: 1
  action: login
  value: teacher
  pause: 1.0
  say: intro
- id: 2
  action: click
  target: role=navigation >> role=link[name="@rd.nav.me"]
  pause: 1.0
  say: me
- id: 3
  action: highlight
  target: role=group[name="@rd.me.language"]
  pause: 1.5
  say: lang
- id: 4
  action: click
  target: role=switch[name="@rd.me.night"]
  pause: 1.5
  say: night
- id: 5
  action: click
  target: role=navigation >> role=link[name="@rd.nav.today"]
  pause: 1.5
  say: dark_today
- id: 6
  action: click
  target: role=navigation >> role=link[name="@rd.nav.me"]
  pause: 0.6
- id: 7
  action: click
  target: role=switch[name="@rd.me.night"]
  pause: 1.5
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо тилди жана түнкү режимди кантип алмаштырууну көрсөтөбүз. | Покажем, как сменить язык и включить ночной режим. |
| me | Төмөнкү менюдан «Мен» бөлүмүн ачыңыз. | В нижнем меню откройте «Профиль». |
| lang | Бул жерден тилди тандайсыз: кыргызча, орусча же англисче. | Здесь выбирается язык: кыргызский, русский или английский. |
| night | «Түнкү режим» караңгы түстү күйгүзөт — кечинде көзгө жеңил. | «Ночной режим» включает тёмные цвета — вечером легче для глаз. |
| dark_today | Бардык беттер караңгы болуп калат. | Все страницы становятся тёмными. |
| outro | Кайра бассаңыз, жарык түскө кайтат. | Нажмите ещё раз — вернутся светлые цвета. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат»), реальных имён нет.

Проверка носителем языка: требуется
