# Видео: Урок хифза — оценки и страницы
feature: hifz-lesson · role: hafiz · version: 1.4.0 · device: mobile
Длительность: ~80 с

## Шаги
```yaml
- id: 1
  action: login
  value: hafiz
  pause: 1.0
  say: intro
- id: 2
  action: click
  target: role=link[name="@rd.hifz.open_lesson"]
  pause: 1.0
  say: open
- id: 3
  action: highlight
  target: role=main >> text=/^\d+ \/ \d+$/
  pause: 1.0
  say: one_by_one
- id: 4
  action: highlight
  target: role=button[name="@rd.tile.present"]
  pause: 1.0
  say: attendance
- id: 5
  action: fill
  target: label=@rd.hifz.juz
  value: "5"
  pause: 0.6
  say: memorize
- id: 6
  action: fill
  target: label=@rd.hifz.page_from
  value: "81"
  pause: 0.4
- id: 7
  action: fill
  target: label=@rd.hifz.page_to
  value: "81"
  pause: 0.4
- id: 8
  action: click
  target: role=button[name="@rd.hifz.more"]
  pause: 1.0
  say: plus
- id: 9
  action: click
  target: role=button[name="90"]
  pause: 1.0
  say: grade
- id: 10
  action: fill
  target: label=@rd.hifz.juz >> nth=1
  value: "4"
  pause: 0.6
  say: repeat
- id: 11
  action: click
  target: role=button[name="100"] >> nth=1
  pause: 1.0
- id: 12
  action: highlight
  target: role=button[name="@rd.hifz.note"]
  pause: 1.0
  say: note
- id: 13
  action: click
  target: role=button[name="@rd.hifz.next"]
  pause: 1.0
  say: next
- id: 14
  action: click
  target: role=button[name="@rd.tile.absent"]
  pause: 1.2
  say: absent
- id: 15
  action: click
  target: role=button[name="@rd.hifz.next"]
  pause: 0.8
- id: 16
  action: click
  target: role=button[name="@rd.hifz.to_summary"]
  pause: 1.5
  say: summary
- id: 17
  action: click
  target: role=button[name="@rd.lesson.finish"]
  pause: 1.0
  say: finish
- id: 18
  action: click
  target: role=dialog >> role=button[name="@rd.lesson.finish"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо хифз сабагында баа жана беттерди кантип жазууну көрсөтөбүз. | Покажем, как на уроке хифза ставить оценки и записывать страницы. |
| open | «Бүгүн» бетинде «Хифз сабагын ачуу» баскычын басыңыз. | На странице «Сегодня» нажмите «Открыть урок хифза». |
| one_by_one | Окуучулар бирден чыгат. Жогоруда — канчанчы окуучу экени. | Ученики идут по одному. Вверху — номер ученика. |
| attendance | Адегенде катышуусу: келди, келген жок, кечикти же себеби бар. | Сначала посещаемость: был, нет, опоздал или уважительная причина. |
| memorize | «Жаттоо» бөлүгүнө жузду жана беттерди жазыңыз. | В блоке «Заучивание» укажите джуз и страницы. |
| plus | Плюс жана минус баскычтары беттерди бирден кошот же азайтат. | Кнопки плюс и минус добавляют или убирают по одной странице. |
| grade | Бааны баскыч менен коюңуз. Башка баа болсо, «Башка» талаасына жазыңыз. | Оценку ставьте кнопкой. Другую оценку впишите в поле «Другая». |
| repeat | «Кайталоо» бөлүгү да ушундай толтурулат. | Блок «Повторение» заполняется так же. |
| note | Керек болсо, эскертүү жазсаңыз болот. Баары өзү сакталат. | При необходимости можно написать заметку. Всё сохраняется само. |
| next | «Кийинки» баскычы кийинки окуучуга өткөрөт. | Кнопка «Следующий» переходит к следующему ученику. |
| absent | Окуучу келбесе, «Келген жок» дегенди басыңыз. | Если ученика нет, нажмите «Нет». |
| summary | Акыркы окуучудан кийин «Жыйынтык» ачылат: ким белгиленди, ким белгиленген жок. | После последнего ученика откроется «Итог»: кто отмечен, а кто нет. |
| finish | Баары даяр болсо, «Сабакты аяктоо» баскычын басыңыз. | Когда всё готово, нажмите «Завершить урок». |
| outro | Ырастаңыз. Сабак аяктады! | Подтвердите. Урок завершён! |

Данные: стенд `e2e/fixtures/seed.py` (учитель хафиз-группы «Ислам», группа «Хафиз 1»), реальных имён нет. Озвучка называет только разделы интерфейса (жаттоо, кайталоо, жуз) без толкования — проверка устазом не требуется.

Проверка носителем языка: требуется
