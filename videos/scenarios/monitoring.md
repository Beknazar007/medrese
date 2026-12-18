# Видео: Мониторинг учителей
feature: monitoring · role: rector · version: 1.4.0 · device: mobile
Длительность: ~75 с

## Шаги
```yaml
- id: 1
  action: login
  value: rector
  pause: 1.0
  say: intro
- id: 2
  action: click
  target: role=navigation >> role=link[name="@rd.nav.monitoring"]
  pause: 1.0
  say: open
- id: 3
  action: highlight
  target: role=main >> role=group >> nth=1
  pause: 1.0
  say: periods
- id: 4
  action: click
  target: role=button[name="@rd.mon.custom"]
  pause: 1.2
  say: custom
- id: 5
  action: click
  target: role=button[name="@rd.mon.week"]
  pause: 0.8
- id: 6
  action: highlight
  target: role=list >> role=listitem >> nth=0
  pause: 1.2
  say: list
- id: 7
  action: click
  target: text=Садыков Эрлан
  pause: 1.2
  say: teacher
- id: 8
  action: highlight
  target: role=group[name="@rd.mon.planned"]
  pause: 1.0
  say: numbers
- id: 9
  action: click
  target: role=button[name="@rd.mtoday.mark_reason"]
  pause: 1.0
  say: reason
- id: 10
  action: click
  target: role=dialog >> role=button[name="@rd.mtoday.reason_forgot"]
  pause: 0.6
- id: 11
  action: click
  target: role=dialog >> role=button[name="@rd.mtoday.mark"]
  pause: 1.5
  say: marked
- id: 12
  action: highlight
  target: role=button[name="@rd.mon.change"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо мугалимдердин сабактарын кантип көзөмөлдөөнү көрсөтөбүз. | Покажем, как следить за уроками учителей. |
| open | Төмөнкү менюдан «Мониторинг» бөлүмүн ачыңыз. | В нижнем меню откройте «Мониторинг». |
| periods | Мезгилди тандаңыз: бүгүн, жума, ай же семестр. | Выберите период: сегодня, неделя, месяц или семестр. |
| custom | «Мөөнөт» баскычы менен өзүңүз каалаган күндөрдү койсоңуз болот. | Кнопка «Даты» позволяет задать свои даты. |
| list | Мугалимдер өткөрүлгөн сабактардын пайызы боюнча тизилген: эң төмөнкүсү жогоруда. | Учителя отсортированы по проценту проведённых уроков: самый низкий — сверху. |
| teacher | Мугалимди бассаңыз, анын сабактары ачылат. | Нажмите на учителя — откроются его уроки. |
| numbers | Жогоруда — пландагы, өткөн, калтырылган жана кечиккен сабактардын саны. | Вверху — сколько уроков по плану, проведено, пропущено и с опозданием. |
| reason | Калтырылган сабак үчүн «Себебин белгилөө» баскычын басыңыз. | Для пропущенного урока нажмите «Отметить причину». |
| marked | Себепти тандап, «Белгилөө» баскычын басыңыз. | Выберите причину и нажмите «Отметить». |
| outro | Белгини кийин «Өзгөртүү» аркылуу алмаштырса же алып салса болот. | Позже отметку можно изменить или снять через «Изменить». |

Данные: стенд `e2e/fixtures/seed.py` (учителя «Садыков Эрлан», «Мамытов Азамат», «Абдыкадыров Ислам»), реальных имён нет. Кафедра башчысы ушундай эле көрөт, бирок өз кафедрасын гана.

Проверка носителем языка: требуется
