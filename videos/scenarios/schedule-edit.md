# Видео: Расписание медресе — посмотреть и изменить
feature: schedule-edit · role: rector · version: 1.4.0 · device: mobile
Длительность: ~80 с

## Шаги
```yaml
- id: 1
  action: login
  value: rector
  pause: 1.0
  say: intro
- id: 2
  action: click
  target: role=navigation >> role=link[name="@rd.nav.more"]
  pause: 0.8
  say: more
- id: 3
  action: click
  target: role=link[name="@rd.more.schedule_all"]
  pause: 1.2
  say: open
- id: 4
  action: highlight
  target: role=main >> role=group >> nth=0
  pause: 1.2
  say: modes
- id: 5
  action: click
  target: role=combobox
  pause: 0.6
  say: group
- id: 6
  action: click
  target: role=option[name="Кары 1"]
  pause: 1.0
- id: 7
  action: highlight
  target: role=tablist
  pause: 1.0
  say: days
- id: 8
  action: click
  target: role=button[name="@rd.sch.add_lesson"]
  pause: 1.0
  say: add
- id: 9
  action: highlight
  target: role=dialog >> label=@rd.sch.assignment
  pause: 1.2
  say: assignment
- id: 10
  action: click
  target: role=dialog >> role=button[name="102"]
  pause: 1.2
  say: room
- id: 11
  action: click
  target: role=dialog >> role=button[name="@rd.sch.add"]
  pause: 1.5
  say: added
- id: 12
  action: click
  target: role=main >> role=button[name="Фикх"] >> nth=1
  pause: 1.2
  say: tap
- id: 13
  action: highlight
  target: role=dialog >> role=button[name="@rd.sch.move"]
  pause: 0.8
  say: actions
- id: 14
  action: highlight
  target: role=dialog >> role=button[name="@rd.sch.change_teacher"]
  pause: 0.8
- id: 15
  action: highlight
  target: role=dialog >> role=button[name="@rd.sch.remove"]
  pause: 1.0
  say: remove
- id: 16
  action: click
  target: role=dialog >> role=button[name="@rd.sch.close"]
  pause: 1.5
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо медресенин сабак жадыбалын кантип көрүү жана өзгөртүүнү көрсөтөбүз. | Покажем, как смотреть и менять расписание медресе. |
| more | «Дагы» бөлүмүн ачыңыз. | Откройте «Ещё». |
| open | «Сабак жадыбалы — бүт медресе» дегенди басыңыз. | Нажмите «Расписание — всё медресе». |
| modes | Жадыбалды топ, мугалим же кабинет боюнча көрсөңүз болот. | Расписание можно смотреть по группе, по учителю или по кабинету. |
| group | Топту тандаңыз. | Выберите группу. |
| days | Күндү жогорудан тандайсыз. Чекит — ал күнү сабак бар дегенди билдирет. | День выбирается вверху. Точка означает, что в этот день есть уроки. |
| add | Бош парада «Сабак кошуу» баскычын басыңыз. | В свободной паре нажмите «Добавить урок». |
| assignment | Дайындоо — бул предмет жана мугалим. Жок болсо, адегенде дайындоо түзүңүз. | Назначение — это предмет и учитель. Если нужного нет, сначала создайте назначение. |
| room | Кабинетти тандаңыз. Бош же бош эмес экени жазылып турат. | Выберите кабинет. Рядом написано, свободен он или занят. |
| added | «Кошуу» баскычын басыңыз. Сабак ар жума кайталанат. | Нажмите «Добавить». Урок будет повторяться каждую неделю. |
| tap | Сабакты бассаңыз, аны өзгөртсөңүз болот. | Нажмите на урок, чтобы изменить его. |
| actions | Башка убакытка жылдырса, мугалимди же кабинетти алмаштырса болот. | Можно перенести на другое время, заменить учителя или сменить кабинет. |
| remove | Керек болбосо, сабакты жадыбалдан алып салса болот. | Если урок не нужен, его можно убрать из расписания. |
| outro | Мугалим бош эмес болсо же топто ошол убакта сабак болсо, тиркеме эскертет. | Если учитель занят или у группы уже есть урок в это время, приложение предупредит. |

Данные: стенд `e2e/fixtures/seed.py` (группа «Кары 1», учитель «Мамытов Азамат»), реальных имён нет.

Проверка носителем языка: требуется
