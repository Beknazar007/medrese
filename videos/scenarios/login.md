# Видео: Как войти в приложение
feature: login · role: teacher · version: 1.4.0 · device: mobile
Длительность: ~40 с

## Шаги
```yaml
- id: 1
  action: goto
  target: /login
  pause: 1.5
  say: s1
- id: 2
  action: highlight
  target: role=group >> role=button[name="Кыргызча"]
  pause: 1.0
  say: lang
- id: 3
  action: fill
  target: label=@login.username
  value: teacher
  pause: 1.0
  say: s2
- id: 4
  action: fill
  target: label=@login.password
  value: password
  pause: 1.0
  say: s3
- id: 5
  action: click
  target: role=button[name="@rd.login.show_password"]
  pause: 1.2
  say: show
- id: 6
  action: highlight
  target: text=@rd.login.forgot
  pause: 1.0
  say: forgot
- id: 7
  action: click
  target: role=button[name="@login.submit"]
  pause: 1.0
  say: s4
- id: 8
  action: wait
  target: /today
  pause: 1.5
  say: s5
- id: 9
  action: highlight
  target: role=listitem
  pause: 2.0
  say: s6
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| s1 | Салам! Бул видеодо тиркемеге кантип кирүүнү көрсөтөбүз. | Здравствуйте! В этом видео покажем, как войти в приложение. |
| lang | Жогоруда тилди тандасаңыз болот: кыргызча, орусча же англисче. | Вверху можно выбрать язык: кыргызский, русский или английский. |
| s2 | Биринчи талаага колдонуучунун атын жазыңыз. Аны сизге ректор же кафедра башчысы берет. | В первое поле введите имя пользователя. Его выдаёт ректор или заведующий кафедрой. |
| s3 | Экинчи талаага сырсөздү жазыңыз. | Во второе поле введите пароль. |
| show | Көз баскычы сырсөздү көрсөтөт — туура жазылганын текшериңиз. | Кнопка с глазом показывает пароль — проверьте, что он введён верно. |
| forgot | Сырсөздү унутсаңыз, ректорго же кафедра башчысына кайрылыңыз. | Если забыли пароль, обратитесь к ректору или заведующему кафедрой. |
| s4 | «Кирүү» баскычын басыңыз. | Нажмите кнопку «Войти». |
| s5 | Даяр! «Бүгүн» бети ачылды. | Готово! Открылась страница «Сегодня». |
| s6 | Бүгүнкү сабактарыңыз ушул жерде көрүнөт. | Здесь видны ваши уроки на сегодня. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат», группа «Кары 1»), реальных имён нет.

Проверка носителем языка: требуется
