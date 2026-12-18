"""Build bot/src/catalog.json — the help bot's menu — from videos/registry.json.

The bot never uploads videos: it copies the published channel post (copyMessage), because a
file_id belongs to the bot that uploaded it and the help bot is a different bot. So the catalog
keeps only the channel post id of the newest published video per topic and language.

Run after every publish:  python videos/tools/bot_catalog.py
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "videos" / "registry.json"
OUT = ROOT / "bot" / "src" / "catalog.json"

# Who sees the topic: t — teacher, h — hafiz teacher, a — rector / dean.
# Kyrgyz titles: ⚠ to be checked by a native speaker together with the narration (issue #9).
ALL = "tha"
TOPICS: list[tuple[str, str, str, str]] = [
    # key (video id without -<lang>-vN), audiences, ky, ru
    ("install-app-android-chrome", ALL, "Android телефонго орнотуу", "Установить на Android"),
    ("install-app-iphone-safari", ALL, "iPhone'го орнотуу (Safari)", "Установить на iPhone (Safari)"),
    ("install-app-iphone-chrome", ALL, "iPhone'го орнотуу (Chrome)", "Установить на iPhone (Chrome)"),
    ("help-bot-all", ALL, "Бул ботту кантип колдонуу", "Как пользоваться этим ботом"),
    ("login-teacher", ALL, "Тиркемеге кирүү", "Как войти в приложение"),
    ("change-password-teacher", ALL, "Сырсөздү алмаштыруу", "Как сменить пароль"),
    ("settings-teacher", ALL, "Тил жана түнкү режим", "Язык и ночной режим"),
    ("teacher-schedule-teacher", "th", "Менин сабак жадыбалым", "Моё расписание"),
    ("teacher-attendance-teacher", "th", "Сабакта катышууну белгилөө", "Отметить посещаемость"),
    ("teacher-grades-teacher", "th", "Сынакта баа коюу", "Оценки на экзамене"),
    ("teacher-notes-teacher", "th", "Окуучу жөнүндө эскертмелер", "Заметки об ученике"),
    ("teacher-summary-teacher", "th", "Класстын журналы жана жыйынтыктар", "Журнал класса и итоги"),
    ("hifz-lesson-hafiz", "h", "Хафиз сабагы: баалар жана беттер", "Урок хифза: оценки и страницы"),
    ("hifz-gradebook-hafiz", "h", "Хафиз журналы", "Журнал хифза"),
    ("hifz-assignments-hafiz", "h", "Хафиз тапшырмалары", "Задания хифза"),
    ("hifz-plans-exams-hafiz", "h", "Окуучунун планы жана сынагы", "План и экзамен ученика"),
    ("manager-today-rector", "a", "Жетекчинин «Бүгүн» бети", "«Сегодня» руководства"),
    ("monitoring-rector", "a", "Мугалимдердин мониторинги", "Мониторинг учителей"),
    ("reports-rector", "a", "Excel отчетун жүктөп алуу", "Отчёт в Excel"),
    ("schedule-edit-rector", "a", "Сабак жадыбалын көрүү жана өзгөртүү", "Расписание: посмотреть и изменить"),
    ("dashboard-rector", "a", "Статистика", "Статистика"),
    ("students-rector", "a", "Студенттер", "Студенты"),
    ("documents-rector", "a", "Студенттин документтери", "Документы студента"),
    ("excuses-rector", "a", "Окуучуну бошотуу", "Освобождение ученика"),
    ("teachers-rector", "a", "Мугалимдер жана алардын логиндери", "Учителя и их логины"),
    ("groups-rector", "a", "Группалар", "Группы"),
    ("subjects-rector", "a", "Предметтер жана сааттар", "Предметы и часы"),
    ("assignments-rector", "a", "Ким кайсы предметти окутат", "Кто какой предмет ведёт"),
    ("hifz-view-rector", "a", "Хафиз журналын көрүү", "Хафиз-журнал (просмотр)"),
    ("departments-rector", "a", "Кафедралар жана башчылар", "Кафедры и заведующие"),
    ("semesters-rector", "a", "Семестрлер", "Семестры"),
    ("non-working-days-rector", "a", "Иштебеген күндөр", "Нерабочие дни"),
    ("rooms-rector", "a", "Аудиториялар", "Аудитории"),
    ("timeslots-rector", "a", "Коңгуроолор жана пара убактысы", "Звонки и время пар"),
    ("admin-accounts-rector", "a", "Админ аккаунттары", "Админ-аккаунты"),
]

ID_RE = re.compile(r"^(?P<key>.+)-(?P<lang>ky|ru)-v(?P<v>\d+)$")


def build(videos: list[dict]) -> dict:
    newest: dict[tuple[str, str], tuple[int, dict]] = {}
    chat_ids = set()
    for v in videos:
        m = ID_RE.match(v.get("id", ""))
        tg = v.get("telegram") or {}
        if not m or v.get("status") != "published" or not tg.get("message_id"):
            continue
        k = (m["key"], m["lang"])
        if k not in newest or int(m["v"]) > newest[k][0]:
            newest[k] = (int(m["v"]), v)
    for _, v in newest.values():
        chat_ids.add(str(v["telegram"]["chat_id"]))
    if len(chat_ids) > 1:
        raise SystemExit(f"videos live in several channels: {sorted(chat_ids)}")

    topics, missing = [], []
    for key, aud, ky, ru in TOPICS:
        posts = {lang: newest[(key, lang)][1]["telegram"]["message_id"] for lang in ("ky", "ru") if (key, lang) in newest}
        if not posts:
            missing.append(key)
            continue
        topics.append({"key": key, "aud": aud, "title": {"ky": ky, "ru": ru}, "post": posts})
    known = {t[0] for t in TOPICS}
    unlisted = sorted({k for k, _ in newest} - known)
    return {"channel": chat_ids.pop() if chat_ids else "", "topics": topics, "_missing": missing, "_unlisted": unlisted}


def main() -> None:
    cat = build(json.loads(REGISTRY.read_text(encoding="utf-8"))["videos"])
    missing, unlisted = cat.pop("_missing"), cat.pop("_unlisted")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(cat, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(cat['topics'])} тем")
    if missing:
        print("нет опубликованных видео:", ", ".join(missing))
    if unlisted:
        print("⚠ опубликованы, но нет в меню бота (добавьте в TOPICS):", ", ".join(unlisted))


if __name__ == "__main__":
    main()
