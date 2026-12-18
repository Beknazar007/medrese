# Видео: Как отметить посещаемость на уроке
feature: teacher-attendance · role: teacher · version: 1.4.0 · device: mobile
Длительность: ~75 с

## Шаги
```yaml
- id: 1
  action: login
  value: teacher
  pause: 1.0
  say: intro
- id: 2
  action: highlight
  target: role=listitem
  pause: 1.0
  say: today
- id: 3
  action: click
  target: role=link[name="@rd.today.open_lesson"]
  pause: 1.0
  say: open
- id: 4
  action: highlight
  target: {ky: "text=ачылды", ru: "text=открыт в"}
  pause: 1.0
  say: checkin
- id: 5
  action: highlight
  target: {ky: "text=Келбегенди басыңыз", ru: "text=Нажмите на отсутствующего"}
  pause: 1.0
  say: all_present
- id: 6
  action: click
  target: role=button[name="Жумабеков Адил"]
  pause: 1.0
  say: absent
- id: 7
  action: click
  target: role=button[name="Мамбетов Алихан"]
  pause: 0.4
- id: 8
  action: click
  target: role=button[name="Мамбетов Алихан"]
  pause: 1.0
  say: late
- id: 9
  action: highlight
  target: text=@rd.lesson.saved
  pause: 1.2
  say: autosave
- id: 10
  action: highlight
  target: {ky: "text=келди ·", ru: "text=был ·"}
  pause: 1.0
  say: summary
- id: 11
  action: click
  target: role=button[name="@rd.lesson.finish"]
  pause: 1.0
  say: finish
- id: 12
  action: highlight
  target: role=dialog >> role=heading
  pause: 1.0
  say: check
- id: 13
  action: click
  target: role=dialog >> role=button[name="@rd.lesson.finish"]
  pause: 1.5
  say: finished
- id: 14
  action: highlight
  target: role=button[name="@rd.today.fix_marks"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо сабакта катышууну кантип белгилөөнү көрсөтөбүз. | Покажем, как отметить посещаемость на уроке. |
| today | «Бүгүн» бетинде азыркы сабак алкак менен белгиленген. | На странице «Сегодня» текущий урок выделен рамкой. |
| open | «Сабакты ачуу» баскычын басыңыз. | Нажмите «Открыть урок». |
| checkin | Сабакты ачкан убакыт сиздин келген убактыңыз болуп жазылат. | Время, когда вы открыли урок, записывается как время прихода. |
| all_present | Башында баары «келди» деп турат. Келбеген окуучуну гана басыңыз. | Сначала все отмечены как «был». Нажимайте только на тех, кого нет. |
| absent | Бир жолу бассаңыз — «Келген жок». | Одно нажатие — «Нет». |
| late | Эки жолу — «Кечикти», үч жолу — «Себеби бар». | Два нажатия — «Опоздал», три — «Уважительная причина». |
| autosave | Сактоо баскычы жок: баары өзү сакталат. | Кнопки «Сохранить» нет: всё сохраняется само. |
| summary | Төмөндө канча окуучу келгени, келбегени жана кечиккени көрүнөт. | Внизу видно, сколько учеников было, сколько нет и сколько опоздали. |
| finish | Сабак бүткөндө «Сабакты аяктоо» баскычын басыңыз. | Когда урок закончится, нажмите «Завершить урок». |
| check | Жыйынтыкты дагы бир жолу текшериңиз. | Проверьте итог ещё раз. |
| finished | Ырастаңыз — сабак аяктады. | Подтвердите — урок завершён. |
| outro | Ката кетсе, сабак бүткөнгө чейин белгилерди оңдосо болот. | Если ошиблись, отметки можно исправить до конца урока. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат», урок «Фикх», группа «Кары 1»), реальных имён нет.

Проверка носителем языка: требуется
