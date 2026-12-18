# Видео: Как посмотреть своё расписание
feature: teacher-schedule · role: teacher · version: 1.4.0 · device: mobile
Длительность: ~40 с

## Шаги
```yaml
- id: 1
  action: login
  value: teacher
  pause: 1.0
  say: intro
- id: 2
  action: click
  target: role=navigation >> role=link[name="@rd.nav.schedule"]
  pause: 1.0
  say: open
- id: 3
  action: highlight
  target: role=tablist
  pause: 1.2
  say: days
- id: 4
  action: highlight
  target: role=main >> role=button[name="Фикх"]
  pause: 1.2
  say: lesson
- id: 5
  action: click
  target: role=button[name="@rd.sch.next_week"]
  pause: 1.2
  say: weeks
- id: 6
  action: click
  target: role=button[name="@rd.sch.prev_week"]
  pause: 0.8
- id: 7
  action: click
  target: role=main >> role=button[name="Фикх"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо өзүңүздүн сабак жадыбалыңызды кантип көрүүнү көрсөтөбүз. | Покажем, как посмотреть своё расписание. |
| open | Төмөнкү менюдан «Жадыбал» бөлүмүн ачыңыз. | В нижнем меню откройте «Расписание». |
| days | Жогоруда аптанын күндөрү. Бүгүнкү күн өзү тандалат. | Вверху дни недели. Сегодняшний день выбран сам. |
| lesson | Ар бир сабакта убактысы, предмет, топ, кабинет жана пара жазылган. | У каждого урока — время, предмет, группа, кабинет и номер пары. |
| weeks | Жебелер менен кийинки же мурунку аптага өтөсүз. | Стрелками можно перейти на следующую или прошлую неделю. |
| outro | Бүгүнкү сабакты бассаңыз, сабак ачылат. | Нажмите на сегодняшний урок — он откроется. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат», урок «Фикх», группа «Кары 1»), реальных имён нет.

Проверка носителем языка: требуется
