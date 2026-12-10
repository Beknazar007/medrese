#!/bin/sh
set -e

# Same secret check the app itself runs on import (app/core/startup.py), done before migrations so a
# misconfigured container stops before it touches the database.
python -m app.core.startup

alembic upgrade head
exec "$@"
