# Видео: Как поставить оценки на экзамене
feature: teacher-grades · role: teacher · version: 1.4.0 · device: mobile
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
  action: highlight
  target: text=@rd.lesson.exam_hint
  pause: 1.0
  say: only_exam
- id: 4
  action: click
  target: role=switch
  pause: 1.2
  say: exam_on
- id: 5
  action: longpress
  target: role=button[name="Касымов Байэл"]
  pause: 1.2
  say: longpress
- id: 6
  action: click
  target: role=dialog >> role=button[name="90"]
  pause: 1.2
  say: quick
- id: 7
  action: click
  target: role=dialog >> role=button[name="@rd.sheet.done"]
  pause: 0.8
  say: done
- id: 8
  action: longpress
  target: role=button[name="Нурланов Ислам"]
  pause: 0.8
- id: 9
  action: fill
  target: role=dialog >> label=@rd.sheet.other
  value: "75"
  pause: 1.2
  say: other
- id: 10
  action: click
  target: role=dialog >> role=button[name="@rd.sheet.done"]
  pause: 1.0
- id: 11
  action: highlight
  target: text=@rd.lesson.saved
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо сынакта баа коюуну көрсөтөбүз. | Покажем, как поставить оценки на экзамене. |
| open | Бүгүнкү сабакты ачыңыз. | Откройте сегодняшний урок. |
| only_exam | 0дөн 100гө чейинки баа сынакта гана коюлат. | Оценки от 0 до 100 ставятся только на экзамене. |
| exam_on | Сынак болсо, «Бул — сынак» которгучун күйгүзүңүз. | Если это экзамен, включите переключатель «Это экзамен». |
| longpress | Окуучунун атын басып, кармап туруңуз — анын терезеси ачылат. | Нажмите на ученика и подержите — откроется его окно. |
| quick | Баа баскычтары бар: 100, 90, 80, 70. Бирин басыңыз. | Есть кнопки с оценками: 100, 90, 80, 70. Нажмите нужную. |
| done | «Даяр» баскычы терезени жабат. | Кнопка «Готово» закрывает окно. |
| other | Башка баа керек болсо, аны «Башка» талаасына жазыңыз. | Если нужна другая оценка, впишите её в поле «Другая». |
| outro | Баалар өзү сакталат. Даяр! | Оценки сохраняются сами. Готово! |

Данные: стенд `e2e/fixtures/seed.py` (учитель «Мамытов Азамат», урок «Фикх», группа «Кары 1»), реальных имён нет.

Проверка носителем языка: требуется
