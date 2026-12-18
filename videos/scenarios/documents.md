# Видео: Документы студента — загрузить, открыть, срок действия
feature: documents · role: rector · version: 1.4.0 · device: desktop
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
  target: role=navigation >> role=link[name="@rd.nav.people"]
  pause: 0.6
- id: 3
  action: click
  target: role=main >> role=button[name="@nav.students"]
  pause: 1.0
  say: open
- id: 4
  action: click
  target: text=Касымов Байэл
  pause: 1.0
  say: card
- id: 5
  action: click
  target: role=dialog >> role=tab[name="@documents.tab_documents"]
  pause: 1.2
  say: tab
- id: 6
  action: highlight
  target: role=dialog >> role=listitem >> nth=0
  pause: 1.2
  say: missing
- id: 7
  action: click
  target: role=dialog >> role=button[name="@documents.add"]
  pause: 1.0
  say: add
- id: 8
  action: click
  target: role=dialog >> role=combobox[name="@documents.type"]
  pause: 0.6
  say: type
- id: 9
  action: click
  target: role=option[name="Паспорттун көчүрмөсү"]
  pause: 0.8
- id: 10
  action: fill
  target: role=dialog >> label=@documents.valid_until
  value: "2027-06-30"
  pause: 1.0
  say: valid
- id: 11
  action: highlight
  target: role=dialog >> role=button[name="@documents.take_photo"]
  pause: 1.0
  say: camera
- id: 12
  action: highlight
  target: role=dialog >> role=button[name="@documents.choose_file"]
  pause: 0.6
- id: 13
  action: upload
  target: role=dialog >> input[accept^="application/pdf"]
  value: sample-document.png
  pause: 1.2
  say: file
- id: 14
  action: click
  target: role=dialog >> role=button[name="@common.save"]
  pause: 1.5
  say: saved
- id: 15
  action: highlight
  target: {ky: 'role=dialog >> role=button[name="Паспорттун көчүрмөсү"]', ru: 'role=dialog >> role=button[name="Паспорттун көчүрмөсү"]'}
  pause: 1.2
  say: row
- id: 16
  action: click
  target: role=dialog >> role=button[name="@common.actions"]
  pause: 1.5
  say: menu
- id: 17
  action: press
  value: Escape
  pause: 0.4
- id: 18
  action: click
  target: role=dialog >> role=button[name="Паспорттун көчүрмөсү"]
  pause: 2.0
  say: outro
```

## Озвучка
| ключ | ky (кыргызча) | ru |
|---|---|---|
| intro | Бул видеодо студенттин документтерин кантип сактоону көрсөтөбүз. | Покажем, как хранить документы студента. |
| open | «Адамдар» бөлүмүнөн «Студенттер» дегенди ачыңыз. | В разделе «Люди» откройте «Студенты». |
| card | Студенттин атын басыңыз. | Нажмите на имя студента. |
| tab | «Документтер» өтмөгүн ачыңыз. | Откройте вкладку «Документы». |
| missing | Жогоруда — али жүктөлбөгөн милдеттүү документтер, «Жок» деп белгиленген. | Вверху — обязательные документы, которых ещё нет, с пометкой «Нет». |
| add | «Документ кошуу» баскычын басыңыз. | Нажмите «Добавить документ». |
| type | Документтин түрүн тандаңыз. | Выберите тип документа. |
| valid | Документтин мөөнөтү болсо, «Качанга чейин жарактуу» талаасына жазыңыз. Мөөнөт бүтүп баратканда тиркеме эскертет. | Если у документа есть срок, укажите его в поле «Действует до». Когда срок подходит к концу, приложение предупредит. |
| camera | Телефондон документти дароо сүрөткө тартсаңыз болот. | С телефона документ можно сразу сфотографировать. |
| file | Же даяр файлды тандаңыз: сүрөт же PDF. | Или выберите готовый файл: фото или PDF. |
| saved | «Сактоо» баскычын басыңыз. | Нажмите «Сохранить». |
| row | Документ тизмеде пайда болду: мөөнөтү жана качан жүктөлгөнү менен. | Документ появился в списке — со сроком и датой загрузки. |
| menu | «Аракеттер» менюсунда — ачуу, жүктөп алуу, өзгөртүү жана өчүрүү. | В меню «Действия» — открыть, скачать, изменить и удалить. |
| outro | Документти бассаңыз, ал ачылат. Мугалимдердин документтери да ушундай сакталат. | Нажмите на документ — он откроется. Документы учителей хранятся так же. |

Данные: стенд `e2e/fixtures/seed.py` (студент «Касымов Байэл»); файл — учебный образец `videos/tools/assets/sample-document.png` с надписью «ҮЛГҮ / ОБРАЗЕЦ», реальных документов нет. Кафедра башчысы өз кафедрасынын гана документтерин көрөт; мугалим документтерди көрбөйт.

Проверка носителем языка: требуется
