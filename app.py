import json
import mimetypes
import os
import re
import sqlite3
import subprocess
import sys
import traceback
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from urllib.parse import parse_qs, quote, urlparse

from store import Store, valid_url


ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
MAX_REQUEST_SIZE = 27 * 1024 * 1024
store = Store()


class RequestError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Handler(BaseHTTPRequestHandler):
    server_version = "JobHuntManager/1.0"

    def log_message(self, fmt, *args):
        print("%s - %s" % (self.address_string(), fmt % args))

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_problem(self, status, message):
        self.send_json({"error": message}, status)

    def read_body(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise RequestError(400, "Invalid Content-Length")
        if length < 0 or length > MAX_REQUEST_SIZE:
            raise RequestError(413, "Request is too large")
        return self.rfile.read(length)

    def read_json(self):
        try:
            data = json.loads(self.read_body().decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise RequestError(400, "Request body must be valid JSON")
        if not isinstance(data, dict):
            raise RequestError(400, "Request body must be a JSON object")
        return data

    def stage_id(self, query):
        try:
            value = int(query.get("stage_id", [""])[0])
        except (ValueError, TypeError):
            raise RequestError(400, "A valid stage_id is required")
        if not store.one("SELECT id FROM stages WHERE id = ?", (value,)):
            raise RequestError(404, "Stage not found")
        return value

    def dispatch(self, method):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)
        try:
            if not self.is_local_request():
                return self.send_problem(403, "Requests must come from this local app")
            if method == "GET" and path == "/":
                return self.serve_static("index.html")
            if method == "GET" and path.startswith("/static/"):
                return self.serve_static(path.removeprefix("/static/"))
            if path.startswith("/api/"):
                store.expire_stale_jobs()
                return self.handle_api(method, path, query)
            return self.send_problem(404, "Not found")
        except RequestError as error:
            return self.send_problem(error.status, str(error))
        except ValueError as error:
            return self.send_problem(400, str(error))
        except FileNotFoundError as error:
            return self.send_problem(404, str(error))

    def is_local_request(self):
        expected_port = int(os.environ.get("JOB_HUNT_PORT", "8000"))
        try:
            host = urlparse("//" + self.headers.get("Host", ""))
            if host.hostname not in ("127.0.0.1", "localhost") or host.port != expected_port:
                return False
            origin = self.headers.get("Origin")
            if origin:
                parsed_origin = urlparse(origin)
                return (
                    parsed_origin.scheme == "http"
                    and parsed_origin.hostname in ("127.0.0.1", "localhost")
                    and parsed_origin.port == expected_port
                )
            return True
        except ValueError:
            return False

    def serve_static(self, name):
        path = (STATIC / name).resolve()
        if STATIC.resolve() not in path.parents or not path.is_file():
            return self.send_problem(404, "Not found")
        body = path.read_bytes()
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_api(self, method, path, query):
        if method == "GET" and path == "/api/stages":
            return self.send_json({"stages": store.stages()})
        if method == "POST" and path == "/api/stages":
            data = self.read_json()
            return self.send_json({"stage": store.create_stage(
                data.get("name"), data.get("expiry_days", 120)
            )}, 201)
        if method == "GET" and path == "/api/settings":
            return self.send_json({"settings": store.get_settings()})
        if method == "PATCH" and path == "/api/settings":
            return self.send_json({"settings": store.update_settings(self.read_json())})
        match = re.fullmatch(r"/api/stages/(\d+)", path)
        if match and method == "PATCH":
            stage = store.update_stage(int(match.group(1)), self.read_json())
            if not stage:
                raise RequestError(404, "Stage not found")
            return self.send_json({"stage": stage})
        if method == "GET" and path == "/api/jobs":
            return self.send_json({"jobs": store.list_jobs(self.stage_id(query))})
        if method == "POST" and path == "/api/jobs":
            data = self.read_json()
            if not valid_url(str(data.get("url") or "").strip()):
                raise RequestError(400, "Job URL must start with http:// or https://")
            return self.send_json({"job": store.create_job(data)}, 201)
        if method == "GET" and path == "/api/dashboard":
            return self.send_json(store.dashboard(self.stage_id(query)))

        match = re.fullmatch(r"/api/jobs/(\d+)", path)
        if match:
            job_id = int(match.group(1))
            if method == "GET":
                job = store.get_job(job_id)
                if not job:
                    raise RequestError(404, "Job not found")
                return self.send_json({"job": job})
            if method == "DELETE":
                try:
                    deleted = store.delete_job(job_id)
                except OSError as error:
                    self.log_error("Could not remove job documents: %s", error)
                    raise RequestError(500, str(error))
                if not deleted:
                    raise RequestError(404, "Job not found")
                return self.send_json({"deleted": True})
            if method == "PATCH":
                data = self.read_json()
                if "url" in data and not valid_url(str(data.get("url") or "").strip()):
                    raise RequestError(400, "Job URL must start with http:// or https://")
                job = store.update_job(job_id, data)
                if not job:
                    raise RequestError(404, "Job not found")
                return self.send_json({"job": job})
        match = re.fullmatch(r"/api/jobs/(\d+)/history", path)
        if match and method == "GET":
            history = store.company_history(int(match.group(1)))
            if history is None:
                raise RequestError(404, "Job not found")
            return self.send_json({"history": history})
        match = re.fullmatch(r"/api/jobs/(\d+)/events", path)
        if match and method == "POST":
            event = store.add_event(int(match.group(1)), self.read_json())
            return self.send_json({"event": event}, 201)
        match = re.fullmatch(r"/api/jobs/(\d+)/events/(\d+)", path)
        if match and method == "DELETE":
            if not store.delete_event(int(match.group(1)), int(match.group(2))):
                raise RequestError(404, "Event not found")
            return self.send_json({"deleted": True})
        match = re.fullmatch(r"/api/jobs/(\d+)/documents", path)
        if match and method == "POST":
            return self.upload_document(int(match.group(1)))
        match = re.fullmatch(r"/api/jobs/(\d+)/documents/open-folder", path)
        if match and method == "POST":
            return self.open_document_folder(int(match.group(1)))
        match = re.fullmatch(r"/api/jobs/(\d+)/documents/(\d+)", path)
        if match and method == "DELETE":
            if not store.delete_document(int(match.group(1)), int(match.group(2))):
                raise RequestError(404, "Document not found")
            return self.send_json({"deleted": True})
        match = re.fullmatch(r"/api/documents/(\d+)", path)
        if match and method == "GET":
            result = store.get_document(int(match.group(1)))
            if not result:
                raise RequestError(404, "Document not found")
            metadata, file_path = result
            body = file_path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(metadata["original_name"])[0] or "application/octet-stream")
            self.send_header(
                "Content-Disposition",
                "attachment; filename*=UTF-8''" + quote(metadata["original_name"]),
            )
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return self.send_problem(404, "Not found")

    def upload_document(self, job_id):
        content_type = self.headers.get("Content-Type", "")
        if not content_type.lower().startswith("multipart/form-data;"):
            raise RequestError(400, "Upload must use multipart/form-data")
        body = self.read_body()
        message = BytesParser(policy=policy.default).parsebytes(
            ("MIME-Version: 1.0\r\nContent-Type: " + content_type + "\r\n\r\n").encode("ascii") + body
        )
        fields = {}
        file_part = None
        for part in message.iter_parts():
            if part.get_content_disposition() != "form-data":
                continue
            name = part.get_param("name", header="content-disposition")
            if name == "file":
                file_part = part
            elif name in ("document_type", "rename_cv"):
                try:
                    fields[name] = part.get_content()
                except (LookupError, UnicodeDecodeError) as error:
                    raise RequestError(400, f"Invalid upload field {name}: {error}")
        if not file_part or not file_part.get_filename():
            raise RequestError(400, "Choose a file to upload")
        rename_value = fields.get("rename_cv", "false")
        if rename_value not in ("true", "false"):
            raise RequestError(400, "CV rename option must be true or false")
        try:
            document = store.add_document(
                job_id,
                file_part.get_filename(),
                file_part.get_payload(decode=True) or b"",
                document_type=fields.get("document_type", "other"),
                rename_cv=rename_value == "true",
            )
        except OSError as error:
            self.log_error("Document file storage failed: %s", error)
            raise RequestError(500, f"Could not write document to local storage: {error}")
        except sqlite3.Error as error:
            traceback.print_exc()
            raise RequestError(500, f"Could not save document record to the database: {error}")
        return self.send_json({"document": document}, 201)

    def open_document_folder(self, job_id):
        try:
            folder = store.job_documents_folder(job_id)
            if folder is None:
                raise RequestError(404, "Job not found")
            if os.name == "nt":
                os.startfile(str(folder))
            elif sys.platform == "darwin":
                subprocess.Popen(["open", str(folder)])
            else:
                subprocess.Popen(["xdg-open", str(folder)])
        except RequestError:
            raise
        except OSError as error:
            self.log_error("Could not open document folder: %s", error)
            raise RequestError(500, f"Could not prepare or open the local document folder: {error}")
        return self.send_json({"opened": True})

    def do_GET(self):
        self.dispatch("GET")

    def do_POST(self):
        self.dispatch("POST")

    def do_PATCH(self):
        self.dispatch("PATCH")

    def do_DELETE(self):
        self.dispatch("DELETE")


def main():
    host = os.environ.get("JOB_HUNT_HOST", "127.0.0.1")
    port = int(os.environ.get("JOB_HUNT_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), Handler)
    stop_expiry = Event()

    def expire_periodically():
        while not stop_expiry.wait(60):
            store.expire_stale_jobs()

    Thread(target=expire_periodically, daemon=True).start()
    print(f"Job Hunt Manager running at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down")
    finally:
        stop_expiry.set()
        server.server_close()


if __name__ == "__main__":
    main()
