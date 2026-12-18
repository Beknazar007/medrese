# Видео: Заметки об ученике и его профиль
feature: teacher-notes · role: teacher · version: 1.4.0 · device: mobile
Длительность: ~60 с

## Шаги
```yaml
- id: 1
  action: login
  value: teacher
  pause: 1.0
  say: intro
- id: 2
  action: click
  target: role=link[name="@rd.today.open_lesson"]
  pause: 1.0
  say: open
- id: 3
  action: longpress
  target: role=button[name="Касымов Байэл"]
  pause: 1.2
  say: longpress
- id: 4
  action: fill
  target: role=dialog >> label=@rd.sheet.note
  value: {ky: "Үй тапшырмасын жакшы аткарды.", ru: "Хорошо выполнил домашнее задание."}
  pause: 1.0
  say: write
- id: 5
  action: highlight
  target: role=dialog >> role=button[name="@rd.sheet.note_private"]
  pause: 1.0
  say: private
- id: 6
  action: click
  target: role=dialog >> role=button[name="@rd.sheet.note_shared"]
  pause: 1.2
  say: shared
- id: 7
  action: click
  target: role=dialog >> role=button[name="@rd.sheet.profile"]
  pause: 1.5
  say: profile
- id: 8
  action: highlight
  target: role=dialog >> role=heading[name="@students.history_title"]
  pause: 1.5
  say: history
- id: 9
  action: highlight
  target: role=dialog >> role=heading[name="@students.notes_title"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо окуучу тууралуу эскертүү жазууну көрсөтөбүз. | Покажем, как написать заметку об ученике. |
| open | Сабакты ачыңыз. | Откройте урок. |
| longpress | Окуучунун атын басып, кармап туруңуз. | Нажмите на ученика и подержите. |
| write | «Эскертүү» талаасына жазыңыз. Ал өзү сакталат. | Напишите в поле «Заметка». Она сохранится сама. |
| private | «Жеке» эскертүүнү сиз гана көрөсүз. | «Личную» заметку видите только вы. |
| shared | «Жалпы» эскертүүнү кафедра башчысы менен ректор да көрөт. | «Общую» заметку видят также заведующий кафедрой и ректор. |
| profile | «Профиль» баскычы окуучунун баракчасын ачат. | Кнопка «Профиль» открывает карточку ученика. |
| history | Бул жерде ар бир сабак боюнча катышуусу жана баалары. | Здесь посещаемость и оценки по каждому предмету. |
| outro | Ал эми төмөндө — мугалимдердин жалпы эскертүүлөрү. | А ниже — общие заметки учителей. |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат», группа «Кары 1», ученик «Касымов Байэл»), реальных имён нет.

Проверка носителем языка: требуется
