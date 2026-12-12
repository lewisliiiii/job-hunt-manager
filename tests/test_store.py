import tempfile
import unittest
from datetime import date, timedelta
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
