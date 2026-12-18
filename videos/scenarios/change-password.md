# Видео: Как сменить пароль
feature: change-password · role: teacher · version: 1.4.0 · device: mobile
Длительность: ~45 с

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
  action: click
  target: role=button[name="@rd.me.password"]
  pause: 1.0
  say: open
- id: 4
  action: fill
  target: role=dialog >> label=@password.current
  value: password
  pause: 0.8
  say: current
- id: 5
  action: fill
  target: role=dialog >> label=@password.new_password
  value: salam2026
  pause: 0.8
  say: new
- id: 6
  action: fill
  target: role=dialog >> label=@password.confirm
  value: salam2026
  pause: 0.8
  say: repeat
- id: 7
  action: click
  target: role=dialog >> role=button[name="@password.save"]
  pause: 2.5
  say: save
- id: 8
  action: highlight
  target: role=button[name="@rd.me.logout"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо сырсөздү кантип алмаштырууну көрсөтөбүз. | Покажем, как сменить пароль. |
| me | Төмөнкү менюдан «Мен» бөлүмүн ачыңыз. | В нижнем меню откройте «Профиль». |
| open | «Сырсөздү алмаштыруу» баскычын басыңыз. | Нажмите «Сменить пароль». |
| current | Адегенде учурдагы сырсөздү жазыңыз. | Сначала введите текущий пароль. |
| new | Жаңы сырсөздү жазыңыз, кеминде сегиз белги. | Введите новый пароль, не короче восьми символов. |
| repeat | Жаңы сырсөздү дагы бир жолу жазыңыз. | Повторите новый пароль. |
| save | «Сактоо» баскычын басыңыз. Башка түзмөктөрдөгү кирүүлөр жабылат. | Нажмите «Сохранить». Вход на других устройствах закроется. |
| outro | Кийинки жолу жаңы сырсөз менен киресиз. Чыгуу баскычы да ушул жерде. | В следующий раз входите с новым паролем. Кнопка «Выйти» — тоже здесь. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат»), реальных имён нет.

Проверка носителем языка: требуется
