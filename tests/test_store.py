import sqlite3
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from store import Store


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.store = Store(self.temporary.name)
        self.default_stage = self.store.stages()[0]

    def tearDown(self):
        self.temporary.cleanup()

    def create_job(self, **overrides):
        data = {
            "stage_id": self.default_stage["id"],
            "company": "Example Co",
            "title": "Engineer",
            "status": "applied",
            "applied_on": date.today().isoformat(),
        }
        data.update(overrides)
        return self.store.create_job(data)

    def test_creates_neutral_default_stage_with_120_day_expiry(self):
        self.assertEqual(self.default_stage["name"], "Current Stage")
        self.assertEqual(self.default_stage["expiry_days"], 120)

    def test_expires_only_open_jobs_past_stage_deadline(self):
        stage = self.store.update_stage(
            self.default_stage["id"], {"name": "Internship", "expiry_days": 10}
        )
        stale_date = (date.today() - timedelta(days=11)).isoformat()
        stale = self.create_job(applied_on=stale_date)
        just_in_time = self.create_job(
            company="Recent Co", applied_on=(date.today() - timedelta(days=10)).isoformat()
        )
        offer = self.create_job(
            company="Offer Co", status="offer", applied_on=stale_date
        )
        no_date = self.create_job(company="No Date Co", applied_on="")

        self.store.expire_stale_jobs()

        self.assertEqual(self.store.get_job(stale["id"])["status"], "expired")
        self.assertEqual(self.store.get_job(just_in_time["id"])["status"], "applied")
        self.assertEqual(self.store.get_job(offer["id"])["status"], "offer")
        self.assertEqual(self.store.get_job(no_date["id"])["status"], "applied")
        self.assertEqual(stage["expiry_days"], 10)

    def test_stage_list_and_company_history_are_separate_from_active_view(self):
        internship = self.create_job(company="Acme")
        graduate_stage = self.store.create_stage("Graduate roles")
        graduate_job = self.create_job(
            stage_id=graduate_stage["id"], company="Acme", title="Graduate Engineer"
        )

        self.assertEqual([job["id"] for job in self.store.list_jobs(self.default_stage["id"])], [internship["id"]])
        self.assertEqual(
            self.store.company_history(graduate_job["id"])[0]["stage_name"],
            "Current Stage",
        )

    def test_dashboard_does_not_count_automatic_expiry_as_a_response(self):
        expired_date = (date.today() - timedelta(days=121)).isoformat()
        expired = self.create_job(applied_on=expired_date)
        rejected = self.create_job(company="Declined Co", status="rejected")
        self.store.expire_stale_jobs()

        dashboard = self.store.dashboard(self.default_stage["id"])

        self.assertEqual(self.store.get_job(expired["id"])["status"], "expired")
        self.assertEqual(dashboard["stats"]["responses"], 1)
        self.assertEqual(dashboard["stats"]["applied"], 2)
        self.assertEqual(self.store.get_job(rejected["id"])["status"], "rejected")

    def test_events_and_documents_are_attached_to_their_job(self):
        job = self.create_job()
        event = self.store.add_event(job["id"], {
            "kind": "test",
            "title": "Take-home",
            "sent_on": date.today().isoformat(),
            "due_date": (date.today() + timedelta(days=3)).isoformat(),
            "details": "Build a small demo",
        })
        document = self.store.add_document(job["id"], "resume.txt", b"sample CV")

        detail = self.store.get_job(job["id"])
        stored_document, path = self.store.get_document(document["id"])

        self.assertEqual(detail["events"][0]["id"], event["id"])
        self.assertEqual(detail["documents"][0]["id"], document["id"])
        self.assertEqual(path.read_bytes(), b"sample CV")
        self.assertEqual(stored_document["original_name"], "resume.txt")

    def test_interview_event_stores_time_and_custom_format(self):
        job = self.create_job()

        event = self.store.add_event(job["id"], {
            "kind": "interview",
            "title": "First round",
            "event_date": date.today().isoformat(),
            "interview_time": "14:30",
            "interview_format": "One Way Interview",
        })

        saved = self.store.get_job(job["id"])["events"][0]
        self.assertEqual(saved["id"], event["id"])
        self.assertEqual(saved["interview_time"], "14:30")
        self.assertEqual(saved["interview_format"], "One Way Interview")

    def test_cv_upload_uses_configured_filename_and_other_files_keep_their_name(self):
        job = self.create_job(company="Apple", title="Software Engineer Intern")
        self.store.update_settings({
            "full_name": "LI Tai Man",
            "rename_cv_enabled": True,
            "name_order": "full_name,company,position,suffix",
            "separator": "_",
            "space_replacement": "",
            "suffix": "CV",
        })

        resume = self.store.add_document(
            job["id"], "my_resume.pdf", b"resume", document_type="resume", rename_cv=True
        )
        resume_metadata, resume_path = self.store.get_document(resume["id"])
        duplicate = self.store.add_document(
            job["id"], "my_resume.pdf", b"second resume", document_type="resume", rename_cv=True
        )
        duplicate_metadata, duplicate_path = self.store.get_document(duplicate["id"])
        other = self.store.add_document(
            job["id"], "portfolio.pdf", b"portfolio", document_type="other", rename_cv=True
        )
        other_metadata, other_path = self.store.get_document(other["id"])

        self.assertEqual(resume_metadata["original_name"], "LI Tai Man_Apple_Software Engineer Intern_CV.pdf")
        self.assertEqual(resume_path.name, resume_metadata["original_name"])
        self.assertEqual(resume_metadata["document_type"], "resume")
        self.assertEqual(duplicate_metadata["original_name"], "LI Tai Man_Apple_Software Engineer Intern_CV (2).pdf")
        self.assertEqual(duplicate_path.read_bytes(), b"second resume")
        self.assertEqual(other_metadata["original_name"], "portfolio.pdf")
        self.assertEqual(other_metadata["document_type"], "other")
        self.assertEqual(other_path.name, "portfolio.pdf")

        self.store.update_settings({
            "separator": "-",
            "space_replacement": "-",
        })
        hyphenated = self.store.add_document(
            job["id"], "my_resume.pdf", b"hyphenated", document_type="resume", rename_cv=True
        )
        hyphenated_metadata, hyphenated_path = self.store.get_document(hyphenated["id"])
        self.assertEqual(
            hyphenated_metadata["original_name"],
            "LI-Tai-Man-Apple-Software-Engineer-Intern-CV.pdf",
        )
        self.assertEqual(hyphenated_path.name, hyphenated_metadata["original_name"])

    def test_default_cv_rename_requires_a_full_name(self):
        with self.assertRaisesRegex(ValueError, "Enter your full name"):
            self.store.update_settings({
                "full_name": "",
                "rename_cv_enabled": True,
            })

    def test_cv_filename_can_include_a_subset_and_use_custom_safe_separators(self):
        job = self.create_job(company="Apple", title="Software Engineer Intern")
        self.store.update_settings({
            "full_name": "LI Tai Man",
            "rename_cv_enabled": True,
            "name_order": "suffix,company,position",
            "separator": "+",
            "space_replacement": ".",
            "suffix": "Resume",
        })

        document = self.store.add_document(
            job["id"], "resume.pdf", b"resume", document_type="resume", rename_cv=True
        )

        self.assertEqual(
            self.store.get_document(document["id"])[0]["original_name"],
            "Resume+Apple+Software.Engineer.Intern.pdf",
        )

    def test_cv_filename_can_use_only_the_custom_text_element(self):
        job = self.create_job(company="Apple", title="Software Engineer Intern")
        self.store.update_settings({
            "full_name": "",
            "rename_cv_enabled": True,
            "name_order": "suffix",
            "suffix": "Resume",
        })

        document = self.store.add_document(
            job["id"], "resume.pdf", b"resume", document_type="resume", rename_cv=True
        )

        self.assertEqual(
            self.store.get_document(document["id"])[0]["original_name"],
            "Resume.pdf",
        )

    def test_cv_filename_separators_reject_cross_platform_invalid_characters(self):
        self.store.update_settings({
            "full_name": "LI Tai Man",
            "rename_cv_enabled": True,
        })
        for invalid_separator in ("/", "\\", ":", "*", "\n"):
            with self.subTest(separator=invalid_separator):
                with self.assertRaisesRegex(ValueError, "cannot contain"):
                    self.store.update_settings({"separator": invalid_separator})

    def test_disabled_default_cv_renaming_locks_its_subsettings(self):
        with self.assertRaisesRegex(ValueError, "Enable default CV renaming"):
            self.store.update_settings({"separator": "-"})

        unchanged = self.store.get_settings()
        self.assertEqual(unchanged["separator"], "_")
        self.assertFalse(unchanged["rename_cv_enabled"])

    def test_interview_time_must_use_valid_hh_mm_format(self):
        job = self.create_job()
        for invalid_time in ("25:00", "9:30", "14:30:00"):
            with self.subTest(interview_time=invalid_time):
                with self.assertRaisesRegex(ValueError, "valid time|HH:MM"):
                    self.store.add_event(job["id"], {
                        "kind": "interview",
                        "title": "First round",
                        "event_date": date.today().isoformat(),
                        "interview_time": invalid_time,
                    })

    def test_existing_database_gains_new_event_and_document_fields(self):
        with tempfile.TemporaryDirectory() as temporary:
            database = sqlite3.connect(Path(temporary) / "jobs.sqlite3")
            database.execute(
                """
                CREATE TABLE events (
                    id INTEGER PRIMARY KEY,
                    job_id INTEGER NOT NULL,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT '',
                    event_date TEXT,
                    sent_on TEXT,
                    due_date TEXT,
                    created_at TEXT NOT NULL
                )
                """
            )
            database.execute(
                """
                CREATE TABLE documents (
                    id INTEGER PRIMARY KEY,
                    job_id INTEGER NOT NULL,
                    original_name TEXT NOT NULL,
                    stored_name TEXT NOT NULL UNIQUE,
                    uploaded_at TEXT NOT NULL
                )
                """
            )
            database.execute(
                """
                CREATE TABLE app_settings (
                    id INTEGER PRIMARY KEY,
                    full_name TEXT NOT NULL DEFAULT '',
                    rename_cv_enabled INTEGER NOT NULL DEFAULT 0,
                    name_order TEXT NOT NULL DEFAULT 'full_name,company,position',
                    separator TEXT NOT NULL DEFAULT '_',
                    name_word_separator TEXT NOT NULL DEFAULT ' ',
                    suffix TEXT NOT NULL DEFAULT 'CV'
                )
                """
            )
            database.execute(
                """
                INSERT INTO app_settings
                    (id, full_name, rename_cv_enabled, name_order, separator, name_word_separator, suffix)
                VALUES (1, 'LI Tai Man', 0, 'full_name,company,position', '_', ' ', 'CV')
                """
            )
            database.commit()
            database.close()

            Store(temporary)

            migrated = sqlite3.connect(Path(temporary) / "jobs.sqlite3")
            try:
                columns = {
                    row[1] for row in migrated.execute("PRAGMA table_info(events)")
                }
            finally:
                migrated.close()
            self.assertIn("interview_time", columns)
            self.assertIn("interview_format", columns)
            migrated = sqlite3.connect(Path(temporary) / "jobs.sqlite3")
            try:
                document_columns = {
                    row[1] for row in migrated.execute("PRAGMA table_info(documents)")
                }
            finally:
                migrated.close()
            self.assertIn("document_type", document_columns)
            self.assertIn("disk_name", document_columns)
            settings = Store(temporary).get_settings()
            self.assertEqual(settings["space_replacement"], "")
            self.assertEqual(settings["name_order"], "full_name,company,position,suffix")

    def test_job_documents_folder_is_created_for_existing_job_only(self):
        job = self.create_job()

        folder = self.store.job_documents_folder(job["id"])

        self.assertEqual(folder, (self.store.files_root / str(job["id"])).resolve())
        self.assertTrue(folder.is_dir())
        self.assertIsNone(self.store.job_documents_folder(job["id"] + 1000))

    def test_deleting_job_removes_associated_records_and_documents(self):
        job = self.create_job()
        event = self.store.add_event(job["id"], {
            "kind": "interview",
            "title": "First interview",
            "event_date": date.today().isoformat(),
        })
        document = self.store.add_document(job["id"], "resume.txt", b"sample CV")
        folder = self.store.files_root / str(job["id"])

        self.assertTrue(self.store.delete_job(job["id"]))

        self.assertIsNone(self.store.get_job(job["id"]))
        self.assertIsNone(self.store.one("SELECT id FROM events WHERE id = ?", (event["id"],)))
        self.assertIsNone(self.store.one("SELECT id FROM documents WHERE id = ?", (document["id"],)))
        self.assertFalse(folder.exists())
        self.assertFalse(self.store.delete_job(job["id"]))

    def test_test_deadline_cannot_precede_sent_date(self):
        job = self.create_job()
        with self.assertRaisesRegex(ValueError, "cannot be before"):
            self.store.add_event(job["id"], {
                "kind": "test",
                "title": "Take-home",
                "sent_on": date.today().isoformat(),
                "due_date": (date.today() - timedelta(days=1)).isoformat(),
            })


if __name__ == "__main__":
    unittest.main()
