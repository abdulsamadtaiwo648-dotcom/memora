from sqlalchemy.engine import make_url

from app.database import make_engine


def test_supabase_postgres_url_builds_engine_without_connecting():
    url = "postgresql+psycopg://postgres.abc:secret@aws-0-eu.pooler.supabase.com:6543/postgres?sslmode=require"
    engine = make_engine(url)
    try:
        assert engine.dialect.name == "postgresql"
        assert make_url(url).port == 6543
    finally:
        engine.dispose()
