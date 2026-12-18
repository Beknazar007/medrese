# Видео: Как скачать отчёт в Excel
feature: reports · role: rector · version: 1.4.0 · device: mobile
Длительность: ~45 с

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
  pause: 1.0
  say: more
- id: 3
  action: click
  target: role=link[name="@rd.reports.title"]
  pause: 1.0
  say: open
- id: 4
  action: click
  target: role=button[name="@rd.reports.this_month"]
  pause: 1.2
  say: period
- id: 5
  action: click
  target: role=button[name="Кары 1"]
  pause: 1.2
  say: group
- id: 6
  action: click
  target: role=button[name="@rd.reports.download"]
  pause: 2.0
  say: download
- id: 7
  action: highlight
  target: role=button[name="@rd.reports.open"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо катышуу жана баалар боюнча отчётту кантип жүктөөнү көрсөтөбүз. | Покажем, как скачать отчёт о посещаемости и оценках. |
| more | Төмөнкү менюдан «Дагы» бөлүмүн ачыңыз. | В нижнем меню откройте «Ещё». |
| open | «Отчёттор» дегенди басыңыз. | Нажмите «Отчёты». |
| period | Мезгилди тандаңыз: бул жума, өткөн жума, бул ай, бүт семестр же башка күндөр. | Выберите период: эта неделя, прошлая неделя, этот месяц, весь семестр или другие даты. |
| group | Бардык топтор же бир топ. Ар бир топ Excel файлда өзүнчө барак болот. | Все группы или одна. Каждая группа — отдельный лист в файле Excel. |
| download | «Excel жүктөө» баскычын басыңыз. | Нажмите «Скачать Excel». |
| outro | Отчёт даяр! Аны ачсаңыз же башка тиркеме аркылуу бөлүшсөңүз болот. | Отчёт готов! Его можно открыть или отправить через другое приложение. |

Данные: стенд `e2e/fixtures/seed.py`, реальных имён нет. Кафедра башчысы өз бөлүмүнүн топторун гана көрөт.

Проверка носителем языка: требуется
