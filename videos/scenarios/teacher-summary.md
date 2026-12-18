# Видео: Журнал класса и итоги
feature: teacher-summary · role: teacher · version: 1.4.0 · device: mobile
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
  target: role=link[name="@rd.me.full_journal"]
  pause: 1.2
  say: journal
- id: 4
  action: highlight
  target: label=@journal.select_class
  pause: 1.2
  say: pick
- id: 5
  action: click
  target: role=button[name="@journal.performance_title"]
  pause: 1.5
  say: summary
- id: 6
  action: highlight
  target: role=dialog >> role=row >> nth=1
  pause: 2.0
  say: row
- id: 7
  action: highlight
  target: role=dialog >> role=table
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо класстын толук журналын жана жыйынтыгын көрсөтөбүз. | Покажем полный журнал класса и его итоги. |
| me | «Мен» бөлүмүн ачыңыз. | Откройте «Профиль». |
| journal | «Журнал: бардык сабактар жана жетишүү» дегенди басыңыз. | Нажмите «Журнал: все уроки и успеваемость». |
| pick | Бул жерден каалаган сабакты жана күндү тандасаңыз болот. | Здесь можно выбрать любой урок и день. |
| summary | «Класстын жыйынтыгы» баскычын басыңыз. | Нажмите «Итоги класса». |
| row | Ар бир окуучунун орточо баасы жана канча сабакка келгени. | У каждого ученика — средний балл и сколько уроков он посетил. |
| outro | Катышуусу ар бир абал боюнча өзүнчө саналат. | Посещаемость посчитана отдельно по каждому статусу. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат», группа «Кары 1»), реальных имён нет.

Проверка носителем языка: требуется
