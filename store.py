import os
import re
import shutil
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse


APP_NAME = "job-hunt-manager"
STATUSES = ("saved", "applied", "interviewing", "offer", "rejected", "withdrawn", "expired")
NAME_COMPONENTS = ("full_name", "company", "position", "suffix")
PRIMARY_DISPLAY_MODES = ("title", "company")
INVALID_FILENAME_CHARACTERS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def data_directory():
    configured = os.environ.get("JOB_HUNT_DATA_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    if os.name == "nt":
        root = os.environ.get("LOCALAPPDATA")
        if root:
            return Path(root) / APP_NAME
    return Path.home() / ".local" / "share" / APP_NAME


class Store:
    def __init__(self, root=None):
        self.root = Path(root) if root else data_directory()
        self.root.mkdir(parents=True, exist_ok=True)
        self.files_root = self.root / "documents"
        self.files_root.mkdir(exist_ok=True)
        self.database = self.root / "jobs.sqlite3"
        self.initialize()

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.database)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            yield connection
        except BaseException:
            connection.rollback()
            raise
        else:
            connection.commit()
        finally:
            connection.close()

    def initialize(self):
        with self.connect() as db:
            db.executescript(
                """
                CREATE TABLE IF NOT EXISTS stages (
                    id INTEGER PRIMARY KEY,
                    name TEXT NOT NULL,
                    expiry_days INTEGER NOT NULL DEFAULT 120 CHECK (expiry_days > 0),
                    is_hidden INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS jobs (
                    id INTEGER PRIMARY KEY,
                    stage_id INTEGER NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
                    company TEXT NOT NULL,
                    title TEXT NOT NULL,
                    platform TEXT NOT NULL DEFAULT '',
                    url TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'saved',
                    applied_on TEXT,
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    CHECK (status IN ('saved','applied','interviewing','offer','rejected','withdrawn','expired'))
                );
                CREATE INDEX IF NOT EXISTS jobs_stage_idx ON jobs(stage_id);
                CREATE INDEX IF NOT EXISTS jobs_company_idx ON jobs(company);
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY,
                    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL CHECK (kind IN ('interview','test')),
                    title TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT '',
                    event_date TEXT,
                    interview_time TEXT,
                    interview_format TEXT NOT NULL DEFAULT '',
                    sent_on TEXT,
                    due_date TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS events_job_idx ON events(job_id);
                CREATE TABLE IF NOT EXISTS documents (
                    id INTEGER PRIMARY KEY,
                    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
                    original_name TEXT NOT NULL,
                    stored_name TEXT NOT NULL UNIQUE,
                    document_type TEXT NOT NULL DEFAULT 'other',
                    disk_name TEXT NOT NULL DEFAULT '',
                    uploaded_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS documents_job_idx ON documents(job_id);
                CREATE TABLE IF NOT EXISTS app_settings (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    full_name TEXT NOT NULL DEFAULT '',
                    rename_cv_enabled INTEGER NOT NULL DEFAULT 0,
                    name_order TEXT NOT NULL DEFAULT 'full_name,company,position,suffix',
                    separator TEXT NOT NULL DEFAULT '_',
                    space_replacement TEXT NOT NULL DEFAULT '',
                    suffix TEXT NOT NULL DEFAULT 'CV',
                    primary_display TEXT NOT NULL DEFAULT 'title'
                );
                """
            )
            stage_columns = {
                row["name"] for row in db.execute("PRAGMA table_info(stages)").fetchall()
            }
            if "is_hidden" not in stage_columns:
                db.execute(
                    "ALTER TABLE stages ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0"
                )
            event_columns = {
                row["name"] for row in db.execute("PRAGMA table_info(events)").fetchall()
            }
            if "interview_time" not in event_columns:
                db.execute("ALTER TABLE events ADD COLUMN interview_time TEXT")
            if "interview_format" not in event_columns:
                db.execute(
                    "ALTER TABLE events ADD COLUMN interview_format TEXT NOT NULL DEFAULT ''"
                )
            document_columns = {
                row["name"] for row in db.execute("PRAGMA table_info(documents)").fetchall()
            }
            if "document_type" not in document_columns:
                db.execute(
                    "ALTER TABLE documents ADD COLUMN document_type TEXT NOT NULL DEFAULT 'other'"
                )
            if "disk_name" not in document_columns:
                db.execute("ALTER TABLE documents ADD COLUMN disk_name TEXT NOT NULL DEFAULT ''")
            settings_columns = {
                row["name"] for row in db.execute("PRAGMA table_info(app_settings)").fetchall()
            }
            if "space_replacement" not in settings_columns:
                db.execute(
                    "ALTER TABLE app_settings ADD COLUMN space_replacement TEXT NOT NULL DEFAULT ''"
                )
                if "name_word_separator" in settings_columns:
                    db.execute(
                        """
                        UPDATE app_settings
                        SET space_replacement = CASE
                            WHEN name_word_separator = ' ' THEN ''
                            ELSE name_word_separator
                        END
                        """
                    )
            if "primary_display" not in settings_columns:
                db.execute(
                    "ALTER TABLE app_settings ADD COLUMN primary_display TEXT NOT NULL DEFAULT 'title'"
                )
            db.execute(
                """
                INSERT OR IGNORE INTO app_settings
                    (id, full_name, rename_cv_enabled, name_order, separator, space_replacement, suffix, primary_display)
                VALUES (1, '', 0, 'full_name,company,position,suffix', '_', '', 'CV', 'title')
                """
            )
            settings = db.execute(
                "SELECT name_order FROM app_settings WHERE id = 1"
            ).fetchone()
            name_order = settings["name_order"].split(",") if settings["name_order"] else []
            if "suffix" not in name_order:
                db.execute(
                    "UPDATE app_settings SET name_order = ? WHERE id = 1",
                    (",".join([*name_order, "suffix"]),),
                )
            if not db.execute("SELECT 1 FROM stages LIMIT 1").fetchone():
                db.execute(
                    "INSERT INTO stages (name, expiry_days, created_at) VALUES (?, ?, ?)",
                    ("Current Stage", 120, self.now()),
                )
        self.expire_stale_jobs()

    @staticmethod
    def now():
        return datetime.now(timezone.utc).isoformat(timespec="seconds")

    @staticmethod
    def as_dict(row):
        return dict(row) if row else None

    def expire_stale_jobs(self):
        today = date.today()
        with self.connect() as db:
            rows = db.execute(
                """
                SELECT jobs.id, jobs.applied_on, stages.expiry_days
                FROM jobs JOIN stages ON stages.id = jobs.stage_id
                WHERE jobs.status IN ('saved','applied','interviewing')
                    AND jobs.applied_on IS NOT NULL
                """
            ).fetchall()
            for row in rows:
                try:
                    deadline = date.fromisoformat(row["applied_on"]) + timedelta(
                        days=row["expiry_days"]
                    )
                except ValueError:
                    continue
                if deadline < today:
                    db.execute(
                        "UPDATE jobs SET status = 'expired', updated_at = ? WHERE id = ?",
                        (self.now(), row["id"]),
                    )

    def stages(self):
        with self.connect() as db:
            return [dict(row) for row in db.execute(
                "SELECT * FROM stages ORDER BY created_at, id"
            ).fetchall()]

    def get_settings(self):
        row = self.one("SELECT * FROM app_settings WHERE id = 1")
        settings = dict(row)
        settings["rename_cv_enabled"] = bool(settings["rename_cv_enabled"])
        return settings

    def update_settings(self, data):
        current = self.get_settings()
        full_name = data.get("full_name", current["full_name"])
        if not isinstance(full_name, str):
            raise ValueError("Full name must be text")
        full_name = full_name.strip()
        if len(full_name) > 120:
            raise ValueError("Full name must be 120 characters or fewer")

        rename_cv_enabled = data.get("rename_cv_enabled", current["rename_cv_enabled"])
        if not isinstance(rename_cv_enabled, bool):
            raise ValueError("Default CV renaming setting must be on or off")

        primary_display = data.get("primary_display", current["primary_display"])
        if primary_display not in PRIMARY_DISPLAY_MODES:
            raise ValueError("Job primary display must be title or company")

        setting_fields = ("full_name", "name_order", "separator", "space_replacement", "suffix")
        if not rename_cv_enabled:
            if any(
                field in data and data[field] != current[field]
                for field in setting_fields
            ):
                raise ValueError("Enable default CV renaming to change its settings")
            return self._save_cv_settings(
                {**current, "primary_display": primary_display}, rename_cv_enabled
            )

        name_order = data.get("name_order", current["name_order"])
        if not isinstance(name_order, str):
            raise ValueError("Filename components must be text")
        components = name_order.split(",") if name_order else []
        if (
            not components
            or len(components) != len(set(components))
            or any(component not in NAME_COMPONENTS for component in components)
        ):
            raise ValueError("Include at least one valid filename component")
        if "full_name" in components and not full_name:
            raise ValueError("Enter your full name before enabling default CV renaming")
        separator = data.get("separator", current["separator"])
        separator = self.valid_filename_separator(separator, "Filename separator")
        space_replacement = data.get(
            "space_replacement", current["space_replacement"]
        )
        space_replacement = self.valid_filename_separator(
            space_replacement, "Space replacement"
        )
        suffix = data.get("suffix", current["suffix"])
        if not isinstance(suffix, str):
            raise ValueError("Filename suffix must be text")
        suffix = suffix.strip()
        if len(suffix) > 32:
            raise ValueError("Filename suffix must be 32 characters or fewer")

        settings = {
            "full_name": full_name,
            "rename_cv_enabled": rename_cv_enabled,
            "name_order": name_order,
            "separator": separator,
            "space_replacement": space_replacement,
            "suffix": suffix,
            "primary_display": primary_display,
        }
        return self._save_cv_settings(settings, rename_cv_enabled)

    @staticmethod
    def valid_filename_separator(value, label):
        if not isinstance(value, str):
            raise ValueError(f"{label} must be text")
        if INVALID_FILENAME_CHARACTERS.search(value):
            raise ValueError(
                f"{label} cannot contain Windows or cross-platform filename characters: <>:\"/\\|?*"
            )
        return value

    def _save_cv_settings(self, settings, rename_cv_enabled):
        with self.connect() as db:
            db.execute(
                """
                UPDATE app_settings
                SET full_name = ?, rename_cv_enabled = ?, name_order = ?,
                    separator = ?, space_replacement = ?, suffix = ?, primary_display = ?
                WHERE id = 1
                """,
                (
                    settings["full_name"], int(rename_cv_enabled),
                    settings["name_order"], settings["separator"],
                    settings["space_replacement"], settings["suffix"],
                    settings["primary_display"],
                ),
            )
        return self.get_settings()

    def create_stage(self, name, expiry_days=120):
        name = self.required_text(name, "Stage name")
        expiry_days = self.valid_days(expiry_days)
        with self.connect() as db:
            cursor = db.execute(
                "INSERT INTO stages (name, expiry_days, created_at) VALUES (?, ?, ?)",
                (name, expiry_days, self.now()),
            )
            return dict(db.execute("SELECT * FROM stages WHERE id = ?", (cursor.lastrowid,)).fetchone())

    def update_stage(self, stage_id, data):
        with self.connect() as db:
            row = db.execute("SELECT * FROM stages WHERE id = ?", (stage_id,)).fetchone()
            if not row:
                return None
            name = self.required_text(data.get("name", row["name"]), "Stage name")
            days = self.valid_days(data.get("expiry_days", row["expiry_days"]))
            is_hidden = row["is_hidden"]
            if "is_hidden" in data:
                raw_hidden = data["is_hidden"]
                if not isinstance(raw_hidden, bool):
                    raise ValueError("is_hidden must be a boolean")
                is_hidden = 1 if raw_hidden else 0
                if is_hidden and not row["is_hidden"]:
                    visible_count = db.execute(
                        "SELECT COUNT(*) FROM stages WHERE is_hidden = 0"
                    ).fetchone()[0]
                    if visible_count <= 1:
                        raise ValueError("必須至少保留一個顯示中的求職階段。")
            db.execute(
                "UPDATE stages SET name = ?, expiry_days = ?, is_hidden = ? WHERE id = ?",
                (name, days, is_hidden, stage_id),
            )
        self.expire_stale_jobs()
        return self.as_dict(self.one("SELECT * FROM stages WHERE id = ?", (stage_id,)))

    def one(self, query, parameters=()):
        with self.connect() as db:
            return db.execute(query, parameters).fetchone()

    @staticmethod
    def required_text(value, label):
        if not isinstance(value, str):
            raise ValueError(f"{label} must be text")
        text = value.strip()
        if not text:
            raise ValueError(f"{label} is required")
        return text

    @staticmethod
    def valid_days(value):
        if isinstance(value, bool):
            raise ValueError("Expiry days must be a positive whole number")
        try:
            days = int(value)
        except (TypeError, ValueError):
            raise ValueError("Expiry days must be a positive whole number")
        if isinstance(value, float) and not value.is_integer():
            raise ValueError("Expiry days must be a positive whole number")
        if days < 1 or days > 3650:
            raise ValueError("Expiry days must be between 1 and 3650")
        return days

    @staticmethod
    def valid_date(value, label, optional=False):
        if value in (None, "") and optional:
            return None
        try:
            return date.fromisoformat(value).isoformat()
        except (TypeError, ValueError):
            raise ValueError(f"{label} must be a valid date")

    @staticmethod
    def valid_time(value, optional=False):
        if value in (None, "") and optional:
            return None
        try:
            parsed = datetime.strptime(value, "%H:%M")
        except (TypeError, ValueError):
            raise ValueError("Interview time must be a valid time")
        if parsed.strftime("%H:%M") != value:
            raise ValueError("Interview time must use HH:MM format")
        return value

    def create_job(self, data):
        stage_id = int(data.get("stage_id", 0))
        if not self.one("SELECT id FROM stages WHERE id = ?", (stage_id,)):
            raise ValueError("Stage not found")
        company = self.required_text(data.get("company"), "Company")
        title = self.required_text(data.get("title"), "Job title")
        status = data.get("status", "saved")
        if status not in STATUSES:
            raise ValueError("Invalid job status")
        applied_on = self.valid_date(data.get("applied_on"), "Application date", optional=True)
        timestamp = self.now()
        with self.connect() as db:
            cursor = db.execute(
                """
                INSERT INTO jobs
                    (stage_id, company, title, platform, url, status, applied_on, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    stage_id, company, title, str(data.get("platform") or "").strip(),
                    str(data.get("url") or "").strip(), status, applied_on,
                    str(data.get("notes") or "").strip(), timestamp, timestamp,
                ),
            )
            job_id = cursor.lastrowid
        return self.get_job(job_id)

    def update_job(self, job_id, data):
        with self.connect() as db:
            current = db.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
            if not current:
                return None
            company = self.required_text(data.get("company", current["company"]), "Company")
            title = self.required_text(data.get("title", current["title"]), "Job title")
            status = data.get("status", current["status"])
            if status not in STATUSES:
                raise ValueError("Invalid job status")
            applied_on = self.valid_date(
                data.get("applied_on", current["applied_on"]), "Application date", optional=True
            )
            db.execute(
                """
                UPDATE jobs SET company = ?, title = ?, platform = ?, url = ?, status = ?,
                    applied_on = ?, notes = ?, updated_at = ? WHERE id = ?
                """,
                (
                    company, title, str(data.get("platform", current["platform"]) or "").strip(),
                    str(data.get("url", current["url"]) or "").strip(), status, applied_on,
                    str(data.get("notes", current["notes"]) or "").strip(), self.now(), job_id,
                ),
            )
        self.expire_stale_jobs()
        return self.get_job(job_id)

    def delete_job(self, job_id):
        if not self.one("SELECT id FROM jobs WHERE id = ?", (job_id,)):
            return False
        folder = self.files_root / str(job_id)
        resolved_root = self.files_root.resolve()
        resolved_folder = folder.resolve()
        if resolved_folder.parent != resolved_root or folder.is_symlink():
            raise OSError("Refusing to remove a job folder outside the documents directory")
        if folder.exists() and not folder.is_dir():
            raise OSError("Job document path is not a folder")
        with self.connect() as db:
            db.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
        if folder.exists():
            try:
                shutil.rmtree(folder)
            except OSError as error:
                raise OSError(f"Job record was deleted but its document folder remains: {error}") from error
        return True

    def list_jobs(self, stage_id):
        with self.connect() as db:
            rows = db.execute(
                """
                SELECT jobs.*,
                    (SELECT COUNT(*) FROM events WHERE events.job_id = jobs.id) AS event_count,
                    (SELECT COUNT(*) FROM documents WHERE documents.job_id = jobs.id) AS document_count
                FROM jobs WHERE stage_id = ?
                ORDER BY CASE status WHEN 'interviewing' THEN 0 WHEN 'applied' THEN 1 ELSE 2 END,
                    updated_at DESC
                """,
                (stage_id,),
            ).fetchall()
            return [dict(row) for row in rows]

    def get_job(self, job_id):
        job = self.one(
            """
            SELECT jobs.*, stages.name AS stage_name, stages.expiry_days
            FROM jobs JOIN stages ON stages.id = jobs.stage_id WHERE jobs.id = ?
            """,
            (job_id,),
        )
        if not job:
            return None
        result = dict(job)
        result["events"] = [dict(row) for row in self.one_all(
            "SELECT * FROM events WHERE job_id = ? ORDER BY COALESCE(event_date, due_date, sent_on), id",
            (job_id,),
        )]
        result["documents"] = [dict(row) for row in self.one_all(
            "SELECT id, original_name, document_type, uploaded_at FROM documents WHERE job_id = ? ORDER BY uploaded_at DESC",
            (job_id,),
        )]
        return result

    def one_all(self, query, parameters=()):
        with self.connect() as db:
            return db.execute(query, parameters).fetchall()

    def company_history(self, job_id):
        current = self.one("SELECT company, stage_id FROM jobs WHERE id = ?", (job_id,))
        if not current:
            return None
        with self.connect() as db:
            rows = db.execute(
                """
                SELECT jobs.id, jobs.company, jobs.title, jobs.status, jobs.applied_on,
                    jobs.platform, jobs.url, jobs.notes, stages.name AS stage_name
                FROM jobs JOIN stages ON stages.id = jobs.stage_id
                WHERE lower(trim(jobs.company)) = lower(trim(?)) AND jobs.id != ?
                ORDER BY jobs.applied_on DESC, jobs.created_at DESC
                """,
                (current["company"], job_id),
            ).fetchall()
            return [dict(row) for row in rows]

    def dashboard(self, stage_id):
        with self.connect() as db:
            counts = db.execute(
                """
                SELECT COUNT(*) AS total,
                    SUM(CASE WHEN status != 'saved' THEN 1 ELSE 0 END) AS applied,
                    SUM(CASE WHEN status IN ('interviewing','offer','rejected') THEN 1 ELSE 0 END) AS responses,
                    SUM(CASE WHEN status = 'offer' THEN 1 ELSE 0 END) AS offers
                FROM jobs WHERE stage_id = ?
                """,
                (stage_id,),
            ).fetchone()
            upcoming = db.execute(
                """
                SELECT events.*, jobs.company, jobs.title AS job_title, jobs.id AS job_id
                FROM events JOIN jobs ON jobs.id = events.job_id
                WHERE jobs.stage_id = ? AND (
                    (events.kind = 'interview' AND events.event_date >= ?)
                    OR (events.kind = 'test' AND events.due_date >= ?)
                )
                ORDER BY CASE WHEN events.kind = 'interview' THEN events.event_date ELSE events.due_date END,
                    events.id
                LIMIT 20
                """,
                (stage_id, date.today().isoformat(), date.today().isoformat()),
            ).fetchall()
            return {
                "stats": {key: counts[key] or 0 for key in ("total", "applied", "responses", "offers")},
                "upcoming": [dict(row) for row in upcoming],
            }

    def add_event(self, job_id, data):
        if not self.one("SELECT id FROM jobs WHERE id = ?", (job_id,)):
            raise ValueError("Job not found")
        kind = data.get("kind")
        if kind not in ("interview", "test"):
            raise ValueError("Event type must be interview or test")
        title = self.required_text(data.get("title"), "Event title")
        details = str(data.get("details") or "").strip()
        event_date = self.valid_date(data.get("event_date"), "Interview date", optional=True)
        interview_time = self.valid_time(data.get("interview_time"), optional=True)
        interview_format = str(data.get("interview_format") or "").strip()
        if len(interview_format) > 120:
            raise ValueError("Interview format must be 120 characters or fewer")
        sent_on = self.valid_date(data.get("sent_on"), "Test sent date", optional=True)
        due_date = self.valid_date(data.get("due_date"), "Test due date", optional=True)
        if kind == "interview" and not event_date:
            raise ValueError("Interview date is required")
        if kind == "test" and not due_date and not sent_on:
            raise ValueError("A test needs a sent date or a due date")
        if kind == "test" and sent_on and due_date and due_date < sent_on:
            raise ValueError("Test due date cannot be before its sent date")
        with self.connect() as db:
            cursor = db.execute(
                """
                INSERT INTO events (
                    job_id, kind, title, details, event_date, interview_time,
                    interview_format, sent_on, due_date, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    job_id, kind, title, details, event_date, interview_time,
                    interview_format, sent_on, due_date, self.now(),
                ),
            )
            return dict(db.execute("SELECT * FROM events WHERE id = ?", (cursor.lastrowid,)).fetchone())

    def delete_event(self, job_id, event_id):
        with self.connect() as db:
            cursor = db.execute("DELETE FROM events WHERE id = ? AND job_id = ?", (event_id, job_id))
            return cursor.rowcount > 0

    def add_document(self, job_id, original_name, content, document_type="other", rename_cv=False):
        job = self.one("SELECT company, title FROM jobs WHERE id = ?", (job_id,))
        if not job:
            raise ValueError("Job not found")
        if document_type not in ("resume", "other"):
            raise ValueError("Document type must be resume or other")
        if not isinstance(rename_cv, bool):
            raise ValueError("CV rename option must be true or false")
        safe_name = Path(original_name.replace("\\", "/")).name.strip()
        safe_name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", safe_name).rstrip(". ")
        if not safe_name or safe_name in (".", ".."):
            raise ValueError("Invalid file name")
        stem, extension = os.path.splitext(safe_name)
        if stem.upper() in {
            "CON", "PRN", "AUX", "NUL",
            *(f"COM{number}" for number in range(1, 10)),
            *(f"LPT{number}" for number in range(1, 10)),
        }:
            stem = f"_{stem}"
        extension = extension[:20]
        stem = stem[:200]
        safe_name = f"{stem}{extension}"
        if len(content) > 25 * 1024 * 1024:
            raise ValueError("Files must be 25 MB or smaller")
        if document_type == "resume" and rename_cv:
            settings = self.get_settings()
            if (
                "full_name" in settings["name_order"].split(",")
                and not settings["full_name"]
            ):
                raise ValueError("Set your full name in Settings before renaming a CV")
            safe_name = self.formatted_resume_name(
                settings, settings["full_name"], job["company"], job["title"], safe_name
            )
        stored_name = f"{uuid.uuid4().hex}{Path(safe_name).suffix}"
        folder = self.files_root / str(job_id)
        folder.mkdir(parents=True, exist_ok=True)
        file_stem, file_extension = os.path.splitext(safe_name)
        index = 1
        while True:
            disk_name = safe_name if index == 1 else f"{file_stem} ({index}){file_extension}"
            path = folder / disk_name
            try:
                with path.open("xb") as stored_file:
                    stored_file.write(content)
                break
            except FileExistsError:
                index += 1
        safe_name = disk_name
        try:
            with self.connect() as db:
                cursor = db.execute(
                    """
                    INSERT INTO documents
                        (job_id, original_name, stored_name, document_type, disk_name, uploaded_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (job_id, safe_name, stored_name, document_type, disk_name, self.now()),
                )
                return dict(db.execute(
                    "SELECT id, original_name, document_type, uploaded_at FROM documents WHERE id = ?",
                    (cursor.lastrowid,),
                ).fetchone())
        except Exception:
            path.unlink(missing_ok=True)
            raise

    @staticmethod
    def safe_filename_component(value):
        cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(value))
        cleaned = re.sub(r"\s+", " ", cleaned).strip().rstrip(". ")[:60].rstrip(". ")
        if cleaned.upper() in {
            "CON", "PRN", "AUX", "NUL",
            *(f"COM{number}" for number in range(1, 10)),
            *(f"LPT{number}" for number in range(1, 10)),
        }:
            cleaned = f"_{cleaned}"
        return cleaned

    @classmethod
    def formatted_resume_name(cls, settings, full_name, company, position, source_name):
        space_replacement = settings["space_replacement"]

        def format_component(value):
            component = cls.safe_filename_component(value)
            return component.replace(" ", space_replacement) if space_replacement else component

        components = {
            "full_name": format_component(full_name),
            "company": format_component(company),
            "position": format_component(position),
            "suffix": format_component(settings["suffix"]),
        }
        name_parts = [
            components[key] for key in settings["name_order"].split(",") if components[key]
        ]
        extension = Path(source_name).suffix[:20]
        filename = settings["separator"].join(name_parts)
        if not filename:
            raise ValueError("The CV filename format produced an empty name")
        return f"{filename[:200]}{extension}"

    def job_documents_folder(self, job_id):
        if not self.one("SELECT id FROM jobs WHERE id = ?", (job_id,)):
            return None
        folder = self.files_root / str(job_id)
        folder.mkdir(parents=True, exist_ok=True)
        return folder.resolve()

    def get_document(self, document_id):
        row = self.one(
            """
            SELECT documents.*, jobs.id AS owner_job
            FROM documents JOIN jobs ON jobs.id = documents.job_id
            WHERE documents.id = ?
            """,
            (document_id,),
        )
        if not row:
            return None
        disk_name = row["disk_name"] or row["stored_name"]
        path = self.files_root / str(row["owner_job"]) / disk_name
        if not path.is_file():
            raise FileNotFoundError(f"Stored file is missing: {row['original_name']}")
        return dict(row), path

    def delete_document(self, job_id, document_id):
        with self.connect() as db:
            row = db.execute(
                "SELECT stored_name, disk_name FROM documents WHERE id = ? AND job_id = ?",
                (document_id, job_id),
            ).fetchone()
            if not row:
                return False
            db.execute("DELETE FROM documents WHERE id = ?", (document_id,))
        path = self.files_root / str(job_id) / (row["disk_name"] or row["stored_name"])
        if path.exists():
            path.unlink()
        return True


def valid_url(value):
    if not value:
        return True
    parsed = urlparse(value)
    return parsed.scheme.lower() in ("http", "https") and bool(parsed.netloc)
