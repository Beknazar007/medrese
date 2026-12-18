# Видео: «Сегодня» руководства — дела, которые ждут решения
feature: manager-today · role: rector · version: 1.4.0 · device: mobile
Длительность: ~60 с

## Шаги
```yaml
- id: 1
  action: login
  value: rector
  pause: 1.0
  say: intro
- id: 2
  action: highlight
  target: role=link[name="@rd.mtoday.lessons_today"]
  pause: 1.0
  say: tiles
- id: 3
  action: highlight
  target: role=link[name="@rd.mtoday.week_percent"]
  pause: 1.0
  say: week
- id: 4
  action: highlight
  target: role=heading[name="@rd.mtoday.queue"]
  pause: 1.0
  say: queue
- id: 5
  action: click
  target: role=button[name="@rd.mtoday.mark_reason"]
  pause: 1.0
  say: reason
- id: 6
  action: highlight
  target: role=dialog >> role=button[name="@rd.mtoday.reason_forgot"]
  pause: 1.2
  say: reasons
- id: 7
  action: click
  target: role=dialog >> role=button[name="@rd.mtoday.reason_excused"]
  pause: 0.8
  say: pick
- id: 8
  action: fill
  target: role=dialog >> label=@rd.mtoday.reason_note
  value: {ky: "Ооруп калган", ru: "Болел"}
  pause: 0.8
  say: note
- id: 9
  action: click
  target: role=dialog >> role=button[name="@rd.mtoday.mark"]
  pause: 1.5
  say: marked
- id: 10
  action: highlight
  target: role=alert >> role=button[name="@rd.mtoday.undo"]
  pause: 1.0
  say: undo
- id: 11
  action: click
  target: role=link[name="@rd.mtoday.see_lessons"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо ректор менен кафедра башчысынын «Бүгүн» бетин көрсөтөбүз. | Покажем страницу «Сегодня» для ректора и заведующего кафедрой. |
| tiles | Жогоруда — бүгүн канча сабак ачылганы. | Вверху — сколько уроков сегодня уже открыто. |
| week | Жанында — ушул жумада сабактардын канча пайызы өткөрүлгөнү. | Рядом — какой процент уроков проведён на этой неделе. |
| queue | Төмөндө — чечим күтүп турган иштер: ачылбаган сабактар жана кечигүүлөр. | Ниже — дела, которые ждут решения: неоткрытые уроки и опоздания. |
| reason | Сабак ачылбаса, «Себебин белгилөө» баскычын басыңыз. | Если урок не открыт, нажмите «Отметить причину». |
| reasons | Үч себеп бар: сабак өткөрүлдү, бирок мугалим ачканды унутту; себептүү; же сабак жокко чыгарылды. | Есть три причины: урок проведён, но учитель забыл его открыть; уважительная причина; или урок отменён. |
| pick | Туурасын тандаңыз. | Выберите нужную. |
| note | Кааласаңыз, эскертүү жазыңыз. | По желанию добавьте комментарий. |
| marked | «Белгилөө» баскычын басыңыз. Мындай сабак пропуск болуп эсептелбейт. | Нажмите «Отметить». Такой урок не считается пропуском. |
| undo | Жаңылсаңыз, «Кайтаруу» баскычы белгини алып салат. | Если ошиблись, кнопка «Отменить» снимет отметку. |
| outro | Кечиккен мугалимдин сабактарын ушул жерден көрөсүз. | А здесь можно посмотреть уроки опоздавшего учителя. |

Данные: стенд `e2e/fixtures/seed.py` (учителя «Садыков Эрлан», «Мамытов Азамат», «Абдыкадыров Ислам»), реальных имён нет.

Проверка носителем языка: требуется
