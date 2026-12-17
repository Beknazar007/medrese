# Шпаргалка: students-attention

Спека `specs/students-attention.md` (черновик, 17.12, правка по ответам человека в тот же день). Блок «Көңүл буруу керек» на «Бүгүн» руководства.

## Файлы
- Фронтенд — только в новом дизайне: `../medrese-redesign` (ветка `feature/redesign`, PR #34 не смержен), `frontend/src/pages/today/ManagerTodayPage.tsx` (очередь «Чечим күтөт», `QUEUE_PREVIEW = 6`, `weekStartIso()` — неделя с понедельника, ключи `rd.mtoday.*`). Карточка ученика — `components/StudentProfileDialog.tsx` (`showDocuments` как в `StudentsPage.tsx`).
- Бэкенд: `app/api/v1/dashboard.py` — все адреса RECTOR/DEAN через `require_role` + `department_scope` (декан без отделения → 403). Похожий расчёт — `services/monitoring.py::student_attendance_summary`.
- Модели: `AttendanceRecord.status` PRESENT/ABSENT/LATE/EXCUSED; `LessonSession` существует = урок проведён (на дату + schedule_entry); `Student.group_id`, `Group.department_id`, `Group.group_type` (REGULAR/HAFIZ), `Student.is_active`. Хифз: `models/hifz.py` `HifzRecord.score` 0–100, `juz` — свободный текст.

## Решения
- Человек 17.12: 3 учебных дня подряд без освобождения; посещаемость < 80 % за последние 30 дней (не раньше начала семестра), только при ≥ 10 отмеченных уроках (P/A/L); ≥ 3 опоздания за календарную неделю с пн; освобождение ≠ пропуск; нажатие → карточка, без «Белгиледим»; считать на сервере одним запросом.
- Человек 17.12 (правка): хафиз-группы входят во все три сигнала наравне. Сигнал по оценкам хифза открыт (предложение pm — не в этой версии).
- По умолчанию (человек может поменять): 6 строк + «Баарын көрүү», сортировка 1→2→3; только «Бүгүн»; день без отметок ученика серию не прерывает.
- pm: отделение ученика — по его группе (как `students.py`), НЕ по учителю урока (в `student_attendance_summary` фильтр по учителю — не копировать). Опоздание = присутствие в %. EXCUSED вне знаменателя и вне минимума 10.
- Хафиз-уроки пишут ту же `AttendanceRecord` (`services/hifz.py`). Освобождения ставят EXCUSED на уже проведённые уроки (`services/excuses.py::resync_student`) — `StudentExcuse` в расчёте отдельно смотреть не нужно.

## Стенд и ловушки
- Тесты сигналов «неделя», «30 дней» и «сегодня» зависят от дня недели и полуночи по Бишкеку — в pytest передавать `now`, как в `services/monitoring.py`.
