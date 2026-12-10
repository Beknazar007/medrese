"""GET /teachers without N+1 (spec block 7): same number of queries for 5 and 40 teachers,
same fields and the same department scoping as before."""
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.schemas.teacher import TeacherOut
from tests.factories import make_dean, make_department, make_rector, make_teacher

URL = "/api/v1/teachers"


def _count_queries(db: Session, client) -> tuple[int, list[dict]]:
    statements: list[str] = []

    def _on_execute(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    engine = db.get_bind()
    event.listen(engine, "before_cursor_execute", _on_execute)
    try:
        response = client.get(URL)
    finally:
        event.remove(engine, "before_cursor_execute", _on_execute)
    assert response.status_code == 200
    return len(statements), response.json()


def test_teacher_list_query_count_is_constant(db: Session, client_as):
    department = make_department(db, "A")
    rector = make_rector(db)
    for i in range(5):
        make_teacher(db, department, f"t{i:02d}")
    five, rows_five = _count_queries(db, client_as(rector))
    for i in range(5, 40):
        make_teacher(db, department, f"t{i:02d}")
    forty, rows_forty = _count_queries(db, client_as(rector))
    assert (len(rows_five), len(rows_forty)) == (5, 40)
    assert five == forty


def test_teacher_list_fields_unchanged(db: Session, client_as):
    department = make_department(db, "A")
    teacher = make_teacher(db, department, "ustaz_ali")
    teacher.phone = "+996 555 000 111"
    [row] = client_as(make_rector(db)).get(URL).json()
    assert set(row) == set(TeacherOut.model_fields)
    assert row["username"] == "ustaz_ali"
    assert (row["id"], row["user_id"], row["department_id"]) == (teacher.id, teacher.user_id, department.id)
    assert row["phone"] == "+996 555 000 111"


def test_teacher_list_scoping_unchanged(db: Session, client_as):
    dep_a = make_department(db, "A")
    dep_b = make_department(db, "B")
    teacher_a = make_teacher(db, dep_a, "teacher_a")
    teacher_a2 = make_teacher(db, dep_a, "teacher_a2")
    teacher_b = make_teacher(db, dep_b, "teacher_b")
    dean_a = make_dean(db, dep_a, "dean_a")

    rector_ids = {r["id"] for r in client_as(make_rector(db)).get(URL).json()}
    assert rector_ids == {teacher_a.id, teacher_a2.id, teacher_b.id}
    dean_ids = {r["id"] for r in client_as(dean_a).get(URL).json()}
    assert dean_ids == {teacher_a.id, teacher_a2.id}
    teacher_ids = {r["id"] for r in client_as(teacher_b.user).get(URL).json()}
    assert teacher_ids == {teacher_b.id}
